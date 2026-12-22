"use client";

import "./quantity-stepper.css";

type Props = {
  value: number;
  label: string;
  onChange: (value: number) => void;
  disabled?: boolean;
  max?: number;
};

export function QuantityStepper({ value, label, onChange, disabled = false, max = 999 }: Props) {
  return <div className="quantity-stepper" role="group" aria-label={`كمية ${label}`}>
    <button type="button" disabled={disabled || value <= 0} onClick={() => onChange(Math.max(0, value - 1))} aria-label={`إنقاص كمية ${label}`}>−</button>
    <output aria-live="polite" aria-label={`الكمية الحالية ${value}`}>{value.toLocaleString("ar-PS-u-nu-latn")}</output>
    <button type="button" disabled={disabled || value >= max} onClick={() => onChange(Math.min(max, value + 1))} aria-label={`زيادة كمية ${label}`}>+</button>
  </div>;
}
