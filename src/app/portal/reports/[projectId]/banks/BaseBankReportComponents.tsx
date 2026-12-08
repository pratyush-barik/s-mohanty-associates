'use client';

import React, { useState, useEffect, useRef } from 'react';
import {
  normalizeMapImages,
  resolveReportService,
  resolveReportSubject,
  resolveInitialPurposeValue,
} from '@/lib/bank-fields';
import { DEFAULT_LETTERHEAD_PATH, fetchDefaultLetterhead, fetchBytes, formatReportDate } from '@/lib/pdf-bank-renderer';
import { supabaseBrowser, STORAGE_BUCKETS } from '@/lib/supabase-client';
import { SERVICES_LIST } from '../constants';
import { UnitInput, type UnitInputProps } from '@/components/UnitInput';
import {
  SelectWithCustom,
  type SelectWithCustomProps,
  STANDARD_STRUCTURE_OPTIONS,
  STANDARD_ROOF_OPTIONS,
} from '@/components/SelectWithCustom';
import { YearInput, type YearInputProps } from '@/components/YearInput';
export {
  DEFAULT_LETTERHEAD_PATH,
  fetchDefaultLetterhead,
  fetchBytes,
  formatReportDate,
  SERVICES_LIST,
  resolveReportService,
  resolveReportSubject,
  resolveInitialPurposeValue,
  UnitInput,
  type UnitInputProps,
  SelectWithCustom,
  type SelectWithCustomProps,
  STANDARD_STRUCTURE_OPTIONS,
  STANDARD_ROOF_OPTIONS,
  YearInput,
  type YearInputProps,
};

// ─── Dynamic Floor Naming (Pure Algorithmic Ordinal Generator) ───────────
const ORDINALS_MAP: Record<number, string> = {
  1: 'First', 2: 'Second', 3: 'Third', 4: 'Fourth', 5: 'Fifth',
  6: 'Sixth', 7: 'Seventh', 8: 'Eighth', 9: 'Ninth', 10: 'Tenth',
  11: 'Eleventh', 12: 'Twelfth', 13: 'Thirteenth', 14: 'Fourteenth', 15: 'Fifteenth',
  16: 'Sixteenth', 17: 'Seventeenth', 18: 'Eighteenth', 19: 'Nineteenth', 20: 'Twentieth',
  30: 'Thirtieth', 40: 'Fortieth', 50: 'Fiftieth', 60: 'Sixtieth', 70: 'Seventieth',
  80: 'Eightieth', 90: 'Ninetieth',
};

const TENS_WORDS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];
const ONES_WORDS = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine'];

export function numberToOrdinalWord(num: number): string {
  if (num <= 0) return 'Ground';
  if (ORDINALS_MAP[num]) return ORDINALS_MAP[num];

  if (num < 100) {
    const tens = Math.floor(num / 10);
    const units = num % 10;
    return `${TENS_WORDS[tens]} ${ORDINALS_MAP[units] || `${units}th`}`;
  }

  if (num < 1000) {
    const hundreds = Math.floor(num / 100);
    const remainder = num % 100;
    if (remainder === 0) return `${ONES_WORDS[hundreds]} Hundredth`;
    return `${ONES_WORDS[hundreds]} Hundred ${numberToOrdinalWord(remainder)}`;
  }

  return `${num}th`;
}

export function getFloorName(index: number): string {
  if (index <= 0) return 'Ground Floor';
  return `${numberToOrdinalWord(index)} Floor`;
}

// ─── Assigned Field Engineers Formatter ──────────────────────────────
export function formatAssignedEngineers(fieldEmployees?: Array<any>): string {
  if (!fieldEmployees || !Array.isArray(fieldEmployees) || fieldEmployees.length === 0) {
    return '';
  }
  const rawNames = fieldEmployees
    .map(e => {
      if (!e) return '';
      if (typeof e === 'string') return e.trim();
      return (e.name || e.employee?.name || e.user?.name || '').trim();
    })
    .filter(Boolean);

  // Remove duplicates while preserving original order
  const seen = new Set<string>();
  const names: string[] = [];
  for (const n of rawNames) {
    const lower = n.toLowerCase();
    if (!seen.has(lower)) {
      seen.add(lower);
      names.push(n);
    }
  }

  if (names.length === 0) return '';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`;
}

// ─── Universal Field Engineer Visit Derivation ───────────────────────
export interface FieldVisitInfo {
  dateStr: string;
  date?: string; // alias for backwards compat
  rawDate?: Date;
  engineerName?: string;
  source: 'first_photo' | 'prefill' | 'today';
}

export function getEarliestFieldVisit(bucketImages?: any[], prefill?: any): FieldVisitInfo {
  if (Array.isArray(bucketImages) && bucketImages.length > 0) {
    const valid = bucketImages
      .map(img => {
        const d = img?.createdAt ? new Date(img.createdAt) : null;
        return {
          img,
          date: d && !isNaN(d.getTime()) ? d : null,
          name: img?.employee?.name || img?.employeeId || ''
        };
      })
      .filter(item => item.date !== null)
      .sort((a, b) => a.date!.getTime() - b.date!.getTime());

    if (valid.length > 0) {
      const dateFormatted = formatReportDate(valid[0].date!);
      return {
        dateStr: dateFormatted,
        date: dateFormatted,
        rawDate: valid[0].date!,
        engineerName: valid[0].name,
        source: 'first_photo'
      };
    }
  }

  const preDate = prefill?.fieldVisitDate || prefill?.inspectionDate || prefill?.dateOfInspection || prefill?.dateOfVisit;
  if (preDate) {
    const dateFormatted = formatReportDate(preDate);
    return {
      dateStr: dateFormatted,
      date: dateFormatted,
      engineerName: prefill?.assignedEngineerName || prefill?.visitingEngineer || prefill?.engineerName || '',
      source: 'prefill'
    };
  }

  const todayFormatted = formatReportDate(new Date());
  return {
    dateStr: todayFormatted,
    date: todayFormatted,
    source: 'today'
  };
}

export function EarliestFieldVisitBadge({
  fieldVisit,
  visitInfo,
  currentValue,
  onSync,
  onApply,
  isReadOnly = false,
  className = '',
}: {
  fieldVisit?: FieldVisitInfo | null;
  visitInfo?: FieldVisitInfo | null;
  currentValue?: string;
  onSync?: (dateStr: string) => void;
  onApply?: (dateStr: string) => void;
  isReadOnly?: boolean;
  className?: string;
}) {
  const visit = fieldVisit || visitInfo;
  if (!visit || (!visit.dateStr && !visit.date)) return null;
  const targetDate = visit.dateStr || visit.date || '';
  const isDifferent = currentValue && currentValue.trim() !== targetDate.trim();
  const syncFn = onSync || onApply;

  return (
    <div className={`flex flex-wrap items-center gap-1.5 text-[11px] text-blue-700 bg-blue-50 border border-blue-200/80 px-2 py-0.5 rounded-md font-medium ${className || 'mt-1'}`}>
      <span>
        ⚡ Earliest Field Visit: <strong>{targetDate}</strong>
        {visit.engineerName ? ` (${visit.engineerName})` : ''}
      </span>
      {!isReadOnly && isDifferent && syncFn && (
        <button
          type="button"
          onClick={() => syncFn(targetDate)}
          className="ml-1 text-blue-800 hover:text-blue-950 underline font-semibold cursor-pointer"
          title="Restore field engineer visit date"
        >
          ↺ Use Field Date
        </button>
      )}
    </div>
  );
}

// ─── Standardized Bank Report Title Card ─────────────────────────────
export function BankReportTitleCard({
  bankName,
  subclass = 'Standard Format',
  title = 'Valuation Report Builder',
  description,
  earliestVisit,
  projectCode,
  className = '',
}: {
  bankName: string;
  subclass?: string;
  title?: string;
  description?: string;
  earliestVisit?: FieldVisitInfo | null;
  projectCode?: string;
  className?: string;
}) {
  return (
    <div className={`bg-white rounded-2xl shadow-sm border border-slate-200 p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 ${className}`}>
      <div>
        <div className="flex items-center gap-2">
          <span className="px-3 py-1 bg-amber-50 text-amber-700 text-xs font-semibold rounded-full border border-amber-200">
            {bankName}
          </span>
          {subclass && (
            <>
              <span className="text-xs text-slate-400">|</span>
              <span className="text-xs text-slate-500 font-medium">{subclass}</span>
            </>
          )}
          {projectCode && (
            <>
              <span className="text-xs text-slate-400">•</span>
              <span className="text-xs text-slate-500 font-medium">Ref: <strong className="text-slate-700">{projectCode}</strong></span>
            </>
          )}
        </div>
        <h1 className="text-xl font-bold text-slate-900 mt-2">{title}</h1>
        {description && (
          <p className="text-xs text-slate-500 mt-0.5">
            {description}
          </p>
        )}
      </div>
      {earliestVisit && (earliestVisit.dateStr || earliestVisit.date) && (
        <EarliestFieldVisitBadge visitInfo={earliestVisit} />
      )}
    </div>
  );
}

// ─── Universal Dynamic Structure Derivation Utilities ────────────────
export function getConstructionDetailsForStructure(structureType?: string): string {
  const parts = String(structureType || 'RCC')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'RCC Framed structure';
  const mapped = parts.map((part) => {
    const st = part.toLowerCase();
    if (st.includes('aluform') || st.includes('mivan')) return 'Aluform (Mivan) RCC shuttering';
    if (st.includes('load bearing') || st.includes('loadbearing')) return 'Load bearing wall';
    if (st.includes('steel')) return 'Steel framed';
    if (st.includes('composite')) return 'Composite';
    if (st.includes('industrial shed')) return 'Industrial Shed';
    if (st.includes('rcc')) return 'RCC Framed';
    return part;
  });
  const unique = Array.from(new Set(mapped));
  return `${unique.join(' & ')} structure`;
}

export function getNdmaStructureTypeForStructure(structureType?: string): string {
  const parts = String(structureType || 'RCC')
    .split(',')
    .map((p) => p.trim())
    .filter(Boolean);
  if (parts.length === 0) return 'RCC Framed Structure';
  const mapped = parts.map((part) => {
    const st = part.toLowerCase();
    if (st.includes('aluform') || st.includes('mivan')) return 'Aluform Shuttering Structure';
    if (st.includes('load bearing') || st.includes('loadbearing')) return 'Load Bearing Structure';
    if (st.includes('steel')) return 'Steel Structure';
    if (st.includes('composite')) return 'Composite Structure';
    if (st.includes('industrial shed')) return 'Industrial Shed Structure';
    if (st.includes('rcc')) return 'RCC Framed Structure';
    return `${part} Structure`;
  });
  return Array.from(new Set(mapped)).join(', ');
}

export function getWorkProgressStructureLabel(structureType?: string): string {
  const st = (structureType || 'RCC').trim();
  return `${st} Work`;
}

export function StructureDerivationBadge({
  sourceLabel = 'Pt 21: Type of Structure',
  currentStructure = 'RCC',
  currentValue,
  derivedValue,
  onSync,
  isReadOnly = false,
}: {
  sourceLabel?: string;
  currentStructure?: string;
  currentValue?: string;
  derivedValue?: string;
  onSync?: (val: string) => void;
  isReadOnly?: boolean;
}) {
  const targetDerived = derivedValue || getConstructionDetailsForStructure(currentStructure);
  const isDifferent = currentValue && currentValue.trim() !== targetDerived.trim();

  return (
    <div className="flex flex-wrap items-center gap-1.5 text-[11px] text-indigo-700 bg-indigo-50 border border-indigo-200/80 px-2 py-0.5 rounded-md font-medium">
      <span>
        ⚡ Auto-derived from <strong>{sourceLabel} ({currentStructure || 'RCC'})</strong>
      </span>
      {!isReadOnly && isDifferent && onSync && (
        <button
          type="button"
          onClick={() => onSync(targetDerived)}
          className="ml-1 text-indigo-800 hover:text-indigo-950 underline font-semibold cursor-pointer"
          title={`Sync with ${sourceLabel}`}
        >
          ↺ Sync with {sourceLabel}
        </button>
      )}
    </div>
  );
}

// ─── Standard Input, Select & Textarea Classes ───────────────────────
export const inputCls = "w-full px-3 py-2.5 rounded-lg border border-[#dee2e6] bg-white text-[#212529] text-sm focus:outline-none focus:ring-2 focus:ring-accent-500/30 focus:border-accent-500 disabled:bg-[#f1f3f5] disabled:text-[#6c757d] read-only:bg-[#f1f3f5] read-only:text-[#495057] read-only:cursor-not-allowed transition-all";
export const selectCls = inputCls;
export const textareaCls = "w-full p-2.5 rounded-lg border border-[#dee2e6] bg-white text-[#212529] text-sm text-justify focus:outline-none focus:ring-2 focus:ring-accent-500/30 focus:border-accent-500 disabled:bg-[#f1f3f5] disabled:text-[#6c757d] read-only:bg-[#f1f3f5] read-only:text-[#495057] transition-all";

// ─── Standardized Decimal-Locked Unit Input (imported from @/components/UnitInput) ─

// ─── Rendered Continuous Entities & Justified Alignment Tokens ────────
export const renderedParagraphCls = "text-sm text-gray-700 text-justify leading-relaxed";
export const renderedBoxedContentCls = "bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3 text-justify text-sm text-gray-700 leading-relaxed";
export const renderedBulletItemCls = "flex items-start gap-3 bg-white rounded-lg p-3 border border-gray-100 text-justify text-sm text-gray-700 leading-relaxed";
export const renderedDeclarationPointCls = "text-sm text-gray-700 text-justify leading-relaxed flex-1";

// ─── Standard Accordion Section Card ─────────────────────────────────
export function Section({
  title,
  number,
  id,
  children,
  defaultOpen = true,
}: {
  title: string;
  number?: number | string;
  id?: string;
  children: React.ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  const secId = id || (number ? `section-${number}` : undefined);

  const displayTitle = React.useMemo(() => {
    if (!title || typeof title !== 'string') return title;
    let clean = title;
    if (number !== undefined && number !== null) {
      clean = clean.replace(/^\s*\d+\.\s*/, '');
    }
    return clean;
  }, [title, number]);

  return (
    <div id={secId} className="card w-full min-w-0 border border-[#e9ecef] overflow-hidden scroll-mt-24 rounded-2xl bg-white shadow-sm">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between gap-3 px-[clamp(0.875rem,1.8vw,1.5rem)] py-[clamp(0.75rem,1.2vw,1rem)] bg-linear-to-r from-[#0a1628] to-[#162d4a] text-white hover:from-[#0f1e35] hover:to-[#1e3a5f] transition-all"
      >
        <div className="flex items-center gap-3 min-w-0">
          {number && (
            <span className="w-8 h-8 rounded-lg bg-accent-500 flex items-center justify-center text-sm font-bold shadow-sm shrink-0">
              {number}
            </span>
          )}
          <span className="font-semibold text-[clamp(0.8125rem,0.9vw,0.875rem)] tracking-wide whitespace-pre-line text-left break-words">{displayTitle}</span>
        </div>
        <svg className={`w-5 h-5 shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && <div className="p-[clamp(0.875rem,1.8vw,1.5rem)] space-y-5 min-w-0">{children}</div>}
    </div>
  );
}

