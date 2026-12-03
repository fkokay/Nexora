import { useEffect, useMemo, useState } from "react";
import { api } from "./erpApi";
import { localizedText } from "./locale";
import { ListPageHeader } from "./list-page/ListPageHeader";
import "./list-page/list-page-v2.css";
import "./reports.css";

type Item = { id: string; group: string; page: string; label: string; englishLabel: string };
export default function ReadyReportsPage({ token, onNavigate }: { token: string; onNavigate: (page: string) => void }) {
  const [items, setItems] = useState<Item[]>([]); const [query, setQuery] = useState(""); const [error, setError] = useState(""); const en = localStorage.getItem("aierp.locale") === "en";
  useEffect(() => { let alive = true; void api<Item[]>("/api/reports/ready-catalog", token).then(value => { if (alive) setItems(value); }).catch(e => { if (alive) setError((e as Error).message); }); return () => { alive = false; }; }, [token]);
  const filtered = useMemo(() => items.filter(item => `${item.group} ${item.label} ${item.englishLabel}`.toLocaleLowerCase(en ? "en" : "tr").includes(query.trim().toLocaleLowerCase(en ? "en" : "tr"))), [items, query, en]);
  const groups = [...new Set(filtered.map(x => x.group))];
  return <main className="list-v2 ready-reports-page"><ListPageHeader title={localizedText("Hazır raporlar", "Ready-made reports")} description={localizedText("Erişim izniniz bulunan standart modül raporlarını tek yerde bulun.", "Find standard module reports available to your account in one place.")} count={filtered.length} countLabel={localizedText("rapor", "reports")} />
    <div className="ready-reports-toolbar"><label>{localizedText("Rapor ara", "Search reports")}<input type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={localizedText("Ad veya modül", "Name or module")} /></label><button className="secondary" type="button" onClick={() => onNavigate("reports")}>{localizedText("Rapor oluşturucu", "Report builder")}</button></div>
    {error && <div role="alert" className="alert inline-alert">{error}</div>}
    {groups.map(group => <section className="ready-report-group" key={group}><h2>{group}</h2><div>{filtered.filter(item => item.group === group).map(item => <button key={item.id} type="button" onClick={() => onNavigate(item.page)}><span>{en ? item.englishLabel : item.label}</span><small>{group}</small></button>)}</div></section>)}
    {!filtered.length && !error && <p className="ready-reports-empty">{localizedText("Eşleşen erişilebilir rapor bulunamadı.", "No accessible reports match your search.")}</p>}
  </main>;
}
