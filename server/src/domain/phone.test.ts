import { describe, expect, it } from "vitest";
import { countryCodeFromE164, normalizePhone, phoneHash } from "./phone.js";

describe("phone helpers", () => {
  it("normalizes numbers and strips formatting", () => {
    expect(normalizePhone("+880 1356-044429")).toBe("+8801356044429");
  });

  it("rejects invalid length", () => {
    expect(() => normalizePhone("123")).toThrow();
  });

  it("hashes normalized numbers", () => {
    expect(phoneHash("+8801356044429")).toHaveLength(64);
  });

  it("extracts a coarse country code prefix", () => {
    expect(countryCodeFromE164("+8801356044429")).toBe("880");
  });
});

