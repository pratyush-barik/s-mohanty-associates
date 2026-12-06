'use client';

import React, { useState } from 'react';

export const STANDARD_STRUCTURE_OPTIONS = [
  'RCC',
  'Load Bearing',
  'Steel Structure',
  'Composite Structure',
  'Industrial Shed',
  'Aluform / Mivan',
];

export const STANDARD_ROOF_OPTIONS = [
  'RCC Slab',
  'RCC Roof',
  'AC Sheet / Asbestos',
  'GI Sheet / Tin Shed',
  'Mangalore Tiles',
];

export interface SelectWithCustomProps {
  value?: string | null;
  onChange: (val: string) => void;
  options?: string[];
  includeNA?: boolean;
  naToggle?: boolean;
  naValue?: string;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  customPlaceholder?: string;
  className?: string;
  selectClassName?: string;
  inputClassName?: string;
}

const CUSTOM_SENTINEL = '__CUSTOM__';

/**
 * Single-key dropdown selector with a built-in "Custom" text fallback (and optional NA option/toggle).
 * Always stores the resolved string directly in `value` so existing PDF renderers work with zero schema changes.
 */
export function SelectWithCustom({
  value,
  onChange,
  options = STANDARD_STRUCTURE_OPTIONS,
  includeNA = false,
  naToggle = false,
  naValue = 'NA',
  disabled = false,
  readOnly = false,
  placeholder = 'Select option...',
  customPlaceholder = 'Enter custom value...',
  className = '',
  selectClassName = '',
  inputClassName = '',
}: SelectWithCustomProps) {
  const [manualCustom, setManualCustom] = useState(false);

  const raw = value === undefined || value === null ? '' : String(value);
  const trimmed = raw.trim();
  const canUseNA = includeNA || naToggle;
  const isNAValue =
    canUseNA &&
    (trimmed.toLowerCase() === naValue.toLowerCase() ||
      /^n\/?a$/i.test(trimmed) ||
      trimmed.toLowerCase() === 'not applicable' ||
      trimmed.toLowerCase() === 'none at site');

  const matchedOption = options.find((opt) => opt.toLowerCase() === trimmed.toLowerCase());
  const isExplicitCustomKeyword = /^(custom|other|others)$/i.test(trimmed);
  const isUnrecognized = Boolean(trimmed) && !matchedOption && !isNAValue;
  const showCustomInput = !isNAValue && (manualCustom || isExplicitCustomKeyword || isUnrecognized);

  const isLocked = disabled || readOnly;
  const selectValue = isNAValue
    ? naValue
    : showCustomInput
      ? CUSTOM_SENTINEL
      : matchedOption || '';

  const customInputText = isExplicitCustomKeyword ? '' : raw;

  const handleSelectChange = (next: string) => {
    if (isLocked) return;
    if (next === CUSTOM_SENTINEL) {
      setManualCustom(true);
      if (matchedOption || isNAValue) {
        onChange('');
      }
      return;
    }
    setManualCustom(false);
    onChange(next);
  };

  return (
    <div className={`space-y-2 w-full min-w-0 ${className}`}>
      <div className="flex items-stretch w-full min-w-0 gap-1.5">
        <select
          value={selectValue}
          onChange={(e) => handleSelectChange(e.target.value)}
          disabled={isLocked || (naToggle && isNAValue)}
          className={`w-full min-w-0 px-3 py-2.5 rounded-lg border border-[#dee2e6] bg-white text-[#212529] text-sm focus:outline-none focus:ring-2 focus:ring-accent-500/30 focus:border-accent-500 disabled:bg-[#f1f3f5] disabled:text-[#6c757d] disabled:cursor-not-allowed transition-all ${selectClassName}`}
        >
          <option value="">{placeholder}</option>
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
          {includeNA && <option value={naValue}>{naValue}</option>}
          <option value={CUSTOM_SENTINEL}>Custom</option>
        </select>
        {naToggle && (
          <button
            type="button"
            disabled={isLocked}
            onClick={() => {
              setManualCustom(false);
              onChange(isNAValue ? '' : naValue);
            }}
            className={`px-2.5 text-xs font-bold border rounded-lg cursor-pointer transition-colors disabled:opacity-50 disabled:cursor-not-allowed shrink-0 ${
              isNAValue
                ? 'bg-amber-100 text-amber-800 border-amber-300'
                : 'bg-slate-50 text-slate-600 border-[#dee2e6] hover:bg-slate-100'
            }`}
            title={`Toggle ${naValue}`}
          >
            NA
          </button>
        )}
      </div>
      {showCustomInput && !(naToggle && isNAValue) && (
        <input
          type="text"
          value={customInputText}
          onChange={(e) => {
            setManualCustom(true);
            onChange(e.target.value);
          }}
          disabled={isLocked}
          readOnly={readOnly}
          placeholder={customPlaceholder}
          className={`w-full min-w-0 px-3 py-2.5 rounded-lg border border-amber-300 bg-amber-50/40 text-[#212529] text-sm focus:outline-none focus:ring-2 focus:ring-accent-500/30 focus:border-accent-500 disabled:bg-[#f1f3f5] disabled:text-[#6c757d] transition-all ${inputClassName}`}
        />
      )}
    </div>
  );
}

export default SelectWithCustom;