// ─── Standard Form Field Wrapper ─────────────────────────────────────
export function Field({
  label,
  children,
  span = 1,
  className = '',
}: {
  label: React.ReactNode;
  children: React.ReactNode;
  span?: number;
  className?: string;
}) {
  return (
    <div className={`min-w-0 w-full ${span === 2 ? 'md:col-span-2' : span === 3 ? 'md:col-span-3' : ''} ${className}`.trim()}>
      <div className="text-xs font-semibold text-[#495057] uppercase tracking-wider mb-1.5 flex items-center justify-between gap-2 break-words">{label}</div>
      {children}
    </div>
  );
}

// ─── Universal Date Formatter & Input Components (Strict DD/MM/YYYY) ──
export function toISODate(d?: string | null | Date): string {
  if (!d) return '';
  if (d instanceof Date) {
    if (isNaN(d.getTime())) return '';
    return d.toISOString().split('T')[0];
  }
  const t = String(d).trim();
  if (!t || t === 'NA' || t === 'N/A') return '';
  const ddmmyyyy = t.match(/^(\d{1,2})[\/\.](\d{1,2})[\/\.](\d{4})/);
  if (ddmmyyyy) {
    const [, dd, mm, yyyy] = ddmmyyyy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const dd_mm_yyyy = t.match(/^(\d{1,2})-(\d{1,2})-(\d{4})/);
  if (dd_mm_yyyy) {
    const [, dd, mm, yyyy] = dd_mm_yyyy;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  const yyyymmdd = t.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/);
  if (yyyymmdd) {
    const [, yyyy, mm, dd] = yyyymmdd;
    return `${yyyy}-${mm.padStart(2, '0')}-${dd.padStart(2, '0')}`;
  }
  return '';
}

export function BaseDateInput({
  value,
  onChange,
  label,
  placeholder = 'DD/MM/YYYY',
  disabled = false,
  readOnly = false,
  title,
  span,
  className = '',
  max,
  min,
}: {
  value?: string | null;
  onChange?: (val: string) => void;
  label?: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
  readOnly?: boolean;
  title?: string;
  span?: number;
  className?: string;
  max?: string;
  min?: string;
}) {
  const hiddenDateRef = useRef<HTMLInputElement>(null);
  const strVal = value || '';
  const isoVal = toISODate(strVal);
  const isDisabled = disabled || readOnly;

  const handleOpenPicker = () => {
    if (isDisabled) return;
    try {
      if (hiddenDateRef.current && typeof (hiddenDateRef.current as any).showPicker === 'function') {
        (hiddenDateRef.current as any).showPicker();
      } else {
        hiddenDateRef.current?.click();
      }
    } catch {
      hiddenDateRef.current?.click();
    }
  };

  const inputContent = (
    <div className="relative flex items-center w-full group" title={title}>
      <input
        type="text"
        className={`${inputCls} pr-10 ${className}`.trim()}
        value={strVal}
        onChange={e => onChange?.(e.target.value)}
        onBlur={() => {
          if (strVal && strVal.trim() && strVal !== 'NA' && strVal !== 'N/A') {
            const formatted = formatReportDate(strVal);
            if (formatted && formatted !== '________' && formatted !== strVal) {
              onChange?.(formatted);
            }
          }
        }}
        disabled={isDisabled}
        placeholder={placeholder}
      />
      {!isDisabled ? (
        <div className="absolute right-1.5 flex items-center">
          <input
            ref={hiddenDateRef}
            type="date"
            value={isoVal}
            max={max ? toISODate(max) : undefined}
            min={min ? toISODate(min) : undefined}
            tabIndex={-1}
            aria-hidden="true"
            className="opacity-0 absolute pointer-events-none w-0 h-0"
            onChange={e => {
              if (e.target.value) {
                onChange?.(formatReportDate(e.target.value));
              }
            }}
          />
          <button
            type="button"
            onClick={handleOpenPicker}
            title="Choose date from calendar"
            className="p-1.5 rounded-lg text-slate-400 hover:text-blue-600 hover:bg-slate-100 transition-colors cursor-pointer flex items-center justify-center"
          >
            <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
            </svg>
          </button>
        </div>
      ) : (
        <div className="absolute right-2.5 flex items-center pointer-events-none text-slate-300">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
          </svg>
        </div>
      )}
    </div>
  );

  if (label) {
    return (
      <Field label={label} span={span}>
        {inputContent}
      </Field>
    );
  }
  return inputContent;
}

export const DateInput = BaseDateInput;

// ─── Standard Floating Navigator ─────────────────────────────────────
export interface NavItem {
  id: string;
  title: string;
  isHeader?: boolean;
}

function cleanNavLabel(rawTitle: string): string {
  let cleanTitle = (rawTitle || '').trim();
  cleanTitle = cleanTitle.replace(/^(?:section|sec|part|pt|points?)\s+[0-9a-zivxlcdm]+(?:\s*(?:to|-|–)\s*[0-9a-zivxlcdm]+)?[\.\s\-:]*\s*/i, '');
  cleanTitle = cleanTitle.replace(/^\(?[0-9]+(?:\s*(?:[-–—/]|to)\s*[0-9]+)?\)?[.\s\-–—:]*\s*/i, '');
  cleanTitle = cleanTitle.replace(/^[ivxlcdm]+(?:\s*(?:&|and|-|–)\s*[ivxlcdm]+)?[.\)\s\-–—:]+\s*/i, '');
  cleanTitle = cleanTitle.replace(/^[a-z][.\)\s\-–—:]+\s*/i, '');
  cleanTitle = cleanTitle.replace(/\s*\((?:points?|pt|sec|section)?\s*[0-9ivxlcdm\s\-–—to]+\)$/i, '');
  cleanTitle = cleanTitle.replace(/^[0-9]+[.\s\-–—:]*\s*/, '');
  cleanTitle = cleanTitle.replace(/^[\s.\-–—:]+/, '').trim();
  return cleanTitle || rawTitle;
}

