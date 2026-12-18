export const depreciationParameterFields: ReadonlyArray<{ id: string; label: string; placeholder?: string; help: string; switch?: boolean }> = [
  { id: "donem", label: "Hedef dönem", help: "Ayın ilk gününü seçin. Gelecek ay seçilemez." },
  { id: "kategori", label: "Kategori (isteğe bağlı)", placeholder: "Kategori girin", help: "Boşsa tüm kategoriler değerlendirilir." },
  { id: "gerileriAl", label: "Geçmişte eksik kalan ayları da dahil et", help: "Açıkken eksik aylar önizlemeye eklenir. Kapalıyken önceki aylarda eksiği olan kıymetler atlanır.", switch: true },
  { id: "aciklama", label: "Fiş açıklaması (isteğe bağlı)", help: "Boşsa fişin ayına göre otomatik açıklama kullanılır." },
];

type FormComponent = { type: string; props?: Record<string, unknown> };

/** Only restyle the exact read-only parameter modal; leave changing definitions on their generic renderer. */
export function matchesDepreciationParametersForm(card: FormComponent | undefined, inputs: Readonly<Record<string, FormComponent>>): boolean {
  const knownIds = ["donem", "gerileriAl", "kategori", "aciklama", "islemAnahtari"];
  const owned = card?.props?.inputs;
  if (card?.type !== "formCard" || !Array.isArray(owned) || owned.length !== knownIds.length || !knownIds.every(id => owned.includes(id))) return false;
  return inputs.donem?.props?.inputType === "date" && inputs.donem.props.required === true
    && inputs.gerileriAl?.props?.inputType === "checkbox"
    && inputs.kategori?.props?.inputType === "text" && inputs.kategori.props.maxLength === 80
    && inputs.aciklama?.props?.inputType === "text" && inputs.aciklama.props.maxLength === 200
    && inputs.islemAnahtari?.props?.hidden === true && inputs.islemAnahtari.props.autoId === true;
}
