'use client';

import React, { useEffect, useRef, useState } from 'react';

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
  multiple?: boolean;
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
 * Supports single-select (`multiple=false`) or multi-select (`multiple=true`, comma-separated string).
 * Always stores the resolved string directly in `value` so existing PDF renderers work with zero schema changes.
 */
export function SelectWithCustom({
  value,
  onChange,
  options = STANDARD_STRUCTURE_OPTIONS,
  multiple = false,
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
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const raw = value === undefined || value === null ? '' : String(value);
  const trimmed = raw.trim();
  const canUseNA = includeNA || naToggle;
  const isNAToken = (s: string) => {
    const t = s.trim();
    if (!t) return false;
    return (
      t.toLowerCase() === naValue.toLowerCase() ||
      /^n\/?a$/i.test(t) ||
      t.toLowerCase() === 'not applicable' ||
      t.toLowerCase() === 'none at site'
    );
  };
  const isNAValue = canUseNA && isNAToken(trimmed);

  // Multi-select parsing
  const rawTokens = trimmed
    ? trimmed
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

  const multiSelectedPredefined: string[] = [];
  const multiCustomTokens: string[] = [];
  if (multiple && !isNAValue) {
    for (const tok of rawTokens) {
      if (/^(custom|other|others)$/i.test(tok)) continue;
      if (canUseNA && isNAToken(tok)) continue;
      const matched = options.find((opt) => opt.toLowerCase() === tok.toLowerCase());
      if (matched) {
        if (!multiSelectedPredefined.includes(matched)) {
          multiSelectedPredefined.push(matched);
        }
      } else {
        if (!multiCustomTokens.includes(tok)) {
          multiCustomTokens.push(tok);
        }
      }
    }
  }

  const parsedCustomStr = multiCustomTokens.join(', ');
  const [multiCustomDraft, setMultiCustomDraft] = useState(parsedCustomStr);

  useEffect(() => {
    if (!multiple) return;
    if (isNAValue) {
      setMultiCustomDraft('');
      return;
    }
    const normalizedDraft = multiCustomDraft
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    if (normalizedDraft !== parsedCustomStr) {
      setMultiCustomDraft(parsedCustomStr);
    }
  }, [multiple, isNAValue, parsedCustomStr, multiCustomDraft]);

  useEffect(() => {
    if (!open) return;
    const handleOutside = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEscape);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEscape);
    };
  }, [open]);

  const isLocked = disabled || readOnly;

  if (multiple) {
    const hasExplicitCustomToken = rawTokens.some((tok) => /^(custom|other|others)$/i.test(tok));
    const showMultiCustom = !isNAValue && (manualCustom || multiCustomTokens.length > 0 || hasExplicitCustomToken);

    const emitMulti = (nextPredefined: string[], nextCustomStr: string) => {
      const customParts = nextCustomStr
        .split(',')
        .map((s) => s.trim())
        .filter((s) => Boolean(s) && !/^(custom|other|others)$/i.test(s));
      const dedupCustom: string[] = [];
      for (const c of customParts) {
        if (!nextPredefined.some((p) => p.toLowerCase() === c.toLowerCase()) && !dedupCustom.includes(c)) {
          dedupCustom.push(c);
        }
      }
      onChange([...nextPredefined, ...dedupCustom].join(', '));
    };

    const togglePredefined = (opt: string) => {
      if (isLocked) return;
      const exists = multiSelectedPredefined.includes(opt);
      const nextPredefined = exists
        ? multiSelectedPredefined.filter((o) => o !== opt)
        : [...multiSelectedPredefined, opt];
      emitMulti(nextPredefined, multiCustomDraft);
    };

    const handleMultiCustomToggle = () => {
      if (isLocked) return;
      if (showMultiCustom) {
        setManualCustom(false);
        setMultiCustomDraft('');
        emitMulti(multiSelectedPredefined, '');
      } else {
        setManualCustom(true);
      }
    };

    const removeChip = (chip: string, e: React.MouseEvent) => {
      e.stopPropagation();
      if (isLocked) return;
      if (isNAValue) {
        onChange('');
        return;
      }
      if (multiSelectedPredefined.includes(chip)) {
        emitMulti(
          multiSelectedPredefined.filter((o) => o !== chip),
          multiCustomDraft
        );
      } else {
        const nextCustom = multiCustomTokens.filter((c) => c !== chip).join(', ');
        setMultiCustomDraft(nextCustom);
        if (!nextCustom) setManualCustom(false);
        emitMulti(multiSelectedPredefined, nextCustom);
      }
    };

    const activeChips = isNAValue ? [] : [...multiSelectedPredefined, ...multiCustomTokens];

    return (
      <div ref={containerRef} className={`space-y-2 w-full min-w-0 ${className}`}>
        <div className="flex items-stretch w-full min-w-0 gap-1.5">
          <div className="relative flex-1 min-w-0">
            <div
              role="button"
              tabIndex={isLocked || (naToggle && isNAValue) ? -1 : 0}
              aria-expanded={open}
              aria-disabled={isLocked || (naToggle && isNAValue)}
              onClick={() => {
                if (isLocked || (naToggle && isNAValue)) return;
                setOpen((prev) => !prev);
              }}
              onKeyDown={(e) => {
                if (isLocked || (naToggle && isNAValue)) return;
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  setOpen((prev) => !prev);
                }
              }}
              className={`min-h-[42px] w-full min-w-0 px-2.5 py-1.5 rounded-lg border border-[#dee2e6] bg-white text-[#212529] text-sm flex items-center justify-between gap-2 transition-all ${
                isLocked || (naToggle && isNAValue)
                  ? 'bg-[#f1f3f5] text-[#6c757d] cursor-not-allowed'
                  : 'cursor-pointer hover:border-slate-400 focus:outline-none focus:ring-2 focus:ring-accent-500/30 focus:border-accent-500'
              } ${selectClassName}`}
            >
              <div className="flex flex-wrap items-center gap-1.5 flex-1 min-w-0">
                {isNAValue ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-100 text-amber-800 border border-amber-300 text-xs font-semibold">
                    <span>{naValue}</span>
                    {!isLocked && !naToggle && (
                      <button
                        type="button"
                        onClick={(e) => removeChip(naValue, e)}
                        className="text-amber-700 hover:text-amber-950 font-bold leading-none ml-0.5 cursor-pointer"
                        title="Clear NA"
                      >
                        &times;
                      </button>
                    )}
                  </span>
                ) : activeChips.length > 0 ? (
                  activeChips.map((chip) => (
                    <span
                      key={chip}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 text-slate-800 border border-slate-300 text-xs font-semibold max-w-full"
                    >
                      <span className="truncate">{chip}</span>
                      {!isLocked && (
                        <button
                          type="button"
                          onClick={(e) => removeChip(chip, e)}
                          className="text-slate-500 hover:text-rose-600 font-bold leading-none ml-0.5 cursor-pointer"
                          title={`Remove ${chip}`}
                        >
                          &times;
                        </button>
                      )}
                    </span>
                  ))
                ) : (
                  <span className="text-slate-400 text-sm truncate">
                    {placeholder === 'Select option...' ? 'Select one or more...' : placeholder}
                  </span>
                )}
              </div>
              <svg
                className={`w-4 h-4 shrink-0 text-slate-400 transition-transform ${open ? 'rotate-180' : ''}`}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
              </svg>
            </div>

            {open && !isLocked && !(naToggle && isNAValue) && (
              <div className="absolute left-0 right-0 mt-1 z-30 rounded-lg border border-slate-200 bg-white shadow-lg p-1.5 max-h-64 overflow-y-auto space-y-0.5">
                {options.map((opt) => {
                  const checked = !isNAValue && multiSelectedPredefined.includes(opt);
                  return (
                    <label
                      key={opt}
                      className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-sm transition-colors m-0 ${
                        checked ? 'bg-slate-100 font-semibold text-slate-900' : 'text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => togglePredefined(opt)}
                        className="w-4 h-4 rounded border-slate-300 text-slate-900 focus:ring-0"
                      />
                      <span>{opt}</span>
                    </label>
                  );
                })}
                <label
                  className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-sm transition-colors m-0 border-t border-slate-100 mt-1 pt-2 ${
                    showMultiCustom ? 'bg-amber-50 font-semibold text-amber-900' : 'text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="checkbox"
                    checked={showMultiCustom}
                    onChange={handleMultiCustomToggle}
                    className="w-4 h-4 rounded border-slate-300 text-amber-600 focus:ring-0"
                  />
                  <span>Custom</span>
                </label>
                {includeNA && !naToggle && (
                  <label
                    className={`flex items-center gap-2 px-2.5 py-1.5 rounded-md cursor-pointer text-sm transition-colors m-0 ${
                      isNAValue ? 'bg-amber-100 font-semibold text-amber-900' : 'text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isNAValue}
                      onChange={() => {
                        setManualCustom(false);
                        setMultiCustomDraft('');
                        onChange(isNAValue ? '' : naValue);
                        if (!isNAValue) setOpen(false);
                      }}
                      className="w-4 h-4 rounded border-slate-300 text-amber-700 focus:ring-0"
                    />
                    <span>{naValue}</span>
                  </label>
                )}
              </div>
            )}
          </div>

          {naToggle && (
            <button
              type="button"
              disabled={isLocked}
              onClick={() => {
                setManualCustom(false);
                setMultiCustomDraft('');
                setOpen(false);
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

        {showMultiCustom && !(naToggle && isNAValue) && (
          <input
            type="text"
            value={multiCustomDraft}
            onChange={(e) => {
              const nextDraft = e.target.value;
              setManualCustom(true);
              setMultiCustomDraft(nextDraft);
              emitMulti(multiSelectedPredefined, nextDraft);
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

  const matchedOption = options.find((opt) => opt.toLowerCase() === trimmed.toLowerCase());
  const isExplicitCustomKeyword = /^(custom|other|others)$/i.test(trimmed);
  const isUnrecognized = Boolean(trimmed) && !matchedOption && !isNAValue;
  const showCustomInput = !isNAValue && (manualCustom || isExplicitCustomKeyword || isUnrecognized);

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
