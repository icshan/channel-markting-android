import { createHmac, timingSafeEqual } from "node:crypto";

export type EvidenceSignatureInput = {
  taskItemId: string;
  requestId: string;
  attemptNo: number;
  status: string;
  evidencePayload: Record<string, unknown>;
};

export function signEvidence(input: EvidenceSignatureInput, secret: string) {
  const digest = createHmac("sha256", secret)
    .update(stableStringify(input))
    .digest("hex");
  return `hmac-sha256=${digest}`;
}

export function verifyEvidenceSignature(
  input: EvidenceSignatureInput,
  signature: string,
  secret: string,
) {
  const expected = signEvidence(input, secret);
  const expectedBuffer = Buffer.from(expected);
  const actualBuffer = Buffer.from(signature);
  return expectedBuffer.length === actualBuffer.length && timingSafeEqual(expectedBuffer, actualBuffer);
}

function stableStringify(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;

  const record = value as Record<string, unknown>;
  return `{${Object.keys(record)
    .sort()
    .map((key) => `${JSON.stringify(key)}:${stableStringify(record[key])}`)
    .join(",")}}`;
}
