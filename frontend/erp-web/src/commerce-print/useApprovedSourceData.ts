import { useEffect, useMemo, useState } from "react";
import { authorizedReportRunner, completeApprovedSourceData, previewApprovedSources, sourceSelectionKey, type SourcePrintData, type SourceSelection } from "./approvedReportSources";

export function useApprovedSourceData(token: string, orderCode: string, selection?: SourceSelection) {
  const key = sourceSelectionKey(selection);
  const identity = useMemo(() => ({ token, orderCode, key }), [token, orderCode, key]);
  const [state, setState] = useState<{ identity: typeof identity; data?: SourcePrintData; error?: string }>();
  useEffect(() => {
    if (!selection) return;
    const controller = new AbortController();
    void previewApprovedSources(orderCode, selection, authorizedReportRunner(token), controller.signal)
      .then(sources => completeApprovedSourceData(orderCode, selection, sources))
      .then(data => { if (!controller.signal.aborted) setState({ identity, data }); })
      .catch(error => { if (!controller.signal.aborted) setState({ identity, error: error instanceof Error ? error.message : "Kaynak alınamadı." }); });
    return () => controller.abort();
    // Canonical selection identity prevents refetches from unrelated design edits.
  }, [identity]);
  if (!selection) return { ready: true, data: undefined, error: undefined };
  const current = state?.identity === identity ? state : undefined;
  return { ready: !!current?.data, data: current?.data, error: current?.error };
}
