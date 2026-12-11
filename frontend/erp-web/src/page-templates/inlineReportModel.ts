import type { FreeLayout } from "./freeTemplateModel";
import type { Component } from "./listTemplateModel";

const PASSIVE_INPUTS = new Set(["date", "text", "select", "checkbox"]);
const COMMANDS_HIDDEN = ["refresh", "new", "open", "view", "save", "delete", "filter", "print"];

type ReadRequest = {
  id: string; name: string; kind: string; runOn: string; operation?: string | null;
  parameters: readonly { binding?: string }[]; preview?: unknown;
};
type WithProps = { props?: Record<string, unknown> };
const usesOnly = (item: WithProps, fields: string[]) => Object.keys(item.props ?? {}).every((key) => fields.includes(key));

/**
 * Reuse a standard free template's existing simple parameter dialog and read command inline.
 * Anything with a separate writer, hidden conditional dialog, dependent controls, or unknown
 * UI slots stays on the original free layout. Runtime authorization and definitions don't change.
 */
export function inlineReportOf<C extends Component & { children?: readonly Component[] }>(
  layout: FreeLayout<C>, components: readonly C[], queries: readonly ReadRequest[], bar: C,
) {
  if (layout.tabsComponent || layout.blocks.length !== 1 || layout.dialogs.length !== 1 || layout.actions.length !== 2 || queries.length !== 1) return null;
  const [{ block, members }] = layout.blocks;
  const [dialog] = layout.dialogs;
  const [query] = queries;
  if (query.kind !== "read" || query.runOn !== "manual" || query.preview || !query.operation) return null;
  if (!usesOnly(dialog, ["slot", "title", "contains", "presentation"]) || dialog.props?.presentation !== "dialog"
    || !usesOnly(block, ["slot", "title", "columns", "members"])) return null;
  const opener = layout.actions.find((item) => item.props?.actionType === "openDialog" && item.props?.dialogId === dialog.id);
  const run = layout.actions.find((item) => item.props?.actionType === "query" && item.props?.queryId === query.id);
  if (!opener || !run || !usesOnly(opener, ["slot", "text", "label", "title", "actionType", "dialogId"])) return null;
  const [table, ...notes] = members;
  if (!table || table.type !== "dataTable" || table.props?.query !== query.name || notes.some((member) => member.type !== "text")) return null;
  if (bar.props?.exportTable !== table.id || !usesOnly(bar, ["slot", "exportTable", "exportCsv", "hiddenCommands"])
    || !Array.isArray(bar.props.hiddenCommands) || !COMMANDS_HIDDEN.every((id) => (bar.props!.hiddenCommands as unknown[]).includes(id))) return null;
  const rawIds = dialog.props?.contains;
  if (!Array.isArray(rawIds) || rawIds.length === 0 || rawIds.length > 5 || new Set(rawIds).size !== rawIds.length) return null;
  const inputs = rawIds.map((id) => components.find((item) => item.id === id));
  if (inputs.some((input) => !input || input.type !== "input" || input.props?.slot !== "dialog" || !input.name
    || !PASSIVE_INPUTS.has(String(input.props.inputType))
    || !usesOnly(input, ["slot", "inputType", "label", "required", "defaultValue", "staticOptions", "placeholder", "min", "max", "maxLength", "help"]))) return null;
  const controls = inputs.filter((input): input is C => !!input);
  const fields = controls.filter((input) => input.props?.inputType !== "checkbox");
  const toggles = controls.filter((input) => input.props?.inputType === "checkbox");
  if (fields.length === 0 || fields.length > 4 || toggles.length > 1) return null;
  const paths = query.parameters.map(({ binding }) => binding?.match(/^\{\{\s*([A-Za-z_]\w*)\.value\s*\}\}$/)?.[1]);
  if (paths.length !== controls.length || new Set(paths).size !== controls.length || controls.some((input) => !paths.includes(input.name))) return null;
  const consumed = new Set([block, ...members, dialog, opener, run, bar, ...controls].map((item) => item.id));
  if (consumed.size !== components.length || components.some((item) => !consumed.has(item.id) || item.children?.length)) return null;
  return { fields, toggle: toggles[0], run, table, notes, query };
}
