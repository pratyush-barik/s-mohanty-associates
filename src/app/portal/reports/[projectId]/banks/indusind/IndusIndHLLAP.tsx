'use client';

import { parseSafeFloat } from '@/lib/bank-input-constraints';
import { sanitizeFilenameCode } from '@/lib/utils';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { Lock, LockOpen, RotateCcw } from 'lucide-react';
import { saveReportDraft, submitReportForVerification } from '@/app/actions/project';
import {
  SignatureStampControl,
  getEarliestFieldVisit,
  BankReportHeader,
  Section,
  Field,
  UnitInput,
  SelectWithCustom,
  STANDARD_STRUCTURE_OPTIONS,
  inputCls,
  selectCls,
  FloatingNavigator,
  ReportActionBar,
  NavItem,
  BaseDateInput,
  BaseDocumentsSection,
  BasePhotographsSection,
  BaseMapsSection,
  BasePhotoBucketModal,
  fetchBytes,
  EarliestFieldVisitBadge,
  resolveReportService,
  resolveReportSubject,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
} from '../BaseBankReportComponents';
import { rupeesInWords, formatIndianCurrency } from '@/lib/numberToWords';
import { BankConfig } from '@/lib/bank-fields';
import { PDFIndusIndHLLAPRenderer } from '@/lib/banks/pdf-indusind-hllap-renderer';

// ─────────────────────────────────────────────────────────────────────────────
// Section 1 Constants (Exact source-sheet labels & presets, U+2013 en-dash)
// ─────────────────────────────────────────────────────────────────────────────
const INDUS_REPORT_TITLE_DEFAULT = 'Valuation Report for LAP – INDUSIND BANK LTD.';
const INDUS_REPORT_TITLE_OPTIONS = [
  'Valuation Report for LAP – INDUSIND BANK LTD.',
  'Valuation Report for HL – INDUSIND BANK LTD.',
  'Valuation Report for BL – INDUSIND BANK LTD.',
] as const;

const INDUS_REQUESTED_BY_DEFAULT = 'Indusind Bank Ltd.';
const INDUS_REQUESTED_BY_OPTIONS = [
  'Indusind Bank Ltd.',
  'IndusInd Bank Ltd. – Branch',
] as const;

const INDUS_OCCUPIED_BY_OPTIONS = ['Vacant', 'Owner', 'Tenant', 'Mixed'] as const;

const INDUS_PURPOSE_DEFAULT = 'To assess fair market value for collateral security';
const INDUS_PURPOSE_OPTIONS = [
  'To assess fair market value for collateral security',
  'Loan Against Property (LAP)',
  'Home Loan / Mortgage',
  'Balance Transfer / Top-up',
  'Purchase / Resale',
] as const;

const INDUS_SIGNING_VALUER_DEFAULT = 'Er. Satyajit Mohanty';
const INDUS_SIGNING_VALUER_OPTIONS = ['Er. Satyajit Mohanty'] as const;

// Section 3 (C04) Indian State options for optional structured address helper
const INDUS_STATE_OPTIONS = [
  'Odisha',
  'Andhra Pradesh',
  'Assam',
  'Bihar',
  'Chhattisgarh',
  'Delhi',
  'Gujarat',
  'Jharkhand',
  'Karnataka',
  'Kerala',
  'Madhya Pradesh',
  'Maharashtra',
  'Punjab',
  'Rajasthan',
  'Tamil Nadu',
  'Telangana',
  'Uttar Pradesh',
  'Uttarakhand',
  'West Bengal',
] as const;

/** Compose base 3.A address from structured helper fields (without phone suffix) */
function composeIndusStructuredAddress(parts: {
  khata?: string;
  plot?: string;
  scheme?: string;
  house?: string;
  mouza?: string;
  tahasil?: string;
  ps?: string;
  dist?: string;
  state?: string;
  pin?: string;
}): string {
  const segs: string[] = [];
  const t = (v?: string) => String(v ?? '').trim().replace(/\s+/g, ' ');
  if (t(parts.khata)) segs.push(`Khata No- ${t(parts.khata)}`);
  if (t(parts.plot)) segs.push(`Plot No-${t(parts.plot)}`);
  if (t(parts.scheme)) segs.push(`"${t(parts.scheme)}"`);
  if (t(parts.house)) segs.push(`House No. ${t(parts.house)}`);
  if (t(parts.mouza)) segs.push(`Mouza-${t(parts.mouza)}`);
  if (t(parts.tahasil)) segs.push(`Tahasil-${t(parts.tahasil)}`);
  if (t(parts.ps)) segs.push(`PS-${t(parts.ps)}`);
  if (t(parts.dist)) segs.push(`Dist-${t(parts.dist)}`);
  if (t(parts.state)) segs.push(t(parts.state));
  if (t(parts.pin)) segs.push(`Pin-${t(parts.pin)}`);
  return segs.join(', ');
}

/** Remove any trailing ", Mob- ..." phone suffix so 3.B stays clean when mirroring 3.A */
function stripTrailingMobSuffix(addr: string): string {
  return String(addr ?? '').trim().replace(/,?\s*Mob\.?\s*[-:]?\s*(?:N\.?A\.?|\+?\d[\d\s\-()]*)\s*$/i, '').trim();
}

/** Export string for 3.A (R015): appends ", Mob- {phone}" only when included & not marked N.A. */
function formatIndusSiteAddressExport(
  baseAddr: string,
  includeFrom2D: boolean,
  phoneNA: boolean,
  phone: string
): string {
  const cleanBase = stripTrailingMobSuffix(baseAddr);
  if (phoneNA) return cleanBase;
  const cleanPhone = sanitizeIndusPhone(phone || '');
  if ((includeFrom2D || cleanPhone) && cleanPhone) {
    return cleanBase ? `${cleanBase}, Mob- ${cleanPhone}` : `Mob- ${cleanPhone}`;
  }
  return cleanBase;
}

/** Single-pass helper to derive synced 3.A & 3.B values whenever 3.A base, helper fields, or phone change */
function computeSyncedSection3State(nextState: Record<string, any>) {
  const helperComposed = composeIndusStructuredAddress({
    khata: nextState.indusAddrKhataNo,
    plot: nextState.indusAddrPlotNo,
    scheme: nextState.indusAddrScheme,
    house: nextState.indusAddrHouseNo,
    mouza: nextState.indusAddrMouza,
    tahasil: nextState.indusAddrTahasil,
    ps: nextState.indusAddrPS,
    dist: nextState.indusAddrDist,
    state: nextState.indusAddrState,
    pin: nextState.indusAddrPin,
  });

  const siteBase =
    nextState.indusSiteAddrUseHelper && !nextState.indusSiteAddrEditOn
      ? helperComposed
      : String(nextState.indusPropertyAddressSiteBase ?? '');

  const siteExport = formatIndusSiteAddressExport(
    siteBase,
    Boolean(nextState.indusSitePhoneFrom2D),
    Boolean(nextState.indusSitePhoneNA),
    String(nextState.indusSitePhone ?? '')
  );

  const legalAddr =
    !nextState.indusPropertyAddressLegalNA &&
    nextState.indusLegalAddrSameAsSite &&
    !nextState.indusPropertyAddressLegalEditOn
      ? stripTrailingMobSuffix(siteBase)
      : nextState.indusPropertyAddressLegalNA
        ? 'N.A.'
        : String(nextState.indusPropertyAddressLegal ?? '');

  return {
    indusPropertyAddressSiteBase: siteBase,
    indusPropertyAddressSite: siteExport,
    indusPropertyAddressLegal: legalAddr,
  };
}

/** Normalize any incoming date string (DD/MM/YYYY or YYYY-MM-DD) to ISO YYYY-MM-DD */
function toIndusISODate(val: unknown): string {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;
  const isoMatch = s.match(/^(\d{4})-(\d{2})-(\d{2})T/);
  if (isoMatch) return `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`;
  const dmyMatch = s.match(/^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})$/);
  if (dmyMatch) {
    const dd = dmyMatch[1].padStart(2, '0');
    const mm = dmyMatch[2].padStart(2, '0');
    const yyyy = dmyMatch[3].length === 2 ? `20${dmyMatch[3]}` : dmyMatch[3];
    return `${yyyy}-${mm}-${dd}`;
  }
  return '';
}

function getTodayISODate(): string {
  const d = new Date();
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

// Section 4 (C05 & C06) Constants & Helpers
const INDUS_AUTHORITY_DEFAULT = 'BDA,Bhubaneswar';
const INDUS_AUTHORITY_OPTIONS = [
  'BDA,Bhubaneswar',
  'BMC, Bhubaneswar',
  'CDA, Cuttack',
  'CMC, Cuttack',
  'PKDA',
  'Municipality',
  'NAC',
  'Gram Panchayat',
] as const;

const INDUS_USAGE_OPTIONS = ['Residential', 'Commercial', 'Industrial'] as const;

const INDUS_PERUSAL_DOCS_OPTIONS = [
  'Copy of Sale Deed',
  'Approved Building Plan',
  'Layout Plan',
  'ROR / Patta',
  'Encumbrance Certificate (EC)',
  'Tax Receipt',
  'Allotment Letter',
  'Gift / Partition Deed',
] as const;

function formatIndusDateDMY(iso: string): string {
  const clean = toIndusISODate(iso);
  if (!clean) return '';
  const [yyyy, mm, dd] = clean.split('-');
  return `${dd}-${mm}-${yyyy}`;
}

function getShortAuthorityLabel(auth: string): string {
  const clean = String(auth ?? '').trim();
  if (!clean) return '';
  const commaIdx = clean.indexOf(',');
  return commaIdx > 0 ? clean.slice(0, commaIdx).trim() : clean;
}

function composeIndusApprovalRef(refNo: string, authority: string, dateISO: string): string {
  const parts: string[] = [];
  const r = String(refNo ?? '').trim();
  const a = getShortAuthorityLabel(authority);
  const d = formatIndusDateDMY(dateISO);
  if (r) parts.push(`Vide letter no-${r}`);
  if (a) parts.push(a);
  if (d) parts.push(`Dated- ${d}`);
  return parts.join(', ');
}

function composeIndusDocList(selected: string[], includeOther: boolean, otherText: string): string {
  const items = selected.filter(Boolean).map((s) => s.trim()).filter(Boolean);
  if (includeOther && String(otherText ?? '').trim()) {
    items.push(String(otherText).trim());
  }
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} & ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`;
}

function normalizeIndusYesNo(v: unknown): '' | 'Yes' | 'No' {
  const s = String(v ?? '').trim();
  if (s === 'Yes') return 'Yes';
  if (s === 'No') return 'No';
  return '';
}

function normalizeIndusUsagePreset(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s || /^residential\s*\/\s*commercial\s*\/\s*industrial$/i.test(s)) return '';
  return s;
}

/** Single-pass sync for Section 4 (C05 plan/permission rows + C06 usage & perusal docs) */
function computeSyncedSection4State(next: Record<string, any>) {
  const aYN = normalizeIndusYesNo(next.indusLayoutPlanProvided);
  const bYN = normalizeIndusYesNo(next.indusBuildingPlanProvided);
  const cYN = normalizeIndusYesNo(next.indusConstPermissionProvided);

  const aAuthNA = aYN === 'No' ? true : Boolean(next.indusLayoutAuthorityNA);
  const aDateNA = aYN === 'No' ? true : Boolean(next.indusLayoutDateNumberNA);
  const aAuth = aAuthNA ? 'N.A.' : String(next.indusLayoutAuthority ?? '');
  const aDate = aDateNA
    ? 'N.A.'
    : next.indusSeparateApprovalInputs && !next.indusLayoutDateNumberEditOn
      ? composeIndusApprovalRef(next.indusLayoutRefNo, aAuth, next.indusLayoutApprovalDate)
      : String(next.indusLayoutDateNumber ?? '');

  const canInheritFromA = aYN === 'Yes';

  const bAuthNA = bYN === 'No' ? true : Boolean(next.indusBuildingAuthorityNA);
  const bDateNA = bYN === 'No' ? true : Boolean(next.indusBuildingDateNumberNA);
  const bAuth = bAuthNA
    ? 'N.A.'
    : canInheritFromA && !aAuthNA && bYN === 'Yes' && !next.indusBuildingAuthorityEditOn
      ? aAuth
      : String(next.indusBuildingAuthority ?? '');
  const bDate = bDateNA
    ? 'N.A.'
    : next.indusSingleApprovalRef && canInheritFromA && !aDateNA && bYN === 'Yes' && !next.indusBuildingDateNumberEditOn
      ? aDate
      : next.indusSeparateApprovalInputs && !next.indusSingleApprovalRef && !next.indusBuildingDateNumberEditOn
        ? composeIndusApprovalRef(next.indusBuildingRefNo, bAuth, next.indusBuildingApprovalDate)
        : String(next.indusBuildingDateNumber ?? '');

  const cAuthNA = cYN === 'No' ? true : Boolean(next.indusConstAuthorityNA);
  const cDateNA = cYN === 'No' ? true : Boolean(next.indusConstDateNumberNA);
  const cAuth = cAuthNA
    ? 'N.A.'
    : canInheritFromA && !aAuthNA && cYN === 'Yes' && !next.indusConstAuthorityEditOn
      ? aAuth
      : String(next.indusConstAuthority ?? '');
  const cDate = cDateNA
    ? 'N.A.'
    : next.indusSingleApprovalRef && canInheritFromA && !aDateNA && cYN === 'Yes' && !next.indusConstDateNumberEditOn
      ? aDate
      : next.indusSeparateApprovalInputs && !next.indusSingleApprovalRef && !next.indusConstDateNumberEditOn
        ? composeIndusApprovalRef(next.indusConstRefNo, cAuth, next.indusConstApprovalDate)
        : String(next.indusConstDateNumber ?? '');

  const approvedUsageNA = Boolean(next.indusApprovedUsageNA);
  const approvedUsage = approvedUsageNA ? 'N.A.' : String(next.indusApprovedUsage ?? '');
  const usageSiteNA = Boolean(next.indusUsageAtSiteNA);
  const usageSite = usageSiteNA
    ? 'N.A.'
    : next.indusUsageSameAsApproved && !approvedUsageNA && !next.indusUsageAtSiteEditOn
      ? approvedUsage
      : String(next.indusUsageAtSite ?? '');

  const docsNA = Boolean(next.indusDocListPerusalNA);
  const selectedDocs: string[] = Array.isArray(next.indusSelectedPerusalDocs)
    ? next.indusSelectedPerusalDocs
    : [];
  const docList = docsNA
    ? 'N.A.'
    : !next.indusDocListPerusalEditOn
      ? composeIndusDocList(selectedDocs, Boolean(next.indusDocOtherChecked), next.indusDocOtherText)
      : String(next.indusDocListPerusal ?? '');

  return {
    indusLayoutPlanProvided: aYN,
    indusLayoutAuthorityNA: aAuthNA,
    indusLayoutAuthority: aAuth,
    indusLayoutDateNumberNA: aDateNA,
    indusLayoutDateNumber: aDate,

    indusBuildingPlanProvided: bYN,
    indusBuildingAuthorityNA: bAuthNA,
    indusBuildingAuthority: bAuth,
    indusBuildingDateNumberNA: bDateNA,
    indusBuildingDateNumber: bDate,

    indusConstPermissionProvided: cYN,
    indusConstAuthorityNA: cAuthNA,
    indusConstAuthority: cAuth,
    indusConstDateNumberNA: cDateNA,
    indusConstDateNumber: cDate,

    indusApprovedUsageNA: approvedUsageNA,
    indusApprovedUsage: approvedUsage,
    indusUsageAtSiteNA: usageSiteNA,
    indusUsageAtSite: usageSite,

    indusDocListPerusalNA: docsNA,
    indusDocListPerusal: docList,
  };
}

/** Edit Switch: OFF (White) locked -> ON (Green) unlocked for manual override, with optional Reset link */
function IndusEditSwitch({
  checked,
  onToggle,
  onReset,
  showReset = false,
  disabled = false,
  ariaLabel,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  onReset?: () => void;
  showReset?: boolean;
  disabled?: boolean;
  ariaLabel?: string;
}) {
  return (
    <div className="inline-flex items-center gap-2 shrink-0">
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel || (checked ? 'Edit switch ON' : 'Edit switch OFF')}
        onClick={() => onToggle(!checked)}
        disabled={disabled}
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold border transition-colors normal-case tracking-normal shrink-0 ${
          checked
            ? 'bg-[#16A34A] hover:bg-[#15803D] border-[#16A34A] text-white'
            : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-gray-50'
        } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        {checked ? <LockOpen className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
        <span>{checked ? 'ON' : 'OFF'}</span>
      </button>
      {checked && showReset && onReset && !disabled && (
        <button
          type="button"
          onClick={onReset}
          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#15803D] hover:text-[#166534] underline underline-offset-2 cursor-pointer normal-case tracking-normal"
        >
          <RotateCcw className="w-3 h-3" />
          <span>Reset</span>
        </button>
      )}
    </div>
  );
}

/**
 * Wraps BOTH the input control and padlock icon inside a single hoverable `.prefill-field-wrapper`.
 * Supports Type 1 / Type 2 hover tooltips with ~150ms delay, focus-within, and mobile touch/click toggle.
 * Pass empty `tooltip` for static template/profile/system defaults that should NOT display a tooltip.
 */
function IndusPrefillFieldWrapper({
  id,
  locked,
  editOn = false,
  tooltip = '',
  showLockIcon = true,
  isSelect = false,
  children,
}: {
  id: string;
  locked: boolean;
  editOn?: boolean;
  tooltip?: string;
  showLockIcon?: boolean;
  isSelect?: boolean;
  children: React.ReactNode;
}) {
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [tappedOpen, setTappedOpen] = useState(false);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const hasTooltip = tooltip.trim().length > 0;
  const fullTooltip =
    hasTooltip && editOn
      ? `${tooltip} (Manual override active — click Reset to re-lock)`
      : tooltip;
  const isTooltipVisible = hasTooltip && (hovered || focused || tappedOpen);
  const tooltipId = `${id}-tooltip`;

  useEffect(() => {
    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
    };
  }, []);

  const handleMouseEnter = () => {
    if (!hasTooltip) return;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => setHovered(true), 150);
  };

  const handleMouseLeave = () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    setHovered(false);
  };

  const handleTouchToggle = () => {
    if (!hasTooltip) return;
    if (locked) setTappedOpen((prev) => !prev);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Escape' && (hovered || focused || tappedOpen)) {
      if (timerRef.current) clearTimeout(timerRef.current);
      setHovered(false);
      setFocused(false);
      setTappedOpen(false);
    }
  };

  return (
    <div
      className={`prefill-field-wrapper relative w-full ${locked && hasTooltip ? 'cursor-help' : ''}`}
      onMouseEnter={handleMouseEnter}
      onMouseLeave={handleMouseLeave}
      onFocus={() => setFocused(true)}
      onBlur={() => {
        setFocused(false);
        setTappedOpen(false);
      }}
      onClick={handleTouchToggle}
      onKeyDown={handleKeyDown}
      aria-describedby={isTooltipVisible ? tooltipId : undefined}
    >
      {locked && isSelect ? (
        <div className="pointer-events-none" aria-disabled="true">
          {children}
        </div>
      ) : (
        children
      )}
      {showLockIcon && (locked || editOn) && (
        <span
          className={`pointer-events-none absolute ${
            isSelect ? 'inset-y-0 right-8 flex items-center' : 'inset-y-0 right-2.5 flex items-center'
          }`}
          aria-hidden="true"
        >
          {editOn ? (
            <LockOpen className="w-3.5 h-3.5 text-[#16A34A]" />
          ) : (
            <Lock className="w-3.5 h-3.5 text-[#6B7280]" />
          )}
        </span>
      )}
      {isTooltipVisible && (
        <div
          id={tooltipId}
          role="tooltip"
          className="pointer-events-none absolute left-0 bottom-full mb-2 max-w-[360px] w-max rounded-md bg-[#111827] px-3 py-2 text-[12px] leading-snug text-white shadow-lg z-50"
        >
          {fullTooltip}
          <span
            aria-hidden="true"
            className="absolute left-4 top-full -mt-px w-0 h-0 border-x-[6px] border-x-transparent border-t-[6px] border-t-[#111827]"
          />
        </div>
      )}
    </div>
  );
}

/** Variable-size auto-growing textarea with vertical resize for multi-line values (e.g. co-owners / S/O- suffixes) */
function IndusAutoTextarea({
  id,
  value,
  onChange,
  readOnly = false,
  disabled = false,
  placeholder = '',
  ariaLabel,
  className = '',
  minRows = 2,
}: {
  id: string;
  value: string;
  onChange: (val: string) => void;
  readOnly?: boolean;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel?: string;
  className?: string;
  minRows?: number;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const minH = minRows * 20 + 18;
    el.style.height = `${Math.max(el.scrollHeight, minH)}px`;
  }, [value, minRows]);

  return (
    <textarea
      ref={ref}
      id={id}
      rows={minRows}
      aria-label={ariaLabel}
      value={value}
      readOnly={readOnly}
      disabled={disabled}
      placeholder={placeholder}
      onChange={(e) => {
        if (readOnly || disabled) return;
        onChange(e.target.value);
      }}
      className={`w-full rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 resize-y transition-colors ${className}`.trim()}
    />
  );
}

/** Strip spaces, hyphens, and leading +91 / 0 paste prefixes from phone inputs */
function sanitizeIndusPhone(rawPhone: string): string {
  let digits = String(rawPhone ?? '').replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return digits.replace(/\D/g, '').slice(0, 10);
}

/** Export concatenation rule for 2.D (R013) into merged cell C5-C8 */
function formatIndusPersonMetExport(
  rowNA: boolean,
  name: string,
  phoneNA: boolean,
  phone: string
): string {
  if (rowNA) return 'N.A.';
  const cleanName = String(name ?? '').trim();
  if (phoneNA) return cleanName ? `${cleanName}, Mob- N.A.` : 'Mob- N.A.';
  const cleanPhone = String(phone ?? '').trim();
  if (cleanName && cleanPhone) return `${cleanName}, Mob- ${cleanPhone}`;
  if (cleanName) return cleanName;
  if (cleanPhone) return `Mob- ${cleanPhone}`;
  return '';
}

/** Split a legacy combined 2.D string ("NAME, Mob- 9876543210") into sub-fields */
function parseLegacyPersonMet(rawStr: unknown): { name: string; phone: string; phoneNA: boolean; rowNA: boolean } {
  const s = String(rawStr ?? '').trim();
  if (!s) return { name: '', phone: '', phoneNA: false, rowNA: false };
  if (/^n\/?\.?a\.?$/i.test(s)) return { name: '', phone: '', phoneNA: true, rowNA: true };
  const mobMatch = s.match(/^(.*?),?\s*mob\.?\s*[-:]?\s*(.*)$/i);
  if (mobMatch) {
    const pPart = mobMatch[2].trim();
    if (/^n\/?\.?a\.?$/i.test(pPart)) {
      return { name: mobMatch[1].trim(), phone: '', phoneNA: true, rowNA: false };
    }
    return {
      name: mobMatch[1].trim(),
      phone: sanitizeIndusPhone(pPart),
      phoneNA: false,
      rowNA: false,
    };
  }
  return { name: s, phone: '', phoneNA: false, rowNA: false };
}

/** Single-choice Dropdown with `Custom` as the last option revealing a fixed-size single-line input below */
function IndusDropdownWithCustom({
  id,
  value,
  customMode,
  customText,
  options,
  onSelectPreset,
  onSelectCustom,
  onCustomTextChange,
  locked = false,
  editOn = false,
  tooltip = '',
  showLockIcon = false,
  disabled = false,
  placeholder = '-- Select --',
  customPlaceholder = 'Enter custom value',
  hasError = false,
  errorText = '',
  ariaLabel,
}: {
  id: string;
  value: string;
  customMode: boolean;
  customText: string;
  options: readonly string[];
  onSelectPreset: (presetVal: string) => void;
  onSelectCustom: () => void;
  onCustomTextChange: (text: string) => void;
  locked?: boolean;
  editOn?: boolean;
  tooltip?: string;
  showLockIcon?: boolean;
  disabled?: boolean;
  placeholder?: string;
  customPlaceholder?: string;
  hasError?: boolean;
  errorText?: string;
  ariaLabel?: string;
}) {
  const isPreset = options.includes(value);
  const effectiveCustomMode = customMode || (!!value && !isPreset);
  const selectValue = effectiveCustomMode ? 'Custom' : isPreset ? value : '';
  const displayedCustomText = customMode ? customText : !isPreset ? value : customText;

  const stateClasses = locked
    ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
    : editOn
      ? 'bg-white border-[#16A34A] text-[#111827]'
      : 'bg-white border-[#D1D5DB] text-[#111827]';

  const errorClasses = hasError ? 'border-red-500 ring-1 ring-red-400' : '';

  const showCustomEmptyError = effectiveCustomMode && !displayedCustomText.trim() && !locked;

  return (
    <div className="w-full">
      <IndusPrefillFieldWrapper
        id={id}
        locked={locked}
        editOn={editOn}
        tooltip={tooltip}
        showLockIcon={showLockIcon}
        isSelect={true}
      >
        <select
          id={id}
          aria-label={ariaLabel}
          aria-disabled={locked || disabled ? 'true' : undefined}
          disabled={disabled}
          tabIndex={locked ? -1 : undefined}
          value={selectValue}
          onChange={(e) => {
            if (locked || disabled) return;
            const v = e.target.value;
            if (v === 'Custom') {
              onSelectCustom();
            } else {
              onSelectPreset(v);
            }
          }}
          className={`w-full rounded-md border px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors ${
            showLockIcon && (locked || editOn) ? 'pr-12' : 'pr-8'
          } ${stateClasses} ${errorClasses}`.trim()}
        >
          {!selectValue && <option value="">{placeholder}</option>}
          {options.map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
          <option value="Custom">Custom</option>
        </select>
      </IndusPrefillFieldWrapper>

      {effectiveCustomMode && (
        <div style={{ marginTop: '6px' }} className="w-full">
          <input
            type="text"
            value={displayedCustomText}
            onChange={(e) => {
              if (locked || disabled) return;
              onCustomTextChange(e.target.value);
            }}
            readOnly={locked}
            disabled={disabled}
            placeholder={customPlaceholder}
            aria-label={ariaLabel ? `${ariaLabel} (Custom)` : 'Custom value'}
            className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors ${stateClasses} ${
              showCustomEmptyError || hasError ? 'border-red-500 ring-1 ring-red-400' : ''
            }`.trim()}
          />
          {showCustomEmptyError && (
            <p className="mt-1 text-[11px] font-medium text-red-700">
              Please enter a custom value (cannot be empty).
            </p>
          )}
        </div>
      )}

      {!showCustomEmptyError && hasError && errorText && (
        <p className="mt-1 text-[11px] font-medium text-red-700">{errorText}</p>
      )}
    </div>
  );
}

