/*
 * Which addresses search engines may list (docs/SEO_AI.md). Everything else, including unknown
 * addresses, is marked noindex.
 */
const PUBLIC = [
  /^\/$/,
  /^\/read(\/[^/]+)?$/,
  /^\/works\/[^/]+(\/chapters\/[^/]+)?$/,
  /^\/authors\/[^/]+$/,
  /^\/contests$/,
  /^\/contests\/(?!new$)[^/]+$/,
  /^\/events$/,
  /^\/events\/(?!new$)[^/]+$/,
  /^\/communities\/(?!new$)[^/]+$/,
  /^\/(publish|privacy|terms|delete-account)$/,
];

export function isIndexable(pathname: string): boolean {
  const path = pathname.replace(/(?<=.)\/+$/, '');
  return PUBLIC.some((pattern) => pattern.test(path));
}

/**
 * The server puts a title and other tags for crawlers into the page, each marked `data-seo`. The
 * application names its own pages, and a second title would win over its own. `robots` stays: only
 * the server knows that a page is unlisted.
 */
export function dropServerHead(): void {
  document.head.querySelectorAll('[data-seo]:not([name="robots"])').forEach((element) => {
    element.remove();
  });
}
