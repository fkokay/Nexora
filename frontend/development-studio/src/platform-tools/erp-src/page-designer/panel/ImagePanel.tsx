import type { ReactNode } from "react";
import { ComponentPanel, LegacySettings, componentDisplayName } from "./ComponentPanel";
import { AppearanceSection } from "./AppearanceSection";
import type { FieldToken } from "./consultantText";
import type { ModelComponent, ModelDefinition } from "./listPanelModel";
import { IMAGE_ADDRESS_INVALID, imageAddressProblem, imageOf, setImageAddress, setImageDescription, setImageHeight, type ImageSize } from "./imagePanelModel";
import { setHideOnMobile } from "./textPanelModel";

/** Panelin yazdığı özellikler ve ortak olanlar; ötekiler "Eski ayarlar" altında salt okunur görünür. */
export const IMAGE_KNOWN = new Set(["value", "title", "height", "slot", "visibleWhen", "hideOnMobile"]);
const HEIGHTS: [string, ImageSize][] = [["Küçük", "small"], ["Orta", "medium"], ["Büyük", "large"]];

export type ImagePanelProps = {
  component: ModelComponent; definition: ModelDefinition;
  /** Listenin veri kaynağının kolonları (`fieldTokens`); "Kayıttaki resim" bunlardan seçer. */
  tokens: FieldToken[]; disabled?: boolean;
  onChange: (next: ModelDefinition) => void; onRename: (name: string) => void; visibility?: ReactNode;
  /** Ad bölümünün altındaki "Yeri" seçimi (ek alanlarda). */
  place?: ReactNode;
};

export function ImagePanel({ component, definition, disabled, onChange, onRename, visibility, place }: ImagePanelProps) {
  const image = imageOf(component);
  const problem = imageAddressProblem(image.address);
  const what = <>
    <label className="cpanel-row">Görselin adresi<input className="cpanel-txt" aria-label="Görselin adresi" disabled={disabled} value={image.address}
        onChange={(event) => onChange(setImageAddress(definition, component.id, event.target.value))}/></label>
    {problem && <p className="cpanel-warn" role="status">{IMAGE_ADDRESS_INVALID}</p>}
  </>;
  const basics = <>
    <div className="cpanel-q">Yükseklik</div>
    <div className="cpanel-seg" role="group" aria-label="Yükseklik">{HEIGHTS.map(([label, value]) =>
      <button type="button" key={value} className={image.height === value ? "on" : ""} aria-pressed={image.height === value} disabled={disabled}
        onClick={() => onChange(setImageHeight(definition, component.id, value))}>{label}</button>)}</div>
    <label className="cpanel-row">Açıklama (erişilebilirlik için)<input className="cpanel-txt" aria-label="Açıklama" disabled={disabled} value={image.description}
      onChange={(event) => onChange(setImageDescription(definition, component.id, event.target.value))}/></label>
  </>;
  const appearance = <AppearanceSection visibility={visibility} disabled={disabled} hideOnMobile={component.props.hideOnMobile === true}
    onHideOnMobile={(hide) => onChange(setHideOnMobile(definition, component.id, hide))}/>;
  return <ComponentPanel name={component.name ?? ""} displayName={componentDisplayName(component.type, component.props)} namePlaceholder="Görsel" nameReadOnly onRename={onRename} place={place} whatTitle="Görsel nereden?" what={what} basicsTitle="Boyut" basics={basics}
    actions={<p className="cpanel-note">Bu bileşenin eylemi yok.</p>} appearance={appearance}>
    <LegacySettings props={component.props} known={IMAGE_KNOWN}/>
  </ComponentPanel>;
}