export const INDUSIND_HLLAP_CONFIG: BankConfig = {
  bankId: 'INDUSIND BANK',
  subTemplateId: 'HL-LAP',
  displayName: 'IndusInd Bank — HL-LAP',
  defaultValues: {},
};

export interface IndusIndHLLAPProps {
  projectId: string;
  projectCode: string;
  initialFields: any;
  status: string;
  userRole: string;
  bucketImages?: any[];
  prefill?: any;
  onResetWizard?: () => void;
}

export default function IndusIndHLLAP({
  projectId,
  projectCode,
  initialFields,
  status,
  userRole,
  bucketImages = [],
  prefill,
  onResetWizard,
}: IndusIndHLLAPProps) {
  const router = useRouter();

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [showBucketModal, setShowBucketModal] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const isReadOnly = status === 'verified' || status === 'completed';

  // Master Fields State
  const [fields, setFields] = useState<any>(() => {
    const raw = initialFields || {};
    const p = (prefill || {}) as any;
    return {
      ...raw,
      bankName: 'INDUSIND BANK',
      organisationTemplate: 'INDUSIND BANK',
      organisationSubTemplate: 'HL-LAP',
      refNo: raw.refNo || projectCode || '',

      // C01 Document Title Banner
      indusReportTitle: raw.indusReportTitle || INDUS_REPORT_TITLE_DEFAULT,
      indusReportTitleEditOn: Boolean(raw.indusReportTitleEditOn),
      indusReportTitleCustomMode: Boolean(raw.indusReportTitleCustomMode),
      indusReportTitleCustomText: raw.indusReportTitleCustomText || '',

      // 1 General Details (C02)
      indusValuationRequestedBy: raw.indusValuationRequestedBy || INDUS_REQUESTED_BY_DEFAULT,
      indusValuationRequestedByEditOn: Boolean(raw.indusValuationRequestedByEditOn),
      indusValuationRequestedByCustomMode: Boolean(raw.indusValuationRequestedByCustomMode),
      indusValuationRequestedByCustomText: raw.indusValuationRequestedByCustomText || '',

      indusPropertyOccupiedBy: raw.indusPropertyOccupiedBy || 'Vacant',
      indusPropertyOccupiedByCustomMode: Boolean(raw.indusPropertyOccupiedByCustomMode),
      indusPropertyOccupiedByCustomText: raw.indusPropertyOccupiedByCustomText || '',

      indusPurposeOfValuation: raw.indusPurposeOfValuation || INDUS_PURPOSE_DEFAULT,
      indusPurposeOfValuationEditOn: Boolean(raw.indusPurposeOfValuationEditOn),
      indusPurposeOfValuationCustomMode: Boolean(raw.indusPurposeOfValuationCustomMode),
      indusPurposeOfValuationCustomText: raw.indusPurposeOfValuationCustomText || '',

      indusDateOfReport: toIndusISODate(raw.indusDateOfReport) || getTodayISODate(),
      indusDateOfReportEditOn: Boolean(raw.indusDateOfReportEditOn),

      indusFieldEngineerName: raw.indusFieldEngineerName || p.firstFieldAgentName || '',
      indusFieldEngineerNameCustomMode: Boolean(raw.indusFieldEngineerNameCustomMode),
      indusFieldEngineerNameCustomText: raw.indusFieldEngineerNameCustomText || '',

      indusVisitDateSameAsReport: Boolean(raw.indusVisitDateSameAsReport),
      indusDateOfVisit: toIndusISODate(raw.indusDateOfVisit),
      indusDateOfVisitEditOn: Boolean(raw.indusDateOfVisitEditOn),

      indusVettedByName: raw.indusVettedByName || INDUS_SIGNING_VALUER_DEFAULT,
      indusVettedByNameEditOn: Boolean(raw.indusVettedByNameEditOn),
      indusVettedByNameCustomMode: Boolean(raw.indusVettedByNameCustomMode),
      indusVettedByNameCustomText: raw.indusVettedByNameCustomText || '',

      // 2 Customer Details (C03)
      ...(() => {
        const legacyD = parseLegacyPersonMet(raw.indusPersonMetAtSite);
        const rowNA = raw.indusPersonMetNA !== undefined ? Boolean(raw.indusPersonMetNA) : legacyD.rowNA;
        const phoneNA = rowNA || (raw.indusPersonMetPhoneNA !== undefined ? Boolean(raw.indusPersonMetPhoneNA) : legacyD.phoneNA);
        const metName = raw.indusPersonMetName !== undefined ? String(raw.indusPersonMetName) : legacyD.name;
        const metPhone = raw.indusPersonMetPhone !== undefined ? sanitizeIndusPhone(raw.indusPersonMetPhone) : legacyD.phone;
        const appNoNA = Boolean(raw.indusApplicationNumberNA);
        return {
          indusCustomerName: raw.indusCustomerName || p.applicantName || p.contactName || '',
          indusApplicationNumberNA: appNoNA,
          indusApplicationNumber: appNoNA ? 'N.A.' : raw.indusApplicationNumber || '',
          indusOwnerSameAsCustomer: Boolean(raw.indusOwnerSameAsCustomer),
          indusPropertyOwnerNameEditOn: Boolean(raw.indusPropertyOwnerNameEditOn),
          indusPropertyOwnerName: raw.indusPropertyOwnerName || p.ownerName || '',
          indusPersonMetNA: rowNA,
          indusPersonMetSameAsCustomer: Boolean(raw.indusPersonMetSameAsCustomer),
          indusPersonMetNameEditOn: Boolean(raw.indusPersonMetNameEditOn),
          indusPersonMetName: metName,
          indusPersonMetPhoneNA: phoneNA,
          indusPersonMetPhone: metPhone,
          indusPersonMetAtSite: formatIndusPersonMetExport(rowNA, metName, phoneNA, metPhone),
        };
      })(),

      // 3 Property Details (C04)
      ...(() => {
        const rawSite = String(raw.indusPropertyAddressSite || p.propertyAddress || '');
        const initialBase =
          raw.indusPropertyAddressSiteBase !== undefined
            ? String(raw.indusPropertyAddressSiteBase)
            : stripTrailingMobSuffix(rawSite);
        const sitePhoneNA = Boolean(raw.indusSitePhoneNA);
        const sitePhoneFrom2D = Boolean(raw.indusSitePhoneFrom2D);
        const sitePhone = sitePhoneNA ? '' : sanitizeIndusPhone(raw.indusSitePhone || '');
        const legalNA = Boolean(raw.indusPropertyAddressLegalNA);
        const legalVal = legalNA ? 'N.A.' : String(raw.indusPropertyAddressLegal || '');
        const landmarkNA = Boolean(raw.indusNearbyLandmarkNA);
        return {
          indusSiteAddrUseHelper: Boolean(raw.indusSiteAddrUseHelper),
          indusSiteAddrEditOn: Boolean(raw.indusSiteAddrEditOn),
          indusAddrKhataNo: raw.indusAddrKhataNo || '',
          indusAddrPlotNo: raw.indusAddrPlotNo || '',
          indusAddrScheme: raw.indusAddrScheme || '',
          indusAddrHouseNo: raw.indusAddrHouseNo || '',
          indusAddrMouza: raw.indusAddrMouza || '',
          indusAddrTahasil: raw.indusAddrTahasil || '',
          indusAddrPS: raw.indusAddrPS || '',
          indusAddrDist: raw.indusAddrDist || '',
          indusAddrState: raw.indusAddrState || 'Odisha',
          indusAddrStateCustomMode: Boolean(raw.indusAddrStateCustomMode),
          indusAddrStateCustomText: raw.indusAddrStateCustomText || '',
          indusAddrPin: String(raw.indusAddrPin || '').replace(/\D/g, '').slice(0, 6),

          indusSitePhoneFrom2D: sitePhoneFrom2D,
          indusSitePhoneEditOn: Boolean(raw.indusSitePhoneEditOn),
          indusSitePhoneNA: sitePhoneNA,
          indusSitePhone: sitePhone,

          indusPropertyAddressSiteBase: initialBase,
          indusPropertyAddressSite: formatIndusSiteAddressExport(
            initialBase,
            sitePhoneFrom2D,
            sitePhoneNA,
            sitePhone
          ),

          indusPropertyAddressLegalNA: legalNA,
          indusLegalAddrSameAsSite: Boolean(raw.indusLegalAddrSameAsSite),
          indusPropertyAddressLegalEditOn: Boolean(raw.indusPropertyAddressLegalEditOn),
          indusPropertyAddressLegal: legalVal,

          indusNearbyLandmarkNA: landmarkNA,
          indusNearbyLandmark: landmarkNA ? 'N.A.' : raw.indusNearbyLandmark || p.nearestLandmark || '',
        };
      })(),

      // 4 Document Details (C05 & C06)
      ...(() => {
        const selectedDocs: string[] = Array.isArray(raw.indusSelectedPerusalDocs)
          ? raw.indusSelectedPerusalDocs
          : [];
        const docListRaw = String(raw.indusDocListPerusal || '');
        const hasLegacyDocText = selectedDocs.length === 0 && docListRaw.trim().length > 0 && !/^n\/?\.?a\.?$/i.test(docListRaw.trim());
        const base4 = {
          indusSingleApprovalRef:
            raw.indusSingleApprovalRef !== undefined ? Boolean(raw.indusSingleApprovalRef) : true,
          indusSeparateApprovalInputs: Boolean(raw.indusSeparateApprovalInputs),

          indusLayoutPlanProvided: normalizeIndusYesNo(raw.indusLayoutPlanProvided),
          indusLayoutAuthority: raw.indusLayoutAuthority || INDUS_AUTHORITY_DEFAULT,
          indusLayoutAuthorityNA: Boolean(raw.indusLayoutAuthorityNA),
          indusLayoutAuthorityEditOn: Boolean(raw.indusLayoutAuthorityEditOn),
          indusLayoutAuthorityCustomMode: Boolean(raw.indusLayoutAuthorityCustomMode),
          indusLayoutAuthorityCustomText: raw.indusLayoutAuthorityCustomText || '',
          indusLayoutDateNumber: raw.indusLayoutDateNumber || '',
          indusLayoutDateNumberNA: Boolean(raw.indusLayoutDateNumberNA),
          indusLayoutDateNumberEditOn: Boolean(raw.indusLayoutDateNumberEditOn),
          indusLayoutRefNo: raw.indusLayoutRefNo || '',
          indusLayoutApprovalDate: toIndusISODate(raw.indusLayoutApprovalDate),

          indusBuildingPlanProvided: normalizeIndusYesNo(raw.indusBuildingPlanProvided),
          indusBuildingAuthority: raw.indusBuildingAuthority || '',
          indusBuildingAuthorityNA: Boolean(raw.indusBuildingAuthorityNA),
          indusBuildingAuthorityEditOn: Boolean(raw.indusBuildingAuthorityEditOn),
          indusBuildingAuthorityCustomMode: Boolean(raw.indusBuildingAuthorityCustomMode),
          indusBuildingAuthorityCustomText: raw.indusBuildingAuthorityCustomText || '',
          indusBuildingDateNumber: raw.indusBuildingDateNumber || '',
          indusBuildingDateNumberNA: Boolean(raw.indusBuildingDateNumberNA),
          indusBuildingDateNumberEditOn: Boolean(raw.indusBuildingDateNumberEditOn),
          indusBuildingRefNo: raw.indusBuildingRefNo || '',
          indusBuildingApprovalDate: toIndusISODate(raw.indusBuildingApprovalDate),

          indusConstPermissionProvided: normalizeIndusYesNo(raw.indusConstPermissionProvided),
          indusConstAuthority: raw.indusConstAuthority || '',
          indusConstAuthorityNA: Boolean(raw.indusConstAuthorityNA),
          indusConstAuthorityEditOn: Boolean(raw.indusConstAuthorityEditOn),
          indusConstAuthorityCustomMode: Boolean(raw.indusConstAuthorityCustomMode),
          indusConstAuthorityCustomText: raw.indusConstAuthorityCustomText || '',
          indusConstDateNumber: raw.indusConstDateNumber || '',
          indusConstDateNumberNA: Boolean(raw.indusConstDateNumberNA),
          indusConstDateNumberEditOn: Boolean(raw.indusConstDateNumberEditOn),
          indusConstRefNo: raw.indusConstRefNo || '',
          indusConstApprovalDate: toIndusISODate(raw.indusConstApprovalDate),

          indusApprovedUsage: normalizeIndusUsagePreset(raw.indusApprovedUsage),
          indusApprovedUsageNA: Boolean(raw.indusApprovedUsageNA),
          indusApprovedUsageCustomMode: Boolean(raw.indusApprovedUsageCustomMode),
          indusApprovedUsageCustomText: raw.indusApprovedUsageCustomText || '',

          indusUsageSameAsApproved: Boolean(raw.indusUsageSameAsApproved),
          indusUsageAtSite: normalizeIndusUsagePreset(raw.indusUsageAtSite),
          indusUsageAtSiteNA: Boolean(raw.indusUsageAtSiteNA),
          indusUsageAtSiteEditOn: Boolean(raw.indusUsageAtSiteEditOn),
          indusUsageAtSiteCustomMode: Boolean(raw.indusUsageAtSiteCustomMode),
          indusUsageAtSiteCustomText: raw.indusUsageAtSiteCustomText || '',

          indusSelectedPerusalDocs: selectedDocs,
          indusDocOtherChecked: Boolean(raw.indusDocOtherChecked),
          indusDocOtherText: raw.indusDocOtherText || '',
          indusDocListPerusalNA: Boolean(raw.indusDocListPerusalNA),
          indusDocListPerusalEditOn:
            raw.indusDocListPerusalEditOn !== undefined
              ? Boolean(raw.indusDocListPerusalEditOn)
              : hasLegacyDocText,
          indusDocListPerusal: docListRaw,
        };
        return {
          ...base4,
          ...computeSyncedSection4State(base4),
        };
      })(),

      // 5 Physical
      indusBoundaryEastDoc: raw.indusBoundaryEastDoc || prefill?.boundaryEast || '',
      indusBoundaryEastSite: raw.indusBoundaryEastSite || prefill?.boundaryEast || '',
      indusBoundaryWestDoc: raw.indusBoundaryWestDoc || prefill?.boundaryWest || '',
      indusBoundaryWestSite: raw.indusBoundaryWestSite || prefill?.boundaryWest || '',
      indusBoundaryNorthDoc: raw.indusBoundaryNorthDoc || prefill?.boundaryNorth || '',
      indusBoundaryNorthSite: raw.indusBoundaryNorthSite || prefill?.boundaryNorth || '',
      indusBoundarySouthDoc: raw.indusBoundarySouthDoc || prefill?.boundarySouth || '',
      indusBoundarySouthSite: raw.indusBoundarySouthSite || prefill?.boundarySouth || '',
      indusBoundariesMatching: raw.indusBoundariesMatching || 'Yes',
      indusBoundariesRemarks: raw.indusBoundariesRemarks || '',
      indusPlotDetailsDoc: raw.indusPlotDetailsDoc || '',
      indusPlotDemarcated: raw.indusPlotDemarcated || 'Yes',
      indusApprovedLandUse: raw.indusApprovedLandUse || '',
      indusSurroundingInfrastructure: raw.indusSurroundingInfrastructure || '',
      indusNatureOfLocality: raw.indusNatureOfLocality || '',
      indusClassOfLocality: raw.indusClassOfLocality || '',
      indusPropertyLocationLimit: raw.indusPropertyLocationLimit || '',
      indusDistanceFromOffice: raw.indusDistanceFromOffice || '',
      indusElectricityConnection: raw.indusElectricityConnection || '',
      indusTypeOfProperty: raw.indusTypeOfProperty || '',

      indusFloorDescriptionItems: raw.indusFloorDescriptionItems || [
        { floor: 'Ground Floor', rooms: '', kitchens: '', bathrooms: '', halls: '', usage: 'Residential' },
      ],

      indusTypeOfStructure: raw.indusTypeOfStructure || '',
      indusInteriorsFinishing: raw.indusInteriorsFinishing || '',
      indusExteriorsFinishing: raw.indusExteriorsFinishing || '',
      indusMaintenanceLevel: raw.indusMaintenanceLevel || '',
      indusAgeOfProperty: raw.indusAgeOfProperty || '',
      indusResidualAge: raw.indusResidualAge || '',
      indusAmenities: raw.indusAmenities || '',

      // 6 Occupancy
      indusOccupancyStatus: raw.indusOccupancyStatus || '',
      indusOccupiedBy: raw.indusOccupiedBy || '',
      indusRelationshipOccupant: raw.indusRelationshipOccupant || '',
      indusOccupantSince: raw.indusOccupantSince || '',
      indusCompletionStatus: raw.indusCompletionStatus || '',
      indusRentalValue: raw.indusRentalValue || '',

      // 7 Specific comments
      indusSpecificComments: raw.indusSpecificComments || '',

      // 8 Valuation
      indusValuationMode: raw.indusValuationMode || 'land_building', // 'land_building' | 'flat'

      // 8.a Land & Building
      indusValuationLandAreaApp: raw.indusValuationLandAreaApp ?? (prefill?.property?.plotArea ? String(prefill.property.plotArea) : ''),
      indusValuationLandAreaAct: raw.indusValuationLandAreaAct ?? (prefill?.property?.plotArea ? String(prefill.property.plotArea) : ''),
      indusPrevailingLandRange: raw.indusPrevailingLandRange || '',
      indusLandRateAdopted: raw.indusLandRateAdopted ?? (prefill?.property?.marketRate ? String(prefill.property.marketRate) : '0'),
      indusLandRateUnit: raw.indusLandRateUnit || 'Per sq.ft',

      indusBldgValueRows: raw.indusBldgValueRows || [
        { desc: 'Basement Floor', appArea: '0.00', actArea: '0.00', rate: '0', total: '0' },
        { desc: 'Ground Floor', appArea: '0.00', actArea: '0.00', rate: '0', total: '0' },
        { desc: 'First Floor', appArea: '0.00', actArea: '0.00', rate: '0', total: '0' },
        { desc: 'Second Floor', appArea: '0.00', actArea: '0.00', rate: '0', total: '0' },
      ],
      indusDepreciationPct: raw.indusDepreciationPct ?? '0',
      indusDepreciationPctText: raw.indusDepreciationPctText || '',

      // 8.b Flat / Shop
      indusFlatApp_UDS: raw.indusFlatApp_UDS || '',
      indusFlatAct_UDS: raw.indusFlatAct_UDS || '',
      indusFlatApp_BUA: raw.indusFlatApp_BUA || '',
      indusFlatAct_BUA: raw.indusFlatAct_BUA || '',
      indusFlatApp_Terrace: raw.indusFlatApp_Terrace || '',
      indusFlatAct_Terrace: raw.indusFlatAct_Terrace || '',
      indusFlatApp_SBUA: raw.indusFlatApp_SBUA || '',
      indusFlatAct_SBUA: raw.indusFlatAct_SBUA || 'NA',
      indusFlatPrevailingRate: raw.indusFlatPrevailingRate || 'NA',
      indusFlatFMV: raw.indusFlatFMV || 'NA',
      indusTerraceFMV: raw.indusTerraceFMV || 'NA',
      indusPropertyFMVFlat: raw.indusPropertyFMVFlat || '',

      // 8.c Remarks
      indusValuationRemarks: raw.indusValuationRemarks || 'NA',

      // 9 Deviation
      indusDeviationRows: raw.indusDeviationRows || [
        { detail: 'Total Plot area (Sq.ft.)', app: '0.00 Sq.ft.', site: '0.00 Sq.ft.', dev: '0.00 Sq.ft.', pct: 'NA' },
        { detail: 'No. of Floors', app: '0', site: '0', dev: '-', pct: 'NA' },
        { detail: 'No. Of Units', app: '0', site: '0', dev: '-', pct: 'NA' },
        { detail: 'Total Built-up area (Sq.ft.)', app: '0.00 Sq.ft.', site: '0.00 Sq.ft.', dev: '0.00 Sq.ft.', pct: 'NA' },
        { detail: 'Basement', app: '0.00 Sq.ft.', site: '0.00 Sq.ft.', dev: '0.00 Sq.ft.', pct: 'NA' },
        { detail: 'Ground Floor', app: '0.00 Sq.ft.', site: '0.00 Sq.ft.', dev: '0.00 Sq.ft.', pct: 'NA' },
        { detail: 'First Floor', app: '0.00 Sq.ft.', site: '0.00 Sq.ft.', dev: '0.00 Sq.ft.', pct: 'NA' },
        { detail: 'Second Floor', app: '0.00 Sq.ft.', site: '0.00 Sq.ft.', dev: '0.00 Sq.ft.', pct: 'NA' },
        { detail: 'FSI', app: 'N.A.', site: '', dev: 'N.A.', pct: 'N.A.' },
        { detail: 'Plot Coverage', app: 'N.A.', site: '', dev: 'N.A.', pct: 'N.A.' },
      ],
      indusSetbackPlanNote: raw.indusSetbackPlanNote || '',

      // 10 Remarks & Declaration
      indusSynthesizedRemarks: raw.indusSynthesizedRemarks || '',
      indusValuationPlace: raw.indusValuationPlace || 'Bhubaneswar',

      // Attachments
      documentImages: raw.documentImages || [],
      documentImageNames: raw.documentImageNames || [],
      locationMapImages: raw.locationMapImages || [],
      mouzaMapImages: raw.mouzaMapImages || [],
      sketchMapImages: raw.sketchMapImages || [],
      cadastralMapImages: raw.cadastralMapImages || [],
      bdaMapImages: raw.bdaMapImages || [],
      propertyImages: raw.propertyImages || [],
      propertyImageNames: raw.propertyImageNames || [],
    };
  });

  const updateField = (key: string, val: any) => {
    setFields((prev: any) => ({ ...prev, [key]: val }));
  };

  // Update 1.D report date and synchronously mirror to 1.E visit date when "Same as Report Date (1.D)" is checked & locked
  const handleReportDateChange = (nextDate: string) => {
    setFields((prev: any) => ({
      ...prev,
      indusDateOfReport: nextDate,
      indusDateOfVisit:
        prev.indusVisitDateSameAsReport && !prev.indusDateOfVisitEditOn
          ? toIndusISODate(nextDate)
          : prev.indusDateOfVisit,
    }));
  };

  // Dynamic Field Engineer options from assigned project employees (zero hardcoded mock names)
  const fieldEngineerOptions = useMemo(() => {
    const p = (prefill || {}) as any;
    const names = new Set<string>();
    if (Array.isArray(p.fieldEmployees)) {
      for (const emp of p.fieldEmployees) {
        if (emp?.name && String(emp.name).trim()) names.add(String(emp.name).trim());
      }
    }
    if (p.firstFieldAgentName && String(p.firstFieldAgentName).trim()) {
      names.add(String(p.firstFieldAgentName).trim());
    }
    return Array.from(names);
  }, [prefill]);

  // Update 2.A customer name and synchronously mirror to locked 2.C / 2.D targets
  const handleCustomerNameChange = (nextName: string) => {
    setFields((prev: any) => {
      const nextOwner =
        prev.indusOwnerSameAsCustomer && !prev.indusPropertyOwnerNameEditOn
          ? nextName
          : prev.indusPropertyOwnerName;
      const nextMetName =
        !prev.indusPersonMetNA &&
        prev.indusPersonMetSameAsCustomer &&
        !prev.indusPersonMetNameEditOn
          ? nextName
          : prev.indusPersonMetName;
      return {
        ...prev,
        indusCustomerName: nextName,
        indusPropertyOwnerName: nextOwner,
        indusPersonMetName: nextMetName,
        indusPersonMetAtSite: formatIndusPersonMetExport(
          Boolean(prev.indusPersonMetNA),
          nextMetName,
          Boolean(prev.indusPersonMetPhoneNA),
          prev.indusPersonMetPhone
        ),
      };
    });
  };

  // Helper to update Section 4 (C05 & C06) cleanly with single-pass sync
  const updateSection4 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      return {
        ...merged,
        ...computeSyncedSection4State(merged),
      };
    });
  };

  // Section 4 Validation Rules (C05 & C06)
  const { section4Errors, section4Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const reportISO = toIndusISODate(fields.indusDateOfReport);

    const rows = [
      {
        id: 'A',
        label: 'Layout Plan Provided',
        yn: fields.indusLayoutPlanProvided,
        auth: fields.indusLayoutAuthority,
        authNA: Boolean(fields.indusLayoutAuthorityNA),
        authCustom: Boolean(fields.indusLayoutAuthorityCustomMode),
        dateVal: fields.indusLayoutDateNumber,
        dateNA: Boolean(fields.indusLayoutDateNumberNA),
        helperDate: fields.indusLayoutApprovalDate,
      },
      {
        id: 'B',
        label: 'Building Plan Provided',
        yn: fields.indusBuildingPlanProvided,
        auth: fields.indusBuildingAuthority,
        authNA: Boolean(fields.indusBuildingAuthorityNA),
        authCustom: Boolean(fields.indusBuildingAuthorityCustomMode),
        dateVal: fields.indusBuildingDateNumber,
        dateNA: Boolean(fields.indusBuildingDateNumberNA),
        helperDate: fields.indusBuildingApprovalDate,
      },
      {
        id: 'C',
        label: 'Construction permission',
        yn: fields.indusConstPermissionProvided,
        auth: fields.indusConstAuthority,
        authNA: Boolean(fields.indusConstAuthorityNA),
        authCustom: Boolean(fields.indusConstAuthorityCustomMode),
        dateVal: fields.indusConstDateNumber,
        dateNA: Boolean(fields.indusConstDateNumberNA),
        helperDate: fields.indusConstApprovalDate,
      },
    ];

    for (const r of rows) {
      if (r.yn !== 'Yes' && r.yn !== 'No') {
        errs[`row${r.id}_yn`] = `Select Yes or No for 4.${r.id} (${r.label}).`;
      } else if (r.yn === 'Yes') {
        if (!r.authNA && !String(r.auth || '').trim()) {
          errs[`row${r.id}_auth`] = r.authCustom
            ? `Enter custom authority for 4.${r.id}.`
            : `Approving Authority is required for 4.${r.id} (or mark N.A.).`;
        }
        if (!r.dateNA && !String(r.dateVal || '').trim()) {
          errs[`row${r.id}_date`] = `Approval date & Number is required for 4.${r.id} (or mark N.A.).`;
        }
        if (fields.indusSeparateApprovalInputs && !r.dateNA) {
          const hd = toIndusISODate(r.helperDate);
          if (hd && reportISO && hd > reportISO) {
            errs[`row${r.id}_hdate`] = `Approval date for 4.${r.id} cannot be later than Report Date (1.D).`;
          }
        }
      }
    }

    if (!fields.indusApprovedUsageNA) {
      if (!String(fields.indusApprovedUsage || '').trim()) {
        errs.indusApprovedUsage = fields.indusApprovedUsageCustomMode
          ? 'Enter custom approved usage (4.D).'
          : 'Select approved usage (4.D) or mark N.A.';
      }
    }
    if (!fields.indusUsageAtSiteNA) {
      if (!String(fields.indusUsageAtSite || '').trim()) {
        errs.indusUsageAtSite = fields.indusUsageAtSiteCustomMode
          ? 'Enter custom usage at site (4.E).'
          : 'Select usage at site (4.E) or mark N.A.';
      }
    }
    if (
      !fields.indusApprovedUsageNA &&
      !fields.indusUsageAtSiteNA &&
      String(fields.indusApprovedUsage || '').trim() &&
      String(fields.indusUsageAtSite || '').trim() &&
      String(fields.indusApprovedUsage).trim().toLowerCase() !==
        String(fields.indusUsageAtSite).trim().toLowerCase()
    ) {
      warns.usageDeviation = 'Usage deviation detected — document in Remarks';
    }

    if (!fields.indusDocListPerusalNA) {
      if (fields.indusDocOtherChecked && !String(fields.indusDocOtherText || '').trim()) {
        errs.indusDocOtherText = 'Enter the custom "Other" document name.';
      }
      const selectedCount = Array.isArray(fields.indusSelectedPerusalDocs)
        ? fields.indusSelectedPerusalDocs.length
        : 0;
      const hasOverride =
        Boolean(fields.indusDocListPerusalEditOn) &&
        String(fields.indusDocListPerusal || '').trim().length > 0;
      if (!hasOverride && selectedCount === 0 && !(fields.indusDocOtherChecked && String(fields.indusDocOtherText || '').trim())) {
        errs.indusDocListPerusal = 'Select at least one document produced (4.F) or mark N.A.';
      }
    }

    return { section4Errors: errs, section4Warnings: warns };
  }, [
    fields.indusDateOfReport,
    fields.indusSeparateApprovalInputs,
    fields.indusLayoutPlanProvided,
    fields.indusLayoutAuthority,
    fields.indusLayoutAuthorityNA,
    fields.indusLayoutAuthorityCustomMode,
    fields.indusLayoutDateNumber,
    fields.indusLayoutDateNumberNA,
    fields.indusLayoutApprovalDate,
    fields.indusBuildingPlanProvided,
    fields.indusBuildingAuthority,
    fields.indusBuildingAuthorityNA,
    fields.indusBuildingAuthorityCustomMode,
    fields.indusBuildingDateNumber,
    fields.indusBuildingDateNumberNA,
    fields.indusBuildingApprovalDate,
    fields.indusConstPermissionProvided,
    fields.indusConstAuthority,
    fields.indusConstAuthorityNA,
    fields.indusConstAuthorityCustomMode,
    fields.indusConstDateNumber,
    fields.indusConstDateNumberNA,
    fields.indusConstApprovalDate,
    fields.indusApprovedUsage,
    fields.indusApprovedUsageNA,
    fields.indusApprovedUsageCustomMode,
    fields.indusUsageAtSite,
    fields.indusUsageAtSiteNA,
    fields.indusUsageAtSiteCustomMode,
    fields.indusDocListPerusalNA,
    fields.indusDocListPerusalEditOn,
    fields.indusDocListPerusal,
    fields.indusSelectedPerusalDocs,
    fields.indusDocOtherChecked,
    fields.indusDocOtherText,
  ]);

  // Helper to update Section 3 fields and keep 3.A base, 3.A export, and locked 3.B in sync
  const updateSection3 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      return {
        ...merged,
        ...computeSyncedSection3State(merged),
      };
    });
  };

  // Sync 2.D Phone -> 3.A Customer Phone sub-field when "Include Customer Phone from 2.D" is checked & locked
  const syncPhoneFrom2DTo3A = (prev: any, next2DPhone: string, next2DPhoneNA: boolean) => {
    if (!prev.indusSitePhoneFrom2D || prev.indusSitePhoneEditOn || prev.indusSitePhoneNA) {
      return {};
    }
    const nextSitePhone = next2DPhoneNA ? '' : sanitizeIndusPhone(next2DPhone || '');
    const merged = { ...prev, indusSitePhone: nextSitePhone };
    return {
      indusSitePhone: nextSitePhone,
      ...computeSyncedSection3State(merged),
    };
  };

  // Section 3 Validation Rules (C04)
  const { section3Errors, section3Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};

    const siteBase = String(fields.indusPropertyAddressSiteBase ?? '').trim();
    if (!siteBase) {
      errs.indusPropertyAddressSite = 'Site address (3.A) is required.';
    } else if (siteBase.length < 10) {
      errs.indusPropertyAddressSite = 'Enter at least 10 characters for the site address.';
    } else if (!/\b[1-9]\d{5}\b/.test(siteBase)) {
      warns.indusPropertyAddressSite =
        'No 6-digit Pin-code detected in address text (recommended for postal address).';
    }

    if (fields.indusSiteAddrUseHelper) {
      const pin = String(fields.indusAddrPin ?? '').trim();
      if (pin && !/^[1-9]\d{5}$/.test(pin)) {
        errs.indusAddrPin = 'Pin-code must be 6 digits and cannot start with 0.';
      }
      if (fields.indusAddrStateCustomMode && !String(fields.indusAddrState || '').trim()) {
        errs.indusAddrState = 'Enter custom state name.';
      }
    }

    if (!fields.indusSitePhoneNA) {
      const sPhone = sanitizeIndusPhone(fields.indusSitePhone || '');
      if (fields.indusSitePhoneFrom2D && !sPhone) {
        warns.indusSitePhone = 'No phone number available in 2.D (enter one or mark N.A.).';
      } else if (sPhone) {
        if (!/^\d{10}$/.test(sPhone)) {
          errs.indusSitePhone = 'Enter a valid 10-digit phone number.';
        } else if (!/^[6-9]\d{9}$/.test(sPhone)) {
          warns.indusSitePhone =
            'Number does not start with 6–9 (verify if this is an intentional landline number).';
        }
      }
    }

    if (!fields.indusPropertyAddressLegalNA) {
      const legal = String(fields.indusPropertyAddressLegal ?? '').trim();
      if (!legal) {
        errs.indusPropertyAddressLegal =
          'Legal document address (3.B) is required (or mark N.A.).';
      }
    }

    if (!fields.indusNearbyLandmarkNA) {
      const lm = String(fields.indusNearbyLandmark ?? '').trim();
      if (!lm) {
        errs.indusNearbyLandmark = 'Nearby landmark (3.C) is required (or mark N.A.).';
      }
    }

    return { section3Errors: errs, section3Warnings: warns };
  }, [
    fields.indusPropertyAddressSiteBase,
    fields.indusSiteAddrUseHelper,
    fields.indusAddrPin,
    fields.indusAddrStateCustomMode,
    fields.indusAddrState,
    fields.indusSitePhoneNA,
    fields.indusSitePhoneFrom2D,
    fields.indusSitePhone,
    fields.indusPropertyAddressLegalNA,
    fields.indusPropertyAddressLegal,
    fields.indusNearbyLandmarkNA,
    fields.indusNearbyLandmark,
  ]);

  // Section 2 Validation Rules (C03)
  const { section2Errors, section2Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};

    // 2.A Name of Customer/Applicant
    const cust = String(fields.indusCustomerName ?? '').trim();
    if (!cust) {
      errs.indusCustomerName = 'Name of Customer/Applicant is required.';
    } else if (cust.length < 2) {
      errs.indusCustomerName = 'Enter at least 2 characters.';
    } else if (!/^[A-Za-z\s.\-'/&]+$/.test(cust)) {
      errs.indusCustomerName =
        'Use letters, spaces, dots, hyphens, apostrophes, /, or & only.';
    }

    // 2.B Application Number (of file)
    if (!fields.indusApplicationNumberNA) {
      const appNo = String(fields.indusApplicationNumber ?? '').trim();
      if (!appNo) {
        errs.indusApplicationNumber = 'Application Number is required (or mark N.A.).';
      } else if (!/^[A-Za-z0-9/-]+$/.test(appNo)) {
        errs.indusApplicationNumber =
          'Use alphanumeric characters, /, or - without spaces (e.g. A50600696).';
      }
    }

    // 2.C Property Owner Name (as reported)
    const owner = String(fields.indusPropertyOwnerName ?? '').trim();
    if (!owner) {
      errs.indusPropertyOwnerName = 'Property Owner Name is required.';
    } else if (!/^[A-Za-z0-9\s,.\-'/&()]+$/.test(owner)) {
      errs.indusPropertyOwnerName =
        'Allowed characters: letters, numbers, spaces, and , . - / & ( ).';
    }

    // 2.D Name of the person met (With phone no)
    if (!fields.indusPersonMetNA) {
      const metName = String(fields.indusPersonMetName ?? '').trim();
      if (!metName) {
        errs.indusPersonMetName = 'Person met name is required (or mark N.A.).';
      } else if (metName.length < 2) {
        errs.indusPersonMetName = 'Enter at least 2 characters.';
      }
      if (!fields.indusPersonMetPhoneNA) {
        const phone = sanitizeIndusPhone(fields.indusPersonMetPhone || '');
        if (!phone) {
          errs.indusPersonMetPhone = '10-digit phone number is required (or mark Phone N.A.).';
        } else if (!/^\d{10}$/.test(phone)) {
          errs.indusPersonMetPhone = 'Enter a valid 10-digit phone number.';
        } else if (!/^[6-9]\d{9}$/.test(phone)) {
          warns.indusPersonMetPhone =
            'Number does not start with 6–9 (verify if this is an intentional landline number).';
        }
      }
    }

    return { section2Errors: errs, section2Warnings: warns };
  }, [
    fields.indusCustomerName,
    fields.indusApplicationNumberNA,
    fields.indusApplicationNumber,
    fields.indusPropertyOwnerName,
    fields.indusPersonMetNA,
    fields.indusPersonMetName,
    fields.indusPersonMetPhoneNA,
    fields.indusPersonMetPhone,
  ]);

  // Section 1 Validation Rules
  const section1Errors = useMemo(() => {
    const errs: Record<string, string> = {};
    const reportISO = toIndusISODate(fields.indusDateOfReport);
    const visitISO = toIndusISODate(fields.indusDateOfVisit);

    if (!String(fields.indusReportTitle || '').trim()) {
      errs.indusReportTitle = fields.indusReportTitleCustomMode
        ? 'Enter custom report title.'
        : 'Report title is required.';
    }
    if (!String(fields.indusValuationRequestedBy || '').trim()) {
      errs.indusValuationRequestedBy = fields.indusValuationRequestedByCustomMode
        ? 'Enter custom requesting bank/branch.'
        : 'Valuation request given by is required.';
    }
    if (!String(fields.indusPropertyOccupiedBy || '').trim()) {
      errs.indusPropertyOccupiedBy = fields.indusPropertyOccupiedByCustomMode
        ? 'Enter custom occupancy type.'
        : 'Occupancy status is required.';
    }
    if (!String(fields.indusPurposeOfValuation || '').trim()) {
      errs.indusPurposeOfValuation = fields.indusPurposeOfValuationCustomMode
        ? 'Enter custom purpose of valuation.'
        : 'Purpose of valuation is required.';
    }
    if (!reportISO) {
      errs.indusDateOfReport = 'Date of Valuation report is required.';
    }
    if (!String(fields.indusFieldEngineerName || '').trim()) {
      errs.indusFieldEngineerName = fields.indusFieldEngineerNameCustomMode
        ? 'Enter custom field engineer name.'
        : 'Field engineer name is required.';
    }
    if (!visitISO) {
      errs.indusDateOfVisit = 'Date of visit is required.';
    } else if (reportISO && visitISO > reportISO) {
      errs.indusDateOfVisit =
        'Date of Visit (1.E) cannot be later than Date of Valuation report (1.D).';
    }
    if (!String(fields.indusVettedByName || '').trim()) {
      errs.indusVettedByName = fields.indusVettedByNameCustomMode
        ? 'Enter custom signing valuer name.'
        : 'Signing valuer name is required.';
    }
    return errs;
  }, [
    fields.indusReportTitle,
    fields.indusReportTitleCustomMode,
    fields.indusValuationRequestedBy,
    fields.indusValuationRequestedByCustomMode,
    fields.indusPropertyOccupiedBy,
    fields.indusPropertyOccupiedByCustomMode,
    fields.indusPurposeOfValuation,
    fields.indusPurposeOfValuationCustomMode,
    fields.indusDateOfReport,
    fields.indusFieldEngineerName,
    fields.indusFieldEngineerNameCustomMode,
    fields.indusDateOfVisit,
    fields.indusVettedByName,
    fields.indusVettedByNameCustomMode,
  ]);

  // ─────────────────────────────────────────────────────────────
  // Auto Calculations for Land & Building Valuation
  // ─────────────────────────────────────────────────────────────
  const isNAVal = (v: any) => /^n\/?a$/i.test(String(v ?? '').trim());
  const isLandNA = isNAVal(fields.indusValuationLandAreaAct) || isNAVal(fields.indusLandRateAdopted);

  const calculatedLandValue = useMemo(() => {
    if (isLandNA) return 0;
    const area = parseSafeFloat(fields.indusValuationLandAreaAct) || 0;
    const rate = parseSafeFloat(fields.indusLandRateAdopted) || 0;
    return Math.round(area * rate);
  }, [fields.indusValuationLandAreaAct, fields.indusLandRateAdopted, isLandNA]);

  const { totalAppBUA, totalActBUA, totalConstCost, netConstValue, totalFMV, isBldgNA } = useMemo(() => {
    let appSum = 0;
    let actSum = 0;
    let constCost = 0;
    let anyActive = false;

    const bldgRows = Array.isArray(fields.indusBldgValueRows) ? fields.indusBldgValueRows : [];
    for (const r of bldgRows) {
      const rowNA = isNAVal(r.actArea) || isNAVal(r.rate);
      const appA = isNAVal(r.appArea) ? 0 : parseSafeFloat(r.appArea) || 0;
      const actA = rowNA ? 0 : parseSafeFloat(r.actArea) || 0;
      const rate = rowNA ? 0 : parseSafeFloat(r.rate) || 0;
      appSum += appA;
      if (!rowNA) {
        anyActive = true;
        actSum += actA;
        constCost += Math.round(actA * rate);
      }
    }

    const depPct = isNAVal(fields.indusDepreciationPct) ? 0 : parseSafeFloat(fields.indusDepreciationPct) || 0;
    const depVal = Math.round((constCost * depPct) / 100);
    const netConst = constCost - depVal;
    const fmv = calculatedLandValue + netConst;

    return {
      totalAppBUA: appSum,
      totalActBUA: actSum,
      totalConstCost: constCost,
      netConstValue: netConst,
      totalFMV: fmv,
      isBldgNA: bldgRows.length > 0 && !anyActive,
    };
  }, [fields.indusBldgValueRows, fields.indusDepreciationPct, calculatedLandValue]);

  const isBothLBNA = isLandNA && isBldgNA;

  // Sync formatted strings to fields
  useEffect(() => {
    setFields((prev: any) => {
      const formattedLandVal = isLandNA ? 'NA' : `Rs.${formatIndianCurrency(calculatedLandValue)}/-`;
      const formattedConstVal = isBldgNA ? 'NA' : `Rs.${formatIndianCurrency(totalConstCost)}/-`;
      const formattedNetConst = isBldgNA ? 'NA' : `Rs.${formatIndianCurrency(netConstValue)}/-`;
      const formattedFMV = isBothLBNA ? 'NA' : `Rs.${formatIndianCurrency(totalFMV)}/-`;
      const words = isBothLBNA ? 'NA' : `(${rupeesInWords(totalFMV)})`;

      if (
        prev.indusTotalLandValue === formattedLandVal &&
        prev.indusTotalFMVLandBldg === formattedFMV &&
        prev.indusFMVWords === words
      ) {
        return prev;
      }

      return {
        ...prev,
        indusTotalLandValue: formattedLandVal,
        indusTotalConstructionVal: formattedConstVal,
        indusDepreciatedConstVal: formattedNetConst,
        indusTotalFMVLandBldg: formattedFMV,
        indusFMVWords: words,
        indusTotalAppBUA: isBldgNA ? 'NA' : `${totalAppBUA.toFixed(2)} Sq.ft.`,
        indusTotalActBUA: isBldgNA ? 'NA' : `${totalActBUA.toFixed(2)} Sq.ft.`,
      };
    });
  }, [calculatedLandValue, totalAppBUA, totalActBUA, totalConstCost, netConstValue, totalFMV, isLandNA, isBldgNA, isBothLBNA]);

  // ─────────────────────────────────────────────────────────────
  // Action Handlers
  // ─────────────────────────────────────────────────────────────
  const handleSaveDraft = async () => {
    setSaving(true);
    setAutoSaveStatus('saving');
    try {
      await saveReportDraft(projectId, fields);
      setAutoSaveStatus('saved');
      setMessage({ text: 'Draft saved successfully!', type: 'success' });
      setTimeout(() => setMessage(null), 3000);
    } catch (e: any) {
      setAutoSaveStatus('error');
      setMessage({ text: `Error saving draft: ${e.message}`, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    const errKeys1 = Object.keys(section1Errors);
    if (errKeys1.length > 0) {
      setMessage({
        text: `Please fix Section 1 validation error(s): ${section1Errors[errKeys1[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys2 = Object.keys(section2Errors);
    if (errKeys2.length > 0) {
      setMessage({
        text: `Please fix Section 2 validation error(s): ${section2Errors[errKeys2[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys3 = Object.keys(section3Errors);
    if (errKeys3.length > 0) {
      setMessage({
        text: `Please fix Section 3 validation error(s): ${section3Errors[errKeys3[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys4 = Object.keys(section4Errors);
    if (errKeys4.length > 0) {
      setMessage({
        text: `Please fix Section 4 validation error(s): ${section4Errors[errKeys4[0]]}`,
        type: 'error',
      });
      return;
    }
    if (!confirm('Are you sure you want to submit this report for verification?')) return;
    setSubmitting(true);
    try {
      await saveReportDraft(projectId, fields);
      await submitReportForVerification(projectId);
      router.push(`/portal/projects/${projectId}`);
    } catch (e: any) {
      setMessage({ text: `Error submitting report: ${e.message}`, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const compilePdfBytes = async (): Promise<Uint8Array> => {
    const docBytesList: { bytes: Uint8Array; title?: string }[] = [];
    for (let i = 0; i < (fields.documentImages || []).length; i++) {
      const b = await fetchBytes(fields.documentImages[i]);
      if (b) {
        docBytesList.push({ bytes: b, title: fields.documentImageNames?.[i] });
      }
    }

    const photoBytesList: { bytes: Uint8Array; label?: string }[] = [];
    for (let i = 0; i < (fields.propertyImages || []).length; i++) {
      const b = await fetchBytes(fields.propertyImages[i]);
      if (b) {
        photoBytesList.push({ bytes: b, label: fields.propertyImageNames?.[i] });
      }
    }

    const locMapBytes = (await Promise.all((fields.locationMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const mouzaMapBytes = (await Promise.all((fields.mouzaMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const sketchMapBytes = (await Promise.all((fields.sketchMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const cadastralMapBytes = (await Promise.all((fields.cadastralMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const bdaMapBytes = (await Promise.all((fields.bdaMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);

    const renderer = new PDFIndusIndHLLAPRenderer({
      ...fields,
      projectCode,
      documents: docBytesList,
      photos: photoBytesList,
      locationMapImages: locMapBytes,
      mouzaMapImages: mouzaMapBytes,
      sketchMapImages: sketchMapBytes,
      cadastralMapImages: cadastralMapBytes,
      bdaMapImages: bdaMapBytes,
    });

    return await renderer.render();
  };

  const handlePreviewPDF = async () => {
    setPreviewing(true);
    try {
      const pdfBytes = await compilePdfBytes();
      const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (e: any) {
      setMessage({ text: `Error generating PDF preview: ${e.message}`, type: 'error' });
      console.error(e);
    } finally {
      setPreviewing(false);
    }
  };

  const handleDownloadPDF = async () => {
    try {
      const pdfBytes = await compilePdfBytes();
      const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`IndusInd_HL_LAP_${projectCode || projectId}`)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setMessage({ text: `Error downloading PDF: ${e.message}`, type: 'error' });
    }
  };

  const {
    docUploading,
    getDocumentSectionProps,
  } = useDocumentUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });

  const {
    uploading: mapUploading,
    getMapSectionProps,
  } = useMapUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });

  const {
    photoUploading,
    getPhotoSectionProps,
  } = usePhotoUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });

  // Nav Items
  const navSections: NavItem[] = [
    { id: 'section-1', title: 'General Details' },
    { id: 'section-2', title: 'Customer Details' },
    { id: 'section-3', title: 'Property Details' },
    { id: 'section-4', title: 'Document Details' },
    { id: 'section-5', title: 'Physical Details' },
    { id: 'section-6', title: 'Occupancy Details' },
    { id: 'section-7', title: 'Specific Comments' },
    { id: 'section-8', title: 'Valuation & Calculations' },
    { id: 'section-9', title: 'Deviation Details' },
    { id: 'section-10', title: 'Declaration & Signature' },
    { id: 'section-documents', title: 'Documents' },
    { id: 'section-maps', title: 'Maps' },
    { id: 'section-photos', title: 'Photographs' },
  ];

  return (
    <div className="space-y-6 pb-28 w-full">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        {/* Center Main Form */}
        <div className="flex-1 min-w-0 space-y-8 w-full">
          {/* Standardized Universal Bank Report Header */}
          <BankReportHeader
            bankName={fields.organisationTemplate || 'INDUSIND BANK'}
            subclass={fields.organisationSubTemplate || 'HL-LAP'}
            serviceType={resolveReportService(prefill, fields)}
            subjectType={resolveReportSubject(prefill, fields)}
            layoutLabel={fields.indusValuationMode === 'flat' ? 'Flat / Shop' : 'Land & Building'}
            prefill={prefill}
            clientType="organisation"
            category={fields.institutionCategory || 'Bank & FIS'}
            onResetWizard={onResetWizard}
            title="Valuation Report Builder"
            description="Comprehensive Housing Loan & Loan Against Property Valuation Engine."
            earliestVisit={getEarliestFieldVisit(bucketImages, prefill)}
            projectCode={projectCode}
            reworkNotes={fields.reworkNotes}
            status={status}
            message={message}
          />

          {/* Section 1: General Details (C01 Document Title Banner + C02 1. GENERAL DETAILS) */}
          <Section id="section-1" title="General Details" number={1}>
            <div className="space-y-4">
              {/* Container C01: Document Title Banner — Light Slate (#E2E8F0 / #94A3B8) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                style={{
                  backgroundColor: '#E2E8F0',
                  border: '1px solid #94A3B8',
                  borderLeftWidth: '4px',
                }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label
                    htmlFor="indus-report-title"
                    className="text-xs sm:text-sm font-bold text-[#111827] tracking-wide"
                  >
                    {INDUS_REPORT_TITLE_DEFAULT}
                  </label>
                  <IndusEditSwitch
                    checked={Boolean(fields.indusReportTitleEditOn)}
                    onToggle={(next) => updateField('indusReportTitleEditOn', next)}
                    showReset={
                      fields.indusReportTitle !== INDUS_REPORT_TITLE_DEFAULT ||
                      Boolean(fields.indusReportTitleCustomMode)
                    }
                    onReset={() =>
                      setFields((prev: any) => ({
                        ...prev,
                        indusReportTitle: INDUS_REPORT_TITLE_DEFAULT,
                        indusReportTitleEditOn: false,
                        indusReportTitleCustomMode: false,
                      }))
                    }
                    disabled={isReadOnly}
                    ariaLabel="Toggle edit for document title banner"
                  />
                </div>
                <IndusDropdownWithCustom
                  id="indus-report-title"
                  ariaLabel="Document Title Banner"
                  value={fields.indusReportTitle || ''}
                  customMode={Boolean(fields.indusReportTitleCustomMode)}
                  customText={fields.indusReportTitleCustomText || ''}
                  options={INDUS_REPORT_TITLE_OPTIONS}
                  locked={!fields.indusReportTitleEditOn || isReadOnly}
                  editOn={Boolean(fields.indusReportTitleEditOn)}
                  showLockIcon={true}
                  disabled={isReadOnly}
                  hasError={Boolean(section1Errors.indusReportTitle)}
                  errorText={section1Errors.indusReportTitle}
                  onSelectPreset={(preset) =>
                    setFields((prev: any) => ({
                      ...prev,
                      indusReportTitle: preset,
                      indusReportTitleCustomMode: false,
                    }))
                  }
                  onSelectCustom={() =>
                    setFields((prev: any) => ({
                      ...prev,
                      indusReportTitleCustomMode: true,
                      indusReportTitle: prev.indusReportTitleCustomText || '',
                    }))
                  }
                  onCustomTextChange={(txt) =>
                    setFields((prev: any) => ({
                      ...prev,
                      indusReportTitleCustomMode: true,
                      indusReportTitleCustomText: txt,
                      indusReportTitle: txt,
                    }))
                  }
                />
              </div>

              {/* Container C02: 1. GENERAL DETAILS — Light Red (#FECACA / #EF4444) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-4"
                style={{
                  backgroundColor: '#FECACA',
                  border: '1px solid #EF4444',
                  borderLeftWidth: '4px',
                }}
              >
                <div className="text-sm font-bold text-[#111827] uppercase tracking-wider border-b border-[#EF4444]/40 pb-2">
                  1. GENERAL DETAILS
                </div>

                <div className="space-y-3">
                  {/* R003 - 1.A */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-1a" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">A</span>
                        Valuation request given by
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusValuationRequestedByEditOn)}
                        onToggle={(next) => updateField('indusValuationRequestedByEditOn', next)}
                        showReset={
                          fields.indusValuationRequestedBy !== INDUS_REQUESTED_BY_DEFAULT ||
                          Boolean(fields.indusValuationRequestedByCustomMode)
                        }
                        onReset={() =>
                          setFields((prev: any) => ({
                            ...prev,
                            indusValuationRequestedBy: INDUS_REQUESTED_BY_DEFAULT,
                            indusValuationRequestedByEditOn: false,
                            indusValuationRequestedByCustomMode: false,
                          }))
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Valuation request given by"
                      />
                    </div>
                    <IndusDropdownWithCustom
                      id="indus-1a"
                      ariaLabel="Valuation request given by"
                      value={fields.indusValuationRequestedBy || ''}
                      customMode={Boolean(fields.indusValuationRequestedByCustomMode)}
                      customText={fields.indusValuationRequestedByCustomText || ''}
                      options={INDUS_REQUESTED_BY_OPTIONS}
                      locked={!fields.indusValuationRequestedByEditOn || isReadOnly}
                      editOn={Boolean(fields.indusValuationRequestedByEditOn)}
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusValuationRequestedBy)}
                      errorText={section1Errors.indusValuationRequestedBy}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusValuationRequestedBy: preset,
                          indusValuationRequestedByCustomMode: false,
                        }))
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusValuationRequestedByCustomMode: true,
                          indusValuationRequestedBy: prev.indusValuationRequestedByCustomText || '',
                        }))
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusValuationRequestedByCustomMode: true,
                          indusValuationRequestedByCustomText: txt,
                          indusValuationRequestedBy: txt,
                        }))
                      }
                    />
                  </div>

                  {/* R004 - 1.B (Manual - no Edit Switch) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <label htmlFor="indus-1b" className="text-xs sm:text-sm font-semibold text-[#111827] pt-1.5">
                      <span className="inline-block w-5 font-bold">B</span>
                      The property is occupied by
                    </label>
                    <IndusDropdownWithCustom
                      id="indus-1b"
                      ariaLabel="The property is occupied by"
                      value={fields.indusPropertyOccupiedBy || ''}
                      customMode={Boolean(fields.indusPropertyOccupiedByCustomMode)}
                      customText={fields.indusPropertyOccupiedByCustomText || ''}
                      options={INDUS_OCCUPIED_BY_OPTIONS}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusPropertyOccupiedBy)}
                      errorText={section1Errors.indusPropertyOccupiedBy}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusPropertyOccupiedBy: preset,
                          indusPropertyOccupiedByCustomMode: false,
                        }))
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusPropertyOccupiedByCustomMode: true,
                          indusPropertyOccupiedBy: prev.indusPropertyOccupiedByCustomText || '',
                        }))
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusPropertyOccupiedByCustomMode: true,
                          indusPropertyOccupiedByCustomText: txt,
                          indusPropertyOccupiedBy: txt,
                        }))
                      }
                    />
                  </div>

                  {/* R005 - 1.C */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-1c" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">C</span>
                        Purpose of valuation
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusPurposeOfValuationEditOn)}
                        onToggle={(next) => updateField('indusPurposeOfValuationEditOn', next)}
                        showReset={
                          fields.indusPurposeOfValuation !== INDUS_PURPOSE_DEFAULT ||
                          Boolean(fields.indusPurposeOfValuationCustomMode)
                        }
                        onReset={() =>
                          setFields((prev: any) => ({
                            ...prev,
                            indusPurposeOfValuation: INDUS_PURPOSE_DEFAULT,
                            indusPurposeOfValuationEditOn: false,
                            indusPurposeOfValuationCustomMode: false,
                          }))
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Purpose of valuation"
                      />
                    </div>
                    <IndusDropdownWithCustom
                      id="indus-1c"
                      ariaLabel="Purpose of valuation"
                      value={fields.indusPurposeOfValuation || ''}
                      customMode={Boolean(fields.indusPurposeOfValuationCustomMode)}
                      customText={fields.indusPurposeOfValuationCustomText || ''}
                      options={INDUS_PURPOSE_OPTIONS}
                      locked={!fields.indusPurposeOfValuationEditOn || isReadOnly}
                      editOn={Boolean(fields.indusPurposeOfValuationEditOn)}
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusPurposeOfValuation)}
                      errorText={section1Errors.indusPurposeOfValuation}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusPurposeOfValuation: preset,
                          indusPurposeOfValuationCustomMode: false,
                        }))
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusPurposeOfValuationCustomMode: true,
                          indusPurposeOfValuation: prev.indusPurposeOfValuationCustomText || '',
                        }))
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusPurposeOfValuationCustomMode: true,
                          indusPurposeOfValuationCustomText: txt,
                          indusPurposeOfValuation: txt,
                        }))
                      }
                    />
                  </div>

                  {/* R006 - 1.D */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-1d" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">D</span>
                        Date of Valuation report
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusDateOfReportEditOn)}
                        onToggle={(next) => updateField('indusDateOfReportEditOn', next)}
                        showReset={toIndusISODate(fields.indusDateOfReport) !== getTodayISODate()}
                        onReset={() => {
                          const today = getTodayISODate();
                          setFields((prev: any) => ({
                            ...prev,
                            indusDateOfReport: today,
                            indusDateOfReportEditOn: false,
                            indusDateOfVisit:
                              prev.indusVisitDateSameAsReport && !prev.indusDateOfVisitEditOn
                                ? today
                                : prev.indusDateOfVisit,
                          }));
                        }}
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Date of Valuation report"
                      />
                    </div>
                    <div className="w-full">
                      <IndusPrefillFieldWrapper
                        id="indus-1d"
                        locked={!fields.indusDateOfReportEditOn || isReadOnly}
                        editOn={Boolean(fields.indusDateOfReportEditOn)}
                        showLockIcon={true}
                      >
                        <input
                          id="indus-1d"
                          type="date"
                          value={toIndusISODate(fields.indusDateOfReport)}
                          readOnly={!fields.indusDateOfReportEditOn || isReadOnly}
                          onChange={(e) => {
                            if (!fields.indusDateOfReportEditOn || isReadOnly) return;
                            handleReportDateChange(e.target.value);
                          }}
                          className={`w-full h-[38px] rounded-md border px-3 pr-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors ${
                            !fields.indusDateOfReportEditOn || isReadOnly
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                          } ${section1Errors.indusDateOfReport ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                      </IndusPrefillFieldWrapper>
                      {section1Errors.indusDateOfReport && (
                        <p className="mt-1 text-[11px] font-medium text-red-700">
                          {section1Errors.indusDateOfReport}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* R007 - 1.E (Two inline value cells matching Excel merges C5-C6 & C7-C8) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="space-y-1.5 pt-1.5">
                      <label htmlFor="indus-1e-name" className="text-xs sm:text-sm font-semibold text-[#111827] block">
                        <span className="inline-block w-5 font-bold">E</span>
                        Valuation done by (Name of field engineer) &amp; date of visit
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none pl-5">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusVisitDateSameAsReport)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFields((prev: any) => ({
                              ...prev,
                              indusVisitDateSameAsReport: checked,
                              indusDateOfVisitEditOn: false,
                              indusDateOfVisit: checked
                                ? toIndusISODate(prev.indusDateOfReport)
                                : prev.indusDateOfVisit,
                            }));
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                        />
                        <span>Same as Report Date (1.D)</span>
                      </label>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full">
                      {/* Value Cell 1 (C5-C6): Field Engineer Name — Manual */}
                      <div className="space-y-1">
                        <span className="block text-[11px] font-medium text-[#374151]">
                          Field Engineer Name
                        </span>
                        <IndusDropdownWithCustom
                          id="indus-1e-name"
                          ariaLabel="Field Engineer Name"
                          value={fields.indusFieldEngineerName || ''}
                          customMode={Boolean(fields.indusFieldEngineerNameCustomMode)}
                          customText={fields.indusFieldEngineerNameCustomText || ''}
                          options={fieldEngineerOptions}
                          placeholder="-- Select Engineer --"
                          disabled={isReadOnly}
                          hasError={Boolean(section1Errors.indusFieldEngineerName)}
                          errorText={section1Errors.indusFieldEngineerName}
                          onSelectPreset={(preset) =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusFieldEngineerName: preset,
                              indusFieldEngineerNameCustomMode: false,
                            }))
                          }
                          onSelectCustom={() =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusFieldEngineerNameCustomMode: true,
                              indusFieldEngineerName: prev.indusFieldEngineerNameCustomText || '',
                            }))
                          }
                          onCustomTextChange={(txt) =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusFieldEngineerNameCustomMode: true,
                              indusFieldEngineerNameCustomText: txt,
                              indusFieldEngineerName: txt,
                            }))
                          }
                        />
                      </div>

                      {/* Value Cell 2 (C7-C8): Date of Visit — Conditional Type 1 Prefill from 1.D */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="block text-[11px] font-medium text-[#374151]">
                            Date of Visit
                          </span>
                          {Boolean(fields.indusVisitDateSameAsReport) && (
                            <IndusEditSwitch
                              checked={Boolean(fields.indusDateOfVisitEditOn)}
                              onToggle={(next) => updateField('indusDateOfVisitEditOn', next)}
                              showReset={
                                toIndusISODate(fields.indusDateOfVisit) !==
                                toIndusISODate(fields.indusDateOfReport)
                              }
                              onReset={() =>
                                setFields((prev: any) => ({
                                  ...prev,
                                  indusDateOfVisit: toIndusISODate(prev.indusDateOfReport),
                                  indusDateOfVisitEditOn: false,
                                }))
                              }
                              disabled={isReadOnly}
                              ariaLabel="Toggle edit for Date of Visit"
                            />
                          )}
                        </div>
                        <IndusPrefillFieldWrapper
                          id="indus-1e-date"
                          locked={
                            Boolean(fields.indusVisitDateSameAsReport) &&
                            (!fields.indusDateOfVisitEditOn || isReadOnly)
                          }
                          editOn={
                            Boolean(fields.indusVisitDateSameAsReport) &&
                            Boolean(fields.indusDateOfVisitEditOn)
                          }
                          tooltip={
                            fields.indusVisitDateSameAsReport
                              ? 'Prefill from section 1.D, "Date of Valuation report"'
                              : ''
                          }
                          showLockIcon={Boolean(fields.indusVisitDateSameAsReport)}
                        >
                          <input
                            id="indus-1e-date"
                            type="date"
                            value={toIndusISODate(fields.indusDateOfVisit)}
                            max={toIndusISODate(fields.indusDateOfReport) || undefined}
                            readOnly={
                              (Boolean(fields.indusVisitDateSameAsReport) &&
                                !fields.indusDateOfVisitEditOn) ||
                              isReadOnly
                            }
                            onChange={(e) => {
                              if (
                                (fields.indusVisitDateSameAsReport &&
                                  !fields.indusDateOfVisitEditOn) ||
                                isReadOnly
                              ) {
                                return;
                              }
                              updateField('indusDateOfVisit', e.target.value);
                            }}
                            className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors ${
                              fields.indusVisitDateSameAsReport ? 'pr-9' : ''
                            } ${
                              Boolean(fields.indusVisitDateSameAsReport) &&
                              (!fields.indusDateOfVisitEditOn || isReadOnly)
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : Boolean(fields.indusVisitDateSameAsReport) &&
                                    Boolean(fields.indusDateOfVisitEditOn)
                                  ? 'bg-white border-[#16A34A] text-[#111827]'
                                  : 'bg-white border-[#D1D5DB] text-[#111827]'
                            } ${section1Errors.indusDateOfVisit ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                          />
                        </IndusPrefillFieldWrapper>
                        {section1Errors.indusDateOfVisit && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">
                            {section1Errors.indusDateOfVisit}
                          </p>
                        )}
                        <EarliestFieldVisitBadge
                          fieldVisit={getEarliestFieldVisit(bucketImages, prefill)}
                          currentValue={fields.indusDateOfVisit}
                          onSync={(dt) =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusVisitDateSameAsReport: false,
                              indusDateOfVisitEditOn: false,
                              indusDateOfVisit: toIndusISODate(dt),
                            }))
                          }
                          isReadOnly={isReadOnly}
                        />
                      </div>
                    </div>
                  </div>

                  {/* R008 - 1.F */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-1f" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">F</span>
                        Name of the person who has done assessment of FMV &amp; vetted field investigation report &amp; signed the report
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusVettedByNameEditOn)}
                        onToggle={(next) => updateField('indusVettedByNameEditOn', next)}
                        showReset={
                          fields.indusVettedByName !== INDUS_SIGNING_VALUER_DEFAULT ||
                          Boolean(fields.indusVettedByNameCustomMode)
                        }
                        onReset={() =>
                          setFields((prev: any) => ({
                            ...prev,
                            indusVettedByName: INDUS_SIGNING_VALUER_DEFAULT,
                            indusVettedByNameEditOn: false,
                            indusVettedByNameCustomMode: false,
                          }))
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for signing valuer"
                      />
                    </div>
                    <IndusDropdownWithCustom
                      id="indus-1f"
                      ariaLabel="Name of the person who has done assessment of FMV & vetted field investigation report & signed the report"
                      value={fields.indusVettedByName || ''}
                      customMode={Boolean(fields.indusVettedByNameCustomMode)}
                      customText={fields.indusVettedByNameCustomText || ''}
                      options={INDUS_SIGNING_VALUER_OPTIONS}
                      locked={!fields.indusVettedByNameEditOn || isReadOnly}
                      editOn={Boolean(fields.indusVettedByNameEditOn)}
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusVettedByName)}
                      errorText={section1Errors.indusVettedByName}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusVettedByName: preset,
                          indusVettedByNameCustomMode: false,
                        }))
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusVettedByNameCustomMode: true,
                          indusVettedByName: prev.indusVettedByNameCustomText || '',
                        }))
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusVettedByNameCustomMode: true,
                          indusVettedByNameCustomText: txt,
                          indusVettedByName: txt,
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* Section 2: Customer Details (Container C03 — Light Blue #BFDBFE / #3B82F6) */}
          <Section id="section-2" title="Customer Details" number={2}>
            <div
              className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-4"
              style={{
                backgroundColor: '#BFDBFE',
                border: '1px solid #3B82F6',
                borderLeftWidth: '4px',
              }}
            >
              <div className="text-sm font-bold text-[#111827] uppercase tracking-wider border-b border-[#3B82F6]/40 pb-2">
                2. CUSTOMER DETAILS
              </div>

              <div className="space-y-3">
                {/* R010 - 2.A (Manual, Fixed-Size) */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                  <label
                    htmlFor="indus-2a"
                    className="text-xs sm:text-sm font-bold text-[#111827] pt-1.5"
                  >
                    <span className="inline-block w-5 font-bold">A</span>
                    Name of Customer/Applicant
                  </label>
                  <div className="w-full">
                    <input
                      id="indus-2a"
                      type="text"
                      value={fields.indusCustomerName || ''}
                      disabled={isReadOnly}
                      placeholder="Enter customer / applicant name"
                      onChange={(e) => handleCustomerNameChange(e.target.value)}
                      onBlur={() => {
                        const trimmed = String(fields.indusCustomerName || '').trim().toUpperCase();
                        if (trimmed !== fields.indusCustomerName) {
                          handleCustomerNameChange(trimmed);
                        }
                      }}
                      className={`w-full h-[38px] rounded-md border px-3 text-sm font-semibold uppercase bg-white border-[#D1D5DB] text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-60 ${
                        section2Errors.indusCustomerName ? 'border-red-500 ring-1 ring-red-400' : ''
                      }`.trim()}
                    />
                    {section2Errors.indusCustomerName && (
                      <p className="mt-1 text-[11px] font-medium text-red-700">
                        {section2Errors.indusCustomerName}
                      </p>
                    )}
                  </div>
                </div>

                {/* R011 - 2.B (Manual, Fixed-Size, optional N.A.) */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <label
                      htmlFor="indus-2b"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">B</span>
                      Application Number (of file)
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusApplicationNumberNA)}
                        disabled={isReadOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFields((prev: any) => ({
                            ...prev,
                            indusApplicationNumberNA: checked,
                            indusApplicationNumber: checked ? 'N.A.' : '',
                          }));
                        }}
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <div className="w-full">
                    <input
                      id="indus-2b"
                      type="text"
                      value={fields.indusApplicationNumberNA ? 'N.A.' : fields.indusApplicationNumber || ''}
                      disabled={isReadOnly || Boolean(fields.indusApplicationNumberNA)}
                      title={fields.indusApplicationNumberNA ? 'Marked as N.A.' : undefined}
                      placeholder="e.g. A50600696"
                      onChange={(e) =>
                        updateField('indusApplicationNumber', e.target.value.replace(/\s+/g, '').toUpperCase())
                      }
                      className={`w-full h-[38px] rounded-md border px-3 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                        fields.indusApplicationNumberNA
                          ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                          : 'bg-white border-[#D1D5DB] text-[#111827] uppercase'
                      } ${section2Errors.indusApplicationNumber ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                    />
                    {fields.indusApplicationNumberNA && (
                      <p className="mt-1 text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                    )}
                    {section2Errors.indusApplicationNumber && (
                      <p className="mt-1 text-[11px] font-medium text-red-700">
                        {section2Errors.indusApplicationNumber}
                      </p>
                    )}
                  </div>
                </div>

                {/* R012 - 2.C (Variable-Size Auto-Grow Textarea, Conditional Prefill from 2.A) */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                  <div className="space-y-1.5 pt-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="indus-2c"
                        className="text-xs sm:text-sm font-semibold text-[#111827]"
                      >
                        <span className="inline-block w-5 font-bold">C</span>
                        Property Owner Name (as reported)
                      </label>
                      {Boolean(fields.indusOwnerSameAsCustomer) && (
                        <IndusEditSwitch
                          checked={Boolean(fields.indusPropertyOwnerNameEditOn)}
                          onToggle={(next) => updateField('indusPropertyOwnerNameEditOn', next)}
                          showReset={
                            String(fields.indusPropertyOwnerName || '') !==
                            String(fields.indusCustomerName || '')
                          }
                          onReset={() =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusPropertyOwnerName: prev.indusCustomerName || '',
                              indusPropertyOwnerNameEditOn: false,
                            }))
                          }
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for Property Owner Name"
                        />
                      )}
                    </div>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none pl-5">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusOwnerSameAsCustomer)}
                        disabled={isReadOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFields((prev: any) => ({
                            ...prev,
                            indusOwnerSameAsCustomer: checked,
                            indusPropertyOwnerNameEditOn: false,
                            indusPropertyOwnerName: checked
                              ? prev.indusCustomerName || ''
                              : prev.indusPropertyOwnerName,
                          }));
                        }}
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                      />
                      <span>Same as Customer/Applicant (2.A)</span>
                    </label>
                  </div>
                  <div className="w-full">
                    <IndusPrefillFieldWrapper
                      id="indus-2c"
                      locked={
                        Boolean(fields.indusOwnerSameAsCustomer) &&
                        (!fields.indusPropertyOwnerNameEditOn || isReadOnly)
                      }
                      editOn={
                        Boolean(fields.indusOwnerSameAsCustomer) &&
                        Boolean(fields.indusPropertyOwnerNameEditOn)
                      }
                      tooltip={
                        fields.indusOwnerSameAsCustomer
                          ? 'Prefill from section 2.A, "Name of Customer/Applicant"'
                          : ''
                      }
                      showLockIcon={Boolean(fields.indusOwnerSameAsCustomer)}
                    >
                      <IndusAutoTextarea
                        id="indus-2c"
                        ariaLabel="Property Owner Name (as reported)"
                        value={fields.indusPropertyOwnerName || ''}
                        minRows={2}
                        placeholder="Enter owner name (e.g. NAME, S/O-FATHER NAME or co-owners)"
                        readOnly={
                          (Boolean(fields.indusOwnerSameAsCustomer) &&
                            !fields.indusPropertyOwnerNameEditOn) ||
                          isReadOnly
                        }
                        onChange={(val) => updateField('indusPropertyOwnerName', val)}
                        className={`${
                          fields.indusOwnerSameAsCustomer ? 'pr-9' : ''
                        } ${
                          Boolean(fields.indusOwnerSameAsCustomer) &&
                          (!fields.indusPropertyOwnerNameEditOn || isReadOnly)
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : Boolean(fields.indusOwnerSameAsCustomer) &&
                                Boolean(fields.indusPropertyOwnerNameEditOn)
                              ? 'bg-white border-[#16A34A] text-[#111827]'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                        } ${section2Errors.indusPropertyOwnerName ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                      />
                    </IndusPrefillFieldWrapper>
                    {section2Errors.indusPropertyOwnerName && (
                      <p className="mt-1 text-[11px] font-medium text-red-700">
                        {section2Errors.indusPropertyOwnerName}
                      </p>
                    )}
                  </div>
                </div>

                {/* R013 - 2.D (Split into Person Met Name + Phone Number, concatenated on export) */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                  <div className="space-y-1.5 pt-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="indus-2d-name"
                        className="text-xs sm:text-sm font-semibold text-[#111827]"
                      >
                        <span className="inline-block w-5 font-bold">D</span>
                        Name of the person met (With phone no)
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusPersonMetNA)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFields((prev: any) => {
                              const nextPhoneNA = checked ? true : prev.indusPersonMetPhoneNA;
                              const nextName = checked ? '' : prev.indusPersonMetName;
                              const nextPhone = checked ? '' : prev.indusPersonMetPhone;
                              return {
                                ...prev,
                                indusPersonMetNA: checked,
                                indusPersonMetPhoneNA: nextPhoneNA,
                                indusPersonMetNameEditOn: checked
                                  ? false
                                  : prev.indusPersonMetNameEditOn,
                                indusPersonMetName: nextName,
                                indusPersonMetPhone: nextPhone,
                                indusPersonMetAtSite: formatIndusPersonMetExport(
                                  checked,
                                  nextName,
                                  nextPhoneNA,
                                  nextPhone
                                ),
                                ...syncPhoneFrom2DTo3A(prev, nextPhone, nextPhoneNA),
                              };
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                    {!fields.indusPersonMetNA && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none pl-5">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusPersonMetSameAsCustomer)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFields((prev: any) => {
                              const nextName = checked
                                ? prev.indusCustomerName || ''
                                : prev.indusPersonMetName;
                              return {
                                ...prev,
                                indusPersonMetSameAsCustomer: checked,
                                indusPersonMetNameEditOn: false,
                                indusPersonMetName: nextName,
                                indusPersonMetAtSite: formatIndusPersonMetExport(
                                  false,
                                  nextName,
                                  Boolean(prev.indusPersonMetPhoneNA),
                                  prev.indusPersonMetPhone
                                ),
                              };
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                        />
                        <span>Same as Customer/Applicant (2.A)</span>
                      </label>
                    )}
                  </div>

                  <div className="space-y-2 w-full">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {/* Sub-field 1: Person Met Name */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="block text-[11px] font-medium text-[#374151]">
                            Person Met Name
                          </span>
                          {!fields.indusPersonMetNA && Boolean(fields.indusPersonMetSameAsCustomer) && (
                            <IndusEditSwitch
                              checked={Boolean(fields.indusPersonMetNameEditOn)}
                              onToggle={(next) => updateField('indusPersonMetNameEditOn', next)}
                              showReset={
                                String(fields.indusPersonMetName || '') !==
                                String(fields.indusCustomerName || '')
                              }
                              onReset={() =>
                                setFields((prev: any) => {
                                  const nextName = prev.indusCustomerName || '';
                                  return {
                                    ...prev,
                                    indusPersonMetName: nextName,
                                    indusPersonMetNameEditOn: false,
                                    indusPersonMetAtSite: formatIndusPersonMetExport(
                                      false,
                                      nextName,
                                      Boolean(prev.indusPersonMetPhoneNA),
                                      prev.indusPersonMetPhone
                                    ),
                                  };
                                })
                              }
                              disabled={isReadOnly}
                              ariaLabel="Toggle edit for Person Met Name"
                            />
                          )}
                        </div>
                        <IndusPrefillFieldWrapper
                          id="indus-2d-name"
                          locked={
                            !fields.indusPersonMetNA &&
                            Boolean(fields.indusPersonMetSameAsCustomer) &&
                            (!fields.indusPersonMetNameEditOn || isReadOnly)
                          }
                          editOn={
                            !fields.indusPersonMetNA &&
                            Boolean(fields.indusPersonMetSameAsCustomer) &&
                            Boolean(fields.indusPersonMetNameEditOn)
                          }
                          tooltip={
                            !fields.indusPersonMetNA && fields.indusPersonMetSameAsCustomer
                              ? 'Prefill from section 2.A, "Name of Customer/Applicant"'
                              : ''
                          }
                          showLockIcon={
                            !fields.indusPersonMetNA && Boolean(fields.indusPersonMetSameAsCustomer)
                          }
                        >
                          <input
                            id="indus-2d-name"
                            type="text"
                            value={fields.indusPersonMetNA ? 'N.A.' : fields.indusPersonMetName || ''}
                            disabled={isReadOnly || Boolean(fields.indusPersonMetNA)}
                            readOnly={
                              !fields.indusPersonMetNA &&
                              Boolean(fields.indusPersonMetSameAsCustomer) &&
                              !fields.indusPersonMetNameEditOn
                            }
                            title={fields.indusPersonMetNA ? 'Marked as N.A.' : undefined}
                            placeholder="Enter person met name"
                            onChange={(e) => {
                              const nextName = e.target.value;
                              setFields((prev: any) => ({
                                ...prev,
                                indusPersonMetName: nextName,
                                indusPersonMetAtSite: formatIndusPersonMetExport(
                                  false,
                                  nextName,
                                  Boolean(prev.indusPersonMetPhoneNA),
                                  prev.indusPersonMetPhone
                                ),
                              }));
                            }}
                            className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              !fields.indusPersonMetNA && fields.indusPersonMetSameAsCustomer
                                ? 'pr-9'
                                : ''
                            } ${
                              fields.indusPersonMetNA
                                ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                : Boolean(fields.indusPersonMetSameAsCustomer) &&
                                    !fields.indusPersonMetNameEditOn
                                  ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                  : Boolean(fields.indusPersonMetSameAsCustomer) &&
                                      Boolean(fields.indusPersonMetNameEditOn)
                                    ? 'bg-white border-[#16A34A] text-[#111827]'
                                    : 'bg-white border-[#D1D5DB] text-[#111827]'
                            } ${section2Errors.indusPersonMetName ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                          />
                        </IndusPrefillFieldWrapper>
                        {section2Errors.indusPersonMetName && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">
                            {section2Errors.indusPersonMetName}
                          </p>
                        )}
                      </div>

                      {/* Sub-field 2: Phone Number (Mob-) */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="block text-[11px] font-medium text-[#374151]">
                            Phone Number <span className="text-[#6B7280]">(Mob-)</span>
                          </span>
                          <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={Boolean(fields.indusPersonMetPhoneNA)}
                              disabled={isReadOnly || Boolean(fields.indusPersonMetNA)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setFields((prev: any) => {
                                  const nextPhone = checked ? '' : prev.indusPersonMetPhone;
                                  return {
                                    ...prev,
                                    indusPersonMetPhoneNA: checked,
                                    indusPersonMetPhone: nextPhone,
                                    indusPersonMetAtSite: formatIndusPersonMetExport(
                                      Boolean(prev.indusPersonMetNA),
                                      prev.indusPersonMetName,
                                      checked,
                                      nextPhone
                                    ),
                                    ...syncPhoneFrom2DTo3A(prev, nextPhone, checked),
                                  };
                                });
                              }}
                              className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                            />
                            <span>N.A.</span>
                          </label>
                        </div>
                        <input
                          id="indus-2d-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={
                            fields.indusPersonMetNA || fields.indusPersonMetPhoneNA
                              ? 'N.A.'
                              : fields.indusPersonMetPhone || ''
                          }
                          disabled={
                            isReadOnly ||
                            Boolean(fields.indusPersonMetNA) ||
                            Boolean(fields.indusPersonMetPhoneNA)
                          }
                          title={
                            fields.indusPersonMetNA || fields.indusPersonMetPhoneNA
                              ? 'Marked as N.A.'
                              : undefined
                          }
                          placeholder="10-digit number"
                          onChange={(e) => {
                            const clean = sanitizeIndusPhone(e.target.value);
                            setFields((prev: any) => ({
                              ...prev,
                              indusPersonMetPhone: clean,
                              indusPersonMetAtSite: formatIndusPersonMetExport(
                                false,
                                prev.indusPersonMetName,
                                false,
                                clean
                              ),
                              ...syncPhoneFrom2DTo3A(prev, clean, false),
                            }));
                          }}
                          className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            fields.indusPersonMetNA || fields.indusPersonMetPhoneNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                          } ${section2Errors.indusPersonMetPhone ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                        {section2Errors.indusPersonMetPhone && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">
                            {section2Errors.indusPersonMetPhone}
                          </p>
                        )}
                        {!section2Errors.indusPersonMetPhone && section2Warnings.indusPersonMetPhone && (
                          <p className="mt-1 text-[11px] font-medium text-amber-800">
                            {section2Warnings.indusPersonMetPhone}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-[#374151]">
                      {fields.indusPersonMetNA ? (
                        <span>Marked as N.A. — Export value: <strong className="text-[#111827]">N.A.</strong></span>
                      ) : (
                        <span>
                          Export value:{' '}
                          <strong className="text-[#111827]">
                            {formatIndusPersonMetExport(
                              false,
                              fields.indusPersonMetName,
                              Boolean(fields.indusPersonMetPhoneNA),
                              fields.indusPersonMetPhone
                            ) || '—'}
                          </strong>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* Section 3: Property Details (Container C04 — Light Green #BBF7D0 / #22C55E) */}
          <Section id="section-3" title="Property Details" number={3}>
            <div
              className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-5"
              style={{
                backgroundColor: '#BBF7D0',
                border: '1px solid #22C55E',
                borderLeftWidth: '4px',
              }}
            >
              <div className="text-sm font-bold text-[#111827] uppercase tracking-wider border-b border-[#22C55E]/40 pb-2">
                3. PROPERTY DETAILS
              </div>

              <div className="space-y-5">
                {/* R015 - 3.A Address of Property (at site) */}
                <div className="space-y-2.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="indus-3a"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">A</span>
                      Address of Property (at site) i.e. Postal address with Pin-code &amp; Phone no of customer
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusSiteAddrUseHelper)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateSection3({
                              indusSiteAddrUseHelper: checked,
                              indusSiteAddrEditOn: false,
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                        />
                        <span>Use structured address helper fields</span>
                      </label>
                      {Boolean(fields.indusSiteAddrUseHelper) && (
                        <IndusEditSwitch
                          checked={Boolean(fields.indusSiteAddrEditOn)}
                          onToggle={(next) => updateSection3({ indusSiteAddrEditOn: next })}
                          showReset={
                            String(fields.indusPropertyAddressSiteBase || '') !==
                            composeIndusStructuredAddress({
                              khata: fields.indusAddrKhataNo,
                              plot: fields.indusAddrPlotNo,
                              scheme: fields.indusAddrScheme,
                              house: fields.indusAddrHouseNo,
                              mouza: fields.indusAddrMouza,
                              tahasil: fields.indusAddrTahasil,
                              ps: fields.indusAddrPS,
                              dist: fields.indusAddrDist,
                              state: fields.indusAddrState,
                              pin: fields.indusAddrPin,
                            })
                          }
                          onReset={() => updateSection3({ indusSiteAddrEditOn: false })}
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for composed site address"
                        />
                      )}
                    </div>
                  </div>

                  {/* Optional Collapsible Structured Helper Grid inside 3.A */}
                  {Boolean(fields.indusSiteAddrUseHelper) && (
                    <div className="rounded-md border border-[#22C55E]/50 bg-white/75 p-3.5 space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#374151]">
                        Structured Address Helper Fields
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-khata" className="block text-[11px] font-medium text-[#374151]">
                            Khata No. / Survey No.
                          </label>
                          <input
                            id="indus-addr-khata"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="e.g. 715/329"
                            value={fields.indusAddrKhataNo || ''}
                            onChange={(e) => updateSection3({ indusAddrKhataNo: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-plot" className="block text-[11px] font-medium text-[#374151]">
                            Plot No.
                          </label>
                          <input
                            id="indus-addr-plot"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="e.g. 652/1577/2317"
                            value={fields.indusAddrPlotNo || ''}
                            onChange={(e) => updateSection3({ indusAddrPlotNo: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-scheme" className="block text-[11px] font-medium text-[#374151]">
                            Scheme / Colony / Apartment
                          </label>
                          <input
                            id="indus-addr-scheme"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Optional"
                            value={fields.indusAddrScheme || ''}
                            onChange={(e) => updateSection3({ indusAddrScheme: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-house" className="block text-[11px] font-medium text-[#374151]">
                            House No. / Flat No.
                          </label>
                          <input
                            id="indus-addr-house"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Optional"
                            value={fields.indusAddrHouseNo || ''}
                            onChange={(e) => updateSection3({ indusAddrHouseNo: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-mouza" className="block text-[11px] font-medium text-[#374151]">
                            Mouza / Village / Locality
                          </label>
                          <input
                            id="indus-addr-mouza"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter mouza / locality"
                            value={fields.indusAddrMouza || ''}
                            onChange={(e) => updateSection3({ indusAddrMouza: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-tahasil" className="block text-[11px] font-medium text-[#374151]">
                            Tahasil / Tehsil
                          </label>
                          <input
                            id="indus-addr-tahasil"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter tahasil"
                            value={fields.indusAddrTahasil || ''}
                            onChange={(e) => updateSection3({ indusAddrTahasil: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-ps" className="block text-[11px] font-medium text-[#374151]">
                            PS (Police Station)
                          </label>
                          <input
                            id="indus-addr-ps"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter police station"
                            value={fields.indusAddrPS || ''}
                            onChange={(e) => updateSection3({ indusAddrPS: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-dist" className="block text-[11px] font-medium text-[#374151]">
                            Dist (District)
                          </label>
                          <input
                            id="indus-addr-dist"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter district"
                            value={fields.indusAddrDist || ''}
                            onChange={(e) => updateSection3({ indusAddrDist: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-state" className="block text-[11px] font-medium text-[#374151]">
                            State
                          </label>
                          <IndusDropdownWithCustom
                            id="indus-addr-state"
                            ariaLabel="State"
                            value={fields.indusAddrState || ''}
                            customMode={Boolean(fields.indusAddrStateCustomMode)}
                            customText={fields.indusAddrStateCustomText || ''}
                            options={INDUS_STATE_OPTIONS}
                            disabled={isReadOnly}
                            hasError={Boolean(section3Errors.indusAddrState)}
                            errorText={section3Errors.indusAddrState}
                            onSelectPreset={(preset) =>
                              updateSection3({
                                indusAddrState: preset,
                                indusAddrStateCustomMode: false,
                              })
                            }
                            onSelectCustom={() =>
                              updateSection3({
                                indusAddrStateCustomMode: true,
                                indusAddrState: fields.indusAddrStateCustomText || '',
                              })
                            }
                            onCustomTextChange={(txt) =>
                              updateSection3({
                                indusAddrStateCustomMode: true,
                                indusAddrStateCustomText: txt,
                                indusAddrState: txt,
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-addr-pin" className="block text-[11px] font-medium text-[#374151]">
                            Pin-code
                          </label>
                          <input
                            id="indus-addr-pin"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            disabled={isReadOnly}
                            placeholder="6-digit Pin-code"
                            value={fields.indusAddrPin || ''}
                            onChange={(e) =>
                              updateSection3({
                                indusAddrPin: e.target.value.replace(/\D/g, '').slice(0, 6),
                              })
                            }
                            className={`w-full h-[38px] rounded-md border bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              section3Errors.indusAddrPin ? 'border-red-500 ring-1 ring-red-400' : 'border-[#D1D5DB]'
                            }`.trim()}
                          />
                          {section3Errors.indusAddrPin && (
                            <p className="text-[11px] font-medium text-red-700">
                              {section3Errors.indusAddrPin}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Primary Full Address Output (Variable-Size Auto-Grow Textarea) */}
                  <IndusPrefillFieldWrapper
                    id="indus-3a"
                    locked={Boolean(fields.indusSiteAddrUseHelper) && (!fields.indusSiteAddrEditOn || isReadOnly)}
                    editOn={Boolean(fields.indusSiteAddrUseHelper) && Boolean(fields.indusSiteAddrEditOn)}
                    tooltip={
                      fields.indusSiteAddrUseHelper
                        ? 'Auto calculating from join(Khata No., Plot No., Scheme, House No., Mouza, Tahasil, PS, Dist, State, Pin-code, Phone)'
                        : ''
                    }
                    showLockIcon={Boolean(fields.indusSiteAddrUseHelper)}
                  >
                    <IndusAutoTextarea
                      id="indus-3a"
                      ariaLabel="Address of Property (at site)"
                      minRows={3}
                      placeholder="Enter full postal address with Pin-code"
                      value={fields.indusPropertyAddressSiteBase || ''}
                      readOnly={
                        (Boolean(fields.indusSiteAddrUseHelper) && !fields.indusSiteAddrEditOn) ||
                        isReadOnly
                      }
                      onChange={(val) => updateSection3({ indusPropertyAddressSiteBase: val })}
                      className={`${fields.indusSiteAddrUseHelper ? 'pr-9' : ''} ${
                        Boolean(fields.indusSiteAddrUseHelper) && (!fields.indusSiteAddrEditOn || isReadOnly)
                          ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                          : Boolean(fields.indusSiteAddrUseHelper) && Boolean(fields.indusSiteAddrEditOn)
                            ? 'bg-white border-[#16A34A] text-[#111827]'
                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                      } ${section3Errors.indusPropertyAddressSite ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                    />
                  </IndusPrefillFieldWrapper>
                  {section3Errors.indusPropertyAddressSite && (
                    <p className="text-[11px] font-medium text-red-700">
                      {section3Errors.indusPropertyAddressSite}
                    </p>
                  )}
                  {!section3Errors.indusPropertyAddressSite && section3Warnings.indusPropertyAddressSite && (
                    <p className="text-[11px] font-medium text-amber-800">
                      {section3Warnings.indusPropertyAddressSite}
                    </p>
                  )}

                  {/* Optional Customer Phone Sub-Field inside 3.A */}
                  <div className="rounded-md border border-[#22C55E]/40 bg-white/60 p-3 space-y-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-3">
                        <span className="text-[11px] font-semibold text-[#111827]">
                          Customer Phone <span className="font-normal text-[#374151]">(optional suffix inside 3.A)</span>
                        </span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusSitePhoneFrom2D)}
                            disabled={isReadOnly || Boolean(fields.indusSitePhoneNA)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              const nextPhone = checked
                                ? fields.indusPersonMetPhoneNA
                                  ? ''
                                  : sanitizeIndusPhone(fields.indusPersonMetPhone || '')
                                : fields.indusSitePhone;
                              updateSection3({
                                indusSitePhoneFrom2D: checked,
                                indusSitePhoneEditOn: false,
                                indusSitePhone: nextPhone,
                              });
                            }}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Include Customer Phone from 2.D</span>
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        {!fields.indusSitePhoneNA && Boolean(fields.indusSitePhoneFrom2D) && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusSitePhoneEditOn)}
                            onToggle={(next) => updateSection3({ indusSitePhoneEditOn: next })}
                            showReset={
                              String(fields.indusSitePhone || '') !==
                              (fields.indusPersonMetPhoneNA
                                ? ''
                                : sanitizeIndusPhone(fields.indusPersonMetPhone || ''))
                            }
                            onReset={() =>
                              updateSection3({
                                indusSitePhoneEditOn: false,
                                indusSitePhone: fields.indusPersonMetPhoneNA
                                  ? ''
                                  : sanitizeIndusPhone(fields.indusPersonMetPhone || ''),
                              })
                            }
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for 3.A Customer Phone"
                          />
                        )}
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusSitePhoneNA)}
                            disabled={isReadOnly}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateSection3({
                                indusSitePhoneNA: checked,
                                indusSitePhoneEditOn: checked ? false : fields.indusSitePhoneEditOn,
                                indusSitePhone: checked ? '' : fields.indusSitePhone,
                              });
                            }}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>

                    <div className="max-w-xs">
                      <IndusPrefillFieldWrapper
                        id="indus-3a-phone"
                        locked={
                          !fields.indusSitePhoneNA &&
                          Boolean(fields.indusSitePhoneFrom2D) &&
                          (!fields.indusSitePhoneEditOn || isReadOnly)
                        }
                        editOn={
                          !fields.indusSitePhoneNA &&
                          Boolean(fields.indusSitePhoneFrom2D) &&
                          Boolean(fields.indusSitePhoneEditOn)
                        }
                        tooltip={
                          !fields.indusSitePhoneNA && fields.indusSitePhoneFrom2D
                            ? 'Prefill from section 2.D, "Name of the person met (With phone no)"'
                            : ''
                        }
                        showLockIcon={!fields.indusSitePhoneNA && Boolean(fields.indusSitePhoneFrom2D)}
                      >
                        <input
                          id="indus-3a-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={fields.indusSitePhoneNA ? 'N.A.' : fields.indusSitePhone || ''}
                          disabled={isReadOnly || Boolean(fields.indusSitePhoneNA)}
                          readOnly={
                            !fields.indusSitePhoneNA &&
                            Boolean(fields.indusSitePhoneFrom2D) &&
                            !fields.indusSitePhoneEditOn
                          }
                          title={fields.indusSitePhoneNA ? 'Marked as N.A.' : undefined}
                          placeholder="10-digit customer phone (optional)"
                          onChange={(e) =>
                            updateSection3({ indusSitePhone: sanitizeIndusPhone(e.target.value) })
                          }
                          className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            !fields.indusSitePhoneNA && fields.indusSitePhoneFrom2D ? 'pr-9' : ''
                          } ${
                            fields.indusSitePhoneNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : Boolean(fields.indusSitePhoneFrom2D) && !fields.indusSitePhoneEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : Boolean(fields.indusSitePhoneFrom2D) && Boolean(fields.indusSitePhoneEditOn)
                                  ? 'bg-white border-[#16A34A] text-[#111827]'
                                  : 'bg-white border-[#D1D5DB] text-[#111827]'
                          } ${section3Errors.indusSitePhone ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                      </IndusPrefillFieldWrapper>
                    </div>
                    {fields.indusSitePhoneNA && (
                      <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                    )}
                    {section3Errors.indusSitePhone && (
                      <p className="text-[11px] font-medium text-red-700">
                        {section3Errors.indusSitePhone}
                      </p>
                    )}
                    {!section3Errors.indusSitePhone && section3Warnings.indusSitePhone && (
                      <p className="text-[11px] font-medium text-amber-800">
                        {section3Warnings.indusSitePhone}
                      </p>
                    )}
                    <p className="text-[11px] text-[#374151]">
                      Export value (3.A):{' '}
                      <strong className="text-[#111827]">
                        {fields.indusPropertyAddressSite || '—'}
                      </strong>
                    </p>
                  </div>
                </div>

                {/* R016 - 3.B Address as per Legal document */}
                <div className="space-y-2 pt-2 border-t border-[#22C55E]/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="indus-3b"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">B</span>
                      Address as per Legal document (Sur.no/ Kh. no / Plot no)
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      {!fields.indusPropertyAddressLegalNA && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusLegalAddrSameAsSite)}
                            disabled={isReadOnly}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateSection3({
                                indusLegalAddrSameAsSite: checked,
                                indusPropertyAddressLegalEditOn: false,
                                indusPropertyAddressLegal: checked
                                  ? stripTrailingMobSuffix(fields.indusPropertyAddressSiteBase || '')
                                  : fields.indusPropertyAddressLegal,
                              });
                            }}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Same as Site Address (3.A)</span>
                        </label>
                      )}
                      {!fields.indusPropertyAddressLegalNA && Boolean(fields.indusLegalAddrSameAsSite) && (
                        <IndusEditSwitch
                          checked={Boolean(fields.indusPropertyAddressLegalEditOn)}
                          onToggle={(next) =>
                            updateSection3({ indusPropertyAddressLegalEditOn: next })
                          }
                          showReset={
                            String(fields.indusPropertyAddressLegal || '') !==
                            stripTrailingMobSuffix(fields.indusPropertyAddressSiteBase || '')
                          }
                          onReset={() =>
                            updateSection3({ indusPropertyAddressLegalEditOn: false })
                          }
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for Legal document address"
                        />
                      )}
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusPropertyAddressLegalNA)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateSection3({
                              indusPropertyAddressLegalNA: checked,
                              indusPropertyAddressLegalEditOn: checked
                                ? false
                                : fields.indusPropertyAddressLegalEditOn,
                              indusPropertyAddressLegal: checked ? 'N.A.' : '',
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                  </div>
                  <IndusPrefillFieldWrapper
                    id="indus-3b"
                    locked={
                      !fields.indusPropertyAddressLegalNA &&
                      Boolean(fields.indusLegalAddrSameAsSite) &&
                      (!fields.indusPropertyAddressLegalEditOn || isReadOnly)
                    }
                    editOn={
                      !fields.indusPropertyAddressLegalNA &&
                      Boolean(fields.indusLegalAddrSameAsSite) &&
                      Boolean(fields.indusPropertyAddressLegalEditOn)
                    }
                    tooltip={
                      !fields.indusPropertyAddressLegalNA && fields.indusLegalAddrSameAsSite
                        ? 'Prefill from section 3.A, "Address of Property (at site) i.e. Postal address with Pin-code & Phone no of customer"'
                        : ''
                    }
                    showLockIcon={
                      !fields.indusPropertyAddressLegalNA && Boolean(fields.indusLegalAddrSameAsSite)
                    }
                  >
                    <IndusAutoTextarea
                      id="indus-3b"
                      ariaLabel="Address as per Legal document"
                      minRows={3}
                      value={
                        fields.indusPropertyAddressLegalNA
                          ? 'N.A.'
                          : fields.indusPropertyAddressLegal || ''
                      }
                      disabled={isReadOnly || Boolean(fields.indusPropertyAddressLegalNA)}
                      readOnly={
                        !fields.indusPropertyAddressLegalNA &&
                        Boolean(fields.indusLegalAddrSameAsSite) &&
                        !fields.indusPropertyAddressLegalEditOn
                      }
                      placeholder="Enter address as per legal document (Sur.no / Kh. no / Plot no)"
                      onChange={(val) => updateSection3({ indusPropertyAddressLegal: val })}
                      className={`${
                        !fields.indusPropertyAddressLegalNA && fields.indusLegalAddrSameAsSite
                          ? 'pr-9'
                          : ''
                      } ${
                        fields.indusPropertyAddressLegalNA
                          ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                          : Boolean(fields.indusLegalAddrSameAsSite) &&
                              !fields.indusPropertyAddressLegalEditOn
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : Boolean(fields.indusLegalAddrSameAsSite) &&
                                Boolean(fields.indusPropertyAddressLegalEditOn)
                              ? 'bg-white border-[#16A34A] text-[#111827]'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                      } ${section3Errors.indusPropertyAddressLegal ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                    />
                  </IndusPrefillFieldWrapper>
                  {fields.indusPropertyAddressLegalNA && (
                    <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                  )}
                  {section3Errors.indusPropertyAddressLegal && (
                    <p className="text-[11px] font-medium text-red-700">
                      {section3Errors.indusPropertyAddressLegal}
                    </p>
                  )}
                </div>

                {/* R017 - 3.C Nearby landmark (Manual, Fixed-Size, optional N.A.) */}
                <div className="space-y-1.5 pt-2 border-t border-[#22C55E]/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="indus-3c"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">C</span>
                      Nearby landmark
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusNearbyLandmarkNA)}
                        disabled={isReadOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateField('indusNearbyLandmarkNA', checked);
                          updateField('indusNearbyLandmark', checked ? 'N.A.' : '');
                        }}
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <input
                    id="indus-3c"
                    type="text"
                    value={fields.indusNearbyLandmarkNA ? 'N.A.' : fields.indusNearbyLandmark || ''}
                    disabled={isReadOnly || Boolean(fields.indusNearbyLandmarkNA)}
                    title={fields.indusNearbyLandmarkNA ? 'Marked as N.A.' : undefined}
                    placeholder="Enter nearby landmark"
                    onChange={(e) => updateField('indusNearbyLandmark', e.target.value)}
                    className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                      fields.indusNearbyLandmarkNA
                        ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                        : 'bg-white border-[#D1D5DB] text-[#111827]'
                    } ${section3Errors.indusNearbyLandmark ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                  />
                  {fields.indusNearbyLandmarkNA && (
                    <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                  )}
                  {section3Errors.indusNearbyLandmark && (
                    <p className="text-[11px] font-medium text-red-700">
                      {section3Errors.indusNearbyLandmark}
                    </p>
                  )}
                </div>
              </div>
            </div>
          </Section>

          {/* Section 4: Document Details (Containers C05 & C06) */}
          <Section id="section-4" title="Document Details" number={4}>
            <div className="space-y-5">
              {/* Container C05: Plan & Permission Rows (A-C) — Light Yellow (#FEF08A / #EAB308) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-4"
                style={{
                  backgroundColor: '#FEF08A',
                  border: '1px solid #EAB308',
                  borderLeftWidth: '4px',
                }}
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 border-b border-[#EAB308]/40 pb-2">
                  <span className="text-sm font-bold text-[#111827] uppercase tracking-wider">
                    4. DOCUMENT DETAILS
                  </span>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusSingleApprovalRef)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection4({
                            indusSingleApprovalRef: e.target.checked,
                            indusBuildingDateNumberEditOn: false,
                            indusConstDateNumberEditOn: false,
                          })
                        }
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                      />
                      <span>Use single Approval Date &amp; Number across all provided rows</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusSeparateApprovalInputs)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection4({
                            indusSeparateApprovalInputs: e.target.checked,
                            indusLayoutDateNumberEditOn: false,
                            indusBuildingDateNumberEditOn: false,
                            indusConstDateNumberEditOn: false,
                          })
                        }
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                      />
                      <span>Use separate Date &amp; Letter No. helper inputs</span>
                    </label>
                  </div>
                </div>

                {/* Responsive 4-Column Table */}
                <div className="overflow-x-auto rounded-md border border-[#EAB308]/60 bg-white/75">
                  <table className="w-full text-left border-collapse min-w-[780px]">
                    <thead>
                      <tr className="bg-[#FEF9C3] border-b border-[#EAB308]/60 text-[11px] font-bold uppercase tracking-wider text-[#111827]">
                        <th className="p-2.5 border-r border-[#EAB308]/40 w-[22%]">Document Row</th>
                        <th className="p-2.5 border-r border-[#EAB308]/40 w-[13%]">Yes / No</th>
                        <th className="p-2.5 border-r border-[#EAB308]/40 w-[30%]">Approving Authority</th>
                        <th className="p-2.5 w-[35%]">Approval date &amp; Number</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#EAB308]/40 text-xs">
                      {(
                        [
                          {
                            letter: 'A',
                            label: 'Layout Plan Provided',
                            ynKey: 'indusLayoutPlanProvided',
                            authKey: 'indusLayoutAuthority',
                            authNAKey: 'indusLayoutAuthorityNA',
                            authEditKey: 'indusLayoutAuthorityEditOn',
                            authCMKey: 'indusLayoutAuthorityCustomMode',
                            authCTKey: 'indusLayoutAuthorityCustomText',
                            dateKey: 'indusLayoutDateNumber',
                            dateNAKey: 'indusLayoutDateNumberNA',
                            dateEditKey: 'indusLayoutDateNumberEditOn',
                            refNoKey: 'indusLayoutRefNo',
                            hDateKey: 'indusLayoutApprovalDate',
                          },
                          {
                            letter: 'B',
                            label: 'Building Plan Provided',
                            ynKey: 'indusBuildingPlanProvided',
                            authKey: 'indusBuildingAuthority',
                            authNAKey: 'indusBuildingAuthorityNA',
                            authEditKey: 'indusBuildingAuthorityEditOn',
                            authCMKey: 'indusBuildingAuthorityCustomMode',
                            authCTKey: 'indusBuildingAuthorityCustomText',
                            dateKey: 'indusBuildingDateNumber',
                            dateNAKey: 'indusBuildingDateNumberNA',
                            dateEditKey: 'indusBuildingDateNumberEditOn',
                            refNoKey: 'indusBuildingRefNo',
                            hDateKey: 'indusBuildingApprovalDate',
                          },
                          {
                            letter: 'C',
                            label: 'Construction permission',
                            ynKey: 'indusConstPermissionProvided',
                            authKey: 'indusConstAuthority',
                            authNAKey: 'indusConstAuthorityNA',
                            authEditKey: 'indusConstAuthorityEditOn',
                            authCMKey: 'indusConstAuthorityCustomMode',
                            authCTKey: 'indusConstAuthorityCustomText',
                            dateKey: 'indusConstDateNumber',
                            dateNAKey: 'indusConstDateNumberNA',
                            dateEditKey: 'indusConstDateNumberEditOn',
                            refNoKey: 'indusConstRefNo',
                            hDateKey: 'indusConstApprovalDate',
                          },
                        ] as const
                      ).map((r) => {
                        const yn = fields[r.ynKey] as '' | 'Yes' | 'No';
                        const isRowNo = yn === 'No';
                        const isA = r.letter === 'A';
                        const canInheritFromA = !isA && fields.indusLayoutPlanProvided === 'Yes';

                        const authNA = Boolean(fields[r.authNAKey]);
                        const dateNA = Boolean(fields[r.dateNAKey]);
                        const authEditOn = Boolean(fields[r.authEditKey]);
                        const dateEditOn = Boolean(fields[r.dateEditKey]);

                        const inheritsAuth =
                          canInheritFromA && !fields.indusLayoutAuthorityNA && yn === 'Yes';
                        const authLocked =
                          !authNA &&
                          (isA
                            ? !authEditOn
                            : inheritsAuth
                              ? !authEditOn
                              : false);
                        const authTooltip =
                          !authNA && inheritsAuth
                            ? 'Prefill from section 4.A, "Layout Plan Provided - Approving Authority"'
                            : '';

                        const inheritsSingleDate =
                          !isA &&
                          Boolean(fields.indusSingleApprovalRef) &&
                          canInheritFromA &&
                          !fields.indusLayoutDateNumberNA &&
                          yn === 'Yes';
                        const usesHelperDate =
                          Boolean(fields.indusSeparateApprovalInputs) &&
                          !dateNA &&
                          (isA || !inheritsSingleDate);
                        const dateLocked =
                          !dateNA &&
                          (inheritsSingleDate || usesHelperDate ? !dateEditOn : false);
                        const dateTooltip = dateNA
                          ? ''
                          : inheritsSingleDate
                            ? 'Prefill from section 4.A, "Layout Plan Provided - Approval date & Number"'
                            : usesHelperDate
                              ? 'Auto calculating from join("Vide letter no-", Ref No., ", ", Authority, ", Dated- ", Date[DD-MM-YYYY])'
                              : '';

                        return (
                          <tr key={r.letter} className="align-top">
                            {/* Document Row */}
                            <td className="p-2.5 border-r border-[#EAB308]/40 font-semibold text-[#111827]">
                              <span className="inline-block w-5 font-bold">{r.letter}</span>
                              {r.label}
                            </td>

                            {/* Yes / No Radio Group */}
                            <td className="p-2.5 border-r border-[#EAB308]/40">
                              <div className="flex flex-col gap-1.5">
                                <label className="inline-flex items-center gap-1.5 font-semibold text-[#111827] cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`indus-4-${r.letter}`}
                                    value="Yes"
                                    checked={yn === 'Yes'}
                                    disabled={isReadOnly}
                                    onChange={() =>
                                      updateSection4({
                                        [r.ynKey]: 'Yes',
                                        [r.authNAKey]: false,
                                        [r.dateNAKey]: false,
                                        [r.authKey]:
                                          isA && (!fields[r.authKey] || fields[r.authKey] === 'N.A.')
                                            ? INDUS_AUTHORITY_DEFAULT
                                            : fields[r.authKey] === 'N.A.'
                                              ? ''
                                              : fields[r.authKey],
                                        [r.dateKey]:
                                          fields[r.dateKey] === 'N.A.' ? '' : fields[r.dateKey],
                                      })
                                    }
                                    className="w-3.5 h-3.5 text-[#16A34A] focus:ring-[#16A34A]"
                                  />
                                  <span>Yes</span>
                                </label>
                                <label className="inline-flex items-center gap-1.5 font-semibold text-[#111827] cursor-pointer">
                                  <input
                                    type="radio"
                                    name={`indus-4-${r.letter}`}
                                    value="No"
                                    checked={yn === 'No'}
                                    disabled={isReadOnly}
                                    onChange={() =>
                                      updateSection4({
                                        [r.ynKey]: 'No',
                                        [r.authNAKey]: true,
                                        [r.dateNAKey]: true,
                                        [r.authEditKey]: false,
                                        [r.dateEditKey]: false,
                                        [r.authCMKey]: false,
                                      })
                                    }
                                    className="w-3.5 h-3.5 text-red-600 focus:ring-red-500"
                                  />
                                  <span>No</span>
                                </label>
                                {section4Errors[`row${r.letter}_yn`] && (
                                  <p className="text-[10px] font-medium text-red-700 leading-tight">
                                    {section4Errors[`row${r.letter}_yn`]}
                                  </p>
                                )}
                              </div>
                            </td>

                            {/* Approving Authority */}
                            <td className="p-2.5 border-r border-[#EAB308]/40 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                {(isA || inheritsAuth) && !authNA && !isRowNo && (
                                  <IndusEditSwitch
                                    checked={authEditOn}
                                    onToggle={(next) => updateSection4({ [r.authEditKey]: next })}
                                    showReset={
                                      isA
                                        ? fields[r.authKey] !== INDUS_AUTHORITY_DEFAULT ||
                                          Boolean(fields[r.authCMKey])
                                        : fields[r.authKey] !== fields.indusLayoutAuthority
                                    }
                                    onReset={() =>
                                      updateSection4({
                                        [r.authEditKey]: false,
                                        [r.authCMKey]: false,
                                        [r.authKey]: isA
                                          ? INDUS_AUTHORITY_DEFAULT
                                          : fields.indusLayoutAuthority,
                                      })
                                    }
                                    disabled={isReadOnly || authNA}
                                    ariaLabel={`Toggle edit for 4.${r.letter} Approving Authority`}
                                  />
                                )}
                                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none ml-auto">
                                  <input
                                    type="checkbox"
                                    checked={authNA}
                                    disabled={isReadOnly || isRowNo}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      updateSection4({
                                        [r.authNAKey]: checked,
                                        [r.authEditKey]: checked ? false : authEditOn,
                                        [r.authCMKey]: checked ? false : fields[r.authCMKey],
                                        [r.authKey]: checked ? 'N.A.' : '',
                                      });
                                    }}
                                    className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                                  />
                                  <span>N.A.</span>
                                </label>
                              </div>
                              {authNA ? (
                                <input
                                  type="text"
                                  value="N.A."
                                  disabled
                                  title="Marked as N.A."
                                  className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 text-sm text-[#6B7280] cursor-not-allowed"
                                />
                              ) : (
                                <IndusDropdownWithCustom
                                  id={`indus-4${r.letter}-auth`}
                                  ariaLabel={`4.${r.letter} Approving Authority`}
                                  value={fields[r.authKey] || ''}
                                  customMode={Boolean(fields[r.authCMKey])}
                                  customText={fields[r.authCTKey] || ''}
                                  options={INDUS_AUTHORITY_OPTIONS}
                                  locked={authLocked || isReadOnly}
                                  editOn={authEditOn && (isA || inheritsAuth)}
                                  tooltip={authTooltip}
                                  showLockIcon={isA || inheritsAuth}
                                  disabled={isReadOnly}
                                  placeholder="-- Select Authority --"
                                  hasError={Boolean(section4Errors[`row${r.letter}_auth`])}
                                  errorText={section4Errors[`row${r.letter}_auth`]}
                                  onSelectPreset={(preset) =>
                                    updateSection4({
                                      [r.authKey]: preset,
                                      [r.authCMKey]: false,
                                    })
                                  }
                                  onSelectCustom={() =>
                                    updateSection4({
                                      [r.authCMKey]: true,
                                      [r.authKey]: fields[r.authCTKey] || '',
                                    })
                                  }
                                  onCustomTextChange={(txt) =>
                                    updateSection4({
                                      [r.authCMKey]: true,
                                      [r.authCTKey]: txt,
                                      [r.authKey]: txt,
                                    })
                                  }
                                />
                              )}
                              {authNA && (
                                <p className="text-[10px] font-medium text-[#374151]">Marked as N.A.</p>
                              )}
                            </td>

                            {/* Approval date & Number */}
                            <td className="p-2.5 space-y-1.5">
                              <div className="flex flex-wrap items-center justify-between gap-1.5">
                                {(inheritsSingleDate || usesHelperDate) && !dateNA && !isRowNo && (
                                  <IndusEditSwitch
                                    checked={dateEditOn}
                                    onToggle={(next) => updateSection4({ [r.dateEditKey]: next })}
                                    showReset={dateEditOn}
                                    onReset={() => updateSection4({ [r.dateEditKey]: false })}
                                    disabled={isReadOnly || dateNA}
                                    ariaLabel={`Toggle edit for 4.${r.letter} Approval date & Number`}
                                  />
                                )}
                                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none ml-auto">
                                  <input
                                    type="checkbox"
                                    checked={dateNA}
                                    disabled={isReadOnly || isRowNo}
                                    onChange={(e) => {
                                      const checked = e.target.checked;
                                      updateSection4({
                                        [r.dateNAKey]: checked,
                                        [r.dateEditKey]: checked ? false : dateEditOn,
                                        [r.dateKey]: checked ? 'N.A.' : '',
                                      });
                                    }}
                                    className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                                  />
                                  <span>N.A.</span>
                                </label>
                              </div>

                              {usesHelperDate && !dateNA && (
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                  <input
                                    type="text"
                                    placeholder="Letter / Ref No."
                                    disabled={isReadOnly}
                                    value={fields[r.refNoKey] || ''}
                                    onChange={(e) =>
                                      updateSection4({ [r.refNoKey]: e.target.value })
                                    }
                                    className="w-full h-[34px] rounded-md border border-[#D1D5DB] bg-white px-2 text-xs text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                                  />
                                  <div>
                                    <input
                                      type="date"
                                      disabled={isReadOnly}
                                      max={toIndusISODate(fields.indusDateOfReport) || undefined}
                                      value={toIndusISODate(fields[r.hDateKey])}
                                      onChange={(e) =>
                                        updateSection4({ [r.hDateKey]: e.target.value })
                                      }
                                      className={`w-full h-[34px] rounded-md border bg-white px-2 text-xs text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                                        section4Errors[`row${r.letter}_hdate`]
                                          ? 'border-red-500 ring-1 ring-red-400'
                                          : 'border-[#D1D5DB]'
                                      }`.trim()}
                                    />
                                    {section4Errors[`row${r.letter}_hdate`] && (
                                      <p className="mt-0.5 text-[10px] font-medium text-red-700 leading-tight">
                                        {section4Errors[`row${r.letter}_hdate`]}
                                      </p>
                                    )}
                                  </div>
                                </div>
                              )}

                              <IndusPrefillFieldWrapper
                                id={`indus-4${r.letter}-date`}
                                locked={!dateNA && (dateLocked || isReadOnly)}
                                editOn={!dateNA && dateEditOn && (inheritsSingleDate || usesHelperDate)}
                                tooltip={dateTooltip}
                                showLockIcon={!dateNA && (inheritsSingleDate || usesHelperDate)}
                              >
                                <IndusAutoTextarea
                                  id={`indus-4${r.letter}-date`}
                                  ariaLabel={`4.${r.letter} Approval date & Number`}
                                  minRows={2}
                                  value={dateNA ? 'N.A.' : fields[r.dateKey] || ''}
                                  disabled={isReadOnly || dateNA}
                                  readOnly={!dateNA && dateLocked}
                                  placeholder="e.g. Vide letter no-738/ BP, BDA, Dated- 07-03-2009"
                                  onChange={(val) => updateSection4({ [r.dateKey]: val })}
                                  className={`text-xs ${
                                    !dateNA && (inheritsSingleDate || usesHelperDate) ? 'pr-8' : ''
                                  } ${
                                    dateNA
                                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                      : dateLocked
                                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                        : dateEditOn && (inheritsSingleDate || usesHelperDate)
                                          ? 'bg-white border-[#16A34A] text-[#111827]'
                                          : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  } ${section4Errors[`row${r.letter}_date`] ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                                />
                              </IndusPrefillFieldWrapper>
                              {dateNA && (
                                <p className="text-[10px] font-medium text-[#374151]">Marked as N.A.</p>
                              )}
                              {section4Errors[`row${r.letter}_date`] && (
                                <p className="text-[10px] font-medium text-red-700 leading-tight">
                                  {section4Errors[`row${r.letter}_date`]}
                                </p>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Container C06: Usage & Perused Documents (D-F) — Light Purple (#E9D5FF / #A855F7) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-4"
                style={{
                  backgroundColor: '#E9D5FF',
                  border: '1px solid #A855F7',
                  borderLeftWidth: '4px',
                }}
              >
                <div className="space-y-4">
                  {/* R022 - 4.D Type of approved usage as per plan */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-4d" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">D</span>
                        Type of approved usage as per plan
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusApprovedUsageNA)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateSection4({
                              indusApprovedUsageNA: checked,
                              indusApprovedUsageCustomMode: checked
                                ? false
                                : fields.indusApprovedUsageCustomMode,
                              indusApprovedUsage: checked ? 'N.A.' : '',
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                    <div className="w-full">
                      {fields.indusApprovedUsageNA ? (
                        <>
                          <input
                            type="text"
                            value="N.A."
                            disabled
                            title="Marked as N.A."
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 text-sm text-[#6B7280] cursor-not-allowed"
                          />
                          <p className="mt-1 text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                        </>
                      ) : (
                        <IndusDropdownWithCustom
                          id="indus-4d"
                          ariaLabel="Type of approved usage as per plan"
                          value={fields.indusApprovedUsage || ''}
                          customMode={Boolean(fields.indusApprovedUsageCustomMode)}
                          customText={fields.indusApprovedUsageCustomText || ''}
                          options={INDUS_USAGE_OPTIONS}
                          disabled={isReadOnly}
                          placeholder="-- Select Usage --"
                          hasError={Boolean(section4Errors.indusApprovedUsage)}
                          errorText={section4Errors.indusApprovedUsage}
                          onSelectPreset={(preset) =>
                            updateSection4({
                              indusApprovedUsage: preset,
                              indusApprovedUsageCustomMode: false,
                            })
                          }
                          onSelectCustom={() =>
                            updateSection4({
                              indusApprovedUsageCustomMode: true,
                              indusApprovedUsage: fields.indusApprovedUsageCustomText || '',
                            })
                          }
                          onCustomTextChange={(txt) =>
                            updateSection4({
                              indusApprovedUsageCustomMode: true,
                              indusApprovedUsageCustomText: txt,
                              indusApprovedUsage: txt,
                            })
                          }
                        />
                      )}
                    </div>
                  </div>

                  {/* R023 - 4.E Type of Usage at site */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="space-y-1.5 pt-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label htmlFor="indus-4e" className="text-xs sm:text-sm font-semibold text-[#111827]">
                          <span className="inline-block w-5 font-bold">E</span>
                          Type of Usage at site
                        </label>
                        <div className="flex items-center gap-2">
                          {!fields.indusUsageAtSiteNA && Boolean(fields.indusUsageSameAsApproved) && (
                            <IndusEditSwitch
                              checked={Boolean(fields.indusUsageAtSiteEditOn)}
                              onToggle={(next) =>
                                updateSection4({ indusUsageAtSiteEditOn: next })
                              }
                              showReset={
                                String(fields.indusUsageAtSite || '') !==
                                String(fields.indusApprovedUsage || '')
                              }
                              onReset={() =>
                                updateSection4({
                                  indusUsageAtSiteEditOn: false,
                                  indusUsageAtSiteCustomMode: false,
                                })
                              }
                              disabled={isReadOnly}
                              ariaLabel="Toggle edit for Type of Usage at site"
                            />
                          )}
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={Boolean(fields.indusUsageAtSiteNA)}
                              disabled={isReadOnly}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                updateSection4({
                                  indusUsageAtSiteNA: checked,
                                  indusUsageAtSiteEditOn: checked
                                    ? false
                                    : fields.indusUsageAtSiteEditOn,
                                  indusUsageAtSiteCustomMode: checked
                                    ? false
                                    : fields.indusUsageAtSiteCustomMode,
                                  indusUsageAtSite: checked ? 'N.A.' : '',
                                });
                              }}
                              className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                            />
                            <span>N.A.</span>
                          </label>
                        </div>
                      </div>
                      {!fields.indusUsageAtSiteNA && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none pl-5">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusUsageSameAsApproved)}
                            disabled={isReadOnly || Boolean(fields.indusApprovedUsageNA)}
                            onChange={(e) =>
                              updateSection4({
                                indusUsageSameAsApproved: e.target.checked,
                                indusUsageAtSiteEditOn: false,
                                indusUsageAtSiteCustomMode: false,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Same as approved usage (4.D)</span>
                        </label>
                      )}
                    </div>
                    <div className="w-full space-y-1">
                      {fields.indusUsageAtSiteNA ? (
                        <>
                          <input
                            type="text"
                            value="N.A."
                            disabled
                            title="Marked as N.A."
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 text-sm text-[#6B7280] cursor-not-allowed"
                          />
                          <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                        </>
                      ) : (
                        <IndusDropdownWithCustom
                          id="indus-4e"
                          ariaLabel="Type of Usage at site"
                          value={fields.indusUsageAtSite || ''}
                          customMode={Boolean(fields.indusUsageAtSiteCustomMode)}
                          customText={fields.indusUsageAtSiteCustomText || ''}
                          options={INDUS_USAGE_OPTIONS}
                          locked={
                            Boolean(fields.indusUsageSameAsApproved) &&
                            (!fields.indusUsageAtSiteEditOn || isReadOnly)
                          }
                          editOn={
                            Boolean(fields.indusUsageSameAsApproved) &&
                            Boolean(fields.indusUsageAtSiteEditOn)
                          }
                          tooltip={
                            fields.indusUsageSameAsApproved
                              ? 'Prefill from section 4.D, "Type of approved usage as per plan"'
                              : ''
                          }
                          showLockIcon={Boolean(fields.indusUsageSameAsApproved)}
                          disabled={isReadOnly}
                          placeholder="-- Select Usage --"
                          hasError={Boolean(section4Errors.indusUsageAtSite)}
                          errorText={section4Errors.indusUsageAtSite}
                          onSelectPreset={(preset) =>
                            updateSection4({
                              indusUsageAtSite: preset,
                              indusUsageAtSiteCustomMode: false,
                            })
                          }
                          onSelectCustom={() =>
                            updateSection4({
                              indusUsageAtSiteCustomMode: true,
                              indusUsageAtSite: fields.indusUsageAtSiteCustomText || '',
                            })
                          }
                          onCustomTextChange={(txt) =>
                            updateSection4({
                              indusUsageAtSiteCustomMode: true,
                              indusUsageAtSiteCustomText: txt,
                              indusUsageAtSite: txt,
                            })
                          }
                        />
                      )}
                      {section4Warnings.usageDeviation && (
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 border border-amber-400 text-amber-900 text-[11px] font-semibold">
                          <span>⚠</span>
                          <span>{section4Warnings.usageDeviation}</span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* R024 - 4.F List of property document produced for perusal */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start pt-2 border-t border-[#A855F7]/30">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-4f" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">F</span>
                        List of property document produced for perusal
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusDocListPerusalNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusDocListPerusalEditOn)}
                            onToggle={(next) =>
                              updateSection4({ indusDocListPerusalEditOn: next })
                            }
                            showReset={Boolean(fields.indusDocListPerusalEditOn)}
                            onReset={() => updateSection4({ indusDocListPerusalEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for list of property documents"
                          />
                        )}
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusDocListPerusalNA)}
                            disabled={isReadOnly}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateSection4({
                                indusDocListPerusalNA: checked,
                                indusDocListPerusalEditOn: checked
                                  ? false
                                  : fields.indusDocListPerusalEditOn,
                                indusDocListPerusal: checked ? 'N.A.' : '',
                              });
                            }}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>

                    <div className="w-full space-y-2.5">
                      {/* Multi-select checkbox chips */}
                      <div className="flex flex-wrap gap-2">
                        {INDUS_PERUSAL_DOCS_OPTIONS.map((doc) => {
                          const selectedDocs: string[] = Array.isArray(fields.indusSelectedPerusalDocs)
                            ? fields.indusSelectedPerusalDocs
                            : [];
                          const isChecked = selectedDocs.includes(doc);
                          return (
                            <label
                              key={doc}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors select-none ${
                                fields.indusDocListPerusalNA || isReadOnly
                                  ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                  : isChecked
                                    ? 'bg-[#7E22CE] border-[#6B21A8] text-white cursor-pointer'
                                    : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-purple-50 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isReadOnly || Boolean(fields.indusDocListPerusalNA)}
                                onChange={(e) => {
                                  const nextDocs = e.target.checked
                                    ? [...selectedDocs, doc]
                                    : selectedDocs.filter((x) => x !== doc);
                                  updateSection4({ indusSelectedPerusalDocs: nextDocs });
                                }}
                                className="sr-only"
                              />
                              <span>{doc}</span>
                            </label>
                          );
                        })}

                        {/* Other option */}
                        <label
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors select-none ${
                            fields.indusDocListPerusalNA || isReadOnly
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : fields.indusDocOtherChecked
                                ? 'bg-[#7E22CE] border-[#6B21A8] text-white cursor-pointer'
                                : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-purple-50 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusDocOtherChecked)}
                            disabled={isReadOnly || Boolean(fields.indusDocListPerusalNA)}
                            onChange={(e) =>
                              updateSection4({
                                indusDocOtherChecked: e.target.checked,
                                indusDocOtherText: e.target.checked ? fields.indusDocOtherText : '',
                              })
                            }
                            className="sr-only"
                          />
                          <span>Other</span>
                        </label>
                      </div>

                      {!fields.indusDocListPerusalNA && Boolean(fields.indusDocOtherChecked) && (
                        <div>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter other document name"
                            value={fields.indusDocOtherText || ''}
                            onChange={(e) =>
                              updateSection4({ indusDocOtherText: e.target.value })
                            }
                            className={`w-full h-[38px] rounded-md border bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              section4Errors.indusDocOtherText
                                ? 'border-red-500 ring-1 ring-red-400'
                                : 'border-[#D1D5DB]'
                            }`.trim()}
                          />
                          {section4Errors.indusDocOtherText && (
                            <p className="mt-1 text-[11px] font-medium text-red-700">
                              {section4Errors.indusDocOtherText}
                            </p>
                          )}
                        </div>
                      )}

                      <IndusPrefillFieldWrapper
                        id="indus-4f"
                        locked={
                          !fields.indusDocListPerusalNA &&
                          (!fields.indusDocListPerusalEditOn || isReadOnly)
                        }
                        editOn={
                          !fields.indusDocListPerusalNA &&
                          Boolean(fields.indusDocListPerusalEditOn)
                        }
                        tooltip={
                          fields.indusDocListPerusalNA
                            ? ''
                            : 'Auto calculating from join(selected checkboxes in section 4.F, ", " and " & ")'
                        }
                        showLockIcon={!fields.indusDocListPerusalNA}
                      >
                        <IndusAutoTextarea
                          id="indus-4f"
                          ariaLabel="List of property document produced for perusal"
                          minRows={2}
                          value={
                            fields.indusDocListPerusalNA
                              ? 'N.A.'
                              : fields.indusDocListPerusal || ''
                          }
                          disabled={isReadOnly || Boolean(fields.indusDocListPerusalNA)}
                          readOnly={
                            !fields.indusDocListPerusalNA &&
                            !fields.indusDocListPerusalEditOn
                          }
                          placeholder="Selected documents will auto-compose here"
                          onChange={(val) => updateSection4({ indusDocListPerusal: val })}
                          className={`${!fields.indusDocListPerusalNA ? 'pr-9' : ''} ${
                            fields.indusDocListPerusalNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusDocListPerusalEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          } ${section4Errors.indusDocListPerusal ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                      </IndusPrefillFieldWrapper>
                      {fields.indusDocListPerusalNA && (
                        <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                      )}
                      {section4Errors.indusDocListPerusal && (
                        <p className="text-[11px] font-medium text-red-700">
                          {section4Errors.indusDocListPerusal}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* Section 5: Physical Details */}
          <Section id="section-5" title="Physical Details" number={5}>
            <div className="space-y-6">
              {/* 5.A Boundaries Table */}
              <div>
                <h4 className="text-sm font-semibold text-slate-700 mb-2">5.A Boundaries on Site</h4>
                <div className="overflow-x-auto border rounded">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-100 border-b">
                      <tr>
                        <th className="p-2 text-left w-24">Direction</th>
                        <th className="p-2 text-left">As per Documents</th>
                        <th className="p-2 text-left">Actual at Site</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      <tr>
                        <td className="p-2 font-medium">East</td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundaryEastDoc} onChange={(e) => updateField('indusBoundaryEastDoc', e.target.value)} /></td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundaryEastSite} onChange={(e) => updateField('indusBoundaryEastSite', e.target.value)} /></td>
                      </tr>
                      <tr>
                        <td className="p-2 font-medium">West</td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundaryWestDoc} onChange={(e) => updateField('indusBoundaryWestDoc', e.target.value)} /></td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundaryWestSite} onChange={(e) => updateField('indusBoundaryWestSite', e.target.value)} /></td>
                      </tr>
                      <tr>
                        <td className="p-2 font-medium">North</td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundaryNorthDoc} onChange={(e) => updateField('indusBoundaryNorthDoc', e.target.value)} /></td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundaryNorthSite} onChange={(e) => updateField('indusBoundaryNorthSite', e.target.value)} /></td>
                      </tr>
                      <tr>
                        <td className="p-2 font-medium">South</td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundarySouthDoc} onChange={(e) => updateField('indusBoundarySouthDoc', e.target.value)} /></td>
                        <td className="p-2"><input type="text" className={inputCls} value={fields.indusBoundarySouthSite} onChange={(e) => updateField('indusBoundarySouthSite', e.target.value)} /></td>
                      </tr>
                    </tbody>
                  </table>
                </div>
              </div>

              {/* 5.B Boundaries Matching */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Boundaries Matching?">
                  <select
                    className={selectCls}
                    value={fields.indusBoundariesMatching}
                    onChange={(e) => updateField('indusBoundariesMatching', e.target.value)}
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                    <option value="Yes / No">Yes / No</option>
                  </select>
                </Field>
                <Field label="Boundaries Remarks">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.indusBoundariesRemarks}
                    onChange={(e) => updateField('indusBoundariesRemarks', e.target.value)}
                  />
                </Field>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Plot Details as per Document">
                  <input type="text" className={inputCls} value={fields.indusPlotDetailsDoc} onChange={(e) => updateField('indusPlotDetailsDoc', e.target.value)} />
                </Field>
                <Field label="Flat / Plot Demarcated at Site?">
                  <select className={selectCls} value={fields.indusPlotDemarcated} onChange={(e) => updateField('indusPlotDemarcated', e.target.value)}>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                    <option value="Yes / No">Yes / No</option>
                  </select>
                </Field>
                <Field label="Approved Land/Building Use">
                  <input type="text" className={inputCls} value={fields.indusApprovedLandUse} onChange={(e) => updateField('indusApprovedLandUse', e.target.value)} />
                </Field>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Infrastructure of Surrounding Area">
                  <input type="text" className={inputCls} value={fields.indusSurroundingInfrastructure} onChange={(e) => updateField('indusSurroundingInfrastructure', e.target.value)} />
                </Field>
                <Field label="Nature of Locality">
                  <input type="text" className={inputCls} value={fields.indusNatureOfLocality} onChange={(e) => updateField('indusNatureOfLocality', e.target.value)} />
                </Field>
                <Field label="Class of Locality">
                  <input type="text" className={inputCls} value={fields.indusClassOfLocality} onChange={(e) => updateField('indusClassOfLocality', e.target.value)} />
                </Field>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Field label="Property Location Limit">
                  <input type="text" className={inputCls} value={fields.indusPropertyLocationLimit} onChange={(e) => updateField('indusPropertyLocationLimit', e.target.value)} />
                </Field>
                <Field label="Distance from Indusind Office">
                  <input type="text" className={inputCls} value={fields.indusDistanceFromOffice} onChange={(e) => updateField('indusDistanceFromOffice', e.target.value)} />
                </Field>
                <Field label="Electricity Connection">
                  <input type="text" className={inputCls} value={fields.indusElectricityConnection} onChange={(e) => updateField('indusElectricityConnection', e.target.value)} />
                </Field>
                <Field label="Type of Property">
                  <input type="text" className={inputCls} value={fields.indusTypeOfProperty} onChange={(e) => updateField('indusTypeOfProperty', e.target.value)} />
                </Field>
              </div>

              {/* 5.M Floor-wise Description Table */}
              <div>
                <h4 className="text-sm font-semibold text-slate-700 mb-2">5.M Property Description (Floor-wise)</h4>
                <div className="overflow-x-auto border rounded">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-100 border-b">
                      <tr>
                        <th className="p-2 text-left">Floor</th>
                        <th className="p-2 text-left">No. of Rooms</th>
                        <th className="p-2 text-left">No. of Kitchens</th>
                        <th className="p-2 text-left">No. of Bathrooms</th>
                        <th className="p-2 text-left">No. of Hall</th>
                        <th className="p-2 text-left">Usage & Remarks</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y">
                      {(fields.indusFloorDescriptionItems || []).map((f: any, idx: number) => (
                        <tr key={idx}>
                          <td className="p-2 font-medium">{f.floor}</td>
                          <td className="p-2">
                            <input
                              type="text"
                              className={inputCls}
                              value={f.rooms}
                              onChange={(e) => {
                                const copy = [...fields.indusFloorDescriptionItems];
                                copy[idx].rooms = e.target.value;
                                updateField('indusFloorDescriptionItems', copy);
                              }}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              className={inputCls}
                              value={f.kitchens}
                              onChange={(e) => {
                                const copy = [...fields.indusFloorDescriptionItems];
                                copy[idx].kitchens = e.target.value;
                                updateField('indusFloorDescriptionItems', copy);
                              }}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              className={inputCls}
                              value={f.bathrooms}
                              onChange={(e) => {
                                const copy = [...fields.indusFloorDescriptionItems];
                                copy[idx].bathrooms = e.target.value;
                                updateField('indusFloorDescriptionItems', copy);
                              }}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              className={inputCls}
                              value={f.halls}
                              onChange={(e) => {
                                const copy = [...fields.indusFloorDescriptionItems];
                                copy[idx].halls = e.target.value;
                                updateField('indusFloorDescriptionItems', copy);
                              }}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              className={inputCls}
                              value={f.usage}
                              onChange={(e) => {
                                const copy = [...fields.indusFloorDescriptionItems];
                                copy[idx].usage = e.target.value;
                                updateField('indusFloorDescriptionItems', copy);
                              }}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                <Field label="Type of Structure">
                  <SelectWithCustom
                    multiple
                    className={inputCls}
                    value={fields.indusTypeOfStructure}
                    onChange={(val) => updateField('indusTypeOfStructure', val)}
                    options={STANDARD_STRUCTURE_OPTIONS}
                    includeNA
                  />
                </Field>
                <Field label="Interiors Finishing">
                  <input type="text" className={inputCls} value={fields.indusInteriorsFinishing} onChange={(e) => updateField('indusInteriorsFinishing', e.target.value)} />
                </Field>
                <Field label="Exteriors Finishing">
                  <input type="text" className={inputCls} value={fields.indusExteriorsFinishing} onChange={(e) => updateField('indusExteriorsFinishing', e.target.value)} />
                </Field>
                <Field label="Maintenance Level">
                  <input type="text" className={inputCls} value={fields.indusMaintenanceLevel} onChange={(e) => updateField('indusMaintenanceLevel', e.target.value)} />
                </Field>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Age of Property">
                  <UnitInput className={inputCls} value={fields.indusAgeOfProperty} onChange={(val) => updateField('indusAgeOfProperty', val)} suffix="Years" naToggle />
                </Field>
                <Field label="Residual Age (Years)">
                  <UnitInput className={inputCls} value={fields.indusResidualAge} onChange={(val) => updateField('indusResidualAge', val)} suffix="Years" naToggle />
                </Field>
                <Field label="Amenities">
                  <input type="text" className={inputCls} value={fields.indusAmenities} onChange={(e) => updateField('indusAmenities', e.target.value)} />
                </Field>
              </div>
            </div>
          </Section>

          {/* Section 6: Occupancy Details */}
          <Section id="section-6" title="Occupancy Details" number={6}>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <Field label="Status of Occupancy">
                <input type="text" className={inputCls} value={fields.indusOccupancyStatus} onChange={(e) => updateField('indusOccupancyStatus', e.target.value)} />
              </Field>
              <Field label="Occupied By">
                <input type="text" className={inputCls} value={fields.indusOccupiedBy} onChange={(e) => updateField('indusOccupiedBy', e.target.value)} />
              </Field>
              <Field label="Relationship with Customer">
                <input type="text" className={inputCls} value={fields.indusRelationshipOccupant} onChange={(e) => updateField('indusRelationshipOccupant', e.target.value)} />
              </Field>
              <Field label="Occupied Since">
                <input type="text" className={inputCls} value={fields.indusOccupantSince} onChange={(e) => updateField('indusOccupantSince', e.target.value)} />
              </Field>
              <Field label="Completion Status (%)">
                <input type="text" className={inputCls} value={fields.indusCompletionStatus} onChange={(e) => updateField('indusCompletionStatus', e.target.value)} />
              </Field>
              <Field label="Rental Value">
                <UnitInput className={inputCls} value={fields.indusRentalValue} onChange={(val) => updateField('indusRentalValue', val)} prefix="Rs." suffix="/Month" naToggle />
              </Field>
            </div>
          </Section>

          {/* Section 7: Specific Comments */}
          <Section id="section-7" title="Specific Comments" number={7}>
            <Field label="Detailed Comments & Technical Observations">
              <textarea
                rows={3}
                className={`${inputCls} text-justify`}
                value={fields.indusSpecificComments}
                onChange={(e) => updateField('indusSpecificComments', e.target.value)}
              />
            </Field>
          </Section>

          {/* Section 8: Valuation */}
          <Section id="section-8" title="Valuation & Calculations" number={8}>
            <div className="space-y-6">
              <div className="flex items-center gap-4 border-b pb-3">
                <label className="text-sm font-semibold text-slate-700">Valuation Mode:</label>
                <div className="flex gap-4">
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input
                      type="radio"
                      name="valMode"
                      value="land_building"
                      checked={fields.indusValuationMode === 'land_building'}
                      onChange={() => updateField('indusValuationMode', 'land_building')}
                    />
                    8.a Row house / Bungalow / Land & Building
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer text-sm">
                    <input
                      type="radio"
                      name="valMode"
                      value="flat"
                      checked={fields.indusValuationMode === 'flat'}
                      onChange={() => updateField('indusValuationMode', 'flat')}
                    />
                    8.b Flat / Shop (UDS / Super Built-up)
                  </label>
                </div>
              </div>

              {/* 8.a Land & Building Table */}
              {fields.indusValuationMode === 'land_building' && (
                <div className="space-y-4">
                  <h4 className="text-sm font-semibold text-slate-700">8.a Land & Building Construction Valuation</h4>

                  {/* Land Component */}
                  <div className="border p-4 rounded bg-slate-50 space-y-3">
                    <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600">Land Valuation</h5>
                    <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
                      <Field label="Land Area (Sq.ft.)">
                        <UnitInput
                          className={inputCls}
                          value={fields.indusValuationLandAreaAct}
                          onChange={(val) => updateField('indusValuationLandAreaAct', val)}
                          suffix="Sq.ft."
                          naToggle
                        />
                      </Field>
                      <Field label="Adopted Rate (Rs.)">
                        <UnitInput
                          className={inputCls}
                          value={fields.indusLandRateAdopted}
                          onChange={(val) => updateField('indusLandRateAdopted', val)}
                          prefix="Rs."
                          naToggle
                        />
                      </Field>
                      <Field label="Rate Unit">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.indusLandRateUnit}
                          onChange={(e) => updateField('indusLandRateUnit', e.target.value)}
                        />
                      </Field>
                      <Field label="Total Land Value (Auto)">
                        <input
                          type="text"
                          className={`${inputCls} font-bold bg-slate-100`}
                          value={isLandNA ? 'NA' : `Rs.${formatIndianCurrency(calculatedLandValue)}/-`}
                          readOnly
                        />
                      </Field>
                    </div>
                  </div>

                  {/* Building Component Table */}
                  <div className="border p-4 rounded bg-slate-50 space-y-3">
                    <div className="flex justify-between items-center">
                      <h5 className="text-xs font-bold uppercase tracking-wider text-slate-600">Building Floor Breakdown</h5>
                    </div>
                    <div className="overflow-x-auto border rounded">
                      <table className="w-full text-sm">
                        <thead className="bg-slate-100 border-b">
                          <tr>
                            <th className="p-2 text-left">Floor / Item</th>
                            <th className="p-2 text-left">Approved Area (Sq.ft.)</th>
                            <th className="p-2 text-left">Actual Area (Sq.ft.)</th>
                            <th className="p-2 text-left">Rate (Per Sq.ft.)</th>
                            <th className="p-2 text-left">Total (Rs.)</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y">
                          {(fields.indusBldgValueRows || []).map((row: any, idx: number) => {
                            const rowNA = isNAVal(row.actArea) || isNAVal(row.rate);
                            const rowTot = rowNA ? 0 : Math.round((parseSafeFloat(row.actArea) || 0) * (parseSafeFloat(row.rate) || 0));
                            return (
                              <tr key={idx}>
                                <td className="p-2 font-medium">{row.desc}</td>
                                <td className="p-2">
                                  <UnitInput
                                    className={inputCls}
                                    inputClassName="font-mono"
                                    value={row.appArea}
                                    onChange={(val) => {
                                      const copy = [...fields.indusBldgValueRows];
                                      copy[idx].appArea = val;
                                      updateField('indusBldgValueRows', copy);
                                    }}
                                    naToggle
                                  />
                                </td>
                                <td className="p-2">
                                  <UnitInput
                                    className={inputCls}
                                    inputClassName="font-mono"
                                    value={row.actArea}
                                    onChange={(val) => {
                                      const copy = [...fields.indusBldgValueRows];
                                      copy[idx].actArea = val;
                                      copy[idx].total = (isNAVal(val) || isNAVal(row.rate))
                                        ? 'NA'
                                        : String(Math.round((parseSafeFloat(val) || 0) * (parseSafeFloat(row.rate) || 0)));
                                      updateField('indusBldgValueRows', copy);
                                    }}
                                    naToggle
                                  />
                                </td>
                                <td className="p-2">
                                  <UnitInput
                                    className={inputCls}
                                    inputClassName="font-mono"
                                    value={row.rate}
                                    onChange={(val) => {
                                      const copy = [...fields.indusBldgValueRows];
                                      copy[idx].rate = val;
                                      copy[idx].total = (isNAVal(row.actArea) || isNAVal(val))
                                        ? 'NA'
                                        : String(Math.round((parseSafeFloat(row.actArea) || 0) * (parseSafeFloat(val) || 0)));
                                      updateField('indusBldgValueRows', copy);
                                    }}
                                    naToggle
                                  />
                                </td>
                                <td className="p-2 font-semibold font-mono">
                                  {rowNA ? 'NA' : `Rs. ${formatIndianCurrency(rowTot)}/-`}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2">
                      <Field label="Total Construction Cost">
                        <input
                          type="text"
                          className={`${inputCls} font-bold bg-slate-100`}
                          value={isBldgNA ? 'NA' : `Rs.${formatIndianCurrency(totalConstCost)}/-`}
                          readOnly
                        />
                      </Field>
                      <Field label="Depreciation (%)">
                        <UnitInput
                          className={inputCls}
                          suffix="%"
                          value={fields.indusDepreciationPct}
                          onChange={(val) => updateField('indusDepreciationPct', val)}
                          naToggle
                        />
                      </Field>
                      <Field label="Net Value of Construction">
                        <input
                          type="text"
                          className={`${inputCls} font-bold bg-slate-100`}
                          value={isBldgNA ? 'NA' : `Rs.${formatIndianCurrency(netConstValue)}/-`}
                          readOnly
                        />
                      </Field>
                    </div>
                  </div>

                  {/* Total FMV Highlight Banner */}
                  <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-lg space-y-2">
                    <div className="flex justify-between items-center">
                      <span className="text-sm font-bold text-emerald-800">
                        Total Fair Market Value (Land + Building):
                      </span>
                      <span className="text-xl font-extrabold text-emerald-900">
                        {isBothLBNA ? 'NA' : `Rs.${formatIndianCurrency(totalFMV)}/-`}
                      </span>
                    </div>
                    <p className="text-xs font-medium text-emerald-700 italic">
                      {isBothLBNA ? 'Not Applicable (NA)' : rupeesInWords(totalFMV)}
                    </p>
                  </div>
                </div>
              )}

              {/* 8.b Flat / Shop Table */}
              {fields.indusValuationMode === 'flat' && (
                <div className="space-y-4 border p-4 rounded bg-slate-50">
                  <h4 className="text-sm font-semibold text-slate-700">8.b Flat / Shop Valuation Details</h4>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <Field label="Land Area / UDS">
                      <UnitInput className={inputCls} value={fields.indusFlatAct_UDS} onChange={(val) => updateField('indusFlatAct_UDS', val)} suffix="Sq.ft." naToggle />
                    </Field>
                    <Field label="Built-up Area (Measured)">
                      <UnitInput className={inputCls} value={fields.indusFlatAct_BUA} onChange={(val) => updateField('indusFlatAct_BUA', val)} suffix="Sq.ft." naToggle />
                    </Field>
                    <Field label="Super Built-up Area">
                      <UnitInput className={inputCls} value={fields.indusFlatAct_SBUA} onChange={(val) => updateField('indusFlatAct_SBUA', val)} suffix="Sq.ft." naToggle />
                    </Field>
                    <Field label="Prevailing Market Rate">
                      <UnitInput className={inputCls} value={fields.indusFlatPrevailingRate} onChange={(val) => updateField('indusFlatPrevailingRate', val)} prefix="Rs." suffix="/Sq.ft." naToggle />
                    </Field>
                    <Field label="FMV of Flat (Rs.)">
                      <UnitInput className={inputCls} value={fields.indusFlatFMV} onChange={(val) => updateField('indusFlatFMV', val)} prefix="Rs." naToggle />
                    </Field>
                    <Field label="FMV of Terrace (Rs.)">
                      <UnitInput className={inputCls} value={fields.indusTerraceFMV} onChange={(val) => updateField('indusTerraceFMV', val)} prefix="Rs." naToggle />
                    </Field>
                  </div>
                </div>
              )}

              <Field label="Valuation Remarks">
                <input type="text" className={inputCls} value={fields.indusValuationRemarks} onChange={(e) => updateField('indusValuationRemarks', e.target.value)} />
              </Field>
            </div>
          </Section>

          {/* Section 9: Deviations */}
          <Section id="section-9" title="Deviation Details" number={9}>
            <div className="space-y-4">
              <div className="overflow-x-auto border rounded">
                <table className="w-full text-sm">
                  <thead className="bg-slate-100 border-b">
                    <tr>
                      <th className="p-2 text-left">Detail</th>
                      <th className="p-2 text-left">As Per Approved</th>
                      <th className="p-2 text-left">As Per Site</th>
                      <th className="p-2 text-left">Deviation</th>
                      <th className="p-2 text-left">% of Deviation</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {(fields.indusDeviationRows || []).map((d: any, idx: number) => (
                      <tr key={idx}>
                        <td className="p-2 font-medium">{d.detail}</td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={d.app}
                            onChange={(e) => {
                              const copy = [...fields.indusDeviationRows];
                              copy[idx].app = e.target.value;
                              updateField('indusDeviationRows', copy);
                            }}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={d.site}
                            onChange={(e) => {
                              const copy = [...fields.indusDeviationRows];
                              copy[idx].site = e.target.value;
                              updateField('indusDeviationRows', copy);
                            }}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={d.dev}
                            onChange={(e) => {
                              const copy = [...fields.indusDeviationRows];
                              copy[idx].dev = e.target.value;
                              updateField('indusDeviationRows', copy);
                            }}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={d.pct}
                            onChange={(e) => {
                              const copy = [...fields.indusDeviationRows];
                              copy[idx].pct = e.target.value;
                              updateField('indusDeviationRows', copy);
                            }}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Field label="Setback Plan Note">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.indusSetbackPlanNote}
                  onChange={(e) => updateField('indusSetbackPlanNote', e.target.value)}
                />
              </Field>
            </div>
          </Section>

          {/* Section 10: Remarks & Declaration */}
          <Section id="section-10" title="Declaration & Signature" number={10}>
            <div className="space-y-4">
              <Field label="Synthesized Remarks">
                <textarea
                  rows={4}
                  className={`${inputCls} text-justify`}
                  value={fields.indusSynthesizedRemarks}
                  onChange={(e) => updateField('indusSynthesizedRemarks', e.target.value)}
                />
              </Field>

              <div className="border p-4 rounded bg-slate-50 space-y-2 text-sm text-slate-700 leading-relaxed text-justify">
                <p className="font-semibold">I/We hereby declare that :</p>
                <p>(1) The property was inspected by me/us</p>
                <p>(2) I/We have no direct or Indirect Interest in the property valued</p>
                <p>(3) The information furnished above is true and correct to my/our knowledge</p>
                <p className="font-bold text-slate-900">
                  (4) Total Fair Market Value of the property is {fields.indusTotalFMVLandBldg || `Rs.${formatIndianCurrency(totalFMV)}/-`}
                </p>
                <p className="italic text-slate-600 font-medium">
                  {fields.indusFMVWords || `(${rupeesInWords(totalFMV)})`}
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2">
                <Field label="Valuation Place">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.indusValuationPlace}
                    onChange={(e) => updateField('indusValuationPlace', e.target.value)}
                  />
                </Field>
                <Field label="Signature Date">
                  <BaseDateInput
                    value={fields.indusDateOfReport}
                    onChange={(val) => updateField('indusDateOfReport', val)}
                  />
                </Field>
              </div>
            </div>
          
            <SignatureStampControl
              fields={fields}
              handleChange={updateField}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
            />
          </Section>

          {/* SECTION 11: Documents */}
          <BaseDocumentsSection
            title="Documents" sectionNumber={11}
            sectionId="section-documents"
            isReadOnly={isReadOnly}
            {...getDocumentSectionProps(fields)}
          />

          {/* SECTION 12: Maps */}
          <BaseMapsSection
            title="Maps" sectionNumber={12}
            sectionId="section-maps"
            latitude={fields.latitude}
            longitude={fields.longitude}
            technicalAddress={fields.indusPropertyAddressSite || ''}
            propertyAddress={fields.indusPropertyAddressLegal || ''}
            isReadOnly={isReadOnly}
            {...getMapSectionProps(fields)}
          />

          {/* SECTION 13: Property Photographs */}
          <BasePhotographsSection
            title="Photographs" sectionNumber={13}
            sectionId="section-photos"
            isReadOnly={isReadOnly}
            bucketCount={bucketImages?.length || 0}
            onOpenBucketPicker={() => setShowBucketModal(true)}
            {...getPhotoSectionProps(fields)}
          />

          {/* STANDARDIZED ACTION BAR */}
          <ReportActionBar
            isReadOnly={isReadOnly}
            userRole={userRole}
            autoSaveStatus={autoSaveStatus}
            message={message}
            loading={saving || submitting || previewing || docUploading || !!mapUploading || photoUploading}
            onSaveDraft={handleSaveDraft}
            onSubmit={handleSubmit}
            onPreviewPDF={handlePreviewPDF}
            onDownloadPDF={handleDownloadPDF}
          />
        </div>

        {/* Floating Navigator */}
        <FloatingNavigator sections={navSections} />
      </div>


      {/* Cloud Photo Bucket Picker Modal */}
      {showBucketModal && (
        <BasePhotoBucketModal
          isOpen={showBucketModal}
          bucketImages={bucketImages}
          mode="propertyImages"
          onClose={() => setShowBucketModal(false)}
          onConfirm={(selectedUrls: string[]) => {
            setFields((prev: any) => ({
              ...prev,
              propertyImages: [...(prev.propertyImages || []), ...selectedUrls],
              propertyImageNames: [
                ...(prev.propertyImageNames || []),
                ...selectedUrls.map((_, i) => `Photograph ${(prev.propertyImages?.length || 0) + i + 1}`),
              ],
            }));
            setShowBucketModal(false);
          }}
        />
      )}
    </div>
  );
}
