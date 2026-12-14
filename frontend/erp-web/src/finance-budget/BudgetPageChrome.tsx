import { ListPageHeader } from "../list-page/ListPageHeader";
import type { Plan } from "./types";

export const BUDGET_DESCRIPTION = "Aylık gelir ve gider hedeflerini yevmiye gerçekleşenleriyle aynı ekranda izleyin.";

type Props = {
  showHeader: boolean;
  plans: Plan[];
  loading: boolean;
  error: string;
  notice: string;
  onRetry: () => void;
};

export function BudgetPageChrome({
  showHeader,
  plans,
  loading,
  error,
  notice,
  onRetry,
}: Props) {
  return (
    <>
      {showHeader && <ListPageHeader
        title="Bütçe planı ve gerçekleşen"
        description={BUDGET_DESCRIPTION}
        count={loading && plans.length === 0 ? null : plans.length}
        countLabel="bütçe"
      />}
      {error && (
        <div className="alert inline-alert budget-alert" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="row-action"
            onClick={onRetry}
            disabled={loading}
          >
            Yeniden dene
          </button>
        </div>
      )}
      {notice && (
        <div className="notice inline-notice budget-notice" role="status">
          {notice}
        </div>
      )}
    </>
  );
}

export function BudgetBoundaryNote({ baseCurrency }: { baseCurrency: string }) {
  return (
    <div className="boundary-note">
      <span>
        Gerçekleşen değerler yalnız mali yıldaki yevmiye kayıtlarından ve
        firmanın baz para birimi ({baseCurrency || "yükleniyor"}) üzerinden
        hesaplanır. Gelir hesabında alacak − borç, gider hesabında borç − alacak
        kullanılır. Bu ekran kur çevrimi, bordro veya vergi mevzuatı hesabı
        yapmaz.
      </span>
    </div>
  );
}
