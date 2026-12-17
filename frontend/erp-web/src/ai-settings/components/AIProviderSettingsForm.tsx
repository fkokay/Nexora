import { NativeSelectEmptyOption } from "../../design/NativeSelectEmptyOption";
import AdvancedDataGrid from "../../AdvancedDataGrid";
import { ShieldCheck } from "lucide-react";
import { useId, type FormEvent } from "react";
import type { AIProviderSettings } from "./aiSettingsPresentation";
import {
  formatOpenAiUsdPrice,
  OPENAI_GPT6_COMPARISON,
  OPENAI_MODEL_PRICES,
} from "./aiSettingsPresentation";

type Props = {
  settings: AIProviderSettings;
  english: boolean;
  formId: string;
  provider: "OpenAI" | "NVIDIA";
  setProvider: (provider: "OpenAI" | "NVIDIA") => void;
  openAIKey: string;
  setOpenAIKey: (value: string) => void;
  nvidiaKey: string;
  setNvidiaKey: (value: string) => void;
  openAIModel: string;
  setOpenAIModel: (value: string) => void;
  nvidiaModel: string;
  setNvidiaModel: (value: string) => void;
  openAIModels: string[];
  nvidiaModels: string[];
  loadingOpenAIModels: boolean;
  loadingNvidiaModels: boolean;
  clearOpenAI: boolean;
  setClearOpenAI: (value: boolean) => void;
  clearNvidia: boolean;
  setClearNvidia: (value: boolean) => void;
  onSave: (event: FormEvent) => void;
  onLoadOpenAIModels: () => void;
  onLoadNvidiaModels: () => void;
  /** True while the settings are being saved; disables the save command. */
  busy?: boolean;
};

type CredentialCardProps = {
  title: string;
  english: boolean;
  configured: boolean;
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
  helpText: string;
  clearLabel: string;
  clear: boolean;
  onClearChange: (value: boolean) => void;
};

function CredentialCard({
  title,
  english,
  configured,
  value,
  onChange,
  placeholder,
  helpText,
  clearLabel,
  clear,
  onClearChange,
}: CredentialCardProps) {
  const id = useId();
  const hintId = id + "-hint";
  return <div className="settings-ai-field">
    <label htmlFor={id}>{title}</label>
    <div className="settings-ai-key">
      <input id={id} type="password" autoComplete="new-password" value={value}
        onChange={event => onChange(event.target.value)} maxLength={1024}
        placeholder={configured ? "••••••••••••••••••••" : placeholder} aria-describedby={hintId} />
      <small id={hintId}>{english ? "The saved key is never displayed." : "Anahtar ekranda gösterilmez."} {helpText}</small>
      {configured && <label className="settings-ai-clear">
        <input type="checkbox" checked={clear} onChange={event => onClearChange(event.target.checked)} />{clearLabel}
      </label>}
    </div>
  </div>;

}

function OpenAIModelSettings({
  model,
  setModel,
  models,
  loading,
  english,
  onLoad,
}: {
  model: string;
  setModel: (value: string) => void;
  models: string[];
  loading: boolean;
  english: boolean;
  onLoad: () => void;
}) {
  const modelId = useId();
  return (
    <div className="settings-ai-field settings-ai-model-select">
        <label htmlFor={modelId}>
          {english ? "Text model" : "Metin modeli"}
        </label>
        <div className="settings-ai-model-control">
          <select
            id={modelId}
            value={model}
            onChange={(event) => setModel(event.target.value)}
            disabled={models.length === 0 && !model}
          >
            <NativeSelectEmptyOption value={model}>{english ? "Select a model" : "Model seçin"}</NativeSelectEmptyOption>
            {model && !models.includes(model) && (
              <option value={model}>{model} · kayıtlı</option>
            )}
            {models.map((item) => {
              const price = OPENAI_MODEL_PRICES[item];
              return (
                <option key={item} value={item}>
                  {item}
                  {price
                    ? ` · ${formatOpenAiUsdPrice(price.inputUsdPerMillion)} input / ${formatOpenAiUsdPrice(price.outputUsdPerMillion)} output per 1M tokens (USD)`
                    : ""}
                </option>
              );
            })}
          </select>
        <button
          type="button"
          className="secondary prf-inline-btn"
          onClick={onLoad}
          disabled={loading}
        >
          {loading ? (english ? "Loading…" : "Yükleniyor…") : (english ? "Load models" : "Modelleri getir")}
        </button>
      </div>
    </div>
  );
}

