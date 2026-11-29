import type { WorkspaceTestDiscovery } from "./types";

const excludedSegment = /^(deploy|artifacts)$/i;
const excludedName = /(sandbox-package-cache|acceptance|fixture)/i;
export function isRecommendedTestTarget(path: string) {
  const parts = path.replaceAll("\\", "/").split("/").filter(Boolean);
  return !parts.some((part) => excludedSegment.test(part) || excludedName.test(part));
}

export function recommendTestTarget(
  targets: WorkspaceTestDiscovery["targets"],
  changedPaths: string[] = [],
) {
  const candidates = targets.filter((target) => target.canTest !== false && isRecommendedTestTarget(target.path));
  const tokens = (value: string) => value.toLowerCase().replaceAll("\\", "/").split(/[^a-z0-9]+/).filter((part) => part.length > 1);
  const changed = changedPaths.flatMap(tokens);
  return [...candidates].sort((a, b) => {
    const score = (path: string) => tokens(path).reduce((sum, token) => sum + (changed.includes(token) ? token.length : 0), 0);
    return score(b.path) - score(a.path) || a.path.localeCompare(b.path);
  })[0];
}
