import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween, AlignVerticalSpaceBetween, AlignStartHorizontal, AlignStartVertical, ArrowLeft, ChevronDown, ChevronUp, Database, Eye, FileText, GripVertical, LockKeyhole, Minus, Plus, Settings2, TableProperties, Trash2, Type, Undo2, X, type LucideIcon } from "lucide-react";
import { useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent, type ReactNode } from "react";
import { buildCommercePrintHtml, canPlaceCopyNotice, salesOrderLineValue, salesOrderPageFieldValue, type PrintTemplate, type PrintableDocument } from "./commercePrint";
import { RowsInspector, RowsTree, rowSelectionTitle, type RowsSelection } from "./PrintRowsInspector";
import { defaultRowsLayout, type PrintRowsLayout, type RowPart } from "./printRowsLayout";
import { PrintPaperControls } from "./PrintPaperControls";
import { PrintPositionedField } from "./PrintPositionedField";
import { alignPrintRectangles, distributePrintRectangles, clampPageRectangle, defaultPrintPaper, extraSalesOrderColumnIds, isExtraSalesOrderColumn, isRemovablePrintField, isSalesOrderBandField, isSalesOrderDesign, maxPrintTextBoxes, maxPrintTextLength, moveSalesOrderItem, newSalesOrderDesign, printAreaMm, printPaperMargins, salesOrderColumns, salesOrderPageFieldIds, salesOrderPageFields, printRectangleStyle,
  type PrintAlignment, type PrintRectangle, type PrintTextBox, type SalesOrderColumn, type SalesOrderDesign, type SalesOrderPageField } from "./salesOrderDesign";

const transferType = "application/x-nexora-sales-order-layout";
type DragItem = { kind: "field"; id: SalesOrderPageField } | { kind: "column"; id: SalesOrderColumn };

