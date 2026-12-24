# AGENTS.md — ASpot

Agent entry point. One hop: find the answer in the file below, do not read threads.

## Map: question -> file

| Question | File |
| --- | --- |
| Who uses it, what problem, what "done well" means, what we will NOT do | [docs/PRODUCT.md](docs/PRODUCT.md) |
| Which part does what, data flow, entry points, where state lives | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| UI rules: colours, type, spacing, components, tone | [docs/DESIGN.md](docs/DESIGN.md) |
| Secrets, personal data, permissions, what must never leak | [docs/SECURITY.md](docs/SECURITY.md) |
| What is true now, the open issue/PR, the next step | [ROADMAP.md](ROADMAP.md) |
| Why was X decided (accepted / superseded) | [docs/decisions/README.md](docs/decisions/README.md) |
| Install, run, environment variables, full API table (humans) | [README.md](README.md) |
| Finished or replaced documents (do not read by default) | [docs/archive/README.md](docs/archive/README.md) |

Frozen restoration and care-loop evidence lives in `docs/restoration/v1/`; it is
linked from [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Read it only when a task
needs that history.

## Commands

```sh
docker compose up -d
cd backend && pnpm dev
cd backend && pnpm test
cd backend && pnpm run build
cd frontend && pnpm dev
cd frontend && pnpm run lint
cd frontend && pnpm run build
```

`backend` `pnpm test` runs its `pretest` step (`prisma generate`) first. Local
setup, seed, and every environment variable are in [README.md](README.md).

## 工作守則（自舊 `Agent.md` 保留，仍與現行程式碼一致）

- 你是嚴謹的資深全端工程師與 UI/UX 實作者。只做本次任務的範圍，不超前部署下一階段的功能，不修改不相關的檔案。
- 嚴格遵守現行技術棧，禁止擅自引入 Next.js、GraphQL、MongoDB 或其他未核准技術。現行棧見 [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)。
- 套件管理：本專案唯一合法工具是 `pnpm`。禁止 `npm` 與 `package-lock.json`。依賴衝突時停下並向人類報告 Root Cause，禁止擅自回退配置。
- Git：新任務用新分支，禁止在已完成或已合併的分支上繼續開發。
- CI/CD：禁止修改 `.github/workflows/` 的任何 YAML，除非人類明確下達 `SYSTEM OVERRIDE`。
- UI：介面保持乾淨、留白。桌面版左右分屏（左照片列表，右滿版地圖）；手機版改為上下堆疊。地圖標記必須使用 Marker Clustering；Hover 與 Click 必須能精準觸發地圖平移與標記強調（PanTo / Bounce）。細則見 [docs/DESIGN.md](docs/DESIGN.md)。
- 報錯協議：遇到終端機報錯時禁止無限修改迴圈；嘗試修復 1 次失敗後，立刻停止並向人類報告 Root Cause。

## Rules

- A fact has one home. Link to it; never copy it into a second file.
- Files hold what is true; issues hold discussion. When work closes, move the conclusion into the file above.
- `docs/PRODUCT.md`, `docs/DESIGN.md`, and `docs/SECURITY.md` need Human approval to change.
- Never delete a document. Replaced documents move to `docs/archive/` with `git mv`.
