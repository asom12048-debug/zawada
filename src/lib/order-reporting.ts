/** Orders that were not completed as a purchase and must not contribute to purchase metrics. */
export const NON_PURCHASING_ORDER_STATUSES = ["POSTPONED_CLOSED", "CANCELLED"] as const;
