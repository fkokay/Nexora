import { ListPageHeader } from "../../list-page/ListPageHeader";

type Props = { error: string; notice: string };
export default function AISettingsHeader({ error, notice }: Props) {
  return <><ListPageHeader listTitle={false} title={"AI sa\u011flay\u0131c\u0131 ayarlar\u0131"} />
    {error && <div className="alert" role="alert">{error}</div>}
    {notice && <div className="notice" role="status">{notice}</div>}
  </>;
}
