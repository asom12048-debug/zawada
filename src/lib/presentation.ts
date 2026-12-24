export const orderStatusLabels: Record<string, string> = {
  PENDING_PROCUREMENT: "تم استلام الطلب · بانتظار التجهيز",
  LOADED_ON_VEHICLE: "تم التحميل للتوزيع",
  DELIVERED_PAID: "تم التسليم والتحصيل",
  DELIVERED_CREDIT: "تم التسليم بالآجل",
  POSTPONED_CLOSED: "مؤجل أو مغلق",
  CANCELLED: "ملغى",
};
export const shiftStatusLabels: Record<string, string> = { OPEN: "وردية مفتوحة", ZEROED_OUT: "تمت التسوية" };
export function orderStatusLabel(status: string){ return orderStatusLabels[status] ?? status; }
export function shiftStatusLabel(status: string){ return shiftStatusLabels[status] ?? status; }
export function statusTone(status: string){
  if (status === "DELIVERED_PAID" || status === "ZEROED_OUT") return "badge-success";
  if (status === "CANCELLED") return "badge-danger";
  if (status === "POSTPONED_CLOSED") return "badge-warning";
  if (status === "LOADED_ON_VEHICLE" || status === "OPEN") return "badge-info";
  return "badge-warning";
}
export function formatDate(value: Date | string){ return new Intl.DateTimeFormat("ar-PS-u-nu-latn", { dateStyle: "medium", timeStyle: "short" }).format(new Date(value)); }
