import { PageHeadingFrame, PageHeadingIdentity } from "../../page-header/PageHeadingFrame";

export function PlatformLicensePageHeader() {
  return <PageHeadingFrame identity={<>
    <PageHeadingIdentity title="Lisans oluştur" />
    <p className="nx-page-heading__description">
      Firma için imzalı lisans kodu üretin. Kod oluşturulması lisansı firmada etkinleştirmez.
    </p>
  </>} />;
}
