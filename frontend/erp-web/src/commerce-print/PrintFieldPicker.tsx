import { useId, useState, type HTMLAttributes, type ReactNode, type Ref, useRef } from "react";
import { ChevronRight, Database, GripVertical, ListTree, Plus, Search, Sigma, Table2, Type } from "lucide-react";
import { isRemovablePrintField, salesOrderPageFields, type SalesOrderPageField } from "./salesOrderDesign";
import { orderDatasetCatalog, type PrintOrderDataset } from "./printOrderDatasetCatalog";

const groups: readonly { label: string; fields: readonly SalesOrderPageField[] }[] = [
  { label: "Belge bilgileri", fields: ["documentNo","documentDate","deliveryDate","project","linkedOrder","copyStatus","notes"] },
  { label: "Firma ve cari", fields: ["companyName","customerLabel","customerName","currencyLabel","currency","subtitle","footer"] },
  { label: "Toplamlar", fields: ["subtotalLabel","subtotal","discountTotalLabel","discountTotal","taxTotalLabel","taxTotal","grandTotalLabel","grandTotal"] },
];
const extraTerms: Partial<Record<SalesOrderPageField, string>> = {
  documentNo: "evrak numarası sipariş no fiş no", customerName: "cari alıcı ünvanı müşteri adı", customerLabel: "cari müşteri etiketi",
  currency: "döviz döviz kodu para birimi", grandTotal: "brüt tutar genel toplam", taxTotal: "vergi kdv tutarı",
  discountTotal: "indirim iskonto tutarı", notes: "not açıklama",
};
export function normalizePrintFieldSearch(text: string) {
  return text.toLocaleLowerCase("tr-TR").normalize("NFD").replace(/\p{M}/gu, "").replaceAll("ı", "i").trim();
}

