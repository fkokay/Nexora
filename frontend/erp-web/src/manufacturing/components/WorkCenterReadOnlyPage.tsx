import { useContext, useLayoutEffect, useState } from "react";
import { authenticatedFetch } from "../../authApi";
import { ViewActiveContext } from "../../commands/CommandProvider";
import { PageCommandsSlot } from "../../commands/PageCommandsSlot";
import { DocumentSurface } from "../../document-page/DocumentSurface";
import { recordIdOf, requestClosePage, usePageParams } from "../../pageNavigation";
import { WORK_CENTER_LIST, WORK_CENTER_LIST_API, WORK_CENTER_VIEW, WORK_CENTER_VIEW_TITLE, workCenterFromList, type WorkCenter } from "../workCenterView";
import "./work-center-read-only.css";

type State = { id: string; token: string; kind: "loading" | "denied" | "missing" | "error" }
  | { id: string; token: string; kind: "ready"; center: WorkCenter };

const weekdays = [["Pazartesi", 1], ["Salı", 2], ["Çarşamba", 3], ["Perşembe", 4], ["Cuma", 5], ["Cumartesi", 6], ["Pazar", 0]] as const;
const number = new Intl.NumberFormat("tr-TR", { maximumFractionDigits: 2 });
const amount = new Intl.NumberFormat("tr-TR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const time = (minutes: number) => Number.isInteger(minutes) && minutes >= 0 && minutes <= 1440
  ? `${String(Math.floor(minutes / 60)).padStart(2, "0")}:${String(minutes % 60).padStart(2, "0")}`
  : "—";

export default function WorkCenterReadOnlyPage({ token, navigate }: { token: string; navigate: (page: string, label?: string) => void }) {
  const id = recordIdOf(usePageParams(WORK_CENTER_VIEW).id);
  const active = useContext(ViewActiveContext);
  const [state, setState] = useState<State | null>(null);
  const [revision, setRevision] = useState(0);
  const current = state?.id === id && state.token === token ? state : null;
  // Clear retained data before paint when returning to the tab or changing the exact record/session.
  useLayoutEffect(() => {
    if (!id || !active) return;
    const ctrl = new AbortController();
    const update = (next: State) => { if (!ctrl.signal.aborted) setState(next); };
    setState({ id, token, kind: "loading" });
    void (async () => {
      // Let React cancel a speculative effect before it starts an unnecessary network read.
      await Promise.resolve();
      if (ctrl.signal.aborted) return;
      try {
        const response = await authenticatedFetch(WORK_CENTER_LIST_API, token, {
          signal: ctrl.signal, cache: "no-store", headers: { Authorization: `Bearer ${token}` },
        });
        if (response.status === 401 || response.status === 403) { update({ id, token, kind: "denied" }); return; }
        if (response.status === 404) { update({ id, token, kind: "missing" }); return; }
        if (!response.ok) { update({ id, token, kind: "error" }); return; }
        const center = workCenterFromList(await response.json(), id);
        update(center ? { id, token, kind: "ready", center } : { id, token, kind: "missing" });
      } catch {
        update({ id, token, kind: "error" });
      }
    })();
    return () => ctrl.abort();
  }, [active, id, revision, token]);

  const center = current?.kind === "ready" ? current.center : null;
  const loading = !!id && (!current || current.kind === "loading");
  const away = () => {
    navigate(WORK_CENTER_LIST);
    requestClosePage(WORK_CENTER_VIEW);
  };
  const hourly = center ? center.laborCostPerHourBase + center.overheadCostPerHourBase : 0;
  const workingDays = center ? weekdays.filter(([, bit]) => (center.workingDaysMask & (1 << bit)) !== 0).map(([day]) => day) : [];
  return <>
    <PageCommandsSlot commands={{
      new: { hidden: true }, save: { hidden: true }, open: { hidden: true }, view: { hidden: true },
      delete: { hidden: true }, filter: { hidden: true }, export: { hidden: true }, print: { hidden: true },
      refresh: { disabledReason: !id ? "Önce bir iş merkezi seçin." : loading ? "İş merkezi yükleniyor." : undefined,
        run: () => { if (id && !loading) setRevision(value => value + 1); } },
    }} />
    <DocumentSurface variant="detail" className="work-center-read-only" title={WORK_CENTER_VIEW_TITLE}
      subtitle={center ? <>{center.name} · {center.code}</> : undefined}
      status={center ? { label: center.isActive ? "Etkin" : "Devre dışı", tone: center.isActive ? "success" : "neutral" } : undefined}
      meta={<span>Salt okunur</span>} onClose={away}>
      {!id ? <p className="wc-view-message" role="status">İş Merkezleri listesinden görüntülenecek kaydı seçin.</p> :
        loading ? <p className="wc-view-message" role="status">İş merkezi yükleniyor…</p> :
        current?.kind === "denied" ? <p className="wc-view-message" role="alert">İş merkezini görüntüleme yetkiniz yok.</p> :
        current?.kind === "missing" ? <p className="wc-view-message" role="status">İş merkezi bulunamadı veya artık listede yer almıyor.</p> :
        current?.kind === "error" ? <p className="wc-view-message" role="alert">İş merkezi yüklenemedi. Yenile ile tekrar deneyin.</p> : null}
      {center && <div className="wc-view-layout">
        <section className="wc-view-sheet" aria-label="İş merkezi bilgileri">
          <h2>İş merkezi bilgileri</h2>
          <dl>
            <div><dt>İş merkezi adı</dt><dd>{center.name}</dd></div>
            <div><dt>Kod</dt><dd>{center.code}</dd></div>
            <div><dt>Günlük kapasite</dt><dd>{number.format(center.capacityMinutesPerDay)} dk</dd></div>
            <div><dt>Vardiya</dt><dd>{time(center.shiftStartMinuteOfDay)} – {time(center.shiftEndMinuteOfDay)}</dd></div>
            <div className="wc-view-wide"><dt>Çalışma günleri</dt><dd>{workingDays.join(", ") || "—"}</dd></div>
          </dl>
        </section>
        <section className="wc-view-sheet" aria-label="İş merkezi maliyetleri">
          <h2>Maliyetler</h2>
          <dl>
            <div><dt>İşçilik / saat</dt><dd>{amount.format(center.laborCostPerHourBase)}</dd></div>
            <div><dt>Genel gider / saat</dt><dd>{amount.format(center.overheadCostPerHourBase)}</dd></div>
            <div><dt>Saatlik toplam maliyet</dt><dd><strong>{amount.format(hourly)}</strong></dd></div>
            <div><dt>Dakika başına maliyet</dt><dd>{amount.format(hourly / 60)}</dd></div>
            <div className="wc-view-wide"><dt>Günlük kapasite maliyeti</dt><dd>{amount.format(hourly * center.capacityMinutesPerDay / 60)}</dd></div>
          </dl>
          <p>Tutarlar firmanın baz para birimindedir.</p>
        </section>
      </div>}
    </DocumentSurface>
  </>;
}
