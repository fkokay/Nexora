import { useCallback, useEffect, useState } from "react";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import type { PageCommands } from "./commands/types";
import type { CustomerGroupItem } from "./erp-types";
import { api } from "./erpApi";
import { sessionPreferenceOwner } from "./authApi";
import { NativeListSearch, NativeListWorkspace } from "./list-page/NativeListWorkspace";
import { CUSTOMER_GROUPS_CHANGED_EVENT } from "./customer-groups/customerGroupsEvents";
import type { CustomerGroupDraft } from "./customer-groups/components/CustomerGroupDefinitionForm";
import { useCustomerGroupDefinitionScreen } from "./customer-groups/useCustomerGroupDefinitionScreen";
import { useErpOperations } from "./custom-page/useErpOperations";
import "./list-page/list-page-v2.css";
import "./tenant-custom-page.css";
import "./customer-groups/customer-groups.css";

const sortByName = (rows: CustomerGroupItem[]) => [...rows].sort((a, b) => a.name.localeCompare(b.name, "tr-TR"));

/**
 * Cari Grupları: the company's customer groups (the former "Gruplar" dialog of the customer list) as a definition
 * screen. Load failures stay at page level; a refused save or delete (409: duplicate code, group in use) shows in the
 * form.
 */
export function CustomerGroupsPage({ token }: { token: string }) {
  const owner = sessionPreferenceOwner(token);
  return <CustomerGroupsWorkspace key={owner ?? token} token={token} owner={owner} />;
}

function CustomerGroupsWorkspace({ token, owner }: { token: string; owner: string | null }) {
  const { operations, error: permissionError } = useErpOperations(token, true);
  const updateReason = operations?.get("cari.grup.guncelle")?.allowed === true ? undefined
    : operations ? "Cari grubunu güncelleme yetkiniz yok."
    : permissionError ? "Düzenleme yetkisi doğrulanamadı." : "Düzenleme yetkisi kontrol ediliyor…";
  const [groups, setGroups] = useState<CustomerGroupItem[]>([]),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [formError, setFormError] = useState(""),
    [notice, setNotice] = useState(""),
    [loaded, setLoaded] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setGroups(sortByName(await api<CustomerGroupItem[]>("/api/customer-groups/", token)));
      setLoaded(true);
      setError("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [token]);
  useEffect(() => {
    void load();
  }, [load]);

  const changed = () => window.dispatchEvent(new CustomEvent(CUSTOMER_GROUPS_CHANGED_EVENT));

  async function save(draft: CustomerGroupDraft, editing: CustomerGroupItem | null, statusChanged: boolean) {
    setBusy(true);
    setFormError("");
    setNotice("");
    try {
      const group = await api<CustomerGroupItem>(editing ? `/api/customer-groups/${editing.id}` : "/api/customer-groups/", token, {
        method: editing ? "PUT" : "POST",
        body: JSON.stringify({ code: draft.code.trim(), name: draft.name.trim(), ...(editing && statusChanged ? { isActive: draft.isActive } : {}) }),
      });
      setGroups((rows) => sortByName(editing ? rows.map((row) => (row.id === group.id ? group : row)) : [...rows, group]));
      setNotice(editing ? "Cari grubu güncellendi." : "Cari grubu oluşturuldu.");
      changed();
      return group;
    } catch (e) {
      setFormError((e as Error).message);
      return null;
    } finally {
      setBusy(false);
    }
  }
  async function setStatus(group: CustomerGroupItem, isActive: boolean) {
    setBusy(true);
    setFormError("");
    setNotice("");
    try {
      const updated = await api<CustomerGroupItem>(`/api/customer-groups/${encodeURIComponent(group.id)}/status`, token, {
        method: "PATCH", body: JSON.stringify({ isActive }),
      });
      setGroups((rows) => sortByName(rows.map((row) => row.id === updated.id ? updated : row)));
      setNotice(updated.isActive ? "Cari grubu etkinleştirildi." : "Cari grubu pasife alındı.");
      changed();
    } catch (e) { setFormError((e as Error).message); }
    finally { setBusy(false); }
  }
  async function remove(targets: readonly CustomerGroupItem[]) {
    setBusy(true);
    setFormError("");
    setNotice("");
    const removed = new Set<string>();
    const failures: string[] = [];
    try {
      for (const group of targets) {
        try {
          await api(`/api/customer-groups/${group.id}`, token, { method: "DELETE" });
          removed.add(group.id);
        } catch (e) {
          failures.push(targets.length === 1 ? (e as Error).message : `${group.code}: ${(e as Error).message}`);
        }
      }
      if (removed.size > 0) {
        setGroups((rows) => rows.filter((row) => !removed.has(row.id)));
        setNotice(targets.length === 1 ? "Cari grubu silindi." : `${removed.size} cari grubu silindi.`);
        changed();
      }
      if (failures.length) setFormError(failures.join(" "));
      return removed.size > 0;
    } finally {
      setBusy(false);
    }
  }

  const definition = useCustomerGroupDefinitionScreen({
    notice,
    clearNotice: () => setNotice(""),
    groups,
    loading,
    loaded,
    settingsOwner: owner,
    busy,
    updateReason,
    error: formError,
    setError: setFormError,
    save,
    setStatus,
    remove,
    onRefresh: () => void load(),
  });
  // List actions open the same editor; saving stays in the dialog.
  const commands: PageCommands = { ...definition.commands };

  return (
    <main className="customer-groups-page list-v2">
      <PageCommandsSlot commands={commands} />
      <div inert={definition.formOpen || undefined}>
        <NativeListWorkspace title="Cari Grupları" description="Cari kartlarını sınıflandırmak için firma gruplarını yönetin."
          search={<NativeListSearch label="Grup ara" placeholder="Grup kodu veya adıyla ara" value={definition.search} onChange={definition.setSearch} />}
          notices={<>
            {error && <div className="alert inline-alert" role="alert">{error}</div>}
            {formError && !definition.formOpen && <div className="alert inline-alert" role="alert">{formError}</div>}
            {notice && !definition.formOpen && <div className="notice" role="status">
              {notice}<button type="button" aria-label="Bildirimi kapat" onClick={() => setNotice("")}>×</button>
            </div>}
          </>}>
          {definition.list}
        </NativeListWorkspace>
      </div>
      {definition.editor}
    </main>
  );
}
