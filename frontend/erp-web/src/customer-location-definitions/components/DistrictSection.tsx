import { type FormEvent, type MutableRefObject } from "react";
import { Pencil, Power } from "lucide-react";
import AdvancedDataGrid, { type GridExportActions } from "../../AdvancedDataGrid";
import { screenViewGridDefaults } from "../../screenViewGridLayout";
import type {
  BuiltInScreenLayoutField,
  CustomerLocationProvinceView,
  TurkeyDistrictOption,
} from "../../erp-types";
import { RowActionsMenu } from "../../page-templates/RowActionsMenu";
import { StatusTag } from "../../list-page/StatusTag";
import { RecordFormGroup, RecordFormPage, RequiredMark } from "../../record-form/RecordForm";
import "../../purchasing-record-forms.css";

export const defaultDistrictFields: BuiltInScreenLayoutField[] = [
  { key: "name", label: "İlçe", visible: true, position: 0 },
  { key: "province", label: "İl", visible: true, position: 1 },
  { key: "status", label: "Durum", visible: true, position: 2 },
  { key: "actions", label: "İşlemler", visible: true, position: 3, fixed: true },
];

type DistrictFormProps = {
  provinces: CustomerLocationProvinceView[];
  editingId: number | null;
  provinceId: string;
  name: string;
  active: boolean;
  busy: boolean;
  error?: string;
  onDismissError?: () => void;
  onProvinceIdChange: (value: string) => void;
  onNameChange: (value: string) => void;
  onActiveChange: (value: boolean) => void;
  onSubmit: (event: FormEvent) => void;
  onCancel: () => void;
  onOpenProvince?: (provinceId: number) => void;
};

export function DistrictForm({
  provinces,
  editingId,
  provinceId,
  name,
  active,
  busy,
  error,
  onDismissError,
  onProvinceIdChange,
  onNameChange,
  onActiveChange,
  onSubmit,
  onCancel,
  onOpenProvince,
}: DistrictFormProps) {
  const selectedProvince = provinces.find((item) => String(item.id) === provinceId);
  return (
    <RecordFormPage
      variant="dialog"
      footerHints={["Ctrl+. bağlam paneli"]}
      className={provinces.length === 0 ? "prf-save-blocked" : undefined}
      title={editingId ? name || "İlçeyi düzenle" : "Yeni ilçe"}
      subtitle={<><span>{selectedProvince?.name || "İl seçilmedi"}</span><StatusTag tone={active ? "ok" : "off"}>{active ? "Aktif" : "Pasif"}</StatusTag></>}
      mode={editingId ? "edit" : "create"}
      busy={busy}
      saveLabel={editingId ? "Kaydet" : "İlçe ekle"}
      onSubmit={onSubmit}
      onCancel={onCancel}
      error={error}
      onDismissError={onDismissError}
      status={<span>Pasif ilçeler yeni adres seçimlerinde gösterilmez.</span>}
      aside={<><RecordFormGroup title="Bağlı il"><dl className="rf-context-facts"><div><dt>İl adı</dt><dd>{selectedProvince?.name || "—"}</dd></div><div><dt>İl durumu</dt><dd>{selectedProvince ? selectedProvince.isActive ? "Aktif" : "Pasif" : "—"}</dd></div><div><dt>İlçe durumu</dt><dd>{active ? "Aktif" : "Pasif"}</dd></div></dl></RecordFormGroup><RecordFormGroup title="İlgili kayıtlar"><div className="rf-context-related"><button type="button" disabled={!selectedProvince || !onOpenProvince} onClick={() => selectedProvince && onOpenProvince?.(selectedProvince.id)}>Bağlı ili görüntüle <span className="rf-context-arrow" aria-hidden="true">›</span></button></div></RecordFormGroup></>}
    >
      <RecordFormGroup title="İlçe Kimliği" bodyClassName="rf-identity">
        <label>
          <span>İl <RequiredMark /></span>
          <select
            className="rf-must"
            value={provinceId}
            onChange={(event) => onProvinceIdChange(event.target.value)}
            required
          >
            <option value="" hidden disabled>İl seçin</option>
            {provinces.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
                {item.isActive ? "" : " · Pasif"}
              </option>
            ))}
          </select>
        </label>
        <label>
          <span>İlçe adı <RequiredMark /></span>
          <input
            className="rf-must"
            value={name}
            onChange={(event) => onNameChange(event.target.value)}
            required
            maxLength={100}
            placeholder="İlçe adı"
          />
        </label>
        <label>
          Durum
          <select
            value={active ? "active" : "inactive"}
            onChange={(event) =>
              onActiveChange(event.target.value === "active")
            }
          >
            <option value="active">Aktif</option>
            <option value="inactive">Pasif</option>
          </select>
        </label>
      </RecordFormGroup>
    </RecordFormPage>
  );
}