export function PrintFieldPicker({ fields, selected, hidden, disabled, onSelect, drag, dataOnly = false, headingRef, calculatedFields, datasets, sourceWizard }: {
  fields: readonly SalesOrderPageField[]; selected: SalesOrderPageField | null; hidden?: readonly string[];
  dataOnly?: boolean; headingRef?: Ref<HTMLHeadingElement>; calculatedFields?: ReactNode; sourceWizard?: ReactNode; disabled: boolean; onSelect: (id: SalesOrderPageField) => void;
  drag: (id: SalesOrderPageField) => HTMLAttributes<HTMLButtonElement>;
  datasets?: { onChoose: (id: PrintOrderDataset) => void; configured: Readonly<Record<PrintOrderDataset, boolean>> };
}) {
  const [query, setQuery] = useState("");
  const id = useId();
  const tree = useRef<HTMLDivElement>(null);
  const words = normalizePrintFieldSearch(query).split(/\s+/).filter(Boolean);
  const matching = (field: SalesOrderPageField) => {
    const haystack = normalizePrintFieldSearch(salesOrderPageFields[field] + " " + (extraTerms[field] ?? ""));
    return words.every(word => haystack.includes(word));
  };
  const used = new Set(groups.flatMap(group => group.fields));
  const shown = [...groups, { label: "Diğer alanlar", fields: fields.filter(field => !used.has(field)) }]
    .map(group => ({ ...group, fields: group.fields.filter(field => fields.includes(field) && matching(field)) }))
    .filter(group => group.fields.length > 0);
  const shownDatasets = dataOnly && datasets ? orderDatasetCatalog.filter(dataset => {
    const haystack = normalizePrintFieldSearch(["Belge veri kümeleri", dataset.label, ...dataset.fields, dataset.aliases].join(" "));
    return words.every(word => haystack.includes(word));
  }) : [];
  if (selected) return null;
  const search = <div className="nx-print-field-search">
    <Search size={15} aria-hidden="true" />
    <input id={id} type="search" aria-label="Belge alanı ara" placeholder={dataOnly ? "Alan ara…" : "Örn. müşteri veya KDV"}
      value={query} onChange={event => setQuery(event.target.value)}
      onKeyDown={event => { if (event.key === "Escape" && query) { event.stopPropagation(); setQuery(""); } }} />
  </div>;
  const empty = !shown.length && !shownDatasets.length && <p className="nx-print-field-search-empty" role="status">Eşleşen alan yok.</p>;
  if (dataOnly) return <section className="nx-print-field-picker nx-print-data-tree" aria-label="Belge alan listesi">
    <header className="nx-print-data-tree-header">
      <div><h3 ref={headingRef} tabIndex={-1}>Alan Listesi</h3>
        <button type="button" onClick={() => {
          const branches = Array.from(tree.current?.querySelectorAll("details") ?? []);
          const expand = branches.some(branch => !branch.open);
          for (const branch of branches) branch.open = expand;
        }}><ListTree size={14} aria-hidden="true" /> Tümünü aç / kapat</button>
      </div>
      {search}
    </header>
    {empty}
    <div ref={tree} className="nx-print-data-tree-body">
      {shown.length > 0 && <details open className="nx-print-data-source" key={words.length ? "matches" : "browse"}>
        <summary><ChevronRight size={12} aria-hidden="true" /><Database size={14} aria-hidden="true" /> Satış siparişi</summary>
        {shown.map(group => <details open={words.length > 0} className="nx-print-data-branch" key={group.label}>
          <summary><ChevronRight size={12} aria-hidden="true" /><Table2 size={15} aria-hidden="true" /> {group.label}</summary>
          {group.fields.map(field => <button type="button" key={field} className="nx-print-data-leaf"
            disabled={disabled} {...drag(field)} onClick={() => onSelect(field)}><Type size={13} aria-hidden="true" />
            {salesOrderPageFields[field]}</button>)}
        </details>)}
      </details>}
      {datasets && shownDatasets.length > 0 && <details className="nx-print-data-source" open={words.length > 0} key={words.length ? "dataset-matches" : "dataset-browse"}>
        <summary><ChevronRight size={12} aria-hidden="true" /><Database size={14} aria-hidden="true" /> Belge veri kümeleri</summary>
        {shownDatasets.map(dataset => <details className="nx-print-data-branch" key={dataset.id} open={words.length > 0}>
          <summary><ChevronRight size={12} aria-hidden="true" /><Table2 size={15} aria-hidden="true" /> {dataset.label}</summary>
          <p className="nx-print-dataset-fields">{dataset.fields.join(" · ")}</p>
          <button type="button" className="nx-print-data-leaf" disabled={disabled}
            aria-label={dataset.label + (datasets.configured[dataset.id] ? " alt raporunu aç" : " alt raporunu ekle")}
            onClick={() => datasets.onChoose(dataset.id)}>
            {datasets.configured[dataset.id] ? <ListTree size={13} aria-hidden="true" /> : <Plus size={13} aria-hidden="true" />}
            {datasets.configured[dataset.id] ? "Alt raporu aç" : "Alt rapor olarak ekle"}
          </button>
        </details>)}
      </details>}
      {!words.length && sourceWizard}
      {!words.length && calculatedFields && <details className="nx-print-data-calculations">
        <summary><ChevronRight size={12} aria-hidden="true" /><Sigma size={14} aria-hidden="true" /> Hesaplanan alanlar</summary>
        {calculatedFields}
      </details>}
    </div>
  </section>;
  return <section className="nx-print-field-picker" aria-label="Belge alan listesi">
    <label htmlFor={id}>Belge alanı ara</label>
    {search}
    {empty}
    {shown.map(group => <div className="nx-print-field-category" key={group.label}>
      <h4>{group.label}</h4>
      {group.fields.map(field => <button type="button" key={field} className="nx-print-design-block" aria-pressed={false}
        disabled={disabled} {...drag(field)} onClick={() => onSelect(field)}><GripVertical size={14} aria-hidden="true" />
        {salesOrderPageFields[field]}{isRemovablePrintField(field) && hidden?.includes(field) && <small>Baskıda gizli</small>}</button>)}
    </div>)}
  </section>;
}