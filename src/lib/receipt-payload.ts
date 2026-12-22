export type ReceiptLineDraft = { productId: string; lotNumber: string; expiresAt: string; acceptedQuantity: number; rejectedQuantity: number; unitCost: number; rejectionReason: string };

// Empty form fields must be omitted, and a date input must become a full ISO datetime.
export function receiptLines(lines: ReceiptLineDraft[]) {
  return lines.map(({ expiresAt, rejectionReason, ...line }) => ({
    ...line,
    ...(expiresAt ? { expiresAt: new Date(`${expiresAt}T23:59:59.000Z`).toISOString() } : {}),
    ...(line.rejectedQuantity > 0 && rejectionReason.trim() ? { rejectionReason: rejectionReason.trim() } : {}),
  }));
}