type DistrictGridProps = {
  districts: TurkeyDistrictOption[];
  loading: boolean;
  busy: boolean;
  onEdit: (item: TurkeyDistrictOption) => void;
  onToggle: (item: TurkeyDistrictOption) => void;
  fields?: BuiltInScreenLayoutField[];
  exportActionsRef: MutableRefObject<GridExportActions | null>;
};

export function DistrictGrid({
  districts,
  loading,
  busy,
  onEdit,
  onToggle,
  fields,
  toolbarContainer,
  exportActionsRef,
  emptyMessage = "Seçili il için ilçe bulunamadı.",
}: DistrictGridProps & { toolbarContainer?: HTMLElement | null; emptyMessage?: string }) {
  const visibleFields = (fields?.length ? fields : defaultDistrictFields)
    // The panel is the selected province's: its İl column would repeat the heading.
    .filter((field) => field.key !== "province" && (field.key === "actions" || field.visible))
    .sort((a, b) =>
      a.key === "actions" ? 1 : b.key === "actions" ? -1 : a.position - b.position,
    );
  function renderCell(item: TurkeyDistrictOption, key: string) {
    switch (key) {
      case "name":
        return item.name;
      case "status":
        return <span className={item.isActive ? "cld-tag is-ok" : "cld-tag is-off"}>{item.isActive ? "Aktif" : "Pasif"}</span>;
      case "actions":
        return <RowActionsMenu label={`${item.name} ilçe işlemleri`} row={{ id: item.id }} actions={[
          { id: "edit", label: "Düzenle", icon: Pencil, visible: () => true, disabled: () => null, run: () => onEdit(item) },
          { id: "toggle", label: item.isActive ? "Pasife al" : "Etkinleştir", icon: Power, visible: () => true,
            disabled: () => busy ? "İşleniyor…" : null, run: () => onToggle(item) },
        ]} />;
      default:
        return null;
    }
  }
  return (
    <div className="cld-grid" aria-busy={loading}>
      <AdvancedDataGrid
        className="customer-table"
        gridId="customer-districts"
        {...screenViewGridDefaults(visibleFields, (field) => (field.key === "actions" ? 112 : field.key === "status" ? 160 : 390))}
        externalPagination
        fillColumns
        hideSearch
        hideExport
        hideExportCommand
        hidePivot
        enableRowSelection={false}
        toolbarContainer={toolbarContainer}
        exportActionsRef={exportActionsRef}
        aria-label="İlçeler"
      >
        <thead>
          <tr>
            {visibleFields.map((field) => (
              <th key={field.key} data-grid-utility={field.key === "actions" ? "menu" : undefined}>{field.label}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {districts.map((item) => (
            <tr key={item.id} className={item.isActive ? undefined : "cld-inactive-row"}>
              {visibleFields.map((field) => (
                <td key={field.key} className={`cld-district-cell--${field.key}`}>{renderCell(item, field.key)}</td>
              ))}
            </tr>
          ))}
          {!loading && districts.length === 0 && (
            <tr>
              <td colSpan={Math.max(visibleFields.length, 1)} className="table-empty">
                {emptyMessage}
              </td>
            </tr>
          )}
        </tbody>
      </AdvancedDataGrid>
    </div>
  );
}
