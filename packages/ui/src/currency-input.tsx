"use client";

import * as React from "react";
import { formatThousandsId, parseThousandsId } from "@pspk/shared";

export interface CurrencyInputProps
  extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type" | "value" | "onChange"> {
  value: string | number | null | undefined;
  onValueChange: (rawDigits: string) => void;
  onNumericChange?: (numericValue: number | null) => void;
  showPrefix?: boolean;
}

/**
 * Controlled Indonesian Rupiah input with real-time dot thousands masking.
 * Preserves "0" vs "" (empty) and strips formatting/currency text on paste.
 */
export const CurrencyInput = React.forwardRef<HTMLInputElement, CurrencyInputProps>(
  (
    {
      value,
      onValueChange,
      onNumericChange,
      showPrefix = false,
      className = "",
      ...props
    },
    ref,
  ) => {
    const formattedValue = formatThousandsId(value);

    const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
      const digits = parseThousandsId(e.target.value);
      onValueChange(digits);
      if (onNumericChange) {
        onNumericChange(digits === "" ? null : Number(digits));
      }
    };

    const inputEl = (
      <input
        ref={ref}
        type="text"
        inputMode="numeric"
        value={formattedValue}
        onChange={handleChange}
        className={`${showPrefix ? "pl-8" : ""} ${className}`.trim()}
        {...props}
      />
    );

    if (!showPrefix) {
      return inputEl;
    }

    return (
      <div className="relative w-full">
        <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-xs font-semibold text-slate-400 select-none">
          Rp
        </span>
        {inputEl}
      </div>
    );
  },
);

CurrencyInput.displayName = "CurrencyInput";
