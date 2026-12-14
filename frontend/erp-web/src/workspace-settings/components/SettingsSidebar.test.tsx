import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SettingsSidebar, type SettingsNavigationItem } from "./SettingsSidebar";
import { Settings } from "lucide-react";

const items: SettingsNavigationItem[] = [
  { id: "general", label: "Genel Ayarlar", en: "General settings", icon: Settings, group: "workspace" },
  { id: "storage", label: "Yedekleme", en: "Backup", icon: Settings, group: "system" },
];

describe("SettingsSidebar", () => {
  it("groups categories and filters them by the search box", () => {
    render(<SettingsSidebar items={items} category="general" english={false} onSelect={vi.fn()} />);

    expect(screen.getByRole("heading", { name: "Çalışma alanı" })).toBeTruthy();
    expect(screen.getByRole("heading", { name: "Sistem" })).toBeTruthy();
    fireEvent.change(screen.getByRole("searchbox", { name: "Ayarlarda ara" }), { target: { value: "yedek" } });
    expect(screen.getByRole("button", { name: "Yedekleme" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Genel Ayarlar", exact: true })).toBeNull();
  });

  it("selects a category from the grouped menu", () => {
    const onSelect = vi.fn();
    render(<SettingsSidebar items={items} category="general" english={true} onSelect={onSelect} />);
    fireEvent.click(screen.getByRole("button", { name: "Backup" }));
    expect(onSelect).toHaveBeenCalledWith(items[1]);
  });
});