export function FloatingNavigator({ sections }: { sections: NavItem[] }) {
  const [activeId, setActiveId] = useState<string>('');

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach(entry => {
          if (entry.isIntersecting) {
            setActiveId(entry.target.id);
          }
        });
      },
      { rootMargin: '-10% 0px -80% 0px' }
    );

    sections.forEach(sec => {
      if (!sec.isHeader && sec.id) {
        const el = document.getElementById(sec.id);
        if (el) observer.observe(el);
      }
    });

    return () => observer.disconnect();
  }, [sections]);

  const scrollTo = (id: string) => {
    if (!id) return;
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const navButtons = sections.filter(sec => !sec.isHeader && sec.id);

  return (
    <>
      {/* Mobile / Narrow-Viewport Section Jump Strip */}
      <div className="lg:hidden w-full order-first sticky top-2 z-30 bg-white/95 backdrop-blur-md shadow-sm border border-[#e9ecef] p-2 rounded-xl overflow-hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-black text-emerald-600 uppercase tracking-wider px-2 shrink-0 select-none">
            Sections
          </span>
          {navButtons.map((sec, idx) => {
            const isActive = activeId === sec.id;
            const mainTitle = cleanNavLabel(sec.title || '');
            return (
              <button
                key={sec.id || `mob-item-${idx}`}
                type="button"
                title={mainTitle}
                onClick={() => scrollTo(sec.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                  isActive
                    ? 'bg-accent-500 text-white border border-[#96700a] shadow-xs'
                    : 'bg-indigo-50/90 text-indigo-900 border border-indigo-100/80 hover:bg-indigo-100'
                }`}
              >
                {mainTitle}
              </button>
            );
          })}
        </div>
      </div>

      {/* Desktop Right Contextual Section Sidebar */}
      <aside className="hidden lg:flex flex-col bg-white/90 backdrop-blur-md shadow-[0_0_15px_rgba(0,0,0,0.08)] border border-[#e9ecef] p-2 rounded-2xl w-full sticky top-4 shrink-0 z-30 max-h-[calc(100vh-2rem)] overflow-hidden">
        <div className="text-[10px] font-black text-emerald-600 mb-2 px-2 uppercase tracking-widest shrink-0 text-center">Sections</div>
        <div className="flex flex-col gap-1 overflow-y-auto overflow-x-hidden pr-1 custom-scrollbar">
          {sections.map((sec, idx) => {
            if (sec.isHeader) {
              return (
                <div
                  key={`hdr-${idx}-${sec.title}`}
                  className="text-[10.5px] font-black text-slate-500 uppercase tracking-wider px-2 pt-2.5 pb-0.5 mt-1 border-t border-slate-200/80 first:border-t-0 first:pt-0.5 select-none text-center"
                >
                  {sec.title}
                </div>
              );
            }

            const isActive = activeId === sec.id;
            const mainTitle = cleanNavLabel(sec.title || '');

            return (
              <button
                key={sec.id || `item-${idx}`}
                type="button"
                title={mainTitle}
                onClick={() => scrollTo(sec.id)}
                className={`w-full py-1.5 px-2.5 rounded-xl text-center flex flex-col items-center justify-center transition-all duration-200 text-xs font-bold my-0.5 shrink-0 cursor-pointer ${
                  isActive
                    ? 'bg-accent-500 text-white border border-[#96700a] shadow-md font-extrabold'
                    : 'bg-indigo-50/90 text-indigo-900 border border-indigo-100/80 shadow-sm hover:bg-indigo-100 hover:border-indigo-200'
                }`}
              >
                <span className="leading-snug block w-full whitespace-normal break-words text-center">
                  {mainTitle}
                </span>
              </button>
            );
          })}
        </div>
      </aside>
    </>
  );
}

// ─── Standard Active Configuration Top Banner ────────────────────────
const GENERIC_SUBCLASS_LABELS = new Set([
  'valuation report',
  'standard',
  'standard format',
  'standard valuation format',
  'technical valuation report format',
  'immovable property valuation format',
]);

const getLayoutDotColor = (label: string): string => {
  const low = label.toLowerCase();
  if (low.includes('flat') || low.includes('apartment')) return 'bg-purple-500';
  if (low.includes('industrial')) return 'bg-amber-600';
  if (low.includes('resi') || low.includes('comm') || low.includes('mixed')) return 'bg-indigo-500';
  if (low.includes('vacant') || low.includes('land only') || low === 'plot') return 'bg-emerald-600';
  if (low.includes('cuttack')) return 'bg-amber-500';
  if (low.includes('standard')) return 'bg-blue-500';
  return 'bg-green-500';
};

export function ActiveConfigBanner({
  clientType = 'organisation',
  bankName,
  subclass,
  formatName,
  category,
  serviceType,
  subjectType,
  layoutLabel,
  showEmptyClassification = true,
  onResetWizard,
  sticky = true,
}: {
  clientType?: 'individual' | 'organisation' | string;
  bankName?: string;
  subclass?: string;
  formatName?: string;
  category?: string;
  serviceType?: string;
  subjectType?: string;
  layoutLabel?: string;
  showEmptyClassification?: boolean;
  onResetWizard?: () => void;
  sticky?: boolean;
}) {
  const activeSubclass = (subclass || formatName || '').trim();
  const isIndividual = clientType === 'individual';
  const resolvedServiceTitle = serviceType
    ? (SERVICES_LIST.find((s) => s.id === serviceType)?.title || serviceType).replace(/_/g, ' ').trim()
    : '';
  const resolvedSubjectTitle = subjectType
    ? subjectType.replace(/_/g, ' ').trim()
    : '';

  const isGenericValuationReport =
    !activeSubclass ||
    GENERIC_SUBCLASS_LABELS.has(activeSubclass.toLowerCase());
  const displaySubclass = isGenericValuationReport ? undefined : activeSubclass;

  const pillCls = 'text-xs font-bold text-[#0f2038] bg-white px-3 py-1.5 rounded-full border border-[#dee2e6] shadow-sm flex items-center gap-1.5 uppercase';

  return (
    <div className={`p-3 sm:p-4 bg-white border border-[#dee2e6] flex flex-wrap items-center justify-between gap-3 shadow-md rounded-2xl ${sticky ? 'sticky top-2 z-40' : ''}`}>
      <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
        <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider leading-tight min-w-20 select-none">
          Active<br />Configuration
        </div>
        <div className="flex flex-wrap gap-2">
          {/* 1. Client Type */}
          <span className={pillCls}>
            {isIndividual ? 'Individual' : 'Organisation / Bank'}
          </span>
          {/* 2. Category (Organisation only) */}
          {!isIndividual && category && (
            <span className={pillCls}>
              {category}
            </span>
          )}
          {/* 3. Bank / Authority */}
          {!isIndividual && bankName && (
            <span className={pillCls}>
              {bankName}
            </span>
          )}
          {/* 4. Subclass / Format */}
          {!isIndividual && displaySubclass && (
            <span className={pillCls}>
              {displaySubclass}
            </span>
          )}
          {/* 5. Subject */}
          {(resolvedSubjectTitle || showEmptyClassification) && (
            <span className={pillCls}>
              Subject: <span className={resolvedSubjectTitle ? '' : 'text-slate-400'}>{resolvedSubjectTitle || 'Not specified'}</span>
            </span>
          )}
          {/* 6. Service */}
          {(resolvedServiceTitle || showEmptyClassification) && (
            <span className={pillCls}>
              Service: <span className={resolvedServiceTitle ? '' : 'text-slate-400'}>{resolvedServiceTitle || 'Not specified'}</span>
            </span>
          )}
          {/* 7. Live Inner Mode / Layout */}
          {layoutLabel && (
            <span className={pillCls}>
              <span className={`w-1.5 h-1.5 rounded-full ${getLayoutDotColor(layoutLabel)}`} />
              {layoutLabel}
            </span>
          )}
        </div>
      </div>
      {onResetWizard && (
        <button
          type="button"
          onClick={onResetWizard}
          className="text-xs text-accent-500 hover:text-[#8a6507] hover:underline font-bold transition-colors shrink-0 pr-2 uppercase cursor-pointer"
        >
          Change Parameters
        </button>
      )}
    </div>
  );
}

// ─── Universal Bank Report Header (Layer 1 + 2 + 3 + 4) ─────────────
export interface BankReportHeaderProps {
  // Configuration Banner
  clientType?: 'individual' | 'organisation' | string;
  category?: string;
  bankName: string;
  subclass?: string;
  subTemplate?: string;
  formatName?: string;
  serviceType?: string;
  subjectType?: string;
  layoutLabel?: string;
  prefill?: { purpose?: string; propertyType?: string } | null;
  onResetWizard?: () => void;
  stickyBanner?: boolean;

  // Standard Title Card
  title?: string;
  description?: string;
  earliestVisit?: FieldVisitInfo | null;
  projectCode?: string;
  onSyncInspectionDate?: () => void;

  // Alerts & Toast States
  reworkNotes?: string | null;
  status?: string;
  message?: { type: string; text: string } | null;
  onDismissMessage?: () => void;

  // Optional styling overrides
  className?: string;
}

export function BankReportHeader({
  clientType = 'organisation',
  category = 'Bank & FIS',
  bankName,
  subclass,
  subTemplate,
  formatName,
  serviceType,
  subjectType,
  layoutLabel,
  prefill,
  onResetWizard,
  stickyBanner = true,
  title = 'Valuation Report Builder',
  description,
  earliestVisit,
  projectCode,
  onSyncInspectionDate,
  reworkNotes,
  status,
  message,
  onDismissMessage,
  className = '',
}: BankReportHeaderProps) {
  const activeSubclass = (subclass || subTemplate || formatName || '').trim();
  const effectiveService = serviceType || resolveReportService(prefill, { serviceType }) || undefined;
  const effectiveSubject = subjectType || resolveReportSubject(prefill, { subjectType }) || undefined;

  return (
    <>
      {/* Layer 1: Active Configuration Top Banner (sibling so sticky spans full form) */}
      <ActiveConfigBanner
        clientType={clientType}
        category={category}
        bankName={bankName}
        subclass={activeSubclass || undefined}
        serviceType={effectiveService}
        subjectType={effectiveSubject}
        layoutLabel={layoutLabel}
        onResetWizard={onResetWizard}
        sticky={stickyBanner}
      />

      <div className={`space-y-4 ${className}`.trim()}>
        {/* Layer 2: Standardized Bank Report Title Card */}
        <BankReportTitleCard
          bankName={bankName}
          subclass={activeSubclass || 'Standard Format'}
          title={title}
          description={description}
          earliestVisit={earliestVisit}
          projectCode={projectCode}
        />

      {/* Layer 2.5: Inspection Date Detection / Sync Banner */}
      {earliestVisit && onSyncInspectionDate && (
        <div className="flex items-center justify-between p-3.5 bg-blue-50/80 border border-blue-200 rounded-xl text-blue-900 text-sm">
          <span className="font-medium">
            Site inspection detected from uploaded images ({formatReportDate(earliestVisit.date || earliestVisit.dateStr)}).
          </span>
          <button
            type="button"
            onClick={onSyncInspectionDate}
            className="text-xs bg-blue-600 hover:bg-blue-700 text-white font-medium px-3 py-1.5 rounded-lg shadow-sm transition"
          >
            Sync Inspection Date
          </button>
        </div>
      )}

      {/* Layer 3: Manager Rework Requested Banner */}
      {reworkNotes && status === 'REPORT_DRAFTING' && (
        <div className="card p-5 border-2 border-red-200 bg-red-50 shadow-md">
          <div className="flex items-center gap-3 mb-2">
            <span className="text-xl">⚠️</span>
            <h2 className="text-sm font-bold text-red-800 uppercase tracking-wider">Manager Rework Requested</h2>
          </div>
          <p className="text-sm text-red-700 bg-white/60 p-4 rounded-lg border border-red-100 whitespace-pre-wrap">
            {reworkNotes}
          </p>
        </div>
      )}

      {/* Layer 4: Toast / Save Feedback Message */}
      {message && (
        <div
          className={`p-4 rounded-xl text-sm font-semibold border shadow-xs flex items-center justify-between ${
            message.type === 'success'
              ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
              : 'bg-rose-50 text-rose-800 border-rose-200'
          }`}
        >
          <span>{message.text}</span>
          {onDismissMessage && (
            <button
              type="button"
              onClick={onDismissMessage}
              className="text-xs font-bold underline ml-4 hover:opacity-80 cursor-pointer"
            >
              Dismiss
            </button>
          )}
        </div>
      )}
      </div>
    </>
  );
}

// ─── Standard Report Action Bar (Sticky Bottom) ──────────────────────
export function ReportActionBar({
  isReadOnly,
  userRole: _userRole,
  autoSaveStatus,
  message,
  loading,
  onSaveDraft,
  onSubmit,
  onPreviewPDF,
  onDownloadPDF,
}: {
  isReadOnly: boolean;
  userRole?: string;
  autoSaveStatus: 'idle' | 'saving' | 'saved' | 'error';
  message?: { text: string; type: 'success' | 'error' } | null;
  loading: boolean;
  onSaveDraft?: () => void;
  onSubmit?: () => void;
  onPreviewPDF: () => void;
  onDownloadPDF: () => void;
}) {
  return (
    <div className="p-3 sm:p-4 bg-[#556B2F] border-2 border-[#3F5021] rounded-2xl shadow-xl flex flex-wrap items-center justify-between gap-3 sticky bottom-3 z-30">
      <div className="flex items-center gap-3">
        {!isReadOnly && (
          <>
            {autoSaveStatus === 'saving' && (
              <span className="text-xs font-bold text-amber-900 bg-amber-50 border border-amber-300 px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow-xs animate-pulse">
                <span className="w-2 h-2 rounded-full bg-amber-500 animate-ping"></span>
                Auto-saving...
              </span>
            )}
            {autoSaveStatus === 'saved' && (
              <span className="text-xs font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-emerald-500"></span>
                ✓ Auto-saved
              </span>
            )}
            {autoSaveStatus === 'error' && (
              <span className="text-xs font-bold text-rose-900 bg-rose-50 border border-rose-300 px-3 py-1.5 rounded-full flex items-center gap-1.5 shadow-xs">
                <span className="w-2 h-2 rounded-full bg-rose-500"></span>
                ⚠️ Auto-save failed
              </span>
            )}
          </>
        )}
        {message && (
          <span className={`text-xs font-bold px-3 py-1.5 rounded-full shadow-xs ${message.type === 'error' ? 'bg-red-100 text-red-900 border border-red-300' : 'bg-green-100 text-green-900 border border-green-300'}`}>
            {message.text}
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2 sm:gap-3">
        {!isReadOnly && (
          <>
            {onSaveDraft && (
              <button
                type="button"
                onClick={onSaveDraft}
                disabled={loading}
                className="px-4 sm:px-5 py-2 rounded-full bg-white border-2 border-accent-500 text-accent-500 font-bold text-xs sm:text-sm hover:bg-amber-50 transition-all disabled:opacity-50 flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                {loading ? '⏳ Saving...' : '💾 Save Draft'}
              </button>
            )}
            {onSubmit && (
              <button
                type="button"
                onClick={onSubmit}
                disabled={loading}
                className="px-4 sm:px-5 py-2 rounded-full bg-[#1e3a5f] text-white font-bold text-xs sm:text-sm hover:bg-[#0f2038] shadow-md hover:shadow-lg transition-all disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                {loading ? '⏳ Submitting...' : '📤 Submit to Manager'}
              </button>
            )}
          </>
        )}

        <button
          type="button"
          onClick={onPreviewPDF}
          disabled={loading}
          className="px-4 sm:px-5 py-2 rounded-full bg-white border border-gray-300 text-gray-800 font-bold text-xs sm:text-sm hover:bg-gray-100 transition-all disabled:opacity-50 flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          👁️ Preview PDF
        </button>

        <button
          type="button"
          onClick={onDownloadPDF}
          disabled={loading}
          className="px-4 sm:px-5 py-2 rounded-full bg-white border border-gray-300 text-gray-800 font-bold text-xs sm:text-sm hover:bg-gray-100 transition-all disabled:opacity-50 flex items-center gap-1.5 shadow-sm cursor-pointer"
        >
          📥 Download PDF
        </button>
      </div>
    </div>
  );
}

function UploadErrorBanner({ error, onDismiss }: { error?: string | null; onDismiss?: () => void }) {
  if (!error) return null;
  return (
    <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
      <span>⚠️ {error}</span>
      {onDismiss && (
        <button type="button" onClick={onDismiss} className="text-red-600 hover:text-red-900 font-bold cursor-pointer">
          ✕
        </button>
      )}
    </div>
  );
}

export const DEFAULT_PHOTO_LABEL = 'Site Picture';

// ─── Standard Photographs Section (Boxed UI with Drag & Drop Reordering) ───
export function BasePhotographsSection({
  propertyImages = [],
  propertyImageNames = [],
  isReadOnly = false,
  uploading = false,
  bucketCount = 0,
  onOpenBucketPicker,
  onUploadImages,
  onRemoveImage,
  onImageNameChange,
  onReorderImages,
  uploadError,
  onDismissError,
  sectionNumber,
  sectionId = 'section-photographs',
  title = 'Photographs',
  withoutSectionWrapper = false,
  defaultOpen = false,
}: {
  propertyImages?: string[];
  propertyImageNames?: string[];
  isReadOnly?: boolean;
  uploading?: boolean | string;
  bucketCount?: number;
  onOpenBucketPicker?: () => void;
  onUploadImages?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveImage?: (idx: number) => void;
  onImageNameChange?: (idx: number, name: string) => void;
  onReorderImages?: (newImages: string[], newNames: string[]) => void;
  uploadError?: string | null;
  onDismissError?: () => void;
  sectionNumber?: number | string;
  sectionId?: string;
  title?: string;
  withoutSectionWrapper?: boolean;
  defaultOpen?: boolean;
}) {
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const isPhotosUploading = uploading === true || uploading === 'photos' || uploading === 'propertyImages';
  const validPhotos = propertyImages.filter(Boolean);

  const movePhoto = (fromIdx: number, toIdx: number) => {
    if (isReadOnly || !onReorderImages) return;
    if (fromIdx < 0 || fromIdx >= propertyImages.length) return;
    if (toIdx < 0 || toIdx >= propertyImages.length) return;
    if (fromIdx === toIdx) return;

    const reorderedImgs = [...propertyImages];
    const reorderedNames = [...(propertyImageNames || [])];

    while (reorderedNames.length < reorderedImgs.length) {
      reorderedNames.push('');
    }

    const [movedImg] = reorderedImgs.splice(fromIdx, 1);
    const [movedName] = reorderedNames.splice(fromIdx, 1);

    reorderedImgs.splice(toIdx, 0, movedImg);
    reorderedNames.splice(toIdx, 0, movedName);

    setDraggedIdx(null);
    setDragOverIdx(null);
    onReorderImages(reorderedImgs, reorderedNames);
  };

  const handleDragStart = (e: React.DragEvent, idx: number) => {
    if (isReadOnly) return;
    try {
      e.dataTransfer.setData('text/plain', String(idx));
      e.dataTransfer.effectAllowed = 'move';
    } catch {
      /* ignore */
    }
    setDraggedIdx(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    if (draggedIdx === null || draggedIdx === idx) return;
    if (dragOverIdx !== idx) {
      setDragOverIdx(idx);
    }
  };

  const handleDragLeave = () => {
    setDragOverIdx(null);
  };

  const handleDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    let fromIdx = draggedIdx;
    try {
      const data = e.dataTransfer.getData('text/plain');
      if (data !== '') {
        const parsed = parseInt(data, 10);
        if (!isNaN(parsed)) fromIdx = parsed;
      }
    } catch {
      /* fallback */
    }
    setDraggedIdx(null);
    setDragOverIdx(null);

    if (fromIdx === null || isNaN(fromIdx) || fromIdx === targetIdx) {
      return;
    }
    movePhoto(fromIdx, targetIdx);
  };

  const content = (
    <div className="space-y-4">
      <UploadErrorBanner error={uploadError} onDismiss={onDismissError} />
      {/* Photo Grid */}
      {propertyImages.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
          {propertyImages.map((url, idx) => {
            const rawLabel = propertyImageNames?.[idx];
            const currentLabel = (rawLabel !== undefined && rawLabel !== null) ? rawLabel : '';
            const isDragging = draggedIdx === idx;
            const isDragOver = dragOverIdx === idx;
            const canDrag = !isReadOnly && propertyImages.length > 1;

            return (
              <div
                key={`${url}-${idx}`}
                draggable={canDrag}
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                className={`space-y-2 p-3 border rounded-2xl bg-white shadow-xs transition-all duration-200 ${
                  isDragging ? 'opacity-40 scale-[0.98]' : 'opacity-100'
                } ${
                  isDragOver
                    ? 'border-2 border-dashed border-accent-500 ring-2 ring-accent-500/20 shadow-md bg-amber-50/20'
                    : 'border-[#dee2e6] hover:border-slate-300'
                }`}
              >
                {/* Header: Badge / Drag Handle + Editable Label + Actions */}
                <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-100">
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <span
                      className="px-2 py-0.5 rounded bg-[#1e3a5f] text-white text-[11px] font-bold select-none shrink-0 flex items-center gap-1 shadow-2xs"
                      title="Drag photo card to reposition or use arrow buttons"
                    >
                      {canDrag && <span className="cursor-grab active:cursor-grabbing text-slate-300">⠿</span>}
                      <span>#{idx + 1}</span>
                    </span>
                    <input
                      type="text"
                      className="w-full text-xs font-semibold text-[#0f2038] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-accent-500 focus:bg-slate-50 rounded px-1 py-0.5 outline-none truncate transition-colors"
                      value={currentLabel}
                      onChange={(e) => onImageNameChange?.(idx, e.target.value)}
                      placeholder={DEFAULT_PHOTO_LABEL}
                      disabled={isReadOnly}
                    />
                  </div>

                  {/* Move Left / Right Buttons + Remove */}
                  {!isReadOnly && onRemoveImage && (
                    <div className="flex items-center gap-1 shrink-0">
                      {onReorderImages && propertyImages.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => movePhoto(idx, idx - 1)}
                            disabled={idx === 0}
                            className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs font-bold shadow-2xs cursor-pointer"
                            title="Move Photo Left / Previous"
                          >
                            ◀
                          </button>
                          <button
                            type="button"
                            onClick={() => movePhoto(idx, idx + 1)}
                            disabled={idx === propertyImages.length - 1}
                            className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs font-bold shadow-2xs cursor-pointer"
                            title="Move Photo Right / Next"
                          >
                            ▶
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onRemoveImage(idx)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors text-xs font-bold shadow-2xs cursor-pointer ml-0.5"
                        title="Remove Photo"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>

                {/* Body: Uploaded Photo Preview */}
                <div className="relative rounded-xl overflow-hidden border border-[#dee2e6] bg-slate-100 h-52 flex items-center justify-center cursor-grab active:cursor-grabbing">
                  <img src={url} alt={currentLabel || DEFAULT_PHOTO_LABEL} className="w-full h-full object-cover pointer-events-none select-none" />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload & Actions Bar */}
      {!isReadOnly && (
        <div className={`flex flex-wrap items-center justify-between gap-3 ${validPhotos.length > 0 ? 'pt-3 border-t border-slate-100' : ''}`}>
          <div className="flex flex-wrap items-center gap-3">
            {/* 1. Local Device Upload */}
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-accent-500 text-accent-500 text-sm font-semibold cursor-pointer hover:bg-accent-500/10 transition-all shadow-xs">
              {isPhotosUploading ? '⏳ Uploading...' : '📷 Add Property Images'}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={onUploadImages}
                disabled={isPhotosUploading}
              />
            </label>

            {/* 2. Cloud Storage Bucket Pick */}
            {onOpenBucketPicker && (
              <button
                type="button"
                onClick={onOpenBucketPicker}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#1e3a5f] text-[#1e3a5f] text-sm font-semibold hover:bg-[#1e3a5f]/10 transition-all cursor-pointer shadow-xs"
              >
                📁 Pick from Bucket {bucketCount > 0 ? `(${bucketCount})` : ''}
              </button>
            )}
          </div>

          <div
            className={`text-xs font-semibold ${
              validPhotos.length < 2 ? 'text-amber-600' : 'text-green-600'
            }`}
          >
            {validPhotos.length} / 2 minimum uploaded
            {validPhotos.length < 2 && ' — At least 2 photographs are required to submit.'}
          </div>
        </div>
      )}
    </div>
  );

  if (withoutSectionWrapper) {
    return content;
  }

  return (
    <Section title={title} number={sectionNumber} id={sectionId} defaultOpen={defaultOpen}>
      {content}
    </Section>
  );
}

export const DEFAULT_DOCUMENT_LABEL = 'Document';

// ─── Standard Documents Section (Unified Document Image Uploads) ──────
// Clubs all non-base-map document images (Benchmark Valuation, ROR, Guideline Value,
// CDP Map, etc.) under a single "Documents" banner. Each document image can be
// named individually; 2 images per row matching map-style layout.
export function BaseDocumentsSection({
  documentImages = [],
  documentImageNames = [],
  isReadOnly = false,
  uploading = false,
  onUploadDocument,
  onUploadImages,
  onUploadDocuments,
  onRemoveDocument,
  onRemoveImage,
  onDocumentNameChange,
  onImageNameChange,
  onReorderDocuments,
  onReorderImages,
  uploadError,
  onDismissError,
  sectionNumber,
  sectionId = 'sec-documents',
  title = 'Documents',
  withoutSectionWrapper = false,
  defaultOpen = false,
}: {
  documentImages?: string[];
  documentImageNames?: string[];
  isReadOnly?: boolean;
  uploading?: boolean | string;
  onUploadDocument?: (e: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onUploadImages?: (e: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onUploadDocuments?: (e: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onRemoveDocument?: (idx: number) => void;
  onRemoveImage?: (idx: number) => void;
  onDocumentNameChange?: (idx: number, name: string) => void;
  onImageNameChange?: (idx: number, name: string) => void;
  onReorderDocuments?: (newImages: string[], newNames: string[]) => void;
  onReorderImages?: (newImages: string[], newNames: string[]) => void;
  uploadError?: string | null;
  onDismissError?: () => void;
  sectionNumber?: number | string;
  sectionId?: string;
  title?: string;
  withoutSectionWrapper?: boolean;
  defaultOpen?: boolean;
}) {
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const isDocUploading = uploading === true || uploading === 'documents' || uploading === 'documentImages';
  const handleDocUpload = onUploadDocument || onUploadImages || onUploadDocuments;
  const handleDocRemove = onRemoveDocument || onRemoveImage;
  const handleDocNameChange = onDocumentNameChange || onImageNameChange;
  const handleDocReorder = onReorderDocuments || onReorderImages;

  const moveDoc = (fromIdx: number, toIdx: number) => {
    if (isReadOnly || !handleDocReorder) return;
    if (fromIdx < 0 || fromIdx >= documentImages.length) return;
    if (toIdx < 0 || toIdx >= documentImages.length) return;
    if (fromIdx === toIdx) return;

    const reorderedImgs = [...documentImages];
    const reorderedNames = [...(documentImageNames || [])];

    while (reorderedNames.length < reorderedImgs.length) {
      reorderedNames.push('');
    }

    const [movedImg] = reorderedImgs.splice(fromIdx, 1);
    const [movedName] = reorderedNames.splice(fromIdx, 1);

    reorderedImgs.splice(toIdx, 0, movedImg);
    reorderedNames.splice(toIdx, 0, movedName);

    setDraggedIdx(null);
    setDragOverIdx(null);
    handleDocReorder(reorderedImgs, reorderedNames);
  };

  const handleDragStart = (e: React.DragEvent, idx: number) => {
    if (isReadOnly) return;
    try {
      e.dataTransfer.setData('text/plain', String(idx));
      e.dataTransfer.effectAllowed = 'move';
    } catch {
      /* ignore */
    }
    setDraggedIdx(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    if (draggedIdx === null || draggedIdx === idx) return;
    if (dragOverIdx !== idx) {
      setDragOverIdx(idx);
    }
  };

  const handleDragLeave = () => {
    setDragOverIdx(null);
  };

  const handleDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    let fromIdx = draggedIdx;
    try {
      const data = e.dataTransfer.getData('text/plain');
      if (data !== '') {
        const parsed = parseInt(data, 10);
        if (!isNaN(parsed)) fromIdx = parsed;
      }
    } catch {
      /* fallback */
    }
    setDraggedIdx(null);
    setDragOverIdx(null);

    if (fromIdx === null || isNaN(fromIdx) || fromIdx === targetIdx) {
      return;
    }
    moveDoc(fromIdx, targetIdx);
  };

  const content = (
    <div className="space-y-4">
      <UploadErrorBanner error={uploadError} onDismiss={onDismissError} />
      {/* Document Image Grid — 2 per row matching map layout */}
      {documentImages.length > 0 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          {documentImages.map((url, idx) => {
            const rawLabel = documentImageNames?.[idx];
            const currentLabel = (rawLabel !== undefined && rawLabel !== null) ? rawLabel : '';
            const isDragging = draggedIdx === idx;
            const isDragOver = dragOverIdx === idx;
            const canDrag = !isReadOnly && documentImages.length > 1;

            return (
              <div
                key={`doc-${url}-${idx}`}
                draggable={canDrag}
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                className={`space-y-2 p-3 border rounded-2xl bg-white shadow-xs transition-all duration-200 ${
                  isDragging ? 'opacity-40 scale-[0.98]' : 'opacity-100'
                } ${
                  isDragOver
                    ? 'border-2 border-dashed border-accent-500 ring-2 ring-accent-500/20 shadow-md bg-amber-50/20'
                    : 'border-[#dee2e6] hover:border-slate-300'
                }`}
              >
                {/* Header: Badge / Drag Handle + Editable Label + Actions */}
                <div className="flex items-center justify-between gap-1.5 pb-1 border-b border-slate-100">
                  <div className="flex items-center gap-1.5 flex-1 min-w-0">
                    <span
                      className="px-2 py-0.5 rounded bg-[#4a6741] text-white text-[11px] font-bold select-none shrink-0 flex items-center gap-1 shadow-2xs"
                      title="Drag document card to reposition or use arrow buttons"
                    >
                      {canDrag && <span className="cursor-grab active:cursor-grabbing text-slate-300">⠿</span>}
                      <span>📄 #{idx + 1}</span>
                    </span>
                    <input
                      type="text"
                      className="w-full text-xs font-semibold text-[#0f2038] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-accent-500 focus:bg-slate-50 rounded px-1 py-0.5 outline-none truncate transition-colors"
                      value={currentLabel}
                      onChange={(e) => handleDocNameChange?.(idx, e.target.value)}
                      placeholder={DEFAULT_DOCUMENT_LABEL}
                      disabled={isReadOnly}
                    />
                  </div>

                  {/* Move Left / Right Buttons + Remove */}
                  {!isReadOnly && handleDocRemove && (
                    <div className="flex items-center gap-1 shrink-0">
                      {handleDocReorder && documentImages.length > 1 && (
                        <>
                          <button
                            type="button"
                            onClick={() => moveDoc(idx, idx - 1)}
                            disabled={idx === 0}
                            className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs font-bold shadow-2xs cursor-pointer"
                            title="Move Document Left / Previous"
                          >
                            ◀
                          </button>
                          <button
                            type="button"
                            onClick={() => moveDoc(idx, idx + 1)}
                            disabled={idx === documentImages.length - 1}
                            className="w-7 h-7 flex items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs font-bold shadow-2xs cursor-pointer"
                            title="Move Document Right / Next"
                          >
                            ▶
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDocRemove(idx)}
                        className="w-7 h-7 flex items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors text-xs font-bold shadow-2xs cursor-pointer ml-0.5"
                        title="Remove Document"
                      >
                        ✕
                      </button>
                    </div>
                  )}
                </div>

                {/* Body: Document Image Preview */}
                <div className="relative rounded-xl overflow-hidden border border-[#dee2e6] bg-slate-100 h-64 flex items-center justify-center cursor-grab active:cursor-grabbing">
                  <img src={url} alt={currentLabel || `Document ${idx + 1}`} className="w-full h-full object-contain pointer-events-none select-none" />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload & Actions Bar */}
      {!isReadOnly && (
        <div className={`flex flex-wrap items-center justify-between gap-3 ${documentImages.length > 0 ? 'pt-3 border-t border-slate-100' : ''}`}>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#4a6741] text-[#4a6741] text-sm font-semibold cursor-pointer hover:bg-[#4a6741]/10 transition-all shadow-xs">
              {isDocUploading ? '⏳ Uploading...' : '📄 Add Document Image'}
              <input
                type="file"
                accept="image/*"
                multiple
                className="hidden"
                onChange={handleDocUpload}
                disabled={isDocUploading}
              />
            </label>
          </div>

          <div className="text-xs font-semibold text-slate-500">
            {documentImages.filter(Boolean).length} document(s) uploaded
          </div>
        </div>
      )}
    </div>
  );

  if (withoutSectionWrapper) {
    return content;
  }

  return (
    <Section title={title} number={sectionNumber} id={sectionId} defaultOpen={defaultOpen}>
      {content}
    </Section>
  );
}

// ─── Standard Maps Section ─────────
export function BaseMapsSection({
  locationMapImage,
  locationMapImages,
  latitude = '',
  longitude = '',
  propertyAddress = '',
  technicalAddress = '',
  sketchMapImages = [],
  mouzaMapImage,
  mouzaMapImages,
  cadastralMapImage,
  cadastralMapImages,
  isReadOnly = false,
  uploading = false,
  hasExternalCoordinatesField = false,
  coordinatesSectionName = 'Property Details',
  fields,
  onLatitudeChange,
  onLongitudeChange,
  onLocationMapUpload,
  onLocationMapRemove,
  onSketchMapUpload,
  onSketchMapRemove,
  onMouzaMapUpload,
  onMouzaMapRemove,
  onCadastralMapUpload,
  onCadastralMapRemove,
  onReorderLocationMap,
  onReorderMouzaMap,
  onReorderSketchMap,
  onReorderCadastralMap,
  bdaMapImages,
  onBdaMapUpload,
  onBdaMapRemove,
  onReorderBdaMap,
  uploadError,
  onDismissError,
  sectionNumber,
  sectionId = 'section-maps',
  title = 'Maps',
  mapOrder = ['location', 'mouza', 'sketch', 'cadastral', 'bda'],
  withoutSectionWrapper = false,
  defaultOpen: _defaultOpen = false,
}: {
  locationMapImage?: string | string[];
  locationMapImages?: string[];
  latitude?: string;
  longitude?: string;
  propertyAddress?: string;
  technicalAddress?: string;
  sketchMapImages?: string[];
  mouzaMapImage?: string | string[];
  mouzaMapImages?: string[];
  cadastralMapImage?: string | string[];
  cadastralMapImages?: string[];
  bdaMapImages?: string[];
  isReadOnly?: boolean;
  uploading?: boolean | string;
  hasExternalCoordinatesField?: boolean;
  coordinatesSectionName?: string;
  fields?: Record<string, any>;
  onLatitudeChange?: (val: string) => void;
  onLongitudeChange?: (val: string) => void;
  onLocationMapUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onLocationMapRemove?: (index?: number) => void;
  onSketchMapUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onSketchMapRemove?: (index: number) => void;
  onMouzaMapUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onMouzaMapRemove?: (index?: number) => void;
  onCadastralMapUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onCadastralMapRemove?: (index?: number) => void;
  onReorderLocationMap?: (newImages: string[]) => void;
  onReorderMouzaMap?: (newImages: string[]) => void;
  onReorderSketchMap?: (newImages: string[]) => void;
  onReorderCadastralMap?: (newImages: string[]) => void;
  onBdaMapUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onBdaMapRemove?: (index?: number) => void;
  onReorderBdaMap?: (newImages: string[]) => void;
  uploadError?: string | null;
  onDismissError?: () => void;
  sectionNumber?: number | string;
  sectionId?: string;
  title?: string;
  mapOrder?: ('location' | 'mouza' | 'sketch' | 'cadastral' | 'bda')[];
  withoutSectionWrapper?: boolean;
  defaultOpen?: boolean;
}) {
  // Auto-extract coordinates from fields if latitude/longitude was not directly passed
  const extractedLat = latitude || fields?.latitude || fields?.geoTagLatitude || (() => {
    if (fields?.latLong && typeof fields.latLong === 'string') {
      const m = fields.latLong.match(/LAT[:\s-]*([0-9.-]+)/i);
      return m ? m[1] : '';
    }
    return '';
  })();

  const extractedLng = longitude || fields?.longitude || fields?.geoTagLongitude || (() => {
    if (fields?.latLong && typeof fields.latLong === 'string') {
      const m = fields.latLong.match(/LONG[:\s-]*([0-9.-]+)/i);
      return m ? m[1] : '';
    }
    return '';
  })();

  const [localLat, setLocalLat] = useState(extractedLat || '');
  const [localLng, setLocalLng] = useState(extractedLng || '');

  useEffect(() => {
    setLocalLat(extractedLat || '');
  }, [extractedLat]);

  useEffect(() => {
    setLocalLng(extractedLng || '');
  }, [extractedLng]);

  // Rule 2: Coordinates are external if explicitly declared, OR if external coordinate fields exist in fields
  const hasExternalInFields = Boolean(
    fields && (
      fields.geoTagLatitude !== undefined ||
      fields.latLong !== undefined ||
      (fields.latitude !== undefined && !onLatitudeChange)
    )
  );
  const isExternal = Boolean(hasExternalCoordinatesField || hasExternalInFields);
  const activeLat = isExternal ? (extractedLat || '') : (onLatitudeChange ? (extractedLat || '') : localLat);
  const activeLng = isExternal ? (extractedLng || '') : (onLongitudeChange ? (extractedLng || '') : localLng);

  const handleLatChange = (val: string) => {
    if (isExternal) return;
    setLocalLat(val);
    onLatitudeChange?.(val);
  };

  const handleLngChange = (val: string) => {
    if (isExternal) return;
    setLocalLng(val);
    onLongitudeChange?.(val);
  };

  const cleanLat = (activeLat || '').trim();
  const cleanLng = (activeLng || '').trim();
  const latNum = parseFloat(cleanLat);
  const lngNum = parseFloat(cleanLng);
  const hasCoordinates = Boolean(
    cleanLat && cleanLng &&
    !isNaN(latNum) && !isNaN(lngNum) &&
    latNum >= -90 && latNum <= 90 &&
    lngNum >= -180 && lngNum <= 180
  );
  
  const cleanTechnicalAddress = (technicalAddress || '').trim();
  const cleanPropertyAddress = (propertyAddress || '').trim();
  const rawFieldsAddress = fields ? (
    fields.propertyAddressSite ||
    fields.propertyAddressAsVisit ||
    fields.propertyAddress ||
    fields.postalAddress ||
    fields.siteAddress ||
    fields.propertyAddressLegal ||
    fields.addressAsPerDocument ||
    fields.ownerAddress ||
    fields.locality ||
    ''
  ) : '';
  const effectiveAddress = (cleanTechnicalAddress || cleanPropertyAddress || String(rawFieldsAddress).trim()).replace(/[\r\n]+/g, ' ').trim();

  // Specific uploading booleans per map category
  const isLocationUploading = typeof uploading === 'string'
    ? (uploading === 'location' || uploading === 'locationMapImages' || uploading === 'locationMapImage')
    : Boolean(uploading);

  const isMouzaUploading = typeof uploading === 'string'
    ? (uploading === 'mouza' || uploading === 'mouzaMapImages' || uploading === 'mouzaMapImage')
    : Boolean(uploading);

  const isSketchUploading = typeof uploading === 'string'
    ? (uploading === 'sketch' || uploading === 'sketchMapImages' || uploading === 'sketchMapImage')
    : Boolean(uploading);

  const isCadastralUploading = typeof uploading === 'string'
    ? (uploading === 'cadastral' || uploading === 'cadastralMapImages' || uploading === 'cadastralMapImage')
    : Boolean(uploading);

  const isBdaUploading = typeof uploading === 'string'
    ? (uploading === 'bda' || uploading === 'bdaMapImages')
    : Boolean(uploading);

  // Rule 1: GPS Coordinates take priority; if empty, fallback to property address
  const queryParam = hasCoordinates
    ? `${cleanLat},${cleanLng}`
    : effectiveAddress;

  const encodedQuery = encodeURIComponent(queryParam);
  const hasQuery = Boolean(hasCoordinates || effectiveAddress.length > 0);
  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps?q=${cleanLat},${cleanLng}&z=17&t=k`
    : `https://www.google.com/maps/search/${encodeURIComponent(effectiveAddress)}`;

  // Normalize multi-photo arrays (supports both legacy single string and array)
  const normLocationImages = normalizeMapImages(locationMapImages || locationMapImage);
  const normMouzaImages = normalizeMapImages(mouzaMapImages || mouzaMapImage);
  const normSketchImages = normalizeMapImages(sketchMapImages);
  const normCadastralImages = normalizeMapImages(cadastralMapImages || cadastralMapImage);
  const normBdaImages = normalizeMapImages(bdaMapImages);

  const renderLocationMap = () => (
    <div key="location">
      <MapImageCategoryCard
        images={normLocationImages}
        categoryLabel="Google Satellite Map"
        isReadOnly={isReadOnly}
        uploading={isLocationUploading}
        icon="🛰️"
        title="Google Satellite Map"
        btnLabel="Google Satellite Map"
        onUpload={onLocationMapUpload}
        onRemove={onLocationMapRemove}
        onReorder={onReorderLocationMap}
        emptyMessage="No Google Satellite Map uploaded yet. Click '+ Add Google Satellite Map' to upload one or more maps."
        headerExtra={
          <div className="space-y-3 pt-1 w-full">
            <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider">
              Live Satellite & Coordinate Preview
            </div>

            {hasQuery ? (
              <div className="rounded-xl overflow-hidden border border-[#c8d6e5] shadow-xs w-full">
                <div className="bg-[#d5e8f5] px-3.5 py-1.5 flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-[#1a3a5c] uppercase tracking-wider flex items-center gap-1.5">
                      📍 Live Satellite Pin {hasCoordinates ? `(${cleanLat}, ${cleanLng})` : `— ${cleanTechnicalAddress ? 'Technical Address' : 'Property Address'}`}
                    </span>
                  </div>
                  <a
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-xs font-semibold text-accent-600 hover:underline"
                  >
                    Open in Google Maps &#x2197;
                  </a>
                </div>
                <iframe
                  src={`https://maps.google.com/maps?q=${encodedQuery}&t=k&z=17&output=embed`}
                  width="100%"
                  height="260"
                  style={{ border: 0 }}
                  allowFullScreen
                  loading="lazy"
                  referrerPolicy="no-referrer-when-downgrade"
                  title="Property Location Map"
                />
              </div>
            ) : (
              <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 w-full">
                Enter property address or coordinates in report details to view live satellite map preview.
              </div>
            )}

            {/* Map Reference Source Notice */}
            {hasCoordinates ? (
              <div className="rounded-lg p-2.5 bg-emerald-50 border border-emerald-200 text-xs text-slate-800 space-y-1 w-full">
                <div className="flex items-center justify-between flex-wrap gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-emerald-950">📍 Map Referenced From:</span>
                    <span className="font-semibold text-emerald-800 font-mono bg-emerald-100/80 px-1.5 py-0.5 rounded">
                      GPS Coordinates ({cleanLat}, {cleanLng})
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700">
                      {isExternal
                        ? `(Linked from ${coordinatesSectionName || 'report details'})`
                        : '(Manual coordinate entry below)'}
                    </span>
                  </div>
                  <span className="text-[10px] font-bold text-emerald-700 bg-emerald-100/60 px-2 py-0.5 rounded border border-emerald-200 uppercase tracking-wide">
                    Coordinates Active
                  </span>
                </div>
                {effectiveAddress && (
                  <div className="text-[11px] text-slate-600 pl-4 truncate" title={effectiveAddress}>
                    <span className="font-medium text-slate-700">
                      {cleanTechnicalAddress ? 'Technical Address:' : 'Property Address:'}
                    </span> {effectiveAddress}
                  </div>
                )}
              </div>
            ) : effectiveAddress ? (
              <div className="rounded-lg p-2.5 bg-blue-50 border border-blue-200 text-xs text-slate-800 space-y-1 w-full">
                <div className="flex items-center justify-between flex-wrap gap-1.5">
                  <div className="flex items-center gap-1.5">
                    <span className="font-bold text-blue-950">📍 Map Referenced From:</span>
                    <span className="font-semibold text-blue-800 bg-blue-100/80 px-1.5 py-0.5 rounded">
                      {cleanTechnicalAddress ? 'Technical Address' : 'Property Address'}
                    </span>
                    <span className="text-[11px] text-blue-700 font-medium">
                      {cleanTechnicalAddress ? '(Technical Specifics)' : '(Default Address)'}
                    </span>
                  </div>
                  <span className="text-[10px] font-medium text-slate-600 bg-white/80 px-2 py-0.5 rounded border border-blue-200">
                    {isExternal
                      ? `Coordinates empty in ${coordinatesSectionName || 'report details'}; map preview referencing address`
                      : 'Enter coordinates below to override for higher accuracy'}
                  </span>
                </div>
                <div className="text-[11px] text-slate-700 pl-4 font-normal truncate" title={effectiveAddress}>
                  <span className="font-semibold text-blue-900">Address text:</span> {effectiveAddress}
                </div>
              </div>
            ) : (
              <div className="rounded-lg p-2.5 bg-amber-50 border border-amber-200 text-xs text-amber-900 flex items-center gap-2 w-full">
                <span>⚠️</span>
                <span>
                  No property address or coordinates found.{' '}
                  {isExternal
                    ? `Please enter property address or coordinates in ${coordinatesSectionName || 'Location Details'}.`
                    : 'Enter property address in report details or input coordinates below.'}
                </span>
              </div>
            )}

            {/* Direct GPS Coordinates entry (Rule 3) OR Linked Notice (Rule 2) */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/90 p-3 space-y-2 mt-4 w-full">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#0f2038] flex items-center gap-1.5">
                  🧭 {isExternal ? 'Report Coordinates' : 'Direct GPS Coordinates Entry'}
                </span>
                <span className="text-[11px] text-slate-500 font-medium">
                  {isExternal
                    ? `🔒 Coordinates linked from ${coordinatesSectionName || 'report details'}`
                    : 'Input latitude & longitude to set map pin'}
                </span>
              </div>

              {isExternal ? (
                /* Rule 2: Do not give input box for lat/long in map if coordinates exist in report builder */
                <div className="flex items-center gap-2 p-2.5 rounded-lg bg-white border border-slate-200 text-xs text-slate-700">
                  <span className="font-semibold text-slate-600">Linked Coordinates:</span>
                  <span className="font-mono font-bold text-slate-900 bg-slate-100 px-2 py-0.5 rounded border border-slate-200">
                    {hasCoordinates ? `${cleanLat}, ${cleanLng}` : 'Not entered in report details (Using Address)'}
                  </span>
                  <span className="text-[11px] text-slate-500 ml-auto">
                    (Editable in {coordinatesSectionName || 'Location Details'})
                  </span>
                </div>
              ) : (
                /* Rule 3: Allow input in map section if no coordinates input elsewhere */
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Latitude (DD)
                    </label>
                    <input
                      type="text"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg outline-none font-mono bg-white text-slate-800 focus:ring-1 focus:ring-[#0f2038] focus:border-[#0f2038]"
                      placeholder="e.g. 20.2961"
                      value={activeLat || ''}
                      onChange={e => handleLatChange(e.target.value)}
                      disabled={isReadOnly}
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-slate-600 mb-1">
                      Longitude (DD)
                    </label>
                    <input
                      type="text"
                      className="w-full px-2.5 py-1.5 text-xs border border-slate-300 rounded-lg outline-none font-mono bg-white text-slate-800 focus:ring-1 focus:ring-[#0f2038] focus:border-[#0f2038]"
                      placeholder="e.g. 85.8245"
                      value={activeLng || ''}
                      onChange={e => handleLngChange(e.target.value)}
                      disabled={isReadOnly}
                    />
                  </div>
                </div>
              )}
            </div>

            {normLocationImages.length > 0 && (
              <div className="text-[11px] font-bold text-slate-500 uppercase tracking-wider pt-2">
                Satellite Screenshots (For PDF Inclusion)
              </div>
            )}
          </div>
        }
      />
    </div>
  );

  const renderMouzaMap = () => (
    <div key="mouza">
      <MapImageCategoryCard
        images={normMouzaImages}
        categoryLabel="Mouza Map"
        isReadOnly={isReadOnly}
        uploading={isMouzaUploading}
        icon="🗺️"
        title="Mouza Map"
        btnLabel="Mouza Map"
        onUpload={onMouzaMapUpload}
        onRemove={onMouzaMapRemove}
        onReorder={onReorderMouzaMap}
        emptyMessage="No Mouza Map uploaded yet. Click '+ Add Mouza Map' to upload one or more maps."
      />
    </div>
  );

  const renderSketchMap = () => (
    <div key="sketch">
      <MapImageCategoryCard
        images={normSketchImages}
        categoryLabel="Sketch Map"
        isReadOnly={isReadOnly}
        uploading={isSketchUploading}
        icon="📐"
        title="Sketch Map"
        btnLabel="Sketch Map"
        onUpload={onSketchMapUpload}
        onRemove={onSketchMapRemove}
        onReorder={onReorderSketchMap}
        emptyMessage="No Sketch Map uploaded yet. Click '+ Add Sketch Map' to upload one or more maps."
      />
    </div>
  );

  const renderCadastralMap = () => (
    <div key="cadastral">
      <MapImageCategoryCard
        images={normCadastralImages}
        categoryLabel="Cadastral Map"
        isReadOnly={isReadOnly}
        uploading={isCadastralUploading}
        icon="🌐"
        title="Cadastral Map"
        btnLabel="Cadastral Map"
        onUpload={onCadastralMapUpload}
        onRemove={onCadastralMapRemove}
        onReorder={onReorderCadastralMap}
        emptyMessage="No Cadastral Map uploaded yet. Click '+ Add Cadastral Map' to upload one or more maps."
      />
    </div>
  );

  const renderBdaMap = () => (
    <div key="bda">
      <MapImageCategoryCard
        images={normBdaImages}
        categoryLabel="BDA Map"
        isReadOnly={isReadOnly}
        uploading={isBdaUploading}
        icon="🏢"
        title="BDA Map"
        btnLabel="BDA Map"
        onUpload={onBdaMapUpload}
        onRemove={onBdaMapRemove}
        onReorder={onReorderBdaMap}
        emptyMessage="No BDA Map uploaded yet. Click '+ Add BDA Map' to upload one or more maps."
      />
    </div>
  );

  const contentMap: Record<'location' | 'mouza' | 'sketch' | 'cadastral' | 'bda', () => React.ReactNode> = {
    location: renderLocationMap,
    mouza: renderMouzaMap,
    sketch: renderSketchMap,
    cadastral: renderCadastralMap,
    bda: renderBdaMap,
  };

  const content = (
    <div className="space-y-6">
      <UploadErrorBanner error={uploadError} onDismiss={onDismissError} />
      {mapOrder.map((key) => contentMap[key]?.())}
    </div>
  );

  if (withoutSectionWrapper) {
    return content;
  }

  return (
    <Section title={title} number={sectionNumber} id={sectionId} defaultOpen={false}>
      {content}
    </Section>
  );
}

// ─── Standardized Map Category Card with Drag & Drop + 1-Click Arrow Repositioning ───
function MapImageCategoryCard({
  images,
  categoryLabel,
  isReadOnly = false,
  uploading = false,
  icon,
  title,
  btnLabel,
  onUpload,
  onRemove,
  onReorder,
  emptyMessage,
  headerExtra,
}: {
  images: string[];
  categoryLabel: string;
  isReadOnly?: boolean;
  uploading?: boolean;
  icon: string;
  title: string;
  btnLabel: string;
  onUpload?: (e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemove?: (idx: number) => void;
  onReorder?: (newImages: string[]) => void;
  emptyMessage: string;
  headerExtra?: React.ReactNode;
}) {
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const moveMap = (fromIdx: number, toIdx: number) => {
    if (isReadOnly || !onReorder) return;
    if (fromIdx < 0 || fromIdx >= images.length) return;
    if (toIdx < 0 || toIdx >= images.length) return;
    if (fromIdx === toIdx) return;

    const reordered = [...images];
    const [moved] = reordered.splice(fromIdx, 1);
    reordered.splice(toIdx, 0, moved);

    setDraggedIdx(null);
    setDragOverIdx(null);
    onReorder(reordered);
  };

  const handleDragStart = (e: React.DragEvent, idx: number) => {
    if (isReadOnly) return;
    try {
      e.dataTransfer.setData('text/plain', String(idx));
      e.dataTransfer.effectAllowed = 'move';
    } catch {
      /* ignore */
    }
    setDraggedIdx(idx);
  };

  const handleDragOver = (e: React.DragEvent, idx: number) => {
    e.preventDefault();
    try {
      e.dataTransfer.dropEffect = 'move';
    } catch {
      /* ignore */
    }
    if (draggedIdx === null || draggedIdx === idx) return;
    if (dragOverIdx !== idx) {
      setDragOverIdx(idx);
    }
  };

  const handleDragLeave = () => {
    setDragOverIdx(null);
  };

  const handleDrop = (e: React.DragEvent, targetIdx: number) => {
    e.preventDefault();
    let fromIdx = draggedIdx;
    try {
      const data = e.dataTransfer.getData('text/plain');
      if (data !== '') {
        const parsed = parseInt(data, 10);
        if (!isNaN(parsed)) fromIdx = parsed;
      }
    } catch {
      /* fallback */
    }
    setDraggedIdx(null);
    setDragOverIdx(null);

    if (fromIdx === null || isNaN(fromIdx) || fromIdx === targetIdx) {
      return;
    }
    moveMap(fromIdx, targetIdx);
  };

  return (
    <div className="space-y-4 p-4 border border-[#dee2e6] rounded-2xl bg-white shadow-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
        <div className="flex items-center gap-2">
          <span className="text-base">{icon}</span>
          <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wider">
            {title} {images.length > 0 ? `(${images.length})` : ''}
          </h4>
        </div>
        {!isReadOnly && onUpload && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-accent-500 text-accent-500 text-xs font-semibold cursor-pointer hover:bg-accent-500/10 transition-all shadow-2xs">
            {uploading ? '⏳ Uploading...' : `+ Add ${btnLabel}`}
            <input type="file" accept="image/*" multiple className="hidden" onChange={onUpload} disabled={uploading} />
          </label>
        )}
      </div>

      {headerExtra}

      {images.length > 0 ? (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-3">
          {images.map((url, idx) => {
            const isDragging = draggedIdx === idx;
            const isDragOver = dragOverIdx === idx;
            const canDrag = !isReadOnly && images.length > 1;

            return (
              <div
                key={`${url}-${idx}`}
                draggable={canDrag}
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                className={`relative group rounded-xl overflow-hidden border bg-slate-50 shadow-xs aspect-video flex items-center justify-center transition-all duration-200 ${
                  isDragging ? 'opacity-40 scale-[0.98]' : 'opacity-100'
                } ${
                  isDragOver
                    ? 'border-2 border-dashed border-accent-500 ring-2 ring-accent-500/20 shadow-md bg-amber-50/20'
                    : 'border-[#dee2e6] hover:border-slate-300'
                }`}
              >
                <img src={url} alt={`${categoryLabel} ${idx + 1}`} className="w-full h-full object-contain pointer-events-none select-none" />

                {/* Left Badge: Drag Handle + Order */}
                <span
                  className="absolute top-2 left-2 px-2 py-0.5 rounded bg-black/70 text-white text-[11px] font-bold select-none flex items-center gap-1.5 shadow-xs backdrop-blur-xs"
                  title="Drag to reposition or use arrow buttons"
                >
                  {canDrag && <span className="cursor-grab active:cursor-grabbing text-slate-300">⠿</span>}
                  <span>#{idx + 1}</span>
                </span>

                {/* Right Action Controls: Reposition Arrows + Remove Button */}
                {!isReadOnly && (
                  <div
                    className="absolute top-2 right-2 flex items-center gap-1 z-10"
                    onMouseDown={(e) => e.stopPropagation()}
                  >
                    {onReorder && images.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => moveMap(idx, idx - 1)}
                          disabled={idx === 0}
                          className="w-6 h-6 flex items-center justify-center rounded bg-black/70 hover:bg-black text-white text-[10px] font-bold disabled:opacity-30 disabled:cursor-not-allowed shadow-xs transition-all cursor-pointer backdrop-blur-xs"
                          title="Move Left / Previous"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          onClick={() => moveMap(idx, idx + 1)}
                          disabled={idx === images.length - 1}
                          className="w-6 h-6 flex items-center justify-center rounded bg-black/70 hover:bg-black text-white text-[10px] font-bold disabled:opacity-30 disabled:cursor-not-allowed shadow-xs transition-all cursor-pointer backdrop-blur-xs"
                          title="Move Right / Next"
                        >
                          ▶
                        </button>
                      </>
                    )}
                    {onRemove && (
                      <button
                        type="button"
                        onClick={() => onRemove(idx)}
                        className="w-6 h-6 flex items-center justify-center rounded bg-red-600 hover:bg-red-700 text-white font-bold text-xs shadow-xs transition-all cursor-pointer"
                        title={`Remove ${categoryLabel}`}
                      >
                        ✕
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-4 border border-dashed border-slate-300 rounded-xl text-center text-xs text-slate-400 bg-slate-50/50">
          {emptyMessage}
        </div>
      )}
    </div>
  );
}


// ─── Standard Photo Bucket Picker Modal ───────────────────────────────
export function BasePhotoBucketModal({
  isOpen,
  bucketImages = [],
  mode: _mode = 'propertyImages',
  onClose,
  onConfirm,
  onDeleteImage,
}: {
  isOpen: boolean;
  bucketImages: any[];
  mode?: 'propertyImages' | 'sketchMapImages' | 'locationMapImage';
  onClose: () => void;
  onConfirm: (selectedUrls: string[]) => void;
  onDeleteImage?: (img: any) => Promise<void>;
}) {
  const [selectedAgent, setSelectedAgent] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  if (!isOpen) return null;

  const toggleSelect = (id: string, _url?: string) => {
    const next = new Set(selectedIds);
    if (next.has(id)) next.delete(id);
    else next.add(id);
    setSelectedIds(next);
  };

  const handleConfirmSelection = () => {
    const urls = bucketImages
      .filter((img) => selectedIds.has(img.id))
      .map((img) => img.url);
    onConfirm(urls);
    onClose();
  };

  const uniqueAgents = Array.from(new Set(bucketImages.map((img) => img.employee?.employeeId).filter(Boolean)));

  return (
    <div className="fixed inset-0 z-110 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
      <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col">
        <div className="p-5 border-b border-[#e9ecef] bg-[#f8f9fa] flex items-center justify-between">
          <div>
            <h2 className="text-xl font-bold text-[#0f2038] flex items-center gap-2">
              📸 Pick from Photo Bucket
            </h2>
            <p className="text-xs text-[#6c757d] mt-1">
              Select one or more inspection photos to add to the valuation report
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-500 font-bold"
          >
            ✕
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-6 bg-gray-50">
          {bucketImages.length > 0 ? (
            selectedAgent === null && uniqueAgents.length > 1 ? (
              <div className="space-y-4">
                <p className="text-sm font-semibold text-[#495057]">Select a Field Engineer to view their photos:</p>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {uniqueAgents.map((empId) => {
                    const agentImages = bucketImages.filter((img) => img.employee?.employeeId === empId);
                    const agentName = agentImages[0]?.employee?.name || empId;
                    return (
                      <div
                        key={empId}
                        onClick={() => setSelectedAgent(empId)}
                        className="p-4 rounded-xl border border-gray-200 bg-white hover:border-accent-500 cursor-pointer shadow-sm"
                      >
                        <p className="font-bold text-sm text-[#0f2038]">{agentName}</p>
                        <p className="text-xs text-gray-500 mt-1">{agentImages.length} photos uploaded</p>
                      </div>
                    );
                  })}
                </div>
              </div>
            ) : (
              <div className="space-y-4">
                {uniqueAgents.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setSelectedAgent(null)}
                    className="text-xs font-bold text-accent-500 hover:underline mb-2 block"
                  >
                    &larr; Back to all Engineers
                  </button>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                  {(selectedAgent ? bucketImages.filter((img) => img.employee?.employeeId === selectedAgent) : bucketImages).map((img) => {
                    const isSel = selectedIds.has(img.id);
                    return (
                      <div
                        key={img.id}
                        onClick={() => toggleSelect(img.id, img.url)}
                        className={`relative group aspect-square rounded-xl overflow-hidden border-2 cursor-pointer transition-all ${
                          isSel ? 'border-accent-500 ring-2 ring-accent-500/40 shadow-md' : 'border-gray-200 hover:border-gray-400'
                        }`}
                      >
                        <img src={img.url} alt={img.fileName || 'Bucket image'} className="w-full h-full object-cover" />
                        {isSel && (
                          <div className="absolute top-1.5 right-1.5 bg-accent-500 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center font-bold">
                            ✓
                          </div>
                        )}
                        {onDeleteImage && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              if (confirm('Delete this photo from bucket?')) onDeleteImage(img);
                            }}
                            className="absolute top-1.5 left-1.5 bg-red-600 text-white rounded-full w-5 h-5 text-xs flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            ✕
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )
          ) : (
            <div className="text-center py-12 text-gray-500">
              <span className="text-4xl block mb-2">📷</span>
              No photos found in project bucket.
            </div>
          )}
        </div>

        <div className="p-4 border-t border-[#e9ecef] bg-white flex justify-between items-center">
          <span className="text-xs text-gray-500 font-semibold">{selectedIds.size} photo(s) selected</span>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-[#dee2e6] text-xs font-semibold text-[#495057] hover:bg-gray-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleConfirmSelection}
              disabled={selectedIds.size === 0}
              className="px-5 py-2 rounded-xl bg-accent-500 text-white text-xs font-bold hover:bg-[#96700a] disabled:opacity-50"
            >
              Add Selected ({selectedIds.size})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// ─── Standard Annexure Reference Selector (Used in Address / Legal Sections) ───
export function AnnexureRefSelector({
  label: _label,
  annexureEnabled,
  annexureRef: _annexureRef,
  annexureRefShowAlso,
  annexures: _annexures = [],
  isReadOnly = false,
  onToggleEnabled,
  onToggleShowAlso,
  onSelectRef: _onSelectRef,
  onAutoCreateAnnexure: _onAutoCreateAnnexure,
  reportRefText: _reportRefText = 'Property Address',
}: {
  label: string;
  annexureEnabled?: boolean;
  annexureRef?: string;
  annexureRefShowAlso?: boolean;
  annexures?: Array<{ id: string; label: string; title?: string; [key: string]: any }>;
  isReadOnly?: boolean;
  onToggleEnabled: () => void;
  onToggleShowAlso?: () => void;
  onSelectRef?: (id: string) => void;
  onAutoCreateAnnexure?: () => void;
  reportRefText?: string;
}) {

  return (
    <div className="flex items-center gap-3 flex-wrap justify-end">
      <span className="text-[10px] font-bold text-[#6c757d] uppercase tracking-wide">Use Annexure</span>
      <button
        type="button"
        disabled={isReadOnly}
        onClick={onToggleEnabled}
        className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
          annexureEnabled ? 'bg-accent-500' : 'bg-[#ccc]'
        }`}
        title={annexureEnabled ? 'Disable Annexure' : 'Enable Annexure'}
      >
        <span
          className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
            annexureEnabled ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
      {annexureEnabled && (
        <>
          <span className="w-px h-4 bg-neutral-200" />
          <span className="text-[10px] font-bold text-[#6c757d] uppercase tracking-wide">Also show address</span>
          <button
            type="button"
            disabled={isReadOnly}
            onClick={onToggleShowAlso}
            className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${
              annexureRefShowAlso ? 'bg-emerald-500' : 'bg-[#ccc]'
            }`}
            title={annexureRefShowAlso ? 'Hide address field' : 'Also show address field'}
          >
            <span
              className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${
                annexureRefShowAlso ? 'translate-x-5' : 'translate-x-0'
              }`}
            />
          </button>
        </>
      )}
    </div>
  );
}

// ─── Standard Annexure Card & Section (100% Identical to General Report) ─────
/** Reusable Signature & Official Stamp Control with preview, upload, and reset.
 *  Used across ALL bank report draft UIs for valuer / manager sign-off blocks.
 */
export function SignatureStampControl({
  fields,
  handleChange,
  isReadOnly,
  title = "Valuer Signature & Official Stamp",
  sigKey = "includeSignatureImage",
  sigClearedKey = "signatureImageCleared",
  stampKey = "includeStampImage",
  stampClearedKey = "stampImageCleared",
  includeKey = "includeSignatureStamp",
  sigLabel = 'Signature (above "Signature" text)',
  stampLabel = 'Official Seal / Stamp (below Name & Seal)'
}: {
  fields: any;
  handleChange: any;
  isReadOnly: boolean;
  title?: string;
  sigKey?: string;
  sigClearedKey?: string;
  stampKey?: string;
  stampClearedKey?: string;
  includeKey?: string;
  sigLabel?: string;
  stampLabel?: string;
}) {
  const includeSigStamp = fields[includeKey] !== false;
  const currentSig = fields[sigKey] || (fields[sigClearedKey] ? '' : '/assets/valuer/valuer-signature.png');
  const currentStamp = fields[stampKey] || (fields[stampClearedKey] ? '' : '/assets/valuer/valuer-stamp.png');

  return (
    <div className="rounded-xl border border-teal-200 bg-white/90 p-4 space-y-3 shadow-sm mt-2">
      <div className="flex items-center justify-between border-b border-teal-100 pb-2 flex-wrap gap-2">
        <div className="flex items-center gap-2">
          <span className="text-base">🖊</span>
          <span className="font-bold text-gray-800 text-sm">{title}</span>
        </div>
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input
            type="checkbox"
            checked={includeSigStamp}
            onChange={e => handleChange(includeKey, e.target.checked)}
            disabled={isReadOnly}
            className="w-4 h-4 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
          />
          <span className="text-xs font-semibold text-teal-800">Include in PDF Render</span>
        </label>
      </div>

      {includeSigStamp && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
          {/* Signature Box */}
          <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 space-y-2 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  {sigLabel}
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${fields[sigKey] ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'}`}>
                  {fields[sigKey] ? 'Custom' : 'Default Refined'}
                </span>
              </div>
              <p className="text-[11px] text-gray-500">Transparent PNG, placed directly above the signature line in PDF.</p>
            </div>

            <div className="flex items-center justify-center p-2 bg-white rounded border border-gray-200 min-h-16">
              {currentSig ? (
                <img src={currentSig} alt="Signature" className="max-h-14 max-w-full object-contain" />
              ) : (
                <span className="text-xs text-gray-400 italic">No signature selected</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="file"
                accept="image/*"
                className={`${inputCls} text-xs py-1 px-2 flex-1`}
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onload = () => {
                      handleChange(sigKey, reader.result);
                      handleChange(sigClearedKey, false);
                    };
                    reader.readAsDataURL(file);
                  }
                  e.target.value = '';
                }}
                disabled={isReadOnly}
              />
              {fields[sigKey] && (
                <button
                  type="button"
                  onClick={() => {
                    handleChange(sigKey, '');
                    handleChange(sigClearedKey, false);
                  }}
                  disabled={isReadOnly}
                  className="px-2 py-1 text-[11px] font-medium bg-gray-200 hover:bg-gray-300 text-gray-700 rounded transition-colors whitespace-nowrap"
                  title="Revert to default signature"
                >
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Stamp / Seal Box */}
          <div className="rounded-lg border border-gray-200 bg-gray-50/70 p-3 space-y-2 flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-gray-700 uppercase tracking-wide">
                  {stampLabel}
                </span>
                <span className={`text-[10px] px-1.5 py-0.5 rounded font-semibold ${fields[stampKey] ? 'bg-amber-100 text-amber-800' : 'bg-teal-100 text-teal-800'}`}>
                  {fields[stampKey] ? 'Custom' : 'Default Refined'}
                </span>
              </div>
              <p className="text-[11px] text-gray-500">Transparent PNG, placed directly below the designation line in PDF.</p>
            </div>

            <div className="flex items-center justify-center p-2 bg-white rounded border border-gray-200 min-h-16">
              {currentStamp ? (
                <img src={currentStamp} alt="Official Stamp" className="max-h-16 max-w-full object-contain" />
              ) : (
                <span className="text-xs text-gray-400 italic">No stamp selected</span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <input
                type="file"
                accept="image/*"
                className={`${inputCls} text-xs py-1 px-2 flex-1`}
                onChange={e => {
                  const file = e.target.files?.[0];
                  if (file) {
                    const reader = new FileReader();
                    reader.onload = () => {
                      handleChange(stampKey, reader.result);
                      handleChange(stampClearedKey, false);
                    };
                    reader.readAsDataURL(file);
                  }
                  e.target.value = '';
                }}
                disabled={isReadOnly}
              />
              {fields[stampKey] && (
                <button
                  type="button"
                  onClick={() => {
                    handleChange(stampKey, '');
                    handleChange(stampClearedKey, false);
                  }}
                  disabled={isReadOnly}
                  className="px-2 py-1 text-[11px] font-medium bg-gray-200 hover:bg-gray-300 text-gray-700 rounded transition-colors whitespace-nowrap"
                  title="Revert to default seal/stamp"
                >
                  Reset
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export function BaseAnnexureSection({
  annexures = [],
  isReadOnly = false,
  uploading = false,
  onAddAnnexure,
  onRemoveAnnexure,
  onUpdateTitle,
  onUploadExcel,
  onRemoveFile,
  sectionNumber = 12,
  sectionId = 'section-12-annexure',
  title,
  pendingUploads,
  onUpdateCategory,
  categoryOptions,
}: {
  annexures: Array<{
    id: string;
    label: string;
    title?: string;
    category?: string;
    excelFileUrl?: string;
    excelFileName?: string;
    parsedData?: {
      headers: string[];
      rows: string[][];
      allRows?: string[][];
      merges?: { sr: number; sc: number; er: number; ec: number }[];
      colWidths?: number[];
    };
  }>;
  isReadOnly?: boolean;
  uploading?: boolean | string;
  onAddAnnexure: () => void;
  onRemoveAnnexure: (id: string) => void;
  onUpdateTitle: (id: string, title: string) => void;
  onUploadExcel: (id: string, e: React.ChangeEvent<HTMLInputElement>) => void;
  onRemoveFile: (id: string) => void;
  sectionNumber?: number | string;
  sectionId?: string;
  title?: string;
  pendingUploads?: { key: string; label: string }[];
  onUpdateCategory?: (id: string, category: string) => void;
  categoryOptions?: { value: string; label: string }[];
}) {
  return (
    <Section title={title || "Annexures & Schedules"} number={sectionNumber} id={sectionId} defaultOpen={true}>
      <div className="space-y-4">
        {/* Info banner */}
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-linear-to-r from-[#0a1628]/5 to-accent-500/5 border border-accent-500/20">
          <svg className="w-5 h-5 text-accent-500 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
          </svg>
          <p className="text-xs text-[#495057]">
            Upload detailed property address schedules, khasra details, or other annexure data in Excel format (.xlsx, .xls, .csv).
          </p>
        </div>

        {/* Pending Uploads Checklist */}
        {pendingUploads && pendingUploads.length > 0 && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 space-y-2">
            <p className="text-xs font-bold text-amber-800 uppercase tracking-wider">Pending Uploads</p>
            {pendingUploads.map(pu => {
              const hasMatch = annexures.some(a => a.category === pu.key && a.excelFileUrl);
              return (
                <div key={pu.key} className={`flex items-center gap-2 text-sm ${hasMatch ? 'text-green-700' : 'text-amber-800'}`}>
                  <span>{hasMatch ? '✅' : '⚠️'}</span>
                  <span>{hasMatch ? `Uploaded:` : `Pending Upload:`} Excel/CSV for <strong>{pu.label}</strong></span>
                </div>
              );
            })}
          </div>
        )}

        {/* Annexure Cards */}
        {annexures.map((annexure) => (
          <div key={annexure.id} className="rounded-xl border border-[#dee2e6] overflow-hidden bg-white shadow-xs">
            {/* Annexure header */}
            <div className="flex items-center justify-between px-5 py-3 bg-linear-to-r from-[#162d4a] to-[#1e3a5f]">
              <div className="flex items-center gap-2">
                <span className="w-7 h-7 rounded-lg bg-accent-500 flex items-center justify-center text-xs font-bold text-white shadow-xs">
                  {annexure.label}
                </span>
                <span className="text-sm font-semibold text-white">Annexure {annexure.label}</span>
              </div>
              {!isReadOnly && (
                <button
                  type="button"
                  onClick={() => onRemoveAnnexure(annexure.id)}
                  className="text-red-300 hover:text-red-100 hover:bg-red-500/20 p-1 rounded-lg transition-colors"
                  title="Remove this annexure"
                >
                  <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* Annexure body */}
            <div className="p-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#495057] uppercase tracking-wider mb-1.5">
                  Annexure Title / Heading
                </label>
                <input
                  type="text"
                  value={annexure.title || ''}
                  onChange={e => onUpdateTitle(annexure.id, e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Schedule of Property Details / Plot List"
                  className={inputCls}
                />
              </div>

              {/* File Category Dropdown (optional, shown when categoryOptions provided) */}
              {categoryOptions && onUpdateCategory && (
                <div>
                  <label className="block text-xs font-semibold text-[#495057] uppercase tracking-wider mb-1.5">
                    File Category
                  </label>
                  <select
                    value={annexure.category || 'general'}
                    onChange={e => onUpdateCategory(annexure.id, e.target.value)}
                    disabled={isReadOnly}
                    className={inputCls}
                  >
                    {categoryOptions.map(opt => (
                      <option key={opt.value} value={opt.value}>{opt.label}</option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#495057] uppercase tracking-wider mb-1.5">
                  Excel Spreadsheet Upload
                </label>
                {annexure.excelFileUrl ? (
                  <div className="space-y-3">
                    <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-green-50 border border-green-200">
                      <svg className="w-8 h-8 text-green-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" />
                      </svg>
                      <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-green-800 truncate">{annexure.excelFileName}</p>
                        <a href={annexure.excelFileUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-green-600 hover:underline inline-flex items-center gap-1">
                          Download / View file ↗
                        </a>
                      </div>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={() => onRemoveFile(annexure.id)}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                        >
                          Remove
                        </button>
                      )}
                    </div>

                    {/* Table Preview */}
                    {annexure.parsedData && annexure.parsedData.rows && annexure.parsedData.rows.length > 0 && (
                      <div className="border border-[#dee2e6] rounded-xl overflow-hidden shadow-xs">
                        <div className="bg-slate-100 px-4 py-2 border-b border-[#dee2e6] flex items-center justify-between">
                          <span className="text-[11px] font-bold text-[#1e3a5f] uppercase tracking-wider">Spreadsheet Preview</span>
                          <span className="text-[10px] text-gray-500 font-semibold">{annexure.parsedData.rows.length} rows parsed</span>
                        </div>
                        <div className="overflow-x-auto max-h-64">
                          <table className="w-full text-xs text-left border-collapse">
                            <thead>
                              <tr className="bg-[#f8f9fa] border-b border-[#dee2e6]">
                                {annexure.parsedData.headers.map((h, hi) => (
                                  <th key={hi} className="px-3 py-2 font-bold text-[#1e3a5f] border-r border-[#dee2e6] last:border-r-0 whitespace-nowrap">
                                    {h || `Col ${hi + 1}`}
                                  </th>
                                ))}
                              </tr>
                            </thead>
                            <tbody>
                              {annexure.parsedData.rows.map((row, ri) => (
                                <tr key={ri} className="border-b border-[#eee] hover:bg-slate-50 transition-colors">
                                  {row.map((cell, ci) => (
                                    <td key={ci} className="px-3 py-1.5 border-r border-[#eee] last:border-r-0 text-slate-700 whitespace-nowrap">
                                      {cell}
                                    </td>
                                  ))}
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  !isReadOnly && (
                    <label className="flex flex-col items-center justify-center gap-2 px-6 py-8 rounded-xl border-2 border-dashed border-accent-500/30 bg-[#fffaf0] cursor-pointer hover:bg-[#fff5e0] hover:border-accent-500/50 transition-all group">
                      <svg className="w-10 h-10 text-accent-500/40 group-hover:text-accent-500/70 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" />
                      </svg>
                      <span className="text-sm font-medium text-accent-500">
                        {uploading ? 'Uploading...' : 'Click to upload Excel file'}
                      </span>
                      <span className="text-[10px] text-[#999]">Supports .xlsx, .xls, .csv (max 10MB)</span>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                        className="hidden"
                        onChange={e => onUploadExcel(annexure.id, e)}
                        disabled={!!uploading}
                      />
                    </label>
                  )
                )}
              </div>
            </div>
          </div>
        ))}

        {/* Add Annexure button */}
        {!isReadOnly && (
          <button
            type="button"
            onClick={onAddAnnexure}
            className="mt-1 text-sm text-accent-500 hover:text-[#96700a] font-semibold flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-accent-500/30 hover:bg-accent-500/10 transition-colors"
          >
            <span className="text-lg leading-none">+</span> Add Annexure
          </button>
        )}
      </div>
    </Section>
  );
}

/**
 * Reusable map upload/remove/reorder handlers for standalone report builders
 * using <BaseMapsSection /> across Location, Mouza, Sketch, Cadastral, and BDA maps.
 */
export function useMapUploadHandlers({
  projectId,
  locationField = 'locationMapImages',
  fields,
  setFields,
  onUpdateField,
  uploadFiles,
  onFieldChange,
  onError,
}: {
  projectId?: string;
  locationField?: string;
  fields?: Record<string, any>;
  setFields?: React.Dispatch<React.SetStateAction<any>>;
  onUpdateField?: (key: string, value: any) => void;
  uploadFiles?: (files: FileList, fieldKey: string) => Promise<string[]>;
  onFieldChange?: (fieldKey: string, nextUrls: string[], prev: Record<string, any>) => Record<string, any>;
  onError?: (msg: string) => void;
}) {
  const [mapUploading, setMapUploading] = useState<string | false>(false);
  const [mapError, setMapError] = useState<string | null>(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  const uploadToField = async (fieldKey: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setMapUploading(fieldKey);
    setMapError(null);
    try {
      const urls = uploadFiles
        ? await uploadFiles(files, fieldKey)
        : await uploadReportMediaFiles(files, projectId, fieldKey, 10, '');

      if (setFields) {
        setFields((prev: any) => {
          const nextUrls = [...(Array.isArray(prev?.[fieldKey]) ? prev[fieldKey] : []), ...urls];
          return {
            ...prev,
            [fieldKey]: nextUrls,
            ...(onFieldChange ? onFieldChange(fieldKey, nextUrls, prev) : {}),
          };
        });
      } else if (onUpdateField) {
        const existing = Array.isArray(fieldsRef.current?.[fieldKey]) ? fieldsRef.current[fieldKey] : [];
        onUpdateField(fieldKey, [...existing, ...urls]);
      }
    } catch (err: any) {
      const msg = `Error uploading map: ${err?.message || String(err)}`;
      setMapError(msg);
      onError?.(msg);
    } finally {
      setMapUploading(false);
      e.target.value = '';
    }
  };

  const removeFromField = (fieldKey: string, idx?: number) => {
    if (setFields) {
      setFields((prev: any) => {
        const nextUrls =
          idx === undefined
            ? []
            : (Array.isArray(prev?.[fieldKey]) ? prev[fieldKey] : []).filter((_: any, i: number) => i !== idx);
        return {
          ...prev,
          [fieldKey]: nextUrls,
          ...(onFieldChange ? onFieldChange(fieldKey, nextUrls, prev) : {}),
        };
      });
    } else if (onUpdateField) {
      const existing = Array.isArray(fieldsRef.current?.[fieldKey]) ? fieldsRef.current[fieldKey] : [];
      onUpdateField(fieldKey, idx === undefined ? [] : existing.filter((_: any, i: number) => i !== idx));
    }
  };

  const reorderField = (fieldKey: string, reordered: string[]) => {
    if (setFields) {
      setFields((prev: any) => ({
        ...prev,
        [fieldKey]: reordered,
        ...(onFieldChange ? onFieldChange(fieldKey, reordered, prev) : {}),
      }));
    } else if (onUpdateField) {
      onUpdateField(fieldKey, reordered);
    }
  };

  const getMapSectionProps = (currentFields: Record<string, any>) => ({
    locationMapImages: currentFields?.[locationField] || [],
    mouzaMapImages: currentFields?.mouzaMapImages || [],
    sketchMapImages: currentFields?.sketchMapImages || [],
    cadastralMapImages: currentFields?.cadastralMapImages || [],
    bdaMapImages: currentFields?.bdaMapImages || [],
    uploading: mapUploading,
    onLocationMapUpload: (e: React.ChangeEvent<HTMLInputElement>) => uploadToField(locationField, e),
    onLocationMapRemove: (idx?: number) => removeFromField(locationField, idx),
    onReorderLocationMap: (newImgs: string[]) => reorderField(locationField, newImgs),
    onMouzaMapUpload: (e: React.ChangeEvent<HTMLInputElement>) => uploadToField('mouzaMapImages', e),
    onMouzaMapRemove: (idx?: number) => removeFromField('mouzaMapImages', idx),
    onReorderMouzaMap: (newImgs: string[]) => reorderField('mouzaMapImages', newImgs),
    onSketchMapUpload: (e: React.ChangeEvent<HTMLInputElement>) => uploadToField('sketchMapImages', e),
    onSketchMapRemove: (idx?: number) => removeFromField('sketchMapImages', idx),
    onReorderSketchMap: (newImgs: string[]) => reorderField('sketchMapImages', newImgs),
    onCadastralMapUpload: (e: React.ChangeEvent<HTMLInputElement>) => uploadToField('cadastralMapImages', e),
    onCadastralMapRemove: (idx?: number) => removeFromField('cadastralMapImages', idx),
    onReorderCadastralMap: (newImgs: string[]) => reorderField('cadastralMapImages', newImgs),
    onBdaMapUpload: (e: React.ChangeEvent<HTMLInputElement>) => uploadToField('bdaMapImages', e),
    onBdaMapRemove: (idx?: number) => removeFromField('bdaMapImages', idx),
    onReorderBdaMap: (newImgs: string[]) => reorderField('bdaMapImages', newImgs),
    uploadError: mapError,
    onDismissError: () => setMapError(null),
  });

  return {
    uploading: mapUploading,
    uploadError: mapError,
    handleMapUpload: uploadToField,
    handleMapRemove: removeFromField,
    handleMapReorder: reorderField,
    getMapSectionProps,
  };
}

export async function uploadReportStorageFile(
  filePath: string,
  file: File | Blob,
  options?: { cacheControl?: string; contentType?: string; upsert?: boolean }
): Promise<string> {
  const { error } = await supabaseBrowser.storage
    .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
    .upload(filePath, file, options);
  if (error) throw error;
  const { data } = supabaseBrowser.storage
    .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
    .getPublicUrl(filePath);
  return data.publicUrl;
}

export async function removeReportStorageFiles(paths: string[]): Promise<void> {
  const validPaths = paths.filter(Boolean);
  if (validPaths.length === 0) return;
  const { error } = await supabaseBrowser.storage
    .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
    .remove(validPaths);
  if (error) throw error;
}

export async function uploadReportMediaFiles(
  files: FileList,
  projectId: string | undefined,
  prefix: string,
  maxMb: number = 10,
  folder: string = 'temp-photos'
): Promise<string[]> {
  const pid = projectId || 'general';
  const urls: string[] = [];
  for (let i = 0; i < files.length; i++) {
    const file = files[i];
    if (file.size > maxMb * 1024 * 1024) {
      throw new Error(`${file.name} exceeds ${maxMb}MB limit.`);
    }
    const ext = file.name.split('.').pop() || 'jpg';
    const fileName = `${prefix}-${pid}-${Date.now()}-${Math.random().toString(36).substring(2, 8)}.${ext}`;
    const filePath = folder ? `${folder}/${pid}/${fileName}` : `${pid}/${fileName}`;
    urls.push(await uploadReportStorageFile(filePath, file));
  }
  return urls;
}

/**
 * Reusable local upload/remove/rename/reorder handlers for <BaseDocumentsSection />.
 */
export function useDocumentUploadHandlers({
  projectId,
  docField = 'documentImages',
  nameField = 'documentImageNames',
  fields,
  setFields,
  onUpdateField,
  uploadFiles,
  defaultName = '',
  onError,
}: {
  projectId?: string;
  docField?: string;
  nameField?: string;
  fields?: Record<string, any>;
  setFields?: React.Dispatch<React.SetStateAction<any>>;
  onUpdateField?: (key: string, value: any) => void;
  uploadFiles?: (files: FileList) => Promise<string[]>;
  defaultName?: string;
  onError?: (msg: string) => void;
}) {
  const [docUploading, setDocUploading] = useState(false);
  const [docError, setDocError] = useState<string | null>(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  const updateBoth = (nextDocs: string[], nextNames: string[]) => {
    if (setFields) {
      setFields((prev: any) => ({ ...prev, [docField]: nextDocs, [nameField]: nextNames }));
    } else if (onUpdateField) {
      onUpdateField(docField, nextDocs);
      onUpdateField(nameField, nextNames);
    }
  };

  const handleUploadDocument = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setDocUploading(true);
    setDocError(null);
    try {
      const urls = uploadFiles
        ? await uploadFiles(files)
        : await uploadReportMediaFiles(files, projectId, 'doc', 10);
      const newNames = urls.map(() => defaultName);
      if (setFields) {
        setFields((prev: any) => ({
          ...prev,
          [docField]: [...(Array.isArray(prev?.[docField]) ? prev[docField] : []), ...urls],
          [nameField]: [...(Array.isArray(prev?.[nameField]) ? prev[nameField] : []), ...newNames],
        }));
      } else if (onUpdateField) {
        const curDocs = Array.isArray(fieldsRef.current?.[docField]) ? fieldsRef.current[docField] : [];
        const curNames = Array.isArray(fieldsRef.current?.[nameField]) ? fieldsRef.current[nameField] : [];
        onUpdateField(docField, [...curDocs, ...urls]);
        onUpdateField(nameField, [...curNames, ...newNames]);
      }
    } catch (err: any) {
      const msg = `Error uploading document: ${err?.message || String(err)}`;
      setDocError(msg);
      onError?.(msg);
    } finally {
      setDocUploading(false);
      e.target.value = '';
    }
  };

  const getDocumentSectionProps = (currentFields: Record<string, any>) => {
    const docs: string[] = Array.isArray(currentFields?.[docField]) ? currentFields[docField] : [];
    const names: string[] = Array.isArray(currentFields?.[nameField]) ? currentFields[nameField] : [];
    return {
      documentImages: docs,
      documentImageNames: names,
      uploading: docUploading,
      uploadError: docError,
      onDismissError: () => setDocError(null),
      onUploadDocument: handleUploadDocument,
      onRemoveDocument: (idx: number) => {
        updateBoth(docs.filter((_, i) => i !== idx), names.filter((_, i) => i !== idx));
      },
      onDocumentNameChange: (idx: number, name: string) => {
        const nextNames = [...names];
        while (nextNames.length <= idx) nextNames.push(defaultName);
        nextNames[idx] = name;
        if (setFields) {
          setFields((prev: any) => ({ ...prev, [nameField]: nextNames }));
        } else if (onUpdateField) {
          onUpdateField(nameField, nextNames);
        }
      },
      onReorderDocuments: (newDocs: string[], newNames: string[]) => updateBoth(newDocs, newNames),
    };
  };

  return { docUploading, docError, handleUploadDocument, getDocumentSectionProps };
}

/**
 * Reusable local upload/remove/rename/reorder handlers for <BasePhotographsSection />.
 */
export function usePhotoUploadHandlers({
  projectId,
  photoField = 'propertyImages',
  nameField = 'propertyImageNames',
  fields,
  setFields,
  onUpdateField,
  uploadFiles,
  defaultName = '',
  onPhotosChange,
  onError,
}: {
  projectId?: string;
  photoField?: string;
  nameField?: string;
  fields?: Record<string, any>;
  setFields?: React.Dispatch<React.SetStateAction<any>>;
  onUpdateField?: (key: string, value: any) => void;
  uploadFiles?: (files: FileList) => Promise<string[]>;
  defaultName?: string;
  onPhotosChange?: (nextUrls: string[], nextNames: string[], prev: Record<string, any>) => Record<string, any>;
  onError?: (msg: string) => void;
}) {
  const [photoUploading, setPhotoUploading] = useState(false);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const fieldsRef = useRef(fields);
  fieldsRef.current = fields;

  const updateBoth = (nextPhotos: string[], nextNames: string[]) => {
    if (setFields) {
      setFields((prev: any) => ({
        ...prev,
        [photoField]: nextPhotos,
        [nameField]: nextNames,
        ...(onPhotosChange ? onPhotosChange(nextPhotos, nextNames, prev) : {}),
      }));
    } else if (onUpdateField) {
      onUpdateField(photoField, nextPhotos);
      onUpdateField(nameField, nextNames);
    }
  };

  const handleUploadPhotos = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setPhotoUploading(true);
    setPhotoError(null);
    try {
      const urls = uploadFiles
        ? await uploadFiles(files)
        : await uploadReportMediaFiles(files, projectId, 'photo', 10);
      const newNames = urls.map(() => defaultName);
      if (setFields) {
        setFields((prev: any) => {
          const nextPhotos = [...(Array.isArray(prev?.[photoField]) ? prev[photoField] : []), ...urls];
          const nextNames = [...(Array.isArray(prev?.[nameField]) ? prev[nameField] : []), ...newNames];
          return {
            ...prev,
            [photoField]: nextPhotos,
            [nameField]: nextNames,
            ...(onPhotosChange ? onPhotosChange(nextPhotos, nextNames, prev) : {}),
          };
        });
      } else if (onUpdateField) {
        const curPhotos = Array.isArray(fieldsRef.current?.[photoField]) ? fieldsRef.current[photoField] : [];
        const curNames = Array.isArray(fieldsRef.current?.[nameField]) ? fieldsRef.current[nameField] : [];
        onUpdateField(photoField, [...curPhotos, ...urls]);
        onUpdateField(nameField, [...curNames, ...newNames]);
      }
    } catch (err: any) {
      const msg = `Error uploading property image: ${err?.message || String(err)}`;
      setPhotoError(msg);
      onError?.(msg);
    } finally {
      setPhotoUploading(false);
      e.target.value = '';
    }
  };

  const getPhotoSectionProps = (currentFields: Record<string, any>) => {
    const photos: string[] = Array.isArray(currentFields?.[photoField]) ? currentFields[photoField] : [];
    const names: string[] = Array.isArray(currentFields?.[nameField]) ? currentFields[nameField] : [];
    return {
      propertyImages: photos,
      propertyImageNames: names,
      uploading: photoUploading,
      uploadError: photoError,
      onDismissError: () => setPhotoError(null),
      onUploadImages: handleUploadPhotos,
      onRemoveImage: (idx: number) => {
        updateBoth(photos.filter((_, i) => i !== idx), names.filter((_, i) => i !== idx));
      },
      onImageNameChange: (idx: number, name: string) => {
        const nextNames = [...names];
        while (nextNames.length <= idx) nextNames.push(defaultName);
        nextNames[idx] = name;
        if (setFields) {
          setFields((prev: any) => ({
            ...prev,
            [nameField]: nextNames,
            ...(onPhotosChange ? onPhotosChange(Array.isArray(prev?.[photoField]) ? prev[photoField] : photos, nextNames, prev) : {}),
          }));
        } else if (onUpdateField) {
          onUpdateField(nameField, nextNames);
        }
      },
      onReorderImages: (newPhotos: string[], newNames: string[]) => updateBoth(newPhotos, newNames),
    };
  };

  return { photoUploading, photoError, handleUploadPhotos, getPhotoSectionProps };
}

export const STANDARD_DOCUMENTS_PROVIDED_OPTIONS: string[] = [
  'Copy of Sale Deed',
  'ROR / Patta / Khata',
  'Sketch Map',
  'Bhu-Naksha',
  'Approved Building Plan',
  'Approved Layout',
  'Commencement Certificate',
  'Occupancy Certificate',
  'Partition Deed',
  'Gift Deed',
  'NA Order',
  'Four Boundaries Details',
  'Tax Receipt',
  'Encumbrance Certificate',
  'Previous Valuation Report',
];

/**
 * Consistent Checkbox Group + optional Others input for "Documents Provided" fields across banks.
 * Preserves both string (comma-separated) and string[] storage formats.
 */
export function DocumentsProvidedCheckboxGroup({
  value,
  onChange,
  isReadOnly = false,
  valueType,
  options = STANDARD_DOCUMENTS_PROVIDED_OPTIONS,
  allowCustom = true,
  customPlaceholder = 'Other documents (comma-separated, e.g. Lease Deed, Allotment Letter)...',
}: {
  value: string | string[] | undefined;
  onChange: (nextValue: any) => void;
  isReadOnly?: boolean;
  valueType?: 'string' | 'array';
  options?: string[];
  allowCustom?: boolean;
  customPlaceholder?: string;
}) {
  const resolvedType = valueType ?? (Array.isArray(value) ? 'array' : 'string');

  const rawItems: string[] = Array.isArray(value)
    ? value.map((v) => String(v || '').trim()).filter(Boolean)
    : typeof value === 'string'
      ? value
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

  const selectedStandard = rawItems.filter((item) => options.includes(item));
  const derivedCustom = rawItems.filter((item) => !options.includes(item)).join(', ');
  const [customInput, setCustomInput] = useState(derivedCustom);

  useEffect(() => {
    const normalizedInput = customInput
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean)
      .join(', ');
    if (normalizedInput !== derivedCustom) {
      setCustomInput(derivedCustom);
    }
  }, [derivedCustom]);

  const emitChange = (nextStandard: string[], nextCustomText: string) => {
    const customParts = nextCustomText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const combined = [...nextStandard, ...customParts];
    if (resolvedType === 'array') {
      onChange(combined);
    } else {
      onChange(combined.join(', '));
    }
  };

  const handleToggle = (doc: string) => {
    if (isReadOnly) return;
    const exists = selectedStandard.includes(doc);
    const nextStandard = exists
      ? selectedStandard.filter((d) => d !== doc)
      : [...selectedStandard, doc];
    emitChange(nextStandard, customInput);
  };

  const handleCustomChange = (text: string) => {
    setCustomInput(text);
    emitChange(selectedStandard, text);
  };

  return (
    <div className="space-y-2.5 pt-1 min-w-0 w-full">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-2">
        {options.map((doc) => {
          const checked = selectedStandard.includes(doc);
          return (
            <label
              key={doc}
              className={`min-w-0 flex items-center gap-2 p-2 rounded-lg border text-xs font-medium cursor-pointer select-none transition-colors ${
                checked
                  ? 'bg-emerald-50 border-emerald-400 text-emerald-950 font-semibold'
                  : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
              } ${isReadOnly ? 'pointer-events-none opacity-80' : ''}`}
            >
              <input
                type="checkbox"
                checked={checked}
                onChange={() => handleToggle(doc)}
                disabled={isReadOnly}
                className="h-3.5 w-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 shrink-0"
              />
              <span className="leading-tight break-words min-w-0">{doc}</span>
            </label>
          );
        })}
      </div>
      {allowCustom && (
        <input
          type="text"
          value={customInput}
          onChange={(e) => handleCustomChange(e.target.value)}
          disabled={isReadOnly}
          placeholder={customPlaceholder}
          className="w-full px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 focus:border-emerald-500"
        />
      )}
    </div>
  );
}