export function PrintStudio({ template, record, disabled, onChange, onTitleChange, onTextEditEnd, canUndo, onUndo, properties, actions, children }: {
  template: PrintTemplate; record: PrintableDocument; disabled: boolean; onChange: (design: SalesOrderDesign | null, group?: string) => void;
  onTitleChange: (title: string) => void; onTextEditEnd: () => void; canUndo: boolean; onUndo: () => void; properties: ReactNode; actions: ReactNode; children: ReactNode;
}) {
  const design = isSalesOrderDesign(template.salesOrderDesign) ? template.salesOrderDesign : newSalesOrderDesign();
  const paper = design.paper ?? defaultPrintPaper;
  const area = printAreaMm(paper);
  const margins = printPaperMargins(paper);
  const clampOnPaper = (rect: PrintRectangle) => clampPageRectangle(rect, paper);
  const rulerTicks = (dimension: number) => Array.from({ length: 5 }, (_, index) => Math.round(dimension * index / 4) / 10);
  const [rowSelected, setRowSelected] = useState(false);
  const [rowsTarget, setRowsTarget] = useState<RowsSelection>({ kind: "section" });
  const [rowsTreeOpen, setRowsTreeOpen] = useState(true);
  const [rowsGeometry, setRowsGeometry] = useState<PrintRectangle | null>(null);
  const [rowCellBoxes, setRowCellBoxes] = useState<{ rect: PrintRectangle; part: RowPart; column: SalesOrderColumn; occurrence: number }[]>([]);
  const columnDrag = useRef<{ pointerId: number; at: number; unitsPerPixel: number } | null>(null);
  const rowDrag = useRef<{ id: number; x: number; y: number; scale: number; width: number; resize: boolean } | null>(null);
  const [multiMode, setMultiMode] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string[]>([]);
  const clearGroup = () => { setMultiMode(false); setSelectedGroup([]); };
  const [selectedTextBox, setSelectedTextBox] = useState<string | null>(null);
  const textBoxInput = useRef<HTMLInputElement>(null);
  const textBoxPanelId = useId();
  const [field, setField] = useState<SalesOrderPageField | null>(null);
  const [column, setColumn] = useState<SalesOrderColumn>("item");
  const [preview, setPreview] = useState(false);
  const [zoom, setZoom] = useState<number | null>(null);
  const [inspector, setInspector] = useState<"properties" | "fields">("properties");
  const selectField = (next: SalesOrderPageField | null) => {
    clearGroup(); setField(next); setSelectedTextBox(null); setRowSelected(false); setInspector("fields");
  };
  const rowDetailsRef = useRef<HTMLDetailsElement>(null);
  const selectRows = (reveal = false) => {
    clearGroup(); setField(null); setSelectedTextBox(null); setRowSelected(true); setInspector("properties");
    if (!reveal) return;
    requestAnimationFrame(() => {
      const details = rowDetailsRef.current;
      if (!details) return;
      details.open = true;
      const heading = details.querySelector("summary");
      heading?.focus({ preventScroll: true });
      heading?.scrollIntoView?.({ block: "nearest" });
    });
  };
  const selectRowsTarget = (target: RowsSelection) => {
    setPreview(false); setRowsTarget(target); selectRows();
  };
  const [backdropFields, setBackdropFields] = useState<Partial<Record<SalesOrderPageField, PrintRectangle>>>({});
  const [backdropLock, setBackdropLock] = useState<PrintRectangle | null>(null);
  const [backdropColumns, setBackdropColumns] = useState<PrintRectangle | null>(null);
  const fieldInspectorRef = useRef<HTMLDivElement>(null);
  const titleInputRef = useRef<HTMLInputElement>(null);
  const fieldListHeading = useRef<HTMLHeadingElement>(null);
  const titlePanelId = useId();
  const backdropRef = useRef<HTMLIFrameElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const selectionDrag = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const [selectionBox, setSelectionBox] = useState<PrintRectangle | null>(null);
  const suppressCanvasClick = useRef(false);
  const [sheetWidth, setSheetWidth] = useState(0);
  useLayoutEffect(() => {
    const sheet = sheetRef.current;
    if (!sheet || preview) return;
    const sync = () => setSheetWidth(sheet.clientWidth);
    sync();
    if (typeof ResizeObserver === "undefined") return;
    const resize = new ResizeObserver(sync);
    resize.observe(sheet);
    return () => resize.disconnect();
  }, [preview]);
  const [status, setStatus] = useState("");
  const [target, setTarget] = useState("");
  const dragged = useRef<DragItem | null>(null);
  const clearDrag = () => { dragged.current = null; setTarget(""); };
  const patch = (value: SalesOrderDesign, note: string, group?: string) => {
    if (!disabled && JSON.stringify(value) !== JSON.stringify(design)) { onChange(value, group); setStatus(note); }
  };
  const textBoxes = design.textBoxes ?? [];
  const currentTextBox = textBoxes.find(item => item.id === selectedTextBox);
  const selectTextBox = (id: string, edit = false) => {
    clearGroup(); setField(null); setRowSelected(false); setSelectedTextBox(id); setInspector("fields");
    if (edit) requestAnimationFrame(() => { textBoxInput.current?.focus(); textBoxInput.current?.select(); });
  };
  const addTextBox = () => {
    if (disabled || textBoxes.length >= maxPrintTextBoxes) return;
    const id = Array.from({ length: maxPrintTextBoxes }, (_, index) => "text-" + (index + 1))
      .find(key => !textBoxes.some(item => item.id === key));
    if (!id) return;
    const box = { id, text: "", position: clampOnPaper({ x: 38, y: 3 + textBoxes.length * 4, width: 38, height: 5 }) };
    patch({ ...design, textBoxes: [...textBoxes, box] }, "Serbest metin kutusu eklendi.");
    selectTextBox(id, true);
  };
  const patchTextBox = (box: PrintTextBox, group?: string) => patch({ ...design, textBoxes: textBoxes.map(item => item.id === box.id ? box : item) }, "Serbest metin güncellendi.", group);
  const removeTextBox = (id: string) => {
    const next = { ...design };
    const rest = textBoxes.filter(item => item.id !== id);
    if (rest.length) next.textBoxes = rest; else delete next.textBoxes;
    patch(next, "Serbest metin baskıdan kaldırıldı.");
    selectField(null);
  };
  const toggleGroupItem = (id: string) => {
    if (disabled) return;
    const previous = field ?? selectedTextBox;
    setSelectedGroup(current => {
      const base = current.length ? current : previous ? [previous] : [];
      return base.includes(id) ? base.filter(item => item !== id) : [...base, id];
    });
    setMultiMode(true); setField(null); setSelectedTextBox(null); setRowSelected(false); setInspector("fields");
  };
  const selectedRects = selectedGroup.flatMap(id => {
    const box = textBoxes.find(item => item.id === id);
    if (box) return [{ id, rect: box.position }];
    const key = id as SalesOrderPageField;
    const rect = fieldRectangle(key);
    return rect ? [{ id, rect }] : [];
  });
  const preserveCurrencyCaption = (positions: NonNullable<SalesOrderDesign["pagePositions"]>) => {
    if (backdropFields.currencyLabel && !positions.currencyLabel && !design.hiddenFields?.includes("currencyLabel"))
      positions.currencyLabel = backdropFields.currencyLabel;
  };
  function fieldRectangle(id: SalesOrderPageField) {
    const saved = design.pagePositions?.[id];
    const hasCombinedCurrency = id === "currency" && !!saved && !design.valueOnlyFields?.includes(id)
      && !design.pagePositions?.currencyLabel && !design.hiddenFields?.includes("currencyLabel");
    return (hasCombinedCurrency ? backdropFields[id] : saved) ?? saved ?? backdropFields[id];
  }
  const retainLegacyCurrencyValue = (positions: NonNullable<SalesOrderDesign["pagePositions"]>) => {
    if (positions.currency && design.pagePositions?.currency && !design.valueOnlyFields?.includes("currency")
        && backdropFields.currency && backdropFields.currencyLabel) positions.currency = backdropFields.currency;
  };
  const alignGroup = (alignment: PrintAlignment | "horizontal" | "vertical") => {
    if (disabled || selectedRects.length < 2) return;
    const distribute = alignment === "horizontal" || alignment === "vertical";
    const rectangles = selectedRects.map(item => item.rect);
    const aligned = distribute ? distributePrintRectangles(rectangles, alignment) : alignPrintRectangles(rectangles, alignment, paper);
    if (!aligned) { setStatus("Seçili alanları üst üste bindirmeden eşitlemek için yeterli yer yok."); return; }
    const positions = { ...design.positions }, pagePositions = { ...design.pagePositions };
    const valueOnly = new Set(design.valueOnlyFields);
    const textPositions = new Map<string, PrintRectangle>();
    const adjustedFields = new Set<SalesOrderPageField>();
    selectedRects.forEach(({ id, rect }, index) => {
      if (distribute && aligned[index].x === rect.x && aligned[index].y === rect.y) return;
      if (id.startsWith("text-")) { textPositions.set(id, aligned[index]); return; }
      const key = id as SalesOrderPageField;
      if (!design.pagePositions?.[key] && key !== "documentTitle" && key !== "copyStatus") valueOnly.add(key);
      pagePositions[key] = aligned[index];
      if (isSalesOrderBandField(key)) delete positions[key];
      adjustedFields.add(key);
    });
    if (adjustedFields.has("currency")) {
      preserveCurrencyCaption(pagePositions);
      valueOnly.add("currency");
    } else if (adjustedFields.has("currencyLabel")) retainLegacyCurrencyValue(pagePositions);
    const next = { ...design, headerFields: design.headerFields.filter(id => !adjustedFields.has(id)),
      footerFields: design.footerFields.filter(id => !adjustedFields.has(id)) };
    if (design.positions) next.positions = positions;
    if (adjustedFields.size) next.pagePositions = pagePositions;
    if (valueOnly.size) next.valueOnlyFields = [...valueOnly];
    if (textPositions.size) next.textBoxes = textBoxes.map(box => ({ ...box, position: textPositions.get(box.id) ?? box.position }));
    if (distribute && !adjustedFields.size && !textPositions.size) {
      setStatus("Seçili alanların aralıkları zaten eşit."); return;
    }
    patch(next, distribute ? "Seçili alanların aralıkları eşitlendi." : selectedRects.length + " alan hizalandı.");
  };
  const pageFields = salesOrderPageFieldIds.filter(id => id !== "copyStatus" || canPlaceCopyNotice(record));
  const getSelectionBox = (event: PointerEvent<HTMLDivElement>, start: { x: number; y: number }) => {
    const bounds = planeRef.current?.getBoundingClientRect();
    if (!bounds?.width || !bounds.height) return null;
    const percent = (px: number, edge: number, span: number) => Math.max(0, Math.min(100, (px - edge) * 100 / span));
    const x1 = percent(start.x, bounds.left, bounds.width), x2 = percent(event.clientX, bounds.left, bounds.width);
    const y1 = percent(start.y, bounds.top, bounds.height), y2 = percent(event.clientY, bounds.top, bounds.height);
    return { x: Math.min(x1, x2), y: Math.min(y1, y2), width: Math.abs(x2 - x1), height: Math.abs(y2 - y1) };
  };
  const overlaps = (box: PrintRectangle, item: PrintRectangle) => box.width > 0 && box.height > 0
    && box.x < item.x + item.width && box.x + box.width > item.x
    && box.y < item.y + item.height && box.y + box.height > item.y;
  const beginSelectionDrag = (event: PointerEvent<HTMLDivElement>) => {
    suppressCanvasClick.current = false;
    if (disabled || preview || event.pointerType !== "mouse" || event.button !== 0 || !event.isPrimary
      || (event.target !== event.currentTarget && event.target !== planeRef.current)) return;
    selectionDrag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const updateSelectionDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = selectionDrag.current;
    if (!start || start.id !== event.pointerId) return;
    if (!start.moved && Math.hypot(event.clientX - start.x, event.clientY - start.y) < 4) return;
    start.moved = true;
    setSelectionBox(getSelectionBox(event, start));
  };
  const cancelSelectionDrag = (event: PointerEvent<HTMLDivElement>) => {
    if (selectionDrag.current?.id !== event.pointerId) return;
    selectionDrag.current = null;
    setSelectionBox(null);
  };
  const finishSelectionDrag = (event: PointerEvent<HTMLDivElement>) => {
    const start = selectionDrag.current;
    if (!start || start.id !== event.pointerId) return;
    cancelSelectionDrag(event);
    if (!start.moved || disabled || preview) return;
    suppressCanvasClick.current = true;
    const box = getSelectionBox(event, start);
    if (!box) return;
    const ids: string[] = pageFields.filter(id => {
      if (isRemovablePrintField(id) && design.hiddenFields?.includes(id)) return false;
      const rect = fieldRectangle(id);
      return !!rect && overlaps(box, rect);
    });
    for (const item of textBoxes) if (overlaps(box, item.position)) ids.push(item.id);
    selectField(null);
    if (ids.length === 1) {
      if (ids[0].startsWith("text-")) selectTextBox(ids[0]);
      else selectField(ids[0] as SalesOrderPageField);
    } else setSelectedGroup(ids);
  };
  const sizeForContent = (id: SalesOrderPageField, position: PrintRectangle) => {
    const doc = backdropRef.current?.contentDocument;
    const main = doc?.querySelector("main");
    if (!doc || !main) return position;
    // Measure the exact print font and padding at 100% regardless of the canvas zoom.
    const measure = doc.createElement("section");
    measure.className = "free-print-page";
    measure.style.visibility = "hidden";
    const box = doc.createElement("div");
    box.className = "free-print-field";
    box.dataset.field = id;
    box.style.width = "max-content";
    box.style.maxWidth = "100%";
    const value = doc.createElement("p");
    value.textContent = salesOrderPageFieldValue(record, id, template) || "-";
    if (id !== "currency" && id !== "currencyLabel" && id !== "documentTitle" && id !== "copyStatus" && design.pagePositions?.[id] && !design.valueOnlyFields?.includes(id)) {
      const label = doc.createElement("small");
      label.textContent = salesOrderPageFields[id];
      box.append(label);
    }
    box.append(value); measure.append(box); main.append(measure);
    const area = measure.getBoundingClientRect();
    const needed = box.getBoundingClientRect();
    measure.remove();
    if (!area.width || !area.height || !needed.height) return position;
    const width = Math.ceil((needed.width + 2) * 100 / area.width);
    const height = Math.ceil((needed.height + 2) * 100 / area.height);
    return clampOnPaper({ ...position, width: Math.max(position.width, width), height: Math.max(position.height, height) });
  };
  const placeOnPage = (id: SalesOrderPageField, position: PrintRectangle, fit = !design.pagePositions?.[id]) => {
    if (id === "copyStatus" && !canPlaceCopyNotice(record)) return;
    const positions = { ...design.positions };
    if (isSalesOrderBandField(id)) delete positions[id];
    const next = { ...design, headerFields: design.headerFields.filter(item => item !== id),
      footerFields: design.footerFields.filter(item => item !== id),
      pagePositions: { ...design.pagePositions, [id]: fit ? clampOnPaper(sizeForContent(id, position)) : clampOnPaper(position) } };
    if (design.positions) next.positions = positions;
    if (id === "currency") preserveCurrencyCaption(next.pagePositions);
    if (id === "currencyLabel") retainLegacyCurrencyValue(next.pagePositions);
    if ((id === "currency" || !design.pagePositions?.[id]) && id !== "documentTitle" && id !== "copyStatus")
      next.valueOnlyFields = [...new Set([...(design.valueOnlyFields ?? []), id])];
    const hidden = design.hiddenFields?.filter(item => item !== id);
    if (hidden?.length) next.hiddenFields = hidden; else delete next.hiddenFields;
    patch(next, salesOrderPageFields[id] + " serbest sayfaya yerleştirildi.");
    selectField(id);
  };
  const removeField = (id: SalesOrderPageField, hide = false) => {
    const positions = { ...design.positions };
    if (isSalesOrderBandField(id)) delete positions[id];
    const pagePositions = { ...design.pagePositions };
    delete pagePositions[id];
    if (id === "currencyLabel" && hide) retainLegacyCurrencyValue(pagePositions);
    const next = { ...design, ...(design.positions ? { positions } : {}), headerFields: design.headerFields.filter(item => item !== id),
      footerFields: design.footerFields.filter(item => item !== id) };
    if (Object.keys(pagePositions).length) next.pagePositions = pagePositions; else delete next.pagePositions;
    const valueOnly = design.valueOnlyFields?.filter(item => item !== id);
    if (valueOnly?.length) next.valueOnlyFields = valueOnly; else delete next.valueOnlyFields;
    if (hide && isRemovablePrintField(id)) next.hiddenFields = [...new Set([...(design.hiddenFields ?? []), id])];
    patch(next, hide ? salesOrderPageFields[id] + " baskıdan kaldırıldı." : "Alan varsayılan konumuna döndü.");
  };
  const moveColumn = (id: SalesOrderColumn, before: SalesOrderColumn | null) => {
    patch({ ...design, lineColumns: moveSalesOrderItem(design.lineColumns, id, before) }, `${salesOrderColumns[id]} sütunu taşındı.`);
    setColumn(id); selectRows();
  };
  const setRowsLayout = (rowsLayout: PrintRowsLayout) => patch({ ...design, rowsLayout }, "Belge satırları güncellendi.");
  const removeRowsLayout = () => {
    const next = { ...design };
    delete next.rowsLayout;
    patch(next, "Standart belge tablosuna dönüldü.");
    setRowSelected(false); setInspector("properties");
  };
  const removeColumn = (id: SalesOrderColumn) => {
    const next = { ...design, lineColumns: design.lineColumns.filter(item => item !== id) };
    if (next.rowsLayout) {
      const layout = { ...next.rowsLayout, headers: { ...next.rowsLayout.headers }, cells: { ...next.rowsLayout.cells }, weights: { ...next.rowsLayout.weights } };
      delete layout.headers[id]; delete layout.cells[id]; delete layout.weights[id];
      next.rowsLayout = layout;
    }
    patch(next, salesOrderColumns[id] + " sütunu kaldırıldı.");
    if (column === id) setColumn("item");
    if (rowsTarget.kind === "cell" && rowsTarget.column === id) setRowsTarget({ kind: "table" });
  };
  const shownWidth = (column: SalesOrderColumn) => design.rowsLayout?.weights?.[column] ?? (column === "item" ? 40 : 15);
  const headerColumns = rowCellBoxes.filter(cell => cell.part === "header").map(cell => cell.column);
  const resizeColumns = (left: SalesOrderColumn, right: SalesOrderColumn, delta: number) => {
    const layout = design.rowsLayout;
    if (!layout || disabled) return;
    const first = shownWidth(left), second = shownWidth(right);
    const step = Math.max(1 - first, second - 100, Math.min(100 - first, second - 1, delta));
    if (step) setRowsLayout({ ...layout, weights: { ...layout.weights, [left]: first + step, [right]: second - step } });
  };
  const columnGesture = (left: SalesOrderColumn, right: SalesOrderColumn) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      const width = (planeRef.current?.getBoundingClientRect().width ?? 0) * (rowsGeometry?.width ?? 0) * 0.0093;
      if (disabled || event.button !== 0 || !width) return;
      event.stopPropagation();
      columnDrag.current = { pointerId: event.pointerId, at: event.clientX,
        unitsPerPixel: headerColumns.reduce((total, col) => total + shownWidth(col), 0) / width };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const start = columnDrag.current;
      if (!start || start.pointerId !== event.pointerId) return;
      columnDrag.current = null;
      resizeColumns(left, right, Math.round((event.clientX - start.at) * start.unitsPerPixel));
    },
    onPointerCancel: () => { columnDrag.current = null; },
  });
  const handleRowsGesture = (resize: boolean) => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      const bounds = planeRef.current?.getBoundingClientRect();
      if (event.button !== 0 || disabled || !bounds?.width) return;
      event.stopPropagation();
      rowDrag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, width: bounds.width, scale: area.widthMm / bounds.width, resize };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const start = rowDrag.current, layout = design.rowsLayout;
      if (!start || start.id !== event.pointerId || disabled || !layout) return;
      rowDrag.current = null;
      const dx = Math.round(100 * (event.clientX - start.x) / start.width);
      const dy = Math.round((event.clientY - start.y) * start.scale);
      selectRowsTarget({ kind: start.resize ? "table" : "section" });
      if (start.resize) {
        const width = Math.max(30, Math.min(100 - layout.x, layout.width + dx));
        if (width !== layout.width) setRowsLayout({ ...layout, width });
      } else {
        const x = Math.max(0, Math.min(70, 100 - layout.width, layout.x + dx));
        const offsetMm = Math.max(0, Math.min(40, layout.offsetMm + dy));
        if (x !== layout.x || offsetMm !== layout.offsetMm) setRowsLayout({ ...layout, x, offsetMm });
      }
    },
    onPointerCancel: () => { rowDrag.current = null; },
  });
  const dragProps = (item: DragItem) => ({
    draggable: !disabled,
    onDragStart: (event: DragEvent) => {
      if (disabled) { event.preventDefault(); return; }
      dragged.current = item;
      event.dataTransfer.setData(transferType, `${item.kind}:${item.id}`);
      event.dataTransfer.effectAllowed = "move";
    },
    onDragEnd: clearDrag,
  });
  const dropProps = (kind: DragItem["kind"], key: string, apply: (item: DragItem, event: DragEvent) => void) => ({
    "data-drop-active": target === key || undefined,
    onDragOver: (event: DragEvent) => {
      if (!disabled && dragged.current?.kind === kind && event.dataTransfer.types.includes(transferType)) {
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = "move"; setTarget(key);
      }
    },
    onDrop: (event: DragEvent) => {
      const item = dragged.current;
      if (disabled || !item || item.kind !== kind || event.dataTransfer.getData(transferType) !== `${item.kind}:${item.id}`) return;
      event.preventDefault(); event.stopPropagation(); apply(item, event); clearDrag();
    },
  });
  const availableColumns = extraSalesOrderColumnIds.filter(id => !design.lineColumns.includes(id));
  const sampleFor = (id: SalesOrderColumn) => record.lines.map(line => salesOrderLineValue(line, id)).find(Boolean) ?? "";
  const fieldHidden = !!field && isRemovablePrintField(field) && !!design.hiddenFields?.includes(field);
  const inPage = !!field && Boolean(design.pagePositions?.[field]);
  const fieldPlaced = !!field && (inPage || design.headerFields.some(id => id === field) || design.footerFields.some(id => id === field));
  const selectedPosition = field && !fieldHidden ? fieldRectangle(field) : undefined;
  const editPrintTitle = () => {
    if (disabled) return;
    selectField("documentTitle");
    requestAnimationFrame(() => {
      const input = titleInputRef.current;
      input?.focus(); input?.select();
    });
  };
  const addSelectedField = () => {
    if (!field) return;
    if (fieldHidden) {
      const next = { ...design };
      const hidden = design.hiddenFields?.filter(item => item !== field);
      if (hidden?.length) next.hiddenFields = hidden; else delete next.hiddenFields;
      patch(next, salesOrderPageFields[field] + " baskıya geri eklendi.");
      return;
    }
    const count = Object.keys(design.pagePositions ?? {}).length;
    placeOnPage(field, selectedPosition ?? { x: 55, y: Math.min(94, 55 + count * 6), width: 40, height: 6 });
  };
  const editCoordinates = (keyPrefix: string, position: PrintRectangle, apply: (next: PrintRectangle) => void) => <div className="nx-print-coordinate-form" aria-label="Seçili alanın konumu">
    {([["x", "Sol (%)"], ["y", "Üst (%)"], ["width", "Genişlik (%)"], ["height", "Yükseklik (%)"]] as const).map(([key, label]) =>
      <label key={key}>{label}<input key={keyPrefix + key + position[key]} defaultValue={position[key]} type="number" min={0} max={100} disabled={disabled}
        onBlur={event => {
          const value = Number(event.currentTarget.value);
          if (!event.currentTarget.value || !Number.isFinite(value)) { event.currentTarget.value = String(position[key]); return; }
          if (value === position[key]) return;
          const next = clampOnPaper({ ...position, [key]: value });
          event.currentTarget.value = String(next[key]);
          apply(next);
        }} onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }} /></label>)}
  </div>;
  const coordinates = field && selectedPosition && editCoordinates(field, selectedPosition, next => placeOnPage(field, next));
  const fitSelectedField = field && selectedPosition && <button type="button" className="secondary nx-print-fit-field" disabled={disabled}
    onClick={() => placeOnPage(field, selectedPosition, true)}>İçeriğe sığdır</button>;
  const titleFields = <section className="nx-print-title-inspector" aria-labelledby={titlePanelId}>
    <button type="button" className="nx-print-title-back" onClick={() => {
      selectField(null);
      requestAnimationFrame(() => fieldListHeading.current?.focus());
    }}><ArrowLeft size={14} aria-hidden="true" /> Alan listesine dön</button>
    <header className="nx-print-title-heading">
      <span className="nx-print-title-icon" aria-hidden="true"><Type size={17} /></span>
      <div><h3 id={titlePanelId}>Baskı başlığı</h3><p>{inPage ? "Serbest konum" : "Varsayılan konum"}</p></div>
    </header>
    <label className="nx-print-title-label">Başlık metni
      <input ref={titleInputRef} name="print-title" value={template.title} maxLength={120} disabled={disabled}
        onChange={event => onTitleChange(event.target.value)} onBlur={onTextEditEnd} />
    </label>
    {selectedPosition && <div className="nx-print-title-geometry"><h4>Konum ve boyut</h4>{coordinates}</div>}
    <div className="nx-print-title-actions" aria-label="Başlık yerleşimi">
      {!inPage && <button type="button" className="secondary" disabled={disabled} onClick={addSelectedField}>Serbest konuma al</button>}
      {fitSelectedField}
      <button type="button" className="secondary nx-print-title-reset nx-print-delete-field" disabled={disabled || !inPage}
        title={inPage ? "Başlığı varsayılan konumuna döndür" : "Baskı başlığı bu tasarımda zorunludur"}
        onClick={() => removeField("documentTitle")}><Trash2 size={14} aria-hidden="true" /> Özel konumu sil</button>
    </div>
  </section>;
  const textFields = currentTextBox && <section className="nx-print-title-inspector" aria-labelledby={textBoxPanelId}>
    <button type="button" className="nx-print-title-back" onClick={() => selectField(null)}>
      <ArrowLeft size={14} aria-hidden="true" /> Alan listesine dön
    </button>
    <header className="nx-print-title-heading"><span className="nx-print-title-icon" aria-hidden="true"><Type size={17} /></span>
      <div><h3 id={textBoxPanelId}>Serbest metin</h3><p>Sabit başlık veya etiket</p></div></header>
    <label className="nx-print-title-label">Metin
      <input ref={textBoxInput} value={currentTextBox.text} placeholder="Örn. Müşteri bilgileri"
        maxLength={maxPrintTextLength} disabled={disabled}
        onChange={event => patchTextBox({ ...currentTextBox, text: event.target.value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "") }, currentTextBox.id)} onBlur={onTextEditEnd} />
    </label>
    <div className="nx-print-title-geometry"><h4>Konum ve boyut</h4>
      {editCoordinates(currentTextBox.id, currentTextBox.position, position => patchTextBox({ ...currentTextBox, position }))}
    </div>
    <button type="button" className="secondary nx-print-delete-field" disabled={disabled} onClick={() => removeTextBox(currentTextBox.id)}>
      <Trash2 size={14} aria-hidden="true" /> Metni sil
    </button>
  </section>;
  const alignButton = (direction: PrintAlignment | "horizontal" | "vertical", label: string, Icon: LucideIcon, minimum = 2) => <button type="button"
    className="secondary nx-print-align-button" aria-label={label} title={label}
    disabled={disabled || preview || selectedRects.length < minimum} onClick={() => alignGroup(direction)}><Icon size={17} aria-hidden="true" /></button>;
  const groupFields = <section className="nx-print-title-inspector" aria-label="Çoklu alan hizalama">
    <button type="button" className="nx-print-title-back" onClick={() => selectField(null)}>
      <ArrowLeft size={14} aria-hidden="true" /> Alan listesine dön
    </button>
    <h3>Alanları hizala</h3>
    <p role="status">{selectedRects.length} alan seçili</p>
    <p>Boş alandan fareyle bir kutu çizin. Shift veya Ctrl ile tek tek de seçebilirsiniz.</p>
    <p>Boşlukları eşitlemek için en az 3 alan seçin.</p>
    <details className="nx-print-inspector-group">
      <summary>Alan listesinden seç</summary>
      <div className="nx-print-group-picker">
        {pageFields.filter(id => design.pagePositions?.[id] || backdropFields[id]).map(id =>
          <label key={id}><input type="checkbox" checked={selectedGroup.includes(id)} disabled={disabled}
            onChange={() => toggleGroupItem(id)} /> {salesOrderPageFields[id]}</label>)}
        {textBoxes.map(box => <label key={box.id}><input type="checkbox" checked={selectedGroup.includes(box.id)} disabled={disabled}
          onChange={() => toggleGroupItem(box.id)} /> {box.text || "Boş serbest metin"}</label>)}
      </div>
    </details>
  </section>;
  const fields = multiMode || selectedGroup.length > 0 ? groupFields : currentTextBox ? textFields : field === "documentTitle" ? titleFields : <>
        <h3 ref={fieldListHeading} tabIndex={-1}>Belge alanları</h3>
        <p>Sayfadaki bir alanı tıklayın veya doğrudan sürükleyin. Satır başlıklarına tıklayarak sütunları düzenleyin.</p>
        {field && <h3>Seçili: {salesOrderPageFields[field]}</h3>}
        <div className="nx-print-design-nudges" aria-label="Alan yerleşimi">
          <button type="button" className="secondary" disabled={!field || disabled} onClick={addSelectedField}>
            {fieldHidden ? "Baskıya geri ekle" : field && backdropFields[field] && !inPage ? "Serbest konuma al" : "Sayfaya ekle"}
          </button>
          {field && !fieldHidden && <button type="button" className="secondary nx-print-delete-field"
            disabled={disabled || (!isRemovablePrintField(field) && !fieldPlaced)}
            title={!isRemovablePrintField(field) && !fieldPlaced ? "Bu bilgi baskıda korunur" : undefined}
            onClick={() => removeField(field, isRemovablePrintField(field))}><Trash2 size={14} aria-hidden="true" />
            {isRemovablePrintField(field) ? "Baskıdan kaldır" : "Özel konumu sil"}</button>}
        </div>
        {coordinates}
        {fitSelectedField}
        {field && inPage && field !== "copyStatus" && field !== "currency" && field !== "currencyLabel" && <label className="nx-print-field-label-option">
          <input type="checkbox" disabled={disabled} checked={!design.valueOnlyFields?.includes(field)} onChange={event => {
            const next = { ...design };
            const remaining = (design.valueOnlyFields ?? []).filter(id => id !== field);
            if (!event.target.checked) remaining.push(field);
            if (remaining.length) next.valueOnlyFields = remaining; else delete next.valueOnlyFields;
            patch(next, "Alan adı gösterimi güncellendi.");
          }} /> Alan adını yazdır
        </label>}
        <h3>Alan ekle</h3>
        <button type="button" className="secondary nx-print-delete-field" disabled={disabled || textBoxes.length >= maxPrintTextBoxes}
          onClick={addTextBox}><Plus size={14} aria-hidden="true" /> Serbest metin ekle</button>
        {pageFields.map(id => <button type="button" key={id} className="nx-print-design-block" aria-pressed={field === id} disabled={disabled}
          {...dragProps({ kind: "field", id })} onClick={() => selectField(id)}><GripVertical size={14} aria-hidden="true" />{salesOrderPageFields[id]}{isRemovablePrintField(id) && design.hiddenFields?.includes(id) && <small>Baskıda gizli</small>}</button>)}
  </>;
  const sheetBackdrop = useMemo(() => buildCommercePrintHtml(record, template, false, true), [record, template]);
  const readBackdrop = (iframe: HTMLIFrameElement) => {
    const doc = iframe.contentDocument;
    if (!doc) return;
    const pxPerMm = 96 / 25.4;
    const left = area.leftMm * pxPerMm, top = area.topMm * pxPerMm;
    const width = area.widthMm * pxPerMm, height = area.heightMm * pxPerMm;
    const toRect = (box: DOMRect) => {
      if (!box.width || !box.height || box.top >= top + height || box.bottom <= top) return null;
      // Snap the bounding rectangle outward, so selection chrome never cuts across the last glyph.
      const x = Math.floor((box.left - left) * 100 / width);
      const y = Math.floor((box.top - top) * 100 / height);
      return clampOnPaper({ x, y, width: Math.ceil((box.right - left) * 100 / width) - x,
        height: Math.ceil((box.bottom - top) * 100 / height) - y });
    };
    const positions: Partial<Record<SalesOrderPageField, PrintRectangle>> = {};
    for (const node of doc.querySelectorAll<HTMLElement>("[data-editor-field]")) {
      const key = node.dataset.editorField as SalesOrderPageField;
      if (!Object.hasOwn(salesOrderPageFields, key)) continue;
      const range = doc.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const rect = toRect(box.width ? box : node.getBoundingClientRect());
      if (rect) positions[key] = rect;
    }
    const locked = doc.querySelector("[data-editor-locked]");
    setBackdropLock(locked ? toRect(locked.getBoundingClientRect()) : null);
    const table = doc.querySelector("[data-editor-columns]");
    setBackdropFields(positions);
    setBackdropColumns(table ? toRect(table.getBoundingClientRect()) : null);
    const designedTable = doc.querySelector("[data-editor-table]");
    const overlayRect = (box: DOMRect): PrintRectangle | null => {
      const x = Math.max(0, (box.left - left) * 100 / width), y = Math.max(0, (box.top - top) * 100 / height);
      const w = Math.min(100 - x, box.width * 100 / width), h = Math.min(100 - y, box.height * 100 / height);
      return w > 0 && h > 0 ? { x, y, width: w, height: h } : null;
    };
    setRowsGeometry(designedTable ? overlayRect(designedTable.getBoundingClientRect()) : null);
    setRowCellBoxes(designedTable ? Array.from(designedTable.querySelectorAll<HTMLElement>("[data-print-cell]")).flatMap((cell, occurrence) => {
      const column = cell.dataset.printCell as SalesOrderColumn;
      const part = cell.dataset.printPart as RowPart;
      const rect = overlayRect(cell.getBoundingClientRect());
      return rect && Object.hasOwn(salesOrderColumns, column) && (part === "header" || part === "body") ? [{ rect, part, column, occurrence }] : [];
    }) : []);

  };
  const changePaper = (paper: SalesOrderDesign["paper"]) => {
    const next = { ...design };
    if (paper) next.paper = paper; else delete next.paper;
    if (design.pagePositions) next.pagePositions = Object.fromEntries(Object.entries(design.pagePositions)
      .map(([key, rect]) => [key, clampPageRectangle(rect, paper)]));
    if (design.textBoxes) next.textBoxes = design.textBoxes.map(box => ({ ...box, position: clampPageRectangle(box.position, paper) }));
    patch(next, "Sayfa ayarları güncellendi.");
  };
  const pageCanvas = <div className="nx-print-paper nx-print-whole-sheet" ref={sheetRef}
    onPointerDown={beginSelectionDrag} onPointerMove={updateSelectionDrag} onPointerUp={finishSelectionDrag}
    onPointerCancel={cancelSelectionDrag} onLostPointerCapture={cancelSelectionDrag}
    onClickCapture={event => {
      if (!suppressCanvasClick.current) return;
      suppressCanvasClick.current = false;
      event.stopPropagation();
    }}
    style={{ aspectRatio: paper.widthMm / paper.heightMm }}>
    <iframe ref={backdropRef} title="Serbest yerleşim belge zemini" tabIndex={-1} inert sandbox="allow-same-origin"
      style={{ width: paper.widthMm + "mm", height: paper.heightMm + "mm",
        transform: "scale(" + (sheetWidth / (paper.widthMm * 96 / 25.4)) + ")" }}
      srcDoc={sheetBackdrop} onLoad={event => readBackdrop(event.currentTarget)} />
    <div className="nx-print-free-plane nx-print-full-plane" ref={planeRef} aria-label="Tam sayfa serbest yerleşim"
      style={{ inset: [margins.topMm / paper.heightMm, margins.rightMm / paper.widthMm,
        margins.bottomMm / paper.heightMm, margins.leftMm / paper.widthMm].map(side => (side * 100) + "%").join(" ") }}
      {...dropProps("field", "full-page", (item, event) => {
        if (item.kind !== "field") return;
        const bounds = event.currentTarget.getBoundingClientRect();
        if (!bounds.width || !bounds.height) return;
        placeOnPage(item.id, { ...(design.pagePositions?.[item.id] ?? { width: 38, height: 6 }),
          x: (event.clientX - bounds.left) * 100 / bounds.width, y: (event.clientY - bounds.top) * 100 / bounds.height });
      })}>
      {selectionBox && <div className="nx-print-selection-box" aria-hidden="true" style={printRectangleStyle(selectionBox)} />}
      {backdropLock && <button type="button" className="nx-print-backdrop-columns nx-print-backdrop-lock"
        title="Taslak, iptal veya geçersizlik uyarısı korunur" aria-label="Bu belge uyarısı sabit" style={printRectangleStyle(backdropLock)}
        onClick={() => setStatus("Taslak, iptal veya geçersizlik uyarısı korunur ve taşınamaz.")}>
        <LockKeyhole size={11} aria-hidden="true" />
      </button>}
      {!design.rowsLayout && backdropColumns && <button type="button" className="nx-print-backdrop-columns" aria-label="Satır düzenini aç" aria-pressed={rowSelected}
        style={printRectangleStyle(backdropColumns)} disabled={disabled}
        {...dropProps("column", "columns", item => { if (item.kind === "column") moveColumn(item.id, null); })} onClick={() => {
          selectRows(true);
        }} />}
      {design.rowsLayout && rowsGeometry && <>
        {rowSelected && <span className="nx-print-rows-outline" style={printRectangleStyle(rowsGeometry)} aria-hidden="true" />}
        <button type="button" className="nx-print-rows-handle" aria-label="Belge Satırları bölümünü taşı" disabled={disabled}
          style={{ left: rowsGeometry.x + "%", top: rowsGeometry.y + "%" }} {...handleRowsGesture(false)}
          onClick={() => selectRowsTarget({ kind: "section" })}><GripVertical size={12} aria-hidden="true" /></button>
        {rowSelected && <button type="button" className="nx-print-rows-handle is-resize" aria-label="Belge Satırları tablosunu boyutlandır" disabled={disabled}
          style={{ left: (rowsGeometry.x + rowsGeometry.width) + "%", top: rowsGeometry.y + "%" }} {...handleRowsGesture(true)}
          onClick={() => selectRowsTarget({ kind: "table" })} />}
        {rowSelected && rowCellBoxes.filter(cell => cell.part === "header").slice(0, -1).map((cell, index) => {
          const neighbor = headerColumns[index + 1];
          return <button type="button" key={"divider-" + cell.column} className="nx-print-column-handle"
            aria-label={salesOrderColumns[cell.column] + " sütun genişliğini değiştir"} disabled={disabled}
            style={{ left: (cell.rect.x + cell.rect.width) + "%", top: cell.rect.y + "%", height: cell.rect.height + "%" }}
            {...columnGesture(cell.column, neighbor)} onKeyDown={event => {
              if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
              event.preventDefault();
              resizeColumns(cell.column, neighbor, event.key === "ArrowRight" ? 1 : -1);
            }} />;
        })}
        {rowCellBoxes.map(cell => <button key={cell.occurrence} type="button" className="nx-print-row-cell-target"
          aria-label={rowSelectionTitle({ kind: "cell", part: cell.part, column: cell.column })}
          aria-pressed={rowSelected && rowsTarget.kind === "cell" && rowsTarget.part === cell.part && rowsTarget.column === cell.column}
          disabled={disabled} style={printRectangleStyle(cell.rect)}
          onClick={() => selectRowsTarget({ kind: "cell", part: cell.part, column: cell.column })} />)}
      </>}
      {pageFields.map(id => {
        if (isRemovablePrintField(id) && design.hiddenFields?.includes(id)) return null;
        const saved = design.pagePositions?.[id];
        const rect = fieldRectangle(id);
        if (!rect) return null;
        return <PrintPositionedField key={id} id={id} rect={rect} value={salesOrderPageFieldValue(record, id, template)}
          selected={field === id || selectedGroup.includes(id)} multiMode={multiMode} onToggleSelect={() => toggleGroupItem(id)} showLabel={id !== "currency" && id !== "currencyLabel" && !design.valueOnlyFields?.includes(id)} canvasOverlay fromBackdrop={!saved} disabled={disabled} clamp={clampOnPaper}
          onSelect={() => {
            selectField(id);
            requestAnimationFrame(() => { if (fieldInspectorRef.current) fieldInspectorRef.current.scrollTop = 0; });
          }}
          onEdit={id === "documentTitle" ? editPrintTitle : undefined}
          onChange={next => placeOnPage(id, next)} />;
      })}
      {textBoxes.map(box => <PrintPositionedField key={box.id} id="documentTitle" textBoxId={box.id}
        rect={box.position} value={box.text} selected={selectedTextBox === box.id || selectedGroup.includes(box.id)} multiMode={multiMode} onToggleSelect={() => toggleGroupItem(box.id)} showLabel={false}
        canvasOverlay={!!box.text.trim()} disabled={disabled} clamp={clampOnPaper}
        onSelect={() => selectTextBox(box.id)} onEdit={() => selectTextBox(box.id, true)}
        onChange={position => patchTextBox({ ...box, position })} />)}
    </div>
  </div>;
  return <>
    <div className="nx-print-studio-toolbar" aria-label="Tuval araçları">
      <PrintPaperControls paper={design.paper} disabled={disabled} onChange={changePaper} />
      <div className="nx-print-zoom-group">
        <button type="button" aria-label="Uzaklaştır" disabled={zoom === 50 || preview} onClick={() => setZoom(Math.max(50, (zoom ?? 100) - 25))}><Minus size={14} aria-hidden="true" /></button>
        <select aria-label="Yakınlaştırma" value={zoom ?? "fit"} disabled={preview} onChange={event => setZoom(event.target.value === "fit" ? null : Number(event.target.value))}>
          <option value="fit">Sayfaya sığdır</option>{[50, 75, 100, 125, 150].map(value => <option key={value} value={value}>{value}%</option>)}
        </select>
        <button type="button" aria-label="Yakınlaştır" disabled={zoom === 150 || preview} onClick={() => setZoom(Math.min(150, (zoom ?? 100) + 25))}><Plus size={14} aria-hidden="true" /></button>
      </div>
      <button type="button" className="secondary" disabled={disabled || !canUndo} title="Son tasarım değişikliğini geri al"
        onClick={() => { onUndo(); setStatus("Son tasarım değişikliği geri alındı."); }}>
        <Undo2 size={15} aria-hidden="true" /> Geri Al
      </button>
      <div className="nx-print-alignment-tools" role="group" aria-label="Hizalama ve boşluklar">
        <div role="group" aria-label="Yatay hizalama">
          {alignButton("left", "Sola hizala", AlignStartVertical)}
          {alignButton("hcenter", "Yatay ortala", AlignCenterVertical)}
          {alignButton("right", "Sağa hizala", AlignEndVertical)}
          {alignButton("horizontal", "Yatay boşlukları eşitle", AlignHorizontalSpaceBetween, 3)}
        </div>
        <div role="group" aria-label="Dikey hizalama">
          {alignButton("top", "Üste hizala", AlignStartHorizontal)}
          {alignButton("vcenter", "Dikey ortala", AlignCenterHorizontal)}
          {alignButton("bottom", "Alta hizala", AlignEndHorizontal)}
          {alignButton("vertical", "Dikey boşlukları eşitle", AlignVerticalSpaceBetween, 3)}
        </div>
      </div>
      <div className="nx-print-mode-group" aria-label="Görünüm"><button type="button" aria-pressed={!preview} onClick={() => setPreview(false)}>Tasarım</button>
        <button type="button" aria-pressed={preview} onClick={() => setPreview(true)}><Eye size={14} aria-hidden="true" /> Önizleme</button></div>
    </div>
    <aside className={"nx-print-toolbox" + (design.rowsLayout && rowsTreeOpen && !preview ? " has-tree" : "")} aria-label="Tasarım araçları">
      <div className="nx-print-toolbox-icons">
      <button type="button" title="Belge başlığını düzenle" aria-label="Belge başlığını seç" aria-pressed={field === "documentTitle"} onClick={() => { setPreview(false); editPrintTitle(); }}><FileText size={19} aria-hidden="true" /></button>
      <button type="button" title="Satır sütunları" aria-label="Satır sütunlarını seç" aria-pressed={rowSelected} onClick={() => { setPreview(false); setRowsTarget({ kind: "table" }); selectRows(true); }}><TableProperties size={19} aria-hidden="true" /></button>
      <button type="button" title="Belge alanları" aria-label="Belge alanlarını aç" onClick={() => { setPreview(false); selectField(null); }}><Database size={19} aria-hidden="true" /></button>
      <button type="button" title={design.rowsLayout ? "Belge Yapısı" : "Belge Satırları bölümü ekle"} disabled={disabled}
        aria-label={design.rowsLayout ? "Belge Yapısını aç veya kapat" : "Belge Satırları bölümü ekle"}
        aria-pressed={design.rowsLayout ? rowsTreeOpen : undefined}
        onClick={() => {
          if (design.rowsLayout) { setPreview(false); setRowsTreeOpen(open => !open); }
          else { setRowsLayout({ ...defaultRowsLayout }); setRowsTreeOpen(true); selectRowsTarget({ kind: "section" }); }
        }}>{design.rowsLayout ? <TableProperties size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}</button>
      </div>
      {design.rowsLayout && rowsTreeOpen && !preview && <RowsTree columns={design.lineColumns} selected={rowSelected ? rowsTarget : null} onSelect={selectRowsTarget} />}
    </aside>
    <section className="nx-print-design-canvas" aria-label="Tasarım tuvali" onKeyDown={event => {
      if (event.key !== "Escape" || !rowSelected || !design.rowsLayout) return;
      if (rowsTarget.kind === "cell") selectRowsTarget({ kind: "row", part: rowsTarget.part });
      else if (rowsTarget.kind === "row") selectRowsTarget({ kind: "table" });
      else if (rowsTarget.kind === "table") selectRowsTarget({ kind: "section" });
      else { selectField(null); setInspector("properties"); }
      event.preventDefault(); event.stopPropagation();
    }} onClick={event => {
      if (preview || (!field && !rowSelected && !currentTextBox && !multiMode && !selectedGroup.length) || !(event.target instanceof Element)) return;
      const target = event.target;
      if (target === event.currentTarget
        || target.matches(".nx-print-paper-scroll,.nx-print-artboard,.nx-print-whole-sheet,.nx-print-full-plane")
        || target.closest(".nx-print-ruler")) { selectField(null); setInspector("properties"); }
    }}>
      <div className="nx-print-paper-scroll" hidden={preview}>
        <div className="nx-print-artboard" style={{ width: zoom === null
          ? "min(100%, " + (paper.widthMm * 2.7 + 18) + "px" + ", calc((var(--nx-print-fit-height) - 44px) * " + (paper.widthMm / paper.heightMm) + " + 18px)" + ")"
          : paper.widthMm * 2.7 + 18, zoom: zoom === null ? undefined : zoom / 100 }}>
          <div className="nx-print-ruler is-horizontal" aria-hidden="true">{rulerTicks(paper.widthMm).map(n => <span key={n}>{n}</span>)}</div>
          <div className="nx-print-ruler is-vertical" aria-hidden="true">{rulerTicks(paper.heightMm).map(n => <span key={n}>{n}</span>)}</div>
          {pageCanvas}
        </div>
      </div>
      <div className="nx-print-artwork-preview" hidden={!preview}>{children}</div>
    </section>
    <aside className="nx-print-studio-inspector" aria-label="Tasarım denetçisi">
      <div className="nx-print-design-palette" ref={fieldInspectorRef} hidden={inspector !== "fields"}>{fields}</div>
      <div className="nx-print-studio-properties" hidden={inspector !== "properties"}>
      <h3>Özellikler</h3>
      {!rowSelected && !field && !currentTextBox && !selectedGroup.length && <details className="nx-print-inspector-group" open>
        <summary>Sayfa Ayarları</summary>
        <PrintPaperControls paper={design.paper} disabled={disabled} onChange={changePaper} section="margins" />
      </details>}
      {rowSelected && design.rowsLayout && <RowsInspector key={rowSelectionTitle(rowsTarget)} layout={design.rowsLayout} selected={rowsTarget}
        disabled={disabled} change={setRowsLayout} remove={removeRowsLayout} />}
      {rowSelected && (!design.rowsLayout || rowsTarget.kind === "table") && <details ref={rowDetailsRef} className="nx-print-inspector-group" open>
        <summary>Satır düzeni</summary>
        <div className="nx-print-column-manager">
          <h4>Yazdırılan sütunlar <span>{design.lineColumns.length}</span></h4>
          <p>Liste, belgedeki soldan sağa sıralamayı gösterir.</p>
          <ol className="nx-print-column-list" aria-label="Yazdırılan sütunlar">
            {design.lineColumns.map((id, index) => {
              const label = salesOrderColumns[id];
              const sample = sampleFor(id);
              return <li key={id} data-column-selected={column === id || undefined} {...dropProps("column", "column-list-" + id, item => {
                if (item.kind === "column" && item.id !== id) moveColumn(item.id, id);
              })}>
                <button type="button" className="nx-print-column-name" aria-pressed={column === id} onClick={() => setColumn(id)}
                  {...dragProps({ kind: "column", id })} disabled={disabled}>
                  <GripVertical size={13} aria-hidden="true" /><span>{label}<small title={sample}>{sample || "Belgede değer yok"}</small></span>
                </button>
                <div className="nx-print-column-actions">
                  <button type="button" disabled={disabled || index === 0} aria-label={label + " sütununu sola taşı"} title="Sola taşı" onClick={() => moveColumn(id, design.lineColumns[index - 1])}><ChevronUp size={14} aria-hidden="true" /></button>
                  <button type="button" disabled={disabled || index === design.lineColumns.length - 1} aria-label={label + " sütununu sağa taşı"} title="Sağa taşı" onClick={() => moveColumn(id, design.lineColumns[index + 2] ?? null)}><ChevronDown size={14} aria-hidden="true" /></button>
                  {isExtraSalesOrderColumn(id) && <button type="button" disabled={disabled} aria-label={label + " sütununu kaldır"} title="Kaldır" onClick={() => removeColumn(id)}><X size={14} aria-hidden="true" /></button>}
                </div>
              </li>;
            })}
          </ol>
          <h4>Eklenebilecek alanlar</h4>
          {!availableColumns.length && <p>Eklenebilecek başka alan yok.</p>}
          <ul className="nx-print-column-list" aria-label="Eklenebilecek satır alanları">
            {availableColumns.map(id => <li key={id}><button type="button" className="nx-print-column-name nx-print-column-add"
              disabled={disabled} aria-label={salesOrderColumns[id] + " satıra ekle"} onClick={() => moveColumn(id, null)}
              {...dragProps({ kind: "column", id })}><Plus size={14} aria-hidden="true" /><span>{salesOrderColumns[id]}</span></button></li>)}
          </ul>
        </div>
      <button type="button" className="secondary nx-print-design-reset" disabled={disabled || !isSalesOrderDesign(template.salesOrderDesign)}
        onClick={() => {
          const next = newSalesOrderDesign();
          if (design.paper) next.paper = design.paper;
          if (design.companyTitle) next.companyTitle = design.companyTitle;
          onChange(next.paper || next.companyTitle ? next : null);
          setColumn("item"); setStatus("Alanlar ve sütunlar standart düzene döndü.");
        }}>Alan ve sütunları sıfırla</button>
      </details>}
      <details className="nx-print-inspector-group" hidden={rowSelected && !!design.rowsLayout} open><summary>Firma tasarımı</summary>{properties}</details>
      </div>
      <div className="nx-print-inspector-switch" aria-label="Denetçi bölümleri">
        <button type="button" title="Özellikler" aria-label="Özellikler" aria-pressed={inspector === "properties"} onClick={() => setInspector(field || currentTextBox || selectedGroup.length ? "fields" : "properties")}><Settings2 size={18} aria-hidden="true" /></button>
        <button type="button" title="Belge alanları" aria-label="Belge alanları" aria-pressed={inspector === "fields"} onClick={() => selectField(null)}><Database size={18} aria-hidden="true" /></button>
      </div>
    </aside>
    <footer className="nx-print-studio-actions" onClickCapture={event => {
      const button = (event.target as HTMLElement).closest<HTMLButtonElement>('button[type="submit"]');
      const form = button?.form;
      const group = form?.closest("details");
      if (!form || (inspector === "properties" && group?.open && !group.hidden)) return;
      event.preventDefault();
      setInspector("properties");
      if (rowSelected && design.rowsLayout) setRowSelected(false);
      if (group) group.open = true;
      requestAnimationFrame(() => form.requestSubmit());
    }}><p role="status">{status || "Yalnızca firmanın satış siparişi baskı tasarımı değiştirilir."}</p><div>{actions}</div></footer>
  </>;
}
