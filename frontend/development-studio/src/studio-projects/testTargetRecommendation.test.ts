import { describe, expect, it } from "vitest";
import { isRecommendedTestTarget, recommendTestTarget } from "./testTargetRecommendation";

const target = (path: string) => ({ path, ecosystem: "Node.js", evidence: "manifest", suggestedCommand: "node --test", canTest: true });
describe("test target recommendations", () => {
  it("selects the closest test project and never recommends deployment or fixture paths", () => {
    const targets = [target("deploy/docker/sandbox-package-cache-acceptance/package.json"), target("src/core/package.json"), target("src/web/package.json"), target("artifacts/test/fixtures/package.json")];
    expect(recommendTestTarget(targets, ["src/web/Button.tsx"])?.path).toBe("src/web/package.json");
    expect(targets.filter((item) => !isRecommendedTestTarget(item.path)).map((item) => item.path)).toEqual(["deploy/docker/sandbox-package-cache-acceptance/package.json", "artifacts/test/fixtures/package.json"]);
  });
});
