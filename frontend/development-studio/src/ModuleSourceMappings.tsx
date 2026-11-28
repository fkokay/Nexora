import { useEffect, useState, type FormEvent } from "react";
import { AlertCircle, CheckCircle2, ShieldCheck, X } from "lucide-react";
import { api } from "./api";
import { confirmDialog } from "./ui/confirmDialog";
import { Dialog } from "./ui/Dialog";
import "./studio-tools.css";

type Project = {
  id: string;
  name: string;
  repositoryUrl: string;
  defaultBranch: string;
};
type Mapping = {
  id: string;
  moduleCode: string;
  projectId: string;
  projectName: string;
  repositoryUrl: string;
  ref: string;
  pathAllowlist: string[];
  createdAt: string;
};

type ModuleSourceRequest = <T>(path: string, token: string) => Promise<T>;

export async function loadModuleSourceData(
  projectId: string,
  token: string,
  request: ModuleSourceRequest = api,
) {
  const [mappingResult, moduleResult] = await Promise.allSettled([
    request<Mapping[]>(`/studio/projects/${projectId}/module-source-mappings`, token),
    request<string[]>("/studio/modules/active", token),
  ]);
  if (mappingResult.status === "rejected") throw mappingResult.reason;
  return {
    mappings: mappingResult.value,
    moduleCodes: moduleResult.status === "fulfilled" ? moduleResult.value : [],
    moduleError: moduleResult.status === "rejected"
      ? `Etkin modül listesi alınamadı: ${(moduleResult.reason as Error).message}. Kayıtlı eşlemeler aşağıda gösteriliyor.`
      : "",
  };
}

