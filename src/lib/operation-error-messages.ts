import { apiErrorCode, apiErrorMessage } from "@/lib/api-response";

function mapped(body: unknown, messages: Record<string, string>, fallback: string) {
  const code = apiErrorCode(body);
  return (code && messages[code]) || apiErrorMessage(body, fallback);
}

export function receiptErrorMessage(body: unknown) {
  return mapped(body, {
    VALIDATION_ERROR: "أكمل بيانات الاستلام والبنود بصورة صحيحة.",
    PRODUCT_SUPPLIER_MISMATCH: "يوجد صنف لا يتبع المورد المحدد.",
    SUPPLIER_DOCUMENT_ALREADY_RECEIVED: "رقم فاتورة المورد مسجل مسبقًا لهذا المورد والمستودع.",
    LOT_METADATA_CONFLICT: "بيانات التشغيلة تختلف عن بيانات مخزنة سابقًا. راجع رقم التشغيلة وتاريخ الانتهاء والتكلفة.",
    INVALID_RECEIVING_LOCATION: "منطقة الاستلام غير صالحة للمستودع المحدد.",
    FORBIDDEN: "لا تملك الصلاحية اللازمة لترحيل الاستلام.",
  }, "تعذر ترحيل الاستلام. تحقق من البيانات.");
}

export function driverDeliveryErrorMessage(body: unknown) {
  return mapped(body, {
    ORDER_NOT_ASSIGNED: "الطلب غير معين لهذه الوردية.",
    ORDER_OR_SHIFT_CLOSED: "الطلب أو الوردية لم يعودا مفتوحين.",
    CASH_MUST_EQUAL_COD: "المبلغ المحصل يجب أن يطابق المبلغ المطلوب.",
    DELIVERY_ALREADY_CREDITED: "تم توثيق هذا التسليم سابقًا.",
    FORBIDDEN: "لا تملك الصلاحية اللازمة لتأكيد التسليم.",
    VALIDATION_ERROR: "بيانات التسليم والتحصيل غير صالحة.",
  }, "تعذر تأكيد التسليم. حاول مجددًا.");
}

export function driverDepositErrorMessage(body: unknown) {
  return mapped(body, {
    SHIFT_NOT_OPEN: "الوردية لم تعد مفتوحة. حدّث الصفحة قبل المتابعة.",
    DEPOSIT_EXCEEDS_CASH: "مبلغ الإيداع أكبر من النقد المتوقع في اليد.",
    FORBIDDEN: "لا تملك الصلاحية اللازمة لتسجيل الإيداع.",
    VALIDATION_ERROR: "راجع مبلغ الإيداع ورابط الإيصال.",
  }, "تعذر تسجيل الإيداع. راجع المبلغ ورابط الإيصال.");
}

export function pricingErrorMessage(body: unknown) {
  return mapped(body, {
    FORBIDDEN: "تعديل التسعير متاح للمدير فقط.",
    VALIDATION_ERROR: "قيم التسعير غير صالحة.",
    P2025: "المنتج المطلوب لم يعد موجودًا.",
  }, "تعذر تحديث التسعير.");
}
