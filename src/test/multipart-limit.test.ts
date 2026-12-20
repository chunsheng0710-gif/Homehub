// @vitest-environment node

import { describe, expect, it, vi } from "vitest";
import { createMultipartGuard } from "@/lib/multipart-limit.server";

const request = (body: string, headers: Record<string, string> = {}) =>
  new Request("http://localhost/test", {
    method: "POST",
    headers: { "content-type": "multipart/form-data; boundary=test", ...headers },
    body,
  });

describe("raw multipart request guard", () => {
  it("rejects declared and actual excess before forwarding", async () => {
    const guard = createMultipartGuard(8);
    const next = vi.fn(async () => new Response("ok"));
    expect((await guard(request("a", { "content-length": "9" }), next)).status).toBe(413);
    expect((await guard(request("123456789"), next)).status).toBe(413);
    expect((await guard(request("abc", { "content-length": "2" }), next)).status).toBe(400);
    expect((await guard(request("abc", { "content-encoding": "gzip" }), next)).status).toBe(415);
    expect(next).not.toHaveBeenCalled();
  });

  it("forwards exact bounded bytes and prevents caching", async () => {
    const guard = createMultipartGuard(8);
    const response = await guard(request("12345678"), async (bounded) => {
      expect(await bounded.text()).toBe("12345678");
      return new Response("ok");
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("rebuilds a framework request adapter without native Request internal slots", async () => {
    const guard = createMultipartGuard(8);
    const original = request("abc", {
      authorization: "Bearer synthetic",
      origin: "http://localhost",
    });
    const adapter = Object.create(Request.prototype) as Request;
    for (const key of ["url", "method", "headers", "body", "signal"] as const) {
      Object.defineProperty(adapter, key, { value: original[key] });
    }
    const response = await guard(adapter, async (bounded) => {
      expect(bounded.url).toBe(original.url);
      expect(bounded.method).toBe("POST");
      expect(bounded.headers.get("authorization")).toBe("Bearer synthetic");
      expect(bounded.headers.get("origin")).toBe("http://localhost");
      expect(bounded.headers.get("content-type")).toBe(original.headers.get("content-type"));
      expect(await bounded.text()).toBe("abc");
      return new Response("ok");
    });
    expect(response.status).toBe(200);
    expect(response.headers.get("cache-control")).toBe("private, no-store");
  });

  it("rejects concurrent multipart work and permits the next request after completion", async () => {
    const guard = createMultipartGuard(8);
    let finish!: (response: Response) => void;
    const first = guard(request("a"), () => new Promise((resolve) => (finish = resolve)));
    expect((await guard(request("b"), async () => new Response("ok"))).status).toBe(429);
    await vi.waitFor(() => expect(finish).toBeTypeOf("function"));
    finish(new Response("ok"));
    expect((await first).status).toBe(200);
    expect((await guard(request("c"), async () => new Response("ok"))).status).toBe(200);
  });

  it("times out a stalled body without forwarding it", async () => {
    const guard = createMultipartGuard(8, 20);
    const stream = new ReadableStream<Uint8Array>({
      start() {},
    });
    const stalled = new Request("http://localhost/test", {
      method: "POST",
      headers: { "content-type": "multipart/form-data; boundary=test" },
      body: stream,
      ...{ duplex: "half" },
    });
    const next = vi.fn(async () => new Response("ok"));
    expect((await guard(stalled, next)).status).toBe(408);
    expect(next).not.toHaveBeenCalled();
    expect((await guard(request("a"), next)).status).toBe(200);
  });
});
