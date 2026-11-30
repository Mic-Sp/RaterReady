import "server-only";
import { lookup } from "node:dns/promises";
import { get as httpGet, type RequestOptions, type IncomingMessage } from "node:http";
import { get as httpsGet } from "node:https";
import { BlockList, isIP } from "node:net";
import { parse, type DefaultTreeAdapterTypes } from "parse5";

const special = new BlockList();
for (const cidr of ["0.0.0.0/8","10.0.0.0/8","100.64.0.0/10","127.0.0.0/8","169.254.0.0/16","172.16.0.0/12",
  "192.0.0.0/24","192.0.2.0/24","192.88.99.0/24","192.168.0.0/16","198.18.0.0/15","198.51.100.0/24",
  "203.0.113.0/24","224.0.0.0/4","240.0.0.0/4","2001::/23","2001:db8::/32","2002::/16","3fff::/20"]) {
  const [address, bits] = cidr.split("/");
  special.addSubnet(address, Number(bits), isIP(address) === 6 ? "ipv6" : "ipv4");
}

/** Accept public IPv4 and ordinary global-unicast IPv6, excluding special-purpose networks. */
export function publicAddress(address: string) {
  const family = isIP(address);
  if (family === 4) return !special.check(address, "ipv4");
  return family === 6 && /^[23]/i.test(address) && !special.check(address, "ipv6");
}

/** Validate each hop before connecting, including normalized numeric IP literals. */
export function readerUrl(value: string, base?: URL) {
  const url = new URL(value, base);
  const host = url.hostname.replace(/^\[|\]$/g, "").replace(/\.$/, "");
  if (!["https:", "http:"].includes(url.protocol) || url.username || url.password || url.port ||
    (isIP(host) ? !publicAddress(host) : !host.includes(".") || /(?:^|\.)(?:localhost|local|internal)$/.test(host))) {
    throw new Error("Invalid source.");
  }
  return url;
}

type Node = DefaultTreeAdapterTypes.Node;
const skipped = new Set("head header script style nav aside footer form template noscript iframe svg canvas button dialog".split(" "));
const boundaries = new Set("body main section article div p li br blockquote pre tr".split(" "));
export type ReaderBlock = { kind: "heading" | "paragraph"; text: string };

/** Parse inert HTML, prefer article/main content and return bounded, text-only blocks. */
export function extractReader(html: string) {
  const doc = parse(html);
  const pending: Node[] = [doc];
  let root: Node = doc;
  function hidden(node: Node) {
    return "tagName" in node && (skipped.has(node.tagName) || node.attrs.some(a => a.name === "hidden" ||
      (a.name === "aria-hidden" && a.value === "true") || (a.name === "role" && ["navigation","banner","contentinfo"].includes(a.value))));
  }
  while (pending.length) {
    const node = pending.pop()!;
    if (hidden(node)) continue;
    if ("tagName" in node && node.tagName === "article") { root = node; break; }
    if ("tagName" in node && node.tagName === "main") root = node;
    if ("childNodes" in node) for (let i = node.childNodes.length - 1; i >= 0; i--) pending.push(node.childNodes[i]);
  }
  const blocks: ReaderBlock[] = [];
  let parts: string[] = [], length = 0, truncated = false;
  let kind: ReaderBlock["kind"] = "paragraph";
  function flush() {
    const text = parts.join("").replace(/\s+/g, " ").trim();
    parts = [];
    if (!text || truncated) return;
    const room = 18000 - length;
    if (text.length > room || blocks.length >= 250) {
      const cut = text.slice(0, room - 1).replace(/\S+$/, "").trimEnd();
      if (room > 1 && cut && blocks.length < 250) blocks.push({ kind, text: cut + "…" });
      truncated = true;
    } else { blocks.push({ kind, text }); length += text.length; }
  }
  function walk(node: Node, depth: number) {
    if (truncated || depth > 128 || hidden(node)) return;
    if ("value" in node) { parts.push(node.value); return; }
    if (!("childNodes" in node)) return;
    const tag = "tagName" in node ? node.tagName : "";
    const heading = /^h[1-6]$/.test(tag);
    const boundary = heading || boundaries.has(tag);
    if (boundary) flush();
    if (heading) kind = "heading";
    for (const child of node.childNodes) walk(child, depth + 1);
    if (boundary) flush();
    if (heading) kind = "paragraph";
  }
  walk(root, 0);
  flush();
  return { blocks, truncated };
}

// Node connects to the vetted address from this lookup. TLS still verifies the original hostname.
function connect(url: URL, signal: AbortSignal) {
  const get = url.protocol === "https:" ? httpsGet : httpGet;
  return new Promise<IncomingMessage>((resolve, reject) => {
    const options: RequestOptions & { autoSelectFamily: false } = { signal, agent: false, autoSelectFamily: false, headers: { Accept: "text/html", "Accept-Encoding": "identity" },
      lookup(host, _options, callback) {
        lookup(host, { all: true }).then(rows => {
          if (!rows.length || rows.some(row => !publicAddress(row.address))) throw new Error("Unavailable address.");
          const address = rows.find(row => row.family === 4) ?? rows[0];
          callback(null, address.address, address.family);
        }).catch(error => callback(error, "", 0));
      },
    };
    get(url, options, resolve).on("error", reject);
  });
}

/** Follow at most three vetted redirects within one deadline and a 512 KiB HTML budget. */
export async function readSource(value: string) {
  const signal = AbortSignal.timeout(6000);
  let url = readerUrl(value);
  for (let hop = 0; hop <= 3; hop++) {
    const response = await connect(url, signal);
    try {
      if ([301,302,303,307,308].includes(response.statusCode ?? 0) && response.headers.location) {
        url = readerUrl(response.headers.location, url);
        continue;
      }
      if (response.statusCode !== 200 || !/^text\/html(?:\s*;|$)/i.test(response.headers["content-type"] ?? "") ||
        !["identity", undefined].includes(response.headers["content-encoding"])) throw new Error("Unavailable source.");
      const chunks: Buffer[] = [];
      let bytes = 0;
      for await (const chunk of response) {
        bytes += chunk.length;
        if (bytes > 524288) throw new Error("Source too large.");
        chunks.push(chunk);
      }
      const result = extractReader(Buffer.concat(chunks).toString("utf8"));
      if (!result.blocks.length) throw new Error("No readable text.");
      return result;
    } finally { response.destroy(); }
  }
  throw new Error("Too many redirects.");
}
