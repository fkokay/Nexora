import type { PrintTemplate } from "./commercePrint";

type Snapshot = { draft: PrintTemplate | null; companyTitleText?: string };
export type PrintDraftHistory = Snapshot & { past: Snapshot[]; future: Snapshot[]; group?: string };
type Action =
  | { type: "open"; draft: PrintTemplate | null }
  | { type: "patch"; value: Partial<PrintTemplate>; group?: string; track: boolean }
  | { type: "companyTitle"; text: string }
  | { type: "endGroup" }
  | { type: "undo" }
  | { type: "redo" };

export function printDraftHistory(state: PrintDraftHistory, action: Action): PrintDraftHistory {
  if (action.type === "open") return { draft: action.draft, past: [], future: [] };
  if (action.type === "endGroup") return state.group ? { ...state, group: undefined } : state;
  const snapshot = { draft: state.draft, companyTitleText: state.companyTitleText };
  if (action.type === "undo") {
    const previous = state.past.at(-1);
    return previous ? { ...previous, past: state.past.slice(0, -1), future: [...state.future, snapshot] } : state;
  }
  if (action.type === "redo") {
    const next = state.future.at(-1);
    return next ? { ...next, past: [...state.past.slice(-49), snapshot], future: state.future.slice(0, -1) } : state;
  }
  if (!state.draft) return state;
  let next: Snapshot, group: string | undefined;
  if (action.type === "companyTitle") {
    if (state.companyTitleText === action.text) return state;
    next = { ...snapshot, companyTitleText: action.text };
    group = "companyTitle";
  } else {
    if ((Object.keys(action.value) as (keyof PrintTemplate)[]).every(key => Object.is(state.draft?.[key], action.value[key]))) return state;
    next = { ...snapshot, draft: { ...state.draft, ...action.value } };
    if (!action.track) return { ...next, past: state.past, future: [] };
    group = action.group;
  }
  return { ...next, group, future: [], past: group && state.group === group ? state.past : [...state.past.slice(-49), snapshot] };
}
