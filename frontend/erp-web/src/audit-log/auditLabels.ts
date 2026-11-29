const actionLabels: Record<string, string> = {
  "standard-updated": "Standart güncellendi",
  created: "Oluşturuldu",
  updated: "Güncellendi",
  deleted: "Silindi",
  activated: "Etkinleştirildi",
  deactivated: "Devre dışı bırakıldı",
};

const resourceLabels: Record<string, string> = {
  "@inventory-stock": "Stok Kartları",
};

export function auditActionLabel(action: string): string {
  const parts = action.split(".");
  const label = actionLabels[parts.at(-1) ?? action];
  return label ?? action;
}

export function auditResourceLabel(resource: string | null): string {
  if (!resource) return "Belirtilmemiş";
  const [kind, value] = resource.split(":", 2);
  if (kind === "custom-page" && value && resourceLabels[value])
    return `Sayfa: ${resourceLabels[value]}`;
  if (kind === "system-page" && value && resourceLabels[value])
    return `Sayfa: ${resourceLabels[value]}`;
  return resource;
}
