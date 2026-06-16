import { describe, expect, it } from "vitest";
import { signEvidence, verifyEvidenceSignature } from "./evidenceSignature.js";

describe("evidence signature", () => {
  const input = {
    taskItemId: "task-item-1",
    requestId: "request-1",
    attemptNo: 1,
    status: "SENT",
    evidencePayload: {
      deviceTime: "2026-06-11T08:00:00.000Z",
      nested: { b: 2, a: 1 },
    },
  };

  it("signs and verifies stable payloads", () => {
    const signature = signEvidence(input, "secret-secret-secret");
    expect(verifyEvidenceSignature(input, signature, "secret-secret-secret")).toBe(true);
  });

  it("rejects tampered payloads", () => {
    const signature = signEvidence(input, "secret-secret-secret");
    expect(
      verifyEvidenceSignature(
        { ...input, evidencePayload: { ...input.evidencePayload, deviceTime: "tampered" } },
        signature,
        "secret-secret-secret",
      ),
    ).toBe(false);
  });
});