export function ModuleSourceMappings({
  token,
  project,
  onClose,
}: {
  token: string;
  project: Project;
  onClose: () => void;
}) {
  const [items, setItems] = useState<Mapping[]>([]),
    [moduleCodes, setModuleCodes] = useState<string[]>([]),
    [moduleCode, setModuleCode] = useState(""),
    [ref, setRef] = useState(project.defaultBranch),
    [paths, setPaths] = useState(""),
    [confirmed, setConfirmed] = useState(false),
    [loading, setLoading] = useState(true),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(""),
    [moduleError, setModuleError] = useState(""),
    [notice, setNotice] = useState("");
  async function load() {
    setError("");
    setModuleError("");
    try {
      const data = await loadModuleSourceData(project.id, token);
      setItems(data.mappings);
      setModuleCodes(data.moduleCodes);
      setModuleCode((current) => current || data.moduleCodes[0] || "");
      setModuleError(data.moduleError);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    void load();
  }, [project.id, token]);
  async function save(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await api<Mapping>("/studio/projects/module-source-mappings", token, {
        method: "POST",
        body: JSON.stringify({
          projectId: project.id,
          moduleCode: moduleCode.trim(),
          ref: ref.trim(),
          pathAllowlist: paths
            .split(/\r?\n/)
            .map((x) => x.trim())
            .filter(Boolean),
          mappingConfirmed: confirmed,
        }),
      });
      setNotice(
        "Modül bağlantısı firmaya kaydedildi ve işlem geçmişine eklendi.",
      );
      setModuleCode("");
      setPaths("");
      setConfirmed(false);
      await load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(item: Mapping) {
    if (
      !(await confirmDialog({
        title: `${item.moduleCode} kaynak eşlemesi kaldırılsın mı?`,
        message: "Modül bu projedeki kaynak koduyla eşleşmez. Eşlemeyi daha sonra yeniden ekleyebilirsiniz.",
        tone: "danger",
        confirmLabel: "Eşlemeyi kaldır",
      }))
    )
      return;
    setBusy(true);
    setError("");
    try {
      await api<void>(
        `/studio/projects/module-source-mappings/${item.id}`,
        token,
        { method: "DELETE" },
      );
      setItems((current) => current.filter((x) => x.id !== item.id));
      setNotice("Eşleme kaldırıldı ve denetim kaydına eklendi.");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      // The disabled Kaldır button (or its removed row) drops focus; keep it inside the dialog.
      requestAnimationFrame(() => {
        if (document.activeElement === document.body)
          document.getElementById("module-source-list-title")?.focus();
      });
    }
  }
  return (
    <Dialog
      onClose={onClose}
      dismissible={!busy}
      labelledBy="module-source-mappings-title"
      describedBy="module-source-mappings-sub"
      className="ns-tool-dialog"
    >
      <header className="ns-dialog-head">
        <div>
          <h2 id="module-source-mappings-title">Modül kaynak eşlemeleri</h2>
        </div>
        <button
          type="button"
          className="ns-btn ns-btn-sm ns-btn-ghost"
          onClick={onClose}
          aria-label="Kapat"
        >
          <X size={18} />
        </button>
      </header>
      <div className="ns-dialog-body">
        <p className="ns-dialog-sub" id="module-source-mappings-sub">
          Hedef proje:{" "}
          <b className="ns-mono tools-repo">{project.repositoryUrl}</b>. Proje
          bağlantısı burada değiştirilemez. Eşleme bilgilerini siz doğrularsınız.
        </p>
        {error && (
          <div className="ns-callout is-danger" role="alert">
            <AlertCircle size={16} />
            <span>{error}</span>
          </div>
        )}
        {moduleError && (
          <div className="ns-callout is-warning" role="status">
            <AlertCircle size={16} />
            <span>{moduleError}</span>
          </div>
        )}
        {notice && (
          <div className="ns-callout is-success" role="status">
            <CheckCircle2 size={16} />
            <span>{notice}</span>
          </div>
        )}
        <form className="tools-form" onSubmit={save}>
          <label className="ns-field">
            <span className="ns-field-label">Etkin modül</span>
              <select
                value={moduleCode}
                onChange={(e) => setModuleCode(e.target.value)}
                required
                disabled={moduleCodes.length === 0}
              >
                <option value="">
                  {moduleCodes.length ? "Modül seçin" : "Modül listesi kullanılamıyor"}
                </option>
                {moduleCodes.map((code) => (
                  <option key={code} value={code}>
                    {code}
                  </option>
                ))}
              </select>
              <span className="ns-field-hint">
                Yalnızca bu firmada etkin olan modüller gösterilir.
              </span>
          </label>
          <details className="module-source-advanced">
            <summary>Gelişmiş ayarlar</summary>
            <div className="tools-form-row">
            <label className="ns-field">
              <span className="ns-field-label">Kaynak dalı</span>
              <input
                className="ns-mono"
                value={ref}
                onChange={(e) => setRef(e.target.value)}
                maxLength={256}
                required
                placeholder="main"
              />
            </label>
          </div>
          <label className="ns-field">
            <span className="ns-field-label">İzin verilen kaynak yolları</span>
            <textarea
              className="ns-mono"
              value={paths}
              onChange={(e) => setPaths(e.target.value)}
              maxLength={4000}
              required
              rows={4}
              placeholder={
                "modules/inventory-tools\nfrontend/modules/inventory-tools"
              }
            />
            <span className="ns-field-hint">
              Her satıra bir klasör veya dosya yolu yazın.
            </span>
          </label>
          </details>
          <label className="ns-check">
            <input
              type="checkbox"
              checked={confirmed}
              onChange={(e) => setConfirmed(e.target.checked)}
              required
            />
            <span>
              Bu modül için doğru proje, dal ve kaynak yollarını doğruladım.
              Kaydetme yalnız eşleme kaydı oluşturur.
            </span>
          </label>
          <div className="tools-form-foot">
            <span>
              <ShieldCheck size={14} /> Proje bağlantısı ve yayın onayları ayrı kalır
            </span>
            <button
              className="ns-btn ns-btn-primary"
              disabled={busy || !confirmed}
            >
              {busy ? "Kaydediliyor…" : "Eşlemeyi kaydet"}
            </button>
          </div>
        </form>
        <section className="tools-section" aria-labelledby="module-source-list-title">
          <div className="ns-card-head">
            <h3 id="module-source-list-title" tabIndex={-1}>Bu projeye bağlı modüller</h3>
            <span className="ns-badge">{items.length} eşleme</span>
          </div>
          {loading ? (
            <div className="ns-empty">Eşlemeler yükleniyor…</div>
          ) : items.length ? (
            <div className="ns-table-wrap">
              <table className="ns-table tools-table">
                <thead>
                  <tr>
                    <th scope="col">Modül</th>
                    <th scope="col">Proje · dal</th>
                    <th scope="col">Kaynak yolları</th>
                    <th scope="col">
                      <span className="ns-sr-only">İşlemler</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {items.map((item) => (
                    <tr key={item.id}>
                      <td>
                        <b>{item.moduleCode}</b>
                      </td>
                      <td className="tools-cell-mono">
                        {item.repositoryUrl}
                        <span className="ns-badge is-accent">{item.ref}</span>
                      </td>
                      <td className="tools-cell-mono">
                        {item.pathAllowlist.join(" · ")}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="ns-btn ns-btn-sm tools-danger"
                          disabled={busy}
                          onClick={() => void remove(item)}
                          aria-label={`${item.moduleCode} eşlemesini kaldır`}
                        >
                          Kaldır
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="ns-empty">
              <b>Henüz modül bağlanmadı</b>
              Bu projeye bağlı modül eşlemesi yok.
            </div>
          )}
        </section>
        <details className="module-source-advanced">
          <summary>Gelişmiş bilgi</summary>
          <p>Bu kayıt yalnızca firmadaki kaynak bağlantısını saklar. Kaynak kodunu indirmez, çalıştırmaz veya yayımlamaz.</p>
        </details>
      </div>
    </Dialog>
  );
}
