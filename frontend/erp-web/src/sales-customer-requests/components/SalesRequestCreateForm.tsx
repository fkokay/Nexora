import { DocumentInputGrid } from "../../AdvancedDataGrid";
import { useEffect, useRef, useState } from "react";
import type { FormEvent } from "react";
import { Trash2 } from "lucide-react";
import type * as AppTypes from "../../erp-types";
import { api } from "../../erpApi";
import { localDateString } from "../../dateUtils";
import SearchableRecordPicker from "../../SearchableRecordPicker";
import { RecordFormGroup, RecordFormPage, RequiredMark } from "../../record-form/RecordForm";
import { PageCommandsSlot, confirmStartNew } from "../../commands/PageCommandsSlot";
import type { SalesRequestDetail, SalesRequestSummary } from "../types";
import { SalesRequestFlow } from "../../sales/salesDocumentDetail";
import { LineAddLabel, SALES_FORM_HINTS, SalesFormLines } from "../../sales/salesDocumentForm";
import { DetailChain, DetailContext, DetailKeyValues } from "../../document-detail/DocumentDetailLayout";

type Customer = { id: string; code: string; name: string; currencyCode: string };
type Line = { stockItemId: string; quantity: string };
type Page<T> = { items: T[]; totalCount: number };

type Props = {
  token: string;
  onCancel: () => void;
  /** `stayForNext`: "Kaydet ve Yeni" ile kaydedildiyse form açık kalır. */
  onSaved: (created: SalesRequestSummary, stayForNext: boolean) => void;
  /** Verilirse form bu talebi düzenler (PUT); yalnızca henüz teklif hazırlanmamış açık talepler düzenlenebilir. */
  editing?: SalesRequestDetail;
};

const today = () => localDateString();
const emptyLine = (): Line => ({ stockItemId: "", quantity: "1" });

function mergeById<T extends { id: string }>(current: T[], incoming: T[]): T[] {
  const byId = new Map(current.map((item) => [item.id, item]));
  incoming.forEach((item) => byId.set(item.id, item));
  return [...byId.values()];
}

async function loadCustomers(token: string, term = ""): Promise<Customer[]> {
  const q = term ? `q=${encodeURIComponent(term)}&` : "";
  const size = term ? 50 : 100;
  const [customers, both] = await Promise.all([
    api<Page<Customer>>(`/api/customers/?${q}type=Customer&status=Active&page=1&pageSize=${size}`, token),
    api<Page<Customer>>(`/api/customers/?${q}type=Both&status=Active&page=1&pageSize=${size}`, token),
  ]);
  return mergeById(customers.items, both.items);
}

async function loadStockItems(token: string, term = ""): Promise<AppTypes.StockItem[]> {
  const q = term ? `q=${encodeURIComponent(term)}&` : "";
  const page = await api<Page<AppTypes.StockItem>>(`/api/stock/items/?${q}page=1&pageSize=${term ? 50 : 100}`, token);
  return page.items.filter((item) => item.isActive);
}

/**
 * Satış talebi formu: müşteri, tarihler ve istenen ürün satırları. Fiyat teklif aşamasında girilir.
 * `editing` verilirse kayıtlı talebi düzenler; satırlar temel birimdeki miktarlarıyla gelir.
 */
