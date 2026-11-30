import type { ReactNode } from "react";
import { localizedText } from "../../locale";
import { RecordDetailPanel } from "../../list-page/RecordDetailPanel";
import type { MarketplaceModule } from "../types";

type Props = { item: MarketplaceModule | null; invokePanel?: ReactNode; onClose?: () => void };

export function MarketplaceModuleInspector({ item, invokePanel, onClose = () => {} }: Props) {
  if (!item) {
    return <aside className="marketplace-inspector" aria-label={localizedText("Seçili modül ayrıntısı", "Selected module details")}>
      <div className="marketplace-empty">{localizedText("Ayrıntıyı görmek için modül seçin.", "Select a module to see its details.")}</div>
    </aside>;
  }

  return <RecordDetailPanel ariaLabel={localizedText("Seçili modül ayrıntısı", "Selected module details")} className="marketplace-inspector"
    code={item.moduleCode} kind={localizedText("ERP modülü", "ERP module")} title={item.manifest?.displayName || item.moduleCode}
    tags={<><span>{item.isActivated ? localizedText("Kurulu", "Installed") : localizedText("Kurulu değil", "Not installed")}</span><span>{item.runtimeStatus}</span></>}
    metrics={[{ label: localizedText("Sürüm", "Version"), value: item.version }, { label: localizedText("Bağımlılık", "Dependency"), value: item.manifest?.dependencies.length ?? 0, unit: localizedText("modül", "modules") }]}
    facts={[
      { label: localizedText("Yayıncı", "Publisher"), value: item.manifest?.publisher || item.publisher },
      { label: localizedText("Uyumluluk", "Compatibility"), value: item.manifest?.minimumPlatformVersion ? `ERP ${item.manifest.minimumPlatformVersion}` : undefined },
      { label: localizedText("Son güncelleme", "Last updated"), value: item.publishedAt ? new Date(item.publishedAt).toLocaleDateString() : undefined },
    ]} onClose={onClose}>
    {!!item.manifest?.dependencies.length && <section>
      <b>{localizedText("Bağımlılıklar", "Dependencies")}</b>
      <ul>{item.manifest.dependencies.map((dependency) => <li key={dependency.moduleCode}>{dependency.moduleCode} ≥ {dependency.minimumVersion}</li>)}</ul>
    </section>}
    {!!item.manifest?.permissions.length && <section>
      <b>{localizedText("İzin kapsamı", "Permission scope")}</b>
      <ul>{item.manifest.permissions.map((permission) => <li key={permission.code}><code>{permission.code}</code><small>{permission.description}</small></li>)}</ul>
    </section>}
    {invokePanel}
  </RecordDetailPanel>;
}
