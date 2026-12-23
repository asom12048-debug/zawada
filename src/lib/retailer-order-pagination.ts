export const RETAILER_ORDERS_PAGE_SIZE = 20;

export function parseRetailerOrdersPage(value: string | string[] | undefined): number {
 const raw = Array.isArray(value) ? value[0] : value;
 if (!raw || !/^\\d+$/.test(raw)) return 1;
 const page = Number(raw);
 return Number.isSafeInteger(page) && page > 0 ? page : 1;
}
