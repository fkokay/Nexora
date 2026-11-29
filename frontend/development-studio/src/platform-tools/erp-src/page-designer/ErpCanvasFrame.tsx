import { useCallback, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { pickBlock } from "./canvasHitTest";
import { canvasFrameUrl, parseCanvasMessage, previewStateMessage, reloadMessage, showDialogMessage, showTabMessage, tabBoxOf, type CanvasBlock } from "./erpCanvasProtocol";

export type CanvasTenant = { id: string; name: string; slug: string; role: string };

type Props = {
  platformOrigin: string;
  token: string;
  tenant: CanvasTenant;
  target: { previewId: string; systemScreenKey?: string };
  revision: number;
  device: "desktop" | "tablet" | "mobile";
  desktopScale?: number;
  topLevelIds: string[];
  selectedId: string | null;
  /** Seçili veri kaynağını kullanan bileşenler: tuvalde halka ile vurgulanır. */
  highlightIds?: string[];
  interactive: boolean;
  onSelect: (id: string | null) => void;
  onBlocks?: (blocks: CanvasBlock[]) => void;
  /** Yalnız ERP'ye hiç bağlanılamadığında (ready zaman aşımı): kalıcı olarak yerleşik tuvale dönülür. */
  onUnavailable: (reason: string) => void;
  /** ERP sayfası yüklenemedi (`error`): tuval açık kalır, sonraki revizyonda yeniden denenir. Sonraki düzen gelince `null`. */
  onError: (message: string | null) => void;
  /**
   * Seçim katmanının üstüne çizilen ek denetimler (Kayıt kartı). Yalnız "Seç" kipinde çizilir; `showTab` ERP'ye sekme gösterme
   * isteği yollar ve istek, ERP belgesi yeniden açıldığında (ready) yinelenir.
   */
  overlay?: (frame: { blocks: CanvasBlock[]; showTab: (tabsId: string, index: number) => void }) => ReactNode;
  /** Belge kalıbı: tuvalin örnek belgesinin durumu ("Önizlenen durum"); değişince ve ERP belgesi yeniden açılınca gönderilir. */
  previewState?: string | null;
  /**
   * Kaplamasız tuvalde (serbest gövde) gösterilmesi istenen sekme: değişince (ya da `key` değişince) `showTab` yollanır; istek
   * overlay'deki gibi ERP belgesi yeniden açıldığında yinelenir.
   */
  tabRequest?: { tabsId: string; index: number; key?: string } | null;
  /**
   * Kalıplı sayfa: tuvalde açık tutulacak pencere (Pencereler bölümünde seçilen). Değişince `showDialog` yollanır (`null` kapatır);
   * açık pencere ERP belgesi yeniden açıldığında (ready) yeniden istenir.
   */
  dialogRequest?: string | null;
};

const READY_TIMEOUT_MS = 10_000;
const DIALOG_ID = /^[A-Za-z0-9_-]{1,64}$/;
const AUTH_RESEND_MS = 1_000;
const FALLBACK_MESSAGE = "ERP önizlemesine bağlanılamadı, yerleşik önizleme gösteriliyor.";
const DEVICE_WIDTH = { desktop: "100%", tablet: "768px", mobile: "375px" } as const;
const INITIAL_HEIGHT = 600;
/** Masaüstü tuvalinin doğal genişliği (px); orta alana sığmıyorsa tuval bu genişlikten küçültülür. */
export const DESKTOP_CANVAS_WIDTH = 1150;
/** Orta alanın iç genişliğine (dolgu çıkarılmış) sığan ölçek: en çok 1, en az 0,25. Ölçülmemişse (0 ya da geçersiz) 1. */
export function fitCanvasScale(availableWidth: number): number {
  if (!Number.isFinite(availableWidth) || availableWidth <= 0) return 1;
  return Math.min(1, Math.max(0.25, availableWidth / DESKTOP_CANVAS_WIDTH));
}
/** Kaplamalı tuvalde ERP sayfasının altındaki boşluk (px). */
export const OVERLAY_BOTTOM_SPACE = 44;

export default function ErpCanvasFrame(props: Props) {
  const { platformOrigin, token, tenant, target, revision, device, selectedId, interactive } = props;
  const tenantTarget = { ...target, tenantId: tenant.id };
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(INITIAL_HEIGHT);
  const [blocks, setBlocks] = useState<CanvasBlock[]>([]);
  const [hoverId, setHoverId] = useState<string | null>(null);
  const lastRevision = useRef(-1);
  const readySeen = useRef(false);
  const errored = useRef(false);
  const handlers = useRef(props);
  handlers.current = props;
  const shownTabs = useRef(new Map<string, number>());
  const shownDialog = useRef<string | null>(null);
  const showTab = useCallback((tabsId: string, index: number) => {
    const message = showTabMessage(tabsId, index);
    shownTabs.current.set(tabsId, index);
    iframeRef.current?.contentWindow?.postMessage(message, platformOrigin);
  }, [platformOrigin]);

  useEffect(() => {
    readySeen.current = false;
    errored.current = false;
    lastRevision.current = -1;
    shownTabs.current = new Map();
    shownDialog.current = null;
    setBlocks([]);
    setHoverId(null);
    let authTimer: number | undefined;
    const stopAuth = () => {
      if (authTimer !== undefined) window.clearInterval(authTimer);
      authTimer = undefined;
    };
    const timer = window.setTimeout(() => {
      stopAuth();
      if (!readySeen.current) handlers.current.onUnavailable(FALLBACK_MESSAGE);
    }, READY_TIMEOUT_MS);
    // ERP dinleyicisini iframe load olayından sonra kaydedebilir; ready gelene kadar oturum bilgisini yeniden gönder.
    authTimer = window.setInterval(() => {
      const { token: t, tenant: tn } = handlers.current;
      iframeRef.current?.contentWindow?.postMessage({ type: "NEXORA_STUDIO_AUTH", token: t, tenant: tn }, platformOrigin);
    }, AUTH_RESEND_MS);
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== platformOrigin || event.source !== iframeRef.current?.contentWindow) return;
      const msg = parseCanvasMessage(event.data);
      if (!msg) return;
      if (msg.type === "ready") {
        readySeen.current = true;
        // Taze ERP belgesi revision'ı 0'dan başlatır; eski belgeden kalan sayaç yeni layout'ları düşürmesin.
        lastRevision.current = msg.revision;
        setBlocks([]);
        setHoverId(null);
        window.clearTimeout(timer);
        stopAuth();
        // Taze ERP belgesi ilk sekmeden başlar: Studio'nun gösterdiği sekmeler yeniden istenir.
        for (const [tabsId, index] of shownTabs.current) iframeRef.current?.contentWindow?.postMessage(showTabMessage(tabsId, index), platformOrigin);
        // Taze ERP belgesi pencereler kapalı başlar: açık tutulan pencere yeniden istenir.
        if (shownDialog.current) iframeRef.current?.contentWindow?.postMessage(showDialogMessage(shownDialog.current), platformOrigin);
        // Belge kalıbı: taze ERP belgesi Taslak'tan başlar; seçili önizleme durumu yeniden istenir.
        const state = handlers.current.previewState;
        if (state) iframeRef.current?.contentWindow?.postMessage(previewStateMessage(state), platformOrigin);
      } else if (msg.type === "layout") {
        if (msg.revision < lastRevision.current) return;
        lastRevision.current = msg.revision;
        setHeight(msg.height);
        setBlocks(msg.blocks);
        handlers.current.onBlocks?.(msg.blocks);
        if (errored.current) { errored.current = false; handlers.current.onError(null); }
      } else if (msg.type === "error") {
        if (msg.revision < lastRevision.current) return;
        lastRevision.current = msg.revision;
        // Hata sayfasında bileşen yoktur: eski bloklar seçilemesin; yükseklik korunur.
        setBlocks([]);
        setHoverId(null);
        handlers.current.onBlocks?.([]);
        errored.current = true;
        handlers.current.onError(msg.message);
      }
    };
    window.addEventListener("message", onMessage);
    return () => {
      window.clearTimeout(timer);
      stopAuth();
      window.removeEventListener("message", onMessage);
    };
  }, [platformOrigin, target.previewId, target.systemScreenKey]);

  const previewState = props.previewState ?? null;
  useEffect(() => {
    if (previewState) iframeRef.current?.contentWindow?.postMessage(previewStateMessage(previewState), platformOrigin);
  }, [previewState, platformOrigin]);
  // Etkiler sırayla çalışır: yukarıdaki sıfırlamadan (yeni hedef) sonra istenen sekme yeniden kaydedilir.
  const tabRequest = props.tabRequest;
  const tabRequestKey = tabRequest ? JSON.stringify([tabRequest.tabsId, tabRequest.index, tabRequest.key ?? ""]) : null;
  useEffect(() => {
    if (tabRequest) showTab(tabRequest.tabsId, tabRequest.index);
  }, [tabRequestKey, showTab, platformOrigin, target.previewId, target.systemScreenKey]); // eslint-disable-line react-hooks/exhaustive-deps

  // Hedef değişince (yukarıdaki sıfırlama) açık pencere yeniden istenir; kapalıdan kapalıya mesaj yollanmaz.
  // Kimlik desenine uymayan pencere istenmez (protokol onu reddeder); tuval hata atmaz.
  const dialogRequest = props.dialogRequest && DIALOG_ID.test(props.dialogRequest) ? props.dialogRequest : null;
  useEffect(() => {
    if (dialogRequest === shownDialog.current) return;
    shownDialog.current = dialogRequest;
    iframeRef.current?.contentWindow?.postMessage(showDialogMessage(dialogRequest), platformOrigin);
  }, [dialogRequest, platformOrigin, target.previewId, target.systemScreenKey]);

  const sentRevision = useRef(revision);
  useEffect(() => {
    if (sentRevision.current === revision) return;
    sentRevision.current = revision;
    iframeRef.current?.contentWindow?.postMessage(reloadMessage(revision), platformOrigin);
  }, [revision, platformOrigin]);

  const localPoint = (event: MouseEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const scale = props.device === "desktop" ? props.desktopScale ?? 1 : 1;
    return { x: (event.clientX - rect.left) / scale, y: (event.clientY - rect.top) / scale };
  };
  // Sekme düğmesi kutuları ("<tabsId>#tab<i>") bileşen değildir: seçilmez, üstüne gelince çizilmez.
  const pickable = blocks.filter((b) => !tabBoxOf(b.id));
  const selected = selectedId ? blocks.find((b) => b.id === selectedId) : undefined;
  const hovered = hoverId && hoverId !== selectedId ? blocks.find((b) => b.id === hoverId) : undefined;
  const box = (b: CanvasBlock, className: string) => (
    <div className={className} style={{ left: b.x, top: b.y, width: b.width, height: b.height }} />
  );

  const highlightIds = props.highlightIds ?? [];
  const desktop = device === "desktop";
  const scale = desktop ? props.desktopScale ?? 1 : 1;
  const bottomSpace = props.overlay && !interactive ? OVERLAY_BOTTOM_SPACE : 0;
  return (
    // Kaplama ERP sayfasının altına da denetim koyar ("+ Bölüm ekle"); kırpılmasın diye altta yer açılır.
    // Masaüstünde tuval doğal genişliğinde (1150 px) çizilir ve orta alana sığacak biçimde eşit oranda küçültülür; dış kutu
    // küçültülmüş boyutu taşır, böylece yatay kaydırma çıkmaz ve yükseklik de ölçeğe uyar.
    <div className="pd-erp-canvas-fit" data-scale={scale} style={desktop ? { width: DESKTOP_CANVAS_WIDTH * scale, height: (height + bottomSpace) * scale } : undefined}>
    <div className="pd-erp-canvas" style={{ width: desktop ? `${DESKTOP_CANVAS_WIDTH}px` : DEVICE_WIDTH[device], maxWidth: desktop ? "none" : undefined, marginLeft: desktop ? 0 : undefined, transform: desktop ? `scale(${scale})` : undefined, transformOrigin: "top left", paddingBottom: bottomSpace || undefined }} data-device={device}>
      <iframe
        ref={iframeRef}
        className="pd-erp-canvas-frame"
        title="ERP sayfa önizlemesi"
        src={canvasFrameUrl(platformOrigin, tenantTarget)}
        referrerPolicy="strict-origin-when-cross-origin"
        style={{ height: `${height}px` }}
        onLoad={(event) =>
          event.currentTarget.contentWindow?.postMessage({ type: "NEXORA_STUDIO_AUTH", token, tenant }, platformOrigin)
        }
      />
      <div
        className="pd-erp-canvas-overlay"
        style={{ pointerEvents: interactive ? "none" : "auto" }}
        onClick={(event) => {
          const p = localPoint(event);
          props.onSelect(pickBlock(pickable, p.x, p.y));
        }}
        onMouseMove={(event) => {
          const p = localPoint(event);
          setHoverId(pickBlock(pickable, p.x, p.y));
        }}
        onMouseLeave={() => setHoverId(null)}
      >
        {highlightIds.map((id) => { const block = blocks.find((item) => item.id === id); return block ? <div key={id} className="pd-erp-canvas-halo" style={{ left: block.x, top: block.y, width: block.width, height: block.height }} data-halo={id}/> : null; })}
        {hovered && box(hovered, "pd-erp-canvas-hover")}
        {selected && box(selected, "pd-erp-canvas-selected")}
        {!interactive && props.overlay?.({ blocks, showTab })}
      </div>
    </div>
    </div>
  );
}
