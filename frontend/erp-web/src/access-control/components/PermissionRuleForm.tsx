import type { FormEvent } from "react";
import type { PermissionDefinition, PermissionMember } from "../../erp-types";
import { RecordFormGroup, RecordFormPage } from "../../record-form/RecordForm";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import "../../platform-record-forms.css";
import { permissionActionLabel, permissionResourceLabel } from "../permissionResourceLabels";

const attributeLabel = (value: string) => ({ "resource.status": "Kayıt durumu", "resource.customerId": "Müşteri", "resource.supplierId": "Tedarikçi", "resource.ownerUserId": "Sorumlu kullanıcı" }[value] || value);

type Props = {
  attributes: string[];
  definitions: PermissionDefinition[];
  members: PermissionMember[];
  selectableMembers: PermissionMember[];
  roles: string[];
  permissionCode: string;
  setPermissionCode: (value: string) => void;
  subjectType: "Role" | "User";
  setSubjectType: (value: "Role" | "User") => void;
  subjectRole: string;
  setSubjectRole: (value: string) => void;
  subjectUserId: string;
  setSubjectUserId: (value: string) => void;
  effect: "Allow" | "Deny";
  setEffect: (value: "Allow" | "Deny") => void;
  attributeName: string;
  setAttributeName: (value: string) => void;
  operator: "Equals" | "NotEquals" | "In";
  setOperator: (value: "Equals" | "NotEquals" | "In") => void;
  attributeValue: string;
  setAttributeValue: (value: string) => void;
  busy: boolean;
  save: (event: FormEvent<HTMLFormElement>) => void;
  onClose: () => void;
};

