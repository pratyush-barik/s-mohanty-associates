'use client';

import React from 'react';
import { toDecimalString } from '@/lib/unit-input-formatters';

export interface UnitInputProps {
  value?: string | number | null;
  onChange: (cleanValue: string) => void;
  prefix?: React.ReactNode;
  suffix?: React.ReactNode;
  unitValue?: string;
  unitOptions?: { value: string; label: string }[];
  onUnitChange?: (unit: string) => void;
  naToggle?: boolean;
  disabled?: boolean;
  readOnly?: boolean;
  allowDecimal?: boolean;
  className?: string;
  inputClassName?: string;
  placeholder?: string;
  title?: string;
}

/**
 * Standardized segmented input locked to unsigned decimal/integer entry,
 * with optional unit prefix, suffix, unit selector, or NA toggle.
 */
export function UnitInput({
  value,
  onChange,
  prefix,
  suffix,
  unitValue,
  unitOptions,
  onUnitChange,
  naToggle = false,
  disabled = false,
  readOnly = false,
  allowDecimal = true,
  className = '',
  inputClassName = '',
  placeholder,
  title,
}: UnitInputProps) {
  const rawStr = value === undefined || value === null ? '' : String(value).trim();
  const isNA = /^n\/?a$/i.test(rawStr);
  const displayVal = isNA ? '' : toDecimalString(rawStr, allowDecimal);
  const isLockedDisabled = disabled || readOnly;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['e', 'E', '+', '-'].includes(e.key)) {
      e.preventDefault();
    }
    if (!allowDecimal && e.key === '.') {
      e.preventDefault();
    }
  };

  return (
    <div
      className={`flex items-stretch w-full min-w-0 rounded-lg border border-[#dee2e6] bg-white overflow-hidden focus-within:ring-2 focus-within:ring-accent-500/30 focus-within:border-accent-500 transition-all ${
        isLockedDisabled || isNA ? 'bg-[#f1f3f5]' : ''
      } ${className}`}
    >
      {prefix && (
        <span className="inline-flex items-center px-2.5 bg-slate-50 border-r border-[#dee2e6] text-xs font-semibold text-slate-600 select-none shrink-0 whitespace-nowrap">
          {prefix}
        </span>
      )}
      <input
        type="text"
        inputMode={allowDecimal ? 'decimal' : 'numeric'}
        value={displayVal}
        onChange={(e) => onChange(toDecimalString(e.target.value, allowDecimal))}
        onKeyDown={handleKeyDown}
        disabled={isLockedDisabled || isNA}
        readOnly={readOnly}
        placeholder={isNA ? 'NA' : placeholder}
        title={title}
        className={`w-full min-w-[2.5rem] px-2.5 py-2.5 bg-transparent text-[#212529] text-sm focus:outline-none disabled:bg-[#f1f3f5] disabled:text-[#6c757d] disabled:cursor-not-allowed ${inputClassName}`}
      />
      {unitOptions && unitOptions.length > 0 && onUnitChange ? (
        <select
          value={unitValue || unitOptions[0].value}
          onChange={(e) => onUnitChange(e.target.value)}
          disabled={isLockedDisabled || isNA}
          className="px-2 bg-slate-50 border-l border-[#dee2e6] text-xs font-semibold text-slate-700 focus:outline-none cursor-pointer disabled:cursor-not-allowed disabled:bg-[#f1f3f5] shrink-0"
          title="Select unit"
        >
          {unitOptions.map((opt) => (
            <option key={opt.value} value={opt.value}>
              {opt.label}
            </option>
          ))}
        </select>
      ) : (
        suffix && (
          <span className="inline-flex items-center px-2.5 bg-slate-50 border-l border-[#dee2e6] text-xs font-semibold text-slate-600 select-none shrink-0 whitespace-nowrap">
            {suffix}
          </span>
        )
      )}
      {naToggle && !isLockedDisabled && (
        <button
          type="button"
          onClick={() => onChange(isNA ? '' : 'NA')}
          className={`px-2 border-l border-[#dee2e6] text-[11px] font-bold transition-colors shrink-0 cursor-pointer ${
            isNA
              ? 'bg-slate-700 text-white hover:bg-slate-800'
              : 'bg-slate-50 text-slate-500 hover:bg-slate-100 hover:text-slate-700'
          }`}
          title={isNA ? 'Clear NA and enter number' : 'Mark as NA'}
        >
          NA
        </button>
      )}
    </div>
  );
}
