import { createHash, randomBytes, timingSafeEqual } from "node:crypto";

export const TOKEN_BYTES = 32;
const HASH_PATTERN = /^[0-9a-f]{64}$/;

export type TokenPair = { token: string; tokenHash: string };

export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function createToken(): TokenPair {
  const token = randomBytes(TOKEN_BYTES).toString("hex");
  return { token, tokenHash: hashToken(token) };
}

export function verifyToken(token: string, tokenHash: string): boolean {
  if (typeof token !== "string" || !HASH_PATTERN.test(tokenHash)) return false;
  const candidate = Buffer.from(hashToken(token), "hex");
  const stored = Buffer.from(tokenHash, "hex");
  return candidate.length === stored.length && timingSafeEqual(candidate, stored);
}
