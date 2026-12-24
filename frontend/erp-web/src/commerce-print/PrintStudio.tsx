import { PrintToolboxTableBoundaries } from "./PrintToolboxTableBoundaries";
import { resizeFreeRowGroup, type FreeRowResizeMember } from "./printFreeRowGroupResize";
import { fitPrintCanvasMenu, focusPrintCanvasMenuItem } from "./printCanvasMenuPosition";
import { printMeasureDisplay, printMeasurePercent } from "./printMeasure";
import { isPrintDataField, printDataFieldIds, type PrintDataField } from "./printDataFields";
import { applyPrintTableCellStyles, printTableCellRange, changePrintTableCell, reorderPrintTablePart, type PrintTableReorder, type PrintTableCellOperation, alignPrintTableCellStyles, defaultPrintTableWidths, deletePrintTablePart, insertPrintTablePart, printTableWidths, type PrintTableInsert, newPrintToolboxItem, toolboxBarcodeValue, printToolboxLabels, type PrintToolboxItem, type PrintToolboxKind } from "./printToolbox";
import { preparePrintToolboxImage, toolboxImageUrlLimit, toolboxTotalImagesLimit } from "./printToolboxImage";
import { defaultPrintFormula, isPrintCalculation, isPrintFormulaField, isPrintFormulaOperation, printCalculations, printFormulaCaption, printFormulaFields, printFormulaOperations, printFormulaValue, isSharedPrintFormulaId, validSharedPrintFormulas, type PrintCalculation, type PrintFormula, type SharedPrintFormula, type SharedPrintFormulaId } from "./printCalculatedFields";
import { isPrintGroupField, isPrintSummary, newPrintSummary, printGroupFields, printSummaryFields, printSummaryOperations, printSummaryOptions } from "./printRowGrouping";
import { printComponentVisible, printFormulaThresholdOperators, printFormulaVisibilityOptions, printFormulaVisibilityParts, printVisibilityGroups, prunePrintVisibility, supportsPrintVisibility, supportsPrintVisibilityRule } from "./printVisibility";
import { AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignHorizontalSpaceBetween, AlignVerticalSpaceBetween, AlignStartHorizontal, AlignStartVertical, ArrowDownToLine, ArrowRightToLine, ArrowUpToLine, ArrowLeftToLine, BarChart3, Barcode, Circle, Crop, Gauge, ChevronDown, ChevronUp, ClipboardPaste, Copy, Image as PictureIcon, Database, Eye, FileCheck2, Grid2X2, GripVertical, Group, Hash, ListTree, LockKeyhole, LockKeyholeOpen, Magnet, Maximize, Minimize, Minus, PaintRoller, MoveHorizontal, MoveVertical, Plus, Redo2, Scissors, Settings2, Square, SquareCheck, Table2, TableProperties, Trash2, Type, Undo2, Ungroup, X, TrendingUp, type LucideIcon } from "lucide-react";
import { PrintPreflightPanel } from "./PrintPreflightPanel";
import { PrintShapeInspector } from "./PrintShapeInspector";
import { isPrintShapeKind, maxPrintShapes, printShapeLabels, type PrintShape, type PrintShapeKind } from "./printShapes";
import { useCallback, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type DragEvent, type PointerEvent, type KeyboardEvent, type ReactNode } from "react";
import { buildCommercePrintHtml, canPlaceCopyNotice, salesOrderLineValue, salesOrderPageFieldValue, salesOrderDesignFieldText, type PrintTemplate, type PrintableDocument } from "./commercePrint";
import { freeRowFieldLabel, RowsInspector, RowsTree, rowSelectionTitle, type RowsSelection } from "./PrintRowsInspector";
import { addFreeRowHeader, preserveCustomizedFreeRowHeaders, clampFreeRowField, defaultRowsLayout, freeRowFieldIds, freeRowHeaderField, freeRowHeightBounds, moveFreeRowHeaderField, newFreeRowBand, type FreeRowBand, type FreeRowField, type FreeRowFieldId, type PrintRowsLayout, type RowPart, type RowStyle } from "./printRowsLayout";
import { PrintPropertyHeader } from "./PrintPropertyHeader";
import { PrintDocumentFieldStyleControls } from "./PrintDocumentFieldStyleControls";
import { PrintSharedStyleControls, type ChangeSharedPrintStyle } from "./PrintSharedStyleControls";
import { applyPrintFormat, capturePrintFormat } from "./printFormatClipboard";
import type { PrintDocumentStyle } from "./printDocumentFieldStyle";
import { hasVisiblePrintBox } from "./printDocumentFieldStyle";
import { PrintNamedStyleControls } from "./PrintNamedStyleControls";
import { linkPrintStyle, resolvedPrintFieldStyle, setLocalPrintStyle } from "./printNamedStyles";
import "./print-document-field-style.css";
import "./print-studio-toolbar.css";
import { SquarePen } from "lucide-react";
import { defaultPrintSparklineColor, isPrintSparklineColor, isPrintSparklineMeasure, printSparklineMeasures } from "./printSparkline";
import { PrintGaugeTargetControls } from "./PrintGaugeTargetControls";
import { defaultPrintGaugeColor, isPrintGaugeColor, isPrintGaugeCurrency, isPrintGaugeMeasure, printGaugeMeasures } from "./printGauge";
import { isPrintChartColor, isPrintChartMeasure, printChartMeasures, printDefaultChartColor } from "./printChart";
import { changePrintPanel, isPrintPanelFill, maxPanelMembers, panelContains, panelMemberRects, prunePrintPanelMembers, validPrintPanelMembers } from "./printPanel";
import { PrintRichTextControls } from "./PrintRichTextControls";
import { characterCombValue, isPrintCharacterCombSource, printCharacterCombBounds, printCharacterCombCells, printCharacterCombSources, printCharacterCombTextLimit } from "./printCharacterComb";
import { PrintFormulaThresholdControls } from "./PrintFormulaThresholdControls";
import { PrintSharedFormulaControls } from "./PrintSharedFormulaControls";
import { PrintFieldPicker } from "./PrintFieldPicker";
import { PrintSourceWizard } from "./PrintSourceWizard";
import { orderDatasetCatalog, type PrintOrderDataset } from "./printOrderDatasetCatalog";
import { canMovePrintComponents, movePrintComponentsToSection, printMoveTargets, translateFreePrintComponents } from "./printSectionMove";
import { exactPrintGroup, groupPrintComponents, prunePrintGroups, ungroupPrintComponents } from "./printComponentGroups";
import { printGroupBounds, printGroupOffset, type PrintGroupOffset } from "./printGroupMove";
import { changesLockedPrintGeometry, setPrintComponentLocks } from "./printComponentLocks";
import { movePrintLayers, printLayerRanks, readPrintLayers, prunePrintLayers, reorderPrintLayerAt, samePrintLayers, type PrintLayerAction } from "./printLayerOrder";
import { PrintReportExplorer, type PrintExplorerItem, type PrintExplorerNode, type PrintExplorerDrag, type PrintExplorerDrop } from "./PrintReportExplorer";
import { isPrintPageBreakSection, measurePrintPageBreakTargets, printPageBreakLabels, printPageBreakSections, updatePrintPageBreaks, type PrintPageBreakSection } from "./printPageBreaks";
import "./print-page-break-markers.css";
import { PrintCrossBandControls } from "./PrintCrossBandControls";
import { crossBandAnchors, crossBandFragments, crossBandName, measureCrossBandBounds, validCrossBands, type CrossBand, type CrossBandBounds } from "./printCrossBands";
import "./print-cross-bands.css";
import { PrintContentsPageControls } from "./PrintContentsPageControls";
import { defaultPrintContentsPage, isPrintBookmarkTarget, validPrintContentsPage, type PrintBookmarkTarget, type PrintContentsPage } from "./printContentsPage";
import { barcodeSizeLimits, clampBarcodeRectangle } from "./printBarcodeGeometry";
import { minToolboxBarcodeHeightMm } from "./printToolboxBarcode";
import { PrintVerticalControls } from "./PrintVerticalControls";
import { defaultVerticalPrint, validVerticalPrint } from "./printVerticalRows";
import { PrintTemplateAppendixControls } from "./PrintTemplateAppendixControls";
import { noTemplateAppendixSources, validTemplateAppendix, type TemplateAppendixSource } from "./printTemplateAppendix";
import { PrintFulfillmentDetailControls } from "./PrintFulfillmentDetailControls";
import { PrintReservationDetailControls } from "./PrintReservationDetailControls";
import { defaultReservationDetail } from "./printReservationDetail";
import { defaultFulfillmentDetail } from "./printFulfillmentDetail";
import { PrintVatDetailControls } from "./PrintVatDetailControls";
import { PrintReportSubBandControls } from "./PrintReportSubBandControls";
import { PrintReportBandControls } from "./PrintReportBandControls";
import { defaultReportSubBand, printReportSubBandCanvas, reportSubBandVisible, type PrintReportSubBand, printReportBandCanvas, printReportBandKinds, printReportBandLabels, validReportBands, type PrintReportBand, type PrintReportBandKind } from "./printReportBands";
import { PrintPageBandControls } from "./PrintPageBandControls";
import { maxAvailablePageBandMm, minPageBandMm, minimumPageBandMargins, printPageBandCanvas, printPageBandKinds, printPageBandLabels, validPageBands, type PrintPageBandKind, type PrintPageBands } from "./printPageBands";
import { maxRunningFooterLength, minRunningFooterMarginMm, runningFooterLayout, validRunningFooter } from "./printRunningFooter";
import { maxRunningHeaderLength, minRunningHeaderMarginMm, validRunningHeaderText, type RunningHeaderAlignment } from "./printRunningHeader";
import { isPrintPageInfoFormat, isPrintPageNumbering, minPageNumberMarginMm, pageNumberOptions, printPageInfoFormats } from "./printPageNumbering";
import { PrintPaperControls } from "./PrintPaperControls";
import { PrintGrid, PrintRuler } from "./PrintRuler";
import { measureCompactPrintViewport, type CompactPrintViewport } from "./printCompactViewport";
import "./print-compact-viewport.css";
import { PrintMarginCanvasGuide, PrintMarginHandles, type PrintMarginDragPreview } from "./PrintMarginHandles";
import { PrintSectionGuides, PrintSectionRail, readPrintSectionRail, type PrintCanvasBand } from "./PrintSectionRail";
import { printGridSteps, snapPrintGridPosition, type PrintGridStep } from "./printMillimeterGrid";
import { snapPrintPosition, type PrintSnapGuides } from "./printSnapGuides";
import { resizePrintFieldSizes } from "./printEqualSize";
import { copyPrintTextBox, insertPrintTextCopy, type PrintTextCopy } from "./printTextReuse";
import { PrintSectionHeightControls } from "./PrintSectionHeightControls";
import { isPrintHeightSection, type PrintHeightSection } from "./printSectionHeights";
import { PrintPositionedField } from "./PrintPositionedField";
import { isPrintLabelHeight, canHidePrintComponent, isPrintTotalField, isPairedPrintField, printCaptionFor, printValueForCaption, alignPrintRectangles, distributePrintRectangles, clampPageRectangle, clampPrintLabelRectangle, defaultPrintPaper, extraSalesOrderColumnIds, isExtraSalesOrderColumn, isRemovablePrintField, isSalesOrderBandField, isSalesOrderDesign, minimumPrintPageWidth, minimumPrintPageHeight, maxPrintTextBoxes, maxPrintTextLength, moveSalesOrderItem, newSalesOrderDesign, printAreaMm, printPaperMargins, salesOrderColumns, salesOrderPageFieldIds, salesOrderPageFields, printRectangleStyle,
  type PrintAlignment, type PrintRectangle, type PrintTextBox, type SalesOrderColumn, type SalesOrderDesign, type SalesOrderPageField } from "./salesOrderDesign";

type PrintGroupAction = PrintAlignment | "horizontal" | "vertical" | "equalWidth" | "equalHeight";
const transferType = "application/x-nexora-sales-order-layout";
const zoomLevels = [50, 75, 100, 125, 150, 175, 200];
const minZoom = zoomLevels[0];
const maxZoom = zoomLevels[zoomLevels.length - 1];
const zoomStep = 25;
const shiftZoom = (current: number | null, direction: -1 | 1) =>
  Math.min(maxZoom, Math.max(minZoom, (current ?? 100) + direction * zoomStep));
type ToolboxPick = PrintToolboxKind | "label" | "subreport" | "pageBreak" | "crossLine" | "crossBox" | "contentsPage" | PrintShapeKind;
const toolboxPaletteEntries: { id: ToolboxPick; label: string; Icon: LucideIcon; aria?: string }[] = [
  { id: "label", label: "Etiket", Icon: Type },
  { id: "richText", label: "Zengin Metin", Icon: SquarePen },
  { id: "table", label: "Tablo", Icon: Table2 },
  { id: "subreport", label: "Alt Rapor", Icon: FileCheck2 },
  { id: "picture", label: "Görsel", Icon: PictureIcon },
  { id: "check", label: "Onay Kutusu", Icon: SquareCheck },
  { id: "barcode", label: "Barkod", Icon: Barcode },
  { id: "pageInfo", label: "Sayfa Bilgisi", Icon: Hash },
  { id: "pageBreak", label: "Sayfa Sonu", Icon: Scissors },
  { id: "contentsPage", label: "İçindekiler", Icon: ListTree },
  { id: "crossLine", label: crossBandName("line"), Icon: GripVertical },
  { id: "crossBox", label: crossBandName("box"), Icon: Square },
  { id: "characterComb", label: "Karakter Kutuları", Icon: Grid2X2 },
  { id: "line", label: "Çizgi", Icon: Minus, aria: "Yatay çizgi ekle" },
  { id: "rectangle", label: "Dikdörtgen", Icon: Square, aria: "Dikdörtgen / çerçeve ekle" },
  { id: "ellipse", label: "Şekil", Icon: Circle },
  { id: "panel", label: "Panel", Icon: Group },
  { id: "chart", label: "Grafik", Icon: BarChart3 },
  { id: "gauge", label: "Gösterge", Icon: Gauge },
  { id: "sparkline", label: "Mini Grafik", Icon: TrendingUp },
  { id: "crossTab", label: "Çapraz Tablo", Icon: Grid2X2 },
];
type CanvasClipboard = { type: "shape"; item: PrintShape } | { type: "tool"; item: PrintToolboxItem };
type TableCell = { row: number; column: number };
type CanvasMenu = { id?: string; band?: string; x: number; y: number; at?: Pick<PrintRectangle, "x" | "y">; cell?: TableCell };
type DragItem = { kind: "data"; id: PrintDataField | SharedPrintFormulaId } | { kind: "tool"; id: ToolboxPick } | { kind: "column"; id: SalesOrderColumn };

