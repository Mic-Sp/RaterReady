// Stub only the provider transport so browser tests exercise the real research API and organic projection.
const originalFetch = globalThis.fetch;
globalThis.fetch = (input, init) => {
  const url = new URL(input instanceof Request ? input.url : input);
  if (url.origin !== "https://google.serper.dev") return originalFetch(input, init);
  if (url.pathname !== "/search" || init?.method !== "POST" || new Headers(init.headers).get("X-API-KEY") !== "browser-test-only") {
    throw new Error("Unexpected Serper provider request.");
  }
  const { q } = JSON.parse(init.body);
  const organic = /CPI|consumer price index/i.test(q) ? [
    { title: "Consumer Price Index release", link: "https://www.bls.gov/news.release/cpi.nr0.htm" },
  ] : q === "test" ? [
    { title: "General web result", link: "https://www.example.com/reference", snippet: "A public reference." },
    { title: "Organization result", link: "https://example.org/archive", snippet: "An organization archive." },
  ] : [];
  return Promise.resolve(Response.json({
    organic,
    answerBox: { title: "Answer box sentinel" },
    knowledgeGraph: { title: "Knowledge graph sentinel" },
    peopleAlsoAsk: [{ title: "Related question sentinel" }],
    aiOverview: { text: "AI overview sentinel" },
  }));
};

// Only the test publisher's response is simulated. The real reader route extracts its content.
const https = process.getBuiltinModule("node:https");
const { Readable } = process.getBuiltinModule("node:stream");
const { EventEmitter } = process.getBuiltinModule("node:events");
const originalGet = https.get;
https.get = function (url, options, callback) {
  if (String(url) !== "https://www.bls.gov/news.release/cpi.nr0.htm") return originalGet.apply(this, arguments);
  const response = Readable.from([Buffer.from("<article><h1>Price statistics</h1><p>Sample source text for the exam reader.</p></article>")]);
  response.statusCode = 200;
  response.headers = { "content-type": "text/html" };
  queueMicrotask(() => callback(response));
  return new EventEmitter();
};
process.getBuiltinModule("node:module").syncBuiltinESMExports();
