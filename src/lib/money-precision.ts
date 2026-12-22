export function hasScalePrecision(value: number, scale: number): boolean {
  if (!Number.isFinite(value) || !Number.isInteger(scale) || scale < 0 || scale > 8) return false;
  const factor = 10 ** scale;
  return Math.abs(value * factor - Math.round(value * factor)) < 1e-7;
}

export const hasCentPrecision = (value: number) => hasScalePrecision(value, 2);
export const hasUnitCostPrecision = (value: number) => hasScalePrecision(value, 4);
