import { fireEvent, screen, within } from "@testing-library/react";

/** Exercise the actual portal menu rather than looking for the old inline or detail-panel button. */
export function closeListRowMenu() {
  const open = document.querySelector<HTMLElement>(".list-row-menu-list");
  if (open) fireEvent.keyDown(open, { key: "Escape" });
}

export function openListRowMenu(row: HTMLElement) {
  const trigger = within(row).getByRole("button", { name: "Satır işlemleri" });
  if (trigger.getAttribute("aria-expanded") !== "true") {
    closeListRowMenu();
    fireEvent.click(trigger);
  }
  return within(screen.getByRole("menu"));
}

export function listRowAction(row: HTMLElement, name: string | RegExp) {
  return openListRowMenu(row).getByRole("menuitem", { name });
}

export async function chooseListFilter(scope: HTMLElement, label: string, option: string | RegExp) {
  fireEvent.click(within(scope).getByRole("combobox", { name: label }));
  const list = await screen.findByRole("listbox", { name: label });
  fireEvent.click(within(list).getByRole("option", { name: option }));
}
