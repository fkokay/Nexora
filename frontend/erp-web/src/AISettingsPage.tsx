import { useEffect, useId, useState, type FormEvent } from "react";
import "./ai-settings.css";
import AIProviderInspector from "./ai-settings/components/AIProviderInspector";
import AIProviderSettingsForm from "./ai-settings/components/AIProviderSettingsForm";
import AILiveEvaluationSection from "./ai-settings/components/AILiveEvaluationSection";
import { SettingsPageHeader } from "./workspace-settings/components/SettingsPageHeader";
import type {
  AIProviderSettings,
  LiveAiEvaluationResult,
} from "./ai-settings/components/aiSettingsPresentation";

type RequestApi = <T>(
  url: string,
  token?: string,
  init?: RequestInit,
) => Promise<T>;

export default function AISettingsPage({
  token,
  requestApi,
  english,
  title,
}: {
  token: string;
  requestApi: RequestApi;
  english: boolean;
  title: string;
}) {
  const formId = useId();
  const [settings, setSettings] = useState<AIProviderSettings | null>(null);
  const [provider, setProvider] = useState<"OpenAI" | "NVIDIA">("OpenAI");
  const [openAIKey, setOpenAIKey] = useState(""),
    [nvidiaKey, setNvidiaKey] = useState(""),
    [openAIModel, setOpenAIModel] = useState("gpt-6-astra"),
    [nvidiaModel, setNvidiaModel] = useState("");
  const [openAIModels, setOpenAIModels] = useState<string[]>([]),
    [nvidiaModels, setNvidiaModels] = useState<string[]>([]),
    [loadingOpenAIModels, setLoadingOpenAIModels] = useState(false),
    [loadingNvidiaModels, setLoadingNvidiaModels] = useState(false);
  const [clearOpenAI, setClearOpenAI] = useState(false),
    [clearNvidia, setClearNvidia] = useState(false);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const [evaluationStatus, setEvaluationStatus] = useState<
      "unknown" | "enabled" | "disabled"
    >("unknown"),
    [evaluationBusy, setEvaluationBusy] = useState(false),
    [evaluationError, setEvaluationError] = useState(""),
    [evaluationResult, setEvaluationResult] =
      useState<LiveAiEvaluationResult | null>(null);

  useEffect(() => {
    let current = true;
    setSettings(null);
    setError("");
    setNotice("");
    setOpenAIKey("");
    setNvidiaKey("");
    setOpenAIModels([]);
    setNvidiaModels([]);
    setClearOpenAI(false);
    setClearNvidia(false);
    void requestApi<AIProviderSettings>("/api/ai-settings", token).then(result => {
      if (!current) return;
      setSettings(result);
      setProvider(result.provider);
      setOpenAIModel(result.openAIModel);
      setNvidiaModel(result.nvidiaModel);
      setEvaluationStatus(result.liveEvaluationEnabled ? "enabled" : "disabled");
    }).catch(error => { if (current) setError((error as Error).message); });
    return () => { current = false; };
  }, [token, requestApi]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (busy || !settings) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const result = await requestApi<AIProviderSettings>(
        "/api/ai-settings",
        token,
        {
          method: "PUT",
          body: JSON.stringify({
            provider,
            openAIKey: openAIKey || null,
            openAIModel,
            nvidiaKey: nvidiaKey || null,
            nvidiaModel,
            clearOpenAIKey: clearOpenAI,
            clearNvidiaKey: clearNvidia,
          }),
        },
      );
      setSettings(result);
      setEvaluationStatus(
        result.liveEvaluationEnabled ? "enabled" : "disabled",
      );
      setOpenAIKey("");
      setNvidiaKey("");
      setClearOpenAI(false);
      setClearNvidia(false);
      setNotice("AI sağlayıcı ayarları güvenli biçimde kaydedildi.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function loadOpenAIModels() {
    setLoadingOpenAIModels(true);
    setError("");
    setNotice("");
    try {
      const result = await requestApi<{ models: string[] }>(
        "/api/ai-settings/openai-models",
        token,
        { method: "POST", body: JSON.stringify({ apiKey: openAIKey || null }) },
      );
      setOpenAIModels(result.models);
      setNotice(`${result.models.length} OpenAI modeli yüklendi.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingOpenAIModels(false);
    }
  }
  async function loadNvidiaModels() {
    setLoadingNvidiaModels(true);
    setError("");
    setNotice("");
    try {
      const result = await requestApi<{ models: string[] }>(
        "/api/ai-settings/nvidia-models",
        token,
        { method: "POST", body: JSON.stringify({ apiKey: nvidiaKey || null }) },
      );
      setNvidiaModels(result.models);
      setNotice(`${result.models.length} NVIDIA modeli yüklendi.`);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoadingNvidiaModels(false);
    }
  }
  async function runSyntheticEvaluation() {
    setEvaluationBusy(true);
    setEvaluationError("");
    setEvaluationResult(null);
    try {
      const result = await requestApi<LiveAiEvaluationResult>(
        "/api/ai-settings/live-evaluation",
        token,
        {
          method: "POST",
          body: JSON.stringify({ caseId: "inventory-arithmetic" }),
        },
      );
      setEvaluationStatus("enabled");
      setEvaluationResult(result);
    } catch (e) {
      const message = (e as Error).message;
      setEvaluationError(message);
      if (/\b404\b|not found|bulunamadı/i.test(message)) {
        setEvaluationStatus("disabled");
        setEvaluationError(
          "Sentetik kalite testi bu sunucuda kapalı. TenantAdmin, sunucu ayarında AI:LiveEvaluation:Enabled=true değerini açıp API’yi yeniden başlatmalıdır.",
        );
      } else if (!/\b401\b|\b403\b/.test(message))
        setEvaluationStatus("enabled");
    } finally {
      setEvaluationBusy(false);
    }
  }

  return (
    <div className="settings-ai">
      <SettingsPageHeader section title={title} english={english} dirty={false}
        description={english ? "Manage connection and model preferences." : "Bağlantı ve model tercihlerini yönetin."}
        actions={<button type="submit" form={formId} className="primary settings-ai-save" disabled={busy || !settings}>
          {busy ? (english ? "Saving…" : "Kaydediliyor…") : (english ? "Save" : "Kaydet")}
        </button>} />
      {error && <div className="alert inline-alert" role="alert">{error}</div>}
      {notice && <div className="notice" role="status">{notice}</div>}
      {!settings && !error && <p role="status">{english ? "Loading provider settings…" : "Sağlayıcı ayarları yükleniyor…"}</p>}
      {settings && <>
        <div className="settings-ai-form">
          <AIProviderSettingsForm
            settings={settings}
            english={english}
            formId={formId}
            provider={provider}
            setProvider={setProvider}
            openAIKey={openAIKey}
            setOpenAIKey={setOpenAIKey}
            nvidiaKey={nvidiaKey}
            setNvidiaKey={setNvidiaKey}
            openAIModel={openAIModel}
            setOpenAIModel={setOpenAIModel}
            nvidiaModel={nvidiaModel}
            setNvidiaModel={setNvidiaModel}
            openAIModels={openAIModels}
            nvidiaModels={nvidiaModels}
            loadingOpenAIModels={loadingOpenAIModels}
            loadingNvidiaModels={loadingNvidiaModels}
            clearOpenAI={clearOpenAI}
            setClearOpenAI={setClearOpenAI}
            clearNvidia={clearNvidia}
            setClearNvidia={setClearNvidia}
            onSave={save}
            busy={busy}
            onLoadOpenAIModels={() => void loadOpenAIModels()}
            onLoadNvidiaModels={() => void loadNvidiaModels()}
          />
        </div>
        <details className="settings-ai-advanced">
          <summary>{english ? "Provider details and diagnostics" : "Sağlayıcı ayrıntıları ve tanılama"}</summary>
        <AIProviderInspector
          settings={settings}
          provider={provider}
          openAIModel={openAIModel}
          nvidiaModel={nvidiaModel}
          openAIModels={openAIModels}
          nvidiaModels={nvidiaModels}
        />
        <AILiveEvaluationSection
          settings={settings}
          evaluationStatus={evaluationStatus}
          evaluationBusy={evaluationBusy}
          evaluationError={evaluationError}
          evaluationResult={evaluationResult}
          onRun={() => void runSyntheticEvaluation()}
        />
        </details>
      </>}
    </div>
  );
}
