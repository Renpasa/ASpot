/** Duplicated in frontend and backend to avoid workspace plumbing; keep both in sync. */

export function isValidImageUrl(url: string): boolean {
  if (!url || typeof url !== 'string' || url.trim() === '') {
    return false;
  }

  if (!/^https?:\/\//i.test(url)) {
    return false;
  }

  try {
    const parsed = new URL(url);
    
    let pathname = parsed.pathname;
    let rounds = 0;
    let isFixpoint = false;

    // Iterative decode to fixpoint, bounded to max 5 rounds
    while (rounds < 5) {
      try {
        const next = decodeURIComponent(pathname);
        if (next === pathname) {
          isFixpoint = true;
          break;
        }
        pathname = next;
        rounds++;
      } catch {
        return false;
      }
    }

    if (!isFixpoint) {
      return false;
    }

    // Reject if pathname or full url contains control characters (U+0000-U+001F, U+007F)
    // eslint-disable-next-line no-control-regex
    if (/[\x00-\x1F\x7F]/.test(pathname) || /[\x00-\x1F\x7F]/.test(url)) {
      return false;
    }
    
    pathname = pathname.toLowerCase();
    
    // Strip trailing slashes/dots (dynamic image URLs) so a hidden extension
    // like .php cannot bypass the image-extension check. No extension = allowed.
    const normalizedPath = pathname.replace(/[/.]+$/, '');
    
    const match = normalizedPath.match(/\.([a-z0-9]+)$/i);
    if (match) {
      const ext = match[1];
      const imageExts = ['jpg', 'jpeg', 'png', 'gif', 'webp', 'svg', 'bmp', 'ico', 'avif', 'tiff'];
      return imageExts.includes(ext);
    }
    
    return true;
  } catch {
    return false;
  }
}