function OpenAIModelDetails({ model }: { model: string }) {
  return (<div className="settings-ai-model-details">
      {model && (
        <div className="ai-model-cost">
          <b>Seçili model maliyeti · {model}</b>
          {OPENAI_MODEL_PRICES[model] ? (
            <p>
              Girdi{" "}
              <strong>
                {formatOpenAiUsdPrice(
                  OPENAI_MODEL_PRICES[model].inputUsdPerMillion,
                )}
              </strong>{" "}
              / 1M token <span>·</span> Çıktı{" "}
              <strong>
                {formatOpenAiUsdPrice(
                  OPENAI_MODEL_PRICES[model].outputUsdPerMillion,
                )}
              </strong>{" "}
              / 1M token
            </p>
          ) : (
            <p>
              Bu model için fiyat bilgisi listede yok. Güncel tutarı OpenAI
              fiyatlandırma sayfasından doğrulayın.
            </p>
          )}
          <small>
            USD / 1M metin tokenı · Standart işleme, kısa bağlam · Fiyatlar
            27.10.2026 tarihinde doğrulandı. 272K üzeri girdi, farklı işleme
            türleri ve bölgesel uç noktalar farklı fiyatlanabilir.
          </small>
        </div>
      )}
      <details className="ai-model-comparison">
        <summary>{"GPT-6 model kar\u015f\u0131la\u015ft\u0131rmas\u0131"}</summary>
        <div className="ai-model-comparison-scroll tenant-page-embedded-grid">
          <AdvancedDataGrid className="ai-model-comparison-grid" aria-label="GPT-6 model karşılaştırması"
            embedded hideSearch hideColumnChooser hideFilters hidePivot hideExport hideExportCommand
            enableRowSelection={false} externalPagination hideFooter fillColumns>
            <thead>
              <tr>
                <th>Model</th>
                <th>Kullanım</th>
                <th>Girdi · USD / 1M token</th>
                <th>Çıktı · USD / 1M token</th>
                <th>Bağlam</th>
              </tr>
            </thead>
            <tbody>
              {OPENAI_GPT6_COMPARISON.map((item) => {
                const price = OPENAI_MODEL_PRICES[item.id];
                return (
                  <tr
                    key={item.id}
                    className={model === item.id ? "selected" : ""}
                  >
                    <td>
                      <b>{item.name}</b>
                      <small>{item.id}</small>
                    </td>
                    <td>{item.use}</td>
                    <td>
                      {price
                        ? formatOpenAiUsdPrice(price.inputUsdPerMillion)
                        : "Fiyat yok"}
                    </td>
                    <td>
                      {price
                        ? formatOpenAiUsdPrice(price.outputUsdPerMillion)
                        : "Fiyat yok"}
                    </td>
                    <td>1.05M token</td>
                  </tr>
                );
              })}
            </tbody>
          </AdvancedDataGrid>
        </div>
        <small>
          Fiyatlar USD cinsindendir; model erişimi API hesabınıza göre değişir.{" "}
          <a
            href="https://developers.openai.com/api/docs/pricing"
            target="_blank"
            rel="noreferrer"
          >
            Güncel fiyatları OpenAI’de görüntüleyin
          </a>
          .
        </small>
      </details>
    </div>
  );
}

