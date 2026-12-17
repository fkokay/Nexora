import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ListPageHeader } from "./ListPageHeader";
import { NativeListWorkspace } from "./NativeListWorkspace";
import { PageShell } from "../page-templates/PageShell";

afterEach(cleanup);

describe("shared list typography", () => {
  it("marks only the named top-level heading in a native list, not its inner labels", () => {
    render(<NativeListWorkspace title="Hizmet Kartları"><h2>Kayıtlar</h2></NativeListWorkspace>);
    expect(screen.getByRole("heading", { name: "Hizmet Kartları", level: 1 }).className).toBe("nx-list-screen-title");
    expect(screen.getByRole("heading", { name: "Kayıtlar", level: 2 }).className).toBe("");
  });

  it("supports a legacy list header without applying it when the same header wraps a form", () => {
    render(<><ListPageHeader title="Adres Tanımları" /><ListPageHeader title="Stok Sayımı" listTitle={false} /></>);
    expect(screen.getByRole("heading", { name: "Adres Tanımları", level: 1 }).className).toBe("nx-list-screen-title");
    expect(screen.getByRole("heading", { name: "Stok Sayımı", level: 1 }).className).toBe("");
  });

  it("opts in for actual list shells, never document or record shells sharing the same component", () => {
    render(<>
      <PageShell title="Satış Siparişleri" crumbs={[]} actions={[]} listTitle />
      <PageShell title="Sipariş Sip-2026-01" crumbs={[]} actions={[]} />
      <PageShell title="Stok kartı" crumbs={[]} actions={[]} variant="record" listTitle />
    </>);
    expect(screen.getByRole("heading", { name: "Satış Siparişleri", level: 1 }).className).toBe("nx-list-screen-title");
    expect(screen.getByRole("heading", { name: "Sipariş Sip-2026-01", level: 1 }).className).toBe("");
    expect(screen.getByRole("heading", { name: "Stok kartı", level: 1 }).className).toBe("");
  });
});
