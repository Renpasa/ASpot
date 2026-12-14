#!/usr/bin/env python3
"""Deterministic core-journey harness for the ASpot photo-first/social contract.

Prerequisites (all local, one backend + one Vite dev server, synthetic DB):
  DATABASE_URL=... backend/prisma/core-journey-db.sh
  backend: PORT=<api-port> DATABASE_URL=... JWT_SECRET=... pnpm dev
  frontend: VITE_API_BASE_URL=http://localhost:<api-port>/api pnpm dev
  python: playwright (Chromium) available in the active environment

Only local origin requests are allowed; external hosts are aborted and the
Picsum fallback is answered locally with 404 so fallback attempts are counted
deterministically.
"""

from __future__ import annotations

import argparse
import base64
import hashlib
import hmac
import json
import re
import struct
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

DESKTOP = {"width": 1440, "height": 900}
MOBILE = {"width": 390, "height": 844}
OWNER_USERNAME = "journey_owner"
EXPECTED_FIXTURES = {
    "/core-journey-fixtures/landscape-600x400.png": (600, 400),
    "/core-journey-fixtures/portrait-400x600.png": (400, 600),
    "/core-journey-fixtures/square-500x500.png": (500, 500),
}
COMMENT_MAX_PAGE = 20
VIEWPORT_TAGS = {"desktop": "1440x900", "mobile": "390x844"}
REQUIRED_WRITE_AUTH_CHECK_IDS = [
    "auth.missing.like_denied",
    "auth.expired.like_denied",
    "auth.missing.unlike_denied",
    "auth.expired.unlike_denied",
    "auth.missing.comment_denied",
    "auth.expired.comment_denied",
]


class JourneyError(Exception):
    pass


class Evidence:
    def __init__(self, path: Path):
        self.path = path
        self.checks: list[dict] = []
        self.screenshots: list[dict] = []
        self.browser_summary: dict | None = None

    def add(self, check_id: str, ok: bool, detail=None) -> bool:
        item = {"id": check_id, "ok": bool(ok)}
        if detail is not None:
            item["detail"] = detail
        self.checks.append(item)
        shown = "" if detail is None else " " + json.dumps(detail, default=str)[:600]
        print(f"{'PASS' if ok else 'FAIL'} {check_id}{shown}", flush=True)
        return bool(ok)

    def require(self, check_id: str, ok: bool, detail=None) -> None:
        if not self.add(check_id, ok, detail):
            raise JourneyError(check_id)

    @property
    def failed(self) -> list[dict]:
        return [c for c in self.checks if not c["ok"]]

    def add_screenshot(self, *, state: str, viewport: str, path: Path, full_page: bool, check_ids: list[str], extra: dict | None = None) -> None:
        width, height = png_dimensions(path)
        entry = {
            "state": state,
            "viewport": viewport,
            "path": str(path.resolve()),
            "file": path.name,
            "width": width,
            "height": height,
            "fullPage": bool(full_page),
            "checkIds": list(check_ids),
        }
        if extra:
            entry.update(extra)
        self.screenshots.append(entry)

    def write(self, meta: dict) -> None:
        required_write_auth = []
        for check in self.checks:
            if check["id"].startswith(("auth.missing.", "auth.expired.")):
                detail = check.get("detail") if isinstance(check.get("detail"), dict) else {}
                required_write_auth.append({
                    "id": check["id"],
                    "ok": check["ok"],
                    "status": detail.get("status"),
                })
        payload = {
            "generatedAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
            "meta": meta,
            "summary": {
                "total": len(self.checks),
                "passed": len(self.checks) - len(self.failed),
                "failed": len(self.failed),
            },
            "checks": self.checks,
            "screenshots": self.screenshots,
            "requiredWriteAuth": required_write_auth,
        }
        if self.browser_summary is not None:
            payload["browser"] = self.browser_summary
        self.path.write_text(json.dumps(payload, indent=2, default=str) + "\n")


def png_dimensions(path: Path) -> tuple[int, int]:
    with path.open("rb") as stream:
        header = stream.read(24)
    if len(header) < 24 or header[:8] != b"\x89PNG\r\n\x1a\n" or header[12:16] != b"IHDR":
        raise JourneyError(f"invalid PNG capture: {path}")
    return struct.unpack(">II", header[16:24])


def http_json(method: str, url: str, token: str | None = None, body=None, timeout: float = 10.0):
    headers = {}
    data = None
    if body is not None:
        data = json.dumps(body).encode("utf-8")
        headers["Content-Type"] = "application/json"
    if token is not None:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(url, data=data, headers=headers, method=method)
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            status = response.status
            raw = response.read()
    except urllib.error.HTTPError as error:
        status = error.code
        raw = error.read()
    parsed = json.loads(raw.decode("utf-8")) if raw else None
    return status, parsed


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def build_expired_jwt(secret: str, user_id: int, username: str) -> str:
    header = _b64url(json.dumps({"alg": "HS256", "typ": "JWT"}, separators=(",", ":")).encode())
    payload = _b64url(json.dumps({
        "id": user_id,
        "username": username,
        "exp": int(time.time()) - 7200,
    }, separators=(",", ":")).encode())
    signing_input = f"{header}.{payload}".encode("ascii")
    signature = hmac.new(secret.encode("utf-8"), signing_input, hashlib.sha256).digest()
    return f"{header}.{payload}.{_b64url(signature)}"


def evidence_filename(stem: str, suffix: str, extension: str) -> str:
    return f"{stem}{suffix}.{extension}"


