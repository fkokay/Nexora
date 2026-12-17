import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";
import { Plus } from "lucide-react";

type Props = {
  admin: boolean;
  publishedCount: number;
  draftCount: number;
  evaluationCount: number;
  matchedCount: number;
  canCreate: boolean;
  onCreate: () => void;
};

export function BusinessRulesHeader({
  admin,
  publishedCount,
  draftCount,
  evaluationCount,
  matchedCount,
  canCreate,
  onCreate,
}: Props) {
  return (
    <>
      <PageHeadingFrame
        identity={<>
          <PageHeadingIdentity listTitle title="İş kuralları" />
          <p className="nx-page-heading__description">Desteklenen ERP olaylarını koşullara göre onay akışlarına yönlendirin.</p>
        </>}
        actions={canCreate ? (
          <button type="button" className="primary page-shell-action page-shell-action--primary" onClick={onCreate}>
            <Plus size={16} aria-hidden="true" /> Yeni kural
          </button>
        ) : undefined}
      />
      {admin && (
        <section className="rules-kpis" aria-label="İş kuralları özeti">
          <article>
            <span>Yayımlanmış</span>
            <b>{publishedCount}</b>
          </article>
          <article>
            <span>Taslak</span>
            <b>{draftCount}</b>
          </article>
          <article>
            <span>Değerlendirme</span>
            <b>{evaluationCount}</b>
          </article>
          <article>
            <span>Koşul eşleşmesi</span>
            <b>{matchedCount}</b>
          </article>
        </section>
      )}
    </>
  );
}
