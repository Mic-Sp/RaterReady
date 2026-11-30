import "server-only";

export type ResearchEntry = { title: string; link: string; domain: string; snippet: string; date: string | null };

// Organic ranking alone says nothing about provenance. Accept record collections from the issuing
// publisher, rather than every page on a .gov/.edu domain (which can include commentary and blogs).
const collections: Record<string, RegExp> = {
  "bls.gov": /^\/(?:news\.release|opub\/ted)\//,
  "census.gov": /^\/(?:data\/tables|library\/publications|newsroom\/press-releases)\//,
  "nasa.gov": /^\/(?:news-release|missions)\//,
  "usgs.gov": /^\/(?:data|publications)\//,
  "data.nasa.gov": /^\/dataset\//,
  "dspace.mit.edu": /^\/handle\/1721\.1\//,
  "dataverse.harvard.edu": /^\/dataset\.xhtml$/,
  "sec.gov": /^\/Archives\/edgar\/data\//,
  "federalregister.gov": /^\/documents\//,
  "ietf.org": /^\/rfc\/rfc\d+/,
  "rfc-editor.org": /^\/rfc\/rfc\d+/,
  "ap.org": /^\/media-center\/press-releases\//,
};
const fixture = { organic: [
  { title: "Consumer Price Index release", link: "https://www.bls.gov/news.release/cpi.nr0.htm",
    date: "November 2026", snippet: "Offline example of a Consumer Price Index (CPI) release from the Bureau of Labor Statistics." },
  { title: "Harvard Dataverse research dataset", link: "https://dataverse.harvard.edu/dataset.xhtml?persistentId=doi:10.7910/DVN/DEMO",
    snippet: "Offline example of a university dataset record." },
] };

function record(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function plain(value: unknown, limit: number) {
  return typeof value === "string" ? value.replace(/<[^>]*>/g, "").replace(/[\u202a-\u202e\u2066-\u2069]/gu, "")
    .replace(/\s+/g, " ").trim().slice(0, limit) : "";
}

/** Project only public organic record fields. Publisher identity comes from the parsed link, never provider labels. */
export function organicEntries(payload: unknown): ResearchEntry[] {
  const { organic } = record(payload);
  if (!Array.isArray(organic)) throw new Error("Organic results unavailable.");
  const results: ResearchEntry[] = [];
  const seen = new Set<string>();
  for (const item of organic) {
    const row = record(item);
    if (typeof row.link !== "string" || row.link.length > 2048) continue;
    let url: URL;
    try { url = new URL(row.link); } catch { continue; }
    const domain = url.hostname.toLowerCase().replace(/^www\./, "");
    if (url.protocol !== "https:" || url.username || url.password || url.port || !Object.hasOwn(collections, domain)
      || !collections[domain].test(url.pathname) || seen.has(url.href)) continue;
    const title = plain(row.title, 250);
    if (!title) continue;
    results.push({ title, link: url.href, domain, snippet: plain(row.snippet, 900), date: plain(row.date, 80) || null });
    seen.add(url.href);
    if (results.length === 8) break;
  }
  return results;
}

// Apply the five teaching operators to the tiny offline corpus so chips give observable feedback.
function offlineEntries(query: string) {
  const terms = query.toLowerCase().match(/(?:[^\s"]+|"[^"]*")+/g) ?? [];
  return organicEntries(fixture).filter(entry => {
    const title = entry.title.toLowerCase();
    const text = [title, entry.snippet, entry.domain].join(" ").toLowerCase();
    return terms.every(raw => {
      const term = raw.replaceAll('"', "");
      if (term.startsWith("site:")) {
        const site = term.slice(5).replace(/^\./, "");
        return entry.domain === site || entry.domain.endsWith("." + site);
      }
      if (term.startsWith("intitle:")) return title.includes(term.slice(8));
      if (term.startsWith("-")) return !text.includes(term.slice(1));
      return text.includes(term);
    });
  });
}

/** Search with the server secret or return a fixed, visibly labeled sample when offline. Never forward provider errors. */
export async function searchResearch(q: string) {
  const key = process.env.SERPER_API_KEY?.trim();
  if (!key) return { offline: true, entries: offlineEntries(q) };
  const response = await fetch("https://google.serper.dev/search", { method: "POST", cache: "no-store", redirect: "error",
    headers: { "X-API-KEY": key, "Content-Type": "application/json" },
    body: JSON.stringify({ q, gl: "us", hl: "en", num: 8 }), signal: AbortSignal.timeout(6500) });
  if (!response.ok) throw new Error("Search unavailable.");
  return { offline: false, entries: organicEntries(await response.json()) };
}
