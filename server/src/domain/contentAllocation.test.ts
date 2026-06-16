import { describe, expect, it } from "vitest";
import { pickContentVersion } from "./contentAllocation.js";

describe("pickContentVersion", () => {
  it("uses configured weights deterministically", () => {
    const versions = [
      { id: "a", allocationWeight: 2 },
      { id: "b", allocationWeight: 1 },
    ];

    expect(pickContentVersion(versions, 0).id).toBe("a");
    expect(pickContentVersion(versions, 1).id).toBe("a");
    expect(pickContentVersion(versions, 2).id).toBe("b");
    expect(pickContentVersion(versions, 3).id).toBe("a");
  });
});

