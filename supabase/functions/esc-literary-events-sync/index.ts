const projectUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const sources = [
  { name: "Читомо", url: "https://chytomo.com/kalendar/", host: "chytomo.com" },
  { name: "Книгарня Є", url: "https://book-ye.com.ua/calendar/", host: "book-ye.com.ua" },
  { name: "КіТ", url: "https://kit-publishing.com/events", host: "kit-publishing.com" },
  { name: "ArtWizard · Література", url: "https://artwizard.io/categories/literatura", host: "artwizard.io" },
  { name: "Український інститут книги", url: "https://www.ubi.org.ua/uk/activity/promociya-chitannya-2026", host: "ubi.org.ua" },
];

const responseHeaders = { "content-type": "application/json; charset=utf-8" };
const send = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: responseHeaders });

function plain(value: unknown, max = 1200): string {
  let raw = typeof value === "string" ? value : JSON.stringify(value ?? "");
  const collect = (node: unknown, out: string[] = []): string[] => {
    if (Array.isArray(node)) { for (const item of node) collect(item, out); return out; }
    if (!node || typeof node !== "object") return out;
    const obj = node as Record<string, unknown>;
    if (typeof obj.insert === "string") { out.push(obj.insert); return out; }
    if (Array.isArray(obj.ops)) { collect(obj.ops, out); return out; }
    if (Array.isArray(obj.content)) collect(obj.content, out);
    return out;
  };
  for (let i = 0; i < 2; i++) {
    try {
      const parsed: unknown = JSON.parse(raw);
      const fragments = collect(parsed);
      if (fragments.length) { raw = fragments.join(""); break; }
      if (typeof parsed === "string") { raw = parsed; continue; }
    } catch { /* The source description is ordinary text or HTML. */ }
    break;
  }
  return raw.replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(?:p|div|li|h[1-6]|blockquote|section|article)>/gi, "\n").replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;/gi, " ")
    .replace(/&amp;/gi, "&").replace(/&quot;/gi, '"').replace(/&#39;|&apos;/gi, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/[ \t\f\v]+/g, " ").replace(/\n[ \t]+/g, "\n").replace(/\n{3,}/g, "\n\n")
    .replace(/\b(?:insert|update|delete)\s+(?:into\s+)?(?:[a-z_][\w.]*\s+)?(?:n|\d+)(?:\s+\d+)?\b/gi, " ")
    .replace(/\b(?:json-ld|schema\.org|application\/ld\+json)\b/gi, " ")
    .trim().slice(0, max);
}

function eventImage(value: unknown, baseUrl: string): string {
  const image = Array.isArray(value) ? value[0] : value;
  const raw = typeof image === "string" ? image : image && typeof image === "object"
    ? String((image as Record<string, unknown>).url || (image as Record<string, unknown>).contentUrl || "") : "";
  try { const url = new URL(raw, baseUrl); return url.protocol === "https:" ? url.href.slice(0, 1000) : ""; }
  catch { return ""; }
}

