import { useId, useState, type ReactNode } from "react";
import { RefreshCw, X } from "lucide-react";
import { matchesShortcut, MORE_MENU_SHORTCUT, parseShortcut } from "../../commands/shortcuts";
import { useWindowKeyDown } from "../../record-form/recordFormKeys";
import { ActionsMenu } from "../../action-bar/ActionBar";
import { PageDialog } from "../../custom-page/PageDialog";
import { PagedTableFooter } from "../../custom-page/PagedTableFooter";
import type { BankStatement, FinancialAccount, FinancialAccountDetail, FinancialMovement } from "../../erp-types";
import { DocumentSurface } from "../../document-page/DocumentSurface";
import { DetailContext, DetailInfoGrid, DetailKeyValues, DetailLinesHead, DetailTabs, DetailTiles } from "../../document-detail/DocumentDetailLayout";
import { PageCommandsSlot, documentOpenCommands } from "../../commands/PageCommandsSlot";
import type { MenuCommand, PageCommands } from "../../commands/types";
import { FinanceStudioGrid } from "../../FinanceStudioGrid";
import { financeGridDefaults } from "../../financeCatalog";
import { StatusTag } from "../../list-page/StatusTag";
import { ListPagination } from "../../list-page/ListPagination";
import { accountDeleteBlock, accountMoney } from "./FinanceAccountsList";
// This native route is lazy; its PageDialog cannot depend on visiting a Studio screen first.
import "../../tenant-custom-page.css";
import "../finance-accounts.css";

type CashFlowCategory = NonNullable<FinancialMovement["cashFlowCategory"]>;

