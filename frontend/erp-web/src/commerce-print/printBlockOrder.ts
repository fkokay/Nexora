export const printBlocks = [
  { id: "company", label: "Firma unvanı" },
  { id: "subtitle", label: "Alt başlık" },
  { id: "notes", label: "Açıklama" },
  { id: "footer", label: "Alt bilgi" },
] as const;
export type PrintBlock = (typeof printBlocks)[number]["id"];
export const printBlockBoundary = "after-lines";
export type PrintOrderItem = PrintBlock | typeof printBlockBoundary;
export const standardPrintBlockOrder: readonly PrintOrderItem[] = ["company", "subtitle", printBlockBoundary, "notes", "footer"];

export function readPrintBlock(value: unknown): PrintBlock | undefined {
  return printBlocks.find(({ id }) => id === value)?.id;
}

export function validPrintOrder(value: unknown): value is PrintOrderItem[] {
  return Array.isArray(value) && value.length === standardPrintBlockOrder.length
    && standardPrintBlockOrder.every((key) => value.includes(key));
}

export function movePrintBlock(order: readonly PrintOrderItem[], block: PrintBlock, before: PrintOrderItem | null): PrintOrderItem[] {
  if (block === before) return [...order];
  const next = order.filter((item) => item !== block);
  const at = before === null ? next.length : next.indexOf(before);
  if (at >= 0) next.splice(at, 0, block);
  return at < 0 ? [...order] : next;
}

export function nudgePrintBlock(order: readonly PrintOrderItem[], block: PrintBlock, delta: -1 | 1): PrintOrderItem[] {
  const at = order.indexOf(block);
  const next = [...order];
  if (at >= 0 && at + delta >= 0 && at + delta < next.length) {
    [next[at], next[at + delta]] = [next[at + delta], next[at]];
  }
  return next;
}
