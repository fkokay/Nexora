import { isPrintDataField, type PrintDataField } from "./printDataFields";
import { resolvedPrintFieldStyle } from "./printNamedStyles";
import { isPrintCalculation, isPrintFormula, type PrintCalculation, type PrintFormula, type SharedPrintFormula } from "./printCalculatedFields";
import { isPrintLabelHeight, clampPrintLabelRectangle, maxPrintTextBoxes, type PrintLabelHeight, type PrintRectangle, type SalesOrderDesign } from "./salesOrderDesign";
import { validPrintDocumentStyle, type PrintDocumentStyle } from "./printDocumentFieldStyle";

export type PrintTextCopy = { text: string; position: PrintRectangle; style?: PrintDocumentStyle; fitText?: true; autoHeight?: PrintLabelHeight; calculation?: PrintCalculation; binding?: PrintDataField; formula?: PrintFormula; sharedFormula?: SharedPrintFormula };
const copyStyle = (style: PrintDocumentStyle | undefined): PrintDocumentStyle | undefined =>
  style && validPrintDocumentStyle(style) ? { ...style, ...(style.edges && { edges: [...style.edges] }) } : undefined;

export function copyPrintTextBox(design: SalesOrderDesign, id: string): PrintTextCopy | null {
  const source = design.textBoxes?.find(box => box.id === id);
  if (!source) return null;
  const shared = design.sharedFormulas?.find(field => field.id === source.formulaId);
  return { text: source.text, ...(source.fitText && { fitText: source.fitText }), ...(source.autoHeight && { autoHeight: source.autoHeight }), ...(shared && { sharedFormula: { ...shared, formula: { ...shared.formula } } }), ...(source.calculation && { calculation: source.calculation }), ...(source.formula && { formula: { ...source.formula } }), ...(source.binding && { binding: source.binding }), position: { ...source.position }, style: copyStyle(resolvedPrintFieldStyle(design, id)) };
}

export function insertPrintTextCopy(design: SalesOrderDesign, source: PrintTextCopy) {
  const textBoxes = design.textBoxes ?? [];
  if (textBoxes.length >= maxPrintTextBoxes) return null;
  const id = Array.from({ length: maxPrintTextBoxes }, (_, index) => "text-" + (index + 1))
    .find(candidate => !textBoxes.some(box => box.id === candidate));
  if (!id) return null;
  const original = clampPrintLabelRectangle(source.position);
  const overlaps = (a: PrintRectangle, b: PrintRectangle) =>
    a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
  const offset = (x: number, y: number) => clampPrintLabelRectangle({ ...original, x: original.x + x, y: original.y + y });
  const occupied = [original, ...textBoxes.map(box => box.position)];
  // Place a copy beside its source when possible so both stay selectable.
  const neighbors = [1, 2, 3, 4, 5].flatMap(n => {
    const x = n * (original.width + 2), y = n * (original.height + 2);
    return [offset(0, y), offset(0, -y), offset(x, 0), offset(-x, 0), offset(x, y), offset(-x, -y), offset(x, -y), offset(-x, y)];
  });
  const position = neighbors.find(next => !occupied.some(box => overlaps(next, box)))
    ?? [offset(3, 3), offset(-3, -3), offset(3, -3), offset(-3, 3)]
      .find(next => !occupied.some(box => box.x === next.x && box.y === next.y))
    ?? original;
  const style = copyStyle(source.style);
  const shared = source.sharedFormula;
  const local = shared && design.sharedFormulas?.find(field => field.id === shared.id && field.name === shared.name);
  const formula = source.formula ?? shared?.formula;
  const next: SalesOrderDesign = { ...design, textBoxes: [...textBoxes, { id, text: source.text, position, ...(source.fitText === true ? { fitText: source.fitText } : isPrintLabelHeight(source.autoHeight) ? { autoHeight: source.autoHeight } : {}), ...(isPrintDataField(source.binding) ? { binding: source.binding } : isPrintCalculation(source.calculation) ? { calculation: source.calculation } : local ? { formulaId: local.id } : isPrintFormula(formula) ? { formula: { ...formula } } : {}) }] };
  if (style) next.fieldStyles = { ...design.fieldStyles, [id]: style };
  return { id, design: next };
}