class Journey:
    def __init__(self, args, evidence: Evidence):
        self.args = args
        self.evidence = evidence
        self.base_url = args.base_url.rstrip("/")
        self.api_url = args.api_url.rstrip("/")
        self.origin = self.base_url
        self.api_origin = self.api_url.rsplit("/api", 1)[0]
        self.evidence_dir = Path(args.evidence_dir)
        self.counters = {"picsum": [], "broken_original": [], "blocked_external": [], "console_errors": [], "page_errors": [], "request_failures": []}
        self.totals = {"picsum": [], "broken_original": [], "blocked_external": []}
        self.spots: list[dict] = []
        self.landscape_id = None
        self.broken_id = None
        self.token = None
        self.new_comment = "Synthetic journey comment"
        self.mobile_comment = "Synthetic mobile comment"

    # ---------- HTTP helpers ----------
    def api(self, method: str, path: str, token: str | None = None, body=None):
        return http_json(method, f"{self.api_url}{path}", token=token, body=body)

    def load_spots(self) -> None:
        status, spots = self.api("GET", "/spots")
        self.evidence.require(
            "api.public_spots",
            status == 200 and isinstance(spots, list) and len(spots) == self.args.expected_spots,
            {"status": status, "count": len(spots) if isinstance(spots, list) else None},
        )
        self.spots = spots
        by_title = {spot["title"]: spot for spot in spots}
        self.evidence.require(
            "api.named_fixtures_present",
            all(title in by_title for title in (
                "Core Journey Landscape",
                "Core Journey Portrait",
                "Core Journey Square",
                "Core Journey Broken Source",
            )),
            {"titles": list(by_title)[:6]},
        )
        self.landscape_id = by_title["Core Journey Landscape"]["id"]
        self.broken_id = by_title["Core Journey Broken Source"]["id"]

    # ---------- routing / logging ----------
    def install_routes(self, context, page) -> None:
        def handle(route, request):
            url = request.url
            if url.startswith("https://picsum.photos/"):
                self.counters["picsum"].append(url)
                self.totals["picsum"].append(url)
                route.fulfill(status=404, content_type="text/plain", headers={"cache-control": "no-store"}, body="blocked fallback")
                return
            if url.startswith("http://127.0.0.1:59087/"):
                self.counters["broken_original"].append(url)
                self.totals["broken_original"].append(url)
                route.fulfill(status=404, content_type="text/plain", headers={"cache-control": "no-store"}, body="broken source")
                return
            allowed = (
                self.base_url + "/",
                self.base_url,
                self.api_origin + "/",
                self.api_origin,
                "data:",
                "blob:",
            )
            if url.startswith(allowed):
                route.continue_()
                return
            self.counters["blocked_external"].append(url)
            self.totals["blocked_external"].append(url)
            route.abort("blockedbyclient")

        context.route("**/*", handle)

        def on_console(msg):
            if msg.type == "error":
                self.counters["console_errors"].append({
                    "text": msg.text,
                    "url": (msg.location or {}).get("url", ""),
                })

        page.on("console", on_console)
        page.on("pageerror", lambda exc: self.counters["page_errors"].append(str(exc)))
        page.on("requestfailed", lambda req: self.counters["request_failures"].append({
            "url": req.url,
            "failure": req.failure,
        }))

    def reset_counters(self) -> None:
        for key in ("picsum", "broken_original", "blocked_external"):
            self.counters[key].clear()

    def capture(self, page, stem: str, full_page: bool, *, state: str, viewport: str, check_ids: list[str], extra: dict | None = None) -> None:
        path = self.evidence_dir / evidence_filename(stem, self.args.evidence_suffix, "png")
        page.screenshot(path=str(path), full_page=full_page)
        self.evidence.add_screenshot(
            state=state,
            viewport=viewport,
            path=path,
            full_page=full_page,
            check_ids=check_ids,
            extra=extra,
        )

    # ---------- waits ----------
    def wait_for_feed(self, page) -> None:
        page.wait_for_function(
            """(expected) => {
                const cards = document.querySelectorAll('main button[aria-label]');
                if (cards.length < expected) return false;
                const imgs = [...document.querySelectorAll('main img')];
                return imgs.length >= expected && imgs.every(img => img.complete);
            }""",
            arg=self.args.expected_spots,
            timeout=30000,
        )
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(400)

    def wait_for_social(self, page) -> None:
        page.wait_for_function(
            """() => {
                const d = document.querySelector('dialog[open]');
                if (!d) return false;
                const section = d.querySelector('section[aria-labelledby="social-panel-title"]');
                if (!section) return false;
                const text = section.textContent || '';
                return text.length > 0 && !text.includes('Loading likes and comments');
            }""",
            timeout=15000,
        )
        page.wait_for_timeout(150)

    # ---------- checks ----------
    def feed_checks(self, page, prefix: str) -> None:
        result = page.evaluate("""() => {
            const main = document.querySelector('main');
            const cards = [...main.querySelectorAll('button[aria-label]')];
            const text = main.innerText;
            const socialButtonTexts = [...main.querySelectorAll('button')]
              .map(b => (b.textContent || '').trim())
              .filter(t => /^(like|unlike|comment|share|post comment)/i.test(t));
            const cardIssues = cards.filter(card => card.innerText.trim() !== '' || card.querySelectorAll('img').length !== 1)
              .map(card => card.getAttribute('aria-label'));
            return {
                cardCount: cards.length,
                text,
                socialButtonTexts,
                cardIssues,
                mainScrollHeight: main.scrollHeight,
                mainClientHeight: main.clientHeight,
            };
        }""")
        self.evidence.require(
            f"{prefix}.feed.card_count",
            result["cardCount"] == self.args.expected_spots,
            {"count": result["cardCount"]},
        )
        self.evidence.require(
            f"{prefix}.feed.photo_only",
            result["cardIssues"] == [] and result["socialButtonTexts"] == []
            and re.search(r"(by:|best time|composition|journey_owner|golden hour)", result["text"], re.I) is None,
            {
                "cardIssues": result["cardIssues"][:5],
                "socialButtonTexts": result["socialButtonTexts"],
                "mainText": result["text"][:200],
            },
        )
        self.evidence.require(
            f"{prefix}.feed.scrollable",
            result["mainScrollHeight"] > result["mainClientHeight"] + 100,
            {"scrollHeight": result["mainScrollHeight"], "clientHeight": result["mainClientHeight"]},
        )

        images = page.eval_on_selector_all("main img", """imgs => imgs.map(img => ({
            src: img.getAttribute('src'),
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            renderedWidth: img.getBoundingClientRect().width,
            renderedHeight: img.getBoundingClientRect().height,
            objectFit: getComputedStyle(img).objectFit,
            complete: img.complete,
        }))""")
        fixtures = {}
        for expected_src, (nw, nh) in EXPECTED_FIXTURES.items():
            matches = [img for img in images if (img["src"] or "").endswith(expected_src)]
            ok = bool(matches)
            detail = {"count": len(matches)}
            if matches:
                img = matches[0]
                natural_ratio = img["naturalWidth"] / img["naturalHeight"] if img["naturalHeight"] else 0
                rendered_ratio = img["renderedWidth"] / img["renderedHeight"] if img["renderedHeight"] else 0
                ok = (
                    img["complete"]
                    and img["naturalWidth"] == nw
                    and img["naturalHeight"] == nh
                    and abs(rendered_ratio - natural_ratio) <= 0.02
                    and img["objectFit"] != "cover"
                )
                detail = {
                    "count": len(matches),
                    "natural": [img["naturalWidth"], img["naturalHeight"]],
                    "rendered": [round(img["renderedWidth"], 2), round(img["renderedHeight"], 2)],
                    "objectFit": img["objectFit"],
                }
            fixtures[expected_src] = (ok, detail)
        for expected_src, (ok, detail) in fixtures.items():
            self.evidence.add(f"{prefix}.feed.ratio_nocrop{expected_src}", ok, detail)

    def resolve_image_ratio(self, page, prefix: str, selector: str, expected_natural: tuple[int, int], expected_fit: str) -> None:
        page.wait_for_function(
            """(sel) => { const img = document.querySelector(sel); return img && img.complete && img.naturalWidth > 0; }""",
            arg=selector,
            timeout=15000,
        )
        info = page.eval_on_selector(selector, """img => ({
            naturalWidth: img.naturalWidth,
            naturalHeight: img.naturalHeight,
            renderedWidth: img.getBoundingClientRect().width,
            renderedHeight: img.getBoundingClientRect().height,
            objectFit: getComputedStyle(img).objectFit,
        })""")
        natural_ratio = info["naturalWidth"] / info["naturalHeight"]
        rendered_ratio = info["renderedWidth"] / info["renderedHeight"]
        ok = (
            (info["naturalWidth"], info["naturalHeight"]) == expected_natural
            and abs(rendered_ratio - natural_ratio) <= 0.03
            and info["objectFit"] == expected_fit
        )
        self.evidence.add(
            f"{prefix}.detail.image_intrinsic",
            ok,
            {
                "natural": [info["naturalWidth"], info["naturalHeight"]],
                "rendered": [round(info["renderedWidth"], 2), round(info["renderedHeight"], 2)],
                "objectFit": info["objectFit"],
            },
        )

    def open_detail(self, page, title: str) -> None:
        page.locator(f'main button[aria-label="{title}"]').click()
        page.locator("dialog[open]").wait_for(state="visible", timeout=10000)
        self.wait_for_social(page)

    def detail_checks(self, page, prefix: str, signed_in: bool) -> None:
        result = page.evaluate("""() => {
            const d = document.querySelector('dialog[open]');
            const text = d.innerText;
            const buttons = [...d.querySelectorAll('button')]
              .filter(b => b.offsetParent !== null || b.getClientRects().length > 0)
              .map(b => ({
                label: (b.textContent || '').trim(),
                disabled: b.disabled,
                rect: (() => { const r = b.getBoundingClientRect(); return { left: r.left, right: r.right, top: r.top, bottom: r.bottom }; })(),
              }));
            const outside = buttons.filter(b => b.rect.left < -0.5 || b.rect.right > innerWidth + 0.5 || b.rect.bottom < -0.5 || b.rect.top > innerHeight + 0.5);
            const horizontallyOutside = buttons.filter(b => b.rect.left < -0.5 || b.rect.right > innerWidth + 0.5);
            return {
                text,
                dialogScrollWidth: d.scrollWidth,
                dialogClientWidth: d.clientWidth,
                documentScrollWidth: document.documentElement.scrollWidth,
                innerWidth,
                buttons,
                horizontallyOutside,
                hasTextarea: !!d.querySelector('textarea#spot-comment'),
                title: (() => {
                    const el = d.querySelector('#spot-detail-title');
                    const rect = el.getBoundingClientRect();
                    const style = getComputedStyle(el);
                    const lineHeight = parseFloat(style.lineHeight);
                    const range = document.createRange();
                    range.selectNodeContents(el);
                    const visualLines = [...range.getClientRects()].filter(r => r.width > 1 && r.height > 1).length;
                    const geometricLines = lineHeight > 0 ? Math.round(rect.height / lineHeight) : 0;
                    const headerControls = buttons.filter(b => /^(Share photo link|Back to photos)$/.test(b.label));
                    const overlaps = headerControls.filter(b => {
                        const overlapWidth = Math.min(rect.right, b.rect.right) - Math.max(rect.left, b.rect.left);
                        const overlapHeight = Math.min(rect.bottom, b.rect.bottom) - Math.max(rect.top, b.rect.top);
                        return overlapWidth > 0.5 && overlapHeight > 0.5;
                    }).map(b => b.label);
                    return {
                        lines: Math.max(visualLines, geometricLines),
                        lineHeight,
                        rect: { left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom, width: rect.width, height: rect.height },
                        overlaps,
                    };
                })(),
            };
        }""")
        text = result["text"]
        self.evidence.require(
            f"{prefix}.detail.author_and_shoot_metadata",
            "By" in text and OWNER_USERNAME in text and "Best time" in text and "Golden hour" in text and "Composition tips" in text,
            {"excerpt": text[:260]},
        )
        self.evidence.require(
            f"{prefix}.detail.no_overflow",
            result["dialogScrollWidth"] <= result["dialogClientWidth"] + 1
            and result["documentScrollWidth"] <= result["innerWidth"] + 1
            and len(result["horizontallyOutside"]) == 0,
            {
                "dialogScrollWidth": result["dialogScrollWidth"],
                "dialogClientWidth": result["dialogClientWidth"],
                "documentScrollWidth": result["documentScrollWidth"],
                "innerWidth": result["innerWidth"],
                "horizontallyOutside": [b["label"] for b in result["horizontallyOutside"]],
            },
        )
        self.resolve_image_ratio(page, prefix, "dialog[open] img", (600, 400), "contain")
        self.evidence.require(
            f"{prefix}.detail.title_legible_and_clear_of_controls",
            1 <= result["title"]["lines"] <= 2 and not result["title"]["overlaps"],
            {
                "lines": result["title"]["lines"],
                "lineHeight": result["title"]["lineHeight"],
                "rect": result["title"]["rect"],
                "overlaps": result["title"]["overlaps"],
            },
        )
        labels = {b["label"]: b for b in result["buttons"]}
        share_ok = any(label.startswith("Share photo link") for label in labels)
        like_ok = any(label in ("Like", "Unlike") for label in labels) and not any(
            b["disabled"] for b in result["buttons"] if b["label"] in ("Like", "Unlike")
        )
        comment_ok = result["hasTextarea"] if signed_in else ("Log in / register to comment" in text)
        self.evidence.add(
            f"{prefix}.detail.controls_visible",
            share_ok and like_ok and comment_ok,
            {"buttons": [b["label"] for b in result["buttons"]], "hasTextarea": result["hasTextarea"]},
        )

    def share_check(self, page, prefix: str) -> None:
        dialog = page.locator("dialog[open]")
        dialog.get_by_role("button", name="Share photo link").click()
        page.wait_for_function(
            """() => { const d = document.querySelector('dialog[open]'); return d && d.textContent.includes('Link copied!'); }""",
            timeout=5000,
        )
        clipboard = page.evaluate("navigator.clipboard.readText()")
        self.evidence.add(
            f"{prefix}.detail.share_copies_spot_link",
            f"spot={self.landscape_id}" in clipboard and clipboard.startswith(self.base_url),
            {"clipboard": clipboard},
        )

    def scroll_roundtrip(self, page, prefix: str) -> None:
        # Scroll a short card (landscape) into full view using real mouse clicks so
        # the browser handles scrolling exactly as for a user.
        pick = page.evaluate("""() => {
            const m = document.querySelector('main');
            const mRect = m.getBoundingClientRect();
            const cards = [...m.querySelectorAll('button[aria-label]')];
            const card = cards.slice(2).find(c => c.getBoundingClientRect().height > 100 && c.getBoundingClientRect().height <= 320);
            if (!card) return { title: null, scrollTop: m.scrollTop };
            const offsetWithinMain = card.getBoundingClientRect().top - mRect.top + m.scrollTop;
            const target = Math.max(120, Math.round(offsetWithinMain - 90));
            m.scrollTo({ top: target, behavior: 'instant' });
            return { title: card.getAttribute('aria-label'), scrollTop: m.scrollTop };
        }""")
        page.wait_for_timeout(200)
        pick["scrollTop"] = page.evaluate("document.querySelector('main').scrollTop")
        self.evidence.require(
            f"{prefix}.scroll.prepared",
            pick["title"] is not None and pick["scrollTop"] > 100,
            pick,
        )
        title = pick["title"]

        def click_card():
            center = page.evaluate("""(title) => {
                const el = document.querySelector(`main button[aria-label="${title}"]`);
                const r = el.getBoundingClientRect();
                return { x: r.left + r.width / 2, y: r.top + Math.min(r.height / 2, 60), top: r.top, bottom: r.bottom };
            }""", title)
            page.mouse.click(center["x"], center["y"])

        click_card()
        page.locator("dialog[open]").wait_for(state="visible", timeout=10000)
        before = page.evaluate("document.querySelector('main').scrollTop")
        page.get_by_role("button", name="Back to photos").click()
        page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)
        page.wait_for_timeout(150)
        after = page.evaluate("document.querySelector('main').scrollTop")
        self.evidence.add(
            f"{prefix}.scroll.close_preserves_position",
            before > 100 and abs(after - before) <= 2,
            {"before": before, "after": after},
        )

        click_card()
        page.locator("dialog[open]").wait_for(state="visible", timeout=10000)
        before_back = page.evaluate("document.querySelector('main').scrollTop")
        page.evaluate("history.back()")
        page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)
        page.wait_for_timeout(150)
        after_back = page.evaluate("document.querySelector('main').scrollTop")
        url = page.url
        self.evidence.add(
            f"{prefix}.scroll.back_preserves_position",
            before_back > 100 and abs(after_back - before_back) <= 2 and "spot=" not in url,
            {"before": before_back, "after": after_back, "url": url},
        )
        self.capture(
            page,
            f"{prefix}-feed-back-{VIEWPORT_TAGS[prefix]}",
            False,
            state="feed-after-back",
            viewport=prefix,
            check_ids=[
                f"{prefix}.scroll.prepared",
                f"{prefix}.scroll.close_preserves_position",
                f"{prefix}.scroll.back_preserves_position",
            ],
            extra={"scrollTop": after_back},
        )

    def guest_auth_gate(self, page, prefix: str) -> None:
        token = page.evaluate("localStorage.getItem('token')")
        self.evidence.require(f"{prefix}.guest.no_token", token is None, {"tokenPresent": token is not None})
        self.open_detail(page, "Core Journey Landscape")
        controls = page.evaluate("""() => {
            const d = document.querySelector('dialog[open]');
            const buttons = d ? [...d.querySelectorAll('button')].map(b => (b.textContent || '').trim()) : [];
            return {
                buttons,
                hasTextarea: !!(d && d.querySelector('textarea#spot-comment')),
                hasLike: buttons.includes('Like'),
                hasCommentGate: buttons.includes('Log in / register to comment'),
            };
        }""")
        self.evidence.require(
            f"{prefix}.guest.detail_gate_controls",
            controls["hasLike"] and controls["hasCommentGate"] and not controls["hasTextarea"],
            {"buttons": controls["buttons"], "hasTextarea": controls["hasTextarea"]},
        )

        page.locator('dialog[open] button').filter(has_text=re.compile(r"^Like$")).click()
        heading = page.get_by_role("heading", name="Login to Aesthetic Spot")
        heading.wait_for(state="visible", timeout=5000)
        page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)
        gate_state = {
            "dialogOpen": page.locator("dialog[open]").count(),
            "emailInputs": page.locator('input[type="email"]').count(),
            "passwordInputs": page.locator('input[type="password"]').count(),
            "signInButtons": page.get_by_role("button", name="Sign In").count(),
        }
        self.evidence.require(
            f"{prefix}.guest.auth_gate_after_like",
            gate_state["dialogOpen"] == 0
            and gate_state["emailInputs"] == 1
            and gate_state["passwordInputs"] == 1
            and gate_state["signInButtons"] == 1,
            gate_state,
        )
        self.capture(
            page,
            f"{prefix}-guest-auth-gate-{VIEWPORT_TAGS[prefix]}",
            False,
            state="guest-auth-gate",
            viewport=prefix,
            check_ids=[
                f"{prefix}.guest.no_token",
                f"{prefix}.guest.detail_gate_controls",
                f"{prefix}.guest.auth_gate_after_like",
                f"{prefix}.guest.auth_gate_after_comment",
                *REQUIRED_WRITE_AUTH_CHECK_IDS,
            ],
            extra={"requiredWriteAuthCheckIds": REQUIRED_WRITE_AUTH_CHECK_IDS},
        )
        page.keyboard.press("Escape")
        heading.wait_for(state="hidden", timeout=5000)

        self.open_detail(page, "Core Journey Landscape")
        page.locator('dialog[open] button', has_text="Log in / register to comment").click()
        heading.wait_for(state="visible", timeout=5000)
        page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)
        comment_gate_state = {
            "dialogOpen": page.locator("dialog[open]").count(),
            "emailInputs": page.locator('input[type="email"]').count(),
            "signInButtons": page.get_by_role("button", name="Sign In").count(),
        }
        self.evidence.require(
            f"{prefix}.guest.auth_gate_after_comment",
            comment_gate_state["dialogOpen"] == 0
            and comment_gate_state["emailInputs"] == 1
            and comment_gate_state["signInButtons"] == 1,
            comment_gate_state,
        )
        page.keyboard.press("Escape")
        heading.wait_for(state="hidden", timeout=5000)

    def login(self, page) -> None:
        page.get_by_role("button", name="Login / Register").click()
        page.locator('input[type="email"]').fill(self.args.owner_email)
        page.locator('input[type="password"]').fill(self.args.owner_password)
        page.get_by_role("button", name="Sign In").click()
        page.get_by_text(f"Welcome, {OWNER_USERNAME}").wait_for(timeout=10000)
        token = page.evaluate("localStorage.getItem('token')")
        self.evidence.require("auth.ui_login", bool(token), {"tokenPresent": bool(token)})
        self.token = token
        self.evidence.add("viewer.login_ok", True)

    def logout(self, page) -> None:
        token_before = page.evaluate("localStorage.getItem('token')")
        page.get_by_role("button", name="Logout").click()
        page.get_by_role("button", name="Login / Register").wait_for(timeout=5000)
        token_after = page.evaluate("localStorage.getItem('token')")
        self.evidence.require(
            "auth.ui_logout",
            bool(token_before) and token_after is None,
            {"tokenBefore": bool(token_before), "tokenAfter": bool(token_after)},
        )

    def comment_contents(self, page):
        return page.evaluate("""() => {
            const lis = [...document.querySelectorAll('dialog[open] section[aria-labelledby="social-panel-title"] li')];
            return lis.map(li => {
                const ps = li.querySelectorAll('div p');
                return { author: ps[0] ? ps[0].textContent : null, content: ps[1] ? ps[1].textContent : null };
            });
        }""")

    def social_flow(self, page, prefix: str, mode: str) -> None:
        """mode: 'persist' (desktop full flow) or 'operable' (mobile controls)."""
        # Seed API pagination reference.
        status1, page1 = self.api("GET", f"/spots/{self.landscape_id}/social")
        self.evidence.require(f"{prefix}.social.api_page1", status1 == 200, {"status": status1})
        self.evidence.require(
            f"{prefix}.social.multi_page_seed",
            page1["nextCursor"] is not None and len(page1["comments"]) == COMMENT_MAX_PAGE,
            {"firstPage": len(page1["comments"]), "nextCursor": page1["nextCursor"]},
        )
        status2, page2 = self.api("GET", f"/spots/{self.landscape_id}/social?cursor={page1['nextCursor']}")
        self.evidence.require(f"{prefix}.social.api_page2", status2 == 200, {"status": status2})
        expected_all = [c["content"] for c in page1["comments"] + page2["comments"]]
        self.evidence.require(
            f"{prefix}.social.seed_has_second_page",
            len(page2["comments"]) > 0 and len(expected_all) > COMMENT_MAX_PAGE,
            {"total": len(expected_all)},
        )

        # UI first page.
        first = self.comment_contents(page)
        self.evidence.add(
            f"{prefix}.social.ui_first_page_matches",
            [c["content"] for c in first] == [c["content"] for c in page1["comments"]],
            {"count": len(first)},
        )
        self.evidence.require(
            f"{prefix}.social.load_more_visible",
            page.locator('dialog[open] button', has_text="Load more comments").count() == 1,
            None,
        )
        page.locator('dialog[open] button', has_text="Load more comments").click()
        page.wait_for_function(
            """(expectedCount) => {
                const lis = document.querySelectorAll('dialog[open] section[aria-labelledby="social-panel-title"] li');
                return lis.length === expectedCount;
            }""",
            arg=len(expected_all),
            timeout=10000,
        )
        # Wait until the load-more button disappears (no further page) for the seed total.
        combined = self.comment_contents(page)
        contents = [c["content"] for c in combined]
        seed_prefix = contents[:len(expected_all)]
        self.evidence.add(
            f"{prefix}.social.load_more_appends_no_loss_no_duplicates",
            len(contents) == len(set(contents))
            and seed_prefix == expected_all
            and len(contents) >= len(expected_all),
            {
                "count": len(contents),
                "unique": len(set(contents)),
                "expected": len(expected_all),
                "tail": contents[-3:],
            },
        )

        # Like toggling.
        like_button = page.locator('dialog[open] section[aria-labelledby="social-panel-title"] button').filter(
            has_text=re.compile(r"^(Like|Unlike)$")
        )
        if mode == "persist":
            was_liked = like_button.inner_text().strip() == "Unlike"
            if was_liked:
                like_button.click()
                page.wait_for_function("""() => {
                    const b = [...document.querySelectorAll('dialog[open] button')].find(x => ['Like','Unlike'].includes(x.textContent.trim()));
                    return b && b.textContent.trim() === 'Like';
                }""")
            like_button.click()
            page.wait_for_function("""() => {
                const b = [...document.querySelectorAll('dialog[open] button')].find(x => ['Like','Unlike'].includes(x.textContent.trim()));
                return b && b.textContent.trim() === 'Unlike';
            }""")
            waited = page.locator('dialog[open]').inner_text()
            self.evidence.add(
                f"{prefix}.social.like_saved",
                "Unlike" in waited and re.search(r"\b1 likes?\b", waited) is not None,
                {"likedControl": "Unlike"},
            )
        else:
            # Mobile: toggle off then on to prove operability, leaving the like set.
            like_button.click()
            page.wait_for_function("""() => {
                const b = [...document.querySelectorAll('dialog[open] button')].find(x => ['Like','Unlike'].includes(x.textContent.trim()));
                return b && b.textContent.trim() === 'Like';
            }""")
            page.wait_for_timeout(100)
            like_button.click()
            page.wait_for_function("""() => {
                const b = [...document.querySelectorAll('dialog[open] button')].find(x => ['Like','Unlike'].includes(x.textContent.trim()));
                return b && b.textContent.trim() === 'Unlike';
            }""")
            self.evidence.add(f"{prefix}.social.like_operable", True, None)

        # Comment submission.
        comment_text = self.new_comment if mode == "persist" else self.mobile_comment
        page.locator('dialog[open] textarea#spot-comment').fill(comment_text)
        page.locator('dialog[open] button[type="submit"]').click()
        page.wait_for_function(
            """(text) => {
                const d = document.querySelector('dialog[open]');
                return d && d.textContent.includes('Comment posted.') && d.textContent.includes(text);
            }""",
            arg=comment_text,
            timeout=10000,
        )
        after_post = self.comment_contents(page)
        self.evidence.add(
            f"{prefix}.social.comment_posted_visible",
            after_post and after_post[0]["content"] == comment_text and after_post[0]["author"] == OWNER_USERNAME,
            {"first": after_post[0] if after_post else None, "count": len(after_post)},
        )

        if mode == "persist":
            # Persistence across close/reopen.
            page.get_by_role("button", name="Back to photos").click()
            page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)
            self.open_detail(page, "Core Journey Landscape")
            self.wait_for_social(page)
            persisted = page.evaluate("""() => {
                const d = document.querySelector('dialog[open]');
                const text = d.innerText;
                const like = [...d.querySelectorAll('button')].find(b => ['Like','Unlike'].includes((b.textContent||'').trim()));
                return {
                    text,
                    likeLabel: like ? like.textContent.trim() : null,
                    firstComment: (() => {
                        const li = d.querySelector('section[aria-labelledby="social-panel-title"] li');
                        if (!li) return null;
                        const ps = li.querySelectorAll('div p');
                        return { author: ps[0] ? ps[0].textContent : null, content: ps[1] ? ps[1].textContent : null };
                    })(),
                };
            }""")
            self.evidence.add(
                f"{prefix}.persistence.like_after_reopen",
                persisted["likeLabel"] == "Unlike" and re.search(r"\b1 likes?\b", persisted["text"]) is not None,
                {"likeLabel": persisted["likeLabel"]},
            )
            self.evidence.add(
                f"{prefix}.persistence.comment_after_reopen",
                persisted["firstComment"] is not None
                and persisted["firstComment"]["content"] == comment_text
                and persisted["firstComment"]["author"] == OWNER_USERNAME,
                persisted["firstComment"],
            )

            status, social = self.api("GET", f"/spots/{self.landscape_id}/social", token=self.token)
            contents = [c["content"] for c in social.get("comments", [])] if social else []
            self.evidence.add(
                f"{prefix}.persistence.api_state",
                status == 200
                and social.get("likedByMe") is True
                and social.get("likeCount") == 1
                and comment_text in contents,
                {"status": status, "likedByMe": social.get("likedByMe") if social else None, "likeCount": social.get("likeCount") if social else None},
            )

    def fallback_checks(self, page, prefix: str) -> None:
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1200)
        broken_seed = f"/seed/{self.broken_id}/600/400"
        picsum = list(self.counters["picsum"])
        broken_original = list(self.counters["broken_original"])
        per_image = [u for u in picsum if broken_seed in u]
        self.evidence.require(
            f"{prefix}.fallback.single_attempt_per_image",
            len(per_image) == 1 and len(picsum) == 1 and len(broken_original) == 1,
            {"picsum": picsum, "brokenOriginal": broken_original},
        )
        page.wait_for_timeout(1500)
        self.evidence.add(
            f"{prefix}.fallback.no_retry_loop",
            len(self.counters["picsum"]) == 1 and len(self.counters["broken_original"]) == 1,
            {"picsumAfterWait": list(self.counters["picsum"]), "brokenAfterWait": list(self.counters["broken_original"])},
        )
        self.evidence.add(
            f"{prefix}.fallback.no_external_network",
            len(self.counters["blocked_external"]) == 0,
            {"blocked": self.counters["blocked_external"][:5]},
        )

    # ---------- auth gate checks ----------
    def detail_fallback_check(self, page, prefix: str) -> None:
        broken_title = "Core Journey Broken Source"
        before_picsum = len(self.counters["picsum"])
        before_original = len(self.counters["broken_original"])
        page.locator(f'main button[aria-label="{broken_title}"]').click()
        page.locator("dialog[open]").wait_for(state="visible", timeout=10000)
        page.wait_for_function(
            """() => {
                const img = document.querySelector('dialog[open] img');
                return img && img.dataset.fallbackAttempted === 'true' && img.complete;
            }""",
            timeout=10000,
        )
        page.wait_for_load_state("networkidle")
        page.wait_for_timeout(1000)
        picsum_delta = self.counters["picsum"][before_picsum:]
        original_delta = self.counters["broken_original"][before_original:]
        self.evidence.require(
            f"{prefix}.detail_fallback.single_attempt_per_image",
            len(picsum_delta) == 1
            and f"/seed/{self.broken_id}/600/400" in picsum_delta[0]
            and len(original_delta) == 1,
            {"picsum": picsum_delta, "original": original_delta},
        )
        page.wait_for_timeout(1200)
        self.evidence.add(
            f"{prefix}.detail_fallback.no_retry_loop",
            len(self.counters["picsum"]) == before_picsum + 1
            and len(self.counters["broken_original"]) == before_original + 1,
            {"picsumAfterWait": self.counters["picsum"][before_picsum:]},
        )
        self.capture(
            page,
            f"{prefix}-fallback-{VIEWPORT_TAGS[prefix]}",
            False,
            state="fallback",
            viewport=prefix,
            check_ids=[
                f"{prefix}.detail_fallback.single_attempt_per_image",
                f"{prefix}.detail_fallback.no_retry_loop",
                f"{prefix}.fallback.single_attempt_per_image",
                f"{prefix}.fallback.no_retry_loop",
                f"{prefix}.fallback.no_external_network",
            ],
            extra={
                "fallbackRequests": {
                    "picsum": list(self.counters["picsum"]),
                    "brokenOriginal": list(self.counters["broken_original"]),
                    "detailPicsumDelta": list(picsum_delta),
                    "detailBrokenOriginalDelta": list(original_delta),
                },
            },
        )
        page.get_by_role("button", name="Back to photos").click()
        page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)

    # ---------- auth gate checks ----------
    def auth_checks(self) -> None:
        expired = build_expired_jwt(self.args.jwt_secret, 1, OWNER_USERNAME)
        status, spots = self.api("GET", "/spots", token=expired)
        self.evidence.add(
            "auth.expired_optional_public_spots_get",
            status == 200 and isinstance(spots, list) and len(spots) == self.args.expected_spots,
            {"status": status},
        )
        status, social = self.api("GET", f"/spots/{self.landscape_id}/social", token=expired)
        self.evidence.add(
            "auth.expired_optional_social_get",
            status == 200 and social is not None and social.get("likedByMe") is False,
            {"status": status, "likedByMe": social.get("likedByMe") if social else None},
        )

        writes = [
            ("like", "POST", f"/spots/{self.landscape_id}/likes", None),
            ("unlike", "DELETE", f"/spots/{self.landscape_id}/likes", None),
            ("comment", "POST", f"/spots/{self.landscape_id}/comments", {"content": "Unauthorized synthetic comment"}),
        ]
        for name, method, path, body in writes:
            missing_status, _ = self.api(method, path, body=body)
            self.evidence.add(f"auth.missing.{name}_denied", missing_status == 401, {"status": missing_status})
            expired_status, _ = self.api(method, path, token=expired, body=body)
            self.evidence.add(f"auth.expired.{name}_denied", expired_status == 403, {"status": expired_status})

        status, social = self.api("GET", f"/spots/{self.landscape_id}/social", token=self.token)
        contents = [c["content"] for c in social.get("comments", [])] if social else []
        self.evidence.add(
            "auth.denied_writes_have_no_effect",
            status == 200
            and social.get("likeCount") == 1
            and not any("Unauthorized synthetic comment" in content for content in contents),
            {"likeCount": social.get("likeCount") if social else None},
        )

    # ---------- top-level ----------
    def run(self) -> None:
        self.load_spots()
        self.evidence_dir.mkdir(parents=True, exist_ok=True)

        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            context = browser.new_context(
                viewport=DESKTOP,
                device_scale_factor=1,
                locale="en-US",
            )
            context.grant_permissions(
                ["clipboard-read", "clipboard-write"],
                origin=self.origin,
            )
            page = context.new_page()
            page.set_default_timeout(15000)
            self.install_routes(context, page)

            try:
                # ---------- desktop ----------
                self.reset_counters()
                page.goto(self.base_url + "/", wait_until="domcontentloaded")
                self.wait_for_feed(page)
                self.feed_checks(page, "desktop")
                self.capture(
                    page,
                    "desktop-feed-1440x900",
                    True,
                    state="feed",
                    viewport="desktop",
                    check_ids=[
                        "desktop.feed.card_count",
                        "desktop.feed.photo_only",
                        "desktop.feed.scrollable",
                        *[f"desktop.feed.ratio_nocrop{src}" for src in EXPECTED_FIXTURES],
                    ],
                )
                self.fallback_checks(page, "desktop")

                self.scroll_roundtrip(page, "desktop")
                self.guest_auth_gate(page, "desktop")

                self.login(page)
                self.open_detail(page, "Core Journey Landscape")
                self.detail_checks(page, "desktop", signed_in=True)
                self.capture(
                    page,
                    "desktop-detail-1440x900",
                    False,
                    state="detail",
                    viewport="desktop",
                    check_ids=[
                        "desktop.detail.author_and_shoot_metadata",
                        "desktop.detail.no_overflow",
                        "desktop.detail.image_intrinsic",
                        "desktop.detail.title_legible_and_clear_of_controls",
                        "desktop.detail.controls_visible",
                        "desktop.detail.share_copies_spot_link",
                    ],
                )
                self.share_check(page, "desktop")
                self.social_flow(page, "desktop", mode="persist")
                social_section = page.locator('dialog[open] section[aria-labelledby="social-panel-title"]')
                social_section.scroll_into_view_if_needed()
                self.capture(
                    page,
                    "desktop-comments-1440x900",
                    False,
                    state="comments",
                    viewport="desktop",
                    check_ids=[
                        "desktop.social.api_page1",
                        "desktop.social.multi_page_seed",
                        "desktop.social.api_page2",
                        "desktop.social.seed_has_second_page",
                        "desktop.social.ui_first_page_matches",
                        "desktop.social.load_more_visible",
                        "desktop.social.load_more_appends_no_loss_no_duplicates",
                        "desktop.social.like_saved",
                        "desktop.social.comment_posted_visible",
                    ],
                )
                page.get_by_role("button", name="Back to photos").click()
                page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)
                self.detail_fallback_check(page, "desktop")

                self.auth_checks()
                self.logout(page)

                # ---------- mobile ----------
                self.reset_counters()
                page.set_viewport_size(MOBILE)
                page.reload(wait_until="domcontentloaded")
                self.wait_for_feed(page)
                self.feed_checks(page, "mobile")
                self.capture(
                    page,
                    "mobile-feed-390x844",
                    True,
                    state="feed",
                    viewport="mobile",
                    check_ids=[
                        "mobile.feed.card_count",
                        "mobile.feed.photo_only",
                        "mobile.feed.scrollable",
                        *[f"mobile.feed.ratio_nocrop{src}" for src in EXPECTED_FIXTURES],
                    ],
                )
                self.fallback_checks(page, "mobile")

                self.scroll_roundtrip(page, "mobile")
                self.guest_auth_gate(page, "mobile")
                self.login(page)
                self.open_detail(page, "Core Journey Landscape")
                self.detail_checks(page, "mobile", signed_in=True)
                self.capture(
                    page,
                    "mobile-detail-390x844",
                    False,
                    state="detail",
                    viewport="mobile",
                    check_ids=[
                        "mobile.detail.author_and_shoot_metadata",
                        "mobile.detail.no_overflow",
                        "mobile.detail.image_intrinsic",
                        "mobile.detail.title_legible_and_clear_of_controls",
                        "mobile.detail.controls_visible",
                        "mobile.detail.share_copies_spot_link",
                    ],
                )
                self.share_check(page, "mobile")
                self.social_flow(page, "mobile", mode="operable")
                social_section = page.locator('dialog[open] section[aria-labelledby="social-panel-title"]')
                social_section.scroll_into_view_if_needed()
                self.capture(
                    page,
                    "mobile-comments-390x844",
                    False,
                    state="comments",
                    viewport="mobile",
                    check_ids=[
                        "mobile.social.api_page1",
                        "mobile.social.multi_page_seed",
                        "mobile.social.api_page2",
                        "mobile.social.seed_has_second_page",
                        "mobile.social.ui_first_page_matches",
                        "mobile.social.load_more_visible",
                        "mobile.social.load_more_appends_no_loss_no_duplicates",
                        "mobile.social.like_operable",
                        "mobile.social.comment_posted_visible",
                    ],
                )
                page.get_by_role("button", name="Back to photos").click()
                page.wait_for_function("() => !document.querySelector('dialog[open]')", timeout=5000)
                self.detail_fallback_check(page, "mobile")

                self.evidence.add(
                    "browser.page_errors",
                    len(self.counters["page_errors"]) == 0,
                    {"pageErrors": self.counters["page_errors"][:5]},
                )
                expected_failure_hosts = ("https://picsum.photos/", "http://127.0.0.1:59087/")
                unexpected_console = [
                    entry for entry in self.counters["console_errors"]
                    if not (
                        entry["text"].startswith("Failed to load resource")
                        and entry["url"].startswith(expected_failure_hosts)
                    )
                ]
                self.evidence.add(
                    "browser.console_errors",
                    len(unexpected_console) == 0,
                    {"consoleErrors": self.counters["console_errors"][:8], "unexpected": unexpected_console[:5]},
                )
            finally:
                browser_summary = {
                    "consoleErrors": self.counters["console_errors"],
                    "pageErrors": self.counters["page_errors"],
                    "requestFailures": self.counters["request_failures"],
                    "blockedExternal": list(self.totals["blocked_external"]),
                    "picsumRequests": list(self.totals["picsum"]),
                    "brokenOriginalRequests": list(self.totals["broken_original"]),
                    "fallbackRequestCounts": {
                        "picsum": len(self.totals["picsum"]),
                        "brokenOriginal": len(self.totals["broken_original"]),
                    },
                }
                self.evidence.browser_summary = browser_summary
                (self.evidence_dir / evidence_filename("browser", self.args.evidence_suffix, "log")).write_text(
                    json.dumps(browser_summary, indent=2) + "\n"
                )
                context.close()
                browser.close()


