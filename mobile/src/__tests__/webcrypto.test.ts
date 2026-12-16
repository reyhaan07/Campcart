import { describe, expect, it, jest } from "@jest/globals";

jest.mock("expo-crypto", () => ({
  CryptoDigestAlgorithm: { SHA256: "SHA-256" },
  getRandomValues: (a: Uint8Array) => a.fill(7),
  digest: async () => new Uint8Array([1, 2, 3]).buffer,
}));

describe("webcrypto polyfill", () => {
  it("adds SHA-256 subtle.digest and rejects other algorithms", async () => {
    const g = globalThis as unknown as { crypto?: { subtle?: unknown } };
    const saved = g.crypto;
    g.crypto = {};
     
    jest.isolateModules(() => { require("@/lib/webcrypto"); });
    const c = g.crypto as unknown as { subtle: { digest: (a: string, d: Uint8Array) => Promise<ArrayBuffer> } };
    expect(new Uint8Array(await c.subtle.digest("SHA-256", new Uint8Array([9])))).toEqual(new Uint8Array([1, 2, 3]));
    await expect(c.subtle.digest("SHA-1", new Uint8Array([9]))).rejects.toThrow("Unsupported digest");
    g.crypto = saved;
  });
});

describe("webcrypto polyfill in a browser", () => {
  it("leaves a read-only window.crypto alone", () => {
    const g = globalThis as unknown as Record<string, unknown>;
    const original = Object.getOwnPropertyDescriptor(globalThis, "crypto");
    const browserCrypto = { getRandomValues: () => null, subtle: { digest: () => Promise.resolve(new ArrayBuffer(0)) } };
    Object.defineProperty(globalThis, "crypto", { get: () => browserCrypto, configurable: true });
    try {
      expect(() => jest.isolateModules(() => { require("@/lib/webcrypto"); })).not.toThrow();
      expect(g.crypto).toBe(browserCrypto);
    } finally {
      if (original) Object.defineProperty(globalThis, "crypto", original); else delete g.crypto;
    }
  });
});