export function PrintStudio({ template, record, sourceToken, appendixSources = noTemplateAppendixSources, disabled, onChange, onTemplateChange, onTextEditEnd, canUndo, onUndo, canRedo, onRedo, properties, actions, children, fullscreen }: {
  template: PrintTemplate; record: PrintableDocument; sourceToken?: string; appendixSources?: readonly TemplateAppendixSource[]; disabled: boolean; onChange: (design: SalesOrderDesign | null, group?: string) => void;
  onTemplateChange?: (value: Partial<PrintTemplate>, group?: string) => void;
  fullscreen?: { active: boolean; toggle: () => void };
  onTextEditEnd: () => void; canUndo: boolean; onUndo: () => void; canRedo: boolean; onRedo: () => void; properties: ReactNode; actions: ReactNode; children: ReactNode;
}) {
  const storedDesign = useMemo(() => isSalesOrderDesign(template.salesOrderDesign) ? template.salesOrderDesign : newSalesOrderDesign(), [template.salesOrderDesign]);
  const design = useMemo(() => {
    if (storedDesign.verticalRows?.enabled) return storedDesign;
    if (storedDesign.rowsLayout?.freeBand) {
      const rowsLayout = preserveCustomizedFreeRowHeaders(storedDesign.rowsLayout);
      return rowsLayout === storedDesign.rowsLayout ? storedDesign : { ...storedDesign, rowsLayout };
    }
    const rows = storedDesign.rowsLayout ?? defaultRowsLayout;
    const freeBand = newFreeRowBand(storedDesign.lineColumns, rows);
    if (!storedDesign.rowsLayout) freeBand.returnToStandard = true;
    return { ...storedDesign, rowsLayout: preserveCustomizedFreeRowHeaders({ ...rows, freeBand }) };
  }, [storedDesign]);
  const lockedIds = new Set(design.lockedComponents);
  const paper = design.paper ?? defaultPrintPaper;
  const area = printAreaMm(paper);
  const unit = design.measureUnit ?? "mm";
  const margins = printPaperMargins(paper);
  const [rulerMargin, setRulerMargin] = useState<PrintMarginDragPreview | null>(null);
  const [fullPaperView, setFullPaperView] = useState(false);
  const [compactViewport, setCompactViewport] = useState<CompactPrintViewport | null>(null);
  const compact = !fullPaperView && compactViewport?.paperHeightMm === paper.heightMm
    && compactViewport.paperWidthMm === paper.widthMm ? compactViewport : null;
  const rulerMinimum = {
    topMm: minimumPageBandMargins(design.pageBands).topMm || (design.continuationHeader || design.repeatDocumentNumber ? 7 : 0),
    bottomMm: minimumPageBandMargins(design.pageBands).bottomMm || (design.runningFooter || design.pageNumbering ? 7 : 0),
  };
  const clampOnPaper = (rect: PrintRectangle) => clampPageRectangle(rect, paper);
  const clampPageField = (id: SalesOrderPageField, rect: PrintRectangle) => clampPageRectangle(rect, paper, id);
  const [rowSelected, setRowSelected] = useState(false);
  const [rowsTarget, setRowsTarget] = useState<RowsSelection>({ kind: "section" });
  const [rowsTreeOpen, setRowsTreeOpen] = useState(false);
  const [rowMulti, setRowMulti] = useState<readonly string[]>([]);
  const [inspectedSection, setInspectedSection] = useState<PrintHeightSection | null>(null);
  const rowKey = (id: FreeRowFieldId, header: boolean) => (header ? "head:" : "body:") + id;
  const [explorerOpen, setExplorerOpen] = useState(false);
  const [rowsGeometry, setRowsGeometry] = useState<PrintRectangle | null>(null);
  const [rowCellBoxes, setRowCellBoxes] = useState<{ rect: PrintRectangle; part: RowPart; column: SalesOrderColumn; occurrence: number }[]>([]);
  const freeBand = design.rowsLayout?.freeBand;
  const [bandGeometry, setBandGeometry] = useState<PrintRectangle | null>(null);
  const [headerGeometry, setHeaderGeometry] = useState<PrintRectangle | null>(null);
  const [bandGhost, setBandGhost] = useState<{ id: FreeRowFieldId; field: FreeRowField; header: boolean } | null>(null);
  const [bandGroupGhost, setBandGroupGhost] = useState<FreeRowBand | null>(null);
  const bandDrag = useRef<{ pointer: number; id: FreeRowFieldId; x: number; y: number; dx: number; dy: number; members?: readonly FreeRowResizeMember[] } | null>(null);
  const columnDrag = useRef<{ pointerId: number; at: number; unitsPerPixel: number } | null>(null);
  const rowDrag = useRef<{ id: number; x: number; width: number; resize: boolean } | null>(null);
  const [multiMode, setMultiMode] = useState(false);
  const [selectedGroup, setSelectedGroup] = useState<string[]>([]);
  const [groupWidthGhost, setGroupWidthGhost] = useState<number | null>(null);
  const groupDragArtwork = useRef<{ items: Array<{ node: HTMLElement | SVGElement; translate: string; width: number; height: number }>;
    frame: number; offset: PrintGroupOffset | null; keepUntilPaint?: boolean } | null>(null);
  const clearGroupDragArtwork = useCallback(() => {
    const drag = groupDragArtwork.current;
    if (!drag) return;
    cancelAnimationFrame(drag.frame);
    groupDragArtwork.current = null;
    const restore = () => {
      for (const item of drag.items) item.node.style.translate = item.translate;
    };
    if (drag.keepUntilPaint) requestAnimationFrame(() => { if (!groupDragArtwork.current) restore(); });
    else restore();
  }, []);
  useEffect(() => clearGroupDragArtwork, [clearGroupDragArtwork]);
  const [activeBand, setActiveBand] = useState<PrintCanvasBand | "pageInfo" | null>(null);
  const clearGroup = () => { setActiveBand(null); setMultiMode(false); setSelectedGroup([]); clearGroupDragArtwork(); setGroupWidthGhost(null); };
  const pendingTableCell = useRef<{ id: string; cell: TableCell } | null>(null);
  const [activeTableCell, setActiveTableCell] = useState<{ id: string; cell: TableCell; rect: PrintRectangle; editing: boolean; anchor?: TableCell; rangeRects?: PrintRectangle[] } | null>(null);
  const tableEditCanceled = useRef(false);
  const [selectedTool, setSelectedTool] = useState<string | null>(null);
  const [selectedShape, setSelectedShape] = useState<string | null>(null);
  const [anchoredShapeRects, setAnchoredShapeRects] = useState<Record<string, PrintRectangle>>({});
  const [selectedTextBox, setSelectedTextBox] = useState<string | null>(null);
  const [textClipboard, setTextClipboard] = useState<PrintTextCopy | null>(null);
  const [componentClipboard, setComponentClipboard] = useState<CanvasClipboard | null>(null);
  const [canvasMenu, setCanvasMenu] = useState<CanvasMenu | null>(null);
  const canvasMenuRef = useRef<HTMLDivElement>(null);
  const canvasMenuTrigger = useRef<HTMLElement | null>(null);
  const closeCanvasMenu = useCallback((restoreFocus = false) => {
    setCanvasMenu(null);
    if (restoreFocus) canvasMenuTrigger.current?.focus();
    canvasMenuTrigger.current = null;
  }, []);
  useLayoutEffect(() => {
    const menu = canvasMenuRef.current, win = menu?.ownerDocument.defaultView;
    if (!canvasMenu || !menu || !win) return;
    const fit = () => fitPrintCanvasMenu(menu, canvasMenu);
    fit();
    menu.scrollTop = 0;
    focusPrintCanvasMenuItem(menu.querySelector<HTMLButtonElement>("button:not(:disabled)") ?? undefined, menu);
    win.addEventListener("resize", fit);
    win.visualViewport?.addEventListener("resize", fit);
    win.visualViewport?.addEventListener("scroll", fit);
    return () => {
      win.removeEventListener("resize", fit);
      win.visualViewport?.removeEventListener("resize", fit);
      win.visualViewport?.removeEventListener("scroll", fit);
    };
  }, [canvasMenu]);
  useEffect(() => {
    if (!canvasMenu) return;
    const clickOutside = (event: globalThis.PointerEvent) => {
      if (event.target instanceof Node && !canvasMenuRef.current?.contains(event.target)) closeCanvasMenu();
    };
    window.addEventListener("pointerdown", clickOutside, true);
    return () => window.removeEventListener("pointerdown", clickOutside, true);
  }, [canvasMenu, closeCanvasMenu]);
  const [formatClipboard, setFormatClipboard] = useState<PrintDocumentStyle | null>(null);
  const textBoxInput = useRef<HTMLInputElement>(null);
  const textBoxPanelId = useId();
  const [field, setField] = useState<SalesOrderPageField | null>(null);
  const [column, setColumn] = useState<SalesOrderColumn>("item");
  const [preview, setPreview] = useState(false);
  const [snapping, setSnapping] = useState(false);
  const [gridStep, setGridStep] = useState<PrintGridStep | null>(null);
  const [snapGuides, setSnapGuides] = useState<PrintSnapGuides>({});
  const [zoom, setZoom] = useState<number | null>(null);
  const [inspector, setInspector] = useState<"properties" | "fields" | "preflight">("properties");
  const documentNavigation = !preview && (explorerOpen || !!design.rowsLayout && rowsTreeOpen);
  const closeDocumentNavigation = () => { setExplorerOpen(false); setRowsTreeOpen(false); };
  const selectField = (next: SalesOrderPageField | null) => {
    setBreakEditor(null); setCrossSelection(null); setContentsSelected(false);
    if (next) setRowsTreeOpen(false);
    setInspectedSection(null); setActiveTableCell(null); setRowMulti([]); clearGroup(); setField(next); setSelectedTextBox(null); setSelectedShape(null); setSelectedTool(null); setRowSelected(false); setInspector("fields");
  };
  const rowDetailsRef = useRef<HTMLDetailsElement>(null);
  const selectRows = (reveal = false) => {
    setBreakEditor(null); setCrossSelection(null); setContentsSelected(false); setRowsTreeOpen(false); setExplorerOpen(false); setRowMulti([]);
    clearGroup(); setField(null); setSelectedTextBox(null); setSelectedShape(null); setSelectedTool(null); setRowSelected(true); setInspector("properties");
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
  const clickRowField = (id: FreeRowFieldId, header: boolean, extend: boolean) => {
    const target: RowsSelection = { kind: header ? "freeHeader" : "freeField", id };
    if (!extend) { selectRowsTarget(target); return; }
    const previous = rowSelected && (rowsTarget.kind === "freeHeader" || rowsTarget.kind === "freeField")
      ? [rowKey(rowsTarget.id, rowsTarget.kind === "freeHeader")] : [];
    const base = rowMulti.length ? rowMulti : previous;
    const key = rowKey(id, header), next = base.includes(key) ? base.filter(value => value !== key) : [...base, key];
    if (!next.length) { selectRowsTarget({ kind: "freeBand" }); return; }
    const lead = next.at(-1)!;
    selectRowsTarget({ kind: lead.startsWith("head:") ? "freeHeader" : "freeField", id: lead.slice(5) as FreeRowFieldId });
    setRowMulti(next);
  };
  const [backdropFields, setBackdropFields] = useState<Partial<Record<SalesOrderPageField, PrintRectangle>>>({});
  const [backdropLock, setBackdropLock] = useState<PrintRectangle | null>(null);
  const [backdropColumns, setBackdropColumns] = useState<PrintRectangle | null>(null);
  const [sectionRail, setSectionRail] = useState<ReturnType<typeof readPrintSectionRail>>([]);
  const [contentsSelected, setContentsSelected] = useState(false);
  const [crossSelection, setCrossSelection] = useState<string | null>(null);
  const [crossBounds, setCrossBounds] = useState<CrossBandBounds>({});
  const crossBands = design.crossBands ?? [];
  const selectedCross = crossBands.find(item => item.id === crossSelection);
  const [breakEditor, setBreakEditor] = useState<PrintPageBreakSection | "new" | null>(null);
  const breakSettingsRef = useRef<HTMLElement>(null);
  const breakTargets = measurePrintPageBreakTargets(sectionRail);
  const sectionHeightRef = useRef<HTMLDetailsElement>(null);
  const pageSettingsRef = useRef<HTMLDetailsElement>(null);
  const fieldInspectorRef = useRef<HTMLDivElement>(null);
  const fieldListHeading = useRef<HTMLHeadingElement>(null);
  const backdropRef = useRef<HTMLIFrameElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const planeRef = useRef<HTMLDivElement>(null);
  const selectionDrag = useRef<{ id: number; x: number; y: number; moved: boolean; fromRows: boolean } | null>(null);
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
  const toolbarRef = useRef<HTMLDivElement>(null);
  const toolbarToolsId = useId();
  const propertyGroupId = useId();
  const [appearanceAlphabetic, setAppearanceAlphabetic] = useState(false);
  const [propertySearchOpen, setPropertySearchOpen] = useState(false);
  const [propertyQuery, setPropertyQuery] = useState("");
  const [toolbarToolsOpen, setToolbarToolsOpen] = useState(false);
  const applyHistory = useCallback((direction: "undo" | "redo") => {
    if (disabled || (direction === "undo" ? !canUndo : !canRedo)) return false;
    if (direction === "undo") onUndo();
    else onRedo();
    setStatus(direction === "undo" ? "Son tasarım değişikliği geri alındı." : "Son tasarım değişikliği yeniden uygulandı.");
    return true;
  }, [disabled, canUndo, canRedo, onUndo, onRedo]);
  useEffect(() => {
    const designer = toolbarRef.current?.closest<HTMLElement>(".nx-commerce-print");
    if (!designer) return;
    const handle = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || (!event.ctrlKey && !event.metaKey)) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input,textarea,select,[role='textbox'],[role='combobox']"))) return;
      const key = event.key.toLowerCase();
      const direction = key === "z" ? (event.shiftKey ? "redo" : "undo")
        : key === "y" && event.ctrlKey && !event.metaKey && !event.shiftKey ? "redo" : null;
      if (direction && applyHistory(direction)) event.preventDefault();
    };
    designer.addEventListener("keydown", handle);
    return () => designer.removeEventListener("keydown", handle);
  }, [applyHistory]);
  const [target, setTarget] = useState("");
  const dragged = useRef<DragItem | null>(null);
  const clearDrag = () => { dragged.current = null; setTarget(""); };
  function prunePrintBookmarks(value: SalesOrderDesign): SalesOrderDesign {
    const contentsPage = value.contentsPage;
    if (!contentsPage?.bookmarks) return value;
    const bookmarks = contentsPage.bookmarks.filter(item => item.target === "reportHeader" ? value.reportBands?.header
      : item.target === "reportFooter" ? value.reportBands?.footer
      : item.target === "vatDetail" ? value.vatDetail
      : item.target === "fulfillmentDetail" ? value.fulfillmentDetail
      : item.target === "appendixHeader" ? value.templateAppendix?.includeHeader
      : item.target === "appendixFooter" ? value.templateAppendix?.includeFooter
      : value.textBoxes?.some(box => box.id === item.target));
    if (bookmarks.length === contentsPage.bookmarks.length) return value;
    const next = { ...contentsPage };
    if (bookmarks.length) next.bookmarks = bookmarks; else delete next.bookmarks;
    return { ...value, contentsPage: next };
  }
  const patch = (value: SalesOrderDesign, note: string, group?: string) => {
    value = prunePrintBookmarks(value);
    if (changesLockedPrintGeometry(design, value)) { setStatus("Önce ilgili bileşenin konum kilidini açın."); return; }
    // Viewing the free canvas must not migrate a saved standard print on an unrelated edit.
    if (design !== storedDesign && value.rowsLayout === design.rowsLayout) {
      value = { ...value };
      if (storedDesign.rowsLayout) value.rowsLayout = storedDesign.rowsLayout; else delete value.rowsLayout;
    }
    value = prunePrintPanelMembers(prunePrintVisibility(prunePrintGroups(prunePrintLayers(value))));
    if (!validPrintPanelMembers(value)) { setStatus("Öğe panelin dışına çıkamaz. Önce Panel → İçindeki bileşenler bölümünden bağlantıyı kaldırın."); return; }
    if (value.invisibleComponents) {
      const invisibleComponents = value.invisibleComponents.filter(id => canHidePrintComponent(value, id));
      value = { ...value };
      if (invisibleComponents.length) value.invisibleComponents = invisibleComponents; else delete value.invisibleComponents;
    }
    if (!disabled && JSON.stringify(value) !== JSON.stringify(storedDesign)) { onChange(value, group); setStatus(note); }
  };
  const shapes = design.shapes ?? [];
  const currentShape = shapes.find(item => item.id === selectedShape);
  const shapeRect = (shape: PrintShape) => shape.totalAnchor ? anchoredShapeRects[shape.id] ?? shape.position : shape.position;
  const moveShape = (shape: PrintShape, position: PrintRectangle) => {
    const previous = shapeRect(shape);
    if ((["x", "y", "width", "height"] as const).every(key => previous[key] === position[key])) return shape;
    const next = { ...shape, position };
    delete next.totalAnchor;
    return next;
  };
  const shapeIds = () => Array.from({ length: maxPrintShapes }, (_, index) => "shape-" + (index + 1))
    .filter(id => !shapes.some(shape => shape.id === id));
  const selectShape = (id: string) => {
    setBreakEditor(null); setCrossSelection(null); setContentsSelected(false);
    setRowsTreeOpen(false); setInspectedSection(null);
    clearGroup(); setPreview(false); setField(null); setSelectedTextBox(null); setSelectedTool(null); setRowSelected(false); setSelectedShape(id); setInspector("fields");
  };
  const addShape = (kind: PrintShapeKind, origin?: Pick<PrintRectangle, "x" | "y">) => {
    const id = shapeIds()[0];
    if (disabled || !id) return;
    const at = Math.min(72, 18 + shapes.length * 4);
    const position = clampOnPaper({ x: origin?.x ?? 26, y: origin?.y ?? at, width: kind === "line" ? 48 : 35, height: kind === "line" ? 3 : 11 });
    patch({ ...design, shapes: [...shapes, { id, kind, position }] }, printShapeLabels[kind] + " eklendi.");
    selectShape(id);
  };
  const changeShape = (shape: PrintShape, group?: string) =>
    patch({ ...design, shapes: shapes.map(item => item.id === shape.id ? shape : item) }, "Şekil güncellendi.", group);
  const removeShape = (id: string) => {
    if (disabled || lockedIds.has(id)) return;
    const next = { ...design };
    const remaining = shapes.filter(shape => shape.id !== id);
    if (remaining.length) next.shapes = remaining; else delete next.shapes;
    patch(next, "Şekil kaldırıldı.");
    selectField(null);
  };
  const textBoxes = design.textBoxes ?? [];
  const currentTextBox = textBoxes.find(item => item.id === selectedTextBox);
  const sharedFormulas = design.sharedFormulas ?? [];
  const sharedFormula = (id?: SharedPrintFormulaId) => sharedFormulas.find(field => field.id === id);
  const currentSharedFormula = sharedFormula(currentTextBox?.formulaId);
  const sharedFormulaUses = textBoxes.flatMap(box => {
    const conditionId = printFormulaVisibilityParts(design.visibilityRules?.[box.id])?.[0];
    return [...new Set([box.formulaId, conditionId].filter((id): id is SharedPrintFormulaId => !!id))];
  });
  const textBoxCaption = (box: PrintTextBox) => box.binding ? salesOrderPageFields[box.binding]
    : box.calculation ? printCalculations[box.calculation] : box.formulaId ? sharedFormula(box.formulaId)?.name ?? "Ortak hesaplanan alan"
    : box.formula ? printFormulaCaption(box.text) : box.text;
  const bookmarkTargets: { target: PrintBookmarkTarget; title: string }[] = [
    ...printReportBandKinds.flatMap(kind => design.reportBands?.[kind] ? [{ target: printReportBandCanvas[kind], title: printReportBandLabels[kind] }] : []),
    ...(design.vatDetail ? [{ target: "vatDetail" as const, title: design.vatDetail.title }] : []),
    ...(design.fulfillmentDetail ? [{ target: "fulfillmentDetail" as const, title: design.fulfillmentDetail.title }] : []),
    ...(design.templateAppendix?.includeHeader ? [{ target: "appendixHeader" as const, title: "Şablon eki: Rapor başlığı" }] : []),
    ...(design.templateAppendix?.includeFooter ? [{ target: "appendixFooter" as const, title: "Şablon eki: Rapor altlığı" }] : []),
    ...textBoxes.flatMap((box, index) => isPrintBookmarkTarget(box.id) ? [{ target: box.id, title: textBoxCaption(box).trim() || "Serbest metin " + (index + 1) }] : []),
  ];
  const setSharedFormulas = (fields: SharedPrintFormula[]) => {
    if (disabled || !validSharedPrintFormulas(fields) || sharedFormulaUses.some(id => !fields.some(field => field.id === id))) return false;
    const next = { ...design };
    if (fields.length) next.sharedFormulas = fields; else delete next.sharedFormulas;
    patch(next, "Ortak hesaplanan alanlar güncellendi.");
    return true;
  };
  const selectTextBox = useCallback((id: string, edit = false) => {
    setBreakEditor(null); setCrossSelection(null); setContentsSelected(false);
    setRowsTreeOpen(false); setInspectedSection(null); setActiveBand(null);
    setMultiMode(false); setSelectedGroup([]); setField(null); setRowSelected(false); setSelectedShape(null); setSelectedTool(null); setSelectedTextBox(id); setInspector("fields");
    if (edit) requestAnimationFrame(() => { textBoxInput.current?.focus(); textBoxInput.current?.select(); });
  }, []);
  const copySelectedText = useCallback(() => {
    if (disabled || preview || !currentTextBox) return false;
    const copy = copyPrintTextBox(design, currentTextBox.id);
    if (!copy) return false;
    setTextClipboard(copy); setComponentClipboard(null);
    setStatus("Serbest metin tasarımcı içinde kopyalandı.");
    return true;
  }, [disabled, preview, currentTextBox, design]);
  const placeTextCopy = useCallback((source: PrintTextCopy | null, notice: string) => {
    if (disabled || preview || !source) return false;
    const copy = insertPrintTextCopy(design, source);
    if (!copy) return false;
    onChange(copy.design);
    setStatus(notice);
    selectTextBox(copy.id);
    return true;
  }, [disabled, preview, design, onChange, selectTextBox]);
  const pasteText = useCallback(() => !!currentTextBox && placeTextCopy(textClipboard, "Serbest metin yapıştırıldı."),
    [currentTextBox, textClipboard, placeTextCopy]);
  useEffect(() => {
    const designer = toolbarRef.current?.closest<HTMLElement>(".nx-commerce-print");
    if (!designer) return;
    const handle = (event: globalThis.KeyboardEvent) => {
      if (event.defaultPrevented || event.isComposing || event.altKey || event.shiftKey || (!event.ctrlKey && !event.metaKey)) return;
      const target = event.target;
      if (target instanceof HTMLElement && (target.isContentEditable || target.closest("input,textarea,select,[role='textbox'],[role='combobox']"))) return;
      if (designer.ownerDocument.getSelection()?.isCollapsed === false) return;
      const key = event.key.toLowerCase();
      if ((key === "c" && copySelectedText()) || (key === "v" && pasteText())) event.preventDefault();
    };
    designer.addEventListener("keydown", handle);
    return () => designer.removeEventListener("keydown", handle);
  }, [copySelectedText, pasteText]);
  const addTextBox = (calculation?: PrintCalculation | PrintFormula, origin?: Pick<PrintRectangle, "x" | "y">, binding?: PrintDataField, formulaId?: SharedPrintFormulaId) => {
    if (disabled || textBoxes.length >= maxPrintTextBoxes) return;
    const id = Array.from({ length: maxPrintTextBoxes }, (_, index) => "text-" + (index + 1))
      .find(key => !textBoxes.some(item => item.id === key));
    if (!id) return;
    const box: PrintTextBox = { id, text: "", position: clampOnPaper({ x: origin?.x ?? 38, y: origin?.y ?? 3 + textBoxes.length * 4, width: 38, height: 5 }),
      ...(formulaId ? { formulaId } : binding ? { binding } : typeof calculation === "string" ? { calculation } : calculation ? { formula: { ...calculation } } : {}) };
    patch(adoptPlacedComponent({ ...design, textBoxes: [...textBoxes, box] }, box.id, box.position, !!origin), calculation || formulaId ? "Hesaplanan alan eklendi." : "Serbest metin kutusu eklendi.");
    selectTextBox(id, !calculation && !binding && !formulaId);
  };
  const patchTextBox = (box: PrintTextBox, group?: string) => patch({ ...design, textBoxes: textBoxes.map(item => item.id === box.id ? box : item) }, "Serbest metin güncellendi.", group);
  const removeTextBox = (id: string) => {
    if (disabled || lockedIds.has(id)) return;
    const next = linkPrintStyle(design, id, "", false);
    const rest = textBoxes.filter(item => item.id !== id);
    if (rest.length) next.textBoxes = rest; else delete next.textBoxes;
    if (next.fieldStyles && Object.hasOwn(next.fieldStyles, id)) {
      const styles = { ...next.fieldStyles };
      delete styles[id];
      if (Object.keys(styles).length) next.fieldStyles = styles; else delete next.fieldStyles;
    }
    patch(next, "Serbest metin baskıdan kaldırıldı.");
    selectField(null);
  };
  const toolbox = design.toolbox ?? [];
  const ownerPanel = (id: string) => toolbox.find(item => item.type === "panel" && item.members.includes(id));
  function adoptPlacedComponent(next: SalesOrderDesign, id: string, rect: PrintRectangle, dropped: boolean) {
    if (!dropped || !panelMemberRects(next).has(id)) return next;
    const target = (next.toolbox ?? []).filter(item => item.type === "panel").reverse().find(item =>
      item.members.length < maxPanelMembers && panelContains(item.position, rect));
    if (!target) return next;
    return { ...next, toolbox: next.toolbox?.map(item => item.id === target.id ? { ...target, members: [...target.members, id] } : item) };
  }
  const currentTool = toolbox.find(item => item.id === selectedTool);
  const fitToolRect = (item: PrintToolboxItem, rect = item.position, targetPaper?: SalesOrderDesign["paper"]) =>
    item.type === "barcode" ? clampBarcodeRectangle(rect, toolboxBarcodeValue(item.source, record), targetPaper)
      : clampPageRectangle(rect, targetPaper);
  const fitTool = (item: PrintToolboxItem, targetPaper: SalesOrderDesign["paper"] = design.paper): PrintToolboxItem | null => {
    const position = fitToolRect(item, item.position, targetPaper);
    return position ? { ...item, position } : null;
  };
  const barcodeValue = currentTool?.type === "barcode" ? toolboxBarcodeValue(currentTool.source, record) : null;
  const barcodeLimits = barcodeValue === null ? null : barcodeSizeLimits(barcodeValue, design.paper);
  const fittedBarcode = currentTool?.type === "barcode" ? fitTool(currentTool) : null;
  const barcodeNeedsRepair = currentTool?.type === "barcode" && fittedBarcode &&
    (fittedBarcode.position.width !== currentTool.position.width || fittedBarcode.position.height !== currentTool.position.height);
  const selectTool = (id: string) => {
    setBreakEditor(null); setCrossSelection(null); setContentsSelected(false);
    setRowsTreeOpen(false); setInspectedSection(null);
    pendingTableCell.current = null;
    setActiveTableCell(null);
    clearGroup(); setPreview(false); setField(null); setSelectedTextBox(null); setSelectedShape(null);
    setSelectedTool(id); setRowSelected(false); setInspector("fields");
  };
  const isToolPickDisabled = (kind: ToolboxPick) => disabled
    || (isPrintShapeKind(kind) ? shapes.length >= maxPrintShapes
      : kind === "crossLine" || kind === "crossBox" ? crossBands.length >= 8 : kind === "label" ? textBoxes.length >= maxPrintTextBoxes : kind === "subreport" || kind === "pageBreak" || kind === "contentsPage" ? false : toolbox.length >= 12);
  const addToolboxPick = (kind: ToolboxPick, origin?: Pick<PrintRectangle, "x" | "y">) => {
    if (isToolPickDisabled(kind)) return;
    closeDocumentNavigation(); setPreview(false);
    if (isPrintShapeKind(kind)) { addShape(kind, origin); return; }
    if (kind === "label") { addTextBox(undefined, origin); return; }
    if (kind === "subreport") { showCanvasBand(design.templateAppendix ? "templateAppendix" : !design.vatDetail && design.fulfillmentDetail ? "fulfillmentDetail" : !design.vatDetail && design.reservationDetail ? "reservationDetail" : "vatDetail"); return; }
    if (kind === "pageBreak") { openPrintPageBreak("new"); return; }
    if (kind === "contentsPage") { openContentsPage(); return; }
    if (kind === "crossLine" || kind === "crossBox") { addCrossBand(kind === "crossLine" ? "line" : "box"); return; }
    const id = Array.from({ length: 12 }, (_, i) => "tool-" + (i + 1)).find(key => !toolbox.some(item => item.id === key));
    if (!id) return;
    const dimensions = { table: [39, 14], picture: [28, 12], check: [11, 7], barcode: [40, 12], pageInfo: [26, 4], characterComb: [55, 6], richText: [44, 17], panel: [64, 27], chart: [65, 30], gauge: [40, 29], sparkline: [50, 18], crossTab: [73, 33] } as const;
    const [width, height] = dimensions[kind];
    const position = clampOnPaper({ x: origin?.x ?? 28 + toolbox.length % 3 * 5, y: origin?.y ?? 10 + toolbox.length * 5, width, height });
    const initial = newPrintToolboxItem(id, kind, position);
    const placed = fitTool(initial.type === "gauge" && isPrintGaugeCurrency(record.currency)
      ? { ...initial, currency: record.currency } : initial);
    if (!placed) { setStatus("Bu barkod seçili kâğıda sığmıyor. Kâğıdı genişletin veya kenar boşluklarını azaltın."); return; }
    patch(adoptPlacedComponent({ ...design, toolbox: [...toolbox, placed] }, id, placed.position, !!origin), printToolboxLabels[kind] + " eklendi.");
    selectTool(id);
  };
  const changeTool = (item: PrintToolboxItem, group?: string, movePanel?: boolean) => {
    const fitted = fitTool(item);
    if (!fitted) { setStatus("Bu kaynak için barkod seçili kâğıda sığmıyor."); return; }
    const previous = toolbox.find(tool => tool.id === item.id);
    if (fitted.type === "panel" && previous?.type === "panel") {
      const moved = movePanel ?? (fitted.position.width === previous.position.width && fitted.position.height === previous.position.height);
      const next = changePrintPanel(design, fitted, moved);
      if (!next) { setStatus("Panel içindeki öğeleri kesemez veya konumu kilitli öğeyi taşıyamaz."); return; }
      patch(next, "Panel güncellendi.", group); return;
    }
    patch({ ...design, toolbox: toolbox.map(previous => previous.id === item.id ? fitted : previous) }, printToolboxLabels[item.type] + " güncellendi.", group);
  };
  const setTableCells = (table: Extract<PrintToolboxItem, { type: "table" }>, cells: string[][],
    bindings = table.bindings, group?: string) => {
    const next = alignPrintTableCellStyles(table, cells);
    if (next.cellWidths) next.cellWidths = cells.map((row, r) =>
      table.cellWidths?.[r]?.length === row.length ? table.cellWidths[r] : defaultPrintTableWidths(row.length));
    const aligned = cells.map((row, r) => row.map((_, c) => bindings?.[r]?.[c] ?? ""));
    if (aligned.some(row => row.some(Boolean))) next.bindings = aligned;
    else delete next.bindings;
    changeTool(next, group);
  };
  const setTableCellBinding = (table: Extract<PrintToolboxItem, { type: "table" }>, r: number, c: number, field?: PrintDataField) =>
    setTableCells(table, table.cells, table.cells.map((row, ri) => row.map((_, ci) =>
      ri === r && ci === c ? field ?? "" : table.bindings?.[ri]?.[ci] ?? "")));
  const removeTool = (id: string) => {
    if (disabled) return;
    const next = { ...design }, remaining = toolbox.filter(item => item.id !== id);
    if (remaining.length) next.toolbox = remaining; else delete next.toolbox;
    patch(next, "Bileşen kaldırıldı.");
    selectField(null);
  };
  // File reads can finish after switching components, resizing, or selecting another file.
  const activeUpload = useRef<symbol | null>(null);
  const pictureInputRef = useRef<HTMLInputElement>(null);
  const [pendingPictureSource, setPendingPictureSource] = useState<string | null>(null);
  const [pictureUpload, setPictureUpload] = useState<{ id: string; state: "loading" | "success" | "error"; message: string } | null>(null);
  const latestUploadTarget = useRef({ currentTool, toolbox, changeTool, disabled });
  useLayoutEffect(() => {
    latestUploadTarget.current = { currentTool, toolbox, changeTool, disabled };
  });
  useLayoutEffect(() => {
    setPendingPictureSource(null);
    setPictureUpload(null);
    return () => { activeUpload.current = null; };
  }, [currentTool?.id]);
  const pictureBudget = (items: readonly PrintToolboxItem[], id: string) =>
    Math.min(toolboxImageUrlLimit, toolboxTotalImagesLimit - items.reduce((sum, other) =>
      sum + (other.type === "picture" && other.id !== id ? other.dataUrl?.length ?? 0 : 0), 0));
  const readToolboxImage = async (file: File, id: string) => {
    const upload = Symbol();
    activeUpload.current = upload;
    setPictureUpload({ id, state: "loading", message: "Görsel hazırlanıyor…" });
    const result = await preparePrintToolboxImage(file, pictureBudget(latestUploadTarget.current.toolbox, id));
    const target = latestUploadTarget.current;
    const item = target.currentTool;
    if (activeUpload.current !== upload || target.disabled || !item || item.id !== id || item.type !== "picture") return;
    activeUpload.current = null;
    if ("error" in result || result.dataUrl.length > pictureBudget(target.toolbox, id)) {
      setPictureUpload({ id, state: "error", message: "error" in result ? result.error : "Şablonun görsel alanı dolu. Önce başka bir görseli kaldırın." });
      return;
    }
    target.changeTool({ ...item, source: "image", dataUrl: result.dataUrl });
    setPendingPictureSource(null);
    setPictureUpload({ id, state: "success", message: result.optimized ? "Görsel şablona sığacak şekilde küçültüldü ve eklendi." : "Görsel bu şablona eklendi." });
  };
  const toggleGroupItem = (id: string) => {
    if (disabled) return;
    setRowsTreeOpen(false); setInspectedSection(null);
    const previous = field ?? selectedTextBox ?? selectedShape ?? selectedTool;
    setSelectedGroup(current => {
      const base = current.length ? current : previous ? [previous] : [];
      return base.includes(id) ? base.filter(item => item !== id) : [...base, id];
    });
    setMultiMode(true); setField(null); setSelectedTextBox(null); setSelectedShape(null); setSelectedTool(null); setRowSelected(false); setInspector("fields");
  };
  const selectedRects = selectedGroup.flatMap(id => {
    const box = [...textBoxes, ...shapes].find(item => item.id === id);
    if (box) return [{ id, rect: "kind" in box ? shapeRect(box) : box.position }];
    const tool = toolbox.find(item => item.id === id);
    if (tool) return [{ id, rect: tool.position }];
    const key = id as SalesOrderPageField;
    const rect = fieldRectangle(key);
    return rect ? [{ id, rect }] : [];
  });
  const canDragGroup = !disabled && !preview && selectedRects.length >= 2 && selectedRects.length === selectedGroup.length
    && selectedGroup.every(id => !lockedIds.has(id)) && canMovePrintComponents(design, selectedGroup);
  const dragGroup = (dx: number, dy: number, bypass: boolean, commit: boolean) => {
    if (!canDragGroup) return;
    const grid = bypass || gridStep === null ? undefined : { step: gridStep, area };
    const offset = printGroupOffset(printGroupBounds(selectedRects.map(item => item.rect)), dx, dy, grid);
    if (!commit) {
      if (!groupDragArtwork.current) {
        const plane = planeRef.current, sheet = backdropRef.current?.contentDocument;
        if (!plane || !sheet) return;
        const printPlane = sheet.querySelector<HTMLElement>(".free-print-page");
        if (!printPlane) return;
        const printRect = printPlane.getBoundingClientRect();
        const items = selectedGroup.flatMap(id => {
          const key = CSS.escape(id);
          const paint = sheet.querySelector<HTMLElement | SVGElement>(
            `.free-print-field[data-field="${key}"], [data-text-box="${key}"], [data-toolbox-object="${key}"], [data-print-shape="${key}"]`);
          const hit = plane.querySelector<HTMLElement>(`[data-explorer-component="${key}"]`);
          return [...(paint ? [{ node: paint, translate: paint.style.translate, width: printRect.width, height: printRect.height }] : []),
            ...(hit ? [{ node: hit, translate: hit.style.translate, width: plane.clientWidth, height: plane.clientHeight }] : [])];
        });
        groupDragArtwork.current = { items, frame: 0, offset: null };
      }
      const paint = groupDragArtwork.current;
      paint.offset = offset;
      if (!paint.frame) paint.frame = requestAnimationFrame(() => {
        paint.frame = 0;
        if (groupDragArtwork.current !== paint || !paint.offset) return;
        const { dx, dy } = paint.offset;
        for (const item of paint.items) item.node.style.translate = `${dx * item.width / 100}px ${dy * item.height / 100}px`;
      });
      return;
    }
    if (offset.dx || offset.dy) {
      const paint = groupDragArtwork.current;
      if (paint) {
        paint.keepUntilPaint = true;
        for (const item of paint.items) {
          if (item.node.ownerDocument !== planeRef.current?.ownerDocument)
            item.node.style.translate = `${offset.dx * item.width / 100}px ${offset.dy * item.height / 100}px`;
          else item.node.style.translate = item.translate;
        }
      }
      patch(translateFreePrintComponents(design, selectedGroup, offset.dx, offset.dy), selectedGroup.length + " bileşen birlikte taşındı.");
    }
  };
  const groupGestureFor = (id: string) => canDragGroup && selectedGroup.includes(id) ? {
    change: dragGroup, end: clearGroupDragArtwork,
  } : undefined;
  const preserveCaption = (id: SalesOrderPageField, positions: NonNullable<SalesOrderDesign["pagePositions"]>) => {
    const caption = printCaptionFor(id);
    if (!caption) return false;
    if (design.hiddenFields?.includes(caption) || design.valueOnlyFields?.includes(id) || positions[caption]) return true;
    const original = backdropFields[caption];
    if (!original) return false; // Retain an inline legacy caption until its actual position is available.
    positions[caption] = original;
    return true;
  };
  function legacyCombinedPagePosition(id: SalesOrderPageField) {
    const caption = printCaptionFor(id);
    return caption && !design.valueOnlyFields?.includes(id) && !design.pagePositions?.[caption]
      && !design.hiddenFields?.includes(caption) ? design.pagePositions?.[id] : undefined;
  }
  function fieldRectangle(id: SalesOrderPageField) {
    const saved = design.pagePositions?.[id];
    return (legacyCombinedPagePosition(id) && !isPrintTotalField(id) ? backdropFields[id] : saved) ?? saved ?? backdropFields[id];
  }
  const retainLegacyValue = (caption: SalesOrderPageField, positions: NonNullable<SalesOrderDesign["pagePositions"]>) => {
    const value = printValueForCaption(caption);
    if (value && positions[value] && design.pagePositions?.[value] && !design.valueOnlyFields?.includes(value)
        && backdropFields[value] && backdropFields[caption]) positions[value] = backdropFields[value];
  };
  const canResizeGroup = !disabled && !preview && selectedRects.length >= 2
    && selectedRects.length === selectedGroup.length && selectedGroup.every(id => !lockedIds.has(id));
  const constrainGroupSize = (rect: PrintRectangle, index: number) => {
    const id = selectedRects[index].id;
    const tool = toolbox.find(item => item.id === id);
    return tool ? fitToolRect(tool, rect, paper)
      : id.startsWith("text-") ? clampPrintLabelRectangle(rect) : clampPageRectangle(rect, paper, Object.hasOwn(salesOrderPageFields, id) ? id as SalesOrderPageField : undefined);
  };
  const alignGroup = (alignment: PrintGroupAction, requestedWidth?: number | ((rect: PrintRectangle) => number)) => {
    if (!canResizeGroup) return;
    const distribute = alignment === "horizontal" || alignment === "vertical";
    const rectangles = selectedRects.map(item => item.rect);
    const fields = selectedRects.map(item => Object.hasOwn(salesOrderPageFields, item.id) ? item.id as SalesOrderPageField : undefined);
    const size = alignment === "equalWidth" || alignment === "equalHeight";
    const dimension = alignment === "equalHeight" ? "height" : "width";
    const aligned = size
      ? resizePrintFieldSizes(rectangles, dimension, requestedWidth ?? rectangles[0][dimension], constrainGroupSize)
      : distribute ? distributePrintRectangles(rectangles, alignment) : alignPrintRectangles(rectangles, alignment, paper, fields);
    if (!aligned || aligned.some((rect, index) => {
      const tool = toolbox.find(item => item.id === selectedRects[index].id);
      if (!tool) return false;
      const fitted = fitToolRect(tool, rect, paper);
      return !fitted || fitted.x !== rect.x || fitted.y !== rect.y || fitted.height !== rect.height || fitted.width !== rect.width;
    })) {
      setStatus(size ? "Ölçü, seçili bileşenlerin sayfa sınırlarına veya en küçük boyutuna uymuyor."
        : "Seçili alanları üst üste bindirmeden eşitlemek için yeterli yer yok.");
      return;
    }
    const positions = { ...design.positions }, pagePositions = { ...design.pagePositions };
    const valueOnly = new Set(design.valueOnlyFields);
    const textPositions = new Map<string, PrintRectangle>();
    const shapePositions = new Map<string, PrintRectangle>();
    const toolPositions = new Map<string, PrintRectangle>();
    const adjustedFields = new Set<SalesOrderPageField>();
    selectedRects.forEach(({ id, rect }, index) => {
      if ((distribute || size) && aligned[index].x === rect.x && aligned[index].y === rect.y
        && aligned[index].width === rect.width && aligned[index].height === rect.height) return;
      if (id.startsWith("text-")) { textPositions.set(id, aligned[index]); return; }
      if (id.startsWith("shape-")) { shapePositions.set(id, aligned[index]); return; }
      if (toolbox.some(tool => tool.id === id)) { toolPositions.set(id, aligned[index]); return; }
      const key = id as SalesOrderPageField;
      if (!isPairedPrintField(key) && !design.pagePositions?.[key] && key !== "documentTitle" && key !== "copyStatus") valueOnly.add(key);
      pagePositions[key] = aligned[index];
      if (isSalesOrderBandField(key)) delete positions[key];
      adjustedFields.add(key);
    });
    for (const key of adjustedFields) {
      if (size && isPrintTotalField(key)) {
        if (!design.pagePositions?.[key] && printCaptionFor(key) && preserveCaption(key, pagePositions)) valueOnly.add(key);
        continue;
      }
      if (printCaptionFor(key) && preserveCaption(key, pagePositions)) valueOnly.add(key);
      const value = printValueForCaption(key);
      if (value && !adjustedFields.has(value)) retainLegacyValue(key, pagePositions);
    }
    const next = { ...design, headerFields: design.headerFields.filter(id => !adjustedFields.has(id)),
      footerFields: design.footerFields.filter(id => !adjustedFields.has(id)) };
    if (design.positions) next.positions = positions;
    if (adjustedFields.size) next.pagePositions = pagePositions;
    if (valueOnly.size) next.valueOnlyFields = [...valueOnly];
    if (textPositions.size) next.textBoxes = textBoxes.map(box => ({ ...box, position: textPositions.get(box.id) ?? box.position }));
    if (shapePositions.size) next.shapes = shapes.map(shape => shapePositions.has(shape.id) ? moveShape(shape, shapePositions.get(shape.id)!) : shape);
    if (toolPositions.size) next.toolbox = toolbox.map(tool => ({ ...tool, position: toolPositions.get(tool.id) ?? tool.position }));
    if ((distribute || size) && !adjustedFields.size && !textPositions.size && !shapePositions.size && !toolPositions.size) {
      setStatus(size ? "Seçilen ölçü zaten eşit." : "Seçili alanların aralıkları zaten eşit."); return;
    }
    patch(next, typeof requestedWidth === "function" ? "Seçili alanların genişlikleri birlikte değiştirildi." : alignment === "equalWidth" ? "Seçili alanların genişlikleri eşitlendi."
      : alignment === "equalHeight" ? "Seçili alanların yükseklikleri eşitlendi."
      : distribute ? "Seçili alanların aralıkları eşitlendi." : selectedRects.length + " alan hizalandı.");
  };
  const groupWidthFor = (id: string) => canResizeGroup && selectedGroup.includes(id) ? {
    delta: groupWidthGhost ?? 0,
    change: (dx: number, commit: boolean) => {
      const delta = Math.round(dx);
      const width = (rect: PrintRectangle) => rect.width + delta;
      if (commit) {
        if (delta) alignGroup("equalWidth", width);
      } else {
        setGroupWidthGhost(delta && resizePrintFieldSizes(selectedRects.map(item => item.rect), "width", width, constrainGroupSize) ? delta : null);
      }
    },
    end: () => setGroupWidthGhost(null),
  } : undefined;
  const pageFields = salesOrderPageFieldIds.filter(id => id !== "copyStatus" || canPlaceCopyNotice(record));
  const snapFor = (id: string) => snapping || gridStep !== null ? (rect: PrintRectangle, width: number, height: number, bypass: boolean) => {
    if (bypass) { setSnapGuides({}); return rect; }
    const gridPosition = gridStep === null ? rect : snapPrintGridPosition(rect, gridStep, area);
    if (!snapping) return gridPosition;
    const others = pageFields.flatMap(key => {
      if (key === id || (isRemovablePrintField(key) && design.hiddenFields?.includes(key))) return [];
      const neighbor = fieldRectangle(key);
      return neighbor ? [neighbor] : [];
    });
    const result = snapPrintPosition(rect, [...others, ...textBoxes.filter(box => box.id !== id && (!!box.calculation || !!box.formula || !!box.formulaId || !!box.text.trim())).map(box => box.position),
      ...shapes.filter(shape => shape.id !== id).map(shapeRect), ...toolbox.filter(item => item.id !== id).map(item => item.position)], width, height);
    setSnapGuides(result.guides);
    return { ...result.rect, x: result.guides.x === undefined ? gridPosition.x : result.rect.x,
      y: result.guides.y === undefined ? gridPosition.y : result.rect.y };
  } : undefined;
  const clearSnapGuides = () => setSnapGuides({});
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
  const freeRowCanvasRect = (geometry: PrintRectangle, cell: FreeRowField): PrintRectangle => ({
    x: geometry.x + cell.x * geometry.width / 100, y: geometry.y + cell.y * 100 / area.heightMm,
    width: cell.width * geometry.width / 100, height: cell.height * 100 / area.heightMm,
  });
  const freeRowBandRect = freeBand && bandGeometry && { ...bandGeometry, height: freeBand.heightMm * 100 / area.heightMm };
  const freeRowMarqueeTargets = (box: PrintRectangle) => {
    const layout = design.rowsLayout;
    if (!freeBand || !layout) return [];
    const targets: { id: FreeRowFieldId; header: boolean }[] = [];
    for (const header of [true, false]) {
      const geometry = header ? headerGeometry : bandGeometry;
      if (!geometry) continue;
      for (const id of freeRowFieldIds) {
        const cell = header ? freeRowHeaderField(freeBand, id, layout.headerMm) : freeBand.fields[id];
        if (cell && overlaps(box, freeRowCanvasRect(geometry, cell))) targets.push({ id, header });
      }
    }
    return targets;
  };
  const beginSelectionDrag = (event: PointerEvent<HTMLDivElement>) => {
    suppressCanvasClick.current = false;
    if (disabled || preview || event.pointerType !== "mouse" || event.button !== 0 || !event.isPrimary) return;
    const hit = event.target;
    const bandHit = hit instanceof HTMLButtonElement && hit.hasAttribute("data-print-row-marquee-surface");
    if (!bandHit && hit !== event.currentTarget && hit !== planeRef.current) return;
    const bounds = planeRef.current?.getBoundingClientRect();
    const within = (rect: PrintRectangle | null | undefined) => !!rect && !!bounds && bounds.width > 0 && bounds.height > 0
      && event.clientX >= bounds.left + rect.x * bounds.width / 100
      && event.clientX <= bounds.left + (rect.x + rect.width) * bounds.width / 100
      && event.clientY >= bounds.top + rect.y * bounds.height / 100
      && event.clientY <= bounds.top + (rect.y + rect.height) * bounds.height / 100;
    selectionDrag.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false,
      fromRows: bandHit || within(freeRowBandRect) || !!freeBand && within(headerGeometry) };
    // Capture on the band itself so a stationary click still selects the band normally.
    (bandHit ? hit : event.currentTarget).setPointerCapture(event.pointerId);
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
    for (const item of [...textBoxes, ...toolbox]) if (overlaps(box, item.position)) ids.push(item.id);
    for (const shape of shapes) if ((!shape.totalAnchor || anchoredShapeRects[shape.id]) && overlaps(box, shapeRect(shape))) ids.push(shape.id);
    // Row and page selections use different geometry; a drag starting inside a row belongs to its fields.
    const rowTargets = start.fromRows || !ids.length ? freeRowMarqueeTargets(box) : [];
    const lead = rowTargets.at(-1);
    if (lead) {
      closeDocumentNavigation();
      selectRowsTarget({ kind: lead.header ? "freeHeader" : "freeField", id: lead.id });
      if (rowTargets.length > 1) setRowMulti(rowTargets.map(({ id, header }) => rowKey(id, header)));
      return;
    }
    selectField(null);
    if (start.fromRows) return;
    if (ids.length === 1) {
      if (ids[0].startsWith("text-")) selectTextBox(ids[0]);
      else if (ids[0].startsWith("shape-")) selectShape(ids[0]);
      else if (toolbox.some(item => item.id === ids[0])) selectTool(ids[0]);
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
    if (resolvedPrintFieldStyle(design, id)) box.dataset.printFieldStyle = id;
    box.style.width = "max-content";
    box.style.maxWidth = "100%";
    const value = doc.createElement("p");
    value.textContent = salesOrderPageFieldValue(record, id, template) || "-";
    if (!isPairedPrintField(id) && id !== "documentTitle" && id !== "copyStatus" && design.pagePositions?.[id] && !design.valueOnlyFields?.includes(id)) {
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
    return clampPageField(id, { ...position, width: Math.max(position.width, width), height: Math.max(position.height, height) });
  };
  const placeOnPage = (id: SalesOrderPageField, position: PrintRectangle,
    fit = !design.pagePositions?.[id] && !backdropFields[id], resize = false) => {
    if (id === "copyStatus" && !canPlaceCopyNotice(record)) return;
    const measured = clampPageField(id, fit ? sizeForContent(id, position) : position);
    const combined = legacyCombinedPagePosition(id);
    const current = combined ?? fieldRectangle(id);
    if ((resize || combined) && current && measured.x === current.x && measured.y === current.y
      && measured.width === current.width && measured.height === current.height) return;
    const positions = { ...design.positions };
    if (isSalesOrderBandField(id)) delete positions[id];
    const next = { ...design, headerFields: design.headerFields.filter(item => item !== id),
      footerFields: design.footerFields.filter(item => item !== id),
      pagePositions: { ...design.pagePositions, [id]: measured } };
    if (design.positions) next.positions = positions;
    const resizeTotal = resize && isPrintTotalField(id);
    // A resize edits the rectangle only. In particular, do not split a legacy
    // caption or promote the other half of a flowing total as a side effect.
    const separated = !combined && printCaptionFor(id) && (!resizeTotal || !design.pagePositions?.[id]) && preserveCaption(id, next.pagePositions);
    if (!resizeTotal && printValueForCaption(id)) retainLegacyValue(id, next.pagePositions);
    if ((separated || (!isPairedPrintField(id) && !design.pagePositions?.[id])) && id !== "documentTitle" && id !== "copyStatus")
      next.valueOnlyFields = [...new Set([...(design.valueOnlyFields ?? []), id])];
    const hidden = design.hiddenFields?.filter(item => item !== id);
    if (hidden?.length) next.hiddenFields = hidden; else delete next.hiddenFields;
    patch(next, salesOrderPageFields[id] + (resize ? " boyutlandırıldı." : " serbest sayfaya yerleştirildi."));
    selectField(id);
  };
  const removeField = (id: SalesOrderPageField) => {
    if ((id === "copyStatus" && !canPlaceCopyNotice(record)) || !isRemovablePrintField(id)) return;
    const positions = { ...design.positions };
    if (isSalesOrderBandField(id)) delete positions[id];
    const pagePositions = { ...design.pagePositions };
    delete pagePositions[id];
    if (printValueForCaption(id)) retainLegacyValue(id, pagePositions);
    const next = { ...design, ...(design.positions ? { positions } : {}), headerFields: design.headerFields.filter(item => item !== id),
      footerFields: design.footerFields.filter(item => item !== id) };
    if (Object.keys(pagePositions).length) next.pagePositions = pagePositions; else delete next.pagePositions;
    const valueOnly = design.valueOnlyFields?.filter(item => item !== id);
    if (valueOnly?.length) next.valueOnlyFields = valueOnly; else delete next.valueOnlyFields;
    next.hiddenFields = [...new Set([...(design.hiddenFields ?? []), id])];
    patch(next, salesOrderPageFields[id] + " baskıdan kaldırıldı.");
  };
  const moveColumn = (id: SalesOrderColumn, before: SalesOrderColumn | null) => {
    patch({ ...design, lineColumns: moveSalesOrderItem(design.lineColumns, id, before) }, `${salesOrderColumns[id]} sütunu taşındı.`);
    setColumn(id); selectRows();
  };
  const setRowsLayout = (rowsLayout: PrintRowsLayout) => patch({ ...design, rowsLayout }, "Belge satırları güncellendi.");
  const enableRowBand = () => {
    if (disabled || freeBand) return;
    const layout = design.rowsLayout ?? { ...defaultRowsLayout };
    setRowsLayout({ ...layout, freeBand: { ...newFreeRowBand(design.lineColumns, layout), ...(!design.rowsLayout ? { returnToStandard: true } : {}) } });
    setRowsTreeOpen(true); selectRowsTarget({ kind: "freeBand" });
  };
  const disableRowBand = () => {
    if (disabled || !design.rowsLayout || !freeBand) return;
    const next = { ...design };
    const { freeBand: _old, ...layout } = design.rowsLayout;
    if (freeBand.returnToStandard) delete next.rowsLayout; else next.rowsLayout = layout;
    patch(next, "Önceki satır düzenine dönüldü.");
    if (next.rowsLayout) selectRowsTarget({ kind: "section" }); else { setRowSelected(false); setInspector("properties"); }
  };
  const changeFreeRows = (layout: PrintRowsLayout) => {
    setRowsLayout(layout);
    if ((rowsTarget.kind === "freeField" && !layout.freeBand?.fields[rowsTarget.id])
      || (rowsTarget.kind === "freeHeader" && !layout.freeBand?.headerFields?.[rowsTarget.id])) selectRowsTarget({ kind: "freeBand" });
  };
  const addFreeRowField = (id: FreeRowFieldId) => {
    const layout = design.rowsLayout;
    if (disabled || !layout || !freeBand || freeBand.fields[id]) return;
    const fields = Object.values(freeBand.fields);
    const width = id === "description" || id === "item" ? 60 : 26;
    const height = 8;
    let place: FreeRowField | undefined;
    for (let y = 0; y + height <= 80 && !place; y += 1) {
      for (let x = 0; x <= 100 - width && !place; x += 2) {
        const rect = { x, y, width, height };
        if (!fields.some(f => overlaps(rect, f))) place = rect;
      }
    }
    if (!place) { setStatus("Bu bölümde yeni alan için yer kalmadı. Önce bir alanı taşıyın veya küçültün."); return; }
    setRowsLayout({ ...layout, freeBand: { ...freeBand, heightMm: Math.max(freeBand.heightMm, place.y + height), fields: { ...freeBand.fields, [id]: place } } });
    selectRowsTarget({ kind: "freeField", id });
  };
  const addRowCaption = (id: FreeRowFieldId) => {
    if (disabled || !design.rowsLayout) return;
    const next = addFreeRowHeader(design.rowsLayout, id);
    if (!next) { setStatus("Başlık için yer yok. Başka bir başlığı taşıyın veya küçültün."); return; }
    setRowsLayout(next);
    selectRowsTarget({ kind: "freeHeader", id });
  };
  const resizeFreeRowBand = (part: RowPart, height: number) => {
    if (!freeBand || !design.rowsLayout || disabled) return;
    const { min, max } = freeRowHeightBounds(freeBand, part);
    const value = Math.max(min, Math.min(max, Math.round(height)));
    if (part === "header") setRowsLayout({ ...design.rowsLayout, headerMm: value });
    else setRowsLayout({ ...design.rowsLayout, freeBand: { ...freeBand, heightMm: value } });
  };
  const changeBand = (id: FreeRowFieldId, resize: boolean, x: number, y: number, header = false) => {
    if (!freeBand) return null;
    const heightLimit = header ? design.rowsLayout?.headerMm ?? 8 : freeBand.heightMm;
    const f = header ? freeRowHeaderField(freeBand, id, heightLimit) : freeBand.fields[id];
    if (!f || (!x && !y)) return null;
    const field = resize
      ? { ...f, width: Math.max(1, Math.min(100 - f.x, f.width + x)), height: Math.max(1, Math.min(heightLimit - f.y, f.height + y)) }
      : header ? moveFreeRowHeaderField(f, f.x + x, f.y + y, heightLimit)
        : clampFreeRowField({ ...f, x: f.x + x, y: f.y + y }, heightLimit);
    return { id, field, header };
  };
  const commitBand = (next: ReturnType<typeof changeBand>) => {
    if (!next || !design.rowsLayout || !freeBand || disabled) return;
    const slot = next.header ? "headerFields" : "fields";
    setRowsLayout({ ...design.rowsLayout, freeBand: { ...freeBand, [slot]: { ...freeBand[slot], [next.id]: next.field } } });
  };
  const rowResizeMembers = (id: FreeRowFieldId, header: boolean) => rowMulti.length > 1 && rowMulti.includes(rowKey(id, header))
    ? rowMulti.map(key => ({ id: key.slice(5) as FreeRowFieldId, header: key.startsWith("head:") })) : undefined;
  const updateRowGesture = (id: FreeRowFieldId, resize: boolean, header: boolean, x: number, y: number, commit: boolean,
    members?: readonly FreeRowResizeMember[]) => {
    if (members && freeBand && design.rowsLayout) {
      const band = resizeFreeRowGroup(freeBand, design.rowsLayout.headerMm, members, x, y);
      if (!commit) setBandGroupGhost(band);
      else if (band) setRowsLayout({ ...design.rowsLayout, freeBand: band });
      return;
    }
    const change = changeBand(id, resize, x, y, header);
    if (commit) commitBand(change);
    else {
      const artwork = rowArtwork.current;
      if (artwork) {
        const dx = ((change?.field.x ?? artwork.x) - artwork.x) * artwork.width / 100;
        const dy = (change?.field.y ?? artwork.y) * (96 / 25.4);
        artwork.node.style.translate = `${dx}px ${dy}px`;
      }
      setBandGhost(previous => previous?.id === change?.id &&
        previous?.field.x === change?.field.x && previous?.field.y === change?.field.y &&
        previous?.field.width === change?.field.width && previous?.field.height === change?.field.height ? previous : change);
    }
  };
  const rowArtwork = useRef<{ node: HTMLElement; translate: string; width: number; x: number; y: number } | null>(null);
  const restoreRowArtwork = useCallback(() => {
    if (rowArtwork.current) rowArtwork.current.node.style.translate = rowArtwork.current.translate;
    rowArtwork.current = null;
  }, []);
  useEffect(() => restoreRowArtwork, [restoreRowArtwork]);
  const cancelRowGesture = () => {
    restoreRowArtwork();
    bandDrag.current = null; setBandGhost(null); setBandGroupGhost(null);
  };
  const bandGesture = (id: FreeRowFieldId, resize: boolean, header = false, axis: "both" | "width" | "height" = "both") => ({
    onPointerDown: (event: PointerEvent<HTMLButtonElement>) => {
      const bounds = planeRef.current?.getBoundingClientRect();
      const geometry = header ? headerGeometry : bandGeometry;
      if (disabled || event.button !== 0 || !bounds?.width || !bounds.height || !geometry
        || (!resize && (event.ctrlKey || event.metaKey))) return;
      event.stopPropagation();
      const members = resize ? rowResizeMembers(id, header) : undefined;
      if (!resize) {
        restoreRowArtwork();
        const doc = backdropRef.current?.contentDocument;
        const attr = header ? "data-editor-row-header-field" : "data-editor-row-field";
        const node = doc?.querySelector<HTMLElement>(`[${attr}="${CSS.escape(id)}"]`);
        const source = header ? freeRowHeaderField(freeBand!, id) : freeBand?.fields[id];
        const artworkBand = node?.parentElement;
        if (node && source && artworkBand) rowArtwork.current = {
          node, translate: node.style.translate, width: artworkBand.clientWidth, x: source.x, y: source.y,
        };
      }
      bandDrag.current = { pointer: event.pointerId, id, members, x: event.clientX, y: event.clientY,
        dx: axis === "height" ? 0 : 10000 / (bounds.width * geometry.width),
        dy: axis === "width" ? 0 : area.heightMm / bounds.height };
      event.currentTarget.setPointerCapture(event.pointerId);
      if (!members) selectRowsTarget({ kind: header ? "freeHeader" : "freeField", id });
    },
    onPointerMove: (event: PointerEvent<HTMLButtonElement>) => {
      const g = bandDrag.current;
      if (g?.pointer !== event.pointerId || g.id !== id) return;
      updateRowGesture(id, resize, header, Math.round((event.clientX - g.x) * g.dx), Math.round((event.clientY - g.y) * g.dy), false, g.members);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const g = bandDrag.current;
      if (g?.pointer !== event.pointerId || g.id !== id) return;
      const artwork = rowArtwork.current;
      if (artwork) rowArtwork.current = null;
      cancelRowGesture();
      updateRowGesture(id, resize, header, Math.round((event.clientX - g.x) * g.dx), Math.round((event.clientY - g.y) * g.dy), true, g.members);
      if (artwork) requestAnimationFrame(() => { if (!rowArtwork.current) artwork.node.style.translate = artwork.translate; });
    },
    onPointerCancel: cancelRowGesture,
    onLostPointerCapture: cancelRowGesture,
    onKeyDown: (event: KeyboardEvent<HTMLButtonElement>) => {
      if (event.key === "Escape" && bandDrag.current) {
        event.preventDefault(); event.stopPropagation(); cancelRowGesture(); return;
      }
      const x = axis === "height" ? 0 : event.key === "ArrowLeft" ? -1 : event.key === "ArrowRight" ? 1 : 0;
      const y = axis === "width" ? 0 : event.key === "ArrowUp" ? -1 : event.key === "ArrowDown" ? 1 : 0;
      if (!x && !y) return;
      event.preventDefault(); event.stopPropagation();
      const step = event.shiftKey ? 5 : 1;
      const members = resize ? rowResizeMembers(id, header) : undefined;
      if (!members) selectRowsTarget({ kind: header ? "freeHeader" : "freeField", id });
      updateRowGesture(id, resize, header, x * step, y * step, true, members);
    },
  });
  const freeRowResizeHandles = (id: FreeRowFieldId, rect: PrintRectangle, header: boolean) => {
    const name = rowMulti.length > 1 ? "Seçili satır alanlarını" : freeRowFieldLabel(id) + (header ? " sütun başlığını" : " satır alanını");
    return (["width", "height", "both"] as const).map(axis => (
      <button type="button" key={rowKey(id, header) + "-size-" + axis} className="nx-print-free-row-size" data-row-resize-axis={axis}
        disabled={disabled} aria-label={name + (axis === "width" ? " yatay boyutlandır" : axis === "height" ? " dikey boyutlandır" : " boyutlandır")}
        style={{ left: rect.x + rect.width * (axis === "height" ? .5 : 1) + "%", top: rect.y + rect.height * (axis === "width" ? .5 : 1) + "%" }}
        {...bandGesture(id, true, header, axis)} />
    ));
  };
  const removeRowsLayout = () => {
    const next = { ...design };
    delete next.rowsLayout;
    patch(next, "Standart belge tablosuna dönüldü.");
    setRowSelected(false); setInspector("properties");
  };
  const removeColumn = (id: SalesOrderColumn) => {
    const next = { ...design, lineColumns: design.lineColumns.filter(item => item !== id) };
    if (storedDesign.rowsLayout) {
      const saved = storedDesign.rowsLayout;
      const layout = { ...saved, headers: { ...saved.headers }, cells: { ...saved.cells }, weights: { ...saved.weights } };
      delete layout.headers[id]; delete layout.cells[id]; delete layout.weights[id];
      if (layout.freeBand) {
        const fields = { ...layout.freeBand.fields }, headerFields = { ...layout.freeBand.headerFields };
        delete fields[id]; delete headerFields[id];
        layout.freeBand = { ...layout.freeBand, fields, ...(layout.freeBand.headerFields ? { headerFields } : {}) };
      }
      next.rowsLayout = layout;
    } else delete next.rowsLayout;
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
      rowDrag.current = { id: event.pointerId, x: event.clientX, width: bounds.width, resize };
      event.currentTarget.setPointerCapture(event.pointerId);
    },
    onPointerUp: (event: PointerEvent<HTMLButtonElement>) => {
      const start = rowDrag.current, layout = design.rowsLayout;
      if (!start || start.id !== event.pointerId || disabled || !layout) return;
      rowDrag.current = null;
      const dx = Math.round(100 * (event.clientX - start.x) / start.width);
      selectRowsTarget({ kind: start.resize ? "table" : "section" });
      if (start.resize) {
        const width = Math.max(30, Math.min(100 - layout.x, layout.width + dx));
        if (width !== layout.width) setRowsLayout({ ...layout, width });
      } else {
        const x = Math.max(0, Math.min(70, 100 - layout.width, layout.x + dx));
        if (x !== layout.x) setRowsLayout({ ...layout, x });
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
      event.dataTransfer.effectAllowed = item.kind === "tool" || item.kind === "data" ? "copy" : "move";
    },
    onDragEnd: clearDrag,
  });
  const dropProps = (kind: DragItem["kind"], key: string, apply: (item: DragItem, event: DragEvent) => void) => ({
    "data-drop-active": target === key || undefined,
    onDragOver: (event: DragEvent) => {
      if (!disabled && dragged.current?.kind === kind && event.dataTransfer.types.includes(transferType)) {
        event.preventDefault(); event.stopPropagation(); event.dataTransfer.dropEffect = kind === "tool" || kind === "data" ? "copy" : "move"; setTarget(key);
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
  const selectedPosition = field && !fieldHidden ? legacyCombinedPagePosition(field) ?? fieldRectangle(field) : undefined;
  const builtInTitleHidden = !!design.hiddenFields?.includes("documentTitle");
  const changeBuiltInTitle = (convert: boolean) => {
    if (disabled || builtInTitleHidden) return;
    const next: SalesOrderDesign = { ...design, hiddenFields: [...(design.hiddenFields ?? []), "documentTitle"] };
    const positions = { ...next.pagePositions };
    delete positions.documentTitle;
    if (Object.keys(positions).length) next.pagePositions = positions; else delete next.pagePositions;
    const valueOnly = next.valueOnlyFields?.filter(id => id !== "documentTitle");
    if (valueOnly?.length) next.valueOnlyFields = valueOnly; else delete next.valueOnlyFields;
    if (!convert) { patch(next, "Varsayılan belge başlığı kaldırıldı."); return; }
    const id = Array.from({ length: maxPrintTextBoxes }, (_, index) => "text-" + (index + 1))
      .find(key => !textBoxes.some(item => item.id === key));
    if (!id) return;
    const text = template.title.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "").slice(0, maxPrintTextLength);
    const fallback = { x: 2, y: 1, width: 45, height: 5 };
    const original = backdropFields.documentTitle ?? fieldRectangle("documentTitle") ?? fallback;
    // Measure the ordinary free text at the current heading width. Expand downward without creating a second title.
    const doc = backdropRef.current?.contentDocument;
    const main = doc?.querySelector("main");
    let position = clampOnPaper(original);
    if (doc && main) {
      const plane = doc.createElement("section");
      plane.className = "free-print-page";
      plane.style.visibility = "hidden";
      const box = doc.createElement("div");
      box.className = "free-print-field";
      box.dataset.textBox = id;
      box.style.width = position.width + "%";
      const p = doc.createElement("p");
      p.textContent = text;
      box.append(p); plane.append(box); main.append(plane);
      const total = plane.getBoundingClientRect().height;
      const required = box.getBoundingClientRect().height;
      plane.remove();
      if (total && required) position = clampOnPaper({ ...position, height: Math.max(position.height, Math.ceil((required + 2) * 100 / total)) });
    }
    next.textBoxes = [...textBoxes, { id, text, position }];
    // Carry the existing appearance to the replacement, not to the hidden heading.
    const own = next.fieldStyles?.documentTitle;
    const shared = next.styleLinks?.documentTitle;
    let converted = setLocalPrintStyle(setLocalPrintStyle(next, "documentTitle"), id, own);
    if (shared) converted = linkPrintStyle(linkPrintStyle(converted, "documentTitle", "", false), id, shared);
    patch(converted, "Varsayılan belge başlığı serbest metne dönüştürüldü.");
    selectTextBox(id, true);
  };
  const editCoordinates = (keyPrefix: string, position: PrintRectangle, apply: (next: PrintRectangle, sizing: boolean) => void,
    constrain: (next: PrintRectangle) => PrintRectangle = clampOnPaper, minima?: Pick<PrintRectangle, "width" | "height">) => <div className="nx-print-coordinate-form" aria-label="Seçili alanın konumu">
    {([["x", "Sol"], ["y", "Üst"], ["width", "Genişlik"], ["height", "Yükseklik"]] as const).map(([key, label]) => {
      const axisMm = key === "x" || key === "width" ? area.widthMm : area.heightMm;
      const displayed = printMeasureDisplay(position[key], axisMm, unit);
      const min = key === "width" || key === "height" ? minima?.[key] ?? 0 : 0;
      return <label key={key}>{label} ({unit})<input key={unit + keyPrefix + key + position[key] + axisMm}
        defaultValue={displayed} type="number" step="any" min={printMeasureDisplay(min, axisMm, unit)}
        max={printMeasureDisplay(100, axisMm, unit)} disabled={disabled || lockedIds.has(keyPrefix)}
        onBlur={event => {
          const value = event.currentTarget.valueAsNumber;
          if (!Number.isFinite(value)) { event.currentTarget.value = String(displayed); return; }
          if (value === displayed) return;
          const requested = printMeasurePercent(value, axisMm, unit);
          const field = keyPrefix as SalesOrderPageField;
          const bounded = isPrintTotalField(field) && key === "width" ? Math.min(100 - position.x, requested)
            : isPrintTotalField(field) && key === "height" ? Math.min(100 - position.y, requested) : requested;
          const next = constrain({ ...position, [key]: bounded });
          event.currentTarget.value = String(printMeasureDisplay(next[key], axisMm, unit));
          if (next.x !== position.x || next.y !== position.y || next.width !== position.width || next.height !== position.height) apply(next, key === "width" || key === "height");
        }} onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
          if (event.key === "Escape") event.currentTarget.value = String(displayed);
        }} /></label>;
    })}
  </div>;
  const coordinates = field && selectedPosition && editCoordinates(field, selectedPosition, (next, sizing) => placeOnPage(field, next, undefined, sizing),
    position => clampPageField(field, position), { width: minimumPrintPageWidth(field), height: minimumPrintPageHeight(paper, field) });
  const fitSelectedField = field && selectedPosition && <button type="button" className="secondary nx-print-fit-field" disabled={disabled || lockedIds.has(field)}
    onClick={() => placeOnPage(field, selectedPosition, true, true)}>İçeriğe sığdır</button>;
  const visibleControl = (id: string) => canHidePrintComponent(design, id) && <label className="nx-print-running-header-setting">
    <input type="checkbox" checked={!design.invisibleComponents?.includes(id)} disabled={disabled} onChange={event => {
      const invisible = new Set(design.invisibleComponents);
      if (event.currentTarget.checked) invisible.delete(id); else invisible.add(id);
      const next = { ...design };
      if (invisible.size) next.invisibleComponents = [...invisible]; else delete next.invisibleComponents;
      patch(next, event.currentTarget.checked ? "Öğe baskıda gösterilecek." : "Öğe yalnızca baskıda gizlendi.");
    }} /> Görünür
  </label>;
  const visibility = (id: string) => {
    if (!supportsPrintVisibility(design, id)) return null;
    const rule = design.visibilityRules?.[id];
    const threshold = printFormulaVisibilityParts(rule);
    const thresholdRule = threshold?.length === 3 ? threshold : undefined;
    const setRule = (value: string) => {
      const next = { ...design }, rules = { ...design.visibilityRules };
      if (supportsPrintVisibilityRule(design, id, value)) rules[id] = value;
      else if (!value) delete rules[id];
      else return;
      if (Object.keys(rules).length) next.visibilityRules = rules; else delete next.visibilityRules;
      patch(next, "Baskı görünürlük koşulu güncellendi.");
    };
    return <div className="nx-print-title-geometry nx-print-visibility">
      <h4>Koşullu görünürlük</h4>
      <label>Baskıda göster
        <select aria-label="Baskıda göster" value={rule ?? ""} disabled={disabled} onChange={event => setRule(event.currentTarget.value)}>
          <option value="">Her zaman</option>
          {thresholdRule && <option value={rule}>{sharedFormula(thresholdRule[0])?.name} · {printFormulaThresholdOperators[thresholdRule[1]]} {thresholdRule[2].replace(".", ",")}</option>}
          {printVisibilityGroups.map(group => <optgroup key={group.data} label={group.label}>
            <option value={group.data + ":present"}>{group.present}</option>
            <option value={group.data + ":absent"}>{group.absent}</option>
          </optgroup>)}
          {textBoxes.some(box => box.id === id) && sharedFormulas.map(field => <optgroup key={field.id} label={field.name}>
            {Object.entries(printFormulaVisibilityOptions).map(([condition, label]) =>
              <option key={condition} value={field.id + ":" + condition}>{field.name} · {label}</option>)}
          </optgroup>)}
        </select>
      </label>
      {textBoxes.some(box => box.id === id) && sharedFormulas.length > 0 && <PrintFormulaThresholdControls
        key={id + ":" + (rule ?? "")} fields={sharedFormulas} current={thresholdRule} disabled={disabled} onApply={setRule} />}
      {rule && <small role="status">{printComponentVisible(record, rule, sharedFormulas) ? "Bu belgede görünür." : "Bu belgede gizli. Düzenleyebilmeniz için tasarımda görünür."}</small>}
    </div>;
  };
  const appearance = (id: string) => <PrintDocumentFieldStyleControls key={id} alphabetic={appearanceAlphabetic} query={propertyQuery}
    disabled={disabled || lockedIds.has(id)}
    value={design.fieldStyles?.[id]} inherited={design.namedStyles?.find(style => style.id === design.styleLinks?.[id])?.style}
    onChange={value => patch(setLocalPrintStyle(design, id, value), "Alan biçimi güncellendi.")} />;
  const namedAppearance = (id: string) => <PrintNamedStyleControls key={id}
    design={design} id={id} groupName={propertyGroupId} disabled={disabled || lockedIds.has(id)} onChange={next => patch(next, "Ortak stil güncellendi.")} />;
  const styleCell = currentTool?.type === "table" && activeTableCell?.id === currentTool.id
    && currentTool.cells[activeTableCell.cell.row]?.[activeTableCell.cell.column] !== undefined ? activeTableCell.cell : null;
  const styleCells = currentTool?.type === "table" && styleCell && activeTableCell?.anchor
    ? printTableCellRange(currentTool, activeTableCell.anchor, styleCell) : styleCell ? [styleCell] : [];
  const multipleTableCells = styleCells.length > 1;
  const tableAppearanceRef = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    // Named details groups can close the incoming section while the previous section unmounts.
    // Open after the selected cell's inspector has been committed.
    if (styleCell && tableAppearanceRef.current) tableAppearanceRef.current.open = true;
  }, [currentTool?.id, styleCell?.row, styleCell?.column, inspector]);
  const initialPropertyGroup = field && field !== "copyStatus" ? "Görünüm"
    : field ? "Davranış" : currentTextBox ? "Veri" : currentTool?.type === "table" ? (styleCell ? "Görünüm" : "Tasarım")
    : currentTool?.type === "picture" ? "Görünüm" : "Veri";
  const propertySection = (label: string, body: ReactNode, ref?: typeof tableAppearanceRef) => body
    ? <details className="nx-print-inspector-group nx-print-property-section" name={propertyGroupId} ref={ref} open={label === initialPropertyGroup}>
      <summary>{label}</summary><div className="nx-print-property-content">{body}</div>
    </details> : null;
  const textFields = currentTextBox && <section className="nx-print-title-inspector" aria-labelledby={textBoxPanelId}>
    <header className="nx-print-title-heading"><span className="nx-print-title-icon" aria-hidden="true"><Type size={17} /></span>
      <div><h3 id={textBoxPanelId}>{(currentTextBox.calculation || currentTextBox.formula || currentTextBox.formulaId) ? "Hesaplanan alan" : "Serbest metin"}</h3>
        <p>Sabit metin veya belgeden hesaplanan değer</p></div></header>
    {namedAppearance(currentTextBox.id)}
    {propertySection("Veri", <>
    <label className="nx-print-title-label">Alan içeriği
      <select aria-label="Alan içeriği" value={currentTextBox.formulaId ?? currentTextBox.binding ?? currentTextBox.calculation ?? (currentTextBox.formula ? "customFormula" : "")} disabled={disabled} onChange={event => {
        const value = event.currentTarget.value;
        const next = { ...currentTextBox };
        delete next.calculation; delete next.binding; delete next.formula; delete next.formulaId;
        if (value === "customFormula") next.formula = { ...defaultPrintFormula };
        else if (isSharedPrintFormulaId(value) && sharedFormula(value)) next.formulaId = value;
        else if (isPrintDataField(value)) next.binding = value;
        else if (isPrintCalculation(value)) next.calculation = value;
        patchTextBox(next);
      }}>
        <option value="">Sabit metin</option>
        {printDataFieldIds.map(id => <option key={id} value={id}>{salesOrderPageFields[id]}</option>)}
        {sharedFormulas.length > 0 && <optgroup label="Ortak hesaplanan alanlar">
          {sharedFormulas.map(field => <option key={field.id} value={field.id}>{field.name}</option>)}
        </optgroup>}
        <optgroup label="Belgeden hesapla">
          <option value="customFormula">Özel hesaplanan alan</option>
          {Object.entries(printCalculations).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
        </optgroup>
      </select>
    </label>
    {currentTextBox.formula && <fieldset className="nx-print-rows-form" aria-label="Özel hesaplanan alan"
      disabled={disabled}>
      <legend>Özel hesaplanan alan</legend>
      <label>Tasarımda görünen ad
        <input aria-label="Tasarımda görünen ad" maxLength={maxPrintTextLength} placeholder="Örn. KDV oranı"
          value={currentTextBox.text} onBlur={onTextEditEnd}
          onChange={event => patchTextBox({ ...currentTextBox, text: event.currentTarget.value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "") }, currentTextBox.id)} />
      </label>
      {(["left", "right"] as const).map((key, i) => <label key={key}>{i === 0 ? "İlk tutar" : "İkinci tutar"}
        <select aria-label={i === 0 ? "İlk tutar" : "İkinci tutar"} value={currentTextBox.formula![key]} onChange={event => {
          const value = event.currentTarget.value;
          if (isPrintFormulaField(value)) patchTextBox({ ...currentTextBox, formula: { ...currentTextBox.formula!, [key]: value } });
        }}>
          {Object.entries(printFormulaFields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>)}
      <label>Hesaplama işlemi
        <select aria-label="Hesaplama işlemi" value={currentTextBox.formula.operation} onChange={event => {
          const operation = event.currentTarget.value;
          if (isPrintFormulaOperation(operation)) patchTextBox({ ...currentTextBox, formula: { ...currentTextBox.formula!, operation } });
        }}>
          {Object.entries(printFormulaOperations).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <output aria-label="Hesap sonucu">{printFormulaValue(record, currentTextBox.formula)}</output>
    </fieldset>}
    {currentSharedFormula && <div className="nx-print-rows-form" role="group" aria-label="Ortak hesaplanan alan sonucu">
      <output aria-label="Ortak hesap sonucu">{printFormulaValue(record, currentSharedFormula.formula)}</output>
      <small>Hesabı değiştirmek için Alan Listesi → Hesaplanan alanlar bölümünü kullanın.</small>
    </div>}
    {!currentTextBox.calculation && !currentTextBox.binding && !currentTextBox.formula && !currentTextBox.formulaId && <label className="nx-print-title-label">Metin
      <input ref={textBoxInput} value={currentTextBox.text} placeholder="Örn. Müşteri bilgileri"
        maxLength={maxPrintTextLength} disabled={disabled}
        onChange={event => patchTextBox({ ...currentTextBox, text: event.target.value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "") }, currentTextBox.id)} onBlur={onTextEditEnd} />
    </label>}
    </>)}
    <div className="nx-print-title-actions" role="group" aria-label="Serbest metin işlemleri">
      <button type="button" className="secondary" disabled={disabled || textBoxes.length >= maxPrintTextBoxes} title="Serbest metni çoğalt"
        onClick={() => placeTextCopy(copyPrintTextBox(design, currentTextBox.id), "Serbest metin çoğaltıldı.")}><Copy size={14} aria-hidden="true" /> Çoğalt</button>
      <button type="button" className="secondary" disabled={disabled} aria-label="Serbest metni kopyala" aria-keyshortcuts="Control+C Meta+C"
        title="Tasarımcı içinde kopyala (Ctrl/⌘+C)" onClick={copySelectedText}><Copy size={14} aria-hidden="true" /></button>
      <button type="button" className="secondary" disabled={disabled || !textClipboard || textBoxes.length >= maxPrintTextBoxes}
        aria-label="Serbest metni yapıştır" aria-keyshortcuts="Control+V Meta+V" title="Tasarımcı içine yapıştır (Ctrl/⌘+V)"
        onClick={pasteText}><ClipboardPaste size={14} aria-hidden="true" /></button>
    </div>
    {propertySection("Davranış", <>{visibleControl(currentTextBox.id)}{visibility(currentTextBox.id)}
      <label className="nx-print-running-header-setting">
        <input type="checkbox" aria-label="Baskıda metni kutuya sığdır" checked={currentTextBox.fitText === true}
          disabled={disabled || lockedIds.has(currentTextBox.id)} onChange={event => {
            const next = { ...currentTextBox };
            if (event.currentTarget.checked) { next.fitText = true; delete next.autoHeight; } else delete next.fitText;
            patchTextBox(next);
          }} /> Baskıda metni kutuya sığdır
      </label>
      {currentTextBox.fitText && <small>Kutunun ölçüsü değişmez; metin 6 puntoya kadar küçülebilir.</small>}
      <label>Kutu yüksekliği
        <select aria-label="Kutu yüksekliği" value={currentTextBox.autoHeight ?? ""} disabled={disabled || lockedIds.has(currentTextBox.id)}
          onChange={event => {
            const next = { ...currentTextBox }, mode = event.currentTarget.value;
            if (isPrintLabelHeight(mode)) { next.autoHeight = mode; delete next.fitText; } else delete next.autoHeight;
            patchTextBox(next);
          }}>
          <option value="">Sabit</option><option value="grow">İçeriğe göre büyüt</option>
          <option value="shrink">İçeriğe göre daralt</option><option value="both">İçeriğe göre büyüt veya daralt</option>
        </select>
      </label>
      <small>Otomatik yükseklik sadece önizleme ve baskıda uygulanır. Yazı boyutu değişmez.</small>
    </>)}
    {propertySection("Görünüm", appearance(currentTextBox.id))}
    {propertySection("Yerleşim", editCoordinates(currentTextBox.id, currentTextBox.position, position => patchTextBox({ ...currentTextBox, position }), clampPrintLabelRectangle, { width: 1, height: 1 }))}
    <button type="button" className="secondary nx-print-delete-field" disabled={disabled || lockedIds.has(currentTextBox.id)} onClick={() => removeTextBox(currentTextBox.id)}>
      <Trash2 size={14} aria-hidden="true" /> Metni sil
    </button>
  </section>;
  const alignButton = (direction: PrintGroupAction, label: string, Icon: LucideIcon, minimum = 2) => <button type="button"
    className="secondary nx-print-align-button" aria-label={label} title={label}
    disabled={disabled || preview || selectedRects.length < minimum || selectedGroup.some(id => lockedIds.has(id))} onClick={() => alignGroup(direction)}><Icon size={17} aria-hidden="true" /></button>;
  const updateLocalSharedStyle = (local: RowStyle | undefined, effective: RowStyle | undefined, change: ChangeSharedPrintStyle) => {
    const next = { ...local };
    const base = effective ?? {};
    const result = change(base);
    for (const key of Object.keys(result) as (keyof RowStyle)[]) {
      if (JSON.stringify(result[key]) !== JSON.stringify(base[key])) Object.assign(next, { [key]: result[key] });
    }
    return next;
  };
  const sharedPageIds = selectedGroup.filter(id => id !== "copyStatus" &&
    (textBoxes.some(box => box.id === id) || salesOrderPageFieldIds.some(fieldId => fieldId === id)));
  const layoutForRowShared = design.rowsLayout;
  const sharedRows = !freeBand || !layoutForRowShared ? [] : rowMulti.flatMap(key => {
    const header = key.startsWith("head:"), id = key.slice(5) as FreeRowFieldId;
    const field = header ? freeRowHeaderField(freeBand, id, layoutForRowShared.headerMm) : freeBand.fields[id];
    if (!field) return [];
    const bandStyle = header ? layoutForRowShared.header : layoutForRowShared.body;
    const { caption: _caption, source: _source, format: _format, ...style } =
      (id !== "description" ? (header ? layoutForRowShared.headers?.[id] : layoutForRowShared.cells?.[id]) : undefined) ?? {};
    const { font, fontPt, color, align, vertical, wrap } = bandStyle ?? {};
    return [{ header, id, field, style: { font, fontPt, color, align, vertical, wrap, ...style, ...field.style } }];
  });
  const applySharedRows = (change: ChangeSharedPrintStyle) => {
    if (!layoutForRowShared || !freeBand || disabled || sharedRows.length < 2) return;
    const fields = { ...freeBand.fields }, headerFields = { ...freeBand.headerFields };
    for (const { header, id, field, style } of sharedRows) {
      const nextStyle = updateLocalSharedStyle(field.style, style, change);
      (header ? headerFields : fields)[id] = { ...field, style: nextStyle };
    }
    setRowsLayout({ ...layoutForRowShared, freeBand: { ...freeBand, fields, ...(Object.keys(headerFields).length ? { headerFields } : {}) } });
  };
  const sharedDimensionInput = (dimension: "width" | "height", label: string) => {
    const shared = selectedRects[0]?.rect[dimension];
    const uniform = selectedRects.every(item => item.rect[dimension] === shared) && shared !== undefined;
    const axisMm = dimension === "width" ? area.widthMm : area.heightMm;
    const display = uniform ? printMeasureDisplay(shared, axisMm, unit) : "";
    return <label>{label} ({unit})
      <input type="number" min={printMeasureDisplay(1, axisMm, unit)} max={printMeasureDisplay(100, axisMm, unit)} step="any"
        key={unit + dimension + selectedGroup.join(",") + ":" + selectedRects.map(item => item.rect[dimension]).join(",")}
        defaultValue={display} placeholder={uniform ? undefined : "Farklı"} disabled={!canResizeGroup}
        onBlur={event => {
          const value = event.currentTarget.valueAsNumber;
          event.currentTarget.value = String(display);
          if (Number.isFinite(value) && value !== display && canResizeGroup)
            alignGroup(dimension === "width" ? "equalWidth" : "equalHeight", printMeasurePercent(value, axisMm, unit));
        }} onKeyDown={event => {
          if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); }
          if (event.key === "Escape") event.currentTarget.value = String(display);
        }} />
    </label>;
  };
  const groupFields = <section className="nx-print-title-inspector" aria-label="Çoklu alan hizalama">
    <h3>Alanları hizala</h3>
    <p role="status">{selectedRects.length} alan seçili</p>
    {selectedRects.length >= 2 && <details className="nx-print-inspector-group nx-print-property-section" open>
      <summary>Yerleşim</summary>
      <div className="nx-print-property-content nx-print-group-size">
        {sharedDimensionInput("width", "Ortak genişlik")}
        {sharedDimensionInput("height", "Ortak yükseklik")}
      </div>
    </details>}
    <p>Boş alandan fareyle bir kutu çizin. Shift veya Ctrl ile tek tek de seçebilirsiniz.</p>
    {canResizeGroup && <p>Genişlikleri birlikte değiştirmek için seçili bir alanın sağ tutamacını sürükleyin.</p>}
    {canDragGroup && <p>Birlikte taşımak için seçili bir bileşeni sürükleyin.</p>}
    {sharedPageIds.length >= 2 && sharedPageIds.length === selectedGroup.length && <PrintSharedStyleControls
      styles={sharedPageIds.map(id => resolvedPrintFieldStyle(design, id) ?? {})}
      disabled={disabled || sharedPageIds.some(id => lockedIds.has(id))} onChange={change => {
        const next = sharedPageIds.reduce((result, id) => setLocalPrintStyle(result, id,
          updateLocalSharedStyle(design.fieldStyles?.[id], resolvedPrintFieldStyle(design, id), change)), design);
        patch(next, "Seçili alanların ortak biçimi güncellendi.");
      }} />}
    <p>Hizalama araç çubuğundaki ölçü eşitleme ilk seçilen alanı kullanır.</p>
    <details className="nx-print-inspector-group">
      <summary>Alan listesinden seç</summary>
      <div className="nx-print-group-picker">
        {pageFields.filter(id => design.pagePositions?.[id] || backdropFields[id]).map(id =>
          <label key={id}><input type="checkbox" checked={selectedGroup.includes(id)} disabled={disabled}
            onChange={() => toggleGroupItem(id)} /> {salesOrderPageFields[id]}</label>)}
        {textBoxes.map(box => <label key={box.id}><input type="checkbox" checked={selectedGroup.includes(box.id)} disabled={disabled}
          onChange={() => toggleGroupItem(box.id)} /> {textBoxCaption(box) || "Boş serbest metin"}</label>)}
        {shapes.map(shape => <label key={shape.id}><input type="checkbox" checked={selectedGroup.includes(shape.id)} disabled={disabled}
          onChange={() => toggleGroupItem(shape.id)} /> {printShapeLabels[shape.kind]}</label>)}
      </div>
    </details>
  </section>;
  const tableCellCommands = [
    { id: "mergeLeft", label: "Soldaki boş hücreyle birleştir", icon: ArrowLeftToLine },
    { id: "mergeRight", label: "Sağdaki boş hücreyle birleştir", icon: ArrowRightToLine },
    { id: "split", label: "Hücreyi ikiye ayır", icon: Grid2X2 },
  ] as const;
  const editTableCellStructure = (table: Extract<PrintToolboxItem, { type: "table" }>, cell: TableCell, operation: PrintTableCellOperation) => {
    if (disabled || lockedIds.has(table.id)) return;
    const next = changePrintTableCell(table, cell.row, cell.column, operation);
    if (!next) return;
    selectTool(table.id);
    pendingTableCell.current = { id: table.id, cell: { row: cell.row, column: cell.column - Number(operation === "mergeLeft") } };
    changeTool(next);
    requestAnimationFrame(focusDesignerCanvas);
  };
  const combSettings = currentTool?.type === "characterComb" ? currentTool : null;
  const combNumberSetting = (key: keyof typeof printCharacterCombBounds, label: string) => {
    if (!combSettings) return null;
    const [min, max] = printCharacterCombBounds[key];
    return <label className="nx-print-title-label">{label}
      <select aria-label={label} disabled={disabled} value={combSettings[key]} onChange={event => {
        const value = Number(event.currentTarget.value);
        if (Number.isInteger(value) && value >= min && value <= max) changeTool({ ...combSettings, [key]: value });
      }}>{Array.from({ length: max - min + 1 }, (_, i) => <option key={i + min} value={i + min}>{i + min}</option>)}</select>
    </label>;
  };
  const toolboxFields = currentTool && <section className="nx-print-title-inspector nx-print-tool-inspector" aria-label={printToolboxLabels[currentTool.type] + " özellikleri"}>
    {currentTool.type !== "picture" && <h3>{printToolboxLabels[currentTool.type]}</h3>}
    {currentTool.type === "table" && styleCell && <label className="nx-print-title-label">Aralığın son hücresi
      <select aria-label="Aralığın son hücresi" value={multipleTableCells ? styleCell.row + ":" + styleCell.column : ""}
        onChange={event => {
          const value = event.currentTarget.value;
          if (value === "") {
            const anchor = activeTableCell?.anchor ?? styleCell;
            openTableCell(currentTool.id, anchor, false);
          } else {
            const [row, column] = value.split(":").map(Number);
            openTableCell(currentTool.id, { row, column }, false, true);
          }
        }}>
        <option value="">Tek hücre</option>
        {currentTool.cells.flatMap((row, r) => row.map((_, c) =>
          <option key={r + ":" + c} value={r + ":" + c}>Satır {r + 1}, sütun {c + 1}</option>))}
      </select>
      <small>Tuvalde Shift ile tıklayarak da hücre aralığı seçebilirsiniz.</small>
    </label>}
      {currentTool.type === "table" && styleCell && !multipleTableCells && <div className="nx-print-toolbox-options" role="group" aria-label="Hücre düzeni işlemleri">
        {tableCellCommands.map(({ id, label, icon: Icon }) => <button type="button" className="secondary" key={id}
          disabled={disabled || lockedIds.has(currentTool.id) || !changePrintTableCell(currentTool, styleCell.row, styleCell.column, id)}
          onClick={() => editTableCellStructure(currentTool, styleCell, id)}>
          <Icon size={14} aria-hidden="true" /> {label}
        </button>)}
        <small>Yalnızca metni, veri bağlantısı ve özel biçimi olmayan komşu hücreyle birleştirilebilir.</small>
      </div>}
    {propertySection("Davranış", visibleControl(currentTool.id))}
    {currentTool.type === "table" && multipleTableCells && propertySection("Görünüm", <>
      <p role="status">{styleCells.length} hücre seçili</p>
      <PrintSharedStyleControls styles={styleCells.map(({ row, column }) => currentTool.cellStyles?.[row]?.[column] ?? {})}
        disabled={disabled || lockedIds.has(currentTool.id)}
        onChange={edit => changeTool(applyPrintTableCellStyles(currentTool, styleCells, edit))} />
      </>, tableAppearanceRef)}
    {currentTool.type === "table" && styleCell && !multipleTableCells && propertySection("Görünüm", <PrintDocumentFieldStyleControls
      key={currentTool.id + ":" + styleCell.row + ":" + styleCell.column}
      label={"Hücre biçimi " + (styleCell.row + 1) + ", " + (styleCell.column + 1)}
      alphabetic={appearanceAlphabetic} query={propertyQuery}
      disabled={disabled || lockedIds.has(currentTool.id)}
      value={currentTool.cellStyles?.[styleCell.row]?.[styleCell.column] ?? undefined}
      onChange={style => changeTool(alignPrintTableCellStyles(currentTool, currentTool.cells, { ...styleCell, style }))} />, tableAppearanceRef)}
    {currentTool.type === "table" && propertySection("Tasarım", <fieldset className="nx-print-toolbox-table" disabled={disabled}>
      <legend>Bağımsız tablo hücreleri</legend>
      <div className="nx-print-toolbox-size">
        <label className="nx-print-title-label">Satır sayısı
          <select value={currentTool.cells.length} onChange={event => {
            const rows = Number(event.currentTarget.value);
            setTableCells(currentTool, Array.from({ length: rows }, (_, row) =>
              currentTool.cells[row] ?? Array.from({ length: currentTool.cells[0]?.length ?? 1 }, () => "")));
          }}>
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
        <label className="nx-print-title-label">Sütun sayısı
          <select value={currentTool.cells.every(row => row.length === currentTool.cells[0]?.length) ? currentTool.cells[0]?.length ?? 1 : "mixed"} onChange={event => {
            const columns = Number(event.currentTarget.value);
            setTableCells(currentTool, currentTool.cells.map(row => Array.from({ length: columns }, (_, column) => row[column] ?? "")));
          }}>
            {currentTool.cells.some(row => row.length !== currentTool.cells[0]?.length) && <option value="mixed" disabled>Satıra göre farklı</option>}
            {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n}</option>)}
          </select>
        </label>
      </div>
      <div className="nx-print-toolbox-cells">
        {currentTool.cells.map((row, r) => <div key={r} className="nx-print-toolbox-cells"
          style={{ gridTemplateColumns: printTableWidths(currentTool, r).map(width => "minmax(0, " + width + "fr)").join(" ") }}>
          {row.map((value, c) => <div key={c}><input type="text"
          disabled={Boolean(currentTool.bindings?.[r]?.[c])}
          aria-label={"Hücre " + (r + 1) + ", " + (c + 1)} value={value} maxLength={60}
          onChange={event => {
            const content = event.currentTarget.value.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, "");
            const cells = currentTool.cells.map((cellsRow, at) => at !== r ? cellsRow : cellsRow.map((cell, i) => i === c ? content : cell));
            setTableCells(currentTool, cells, currentTool.bindings, currentTool.id + ":" + r + ":" + c);
          }} onBlur={onTextEditEnd} />
          <select aria-label={`Hücre veri alanı ${r + 1}, ${c + 1}`} value={currentTool.bindings?.[r]?.[c] ?? ""}
            onChange={event => {
              const value = event.currentTarget.value;
              setTableCellBinding(currentTool, r, c, isPrintDataField(value) ? value : undefined);
            }}>
            <option value="">Sabit metin</option>
            {printDataFieldIds.map(id => <option key={id} value={id}>{salesOrderPageFields[id]}</option>)}
          </select></div>)}</div>)}
      </div>
    </fieldset>)}
    {currentTool.type === "picture" && <>
      {propertySection("Görünüm", <label className="nx-print-title-label">Görsel türü
        <select value={pendingPictureSource === currentTool.id ? "image" : currentTool.source} disabled={disabled} onChange={event => {
          if (event.currentTarget.value === "logo") {
            activeUpload.current = null;
            setPendingPictureSource(null);
            setPictureUpload(null);
            if (currentTool.source !== "logo") changeTool({ ...currentTool, source: "logo" });
          } else if (currentTool.dataUrl) {
            changeTool({ ...currentTool, source: "image" });
          } else {
            // An image source without bytes is only a local choice; don't save an invalid template.
            setPendingPictureSource(currentTool.id);
            const input = pictureInputRef.current;
            const section = input?.closest("details");
            if (section) section.open = true;
            input?.focus();
          }
        }}><option value="logo">Şablon logosu</option><option value="image">Sabit resim</option></select>
      </label>)}
      {propertySection("Veri", <div className="nx-print-toolbox-options">
      <label className="nx-print-title-label">Görsel dosyası
        <input ref={pictureInputRef} type="file" accept="image/png,image/jpeg,.png,.jpg,.jpeg" disabled={disabled} onChange={event => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) void readToolboxImage(file, currentTool.id);
        }} />
      </label>
      {pictureUpload?.id === currentTool.id
        ? <small role={pictureUpload.state === "error" ? "alert" : "status"}>{pictureUpload.message}</small>
        : <small>{currentTool.dataUrl ? "Görsel bu şablona ekli."
          : pendingPictureSource === currentTool.id ? "Sabit resim için bir PNG veya JPEG seçin (en fazla 10 MB)."
            : "PNG veya JPEG yükleyin (en fazla 10 MB); görsel bu şablonda saklanır."}</small>}
      {currentTool.dataUrl && <button type="button" className="secondary" disabled={disabled} onClick={() => {
        activeUpload.current = null;
        setPendingPictureSource(null);
        setPictureUpload(null);
        changeTool({ id: currentTool.id, position: currentTool.position, type: "picture", source: "logo" });
      }}>Görseli kaldır</button>}
      </div>)}
    </>}
    {combSettings && <>
      {propertySection("Veri", <>
        <label className="nx-print-title-label">Karakter kutusu kaynağı
          <select aria-label="Karakter kutusu kaynağı" disabled={disabled} value={combSettings.source} onChange={event => {
            const source = event.currentTarget.value;
            if (!isPrintCharacterCombSource(source)) return;
            const next = { ...combSettings, source };
            if (source === "text") next.text ??= ""; else delete next.text;
            changeTool(next);
          }}>{Object.entries(printCharacterCombSources).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select>
        </label>
        {combSettings.source === "text" && <label className="nx-print-title-label">Karakter kutusu metni
          <input type="text" aria-label="Karakter kutusu metni" maxLength={printCharacterCombTextLimit} disabled={disabled}
            value={combSettings.text ?? ""} onBlur={onTextEditEnd} onChange={event =>
              changeTool({ ...combSettings, text: event.currentTarget.value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, "") }, combSettings.id)} />
        </label>}
        {printCharacterCombCells(characterCombValue(combSettings, record), combSettings.columns * combSettings.rows).overflow &&
          <small role="status">Metin kutulara sığmıyor. Sütun veya satır ekleyin; baskıda sığmayan bölüm üç noktayla gösterilir.</small>}
      </>)}
      {propertySection("Tasarım", <>{combNumberSetting("columns", "Kutuların sütun sayısı")}{combNumberSetting("rows", "Kutuların satır sayısı")}</>)}
      {propertySection("Görünüm", <>{combNumberSetting("fontPt", "Yazı boyutu (pt)")}{combNumberSetting("gapXmm", "Yatay kutu aralığı (mm)")}{combNumberSetting("gapYmm", "Dikey kutu aralığı (mm)")}</>)}
    </>}
    {currentTool.type === "crossTab" && propertySection("Veri", <div className="nx-print-rows-form">
      <label>Satır gruplaması <select aria-label="Satır gruplaması" value={currentTool.rowBy} disabled={disabled} onChange={event => {
        const rowBy = event.currentTarget.value;
        if (isPrintGroupField(rowBy)) changeTool({ ...currentTool, rowBy });
      }}>{Object.entries(printGroupFields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <small>Sütunlar: {currentTool.rowBy === "stockCode" ? "Birim" : "Stok kodu"}</small>
      <label>Çapraz tablo ölçüsü <select aria-label="Çapraz tablo ölçüsü" value={currentTool.measure} disabled={disabled} onChange={event => {
        const measure = event.currentTarget.value;
        if (isPrintChartMeasure(measure)) changeTool({ ...currentTool, measure });
      }}>{Object.entries(printChartMeasures).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
      <label>En fazla satır grubu <select aria-label="En fazla satır grubu" value={currentTool.rowLimit} disabled={disabled}
        onChange={event => { const rowLimit = Number(event.currentTarget.value); if (Number.isInteger(rowLimit) && rowLimit >= 3 && rowLimit <= 10) changeTool({ ...currentTool, rowLimit }); }}>
        {[3, 4, 5, 6, 7, 8, 9, 10].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <label>En fazla sütun grubu <select aria-label="En fazla sütun grubu" value={currentTool.columnLimit} disabled={disabled}
        onChange={event => { const columnLimit = Number(event.currentTarget.value); if (Number.isInteger(columnLimit) && columnLimit >= 2 && columnLimit <= 6) changeTool({ ...currentTool, columnLimit }); }}>
        {[2, 3, 4, 5, 6].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
      <label className="nx-commerce-print-check"><input type="checkbox" checked={currentTool.showTotals} disabled={disabled}
        onChange={event => changeTool({ ...currentTool, showTotals: event.currentTarget.checked })} /> Toplamları göster</label>
      <small>Sınırı aşan stoklar ve birimler “Diğer” altında toplanır.</small>
    </div>)}
    {currentTool.type === "sparkline" && <>
      {propertySection("Veri", <div className="nx-print-rows-form">
        <label>Mini grafik ölçüsü <select value={currentTool.measure} aria-label="Mini grafik ölçüsü" disabled={disabled}
          onChange={event => { const measure = event.currentTarget.value; if (isPrintSparklineMeasure(measure)) changeTool({ ...currentTool, measure }); }}>
          {Object.entries(printSparklineMeasures).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <label>Son kaç satır <select value={currentTool.pointLimit} aria-label="Son kaç satır" disabled={disabled}
          onChange={event => { const pointLimit = Number(event.currentTarget.value); if (Number.isInteger(pointLimit) && pointLimit >= 5 && pointLimit <= 60) changeTool({ ...currentTool, pointLimit }); }}>
          {Array.from({ length: 56 }, (_, index) => index + 5).map(n => <option key={n} value={n}>{n}</option>)}
        </select></label>
        <small>Satırlar belge sırasıyla gösterilir. Değeri olmayan satırda çizgi kesilir.</small>
      </div>)}
      {propertySection("Görünüm", <>
        <label className="nx-commerce-print-check"><input type="checkbox" checked={currentTool.highlights} disabled={disabled}
          onChange={event => changeTool({ ...currentTool, highlights: event.currentTarget.checked })} /> En düşük ve en yüksek noktayı işaretle</label>
        <label className="nx-print-title-label">Mini grafik rengi <input aria-label="Mini grafik rengi" type="color" value={currentTool.color ?? defaultPrintSparklineColor}
          disabled={disabled} onChange={event => { const color = event.currentTarget.value; if (isPrintSparklineColor(color)) changeTool({ ...currentTool, color }, currentTool.id + ":color"); }} /></label>
      </>)}
    </>}
    {currentTool.type === "gauge" && <>
      {propertySection("Veri", <>
        <label className="nx-print-title-label">Gösterge ölçüsü <select aria-label="Gösterge ölçüsü" value={currentTool.measure} disabled={disabled}
          onChange={event => { const measure = event.currentTarget.value; if (isPrintGaugeMeasure(measure)) changeTool({ ...currentTool, measure }); }}>
          {Object.entries(printGaugeMeasures).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select></label>
        <PrintGaugeTargetControls key={currentTool.id + ":" + currentTool.target + ":" + currentTool.currency} target={currentTool.target}
          currency={currentTool.currency} documentCurrency={record.currency} disabled={disabled}
          onApply={(target, currency) => changeTool({ ...currentTool, target, currency })} />
      </>)}
      {propertySection("Görünüm", <label className="nx-print-title-label">Gösterge rengi
        <input type="color" aria-label="Gösterge rengi" value={currentTool.color ?? defaultPrintGaugeColor} disabled={disabled} onChange={event => {
          const color = event.currentTarget.value;
          if (isPrintGaugeColor(color)) changeTool({ ...currentTool, color }, currentTool.id + ":color");
        }} /></label>)}
    </>}
    {currentTool.type === "chart" && <>
      {propertySection("Veri", <div className="nx-print-rows-form">
        <label>Grafik gruplaması <select aria-label="Grafik gruplaması" value={currentTool.groupBy} disabled={disabled} onChange={event => {
          const groupBy = event.currentTarget.value;
          if (isPrintGroupField(groupBy)) changeTool({ ...currentTool, groupBy });
        }}>{Object.entries(printGroupFields).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>Grafik ölçüsü <select aria-label="Grafik ölçüsü" value={currentTool.measure} disabled={disabled} onChange={event => {
          const measure = event.currentTarget.value;
          if (isPrintChartMeasure(measure)) changeTool({ ...currentTool, measure });
        }}>{Object.entries(printChartMeasures).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label>En fazla grup <select aria-label="En fazla grup" value={currentTool.maxCategories} disabled={disabled} onChange={event => {
          const maxCategories = Number(event.currentTarget.value);
          if (Number.isInteger(maxCategories) && maxCategories >= 3 && maxCategories <= 8) changeTool({ ...currentTool, maxCategories });
        }}>{[3, 4, 5, 6, 7, 8].map(n => <option key={n} value={n}>{n}</option>)}</select></label>
        <small>En büyük gruplar gösterilir; sınırın dışında kalan grup sayısı grafikte belirtilir.</small>
      </div>)}
      {propertySection("Görünüm", <label className="nx-print-title-label">Sütun rengi
        <input type="color" aria-label="Sütun rengi" value={currentTool.color ?? printDefaultChartColor} disabled={disabled} onChange={event => {
          const color = event.currentTarget.value;
          if (isPrintChartColor(color)) changeTool({ ...currentTool, color }, currentTool.id + ":color");
        }} /></label>)}
    </>}
    {currentTool.type === "panel" && <>
      {propertySection("Veri", <div className="nx-print-rows-form" role="group" aria-label="İçindeki bileşenler">
        <small>Panelin içinde kalan öğeleri seçin. Panel taşınınca onlar da taşınır.</small>
        {[...panelMemberRects(design)].filter(([id, rect]) => (!ownerPanel(id) || ownerPanel(id)?.id === currentTool.id)
          && panelContains(currentTool.position, rect)).map(([id]) => {
          const tool = toolbox.find(item => item.id === id), text = textBoxes.find(item => item.id === id);
          const name = tool ? printToolboxLabels[tool.type] : text ? textBoxCaption(text).trim().slice(0, 48) || "Serbest metin" : id;
          const checked = currentTool.members.includes(id);
          return <label key={id} className="nx-commerce-print-check"><input type="checkbox" checked={checked}
            disabled={disabled || !checked && currentTool.members.length >= maxPanelMembers} onChange={event => changeTool({ ...currentTool,
              members: event.currentTarget.checked ? [...currentTool.members, id] : currentTool.members.filter(member => member !== id) })} /> {name} · {id}</label>;
        })}
      </div>)}
      {propertySection("Görünüm", <>
        <label className="nx-commerce-print-check"><input type="checkbox" checked={currentTool.border} disabled={disabled}
          onChange={event => changeTool({ ...currentTool, border: event.currentTarget.checked })} /> Panel kenarlığı</label>
        <label className="nx-print-title-label">Panel arka planı <input type="color" aria-label="Panel arka planı" value={currentTool.fill ?? "#ffffff"}
          disabled={disabled} onChange={event => { if (isPrintPanelFill(event.currentTarget.value)) changeTool({ ...currentTool, fill: event.currentTarget.value }); }} /></label>
        {currentTool.fill && <button type="button" className="secondary" disabled={disabled} onClick={() => {
          const next = { ...currentTool }; delete next.fill; changeTool(next);
        }}>Arka planı kaldır</button>}
      </>)}
    </>}
    {currentTool.type === "richText" && propertySection("Veri",
      <PrintRichTextControls key={currentTool.id} runs={currentTool.runs} disabled={disabled}
        onChange={(runs, merge) => changeTool({ ...currentTool, runs }, merge ? currentTool.id + ":rich-text" : undefined)} onEndEdit={onTextEditEnd} />)}
    {currentTool.type === "pageInfo" && propertySection("Veri", <label className="nx-print-title-label">Sayfa bilgisi biçimi
      <select aria-label="Sayfa bilgisi biçimi" value={currentTool.source} disabled={disabled} onChange={event => {
        const source = event.currentTarget.value;
        if (isPrintPageInfoFormat(source)) changeTool({ ...currentTool, source });
      }}>
        {Object.entries(printPageInfoFormats).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
      </select>
    </label>)}
    {currentTool.type === "check" && propertySection("Veri", <label className="nx-print-title-label">Evet/hayır alanı
      <select value={currentTool.source} disabled={disabled} onChange={event => {
        const source = event.currentTarget.value;
        if (source === "project" || source === "hasLines" || source === "delivered") changeTool({ ...currentTool, source });
      }}>
        <option value="project">Proje var</option><option value="hasLines">Sipariş satırı var</option><option value="delivered">Sipariş teslim edildi</option>
      </select>
    </label>)}
    {currentTool.type === "barcode" && propertySection("Veri", <label className="nx-print-title-label">Barkod kaynağı
      <select value={currentTool.source} disabled={disabled} onChange={event => {
        const source = event.currentTarget.value;
        if (source === "documentNo" || source === "firstStockCode") changeTool({ ...currentTool, source });
      }}>
        <option value="documentNo">Belge numarası</option><option value="firstStockCode">İlk satırın stok kodu</option>
      </select>
    </label>)}
    {propertySection("Yerleşim", <>
      {editCoordinates(currentTool.id, currentTool.position, position => changeTool({ ...currentTool, position }),
        position => fitToolRect(currentTool, position, design.paper) ?? currentTool.position,
        barcodeLimits && fittedBarcode ? {
          width: barcodeLimits.minWidth,
          height: (fitToolRect(currentTool, { ...currentTool.position, height: 0 }, design.paper) ?? currentTool.position).height,
        } : undefined)}
      {currentTool.type === "barcode" && barcodeLimits && barcodeValue !== null && <small data-barcode-min-size>
        En az {Math.ceil(barcodeLimits.widthMm)} mm genişlik; bu genişlikte en az {Math.ceil(minToolboxBarcodeHeightMm(barcodeValue,
          Math.max(barcodeLimits.widthMm, currentTool.position.width * barcodeLimits.area.widthMm / 100)))} mm yükseklik.
      </small>}
      {barcodeNeedsRepair && fittedBarcode && <button type="button" className="secondary" disabled={disabled} onClick={() => changeTool(fittedBarcode)}>
        Barkodu asgari ölçüye getir
      </button>}
      {currentTool.type === "barcode" && !fittedBarcode && <small>Barkod bu kâğıda sığmıyor. Kâğıdı genişletin veya kenar boşluklarını azaltın.</small>}
    </>)}
    <button type="button" className="secondary nx-print-delete-field" disabled={disabled} onClick={() => removeTool(currentTool.id)}>
      <Trash2 size={14} aria-hidden="true" /> Bileşeni sil
    </button>
  </section>;
  const fields = multiMode || selectedGroup.length > 0 ? groupFields : currentTool ? toolboxFields : currentTextBox ? textFields : currentShape ?
    <PrintShapeInspector shape={currentShape} disabled={disabled} positionLocked={lockedIds.has(currentShape.id)} coordinates={editCoordinates(currentShape.id, shapeRect(currentShape), position => changeShape(moveShape(currentShape, position)))}
      change={changeShape} behavior={propertySection("Davranış", visibleControl(currentShape.id))} remove={() => removeShape(currentShape.id)} /> : <>
        {fieldHidden && <p role="status">Baskıda gizli</p>}
        {field === "copyStatus" && canPlaceCopyNotice(record) && propertySection("Nüsha bilgisi", <button type="button"
          className="secondary nx-print-delete-field" disabled={disabled} onClick={() => {
            if (!fieldHidden) { removeField("copyStatus"); return; }
            const next = { ...design };
            const remaining = design.hiddenFields?.filter(id => id !== "copyStatus");
            if (remaining?.length) next.hiddenFields = remaining; else delete next.hiddenFields;
            patch(next, "Nüsha bilgisi baskıya geri eklendi.");
          }}>{fieldHidden ? "Nüsha bilgisini geri ekle" : "Nüsha bilgisini kaldır"}</button>)}

        {field && !fieldHidden && field !== "copyStatus" && namedAppearance(field)}
        {field && !fieldHidden && propertySection("Davranış", <>
          {visibleControl(field)}
          {visibility(field)}
          {field === "companyName" && <label className="nx-print-running-header-setting">
            <input type="checkbox" checked={template.showLogo} disabled={disabled || !onTemplateChange}
              onChange={event => onTemplateChange?.({ showLogo: event.currentTarget.checked })} /> Firma unvanını göster
          </label>}
          {field === "notes" && <label className="nx-print-running-header-setting">
            <input type="checkbox" checked={template.showNotes} disabled={disabled || !onTemplateChange}
              onChange={event => onTemplateChange?.({ showNotes: event.currentTarget.checked })} /> Açıklamayı göster
          </label>}
          {field === "subtitle" && <label className="nx-print-running-header-setting">
            <input type="checkbox" checked={design.allowSubtitleParameter === true} disabled={disabled} onChange={event => {
              const next = { ...design };
              if (event.currentTarget.checked) next.allowSubtitleParameter = true; else delete next.allowSubtitleParameter;
              patch(next, "Alt başlık parametresi güncellendi.");
            }} /> Alt başlığı baskıda düzenlemeye izin ver
          </label>}
        </>)}
        {field && !fieldHidden && field !== "copyStatus" && propertySection("Görünüm", <>{appearance(field)}
        {inPage && !isPairedPrintField(field) && <label className="nx-print-field-label-option">
          <input type="checkbox" disabled={disabled} checked={!design.valueOnlyFields?.includes(field)} onChange={event => {
            const next = { ...design };
            const remaining = (design.valueOnlyFields ?? []).filter(id => id !== field);
            if (!event.target.checked) remaining.push(field);
            if (remaining.length) next.valueOnlyFields = remaining; else delete next.valueOnlyFields;
            patch(next, "Alan adı gösterimi güncellendi.");
          }} /> Alan adını yazdır
        </label>}</>)}
        {coordinates && propertySection("Yerleşim", <>{coordinates}{fitSelectedField}</>)}
        {field === "documentTitle" && !builtInTitleHidden && propertySection("Tasarım",
          <div className="nx-print-design-nudges" role="group" aria-label="Varsayılan belge başlığını değiştir">
            <button type="button" className="secondary" disabled={disabled || textBoxes.length >= maxPrintTextBoxes}
              onClick={() => changeBuiltInTitle(true)}>Mevcut başlığı serbest metne dönüştür</button>
            <button type="button" className="secondary nx-print-delete-field" disabled={disabled}
              onClick={() => changeBuiltInTitle(false)}><Trash2 size={14} aria-hidden="true" /> Mevcut başlığı kaldır</button>
          </div>)}
        {!field && <PrintFieldPicker dataOnly fields={printDataFieldIds} selected={null} disabled={disabled}
          headingRef={fieldListHeading}
          sourceWizard={sourceToken && record.kind === "sales-order" ? <PrintSourceWizard key={record.code} token={sourceToken} orderCode={record.code} disabled={disabled} value={design.approvedSources} ruleValue={design.approvedSourceRules} onBind={(value, rules) => {
            const next = { ...design };
            if (value) next.approvedSources = value; else delete next.approvedSources;
            if (rules) next.approvedSourceRules = rules; else delete next.approvedSourceRules;
            patch(next, value ? "Veri kaynakları rapor sonuna bağlandı." : "Veri kaynakları kaldırıldı.");
          }} /> : undefined}
          datasets={{ configured: { vat: !!design.vatDetail, fulfillment: !!design.fulfillmentDetail, reservation: !!design.reservationDetail },
            onChoose: source => chooseOrderDataset(source) }}
          drag={id => isPrintDataField(id) ? dragProps({ kind: "data", id }) : {}}
          onSelect={id => { if (isPrintDataField(id)) addTextBox(undefined, undefined, id); }}
          calculatedFields={[<PrintSharedFormulaControls key="shared-formulas" fields={sharedFormulas} record={record}
            disabled={disabled} canPlace={textBoxes.length < maxPrintTextBoxes} used={sharedFormulaUses}
            onChange={setSharedFormulas} onPlace={id => addTextBox(undefined, undefined, undefined, id)} drag={id => dragProps({ kind: "data", id })} />,
            <button type="button" className="nx-print-data-leaf" key="customFormula"
            disabled={disabled || textBoxes.length >= maxPrintTextBoxes} onClick={() => addTextBox(defaultPrintFormula)}>Özel hesaplanan alan ekle</button>,
            ...Object.entries(printCalculations).map(([id, label]) =>
            <button type="button" className="nx-print-data-leaf" key={id} disabled={disabled || textBoxes.length >= maxPrintTextBoxes}
              onClick={() => { if (isPrintCalculation(id)) addTextBox(id); }}>{label}</button>)]} />}
  </>;
  const sheetBackdrop = useMemo(() => buildCommercePrintHtml(record, { ...template, salesOrderDesign: design }, false, true, false, appendixSources), [record, template, design, appendixSources]);
  const readBackdrop = (iframe: HTMLIFrameElement) => {
    const doc = iframe.contentDocument;
    if (!doc) return;
    const pending = pendingTableCell.current;
    if (pending && selectedTool === pending.id && openTableCell(pending.id, pending.cell, false)) pendingTableCell.current = null;
    else if (activeTableCell?.anchor && currentTool?.type === "table" && currentTool.id === activeTableCell.id) {
      const rangeRects = tableRangeRects(currentTool, activeTableCell.anchor, activeTableCell.cell);
      const rect = readTableCellRect(activeTableCell.id, activeTableCell.cell);
      if (rect) setActiveTableCell({ ...activeTableCell, rect, rangeRects });
    }
    setSectionRail(readPrintSectionRail(doc, paper));
    const main = doc.querySelector("main");
    setCrossBounds(main ? measureCrossBandBounds(main) : {});
    setCompactViewport(measureCompactPrintViewport(doc, paper));
    const pxPerMm = 96 / 25.4;
    const left = area.leftMm * pxPerMm, top = area.topMm * pxPerMm;
    const width = area.widthMm * pxPerMm, height = area.heightMm * pxPerMm;
    const toRect = (box: DOMRect, field?: SalesOrderPageField) => {
      if (!box.width || !box.height || box.top >= top + height || box.bottom <= top) return null;
      // Snap the bounding rectangle outward, so selection chrome never cuts across the last glyph.
      const x = Math.floor((box.left - left) * 100 / width);
      const y = Math.floor((box.top - top) * 100 / height);
      const rect = clampPageRectangle({ x, y, width: Math.ceil((box.right - left) * 100 / width) - x,
        height: Math.ceil((box.bottom - top) * 100 / height) - y }, paper, field);
      // The passive hit box follows the painted text; saved geometry and resize limits stay untouched.
      return field === "documentNo" ? { ...rect, height: Math.max(1, Math.min(100 - rect.y,
        Math.ceil((box.bottom - top) * 100 / height) - rect.y)) } : rect;
    };
    const anchored: Record<string, PrintRectangle> = {};
    const ruleRect = (box: DOMRect, center: number) => {
      const x = Math.round((box.left - left) * 100 / width);
      const ruleWidth = Math.round((box.right - left) * 100 / width) - x;
      const hitHeight = clampOnPaper({ x: 0, y: 0, width: 6, height: 3 }).height;
      const y = Math.round((center - top) * 100 / height - hitHeight / 2);
      return box.left < left - 0.25 || box.right > left + width + 0.25 || y < 0 || y + hitHeight > 100 || ruleWidth < 6 || x + ruleWidth > 100
        ? null : clampOnPaper({ x, y, width: ruleWidth, height: hitHeight });
    };
    for (const marker of doc.querySelectorAll<HTMLElement>(".nx-anchored-print-rule[data-print-shape]")) {
      const rect = marker.getBoundingClientRect();
      const position = ruleRect(rect, rect.top + rect.height / 2);
      if (position && marker.dataset.printShape) anchored[marker.dataset.printShape] = position;
    }
    setAnchoredShapeRects(anchored);
    const positions: Partial<Record<SalesOrderPageField, PrintRectangle>> = {};
    for (const node of doc.querySelectorAll<HTMLElement>("[data-editor-field]")) {
      const key = node.dataset.editorField as SalesOrderPageField;
      if (!Object.hasOwn(salesOrderPageFields, key)) continue;
      const range = doc.createRange();
      range.selectNodeContents(node);
      const box = range.getBoundingClientRect();
      const flowingTotal = isPrintTotalField(key) && !!node.closest("main > .totals");
      const bounds = flowingTotal ? node.getBoundingClientRect() : null;
      const rect = bounds && bounds.width && bounds.height && bounds.top < top + height && bounds.bottom > top
        ? clampPageRectangle({ x: (bounds.left - left) * 100 / width, y: (bounds.top - top) * 100 / height,
          width: bounds.width * 100 / width, height: bounds.height * 100 / height }, paper, key)
        : toRect(box.width ? box : node.getBoundingClientRect(), key);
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
    const editorBand = doc.querySelector("[data-editor-row-band]");
    setBandGeometry(editorBand ? overlayRect(editorBand.getBoundingClientRect()) : null);
    const editorHeader = doc.querySelector("[data-editor-row-header-band]");
    setHeaderGeometry(editorHeader ? overlayRect(editorHeader.getBoundingClientRect()) : null);
    setRowsGeometry(designedTable ? overlayRect(designedTable.getBoundingClientRect()) : null);
    setRowCellBoxes(designedTable ? Array.from(designedTable.querySelectorAll<HTMLElement>("[data-print-cell]")).flatMap((cell, occurrence) => {
      const column = cell.dataset.printCell as SalesOrderColumn;
      const part = cell.dataset.printPart as RowPart;
      const rect = overlayRect(cell.getBoundingClientRect());
      return rect && Object.hasOwn(salesOrderColumns, column) && (part === "header" || part === "body") ? [{ rect, part, column, occurrence }] : [];
    }) : []);

  };
  const changePaper = (paper: SalesOrderDesign["paper"]) => {
    if (design.verticalRows?.enabled && !validVerticalPrint(design.verticalRows, paper)) {
      setStatus("Dikey bantlar bu genişliğe sığmıyor. Dikey bant genişliklerini küçültün."); return;
    }
    if (design.pageBands && !validPageBands(design.pageBands, paper)) {
      setStatus("Sayfa bandı yeni kenar boşluğuna sığmıyor. Bandı küçültün veya boşluğu genişletin."); return;
    }
    if ((design.repeatDocumentNumber || design.continuationHeader) && printPaperMargins(paper).topMm < minRunningHeaderMarginMm) {
      setStatus("Devam sayfası başlığı için üst boşluk en az 7 mm olmalıdır."); return;
    }
    if (design.runningFooter && printPaperMargins(paper).bottomMm < minRunningFooterMarginMm) {
      setStatus("Tekrarlanan altbilgi için alt boşluk en az 7 mm olmalıdır."); return;
    }
    if (design.pageNumbering && printPaperMargins(paper).bottomMm < minPageNumberMarginMm) {
      setStatus("Sayfa numarası için alt kenar boşluğu en az 7 mm olmalıdır."); return;
    }
    const next = { ...design };
    if (paper) next.paper = paper; else delete next.paper;
    if (design.pagePositions) next.pagePositions = Object.fromEntries(Object.entries(design.pagePositions)
      .map(([key, rect]) => [key, clampPageRectangle(rect, paper, key as SalesOrderPageField)]));
    if (design.textBoxes) next.textBoxes = design.textBoxes.map(box => ({ ...box, position: clampPrintLabelRectangle(box.position) }));
    if (design.shapes) next.shapes = design.shapes.map(shape => ({ ...shape, position: clampPageRectangle(shape.position, paper) }));
    if (design.toolbox) {
      const items = design.toolbox.map(item => {
        const position = fitToolRect(item, item.position, paper);
        return position ? { ...item, position } : null;
      });
      if (items.some(item => item === null)) { setStatus("Barkod yeni kâğıt ölçüsüne sığmıyor."); return; }
      next.toolbox = items.filter((item): item is PrintToolboxItem => item !== null);
    }
    patch(next, "Sayfa ayarları güncellendi.");
  };
  const changeSectionHeight = (section: PrintHeightSection, height: number) => {
    const heights = { ...design.sectionHeightsMm };
    if (height) heights[section] = height; else delete heights[section];
    const next = { ...design };
    if (Object.keys(heights).length) next.sectionHeightsMm = heights; else delete next.sectionHeightsMm;
    patch(next, "Bölüm yüksekliği güncellendi.");
  };
  const showSectionHeight = (section: PrintHeightSection, focusEditor = true) => {
    selectField(null); closeDocumentNavigation(); setInspectedSection(section); setInspector("properties");
    if (!focusEditor) return;
    requestAnimationFrame(() => {
      const details = sectionHeightRef.current;
      if (!details) return;
      details.open = true;
      const input = details.querySelector<HTMLInputElement>(`[data-section-height="${section}"]`);
      input?.focus({ preventScroll: true });
      input?.scrollIntoView?.({ block: "nearest" });
    });
  };
  const changePageBands = (bands?: PrintPageBands) => {
    const next = { ...design };
    if (bands) next.pageBands = bands; else delete next.pageBands;
    patch(next, "Sayfa bandı güncellendi.");
  };
  const changePageBandHeight = (kind: PrintPageBandKind, heightMm: number) => {
    const band = design.pageBands?.[kind];
    if (!band || disabled || band.heightMm === heightMm) return;
    const bands = { ...design.pageBands, [kind]: { ...band, heightMm } };
    if (validPageBands(bands, design.paper)) changePageBands(bands);
  };
  const showCanvasBand = (band: PrintCanvasBand | "pageInfo", focusEditor = true) => {
    selectField(null); closeDocumentNavigation(); setInspector("properties"); setPreview(false); setActiveBand(band);
    if (!focusEditor) return;
    if (band !== "vertical") {
      requestAnimationFrame(() => {
        const selector = band === "pageInfo" ? "[data-print-page-info] select"
          : band === "reportHeaderSub" || band === "reportFooterSub" ? "[data-print-report-sub-band-editor] select"
          : band === "reportHeader" || band === "reportFooter" ? "[data-print-report-band-editor] input"
          : band === "pageHeader" || band === "pageFooter" || band === "topMargin" || band === "bottomMargin" ? "[data-print-page-band-editor] input, [data-print-page-band-options] input"
          : band === "vatSub" ? "[data-print-vat-sub-editor] input" : band === "vatDetail" || band === "fulfillmentDetail" || band === "reservationDetail" || band === "templateAppendix" ? "[data-print-subreport] select" : "[data-print-group-properties] select";
        const editor = toolbarRef.current?.closest(".nx-commerce-print")?.querySelector<HTMLElement>(selector);
        editor?.focus({ preventScroll: true });
        editor?.scrollIntoView?.({ block: "nearest" });
      });
      return;
    }
    requestAnimationFrame(() => {
      const panel = toolbarRef.current?.closest(".nx-commerce-print")?.querySelector<HTMLDetailsElement>('[data-print-band-panel="vertical"]');
      if (!panel) return;
      panel.open = true;
      const focus = panel.querySelector<HTMLElement>("input:not([disabled]),select:not([disabled]),button:not([disabled])")
        ?? panel.querySelector("summary");
      focus?.focus({ preventScroll: true });
      focus?.scrollIntoView?.({ block: "nearest" });
    });
  };
  const chooseOrderDataset = (source: PrintOrderDataset) => {
    if (disabled) return;
    if (source === "reservation") {
      if (!design.reservationDetail) patch({ ...design, reservationDetail: defaultReservationDetail() }, "Stok rezervasyonları alt raporu eklendi.");
      showCanvasBand("reservationDetail");
    } else if (source === "fulfillment") {
      if (!design.fulfillmentDetail) patch({ ...design, fulfillmentDetail: defaultFulfillmentDetail() }, "Sevk durumu alt raporu eklendi.");
      showCanvasBand("fulfillmentDetail");
    } else {
      if (!design.vatDetail) patch({ ...design, vatDetail: { title: "KDV dağılımı", newPage: false } }, "KDV alt raporu eklendi.");
      showCanvasBand("vatDetail");
    }
  };
  const toolboxIds = () => Array.from({ length: 12 }, (_, i) => "tool-" + (i + 1)).filter(id => !toolbox.some(item => item.id === id));
  const clipboardImageFits = (item: PrintToolboxItem) => item.type !== "picture" || !item.dataUrl ||
    item.dataUrl.length + toolbox.reduce((sum, other) => sum + (other.type === "picture" ? other.dataUrl?.length ?? 0 : 0), 0) <= toolboxTotalImagesLimit;
  const tableCellAt = (id: string | undefined, x: number, y: number): TableCell | undefined => {
    const frame = backdropRef.current, doc = frame?.contentDocument;
    const table = id && doc?.querySelector<HTMLTableElement>(`[data-toolbox-object="${CSS.escape(id)}"][data-toolbox-type="table"] > table`);
    const outer = frame?.getBoundingClientRect();

    if (table && outer?.width && outer.height && frame!.offsetWidth && frame!.offsetHeight) {
      const localX = (x - outer.left) * frame!.offsetWidth / outer.width;
      const localY = (y - outer.top) * frame!.offsetHeight / outer.height;
      for (const row of Array.from(table.rows)) {
        for (const td of Array.from(row.cells)) {
          const rect = td.getBoundingClientRect();
          if (localX >= rect.left && localX <= rect.right && localY >= rect.top && localY <= rect.bottom) {
            return { row: row.rowIndex, column: td.cellIndex };
          }
        }
      }
    }
  };
  const readTableCellRect = (id: string, cell: TableCell): PrintRectangle | undefined => {
    const frame = backdropRef.current, plane = planeRef.current?.getBoundingClientRect();
    const td = frame?.contentDocument?.querySelector<HTMLTableElement>(
      `[data-toolbox-object="${CSS.escape(id)}"][data-toolbox-type="table"] > table`)?.rows[cell.row]?.cells[cell.column];
    const outer = frame?.getBoundingClientRect();
    if (!frame || !td || !outer?.width || !outer.height || !plane?.width || !plane.height) return;
    const cellBox = td.getBoundingClientRect();
    const scaleX = outer.width / frame.offsetWidth, scaleY = outer.height / frame.offsetHeight;
    if (!Number.isFinite(scaleX) || !Number.isFinite(scaleY)) return;
    return { x: (outer.left + cellBox.left * scaleX - plane.left) * 100 / plane.width,
      y: (outer.top + cellBox.top * scaleY - plane.top) * 100 / plane.height,
      width: cellBox.width * scaleX * 100 / plane.width, height: cellBox.height * scaleY * 100 / plane.height };
  };
  const tableRangeRects = (table: Extract<PrintToolboxItem, { type: "table" }>, anchor: TableCell, cell: TableCell) =>
    printTableCellRange(table, anchor, cell).flatMap(address => readTableCellRect(table.id, address) ?? []);
  const openTableCell = (id: string, cell: TableCell | undefined, editing: boolean, extend = false) => {
    if (!cell || (editing && disabled)) return;
    const rect = readTableCellRect(id, cell);
    if (!rect) return;
    const table = toolbox.find(item => item.id === id && item.type === "table");
    if (extend && table?.type === "table" && activeTableCell?.id === id && !activeTableCell.editing) {
      const anchor = activeTableCell.anchor ?? activeTableCell.cell;
      setActiveTableCell({ id, cell, rect, editing: false, anchor, rangeRects: tableRangeRects(table, anchor, cell) });
    } else {
      selectTool(id);
      tableEditCanceled.current = false;
      setActiveTableCell({ id, cell, rect, editing });
    }
    return true;
  };
  const extendTableSelection = (id: string, dx: number, dy: number) => {
    if ((!dx && !dy) || activeTableCell?.id !== id || activeTableCell.editing) return false;
    const table = toolbox.find(item => item.id === id && item.type === "table");
    if (table?.type !== "table") return false;
    const row = Math.max(0, Math.min(table.cells.length - 1, activeTableCell.cell.row + dy));
    const column = Math.max(0, Math.min(table.cells[row].length - 1, activeTableCell.cell.column + dx));
    openTableCell(id, { row, column }, false, true);
    return true;
  };
  const editTarget = activeTableCell && currentTool?.id === activeTableCell.id && currentTool.type === "table" ? currentTool : null;
  const finishCanvasCellEdit = (value: string) => {
    if (!editTarget || !activeTableCell || !activeTableCell.editing || tableEditCanceled.current) return;
    const { row, column } = activeTableCell.cell;
    const content = value.replace(/[\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/gu, "").slice(0, 60);
    if (editTarget.cells[row]?.[column] !== undefined && editTarget.cells[row][column] !== content) {
      const cells = editTarget.cells.map((items, r) => r !== row ? items : items.map((item, c) => c === column ? content : item));
      setTableCells(editTarget, cells, editTarget.bindings?.map((values, r) =>
        values.map((value, c) => r === row && c === column ? "" : value)));
    }
    setActiveTableCell({ ...activeTableCell, editing: false });
  };
  const openCanvasMenu = (target: EventTarget | null, x: number, y: number, fallback: HTMLElement) => {
    const element = target instanceof Element ? target : null;
    const component = element?.closest<HTMLElement>("[data-explorer-component]");
    const id = component?.dataset.explorerComponent;
    const bounds = planeRef.current?.getBoundingClientRect();
    const at = bounds?.width && bounds.height ? { x: (x - bounds.left) * 100 / bounds.width, y: (y - bounds.top) * 100 / bounds.height } : undefined;
    canvasMenuTrigger.current = element?.closest<HTMLButtonElement>("button:not(:disabled)")
      ?? fallback.querySelector<HTMLElement>(".nx-print-paper-scroll");
    const cell = tableCellAt(id, x, y);
    const band = !id ? element?.closest<HTMLElement>("li[data-print-section]")?.dataset.printSection : undefined;
    setCanvasMenu({ id, band, at, cell, x, y });
  };
  const canvasTarget = canvasMenu?.id;
  const contextField = salesOrderPageFieldIds.find(id => id === canvasTarget);
  const contextBox = textBoxes.find(item => item.id === canvasTarget);
  const contextShape = shapes.find(item => item.id === canvasTarget);
  const contextTool = toolbox.find(item => item.id === canvasTarget);
  const tableContext = contextTool?.type === "table" ? contextTool : null;
  const contextOrder = canvasTarget && !lockedIds.has(canvasTarget) ? readPrintLayers(design) : [];
  const contextLayerActions = canvasTarget && contextOrder.length > 1 && contextOrder.includes(canvasTarget)
    ? ([
      ["En öne getir", ArrowUpToLine, movePrintLayers(contextOrder, [canvasTarget], "front")],
      ["En arkaya gönder", ArrowDownToLine, movePrintLayers(contextOrder, [canvasTarget], "back")],
    ] as const) : [];
  const tableCell = canvasMenu?.cell ?? { row: 0, column: 0 };
  const tableInserts = [
    ["rowAbove", "Üstüne satır ekle", ArrowUpToLine], ["rowBelow", "Altına satır ekle", ArrowDownToLine],
    ["columnLeft", "Soluna sütun ekle", ArrowLeftToLine], ["columnRight", "Sağına sütun ekle", ArrowRightToLine],
    ["cell", "Hücre ekle", Grid2X2],
  ] as const;
  const tableMove = (where: PrintTableReorder) => {
    if (!tableContext || disabled || lockedIds.has(tableContext.id)) return;
    const move = reorderPrintTablePart(tableContext, tableCell, where);
    if (!move) return;
    selectTool(tableContext.id);
    pendingTableCell.current = { id: tableContext.id, cell: move.cell };
    patch({ ...design, toolbox: toolbox.map(item => item.id === tableContext.id ? move.table : item) }, "Tablo sırası güncellendi.");
    requestAnimationFrame(focusDesignerCanvas);
  };
  const tableMoves = [
    ["cellLeft", "Hücreyi sola taşı", ArrowLeftToLine], ["cellRight", "Hücreyi sağa taşı", ArrowRightToLine],
    ["rowUp", "Satırı yukarı taşı", ArrowUpToLine], ["rowDown", "Satırı aşağı taşı", ArrowDownToLine],
  ] as const;
  const tableInsert = (where: PrintTableInsert) => {
    if (!tableContext || disabled) return;
    const next = insertPrintTablePart(tableContext, tableCell.row, tableCell.column, where);
    if (!next) return;
    changeTool(next);
    selectTool(tableContext.id);
  };
  const tableDelete = (axis: "row" | "column") => {
    if (!tableContext || disabled) return;
    const next = deletePrintTablePart(tableContext, axis, axis === "row" ? tableCell.row : tableCell.column);
    if (!next) return;
    changeTool(next);
    selectTool(tableContext.id);
  };
  const contextCanCopy = !disabled && !!(contextBox || contextShape || contextTool);
  const contextCanDelete = !disabled && !!canvasTarget && !lockedIds.has(canvasTarget)
    && !!(contextBox || contextShape || contextTool || (contextField && isRemovablePrintField(contextField)));
  const contextCanPaste = !disabled && (componentClipboard?.type === "shape" ? !!shapeIds().length :
    componentClipboard?.type === "tool" ? !!toolboxIds().length && clipboardImageFits(componentClipboard.item) :
    !!textClipboard && textBoxes.length < maxPrintTextBoxes);
  const contextCopy = () => {
    if (!contextCanCopy) return;
    if (contextBox) {
      const copied = copyPrintTextBox(design, contextBox.id);
      if (!copied) return;
      setTextClipboard(copied); setComponentClipboard(null);
    } else if (contextShape) {
      const item = { ...contextShape, position: shapeRect(contextShape) };
      delete item.totalAnchor;
      setComponentClipboard({ type: "shape", item }); setTextClipboard(null);
    } else if (contextTool) {
      setComponentClipboard({ type: "tool", item: contextTool.type === "panel" ? { ...contextTool, members: [] } : contextTool }); setTextClipboard(null);
    }
    setStatus("Bileşen tasarımcı içinde kopyalandı.");
  };
  const contextDelete = () => {
    if (!contextCanDelete) return;
    if (contextBox) removeTextBox(contextBox.id);
    else if (contextShape) removeShape(contextShape.id);
    else if (contextTool) removeTool(contextTool.id);
    else if (contextField) removeField(contextField);
  };
  const contextPaste = () => {
    if (!contextCanPaste) return;
    if (componentClipboard) {
      const original = componentClipboard.item.position, at = canvasMenu?.at ?? { x: original.x + 3, y: original.y + 3 };
      const position = clampOnPaper({ ...original, ...at });
      if (componentClipboard.type === "shape") {
        const id = shapeIds()[0];
        if (!id) return;
        patch({ ...design, shapes: [...shapes, { ...componentClipboard.item, id, position }] }, "Şekil yapıştırıldı.");
        selectShape(id);
      } else {
        const id = toolboxIds()[0];
        if (!id) return;
        const placed = fitTool({ ...componentClipboard.item, id, position });
        if (!placed) { setStatus("Barkod seçili kâğıda sığmıyor."); return; }
        patch({ ...design, toolbox: [...toolbox, placed] }, "Bileşen yapıştırıldı.");
        selectTool(id);
      }
    } else placeTextCopy(textClipboard, "Serbest metin yapıştırıldı.");
  };
  const writeReportBand = (kind: PrintReportBandKind, band?: PrintReportBand) => {
    if (disabled) return;
    const reportBands = { ...design.reportBands };
    if (band) reportBands[kind] = band; else delete reportBands[kind];
    const next = { ...design };
    if (Object.keys(reportBands).length) {
      if (!validReportBands(reportBands)) return;
      next.reportBands = reportBands;
    } else delete next.reportBands;
    patch(next, printReportBandLabels[kind] + (band ? " güncellendi." : " kaldırıldı."));
  };
  const openReportSubBand = (kind: PrintReportBandKind) => {
    const parent = design.reportBands?.[kind];
    if (!parent || disabled) return;
    if (!parent.subBand) writeReportBand(kind, { ...parent, subBand: defaultReportSubBand() });
    showCanvasBand(printReportSubBandCanvas[kind]);
  };
  const writeReportSubBand = (kind: PrintReportBandKind, subBand?: PrintReportSubBand) => {
    const parent = design.reportBands?.[kind];
    if (!parent) return;
    const next = { ...parent };
    if (subBand) next.subBand = subBand; else delete next.subBand;
    writeReportBand(kind, next);
    if (!subBand) showCanvasBand(printReportBandCanvas[kind]);
  };
  const addReportBand = (kind: PrintReportBandKind) => {
    if (!design.reportBands?.[kind]) writeReportBand(kind, { heightMm: 8, cells: { left: { source: "text", text: printReportBandLabels[kind] } } });
    showCanvasBand(printReportBandCanvas[kind]);
  };
  const addPageBand = (kind: PrintPageBandKind) => {
    const id = printPageBandCanvas[kind];
    if (design.pageBands?.[kind]) { showCanvasBand(id); return; }
    if (maxAvailablePageBandMm(kind, design.paper, design.pageBands) < minPageBandMm) return;
    changePageBands({ ...design.pageBands, [kind]: { heightMm: minPageBandMm, cells: kind === "header"
      ? { left: { source: "documentNo" } } : { left: { source: "text", text: printPageBandLabels[kind] } } } });
    showCanvasBand(id);
  };
  const showGroupFooter = () => {
    if (!design.rowGrouping || disabled) return;
    if (design.groupFooterHidden) {
      const next = { ...design };
      delete next.groupFooterHidden;
      patch(next, "Grup Altı bandı eklendi.");
    }
    showCanvasBand("groupFooter");
  };
  const openVatSubBand = () => {
    const vat = design.vatDetail;
    if (vat && !vat.subBand) patch({ ...design, vatDetail: { ...vat,
      subBand: { text: "KDV açıklaması", when: "always", newPage: false } } }, "Alt bant eklendi.");
    showCanvasBand("vatSub");
  };
  const verticalBandCandidate = { ...defaultVerticalPrint, ...design.verticalRows, enabled: true };
  const openVerticalBand = () => {
    if (!design.verticalRows?.enabled) {
      if (!validVerticalPrint(verticalBandCandidate, design.paper)) return;
      patch({ ...design, verticalRows: verticalBandCandidate }, "Dikey bantlar eklendi.");
    }
    showCanvasBand("vertical");
  };
  const contextProperties = () => {
    closeDocumentNavigation();
    if (contextTool) selectTool(contextTool.id);
    else if (contextShape) selectShape(contextShape.id);
    else if (contextBox) selectTextBox(contextBox.id);
    else if (contextField) selectField(contextField);
    else {
      const band = canvasMenu?.band;
      if (band && isPrintHeightSection(band)) showSectionHeight(band);
      else if (band === "groupHeader" || band === "groupFooter" || band === "pageHeader" || band === "pageFooter" || band === "topMargin" || band === "bottomMargin" || band === "reportHeader" || band === "reportFooter" || band === "reportHeaderSub" || band === "reportFooterSub" ||
        band === "vatDetail" || band === "vatSub" || band === "fulfillmentDetail" || band === "reservationDetail" || band === "templateAppendix" || band === "vertical") showCanvasBand(band);
      else if (band === "freeHeader" || band === "freeRows" || band === "tableRows" || band === "defaultRows")
        selectRowsTarget(band === "freeHeader" || band === "freeRows" ? { kind:"freeBand" } : { kind:"section" });
      else { selectField(null); setInspector("properties"); }
    }
  };
  const renderContextAction = (label: string, Icon: LucideIcon, action: () => void, unavailable = false) => (
    <button type="button" role="menuitem" disabled={unavailable} onClick={() => { action(); closeCanvasMenu(); }}>
      <Icon size={14} aria-hidden="true" /><span>{label}</span>
    </button>
  );
  const menuContents = canvasMenu && <div className="nx-print-canvas-menu" role="menu" aria-label="Tasarım işlemleri"
    ref={canvasMenuRef} data-print-canvas-menu onKeyDown={event => {
      if (event.key === "Escape" || event.key === "Tab") {
        if (event.key === "Escape") { event.preventDefault(); event.stopPropagation(); }
        closeCanvasMenu(true); return;
      }
      if (!["ArrowDown", "ArrowUp", "Home", "End"].includes(event.key)) return;
      event.preventDefault();
      const items = [...event.currentTarget.querySelectorAll<HTMLButtonElement>("button:not(:disabled)")];
      const index = items.indexOf(event.currentTarget.ownerDocument.activeElement as HTMLButtonElement);
      if (!items.length) return;
      const next = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 :
        (index + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
      focusPrintCanvasMenuItem(items[next], event.currentTarget);
    }}>
    {(contextCanCopy || contextCanPaste || contextCanDelete) && <>
      {contextCanCopy && contextCanDelete && renderContextAction("Kes", Scissors, () => { contextCopy(); contextDelete(); })}
      {contextCanCopy && renderContextAction("Kopyala", Copy, contextCopy)}
      {contextCanPaste && renderContextAction("Yapıştır", ClipboardPaste, contextPaste)}
      {contextCanDelete && renderContextAction("Sil", Trash2, contextDelete)}
      <hr role="separator" />
    </>}
    {!disabled && (canUndo || canRedo) && <>
      {canUndo && renderContextAction("Geri Al", Undo2, () => { applyHistory("undo"); })}
      {canRedo && renderContextAction("Yinele", Redo2, () => { applyHistory("redo"); })}
      <hr role="separator" />
    </>}
    {renderContextAction("Özellikler", Settings2, contextProperties)}
    {!!contextLayerActions.length && <>
      <hr role="separator" />
      <div className="nx-print-context-group-title" role="presentation">Katman sırası</div>
      {contextLayerActions.map(([label, Icon, order]) => <div key={label} role="presentation">
        {renderContextAction(label, Icon, () => patch({ ...design, layerOrder: order }, label + " uygulandı."),
          disabled || samePrintLayers(contextOrder, order))}
      </div>)}
    </>}
    {tableContext ? <>
      <hr role="separator" />
      <div className="nx-print-context-group-title" role="presentation">Tablo hücresi</div>
      {renderContextAction("Hücreyi düzenle", Type, () => openTableCell(tableContext.id, tableCell, true), disabled)}
      {tableCellCommands.map(({ id, label, icon }) => <div key={id} role="presentation">
        {renderContextAction(label, icon, () => editTableCellStructure(tableContext, tableCell, id),
          disabled || lockedIds.has(tableContext.id) || !changePrintTableCell(tableContext, tableCell.row, tableCell.column, id))}
      </div>)}
      <div className="nx-print-context-group-title" role="presentation">Sırala</div>
      {tableMoves.map(([where, label, Icon]) => <div key={where} role="presentation">
        {renderContextAction(label, Icon, () => tableMove(where), disabled || lockedIds.has(tableContext.id)
          || !reorderPrintTablePart(tableContext, tableCell, where))}
      </div>)}
      {renderContextAction("Satırı sil", Trash2, () => tableDelete("row"), disabled || !deletePrintTablePart(tableContext, "row", tableCell.row))}
      {renderContextAction("Sütunu sil", Trash2, () => tableDelete("column"), disabled || !deletePrintTablePart(tableContext, "column", tableCell.column))}
      <div className="nx-print-context-group-title" role="presentation">Tabloya ekle</div>
      {tableInserts.map(([where, label, Icon]) => <div key={where} role="presentation">
        {renderContextAction(label, Icon, () => tableInsert(where), disabled ||
          !insertPrintTablePart(tableContext, tableCell.row, tableCell.column, where))}
      </div>)}
    </> : !canvasTarget && <>
    <hr role="separator" />
    <div className="nx-print-context-group-title" role="presentation">Bantlar</div>
    {renderContextAction(design.rowGrouping ? "Grup Başlığı özellikleri" : "Grup Başlığı bandı ekle", Plus, () => showCanvasBand("groupHeader"), disabled)}
    {renderContextAction(design.rowGrouping && !design.groupFooterHidden ? "Grup Altı özellikleri" : "Grup Altı bandı ekle", Plus, showGroupFooter, disabled || !design.rowGrouping)}
    {printReportBandKinds.map(kind => <div key={printReportBandCanvas[kind]} role="presentation">
      {renderContextAction(printReportBandLabels[kind] + (design.reportBands?.[kind] ? " ayarları" : " bandı ekle"), Plus, () => addReportBand(kind), disabled)}
    </div>)}
    {printReportBandKinds.filter(kind => design.reportBands?.[kind]).map(kind => <div key={printReportSubBandCanvas[kind]} role="presentation">
      {renderContextAction(printReportBandLabels[kind] + (design.reportBands?.[kind]?.subBand ? " alt bant ayarları" : " için alt bant ekle"), Plus,
        () => openReportSubBand(kind), disabled)}
    </div>)}
    {printPageBandKinds.map(kind => <div key={kind} role="presentation">
      {renderContextAction(printPageBandLabels[kind] + (design.pageBands?.[kind] ? " ayarları" : " bandı ekle"), Plus, () => addPageBand(kind),
        disabled || maxAvailablePageBandMm(kind, design.paper, design.pageBands) < minPageBandMm)}
    </div>)}
    {renderContextAction(design.vatDetail?.subBand ? "Alt bant ayarları" : "Alt bant ekle", Plus, openVatSubBand, disabled || !design.vatDetail)}
    {renderContextAction(design.verticalRows?.enabled ? "Dikey bant ayarları" : "Dikey bant ekle", Plus, openVerticalBand,
      disabled || !validVerticalPrint(verticalBandCandidate, design.paper))}
    </>}
  </div>;
  const ranks = printLayerRanks(design);
  const dataDrop = dropProps("data", "full-page", (item, event) => {
    if (item.kind !== "data") return;
    const formulaId = isSharedPrintFormulaId(item.id) && sharedFormula(item.id) ? item.id : undefined;
    const binding = isPrintDataField(item.id) ? item.id : undefined;
    if (!binding && !formulaId) return;
    const id = (event.target as Element).closest<HTMLElement>("[data-explorer-component]")?.dataset.explorerComponent;
    const label = textBoxes.find(box => box.id === id);
    if (label) {
      if (lockedIds.has(label.id)) return;
      const next = { ...label };
      delete next.calculation; delete next.formula; delete next.binding; delete next.formulaId;
      if (formulaId) next.formulaId = formulaId;
      else if (binding) next.binding = binding;
      patchTextBox(next); selectTextBox(label.id); return;
    }
    const table = toolbox.find(tool => tool.id === id);
    if (table?.type === "table") {
      const cell = tableCellAt(table.id, event.clientX, event.clientY);
      if (!cell || lockedIds.has(table.id) || !binding) return;
      setTableCellBinding(table, cell.row, cell.column, binding); selectTool(table.id); return;
    }
    if (id) return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (bounds.width && bounds.height) addTextBox(undefined,
      { x: (event.clientX - bounds.left) * 100 / bounds.width, y: (event.clientY - bounds.top) * 100 / bounds.height }, binding, formulaId);
  });
  const crossSpace = { left: area.leftMm, right: paper.widthMm - margins.rightMm,
    top: area.topMm, bottom: paper.heightMm - margins.bottomMm };
  function writeContentsPage(value?: PrintContentsPage) {
    if (disabled || (value && !validPrintContentsPage(value))) return;
    const next = { ...design };
    if (value) next.contentsPage = value; else delete next.contentsPage;
    patch(next, value ? "İçindekiler ilk sayfaya eklendi." : "İçindekiler kaldırıldı.");
  }
  function openContentsPage() {
    if (!design.contentsPage) {
      if (disabled) return;
      writeContentsPage(defaultPrintContentsPage());
    }
    selectField(null); closeDocumentNavigation(); setPreview(false); setInspector("properties"); setContentsSelected(true);
  }
  function openCrossBand(id: string) {
    selectField(null); closeDocumentNavigation(); setPreview(false); setInspector("properties"); setCrossSelection(id);
  }
  function writeCrossBands(items: CrossBand[], note: string) {
    if (disabled || (items.length && !validCrossBands(items))) return;
    const next = { ...design };
    if (items.length) next.crossBands = items; else delete next.crossBands;
    patch(next, note);
  }
  function addCrossBand(kind: CrossBand["kind"], at?: { x: number; y: number }) {
    if (disabled || crossBands.length >= 8) return;
    const available = crossBandAnchors.filter(band => crossBounds[band]);
    if (available.length < 2 || area.widthMm < 3) {
      setStatus("Bantlar arası bileşen için görünür en az iki farklı bant gerekir."); return;
    }
    const hovered = at ? available.slice(0, -1).find(band => {
      const b = crossBounds[band]!;
      return at.y >= b.top && at.y <= b.bottom;
    }) : undefined;
    const startBand = hovered ?? available[0]!;
    const endBand = available.at(-1)!;
    const xMm = Math.max(1, Math.min(Math.floor((area.widthMm - (kind === "box" ? 2 : .3)) * 10) / 10, Math.round((at?.x ?? 2) * 10) / 10));
    const widthMm = kind === "box" ? Math.min(55, Math.floor((area.widthMm - xMm) * 10) / 10) : 0;
    const item: CrossBand = { id: "cross-" + crypto.randomUUID().replaceAll("-", "").slice(0, 16),
      kind, startBand, endBand, startOffsetMm: 0, endOffsetMm: 0, xMm, widthMm, stroke: "#0a192f", strokePt: 1 };
    writeCrossBands([...crossBands, item], crossBandName(kind) + " eklendi.");
    openCrossBand(item.id);
  }
  function openPrintPageBreak(section: PrintPageBreakSection | "new") {
    selectField(null); closeDocumentNavigation(); setPreview(false); setInspector("properties"); setBreakEditor(section);
    requestAnimationFrame(() => breakSettingsRef.current?.querySelector<HTMLSelectElement>("select")?.focus({ preventScroll: true }));
  }
  const writePageBreak = (remove?: PrintPageBreakSection, add?: PrintPageBreakSection) => {
    const sections = updatePrintPageBreaks(design.pageBreaks, remove, add);
    const next = { ...design };
    if (sections.length) next.pageBreaks = sections; else delete next.pageBreaks;
    patch(next, add ? printPageBreakLabels[add] + " yeni sayfadan başlayacak." : "Sayfa sonu kaldırıldı.");
  };
  const componentDrop = dropProps("tool", "full-page", (item, event) => {
    if (item.kind !== "tool") return;
    const bounds = event.currentTarget.getBoundingClientRect();
    if (!bounds.width || !bounds.height) return;
    const at = { x: (event.clientX - bounds.left) * 100 / bounds.width, y: (event.clientY - bounds.top) * 100 / bounds.height };
    if (item.id === "crossLine" || item.id === "crossBox") {
      addCrossBand(item.id === "crossLine" ? "line" : "box", { x: at.x * area.widthMm / 100, y: area.topMm + at.y * area.heightMm / 100 });
      return;
    }
    if (item.id === "pageBreak") {
      const sheet = sheetRef.current?.getBoundingClientRect();
      const top = sheet?.height ? (event.clientY - sheet.top) * 100 / sheet.height : -1;
      const result = [...breakTargets].reverse().find(region => top >= region.top - .2 && top <= region.bottom);
      if (result) { writePageBreak(undefined, result.section); openPrintPageBreak(result.section); }
      else { openPrintPageBreak("new"); setStatus("Bir sayfa sonu bölümü seçin."); }
      return;
    }
    const position = gridStep === null || event.altKey ? at : snapPrintGridPosition({ ...at, width: 6, height: 3 }, gridStep, area);
    addToolboxPick(item.id, position);
  });
  const pageCanvas = <div className="nx-print-paper nx-print-whole-sheet" ref={sheetRef}
    onPointerDown={beginSelectionDrag} onPointerMove={updateSelectionDrag} onPointerUp={finishSelectionDrag}
    onPointerCancel={cancelSelectionDrag} onLostPointerCapture={cancelSelectionDrag}
    onClickCapture={event => {
      if (!suppressCanvasClick.current) return;
      suppressCanvasClick.current = false;
      event.stopPropagation();
    }}
    style={{ aspectRatio: paper.widthMm / paper.heightMm }}>
    {!preview && rulerMargin && <PrintMarginCanvasGuide paper={paper} pending={rulerMargin} />}
    <iframe ref={backdropRef} title="Serbest yerleşim belge zemini" tabIndex={-1} inert sandbox="allow-same-origin"
      style={{ width: paper.widthMm + "mm", height: paper.heightMm + "mm",
        transform: "scale(" + (sheetWidth / (paper.widthMm * 96 / 25.4)) + ")" }}
      srcDoc={sheetBackdrop} onLoad={event => readBackdrop(event.currentTarget)} />
    {!preview && crossBands.length > 0 && <svg className="nx-print-cross-art" viewBox={`0 0 ${paper.widthMm} ${paper.heightMm}`}>
      {crossBands.map(item => {
        const f = crossBandFragments(item, [crossBounds], crossSpace)[0];
        if (!f) return null;
        const path = item.kind === "box" ? `M ${f.left} ${f.top} h ${f.width} v ${f.height} h ${-f.width} Z`
          : `M ${f.left} ${f.top} v ${f.height}`;
        const selected = crossSelection === item.id;
        return <g key={item.id} data-cross-band-canvas={item.id}>
          {selected && <path d={path} fill="none" stroke="#2369bb" strokeWidth={1.2} strokeDasharray="1.4 .8" opacity={.7} />}
          <path d={path} fill="none" stroke={item.stroke} strokeWidth={item.strokePt * 25.4 / 72} />
          <path d={path} fill="none" stroke="transparent" strokeWidth={3} className="nx-print-cross-hit"
            role="button" tabIndex={0} aria-label={crossBandName(item.kind) + " düzenle"} aria-pressed={selected}
            onPointerDown={event => event.stopPropagation()} onClick={() => openCrossBand(item.id)}
            onKeyDown={event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); openCrossBand(item.id); } }} />
        </g>;
      })}
    </svg>}
    {!preview && <PrintSectionGuides paper={paper} regions={sectionRail} />}
    {!preview && breakTargets.filter(region => design.pageBreaks?.includes(region.section)).map(region =>
      <div key={region.section} className="nx-print-page-break-marker" data-page-break-marker={region.section} style={{ top: region.top + "%" }}>
        <button type="button" disabled={disabled} aria-label={printPageBreakLabels[region.section] + " sayfa sonunu düzenle"}
          title={printPageBreakLabels[region.section] + " yeni sayfada başlar"} onPointerDown={event => event.stopPropagation()}
          onClick={() => openPrintPageBreak(region.section)}><Scissors size={13} aria-hidden="true" /></button>
      </div>)}
    <div className="nx-print-free-plane nx-print-full-plane" data-custom-layer-order={!!design.layerOrder || undefined} ref={planeRef} aria-label="Tam sayfa serbest yerleşim"
      style={{ inset: [margins.topMm / paper.heightMm, margins.rightMm / paper.widthMm,
        margins.bottomMm / paper.heightMm, margins.leftMm / paper.widthMm].map(side => (side * 100) + "%").join(" ") }}
      data-drop-active={target === "full-page" || undefined}
      onDragOver={event => dragged.current?.kind === "tool" ? componentDrop.onDragOver(event) : dataDrop.onDragOver(event)}
      onDrop={event => dragged.current?.kind === "tool" ? componentDrop.onDrop(event) : dataDrop.onDrop(event)}>
      {!preview && gridStep !== null && <PrintGrid step={gridStep} area={area} />}
      {!preview && gridStep === null && freeBand && bandGeometry && <span className="nx-print-free-row-draft-grid" aria-hidden="true"
        style={printRectangleStyle({ x: bandGeometry.x, y: headerGeometry?.y ?? bandGeometry.y, width: bandGeometry.width,
          height: bandGeometry.y - (headerGeometry?.y ?? bandGeometry.y) + freeBand.heightMm * 100 / area.heightMm })}>
        <PrintGrid step={5} area={{ widthMm: area.widthMm * bandGeometry.width / 100,
          heightMm: freeBand.heightMm + (bandGeometry.y - (headerGeometry?.y ?? bandGeometry.y)) * area.heightMm / 100 }} />
      </span>}
      {!preview && snapping && <>
        {snapGuides.x !== undefined && <span className="nx-print-snap-guide is-vertical" style={{ left: snapGuides.x + "%" }} aria-hidden="true" />}
        {snapGuides.y !== undefined && <span className="nx-print-snap-guide is-horizontal" style={{ top: snapGuides.y + "%" }} aria-hidden="true" />}
      </>}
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
      {freeBand && headerGeometry && design.rowsLayout && freeRowFieldIds.flatMap(id => {
        const f = (bandGhost?.id === id && bandGhost.header && bandGhost.field) || freeRowHeaderField(bandGroupGhost ?? freeBand, id, design.rowsLayout!.headerMm);
        if (!f) return [];
        const rect = freeRowCanvasRect(headerGeometry, f);
        const selected = rowSelected && (rowMulti.length ? rowMulti.includes(rowKey(id, true)) : rowsTarget.kind === "freeHeader" && rowsTarget.id === id);
        return [<button type="button" key={"head-" + id} className="nx-print-row-cell-target nx-print-free-row-field-target nx-print-free-header-target" aria-pressed={selected}
          aria-label={freeRowFieldLabel(id) + " sütun başlığı"} title={freeRowFieldLabel(id) + " sütun başlığı"} disabled={disabled}
          style={printRectangleStyle(rect)} {...bandGesture(id, false, true)} onClick={event => clickRowField(id, true, event.ctrlKey || event.metaKey)} />,
          ...(selected && (rowMulti.length < 2 || rowMulti.at(-1) === rowKey(id, true)) ? freeRowResizeHandles(id, rect, true) : [])];
      })}
      {freeBand && bandGeometry && freeRowBandRect && <>
        <button type="button" className="nx-print-free-row-band-target" data-print-row-marquee-surface aria-label="Serbest Satır Bölümü" disabled={disabled}
          aria-pressed={rowSelected && (rowsTarget.kind === "freeBand" || rowsTarget.kind === "freeField")}
          style={printRectangleStyle(freeRowBandRect)}
          onClick={() => selectRowsTarget({ kind: "freeBand" })} />
        {freeRowFieldIds.flatMap(id => {
          const f = (bandGhost?.id === id && !bandGhost.header && bandGhost.field) || (bandGroupGhost ?? freeBand).fields[id];
          if (!f) return [];
          const rect = freeRowCanvasRect(bandGeometry, f);
          const selected = rowSelected && (rowMulti.length ? rowMulti.includes(rowKey(id, false)) : rowsTarget.kind === "freeField" && rowsTarget.id === id);
          return [<button type="button" key={id} className="nx-print-row-cell-target nx-print-free-row-field-target" aria-pressed={selected}
            aria-label={freeRowFieldLabel(id) + " satır alanı"} title={freeRowFieldLabel(id)} disabled={disabled}
            style={printRectangleStyle(rect)} {...bandGesture(id, false)} onClick={event => clickRowField(id, false, event.ctrlKey || event.metaKey)} />,
            ...(selected && (rowMulti.length < 2 || rowMulti.at(-1) === rowKey(id, false)) ? freeRowResizeHandles(id, rect, false) : [])];
        })}
      </>}
      {design.rowsLayout && !freeBand && rowsGeometry && <>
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
      {shapes.filter(shape => !shape.totalAnchor || anchoredShapeRects[shape.id]).map(shape => <PrintPositionedField key={shape.id} id="documentTitle" shapeId={shape.id} shapeLabel={printShapeLabels[shape.kind]}
        rect={shapeRect(shape)} positionLocked={lockedIds.has(shape.id)} groupGesture={groupGestureFor(shape.id)} groupWidth={groupWidthFor(shape.id)} layerRank={ranks.get(shape.id)} value="" selected={selectedShape === shape.id || selectedGroup.includes(shape.id)}
        multiMode={multiMode || selectedGroup.length >= 2} onToggleSelect={() => toggleGroupItem(shape.id)} showLabel={false} canvasOverlay disabled={disabled}
        clamp={clampOnPaper} snapMove={snapFor(shape.id)} onMoveEnd={clearSnapGuides} onSelect={() => selectShape(shape.id)} onDelete={() => removeShape(shape.id)}
        onChange={position => changeShape(moveShape(shape, position))} />)}
      {pageFields.map(id => {
        if (isRemovablePrintField(id) && design.hiddenFields?.includes(id)) return null;
        const saved = design.pagePositions?.[id];
        const rect = fieldRectangle(id);
        if (!rect) return null;
        return <PrintPositionedField key={id} id={id} rect={rect} gestureRect={legacyCombinedPagePosition(id)} positionLocked={lockedIds.has(id)} groupGesture={groupGestureFor(id)} groupWidth={groupWidthFor(id)} layerRank={id === "copyStatus" && design.layerOrder ? 100 : ranks.get(id)} value={salesOrderDesignFieldText(id, salesOrderPageFieldValue(record, id, template))}
          selected={field === id || selectedGroup.includes(id)} multiMode={multiMode || selectedGroup.length >= 2} onToggleSelect={() => toggleGroupItem(id)} showLabel={!!saved && id !== "copyStatus" && id !== "documentTitle" && !isPairedPrintField(id) && !design.valueOnlyFields?.includes(id)} canvasOverlay fromBackdrop={!saved} disabled={disabled} clamp={rect => clampPageField(id, rect)}
          onSelect={() => {
            selectField(id);
            requestAnimationFrame(() => { if (fieldInspectorRef.current) fieldInspectorRef.current.scrollTop = 0; });
          }}
          snapMove={snapFor(id)} onMoveEnd={clearSnapGuides} onChange={(next, op) => placeOnPage(id, next, undefined, op === "resize")} />;
      })}
      {toolbox.map(item => <PrintPositionedField key={item.id} id="documentTitle" shapeId={item.id} shapeLabel={printToolboxLabels[item.type]}
        rect={item.position} layerRank={ranks.get(item.id)} positionLocked={lockedIds.has(item.id)} value=""
        selected={selectedTool === item.id || selectedGroup.includes(item.id)} showLabel={false}
        multiMode={multiMode || selectedGroup.length >= 2} onToggleSelect={() => toggleGroupItem(item.id)} groupGesture={groupGestureFor(item.id)} groupWidth={groupWidthFor(item.id)} canvasOverlay disabled={disabled}
        clamp={position => fitToolRect(item, position, design.paper) ?? item.position} snapMove={snapFor(item.id)} onMoveEnd={clearSnapGuides} onSelect={() => selectTool(item.id)}
        onClickAt={item.type === "table" ? (x, y, extend) => openTableCell(item.id, tableCellAt(item.id, x, y), false, extend) : undefined}
        onExtendSelection={item.type === "table" ? (dx, dy) => extendTableSelection(item.id, dx, dy) : undefined}
        onEditAt={item.type === "table" ? (x, y) => openTableCell(item.id, tableCellAt(item.id, x, y), true) : undefined}
        onDelete={() => removeTool(item.id)} onChange={(position, op) => { setActiveTableCell(null); changeTool({ ...item, position }, undefined, op === "move"); }}>
        {item.type === "table" && selectedTool === item.id && !disabled && !lockedIds.has(item.id) && !activeTableCell?.editing &&
          <PrintToolboxTableBoundaries table={item} frame={backdropRef}
            onChange={next => { setActiveTableCell(null); changeTool(next); }} />}
      </PrintPositionedField>)}
      {editTarget && activeTableCell && (activeTableCell.editing
        ? <input type="text" autoFocus maxLength={60} className="nx-print-table-cell-editor"
          aria-label={`Tablo hücresini düzenle: ${activeTableCell.cell.row + 1}, ${activeTableCell.cell.column + 1}`}
          style={printRectangleStyle(activeTableCell.rect)}
          defaultValue={editTarget.cells[activeTableCell.cell.row]?.[activeTableCell.cell.column] ?? ""}
          onPointerDown={event => event.stopPropagation()} onClick={event => event.stopPropagation()}
          onBlur={event => finishCanvasCellEdit(event.currentTarget.value)}
          onKeyDown={event => {
            if (event.key === "Escape") {
              event.stopPropagation(); event.preventDefault();
              tableEditCanceled.current = true; setActiveTableCell({ ...activeTableCell, editing: false });
              focusDesignerCanvas();
            } else if (event.key === "Enter") {
              event.stopPropagation(); event.preventDefault(); event.currentTarget.blur();
            }
          }} />
        : (activeTableCell.rangeRects?.length ? activeTableCell.rangeRects : [activeTableCell.rect]).map((rect, index) =>
          <span aria-hidden="true" key={index} className="nx-print-table-cell-selection" style={printRectangleStyle(rect)} />))}
      {textBoxes.map(box => <PrintPositionedField key={box.id} id="documentTitle" textBoxId={box.id}
        rect={box.position} positionLocked={lockedIds.has(box.id)} groupGesture={groupGestureFor(box.id)} groupWidth={groupWidthFor(box.id)} layerRank={ranks.get(box.id)} value={textBoxCaption(box)} selected={selectedTextBox === box.id || selectedGroup.includes(box.id)} multiMode={multiMode || selectedGroup.length >= 2} onToggleSelect={() => toggleGroupItem(box.id)} showLabel={false}
        canvasOverlay={!!box.binding || !!box.calculation || !!box.formula || !!box.formulaId || !!box.text.trim() || hasVisiblePrintBox(resolvedPrintFieldStyle(design, box.id))} disabled={disabled} clamp={clampPrintLabelRectangle}
        onSelect={() => selectTextBox(box.id)} onEdit={() => selectTextBox(box.id, true)}
        snapMove={snapFor(box.id)} onMoveEnd={clearSnapGuides} onChange={position => patchTextBox({ ...box, position })} />)}
    </div>
  </div>;
  const scrollToComponent = (id: string) => {
    requestAnimationFrame(() => {
      const component = planeRef.current?.querySelector<HTMLElement>(`[data-explorer-component="${CSS.escape(id)}"]`);
      component?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
    });
  };
  const revealComponent = (id: string, select: () => void, extend: boolean) => {
    setPreview(false);
    if (extend) toggleGroupItem(id); else select();
    scrollToComponent(id);
  };
  const explorerItem = (id: string, label: string, kind: PrintExplorerItem["kind"], select: () => void): PrintExplorerItem =>
    ({ id, label, kind, positionLocked: lockedIds.has(id), select: extend => revealComponent(id, select, extend) });
  const explorerItems = explorerOpen ? [
    ...pageFields.filter(id => !(isRemovablePrintField(id) && design.hiddenFields?.includes(id)) && fieldRectangle(id))
      .map(id => explorerItem(id, salesOrderPageFields[id], "field", () => selectField(id))),
    ...textBoxes.map((box, i) => explorerItem(box.id, textBoxCaption(box).trim() || `Serbest metin ${i + 1}`, "text", () => selectTextBox(box.id))),
    ...shapes.map((shape, i) => explorerItem(shape.id, `${shape.totalAnchor ? salesOrderPageFields[shape.totalAnchor] + " çizgisi" : printShapeLabels[shape.kind] + " " + (i + 1)}`, shape.kind === "line" ? "line" : "rectangle", () => selectShape(shape.id))),
    ...toolbox.map(item => ({ ...explorerItem(item.id, printToolboxLabels[item.type] + " " + item.id.slice(5), "field", () => selectTool(item.id)),
      select: () => { selectTool(item.id); scrollToComponent(item.id); } })),
  ] : [];
  const openColumnSettings = () => {
    setExplorerOpen(false); setRowsTreeOpen(true); setPreview(false);
    if (freeBand) { setRowsTarget({ kind:"freeBand" }); selectRows(true); }
    else { setRowsTarget({ kind:"table" }); selectRows(true); }
  };
  const explorerLayerOrder = readPrintLayers(design);
  const explorerRanks = new Map(explorerLayerOrder.map((id, index) => [id, index]));
  const explorerItemParent = (id: string) => {
    const panel = ownerPanel(id);
    if (panel) return panel.id;
    const fieldId = salesOrderPageFieldIds.find(field => field === id);
    const shape = shapes.find(value => value.id === id);
    const rect = fieldId ? fieldRectangle(fieldId) : shape ? shapeRect(shape)
      : textBoxes.find(value => value.id === id)?.position ?? toolbox.find(value => value.id === id)?.position;
    const y = rect ? (area.topMm + (rect.y + rect.height / 2) * area.heightMm / 100) * 100 / paper.heightMm : -1;
    const measured = sectionRail.find(region => y >= region.top && y < region.top + region.height)?.section;
    const totals = isPrintTotalField(id as SalesOrderPageField);
    const fallback = ["documentTitle", "documentNo", "documentDate", "copyStatus", "companyName", "subtitle"].includes(id) ? "title"
      : totals ? "totals" : id === "footer" ? "footer" : id === "notes" ? "notes" : fieldId ? "identity" : "free";
    if (!measured) return fallback;
    if (measured === "freeRows" || measured === "freeHeader" || measured === "tableRows" || measured === "defaultRows" || measured === "vertical") return "rows";
    return measured === "top" || measured === "bottom" ? fallback : measured;
  };
  const explorerHierarchy = (): PrintExplorerNode[] => {
    const regionKeys = new Set(sectionRail.map(region => region.section as string));
    const fields = new Map<string, PrintExplorerNode[]>();
    for (const item of explorerItems) {
      const key = explorerItemParent(item.id);
      const table = toolbox.find(tool => tool.id === item.id && tool.type === "table");
      const children: PrintExplorerNode[] | undefined = table?.type === "table" ? [
        { id: item.id + "-settings", label: "Tablo özellikleri", icon: "table", select: () => item.select(false) },
        ...table.cells.map((cells, row) => ({
          id: item.id + "-row-" + row, label: "Satır " + (row + 1), icon: "row" as const,
          children: cells.map((text, column) => {
            const binding = table.bindings?.[row]?.[column];
            const content = isPrintDataField(binding) ? salesOrderPageFields[binding] : text.trim();
            return {
              id: item.id + "-cell-" + row + "-" + column,
              label: `Hücre ${row + 1}, ${column + 1}` + (content ? " · " + content : ""),
              icon: "field" as const,
              selected: activeTableCell?.id === item.id && activeTableCell.cell.row === row && activeTableCell.cell.column === column,
              select: () => { openTableCell(item.id, { row, column }, false); scrollToComponent(item.id); },
            };
          }),
        })),
      ] : undefined;
      fields.set(key, [...fields.get(key) ?? [], { id: item.id, label: item.label, item, ...(children ? { icon: "table", children } : {}) }]);
    }
    for (const panel of toolbox) {
      if (panel.type !== "panel" || !panel.members.length) continue;
      const nested = fields.get(panel.id);
      if (!nested) continue;
      const parent = explorerItemParent(panel.id);
      const siblings = fields.get(parent);
      if (siblings) fields.set(parent, siblings.map(node => node.id === panel.id ? { ...node, icon: "band", children: [
        { id: panel.id + "-settings", label: "Panel özellikleri", icon: "field", select: () => { closeDocumentNavigation(); selectTool(panel.id); scrollToComponent(panel.id); } },
        ...nested,
      ] } : node));
      fields.delete(panel.id);
    }
    for (const [key, nodes] of fields) {
      const layered = nodes.filter(node => explorerRanks.has(node.id)).sort((a, b) => explorerRanks.get(b.id)! - explorerRanks.get(a.id)!);
      let at = 0;
      fields.set(key, nodes.map(node => explorerRanks.has(node.id) ? layered[at++] : node));
    }
    const rowPick = (selection: RowsSelection) => () => { setRowsTreeOpen(true); selectRowsTarget(selection); };
    const rowLeaf = (id: string, label: string, selection: RowsSelection): PrintExplorerNode => ({
      id, label, icon:"field", select:rowPick(selection), selected: rowSelected && rowSelectionTitle(rowsTarget) === rowSelectionTitle(selection),
    });
    const rows: PrintExplorerNode = { id:"rows", label:"Belge Satırları", icon:"band", children: [
      { id:"row-settings", label:"Satır düzeni", icon:"row", select:openColumnSettings },
      design.verticalRows?.enabled ? { id:"vertical-layout", label:"Dikey bantlar", icon:"table", select:() => showCanvasBand("vertical") } :
        { id:"row-table", label:freeBand ? "Serbest satır tablosu" : "Tablo", icon:"table", children: (["header","body"] as const).map(part => ({
          id:"row-" + part, label:part === "header" ? "Sütun başlıkları" : "Kalem alanları", icon:"row",
          children: freeBand ? freeRowFieldIds.filter(id => part === "header" ? freeBand.headerFields?.[id] : freeBand.fields[id]).map(id => rowLeaf(part + id, freeRowFieldLabel(id),
            { kind:part === "header" ? "freeHeader" : "freeField", id }))
            : design.lineColumns.map(id => rowLeaf(part + id, salesOrderColumns[id], { kind:"cell", part, column:id })),
        })) },
      ...fields.get("rows") ?? [],
    ] };
    const branch = (id: string, label: string, has: boolean, select?: () => void, extra?: PrintExplorerNode[]) => {
      const children = [...fields.get(id) ?? [], ...extra ?? []];
      return has || children.length ? [{ id, label, icon:"band" as const, select,
        children: children.length ? children : undefined }] : [];
    };
    return [
      ...(design.contentsPage ? [{ id: "contentsPage", label: design.contentsPage.title, icon: "band" as const,
        selected: contentsSelected, select: openContentsPage }] : []),
      ...branch("topMargin", "Üst kenar boşluğu", true, () => showCanvasBand("topMargin")),
      ...branch("pageHeader","Sayfa başlığı",!!(design.pageBands?.header || design.repeatDocumentNumber || design.continuationHeader),() => showCanvasBand("pageHeader")),
      ...branch("reportHeader","Rapor başlığı",!!design.reportBands?.header,() => showCanvasBand("reportHeader"), design.reportBands?.header?.subBand
        ? branch("reportHeaderSub","Alt bant",true,() => showCanvasBand("reportHeaderSub")) : undefined),
      ...branch("title","Belge başlığı",regionKeys.has("title")),
      ...branch("identity","Belge bilgileri",regionKeys.has("identity")),
      ...branch("groupHeader","Grup Başlığı",!!design.rowGrouping,() => showCanvasBand("groupHeader")),
      rows,
      ...branch("groupFooter","Grup Altı",!!design.rowGrouping && !design.groupFooterHidden,() => showCanvasBand("groupFooter")),
      ...branch("fulfillmentDetail","Sevk durumu alt raporu",!!design.fulfillmentDetail,() => showCanvasBand("fulfillmentDetail")),
      ...branch("reservationDetail","Stok rezervasyonları alt raporu",!!design.reservationDetail,() => showCanvasBand("reservationDetail")),
      ...branch("vatDetail","KDV alt raporu",!!design.vatDetail,() => showCanvasBand("vatDetail"), design.vatDetail?.subBand
        ? branch("vatSub","Koşullu alt bant",true,() => showCanvasBand("vatSub")) : undefined),
      ...branch("totals","Toplamlar",regionKeys.has("totals")),
      ...branch("notes","Belge açıklaması",false),
      ...branch("footer","Belge alt bilgisi",regionKeys.has("footer")),
      ...branch("templateAppendix","Kayıtlı şablon eki",!!design.templateAppendix,() => showCanvasBand("templateAppendix")),
      ...branch("reportFooter","Rapor altlığı",!!design.reportBands?.footer,() => showCanvasBand("reportFooter"), design.reportBands?.footer?.subBand
        ? branch("reportFooterSub","Alt bant",true,() => showCanvasBand("reportFooterSub")) : undefined),
      ...branch("pageFooter","Sayfa altlığı",!!(design.pageBands?.footer || design.runningFooter),() => showCanvasBand("pageFooter")),
      ...branch("pageInfo","Sayfa Bilgisi",!!design.pageNumbering,() => showCanvasBand("pageInfo")),
      ...branch("crossBands", "Bantlar arası bileşenler", crossBands.length > 0, undefined, crossBands.map((item, index) => ({
        id: item.id, label: crossBandName(item.kind) + " " + (index + 1), icon: "field" as const,
        selected: crossSelection === item.id, select: () => openCrossBand(item.id),
      }))),
      ...branch("bottomMargin","Alt kenar boşluğu",true,() => showCanvasBand("bottomMargin")),
      ...branch("free","Serbest alanlar",false),
    ];
  };
  const focusDesignerCanvas = () => sheetRef.current?.closest<HTMLElement>(".nx-print-paper-scroll")?.focus({ preventScroll: true });
  const selectReportRoot = () => { selectField(null); closeDocumentNavigation(); setInspector("properties"); };
  const selectExplorerParent = (parent: ReturnType<typeof explorerItemParent> | undefined) => {
    if (parent && toolbox.some(item => item.id === parent && item.type === "panel")) selectTool(parent);
    else if (parent && isPrintHeightSection(parent)) showSectionHeight(parent, false);
    else if (parent === "rows") selectRowsTarget(freeBand ? { kind: "freeBand" } : { kind: "section" });
    else if (parent === "groupHeader" || parent === "groupFooter" || parent === "pageHeader" || parent === "pageFooter" || parent === "topMargin" || parent === "bottomMargin" || parent === "reportHeader" || parent === "reportFooter"
      || parent === "vatDetail" || parent === "vatSub" || parent === "fulfillmentDetail" || parent === "reservationDetail" || parent === "templateAppendix") showCanvasBand(parent, false);
    else selectReportRoot();
  };
  const handleSelectionEscape = (event: KeyboardEvent<HTMLElement>) => {
    if (event.key !== "Escape" || event.defaultPrevented || event.repeat || event.nativeEvent.isComposing || preview || disabled || fullscreen?.active) return;
    const target = event.target;
    if (target instanceof HTMLElement && (target.isContentEditable || target.closest(
      "input,textarea,select,[role='textbox'],[role='combobox'],[data-print-canvas-menu]"
    ))) return;
    if (selectedCross || contentsSelected) selectReportRoot();
    else if (activeTableCell && activeTableCell.id === selectedTool && !activeTableCell.editing) setActiveTableCell(null);
    else if (rowSelected) {
      if (rowsTarget.kind === "freeField" || rowsTarget.kind === "freeHeader") selectRowsTarget({ kind: "freeBand" });
      else if (rowsTarget.kind === "cell") selectRowsTarget({ kind: "row", part: rowsTarget.part });
      else if (rowsTarget.kind === "row") selectRowsTarget({ kind: "table" });
      else if (rowsTarget.kind === "table") selectRowsTarget({ kind: "section" });
      else selectReportRoot();
    } else {
      const ids = selectedGroup.length ? selectedGroup : [field ?? selectedTextBox ?? selectedShape ?? selectedTool];
      const parents = new Set(ids.filter((id): id is NonNullable<typeof id> => id !== null).map(explorerItemParent));
      if (parents.size === 1) selectExplorerParent(parents.values().next().value);
      else if (activeBand === "reportHeaderSub" || activeBand === "reportFooterSub") showCanvasBand(activeBand === "reportHeaderSub" ? "reportHeader" : "reportFooter", false);
      else if (activeBand === "vatSub") showCanvasBand("vatDetail", false);
      else if (activeBand || inspectedSection || multiMode || ids.some(Boolean)) selectReportRoot();
      else return;
    }
    event.preventDefault(); event.stopPropagation();
    focusDesignerCanvas();
  };
  const explorerSelected = selectedGroup.length ? selectedGroup : [field ?? selectedTextBox ?? selectedShape ?? selectedTool ?? ""];
  const persistGroup = !disabled && !preview && selectedGroup.length > 1 ? groupPrintComponents(design, selectedGroup) : null;
  const breakGroup = !disabled && !preview && selectedGroup.length > 1 ? ungroupPrintComponents(design, selectedGroup) : null;
  const explorerDeleteId = explorerSelected.length === 1 ? explorerSelected[0] : "";
  const removeExplorerSelection = () => {
    if (!explorerDeleteId || disabled || lockedIds.has(explorerDeleteId)) return;
    if (textBoxes.some(item => item.id === explorerDeleteId)) removeTextBox(explorerDeleteId);
    else if (shapes.some(item => item.id === explorerDeleteId)) removeShape(explorerDeleteId);
    else if (toolbox.some(item => item.id === explorerDeleteId)) removeTool(explorerDeleteId);
    else if (isRemovablePrintField(explorerDeleteId as SalesOrderPageField)) removeField(explorerDeleteId as SalesOrderPageField);
    selectField(null);
  };
  const canDeleteExplorerSelection = !!explorerDeleteId && !lockedIds.has(explorerDeleteId) &&
    (textBoxes.some(item => item.id === explorerDeleteId) || shapes.some(item => item.id === explorerDeleteId)
      || toolbox.some(item => item.id === explorerDeleteId) || isRemovablePrintField(explorerDeleteId as SalesOrderPageField));
  const explorerGroups = explorerOpen ? (design.componentGroups ?? []).map((members, index) => {
    const label = "Grup " + (index + 1);
    const title = members.map(id => explorerItems.find(item => item.id === id)?.label ?? id).join(", ");
    return { label, title, size: members.length, active: exactPrintGroup(members, explorerSelected), select: () => {
      setPreview(false); setField(null); setSelectedTextBox(null); setSelectedShape(null); setSelectedTool(null); setRowSelected(false);
      setInspector("fields"); setMultiMode(true); clearGroupDragArtwork(); setSelectedGroup([...members]);
      scrollToComponent(members[0]);
    } };
  }) : [];
  const formatSource = !preview && !disabled && explorerSelected.length === 1
    ? capturePrintFormat(design, explorerSelected[0]) : null;
  const preparedFormat = !preview && !disabled ? applyPrintFormat(design, explorerSelected, formatClipboard) : null;
  const moveTargets = explorerOpen && !explorerSelected.some(id => lockedIds.has(id)) && canMovePrintComponents(design, explorerSelected)
    ? printMoveTargets(paper, sectionRail).map(target => ({ ...target, result: movePrintComponentsToSection(design, explorerSelected, target) })) : [];
  const layerIds = readPrintLayers(design);
  const canDragExplorerItem = (id: string) => {
    if (disabled || preview || lockedIds.has(id) || id === "copyStatus") return false;
    const candidate = salesOrderPageFieldIds.find(key => key === id);
    return canMovePrintComponents(design, [id]) || !!(candidate && fieldRectangle(candidate));
  };
  const planExplorerDrop = (source: PrintExplorerDrag, target: PrintExplorerDrop) => {
    if (!canDragExplorerItem(source.id)) return null;
    if (source.band === target.band) {
      if (!target.sibling || !target.edge || lockedIds.has(target.sibling)) return null;
      const order = reorderPrintLayerAt(explorerLayerOrder, source.id, target.sibling, target.edge);
      return samePrintLayers(explorerLayerOrder, order) ? null : { kind: "order" as const, order };
    }
    const destination = printMoveTargets(paper, sectionRail).find(item => item.section === target.band);
    if (!destination) return null;
    const fieldId = salesOrderPageFieldIds.find(id => id === source.id);
    const rect = fieldId && fieldRectangle(fieldId);
    const sourceDesign = fieldId && rect ? { ...design, pagePositions: { ...design.pagePositions, [fieldId]: rect } } : design;
    const result = movePrintComponentsToSection(sourceDesign, [source.id], destination);
    return result.state === "moved" ? { kind: "band" as const, design: result.design, fieldId, label: destination.label } : null;
  };
  const dropExplorerItem = (source: PrintExplorerDrag, target: PrintExplorerDrop) => {
    const move = planExplorerDrop(source, target);
    if (!move) return;
    if (move.kind === "order") {
      patch({ ...design, layerOrder: move.order }, "Katman sırası güncellendi.");
    } else if (move.fieldId && move.design.pagePositions?.[move.fieldId]) {
      placeOnPage(move.fieldId, move.design.pagePositions[move.fieldId]!, false);
    } else {
      patch(move.design, move.label + " bandına taşındı.");
    }
    scrollToComponent(source.id);
  };
  const selectedLayers = explorerSelected.filter(id => layerIds.includes(id));
  const canLockSelection = selectedLayers.length > 0 && selectedLayers.length === explorerSelected.length;
  const selectionLocked = canLockSelection && explorerSelected.every(id => lockedIds.has(id));
  const movedLayers = (action: PrintLayerAction) => movePrintLayers(layerIds, selectedLayers, action);
  const canMoveLayer = (action: PrintLayerAction) => !disabled && selectedLayers.length === explorerSelected.length
    && !samePrintLayers(layerIds, movedLayers(action));
  const sectionSubjects = [
    { id: "band-title", section: "title", label: "Belge başlığı (Bant)" },
    { id: "band-identity", section: "identity", label: "Belge bilgileri (Bant)" },
    { id: "band-totals", section: "totals", label: "Toplamlar (Bant)" },
    { id: "band-footer", section: "footer", label: "Alt bilgi (Bant)" },
  ] as const;
  const subreportSelected = activeBand === "vatDetail" || activeBand === "vatSub" || activeBand === "fulfillmentDetail" || activeBand === "reservationDetail" || activeBand === "templateAppendix";
  const reportSubBandKind = printReportBandKinds.find(kind => printReportSubBandCanvas[kind] === activeBand);
  const currentReportSubBand = reportSubBandKind ? design.reportBands?.[reportSubBandKind]?.subBand : undefined;
  const reportBandKind = printReportBandKinds.find(kind => printReportBandCanvas[kind] === activeBand);
  const currentReportBand = reportBandKind ? design.reportBands?.[reportBandKind] : undefined;
  const pageBandKind = printPageBandKinds.find(kind => printPageBandCanvas[kind] === activeBand);
  const pageInfoSelected = activeBand === "pageInfo";
  const pageBreakTarget = inspectedSection === "totals" || inspectedSection === "footer" ? inspectedSection
    : rowSelected && (rowsTarget.kind === "section" || rowsTarget.kind === "freeBand" || rowsTarget.kind === "table") && rowMulti.length < 2 ? "rows" : null;
  const pageBreakLabel = pageBreakTarget === "rows" ? "Belge satırları" : pageBreakTarget === "totals" ? "Toplamlar" : "Alt bilgi";
  const groupFooterSelected = activeBand === "groupFooter" && !!design.rowGrouping && !design.groupFooterHidden;
  const inspectedRow = rowSelected && rowsTarget.kind !== "section" && rowsTarget.kind !== "freeBand"
    ? { id: "selected-row", label: rowSelectionTitle(rowsTarget) } : undefined;
  const inspectedObject = currentTextBox?.id ?? currentShape?.id ?? currentTool?.id ?? field
    ?? (rowSelected ? inspectedRow?.id ?? "rows" : subreportSelected ? activeBand === "fulfillmentDetail" || activeBand === "reservationDetail" || activeBand === "templateAppendix" ? activeBand : "vatDetail" : activeBand === "groupHeader" ? activeBand : groupFooterSelected ? "groupFooter"
      : pageInfoSelected ? "pageInfo" : reportSubBandKind ? printReportSubBandCanvas[reportSubBandKind] : reportBandKind ? printReportBandCanvas[reportBandKind] : pageBandKind ? printPageBandCanvas[pageBandKind] : activeBand === "vertical" ? "vertical" : sectionSubjects.find(item => item.section === inspectedSection)?.id ?? "report");
  const hasInspectedField = !!(field || currentTextBox || currentShape || currentTool || selectedGroup.length);
  const appearanceAvailable = !!(currentTextBox || field && field !== "copyStatus" && !fieldHidden);
  const propertyHeader = <PrintPropertyHeader subject={inspectedObject} appearance={appearanceAvailable}
    options={[
      { id: "report", label: "Rapor (Sayfa)" },
      ...sectionSubjects,
      { id: "vertical", label: "Dikey bantlar (Bant)" },
      ...(design.fulfillmentDetail || activeBand === "fulfillmentDetail" ? [{ id: "fulfillmentDetail", label: "Sevk durumu (Alt Rapor)" }] : []),
      ...(design.reservationDetail || activeBand === "reservationDetail" ? [{ id: "reservationDetail", label: "Stok rezervasyonları (Alt Rapor)" }] : []),
      ...(design.templateAppendix || activeBand === "templateAppendix" ? [{ id: "templateAppendix", label: "Kayıtlı şablon eki (Alt Rapor)" }] : []),
      ...(design.vatDetail || activeBand === "vatDetail" || activeBand === "vatSub" ? [{ id: "vatDetail", label: "Alt Rapor (Bileşen)" }] : []),
      ...printReportBandKinds.map(kind => ({ id: printReportBandCanvas[kind], label: printReportBandLabels[kind] + " (Bant)" })),
      ...printReportBandKinds.filter(kind => design.reportBands?.[kind]?.subBand).map(kind => ({ id: printReportSubBandCanvas[kind], label: printReportBandLabels[kind] + " alt bandı" })),
      ...printPageBandKinds.map(kind => ({ id: printPageBandCanvas[kind], label: printPageBandLabels[kind] + " (Bant)" })),
      { id: "pageInfo", label: "Sayfa Bilgisi (Bileşen)" },
      ...(design.rowGrouping || activeBand === "groupHeader" ? [{ id: "groupHeader", label: "Grup Başlığı (Bant)" }] : []),
      ...(design.rowGrouping && !design.groupFooterHidden ? [{ id: "groupFooter", label: "Grup Altı (Bant)" }] : []),
      { id: "rows", label: freeBand ? "Serbest Satır Bölümü" : "Belge Satırları" },
      ...(inspectedRow ? [inspectedRow] : []),
      ...pageFields.map(id => ({ id, label: salesOrderPageFields[id] + " (Alan)" })),
      ...textBoxes.map((item,index) => ({ id: item.id, label: item.text || "Serbest metin " + (index + 1) })),
      ...shapes.map(item => ({ id: item.id, label: printShapeLabels[item.kind] })),
      ...toolbox.map(item => ({ id: item.id, label: printToolboxLabels[item.type] })),
    ]} onSelect={id => {
      setPropertyQuery(""); setPropertySearchOpen(false);
      if (id === "report") { selectField(null); setInspector("properties"); }
      else if (id === "groupHeader" || id === "groupFooter" || id === "pageHeader" || id === "pageFooter" || id === "topMargin" || id === "bottomMargin" || id === "reportHeader" || id === "reportFooter" || id === "reportHeaderSub" || id === "reportFooterSub" || id === "pageInfo" || id === "vatDetail" || id === "fulfillmentDetail" || id === "reservationDetail" || id === "templateAppendix" || id === "vertical") showCanvasBand(id);
      else if (id === "rows") selectRowsTarget(freeBand ? { kind: "freeBand" } : { kind: "section" });
      else if (textBoxes.some(item => item.id === id)) selectTextBox(id);
      else if (shapes.some(item => item.id === id)) selectShape(id);
      else if (toolbox.some(item => item.id === id)) selectTool(id);
      else {
        const section = sectionSubjects.find(item => item.id === id);
        const target = pageFields.find(item => item === id);
        if (section) showSectionHeight(section.section); else if (target) selectField(target);
      }
    }} alphabetic={appearanceAlphabetic} setAlphabetic={setAppearanceAlphabetic}
    searching={propertySearchOpen} query={propertyQuery} onQuery={setPropertyQuery} onSearch={() => {
      if (!propertySearchOpen) {
        const sections = fieldInspectorRef.current?.querySelectorAll<HTMLDetailsElement>(".nx-print-property-section");
        const group = Array.from(sections ?? []).find(section => section.querySelector("summary")?.textContent === "Görünüm");
        if (group) group.open = true;
      } else setPropertyQuery("");
      setPropertySearchOpen(open => !open);
    }} />;
  // Chromium can promote pointer focus to :focus-visible on Shift alone.
  // Track actual Tab navigation instead, without changing selection or shortcuts.
  useEffect(() => {
    const studio = toolbarRef.current?.closest<HTMLElement>(".nx-commerce-print");
    if (!studio) return;
    const onPointer = () => { studio.dataset.printPointerFocus = "true"; };
    const onTab = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Tab") delete studio.dataset.printPointerFocus;
    };
    studio.addEventListener("pointerdown", onPointer, true);
    studio.ownerDocument.addEventListener("keydown", onTab, true);
    return () => {
      delete studio.dataset.printPointerFocus;
      studio.removeEventListener("pointerdown", onPointer, true);
      studio.ownerDocument.removeEventListener("keydown", onTab, true);
    };
  }, []);
  return <>
    <div ref={toolbarRef} className="nx-print-studio-toolbar nx-print-command-bar" role="group" aria-label="Tuval araçları" onKeyDown={handleSelectionEscape}>
      <div className="nx-print-document-tools nx-print-toolbar-pack" role="group" aria-label="Tasarım işlemleri" onClickCapture={event => {
        const button = (event.target as Element).closest<HTMLButtonElement>('button[type="submit"]');
        const form = button?.form;
        const group = form?.closest("details");
        if (!form || (inspector === "properties" && group?.open && !group.closest("[hidden]"))) return;
        event.preventDefault();
        selectField(null); closeDocumentNavigation(); setInspector("properties");
        if (group) group.open = true;
        requestAnimationFrame(() => form.requestSubmit(button));
      }}>{actions}</div>
      <div className="nx-print-history-tools nx-print-toolbar-pack" role="group" aria-label="Değişiklik geçmişi">
        <button type="button" className="nx-print-undo" aria-label="Geri Al" aria-keyshortcuts="Control+Z Meta+Z"
          disabled={disabled || !canUndo} title="Geri Al (Ctrl/⌘+Z)" onClick={() => applyHistory("undo")}>
          <Undo2 size={16} aria-hidden="true" />
        </button>
        <button type="button" className="nx-print-redo" aria-label="Yeniden Yap" aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
          disabled={disabled || !canRedo} title="Yeniden Yap (Ctrl/⌘+Shift+Z veya Ctrl+Y)" onClick={() => applyHistory("redo")}>
          <Redo2 size={16} aria-hidden="true" />
        </button>
      </div>
      <div className="nx-print-toolbar-pack nx-print-toolbar-pages"><PrintPaperControls paper={design.paper} disabled={disabled} onChange={changePaper} /></div>
      <div className="nx-print-zoom-group nx-print-toolbar-pack" role="group" aria-label="Yakınlaştırma araçları">
        <button type="button" aria-label="Uzaklaştır" title="Uzaklaştır (%25)" disabled={zoom === minZoom || preview} onClick={() => setZoom(value => shiftZoom(value, -1))}><Minus size={14} aria-hidden="true" /></button>
        <label className="nx-print-zoom-choice" title="Yakınlaştırma">
        <select aria-label="Yakınlaştırma" value={zoom ?? "fit"} disabled={preview} onChange={event => {
          const value = event.currentTarget.value;
          if (value === "fit") setZoom(null);
          else if (zoomLevels.includes(Number(value))) setZoom(Number(value));
        }}>
          <option value="fit">Sayfaya sığdır</option>{zoomLevels.map(value => <option key={value} value={value}>{value}%</option>)}
        </select>
        <ChevronDown className="nx-print-select-chevron" size={13} aria-hidden="true" />
        </label>
        <button type="button" aria-label="Yakınlaştır" title="Yakınlaştır (%25)" disabled={zoom === maxZoom || preview} onClick={() => setZoom(value => shiftZoom(value, 1))}><Plus size={14} aria-hidden="true" /></button>
      </div>
      <button type="button" className="nx-print-toolbar-mobile-toggle" aria-controls={toolbarToolsId} aria-expanded={toolbarToolsOpen}
        aria-label={toolbarToolsOpen ? "Bileşen araçlarını gizle" : "Bileşen araçlarını göster"}
        title={toolbarToolsOpen ? "Bileşen araçlarını gizle" : "Bileşen araçlarını göster"}
        onClick={() => setToolbarToolsOpen(value => !value)}><Settings2 size={16} aria-hidden="true" /></button>
      <div id={toolbarToolsId} className="nx-print-edit-tools" data-tools-open={toolbarToolsOpen || undefined} role="group" aria-label="Bileşen işlemleri">
      <div className="nx-print-object-tools nx-print-toolbar-pack" role="group" aria-label="Pano ve silme">
        <button type="button" className="nx-print-align-button" aria-label="Seçili metni kopyala" title="Serbest metni kopyala (Ctrl/⌘+C)"
          disabled={disabled || preview || !currentTextBox} onClick={copySelectedText}><Copy size={16} aria-hidden="true" /></button>
        <button type="button" className="nx-print-align-button" aria-label="Panodaki metni yapıştır" title="Serbest metni yapıştır (Ctrl/⌘+V)"
          disabled={disabled || preview || !currentTextBox || !textClipboard || textBoxes.length >= maxPrintTextBoxes} onClick={pasteText}><ClipboardPaste size={16} aria-hidden="true" /></button>
        <button type="button" className="nx-print-align-button" aria-label="Seçili bileşeni sil" title="Seçili bileşeni sil"
          disabled={disabled || preview || selectedGroup.length > 0 || ![currentTool?.id, currentShape?.id, currentTextBox?.id].some(id => !!id && !lockedIds.has(id))}
          onClick={() => {
            if (currentTool) removeTool(currentTool.id);
            else if (currentShape) removeShape(currentShape.id);
            else if (currentTextBox) removeTextBox(currentTextBox.id);
          }}><Trash2 size={16} aria-hidden="true" /></button>
      </div>
      <div className="nx-print-object-tools nx-print-toolbar-pack" role="group" aria-label="Gruplama ve biçim">
      {(persistGroup || breakGroup) && <button type="button" className="secondary nx-print-align-button"
        aria-label={breakGroup ? "Grubu çöz" : "Grupla"} title={breakGroup ? "Grubu çöz" : "Grupla"}
        onClick={() => {
          if (breakGroup) patch(breakGroup, "Grup çözüldü; bileşenler korunuyor.");
          else if (persistGroup) { patch(persistGroup, "Bileşenler gruplandı. Rapor Gezgini’nden tek tıkla seçebilirsin."); setExplorerOpen(true); }
        }}>{breakGroup ? <Ungroup size={16} aria-hidden="true" /> : <Group size={16} aria-hidden="true" />}</button>}
      {canLockSelection && <button type="button" className="secondary nx-print-align-button" aria-label={selectionLocked ? "Konum kilidini aç" : "Konumu kilitle"}
        title={selectionLocked ? "Konum kilidini aç" : "Konumu kilitle"} aria-pressed={selectionLocked} disabled={disabled || preview}
        onClick={() => patch(setPrintComponentLocks(design, explorerSelected, !selectionLocked),
          selectionLocked ? "Konum kilidi açıldı." : "Seçili bileşenlerin konumu kilitlendi.")}>
        {selectionLocked ? <LockKeyhole size={16} aria-hidden="true" /> : <LockKeyholeOpen size={16} aria-hidden="true" />}
      </button>}
      {(formatSource || formatClipboard) && <div className="nx-print-alignment-tools" role="group" aria-label="Biçim kopyalama">
        <div>
          <button type="button" className="secondary nx-print-align-button" aria-label="Biçimi kopyala" title="Biçimi kopyala"
            disabled={!formatSource} onClick={() => {
              if (!formatSource) return;
              setFormatClipboard(formatSource); setStatus("Biçim kopyalandı. Hedef alanları seçip biçimi uygula.");
            }}><Copy size={16} aria-hidden="true" /></button>
          <button type="button" className="secondary nx-print-align-button" aria-label="Biçimi uygula" title="Kopyalanan biçimi uygula"
            disabled={!preparedFormat} onClick={() => {
              if (preparedFormat) patch(preparedFormat.design, preparedFormat.count + " alanın biçimi güncellendi.");
            }}><PaintRoller size={16} aria-hidden="true" /></button>
        </div>
      </div>}
      </div>
      <div className="nx-print-object-tools nx-print-toolbar-pack" role="group" aria-label="Izgara ve kılavuzlar">
      <label className="nx-print-mm-grid-control" title="Milimetreli ızgaraya oturt (Alt ile geçici olarak kapat)">
        <Grid2X2 size={15} aria-hidden="true" />
        <select aria-label="Milimetreli ızgara" value={gridStep ?? ""} disabled={preview || disabled} onChange={event => {
          const next = Number(event.currentTarget.value);
          setGridStep(printGridSteps.find(step => step === next) ?? null);
          clearSnapGuides();
        }}>
          <option value="">Izgara kapalı</option>
          {printGridSteps.map(step => <option key={step} value={step}>Izgara {step} mm</option>)}
        </select>
        <ChevronDown className="nx-print-select-chevron" size={13} aria-hidden="true" />
      </label>
      <button type="button" className="nx-print-align-button secondary" aria-pressed={snapping} disabled={disabled || preview}
        aria-label="Hizalama kılavuzları" title="Hizalama kılavuzları (Alt ile geçici olarak kapat)"
        onClick={() => { clearSnapGuides(); setSnapping(value => !value); }}><Magnet size={16} aria-hidden="true" /></button>
      </div>
      <div className="nx-print-alignment-tools nx-print-toolbar-pack" role="group" aria-label="Hizalama ve boşluklar">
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
        {selectedRects.length >= 2 && <div role="group" aria-label="Alan boyutlarını eşitle">
          {alignButton("equalWidth", "Genişlikleri eşitle", MoveHorizontal)}
          {alignButton("equalHeight", "Yükseklikleri eşitle", MoveVertical)}
        </div>}
      </div>
      </div>
      <div className="nx-print-mode-group nx-print-toolbar-pack" role="group" aria-label="Görünüm">
        <button type="button" title={fullPaperView ? "İçeriği göster" : "Tam kâğıdı göster"} aria-label={fullPaperView ? "İçeriği göster" : "Tam kâğıdı göster"}
          aria-pressed={fullPaperView} disabled={preview || (!compactViewport && !fullPaperView)} onClick={() => setFullPaperView(view => !view)}>
          <Crop size={15} aria-hidden="true" />
        </button><button type="button" title="Tasarım" aria-pressed={!preview} onClick={() => setPreview(false)}><SquarePen size={15} aria-hidden="true" /><span>Tasarım</span></button>
        <button type="button" title="Önizleme" aria-pressed={preview} onClick={() => setPreview(true)}><Eye size={15} aria-hidden="true" /><span>Önizleme</span></button>
        {fullscreen && <button type="button" className="nx-print-fullscreen-toggle" aria-pressed={fullscreen.active}
          aria-label={fullscreen.active ? "Tam ekrandan çık" : "Tam ekran"} title={fullscreen.active ? "Tam ekrandan çık (Esc)" : "Tam ekran"}
          onClick={() => fullscreen.toggle()}>{fullscreen.active ? <Minimize size={16} aria-hidden="true" /> : <Maximize size={16} aria-hidden="true" />}</button>}
      </div>
    </div>
    <aside className={"nx-print-toolbox" + (preview ? "" : " has-components")} aria-label="Bileşen paleti" onKeyDown={handleSelectionEscape}>
      {!preview && <div className="nx-print-component-palette" role="group" aria-label="Bileşenler">
        <h3>Bileşenler</h3>
        <div className="nx-print-component-palette-items">
          {toolboxPaletteEntries.map(({ id, label, Icon, aria }) => <button key={id} type="button"
            data-palette-tool={id} aria-label={aria ?? label + " ekle"} title={label + " · Sayfaya sürükleyin veya tıklayın"}
            onClick={() => addToolboxPick(id)} disabled={isToolPickDisabled(id)}
            {...dragProps({ kind: "tool", id })} draggable={!isToolPickDisabled(id)}>
            <Icon size={16} aria-hidden="true" /><span>{label}</span>
          </button>)}
        </div>
      </div>}
    </aside>
    <section className="nx-print-design-canvas" aria-label="Tasarım tuvali" onContextMenu={event => {
      if (preview) return;
      event.preventDefault(); openCanvasMenu(event.target, event.clientX, event.clientY, event.currentTarget);
    }} onKeyDown={event => {
      if (!preview && (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey))) {
        event.preventDefault();
        const bounds = (event.target as HTMLElement).getBoundingClientRect();
        openCanvasMenu(event.target, bounds.left + Math.min(bounds.width, 20), bounds.top + Math.min(bounds.height, 20), event.currentTarget);
        return;
      }
      handleSelectionEscape(event);
    }} onClick={event => {
      if (preview || (!field && !rowSelected && !currentTextBox && !currentShape && !currentTool && !multiMode && !selectedGroup.length && !activeBand && !inspectedSection) || !(event.target instanceof Element)) return;
      const target = event.target;
      if (target === event.currentTarget
        || target.matches(".nx-print-paper-scroll,.nx-print-artboard,.nx-print-whole-sheet,.nx-print-full-plane,.nx-print-sheet-window")
        || target.closest(".nx-print-ruler")) { selectField(null); setInspector("properties"); }
    }}>
      <div className="nx-print-paper-scroll" data-fit={zoom === null || undefined} hidden={preview} role="region" aria-label="Tasarım sayfası" tabIndex={0}>
        <div className="nx-print-artboard nx-print-with-sections" style={{ width: zoom === null
          ? `min(100%, calc(${paper.widthMm * 4.5}px + var(--nx-print-gutter-width)), calc((var(--nx-print-fit-height) - 52px) * ${paper.widthMm / (compact?.heightMm ?? paper.heightMm)} + var(--nx-print-gutter-width)))`
          : `calc(${paper.widthMm * 2.7}px + var(--nx-print-gutter-width))`, zoom: zoom === null ? undefined : zoom / 100 }}>
          {!preview && <PrintSectionRail paper={paper} regions={sectionRail} compact={compact ?? undefined} rowsSelected={rowSelected && rowsTarget.kind !== "freeHeader"}
            headerSelected={rowSelected && rowsTarget.kind === "freeHeader"} onRowsHeader={disabled || !freeBand ? undefined : () => {
              const id = freeRowFieldIds.find(key => freeBand.headerFields?.[key]);
              if (id) selectRowsTarget({ kind: "freeHeader", id }); else selectRowsTarget({ kind: "freeBand" });
            }}
            rowHeights={freeBand && design.rowsLayout && !disabled ? {
              freeHeader: { value: design.rowsLayout.headerMm, ...freeRowHeightBounds(freeBand, "header"), onChange: value => resizeFreeRowBand("header", value) },
              freeRows: { value: freeBand.heightMm, ...freeRowHeightBounds(freeBand, "body"), onChange: value => resizeFreeRowBand("body", value) },
            } : undefined}
            heightSettings={{ heights: design.sectionHeightsMm, disabled, onChange: changeSectionHeight, onSelect: showSectionHeight }}
            bands={design.pageBands} selectedBand={activeBand === "pageInfo" ? null : activeBand} onBandSelect={showCanvasBand} onBandHeight={changePageBandHeight}
            onRows={disabled ? undefined : () => freeBand ? selectRowsTarget({ kind: "freeBand" }) : design.rowsLayout ? selectRowsTarget({ kind: "section" }) : selectRows(true)} />}
          <PrintRuler direction="horizontal" dimensionMm={paper.widthMm} startMm={margins.leftMm} endMm={margins.rightMm}>
            <PrintMarginHandles paper={paper} disabled={disabled} ruler="horizontal" onChange={changePaper} onPending={setRulerMargin} />
          </PrintRuler>
          <PrintRuler direction="vertical" dimensionMm={compact?.heightMm ?? paper.heightMm} startMm={margins.topMm} endMm={margins.bottomMm}>
            <PrintMarginHandles paper={paper} disabled={disabled} ruler="vertical" minimum={rulerMinimum} rulerSpanMm={compact?.heightMm}
              onChange={changePaper} onPending={setRulerMargin} />
          </PrintRuler>
          <div className="nx-print-sheet-window" data-print-content-view={compact ? "compact" : "full"}
            style={{ aspectRatio: paper.widthMm / (compact?.heightMm ?? paper.heightMm) }}>
            <div className="nx-print-sheet-main-clip" style={{ height: compact ? compact.contentMm * 100 / compact.heightMm + "%" : "100%" }}>
              {pageCanvas}
            </div>
            {compact && margins.bottomMm > 0 && <div className="nx-print-sheet-bottom-clip" aria-hidden="true"
              style={{ height: margins.bottomMm * 100 / compact.heightMm + "%" }}>
              <iframe title="Tasarım sayfasının alt kenarı" tabIndex={-1} inert sandbox="allow-same-origin" srcDoc={sheetBackdrop}
                style={{ width: paper.widthMm + "mm", height: paper.heightMm + "mm",
                  transform: `translateY(-${(paper.heightMm - margins.bottomMm) * sheetWidth / paper.widthMm}px) scale(${sheetWidth / (paper.widthMm * 96 / 25.4)})` }} />
            </div>}
          </div>
        </div>
      </div>
      <div className="nx-print-artwork-preview" hidden={!preview}>{children}</div>
    </section>
    {menuContents}
    <aside className={"nx-print-studio-inspector" + (documentNavigation ? " has-document-navigation" : "")} aria-label="Tasarım denetçisi" onKeyDown={handleSelectionEscape}>
      {documentNavigation && <div className="nx-print-inspector-navigation">{explorerOpen && !preview && <PrintReportExplorer hierarchy={explorerHierarchy()} items={explorerItems} savedGroups={explorerGroups} selected={explorerSelected} disabled={disabled}
        onDelete={canDeleteExplorerSelection ? removeExplorerSelection : undefined} sectionMoves={moveTargets.map(({ section, label, result }) => ({ section, label, state: result.state }))}
        onMoveSection={section => {
          const target = moveTargets.find(entry => entry.section === section);
          if (disabled || preview || target?.result.state !== "moved") return;
          patch(target.result.design, explorerSelected.length + " bileşen “" + target.label + "” bölümüne taşındı.");
          scrollToComponent(explorerSelected[0]);
        }}
        canDragItem={canDragExplorerItem} canDropItem={(source, target) => !!planExplorerDrop(source, target)} onDropItem={dropExplorerItem}
        canMoveLayer={canMoveLayer} onMoveLayer={action => {
          if (canMoveLayer(action)) patch({ ...design, layerOrder: movedLayers(action) }, "Katman sırası güncellendi.");
        }}
        onRows={() => {
          setExplorerOpen(false); setRowsTreeOpen(true);
          if (freeBand) selectRowsTarget({ kind: "freeBand" });
          else if (design.rowsLayout) selectRowsTarget({ kind: "section" });
          else { setRowsTarget({ kind: "table" }); selectRows(true); }
        }} />}
      {!explorerOpen && design.rowsLayout && rowsTreeOpen && !preview && <RowsTree columns={design.lineColumns} selected={rowSelected ? rowsTarget : null} onSelect={selectRowsTarget}
        band={freeBand} onEnable={enableRowBand} onAdd={addFreeRowField} onAddHeader={addRowCaption} disabled={disabled} />}
      </div>}
      {inspector === "preflight" && !documentNavigation && <PrintPreflightPanel html={buildCommercePrintHtml(record, template, false, false, true, appendixSources)} paper={paper}
        canFit={id => !disabled && !lockedIds.has(id) && id !== "copyStatus"
          && (textBoxes.some(box => box.id === id) || Object.hasOwn(design.pagePositions ?? {}, id))}
        onFit={(id, size) => {
          if (disabled || lockedIds.has(id) || id === "copyStatus") return;
          const box = textBoxes.find(item => item.id === id);
          if (box) {
            const position = clampPrintLabelRectangle({ ...box.position, ...size });
            patch({ ...design, textBoxes: textBoxes.map(item => item.id === id ? { ...item, position } : item) }, "Kutu gerçek belge değerine göre büyütüldü.");
            return;
          }
          const key = id as SalesOrderPageField, original = design.pagePositions?.[key];
          if (original) patch({ ...design, pagePositions: { ...design.pagePositions, [key]: clampPageField(key, { ...original, ...size }) } },
            "Kutu gerçek belge değerine göre büyütüldü.");
        }}
        label={({ id, row, column: cell }) => {
          if (cell) return (cell.part === "header" ? "Sütun başlığı: " : "Tablo hücresi: ") + salesOrderColumns[cell.field];
          if (row) return "Satır alanı: " + freeRowFieldLabel(row.field);
          const component = toolbox.find(item => item.id === id);
          if (component) return printToolboxLabels[component.type];
          const shape = shapes.find(item => item.id === id);
          if (shape) return printShapeLabels[shape.kind] + " " + shape.id.slice(6);
          const index = textBoxes.findIndex(box => box.id === id);
          return index >= 0 ? "Serbest metin " + (index + 1) : salesOrderPageFields[id as SalesOrderPageField] ?? id;
        }}
        onSelect={({ id, row, column: cell }) => {
          if (cell) {
            if (design.rowsLayout && !freeBand) selectRowsTarget({ kind: "cell", part: cell.part, column: cell.field });
            else { setPreview(false); setColumn(cell.field); setRowsTarget({ kind: "table" }); selectRows(true); }
            return;
          }
          if (row) { selectRowsTarget({ kind: "freeField", id: row.field }); return; }
          setPreview(false);
          if (textBoxes.some(box => box.id === id)) selectTextBox(id);
          else if (toolbox.some(item => item.id === id)) selectTool(id);
          else if (shapes.some(item => item.id === id)) selectShape(id);
          else selectField(id as SalesOrderPageField);
          scrollToComponent(id);
        }} />}
      <div className="nx-print-design-palette" ref={fieldInspectorRef} hidden={inspector !== "fields" || documentNavigation}>{hasInspectedField && propertyHeader}{fields}</div>
      <div className="nx-print-studio-properties" hidden={inspector !== "properties" || documentNavigation}>
      {propertyHeader}
      {activeBand === "vertical" && <PrintVerticalControls value={design.verticalRows} paper={design.paper} disabled={disabled} onChange={verticalRows =>
        patch({ ...design, verticalRows }, "Dikey bant düzeni güncellendi.")} />}
      {!activeBand && !inspectedSection && !rowSelected && !field && !currentTextBox && !currentShape && !selectedGroup.length && <details className="nx-print-inspector-group" ref={pageSettingsRef} open>
        <summary>Sayfa Ayarları</summary>
        <label className="nx-print-page-number-settings">Ölçü birimi
          <select aria-label="Ölçü birimi" value={unit} disabled={disabled} onChange={event => {
            const next = { ...design };
            if (event.currentTarget.value === "px") next.measureUnit = "px";
            else delete next.measureUnit;
            patch(next, "Ölçü birimi değiştirildi; tasarımın boyutları aynı kaldı.");
          }}><option value="mm">Milimetre (mm)</option><option value="px">Piksel (px)</option></select>
        </label>
        <PrintPaperControls paper={design.paper} disabled={disabled} onChange={changePaper} section="margins" />
      </details>}
      {!preview && inspectedSection && !rowSelected && !activeBand &&
        <PrintSectionHeightControls sections={[inspectedSection]} heights={design.sectionHeightsMm} disabled={disabled}
          onChange={changeSectionHeight} detailsRef={sectionHeightRef} />}
      {!preview && contentsSelected && design.contentsPage && <PrintContentsPageControls value={design.contentsPage}
        bands={crossBounds} targets={bookmarkTargets} disabled={disabled} onChange={writeContentsPage} onClose={() => setContentsSelected(false)}
        onRemove={() => { writeContentsPage(); setContentsSelected(false); }} />}
      {!preview && selectedCross && <PrintCrossBandControls key={selectedCross.id} value={selectedCross} all={crossBands} bands={crossBounds}
        disabled={disabled} warning={!crossBandFragments(selectedCross, [crossBounds], crossSpace).length}
        onChange={value => writeCrossBands(crossBands.map(item => item.id === value.id ? value : item), "Bantlar arası bileşen güncellendi.")}
        onSelect={openCrossBand} onClose={() => setCrossSelection(null)}
        onDelete={() => { writeCrossBands(crossBands.filter(item => item.id !== selectedCross.id), "Bantlar arası bileşen kaldırıldı."); setCrossSelection(null); }} />}
      {!preview && breakEditor && <section ref={breakSettingsRef} className="nx-print-inspector-group nx-print-page-break-settings" data-page-break-settings aria-label="Sayfa Sonu ayarları">
        <header><h3>Sayfa Sonu</h3><button type="button" className="secondary" aria-label="Sayfa Sonu ayarlarını kapat" onClick={() => setBreakEditor(null)}><X size={14} aria-hidden="true" /></button></header>
        <label>Yeni sayfadan başlayacak bölüm
          <select aria-label="Yeni sayfadan başlayacak bölüm" disabled={disabled} value={breakEditor === "new" ? "" : breakEditor}
            onChange={event => {
              const value = event.currentTarget.value;
              if (!isPrintPageBreakSection(value)) return;
              writePageBreak(breakEditor === "new" ? undefined : breakEditor, value);
              setBreakEditor(value);
            }}>
            <option value="" disabled>Bölüm seçin…</option>
            {printPageBreakSections.map(section => <option key={section} value={section}
              disabled={section !== breakEditor && design.pageBreaks?.includes(section)}>{printPageBreakLabels[section]}</option>)}
          </select>
        </label>
        {!!design.pageBreaks?.length && <ul aria-label="Ekli sayfa sonları">{design.pageBreaks.map(section =>
          <li key={section}><button type="button" aria-pressed={breakEditor === section} onClick={() => setBreakEditor(section)}>{printPageBreakLabels[section]}</button></li>)}</ul>}
        {breakEditor !== "new" && <button type="button" className="secondary nx-print-delete-field" disabled={disabled}
          onClick={() => { writePageBreak(breakEditor); setBreakEditor("new"); }}><Trash2 size={14} aria-hidden="true" /> Sayfa sonunu kaldır</button>}
      </section>}
      {pageBreakTarget && !breakEditor && <details className="nx-print-inspector-group" open>
        <summary>Sayfa geçişi</summary>
        <label className="nx-print-running-header-setting">
          <input type="checkbox" aria-label={pageBreakLabel + " yeni sayfadan başlasın"} disabled={disabled}
            checked={design.pageBreaks?.includes(pageBreakTarget) ?? false} onChange={event => {
              if (event.currentTarget.checked) writePageBreak(undefined, pageBreakTarget);
              else writePageBreak(pageBreakTarget);
            }} /> Öncesinde yeni sayfa
        </label>
      </details>}
      {pageInfoSelected && <details className="nx-print-inspector-group" data-print-page-info open>
        <summary>Sayfa Bilgisi</summary>
        <label className="nx-print-page-number-settings">Sayfa numarası
          <select aria-label="Sayfa numarası" value={design.pageNumbering ?? ""} disabled={disabled} onChange={event => {
            const value = event.currentTarget.value;
            const next = { ...design };
            if (isPrintPageNumbering(value)) {
              if (margins.bottomMm < minPageNumberMarginMm) return;
              next.pageNumbering = value;
            } else delete next.pageNumbering;
            patch(next, next.pageNumbering ? "Sayfa numarası baskıya eklendi." : "Sayfa numarası kapatıldı.");
          }}>
            <option value="">Kapalı</option>
            {Object.entries(pageNumberOptions).map(([value, label]) => <option key={value} value={value}
              disabled={margins.bottomMm < minPageNumberMarginMm}>{label} · Sayfa 1 / 3</option>)}
          </select>
        </label>
        {margins.bottomMm < minPageNumberMarginMm && <p className="nx-print-page-number-hint">Sayfa numarası için alt boşluk en az 7 mm olmalı.</p>}
      </details>}
      {pageBandKind === "header" && <details className="nx-print-inspector-group" data-print-page-band-options open>
        <summary>Devam sayfaları</summary>
        <label className="nx-print-running-header-setting">
          <input type="checkbox" checked={!!design.repeatDocumentNumber} disabled={disabled || margins.topMm < minRunningHeaderMarginMm}
            onChange={event => {
              const next = { ...design };
              if (event.currentTarget.checked) next.repeatDocumentNumber = true; else delete next.repeatDocumentNumber;
              patch(next, next.repeatDocumentNumber ? "Belge numarası devam sayfalarında gösterilecek." : "Devam sayfası belge numarası kapatıldı.");
            }} /> Devam sayfalarında belge numarasını göster
        </label>
        <label className="nx-print-page-number-settings">Devam sayfası başlığı
          <input type="text" key={design.continuationHeader?.text ?? ""} defaultValue={design.continuationHeader?.text ?? ""}
            maxLength={maxRunningHeaderLength} placeholder="Örn. Kurumsal satış siparişi"
            disabled={disabled || margins.topMm < minRunningHeaderMarginMm}
            onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
            onBlur={event => {
              const value = event.currentTarget.value.trim();
              if (value && !validRunningHeaderText(value)) {
                event.currentTarget.value = design.continuationHeader?.text ?? "";
                setStatus("Devam başlığı tek satır, en çok 80 karakter olmalı."); return;
              }
              event.currentTarget.value = value;
              if (value === (design.continuationHeader?.text ?? "")) return;
              const next = { ...design };
              if (value) next.continuationHeader = { text: value, align: design.continuationHeader?.align ?? "right" };
              else delete next.continuationHeader;
              patch(next, value ? "Başlık ikinci sayfadan itibaren gösterilecek." : "Devam başlığı kaldırıldı.");
            }} />
        </label>
        {design.continuationHeader && <label className="nx-print-page-number-settings">Devam başlığı hizası
          <select value={design.continuationHeader.align} disabled={disabled} onChange={event => {
            if (!design.continuationHeader) return;
            patch({ ...design, continuationHeader: { ...design.continuationHeader, align: event.currentTarget.value as RunningHeaderAlignment } }, "Devam başlığı hizası güncellendi.");
          }}>
            <option value="left">Sol</option><option value="center">Orta</option><option value="right">Sağ</option>
          </select>
        </label>}
        {design.continuationHeader && <p className="nx-print-page-number-hint">Başlık ilk sayfada görünmez. Belge numarası açıksa aynı satırda gösterilir. Uzun başlıklar kısaltılır.</p>}
        {margins.topMm < minRunningHeaderMarginMm && <p className="nx-print-page-number-hint">Devam sayfası başlığı için üst boşluk en az 7 mm olmalı.</p>}
      </details>}
      {pageBandKind === "footer" && <details className="nx-print-inspector-group" data-print-page-band-options open>
        <summary>Tekrarlanan altbilgi</summary>
        <label className="nx-print-page-number-settings">Her sayfanın altbilgisi
          <input key={design.runningFooter ?? ""} type="text" defaultValue={design.runningFooter ?? ""}
            maxLength={maxRunningFooterLength} placeholder="Örn. Şirket içi kullanım"
            disabled={disabled || margins.bottomMm < minRunningFooterMarginMm}
            onKeyDown={event => { if (event.key === "Enter") { event.preventDefault(); event.currentTarget.blur(); } }}
            onBlur={event => {
              const value = event.currentTarget.value.trim();
              if (value && !validRunningFooter(value)) {
                event.currentTarget.value = design.runningFooter ?? "";
                setStatus("Altbilgi tek satır, en çok 80 karakter olmalı."); return;
              }
              event.currentTarget.value = value;
              if (value === (design.runningFooter ?? "")) return;
              const next = { ...design };
              if (value) next.runningFooter = value; else delete next.runningFooter;
              patch(next, value ? "Altbilgi her sayfada gösterilecek." : "Tekrarlanan altbilgi kaldırıldı.");
            }} />
        </label>
        {runningFooterLayout(design.runningFooter, design.paper, design.pageNumbering)?.label !== design.runningFooter &&
          !!design.runningFooter && <p className="nx-print-page-number-hint">Metin bu kâğıt ve sayfa numarası ayarında kısaltılarak basılır.</p>}
        {margins.bottomMm < minRunningFooterMarginMm && <p className="nx-print-page-number-hint">Tekrarlanan altbilgi için alt kenar boşluğunu artırın.</p>}
      </details>}
      {pageBandKind && !design.pageBands?.[pageBandKind] && maxAvailablePageBandMm(pageBandKind, design.paper, design.pageBands) < minPageBandMm &&
        <p role="status">Bu bant için en az 4 mm boş yer olmalı. Sayfa ayarlarından ilgili kenar boşluğunu büyütün.</p>}
      {pageBandKind && !design.pageBands?.[pageBandKind] && <button type="button" className="secondary nx-print-page-band-add"
        disabled={disabled || maxAvailablePageBandMm(pageBandKind, design.paper, design.pageBands) < minPageBandMm}
        onClick={() => addPageBand(pageBandKind)}>{printPageBandLabels[pageBandKind] + " bandı ekle"}</button>}
      {subreportSelected && <section className="nx-print-group-band-inspector" aria-label="Alt Rapor özellikleri" data-print-subreport>
        <label>Kaynak rapor<select aria-label="Kaynak rapor" disabled={disabled}
          value={activeBand === "templateAppendix" ? "template" : activeBand === "reservationDetail" ? design.reservationDetail ? "reservation" : "" : activeBand === "fulfillmentDetail" ? design.fulfillmentDetail ? "fulfillment" : "" : design.vatDetail ? "vat" : ""}
          onChange={event => {
            const source = event.currentTarget.value;
            if (source === "template") showCanvasBand("templateAppendix");
            else if (source === "reservation" || source === "fulfillment" || source === "vat") chooseOrderDataset(source);
          }}>
          <option value="" disabled>Kaynak seçin</option>
          {orderDatasetCatalog.map(dataset => <option key={dataset.id} value={dataset.id}>{dataset.label}</option>)}
          <option value="template">Kayıtlı şablondan rapor bantları</option>
        </select></label>
        {activeBand === "templateAppendix" ? <PrintTemplateAppendixControls value={design.templateAppendix} sources={appendixSources} parentId={template.id}
          disabled={disabled} onChange={value => {
            const next = { ...design };
            if (value && validTemplateAppendix(value)) next.templateAppendix = value;
            else if (!value) delete next.templateAppendix;
            else return;
            patch(next, value ? "Şablon eki güncellendi." : "Şablon eki kaldırıldı.");
          }} /> : activeBand === "reservationDetail" ? design.reservationDetail && <PrintReservationDetailControls value={design.reservationDetail}
          rows={record.reservationRows} disabled={disabled} onChange={detail => {
            const next = { ...design };
            if (detail) next.reservationDetail = detail; else delete next.reservationDetail;
            patch(next, detail ? "Rezervasyon alt raporu güncellendi." : "Rezervasyon alt raporu kaldırıldı.");
          }} /> : activeBand === "fulfillmentDetail" ? design.fulfillmentDetail && <PrintFulfillmentDetailControls value={design.fulfillmentDetail}
          rows={record.fulfillmentRows} disabled={disabled} onChange={detail => {
            const next = { ...design };
            if (detail) next.fulfillmentDetail = detail; else delete next.fulfillmentDetail;
            patch(next, detail ? "Sevk durumu alt raporu güncellendi." : "Sevk durumu alt raporu kaldırıldı.");
          }} /> : <PrintVatDetailControls value={design.vatDetail} rows={record.vatRows?.length ?? 0} disabled={disabled}
          onChange={detail => {
            const next = { ...design };
            if (detail) next.vatDetail = detail; else delete next.vatDetail;
            patch(next, "Alt rapor güncellendi.");
          }} />}
      </section>}
      {reportSubBandKind && currentReportSubBand && <PrintReportSubBandControls key={reportSubBandKind}
        kind={reportSubBandKind} value={currentReportSubBand} disabled={disabled} visible={reportSubBandVisible(currentReportSubBand, record.fulfillmentRows)}
        onChange={band => writeReportSubBand(reportSubBandKind, band)} />}
      {reportBandKind && (currentReportBand ? <PrintReportBandControls key={reportBandKind} kind={reportBandKind} value={currentReportBand}
        disabled={disabled} onChange={band => writeReportBand(reportBandKind, band)} onSubBand={() => openReportSubBand(reportBandKind)} /> : <button type="button" className="secondary nx-print-page-band-add"
          disabled={disabled} onClick={() => addReportBand(reportBandKind)}>{printReportBandLabels[reportBandKind] + " bandı ekle"}</button>)}
      {pageBandKind && <PrintPageBandControls key={pageBandKind} kind={pageBandKind} value={design.pageBands}
        paper={design.paper} disabled={disabled} onChange={changePageBands} />}
      {activeBand === "groupHeader" && <section className="nx-print-group-band-inspector" data-print-group-properties aria-label="Grup Başlığı özellikleri">
        <fieldset>
          <legend>Grup Alanları</legend>
          <label className="nx-print-page-number-settings">Gruplama alanı
            <select aria-label="Gruplama alanı" value={design.rowGrouping ?? ""} disabled={disabled} onChange={event => {
              const value = event.currentTarget.value;
              if (!isPrintGroupField(value)) return;
              const next = { ...design, rowGrouping: value };
              if (value === design.innerRowGrouping && design.rowGrouping) next.innerRowGrouping = design.rowGrouping;
              if (!design.rowGrouping) next.groupFooterHidden = true;
              patch(next, "Grup Başlığı bandı güncellendi.");
            }}>
              <option value="" disabled>Alan seçin</option>
              {Object.entries(printGroupFields).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
        </fieldset>
        {design.rowGrouping && <fieldset disabled={disabled}>
          <legend>Alt grup</legend>
          <label className="nx-print-page-number-settings">Alt gruplama alanı
            <select aria-label="Alt gruplama alanı" value={design.innerRowGrouping ?? ""} onChange={event => {
              const value = event.currentTarget.value;
              const next = { ...design };
              if (isPrintGroupField(value) && value !== design.rowGrouping) next.innerRowGrouping = value;
              else delete next.innerRowGrouping;
              patch(next, next.innerRowGrouping ? "Alt gruplama eklendi." : "Alt gruplama kaldırıldı.");
            }}>
              <option value="">Yok</option>
              {Object.entries(printGroupFields).filter(([id]) => id !== design.rowGrouping)
                .map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          {design.innerRowGrouping && <small>Alt gruplar ana grubun içinde kalır. Grup Altı bandı açıksa her iki düzeyin toplamı basılır.</small>}
        </fieldset>}
        <fieldset disabled={disabled || !design.rowGrouping}>
          <legend>Yazdırma</legend>
          <label className="nx-print-running-header-setting">
            <input type="checkbox" checked={design.repeatGroupHeader === true} onChange={event => {
              const next = { ...design };
              if (event.currentTarget.checked) next.repeatGroupHeader = true; else delete next.repeatGroupHeader;
              patch(next, "Grup başlığı tekrarı güncellendi.");
            }} /> Grup başlığını devam sayfalarında tekrarla
          </label>
          <label className="nx-print-running-header-setting">
            <input type="checkbox" aria-label="Sığan grupları bir arada yazdır" checked={design.keepGroupsTogether === true}
              disabled={!!design.verticalRows?.enabled} onChange={event => {
                const next = { ...design };
                if (event.currentTarget.checked) next.keepGroupsTogether = true; else delete next.keepGroupsTogether;
                patch(next, "Grubu bir arada yazdırma ayarı güncellendi.");
              }} /> Sığan grupları bir arada yazdır
          </label>
          {design.verticalRows?.enabled && <small>Bu ayar yatay satır düzeninde uygulanır.</small>}
          <label className="nx-print-running-header-setting">
            <input type="checkbox" checked={design.startGroupsOnNewPage === true} onChange={event => {
              const next = { ...design };
              if (event.currentTarget.checked) next.startGroupsOnNewPage = true; else delete next.startGroupsOnNewPage;
              patch(next, "Grup sayfa geçişi güncellendi.");
            }} /> Sonraki grupları yeni sayfadan başlat
          </label>
        </fieldset>
        {design.rowGrouping && <div className="nx-print-group-band-actions">
          <button type="button" className="secondary" disabled={disabled} onClick={showGroupFooter}>
            {design.groupFooterHidden ? "Grup Altı bandı ekle" : "Grup Altı özellikleri"}
          </button>
          <button type="button" className="secondary" disabled={disabled} onClick={() => {
            const next = { ...design };
            delete next.rowGrouping; delete next.innerRowGrouping; delete next.groupSummary; delete next.repeatGroupHeader;
            delete next.startGroupsOnNewPage; delete next.keepGroupsTogether; delete next.repeatGroupFooter; delete next.groupFooterHidden;
            patch(next, "Gruplama kaldırıldı."); selectField(null); setInspector("properties");
          }}>Gruplamayı kaldır</button>
        </div>}
      </section>}
      {groupFooterSelected &&
        <section className="nx-print-group-band-inspector" data-print-group-properties aria-label="Grup Altı özellikleri">
          <fieldset>
            <legend>Grup Özeti</legend>
            <p>Grup toplamı (KDV dahil)</p>
            <label className="nx-print-running-header-setting">
              <input type="checkbox" aria-label="Grup altlığını devam sayfalarında tekrarla" checked={design.repeatGroupFooter === true}
                disabled={disabled || !!design.verticalRows?.enabled} onChange={event => {
                  const next = { ...design };
                  if (event.currentTarget.checked) next.repeatGroupFooter = true; else delete next.repeatGroupFooter;
                  patch(next, "Grup altlığı tekrarı güncellendi.");
                }} /> Grup altlığını devam sayfalarında tekrarla
            </label>
            {design.verticalRows?.enabled && <small>Bu ayar yatay satır düzeninde uygulanır.</small>}
            <label className="nx-print-page-number-settings">Ek özet alanı
              <select value={design.groupSummary?.field ?? ""} disabled={disabled} onChange={event => {
                const next = { ...design };
                const summary = newPrintSummary(event.currentTarget.value);
                if (summary) next.groupSummary = summary; else delete next.groupSummary;
                patch(next, "Grup özeti güncellendi.");
              }}>
                <option value="">Ek özet yok</option>
                {Object.entries(printSummaryFields).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
              </select>
            </label>
            {design.groupSummary && <label className="nx-print-page-number-settings">Özet hesabı
              <select value={design.groupSummary.operation} disabled={disabled} onChange={event => {
                const summary = { field: design.groupSummary?.field, operation: event.currentTarget.value };
                if (isPrintSummary(summary)) patch({ ...design, groupSummary: summary }, "Grup özeti hesabı güncellendi.");
              }}>
                {printSummaryOptions[design.groupSummary.field].map(id => <option key={id} value={id}>{printSummaryOperations[id]}</option>)}
              </select>
            </label>}
          </fieldset>
          <div className="nx-print-group-band-actions">
            <button type="button" className="secondary" disabled={disabled} onClick={() => {
              const next = { ...design, groupFooterHidden: true as const };
              delete next.repeatGroupFooter;
              patch(next, "Grup Altı bandı kaldırıldı.");
              showCanvasBand("groupHeader");
            }}>Grup Altı bandını kaldır</button>
          </div>
        </section>}

      {rowSelected && sharedRows.length > 1 && <>
        <p className="nx-print-multi-row-note" role="status">{sharedRows.length} satır alanı seçili</p>
        <p className="nx-print-multi-row-note">Seçili satır alanlarını birlikte boyutlandırmak için son seçilen alanın tutamaçlarını sürükleyin.</p>
        <PrintSharedStyleControls styles={sharedRows.map(item => item.style)} disabled={disabled} onChange={applySharedRows} />
      </>}
      {rowSelected && rowMulti.length < 2 && design.rowsLayout && <RowsInspector key={rowSelectionTitle(rowsTarget)} layout={design.rowsLayout} selected={rowsTarget}
        disabled={disabled} change={changeFreeRows} remove={removeRowsLayout} onEnable={enableRowBand} onAddHeader={addRowCaption} onDisable={design === storedDesign ? disableRowBand : undefined} />}
      {rowSelected && ((!freeBand && (!design.rowsLayout || rowsTarget.kind === "table")) || (design !== storedDesign && rowsTarget.kind === "freeBand")) && <details ref={rowDetailsRef} className="nx-print-inspector-group" open>
        <summary>Satır düzeni</summary>
        <div className="nx-print-column-manager">
          {!design.rowsLayout && <button type="button" disabled={disabled} onClick={enableRowBand}>Serbest Satır Bölümü ekle</button>}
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
      <button type="button" className="secondary nx-print-design-reset" disabled={disabled || lockedIds.size > 0 || !isSalesOrderDesign(template.salesOrderDesign)}
        title={lockedIds.size ? "Önce bileşenlerin konum kilidini açın." : undefined}
        onClick={() => {
          const next = newSalesOrderDesign();
          if (design.paper) next.paper = design.paper;
          if (design.measureUnit) next.measureUnit = design.measureUnit;
          if (design.companyTitle) next.companyTitle = design.companyTitle;
          if (design.pageNumbering) next.pageNumbering = design.pageNumbering;
          if (design.repeatDocumentNumber) next.repeatDocumentNumber = true;
          if (design.continuationHeader) next.continuationHeader = design.continuationHeader;
          if (design.runningFooter) next.runningFooter = design.runningFooter;
          if (design.pageBands) next.pageBands = design.pageBands;
          if (design.reportBands) next.reportBands = design.reportBands;
          if (design.templateAppendix) next.templateAppendix = design.templateAppendix;
          if (design.approvedSources) next.approvedSources = design.approvedSources;
          if (design.approvedSourceRules) next.approvedSourceRules = design.approvedSourceRules;
          if (design.vatDetail) next.vatDetail = design.vatDetail;
          if (design.fulfillmentDetail) next.fulfillmentDetail = design.fulfillmentDetail;
          if (design.reservationDetail) next.reservationDetail = design.reservationDetail;
          if (design.verticalRows) next.verticalRows = design.verticalRows;
          if (design.allowSubtitleParameter) next.allowSubtitleParameter = true;
          if (design.pageBreaks) next.pageBreaks = design.pageBreaks;
          if (design.crossBands) next.crossBands = design.crossBands;
          if (design.contentsPage) next.contentsPage = design.contentsPage;
          if (design.rowGrouping) next.rowGrouping = design.rowGrouping;
          if (design.innerRowGrouping) next.innerRowGrouping = design.innerRowGrouping;
          if (design.groupSummary) next.groupSummary = design.groupSummary;
          if (design.startGroupsOnNewPage) next.startGroupsOnNewPage = true;
          if (design.keepGroupsTogether) next.keepGroupsTogether = true;
          if (design.repeatGroupFooter) next.repeatGroupFooter = true;
          if (design.repeatGroupHeader) next.repeatGroupHeader = true;
          if (design.groupFooterHidden) next.groupFooterHidden = true;
          onChange(next.measureUnit || next.paper || next.companyTitle || next.pageNumbering || next.repeatDocumentNumber || next.continuationHeader || next.runningFooter || next.pageBands || next.reportBands || next.templateAppendix || next.approvedSources || next.vatDetail || next.fulfillmentDetail || next.reservationDetail || next.verticalRows || next.allowSubtitleParameter || next.pageBreaks || next.crossBands || next.contentsPage || next.rowGrouping ? prunePrintBookmarks(next) : null);
          setColumn("item"); setStatus("Alanlar ve sütunlar standart düzene döndü.");
        }}>Alan ve sütunları sıfırla</button>
      </details>}
      <div hidden={!!activeBand || !!inspectedSection || rowSelected}>
        {onTemplateChange && <details className="nx-print-inspector-group"><summary>Rapor stilleri</summary>
          <details className="nx-print-report-style-advanced"><summary>Gelişmiş</summary>
          <label className="nx-print-page-number-settings">Vurgu rengi
            <input type="color" value={template.accentColor} disabled={disabled}
              onChange={event => onTemplateChange({ accentColor: event.currentTarget.value }, "accentColor")} onBlur={onTextEditEnd} />
          </label>
          </details>
        </details>}
        {properties && <details className="nx-print-inspector-group" open><summary>Tasarım</summary>{properties}</details>}
      </div>
      </div>
      <div className="nx-print-inspector-switch" aria-label="Denetçi bölümleri">
      <button type="button" title="Rapor Gezgini" aria-label="Rapor Gezgini" aria-pressed={explorerOpen && !preview}
        onClick={() => { setPreview(false); setRowsTreeOpen(false); setExplorerOpen(open => preview || !open); }}><ListTree size={18} aria-hidden="true" /></button>
      <button type="button" title={design.rowsLayout ? "Belge Yapısı" : "Belge Satırları bölümü ekle"} disabled={disabled}
        aria-label={design.rowsLayout ? "Belge Yapısını aç veya kapat" : "Belge Satırları bölümü ekle"}
        aria-pressed={design.rowsLayout ? rowsTreeOpen && !explorerOpen && !preview : undefined}
        onClick={() => {
          if (design.rowsLayout) { setPreview(false); setExplorerOpen(false); setRowsTreeOpen(open => explorerOpen || !open); }
          else { setExplorerOpen(false); setRowsLayout({ ...defaultRowsLayout }); setRowsTreeOpen(true); selectRowsTarget({ kind: "section" }); }
        }}>{design.rowsLayout ? <TableProperties size={18} aria-hidden="true" /> : <Plus size={18} aria-hidden="true" />}</button>
        <button type="button" title="Baskı kontrolü" aria-label="Baskı kontrolü" aria-pressed={inspector === "preflight" && !documentNavigation}
          onClick={() => { closeDocumentNavigation(); setInspector("preflight"); }}><FileCheck2 size={18} aria-hidden="true" /></button>
        <button type="button" title="Özellikler" aria-label="Özellikler" aria-pressed={!documentNavigation && (inspector === "properties" || inspector === "fields" && (hasInspectedField || multiMode))} onClick={() => { closeDocumentNavigation(); setInspector(hasInspectedField || multiMode ? "fields" : "properties"); }}><Settings2 size={18} aria-hidden="true" /></button>
        <button type="button" title="Alan Listesi" aria-label="Belge alanlarını aç" aria-pressed={inspector === "fields" && !documentNavigation && !hasInspectedField && !multiMode} onClick={() => { closeDocumentNavigation(); setPreview(false); selectField(null); requestAnimationFrame(() => fieldListHeading.current?.focus()); }}><Database size={18} aria-hidden="true" /></button>
      </div>
    </aside>
    <footer className="nx-print-studio-actions nx-print-studio-status"><p role="status">{status || "Yalnızca firmanın satış siparişi baskı tasarımı değiştirilir."}</p></footer>
  </>;
}