export function SalesRequestCreateForm({ token, onCancel, onSaved, editing }: Props) {
  const [code, setCode] = useState(editing?.code ?? "");
  const [customerId, setCustomerId] = useState(editing?.customerId ?? "");
  const [requestDate, setRequestDate] = useState(editing?.requestDate ?? today());
  const [neededByDate, setNeededByDate] = useState(editing?.neededByDate ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [lines, setLines] = useState<Line[]>(() =>
    editing?.lines.length ? editing.lines.map((line) => ({ stockItemId: line.stockItemId, quantity: String(line.quantity) })) : [emptyLine()],
  );
  // Düzenlenen talebin müşteri ve stok kartları seçicinin ilk sayfasında olmayabilir; etiketleri talepten gelir.
  const editingStockLabels = new Map((editing?.lines ?? []).map((line) => [line.stockItemId, `${line.stockCode} · ${line.stockName}`]));
  const editingCustomerLabel = editing ? `${editing.customerCode ? `${editing.customerCode} · ` : ""}${editing.customerName}` : undefined;
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [stockItems, setStockItems] = useState<AppTypes.StockItem[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const stayForNext = useRef(false);
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([loadCustomers(token), loadStockItems(token)])
      .then(([customerItems, stockCards]) => {
        if (!active) return;
        setCustomers(customerItems);
        setStockItems(stockCards);
      })
      .catch((e) => { if (active) setError((e as Error).message); });
    return () => {
      active = false;
      if (searchTimer.current) clearTimeout(searchTimer.current);
    };
  }, [token]);

  /** İlk sayfada olmayan kayıtlar için sunucuda arar; sonuçlar mevcut seçeneklere eklenir. */
  function searchRemote(term: string, run: (value: string) => Promise<void>) {
    if (searchTimer.current) clearTimeout(searchTimer.current);
    const value = term.trim();
    if (value.length < 2) return;
    searchTimer.current = setTimeout(() => { void run(value).catch(() => {}); }, 350);
  }

  function reset() {
    setCode("");
    setCustomerId("");
    setRequestDate(today());
    setNeededByDate("");
    setDescription("");
    setLines([emptyLine()]);
    setError("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!customerId) { setError("Müşteri seçilmelidir."); return; }
    if (lines.some((line) => !line.stockItemId)) { setError("Her satırda bir stok kartı seçilmelidir."); return; }
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const created = await api<SalesRequestSummary>(editing ? `/api/sales/requests/${editing.id}` : "/api/sales/requests/", token, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({
          code: code.trim() || undefined,
          customerId,
          requestDate,
          neededByDate: neededByDate || null,
          description: description.trim() || null,
          lines: lines.map((line) => ({ stockItemId: line.stockItemId, quantity: Number(line.quantity) })),
        }),
      });
      const keepOpen = !editing && stayForNext.current;
      if (keepOpen) {
        reset();
        setNotice(`${created.code} kaydedildi.`);
      }
      onSaved(created, keepOpen);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const updateLine = (index: number, patch: Partial<Line>) =>
    setLines((current) => current.map((line, rowIndex) => (rowIndex === index ? { ...line, ...patch } : line)));

  // The form is the whole screen while it is open, so it registers the action bar's Yeni (a fresh request).
  const dirty = Boolean(code.trim() || customerId || neededByDate || description.trim() || lines.some((line) => line.stockItemId));
  return (
    <>
    {!editing && <PageCommandsSlot
      commands={{
        new: {
          run: async () => {
            if (!(await confirmStartNew(dirty))) return;
            reset();
            setNotice("");
          },
        },
      }}
    />}
    <RecordFormPage
      className="sales-rf"
      title="Satış talebi"
      document={{
        type: "Satış talebi",
        code: code.trim() || undefined,
        party: customers.find((customer) => customer.id === customerId)?.name,
        // The request is Açık only once saved: no current step before that.
        statusFlow: <SalesRequestFlow />,
        hints: [...SALES_FORM_HINTS, "Alt+İ işlemler"],
      }}
      aside={editing ? <>
        <DetailContext title="Belge zinciri">
          <DetailChain items={[{ key: "self", code: editing.code, label: "Bu talep", kind: "Satış talebi", current: true }]} />
        </DetailContext>
        <DetailContext title="Cari"><DetailKeyValues items={[{ label: "Unvan", value: editing.customerName || "—" }]} /></DetailContext>
      </> : undefined}
      mode={editing ? "edit" : "create"}
      busy={busy}
      saveLabel="Talebi kaydet"
      onSubmit={(event) => void submit(event)}
      onCancel={onCancel}
      onSaveIntent={editing ? undefined : (stay) => { stayForNext.current = stay; }}
      onReset={editing ? undefined : reset}
      error={error}
      onDismissError={() => setError("")}
      status={
        <>
          <span>Müşterinin istediği ürünleri girin; fiyat teklif aşamasında belirlenir.</span>
          {notice && <span className="rf-status-notice">{notice}</span>}
          <span className="rf-status-end">Satır: <b>{lines.length}</b></span>
        </>
      }
    >
      <RecordFormGroup title="Belge bilgileri" hint="* zorunlu alan" bodyClassName="rf-identity doc-form-fields">
        <label>
          <span>Talep no {editing && <RequiredMark />}</span>
          <input className="rf-must rf-mono" value={code} onChange={(event) => setCode(event.target.value)} required={!!editing} maxLength={40} placeholder="Boşsa otomatik verilir" />
        </label>
        <label>
          <span>Müşteri <RequiredMark /></span>
          <SearchableRecordPicker
            options={customers.map((customer) => ({ id: customer.id, label: `${customer.code} · ${customer.name}`, description: customer.currencyCode }))}
            selectedId={customerId}
            selectedLabel={editing && customerId === editing.customerId ? editingCustomerLabel : undefined}
            onSelect={setCustomerId}
            onSearchChange={(term) => searchRemote(term, async (value) => {
              const found = await loadCustomers(token, value);
              setCustomers((current) => mergeById(current, found));
            })}
            triggerVariant="ellipsis" modalKeyboard
            title="Müşteri seçin"
            placeholder="Müşteri seçin"
            searchPlaceholder="Cari kodu veya adıyla ara"
            emptyMessage="Aramanızla eşleşen müşteri bulunamadı."
            required
          />
        </label>
        <label>
          <span>Talep tarihi <RequiredMark /></span>
          <input className="rf-must" type="date" value={requestDate} onChange={(event) => setRequestDate(event.target.value)} required />
        </label>
        <label>
          <span>İhtiyaç tarihi</span>
          <input type="date" value={neededByDate} min={requestDate} onChange={(event) => setNeededByDate(event.target.value)} />
        </label>
        <label className="rf-columns-wide">
          <span>Açıklama</span>
          <textarea value={description} onChange={(event) => setDescription(event.target.value)} maxLength={1000} rows={2} placeholder="Müşterinin notu, teslim beklentisi…" />
        </label>
      </RecordFormGroup>
      <SalesFormLines label="Talep satırları" lines={lines.length}>
          <DocumentInputGrid className="dd-lines sales-request-lines-table" aria-label="Talep satırları" columnWidths={[52, 252, 102, 94, 52]}>
            <thead>
              <tr>
                <th className="dd-ix">Sıra</th>
                <th>Stok</th>
                <th className="dd-num">Miktar</th>
                <th>Birim</th>
                <th className="dd-menu" aria-label="Satır işlemleri" />
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => {
                const card = stockItems.find((item) => item.id === line.stockItemId);
                return (
                  <tr key={index}>
                    <td className="dd-ix">{index + 1}</td>
                    <td className="dd-stock-cell">
                      <SearchableRecordPicker
                        options={stockItems.map((item) => ({ id: item.id, label: `${item.code} · ${item.name}`, description: item.unitCode, searchText: item.unitCode }))}
                        selectedId={line.stockItemId}
                        selectedLabel={editingStockLabels.get(line.stockItemId)}
                        onSelect={(id) => updateLine(index, { stockItemId: id })}
                        onSearchChange={(term) => searchRemote(term, async (value) => {
                          const found = await loadStockItems(token, value);
                          setStockItems((current) => mergeById(current, found));
                        })}
                        title="Stok kartı seçin"
                        placeholder="Stok seçin"
                        searchPlaceholder="Stok kodu veya adıyla ara"
                        emptyMessage="Aramanızla eşleşen stok kartı bulunamadı."
                        required
                      />
                    </td>
                    <td className="dd-num">
                      <input aria-label={`Satır ${index + 1} miktar`} type="number" min="0.0001" step="0.0001" value={line.quantity} onChange={(event) => updateLine(index, { quantity: event.target.value })} required />
                    </td>
                    <td>{card?.unitCode || editing?.lines.find((item) => item.stockItemId === line.stockItemId)?.unitCode || "—"}</td>
                    <td className="dd-menu">
                      <button type="button" className="dd-line-remove" aria-label={`Satır ${index + 1} sil`} title="Satırı sil" disabled={lines.length === 1} onClick={() => setLines((current) => current.filter((_, rowIndex) => rowIndex !== index))}>
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                );
              })}
              <tr className="dd-new-line">
                <td colSpan={5}>
                  <button type="button" data-line-add-shortcut disabled={lines.length >= 100} onClick={() => setLines((current) => [...current, emptyLine()])}>
                    <LineAddLabel />
                  </button>
                </td>
              </tr>
            </tbody>
          </DocumentInputGrid>
      </SalesFormLines>
    </RecordFormPage>
    </>
  );
}
