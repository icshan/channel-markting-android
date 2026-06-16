import { describe, expect, it } from "vitest";
import { createSessionToken, hashToken } from "./token.js";

describe("session tokens", () => {
  it("creates random bearer tokens and stable hashes", () => {
    const tokenA = createSessionToken();
    const tokenB = createSessionToken();

    expect(tokenA).not.toBe(tokenB);
    expect(hashToken(tokenA)).toHaveLength(64);
    expect(hashToken(tokenA)).toBe(hashToken(tokenA));
  });
});

