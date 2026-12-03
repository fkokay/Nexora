import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { permissionResourceLabels } from "./permissionResourceLabels";

describe("permission resource labels", () => {
  it("has a Turkish name for every resource in the platform permission catalog", () => {
    const catalog = readFileSync(resolve(process.cwd(), "../../src/Platform/AIERP.Platform.Application/PlatformPermissionCatalog.cs"), "utf8");
    const resources = [...catalog.matchAll(/new\("([^\"]+)",\s*"[^"]+",/g)].map((match) => match[1]);
    expect(resources.length).toBeGreaterThan(0);
    expect(resources.filter((code) => !permissionResourceLabels[code])).toEqual([]);
  });
});
