// Bound the raw multipart envelope before the framework parses FormData.
const DEFAULT_LIMIT = 17 * 1024 * 1024;
const DEFAULT_TIMEOUT = 15000;

export function createMultipartGuard(limit = DEFAULT_LIMIT, timeout = DEFAULT_TIMEOUT) {
  let active = false;
  const reject = (status: number) =>
    new Response("Multipart request rejected", {
      status,
      headers: { "Cache-Control": "private, no-store" },
    });

  return async (request: Request, next: (request: Request) => Promise<Response>) => {
    const type = request.headers.get("content-type") ?? "";
    if (!/^multipart\/form-data(?:\s*;|$)/i.test(type.trim())) return next(request);
    const length = request.headers.get("content-length");
    if (length !== null && (!/^\d+$/.test(length) || Number(length) > limit)) return reject(413);
    const encoding = request.headers.get("content-encoding");
    if (encoding && encoding.toLowerCase() !== "identity") return reject(415);
    if (active) return reject(429);
    if (!request.body) return reject(400);
    active = true;
    const reader = request.body.getReader();
    let timer: ReturnType<typeof setTimeout> | undefined;
    let complete = false;
    try {
      const deadline = new Promise<never>((_, fail) => {
        timer = setTimeout(() => fail(new Error("Multipart timeout")), timeout);
      });
      const chunks: Uint8Array<ArrayBuffer>[] = [];
      let size = 0;
      try {
        for (;;) {
          const { done, value } = await Promise.race([reader.read(), deadline]);
          if (done) {
            complete = true;
            break;
          }
          size += value.byteLength;
          if (size > limit) return reject(413);
          chunks.push(new Uint8Array(value));
        }
      } catch {
        return reject(408);
      } finally {
        clearTimeout(timer);
      }
      if (length !== null && Number(length) !== size) return reject(400);
      const headers = new Headers(request.headers);
      headers.set("content-length", String(size));
      // Framework request adapters may not have native Undici internal slots.
      const bounded = new Request(request.url, {
        method: request.method,
        headers,
        body: new Blob(chunks),
        signal: request.signal,
      });
      const response = await next(bounded);
      const responseHeaders = new Headers(response.headers);
      responseHeaders.set("Cache-Control", "private, no-store");
      return new Response(response.body, {
        status: response.status,
        statusText: response.statusText,
        headers: responseHeaders,
      });
    } finally {
      if (!complete) void reader.cancel().catch(() => {});
      active = false;
    }
  };
}

export const guardMultipart = createMultipartGuard();
