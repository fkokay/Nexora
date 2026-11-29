import { ShieldCheck } from "lucide-react";
import type { AIProviderSettings } from "./aiSettingsPresentation";

type Props = {
  settings: AIProviderSettings | null;
  openAIModel: string;
  nvidiaModel: string;
  error: string;
  notice: string;
  busy: boolean;
};

export default function AISettingsHeader({
  settings,
  openAIModel,
  nvidiaModel,
  error,
  notice,
  busy,
}: Props) {
  return (
    <>
      <div className="page-heading ai-settings-page-heading screen-page-header">
        <div>
          <h1>AI sağlayıcı ayarları</h1>
        </div>
      </div>
      {error && <div className="alert">{error}</div>}
      {notice && <div className="notice">{notice}</div>}
      <div className="ai-settings-commandbar">
        <div>
          <small>FİRMA PROFİLİ</small>
          <b>
            {settings
              ? `${settings.provider} · ${settings.provider === "OpenAI" ? openAIModel || "Model seçilmedi" : nvidiaModel || "Model seçilmedi"}`
              : "Ayarlar yükleniyor"}
          </b>
          <span>
            {settings?.liveEvaluationEnabled
              ? "Sentetik kalite testi açık"
              : "Sağlayıcı ayarları"}
          </span>
        </div>
        <span className="ai-commandbar-scope">
          <ShieldCheck size={14} /> Firma ayarı
        </span>
        {busy && <span role="status">Kaydediliyor…</span>}
      </div>
    </>
  );
}
