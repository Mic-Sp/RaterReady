import { expect, it, vi } from "vitest";
import { EventEmitter } from "node:events";
import { Readable } from "node:stream";
import { publicAddress, readerUrl, extractReader, readSource } from "./reader";
const get = vi.hoisted(() => vi.fn());
vi.mock("node:https", () => ({ get }));
vi.mock("server-only", () => ({}));

it("accepts public web sources and rejects private or special-use addresses", () => {
  expect(readerUrl("https://example.org/article").hostname).toBe("example.org");
  for (const url of ["file:///article", "http://localhost", "http://foo.localhost", "http://127.1", "http://[::1]",
    "https://user@example.org", "http://10.2.3.4", "http://169.254.10.1", "http://[::ffff:127.0.0.1]"]) {
    expect(() => readerUrl(url)).toThrow();
  }
  for (const ip of ["192.168.1.2", "172.16.0.3", "fe80::1", "fd00::3", "2002::1"]) expect(publicAddress(ip)).toBe(false);
  expect(publicAddress("8.8.8.8")).toBe(true);
  expect(publicAddress("2606:4700:4700::1111")).toBe(true);
});
it("extracts readable paragraphs and headings, drops chrome and truncates long text", () => {
  expect(extractReader('<nav>menu</nav><main><article><h1>Read &amp; learn</h1><p>Real <b>text</b>.</p><script>secret</script><style>secret</style><aside>ad</aside></article></main>').blocks)
    .toEqual([{ kind: "heading", text: "Read & learn" }, { kind: "paragraph", text: "Real text." }]);
  const long = extractReader("<p>" + "words ".repeat(4000) + "</p>");
  expect(long.truncated).toBe(true);
  expect(long.blocks[0].text.length).toBeLessThanOrEqual(18000);
});

it("rejects redirect destinations under the same public-host policy", () => {
  const base = readerUrl("https://example.org/article");
  expect(readerUrl("../news", base).href).toBe("https://example.org/news");
  expect(() => readerUrl("//localhost/private", base)).toThrow();
});

it.each([
  [403, "text/html", "restricted"],
  [200, "application/pdf", "document"],
  [200, "text/html", "x".repeat(524289)],
] as const)("declines a publisher response with status %s and type %s", async (statusCode, type, body) => {
  const response = Object.assign(Readable.from([Buffer.from(body)]), { statusCode, headers: { "content-type": type } });
  get.mockImplementationOnce((_url, _options, receive) => {
    receive(response);
    return new EventEmitter();
  });
  await expect(readSource("https://example.org/document")).rejects.toThrow();
  expect(response.destroyed).toBe(true);
});
