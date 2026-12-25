import React, { useEffect, useMemo, useRef, useState } from "react";
import { FileSpreadsheet, Pencil, Plus, Power, SlidersHorizontal } from "lucide-react";
import type { GridExportActions } from "./AdvancedDataGrid";
import { api } from "./erpApi";
import type * as AppTypes from "./erp-types";
import { CustomerLocationDefinitionsFeedback } from "./customer-location-definitions/components/CustomerLocationDefinitionsFeedback";
import {
  DistrictForm,
  DistrictGrid,
  defaultDistrictFields,
} from "./customer-location-definitions/components/DistrictSection";
import { ProvinceForm } from "./customer-location-definitions/components/ProvinceSection";
import { ProvinceList, type ProvinceStatusFilter } from "./customer-location-definitions/components/ProvinceList";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { useListWorkspaceHeight } from "./page-templates/useListWorkspaceHeight";
import { RowActionsMenu } from "./page-templates/RowActionsMenu";
import { LocationFilters } from "./customer-location-definitions/components/LocationFilters";
import { PageCommandsSlot } from "./commands/PageCommandsSlot";
import type { PageCommands } from "./commands/types";
import "./operational-definitions.css";
import "./list-page/action-bar-list-pages.css";
import "./customer-location-definitions/location-definitions-list-v2.css";
type CustomerLocationDefinitions = AppTypes.CustomerLocationDefinitions;
type CustomerLocationProvinceView = AppTypes.CustomerLocationProvinceView;
type TurkeyDistrictOption = AppTypes.TurkeyDistrictOption;
type TurkeyLocationOption = AppTypes.TurkeyLocationOption;
type BuiltInScreenLayoutField = AppTypes.BuiltInScreenLayoutField;

