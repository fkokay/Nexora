import { Factory } from "lucide-react";
import { useErpOperations } from "../custom-page/useErpOperations";
import { openWorkspacePage, recordIdOf } from "../pageNavigation";
import { manufacturingSalesDraftTab, PRODUCTION_CREATE_OPERATION, RECIPE_LIST_OPERATION, SALES_ORDER_OPERATION } from "./manufacturingSalesDraft";

export function ManufacturingSalesOrderAction({ token, id, onOpen }: {
  token: string; id: string; onOpen?: (page: string, id: string) => void;
}) {
  const valid = recordIdOf(id);
  const { operations } = useErpOperations(token, !!valid);
  if (!valid || ![PRODUCTION_CREATE_OPERATION, RECIPE_LIST_OPERATION, SALES_ORDER_OPERATION].every(name => operations?.get(name)?.allowed === true)) return null;
  return <button type="button" className="primary page-shell-action page-shell-action--primary" onClick={() => {
    const page = manufacturingSalesDraftTab(valid);
    if (onOpen) onOpen(page, valid);
    else openWorkspacePage({ page, params: {}, replace: false });
  }}><Factory size={15} aria-hidden="true" /> Üretim emri hazırla</button>;
}