function pageImage(html: string, baseUrl: string): string {
  for (const match of html.matchAll(/<meta\b([^>]+)>/gi)) {
    const attrs = new Map<string, string>();
    for (const attr of match[1].matchAll(/([\w:-]+)\s*=\s*(["'])([\s\S]*?)\2/g)) {
      attrs.set(attr[1].toLowerCase(), attr[3]);
    }
    const key = (attrs.get("property") || attrs.get("name") || "").toLowerCase();
    if (key !== "og:image" && key !== "og:image:url" && key !== "twitter:image") continue;
    const image = eventImage(attrs.get("content"), baseUrl);
    if (image) return image;
  }
  return "";
}

function eventNodes(value: unknown, out: Record<string, unknown>[] = []): Record<string, unknown>[] {
  if (Array.isArray(value)) { for (const item of value) eventNodes(item, out); return out; }
  if (!value || typeof value !== "object") return out;
  const obj = value as Record<string, unknown>;
  const types = Array.isArray(obj["@type"]) ? obj["@type"] : [obj["@type"]];
  if (types.some((t) => String(t).toLowerCase() === "event" || String(t).toLowerCase().endsWith("event"))) out.push(obj);
  for (const [key, child] of Object.entries(obj)) if (key !== "@context") eventNodes(child, out);
  return out;
}

function eventsFromHtml(html: string): Record<string, unknown>[] {
  const result: Record<string, unknown>[] = [];
  for (const match of html.matchAll(/<script\b[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    try { eventNodes(JSON.parse(match[1]), result); } catch { /* Ignore malformed third-party JSON-LD. */ }
  }
  return result;
}

function cityAndLocation(location: unknown, attendance?: unknown): { city: string; location: string } {
  const place = (location && typeof location === "object" ? location : {}) as Record<string, unknown>;
  const address = (place.address && typeof place.address === "object" ? place.address : {}) as Record<string, unknown>;
  const city = plain(address.addressLocality || address.addressRegion || place.addressLocality || "", 100);
  const where = plain(place.name || address.streetAddress || "", 180);
  if (String(attendance || "").toLowerCase().includes("online") && !city) return { city: "Онлайн", location: "Онлайн" };
  return { city: city || (where.toLowerCase().includes("онлайн") ? "Онлайн" : ""), location: where || city };
}

function normalizeEvent(item: Record<string, unknown>, source: typeof sources[number], pageUrl = source.url, fallbackImage = "") {
  const start = String(item.startDate || "");
  const date = new Date(start);
  const end = item.endDate ? new Date(String(item.endDate)) : null;
  const name = plain(item.name, 180);
  if (!name || !start || Number.isNaN(date.valueOf()) || date.valueOf() < Date.now() - 30 * 86400000) return null;
  const place = cityAndLocation(item.location, item.eventAttendanceMode);
  if (!place.city && !place.location) return null;
  let eventUrl = pageUrl;
  try {
    const candidate = new URL(String(item.url || source.url), source.url);
    if (candidate.protocol === "https:" && (candidate.hostname === source.host || candidate.hostname.endsWith(`.${source.host}`))) eventUrl = candidate.href;
  } catch { /* Keep the verified source calendar link. */ }
  const key = `${eventUrl}|${date.toISOString()}|${name}`.slice(0, 700);
  const rawType = `${String(item.additionalType || "")} ${name} ${plain(item.description, 500)}`.toLowerCase();
  const category = /слем|slam/.test(rawType) ? "slam"
    : /майстер|воркшоп|workshop/.test(rawType) ? "workshop"
    : /читан|поетич/.test(rawType) ? "reading"
    : /зустріч|клуб|обговоренн|дискус/.test(rawType) ? "meeting" : "literary";
  const imageUrl = eventImage(item.image, pageUrl) || fallbackImage;
  return {
    source_url: source.url, source_name: source.name, source_event_key: key,
    title: name, details: plain(item.description, 1200), ...(imageUrl ? { image_url: imageUrl } : {}), city: place.city,
    location: place.location || place.city, starts_at: date.toISOString(),
    ends_at: end && !Number.isNaN(end.valueOf()) ? end.toISOString() : null,
    event_url: eventUrl, category, last_seen_at: new Date().toISOString(),
  };
}

function eventLinks(html: string, source: typeof sources[number]): string[] {
  const links = new Set<string>();
  for (const match of html.matchAll(/<a\b[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    try {
      const url = new URL(match[1], source.url);
      if (url.protocol !== "https:" || !(url.hostname === source.host || url.hostname.endsWith(`.${source.host}`))) continue;
      const path = url.pathname.toLowerCase();
      const label = plain(match[2], 250);
      const isEvent = source.host === "artwizard.io"
        ? /\/[^/]+\/e\/[^/]+--20\d{6}/.test(path)
        : source.host === "book-ye.com.ua"
        ? /\/calendar\/[^/]+/.test(path) && path !== "/calendar/"
        : source.host === "chytomo.com"
        ? /\d{1,2}[./-]\d{1,2}|\b20\d{2}\b|\bкиїв\b|\bльвів\b|\bодеса\b|\bхарків\b/i.test(label)
        : /\/events?\/|\/podii?\//.test(path);
      if (isEvent) { url.hash = ""; url.search = ""; links.add(url.href); }
    } catch { /* Ignore malformed or external links. */ }
  }
  return [...links].slice(0, 40);
}

Deno.serve(async (request) => {
  if (request.method !== "POST") return send({ error: "method_not_allowed" }, 405);
  const provided = request.headers.get("x-escapism-event-sync-secret") || "";
  if (!provided || !projectUrl || !serviceKey) return send({ error: "unauthorized" }, 401);
  const guardUrl = `${projectUrl}/rest/v1/esc_literary_event_sync_guard?select=secret_value&limit=1`;
  const guard = await fetch(guardUrl, { headers: { apikey: serviceKey, authorization: `Bearer ${serviceKey}` } });
  if (!guard.ok) return send({ error: "guard_unavailable" }, 503);
  const guardRows = await guard.json();
  if (!Array.isArray(guardRows) || guardRows[0]?.secret_value !== provided) return send({ error: "unauthorized" }, 401);

  const sourceResults = await Promise.all(sources.map(async (source) => {
    try {
      const response = await fetch(source.url, {
        headers: { "user-agent": "EscapismLiteraryCalendar/1.0 (+https://escapism.top/events)", accept: "text/html,application/xhtml+xml" },
        signal: AbortSignal.timeout(12000),
      });
      if (!response.ok) throw new Error(`http_${response.status}`);
      const html = (await response.text()).slice(0, 3_000_000);
      const found = eventsFromHtml(html).map((item) => normalizeEvent(item, source, source.url)).filter(Boolean) as Record<string, unknown>[];
      // Calendars often expose many separate event pages; crawl a wider first
      // page so the directory is not limited to just the first few entries.
      const detailLinks = eventLinks(html, source).slice(0, 30);
      const detailEvents = await Promise.all(detailLinks.map(async (link) => {
        try {
          const detailResponse = await fetch(link, {
            headers: { "user-agent": "EscapismLiteraryCalendar/1.0 (+https://escapism.top/events)", accept: "text/html,application/xhtml+xml" },
            signal: AbortSignal.timeout(8000),
          });
          if (!detailResponse.ok) return [];
          const detailHtml = (await detailResponse.text()).slice(0, 1_500_000);
          const poster = pageImage(detailHtml, link);
          return eventsFromHtml(detailHtml).map((item) => normalizeEvent(item, source, link, poster)).filter(Boolean) as Record<string, unknown>[];
        } catch { return []; /* A failed detail page does not block the rest of this source. */ }
      }));
      const events = [...found, ...detailEvents.flat()];
      return { source: source.name, count: events.length, events };
    } catch (error) {
      return { source: source.name, count: 0, events: [], error: error instanceof Error ? error.message.slice(0, 120) : "fetch_failed" };
    }
  }));
  const gathered = sourceResults.flatMap((source) => source.events);

  const unique = [...new Map(gathered.map((event) => [`${event.source_url}|${event.source_event_key}`, event])).values()];
  let imported = 0;
  if (unique.length) {
    const response = await fetch(`${projectUrl}/rest/v1/esc_literary_event_imports?on_conflict=source_url,source_event_key`, {
      method: "POST",
      headers: {
        apikey: serviceKey, authorization: `Bearer ${serviceKey}`,
        "content-type": "application/json", "content-profile": "public",
        prefer: "resolution=merge-duplicates,return=representation",
      },
      body: JSON.stringify(unique),
    });
    if (!response.ok) return send({ error: "event_import_failed", detail: (await response.text()).slice(0, 500), sources: sourceResults.map(({source,count,error})=>({source,count,error})) }, 502);
    imported = (await response.json()).length;
  }
  return send({ ok: true, sources: sourceResults.map(({ source, count, error }) => ({ source, count, ...(error ? { error } : {}) })), imported, scanned_at: new Date().toISOString() });
});
