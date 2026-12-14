import { Fragment, type ReactNode } from "react";
import "./list-toolbar-groups.css";

type Kind = "filter" | "records" | "tools";
type KeyedGroup<T> = { kind: Kind; items: T[] };
const recordCommands = new Set(["new", "open", "view", "save", "save-and-new"]);

export function listToolbarGroup(command?: string): Kind {
  if (command === "filter") return "filter";
  return command && recordCommands.has(command) ? "records" : "tools";
}

/** Partition only adjacent commands: permissions, responsive overflow and configured order stay authoritative. */
export function partitionListToolbar<T>(items: readonly T[], group: (item: T) => Kind): KeyedGroup<T>[] {
  const groups: KeyedGroup<T>[] = [];
  for (const item of items) {
    const kind = group(item);
    const last = groups.at(-1);
    if (last?.kind === kind) last.items.push(item);
    else groups.push({ kind, items: [item] });
  }
  return groups;
}

export function ListToolbarGroups<T>({ items, group, render, itemKey, en = false }: {
  items: readonly T[]; group: (item: T) => Kind; render: (item: T, index: number) => ReactNode; itemKey: (item: T) => string; en?: boolean;
}) {
  const label = (kind: Kind) => kind === "filter" ? (en ? "Filters" : "Filtre")
    : kind === "records" ? (en ? "Record actions" : "Kayıt işlemleri") : (en ? "Other tools" : "Diğer araçlar");
  return partitionListToolbar(items, group).map(({ kind, items }) =>
    <div key={itemKey(items[0])} role="group" aria-label={label(kind)} className="list-toolbar-group" data-toolbar-group={kind}>
      {items.map((item, index) => <Fragment key={itemKey(item)}>{render(item, index)}</Fragment>)}
    </div>);
}
