import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { FormEvent } from "react";
import AdvancedDataGrid from "./AdvancedDataGrid";
import { screenViewGridDefaults } from "./screenViewGridLayout";
import { Plus, RefreshCw, ShieldCheck } from "lucide-react";
import IntegrationOperationsList, {
  defaultIntegrationOperationFields,
  type IntegrationOperation,
  type IntegrationOperationPage,
  type ScreenField,
} from "./integration-queue/components/IntegrationOperationsList";
import { localizedText } from "./locale";
import { confirmDialog } from "./confirmDialog";
import { openModals, ownsModalShortcut } from "./commands/modals";
import "./integration-queue.css";
import {
  RecordFormGroup,
  RecordFormPage,
  RequiredMark,
} from "./record-form/RecordForm";
import "./platform-record-forms.css";
import { ListPageHeader } from "./list-page/ListPageHeader";
import { RecordDetailPanel } from "./list-page/RecordDetailPanel";

type EDocumentSubmission = {
  operationId: string;
  documentType: string;
  documentId: string;
  documentNumber: string;
  issueDate: string;
  currencyCode: string;
  status: string;
  createdAt: string;
  requestedByUserId: string;
};
type EDocumentSubmissionDetail = {
  documentType: string;
  documentId: string;
  documentNumber: string;
  issueDate: string;
  currencyCode: string;
  document: Record<string, unknown>;
};
type EDocumentReview = {
  session: symbol;
  item: EDocumentSubmission;
  detail: EDocumentSubmissionDetail;
};
type EDocumentSourceDocument = {
  id: string;
  number: string;
  issueDate: string;
  currencyCode: string;
  counterpartyName: string;
  total: number;
  status: string;
};
type EDocumentProviderStatus = {
  operationId: string;
  operationStatus: string;
  providerStatus: {
    documentType: string;
    documentUuid: string;
    status: number;
    gibStatusCode: number | null;
    gibStatus: string | null;
    replyLookupStatus: string | null;
    sentReply: {
      responseType: string;
      issuedAt: string | null;
      replyStatus: number | null;
      gibStatus: number | null;
    } | null;
  };
  externalReference: string;
};
type ReconciliationDraft = {
  outcome: "confirmed_submitted" | "confirmed_not_submitted";
  reference: string;
  evidence: string;
  referenceEdited: boolean;
};
const emptyReconciliationDraft: ReconciliationDraft = {
  outcome: "confirmed_submitted",
  reference: "",
  evidence: "",
  referenceEdited: false,
};
type SelectedOperation = { session: symbol; operationId: string; status: IntegrationOperation["status"] };

type Props = {
  token: string;
  canManageEDocuments: boolean;
  requestApi: <T>(
    url: string,
    token?: string,
    init?: RequestInit,
  ) => Promise<T>;
};
const statuses = [
  "",
  "AwaitingApproval",
  "Queued",
  "Running",
  "Succeeded",
  "Failed",
  "Indeterminate",
  "Cancelled",
] as const;
const tr = (turkish: string, english: string) =>
  localizedText(turkish, english);
const locale = () => localizedText("tr-TR", "en-US");
function statusLabel(status: IntegrationOperation["status"]) {
  const labels: Record<IntegrationOperation["status"], [string, string]> = {
    AwaitingApproval: ["Onay bekliyor", "Awaiting approval"],
    Queued: ["Kuyrukta", "Queued"],
    Running: ["Çalışıyor", "Running"],
    Succeeded: ["Başarılı", "Succeeded"],
    Failed: ["Başarısız", "Failed"],
    Indeterminate: ["Sonuç belirsiz", "Indeterminate"],
    Cancelled: ["İptal edildi", "Cancelled"],
  };
  return tr(...labels[status]);
}
function documentTypeLabel(type: string) {
  const labels: Record<string, [string, string]> = {
    "e-invoice": ["e-Fatura", "e-Invoice"],
    "e-dispatch": ["e-İrsaliye", "e-Dispatch"],
    "e-archive": ["e-Arşiv", "e-Archive"],
  };
  const label = labels[type];
  return label ? tr(...label) : type;
}

const defaultSubmissionFields: (ScreenField & { enLabel: string })[] = [
  { key: "documentType", label: "Tür", enLabel: "Type", visible: true, position: 0 },
  { key: "document", label: "Belge", enLabel: "Document", visible: true, position: 1 },
  { key: "issueDate", label: "Düzenleme tarihi", enLabel: "Issue date", visible: true, position: 2 },
  { key: "currencyCode", label: "Para birimi", enLabel: "Currency", visible: true, position: 3 },
  { key: "createdAt", label: "Hazırlanma", enLabel: "Prepared", visible: true, position: 4 },
  { key: "requestedBy", label: "Hazırlayan kullanıcı", enLabel: "Prepared by", visible: false, position: 5 },
  { key: "actions", label: "İşlemler", enLabel: "Actions", visible: true, position: 6, fixed: true },
];