function NvidiaModelSettings({
  model,
  setModel,
  models,
  loading,
  english,
  onLoad,
}: {
  model: string;
  setModel: (value: string) => void;
  models: string[];
  loading: boolean;
  english: boolean;
  onLoad: () => void;
}) {
  const modelId = useId();
  return (
    <div className="settings-ai-field settings-ai-model-select">
        <label htmlFor={modelId}>
          {english ? "Text model" : "Metin modeli"}
        </label>
        <div className="settings-ai-model-control">
          <select
            id={modelId}
            value={model}
            onChange={(event) => setModel(event.target.value)}
            disabled={models.length === 0 && !model}
          >
            <NativeSelectEmptyOption value={model}>{english ? "Select a model" : "Model seçin"}</NativeSelectEmptyOption>
            {model && !models.includes(model) && (
              <option value={model}>{model} · kayıtlı</option>
            )}
            {models.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        <button
          type="button"
          className="secondary prf-inline-btn"
          onClick={onLoad}
          disabled={loading}
        >
          {loading ? (english ? "Loading…" : "Yükleniyor…") : (english ? "Load models" : "Modelleri getir")}
        </button>
      </div>
    </div>
  );
}

export default function AIProviderSettingsForm({
  settings, formId, english, provider, setProvider, openAIKey, setOpenAIKey, nvidiaKey, setNvidiaKey,
  openAIModel, setOpenAIModel, nvidiaModel, setNvidiaModel, openAIModels, nvidiaModels, loadingOpenAIModels,
  loadingNvidiaModels, clearOpenAI, setClearOpenAI, clearNvidia, setClearNvidia,
  onSave, onLoadOpenAIModels, onLoadNvidiaModels, busy,
}: Props) {
  const providerId = useId();
  const openAi = provider === "OpenAI";
  return <form id={formId} onSubmit={onSave}>
    <fieldset className="settings-ai-fields" disabled={busy}>
      <legend>{english ? "AI provider connection" : "AI sağlayıcı bağlantısı"}</legend>
      <div className="settings-ai-field">
        <label htmlFor={providerId}>{english ? "Provider" : "Sağlayıcı"}</label>
        <select id={providerId} value={provider} onChange={event => setProvider(event.target.value as "OpenAI" | "NVIDIA")}>
          <option value="OpenAI">OpenAI</option>
          <option value="NVIDIA">NVIDIA NIM</option>
        </select>
      </div>
      {openAi
        ? <OpenAIModelSettings english={english} model={openAIModel} setModel={setOpenAIModel} models={openAIModels}
            loading={loadingOpenAIModels} onLoad={onLoadOpenAIModels} />
        : <NvidiaModelSettings english={english} model={nvidiaModel} setModel={setNvidiaModel} models={nvidiaModels}
            loading={loadingNvidiaModels} onLoad={onLoadNvidiaModels} />}
      <CredentialCard title={english ? "API key" : "API anahtarı"} english={english}
        configured={openAi ? settings.openAIKeyConfigured : settings.nvidiaKeyConfigured}
        value={openAi ? openAIKey : nvidiaKey} onChange={openAi ? setOpenAIKey : setNvidiaKey}
        placeholder={openAi ? "sk-…" : "nvapi-…"}
        helpText={english ? "Enter a new key to replace the current one." : "Değiştirmek için yeni bir anahtar girin."}
        clearLabel={openAi ? (english ? "Remove the OpenAI key" : "OpenAI anahtarını sil")
          : (english ? "Remove the NVIDIA key" : "NVIDIA anahtarını sil")}
        clear={openAi ? clearOpenAI : clearNvidia} onClearChange={openAi ? setClearOpenAI : setClearNvidia} />
    </fieldset>
    <section className="settings-ai-model-options">
      <h3>{english ? "Model settings" : "Model ayarları"}</h3>
      <p>{english ? "Default model and usage options." : "Varsayılan model ve kullanım seçenekleri."}</p>
      {openAi && <OpenAIModelDetails model={openAIModel} />}
      <div className="boundary-note"><ShieldCheck size={17} aria-hidden="true" />
        <span>{english
          ? "API keys are stored encrypted and never displayed. The provider applies to this company's Studio AI chat."
          : "API anahtarları şifrelenerek saklanır ve tekrar gösterilmez. Sağlayıcı seçimi bu firmanın Studio AI sohbetine uygulanır."}</span>
      </div>
    </section>
  </form>;
}
