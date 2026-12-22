/** What was typed as a full web address, or null if it is not one a story may carry. */
export function webAddress(typed: string): string | null {
  const value = typed.trim();
  if (!value || /[\s\\]/.test(value)) return null;
  try {
    const url = new URL(value.includes('://') ? value : `https://${value}`);
    const web = url.protocol === 'https:' || url.protocol === 'http:';
    if (!web || !url.hostname.includes('.') || url.username || url.password) return null;
    return url.href.length <= 500 ? url.href : null;
  } catch {
    return null;
  }
}

/** The domain a link leads to, so a viewer knows it before opening. */
export function domainOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, '');
  } catch {
    return url;
  }
}