async function fetchQueue<T>(
  url: string,
  token: string,
  requestApi: Props["requestApi"],
  init?: RequestInit,
): Promise<T> {
  try {
    return await requestApi<T>(url, token, init);
  } catch (cause) {
    if (cause instanceof Error && url.endsWith("/provider-status") && cause.message.includes("(404)"))
      throw new Error(
        tr(
          "Sağlayıcı bu UUID için durum bulamadı. 404, belgenin gönderilmediğini kanıtlamaz; portalda kontrol edin.",
          "The provider found no status for this UUID. A 404 does not prove the document was not submitted; check the provider portal.",
        ),
      );
    if (cause instanceof Error && url.endsWith("/provider-status") && /\((502|503)\)/.test(cause.message))
      throw new Error(
        tr(
          "Sağlayıcı durum sorgusu tamamlanamadı. Kuyruk işleminin durumu değiştirilmedi; daha sonra yeniden deneyin.",
          "Provider status lookup could not be completed. The queue operation was not changed; try again later.",
        ),
      );
    if (cause instanceof Error && cause.message.includes("(409)") && url.endsWith("/provider-status"))
      throw new Error(
        tr(
          "Durum sorgusu için taslağı oluşturan kişiden farklı bir yönetici gerekir veya işlem bu sorguya uygun durumda değildir.",
          "A different administrator from the draft creator is required, or the operation is not in a status-checkable state.",
        ),
      );
    if (cause instanceof Error && url.endsWith("/approve") &&
      "serverCode" in cause && cause.serverCode === "independent_approval_required")
      throw new Error(tr(
        "Bu taslağı siz hazırladınız. Gönderimi başka bir firma yöneticisi onaylamalı.",
        "You prepared this draft. A different company administrator must approve the submission.",
      ));
    if (cause instanceof Error && cause.message.includes("(409)"))
      throw new Error(
        tr(
          "İşlem durumu değişti. Listeyi yenileyin.",
          "The operation status changed. Refresh the list.",
        ),
      );
    throw cause;
  }
}

