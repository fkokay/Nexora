import { describe, expect, it, vi } from "vitest";
import type { PageCommands } from "../commands/types";
import { CSV_EXPORT_LABEL, SAVE_AND_NEW_COMMAND_ID, UNBOUND_REASON } from "../custom-page/pageActions";
import { orderShellActions, type ShellAction } from "./PageShell";
import { shellCommandActions, TEMPLATE_COMMAND_ORDER, templateBarProps } from "./templateCommands";

const on = () => ({ run: vi.fn() });
const unbound = { disabledReason: UNBOUND_REASON };
const page = (id: string, label: string, kind: ShellAction["kind"] = "normal"): ShellAction => ({ id, label, kind, run: vi.fn() });
const drawn = (actions: ShellAction[]) => { const { left, right } = orderShellActions(actions); return [...left, ...right].map((a) => a.label); };

describe("template commands", () => {
  it("row actions come after the standard commands; dangerous ones after page buttons, Sil last", () => {
    const list: PageCommands = {
      shell: true, screen: "list", new: on(), open: on(), refresh: on(), filter: on(), export: on(), delete: on(),
      inlineMore: [{ id: "hareketGir", label: "Hareket gir", run: vi.fn() }, { id: "pasif", label: "Devre dışı bırak", danger: true, run: vi.fn() }, { id: "hareketler", label: "Hareketler", run: vi.fn() }],
    };
    const result = shellCommandActions(list, [page("rapor", "Rapor")]);
    expect(drawn(result.actions).filter((label) => label !== undefined)).toEqual(
      expect.arrayContaining(["Hareket gir", "Hareketler", "Rapor", "Devre dışı bırak"]));
    const labels = result.actions.map((a) => a.label);
    expect(labels.indexOf("Hareket gir")).toBeGreaterThan(labels.indexOf("Yenile"));
    expect(labels.indexOf("Hareket gir")).toBeGreaterThan(labels.indexOf("Excel"));
    expect(labels.indexOf("Rapor")).toBeGreaterThan(labels.indexOf("Hareketler"));
    expect(labels.indexOf("Devre dışı bırak")).toBeGreaterThan(labels.indexOf("Rapor"));
    expect(result.actions.find((a) => a.label === "Devre dışı bırak")!.separatorBefore).toBe(true);
    expect(drawn(result.actions).at(-1)).toBe("Sil");
  });

  it("TEMPLATE_COMMAND_ORDER is the fixed shell order", () => {
    expect([...TEMPLATE_COMMAND_ORDER]).toEqual(["new", "open", "view", SAVE_AND_NEW_COMMAND_ID, "refresh", "filter", "print", "export"]);
  });

  it("orders commands with primary left and Sil right", () => {
    const record: PageCommands = {
      shell: true, screen: "form",
      new: on(), save: { ...on(), primary: true }, delete: on(), refresh: on(), print: { hidden: true },
      barItems: [{ id: SAVE_AND_NEW_COMMAND_ID, label: "Kaydet ve yeni", shortcut: "Ctrl+F2", run: vi.fn() }],
    };
    const recordResult = shellCommandActions(record, [page("ekstre", "Ekstre al", "primary")]);
    expect(drawn(recordResult.actions)).toEqual(["Kaydet", "Kaydet ve yeni", "Yeni", "Yenile", "Ekstre al", "Sil"]);
    expect(recordResult.actions.map((a) => a.label)).toEqual(["Kaydet", "Yeni", "Kaydet ve yeni", "Yenile", "Ekstre al", "Sil"]);
    const kinds = Object.fromEntries(recordResult.actions.map((a) => [a.label, a.kind]));
    expect(kinds).toEqual({ Kaydet: "primary", Yeni: "normal", "Kaydet ve yeni": "normal", Yenile: "normal", "Ekstre al": "normal", Sil: "danger" });
    expect(recordResult.actions.find((a) => a.label === "Kaydet")?.shortcut).toBe("Ctrl+S");
    expect(recordResult.actions.find((a) => a.label === "Kaydet ve yeni")?.shortcut).toBe("Ctrl+F2");

    const list: PageCommands = {
      shell: true,
      delete: on(), export: on(), filter: on(), refresh: on(), view: on(), open: { ...on(), label: "Düzenle" }, new: { ...on(), primary: true },
      save: unbound, print: { hidden: true },
    };
    const listResult = shellCommandActions(list, []);
    expect(drawn(listResult.actions)).toEqual(["Yeni", "Düzenle", "Görüntüle", "Yenile", "Filtre", "Excel", "Sil"]);
    expect(listResult.actions[0].kind).toBe("primary");
  });

  it("unbound and hidden commands are not drawn; reasoned disabled ones are", () => {
    const { actions } = shellCommandActions({
      shell: true, new: { ...on(), primary: true }, open: { disabledReason: "Önce bir kayıt seçin" }, view: { hidden: true },
      refresh: on(), filter: unbound, print: { hidden: true }, export: unbound, delete: unbound,
    }, []);
    expect(actions.map((a) => a.label)).toEqual(["Yeni", "Düzenle", "Yenile"]);
    const edit = actions.find((a) => a.command === "open")!;
    expect(edit.disabled).toBe(true);
    expect(edit.disabledReason).toBe("Önce bir kayıt seçin");
    expect(edit.shortcut).toBe("Enter");
    const refresh = actions.find((a) => a.command === "refresh")!;
    refresh.run();
    expect(refresh.disabled).toBeFalsy();
  });

  it("runs the command's own run", () => {
    const save = vi.fn();
    const { actions } = shellCommandActions({ shell: true, save: { run: save, primary: true } }, []);
    actions[0].run();
    expect(save).toHaveBeenCalledTimes(1);
  });

  it("form screen drops list commands", () => {
    const { actions } = shellCommandActions({
      shell: true, screen: "form", new: on(), open: on(), view: on(), save: { ...on(), primary: true }, refresh: on(), filter: on(), print: on(), export: on(), delete: on(),
    }, []);
    expect(actions.map((a) => a.label)).toEqual(["Kaydet", "Yeni", "Yenile", "Yazdır", "Sil"]);
  });

  it("only Kaydet is the main button when it is offered", () => {
    const { actions } = shellCommandActions({ shell: true, new: { ...on(), primary: true }, save: { ...on(), primary: true } }, []);
    expect(actions.map((a) => [a.label, a.kind])).toEqual([["Kaydet", "primary"], ["Yeni", "normal"]]);
  });

  it("the ⋯ menu comes from more; moreHidden empties it", () => {
    const csv = vi.fn();
    const result = shellCommandActions({
      shell: true, refresh: on(),
      more: [{ id: "teklif", label: "Yeni teklif", run: vi.fn() }, { id: "pasif", label: "Pasife al", disabledReason: "Yetkiniz yok" }, { id: "csv", label: CSV_EXPORT_LABEL, run: csv }],
    }, []);
    expect(result.moreMenuHidden).toBe(false);
    expect(result.menu.map((item) => item.label)).toEqual(["Yeni teklif", "Pasife al", CSV_EXPORT_LABEL]);
    expect(result.menu[1].disabledReason).toBe("Yetkiniz yok");
    result.menu[2].run();
    expect(csv).toHaveBeenCalledTimes(1);
    const hidden = shellCommandActions({ shell: true, refresh: on(), moreHidden: true }, []);
    expect(hidden).toMatchObject({ menu: [], moreMenuHidden: true });
  });

  it("without shell commands the page buttons pass through unchanged", () => {
    const buttons = [page("kaydet", "Kaydet", "primary"), page("sil", "Sil", "danger")];
    expect(shellCommandActions(undefined, buttons)).toEqual({ actions: buttons, menu: [], moreMenuHidden: false });
    // Not a shell view: the shared ActionBar draws these commands, so the shell does not draw them again.
    expect(shellCommandActions({ refresh: on(), more: [{ id: "x", label: "X", run: vi.fn() }] }, buttons)).toEqual({ actions: buttons, menu: [], moreMenuHidden: false });
  });

  it("draws undo and the other bar items after Excel, before the page buttons (legacy bar parity)", () => {
    const { actions } = shellCommandActions({
      shell: true, new: { ...on(), primary: true }, export: on(), delete: on(), undo: { disabledReason: "Geri alınacak değişiklik yok" },
      barItems: [
        { id: "record-form-reset", label: "Temizle", run: vi.fn() },
        { id: SAVE_AND_NEW_COMMAND_ID, label: "Kaydet ve yeni", shortcut: "Ctrl+F2", run: vi.fn() },
        { id: "unbound-item", label: "Bağlı değil", disabledReason: UNBOUND_REASON },
      ],
    }, [page("rapor", "Rapor")]);
    expect(actions.map((a) => a.label)).toEqual(["Yeni", "Kaydet ve yeni", "Excel", "Temizle", "Değişiklikleri geri al", "Rapor", "Sil"]);
    const undo = actions.find((a) => a.command === "undo")!;
    expect(undo).toMatchObject({ kind: "normal", shortcut: "Ctrl+Z", disabled: true, disabledReason: "Geri alınacak değişiklik yok" });
    // Like the legacy bar, a bar item without a shortcut is not a shortcut button.
    expect(actions.find((a) => a.label === "Temizle")!.shortcut).toBeUndefined();
  });

  it("command ids are namespaced so a page button with the same id does not collide", () => {
    const { actions } = shellCommandActions({ shell: true, new: { ...on(), primary: true }, delete: on(),
      barItems: [{ id: SAVE_AND_NEW_COMMAND_ID, label: "Kaydet ve yeni", shortcut: "Ctrl+F2", run: vi.fn() }] },
    [page("new", "Yeni teklif"), page("delete", "Toplu sil", "danger"), page(SAVE_AND_NEW_COMMAND_ID, "Başka")]);
    const ids = actions.map((a) => a.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(actions.filter((a) => a.command).map((a) => [a.id, a.command])).toEqual([
      ["cmd:new", "new"], [`cmd:${SAVE_AND_NEW_COMMAND_ID}`, SAVE_AND_NEW_COMMAND_ID], ["cmd:delete", "delete"],
    ]);
  });

  it("templateBarProps turns print on and keeps every other key", () => {
    const props = { slot: "commands", hiddenCommands: ["delete"], printEnabled: false, exportTable: "cariler" };
    expect(templateBarProps(props)).toEqual({ slot: "commands", hiddenCommands: ["delete"], printEnabled: true, exportTable: "cariler" });
    expect(props.printEnabled).toBe(false);
  });
});