const amount = (value: number) => value.toLocaleString("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const date = (value: string) => value.slice(0, 10).split("-").reverse().join(".");
const isManualMovement = (item: FinancialMovement) => item.sourceType === "Manuel hareket" && !item.reversalOfId;
const keepStatementQuery = () => {};
const moreShortcut = parseShortcut(MORE_MENU_SHORTCUT);
const isTransferMovement = (item: FinancialMovement) => item.sourceType === "Hesap transferi" && !item.reversalOfId;

type Props = {
  token: string;
  detail: FinancialAccountDetail;
  /** Every cash and bank account (a transfer needs another active one). */
  accounts: FinancialAccount[];
  role: string;
  busy: boolean;
  loading?: boolean;
  returnFocus?: HTMLElement | null;
  drawerOpen?: boolean;
  onCloseDrawer?: () => void;
  error: string;
  notice: string;
  onDismissError: () => void;
  onDismissNotice: () => void;
  onClose: () => void;
  onPage: (page: number) => void;
  onCreateAccount: () => void;
  onEdit: () => void;
  onToggle: () => void;
  onDelete: () => void;
  onNewMovement: () => void;
  onNewTransfer: () => void;
  onVoidMovement: (item: FinancialMovement) => void;
  onVoidTransfer: (item: FinancialMovement) => void;
  onCategoryChange: (item: FinancialMovement, category: CashFlowCategory) => void;
  /** The movement / transfer form (a drawer over the statement). */
  drawer?: ReactNode;
  statements?: BankStatement[];
  onOpenStatement?: (id: string) => void;
};

/**
 * Kasa / banka hesap ekstresi (mockup 03 shape): account header with status, account facts, current balance and the
 * page's inflow / outflow, then the paged movements in the lines card. The API gives no opening balance, date filter or
 * running balance, so there is no carried-forward row or running balance column. Manuel hareket, Transfer / döviz and
 * the reversals (of the selected movement) are in İşlemler with today's conditions.
 */
export function FinanceAccountStatement({
  token,
  detail,
  accounts,
  role,
  busy,
  loading = false,
  returnFocus,
  drawerOpen,
  onCloseDrawer,
  error,
  notice,
  onDismissError,
  onDismissNotice,
  onClose,
  onPage,
  onCreateAccount,
  onEdit,
  onToggle,
  onDelete,
  onNewMovement,
  onNewTransfer,
  onVoidMovement,
  onVoidTransfer,
  onCategoryChange,
  drawer,
  statements = [],
  onOpenStatement,
}: Props) {
  const dialogId = useId();
  const [actionsOpen, setActionsOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [section, setSection] = useState<"account" | "movements">("movements");
  const kindLabel = detail.type === "Cash" ? "Kasa" : "Banka";
  const rows = detail.transactions;
  const selected = rows.find((item) => item.id === selectedId) ?? null;
  const inflow = rows.filter((item) => item.direction === "Inflow").reduce((sum, item) => sum + item.amount, 0);
  const outflow = rows.filter((item) => item.direction === "Outflow").reduce((sum, item) => sum + item.amount, 0);
  const busyReason = busy ? "İşlem sürüyor…" : undefined;
  const pickReason = "Önce ekstreden bir hareket seçin";
  const more: MenuCommand[] = [
    {
      id: "account-movement",
      label: "Manuel hareket",
      disabledReason: busyReason ?? (!detail.isActive ? "Pasif hesaba hareket girilemez" : undefined),
      run: onNewMovement,
    },
    {
      id: "account-transfer",
      label: "Transfer / döviz",
      disabledReason:
        busyReason ??
        (!detail.isActive
          ? "Pasif hesaptan transfer yapılamaz"
          : !accounts.some((row) => row.id !== detail.id && row.isActive)
            ? "Transfer için başka aktif hesap yok"
            : undefined),
      run: onNewTransfer,
    },
    {
      id: "movement-void",
      label: "Hareketi iptal et",
      disabledReason: !selected
        ? pickReason
        : !isManualMovement(selected)
          ? selected.reversalOfId
            ? "Ters kayıt satırı iptal edilemez"
            : "Yalnız manuel hareket iptal edilir"
          : busyReason,
      run: () => (selected ? onVoidMovement(selected) : undefined),
    },
    {
      id: "transfer-void",
      label: "Transferi iptal et",
      disabledReason: !selected
        ? pickReason
        : !isTransferMovement(selected)
          ? "Seçili hareket iptal edilmemiş bir hesap transferi değil"
          : busyReason,
      run: () => (selected ? onVoidTransfer(selected) : undefined),
    },
    { id: "account-edit", label: "Düzenle", disabledReason: busyReason, run: onEdit },
    { id: "account-status", label: detail.isActive ? "Pasifleştir" : "Etkinleştir", disabledReason: busyReason, run: onToggle },
  ];
  const commands: PageCommands = {
    ...documentOpenCommands(() => onPage(detail.transactionPage)),
    new: { disabledReason: busyReason, run: onCreateAccount },
    save: { disabledReason: "Hesap ekstresi salt okunurdur" },
    delete: { disabledReason: accountDeleteBlock(detail.transactionTotalCount) ?? busyReason, run: onDelete },
    more,
    moreHidden: detail.type === "Cash" ? true : undefined,
  };

  const movementTable = <table className="customer-table" aria-label={detail.type === "Cash" ? "Kasa hareketleri tablosu" : undefined}>
                <thead>
                  <tr>
                    <th>Tarih</th>
                    <th>Kaynak</th>
                    <th>Açıklama</th>
                    <th>Nakit akışı</th>
                    <th>Referans</th>
                    <th className="nx-num">Giriş</th>
                    <th className="nx-num">Çıkış</th>
                    <th>Durum</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((t) => (
                    <tr
                      key={t.id}
                      className={t.id === selectedId ? "is-current" : undefined}
                      aria-selected={t.id === selectedId}
                      tabIndex={0}
                      onClick={(event) => {
                        if (loading || (event.target as HTMLElement).closest("select,button,input")) return;
                        setSelectedId(t.id);
                      }}
                      onKeyDown={(event) => {
                        if (loading || event.target !== event.currentTarget || (event.key !== "Enter" && event.key !== " ")) return;
                        event.preventDefault();
                        setSelectedId(t.id);
                      }}
                    >
                      <td>{date(t.transactionDate)}</td>
                      <td>{t.sourceType ? `${t.sourceType} ${t.sourceCode || ""}` : "Manuel / ters kayıt"}</td>
                      <td>{t.description}</td>
                      <td title={t.reversalOfId && role === "TenantAdmin" && t.cashFlowCategory !== "InternalTransfer"
                        ? "Ters kaydın nakit akışı sınıfını asıl hareket üzerinden değiştirin."
                        : undefined}
                      >
                        <select
                          aria-label="Nakit akışı sınıfı"
                          disabled={role !== "TenantAdmin" || busy || loading || !!t.reversalOfId || t.cashFlowCategory === "InternalTransfer" || t.cashFlowCategory === "OpeningBalance"}
                          value={t.cashFlowCategory || "Unclassified"}
                          onChange={(e) => onCategoryChange(t, e.target.value as CashFlowCategory)}
                        >
                          <option value="Unclassified">Sınıflandırılmamış</option>
                          <option value="Operating">İşletme</option>
                          <option value="Investing">Yatırım</option>
                          <option value="Financing">Finansman</option>
                          {t.cashFlowCategory === "InternalTransfer" && <option value="InternalTransfer">İç transfer</option>}
                          {t.cashFlowCategory === "OpeningBalance" && <option value="OpeningBalance">Açılış</option>}
                        </select>
                      </td>
                      <td>{t.reference || "—"}</td>
                      <td className="nx-num">{t.direction === "Inflow" ? amount(t.amount) : "—"}</td>
                      <td className="nx-num">{t.direction === "Outflow" ? amount(t.amount) : "—"}</td>
                      <td>{t.reversalOfId ? <StatusTag tone="warn">Ters kayıt</StatusTag> : null}</td>
                    </tr>
                  ))}
                  {rows.length === 0 && (
                    <tr>
                      <td colSpan={8} className="table-empty">
                        {detail.type === "Cash" ? <span className="embedded-grid-empty-text">Hesap hareketi yok.</span> : "Hesap hareketi yok."}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>;
  const cash = detail.type === "Cash";
  useWindowKeyDown(cash && !drawerOpen, event => {
    if (event.defaultPrevented || !(event.target instanceof Element) || !event.target.closest(".fin-cash-statement")
      || !matchesShortcut(event, moreShortcut)) return;
    event.preventDefault();
    setActionsOpen(open => !open);
  });
  if (cash) return <>
    <PageCommandsSlot commands={commands} />
    <PageDialog id={dialogId} open presentation="dialog" size="xl" trapFocus hideCloseFooter
      className="fin-acc-statement fin-cash-statement" title="Kasa ekstresi"
      returnFocus={returnFocus ?? null}
      onClose={() => { if (drawerOpen) onCloseDrawer?.(); else onClose(); }}
      status={null} ids={["statement"]} renderOwned={() => <>
        <div className="fin-cash-summary" aria-busy={loading}>
          <div className="fin-cash-identity">
            <strong>{detail.name}</strong>
            <span>{detail.code} · {detail.currencyCode} · <StatusTag tone={detail.isActive ? "ok" : "off"}>{detail.isActive ? "Aktif" : "Pasif"}</StatusTag></span>
          </div>
          <dl className="fin-cash-figures">
            <div><dt>Güncel bakiye</dt><dd>{accountMoney(detail.balance, detail.currencyCode)}</dd></div>
            <div><dt>Hareket</dt><dd>{detail.transactionTotalCount.toLocaleString("tr-TR")}</dd></div>
            <div><dt>Giriş (bu sayfa)</dt><dd>{accountMoney(inflow, detail.currencyCode)}</dd></div>
            <div><dt>Çıkış (bu sayfa)</dt><dd>{accountMoney(outflow, detail.currencyCode)}</dd></div>
          </dl>
        </div>
        {error && <div className="alert inline-alert" role="alert">{error}<button type="button" aria-label="Hatayı kapat" onClick={onDismissError}><X size={15} /></button></div>}
        {notice && <div className="notice" role="status">{notice}<button type="button" aria-label="Bildirimi kapat" onClick={onDismissNotice}><X size={15} /></button></div>}
        <section className="fin-cash-grid tenant-page-data-grid tenant-page-data-grid--single-frame tenant-page-embedded-grid" aria-label="Kasa hareketleri" aria-busy={loading} inert={drawerOpen || undefined}>
          <FinanceStudioGrid token={token} screenKey="finance-account-transactions" defaults={financeGridDefaults["finance-account-transactions"]}
            enableRowSelection={false} hideSearch hideExport statement={{
              label: "Kasa hareketleri ızgarası",
              serverData: { page: detail.transactionPage, pageSize: detail.transactionPageSize, total: detail.transactionTotalCount,
                supported: { filters: false, sorting: false }, loading, hideFooter: true, onQueryChange: keepStatementQuery },
              toolbar: <div className="fin-cash-grid-commands">
                <button type="button" className="secondary fin-cash-refresh" disabled={loading || busy} onClick={() => onPage(detail.transactionPage)}>
                  <RefreshCw size={15} aria-hidden="true" /> Yenile
                </button>
                <ActionsMenu items={[...more,
                  { id: "cash-statement-new", label: "Yeni kasa", disabledReason: busyReason, run: onCreateAccount },
                  { id: "cash-statement-delete", label: "Kasayı sil", disabledReason: accountDeleteBlock(detail.transactionTotalCount) ?? busyReason, run: onDelete, danger: true },
                ]} locale="tr" open={actionsOpen} onOpenChange={setActionsOpen} hints={false} />
              </div>,
            }}>{movementTable}</FinanceStudioGrid>
          <PagedTableFooter workspace page={detail.transactionPage} pageSize={detail.transactionPageSize}
            total={detail.transactionTotalCount} meta={[]} loading={loading || busy} onPage={onPage} />
        </section>
        {drawer}
      </>} />
  </>;

  return (
    <>
      <PageCommandsSlot commands={commands} />
      <DocumentSurface
        variant="detail"
        className="fin-acc-statement"
        title={`${kindLabel} hesabı`}
        eyebrow={`${kindLabel} hesabı · ekstre`}
        code={detail.code}
        subtitle={detail.name}
        status={detail.isActive ? { label: "Aktif", tone: "success" } : { label: "Pasif", tone: "neutral" }}
        meta={<span>{detail.currencyCode}</span>}
        onClose={onClose}
        aside={<><DetailContext title="İlgili kayıtlar" hint={detail.code}><DetailKeyValues items={[{ label: "Hesap", value: detail.name }, { label: "Tür", value: kindLabel }, { label: "Döviz", value: detail.currencyCode }, { label: "Bakiye", value: accountMoney(detail.balance, detail.currencyCode) }]} /></DetailContext><DetailContext title="Banka ekstreleri">{statements.filter((statement) => statement.accountId === detail.id).slice(0, 5).map((statement) => <button key={statement.id} type="button" className="fin-rf-link" disabled={!onOpenStatement} onClick={() => onOpenStatement?.(statement.id)}>{statement.code} · {date(statement.startDate)} – {date(statement.endDate)}</button>)}{!statements.some((statement) => statement.accountId === detail.id) && <p>İlgili ekstre bulunmuyor.</p>}</DetailContext></>}
        hints={["Alt+İ işlemler"]}
        footerStatus={
          <span>
            <span>Bakiye</span> <b>{accountMoney(detail.balance, detail.currencyCode)}</b>
          </span>
        }
      >
        {error && (
          <div className="alert inline-alert" role="alert">
            {error}
            <button type="button" aria-label="Kapat" onClick={onDismissError}>
              <X size={15} />
            </button>
          </div>
        )}
        {notice && (
          <div className="notice" role="status">
            {notice}
            <button type="button" aria-label="Kapat" onClick={onDismissNotice}>
              <X size={15} />
            </button>
          </div>
        )}
        <DetailTiles
          label="Hesap özeti"
          items={[
            { label: "Güncel bakiye", value: accountMoney(detail.balance, detail.currencyCode), tone: detail.balance < 0 ? "danger" : "default" },
            { label: "Hareket", value: detail.transactionTotalCount.toLocaleString("tr-TR"), hint: <span>tümü</span> },
            { label: "Giriş", value: accountMoney(inflow, detail.currencyCode), hint: <span>bu sayfa</span> },
            { label: "Çıkış", value: accountMoney(outflow, detail.currencyCode), hint: <span>bu sayfa</span> },
          ]}
        />
        <DetailTabs label="Hesap bölümleri" value={section} onChange={setSection} tabs={[{ key: "account", label: "Hesap bilgileri" }, { key: "movements", label: "Hareketler", count: detail.transactionTotalCount }]} />
        {section === "account" && <div className="dd-box">
          <DetailInfoGrid
            label="Hesap bilgileri"
            items={[
              { label: "Hesap kodu", value: detail.code },
              { label: "Hesap adı", value: detail.name },
              { label: "Tür", value: kindLabel },
              { label: "Döviz", value: detail.currencyCode },
            ]}
          />
        </div>}
        {section === "movements" && <div className="dd-box">
          <div className="fin-acc-lines-head">
            <DetailLinesHead
              title="Hareketler"
              meta={
                <>
                  <span>{detail.transactionTotalCount.toLocaleString("tr-TR")}</span> <span>hareket</span> ·{" "}
                  <span>satırı seçin: İşlemler seçili harekete uygulanır</span>
                </>
              }
            />
          </div>
          <div className="dd-grid nx-record-grid-frame">
            <FinanceStudioGrid
              token={token}
              screenKey="finance-account-transactions"
              defaults={financeGridDefaults["finance-account-transactions"]}
              enableRowSelection={false}
              hideSearch
              hideExport
              externalPagination
              embedded
            >
              {movementTable}
            </FinanceStudioGrid>
          </div>
          <div className="fin-acc-pager">
            <span>
              {detail.transactionTotalCount === 0 ? 0 : (detail.transactionPage - 1) * detail.transactionPageSize + 1}–
              {Math.min(detail.transactionPage * detail.transactionPageSize, detail.transactionTotalCount)} / {detail.transactionTotalCount}{" "}
              <span>hareket</span>
            </span>
            <ListPagination
              page={detail.transactionPage}
              total={detail.transactionTotalCount}
              pageSize={detail.transactionPageSize}
              onPageChange={onPage}
            />
          </div>
        </div>}
        {drawer}
      </DocumentSurface>
    </>
  );
}
