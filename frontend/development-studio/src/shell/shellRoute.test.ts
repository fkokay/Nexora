import { describe, expect, it } from "vitest";
import { resolveShellRoute, routeHash } from "./shellRoute";

const all = ["admin", "developer", "consultant"] as const;

describe("resolveShellRoute", () => {
  it("redirects legacy tool hashes to the unified rules page", () => {
    expect(resolveShellRoute("#tool-workflows", "consultant", ["consultant"])).toEqual({
      role: "consultant", route: { section: "rules" },
    });
    expect(resolveShellRoute("#tool-business-rules", "consultant", ["consultant"]).route).toEqual({ section: "rules" });
    expect(resolveShellRoute("#tool-document-rules", "consultant", ["consultant"]).route).toEqual({ section: "rules" });
  });
  it("falls back to the first tab for an unknown or missing tab", () => {
    expect(resolveShellRoute("#screens/bogus", "consultant", ["consultant"])).toEqual({ role: "consultant", route: { section: "screens" }, tab: "pages" });
    expect(resolveShellRoute("#company-module", "developer", ["developer"]).tab).toBe("code");
  });
  it("opens the developer building-blocks tab from its navigation route", () => {
    expect(resolveShellRoute("#building-blocks", "developer", ["developer"])).toEqual({
      role: "developer", route: { section: "company-module", tab: "catalog" }, tab: "catalog",
    });
  });
  it("drops a tab on untabbed sections", () => {
    expect(resolveShellRoute("#menus/x", "consultant", ["consultant"]).route).toEqual({ section: "menus" });
  });
  it("switches to the admin role for Bağlantılar, and stays on home without that role", () => {
    expect(resolveShellRoute("#connections", "consultant", [...all])).toEqual({ role: "admin", route: { section: "connections" } });
    expect(resolveShellRoute("#connections", "consultant", ["consultant"])).toEqual({ role: "consultant", route: { section: "home" } });
  });
  it("opens Yayınlar for every role", () => {
    expect(resolveShellRoute("#publications", "developer", [...all])).toEqual({ role: "developer", route: { section: "publications" } });
    expect(resolveShellRoute("#publications", "consultant", ["consultant"]).route).toEqual({ section: "publications" });
  });
  it("switches to the admin role for Kişiler ve roller", () => {
    expect(resolveShellRoute("#people", "consultant", [...all])).toEqual({ role: "admin", route: { section: "people" } });
  });
  it("switches role for a section only another held role has", () => {
    expect(resolveShellRoute("#marketplace", "consultant", [...all]).role).toBe("admin");
  });
});

describe("resolveShellRoute degraded", () => {
  it("opens only the limited menu, whatever roles were held", () => {
    expect(resolveShellRoute("#screens/reports", "admin", [...all], true)).toEqual({ role: "consultant", route: { section: "screens", tab: "reports" }, tab: "reports" });
    expect(resolveShellRoute("#rules", "consultant", [], true).route).toEqual({ section: "rules" });
    expect(resolveShellRoute("#company-module/code", "developer", [...all], true)).toEqual({ role: "consultant", route: { section: "home" } });
    expect(resolveShellRoute("#publications", "consultant", [], true).route).toEqual({ section: "home" });
  });
});

describe("routeHash", () => {
  it("writes section and optional tab", () => {
    expect(routeHash({ section: "rules", tab: "workflows" })).toBe("#rules/workflows");
    expect(routeHash({ section: "home" })).toBe("#home");
  });
});
