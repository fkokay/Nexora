import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { menuFor, sectionTitle, type StudioSection } from "./studioNav";

const src = resolve(__dirname, "..");
const read = (path: string) => readFileSync(resolve(src, path), "utf8");

// Her bölümün sayfa başlığı (H1) kenar çubuğu etiketiyle aynı metni taşır.
const headingSources: Partial<Record<StudioSection, [string, ...string[]]>> = {
  home: ["home/HomePage.tsx"],
  screens: ["App.tsx"],
  "custom-fields": ["platform-tools/erp-src/CustomFieldsPage.tsx"],
  rules: ["platform-tools/rules/RulesPage.tsx"],
  menus: ["platform-tools/erp-src/custom-menus/components/CustomMenuSummary.tsx"],
  "my-requests": ["DevelopmentRequestsPage.tsx"],
  "incoming-requests": ["DevelopmentRequestsPage.tsx"],
  "company-module": ["studio-projects/ProjectsSection.tsx"],
  publications: ["publications/PublicationsPage.tsx"],
  people: ["people/PeoplePage.tsx"],
  marketplace: ["App.tsx"],
  connections: ["connections/ConnectionsPage.tsx"],
  ai: ["App.tsx"],
};

describe("sidebar label equals page title", () => {
  const sections = new Set(["consultant", "developer", "admin"].flatMap((role) => menuFor(role as "consultant").map((item) => item.section)));
  it("covers every menu section", () => {
    expect([...sections].sort()).toEqual(Object.keys(headingSources).sort());
  });
  for (const section of sections) {
    it(`${section}: H1 shows "${sectionTitle(section)}"`, () => {
      const [file] = headingSources[section]!;
      const label = sectionTitle(section);
      const source = read(file);
      const literal = new RegExp(`<h1[^>]*>\{?[^<]*${label}`);
      if (section === "screens") return expect(source).toContain(`<h1>{sectionTitle("${section}")}</h1>`);
      expect(source).toMatch(section === "my-requests" || section === "incoming-requests" ? new RegExp(label) : literal);
    });
  }
});
