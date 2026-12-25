import { Plus, Search } from "lucide-react";
import type { PermissionDefinition, PermissionRule } from "../../erp-types";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import { permissionActionLabel as actionLabel, permissionResourceLabel } from "../permissionResourceLabels";

type Props = {
  rules: PermissionRule[];
  visibleRules: PermissionRule[];
  selectedRule: PermissionRule | null;
  definitions: PermissionDefinition[];
  filter: string;
  setFilter: (value: string) => void;
  busy: boolean;
  setSelectedRuleId: (value: string) => void;
  remove: (rule: PermissionRule) => void;
  onCreate: () => void;
};

export function PermissionRulesPanel({
  rules,
  visibleRules,
  selectedRule,
  definitions,
  filter,
  setFilter,
  busy,
  setSelectedRuleId,
  remove,
  onCreate,
}: Props) {
  return (
    <section className="panel permission-rules-panel" style={{ marginTop: 18 }}>
      <div className="panel-heading">
        <div>
          <h3>Firma politikaları</h3>
          <p>{rules.length} kural · rol varsayılanları dahil</p>
        </div>
        <div className="permission-rule-actions"><button className="primary small-button" type="button" onClick={onCreate}><Plus size={14} /> Politika oluştur</button>
        <label className="compact-search">
          <Search size={15} />
          <input
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            placeholder="İzin, rol veya koşul ara"
          />
        </label></div>
      </div>
      <div className="requests-list">
        {visibleRules.map((rule) => (
          <article
            className={`request-row ${selectedRule?.id === rule.id ? "security-selected-row" : ""}`}
            key={rule.id}
            onClick={() => setSelectedRuleId(rule.id)}
          >
            <div className="request-info">
              <b>{definitions.find((definition) => definition.code === rule.permissionCode) ? permissionResourceLabel(rule.permissionCode, definitions.find((definition) => definition.code === rule.permissionCode)!.description) : "İzin"}</b>
              <small className="security-technical-key">{rule.permissionCode}</small>
              <small>
                {rule.subjectType === "Role"
                  ? roleLabel(rule.subjectRole)
                  : `${rule.subjectDisplayName || rule.subjectUserId} · üye`}{" "}
                · {rule.effect === "Allow" ? "İzin ver" : "Reddet"}
                {rule.attributeName
                  ? ` · ${rule.attributeName} ${rule.attributeOperator} ${rule.attributeValue}`
                  : ""}
              </small>
            </div>
            <button
              className="row-action danger-action"
              disabled={busy}
              onClick={() => void remove(rule)}
            >
              Sil
            </button>
          </article>
        ))}
        {visibleRules.length === 0 && (
          <div className="empty-small">Eşleşen izin politikası yok.</div>
        )}
      </div>
      {selectedRule && (
        <RecordDetailPanel ariaLabel="İzin kuralı ayrıntısı" className="security-record-pane" kind="Erişim kuralı"
          code={selectedRule.permissionCode}
          title={definitions.find((definition) => definition.code === selectedRule.permissionCode) ? permissionResourceLabel(selectedRule.permissionCode, definitions.find((definition) => definition.code === selectedRule.permissionCode)!.description) : "İzin"}
          tags={<><span>{selectedRule.isActive ? "Etkin" : "Pasif"}</span><span>{selectedRule.effect === "Allow" ? "İzin ver" : "Reddet"}</span></>}
          facts={[
            { label: "Özne", value: selectedRule.subjectType === "Role" ? roleLabel(selectedRule.subjectRole) : `${selectedRule.subjectDisplayName || selectedRule.subjectUserId} · üye` },
            { label: "Eylem", value: actionLabel(selectedRule.action) },
            { label: "Kaynak", value: selectedRule.resourceType || "Tüm kaynaklar" },
            { label: "Koşul", value: selectedRule.attributeName ? `${attributeLabel(selectedRule.attributeName)} ${operatorLabel(selectedRule.attributeOperator)} ${selectedRule.attributeValue}` : "Koşul yok" },
            { label: "Oluşturulma", value: new Date(selectedRule.createdAt).toLocaleString("tr-TR") },
          ]}
          danger={{ label: "Kuralı kaldır", disabled: busy, onClick: () => void remove(selectedRule) }}
          onClose={() => setSelectedRuleId("")} />
      )}
    </section>
  );
}

const roleLabel = (role: string | null) => role === "TenantAdmin" ? "Firma yöneticisi" : role === "TenantDeveloper" ? "Uyarlama geliştiricisi" : "Firma kullanıcısı";
const operatorLabel = (operator: string | null) => operator === "Equals" ? "eşittir" : operator === "NotEquals" ? "eşit değildir" : operator === "In" ? "şunlardan biri" : operator || "";
const attributeLabel = (attribute: string | null) => attribute ? ({ "resource.status": "Kayıt durumu", "resource.customerId": "Müşteri", "resource.supplierId": "Tedarikçi", "resource.ownerUserId": "Sorumlu kullanıcı" }[attribute] || attribute) : "";