export default function IntegrationQueuePage({ token, requestApi, canManageEDocuments }: Props) {
  const session = useMemo(() => Symbol("integration-queue-session"), [token, canManageEDocuments]);
  const [status, setStatus] = useState("");
  const [newSubmissionOpen, setNewSubmissionOpen] = useState(false);
  const draftDialog = useRef<HTMLElement>(null);
  const openDraftButton = useRef<HTMLButtonElement>(null);
  const draftOpen = canManageEDocuments && newSubmissionOpen;
  const [selectedOperationId, setSelectedOperationId] = useState("");
  const [page, setPage] = useState(1);
  const [queueResponse, setQueueResponse] = useState<{ session: symbol; page: IntegrationOperationPage } | null>(null);
  const data = queueResponse?.session === session ? queueResponse.page : null;
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [reconciliationDrafts, setReconciliationDrafts] = useState<ReadonlyMap<string, ReconciliationDraft>>(() => new Map());
  const [providerLookupId, setProviderLookupId] = useState("");
  const [providerStatus, setProviderStatus] = useState<EDocumentProviderStatus | null>(null);
  const activeOperation = useRef<SelectedOperation | null>(null);
  const providerLookup = useRef<AbortController | null>(null);
  const reconcileOwner = useRef<SelectedOperation | null>(null);
  const [submissions, setSubmissions] = useState<EDocumentSubmission[]>([]);
  const [submissionsLoading, setSubmissionsLoading] = useState(true);
  const [submissionsError, setSubmissionsError] = useState("");
  const [documentType, setDocumentType] = useState("e-invoice");
  const activeSession = useRef<symbol | null>(null);
  const submissionIdempotencyKey = useRef("");
  const submissionBody = useRef("");
  const [sourceDocumentResponse, setSourceDocumentResponse] = useState<{
    session: symbol;
    documentType: string;
    items: EDocumentSourceDocument[];
  } | null>(null);
  const sourceDocuments = sourceDocumentResponse?.session === session &&
    sourceDocumentResponse.documentType === documentType ? sourceDocumentResponse.items : [];
  const [sourceDocumentsLoading, setSourceDocumentsLoading] = useState(true);
  const [sourceDocumentsError, setSourceDocumentsError] = useState("");
  const [documentId, setDocumentId] = useState("");
  const [previewResponse, setPreviewResponse] = useState<{
    session: symbol;
    detail: EDocumentSubmissionDetail;
  } | null>(null);
  const sourcePreview = previewResponse?.session === session &&
    previewResponse.detail.documentId === documentId &&
    previewResponse.detail.documentType === documentType
    ? previewResponse.detail : null;
  const previewOwner = useRef<AbortController | null>(null);
  const reviewOwner = useRef<AbortController | null>(null);
  const approvalOwner = useRef<EDocumentReview | null>(null);
  const draftInFlight = useRef(false);
  const [previewing, setPreviewing] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [review, setReview] = useState<EDocumentReview | null>(null);
  const liveReview = useRef<EDocumentReview | null>(null);
  const [reviewingId, setReviewingId] = useState("");
  const [approving, setApproving] = useState(false);
  const selectedOperation = data?.items.find(item => item.operationId === selectedOperationId) ?? data?.items[0] ?? null;
  const operationId = selectedOperation?.operationId ?? "";
  const operationStatus = selectedOperation?.status;
  const reconciliationDraft = reconciliationDrafts.get(operationId) ?? emptyReconciliationDraft;
  const editReconciliationDraft = (id: string, update: (previous: ReconciliationDraft) => ReconciliationDraft) => {
    setReconciliationDrafts(previous => {
      const next = new Map(previous);
      next.set(id, update(previous.get(id) ?? emptyReconciliationDraft));
      return next;
    });
  };
  useLayoutEffect(() => {
    activeOperation.current = operationId && operationStatus ? { session, operationId, status: operationStatus } : null;
    setProviderStatus(null);
    setProviderLookupId("");
    return () => {
      providerLookup.current?.abort();
      providerLookup.current = null;
      activeOperation.current = null;
    };
  }, [operationId, operationStatus, session]);
  const activeReview = review?.session === session ? review : null;
  const reviewItem = activeReview?.item;
  const reviewDetail = activeReview?.detail;
  const clearSourcePreview = useCallback(() => {
    previewOwner.current?.abort();
    previewOwner.current = null;
    setPreviewResponse(null);
    setPreviewing(false);
  }, []);
  const closeDraft = useCallback(() => {
    if (draftInFlight.current) return;
    clearSourcePreview();
    setNewSubmissionOpen(false);
  }, [clearSourcePreview]);
  useEffect(() => {
    if (!draftOpen) return;
    draftDialog.current?.focus();
    const trigger = openDraftButton.current;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || event.defaultPrevented || event.ctrlKey || event.metaKey ||
        event.altKey || event.shiftKey || event.isComposing || event.repeat) return;
      const modals = openModals();
      if (modals.at(-1) !== draftDialog.current || !ownsModalShortcut(draftDialog.current, event, modals)) return;
      if (event.target instanceof HTMLSelectElement) {
        try { if (event.target.matches(":open")) return; } catch { /* Older browsers. */ }
      }
      event.preventDefault();
      closeDraft();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      window.removeEventListener("keydown", closeOnEscape);
      if (trigger?.isConnected && !trigger.closest("[hidden]")) trigger.focus();
    };
  }, [closeDraft, draftOpen]);
  const clearReview = useCallback(() => {
    reviewOwner.current?.abort();
    reviewOwner.current = null;
    liveReview.current = null;
    setReview(null);
    setReviewingId("");
  }, []);
  useLayoutEffect(() => {
    activeSession.current = session;
    setReconciliationDrafts(new Map());
    setSubmissions([]);
    setSubmissionsError("");
    setNewSubmissionOpen(false);
    submissionIdempotencyKey.current = "";
    submissionBody.current = "";
    clearSourcePreview();
    clearReview();
    return () => {
      activeSession.current = null;
      previewOwner.current?.abort();
      previewOwner.current = null;
      reviewOwner.current?.abort();
      reviewOwner.current = null;
      liveReview.current = null;
    };
  }, [session, clearSourcePreview, clearReview]);
  const [operationFields, setOperationFields] = useState<ScreenField[]>(
    defaultIntegrationOperationFields,
  );
  const [submissionFields, setSubmissionFields] = useState<ScreenField[]>(
    defaultSubmissionFields,
  );
  const visibleSubmissionFields = submissionFields
    .filter((field) => field.key === "actions" || field.visible)
    .sort((a, b) =>
      a.key === "actions" ? 1 : b.key === "actions" ? -1 : a.position - b.position,
    );
  const submissionColumnSpan = Math.max(visibleSubmissionFields.length, 1);
  // Tenant-relabelled columns keep the tenant's text; untouched standard labels follow the UI locale.
  const submissionFieldLabel = (field: ScreenField) => {
    const standard = defaultSubmissionFields.find((item) => item.key === field.key);
    return standard && standard.label === field.label
      ? tr(standard.label, standard.enLabel)
      : field.label;
  };

  const load = useCallback(
    async (signal?: AbortSignal) => {
      setLoading(true);
      setError("");
      setSubmissionsLoading(true);
      setSubmissionsError("");
      const query = new URLSearchParams({ page: String(page), pageSize: "25" });
      if (status) query.set("status", status);
      const [queueResult, submissionsResult] = await Promise.allSettled([
        fetchQueue<IntegrationOperationPage>(
          `/api/integrations/operations?${query}`,
          token,
          requestApi,
          { signal },
        ),
        canManageEDocuments ? fetchQueue<EDocumentSubmission[]>(
          "/api/e-documents/submissions",
          token,
          requestApi,
          { signal },
        ) : Promise.resolve([]),
      ]);
      if (signal?.aborted || activeSession.current !== session) return;
      if (queueResult.status === "fulfilled") setQueueResponse({ session, page: queueResult.value });
      else
        setError(
          queueResult.reason instanceof Error
            ? queueResult.reason.message
            : tr("Kuyruk yüklenemedi.", "Could not load the queue."),
        );
      if (submissionsResult.status === "fulfilled")
        setSubmissions(submissionsResult.value);
      else
        setSubmissionsError(
          submissionsResult.reason instanceof Error
            ? submissionsResult.reason.message
            : tr(
                "Onay bekleyen gönderimler yüklenemedi.",
                "Could not load pending submissions.",
              ),
        );
      setLoading(false);
      setSubmissionsLoading(false);
    },
    [page, status, token, requestApi, session, canManageEDocuments],
  );

  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, [load]);

  useEffect(() => {
    let active = true;
    const loadView = (key: string, apply: (fields: ScreenField[]) => void) =>
      fetchQueue<{ fields: ScreenField[] }>(
        `/api/screen-views/${key}/active`,
        token,
        requestApi,
      )
        .then((view) => {
          if (active && view.fields?.length) apply(view.fields);
        })
        .catch(() => {});
    void loadView("integration-operations", setOperationFields);
    if (canManageEDocuments) void loadView("e-document-submissions", setSubmissionFields);
    return () => {
      active = false;
    };
  }, [token, requestApi, canManageEDocuments]);

  useEffect(() => {
    if (!canManageEDocuments) return;
    const controller = new AbortController();
    setDocumentId("");
    clearSourcePreview();
    setSourceDocumentResponse(null);
    setSourceDocumentsError("");
    setSourceDocumentsLoading(true);
    void fetchQueue<EDocumentSourceDocument[]>(
      `/api/e-documents/source-documents?documentType=${encodeURIComponent(documentType)}`,
      token,
      requestApi,
      { signal: controller.signal },
    )
      .then((items) => {
        if (!controller.signal.aborted) setSourceDocumentResponse({ session, documentType, items });
      })
      .catch((cause) => {
        if (!controller.signal.aborted)
          setSourceDocumentsError(
            cause instanceof Error
              ? cause.message
              : tr(
                  "ERP belgeleri yüklenemedi.",
                  "Could not load ERP documents.",
                ),
          );
      })
      .finally(() => {
        if (!controller.signal.aborted) setSourceDocumentsLoading(false);
      });
    return () => controller.abort();
  }, [documentType, token, requestApi, session, clearSourcePreview, canManageEDocuments]);

  async function cancel(item: IntegrationOperation) {
    if (
      !["Queued", "AwaitingApproval"].includes(item.status) ||
      !(await confirmDialog({
        title: tr("Entegrasyon işlemi iptal edilsin mi?", "Cancel integration operation?"),
        message: tr(
          `${item.integrationCode} işlemi iptal edilecek.`,
          `Operation ${item.integrationCode} will be cancelled.`,
        ),
        tone: "danger",
        confirmLabel: tr("İptal et", "Cancel operation"),
      }))
    )
      return;
    setBusyId(item.operationId);
    setError("");
    setNotice("");
    try {
      await fetchQueue(
        `/api/integrations/operations/${item.operationId}/cancel`,
        token,
        requestApi,
        { method: "POST" },
      );
      setNotice(
        tr(
          "Kuyrukta bekleyen işlem iptal edildi.",
          "The queued operation was cancelled.",
        ),
      );
      await load();
    } catch (cause) {
      setError(
        cause instanceof Error
          ? cause.message
          : tr("İşlem iptal edilemedi.", "Could not cancel the operation."),
      );
    } finally {
      setBusyId("");
    }
  }

  async function prepareSubmission(event: FormEvent) {
    event.preventDefault();
    if (draftInFlight.current) return;
    setError("");
    setNotice("");
    if (!draftOpen || !documentId || !sourceDocuments.some(item => item.id === documentId)) {
      setError(
        tr(
          "Önce gönderime hazırlanacak ERP belgesini seçin.",
          "Select the ERP document to prepare for submission first.",
        ),
      );
      return;
    }
    draftInFlight.current = true;
    setSubmitting(true);
    try {
      const body = JSON.stringify({ documentType, documentId });
      if (body !== submissionBody.current) {
        submissionBody.current = body;
        submissionIdempotencyKey.current = crypto.randomUUID();
      }
      await fetchQueue("/api/e-documents/submissions", token, requestApi, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Idempotency-Key": submissionIdempotencyKey.current,
        },
        body,
      });
      if (activeSession.current !== session) return;
      submissionIdempotencyKey.current = "";
      submissionBody.current = "";
      clearSourcePreview();
      setNewSubmissionOpen(false);
      setNotice(
        tr(
          "Taslak hazırlandı. Dış sağlayıcıya gönderim için farklı bir yönetici onayı gerekiyor.",
          "The draft is ready. Approval from another administrator is required before sending it to the external provider.",
        ),
      );
      await load();
    } catch (cause) {
      if (activeSession.current !== session) return;
      setError(
        cause instanceof Error
          ? cause.message
          : tr(
              "E-belge taslağı oluşturulamadı.",
              "Could not create the e-document draft.",
            ),
      );
    } finally {
      draftInFlight.current = false;
      setSubmitting(false);
    }
  }

  async function previewSourceDocument() {
    if (!newSubmissionOpen || !documentId || !sourceDocuments.some(item => item.id === documentId)) return;
    clearSourcePreview();
    const owner = new AbortController();
    previewOwner.current = owner;
    setPreviewing(true);
    setError("");
    setNotice("");
    try {
      const preview = await fetchQueue<EDocumentSubmissionDetail>(
        `/api/e-documents/source-documents/${encodeURIComponent(documentType)}/${documentId}/preview`,
        token,
        requestApi,
        { signal: owner.signal },
      );
      if (previewOwner.current !== owner) return;
      if (preview.documentId !== documentId || preview.documentType !== documentType) {
        throw new Error(tr("Önizleme seçili belgeyle eşleşmedi.", "The preview did not match the selected document."));
      }
      setPreviewResponse({ session, detail: preview });
    } catch (cause) {
      if (previewOwner.current !== owner) return;
      setError(
        cause instanceof Error
          ? cause.message
          : tr(
              "Belge önizlemesi yüklenemedi.",
              "Could not load the document preview.",
            ),
      );
    } finally {
      if (previewOwner.current === owner) {
        previewOwner.current = null;
        setPreviewing(false);
      }
    }
  }

  function renderSubmissionCell(field: ScreenField, item: EDocumentSubmission) {
    switch (field.key) {
      case "documentType":
        return <td key={field.key}>{documentTypeLabel(item.documentType)}</td>;
      case "document":
        return (
          <td key={field.key}>
            <b>{item.documentNumber}</b>
            <small className="queue-id">{item.documentId}</small>
          </td>
        );
      case "issueDate":
        return (
          <td key={field.key}>
            {new Date(item.issueDate).toLocaleDateString(locale())}
          </td>
        );
      case "currencyCode":
        return <td key={field.key}>{item.currencyCode}</td>;
      case "createdAt":
        return (
          <td key={field.key}>
            {new Date(item.createdAt).toLocaleString(locale(), {
              dateStyle: "medium",
              timeStyle: "short",
            })}
          </td>
        );
      case "requestedBy":
        return (
          <td key={field.key}>
            <small className="queue-id">{item.requestedByUserId}</small>
          </td>
        );
      case "actions":
        return (
          <td key={field.key}>
            <button
              type="button"
              className="primary small-button"
              disabled={approving || busyId === item.operationId || reviewingId === item.operationId}
              onClick={() => void reviewSubmission(item)}
            >
              {reviewingId === item.operationId
                ? tr("Yükleniyor…", "Loading…")
                : tr("İncele", "Review")}
            </button>
          </td>
        );
      default:
        return <td key={field.key}>—</td>;
    }
  }

  async function reviewSubmission(item: EDocumentSubmission) {
    if (approvalOwner.current || (reviewOwner.current && reviewingId === item.operationId)) return;
    clearReview();
    const owner = new AbortController();
    reviewOwner.current = owner;
    setReviewingId(item.operationId);
    setError("");
    try {
      const detail = await fetchQueue<EDocumentSubmissionDetail>(
        `/api/e-documents/submissions/${item.operationId}`,
        token,
        requestApi,
        { signal: owner.signal },
      );
      if (reviewOwner.current !== owner) return;
      if (detail.documentId !== item.documentId || detail.documentType !== item.documentType) {
        throw new Error(tr("İnceleme seçili belgeyle eşleşmedi.", "The review did not match the selected document."));
      }
      const loaded = { session, item, detail };
      liveReview.current = loaded;
      setReview(loaded);
    } catch (cause) {
      if (reviewOwner.current !== owner) return;
      setError(
        cause instanceof Error
          ? cause.message
          : tr(
              "Belge ayrıntıları yüklenemedi.",
              "Could not load the document details.",
            ),
      );
    } finally {
      if (reviewOwner.current === owner) {
        reviewOwner.current = null;
        setReviewingId("");
      }
    }
  }

  async function approveSubmission() {
    const candidate = liveReview.current;
    if (!candidate || candidate.session !== session || approvalOwner.current) return;
    const { item, detail } = candidate;
    if (
      !(await confirmDialog({
        title: tr("Belge dış sağlayıcıya gönderilmek üzere onaylansın mı?", "Approve document for external submission?"),
        message: tr(
          `${detail.documentType} ${detail.documentNumber} belgesi dış sağlayıcıya gönderilmek üzere onaylanacak. Bu işlem dış sistemde sonuç doğurabilir.`,
          `${detail.documentType} ${detail.documentNumber} will be approved for external submission. This action may have effects in the external system.`,
        ),
        tone: "warning",
        confirmLabel: tr("Onayla", "Approve"),
      })) ||
      liveReview.current !== candidate ||
      approvalOwner.current
    )
      return;
    approvalOwner.current = candidate;
    setApproving(true);
    setBusyId(item.operationId);
    setError("");
    setNotice("");
    try {
      await fetchQueue(
        `/api/e-documents/submissions/${item.operationId}/approve`,
        token,
        requestApi,
        { method: "POST" },
      );
      if (activeSession.current !== session) return;
      setNotice(
        tr(
          "Gönderim onaylandı ve güvenli entegrasyon kuyruğuna alındı.",
          "The submission was approved and added to the secure integration queue.",
        ),
      );
      if (liveReview.current === candidate) clearReview();
      await load();
    } catch (cause) {
      if (activeSession.current !== session) return;
      setError(
        cause instanceof Error
          ? cause.message
          : tr("Gönderim onaylanamadı.", "Could not approve the submission."),
      );
    } finally {
      approvalOwner.current = null;
      setApproving(false);
      setBusyId("");
    }
  }

  async function reconcileIndeterminate(item: IntegrationOperation) {
    const selected = activeOperation.current;
    if (!selected || selected.operationId !== item.operationId || selected.status !== "Indeterminate" || reconcileOwner.current || providerLookup.current) return;
    const { outcome, reference, evidence } = reconciliationDrafts.get(item.operationId) ?? emptyReconciliationDraft;
    const confirmedSubmitted = outcome === "confirmed_submitted";
    if (confirmedSubmitted && !reference.trim()) {
      setError(
        tr(
          "Gönderildi olarak kapatmak için sağlayıcı referansını girin.",
          "Enter the provider reference to close this as submitted.",
        ),
      );
      return;
    }
    if (evidence.trim().length < 10) {
      setError(
        tr(
          "Dış sağlayıcıda yaptığınız kontrolü en az 10 karakterle açıklayın.",
          "Describe the check performed in the external provider portal (at least 10 characters).",
        ),
      );
      return;
    }
    const decision = confirmedSubmitted
      ? {
          title: tr(
            "Belge dış sağlayıcıda gönderilmiş olarak kaydedilsin mi?",
            "Record this document as submitted in the external provider?",
          ),
          confirmLabel: tr("Gönderildi olarak kaydet", "Record as submitted"),
        }
      : {
          title: tr(
            "Dış sağlayıcıda gönderilmediğini doğruladınız mı?",
            "Have you confirmed it was not submitted in the external provider?",
          ),
          message: tr(
            "İşlem gönderilmedi olarak kapatılacak ve otomatik tekrar yapılmayacak.",
            "The operation will close as not submitted and will not be retried automatically.",
          ),
          confirmLabel: tr("Gönderilmedi olarak kapat", "Close as not submitted"),
        };
    if (
      !(await confirmDialog({ ...decision, tone: "warning" })) ||
      activeOperation.current !== selected ||
      reconcileOwner.current
    ) return;
    reconcileOwner.current = selected;
    setBusyId(item.operationId);
    setError("");
    setNotice("");
    try {
      await fetchQueue(
        `/api/e-documents/submissions/${item.operationId}/reconcile`,
        token,
        requestApi,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            outcome,
            externalReference: confirmedSubmitted ? reference.trim() : null,
            evidenceSummary: evidence.trim(),
          }),
        },
      );
      if (activeSession.current !== session) return;
      setReconciliationDrafts(previous => {
        const next = new Map(previous);
        next.delete(item.operationId);
        return next;
      });
      if (activeOperation.current === selected) setNotice(
        confirmedSubmitted
          ? tr(
              "Gönderim sağlayıcı referansı ile kapatıldı. Mutabakat kaydı şifreli saklandı.",
              "Submission reconciled with the provider reference. The reconciliation record is stored encrypted.",
            )
          : tr(
              "İşlem “sağlayıcıda gönderilmedi” olarak kapatıldı. Otomatik yeniden gönderim yapılmadı.",
              "Operation was closed as “not submitted at provider.” No automatic resubmission was made.",
            ),
      );
      await load();
    } catch (cause) {
      if (activeOperation.current !== selected) return;
      setError(
        cause instanceof Error
          ? cause.message
          : tr(
              "Belirsiz gönderim mutabakatı kaydedilemedi.",
              "Could not save the indeterminate submission reconciliation.",
            ),
      );
    } finally {
      reconcileOwner.current = null;
      setBusyId(current => current === item.operationId ? "" : current);
    }
  }

  async function checkProviderStatus(item: IntegrationOperation) {
    const selected = activeOperation.current;
    if (!selected || selected.operationId !== item.operationId ||
      (selected.status !== "Indeterminate" && selected.status !== "Succeeded")) return;
    providerLookup.current?.abort();
    const owner = new AbortController();
    providerLookup.current = owner;
    setProviderLookupId(item.operationId);
    setError("");
    setNotice("");
    setProviderStatus(null);
    try {
      const result = await fetchQueue<EDocumentProviderStatus>(
        `/api/e-documents/submissions/${item.operationId}/provider-status`,
        token,
        requestApi,
        { signal: owner.signal },
      );
      if (providerLookup.current !== owner || activeOperation.current !== selected) return;
      if (result.operationId !== item.operationId) throw new Error("Unexpected operation result.");
      setProviderStatus(result);
      if (selected.status === "Indeterminate") {
        editReconciliationDraft(item.operationId, draft => draft.referenceEdited
          ? draft : { ...draft, reference: result.externalReference });
      }
      setNotice(item.status === "Indeterminate"
        ? tr(
            "Sağlayıcı durumu alındı. Kuyruk işlemi hâlâ belirsiz; sonucu kontrol edip mutabakatı ayrıca kaydedin.",
            "Provider status received. The queue operation is still indeterminate; review the result and record reconciliation separately.",
          )
        : tr(
            "Sağlayıcı durumu alındı. Kuyruk işleminin durumu değiştirilmedi.",
            "Provider status received. The queue operation was not changed.",
          ));
    } catch {
      if (providerLookup.current !== owner || activeOperation.current !== selected) return;
      setError(
        tr(
          "Sağlayıcı durumu alınamadı. Bulunamama veya bağlantı hatası gönderilmediğini kanıtlamaz; portaldan doğrulayın.",
          "Provider status could not be retrieved. A not-found response or connection error does not prove non-submission; verify it in the provider portal.",
        ),
      );
    } finally {
      if (providerLookup.current === owner) {
        providerLookup.current = null;
        setProviderLookupId("");
      }
    }
  }

  const totalPages = Math.max(1, Math.ceil((data?.totalCount || 0) / 25));
  const selectedSourceDocument = sourceDocuments.find((item) => item.id === documentId) ?? null;
  return (
    <div className="integration-queue-page list-v2">
      <ListPageHeader
        title={tr("Entegrasyon kuyruğu", "Integration queue")}
        description={tr(
          "Firma işlemlerini izleyin; yalnızca henüz çalışmamış işleri iptal edin.",
          "Monitor company operations; cancel only work that has not started.",
        )}
        count={data?.totalCount ?? null}
        countLabel={tr("kayıt", "records")}
      >
        {canManageEDocuments && <button ref={openDraftButton} type="button" className="primary" onClick={() => setNewSubmissionOpen(true)}>
          <Plus size={15} /> {tr("Yeni gönderim", "New submission")}
        </button>}
        <button
          className="secondary"
          onClick={() => void load()}
          disabled={loading}
        >
          <RefreshCw size={16} className={loading ? "queue-spin" : ""} />{" "}
          {tr("Yenile", "Refresh")}
        </button>
      </ListPageHeader>
      {error && (
        <div className="alert" role="alert">
          {error}
        </div>
      )}
      {notice && (
        <div className="notice" role="status">
          {notice}
        </div>
      )}
      {draftOpen && <>
      <section ref={draftDialog} tabIndex={-1} className="panel integration-queue-panel integration-submission-panel" role="dialog" aria-modal="true" aria-label={tr("Yeni gönderim", "New submission")}>
        <RecordFormPage
          variant="dialog"
          className="prf-flush prf-edoc"
          title={tr(`${documentTypeLabel(documentType)} gönderim taslağı`, `${documentTypeLabel(documentType)} submission draft`)}
          mode="create"
          subtitle={selectedSourceDocument ? `${selectedSourceDocument.number} · ${selectedSourceDocument.counterpartyName}` : tr("Belge seçilmedi", "No document selected")}
          busy={submitting}
          saveLabel={tr("Onay için taslak oluştur", "Create draft for approval")}
          onSubmit={(event) => void prepareSubmission(event)}
          onCancel={closeDraft}
          asideMode="always"
          aside={selectedSourceDocument ? <RecordDetailPanel
            ariaLabel={tr("Gönderilecek belge özeti", "Source document summary")}
            title={selectedSourceDocument.counterpartyName}
            code={selectedSourceDocument.number}
            kind={documentTypeLabel(documentType)}
            metrics={[{ label: tr("Belge toplamı", "Document total"), value: selectedSourceDocument.total.toLocaleString(locale(), { minimumFractionDigits: 2 }), unit: selectedSourceDocument.currencyCode }]}
            facts={[
              { label: tr("Düzenleme tarihi", "Issue date"), value: new Date(selectedSourceDocument.issueDate).toLocaleDateString(locale()) },
              { label: tr("Durum", "Status"), value: selectedSourceDocument.status },
              { label: tr("Para birimi", "Currency"), value: selectedSourceDocument.currencyCode },
            ]}
            onClose={() => undefined}
            showClose={false}
          /> : undefined}
          footerHints={[tr("Ctrl+S taslak oluştur · Esc kapat", "Ctrl+S create draft · Esc close")]}
          onReset={() => {
            if (draftInFlight.current) return;
            setDocumentId("");
            clearSourcePreview();
          }}
          status={
            sourceDocumentsError ? (
              <span className="rf-status-warning" role="alert">
                {tr(
                  "ERP belgeleri yüklenemedi:",
                  "Could not load ERP documents:",
                )}{" "}
                {sourceDocumentsError}
              </span>
            ) : !sourceDocumentsLoading && !sourceDocuments.length ? (
              <span role="status">
                {tr(
                  "Bu türde gönderime hazırlanabilecek açık ERP belgesi bulunamadı.",
                  "No open ERP documents are available to prepare for this type.",
                )}
              </span>
            ) : undefined
          }
        >
          <p className="prf-note">
            {tr(
              "Trendyol gönderimi e-Fatura ve e-Arşiv için hazırlanabilir. E-İrsaliye taşıma alanları eşlenene kadar kapalıdır; taslakları farklı bir firma yöneticisi onaylar.",
              "Trendyol submissions can be prepared for e-invoice and e-archive. E-dispatch is unavailable until transport fields are mapped; another company administrator approves drafts.",
            )}
          </p>
          <div aria-busy={sourceDocumentsLoading || submitting}>
            <RecordFormGroup
              title={tr("Gönderilecek Belge", "Document to Submit")}
              bodyClassName="rf-identity"
            >
              <label>
                {tr("Belge türü", "Document type")}
                <select
                  value={documentType}
                  disabled={submitting}
                  onChange={(event) => {
                    clearSourcePreview();
                    setDocumentId("");
                    setSourceDocumentResponse(null);
                    setSourceDocumentsLoading(true);
                    setDocumentType(event.target.value);
                  }}
                >
                  <option value="e-invoice">e-Fatura</option>
                  <option value="e-dispatch" disabled>
                    {tr(
                      "e-İrsaliye (eşleme bekliyor)",
                      "e-Dispatch (mapping pending)",
                    )}
                  </option>
                  <option value="e-archive">e-Arşiv</option>
                </select>
              </label>
              <label>
                <span>
                  {tr("ERP belgesi", "ERP document")} <RequiredMark />
                </span>
                <select
                  className="rf-must"
                  required
                  value={documentId}
                  disabled={
                    submitting || sourceDocumentsLoading || Boolean(sourceDocumentsError)
                  }
                  onChange={(event) => {
                    clearSourcePreview();
                    setDocumentId(event.target.value);
                  }}
                >
                  <option value="" hidden disabled>{sourceDocumentsLoading
                      ? tr("Belgeler yükleniyor…", "Loading documents…")
                      : tr("Belge seçin", "Select a document")}</option>
                  {sourceDocuments.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.number} ·{" "}
                      {new Date(item.issueDate).toLocaleDateString(locale())} ·{" "}
                      {item.counterpartyName} ·{" "}
                      {new Intl.NumberFormat(locale(), {
                        style: "currency",
                        currency: item.currencyCode,
                      }).format(item.total)}
                    </option>
                  ))}
                </select>
              </label>
              <button
                type="button"
                className="secondary prf-inline-btn"
                disabled={!documentId || previewing || submitting}
                onClick={() => void previewSourceDocument()}
              >
                {previewing
                  ? tr("Önizleme yükleniyor…", "Loading preview…")
                  : tr("Belge içeriğini önizle", "Preview document")}
              </button>
            </RecordFormGroup>
          </div>
        </RecordFormPage>
        <p className="muted">
          {tr(
            "Aynı belge için yeniden taslak oluşturmadan önce onay bekleyen gönderimleri ve işlem geçmişini kontrol edin.",
            "Check pending submissions and operation history before creating another draft for the same document.",
          )}
        </p>
        {sourcePreview && (
          <div
            className="integration-edoc-review"
            role="region"
            aria-label={tr(
              "E-belge taslak önizlemesi",
              "E-document draft preview",
            )}
          >
            <div>
              <h3>
                {tr(
                  "Sağlayıcıya hazırlanacak belge",
                  "Document prepared for the provider",
                )}
              </h3>
              <p className="muted">
                {documentTypeLabel(sourcePreview.documentType)} ·{" "}
                {sourcePreview.documentNumber} ·{" "}
                {new Date(sourcePreview.issueDate).toLocaleDateString(locale())}{" "}
                · {sourcePreview.currencyCode}
              </p>
            </div>
            <pre>{JSON.stringify(sourcePreview.document, null, 2)}</pre>
            <p className="muted">
              {tr(
                "Bu yalnızca kaynak ERP verisinin önizlemesidir. Resmî e-belge şeması, sağlayıcı eşlemesi veya GİB kabulü anlamına gelmez.",
                "This is only a preview of source ERP data. It does not imply an official e-document schema, provider mapping, or GİB acceptance.",
              )}
            </p>
          </div>
        )}
        <div className="boundary-note">
          <ShieldCheck size={16} />
          <span>
            {tr(
              "Bu temel katman veriyi yalnızca şifreli kuyrukta saklar. Gerçek sağlayıcı, alan eşlemesi, sandbox kabulü ve mevzuat uyumu ayrıca doğrulanmalıdır.",
              "This foundation stores data only in the encrypted queue. A real provider, field mapping, sandbox acceptance, and regulatory compliance must be validated separately.",
            )}
          </span>
        </div>
      </section>
      </>}
      {canManageEDocuments && <section className="panel integration-queue-panel">
        <div className="integration-queue-toolbar">
          <div>
            <h2>
              {tr("Onay bekleyen gönderimler", "Submissions awaiting approval")}
            </h2>
            <p className="muted">
              {tr(
                "Onaylayan kişi taslağı oluşturan kişiden farklı olmalıdır.",
                "The approver must be different from the person who created the draft.",
              )}
            </p>
          </div>
        </div>
        {submissionsError && (
          <div className="integration-inline-error" role="alert">
            {tr(
              "Onay bekleyen gönderimler yüklenemedi:",
              "Could not load pending submissions:",
            )}{" "}
            {submissionsError}
          </div>
        )}
        <div
          className="integration-queue-table-wrap"
          role="region"
          aria-label={tr(
            "Onay bekleyen gönderim tablosu",
            "Submissions awaiting approval table",
          )}
          tabIndex={0}
          aria-busy={submissionsLoading}
        >
          <AdvancedDataGrid
            className="integration-queue-table"
            gridId="e-document-submissions"
            {...screenViewGridDefaults(visibleSubmissionFields)}
          >
            <caption className="integration-visually-hidden">
              {tr(
                "Onay bekleyen e-belge gönderimleri",
                "E-document submissions awaiting approval",
              )}
            </caption>
            <thead>
              <tr>
                {visibleSubmissionFields.map((field) => (
                  <th key={field.key} scope="col">
                    {submissionFieldLabel(field)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {submissionsLoading ? (
                <tr>
                  <td colSpan={submissionColumnSpan} className="queue-empty" role="status">
                    {tr(
                      "Onay bekleyen gönderimler yükleniyor…",
                      "Loading submissions awaiting approval…",
                    )}
                  </td>
                </tr>
              ) : submissionsError ? (
                <tr>
                  <td colSpan={submissionColumnSpan} className="queue-empty">
                    {tr(
                      "Gönderim listesi görüntülenemiyor. Yenile düğmesini kullanın.",
                      "Cannot display the submission list. Use Refresh to try again.",
                    )}
                  </td>
                </tr>
              ) : submissions.length ? (
                submissions.map((item) => (
                  <tr key={item.operationId}>
                    {visibleSubmissionFields.map((field) =>
                      renderSubmissionCell(field, item),
                    )}
                  </tr>
                ))
              ) : (
                <tr>
                  <td colSpan={submissionColumnSpan} className="queue-empty">
                    {tr(
                      "Onay bekleyen gönderim yok.",
                      "No submissions are awaiting approval.",
                    )}
                  </td>
                </tr>
              )}
            </tbody>
          </AdvancedDataGrid>
        </div>
        {reviewItem && reviewDetail && (
          <div
            className="integration-edoc-review"
            role="region"
            aria-label={tr(
              "E-belge gönderim incelemesi",
              "E-document submission review",
            )}
          >
            <div>
              <h3>
                {tr(
                  "Gönderim içeriğini inceleyin",
                  "Review submission content",
                )}
              </h3>
              <p className="muted">
                {documentTypeLabel(reviewDetail.documentType)} ·{" "}
                {reviewDetail.documentNumber} ·{" "}
                {new Date(reviewDetail.issueDate).toLocaleDateString(locale())}{" "}
                · {reviewDetail.currencyCode}
              </p>
            </div>
            <pre>{JSON.stringify(reviewDetail.document, null, 2)}</pre>
            <p className="muted">
              {tr("Gönderen yönetici:", "Requested by:")}{" "}
              {reviewItem.requestedByUserId}.{" "}
              {tr(
                "Dış sağlayıcıya iletim ancak bu farklı yönetici onayladıktan sonra başlar.",
                "Submission to the external provider begins only after a different administrator approves it.",
              )}
            </p>
            <div className="integration-edoc-review-actions">
              <button
                className="secondary"
                onClick={() => {
                  clearReview();
                }}
              >
                {tr("Kapat", "Close")}
              </button>
              <button
                className="primary"
                disabled={busyId === reviewItem.operationId}
                onClick={() => void approveSubmission()}
              >
                {busyId === reviewItem.operationId
                  ? tr("Onaylanıyor…", "Approving…")
                  : tr(
                      "İnceledim, gönderimi onayla",
                      "I reviewed it, approve submission",
                    )}
              </button>
            </div>
          </div>
        )}
      </section>}
      <section className="panel integration-queue-panel list-v2-list">
        <IntegrationOperationsList
          status={status}
          statuses={statuses}
          data={data}
          loading={loading}
          page={page}
          totalPages={totalPages}
          selectedOperation={selectedOperation}
          busyId={busyId}
          reconciliationOutcome={reconciliationDraft.outcome}
          reconciliationReference={reconciliationDraft.reference}
          reconciliationEvidence={reconciliationDraft.evidence}
          providerLookupId={providerLookupId}
          providerStatus={providerStatus}
          onStatusChange={(value) => {
            setPage(1);
            setStatus(value);
          }}
          onSelectOperation={setSelectedOperationId}
          onCancel={(operation) => void cancel(operation)}
          onReconciliationOutcomeChange={outcome => {
            if (operationId) editReconciliationDraft(operationId, draft => ({ ...draft, outcome }));
          }}
          onReconciliationReferenceChange={reference => {
            if (operationId) editReconciliationDraft(operationId, draft => ({ ...draft, reference, referenceEdited: true }));
          }}
          onReconciliationEvidenceChange={evidence => {
            if (operationId) editReconciliationDraft(operationId, draft => ({ ...draft, evidence }));
          }}
          onReconcile={(operation) => void reconcileIndeterminate(operation)}
          onCheckProviderStatus={(operation) => void checkProviderStatus(operation)}
          onPageChange={(delta) => setPage((value) => value + delta)}
          tr={tr}
          locale={locale}
          statusLabel={statusLabel}
          fields={operationFields}
        />
      </section>
      <div className="boundary-note integration-queue-boundary">
        <ShieldCheck size={16} />
        <span>
          {tr(
            "Geçici ve yeniden denenebilir hatalarda worker, deneme sınırına kadar aynı sağlayıcı idempotency anahtarıyla tekrar deneyebilir. Sınır aşıldıktan sonra son durumdaki başarısız veya belirsiz işlemler otomatik tekrarlanmaz; dış sistem sonucunu operatör incelemelidir.",
            "For transient and retryable failures, the worker may retry with the same provider idempotency key up to the attempt limit. After the limit, terminal failed or indeterminate operations are not retried automatically; an operator must review the external system outcome.",
          )}
        </span>
      </div>
    </div>
  );
}