def parse_args(argv):
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--base-url", default="http://localhost:5173")
    parser.add_argument("--api-url", default="http://localhost:3000/api")
    parser.add_argument("--jwt-secret", required=True)
    parser.add_argument("--evidence-dir", required=True)
    parser.add_argument("--owner-email", default="journey.owner@example.test")
    parser.add_argument("--owner-password", default="JourneyPass123!")
    parser.add_argument("--expected-spots", type=int, default=40)
    parser.add_argument(
        "--evidence-suffix",
        default="",
        help="Suffix appended to generated evidence filenames (for example -final).",
    )
    return parser.parse_args(argv)


def main(argv=None) -> int:
    args = parse_args(argv)
    evidence_dir = Path(args.evidence_dir)
    evidence_dir.mkdir(parents=True, exist_ok=True)
    evidence = Evidence(evidence_dir / evidence_filename("checks", args.evidence_suffix, "json"))
    meta = {
        "baseUrl": args.base_url,
        "apiUrl": args.api_url,
        "viewports": {"desktop": DESKTOP, "mobile": MOBILE},
        "expectedSpots": args.expected_spots,
        "evidenceSuffix": args.evidence_suffix,
    }
    exit_code = 0
    try:
        journey = Journey(args, evidence)
        try:
            journey.run()
        except JourneyError as error:
            print(f"ABORT: required check failed: {error}", flush=True)
            meta["abortedAt"] = str(error)
        except Exception as error:  # noqa: BLE001 - record unexpected failures as evidence
            import traceback
            traceback.print_exc()
            evidence.add("journey.unexpected_error", False, {"error": repr(error)})
            meta["abortedAt"] = repr(error)
    finally:
        evidence.write(meta)
        failed = evidence.failed
        print(f"SUMMARY total={len(evidence.checks)} passed={len(evidence.checks) - len(failed)} failed={len(failed)}")
        if failed:
            print("FAILED CHECKS: " + ", ".join(c["id"] for c in failed))
            exit_code = 1
    return exit_code


if __name__ == "__main__":
    sys.exit(main())
