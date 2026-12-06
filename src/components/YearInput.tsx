'use client';

import React from 'react';
import { sanitizePositiveInt } from '@/lib/bank-input-constraints';

export interface YearInputProps {
  value?: string | number | null;
  onChange: (val: string) => void;
  naToggle?: boolean;
  naValue?: string;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  title?: string;
}

/**
 * Standardized 4-digit year input locked to numeric digits [0-9] with optional NA toggle.
 */
export function YearInput({
  value,
  onChange,
  naToggle = false,
  naValue = 'NA',
  disabled = false,
  readOnly = false,
  placeholder = 'YYYY',
  className = '',
  inputClassName = '',
  title,
}: YearInputProps) {
  const rawStr = value === undefined || value === null ? '' : String(value).trim();
  const isNA =
    /^n\/?a$/i.test(rawStr) ||
    rawStr.toLowerCase() === naValue.toLowerCase() ||
    rawStr.toLowerCase() === 'not applicable' ||
    rawStr.toLowerCase() === 'none at site';
  const displayVal = isNA ? '' : sanitizePositiveInt(rawStr, 4);
  const isLocked = disabled || readOnly;

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (['e', 'E', '+', '-', '.'].includes(e.key)) {
      e.preventDefault();
    }
  };

  return (
    <div
      className={`flex items-stretch w-full min-w-0 rounded-lg border border-[#dee2e6] bg-white overflow-hidden focus-within:ring-2 focus-within:ring-accent-500/30 focus-within:border-accent-500 transition-all ${
        isLocked || isNA ? 'bg-[#f1f3f5]' : ''
      } ${className}`}
    >
      <input
        type="text"
        inputMode="numeric"
        maxLength={4}
        value={displayVal}
        onChange={(e) => onChange(sanitizePositiveInt(e.target.value, 4))}
        onKeyDown={handleKeyDown}
        disabled={isLocked || isNA}
        readOnly={readOnly}
        placeholder={isNA ? naValue : placeholder}
        title={title}
        className={`w-full min-w-0 px-3 py-2.5 bg-transparent text-[#212529] text-sm focus:outline-none disabled:bg-[#f1f3f5] disabled:text-[#6c757d] disabled:cursor-not-allowed ${inputClassName}`}
      />
      {naToggle && (
        <button
          type="button"
          disabled={isLocked}
          onClick={() => onChange(isNA ? '' : naValue)}
          className={`px-2.5 text-xs font-bold border-l border-[#dee2e6] cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0 ${
            isNA ? 'bg-amber-100 text-amber-800' : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
          }`}
          title={`Toggle ${naValue}`}
        >
          NA
        </button>
      )}
    </div>
  );
}

export default YearInput;
