import { useEffect, useState } from "react";
import { api } from "../erpApi";
import type { Warehouse } from "../erp-types";
import { openWorkspacePage, requestClosePage, usePageParams } from "../pageNavigation";
import { SalesInvoiceModal } from "../SalesInvoiceModal";

export default function SalesInvoiceViewPage({ token, role }: { token: string; role: string }) {
  const { id, tab, initialAction, intent } = usePageParams("sales-invoice-view");
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  useEffect(() => {
    const controller = new AbortController();
    void api<Warehouse[]>("/api/warehouses", token, { signal: controller.signal }).then((items) => {
      if (!controller.signal.aborted && Array.isArray(items)) setWarehouses(items);
    }).catch(() => undefined);
    return () => controller.abort();
  }, [token]);
  if (!id) return <p role="status">Görüntülemek için Satış Faturaları’ndan bir belge seçin.</p>;
  return <SalesInvoiceModal key={id + ":" + (tab ?? "") + ":" + (initialAction ?? "") + ":" + (intent ?? "")}
    invoiceId={id} token={token} role={role} warehouses={warehouses}
    initialTab={tab === "transactions" ? "transactions" : "information"} initialAction={initialAction === "collection" || initialAction === "return" ? initialAction : undefined}
    newCommand={{ run: () => openWorkspacePage({ page: "sales-invoice-document", params: {}, replace: false, from: "sales-invoice-view" }) }}
    onNavigate={(page) => openWorkspacePage({ page, params: {}, keepParams: true, replace: false })}
    onClose={() => requestClosePage("sales-invoice-view")} onSaved={async () => undefined} />;
}