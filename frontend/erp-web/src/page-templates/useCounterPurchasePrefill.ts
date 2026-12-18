import { useEffect, useRef } from "react";
import { dropPageParam, pageParamsOf } from "../pageNavigation";
import { COUNTER_PURCHASE_SOURCE_PARAM, loadCounterPurchaseSeed, type CounterPurchaseSeed } from "./counterPurchaseDraft";

export function useCounterPurchasePrefill({ sourceId, token, page, allowed, ready, occupied, maxLines, onApply, onNotice }: {
  sourceId: string | undefined; token?: string; page: string | undefined; allowed: boolean; ready: boolean;
  occupied: boolean; maxLines: number; onApply: (seed: CounterPurchaseSeed) => void;
  onNotice: (notice: string, error: boolean) => void;
}) {
  const handlers = useRef({ onApply, onNotice });
  handlers.current = { onApply, onNotice };
  useEffect(() => {
    if (!sourceId || !page || !allowed || !ready || !token) return;
    const pending = () => pageParamsOf(page)[COUNTER_PURCHASE_SOURCE_PARAM] === sourceId;
    const consume = () => { if (pending()) dropPageParam(page, COUNTER_PURCHASE_SOURCE_PARAM); };
    if (!pending()) return;
    if (occupied) {
      handlers.current.onNotice("Açık taslak korundu. Bu siparişten başlamak için önce mevcut taslağı kapatın veya temizleyin.", false);
      consume();
      return;
    }
    const controller = new AbortController();
    void loadCounterPurchaseSeed(sourceId, maxLines, token, controller.signal).then(seed => {
      if (controller.signal.aborted || !pending()) return;
      handlers.current.onApply(seed);
      consume();
    }).catch(cause => {
      if (controller.signal.aborted || !pending()) return;
      handlers.current.onNotice(cause instanceof Error ? cause.message : "Kaynak satış siparişi okunamadı.", true);
      consume();
    });
    return () => controller.abort();
  }, [allowed, maxLines, occupied, page, ready, sourceId, token]);
}
