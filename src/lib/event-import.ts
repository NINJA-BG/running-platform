// Reads an event page's own public metadata (schema.org Event JSON-LD, Open Graph, <title>)
// so an organizer can paste a link instead of typing. Pure: no network here.

export type ImportedEvent = {
  name: string | null;
  description: string | null;
  start_at: string | null; // ISO
  end_at: string | null;
  location_name: string | null;
  image: string | null; // absolute URL
  distances: number[]; // km
  url: string;
};

// Sites whose terms forbid automated access or republishing their event data without written permission.
export const BLOCKED_HOSTS = ["runlah.com"];
export function isBlockedHost(host: string) {
  const h = host.toLowerCase().replace(/^www\./, "");
  return BLOCKED_HOSTS.some((b) => h === b || h.endsWith("." + b));
}

const decode = (s: string) =>
  s.replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(+n))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ").replace(/&amp;/g, "&");
const clean = (s: unknown, max = 5000) => (typeof s === "string" ? decode(s).replace(/<[^>]+>/g, " ").replace(/[ \t]+/g, " ").trim().slice(0, max) || null : null);

function meta(html: string, key: string) {
  const re = new RegExp(`<meta[^>]+(?:property|name)=["']${key}["'][^>]*>`, "i");
  const tag = re.exec(html)?.[0];
  return tag ? /content=["']([^"']*)["']/i.exec(tag)?.[1] ?? null : null;
}

function jsonLdEvents(html: string): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  for (const m of html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    let data: unknown;
    try { data = JSON.parse(m[1].trim()); } catch { continue; }
    const walk = (x: unknown) => {
      if (Array.isArray(x)) return x.forEach(walk);
      if (!x || typeof x !== "object") return;
      const o = x as Record<string, unknown>;
      const t = o["@type"];
      const types = Array.isArray(t) ? t : [t];
      if (types.some((y) => typeof y === "string" && /Event$/.test(y))) out.push(o);
      if (o["@graph"]) walk(o["@graph"]);
    };
    walk(data);
  }
  return out;
}

function iso(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const t = Date.parse(v);
  if (Number.isNaN(t)) return null;
  // A bare date means a local Thai day: 06:00 Bangkok.
  return /^\d{4}-\d{2}-\d{2}$/.test(v) ? new Date(Date.parse(v + "T06:00:00+07:00")).toISOString() : new Date(t).toISOString();
}

/** Race distances named in text: "5K", "10 km", "21.1 กม.", "Half Marathon", "มาราธอน". */
export function findDistances(text: string): number[] {
  const set = new Set<number>();
  for (const m of text.matchAll(/(?<![\d.])(\d{1,3}(?:\.\d{1,3})?)\s*(?:k\b|km\b|กม\.?|กิโล)/gi)) {
    const n = parseFloat(m[1]);
    if (n >= 1 && n <= 250) set.add(n);
  }
  if (/half[\s-]?marathon|ฮาล์ฟ\s?มาราธอน/i.test(text)) set.add(21.1);
  if (/(?<!half[\s-]?)(?<!ฮาล์ฟ\s?)(?:\bfull\s+marathon\b|\bmarathon\b|มาราธอน)/i.test(text.replace(/half[\s-]?marathon|ฮาล์ฟ\s?มาราธอน/gi, ""))) set.add(42.195);
  return [...set].sort((a, b) => a - b).slice(0, 8);
}

export function parseEventHtml(html: string, pageUrl: string): ImportedEvent {
  const ev = jsonLdEvents(html)[0] ?? {};
  const abs = (u: string | null) => { if (!u) return null; try { const x = new URL(decode(u), pageUrl); return x.protocol === "https:" || x.protocol === "http:" ? x.toString() : null; } catch { return null; } };
  const img = ev.image;
  const imgUrl = typeof img === "string" ? img : Array.isArray(img) ? (typeof img[0] === "string" ? img[0] : (img[0] as { url?: string })?.url) : (img as { url?: string } | undefined)?.url;
  const loc = ev.location as Record<string, unknown> | string | undefined;
  const locName = typeof loc === "string" ? loc : loc ? [loc.name, typeof loc.address === "string" ? loc.address : (loc.address as Record<string, unknown> | undefined)?.addressLocality].filter((x) => typeof x === "string" && x).join(", ") : null;
  const title = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? null;
  const name = clean(ev.name, 160) ?? clean(meta(html, "og:title"), 160) ?? clean(title, 160);
  const description = clean(ev.description) ?? clean(meta(html, "og:description")) ?? clean(meta(html, "description"));
  return {
    name,
    description,
    start_at: iso(ev.startDate),
    end_at: iso(ev.endDate),
    location_name: clean(locName, 200),
    image: abs(imgUrl ?? null) ?? abs(meta(html, "og:image")) ?? abs(meta(html, "twitter:image")),
    distances: findDistances([name, description, clean(html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " "), 20000)].filter(Boolean).join(" ")),
    url: pageUrl,
  };
}
