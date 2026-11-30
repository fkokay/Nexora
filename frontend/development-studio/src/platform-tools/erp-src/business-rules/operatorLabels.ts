export const OPERATOR_LABELS: Record<string, string> = {
  Equals: "Eşittir", NotEquals: "Eşit değildir", GreaterThan: "Büyüktür", GreaterThanOrEqual: "En az",
  LessThan: "Küçüktür", LessThanOrEqual: "En çok", Contains: "İçerir", IsEmpty: "Boş", IsNotEmpty: "Dolu",
  Before: "Önce", OnOrBefore: "En geç", After: "Sonra", OnOrAfter: "En erken",
};

export const operatorLabel = (code: string) => OPERATOR_LABELS[code] ?? code;

const TRIGGER_PARTS: Record<string, string> = {
  "sales-order": "Satış siparişi", "sales-quote": "Satış teklifi", "purchase-order": "Satın alma siparişi",
  "purchase-request": "Satın alma talebi", "project.task-completed": "Proje görevi tamamlandı",
  "custom-form.submitted": "Özel form gönderildi", created: "oluşturuldu", accepted: "kabul edildi", submitted: "gönderildi",
  completed: "tamamlandı", rejected: "reddedildi", approved: "onaylandı", updated: "güncellendi", cancelled: "iptal edildi", deleted: "silindi",
};

export function triggerCodeLabel(code: string): string {
  return TRIGGER_PARTS[code] ?? code.split(".").map((part) => TRIGGER_PARTS[part] ?? part.replaceAll("-", " ")).join(" · ");
}
