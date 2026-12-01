import { afterEach, expect, it, vi } from "vitest";
import { organicEntries, searchResearch } from "./search";
vi.mock("server-only", () => ({}));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const link = "https://www.bls.gov/news.release/cpi.nr0.htm";
const organic = { title: "<b>CPI</b>", link, snippet: "A   release", date: "Nov 2026", domain: "incorrect", aiOverview: "private" };
it("keeps organic web results in order, rejects unsafe links and ignores all summary blocks", async () => {
  vi.stubEnv("SERPER_API_KEY", "fixture-secret");
  const webLink = "https://www.example.com/music/releases";
  const archiveLink = "http://archive.example.org/collection";
  const payload = { answerBox: { title: "Answer box" }, knowledgeGraph: { title: "Knowledge graph" },
    peopleAlsoAsk: [{ title: "Related question" }], aiOverview: "AI summary",
    organic: [
      { title: "Music releases", link: webLink },
      null, {}, ...["javascript:void(0)", "data:text/html,unsafe", "//example.org", "https://x@bls.gov/news.release/cpi"]
        .map(link => ({ ...organic, link })),
      organic, organic, { ...organic, title: "Archive", link: archiveLink },
      { title: "University blog", link: "https://example.edu/blog" },
    ] };
  const fetcher = vi.fn().mockResolvedValue(Response.json(payload));
  vi.stubGlobal("fetch", fetcher);
  expect(await searchResearch("test")).toEqual({ offline: false, entries: [
    { title: "Music releases", link: webLink, domain: "example.com", snippet: "", date: null },
    { title: "CPI", link, domain: "bls.gov", snippet: "A release", date: "Nov 2026" },
    { title: "Archive", link: archiveLink, domain: "archive.example.org", snippet: "A release", date: "Nov 2026" },
    { title: "University blog", link: "https://example.edu/blog", domain: "example.edu", snippet: "", date: null },
  ] });
  expect(fetcher).toHaveBeenCalledWith("https://google.serper.dev/search", expect.objectContaining({
    method: "POST", headers: { "X-API-KEY": "fixture-secret", "Content-Type": "application/json" },
    body: JSON.stringify({ q: "test", gl: "us", hl: "en", num: 8 }),
  }));
  expect(organicEntries({ answerBox: organic, organic: [] })).toEqual([]);
});
it("projects all valid organic entries if the provider returns more than requested", () => {
  const items = Array.from({ length: 10 }, (_, index) => ({ title: `Result ${index}`, link: `https://example.com/${index}` }));
  expect(organicEntries({ organic: items }).map(entry => entry.title)).toEqual(items.map(item => item.title));
});
it("uses deterministic labeled offline examples only when the key is absent", async () => {
  vi.stubEnv("SERPER_API_KEY", "");
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  const first = await searchResearch("release");
  expect(first.offline).toBe(true);
  expect(first.entries.length).toBeGreaterThan(0);
  expect(await searchResearch("release")).toEqual(first);
  expect((await searchResearch('site:.gov intitle:"price index" -dataset')).entries).toHaveLength(1);
  expect((await searchResearch('site:.edu "research dataset"')).entries[0]?.domain).toBe("dataverse.harvard.edu");
  expect((await searchResearch("CPI -release")).entries).toEqual([]);
  expect(fetcher).not.toHaveBeenCalled();
  vi.stubEnv("SERPER_API_KEY", "fixture-secret");
  fetcher.mockResolvedValueOnce(new Response(null, { status: 500 })).mockResolvedValueOnce(Response.json({ answerBox: organic }));
  await expect(searchResearch("release")).rejects.toThrow();
  await expect(searchResearch("release")).rejects.toThrow();
});
