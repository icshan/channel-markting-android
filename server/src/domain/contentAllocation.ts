export type WeightedContentVersion = {
  id: string;
  allocationWeight: number;
};

export function pickContentVersion(
  versions: WeightedContentVersion[],
  sequenceNo: number,
): WeightedContentVersion {
  if (!versions.length) {
    throw new Error("Campaign has no active content versions.");
  }
  const totalWeight = versions.reduce((sum, version) => sum + version.allocationWeight, 0);
  if (totalWeight <= 0) {
    throw new Error("Campaign content versions must have positive weights.");
  }
  let cursor = sequenceNo % totalWeight;
  for (const version of versions) {
    if (cursor < version.allocationWeight) return version;
    cursor -= version.allocationWeight;
  }
  return versions[versions.length - 1]!;
}

