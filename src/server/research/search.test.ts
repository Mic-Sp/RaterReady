import { afterEach, expect, it, vi } from "vitest";
import { organicEntries, searchResearch } from "./search";
vi.mock("server-only", () => ({}));
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); });

const link = "https://www.bls.gov/news.release/cpi.nr0.htm";
const organic = { title: "<b>CPI</b>", link, snippet: "A   release", date: "Nov 2026", domain: "incorrect", aiOverview: "private" };
it("extracts exactly the organic publisher fields, rejects unsafe links and ignores all summary blocks", async () => {
  vi.stubEnv("SERPER_API_KEY", "fixture-secret");
  const payload = { answerBox: organic, knowledgeGraph: organic, peopleAlsoAsk: [organic], aiOverview: "private",
    organic: [null, {}, ...["javascript:void(0)", "https://bls.gov.evil.test/news.release/cpi",
      "https://x@bls.gov/news.release/cpi", "https://bls.gov/blog/summary", "https://example.edu/blog"].map(link => ({ ...organic, link })), organic, organic] };
  const fetcher = vi.fn().mockResolvedValue(Response.json(payload));
  vi.stubGlobal("fetch", fetcher);
  expect(await searchResearch("CPI site:.gov")).toEqual({ offline: false, entries: [
    { title: "CPI", link, domain: "bls.gov", snippet: "A release", date: "Nov 2026" },
  ] });
  expect(fetcher).toHaveBeenCalledWith("https://google.serper.dev/search", expect.objectContaining({
    method: "POST", headers: { "X-API-KEY": "fixture-secret", "Content-Type": "application/json" },
    body: JSON.stringify({ q: "CPI site:.gov", gl: "us", hl: "en", num: 8 }),
  }));
  expect(organicEntries({ answerBox: organic, organic: [] })).toEqual([]);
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
