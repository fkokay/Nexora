import { useState } from "react";
import { ChevronDown, ChevronRight, Code2, Copy, Search } from "lucide-react";
import { insertIntoLastBindingField, type BindingSuggestion } from "./BindingInput";

/** Grupların gösterim sırası ve grup boşken ne yapılması gerektiğini anlatan ipucu. */
const GROUPS: { key: string; title: string; empty: string }[] = [
  { key: "Oturum", title: "Oturum", empty: "" },
  { key: "Sayılar", title: "Sayılar", empty: "Rapor kaynakları yüklenemedi." },
  { key: "Girişler", title: "Girişler", empty: "Bir giriş kutusuna Ad verin; değeri burada kullanılabilir." },
  { key: "Sorgular", title: "Sorgular", empty: "Sorgular sekmesinden bir okuma sorgusu ya da ERP işlemi ekleyin; sonuçları burada görünür." },
  { key: "Izgarada seçili satır", title: "Seçili satır", empty: "Sorguya bağlı bir ızgaraya Ad verin; seçilen satırın sütunları burada görünür." },
  // Faz B kökleri: düzenlenebilir tablo, özel alanlar bloğu, pencere, düğmenin gerekçe yanıtı ve kayıt dizisi (onceki).
  { key: "Düzenlenebilir tablolar", title: "Düzenlenebilir tablolar", empty: "Sayfaya bir düzenlenebilir tablo ekleyin; satırları ve eklenen/silinen satırları burada görünür." },
  { key: "Özel alanlar", title: "Özel alanlar", empty: "Sayfaya bir özel alanlar bloğu ekleyin; değerleri burada kullanılabilir." },
  { key: "Pencereler", title: "Pencereler", empty: "Bir Pencere bileşenine Ad verin; açık olma durumu burada kullanılabilir." },
  { key: "Düğmeler", title: "Düğmeler", empty: "Adlı bir düğmede gerekçe sorusu tanımlayın; yanıt burada kullanılabilir." },
  { key: "Sayfa", title: "Sayfa parametreleri", empty: "Bu sayfa başka bir sayfanın “Sayfa aç” düğmesiyle açılınca parametreler burada görünür." },
  { key: "Kayıt dizisi", title: "Kayıt dizisi", empty: "Kayıt dizisi adımında önceki adımın sonucu kullanılabilir." },
];

/** `embedded`: sol paneldeki bölümün içinde başlıksız çizilir (bölüm başlığı ve sayısı panelindir). */
type Props = { suggestions: BindingSuggestion[]; disabled?: boolean; embedded?: boolean };

/**
 * Sayfada kullanılabilen tüm {{değişken}} ifadelerinin görünür listesi. Tıklanan ifade son odaklanılan
 * metin alanına imlecin olduğu yere eklenir; düzenlenebilir bir alan yoksa panoya kopyalanır.
 */
export default function VariablesPanel({ suggestions, disabled = false, embedded = false }: Props) {
  const [open, setOpen] = useState(true);
  const [search, setSearch] = useState("");
  const [closed, setClosed] = useState<Record<string, boolean>>({ "Sayılar": true });
  const [notice, setNotice] = useState("");
  const [advanced, setAdvanced] = useState(false);
  const term = search.trim().toLowerCase();
  const visible = term ? suggestions.filter((item) => item.path.toLowerCase().includes(term) || item.detail.toLowerCase().includes(term)) : suggestions;

  const use = async (path: string) => {
    const expression = `{{${path}}}`;
    if (!disabled && insertIntoLastBindingField(expression)) { setNotice(`${expression} eklendi.`); return; }
    try { await navigator.clipboard.writeText(expression); setNotice(`${expression} panoya kopyalandı; bir metin alanına yapıştırın.`); }
    catch { setNotice(`Bir metin alanına ${expression} yazın.`); }
  };

  const content = <>
      <p className="pd-binding-note">Bir alanı seçince bağlama eklenir; alan seçili değilse panoya kopyalanır.</p>
      <button type="button" className="pd-variable-advanced" aria-expanded={advanced} onClick={() => setAdvanced((value) => !value)}><Code2 size={13}/>{advanced ? "Gelişmişi gizle" : "Gelişmiş ifadeleri göster"}</button>
      <label className="pd-search"><Search size={13}/><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Değişken ara" aria-label="Değişken ara"/></label>
      {GROUPS.map((group) => {
        const items = visible.filter((item) => (item.group ?? "Oturum") === group.key);
        if (term && items.length === 0) return null;
        const isClosed = !term && closed[group.key];
        return <div className="pd-variable-group" key={group.key}>
          <button type="button" className="pd-variable-group-head" aria-expanded={!isClosed} onClick={() => setClosed((value) => ({ ...value, [group.key]: !value[group.key] }))}>
            {isClosed ? <ChevronRight size={12}/> : <ChevronDown size={12}/>}{group.title}<span>{items.length}</span>
          </button>
          {!isClosed && (items.length === 0
            ? <p className="pd-variable-empty">{group.empty}</p>
            : <ul>{items.map((item) => <li key={item.path}>
              <button type="button" onMouseDown={(event) => event.preventDefault()} onClick={() => void use(item.path)} title="Alanı seçili metin alanına ekle veya panoya kopyala">
                <b>{fieldLabel(item.path)}</b><small>{item.detail}</small>{advanced && <code>{`{{${item.path}}}`}</code>}<Copy size={12}/>
              </button>
            </li>)}</ul>)}
        </div>;
      })}
      {notice && <p className="pd-variable-notice" role="status">{notice}</p>}
  </>;
  if (embedded) return <div className="pd-variables pd-variables-body is-embedded">{content}</div>;
  return <section className="pd-inspector-section pd-variables">
    <button type="button" className="pd-inspector-section-toggle" aria-expanded={open} onClick={() => setOpen((value) => !value)}>
      {open ? <ChevronDown size={14}/> : <ChevronRight size={14}/>}Kullanılabilir değişkenler<span className="pd-count">{suggestions.length}</span>
    </button>
    {open && <div className="pd-variables-body">{content}</div>}
  </section>;
}

function fieldLabel(path: string): string {
  const last = path.split(".").at(-1) ?? path;
  const labels: Record<string, string> = { name: "Ad", code: "Kod", id: "Kimlik", value: "Değer", label: "Etiket", title: "Başlık", quantity: "Miktar", balance: "Bakiye", page: "Sayfa", pageSize: "Sayfa boyutu", pageNumber: "Sayfa numarası", warehouseId: "Depo", search: "Arama metni", status: "Durum", company: "Firma", currency: "Para birimi", createdAt: "Oluşturulma tarihi", updatedAt: "Güncellenme tarihi" };
  return labels[last] ?? last.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (char) => char.toLocaleUpperCase("tr-TR"));
}