export function CustomerLocationDefinitionsPage({ token }: { token: string }) {
  const workspaceRef = useRef<HTMLDivElement>(null);
  useListWorkspaceHeight(workspaceRef, true);
  const [definitions, setDefinitions] = useState<CustomerLocationDefinitions>({
    provinces: [],
    districts: [],
  });
  const [selectedProvinceId, setSelectedProvinceId] = useState(0);
  const [provinceQuery, setProvinceQuery] = useState("");
  const [provinceStatus, setProvinceStatus] = useState<ProvinceStatusFilter>("all");
  const [dialog, setDialog] = useState<"province" | "district" | null>(null);
  const [districtToolsSlot, setDistrictToolsSlot] = useState<HTMLDivElement | null>(null);
  const [districtToolsOpen, setDistrictToolsOpen] = useState(false);
  const [districtStatus, setDistrictStatus] = useState<ProvinceStatusFilter>("all");
  const districtExport = useRef<GridExportActions | null>(null);
  const [provinceEditingId, setProvinceEditingId] = useState<number | null>(
      null,
    ),
    [provinceName, setProvinceName] = useState(""),
    [provinceActive, setProvinceActive] = useState(true);
  const [districtEditingId, setDistrictEditingId] = useState<number | null>(
      null,
    ),
    [districtProvinceId, setDistrictProvinceId] = useState(""),
    [districtName, setDistrictName] = useState(""),
    [districtActive, setDistrictActive] = useState(true),
    [districtQuery, setDistrictQuery] = useState("");
  const [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  // The province column is a fixed list (name, Pasif tag, district count); the district grid keeps its screen view.
  const [districtFields, setDistrictFields] = useState<
    BuiltInScreenLayoutField[]
  >(defaultDistrictFields);
  useEffect(() => {
    let active = true;
    api<{ fields: BuiltInScreenLayoutField[] }>(
      "/api/screen-views/customer-districts/active",
      token,
    )
      .then((view) => {
        if (active && view.fields?.length) setDistrictFields(view.fields);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token]);
  async function load() {
    setLoading(true);
    try {
      const data = await api<CustomerLocationDefinitions>(
        "/api/location-definitions/admin",
        token,
      );
      setDefinitions(data);
      setSelectedProvinceId((current) =>
        data.provinces.some((item) => item.id === current)
          ? current
          : (data.provinces[0]?.id ?? 0),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [token]);
  function resetProvince() {
    setProvinceEditingId(null);
    setProvinceName("");
    setProvinceActive(true);
  }
  function resetDistrict(provinceId = selectedProvinceId) {
    setDistrictEditingId(null);
    setDistrictName("");
    setDistrictActive(true);
    setDistrictProvinceId(provinceId ? String(provinceId) : "");
  }
  async function saveProvince(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<CustomerLocationProvinceView>(
        provinceEditingId
          ? `/api/location-definitions/provinces/${provinceEditingId}`
          : "/api/location-definitions/provinces",
        token,
        {
          method: provinceEditingId ? "PUT" : "POST",
          body: JSON.stringify({
            name: provinceName,
            isActive: provinceActive,
          }),
        },
      );
      setNotice(
        provinceEditingId ? "İl tanımı güncellendi." : "İl tanımı oluşturuldu.",
      );
      setSelectedProvinceId(result.id);
      setDistrictProvinceId(String(result.id));
      resetProvince();
      setDialog(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function saveDistrict(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await api<TurkeyDistrictOption>(
        districtEditingId
          ? `/api/location-definitions/districts/${districtEditingId}`
          : "/api/location-definitions/districts",
        token,
        {
          method: districtEditingId ? "PUT" : "POST",
          body: JSON.stringify({
            provinceId: Number(districtProvinceId),
            name: districtName,
            isActive: districtActive,
          }),
        },
      );
      setNotice(
        districtEditingId
          ? "İlçe tanımı güncellendi."
          : "İlçe tanımı oluşturuldu.",
      );
      if (result.provinceId !== selectedProvinceId) selectProvince(result.provinceId);
      resetDistrict(result.provinceId);
      setDialog(null);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function toggleProvince(item: TurkeyLocationOption) {
    setBusy(true);
    setError("");
    try {
      await api<CustomerLocationProvinceView>(
        `/api/location-definitions/provinces/${item.id}`,
        token,
        {
          method: "PUT",
          body: JSON.stringify({ name: item.name, isActive: !item.isActive }),
        },
      );
      setNotice(
        item.isActive
          ? "İl tanımı pasife alındı."
          : "İl tanımı etkinleştirildi.",
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function toggleDistrict(item: TurkeyDistrictOption) {
    setBusy(true);
    setError("");
    try {
      await api<TurkeyDistrictOption>(
        `/api/location-definitions/districts/${item.id}`,
        token,
        {
          method: "PUT",
          body: JSON.stringify({
            provinceId: item.provinceId,
            name: item.name,
            isActive: !item.isActive,
          }),
        },
      );
      setNotice(
        item.isActive
          ? "İlçe tanımı pasife alındı."
          : "İlçe tanımı etkinleştirildi.",
      );
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const selectedProvince = definitions.provinces.find(
    (item) => item.id === selectedProvinceId,
  );
  const selectedDistricts = definitions.districts.filter(
    (item) => item.provinceId === selectedProvinceId,
  );
  const visibleDistricts = selectedDistricts.filter((item) =>
    (districtStatus === "all" || item.isActive === (districtStatus === "active")) &&
    item.name.toLocaleLowerCase("tr-TR").includes(districtQuery.trim().toLocaleLowerCase("tr-TR")));
  const visibleProvinces = definitions.provinces.filter(
    (item) =>
      (provinceStatus === "all" ||
        item.isActive === (provinceStatus === "active")) &&
      item.name
        .toLocaleLowerCase("tr-TR")
        .includes(provinceQuery.toLocaleLowerCase("tr-TR")),
  );
  const districtCounts = useMemo(() => {
    const counts = new Map<number, number>();
    for (const item of definitions.districts)
      counts.set(item.provinceId, (counts.get(item.provinceId) ?? 0) + 1);
    return counts;
  }, [definitions.districts]);

  // Yeni il / Yeni ilçe / Düzenle open a small dialog; the lists stay in view behind it.
  function openNewProvince() {
    resetProvince();
    setError("");
    setDialog("province");
  }
  function openEditProvince(item: CustomerLocationProvinceView) {
    setProvinceEditingId(item.id);
    setProvinceName(item.name);
    setProvinceActive(item.isActive);
    setError("");
    setDialog("province");
  }
  function openNewDistrict() {
    resetDistrict();
    setError("");
    setDialog("district");
  }
  function openEditDistrict(item: TurkeyDistrictOption) {
    setDistrictEditingId(item.id);
    setDistrictProvinceId(String(item.provinceId));
    setDistrictName(item.name);
    setDistrictActive(item.isActive);
    setError("");
    setDialog("district");
  }
  function closeDialog() {
    if (busy) return;
    if (dialog === "province") resetProvince();
    else resetDistrict();
    setError("");
    setDialog(null);
  }

  function selectProvince(id: number) {
    setSelectedProvinceId(id);
    setDistrictProvinceId(String(id));
    setDistrictQuery("");
    setDistrictStatus("all");
  }

  // Use the shell commands so keyboard shortcuts still work and Excel uses the same rows as the visible grid.
  const canExportDistricts = !loading && visibleDistricts.length > 0;
  const exportDistricts = () => { if (canExportDistricts) void districtExport.current?.exportExcel(); };
  const commands: PageCommands = {
    refresh: { run: load, disabledReason: busy || loading ? "İşleniyor…" : undefined },
    export: { run: exportDistricts, disabledReason: canExportDistricts ? undefined : "Aktarılacak ilçe yok" },
  };

  return (
    <div className="customer-location-definitions-page list-v2 cld-v2">
      {!dialog && <PageCommandsSlot commands={commands} />}
      <div className="cld-workspace" inert={dialog !== null || undefined}>
      <ListPageHeader className="cld-heading" title="Adres Tanımları" />
      <CustomerLocationDefinitionsFeedback
        error={dialog ? "" : error}
        notice={notice}
        onDismissError={() => setError("")}
        onDismissNotice={() => setNotice("")}
      />
      <div className="cld-layout" ref={workspaceRef}>
        <ProvinceList
          provinces={visibleProvinces}
          totalCount={definitions.provinces.length}
          districtCounts={districtCounts}
          selectedProvinceId={selectedProvinceId}
          selectedProvinceName={selectedProvince?.name}
          loading={loading}
          query={provinceQuery}
          status={provinceStatus}
          onQueryChange={setProvinceQuery}
          onStatusChange={setProvinceStatus}
          onSelect={selectProvince}
          onNew={openNewProvince}
        />
        <section className="cld-section cld-districts" data-nx-search-scope aria-labelledby="cld-districts-title">
          <header className="cld-section-head">
            <div className="cld-section-title">
              <h2 id="cld-districts-title">
                {selectedProvince ? `${selectedProvince.name} ilçeleri` : "İlçeler"}
              </h2>
              <span className="cld-count">{selectedDistricts.length} ilçe</span>
            </div>
          </header>
          <div className="cld-district-toolbar" role="group" aria-label="İlçe işlem çubuğu">
            <LocationFilters query={districtQuery} status={districtStatus} searchLabel="İlçe ara" searchPlaceholder="İlçe adına göre ara"
              statusLabel="İlçe durumu" resetLabel="İlçe filtrelerini sıfırla" onQueryChange={setDistrictQuery} onStatusChange={setDistrictStatus} />
            <div className="cld-head-actions">
              <button type="button" className="secondary small-button" onClick={exportDistricts}
                disabled={!canExportDistricts} title={canExportDistricts ? undefined : "Aktarılacak ilçe yok"}>
                <FileSpreadsheet size={15} aria-hidden="true" /> Excel
              </button>
            {selectedProvince && (
              <>
                <button type="button" className="primary small-button" onClick={openNewDistrict}>
                  <Plus size={17} aria-hidden="true" /> Yeni ilçe
                </button>
                <RowActionsMenu label={`${selectedProvince.name} il işlemleri`} row={{ id: selectedProvince.id }} actions={[
                  { id: "edit-province", label: "İli düzenle", icon: Pencil, visible: () => true, disabled: () => null, run: () => openEditProvince(selectedProvince) },
                  { id: "toggle-province", label: selectedProvince.isActive ? "İli pasife al" : "İli etkinleştir", icon: Power, visible: () => true,
                    disabled: () => busy ? "İşleniyor…" : null, run: () => toggleProvince(selectedProvince) },
                  { id: "district-tools", label: districtToolsOpen ? "Tablo araçlarını gizle" : "Tablo araçları", icon: SlidersHorizontal, visible: () => true,
                    disabled: () => null, run: () => setDistrictToolsOpen((open) => !open) },
                ]} />
              </>
            )}
            </div>
          </div>
          <div ref={setDistrictToolsSlot} className="cld-advanced-tools" hidden={!districtToolsOpen} />
          <DistrictGrid
            key={selectedProvinceId}
            districts={visibleDistricts}
            loading={loading}
            busy={busy}
            onEdit={openEditDistrict}
            onToggle={(item) => void toggleDistrict(item)}
            fields={districtFields}
            toolbarContainer={districtToolsSlot}
            exportActionsRef={districtExport}
            emptyMessage={
              !selectedProvince
                ? "İlçeleri görmek için bir il seçin."
                : selectedDistricts.length
                  ? "Arama ve filtreyle eşleşen ilçe yok."
                  : "Bu ile henüz ilçe eklenmedi."
            }
          />
          <footer className="cld-district-footer" aria-live="polite">{visibleDistricts.length} ilçe gösteriliyor</footer>
        </section>
      </div>
      </div>
      {dialog && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDialog();
          }}
        >
          <div
            className="modal cld-modal sales-rf-host"
            role="dialog"
            aria-modal="true"
            aria-label={dialog === "province" ? "İl tanımı" : "İlçe tanımı"}
          >
            {dialog === "province" ? (
              <ProvinceForm
                editingId={provinceEditingId}
                name={provinceName}
                active={provinceActive}
                busy={busy}
                error={error}
                onDismissError={() => setError("")}
                onNameChange={setProvinceName}
                onActiveChange={setProvinceActive}
                onSubmit={saveProvince}
                onCancel={closeDialog}
                districtCount={provinceEditingId == null ? undefined : definitions.districts.filter((item) => item.provinceId === provinceEditingId).length}
                onOpenDistricts={() => {
                  if (provinceEditingId != null) selectProvince(provinceEditingId);
                  closeDialog();
                }}
              />
            ) : (
              <DistrictForm
                provinces={definitions.provinces}
                editingId={districtEditingId}
                provinceId={districtProvinceId || String(selectedProvinceId || "")}
                name={districtName}
                active={districtActive}
                busy={busy}
                error={error}
                onDismissError={() => setError("")}
                onProvinceIdChange={setDistrictProvinceId}
                onNameChange={setDistrictName}
                onActiveChange={setDistrictActive}
                onSubmit={saveDistrict}
                onCancel={closeDialog}
                onOpenProvince={(id) => {
                  selectProvince(id);
                  closeDialog();
                }}
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}
