import type { z } from "zod";

/** Bound JSON bodies while streaming, including requests without a Content-Length header. */
export async function readSmallJson<T>(request: Request, schema: z.ZodType<T>, maxBytes = 1024) {
  if (Number(request.headers.get("content-length")) > maxBytes) return 413;
  const reader = request.body?.getReader();
  if (!reader) return 400;
  const bytes = new Uint8Array(maxBytes);
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      if (length + value.byteLength > maxBytes) {
        await reader.cancel();
        return 413;
      }
      bytes.set(value, length);
      length += value.byteLength;
    }
    const parsed = schema.safeParse(JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(bytes.subarray(0, length))));
    return parsed.success ? parsed.data : 400;
  } catch {
    return 400;
  } finally {
    reader.releaseLock();
  }
}
