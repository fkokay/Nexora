import { useEffect, useState } from "react";
import { api } from "../erpApi";

export function useSalesOrderCustomerCode(token: string | undefined, customerId: string, selectedCode?: string): string {
  const [resolved, setResolved] = useState<{token: string; id: string; code: string}>();
  useEffect(() => {
    if (!token || !customerId || selectedCode) return;
    const controller = new AbortController();
    void api<{id?: string; code?: string}>(`/api/customers/${encodeURIComponent(customerId)}`, token, {signal: controller.signal})
      .then(row => {
        if (!controller.signal.aborted && row?.id === customerId && typeof row.code === "string") setResolved({token, id:customerId, code:row.code});
      }).catch(() => {});
    return () => controller.abort();
  }, [token, customerId, selectedCode]);
  if (!customerId) return "";
  return selectedCode || (resolved?.token === token && resolved?.id === customerId ? resolved.code : "");
}
