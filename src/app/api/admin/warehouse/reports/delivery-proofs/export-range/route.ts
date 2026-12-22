import { requestId } from "@/lib/api-response";
import { apiError, requireRole } from "@/lib/authorize";
import { deliveryReportRange } from "@/lib/report-range";
import { prisma } from "@/lib/prisma";

const paymentLabels = { CASH: "نقدًا", BANK_TRANSFER: "تحويل بنكي", CREDIT: "آجل معتمد" } as const;
const escapeXml = (value: unknown) => String(value ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const cell = (value: unknown, numeric = false) => `<Cell><Data ss:Type="${numeric ? "Number" : "String"}">${escapeXml(value)}</Data></Cell>`;

export async function GET(request: Request) {
  try {
    await requireRole(["ADMIN", "ACCOUNTANT"]);
    const query = new URL(request.url).searchParams;
    const fallback = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron" }).format(new Date());
    const range = deliveryReportRange(query.get("startDate"), query.get("endDate"), fallback);
    const warehouseId = query.get("warehouseId") || "";
    const rawPayment = query.get("paymentMethod") || "";
    const paymentMethod = rawPayment in paymentLabels ? rawPayment as keyof typeof paymentLabels : undefined;
    const stops = await prisma.deliveryStop.findMany({ where: { deliveredAt: { gte: range.start, lt: range.endExclusive }, status: { in: ["DELIVERED", "PARTIALLY_DELIVERED"] }, ...(warehouseId ? { run: { warehouseId } } : {}), ...(paymentMethod ? { paymentMethod } : {}) }, include: { run: { include: { driver: true, warehouse: true } }, order: { include: { retailer: true } }, deliveredItems: { include: { product: true } } }, orderBy: { deliveredAt: "asc" } });
    const headers = ["التاريخ", "الوقت", "الرحلة", "الطلب", "الحالة", "المحل", "المدينة", "المنطقة", "المستلم", "السائق", "المستودع", "الدفع", "المبلغ المحصل", "SKU", "الصنف", "محمّل", "مسلّم", "مرتجع", "تالف", "التوقيع", "الصورة"];
    const rows = stops.flatMap((stop) => stop.deliveredItems.map((item) => [stop.deliveredAt ? new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Hebron" }).format(stop.deliveredAt) : "", stop.deliveredAt ? new Intl.DateTimeFormat("ar-PS-u-nu-latn", { timeStyle: "short", timeZone: "Asia/Hebron" }).format(stop.deliveredAt) : "", stop.run.number, stop.orderId, stop.status === "DELIVERED" ? "تسليم كامل" : "تسليم جزئي", stop.order.retailer.shopName, stop.order.retailer.city, stop.order.retailer.zone, stop.recipientName ?? "", stop.run.driver.name, stop.run.warehouse.name, stop.paymentMethod ? paymentLabels[stop.paymentMethod] : "", Number(stop.amountCollected), item.product.sku, item.product.name, item.loadedQuantity, item.deliveredQuantity, item.returnedQuantity, item.damagedQuantity, stop.signatureData ? "متوفر" : "غير متوفر", stop.proofImageUrl ? "متوفر" : "غير متوفر"]));
    const numericColumns = new Set([12, 15, 16, 17, 18]);
    const total = stops.reduce((sum, stop) => sum + Number(stop.amountCollected), 0);
    const units = stops.reduce((sum, stop) => sum + stop.deliveredItems.reduce((itemSum, item) => itemSum + item.deliveredQuantity, 0), 0);
    const proofs = stops.filter((stop) => stop.signatureData && stop.proofImageUrl).length;
    const details = `<Worksheet ss:Name="التفاصيل"><Table><Row>${headers.map((header) => `<Cell ss:StyleID="H"><Data ss:Type="String">${escapeXml(header)}</Data></Cell>`).join("")}</Row>${rows.map((row) => `<Row>${row.map((value, index) => cell(value, numericColumns.has(index))).join("")}</Row>`).join("")}</Table><AutoFilter x:Range="R1C1:R${Math.max(1, rows.length + 1)}C${headers.length}"/><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><DisplayRightToLeft/><FreezePanes/><FrozenNoSplit/><SplitHorizontal>1</SplitHorizontal><TopRowBottomPane>1</TopRowBottomPane></WorksheetOptions></Worksheet>`;
    const workbook = `<?xml version="1.0" encoding="UTF-8"?><?mso-application progid="Excel.Sheet"?><Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet" xmlns:x="urn:schemas-microsoft-com:office:excel" xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"><Styles><Style ss:ID="H"><Font ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#087A4B" ss:Pattern="Solid"/></Style></Styles><Worksheet ss:Name="ملخص"><Table><Row><Cell ss:StyleID="H" ss:MergeAcross="1"><Data ss:Type="String">تقرير إثباتات التسليم من ${escapeXml(range.startDate)} إلى ${escapeXml(range.endDate)}</Data></Cell></Row><Row>${cell("عمليات التسليم")}${cell(stops.length, true)}</Row><Row>${cell("إثبات كامل")}${cell(proofs, true)}</Row><Row>${cell("الوحدات المسلمة")}${cell(units, true)}</Row><Row>${cell("المبلغ المحصل")}${cell(total, true)}</Row></Table><WorksheetOptions xmlns="urn:schemas-microsoft-com:office:excel"><DisplayRightToLeft/></WorksheetOptions></Worksheet>${details}</Workbook>`;
    const id = requestId(request);
    return new Response(`\uFEFF${workbook}`, { headers: { "content-type": "application/vnd.ms-excel; charset=utf-8", "content-disposition": `attachment; filename="delivery-proofs-${range.startDate}-to-${range.endDate}.xls"`, "cache-control": "no-store", "x-request-id": id } });
  } catch (error) {
    return apiError(error, request);
  }
}