export function PermissionRuleForm({
  attributes,
  definitions,
  members,
  selectableMembers,
  roles,
  permissionCode,
  setPermissionCode,
  subjectType,
  setSubjectType,
  subjectRole,
  setSubjectRole,
  subjectUserId,
  setSubjectUserId,
  effect,
  setEffect,
  attributeName,
  setAttributeName,
  operator,
  setOperator,
  attributeValue,
  setAttributeValue,
  busy,
  save,
  onClose,
}: Props) {
  const blocked =
    definitions.length === 0 ||
    !permissionCode ||
    (subjectType === "User" && !subjectUserId);
  return (
    <RecordFormPage
      variant="dialog"
      className="prf-embedded prf-no-cancel prf-rule"
      title="Politika oluştur"
      mode="create"
      subtitle={`${permissionCode || "İzin seçilmedi"} · ${effect === "Allow" ? "İzin ver" : "Reddet"}`}
      busy={busy}
      saveLabel="Politikayı kaydet"
      onSubmit={(event) => {
        if (blocked) {
          event.preventDefault();
          return;
        }
        void save(event as FormEvent<HTMLFormElement>);
      }}
      onCancel={onClose}
      asideMode="always"
      aside={<RecordDetailPanel
        ariaLabel="Yetki politikası özeti"
        title={permissionCode || "Yeni politika"}
        kind="Yetki politikası"
        metrics={[{ label: "Karar", value: effect === "Allow" ? "İzin ver" : "Reddet" }]}
        facts={[
          { label: "Hedef türü", value: subjectType === "Role" ? "Firma rolü" : "Firma kullanıcısı" },
          { label: "Hedef", value: subjectType === "Role" ? (subjectRole || "—") : (selectableMembers.find((member) => member.userId === subjectUserId)?.displayName || "—") },
          { label: "Koşul alanı", value: attributeName ? attributeLabel(attributeName) : "—" },
          { label: "Operatör", value: attributeName ? operator : "—" },
          { label: "Koşul değeri", value: attributeName ? attributeValue : "—" },
        ]}
        onClose={() => undefined}
        showClose={false}
      />}
      status={
        <>
          <span>
            Koşulsuz kural, seçilen izin için tüm eşleşen kaynaklara uygulanır.
          </span>
          {blocked && (
            <span className="rf-status-warning">
              Kaydetmek için izin ve hedef seçin.
            </span>
          )}
        </>
      }
    >
      <RecordFormGroup title="Politika Kimliği" bodyClassName="rf-identity">
          <label>
            Hedef türü
            <select
              value={subjectType}
              onChange={(event) =>
                setSubjectType(event.target.value as "Role" | "User")
              }
            >
              <option value="Role">Rol</option>
              <option value="User">Üye</option>
            </select>
          </label>
          {subjectType === "Role" ? (
            <label>
              Firma rolü
              <select
                value={roles.includes(subjectRole) ? subjectRole : "TenantUser"}
                onChange={(event) => setSubjectRole(event.target.value)}
                required
              >
                {roles.map((role) => (
                  <option key={role} value={role}>
                    {role}
                  </option>
                ))}
              </select>
            </label>
          ) : (
            <label>
              Firma kullanıcısı
              <select
                value={
                  selectableMembers.some(
                    (member) => member.userId === subjectUserId,
                  )
                    ? subjectUserId
                    : ""
                }
                onChange={(event) => setSubjectUserId(event.target.value)}
                required
                disabled={selectableMembers.length === 0}
              >
                {selectableMembers.length === 0 && (
                  <option value="">Önce uygun bir firma üyesi ekleyin</option>
                )}
                {selectableMembers.map((member) => (
                  <option key={member.userId} value={member.userId}>
                    {member.displayName} · {member.email} · {member.role}
                  </option>
                ))}
              </select>
            </label>
          )}
          <label>
            İzin
            <select
              value={permissionCode}
              onChange={(event) => {
                const next = event.target.value;
                setPermissionCode(next);
                if (
                  definitions.find((definition) => definition.code === next)
                    ?.resourceType !== "erp.payroll-compensation"
                ) {
                  setSubjectRole("TenantUser");
                  if (
                    members.find((member) => member.userId === subjectUserId)
                      ?.role === "TenantAdmin"
                  )
                    setSubjectUserId("");
                }
              }}
              required
            >
              {definitions.map((definition) => (
                <option key={definition.code} value={definition.code}>
                  {permissionResourceLabel(definition.code, definition.description)} · {permissionActionLabel(definition.code.split(".").at(-1) ?? "")}
                </option>
              ))}
            </select>
          </label>
          <label>
            Karar
            <select
              value={effect}
              onChange={(event) =>
                setEffect(event.target.value as "Allow" | "Deny")
              }
            >
              <option value="Allow">İzin ver</option>
              <option value="Deny">Reddet</option>
            </select>
          </label>
      </RecordFormGroup>
      <RecordFormGroup title="Kayıt erişim koşulu" bodyClassName="rf-custom-grid">
          <label>
            <span>
              Koşul alanı{" "}
              <span className="optional-label">İsteğe bağlı</span>
            </span>
            <select
              value={attributeName}
              onChange={(event) => setAttributeName(event.target.value)}
            >
              <option value="">Koşul yok</option>
              {attributes.map((attribute) => (
                <option key={attribute} value={attribute}>
                  {attributeLabel(attribute)}
                </option>
              ))}
            </select>
            {attributeName === "resource.status" && (
              <small>
                Durum koşulu tekil kayıtlarda ve desteklenen satış/alış
                listelerinde filtrelenir.
              </small>
            )}
            {[
              "resource.customerId",
              "resource.supplierId",
              "resource.ownerUserId",
            ].includes(attributeName) && (
              <small>
                Bu nitelik tekil kayıtlarda ve ilgili satış/alış listelerinde
                satır bazında filtrelenir.
              </small>
            )}
          </label>
          {attributeName && (
            <>
              <label>
                Operatör
                <select
                  value={operator}
                  onChange={(event) =>
                    setOperator(
                      event.target.value as "Equals" | "NotEquals" | "In",
                    )
                  }
                >
                  <option value="Equals">eşittir</option>
                  <option value="NotEquals">eşit değildir</option>
                  <option value="In">şunlardan biri · virgülle ayır</option>
                </select>
              </label>
              <label>
                Attribute değeri
                <input
                  value={attributeValue}
                  onChange={(event) => setAttributeValue(event.target.value)}
                  required
                  maxLength={500}
                  placeholder="Örn. 8c63…"
                />
              </label>
            </>
          )}
      </RecordFormGroup>
      <p className="prf-note">
        Firma yöneticisinin yönetim yetkisi korunur. Reddet kuralı, izin ver kararına üstün gelir.
      </p>
    </RecordFormPage>
  );
}
