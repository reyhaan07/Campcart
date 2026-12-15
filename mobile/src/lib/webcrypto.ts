/**
 * React Native has no WebCrypto, so supabase-js falls back to the weaker "plain" PKCE method.
 * Provide the two pieces it needs (crypto.getRandomValues, crypto.subtle.digest SHA-256) from
 * expo-crypto, so OAuth uses the S256 code challenge. Must load before supabase-js is used.
 */
import * as ExpoCrypto from "expo-crypto";

type Subtle = { digest: (algorithm: string | { name: string }, data: BufferSource) => Promise<ArrayBuffer> };
const g = globalThis as unknown as { crypto?: { getRandomValues?: unknown; subtle?: Subtle } };

g.crypto = g.crypto ?? {};
if (typeof g.crypto.getRandomValues !== "function") {
  g.crypto.getRandomValues = ExpoCrypto.getRandomValues;
}
if (!g.crypto.subtle) {
  g.crypto.subtle = {
    digest: (algorithm, data) => {
      const name = typeof algorithm === "string" ? algorithm : algorithm.name;
      if (name.toUpperCase() !== "SHA-256") return Promise.reject(new Error(`Unsupported digest: ${name}`));
      return ExpoCrypto.digest(ExpoCrypto.CryptoDigestAlgorithm.SHA256, data);
    },
  };
}
