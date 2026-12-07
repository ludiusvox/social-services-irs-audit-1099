/**
 * Local avatar generation.
 *
 * Profile images are generated on-device as SVG data URLs so that no user data
 * (names) is ever sent to a third-party avatar service. This keeps the
 * app's offline-first / local-storage privacy claims truthful.
 */

function escapeXml(value: string): string {
  return value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string)
  );
}

/**
 * Builds a data-URL avatar showing the user's initials on a solid background.
 * Fully local: no network requests are made.
 */
export function buildInitialsAvatar(name: string, bg = '82f5c1', fg = '006c4a'): string {
  const initials =
    (name || '')
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .slice(0, 2)
      .join('')
      .toUpperCase() || 'U';

  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="128" height="128" viewBox="0 0 128 128">` +
    `<rect width="128" height="128" fill="#${bg}"/>` +
    `<text x="64" y="68" font-family="sans-serif" font-size="48" font-weight="bold" ` +
    `text-anchor="middle" fill="#${fg}">${escapeXml(initials)}</text>` +
    `</svg>`;

  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}