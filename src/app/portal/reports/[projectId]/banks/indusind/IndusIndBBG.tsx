'use client';
/* eslint-disable @typescript-eslint/no-explicit-any -- dynamic JSON report draft schema shared across bank builders */

import { sanitizeFilenameCode } from '@/lib/utils';

import React, { useState, useEffect, useMemo, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Lock,
  LockOpen,
  RotateCcw,
  MapPin,
  Navigation,
  Search,
  Upload,
  RefreshCw,
  ArrowLeftRight,
  ZoomIn,
  ZoomOut,
  Trash2,
  ArrowUp,
  ArrowDown,
  RotateCw,
  GripVertical,
  Image as ImageIcon,
  PenTool,
} from 'lucide-react';
import { saveReportDraft, submitReportForVerification } from '@/app/actions/project';
import {
  getEarliestFieldVisit,
  BankReportHeader,
  Section,
  FloatingNavigator,
  ReportActionBar,
  NavItem,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotoBucketModal,
  fetchBytes,
  EarliestFieldVisitBadge,
  resolveReportService,
  resolveReportSubject,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  uploadReportMediaFiles,
} from '../BaseBankReportComponents';
import { rupeesInWords, formatIndianCurrency } from '@/lib/numberToWords';
import { BankConfig } from '@/lib/bank-fields';
import { PDFIndusIndBBGRenderer } from '@/lib/banks/pdf-indusind-bbg-renderer';
import { DEFAULT_VALUER_SIGNATURE, DEFAULT_VALUER_STAMP } from '@/lib/valuer-defaults';

// ─────────────────────────────────────────────────────────────────────────────
// Section 1 Constants (Exact source-sheet labels & presets, U+2013 en-dash)
// ─────────────────────────────────────────────────────────────────────────────
const INDUS_BBG_REPORT_TITLE_DEFAULT = 'Valuation Report for BBG – INDUSIND BANK LTD.';
const INDUS_BBG_REPORT_TITLE_OPTIONS = [
  'Valuation Report for BBG – INDUSIND BANK LTD.',
  'Valuation Report for LAP – INDUSIND BANK LTD.',
  'Valuation Report for HL – INDUSIND BANK LTD.',
  'Valuation Report for BL – INDUSIND BANK LTD.',
] as const;

const INDUS_BBG_REQUESTED_BY_DEFAULT = 'Indusind Bank Ltd.';
const INDUS_BBG_REQUESTED_BY_OPTIONS = [
  'Indusind Bank Ltd.',
  'IndusInd Bank Ltd. – Branch',
] as const;

const INDUS_BBG_OCCUPIED_BY_OPTIONS = ['Vacant', 'Owner', 'Tenant', 'Mixed'] as const;

const INDUS_BBG_PURPOSE_DEFAULT = 'To assess fair market value for collateral security';
const INDUS_BBG_PURPOSE_OPTIONS = [
  'To assess fair market value for collateral security',
  'Loan Against Property (LAP)',
  'Home Loan / Mortgage',
  'Balance Transfer / Top-up',
  'Purchase / Resale',
] as const;

const INDUS_BBG_SIGNING_VALUER_DEFAULT = 'Er. Satyajit Mohanty';
const INDUS_BBG_SIGNING_VALUER_OPTIONS = ['Er. Satyajit Mohanty'] as const;

// Section 3 (C04) Indian State options for optional structured address helper
const INDUS_BBG_STATE_OPTIONS = [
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
function composeIndusBbgStructuredAddress(parts: {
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
function formatIndusBbgSiteAddressExport(
  baseAddr: string,
  includeFrom2D: boolean,
  phoneNA: boolean,
  phone: string
): string {
  const cleanBase = stripTrailingMobSuffix(baseAddr);
  if (phoneNA) return cleanBase;
  const cleanPhone = sanitizeIndusBbgPhone(phone || '');
  if ((includeFrom2D || cleanPhone) && cleanPhone) {
    return cleanBase ? `${cleanBase}, Mob- ${cleanPhone}` : `Mob- ${cleanPhone}`;
  }
  return cleanBase;
}

/** Single-pass helper to derive synced 3.A & 3.B values whenever 3.A base, helper fields, or phone change */
function computeSyncedSection3State(nextState: Record<string, any>) {
  const helperComposed = composeIndusBbgStructuredAddress({
    khata: nextState.indusBbgAddrKhataNo,
    plot: nextState.indusBbgAddrPlotNo,
    scheme: nextState.indusBbgAddrScheme,
    house: nextState.indusBbgAddrHouseNo,
    mouza: nextState.indusBbgAddrMouza,
    tahasil: nextState.indusBbgAddrTahasil,
    ps: nextState.indusBbgAddrPS,
    dist: nextState.indusBbgAddrDist,
    state: nextState.indusBbgAddrState,
    pin: nextState.indusBbgAddrPin,
  });

  const siteBase =
    nextState.indusBbgSiteAddrUseHelper && !nextState.indusBbgSiteAddrEditOn
      ? helperComposed
      : String(nextState.indusBbgPropertyAddressSiteBase ?? '');

  const siteExport = formatIndusBbgSiteAddressExport(
    siteBase,
    Boolean(nextState.indusBbgSitePhoneFrom2D),
    Boolean(nextState.indusBbgSitePhoneNA),
    String(nextState.indusBbgSitePhone ?? '')
  );

  const legalAddr =
    !nextState.indusBbgPropertyAddressLegalNA &&
    nextState.indusBbgLegalAddrSameAsSite &&
    !nextState.indusBbgPropertyAddressLegalEditOn
      ? stripTrailingMobSuffix(siteBase)
      : nextState.indusBbgPropertyAddressLegalNA
        ? 'N.A.'
        : String(nextState.indusBbgPropertyAddressLegal ?? '');

  return {
    indusBbgPropertyAddressSiteBase: siteBase,
    indusBbgPropertyAddressSite: siteExport,
    indusBbgPropertyAddressLegal: legalAddr,
  };
}

/** Normalize any incoming date string (DD/MM/YYYY or YYYY-MM-DD) to ISO YYYY-MM-DD */
function toIndusBbgISODate(val: unknown): string {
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
const INDUS_BBG_AUTHORITY_DEFAULT = 'BDA,Bhubaneswar';
const INDUS_BBG_AUTHORITY_OPTIONS = [
  'BDA,Bhubaneswar',
  'BMC, Bhubaneswar',
  'CDA, Cuttack',
  'CMC, Cuttack',
  'PKDA',
  'Municipality',
  'NAC',
  'Gram Panchayat',
] as const;

const INDUS_BBG_USAGE_OPTIONS = ['Residential', 'Commercial', 'Industrial'] as const;

const INDUS_BBG_PERUSAL_DOCS_OPTIONS = [
  'Copy of Sale Deed',
  'Approved Building Plan',
  'Layout Plan',
  'ROR / Patta',
  'Encumbrance Certificate (EC)',
  'Tax Receipt',
  'Allotment Letter',
  'Gift / Partition Deed',
] as const;

function formatIndusBbgDateDMY(iso: string): string {
  const clean = toIndusBbgISODate(iso);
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

function composeIndusBbgApprovalRef(refNo: string, authority: string, dateISO: string): string {
  const parts: string[] = [];
  const r = String(refNo ?? '').trim();
  const a = getShortAuthorityLabel(authority);
  const d = formatIndusBbgDateDMY(dateISO);
  if (r) parts.push(`Vide letter no-${r}`);
  if (a) parts.push(a);
  if (d) parts.push(`Dated- ${d}`);
  return parts.join(', ');
}

function composeIndusBbgDocList(selected: string[], includeOther: boolean, otherText: string): string {
  const items = selected.filter(Boolean).map((s) => s.trim()).filter(Boolean);
  if (includeOther && String(otherText ?? '').trim()) {
    items.push(String(otherText).trim());
  }
  if (items.length === 0) return '';
  if (items.length === 1) return items[0];
  if (items.length === 2) return `${items[0]} & ${items[1]}`;
  return `${items.slice(0, -1).join(', ')} & ${items[items.length - 1]}`;
}

function normalizeIndusBbgYesNo(v: unknown): '' | 'Yes' | 'No' {
  const s = String(v ?? '').trim();
  if (s === 'Yes') return 'Yes';
  if (s === 'No') return 'No';
  return '';
}

function normalizeIndusBbgUsagePreset(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s || /^residential\s*\/\s*commercial\s*\/\s*industrial$/i.test(s)) return '';
  return s;
}

/** Single-pass sync for Section 4 (C05 plan/permission rows + C06 usage & perusal docs) */
function computeSyncedSection4State(next: Record<string, any>) {
  const aYN = normalizeIndusBbgYesNo(next.indusBbgLayoutPlanProvided);
  const bYN = normalizeIndusBbgYesNo(next.indusBbgBuildingPlanProvided);
  const cYN = normalizeIndusBbgYesNo(next.indusBbgConstPermissionProvided);

  const aAuthNA = aYN === 'No' ? true : Boolean(next.indusBbgLayoutAuthorityNA);
  const aDateNA = aYN === 'No' ? true : Boolean(next.indusBbgLayoutDateNumberNA);
  const aAuth = aAuthNA ? 'N.A.' : String(next.indusBbgLayoutAuthority ?? '');
  const aDate = aDateNA
    ? 'N.A.'
    : next.indusBbgSeparateApprovalInputs && !next.indusBbgLayoutDateNumberEditOn
      ? composeIndusBbgApprovalRef(next.indusBbgLayoutRefNo, aAuth, next.indusBbgLayoutApprovalDate)
      : String(next.indusBbgLayoutDateNumber ?? '');

  const canInheritFromA = aYN === 'Yes';

  const bAuthNA = bYN === 'No' ? true : Boolean(next.indusBbgBuildingAuthorityNA);
  const bDateNA = bYN === 'No' ? true : Boolean(next.indusBbgBuildingDateNumberNA);
  const bAuth = bAuthNA
    ? 'N.A.'
    : canInheritFromA && !aAuthNA && bYN === 'Yes' && !next.indusBbgBuildingAuthorityEditOn
      ? aAuth
      : String(next.indusBbgBuildingAuthority ?? '');
  const bDate = bDateNA
    ? 'N.A.'
    : next.indusBbgSingleApprovalRef && canInheritFromA && !aDateNA && bYN === 'Yes' && !next.indusBbgBuildingDateNumberEditOn
      ? aDate
      : next.indusBbgSeparateApprovalInputs && !next.indusBbgSingleApprovalRef && !next.indusBbgBuildingDateNumberEditOn
        ? composeIndusBbgApprovalRef(next.indusBbgBuildingRefNo, bAuth, next.indusBbgBuildingApprovalDate)
        : String(next.indusBbgBuildingDateNumber ?? '');

  const cAuthNA = cYN === 'No' ? true : Boolean(next.indusBbgConstAuthorityNA);
  const cDateNA = cYN === 'No' ? true : Boolean(next.indusBbgConstDateNumberNA);
  const cAuth = cAuthNA
    ? 'N.A.'
    : canInheritFromA && !aAuthNA && cYN === 'Yes' && !next.indusBbgConstAuthorityEditOn
      ? aAuth
      : String(next.indusBbgConstAuthority ?? '');
  const cDate = cDateNA
    ? 'N.A.'
    : next.indusBbgSingleApprovalRef && canInheritFromA && !aDateNA && cYN === 'Yes' && !next.indusBbgConstDateNumberEditOn
      ? aDate
      : next.indusBbgSeparateApprovalInputs && !next.indusBbgSingleApprovalRef && !next.indusBbgConstDateNumberEditOn
        ? composeIndusBbgApprovalRef(next.indusBbgConstRefNo, cAuth, next.indusBbgConstApprovalDate)
        : String(next.indusBbgConstDateNumber ?? '');

  const approvedUsageNA = Boolean(next.indusBbgApprovedUsageNA);
  const approvedUsage = approvedUsageNA ? 'N.A.' : String(next.indusBbgApprovedUsage ?? '');
  const usageSiteNA = Boolean(next.indusBbgUsageAtSiteNA);
  const usageSite = usageSiteNA
    ? 'N.A.'
    : next.indusBbgUsageSameAsApproved && !approvedUsageNA && !next.indusBbgUsageAtSiteEditOn
      ? approvedUsage
      : String(next.indusBbgUsageAtSite ?? '');

  const docsNA = Boolean(next.indusBbgDocListPerusalNA);
  const selectedDocs: string[] = Array.isArray(next.indusBbgSelectedPerusalDocs)
    ? next.indusBbgSelectedPerusalDocs
    : [];
  const docList = docsNA
    ? 'N.A.'
    : !next.indusBbgDocListPerusalEditOn
      ? composeIndusBbgDocList(selectedDocs, Boolean(next.indusBbgDocOtherChecked), next.indusBbgDocOtherText)
      : String(next.indusBbgDocListPerusal ?? '');

  return {
    indusBbgLayoutPlanProvided: aYN,
    indusBbgLayoutAuthorityNA: aAuthNA,
    indusBbgLayoutAuthority: aAuth,
    indusBbgLayoutDateNumberNA: aDateNA,
    indusBbgLayoutDateNumber: aDate,

    indusBbgBuildingPlanProvided: bYN,
    indusBbgBuildingAuthorityNA: bAuthNA,
    indusBbgBuildingAuthority: bAuth,
    indusBbgBuildingDateNumberNA: bDateNA,
    indusBbgBuildingDateNumber: bDate,

    indusBbgConstPermissionProvided: cYN,
    indusBbgConstAuthorityNA: cAuthNA,
    indusBbgConstAuthority: cAuth,
    indusBbgConstDateNumberNA: cDateNA,
    indusBbgConstDateNumber: cDate,

    indusBbgApprovedUsageNA: approvedUsageNA,
    indusBbgApprovedUsage: approvedUsage,
    indusBbgUsageAtSiteNA: usageSiteNA,
    indusBbgUsageAtSite: usageSite,

    indusBbgDocListPerusalNA: docsNA,
    indusBbgDocListPerusal: docList,
  };
}

// Section 5 (C07-C11) Constants & Helpers
const INDUS_BBG_DIRECTIONS = ['East', 'West', 'North', 'South'] as const;
const INDUS_BBG_LAND_USE_OPTIONS = ['Residential', 'Commercial', 'Industrial', 'Agriculture', 'NA'] as const;
const INDUS_BBG_INFRA_OPTIONS = ['Residential-developed', 'Commercial-developed', 'Mixed-developed'] as const;
const INDUS_BBG_LOCALITY_NATURE_OPTIONS = ['Developed', 'Developing', 'Under Developed'] as const;
const INDUS_BBG_LOCALITY_CLASS_OPTIONS = ['Posh', 'Upper Middle Class', 'Middle Class', 'Lower Middle Class'] as const;
const INDUS_BBG_LOCATION_LIMIT_OPTIONS = ['B.D.A. Limit', 'Nagar Nigam', 'Municipal Limit', 'Gram Panchayat'] as const;
const INDUS_BBG_ELECTRICITY_OPTIONS = ['Residential', 'Commercial'] as const;
const INDUS_BBG_PROPERTY_TYPE_OPTIONS = ['Residential', 'Commercial', 'Industrial', 'Land'] as const;
const INDUS_BBG_FLOOR_USAGE_OPTIONS = ['Residential', 'Commercial', 'Parking', 'Storage', 'Vacant'] as const;
const INDUS_BBG_STRUCTURE_TYPE_OPTIONS = ['RCC Framed', 'Load Bearing', 'Mixed'] as const;
const INDUS_BBG_RATING_OPTIONS = ['Good', 'Fair', 'Average', 'Poor'] as const;
const INDUS_BBG_AMENITIES_OPTIONS = [
  'Municipal Water',
  'Borewell',
  'Overhead Tank',
  'Electricity',
  'Sewerage / Septic Tank',
  'Boundary Wall',
  'Parking',
  'Lift',
  '24x7 Security',
  'Power Backup',
] as const;

function stripIndusBbgPlaceholderSlash(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^(yes\s*\/\s*no)$/i.test(s)) return '';
  if (s.includes('/') && /(residential|developed|posh|good|rcc framed|b\.d\.a\. limit)/i.test(s)) return '';
  return s;
}

function cleanIndusBbgCount(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s || s === '`') return '';
  const n = parseInt(s.replace(/[^\d]/g, ''), 10);
  return Number.isNaN(n) || n < 0 ? '' : String(n);
}

function cleanIndusBbgYearsNum(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s || /^n\/?\.?a\.?$/i.test(s)) return '';
  const match = s.match(/\d+/);
  return match ? String(Math.max(0, parseInt(match[0], 10))) : '';
}

function authorityLimitMap(auth: string): string {
  const a = String(auth ?? '').toLowerCase();
  if (!a || /^n\/?\.?a\.?$/i.test(a.trim())) return '';
  if (a.includes('bda')) return 'B.D.A. Limit';
  if (a.includes('municipal corporation') || a.includes('bmc') || a.includes('cmc') || a.includes('nagar nigam')) {
    return 'Nagar Nigam';
  }
  if (a.includes('municipality') || a.includes('nac')) return 'Municipal Limit';
  if (a.includes('gram panchayat')) return 'Gram Panchayat';
  return '';
}

function extractPlotAndKhataFrom3B(legalAddr: string): string {
  const s = String(legalAddr ?? '').trim();
  if (!s || /^n\/?\.?a\.?$/i.test(s)) return '';
  const parts: string[] = [];
  const khataMatch = s.match(/(?:khata|kh|survey|sur)\s*\.?\s*no\.?\s*[-:]?\s*([^,]+)/i);
  const plotMatch = s.match(/plot\s*no\.?\s*[-:]?\s*([^,]+)/i);
  if (khataMatch) parts.push(khataMatch[0].trim());
  if (plotMatch) parts.push(plotMatch[0].trim());
  return parts.join(', ');
}

function computeIndusBbgBoundaryMatch(state: Record<string, any>): {
  match: '' | 'Yes' | 'No';
  hasPartialWarning: boolean;
} {
  let anyEntered = false;
  let allStrict = true;
  let anyPartialDiff = false;

  for (const dir of INDUS_BBG_DIRECTIONS) {
    const docNA = Boolean(state[`indusBbgBoundary${dir}DocNA`]);
    const d = docNA ? '' : String(state[`indusBbgBoundary${dir}Doc`] ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const s = String(state[`indusBbgBoundary${dir}Site`] ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    if (d || s) anyEntered = true;
    if (!docNA && (d || s)) {
      if (d !== s) {
        allStrict = false;
        if (d && s && (d.includes(s) || s.includes(d))) {
          anyPartialDiff = true;
        }
      }
    }
  }

  if (!anyEntered) return { match: '', hasPartialWarning: false };
  return {
    match: allStrict ? 'Yes' : 'No',
    hasPartialWarning: !allStrict && anyPartialDiff,
  };
}

function getDefaultIndusBbgFloors(rawFloors?: any[]): any[] {
  const defaults = [
    { floor: 'Basement', included: false, isCustomFloor: false },
    { floor: 'Ground Floor', included: true, isCustomFloor: false },
    { floor: 'First Floor', included: true, isCustomFloor: false },
    { floor: '2nd Floor', included: true, isCustomFloor: false },
  ];
  if (!Array.isArray(rawFloors) || rawFloors.length === 0) {
    return defaults.map((d) => ({
      floor: d.floor,
      included: d.included,
      isCustomFloor: d.isCustomFloor,
      rooms: '',
      kitchens: '',
      bathrooms: '',
      halls: '',
      usage: '',
      usageNA: false,
      usageEditOn: false,
      usageCustomMode: false,
      usageCustomText: '',
    }));
  }
  return rawFloors.map((f: any) => {
    const rawFloor = String(f.floor ?? '').trim();
    const usageRaw = String(f.usage ?? '').trim();
    return {
      floor: rawFloor,
      included: f.included !== undefined ? Boolean(f.included) : true,
      isCustomFloor: Boolean(f.isCustomFloor),
      rooms: cleanIndusBbgCount(f.rooms),
      kitchens: cleanIndusBbgCount(f.kitchens),
      bathrooms: cleanIndusBbgCount(f.bathrooms),
      halls: cleanIndusBbgCount(f.halls),
      usage: /^n\/?\.?a\.?$/i.test(usageRaw) ? 'N.A.' : usageRaw,
      usageNA: Boolean(f.usageNA) || /^n\/?\.?a\.?$/i.test(usageRaw),
      usageEditOn: Boolean(f.usageEditOn),
      usageCustomMode: Boolean(f.usageCustomMode),
      usageCustomText: f.usageCustomText || '',
    };
  });
}

function getStructureBaseLife(structureType: string): number {
  const s = String(structureType ?? '').toLowerCase();
  if (s.includes('load bearing')) return 45;
  if (s.includes('mixed')) return 50;
  return 60;
}

/** Single-pass sync for Section 5 (C07-C11) */
function computeSyncedSection5State(next: Record<string, any>) {
  const patch: Record<string, any> = {};

  // 5.A Boundaries copy
  for (const dir of INDUS_BBG_DIRECTIONS) {
    const docNA = Boolean(next[`indusBbgBoundary${dir}DocNA`]);
    const sameDoc = Boolean(next[`indusBbgBoundary${dir}SameAsDoc`]);
    const editOn = Boolean(next[`indusBbgBoundary${dir}SiteEditOn`]);
    if (docNA) {
      patch[`indusBbgBoundary${dir}Doc`] = 'N.A.';
    }
    if (sameDoc && !editOn && !docNA) {
      patch[`indusBbgBoundary${dir}Site`] = String(next[`indusBbgBoundary${dir}Doc`] ?? '').trim();
    }
  }

  const mergedForMatch = { ...next, ...patch };
  const matchEval = computeIndusBbgBoundaryMatch(mergedForMatch);

  // 5.B Matching & Remarks
  const matchNA = Boolean(next.indusBbgBoundariesMatchingNA);
  const remarksNA = Boolean(next.indusBbgBoundariesRemarksNA);
  const nextMatch = matchNA
    ? 'N.A.'
    : !next.indusBbgBoundariesMatchingEditOn
      ? matchEval.match
      : String(next.indusBbgBoundariesMatching ?? '');
  patch.indusBbgBoundariesMatching = nextMatch;

  patch.indusBbgBoundariesRemarks = remarksNA
    ? 'N.A.'
    : !next.indusBbgBoundariesRemarksEditOn
      ? nextMatch === 'Yes'
        ? 'Boundary matching as per document'
        : nextMatch === 'No'
          ? 'Boundary mismatch observed — specify side'
          : ''
      : String(next.indusBbgBoundariesRemarks ?? '');

  // 5.C Plot details extraction from 3.B
  const plotDocNA = Boolean(next.indusBbgPlotDetailsDocNA);
  patch.indusBbgPlotDetailsDoc = plotDocNA
    ? 'N.A.'
    : next.indusBbgPlotDetailsExtract3B && !next.indusBbgPlotDetailsDocEditOn
      ? extractPlotAndKhataFrom3B(next.indusBbgPropertyAddressLegal || '')
      : String(next.indusBbgPlotDetailsDoc ?? '');

  // 5.E Approved Land/Building Use from 4.D
  const landUseNA = Boolean(next.indusBbgApprovedLandUseNA);
  if (landUseNA) {
    patch.indusBbgApprovedLandUse = 'NA';
  } else if (!next.indusBbgApprovedLandUseEditOn) {
    const u4D = String(next.indusBbgApprovedUsage ?? '').trim();
    if (u4D && (INDUS_BBG_LAND_USE_OPTIONS as readonly string[]).includes(u4D)) {
      patch.indusBbgApprovedLandUse = u4D;
    } else if (/^n\/?\.?a\.?$/i.test(u4D)) {
      patch.indusBbgApprovedLandUse = 'NA';
    }
  }

  // 5.I Property Location from 4.A Approving Authority
  if (!next.indusBbgPropertyLocationLimitEditOn) {
    const mapped = authorityLimitMap(next.indusBbgLayoutAuthority || '');
    if (mapped) {
      patch.indusBbgPropertyLocationLimit = mapped;
    }
  }

  // 5.L Type of Property from 4.E
  if (!next.indusBbgTypeOfPropertyEditOn) {
    const u4E = String(next.indusBbgUsageAtSite ?? '').trim();
    if (['Residential', 'Commercial', 'Industrial'].includes(u4E)) {
      patch.indusBbgTypeOfProperty = u4E;
    }
  }

  // 5.M Floor usage prefill from 4.E
  const u4EForFloor = String(next.indusBbgUsageAtSite ?? '').trim();
  const floors: any[] = Array.isArray(next.indusBbgFloorDescriptionItems)
    ? next.indusBbgFloorDescriptionItems
    : [];
  patch.indusBbgFloorDescriptionItems = floors.map((f) => {
    if (!f.included) return f;
    if (f.usageNA) return { ...f, usage: 'N.A.' };
    if (!f.usageEditOn && u4EForFloor && !/^n\/?\.?a\.?$/i.test(u4EForFloor)) {
      return { ...f, usage: u4EForFloor };
    }
    return f;
  });

  // 5.Q Age & Residual Age
  const ageNA = Boolean(next.indusBbgAgeOfPropertyNA);
  const resNA = ageNA ? true : Boolean(next.indusBbgResidualAgeNA);
  const baseLife = getStructureBaseLife(next.indusBbgTypeOfStructure || '');
  patch.indusBbgResidualAgeNA = resNA;
  if (ageNA) {
    patch.indusBbgAgeOfProperty = 'N.A.';
  }
  if (resNA) {
    patch.indusBbgResidualAge = 'N.A.';
  } else if (!next.indusBbgResidualAgeEditOn) {
    const ageNum = cleanIndusBbgYearsNum(next.indusBbgAgeOfProperty);
    patch.indusBbgResidualAge = ageNum ? String(Math.max(0, baseLife - parseInt(ageNum, 10))) : '';
  }

  // 5.R Amenities
  const amenNA = Boolean(next.indusBbgAmenitiesNA);
  const selAmen: string[] = Array.isArray(next.indusBbgSelectedAmenities)
    ? next.indusBbgSelectedAmenities
    : [];
  patch.indusBbgAmenities = amenNA
    ? 'N.A.'
    : !next.indusBbgAmenitiesEditOn
      ? [
          ...selAmen.filter(Boolean),
          ...(next.indusBbgAmenitiesOtherChecked && String(next.indusBbgAmenitiesOtherText ?? '').trim()
            ? [String(next.indusBbgAmenitiesOtherText).trim()]
            : []),
        ].join(', ')
      : String(next.indusBbgAmenities ?? '');

  return patch;
}

// Section 6 (C12) Constants & Helpers
const INDUS_BBG_OCC_STATUS_OPTIONS = ['Occupied', 'Vacant', 'Partially Occupied'] as const;
const INDUS_BBG_OCC_BY_OPTIONS = ['Owner', 'Tenant', 'Relative', 'Vacant'] as const;

function deriveOccupancyStatusFrom1B(occ1B: unknown): string {
  const s = String(occ1B ?? '').trim();
  if (!s) return '';
  if (s === 'Vacant') return 'Vacant';
  if (s === 'Mixed') return 'Partially Occupied';
  return 'Occupied';
}

function clampIndusBbgPct(val: unknown): number {
  const n = parseFloat(String(val ?? '').replace(/[^0-9.\-]/g, ''));
  if (Number.isNaN(n)) return 100;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function formatIndusBbgCurrencyDisplay(val: unknown, isNA: boolean): string {
  if (isNA) return 'N.A.';
  const s = String(val ?? '').replace(/[^0-9.]/g, '');
  if (!s) return '';
  const n = parseFloat(s);
  if (Number.isNaN(n)) return '';
  return `Rs. ${formatIndianCurrency(Math.round(n))}/-`;
}

/** Single-pass sync for Section 6 (C12: Occupancy Details) driven by 1.B and internal R053 rules */
function computeSyncedSection6State(next: Record<string, any>) {
  const occ1B = String(next.indusBbgPropertyOccupiedBy ?? '').trim();

  // R053 Left: Status of Occupancy (derived from 1.B when Edit Switch is OFF)
  const occStatus = !next.indusBbgOccupancyStatusEditOn
    ? deriveOccupancyStatusFrom1B(occ1B) || String(next.indusBbgOccupancyStatus ?? '')
    : String(next.indusBbgOccupancyStatus ?? '');

  // R053 Right: Occupied by (direct prefill from 1.B when Edit Switch is OFF & not N.A.)
  const occByNA = Boolean(next.indusBbgOccupiedByNA);
  const occBy = occByNA
    ? 'N.A.'
    : !next.indusBbgOccupiedByEditOn
      ? occ1B || String(next.indusBbgOccupiedBy ?? '')
      : String(next.indusBbgOccupiedBy ?? '');

  // R054 Left: Relationship of Occupant with customer
  const autoRelNA = ['Owner', 'Vacant', 'N.A.'].includes(occBy);
  const relNA = !next.indusBbgRelationshipOccupantEditOn
    ? autoRelNA
    : Boolean(next.indusBbgRelationshipOccupantNA);
  const relVal = relNA ? 'NA' : String(next.indusBbgRelationshipOccupant ?? '');

  // R054 Right: Since
  const autoSinceNA = occStatus === 'Vacant';
  const sinceNA = !next.indusBbgOccupantSinceEditOn
    ? autoSinceNA
    : Boolean(next.indusBbgOccupantSinceNA);
  const sinceVal = sinceNA ? 'N.A.' : String(next.indusBbgOccupantSince ?? '');

  // R055 Left: Completion Status (default 100% / 1.0 decimal for XLS 0% parity)
  const compNA = Boolean(next.indusBbgCompletionStatusNA);
  const compPct = compNA ? 0 : clampIndusBbgPct(next.indusBbgCompletionStatusPct ?? next.indusBbgCompletionStatus ?? 100);
  const compExport = compNA ? 'N.A.' : `${compPct}%`;
  const compDecimal = compNA ? null : Number((compPct / 100).toFixed(4));

  // R055 Right: Rental value
  const isTenantLike = occBy.toLowerCase().includes('tenant');
  const autoRentNA = !isTenantLike;
  const rentNA = !next.indusBbgRentalValueEditOn
    ? autoRentNA
    : Boolean(next.indusBbgRentalValueNA);
  const rentRaw = rentNA ? '' : String(next.indusBbgRentalValue ?? '').replace(/[^0-9.]/g, '');

  return {
    indusBbgOccupancyStatus: occStatus,
    indusBbgOccupiedByNA: occByNA,
    indusBbgOccupiedBy: occBy,
    indusBbgRelationshipOccupantNA: relNA,
    indusBbgRelationshipOccupant: relVal,
    indusBbgOccupantSinceNA: sinceNA,
    indusBbgOccupantSince: sinceVal,
    indusBbgCompletionStatusNA: compNA,
    indusBbgCompletionStatusPct: compPct,
    indusBbgCompletionStatus: compExport,
    indusBbgCompletionStatusDecimal: compDecimal,
    indusBbgRentalValueNA: rentNA,
    indusBbgRentalValue: rentNA ? 'N.A.' : rentRaw,
  };
}

// Section 7 (C13) Auto-Draft Helper
function deriveIndusBbgFloorConfig(floors: any[]): string {
  const active = (Array.isArray(floors) ? floors : []).filter((f) => f && f.included !== false);
  if (active.length === 0) return '';
  const hasBasement = active.some((f) => String(f.floor || '').toLowerCase().includes('basement'));
  const aboveCount = active.filter((f) => !String(f.floor || '').toLowerCase().includes('basement')).length;
  const gPart = aboveCount <= 0 ? '' : aboveCount === 1 ? 'G' : `G+${aboveCount - 1}`;
  if (hasBasement && gPart) return `B+${gPart}`;
  if (hasBasement) return 'Basement';
  return gPart;
}

function deriveIndusBbgSpecificComment(state: Record<string, any>): string {
  const propType = String(state.indusBbgTypeOfProperty ?? '').trim();
  const fc = deriveIndusBbgFloorConfig(state.indusBbgFloorDescriptionItems || []);
  if (!propType && !fc) return '';
  if (propType.toLowerCase() === 'land') {
    return 'Subject property is a vacant land/plot.';
  }
  const typeLower = propType ? propType.toLowerCase() : 'property';
  return fc
    ? `Subject property is a ${fc} ${typeLower} building.`
    : `Subject property is a ${typeLower} building.`;
}

function computeSyncedSection7State(next: Record<string, any>) {
  const isNA = Boolean(next.indusBbgSpecificCommentsNA);
  if (isNA) {
    return {
      indusBbgSpecificCommentsNA: true,
      indusBbgSpecificComments: 'N.A.',
    };
  }
  const autoDraft = deriveIndusBbgSpecificComment(next);
  return {
    indusBbgSpecificCommentsNA: false,
    indusBbgSpecificComments: !next.indusBbgSpecificCommentsEditOn
      ? autoDraft || String(next.indusBbgSpecificComments ?? '')
      : String(next.indusBbgSpecificComments ?? ''),
  };
}

// Section 8 (C14-C20) Valuation Helpers
function toNum0(v: unknown): number {
  const s = String(v ?? '').replace(/[^0-9.\-]/g, '');
  if (!s) return 0;
  const n = parseFloat(s);
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

function isNAFlag(val: unknown, flag?: boolean): boolean {
  if (flag) return true;
  return /^n\/?\.?a\.?$/i.test(String(val ?? '').trim());
}

function fmtIndusBbgRs(n: number): string {
  return `Rs.${formatIndianCurrency(Math.round(n))}/-`;
}

function normalizeIndusBbgBldgRows(rawRows: any, floorItems: any[]): any[] {
  const baseRows = Array.isArray(rawRows) ? rawRows : [];
  const defaultLabels = ['Basement Floor', 'Ground Floor', 'First Floor', 'Second Floor'];
  const srcFloors = Array.isArray(floorItems) && floorItems.length > 0 ? floorItems : defaultLabels.map((l) => ({ floor: l, included: l !== 'Basement Floor' }));

  return srcFloors.map((fl: any, idx: number) => {
    const flNameRaw = String(fl?.floor ?? defaultLabels[idx] ?? `Floor ${idx + 1}`).trim();
    const mappedLabel = flNameRaw === 'Basement' ? 'Basement Floor' : flNameRaw === '2nd Floor' ? 'Second Floor' : flNameRaw;
    const existing = baseRows.find((r: any) => {
      const d = String(r?.desc ?? '').trim().toLowerCase();
      return d === mappedLabel.toLowerCase() || d === flNameRaw.toLowerCase();
    }) || baseRows[idx] || {};
    const appNA = Boolean(existing.appNA) || isNAFlag(existing.appArea);
    const actNA = Boolean(existing.actNA) || isNAFlag(existing.actArea);
    const isInc = fl?.included !== false;
    return {
      desc: mappedLabel,
      included: isInc,
      appArea: appNA ? 'N.A.' : String(existing.appArea ?? ''),
      appNA,
      appEditOn: Boolean(existing.appEditOn),
      actArea: actNA ? 'N.A.' : String(existing.actArea ?? ''),
      actNA,
      actEditOn: Boolean(existing.actEditOn),
      area: existing.area !== undefined ? String(existing.area) : '',
      areaNA: Boolean(existing.areaNA),
      areaEditOn: Boolean(existing.areaEditOn),
      rate: String(existing.rate ?? ''),
      total: String(existing.total ?? ''),
      totalEditOn: Boolean(existing.totalEditOn),
    };
  });
}

/** Single-pass deterministic valuation engine for Section 8 (C14-C20) */
function computeSyncedSection8State(next: Record<string, any>) {
  const mode: 'land_building' | 'flat' = next.indusBbgValuationMode === 'flat' ? 'flat' : 'land_building';
  const sec8aNA = mode === 'flat' ? true : Boolean(next.indusBbg8aNA);
  const sec8bNA = mode === 'land_building' ? true : Boolean(next.indusBbg8bNA);

  // Sync C14 & C16 floor rows from 5.M
  const syncedRows = normalizeIndusBbgBldgRows(next.indusBbgBldgValueRows, next.indusBbgFloorDescriptionItems || []);

  // C14 Land Area
  const landAppNum = toNum0(next.indusBbgValuationLandAreaApp);
  const landAct = next.indusBbgLandActualSameAsApproved && !next.indusBbgValuationLandAreaActEditOn
    ? String(next.indusBbgValuationLandAreaApp ?? '')
    : String(next.indusBbgValuationLandAreaAct ?? '');
  const landActNum = toNum0(landAct);

  // C14 Floors & Totals
  let totalAppBUA = 0;
  let totalActBUA = 0;
  let totalConstCost = 0;
  const useLeast = next.indusBbgUseLeastArea !== false;

  const finalRows = syncedRows.map((r) => {
    const appA = r.appNA ? 0 : !r.included && !r.appEditOn ? 0 : toNum0(r.appArea);
    const actA = r.actNA ? 0 : !r.included && !r.actEditOn ? 0 : toNum0(r.actArea);
    const outApp = r.appNA ? 'N.A.' : !r.included && !r.appEditOn ? '0' : String(r.appArea ?? '');
    const outAct = r.actNA ? 'N.A.' : !r.included && !r.actEditOn ? '0' : String(r.actArea ?? '');

    if (!r.appNA) totalAppBUA += appA;
    if (!r.actNA) totalActBUA += actA;

    const autoBasisArea = useLeast ? Math.min(appA, actA) : appA;
    const areaNA = !r.included && !r.areaEditOn ? true : Boolean(r.areaNA);
    const bAreaNum = areaNA ? 0 : r.areaEditOn ? toNum0(r.area) : autoBasisArea;
    const bAreaStr = areaNA ? 'N.A.' : r.areaEditOn ? String(r.area ?? '') : autoBasisArea > 0 ? autoBasisArea.toFixed(2) : '0.00';

    const rateNum = toNum0(r.rate);
    const autoRowTot = areaNA ? 0 : Math.round(bAreaNum * rateNum);
    const rowTotNum = r.totalEditOn ? toNum0(r.total) : autoRowTot;
    if (!sec8aNA && !areaNA) {
      totalConstCost += rowTotNum;
    }

    return {
      ...r,
      appArea: outApp,
      actArea: outAct,
      areaNA,
      area: bAreaStr,
      total: areaNA ? 'N.A.' : r.totalEditOn ? String(r.total ?? '') : String(autoRowTot),
    };
  });

  const finalAppBUA = next.indusBbgTotalAppBUAEditOn ? toNum0(next.indusBbgTotalAppBUA) : totalAppBUA;
  const finalActBUA = next.indusBbgTotalActBUAEditOn ? toNum0(next.indusBbgTotalActBUA) : totalActBUA;

  // C15 Land Valuation
  const rateLowNum = toNum0(next.indusBbgPrevailingLandLow);
  const rateHighNum = toNum0(next.indusBbgPrevailingLandHigh);
  const adoptedRate = !next.indusBbgLandRateAdoptedEditOn
    ? String(next.indusBbgPrevailingLandHigh ?? '')
    : String(next.indusBbgLandRateAdopted ?? '');
  const adoptedRateNum = toNum0(adoptedRate);
  const rateUnit: 'Per Sq.ft' | 'Per Sq.yd' = next.indusBbgLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sq.ft';
  const minLandArea = Math.min(landAppNum, landActNum);
  const calcLandVal = sec8aNA
    ? 0
    : rateUnit === 'Per Sq.yd'
      ? Math.round((minLandArea / 9) * adoptedRateNum)
      : Math.round(minLandArea * adoptedRateNum);
  const finalLandVal = next.indusBbgTotalLandValueEditOn ? toNum0(next.indusBbgTotalLandValueNum) : calcLandVal;

  // C17 Construction & FMV Summary
  const finalConstVal = next.indusBbgTotalConstructionValEditOn ? toNum0(next.indusBbgTotalConstructionValNum) : totalConstCost;
  const depNA = Boolean(next.indusBbgDepreciationNA);
  const age5Q = parseInt(cleanIndusBbgYearsNum(next.indusBbgAgeOfProperty), 10);
  const baseLife = getStructureBaseLife(next.indusBbgTypeOfStructure || '');
  const autoAgeDepPct = !Number.isNaN(age5Q) ? Math.min(100, Math.max(0, Number(((age5Q / baseLife) * 100).toFixed(2)))) : 0;
  const depPct = depNA
    ? 0
    : next.indusBbgDepSuggestFromAge && !next.indusBbgDepreciationPctEditOn
      ? autoAgeDepPct
      : Math.min(100, Math.max(0, toNum0(next.indusBbgDepreciationPct)));
  const depDeducted = depNA ? 0 : Math.round((finalConstVal * depPct) / 100);
  const calcAfterDep = Math.max(0, finalConstVal - depDeducted);
  const finalAfterDep = next.indusBbgDepreciatedConstValEditOn ? toNum0(next.indusBbgDepreciatedConstValNum) : calcAfterDep;
  const finalConstTotal = next.indusBbgFinalConstValEditOn
    ? toNum0(next.indusBbgFinalConstValNum)
    : depNA
      ? finalConstVal
      : finalAfterDep;
  const calcFMV8a = finalLandVal + finalConstTotal;
  const finalFMV8a = next.indusBbgTotalFMV8aEditOn ? toNum0(next.indusBbgTotalFMV8aNum) : calcFMV8a;

  // C18 & C19 Flat / Shop Valuation (8b)
  const flatBUAAppNum = next.indusBbgFlatApp_BUANA ? 0 : toNum0(next.indusBbgFlatApp_BUA);
  const flatBUAActNum = sec8bNA ? 0 : toNum0(next.indusBbgFlatAct_BUA);
  const flatSBUAAppNum = next.indusBbgFlatApp_SBUANA ? 0 : toNum0(next.indusBbgFlatApp_SBUA);
  const flatSBUAActNum = next.indusBbgFlatAct_SBUANA ? 0 : toNum0(next.indusBbgFlatAct_SBUA);
  const flatTerrAppNum = next.indusBbgFlatApp_TerraceNA ? 0 : toNum0(next.indusBbgFlatApp_Terrace);
  const flatTerrActNum = next.indusBbgFlatAct_TerraceNA ? 0 : toNum0(next.indusBbgFlatAct_Terrace);
  const flatRateAppNum = toNum0(next.indusBbgFlatRateApp);
  const flatRateActNum = toNum0(next.indusBbgFlatRateAct);
  const flatTerrRateNum = toNum0(next.indusBbgFlatTerraceRate);
  const flatAmenActNum = next.indusBbgFlatAmenitiesActNA ? 0 : toNum0(next.indusBbgFlatAmenitiesAct);

  const flatValAppCalc = Math.round((flatSBUAAppNum > 0 ? flatSBUAAppNum : flatBUAAppNum) * flatRateAppNum);
  const flatValActCalc = Math.round((flatSBUAActNum > 0 ? flatSBUAActNum : flatBUAActNum) * flatRateActNum);
  const flatValAppFinal = next.indusBbgFlatValAppEditOn ? toNum0(next.indusBbgFlatValApp) : flatValAppCalc;
  const flatValActFinal = next.indusBbgFlatValActEditOn ? toNum0(next.indusBbgFlatValAct) : flatValActCalc;

  const terrValAppCalc = Math.round(flatTerrAppNum * flatTerrRateNum);
  const terrValActCalc = Math.round(flatTerrActNum * flatTerrRateNum);
  const terrValAppFinal = next.indusBbgFlatTerrValAppEditOn ? toNum0(next.indusBbgFlatTerrValApp) : terrValAppCalc;
  const terrValActFinal = next.indusBbgFlatTerrValActEditOn ? toNum0(next.indusBbgFlatTerrValAct) : terrValActCalc;

  const flatDepNA = sec8bNA ? true : Boolean(next.indusBbgFlatDepNA);
  const flatDepPct = flatDepNA ? 0 : Math.min(100, Math.max(0, toNum0(next.indusBbgFlatDepPct)));
  const flatDepAmtCalc = Math.round((flatValActFinal * flatDepPct) / 100);
  const flatDepAmtFinal = next.indusBbgFlatDepAmtEditOn ? toNum0(next.indusBbgFlatDepAmt) : flatDepAmtCalc;

  const fmvFlatCalc = Math.max(0, flatValActFinal + flatAmenActNum - (flatDepNA ? 0 : flatDepAmtFinal));
  const fmvFlatFinal = next.indusBbgFlatFMVEditOn ? toNum0(next.indusBbgFlatFMVNum) : fmvFlatCalc;
  const fmvTerrNA = sec8bNA || Boolean(next.indusBbgFlatApp_TerraceNA && next.indusBbgFlatAct_TerraceNA) || Boolean(next.indusBbgTerraceFMVNA);
  const fmvTerrFinal = fmvTerrNA ? 0 : next.indusBbgTerraceFMVEditOn ? toNum0(next.indusBbgTerraceFMVNum) : terrValActFinal;
  const fmvProp8bCalc = fmvFlatFinal + fmvTerrFinal;
  const fmvProp8bFinal = next.indusBbgPropertyFMVFlatEditOn ? toNum0(next.indusBbgPropertyFMVFlatNum) : fmvProp8bCalc;

  // Routing Declaration (4) strictly from active mode
  const activeFMV = mode === 'flat' ? (sec8bNA ? 0 : fmvProp8bFinal) : (sec8aNA ? 0 : finalFMV8a);

  const prevailingRangeStr = rateLowNum || rateHighNum
    ? `Rs. ${formatIndianCurrency(Math.round(rateLowNum))}/- to @ Rs. ${formatIndianCurrency(Math.round(rateHighNum))}/- ${rateUnit}`
    : '';

  return {
    indusBbgValuationMode: mode,
    indusBbg8aNA: sec8aNA,
    indusBbg8bNA: sec8bNA,
    indusBbgValuationLandAreaAct: landAct,
    indusBbgBldgValueRows: finalRows,
    indusBbgTotalAppBUA: sec8aNA ? 'N.A.' : next.indusBbgTotalAppBUAEditOn ? String(next.indusBbgTotalAppBUA ?? '') : finalAppBUA.toFixed(2),
    indusBbgTotalActBUA: sec8aNA ? 'N.A.' : next.indusBbgTotalActBUAEditOn ? String(next.indusBbgTotalActBUA ?? '') : finalActBUA.toFixed(2),
    indusBbgPrevailingLandRange: sec8aNA ? 'N.A.' : prevailingRangeStr,
    indusBbgLandRateAdopted: adoptedRate,
    indusBbgLandRateUnit: rateUnit,
    indusBbgTotalLandValueNum: finalLandVal,
    indusBbgTotalLandValue: sec8aNA ? 'N.A.' : fmtIndusBbgRs(finalLandVal),
    indusBbgTotalConstructionValNum: finalConstVal,
    indusBbgTotalConstructionVal: sec8aNA ? 'N.A.' : fmtIndusBbgRs(finalConstVal),
    indusBbgDepreciationPct: depNA ? 'N.A.' : String(depPct),
    indusBbgDepreciationDeductedNum: depDeducted,
    indusBbgDepreciationPctText: depNA
      ? 'N.A.'
      : `${depPct}%${next.indusBbgDepreciationBasisNote ? ` ${String(next.indusBbgDepreciationBasisNote).trim()}` : ''}`,
    indusBbgDepreciatedConstValNum: finalAfterDep,
    indusBbgDepreciatedConstVal: sec8aNA || depNA ? 'N.A.' : fmtIndusBbgRs(finalAfterDep),
    indusBbgFinalConstValNum: finalConstTotal,
    indusBbgFinalConstVal: sec8aNA ? 'N.A.' : fmtIndusBbgRs(finalConstTotal),
    indusBbgTotalFMV8aNum: finalFMV8a,
    indusBbgTotalFMV8a: sec8aNA ? 'N.A.' : fmtIndusBbgRs(finalFMV8a),

    indusBbgFlatValApp: sec8bNA || next.indusBbgFlatValAppNA ? 'N.A.' : String(flatValAppFinal),
    indusBbgFlatValAct: sec8bNA || next.indusBbgFlatValActNA ? 'N.A.' : String(flatValActFinal),
    indusBbgFlatTerrValApp: sec8bNA || next.indusBbgFlatApp_TerraceNA ? 'N.A.' : String(terrValAppFinal),
    indusBbgFlatTerrValAct: sec8bNA || next.indusBbgFlatAct_TerraceNA ? 'N.A.' : String(terrValActFinal),
    indusBbgFlatDepNA: flatDepNA,
    indusBbgFlatDepPct: flatDepNA ? 'N.A.' : String(flatDepPct),
    indusBbgFlatDepAmt: flatDepNA ? 'N.A.' : String(flatDepAmtFinal),
    indusBbgFlatFMVNum: fmvFlatFinal,
    indusBbgFlatFMV: sec8bNA ? 'NA' : fmtIndusBbgRs(fmvFlatFinal),
    indusBbgTerraceFMVNA: fmvTerrNA,
    indusBbgTerraceFMVNum: fmvTerrFinal,
    indusBbgTerraceFMV: fmvTerrNA ? 'NA' : fmtIndusBbgRs(fmvTerrFinal),
    indusBbgPropertyFMVFlatNum: fmvProp8bFinal,
    indusBbgPropertyFMVFlat: sec8bNA ? 'NA' : fmtIndusBbgRs(fmvProp8bFinal),

    indusBbgActiveFMV8Num: activeFMV,
  };
}

// Section 9 (C21-C22) Deviation Table & Narrative Remarks Helpers
const INDUS_BBG_SETBACK_SIDES = ['Front', 'Rear', 'Left', 'Right'] as const;

function calcDevVal(appVal: unknown, siteVal: unknown, mode: 'sqft' | 'count' | 'fsi' | 'pct' | 'ft' | 'm'): {
  devStr: string;
  pctStr: string;
  devNum: number;
} {
  if (mode === 'count') {
    const a = toNum0(appVal);
    const s = toNum0(siteVal);
    const pct = a === 0 ? 'NA' : `${(((s - a) / a) * 100).toFixed(2)}%`;
    return { devStr: '-', pctStr: pct, devNum: s - a };
  }
  const a = toNum0(appVal);
  const s = toNum0(siteVal);
  const diff = s - a;
  const pct = a === 0 ? 'NA' : `${((diff / a) * 100).toFixed(2)}%`;
  const devStr =
    mode === 'sqft'
      ? `${diff.toFixed(2)} sqft`
      : mode === 'pct'
        ? `${diff.toFixed(2)}%`
        : mode === 'fsi'
          ? diff.toFixed(2)
          : `${diff.toFixed(2)} ${mode}`;
  return { devStr, pctStr: pct, devNum: diff };
}

function getApproachRoadFrom5A(state: Record<string, any>): string {
  for (const dir of INDUS_BBG_DIRECTIONS) {
    const siteVal = String(state[`indusBbgBoundary${dir}Site`] ?? '').trim();
    const docVal = state[`indusBbgBoundary${dir}DocNA`] ? '' : String(state[`indusBbgBoundary${dir}Doc`] ?? '').trim();
    if (/road/i.test(docVal)) return docVal;
    if (/road/i.test(siteVal)) return siteVal;
  }
  return 'accessible road';
}

function deriveIndusBbgDeviationRemarks(state: Record<string, any>): string {
  const fc = deriveIndusBbgFloorConfig(state.indusBbgFloorDescriptionItems || []) || 'G';
  const propType = String(state.indusBbgTypeOfProperty ?? '').trim().toLowerCase() || 'residential';
  const landArea = toNum0(state.indusBbgValuationLandAreaAct || state.indusBbgValuationLandAreaApp);
  const actualBUA = toNum0(state.indusBbgTotalActBUA);
  const planSentence =
    state.indusBbgLayoutPlanProvided === 'Yes' && !state.indusBbgLayoutAuthorityNA
      ? `Plan has been approved by ${String(state.indusBbgLayoutAuthority || '').trim()}${
          !state.indusBbgLayoutDateNumberNA && String(state.indusBbgLayoutDateNumber || '').trim()
            ? `, ${String(state.indusBbgLayoutDateNumber).trim()}`
            : ''
        }.`
      : 'Approved plan was not provided.';
  const dist = String(state.indusBbgDistanceFromOffice ?? '').trim() || 'nearby distance';
  const road = getApproachRoadFrom5A(state);
  const occ = String(state.indusBbgPropertyOccupiedBy ?? '').trim().toLowerCase() || 'vacant';
  const basisSummary =
    state.indusBbgValuationMode === 'flat'
      ? 'flat / unit area valuation basis'
      : `${state.indusBbgUseLeastArea !== false ? 'least' : 'approved'} BUA of ${fc} ${propType} building`;

  return `Subject property is a ${fc} ${propType} building having land extent ${landArea} sqft, having measured BUA ${actualBUA} sqft. ${planSentence} All civic amenities are present within ${dist} from the property & accessible with ${road}. This building is ${occ} at the time of technical visit. Valuation has been done for land & ${basisSummary}.`;
}

function buildDefaultDeviationRows(rawRows: any, bldgRows: any[]): any[] {
  const existing = Array.isArray(rawRows) ? rawRows : [];
  const findEx = (label: string) =>
    existing.find((r: any) => String(r?.detail ?? '').trim().toLowerCase() === label.toLowerCase()) || {};

  const floorDefs = (Array.isArray(bldgRows) && bldgRows.length > 0
    ? bldgRows
    : [
        { desc: 'Basement Floor' },
        { desc: 'Ground Floor' },
        { desc: 'First Floor' },
        { desc: 'Second Floor' },
      ]
  ).map((b: any) => {
    const d = String(b?.desc || '').trim();
    return d === 'Basement Floor' ? 'Basement' : d;
  });

  const makeRow = (detail: string, kind: 'sqft' | 'count' | 'fsi' | 'pct', sourceKind: string, defaultNA = false, floorIdx = -1) => {
    const ex = findEx(detail);
    const rowNA = ex.rowNA !== undefined ? Boolean(ex.rowNA) : defaultNA || /^n\/?\.?a\.?$/i.test(String(ex.app ?? '').trim());
    return {
      detail,
      kind,
      sourceKind,
      floorIdx,
      rowNA,
      app: rowNA ? 'N.A.' : String(ex.app ?? (kind === 'count' ? '0' : '0.00')),
      appEditOn: Boolean(ex.appEditOn),
      site: rowNA ? 'N.A.' : String(ex.site ?? (kind === 'count' ? '0' : '0.00')),
      siteEditOn: Boolean(ex.siteEditOn),
      dev: rowNA ? 'N.A.' : String(ex.dev ?? (kind === 'count' ? '-' : '0.00')),
      devEditOn: Boolean(ex.devEditOn),
      pct: rowNA ? 'N.A.' : String(ex.pct ?? 'NA'),
      pctNA: ex.pctNA !== undefined ? Boolean(ex.pctNA) : rowNA || String(ex.pct ?? '').trim().toUpperCase() === 'NA',
      pctEditOn: Boolean(ex.pctEditOn),
    };
  };

  return [
    makeRow('Total Plot area (sq.ft)', 'sqft', 'land_8a'),
    makeRow('No. of Floors', 'count', 'floors_5m'),
    makeRow('No. Of Units', 'count', 'manual'),
    makeRow('Total Built-up area (sqft)', 'sqft', 'total_bua_8a'),
    ...floorDefs.map((flLabel, i) => makeRow(flLabel, 'sqft', 'floor_8a', false, i)),
    makeRow('FSI', 'fsi', 'manual', true),
    makeRow('Plot Coverage', 'pct', 'manual', true),
  ];
}

function buildDefaultSetbackRows(rawSetbacks: any): any[] {
  const existing = Array.isArray(rawSetbacks) ? rawSetbacks : [];
  return INDUS_BBG_SETBACK_SIDES.map((side) => {
    const ex = existing.find((s: any) => s?.side === side) || {};
    return {
      side,
      app: String(ex.app ?? 'N.A.'),
      site: String(ex.site ?? 'N.A.'),
      dev: String(ex.dev ?? 'N.A.'),
      devEditOn: Boolean(ex.devEditOn),
      pct: String(ex.pct ?? 'N.A.'),
      pctNA: ex.pctNA !== undefined ? Boolean(ex.pctNA) : true,
      pctEditOn: Boolean(ex.pctEditOn),
      rowNA: ex.rowNA !== undefined ? Boolean(ex.rowNA) : true,
    };
  });
}

/** Single-pass sync for Section 9 (C21 Deviation Table + Setbacks + C22 Remarks) */
function computeSyncedSection9State(next: Record<string, any>) {
  const is8aActive = next.indusBbgValuationMode !== 'flat' && !next.indusBbg8aNA;
  const bldgRows: any[] = Array.isArray(next.indusBbgBldgValueRows) ? next.indusBbgBldgValueRows : [];
  const floorItems5M: any[] = Array.isArray(next.indusBbgFloorDescriptionItems) ? next.indusBbgFloorDescriptionItems : [];
  const activeFloorCount = floorItems5M.filter((f) => f && f.included !== false).length;

  const baseRows = buildDefaultDeviationRows(next.indusBbgDeviationRows, bldgRows);
  const syncedRows = baseRows.map((r) => {
    if (r.rowNA) {
      return { ...r, app: 'N.A.', site: 'N.A.', dev: 'N.A.', pct: 'N.A.', pctNA: true };
    }
    let appVal = r.app;
    let siteVal = r.site;

    if (r.sourceKind === 'land_8a' && is8aActive) {
      if (!r.appEditOn) appVal = String(toNum0(next.indusBbgValuationLandAreaApp).toFixed(2));
      if (!r.siteEditOn) siteVal = String(toNum0(next.indusBbgValuationLandAreaAct).toFixed(2));
    } else if (r.sourceKind === 'floors_5m') {
      if (!r.siteEditOn) siteVal = String(activeFloorCount);
    } else if (r.sourceKind === 'total_bua_8a' && is8aActive) {
      if (!r.appEditOn) appVal = String(toNum0(next.indusBbgTotalAppBUA).toFixed(2));
      if (!r.siteEditOn) siteVal = String(toNum0(next.indusBbgTotalActBUA).toFixed(2));
    } else if (r.sourceKind === 'floor_8a' && is8aActive && r.floorIdx >= 0 && bldgRows[r.floorIdx]) {
      const br = bldgRows[r.floorIdx];
      if (!r.appEditOn) appVal = br.appNA ? '0.00' : String(toNum0(br.appArea).toFixed(2));
      if (!r.siteEditOn) siteVal = br.actNA ? '0.00' : String(toNum0(br.actArea).toFixed(2));
    }

    const { devStr, pctStr } = calcDevVal(appVal, siteVal, r.kind);
    const autoPctNA = toNum0(appVal) === 0;
    const finalPctNA = r.pctEditOn ? Boolean(r.pctNA) : autoPctNA;

    return {
      ...r,
      app: appVal,
      site: siteVal,
      dev: r.devEditOn ? r.dev : devStr,
      pctNA: finalPctNA,
      pct: finalPctNA ? 'NA' : r.pctEditOn ? r.pct : pctStr,
    };
  });

  // Setbacks R105–R109
  const sbNA = Boolean(next.indusBbgSetbacksNA);
  const sbUnit: 'ft' | 'm' = next.indusBbgSetbackUnit === 'm' ? 'm' : 'ft';
  const sbNote = sbNA
    ? !next.indusBbgSetbackPlanNoteEditOn
      ? 'Plan details not provided'
      : String(next.indusBbgSetbackPlanNote ?? 'Plan details not provided')
    : String(next.indusBbgSetbackPlanNote ?? '');
  const sbRows = buildDefaultSetbackRows(next.indusBbgSetbackRows).map((sb) => {
    if (sbNA || sb.rowNA) {
      return sb;
    }
    const { devStr, pctStr } = calcDevVal(sb.app, sb.site, sbUnit);
    const autoPctNA = toNum0(sb.app) === 0;
    const finalPctNA = sb.pctEditOn ? Boolean(sb.pctNA) : autoPctNA;
    return {
      ...sb,
      dev: sb.devEditOn ? sb.dev : devStr,
      pctNA: finalPctNA,
      pct: finalPctNA ? 'NA' : sb.pctEditOn ? sb.pct : pctStr,
    };
  });

  // C22 Remarks
  const autoRemarks = deriveIndusBbgDeviationRemarks({ ...next, indusBbgDeviationRows: syncedRows });
  const finalRemarks = !next.indusBbgSynthesizedRemarksEditOn
    ? autoRemarks
    : String(next.indusBbgSynthesizedRemarks ?? '');

  return {
    indusBbgDeviationRows: syncedRows,
    indusBbgSetbacksNA: sbNA,
    indusBbgSetbackUnit: sbUnit,
    indusBbgSetbackPlanNote: sbNote,
    indusBbgSetbackRows: sbRows,
    indusBbgSynthesizedRemarks: finalRemarks,
  };
}

// Section 10 (C23) Declaration & Indian Currency Words Helpers
function formatIndianWhole(amount: number | string | null | undefined): string {
  const n = Math.round(toNum0(amount));
  return formatIndianCurrency(n).replace(/\.00$/, '');
}

const INDUS_BBG_WORDS_ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const INDUS_BBG_WORDS_TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function indusBbgTwoDigits(n: number): string {
  if (n < 20) return INDUS_BBG_WORDS_ONES[n];
  return INDUS_BBG_WORDS_TENS[Math.floor(n / 10)] + (n % 10 ? ` ${INDUS_BBG_WORDS_ONES[n % 10]}` : '');
}

function indusBbgThreeDigits(n: number): string {
  if (n === 0) return '';
  if (n < 100) return indusBbgTwoDigits(n);
  return `${INDUS_BBG_WORDS_ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${indusBbgTwoDigits(n % 100)}` : ''}`;
}

/**
 * Converts a rupee amount into parenthesized Indian currency words with exact
 * singular/plural rules: "1 Crore" vs "2 Crores", "1 Lakh" vs "80 Lakhs".
 * Example: 8057164 -> "(Rupees Eighty Lakhs Fifty Seven Thousand One Hundred Sixty Four Only)"
 */
function toIndianCurrencyWords(amount: number | string | null | undefined): string {
  const n = Math.round(toNum0(amount));
  if (n <= 0) return '(Rupees Zero Only)';

  const crore = Math.floor(n / 10000000);
  const lakh = Math.floor((n % 10000000) / 100000);
  const thousand = Math.floor((n % 100000) / 1000);
  const remainder = n % 1000;

  const parts: string[] = [];
  if (crore > 0) parts.push(`${indusBbgTwoDigits(crore)} ${crore === 1 ? 'Crore' : 'Crores'}`);
  if (lakh > 0) parts.push(`${indusBbgTwoDigits(lakh)} ${lakh === 1 ? 'Lakh' : 'Lakhs'}`);
  if (thousand > 0) parts.push(`${indusBbgTwoDigits(thousand)} Thousand`);
  if (remainder > 0) parts.push(indusBbgThreeDigits(remainder));

  return `(Rupees ${parts.join(' ')} Only)`;
}

/** Single-pass sync for Section 10 (C23 Declaration) respecting Edit Switches */
function computeSyncedSection10State(next: Record<string, any>) {
  const mode = next.indusBbgValuationMode === 'flat' ? 'flat' : 'land_building';
  const activeFMV8 =
    mode === 'flat'
      ? next.indusBbg8bNA
        ? 0
        : Math.round(toNum0(next.indusBbgPropertyFMVFlatNum))
      : next.indusBbg8aNA
      ? 0
      : Math.round(toNum0(next.indusBbgTotalFMV8aNum));

  const fmvEditOn = Boolean(next.indusBbgDeclFMVEditOn);
  const declFMVNum = fmvEditOn ? Math.round(toNum0(next.indusBbgDeclFMVNum)) : activeFMV8;
  const formattedFMV = fmtIndusBbgRs(declFMVNum);

  const wordsEditOn = Boolean(next.indusBbgDeclFMVWordsEditOn);
  const fmvWords = wordsEditOn ? String(next.indusBbgFMVWords ?? '') : toIndianCurrencyWords(declFMVNum);

  return {
    indusBbgActiveFMV8Num: activeFMV8,
    indusBbgDeclFMVNum: declFMVNum,
    indusBbgTotalFMVLandBldg: formattedFMV,
    indusBbgFMVWords: fmvWords,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 11 (C24): PROPERTY LOCATION MAP Helpers (R118-R119)
// ─────────────────────────────────────────────────────────────────────────────
function parseIndusBbgCoord(raw: unknown, axis: 'lat' | 'lon'): number | null {
  if (raw === null || raw === undefined) return null;
  let s = String(raw).trim();
  if (!s) return null;
  let sign = 1;
  if (/[sS]/.test(s) && axis === 'lat') sign = -1;
  if (/[wW]/.test(s) && axis === 'lon') sign = -1;
  s = s.replace(/[°°,NSEWnsew\s]/g, '');
  const n = Number(s);
  if (!Number.isFinite(n)) return null;
  const val = n * (n < 0 ? 1 : sign);
  const limit = axis === 'lat' ? 90 : 180;
  if (val < -limit || val > limit) return null;
  return Math.round(val * 1e6) / 1e6;
}

function parseIndusBbgCombinedCoords(raw: string): { lat: string; lon: string } | null {
  const s = raw.trim();
  if (!s.includes(',') && !s.includes(' ')) return null;
  const parts = s.split(/[,\s]+/).filter(Boolean);
  if (parts.length !== 2) return null;
  const lat = parseIndusBbgCoord(parts[0], 'lat');
  const lon = parseIndusBbgCoord(parts[1], 'lon');
  if (lat === null || lon === null) return null;
  return { lat: lat.toFixed(6), lon: lon.toFixed(6) };
}

function getIndusBbgLocationMapHeading(latVal: unknown, lonVal: unknown): string {
  const lat = parseIndusBbgCoord(latVal, 'lat');
  const lon = parseIndusBbgCoord(lonVal, 'lon');
  const latStr = lat !== null ? lat.toFixed(6) : '-';
  const lonStr = lon !== null ? lon.toFixed(6) : '-';
  return `PROPERTY LOCATION MAP (Latitude-${latStr}, Longitude-${lonStr})`;
}

function indusBbgLatLonToTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

function indusBbgTileToLatLon(x: number, y: number, zoom: number): { lat: number; lon: number } {
  const n = Math.pow(2, zoom);
  const lon = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  const lat = (latRad * 180) / Math.PI;
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
}

function indusBbgTileUrl(z: number, x: number, y: number, satellite: boolean): string {
  const n = Math.pow(2, z);
  const wrapX = ((x % n) + n) % n;
  if (satellite) {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${wrapX}`;
  }
  return `https://tile.openstreetmap.org/${z}/${wrapX}/${y}.png`;
}

async function resolveIndusBbgImageBytes(src?: string | null): Promise<Uint8Array | null> {
  if (!src) return null;
  if (src.startsWith('data:')) {
    try {
      const idx = src.indexOf(',');
      if (idx === -1) return null;
      const b64 = src.slice(idx + 1);
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    } catch {
      return null;
    }
  }
  return await fetchBytes(src);
}

/**
 * Renders a ~1.89:1 (680x360) PNG map snapshot onto an offscreen canvas with a centered red pin marker.
 */
async function renderIndusBbgMapSnapshot(
  lat: number,
  lon: number,
  includeSatelliteView: boolean,
  zoom: number = 16
): Promise<string> {
  const W = 680;
  const H = 360;
  const TILE = 256;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable');

  ctx.fillStyle = '#F3F4F6';
  ctx.fillRect(0, 0, W, H);

  const center = indusBbgLatLonToTile(lat, lon, zoom);
  const maxTile = Math.pow(2, zoom) - 1;
  const startX = Math.floor(center.x - W / (2 * TILE));
  const endX = Math.floor(center.x + W / (2 * TILE));
  const startY = Math.max(0, Math.floor(center.y - H / (2 * TILE)));
  const endY = Math.min(maxTile, Math.floor(center.y + H / (2 * TILE)));

  const tasks: Promise<boolean>[] = [];
  for (let tx = startX; tx <= endX; tx++) {
    for (let ty = startY; ty <= endY; ty++) {
      const drawX = Math.round(W / 2 + (tx - center.x) * TILE);
      const drawY = Math.round(H / 2 + (ty - center.y) * TILE);
      tasks.push(
        new Promise<boolean>((resolve) => {
          const img = new Image();
          img.crossOrigin = 'anonymous';
          img.onload = () => {
            try {
              ctx.drawImage(img, drawX, drawY, TILE, TILE);
              resolve(true);
            } catch {
              resolve(false);
            }
          };
          img.onerror = () => resolve(false);
          img.src = indusBbgTileUrl(zoom, tx, ty, includeSatelliteView);
        })
      );
    }
  }

  const results = await Promise.all(tasks);
  if (!results.some(Boolean)) {
    throw new Error('Map tiles could not be loaded');
  }

  // Draw crisp red pin marker centered on (lat, lon)
  const px = W / 2;
  const py = H / 2;
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath();
  ctx.ellipse(px, py + 2, 8, 3, 0, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = '#DC2626';
  ctx.strokeStyle = '#FFFFFF';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(px, py);
  ctx.bezierCurveTo(px - 14, py - 14, px - 14, py - 32, px, py - 32);
  ctx.bezierCurveTo(px + 14, py - 32, px + 14, py - 14, px, py);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = '#FFFFFF';
  ctx.beginPath();
  ctx.arc(px, py - 21, 4.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  // Attribution & subtle coordinate stamp
  ctx.fillStyle = 'rgba(255,255,255,0.82)';
  ctx.fillRect(W - 190, H - 18, 188, 16);
  ctx.fillStyle = '#111827';
  ctx.font = '10px sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(
    includeSatelliteView ? 'Imagery © Esri' : '© OpenStreetMap contributors',
    W - 6,
    H - 6
  );

  try {
    return canvas.toDataURL('image/png');
  } catch {
    throw new Error('Map canvas export blocked by CORS');
  }
}

async function compressIndusBbgMapFileToDataUrl(file: File): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Could not read selected image file'));
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      const img = new Image();
      img.onerror = () => resolve(dataUrl);
      img.onload = () => {
        const maxW = 1400;
        const scale = img.width > maxW ? maxW / img.width : 1;
        const c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(img.width * scale));
        c.height = Math.max(1, Math.round(img.height * scale));
        const ctx = c.getContext('2d');
        if (!ctx) return resolve(dataUrl);
        ctx.fillStyle = '#FFFFFF';
        ctx.fillRect(0, 0, c.width, c.height);
        ctx.drawImage(img, 0, 0, c.width, c.height);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      img.src = dataUrl;
    };
    reader.readAsDataURL(file);
  });
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 12 (C25): PHOTOGRAPHS Helpers (R120-R123)
// ─────────────────────────────────────────────────────────────────────────────
const INDUS_BBG_PHOTO_CAPTION_OPTIONS = [
  'Front Elevation',
  'Approach Road',
  'Side View',
  'Living Room / Interior',
  'Kitchen',
  'Bathroom',
  'Staircase / Roof',
  'Boundary',
  'Valuer Selfie at Site',
] as const;

const INDUS_BBG_RECOMMENDED_CAPTIONS = [
  'Front Elevation',
  'Approach Road',
  'Living Room / Interior',
  'Valuer Selfie at Site',
] as const;

interface IndusBbgPhotoItem {
  id: string;
  url: string;
  name: string;
  size?: number;
  hash?: string;
  captionPreset: string;
  captionCustomMode: boolean;
  captionCustomText: string;
  includeInExport: boolean;
  rotation: number;
  exifLat?: number | null;
  exifLng?: number | null;
  exifDate?: string;
  stampEnabled?: boolean;
  stampEditOn?: boolean;
  stampText?: string;
}

function getIndusBbgPhotoCaption(p: IndusBbgPhotoItem): string {
  if (p.captionCustomMode) return String(p.captionCustomText || '').trim();
  return String(p.captionPreset || '').trim();
}

function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function formatDistanceMeters(m: number): string {
  if (!Number.isFinite(m)) return '';
  if (m >= 1000) return `${(m / 1000).toFixed(2)} km`;
  return `${Math.round(m)} m`;
}

function formatIndusBbgPhotoStamp(
  p: IndusBbgPhotoItem,
  visitDate: string,
  c24Lat: number | null,
  c24Lon: number | null
): string {
  const datePart = p.exifDate || (visitDate ? String(visitDate).trim() : '');
  const lat = p.exifLat ?? c24Lat;
  const lon = p.exifLng ?? c24Lon;
  const gpsPart =
    lat !== null && lon !== null && Number.isFinite(lat) && Number.isFinite(lon)
      ? `${lat.toFixed(6)}, ${lon.toFixed(6)}`
      : '';
  return [datePart, gpsPart].filter(Boolean).join(' | ');
}

function readAscii(view: DataView, offset: number, len: number): string {
  let out = '';
  for (let i = 0; i < len && offset + i < view.byteLength; i++) {
    out += String.fromCharCode(view.getUint8(offset + i));
  }
  return out;
}

/**
 * Lightweight zero-dependency EXIF parser for JPEG APP1 segments.
 * Extracts GPS coordinates and DateTimeOriginal when available.
 */
function parseExifFromJpeg(buf: ArrayBuffer): { lat: number | null; lng: number | null; date: string } {
  const empty = { lat: null, lng: null, date: '' };
  try {
    const view = new DataView(buf);
    if (view.byteLength < 12 || view.getUint16(0, false) !== 0xffd8) return empty;
    let offset = 2;
    while (offset + 4 < view.byteLength) {
      const marker = view.getUint16(offset, false);
      offset += 2;
      if (marker === 0xffda || marker === 0xffd9) break;
      const segLen = view.getUint16(offset, false);
      if (marker === 0xffe1 && segLen > 8 && readAscii(view, offset + 2, 6) === 'Exif\0\0') {
        const tiff = offset + 8;
        const le = readAscii(view, tiff, 2) === 'II';
        const getU16 = (o: number) => view.getUint16(tiff + o, le);
        const getU32 = (o: number) => view.getUint32(tiff + o, le);
        const getRat = (o: number) => {
          const num = view.getUint32(tiff + o, le);
          const den = view.getUint32(tiff + o + 4, le);
          return den ? num / den : 0;
        };
        const ifd0 = getU32(4);
        let exifIfd = 0;
        let gpsIfd = 0;
        let dateStr = '';
        const count0 = getU16(ifd0);
        for (let i = 0; i < count0; i++) {
          const e = ifd0 + 2 + i * 12;
          if (tiff + e + 12 > view.byteLength) break;
          const tag = getU16(e);
          if (tag === 0x8769) exifIfd = getU32(e + 8);
          else if (tag === 0x8825) gpsIfd = getU32(e + 8);
          else if (tag === 0x0132 && !dateStr) dateStr = readAscii(view, tiff + getU32(e + 8), 10);
        }
        if (exifIfd) {
          const ce = getU16(exifIfd);
          for (let i = 0; i < ce; i++) {
            const e = exifIfd + 2 + i * 12;
            if (tiff + e + 12 > view.byteLength) break;
            if (getU16(e) === 0x9003) {
              dateStr = readAscii(view, tiff + getU32(e + 8), 10);
              break;
            }
          }
        }
        let lat: number | null = null;
        let lng: number | null = null;
        if (gpsIfd) {
          const cg = getU16(gpsIfd);
          let latRef = 'N';
          let lonRef = 'E';
          let latArr: number[] | null = null;
          let lonArr: number[] | null = null;
          for (let i = 0; i < cg; i++) {
            const e = gpsIfd + 2 + i * 12;
            if (tiff + e + 12 > view.byteLength) break;
            const tag = getU16(e);
            if (tag === 1) latRef = readAscii(view, tiff + e + 8, 1);
            else if (tag === 2) {
              const vo = getU32(e + 8);
              latArr = [getRat(vo), getRat(vo + 8), getRat(vo + 16)];
            } else if (tag === 3) lonRef = readAscii(view, tiff + e + 8, 1);
            else if (tag === 4) {
              const vo = getU32(e + 8);
              lonArr = [getRat(vo), getRat(vo + 8), getRat(vo + 16)];
            }
          }
          if (latArr) lat = (latArr[0] + latArr[1] / 60 + latArr[2] / 3600) * (latRef === 'S' ? -1 : 1);
          if (lonArr) lng = (lonArr[0] + lonArr[1] / 60 + lonArr[2] / 3600) * (lonRef === 'W' ? -1 : 1);
        }
        const isoDate = /^\d{4}:\d{2}:\d{2}$/.test(dateStr) ? dateStr.replace(/:/g, '-') : '';
        return { lat, lng, date: isoDate };
      }
      offset += segLen;
    }
  } catch {
    return empty;
  }
  return empty;
}

async function computeFileSha256(file: File): Promise<string> {
  try {
    if (typeof crypto === 'undefined' || !crypto.subtle) return '';
    const buf = await file.arrayBuffer();
    const hash = await crypto.subtle.digest('SHA-256', buf);
    return Array.from(new Uint8Array(hash))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  } catch {
    return '';
  }
}

async function renderIndusBbgPhotoExportDataUrl(
  src: string,
  rotationDeg: number,
  stampText?: string,
  maxEdge: number = 1400
): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onerror = () => reject(new Error('Image decode failed'));
    img.onload = () => {
      const rot = ((rotationDeg % 360) + 360) % 360;
      const swap = rot === 90 || rot === 270;
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      const maxDim = Math.max(srcW, srcH);
      const scale = maxDim > maxEdge ? maxEdge / maxDim : 1;
      const drawW = Math.max(1, Math.round(srcW * scale));
      const drawH = Math.max(1, Math.round(srcH * scale));
      const c = document.createElement('canvas');
      c.width = swap ? drawH : drawW;
      c.height = swap ? drawW : drawH;
      const ctx = c.getContext('2d');
      if (!ctx) return reject(new Error('Canvas unavailable'));
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.save();
      ctx.translate(c.width / 2, c.height / 2);
      ctx.rotate((rot * Math.PI) / 180);
      ctx.drawImage(img, -drawW / 2, -drawH / 2, drawW, drawH);
      ctx.restore();

      if (stampText && stampText.trim()) {
        const fontPx = Math.max(14, Math.round(c.width * 0.022));
        ctx.font = `bold ${fontPx}px sans-serif`;
        const pad = Math.round(fontPx * 0.45);
        const tw = ctx.measureText(stampText).width;
        const bx = c.width - tw - pad * 2 - 8;
        const by = c.height - fontPx - pad * 2 - 8;
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        ctx.fillRect(Math.max(4, bx), Math.max(4, by), tw + pad * 2, fontPx + pad * 2);
        ctx.fillStyle = '#FFFFFF';
        ctx.textBaseline = 'top';
        ctx.fillText(stampText, Math.max(4, bx) + pad, Math.max(4, by) + pad);
      }

      resolve(c.toDataURL('image/jpeg', 0.82));
    };
    img.src = src;
  });
}

function hydrateIndusBbgPhotoItems(raw: Record<string, any>): IndusBbgPhotoItem[] {
  if (Array.isArray(raw.indusBbgPhotoItems)) {
    return raw.indusBbgPhotoItems.map((p: any, idx: number) => ({
      id: String(p?.id || `photo-${idx}-${Date.now()}`),
      url: String(p?.url || ''),
      name: String(p?.name || `Photograph ${idx + 1}`),
      size: typeof p?.size === 'number' ? p.size : undefined,
      hash: p?.hash ? String(p.hash) : undefined,
      captionPreset: String(p?.captionPreset ?? ''),
      captionCustomMode: Boolean(p?.captionCustomMode),
      captionCustomText: String(p?.captionCustomText ?? ''),
      includeInExport: p?.includeInExport !== undefined ? Boolean(p.includeInExport) : true,
      rotation: Number(p?.rotation) || 0,
      exifLat: typeof p?.exifLat === 'number' ? p.exifLat : null,
      exifLng: typeof p?.exifLng === 'number' ? p.exifLng : null,
      exifDate: p?.exifDate ? String(p.exifDate) : '',
      stampEnabled: Boolean(p?.stampEnabled),
      stampEditOn: Boolean(p?.stampEditOn),
      stampText: p?.stampText ? String(p.stampText) : '',
    }));
  }
  const urls: string[] = Array.isArray(raw.propertyImages) ? raw.propertyImages : [];
  const names: string[] = Array.isArray(raw.propertyImageNames) ? raw.propertyImageNames : [];
  return urls.map((url, idx) => {
    const nm = String(names[idx] || '');
    const isPreset = (INDUS_BBG_PHOTO_CAPTION_OPTIONS as readonly string[]).includes(nm);
    return {
      id: `photo-migrated-${idx}`,
      url: String(url),
      name: nm || `Photograph ${idx + 1}`,
      captionPreset: isPreset ? nm : '',
      captionCustomMode: Boolean(nm && !isPreset),
      captionCustomText: nm && !isPreset ? nm : '',
      includeInExport: true,
      rotation: 0,
      exifLat: null,
      exifLng: null,
      exifDate: '',
      stampEnabled: false,
      stampEditOn: false,
      stampText: '',
    };
  });
}

function syncLegacyPhotoArrays(items: IndusBbgPhotoItem[]) {
  return {
    indusBbgPhotoItems: items,
    propertyImages: items.map((p) => p.url),
    propertyImageNames: items.map((p) => getIndusBbgPhotoCaption(p) || p.name),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 13 (C26): Sign-Off Footer Helpers (R124-R126)
// ─────────────────────────────────────────────────────────────────────────────
const INDUS_BBG_FOOTER_FIRM_DEFAULT = 'S MOHANTY ASSOCIATES';
const INDUS_BBG_FOOTER_PLACE_OPTIONS = [
  'Bhubaneswar',
  'Cuttack',
  'Puri',
  'Khorda',
  'Rourkela',
  'Sambalpur',
] as const;

function extractCityOrDistrictFrom3A(next: Record<string, any>): string {
  const tahasilHelper = String(next.indusBbgAddrTahasil || '').trim();
  if (tahasilHelper) return tahasilHelper;

  const addr = String(next.indusBbgPropertyAddressSite || '').trim();
  if (addr) {
    const cityMatch = addr.match(/(?:Tahasil|Tehsil|City)\s*[-:]\s*([A-Za-z][A-Za-z ]*?)(?=,|\s*(?:PS|Dist|Odisha|State|Pin|$))/i);
    if (cityMatch?.[1]?.trim()) return cityMatch[1].trim();
  }

  const distHelper = String(next.indusBbgAddrDist || '').trim();
  if (distHelper) return distHelper;

  if (addr) {
    const distMatch = addr.match(/Dist(?:rict)?\s*[-:]\s*([A-Za-z][A-Za-z ]*?)(?=,|\s*(?:Odisha|State|Pin|$))/i);
    if (distMatch?.[1]?.trim()) return distMatch[1].trim();
  }

  return 'Bhubaneswar';
}

function computeSyncedSection13State(next: Record<string, any>) {
  const sameAsReport = next.indusBbgFooterDateSameAsReport !== false;
  const dateEditOn = Boolean(next.indusBbgFooterDateEditOn);
  const footerDate =
    sameAsReport && !dateEditOn
      ? toIndusBbgISODate(next.indusBbgDateOfReport)
      : toIndusBbgISODate(next.indusBbgFooterDate);

  const placeEditOn = Boolean(next.indusBbgValuationPlaceEditOn);
  if (!placeEditOn) {
    const extracted = extractCityOrDistrictFrom3A(next);
    const matched = INDUS_BBG_FOOTER_PLACE_OPTIONS.find(
      (opt) => opt.toLowerCase() === extracted.toLowerCase()
    );
    if (matched) {
      return {
        indusBbgFooterDate: footerDate,
        indusBbgValuationPlace: matched,
        indusBbgValuationPlaceCustomMode: false,
      };
    }
    return {
      indusBbgFooterDate: footerDate,
      indusBbgValuationPlace: extracted,
      indusBbgValuationPlaceCustomMode: true,
      indusBbgValuationPlaceCustomText: extracted,
    };
  }

  const curPlace = Boolean(next.indusBbgValuationPlaceCustomMode)
    ? String(next.indusBbgValuationPlaceCustomText || '').trim()
    : String(next.indusBbgValuationPlace || '').trim();
  return {
    indusBbgFooterDate: footerDate,
    indusBbgValuationPlace: curPlace,
  };
}

/** Edit Switch: OFF (White) locked -> ON (Green) unlocked for manual override, with optional Reset link */
function IndusBbgEditSwitch({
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
function IndusBbgPrefillFieldWrapper({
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
function IndusBbgAutoTextarea({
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
function sanitizeIndusBbgPhone(rawPhone: string): string {
  let digits = String(rawPhone ?? '').replace(/[\s\-()]/g, '');
  if (digits.startsWith('+91')) digits = digits.slice(3);
  else if (digits.startsWith('91') && digits.length === 12) digits = digits.slice(2);
  else if (digits.startsWith('0') && digits.length === 11) digits = digits.slice(1);
  return digits.replace(/\D/g, '').slice(0, 10);
}

/** Export concatenation rule for 2.D (R013) into merged cell C5-C8 */
function formatIndusBbgPersonMetExport(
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
      phone: sanitizeIndusBbgPhone(pPart),
      phoneNA: false,
      rowNA: false,
    };
  }
  return { name: s, phone: '', phoneNA: false, rowNA: false };
}

/** Single-choice Dropdown with `Custom` as the last option revealing a fixed-size single-line input below */
function IndusBbgDropdownWithCustom({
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
      <IndusBbgPrefillFieldWrapper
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
      </IndusBbgPrefillFieldWrapper>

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

export const INDUSIND_BBG_CONFIG: BankConfig = {
  bankId: 'INDUSIND BANK',
  subTemplateId: 'BBG',
  displayName: 'IndusInd Bank — BBG (Business Banking Group)',
  defaultValues: {},
};

export interface IndusIndBBGProps {
  projectId: string;
  projectCode: string;
  initialFields: any;
  status: string;
  userRole: string;
  bucketImages?: any[];
  prefill?: any;
  onResetWizard?: () => void;
}

export default function IndusIndBBG({
  projectId,
  projectCode,
  initialFields,
  status,
  userRole,
  bucketImages = [],
  prefill,
  onResetWizard,
}: IndusIndBBGProps) {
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
    const initState = {
      ...raw,
      bankName: 'INDUSIND BANK',
      organisationTemplate: 'INDUSIND BANK',
      organisationSubTemplate: 'BBG',
      refNo: raw.refNo || projectCode || '',

      // C01 Document Title Banner
      indusBbgReportTitle: raw.indusBbgReportTitle || INDUS_BBG_REPORT_TITLE_DEFAULT,
      indusBbgReportTitleEditOn: Boolean(raw.indusBbgReportTitleEditOn),
      indusBbgReportTitleCustomMode: Boolean(raw.indusBbgReportTitleCustomMode),
      indusBbgReportTitleCustomText: raw.indusBbgReportTitleCustomText || '',

      // 1 General Details (C02)
      indusBbgValuationRequestedBy: raw.indusBbgValuationRequestedBy || INDUS_BBG_REQUESTED_BY_DEFAULT,
      indusBbgValuationRequestedByEditOn: Boolean(raw.indusBbgValuationRequestedByEditOn),
      indusBbgValuationRequestedByCustomMode: Boolean(raw.indusBbgValuationRequestedByCustomMode),
      indusBbgValuationRequestedByCustomText: raw.indusBbgValuationRequestedByCustomText || '',

      indusBbgPropertyOccupiedBy: raw.indusBbgPropertyOccupiedBy || 'Vacant',
      indusBbgPropertyOccupiedByCustomMode: Boolean(raw.indusBbgPropertyOccupiedByCustomMode),
      indusBbgPropertyOccupiedByCustomText: raw.indusBbgPropertyOccupiedByCustomText || '',

      indusBbgPurposeOfValuation: raw.indusBbgPurposeOfValuation || INDUS_BBG_PURPOSE_DEFAULT,
      indusBbgPurposeOfValuationEditOn: Boolean(raw.indusBbgPurposeOfValuationEditOn),
      indusBbgPurposeOfValuationCustomMode: Boolean(raw.indusBbgPurposeOfValuationCustomMode),
      indusBbgPurposeOfValuationCustomText: raw.indusBbgPurposeOfValuationCustomText || '',

      indusBbgDateOfReport: toIndusBbgISODate(raw.indusBbgDateOfReport) || getTodayISODate(),
      indusBbgDateOfReportEditOn: Boolean(raw.indusBbgDateOfReportEditOn),

      indusBbgFieldEngineerName: raw.indusBbgFieldEngineerName || p.firstFieldAgentName || '',
      indusBbgFieldEngineerNameCustomMode: Boolean(raw.indusBbgFieldEngineerNameCustomMode),
      indusBbgFieldEngineerNameCustomText: raw.indusBbgFieldEngineerNameCustomText || '',

      indusBbgVisitDateSameAsReport: Boolean(raw.indusBbgVisitDateSameAsReport),
      indusBbgDateOfVisit: toIndusBbgISODate(raw.indusBbgDateOfVisit),
      indusBbgDateOfVisitEditOn: Boolean(raw.indusBbgDateOfVisitEditOn),

      indusBbgVettedByName: raw.indusBbgVettedByName || INDUS_BBG_SIGNING_VALUER_DEFAULT,
      indusBbgVettedByNameEditOn: Boolean(raw.indusBbgVettedByNameEditOn),
      indusBbgVettedByNameCustomMode: Boolean(raw.indusBbgVettedByNameCustomMode),
      indusBbgVettedByNameCustomText: raw.indusBbgVettedByNameCustomText || '',

      // 2 Customer Details (C03)
      ...(() => {
        const legacyD = parseLegacyPersonMet(raw.indusBbgPersonMetAtSite);
        const rowNA = raw.indusBbgPersonMetNA !== undefined ? Boolean(raw.indusBbgPersonMetNA) : legacyD.rowNA;
        const phoneNA = rowNA || (raw.indusBbgPersonMetPhoneNA !== undefined ? Boolean(raw.indusBbgPersonMetPhoneNA) : legacyD.phoneNA);
        const metName = raw.indusBbgPersonMetName !== undefined ? String(raw.indusBbgPersonMetName) : legacyD.name;
        const metPhone = raw.indusBbgPersonMetPhone !== undefined ? sanitizeIndusBbgPhone(raw.indusBbgPersonMetPhone) : legacyD.phone;
        const appNoNA = Boolean(raw.indusBbgApplicationNumberNA);
        return {
          indusBbgCustomerName: raw.indusBbgCustomerName || p.applicantName || p.contactName || '',
          indusBbgApplicationNumberNA: appNoNA,
          indusBbgApplicationNumber: appNoNA ? 'N.A.' : raw.indusBbgApplicationNumber || '',
          indusBbgOwnerSameAsCustomer: Boolean(raw.indusBbgOwnerSameAsCustomer),
          indusBbgPropertyOwnerNameEditOn: Boolean(raw.indusBbgPropertyOwnerNameEditOn),
          indusBbgPropertyOwnerName: raw.indusBbgPropertyOwnerName || p.ownerName || '',
          indusBbgPersonMetNA: rowNA,
          indusBbgPersonMetSameAsCustomer: Boolean(raw.indusBbgPersonMetSameAsCustomer),
          indusBbgPersonMetNameEditOn: Boolean(raw.indusBbgPersonMetNameEditOn),
          indusBbgPersonMetName: metName,
          indusBbgPersonMetPhoneNA: phoneNA,
          indusBbgPersonMetPhone: metPhone,
          indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(rowNA, metName, phoneNA, metPhone),
        };
      })(),

      // 3 Property Details (C04)
      ...(() => {
        const rawSite = String(raw.indusBbgPropertyAddressSite || p.propertyAddress || '');
        const initialBase =
          raw.indusBbgPropertyAddressSiteBase !== undefined
            ? String(raw.indusBbgPropertyAddressSiteBase)
            : stripTrailingMobSuffix(rawSite);
        const sitePhoneNA = Boolean(raw.indusBbgSitePhoneNA);
        const sitePhoneFrom2D = Boolean(raw.indusBbgSitePhoneFrom2D);
        const sitePhone = sitePhoneNA ? '' : sanitizeIndusBbgPhone(raw.indusBbgSitePhone || '');
        const legalNA = Boolean(raw.indusBbgPropertyAddressLegalNA);
        const legalVal = legalNA ? 'N.A.' : String(raw.indusBbgPropertyAddressLegal || '');
        const landmarkNA = Boolean(raw.indusBbgNearbyLandmarkNA);
        return {
          indusBbgSiteAddrUseHelper: Boolean(raw.indusBbgSiteAddrUseHelper),
          indusBbgSiteAddrEditOn: Boolean(raw.indusBbgSiteAddrEditOn),
          indusBbgAddrKhataNo: raw.indusBbgAddrKhataNo || '',
          indusBbgAddrPlotNo: raw.indusBbgAddrPlotNo || '',
          indusBbgAddrScheme: raw.indusBbgAddrScheme || '',
          indusBbgAddrHouseNo: raw.indusBbgAddrHouseNo || '',
          indusBbgAddrMouza: raw.indusBbgAddrMouza || '',
          indusBbgAddrTahasil: raw.indusBbgAddrTahasil || '',
          indusBbgAddrPS: raw.indusBbgAddrPS || '',
          indusBbgAddrDist: raw.indusBbgAddrDist || '',
          indusBbgAddrState: raw.indusBbgAddrState || 'Odisha',
          indusBbgAddrStateCustomMode: Boolean(raw.indusBbgAddrStateCustomMode),
          indusBbgAddrStateCustomText: raw.indusBbgAddrStateCustomText || '',
          indusBbgAddrPin: String(raw.indusBbgAddrPin || '').replace(/\D/g, '').slice(0, 6),

          indusBbgSitePhoneFrom2D: sitePhoneFrom2D,
          indusBbgSitePhoneEditOn: Boolean(raw.indusBbgSitePhoneEditOn),
          indusBbgSitePhoneNA: sitePhoneNA,
          indusBbgSitePhone: sitePhone,

          indusBbgPropertyAddressSiteBase: initialBase,
          indusBbgPropertyAddressSite: formatIndusBbgSiteAddressExport(
            initialBase,
            sitePhoneFrom2D,
            sitePhoneNA,
            sitePhone
          ),

          indusBbgPropertyAddressLegalNA: legalNA,
          indusBbgLegalAddrSameAsSite: Boolean(raw.indusBbgLegalAddrSameAsSite),
          indusBbgPropertyAddressLegalEditOn: Boolean(raw.indusBbgPropertyAddressLegalEditOn),
          indusBbgPropertyAddressLegal: legalVal,

          indusBbgNearbyLandmarkNA: landmarkNA,
          indusBbgNearbyLandmark: landmarkNA ? 'N.A.' : raw.indusBbgNearbyLandmark || p.nearestLandmark || '',
        };
      })(),

      // 4 Document Details (C05 & C06)
      ...(() => {
        const selectedDocs: string[] = Array.isArray(raw.indusBbgSelectedPerusalDocs)
          ? raw.indusBbgSelectedPerusalDocs
          : [];
        const docListRaw = String(raw.indusBbgDocListPerusal || '');
        const hasLegacyDocText = selectedDocs.length === 0 && docListRaw.trim().length > 0 && !/^n\/?\.?a\.?$/i.test(docListRaw.trim());
        const base4 = {
          indusBbgSingleApprovalRef:
            raw.indusBbgSingleApprovalRef !== undefined ? Boolean(raw.indusBbgSingleApprovalRef) : true,
          indusBbgSeparateApprovalInputs: Boolean(raw.indusBbgSeparateApprovalInputs),

          indusBbgLayoutPlanProvided: normalizeIndusBbgYesNo(raw.indusBbgLayoutPlanProvided),
          indusBbgLayoutAuthority: raw.indusBbgLayoutAuthority || INDUS_BBG_AUTHORITY_DEFAULT,
          indusBbgLayoutAuthorityNA: Boolean(raw.indusBbgLayoutAuthorityNA),
          indusBbgLayoutAuthorityEditOn: Boolean(raw.indusBbgLayoutAuthorityEditOn),
          indusBbgLayoutAuthorityCustomMode: Boolean(raw.indusBbgLayoutAuthorityCustomMode),
          indusBbgLayoutAuthorityCustomText: raw.indusBbgLayoutAuthorityCustomText || '',
          indusBbgLayoutDateNumber: raw.indusBbgLayoutDateNumber || '',
          indusBbgLayoutDateNumberNA: Boolean(raw.indusBbgLayoutDateNumberNA),
          indusBbgLayoutDateNumberEditOn: Boolean(raw.indusBbgLayoutDateNumberEditOn),
          indusBbgLayoutRefNo: raw.indusBbgLayoutRefNo || '',
          indusBbgLayoutApprovalDate: toIndusBbgISODate(raw.indusBbgLayoutApprovalDate),

          indusBbgBuildingPlanProvided: normalizeIndusBbgYesNo(raw.indusBbgBuildingPlanProvided),
          indusBbgBuildingAuthority: raw.indusBbgBuildingAuthority || '',
          indusBbgBuildingAuthorityNA: Boolean(raw.indusBbgBuildingAuthorityNA),
          indusBbgBuildingAuthorityEditOn: Boolean(raw.indusBbgBuildingAuthorityEditOn),
          indusBbgBuildingAuthorityCustomMode: Boolean(raw.indusBbgBuildingAuthorityCustomMode),
          indusBbgBuildingAuthorityCustomText: raw.indusBbgBuildingAuthorityCustomText || '',
          indusBbgBuildingDateNumber: raw.indusBbgBuildingDateNumber || '',
          indusBbgBuildingDateNumberNA: Boolean(raw.indusBbgBuildingDateNumberNA),
          indusBbgBuildingDateNumberEditOn: Boolean(raw.indusBbgBuildingDateNumberEditOn),
          indusBbgBuildingRefNo: raw.indusBbgBuildingRefNo || '',
          indusBbgBuildingApprovalDate: toIndusBbgISODate(raw.indusBbgBuildingApprovalDate),

          indusBbgConstPermissionProvided: normalizeIndusBbgYesNo(raw.indusBbgConstPermissionProvided),
          indusBbgConstAuthority: raw.indusBbgConstAuthority || '',
          indusBbgConstAuthorityNA: Boolean(raw.indusBbgConstAuthorityNA),
          indusBbgConstAuthorityEditOn: Boolean(raw.indusBbgConstAuthorityEditOn),
          indusBbgConstAuthorityCustomMode: Boolean(raw.indusBbgConstAuthorityCustomMode),
          indusBbgConstAuthorityCustomText: raw.indusBbgConstAuthorityCustomText || '',
          indusBbgConstDateNumber: raw.indusBbgConstDateNumber || '',
          indusBbgConstDateNumberNA: Boolean(raw.indusBbgConstDateNumberNA),
          indusBbgConstDateNumberEditOn: Boolean(raw.indusBbgConstDateNumberEditOn),
          indusBbgConstRefNo: raw.indusBbgConstRefNo || '',
          indusBbgConstApprovalDate: toIndusBbgISODate(raw.indusBbgConstApprovalDate),

          indusBbgApprovedUsage: normalizeIndusBbgUsagePreset(raw.indusBbgApprovedUsage),
          indusBbgApprovedUsageNA: Boolean(raw.indusBbgApprovedUsageNA),
          indusBbgApprovedUsageCustomMode: Boolean(raw.indusBbgApprovedUsageCustomMode),
          indusBbgApprovedUsageCustomText: raw.indusBbgApprovedUsageCustomText || '',

          indusBbgUsageSameAsApproved: Boolean(raw.indusBbgUsageSameAsApproved),
          indusBbgUsageAtSite: normalizeIndusBbgUsagePreset(raw.indusBbgUsageAtSite),
          indusBbgUsageAtSiteNA: Boolean(raw.indusBbgUsageAtSiteNA),
          indusBbgUsageAtSiteEditOn: Boolean(raw.indusBbgUsageAtSiteEditOn),
          indusBbgUsageAtSiteCustomMode: Boolean(raw.indusBbgUsageAtSiteCustomMode),
          indusBbgUsageAtSiteCustomText: raw.indusBbgUsageAtSiteCustomText || '',

          indusBbgSelectedPerusalDocs: selectedDocs,
          indusBbgDocOtherChecked: Boolean(raw.indusBbgDocOtherChecked),
          indusBbgDocOtherText: raw.indusBbgDocOtherText || '',
          indusBbgDocListPerusalNA: Boolean(raw.indusBbgDocListPerusalNA),
          indusBbgDocListPerusalEditOn:
            raw.indusBbgDocListPerusalEditOn !== undefined
              ? Boolean(raw.indusBbgDocListPerusalEditOn)
              : hasLegacyDocText,
          indusBbgDocListPerusal: docListRaw,
        };
        return {
          ...base4,
          ...computeSyncedSection4State(base4),
        };
      })(),

      // 5 Physical Details (C07-C11)
      ...(() => {
        const bInit: Record<string, any> = {};
        for (const dir of INDUS_BBG_DIRECTIONS) {
          const dVal = String(raw[`indusBbgBoundary${dir}Doc`] ?? (prefill as any)?.[`boundary${dir}`] ?? '').trim();
          const sVal = String(raw[`indusBbgBoundary${dir}Site`] ?? (prefill as any)?.[`boundary${dir}`] ?? '').trim();
          const dNA = Boolean(raw[`indusBbgBoundary${dir}DocNA`]) || /^n\/?\.?a\.?$/i.test(dVal);
          bInit[`indusBbgBoundary${dir}DocNA`] = dNA;
          bInit[`indusBbgBoundary${dir}Doc`] = dNA ? 'N.A.' : dVal;
          bInit[`indusBbgBoundary${dir}SameAsDoc`] = Boolean(raw[`indusBbgBoundary${dir}SameAsDoc`]);
          bInit[`indusBbgBoundary${dir}SiteEditOn`] = Boolean(raw[`indusBbgBoundary${dir}SiteEditOn`]);
          bInit[`indusBbgBoundary${dir}Site`] = sVal;
        }
        const rawFloors = getDefaultIndusBbgFloors(raw.indusBbgFloorDescriptionItems);
        const ageRaw = String(raw.indusBbgAgeOfProperty ?? '');
        const ageNA = Boolean(raw.indusBbgAgeOfPropertyNA) || /^n\/?\.?a\.?$/i.test(ageRaw.trim());
        const resRaw = String(raw.indusBbgResidualAge ?? '');
        const resNA = ageNA || Boolean(raw.indusBbgResidualAgeNA) || /^n\/?\.?a\.?$/i.test(resRaw.trim());
        const base5 = {
          ...bInit,
          indusBbgCopyAllBoundaries: Boolean(raw.indusBbgCopyAllBoundaries),
          indusBbgBoundariesMatching: stripIndusBbgPlaceholderSlash(raw.indusBbgBoundariesMatching),
          indusBbgBoundariesMatchingNA: Boolean(raw.indusBbgBoundariesMatchingNA),
          indusBbgBoundariesMatchingEditOn: Boolean(raw.indusBbgBoundariesMatchingEditOn),
          indusBbgBoundariesRemarks: String(raw.indusBbgBoundariesRemarks ?? '').trim(),
          indusBbgBoundariesRemarksNA: Boolean(raw.indusBbgBoundariesRemarksNA),
          indusBbgBoundariesRemarksEditOn: Boolean(raw.indusBbgBoundariesRemarksEditOn),

          indusBbgPlotDetailsDoc: String(raw.indusBbgPlotDetailsDoc ?? '').trim(),
          indusBbgPlotDetailsDocNA: Boolean(raw.indusBbgPlotDetailsDocNA),
          indusBbgPlotDetailsExtract3B: Boolean(raw.indusBbgPlotDetailsExtract3B),
          indusBbgPlotDetailsDocEditOn: Boolean(raw.indusBbgPlotDetailsDocEditOn),

          indusBbgPlotDemarcated: stripIndusBbgPlaceholderSlash(raw.indusBbgPlotDemarcated),
          indusBbgApprovedLandUse: stripIndusBbgPlaceholderSlash(raw.indusBbgApprovedLandUse),
          indusBbgApprovedLandUseNA: Boolean(raw.indusBbgApprovedLandUseNA) || String(raw.indusBbgApprovedLandUse ?? '').trim().toUpperCase() === 'NA',
          indusBbgApprovedLandUseEditOn: Boolean(raw.indusBbgApprovedLandUseEditOn),
          indusBbgSurroundingInfrastructure: stripIndusBbgPlaceholderSlash(raw.indusBbgSurroundingInfrastructure),
          indusBbgNatureOfLocality: stripIndusBbgPlaceholderSlash(raw.indusBbgNatureOfLocality),
          indusBbgClassOfLocality: stripIndusBbgPlaceholderSlash(raw.indusBbgClassOfLocality),
          indusBbgPropertyLocationLimit: stripIndusBbgPlaceholderSlash(raw.indusBbgPropertyLocationLimit),
          indusBbgPropertyLocationLimitEditOn: Boolean(raw.indusBbgPropertyLocationLimitEditOn),
          indusBbgPropertyLocationLimitCustomMode: Boolean(raw.indusBbgPropertyLocationLimitCustomMode),
          indusBbgPropertyLocationLimitCustomText: raw.indusBbgPropertyLocationLimitCustomText || '',
          indusBbgDistanceFromOffice: String(raw.indusBbgDistanceFromOffice ?? '').trim(),
          indusBbgElectricityConnection: stripIndusBbgPlaceholderSlash(raw.indusBbgElectricityConnection),
          indusBbgElectricityConnectionNA: Boolean(raw.indusBbgElectricityConnectionNA),
          indusBbgTypeOfProperty: stripIndusBbgPlaceholderSlash(raw.indusBbgTypeOfProperty),
          indusBbgTypeOfPropertyEditOn: Boolean(raw.indusBbgTypeOfPropertyEditOn),
          indusBbgTypeOfPropertyCustomMode: Boolean(raw.indusBbgTypeOfPropertyCustomMode),
          indusBbgTypeOfPropertyCustomText: raw.indusBbgTypeOfPropertyCustomText || '',

          indusBbgFloorDescriptionItems: rawFloors,

          indusBbgTypeOfStructure: stripIndusBbgPlaceholderSlash(raw.indusBbgTypeOfStructure),
          indusBbgTypeOfStructureNA: Boolean(raw.indusBbgTypeOfStructureNA),
          indusBbgTypeOfStructureCustomMode: Boolean(raw.indusBbgTypeOfStructureCustomMode),
          indusBbgTypeOfStructureCustomText: raw.indusBbgTypeOfStructureCustomText || '',
          indusBbgInteriorsFinishing: stripIndusBbgPlaceholderSlash(raw.indusBbgInteriorsFinishing),
          indusBbgInteriorsFinishingNA: Boolean(raw.indusBbgInteriorsFinishingNA),
          indusBbgExteriorsFinishing: stripIndusBbgPlaceholderSlash(raw.indusBbgExteriorsFinishing),
          indusBbgExteriorsFinishingNA: Boolean(raw.indusBbgExteriorsFinishingNA),
          indusBbgMaintenanceLevel: stripIndusBbgPlaceholderSlash(raw.indusBbgMaintenanceLevel),
          indusBbgMaintenanceLevelNA: Boolean(raw.indusBbgMaintenanceLevelNA),
          indusBbgAgeOfProperty: ageNA ? 'N.A.' : cleanIndusBbgYearsNum(ageRaw),
          indusBbgAgeOfPropertyNA: ageNA,
          indusBbgResidualAge: resNA ? 'N.A.' : cleanIndusBbgYearsNum(resRaw),
          indusBbgResidualAgeNA: resNA,
          indusBbgResidualAgeEditOn: Boolean(raw.indusBbgResidualAgeEditOn),
          indusBbgSelectedAmenities: Array.isArray(raw.indusBbgSelectedAmenities) ? raw.indusBbgSelectedAmenities : [],
          indusBbgAmenitiesOtherChecked: Boolean(raw.indusBbgAmenitiesOtherChecked),
          indusBbgAmenitiesOtherText: raw.indusBbgAmenitiesOtherText || '',
          indusBbgAmenitiesNA: Boolean(raw.indusBbgAmenitiesNA),
          indusBbgAmenitiesEditOn: Boolean(raw.indusBbgAmenitiesEditOn),
          indusBbgAmenities: String(raw.indusBbgAmenities ?? '').trim(),
        };
        return base5;
      })(),

      // 6 Occupancy Details (C12)
      ...(() => {
        const compRaw = raw.indusBbgCompletionStatus;
        const compNA = Boolean(raw.indusBbgCompletionStatusNA) || /^n\/?\.?a\.?$/i.test(String(compRaw ?? '').trim());
        const compPct =
          raw.indusBbgCompletionStatusPct !== undefined
            ? clampIndusBbgPct(raw.indusBbgCompletionStatusPct)
            : String(compRaw ?? '').trim()
              ? clampIndusBbgPct(compRaw)
              : 100;
        const base6 = {
          indusBbgOccupancyStatus: String(raw.indusBbgOccupancyStatus ?? ''),
          indusBbgOccupancyStatusEditOn: Boolean(raw.indusBbgOccupancyStatusEditOn),
          indusBbgOccupancyStatusCustomMode: Boolean(raw.indusBbgOccupancyStatusCustomMode),
          indusBbgOccupancyStatusCustomText: raw.indusBbgOccupancyStatusCustomText || '',

          indusBbgOccupiedBy: String(raw.indusBbgOccupiedBy ?? ''),
          indusBbgOccupiedByNA: Boolean(raw.indusBbgOccupiedByNA),
          indusBbgOccupiedByEditOn: Boolean(raw.indusBbgOccupiedByEditOn),
          indusBbgOccupiedByCustomMode: Boolean(raw.indusBbgOccupiedByCustomMode),
          indusBbgOccupiedByCustomText: raw.indusBbgOccupiedByCustomText || '',

          indusBbgRelationshipOccupant: String(raw.indusBbgRelationshipOccupant ?? ''),
          indusBbgRelationshipOccupantNA: Boolean(raw.indusBbgRelationshipOccupantNA),
          indusBbgRelationshipOccupantEditOn: Boolean(raw.indusBbgRelationshipOccupantEditOn),

          indusBbgOccupantSince: String(raw.indusBbgOccupantSince ?? ''),
          indusBbgOccupantSinceNA: Boolean(raw.indusBbgOccupantSinceNA),
          indusBbgOccupantSinceEditOn: Boolean(raw.indusBbgOccupantSinceEditOn),

          indusBbgCompletionStatusNA: compNA,
          indusBbgCompletionStatusEditOn: Boolean(raw.indusBbgCompletionStatusEditOn),
          indusBbgCompletionStatusPct: compPct,
          indusBbgCompletionStatus: compNA ? 'N.A.' : `${compPct}%`,
          indusBbgCompletionStatusDecimal: compNA ? null : Number((compPct / 100).toFixed(4)),

          indusBbgRentalValue: String(raw.indusBbgRentalValue ?? ''),
          indusBbgRentalValueNA: Boolean(raw.indusBbgRentalValueNA),
          indusBbgRentalValueEditOn: Boolean(raw.indusBbgRentalValueEditOn),
        };
        return {
          ...base6,
          ...computeSyncedSection6State({
            ...base6,
            indusBbgPropertyOccupiedBy: raw.indusBbgPropertyOccupiedBy || 'Vacant',
          }),
        };
      })(),

      // 7 Specific comments (C13)
      ...(() => {
        const rawC = String(raw.indusBbgSpecificComments ?? '').trim();
        const isNA = Boolean(raw.indusBbgSpecificCommentsNA) || /^n\/?\.?a\.?$/i.test(rawC);
        const editOn =
          raw.indusBbgSpecificCommentsEditOn !== undefined
            ? Boolean(raw.indusBbgSpecificCommentsEditOn)
            : Boolean(rawC && !isNA);
        return {
          indusBbgSpecificCommentsNA: isNA,
          indusBbgSpecificCommentsEditOn: isNA ? false : editOn,
          indusBbgSpecificComments: isNA ? 'N.A.' : rawC,
        };
      })(),

      // 8 Valuation (C14–C20)
      ...(() => {
        const mode: 'land_building' | 'flat' = raw.indusBbgValuationMode === 'flat' ? 'flat' : 'land_building';
        const depRaw = String(raw.indusBbgDepreciationPct ?? '').trim();
        const depNA = Boolean(raw.indusBbgDepreciationNA) || isNAFlag(depRaw);
        const remRaw = String(raw.indusBbgValuationRemarks ?? '').trim();
        const remNA = raw.indusBbgValuationRemarksNA !== undefined ? Boolean(raw.indusBbgValuationRemarksNA) : !remRaw || isNAFlag(remRaw);
        const base8 = {
          indusBbgValuationMode: mode,
          indusBbg8aNA: raw.indusBbg8aNA !== undefined ? Boolean(raw.indusBbg8aNA) : mode === 'flat',
          indusBbg8bNA: raw.indusBbg8bNA !== undefined ? Boolean(raw.indusBbg8bNA) : mode === 'land_building',

          // C14
          indusBbgValuationLandAreaApp: raw.indusBbgValuationLandAreaApp ?? (p?.property?.plotArea ? String(p.property.plotArea) : ''),
          indusBbgValuationLandAreaAct: raw.indusBbgValuationLandAreaAct ?? (p?.property?.plotArea ? String(p.property.plotArea) : ''),
          indusBbgLandActualSameAsApproved: Boolean(raw.indusBbgLandActualSameAsApproved),
          indusBbgValuationLandAreaActEditOn: Boolean(raw.indusBbgValuationLandAreaActEditOn),
          indusBbgTotalAppBUA: String(raw.indusBbgTotalAppBUA ?? ''),
          indusBbgTotalAppBUAEditOn: Boolean(raw.indusBbgTotalAppBUAEditOn),
          indusBbgTotalActBUA: String(raw.indusBbgTotalActBUA ?? ''),
          indusBbgTotalActBUAEditOn: Boolean(raw.indusBbgTotalActBUAEditOn),

          // C15
          indusBbgPrevailingLandLow: String(raw.indusBbgPrevailingLandLow ?? ''),
          indusBbgPrevailingLandHigh: String(raw.indusBbgPrevailingLandHigh ?? (p?.property?.marketRate ? String(p.property.marketRate) : '')),
          indusBbgLandRateAdopted: String(raw.indusBbgLandRateAdopted ?? ''),
          indusBbgLandRateAdoptedEditOn: Boolean(raw.indusBbgLandRateAdoptedEditOn),
          indusBbgLandRateUnit: raw.indusBbgLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sq.ft',
          indusBbgTotalLandValueNum: toNum0(raw.indusBbgTotalLandValueNum),
          indusBbgTotalLandValueEditOn: Boolean(raw.indusBbgTotalLandValueEditOn),

          // C16
          indusBbgUseLeastArea: raw.indusBbgUseLeastArea !== undefined ? Boolean(raw.indusBbgUseLeastArea) : true,
          indusBbgBldgValueRows: normalizeIndusBbgBldgRows(raw.indusBbgBldgValueRows, raw.indusBbgFloorDescriptionItems || []),

          // C17
          indusBbgTotalConstructionValNum: toNum0(raw.indusBbgTotalConstructionValNum),
          indusBbgTotalConstructionValEditOn: Boolean(raw.indusBbgTotalConstructionValEditOn),
          indusBbgDepreciationNA: depNA,
          indusBbgDepSuggestFromAge: Boolean(raw.indusBbgDepSuggestFromAge),
          indusBbgDepreciationPctEditOn: Boolean(raw.indusBbgDepreciationPctEditOn),
          indusBbgDepreciationPct: depNA ? 'N.A.' : String(toNum0(depRaw || 0)),
          indusBbgDepreciationBasisNote: String(raw.indusBbgDepreciationBasisNote ?? ''),
          indusBbgDepreciatedConstValNum: toNum0(raw.indusBbgDepreciatedConstValNum),
          indusBbgDepreciatedConstValEditOn: Boolean(raw.indusBbgDepreciatedConstValEditOn),
          indusBbgFinalConstValNum: toNum0(raw.indusBbgFinalConstValNum),
          indusBbgFinalConstValEditOn: Boolean(raw.indusBbgFinalConstValEditOn),
          indusBbgTotalFMV8aNum: toNum0(raw.indusBbgTotalFMV8aNum),
          indusBbgTotalFMV8aEditOn: Boolean(raw.indusBbgTotalFMV8aEditOn),

          // C18 & C19 (8b Flat / Shop)
          indusBbgFlatApp_UDS: String(raw.indusBbgFlatApp_UDS ?? ''),
          indusBbgFlatApp_UDSNA: raw.indusBbgFlatApp_UDSNA !== undefined ? Boolean(raw.indusBbgFlatApp_UDSNA) : mode === 'land_building',
          indusBbgFlatAct_UDS: String(raw.indusBbgFlatAct_UDS ?? ''),
          indusBbgFlatAct_UDSNA: raw.indusBbgFlatAct_UDSNA !== undefined ? Boolean(raw.indusBbgFlatAct_UDSNA) : mode === 'land_building',
          indusBbgFlatApp_BUA: String(raw.indusBbgFlatApp_BUA ?? ''),
          indusBbgFlatApp_BUANA: raw.indusBbgFlatApp_BUANA !== undefined ? Boolean(raw.indusBbgFlatApp_BUANA) : mode === 'land_building',
          indusBbgFlatAct_BUA: String(raw.indusBbgFlatAct_BUA ?? ''),
          indusBbgFlatApp_Terrace: String(raw.indusBbgFlatApp_Terrace ?? ''),
          indusBbgFlatApp_TerraceNA: raw.indusBbgFlatApp_TerraceNA !== undefined ? Boolean(raw.indusBbgFlatApp_TerraceNA) : mode === 'land_building',
          indusBbgFlatAct_Terrace: String(raw.indusBbgFlatAct_Terrace ?? ''),
          indusBbgFlatAct_TerraceNA: raw.indusBbgFlatAct_TerraceNA !== undefined ? Boolean(raw.indusBbgFlatAct_TerraceNA) : mode === 'land_building',
          indusBbgFlatApp_SBUA: String(raw.indusBbgFlatApp_SBUA ?? ''),
          indusBbgFlatApp_SBUANA: raw.indusBbgFlatApp_SBUANA !== undefined ? Boolean(raw.indusBbgFlatApp_SBUANA) : mode === 'land_building',
          indusBbgFlatAct_SBUA: String(raw.indusBbgFlatAct_SBUA ?? ''),
          indusBbgFlatAct_SBUANA: raw.indusBbgFlatAct_SBUANA !== undefined ? Boolean(raw.indusBbgFlatAct_SBUANA) : mode === 'land_building',
          indusBbgFlatRateApp: String(raw.indusBbgFlatRateApp ?? ''),
          indusBbgFlatRateAppNA: raw.indusBbgFlatRateAppNA !== undefined ? Boolean(raw.indusBbgFlatRateAppNA) : mode === 'land_building',
          indusBbgFlatRateAct: String(raw.indusBbgFlatRateAct ?? ''),
          indusBbgFlatRateActNA: raw.indusBbgFlatRateActNA !== undefined ? Boolean(raw.indusBbgFlatRateActNA) : mode === 'land_building',
          indusBbgFlatTerraceRate: String(raw.indusBbgFlatTerraceRate ?? ''),
          indusBbgFlatValApp: String(raw.indusBbgFlatValApp ?? ''),
          indusBbgFlatValAppNA: Boolean(raw.indusBbgFlatValAppNA),
          indusBbgFlatValAppEditOn: Boolean(raw.indusBbgFlatValAppEditOn),
          indusBbgFlatValAct: String(raw.indusBbgFlatValAct ?? ''),
          indusBbgFlatValActNA: Boolean(raw.indusBbgFlatValActNA),
          indusBbgFlatValActEditOn: Boolean(raw.indusBbgFlatValActEditOn),
          indusBbgFlatTerrValApp: String(raw.indusBbgFlatTerrValApp ?? ''),
          indusBbgFlatTerrValAppEditOn: Boolean(raw.indusBbgFlatTerrValAppEditOn),
          indusBbgFlatTerrValAct: String(raw.indusBbgFlatTerrValAct ?? ''),
          indusBbgFlatTerrValActEditOn: Boolean(raw.indusBbgFlatTerrValActEditOn),
          indusBbgFlatAmenitiesApp: String(raw.indusBbgFlatAmenitiesApp ?? ''),
          indusBbgFlatAmenitiesAppNA: raw.indusBbgFlatAmenitiesAppNA !== undefined ? Boolean(raw.indusBbgFlatAmenitiesAppNA) : mode === 'land_building',
          indusBbgFlatAmenitiesAct: String(raw.indusBbgFlatAmenitiesAct ?? ''),
          indusBbgFlatAmenitiesActNA: raw.indusBbgFlatAmenitiesActNA !== undefined ? Boolean(raw.indusBbgFlatAmenitiesActNA) : mode === 'land_building',
          indusBbgFlatDepNA: Boolean(raw.indusBbgFlatDepNA),
          indusBbgFlatDepPct: String(raw.indusBbgFlatDepPct ?? '0'),
          indusBbgFlatDepAmt: String(raw.indusBbgFlatDepAmt ?? ''),
          indusBbgFlatDepAmtEditOn: Boolean(raw.indusBbgFlatDepAmtEditOn),
          indusBbgFlatFMVNum: toNum0(raw.indusBbgFlatFMVNum),
          indusBbgFlatFMVEditOn: Boolean(raw.indusBbgFlatFMVEditOn),
          indusBbgTerraceFMVNA: Boolean(raw.indusBbgTerraceFMVNA),
          indusBbgTerraceFMVNum: toNum0(raw.indusBbgTerraceFMVNum),
          indusBbgTerraceFMVEditOn: Boolean(raw.indusBbgTerraceFMVEditOn),
          indusBbgPropertyFMVFlatNum: toNum0(raw.indusBbgPropertyFMVFlatNum),
          indusBbgPropertyFMVFlatEditOn: Boolean(raw.indusBbgPropertyFMVFlatEditOn),

          // C20
          indusBbgValuationRemarksNA: remNA,
          indusBbgValuationRemarks: remNA ? 'NA' : remRaw,
        };
        return {
          ...base8,
          ...computeSyncedSection8State({
            ...base8,
            indusBbgFloorDescriptionItems: raw.indusBbgFloorDescriptionItems || [],
            indusBbgAgeOfProperty: raw.indusBbgAgeOfProperty || '',
            indusBbgTypeOfStructure: raw.indusBbgTypeOfStructure || '',
          }),
        };
      })(),

      // 9 Deviation & Remarks (C21 & C22 — omits broken #REF! row R102)
      ...(() => {
        const sbNA = raw.indusBbgSetbacksNA !== undefined ? Boolean(raw.indusBbgSetbacksNA) : true;
        const base9 = {
          indusBbgDeviationRows: buildDefaultDeviationRows(raw.indusBbgDeviationRows, raw.indusBbgBldgValueRows || []),
          indusBbgSetbacksNA: sbNA,
          indusBbgSetbackUnit: raw.indusBbgSetbackUnit === 'm' ? 'm' : 'ft',
          indusBbgSetbackPlanNote: raw.indusBbgSetbackPlanNote || (sbNA ? 'Plan details not provided' : ''),
          indusBbgSetbackPlanNoteEditOn: Boolean(raw.indusBbgSetbackPlanNoteEditOn),
          indusBbgSetbackRows: buildDefaultSetbackRows(raw.indusBbgSetbackRows),
          indusBbgSynthesizedRemarks: String(raw.indusBbgSynthesizedRemarks ?? ''),
          indusBbgSynthesizedRemarksEditOn:
            raw.indusBbgSynthesizedRemarksEditOn !== undefined
              ? Boolean(raw.indusBbgSynthesizedRemarksEditOn)
              : Boolean(String(raw.indusBbgSynthesizedRemarks ?? '').trim()),
        };
        return base9;
      })(),
      // 10 Declaration (C23)
      indusBbgDeclConfirm1: Boolean(raw.indusBbgDeclConfirm1),
      indusBbgDeclConfirm2: Boolean(raw.indusBbgDeclConfirm2),
      indusBbgDeclConfirm3: Boolean(raw.indusBbgDeclConfirm3),
      indusBbgDeclFMVNum:
        raw.indusBbgDeclFMVNum !== undefined
          ? Math.round(toNum0(raw.indusBbgDeclFMVNum))
          : Math.round(toNum0(raw.indusBbgTotalFMVLandBldg)),
      indusBbgDeclFMVEditOn: Boolean(raw.indusBbgDeclFMVEditOn),
      indusBbgDeclFMVWordsEditOn: Boolean(raw.indusBbgDeclFMVWordsEditOn),
      indusBbgTotalFMVLandBldg: String(raw.indusBbgTotalFMVLandBldg ?? ''),
      indusBbgFMVWords: String(raw.indusBbgFMVWords ?? ''),
      // 13 Sign-Off Footer (C26)
      indusBbgFooterFirmName: String(raw.indusBbgFooterFirmName || INDUS_BBG_FOOTER_FIRM_DEFAULT),
      indusBbgFooterFirmNameEditOn: Boolean(raw.indusBbgFooterFirmNameEditOn),
      indusBbgFooterAttachSigSeal:
        raw.indusBbgFooterAttachSigSeal !== undefined ? Boolean(raw.indusBbgFooterAttachSigSeal) : true,
      indusBbgFooterSigImage: String(raw.indusBbgFooterSigImage || ''),
      indusBbgFooterDateSameAsReport:
        raw.indusBbgFooterDateSameAsReport !== undefined ? Boolean(raw.indusBbgFooterDateSameAsReport) : true,
      indusBbgFooterDateEditOn: Boolean(raw.indusBbgFooterDateEditOn),
      indusBbgFooterDate: toIndusBbgISODate(raw.indusBbgFooterDate || raw.indusBbgDateOfReport) || getTodayISODate(),
      indusBbgValuationPlace: raw.indusBbgValuationPlace || 'Bhubaneswar',
      indusBbgValuationPlaceEditOn: Boolean(raw.indusBbgValuationPlaceEditOn),
      indusBbgValuationPlaceCustomMode: Boolean(raw.indusBbgValuationPlaceCustomMode),
      indusBbgValuationPlaceCustomText: String(raw.indusBbgValuationPlaceCustomText || ''),

      // 11 Location Map (C24)
      indusBbgLatitude: raw.indusBbgLatitude !== undefined && raw.indusBbgLatitude !== null ? String(raw.indusBbgLatitude) : '',
      indusBbgLongitude: raw.indusBbgLongitude !== undefined && raw.indusBbgLongitude !== null ? String(raw.indusBbgLongitude) : '',
      indusBbgLatCaptured: Boolean(raw.indusBbgLatCaptured),
      indusBbgLonCaptured: Boolean(raw.indusBbgLonCaptured),
      indusBbgLatEditOn: Boolean(raw.indusBbgLatEditOn),
      indusBbgLonEditOn: Boolean(raw.indusBbgLonEditOn),
      indusBbgLocationMapSatellite: Boolean(raw.indusBbgLocationMapSatellite),
      indusBbgLocationMapZoom:
        Number(raw.indusBbgLocationMapZoom) >= 12 && Number(raw.indusBbgLocationMapZoom) <= 19
          ? Number(raw.indusBbgLocationMapZoom)
          : 16,
      indusBbgLocationMapCustomEditOn:
        raw.indusBbgLocationMapCustomEditOn !== undefined
          ? Boolean(raw.indusBbgLocationMapCustomEditOn)
          : Boolean(raw.indusBbgLocationMapCustomImage || (Array.isArray(raw.locationMapImages) && raw.locationMapImages.length > 0)),
      indusBbgLocationMapCustomImage: String(
        raw.indusBbgLocationMapCustomImage || (Array.isArray(raw.locationMapImages) ? raw.locationMapImages[0] || '' : '')
      ),
      indusBbgLocationMapSnapshot: String(raw.indusBbgLocationMapSnapshot || ''),
      indusBbgLocationMapCustomAspectWarning: Boolean(raw.indusBbgLocationMapCustomAspectWarning),
      indusBbgLocationMapCoordsChangedSinceUpload: Boolean(raw.indusBbgLocationMapCoordsChangedSinceUpload),

      // 12 Photographs (C25)
      indusBbgPhotoItems: hydrateIndusBbgPhotoItems(raw),
      indusBbgShowPhotoCaptions:
        raw.indusBbgShowPhotoCaptions !== undefined ? Boolean(raw.indusBbgShowPhotoCaptions) : true,
      indusBbgPhotoGridCols: raw.indusBbgPhotoGridCols === 3 ? 3 : 2,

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
    const after9Init = { ...initState, ...computeSyncedSection9State(initState) };
    const after10Init = { ...after9Init, ...computeSyncedSection10State(after9Init) };
    return { ...after10Init, ...computeSyncedSection13State(after10Init) };
  });

  const updateField = (key: string, val: any) => {
    setFields((prev: any) => ({ ...prev, [key]: val }));
  };

  // Update 1.D report date and synchronously mirror to 1.E visit date and C26 footer Date when locked
  const handleReportDateChange = (nextDate: string) => {
    setFields((prev: any) => {
      const m = {
        ...prev,
        indusBbgDateOfReport: nextDate,
        indusBbgDateOfVisit:
          prev.indusBbgVisitDateSameAsReport && !prev.indusBbgDateOfVisitEditOn
            ? toIndusBbgISODate(nextDate)
            : prev.indusBbgDateOfVisit,
      };
      return { ...m, ...computeSyncedSection13State(m) };
    });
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
        prev.indusBbgOwnerSameAsCustomer && !prev.indusBbgPropertyOwnerNameEditOn
          ? nextName
          : prev.indusBbgPropertyOwnerName;
      const nextMetName =
        !prev.indusBbgPersonMetNA &&
        prev.indusBbgPersonMetSameAsCustomer &&
        !prev.indusBbgPersonMetNameEditOn
          ? nextName
          : prev.indusBbgPersonMetName;
      return {
        ...prev,
        indusBbgCustomerName: nextName,
        indusBbgPropertyOwnerName: nextOwner,
        indusBbgPersonMetName: nextMetName,
        indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(
          Boolean(prev.indusBbgPersonMetNA),
          nextMetName,
          Boolean(prev.indusBbgPersonMetPhoneNA),
          prev.indusBbgPersonMetPhone
        ),
      };
    });
  };

  // Helper to update Section 4 (C05 & C06) cleanly with single-pass sync (+ propagate to Section 5, 7, 8, 9 & 10)
  const updateSection4 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const m4 = { ...prev, ...patch };
      const after4 = { ...m4, ...computeSyncedSection4State(m4) };
      const after5 = { ...after4, ...computeSyncedSection5State(after4) };
      const after7 = { ...after5, ...computeSyncedSection7State(after5) };
      const after8 = { ...after7, ...computeSyncedSection8State(after7) };
      const after9 = { ...after8, ...computeSyncedSection9State(after8) };
      return { ...after9, ...computeSyncedSection10State(after9) };
    });
  };

  // Helper to update Section 5 (C07-C11) cleanly with single-pass sync (+ propagate to Section 7, 8, 9 & 10)
  const updateSection5 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      const after5 = { ...merged, ...computeSyncedSection5State(merged) };
      const after7 = { ...after5, ...computeSyncedSection7State(after5) };
      const after8 = { ...after7, ...computeSyncedSection8State(after7) };
      const after9 = { ...after8, ...computeSyncedSection9State(after8) };
      return { ...after9, ...computeSyncedSection10State(after9) };
    });
  };

  // Helper to update Section 8 (C14–C20) cleanly with single-pass deterministic recalculation (+ propagate to Section 9 & 10)
  const updateSection8 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      const after8 = { ...merged, ...computeSyncedSection8State(merged) };
      const after9 = { ...after8, ...computeSyncedSection9State(after8) };
      return { ...after9, ...computeSyncedSection10State(after9) };
    });
  };

  // Helper to update Section 9 (C21 Deviation Table + Setbacks + C22 Remarks)
  const updateSection9 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      return { ...merged, ...computeSyncedSection9State(merged) };
    });
  };

  // Helper to update Section 10 (C23 Declaration)
  const updateSection10 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      return { ...merged, ...computeSyncedSection10State(merged) };
    });
  };

  // Section 11 (C24) Location Map state refs & interactive snapshot helpers
  const [mapSnapshotStatus, setMapSnapshotStatus] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [mapSnapshotError, setMapSnapshotError] = useState<string>('');
  const [mapUploadBusy, setMapUploadBusy] = useState(false);
  const [mapGeoBusy, setMapGeoBusy] = useState(false);
  const [mapCoordNote, setMapCoordNote] = useState<string>('');
  const [mapPinDrag, setMapPinDrag] = useState<{ startX: number; startY: number; startLat: number; startLon: number } | null>(null);
  const lastSnapSigRef = useRef<string>('');
  const mapSnapshotRetryRef = useRef<number>(0);

  const parsedLat11 = useMemo(() => parseIndusBbgCoord(fields.indusBbgLatitude, 'lat'), [fields.indusBbgLatitude]);
  const parsedLon11 = useMemo(() => parseIndusBbgCoord(fields.indusBbgLongitude, 'lon'), [fields.indusBbgLongitude]);
  const zoom11 = Number(fields.indusBbgLocationMapZoom) || 16;
  const satellite11 = Boolean(fields.indusBbgLocationMapSatellite);
  const customMapMode11 = Boolean(fields.indusBbgLocationMapCustomEditOn);

  const regenerateMapSnapshot = (force = false) => {
    if (customMapMode11 || parsedLat11 === null || parsedLon11 === null) return;
    const sig = `${parsedLat11.toFixed(6)},${parsedLon11.toFixed(6)},${satellite11 ? 'sat' : 'str'},${zoom11}`;
    if (!force && lastSnapSigRef.current === sig && fields.indusBbgLocationMapSnapshot) return;
    lastSnapSigRef.current = sig;
    setMapSnapshotStatus('loading');
    setMapSnapshotError('');
    const reqId = ++mapSnapshotRetryRef.current;
    renderIndusBbgMapSnapshot(parsedLat11, parsedLon11, satellite11, zoom11)
      .then((dataUrl) => {
        if (reqId !== mapSnapshotRetryRef.current) return;
        setFields((prev: any) =>
          prev.indusBbgLocationMapCustomEditOn ? prev : { ...prev, indusBbgLocationMapSnapshot: dataUrl }
        );
        setMapSnapshotStatus('ready');
      })
      .catch((err: any) => {
        if (reqId !== mapSnapshotRetryRef.current) return;
        setMapSnapshotStatus('error');
        setMapSnapshotError(err?.message || 'Unable to load map tiles.');
      });
  };

  useEffect(() => {
    if (customMapMode11 || parsedLat11 === null || parsedLon11 === null) return;
    const timer = setTimeout(() => {
      regenerateMapSnapshot(false);
    }, 350);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [parsedLat11, parsedLon11, satellite11, zoom11, customMapMode11]);

  const updateCoord11 = (axis: 'lat' | 'lon', rawText: string) => {
    const combined = parseIndusBbgCombinedCoords(rawText);
    if (combined) {
      setFields((prev: any) => ({
        ...prev,
        indusBbgLatitude: combined.lat,
        indusBbgLongitude: combined.lon,
        indusBbgLocationMapCoordsChangedSinceUpload: Boolean(prev.indusBbgLocationMapCustomEditOn && prev.indusBbgLocationMapCustomImage),
      }));
      setMapCoordNote('Auto-split pasted coordinates into Latitude & Longitude.');
      return;
    }
    setMapCoordNote('');
    setFields((prev: any) => ({
      ...prev,
      [axis === 'lat' ? 'indusBbgLatitude' : 'indusBbgLongitude']: rawText,
      indusBbgLocationMapCoordsChangedSinceUpload: Boolean(prev.indusBbgLocationMapCustomEditOn && prev.indusBbgLocationMapCustomImage),
    }));
  };

  const handleUseCurrentGPS = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setMapCoordNote('Geolocation is not supported in this browser.');
      return;
    }
    setMapGeoBusy(true);
    setMapCoordNote('');
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setMapGeoBusy(false);
        setFields((prev: any) => ({
          ...prev,
          indusBbgLatitude: pos.coords.latitude.toFixed(6),
          indusBbgLongitude: pos.coords.longitude.toFixed(6),
          indusBbgLatCaptured: true,
          indusBbgLonCaptured: true,
          indusBbgLatEditOn: false,
          indusBbgLonEditOn: false,
          indusBbgLocationMapCoordsChangedSinceUpload: Boolean(prev.indusBbgLocationMapCustomEditOn && prev.indusBbgLocationMapCustomImage),
        }));
        setMapCoordNote('Captured GPS coordinates and locked Edit Switches (flip ON to adjust).');
      },
      (err) => {
        setMapGeoBusy(false);
        setMapCoordNote(`GPS capture failed: ${err.message}`);
      },
      { enableHighAccuracy: true, timeout: 10000 }
    );
  };

  const handleLocateFrom3A = async () => {
    const query = String(fields.indusBbgPropertyAddressSite || fields.indusBbgNearbyLandmark || '').trim();
    if (!query) {
      setMapCoordNote('Enter Section 3.A address or 3.C landmark first.');
      return;
    }
    setMapGeoBusy(true);
    setMapCoordNote('');
    try {
      const res = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&limit=1&q=${encodeURIComponent(query)}`
      );
      if (!res.ok) throw new Error('Geocoding service returned an error.');
      const data = await res.json();
      if (!Array.isArray(data) || data.length === 0) {
        setMapCoordNote('No matching location found for 3.A address. Try entering coordinates or 3.C landmark.');
        return;
      }
      const nextLat = Number(data[0].lat).toFixed(6);
      const nextLon = Number(data[0].lon).toFixed(6);
      const hasExisting = String(fields.indusBbgLatitude || '').trim() || String(fields.indusBbgLongitude || '').trim();
      if (hasExisting && !confirm(`Replace existing coordinates with (${nextLat}, ${nextLon}) from "${data[0].display_name}"?`)) {
        return;
      }
      setFields((prev: any) => ({
        ...prev,
        indusBbgLatitude: nextLat,
        indusBbgLongitude: nextLon,
        indusBbgLatCaptured: true,
        indusBbgLonCaptured: true,
        indusBbgLatEditOn: false,
        indusBbgLonEditOn: false,
        indusBbgLocationMapCoordsChangedSinceUpload: Boolean(prev.indusBbgLocationMapCustomEditOn && prev.indusBbgLocationMapCustomImage),
      }));
      setMapCoordNote(`Located pin from 3.A address (${nextLat}, ${nextLon}).`);
    } catch (e: any) {
      setMapCoordNote(`Address lookup failed: ${e?.message || 'network error'}`);
    } finally {
      setMapGeoBusy(false);
    }
  };

  const handleCustomMapUpload = async (file: File | undefined) => {
    if (!file) return;
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setMessage({ text: 'Only JPG, PNG, or WEBP map images are allowed.', type: 'error' });
      return;
    }
    setMapUploadBusy(true);
    try {
      // Check image dimensions for portrait soft warning
      const dataUrl = await compressIndusBbgMapFileToDataUrl(file);
      const isPortrait = await new Promise<boolean>((resolve) => {
        const im = new Image();
        im.onload = () => resolve(im.height > im.width);
        im.onerror = () => resolve(false);
        im.src = dataUrl;
      });
      let storedUrl = dataUrl;
      if (file.size <= 5 * 1024 * 1024) {
        try {
          const dt = new DataTransfer();
          dt.items.add(file);
          const uploaded = await uploadReportMediaFiles(dt.files, projectId, 'locmap-bbg-c24', 5, '');
          if (uploaded?.[0]) storedUrl = uploaded[0];
        } catch {
          // Fallback cleanly to compressed data URL when offline / bucket unavailable
          storedUrl = dataUrl;
        }
      }
      setFields((prev: any) => ({
        ...prev,
        indusBbgLocationMapCustomEditOn: true,
        indusBbgLocationMapCustomImage: storedUrl,
        indusBbgLocationMapCustomAspectWarning: isPortrait,
        indusBbgLocationMapCoordsChangedSinceUpload: false,
      }));
      if (file.size > 5 * 1024 * 1024) {
        setMapCoordNote('Image exceeded 5 MB — auto-compressed for export.');
      }
    } catch (e: any) {
      setMessage({ text: `Map upload error: ${e?.message || 'failed'}`, type: 'error' });
    } finally {
      setMapUploadBusy(false);
    }
  };

  // Section 13 (C26) Sign-Off Footer state, canvas pad & handlers
  const [sigPadOpen, setSigPadOpen] = useState(false);
  const [sigPadDrawing, setSigPadDrawing] = useState(false);
  const [sigUploadBusy, setSigUploadBusy] = useState(false);
  const sigCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const updateSection13 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      return { ...merged, ...computeSyncedSection13State(merged) };
    });
  };

  const handleSigUpload13 = async (file: File | undefined) => {
    if (!file) return;
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setMessage({ text: 'Only PNG, JPG, or WEBP signature/seal images are allowed.', type: 'error' });
      return;
    }
    setSigUploadBusy(true);
    try {
      const dataUrl = await renderIndusBbgPhotoExportDataUrl(URL.createObjectURL(file), 0, '', 800);
      updateSection13({ indusBbgFooterSigImage: dataUrl, indusBbgFooterAttachSigSeal: true });
    } catch {
      try {
        const fallbackUrl = await compressIndusBbgMapFileToDataUrl(file);
        updateSection13({ indusBbgFooterSigImage: fallbackUrl, indusBbgFooterAttachSigSeal: true });
      } catch {
        setMessage({ text: 'Could not read signature/seal image file.', type: 'error' });
      }
    } finally {
      setSigUploadBusy(false);
    }
  };

  const { section13Errors, section13Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const firm = String(fields.indusBbgFooterFirmName || '').trim();
    if (firm.length < 2) errs.firmName = 'Firm Name is required inside Signature & Seal of Valuer.';

    const fDate = toIndusBbgISODate(fields.indusBbgFooterDate || '');
    if (!fDate) errs.date = 'Valid signing Date is required.';

    const vDate = toIndusBbgISODate(fields.indusBbgDateOfVisit || '');
    const rDate = toIndusBbgISODate(fields.indusBbgDateOfReport || '');
    if (fDate && vDate && fDate < vDate) {
      warns.dateBeforeVisit = `Signing Date (${fDate}) is earlier than Visit Date 1.E (${vDate}) — verify before export.`;
    }
    if (fDate && rDate && fDate !== rDate && fields.indusBbgFooterDateEditOn) {
      warns.dateDiffers = `Differs from Section 1.D ('${rDate}') — verify before export`;
    }

    const placeVal = Boolean(fields.indusBbgValuationPlaceCustomMode)
      ? String(fields.indusBbgValuationPlaceCustomText || '').trim()
      : String(fields.indusBbgValuationPlace || '').trim();
    if (placeVal.length < 2) {
      errs.place = fields.indusBbgValuationPlaceCustomMode
        ? 'Enter a custom city / place (at least 2 characters).'
        : 'Place is required.';
    } else if (fields.indusBbgValuationPlaceCustomMode && !/^[A-Za-z][A-Za-z\s-]{1,}$/.test(placeVal)) {
      errs.place = 'Custom city / place should contain letters, spaces, or hyphens.';
    }

    const hasProfileSig = Boolean(DEFAULT_VALUER_SIGNATURE || DEFAULT_VALUER_STAMP);
    if (fields.indusBbgFooterAttachSigSeal && !fields.indusBbgFooterSigImage && !hasProfileSig) {
      warns.sigMissing = 'Upload a signature/seal image or uncheck to leave blank for wet-ink signing';
    }
    return { section13Errors: errs, section13Warnings: warns };
  }, [
    fields.indusBbgFooterFirmName,
    fields.indusBbgFooterDate,
    fields.indusBbgFooterDateEditOn,
    fields.indusBbgDateOfVisit,
    fields.indusBbgDateOfReport,
    fields.indusBbgValuationPlace,
    fields.indusBbgValuationPlaceCustomMode,
    fields.indusBbgValuationPlaceCustomText,
    fields.indusBbgFooterAttachSigSeal,
    fields.indusBbgFooterSigImage,
  ]);

  // Section 12 (C25) Photographs state & handlers
  const [c25Uploading, setC25Uploading] = useState(false);
  const [c25DragOver, setC25DragOver] = useState(false);
  const [c25DragIdx, setC25DragIdx] = useState<number | null>(null);
  const [c25UploadErr, setC25UploadErr] = useState<string>('');

  const photoItems12: IndusBbgPhotoItem[] = useMemo(
    () => (Array.isArray(fields.indusBbgPhotoItems) ? fields.indusBbgPhotoItems : []),
    [fields.indusBbgPhotoItems]
  );
  const photoGridCols12: 2 | 3 = fields.indusBbgPhotoGridCols === 3 ? 3 : 2;
  const showCaptions12 = fields.indusBbgShowPhotoCaptions !== false;

  const updatePhotoItems12 = (nextItems: IndusBbgPhotoItem[]) => {
    setFields((prev: any) => ({ ...prev, ...syncLegacyPhotoArrays(nextItems) }));
  };

  const handleC25AddFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    setC25Uploading(true);
    setC25UploadErr('');
    const added: IndusBbgPhotoItem[] = [];
    const errors: string[] = [];

    for (const file of files) {
      if (!allowed.includes(file.type)) {
        errors.push(`"${file.name}": only JPG, PNG, or WEBP files are accepted.`);
        continue;
      }
      try {
        const buf = await file.arrayBuffer();
        const exif = file.type === 'image/jpeg' ? parseExifFromJpeg(buf) : { lat: null, lng: null, date: '' };
        const hash = await computeFileSha256(file);
        const compressedUrl = await compressIndusBbgMapFileToDataUrl(file);
        // Verify decodable
        let finalUrl = compressedUrl;
        if (file.size <= 10 * 1024 * 1024) {
          try {
            const dt = new DataTransfer();
            dt.items.add(file);
            const uploaded = await uploadReportMediaFiles(dt.files, projectId, 'photo-bbg-c25', 10, 'temp-photos');
            if (uploaded?.[0]) finalUrl = uploaded[0];
          } catch {
            finalUrl = compressedUrl;
          }
        }
        added.push({
          id: `photo-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          url: finalUrl,
          name: file.name,
          size: file.size,
          hash,
          captionPreset: '',
          captionCustomMode: false,
          captionCustomText: '',
          includeInExport: true,
          rotation: 0,
          exifLat: exif.lat,
          exifLng: exif.lng,
          exifDate: exif.date,
          stampEnabled: false,
          stampEditOn: false,
          stampText: '',
        });
      } catch {
        errors.push(`"${file.name}": corrupted or unreadable image.`);
      }
    }

    if (errors.length > 0) setC25UploadErr(errors.join(' '));
    if (added.length > 0) {
      setFields((prev: any) => {
        const existing: IndusBbgPhotoItem[] = Array.isArray(prev.indusBbgPhotoItems) ? prev.indusBbgPhotoItems : [];
        return { ...prev, ...syncLegacyPhotoArrays([...existing, ...added]) };
      });
    }
    setC25Uploading(false);
  };

  const movePhoto12 = (from: number, to: number) => {
    if (to < 0 || to >= photoItems12.length || from === to) return;
    const copy = [...photoItems12];
    const [moved] = copy.splice(from, 1);
    copy.splice(to, 0, moved);
    updatePhotoItems12(copy);
  };

  const duplicatePhotoIds12 = useMemo(() => {
    const dups = new Set<string>();
    const seenHash = new Map<string, string>();
    const seenNameSize = new Map<string, string>();
    for (const p of photoItems12) {
      if (p.hash) {
        if (seenHash.has(p.hash)) {
          dups.add(p.id);
        } else {
          seenHash.set(p.hash, p.id);
        }
      } else if (p.name && p.size) {
        const k = `${p.name.toLowerCase()}::${p.size}`;
        if (seenNameSize.has(k)) dups.add(p.id);
        else seenNameSize.set(k, p.id);
      }
    }
    return dups;
  }, [photoItems12]);

  // Section 12 Validation Rules & Soft Warnings (C25 Photographs)
  const { section12Errors, section12Warnings, includedPhotos12 } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const included = photoItems12.filter((p) => p.includeInExport !== false);
    if (included.length === 0) {
      errs.minPhotos = 'Include at least 1 site photograph before final PDF/XLS export.';
    }
    const missingCustom = included.filter((p) => p.captionCustomMode && !String(p.captionCustomText || '').trim());
    if (missingCustom.length > 0) {
      errs.customCaption = 'Enter non-empty custom caption text for all included photos set to "Custom".';
    }
    const presentCaps = new Set(included.map((p) => getIndusBbgPhotoCaption(p)));
    const missingRec = INDUS_BBG_RECOMMENDED_CAPTIONS.filter((c) => !presentCaps.has(c));
    if (included.length < 4 || missingRec.length > 0) {
      const parts: string[] = [];
      if (included.length < 4) parts.push(`${included.length}/4 recommended photos`);
      if (missingRec.length > 0) parts.push(`missing captions: ${missingRec.join(', ')}`);
      warns.recommended = `Recommended checklist (non-blocking): ${parts.join(' · ')}`;
    }
    return { section12Errors: errs, section12Warnings: warns, includedPhotos12: included };
  }, [photoItems12]);

  // Section 11 Validation Rules & Soft Warnings (C24 Property Location Map)
  const { section11Errors, section11Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    if (parsedLat11 === null) {
      errs.indusBbgLatitude = 'Valid Latitude (-90 to 90) is required.';
    }
    if (parsedLon11 === null) {
      errs.indusBbgLongitude = 'Valid Longitude (-180 to 180) is required.';
    }
    if (
      parsedLat11 !== null &&
      parsedLon11 !== null &&
      Math.abs(parsedLat11) > 38 &&
      Math.abs(parsedLon11) < 38
    ) {
      warns.swapped = 'Coordinates look swapped (|Lat| > 38, |Lon| < 38).';
    }
    const activeMapImg = customMapMode11
      ? String(fields.indusBbgLocationMapCustomImage || '').trim()
      : String(fields.indusBbgLocationMapSnapshot || fields.indusBbgLocationMapCustomImage || '').trim();
    if (!activeMapImg) {
      errs.mapImage = 'Location Map Image is required (wait for snapshot or flip Edit Switch ON to upload).';
    }
    if (customMapMode11 && fields.indusBbgLocationMapCustomAspectWarning) {
      warns.portrait = 'Uploaded image is portrait — it will letterbox inside the ~1.89:1 landscape frame.';
    }
    if (customMapMode11 && fields.indusBbgLocationMapCoordsChangedSinceUpload) {
      warns.coordsChanged = 'Coordinates updated — custom map image kept; click Reset to regenerate snapshot';
    }
    return { section11Errors: errs, section11Warnings: warns };
  }, [
    parsedLat11,
    parsedLon11,
    customMapMode11,
    fields.indusBbgLocationMapCustomImage,
    fields.indusBbgLocationMapSnapshot,
    fields.indusBbgLocationMapCustomAspectWarning,
    fields.indusBbgLocationMapCoordsChangedSinceUpload,
  ]);

  // Section 10 Validation Rules & Soft Warnings (C23 Declaration)
  const { section10Errors, section10Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const c1 = Boolean(fields.indusBbgDeclConfirm1);
    const c2 = Boolean(fields.indusBbgDeclConfirm2);
    const c3 = Boolean(fields.indusBbgDeclConfirm3);
    if (!c1 || !c2 || !c3) {
      errs.confirmations = 'Confirm all three declaration statements before exporting';
    }
    const mode = fields.indusBbgValuationMode === 'flat' ? 'flat' : 'land_building';
    const activeFMV8 =
      mode === 'flat'
        ? fields.indusBbg8bNA
          ? 0
          : Math.round(toNum0(fields.indusBbgPropertyFMVFlatNum))
        : fields.indusBbg8aNA
        ? 0
        : Math.round(toNum0(fields.indusBbgTotalFMV8aNum));
    const declFMV = Math.round(toNum0(fields.indusBbgDeclFMVNum));
    if (declFMV <= 0) {
      errs.fmv = 'Total Fair Market Value (4) must be greater than Rs. 0/- before exporting';
      if (fields.indusBbgDeclFMVEditOn) {
        warns.fmvZeroOverride = 'Declared FMV is overridden to Rs. 0/- — verify before export.';
      }
    }
    if (fields.indusBbgDeclFMVEditOn && declFMV !== activeFMV8) {
      warns.fmvMismatch = `Differs from Section 8 FMV ('Rs. ${formatIndianWhole(activeFMV8)}/-') — verify before export`;
    }
    const wordsStr = String(fields.indusBbgFMVWords ?? '').trim();
    if (fields.indusBbgDeclFMVWordsEditOn) {
      if (wordsStr.length < 10) {
        errs.fmvWords = 'Amount in words must be at least 10 characters.';
      }
      warns.wordsOverride = `Manual words override active — verify match with Rs. ${formatIndianWhole(declFMV)}/-`;
    }
    return { section10Errors: errs, section10Warnings: warns };
  }, [
    fields.indusBbgDeclConfirm1,
    fields.indusBbgDeclConfirm2,
    fields.indusBbgDeclConfirm3,
    fields.indusBbgValuationMode,
    fields.indusBbg8aNA,
    fields.indusBbg8bNA,
    fields.indusBbgTotalFMV8aNum,
    fields.indusBbgPropertyFMVFlatNum,
    fields.indusBbgDeclFMVNum,
    fields.indusBbgDeclFMVEditOn,
    fields.indusBbgDeclFMVWordsEditOn,
    fields.indusBbgFMVWords,
  ]);

  // Section 8 Validation Rules & Soft Warnings (C14–C20)
  const { section8Errors, section8Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const mode = fields.indusBbgValuationMode === 'flat' ? 'flat' : 'land_building';

    if (mode === 'land_building' && !fields.indusBbg8aNA) {
      const low = toNum0(fields.indusBbgPrevailingLandLow);
      const high = toNum0(fields.indusBbgPrevailingLandHigh);
      const adopted = toNum0(fields.indusBbgLandRateAdopted);
      if (high > 0 && low > 0 && high < low) {
        errs.indusBbgPrevailingLandHigh = 'Range High must be >= Range Low.';
      }
      if (low > 0 && high >= low && adopted > 0 && (adopted < low || adopted > high)) {
        warns.landRateOutsideRange = `Adopted rate (Rs. ${formatIndianCurrency(adopted)}) is outside range [Rs. ${formatIndianCurrency(low)} – Rs. ${formatIndianCurrency(high)}].`;
      }
      if (toNum0(fields.indusBbgTotalFMV8aNum) <= 0) {
        warns.fmvZero = 'Active 8a Fair Market Value is Rs. 0/- — verify land/building entries.';
      }
      const bRows: any[] = Array.isArray(fields.indusBbgBldgValueRows) ? fields.indusBbgBldgValueRows : [];
      const mismatches = bRows.filter(
        (r) => r.included && toNum0(r.appArea) === 0 && toNum0(r.actArea) === 0
      );
      if (mismatches.length > 0) {
        warns.floorSync = `Active floor(s) in 5.M with 0 sqft in 8a: ${mismatches.map((m) => m.desc).join(', ')}.`;
      }
    }

    if (mode === 'flat' && !fields.indusBbg8bNA) {
      if (toNum0(fields.indusBbgFlatAct_BUA) <= 0) {
        errs.indusBbgFlatAct_BUA = 'Actual Built-up area (R080) is mandatory and must be > 0 when 8b is active.';
      }
      if (toNum0(fields.indusBbgPropertyFMVFlatNum) <= 0) {
        warns.fmvZero = 'Active 8b Fair Market Value is Rs. 0/- — verify flat area and rate.';
      }
    }

    return { section8Errors: errs, section8Warnings: warns };
  }, [
    fields.indusBbgValuationMode,
    fields.indusBbg8aNA,
    fields.indusBbg8bNA,
    fields.indusBbgPrevailingLandLow,
    fields.indusBbgPrevailingLandHigh,
    fields.indusBbgLandRateAdopted,
    fields.indusBbgTotalFMV8aNum,
    fields.indusBbgBldgValueRows,
    fields.indusBbgFlatAct_BUA,
    fields.indusBbgPropertyFMVFlatNum,
  ]);

  // Helper to update Section 7 (C13) cleanly
  const updateSection7 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      return { ...merged, ...computeSyncedSection7State(merged) };
    });
  };

  // Section 7 Validation Rule (C13)
  const section7Errors = useMemo(() => {
    const errs: Record<string, string> = {};
    if (!fields.indusBbgSpecificCommentsNA && !String(fields.indusBbgSpecificComments ?? '').trim()) {
      errs.indusBbgSpecificComments = 'Specific comments on property is required (or mark N.A.).';
    }
    return errs;
  }, [fields.indusBbgSpecificCommentsNA, fields.indusBbgSpecificComments]);

  // Helper to update Section 6 (C12) cleanly with single-pass sync
  const updateSection6 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const merged = { ...prev, ...patch };
      return {
        ...merged,
        ...computeSyncedSection6State(merged),
      };
    });
  };

  // Section 6 Validation Rules & Cross-Section Contradiction Warnings (C12)
  const { section6Errors, section6Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const occ1B = String(fields.indusBbgPropertyOccupiedBy ?? '').trim();
    const expectedStatus = deriveOccupancyStatusFrom1B(occ1B);

    if (!String(fields.indusBbgOccupancyStatus ?? '').trim()) {
      errs.indusBbgOccupancyStatus = fields.indusBbgOccupancyStatusCustomMode
        ? 'Enter custom occupancy status.'
        : 'Status of Occupancy is required.';
    }
    if (!fields.indusBbgOccupiedByNA && !String(fields.indusBbgOccupiedBy ?? '').trim()) {
      errs.indusBbgOccupiedBy = fields.indusBbgOccupiedByCustomMode
        ? 'Enter custom occupant type.'
        : 'Occupied by is required (or mark N.A.).';
    }
    if (
      occ1B &&
      ((fields.indusBbgOccupancyStatus && expectedStatus && fields.indusBbgOccupancyStatus !== expectedStatus) ||
        (!fields.indusBbgOccupiedByNA && fields.indusBbgOccupiedBy && fields.indusBbgOccupiedBy !== occ1B))
    ) {
      warns.differsFrom1B = `Differs from Section 1.B ('${occ1B}') — verify before export`;
    }

    if (
      !fields.indusBbgRelationshipOccupantNA &&
      ['Relative', 'Tenant'].includes(String(fields.indusBbgOccupiedBy ?? '').trim()) &&
      !String(fields.indusBbgRelationshipOccupant ?? '').trim()
    ) {
      errs.indusBbgRelationshipOccupant = 'Relationship with customer is required (or mark N.A.).';
    }
    if (!fields.indusBbgOccupantSinceNA && !String(fields.indusBbgOccupantSince ?? '').trim()) {
      errs.indusBbgOccupantSince = 'Enter occupancy Since (or mark N.A.).';
    }
    if (!fields.indusBbgCompletionStatusNA) {
      const pct = Number(fields.indusBbgCompletionStatusPct);
      if (Number.isNaN(pct) || pct < 0 || pct > 100) {
        errs.indusBbgCompletionStatus = 'Completion % must be between 0 and 100.';
      } else if (pct < 100) {
        warns.incomplete = 'Completion is below 100% — note the unfinished stage in Section 7 / Remarks.';
      }
      if (String(fields.indusBbgTypeOfProperty ?? '').trim() === 'Land') {
        warns.landComp = 'Property type is "Land" — consider marking Completion Status as N.A. (or 0%).';
      }
    }
    if (!fields.indusBbgRentalValueNA) {
      const rStr = String(fields.indusBbgRentalValue ?? '').replace(/[^0-9.]/g, '');
      const rNum = parseFloat(rStr);
      if (String(fields.indusBbgOccupiedBy ?? '').toLowerCase().includes('tenant') && (!rStr || rNum === 0)) {
        warns.rentalPrompt = 'Occupied by Tenant — verify Rental value (currently empty or 0).';
      }
    }

    return { section6Errors: errs, section6Warnings: warns };
  }, [
    fields.indusBbgPropertyOccupiedBy,
    fields.indusBbgOccupancyStatus,
    fields.indusBbgOccupancyStatusCustomMode,
    fields.indusBbgOccupiedByNA,
    fields.indusBbgOccupiedBy,
    fields.indusBbgOccupiedByCustomMode,
    fields.indusBbgRelationshipOccupantNA,
    fields.indusBbgRelationshipOccupant,
    fields.indusBbgOccupantSinceNA,
    fields.indusBbgOccupantSince,
    fields.indusBbgCompletionStatusNA,
    fields.indusBbgCompletionStatusPct,
    fields.indusBbgTypeOfProperty,
    fields.indusBbgRentalValueNA,
    fields.indusBbgRentalValue,
  ]);

  // Section 5 Validation Rules & Soft Warnings (C07-C11)
  const { section5Errors, section5Warnings, boundaryMatchMeta } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const meta = computeIndusBbgBoundaryMatch(fields);

    if (meta.hasPartialWarning) {
      warns.boundaryPartial = 'Partial wording difference — review before confirming';
    }

    if (!fields.indusBbgBoundariesMatchingNA && !['Yes', 'No'].includes(fields.indusBbgBoundariesMatching)) {
      errs.indusBbgBoundariesMatching = 'Select Yes or No for Boundaries Matching (or mark N.A.).';
    }
    if (!fields.indusBbgPlotDemarcated) errs.indusBbgPlotDemarcated = 'Select Yes or No for Flat / Plot demarcated at site.';
    if (!fields.indusBbgApprovedLandUseNA && !fields.indusBbgApprovedLandUse) {
      errs.indusBbgApprovedLandUse = 'Select Approved Land/Building Use (or mark N.A.).';
    }
    if (!fields.indusBbgSurroundingInfrastructure) errs.indusBbgSurroundingInfrastructure = 'Select surrounding infrastructure.';
    if (!fields.indusBbgNatureOfLocality) errs.indusBbgNatureOfLocality = 'Select nature of locality.';
    if (!fields.indusBbgClassOfLocality) errs.indusBbgClassOfLocality = 'Select class of locality.';
    if (!String(fields.indusBbgPropertyLocationLimit || '').trim()) {
      errs.indusBbgPropertyLocationLimit = fields.indusBbgPropertyLocationLimitCustomMode
        ? 'Enter custom property location.'
        : 'Select property location.';
    }
    if (!fields.indusBbgElectricityConnectionNA && !fields.indusBbgElectricityConnection) {
      errs.indusBbgElectricityConnection = 'Select electricity connection type (or mark N.A.).';
    }
    if (!String(fields.indusBbgTypeOfProperty || '').trim()) {
      errs.indusBbgTypeOfProperty = fields.indusBbgTypeOfPropertyCustomMode
        ? 'Enter custom property type.'
        : 'Select type of property.';
    }
    if (!fields.indusBbgTypeOfStructureNA && !String(fields.indusBbgTypeOfStructure || '').trim()) {
      errs.indusBbgTypeOfStructure = fields.indusBbgTypeOfStructureCustomMode
        ? 'Enter custom structure type.'
        : 'Select type of structure (or mark N.A.).';
    }
    if (!fields.indusBbgInteriorsFinishingNA && !fields.indusBbgInteriorsFinishing) {
      errs.indusBbgInteriorsFinishing = 'Select interiors finishing (or mark N.A.).';
    }
    if (!fields.indusBbgExteriorsFinishingNA && !fields.indusBbgExteriorsFinishing) {
      errs.indusBbgExteriorsFinishing = 'Select exteriors finishing (or mark N.A.).';
    }
    if (!fields.indusBbgMaintenanceLevelNA && !fields.indusBbgMaintenanceLevel) {
      errs.indusBbgMaintenanceLevel = 'Select maintenance level (or mark N.A.).';
    }
    if (!fields.indusBbgAgeOfPropertyNA) {
      const aNum = parseInt(cleanIndusBbgYearsNum(fields.indusBbgAgeOfProperty), 10);
      if (!Number.isNaN(aNum) && aNum > 100) {
        warns.indusBbgAgeOfProperty = 'Age exceeds 100 years — please double-check.';
      }
    }
    if (!fields.indusBbgAmenitiesNA && fields.indusBbgAmenitiesOtherChecked && !String(fields.indusBbgAmenitiesOtherText || '').trim()) {
      errs.indusBbgAmenitiesOtherText = 'Enter the custom "Other" amenity name.';
    }

    const floors: any[] = Array.isArray(fields.indusBbgFloorDescriptionItems) ? fields.indusBbgFloorDescriptionItems : [];
    floors.forEach((f, idx) => {
      if (f.included && !f.usageNA && f.usageCustomMode && !String(f.usage || '').trim()) {
        errs[`floor_${idx}_usage`] = `Enter custom usage for ${f.floor || `row ${idx + 1}`}.`;
      }
    });

    if (String(fields.indusBbgTypeOfProperty || '').trim() === 'Land') {
      warns.landAssist = 'Property type is "Land" — consider marking building-only items (5.K, 5.M floors, 5.N–5.Q) as N.A.';
    }

    return { section5Errors: errs, section5Warnings: warns, boundaryMatchMeta: meta };
  }, [fields]);

  // Section 4 Validation Rules (C05 & C06)
  const { section4Errors, section4Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const reportISO = toIndusBbgISODate(fields.indusBbgDateOfReport);

    const rows = [
      {
        id: 'A',
        label: 'Layout Plan Provided',
        yn: fields.indusBbgLayoutPlanProvided,
        auth: fields.indusBbgLayoutAuthority,
        authNA: Boolean(fields.indusBbgLayoutAuthorityNA),
        authCustom: Boolean(fields.indusBbgLayoutAuthorityCustomMode),
        dateVal: fields.indusBbgLayoutDateNumber,
        dateNA: Boolean(fields.indusBbgLayoutDateNumberNA),
        helperDate: fields.indusBbgLayoutApprovalDate,
      },
      {
        id: 'B',
        label: 'Building Plan Provided',
        yn: fields.indusBbgBuildingPlanProvided,
        auth: fields.indusBbgBuildingAuthority,
        authNA: Boolean(fields.indusBbgBuildingAuthorityNA),
        authCustom: Boolean(fields.indusBbgBuildingAuthorityCustomMode),
        dateVal: fields.indusBbgBuildingDateNumber,
        dateNA: Boolean(fields.indusBbgBuildingDateNumberNA),
        helperDate: fields.indusBbgBuildingApprovalDate,
      },
      {
        id: 'C',
        label: 'Construction permission',
        yn: fields.indusBbgConstPermissionProvided,
        auth: fields.indusBbgConstAuthority,
        authNA: Boolean(fields.indusBbgConstAuthorityNA),
        authCustom: Boolean(fields.indusBbgConstAuthorityCustomMode),
        dateVal: fields.indusBbgConstDateNumber,
        dateNA: Boolean(fields.indusBbgConstDateNumberNA),
        helperDate: fields.indusBbgConstApprovalDate,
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
        if (fields.indusBbgSeparateApprovalInputs && !r.dateNA) {
          const hd = toIndusBbgISODate(r.helperDate);
          if (hd && reportISO && hd > reportISO) {
            errs[`row${r.id}_hdate`] = `Approval date for 4.${r.id} cannot be later than Report Date (1.D).`;
          }
        }
      }
    }

    if (!fields.indusBbgApprovedUsageNA) {
      if (!String(fields.indusBbgApprovedUsage || '').trim()) {
        errs.indusBbgApprovedUsage = fields.indusBbgApprovedUsageCustomMode
          ? 'Enter custom approved usage (4.D).'
          : 'Select approved usage (4.D) or mark N.A.';
      }
    }
    if (!fields.indusBbgUsageAtSiteNA) {
      if (!String(fields.indusBbgUsageAtSite || '').trim()) {
        errs.indusBbgUsageAtSite = fields.indusBbgUsageAtSiteCustomMode
          ? 'Enter custom usage at site (4.E).'
          : 'Select usage at site (4.E) or mark N.A.';
      }
    }
    if (
      !fields.indusBbgApprovedUsageNA &&
      !fields.indusBbgUsageAtSiteNA &&
      String(fields.indusBbgApprovedUsage || '').trim() &&
      String(fields.indusBbgUsageAtSite || '').trim() &&
      String(fields.indusBbgApprovedUsage).trim().toLowerCase() !==
        String(fields.indusBbgUsageAtSite).trim().toLowerCase()
    ) {
      warns.usageDeviation = 'Usage deviation detected — document in Remarks';
    }

    if (!fields.indusBbgDocListPerusalNA) {
      if (fields.indusBbgDocOtherChecked && !String(fields.indusBbgDocOtherText || '').trim()) {
        errs.indusBbgDocOtherText = 'Enter the custom "Other" document name.';
      }
      const selectedCount = Array.isArray(fields.indusBbgSelectedPerusalDocs)
        ? fields.indusBbgSelectedPerusalDocs.length
        : 0;
      const hasOverride =
        Boolean(fields.indusBbgDocListPerusalEditOn) &&
        String(fields.indusBbgDocListPerusal || '').trim().length > 0;
      if (!hasOverride && selectedCount === 0 && !(fields.indusBbgDocOtherChecked && String(fields.indusBbgDocOtherText || '').trim())) {
        errs.indusBbgDocListPerusal = 'Select at least one document produced (4.F) or mark N.A.';
      }
    }

    return { section4Errors: errs, section4Warnings: warns };
  }, [
    fields.indusBbgDateOfReport,
    fields.indusBbgSeparateApprovalInputs,
    fields.indusBbgLayoutPlanProvided,
    fields.indusBbgLayoutAuthority,
    fields.indusBbgLayoutAuthorityNA,
    fields.indusBbgLayoutAuthorityCustomMode,
    fields.indusBbgLayoutDateNumber,
    fields.indusBbgLayoutDateNumberNA,
    fields.indusBbgLayoutApprovalDate,
    fields.indusBbgBuildingPlanProvided,
    fields.indusBbgBuildingAuthority,
    fields.indusBbgBuildingAuthorityNA,
    fields.indusBbgBuildingAuthorityCustomMode,
    fields.indusBbgBuildingDateNumber,
    fields.indusBbgBuildingDateNumberNA,
    fields.indusBbgBuildingApprovalDate,
    fields.indusBbgConstPermissionProvided,
    fields.indusBbgConstAuthority,
    fields.indusBbgConstAuthorityNA,
    fields.indusBbgConstAuthorityCustomMode,
    fields.indusBbgConstDateNumber,
    fields.indusBbgConstDateNumberNA,
    fields.indusBbgConstApprovalDate,
    fields.indusBbgApprovedUsage,
    fields.indusBbgApprovedUsageNA,
    fields.indusBbgApprovedUsageCustomMode,
    fields.indusBbgUsageAtSite,
    fields.indusBbgUsageAtSiteNA,
    fields.indusBbgUsageAtSiteCustomMode,
    fields.indusBbgDocListPerusalNA,
    fields.indusBbgDocListPerusalEditOn,
    fields.indusBbgDocListPerusal,
    fields.indusBbgSelectedPerusalDocs,
    fields.indusBbgDocOtherChecked,
    fields.indusBbgDocOtherText,
  ]);

  // Helper to update Section 3 fields and keep 3.A base, 3.A export, locked 3.B, and 5.C snippet in sync
  const updateSection3 = (patch: Record<string, any>) => {
    setFields((prev: any) => {
      const m3 = { ...prev, ...patch };
      const after3 = { ...m3, ...computeSyncedSection3State(m3) };
      const after5 = { ...after3, ...computeSyncedSection5State(after3) };
      return { ...after5, ...computeSyncedSection13State(after5) };
    });
  };

  // Sync 2.D Phone -> 3.A Customer Phone sub-field when "Include Customer Phone from 2.D" is checked & locked
  const syncPhoneFrom2DTo3A = (prev: any, next2DPhone: string, next2DPhoneNA: boolean) => {
    if (!prev.indusBbgSitePhoneFrom2D || prev.indusBbgSitePhoneEditOn || prev.indusBbgSitePhoneNA) {
      return {};
    }
    const nextSitePhone = next2DPhoneNA ? '' : sanitizeIndusBbgPhone(next2DPhone || '');
    const merged = { ...prev, indusBbgSitePhone: nextSitePhone };
    return {
      indusBbgSitePhone: nextSitePhone,
      ...computeSyncedSection3State(merged),
    };
  };

  // Section 3 Validation Rules (C04)
  const { section3Errors, section3Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};

    const siteBase = String(fields.indusBbgPropertyAddressSiteBase ?? '').trim();
    if (!siteBase) {
      errs.indusBbgPropertyAddressSite = 'Site address (3.A) is required.';
    } else if (siteBase.length < 10) {
      errs.indusBbgPropertyAddressSite = 'Enter at least 10 characters for the site address.';
    } else if (!/\b[1-9]\d{5}\b/.test(siteBase)) {
      warns.indusBbgPropertyAddressSite =
        'No 6-digit Pin-code detected in address text (recommended for postal address).';
    }

    if (fields.indusBbgSiteAddrUseHelper) {
      const pin = String(fields.indusBbgAddrPin ?? '').trim();
      if (pin && !/^[1-9]\d{5}$/.test(pin)) {
        errs.indusBbgAddrPin = 'Pin-code must be 6 digits and cannot start with 0.';
      }
      if (fields.indusBbgAddrStateCustomMode && !String(fields.indusBbgAddrState || '').trim()) {
        errs.indusBbgAddrState = 'Enter custom state name.';
      }
    }

    if (!fields.indusBbgSitePhoneNA) {
      const sPhone = sanitizeIndusBbgPhone(fields.indusBbgSitePhone || '');
      if (fields.indusBbgSitePhoneFrom2D && !sPhone) {
        warns.indusBbgSitePhone = 'No phone number available in 2.D (enter one or mark N.A.).';
      } else if (sPhone) {
        if (!/^\d{10}$/.test(sPhone)) {
          errs.indusBbgSitePhone = 'Enter a valid 10-digit phone number.';
        } else if (!/^[6-9]\d{9}$/.test(sPhone)) {
          warns.indusBbgSitePhone =
            'Number does not start with 6–9 (verify if this is an intentional landline number).';
        }
      }
    }

    if (!fields.indusBbgPropertyAddressLegalNA) {
      const legal = String(fields.indusBbgPropertyAddressLegal ?? '').trim();
      if (!legal) {
        errs.indusBbgPropertyAddressLegal =
          'Legal document address (3.B) is required (or mark N.A.).';
      }
    }

    if (!fields.indusBbgNearbyLandmarkNA) {
      const lm = String(fields.indusBbgNearbyLandmark ?? '').trim();
      if (!lm) {
        errs.indusBbgNearbyLandmark = 'Nearby landmark (3.C) is required (or mark N.A.).';
      }
    }

    return { section3Errors: errs, section3Warnings: warns };
  }, [
    fields.indusBbgPropertyAddressSiteBase,
    fields.indusBbgSiteAddrUseHelper,
    fields.indusBbgAddrPin,
    fields.indusBbgAddrStateCustomMode,
    fields.indusBbgAddrState,
    fields.indusBbgSitePhoneNA,
    fields.indusBbgSitePhoneFrom2D,
    fields.indusBbgSitePhone,
    fields.indusBbgPropertyAddressLegalNA,
    fields.indusBbgPropertyAddressLegal,
    fields.indusBbgNearbyLandmarkNA,
    fields.indusBbgNearbyLandmark,
  ]);

  // Section 2 Validation Rules (C03)
  const { section2Errors, section2Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};

    // 2.A Name of Customer/Applicant
    const cust = String(fields.indusBbgCustomerName ?? '').trim();
    if (!cust) {
      errs.indusBbgCustomerName = 'Name of Customer/Applicant is required.';
    } else if (cust.length < 2) {
      errs.indusBbgCustomerName = 'Enter at least 2 characters.';
    } else if (!/^[A-Za-z\s.\-'/&]+$/.test(cust)) {
      errs.indusBbgCustomerName =
        'Use letters, spaces, dots, hyphens, apostrophes, /, or & only.';
    }

    // 2.B Application Number (of file)
    if (!fields.indusBbgApplicationNumberNA) {
      const appNo = String(fields.indusBbgApplicationNumber ?? '').trim();
      if (!appNo) {
        errs.indusBbgApplicationNumber = 'Application Number is required (or mark N.A.).';
      } else if (!/^[A-Za-z0-9/-]+$/.test(appNo)) {
        errs.indusBbgApplicationNumber =
          'Use alphanumeric characters, /, or - without spaces (e.g. A50600696).';
      }
    }

    // 2.C Property Owner Name (as reported)
    const owner = String(fields.indusBbgPropertyOwnerName ?? '').trim();
    if (!owner) {
      errs.indusBbgPropertyOwnerName = 'Property Owner Name is required.';
    } else if (!/^[A-Za-z0-9\s,.\-'/&()]+$/.test(owner)) {
      errs.indusBbgPropertyOwnerName =
        'Allowed characters: letters, numbers, spaces, and , . - / & ( ).';
    }

    // 2.D Name of the person met (With phone no)
    if (!fields.indusBbgPersonMetNA) {
      const metName = String(fields.indusBbgPersonMetName ?? '').trim();
      if (!metName) {
        errs.indusBbgPersonMetName = 'Person met name is required (or mark N.A.).';
      } else if (metName.length < 2) {
        errs.indusBbgPersonMetName = 'Enter at least 2 characters.';
      }
      if (!fields.indusBbgPersonMetPhoneNA) {
        const phone = sanitizeIndusBbgPhone(fields.indusBbgPersonMetPhone || '');
        if (!phone) {
          errs.indusBbgPersonMetPhone = '10-digit phone number is required (or mark Phone N.A.).';
        } else if (!/^\d{10}$/.test(phone)) {
          errs.indusBbgPersonMetPhone = 'Enter a valid 10-digit phone number.';
        } else if (!/^[6-9]\d{9}$/.test(phone)) {
          warns.indusBbgPersonMetPhone =
            'Number does not start with 6–9 (verify if this is an intentional landline number).';
        }
      }
    }

    return { section2Errors: errs, section2Warnings: warns };
  }, [
    fields.indusBbgCustomerName,
    fields.indusBbgApplicationNumberNA,
    fields.indusBbgApplicationNumber,
    fields.indusBbgPropertyOwnerName,
    fields.indusBbgPersonMetNA,
    fields.indusBbgPersonMetName,
    fields.indusBbgPersonMetPhoneNA,
    fields.indusBbgPersonMetPhone,
  ]);

  // Section 1 Validation Rules
  const section1Errors = useMemo(() => {
    const errs: Record<string, string> = {};
    const reportISO = toIndusBbgISODate(fields.indusBbgDateOfReport);
    const visitISO = toIndusBbgISODate(fields.indusBbgDateOfVisit);

    if (!String(fields.indusBbgReportTitle || '').trim()) {
      errs.indusBbgReportTitle = fields.indusBbgReportTitleCustomMode
        ? 'Enter custom report title.'
        : 'Report title is required.';
    }
    if (!String(fields.indusBbgValuationRequestedBy || '').trim()) {
      errs.indusBbgValuationRequestedBy = fields.indusBbgValuationRequestedByCustomMode
        ? 'Enter custom requesting bank/branch.'
        : 'Valuation request given by is required.';
    }
    if (!String(fields.indusBbgPropertyOccupiedBy || '').trim()) {
      errs.indusBbgPropertyOccupiedBy = fields.indusBbgPropertyOccupiedByCustomMode
        ? 'Enter custom occupancy type.'
        : 'Occupancy status is required.';
    }
    if (!String(fields.indusBbgPurposeOfValuation || '').trim()) {
      errs.indusBbgPurposeOfValuation = fields.indusBbgPurposeOfValuationCustomMode
        ? 'Enter custom purpose of valuation.'
        : 'Purpose of valuation is required.';
    }
    if (!reportISO) {
      errs.indusBbgDateOfReport = 'Date of Valuation report is required.';
    }
    if (!String(fields.indusBbgFieldEngineerName || '').trim()) {
      errs.indusBbgFieldEngineerName = fields.indusBbgFieldEngineerNameCustomMode
        ? 'Enter custom field engineer name.'
        : 'Field engineer name is required.';
    }
    if (!visitISO) {
      errs.indusBbgDateOfVisit = 'Date of visit is required.';
    } else if (reportISO && visitISO > reportISO) {
      errs.indusBbgDateOfVisit =
        'Date of Visit (1.E) cannot be later than Date of Valuation report (1.D).';
    }
    if (!String(fields.indusBbgVettedByName || '').trim()) {
      errs.indusBbgVettedByName = fields.indusBbgVettedByNameCustomMode
        ? 'Enter custom signing valuer name.'
        : 'Signing valuer name is required.';
    }
    return errs;
  }, [
    fields.indusBbgReportTitle,
    fields.indusBbgReportTitleCustomMode,
    fields.indusBbgValuationRequestedBy,
    fields.indusBbgValuationRequestedByCustomMode,
    fields.indusBbgPropertyOccupiedBy,
    fields.indusBbgPropertyOccupiedByCustomMode,
    fields.indusBbgPurposeOfValuation,
    fields.indusBbgPurposeOfValuationCustomMode,
    fields.indusBbgDateOfReport,
    fields.indusBbgFieldEngineerName,
    fields.indusBbgFieldEngineerNameCustomMode,
    fields.indusBbgDateOfVisit,
    fields.indusBbgVettedByName,
    fields.indusBbgVettedByNameCustomMode,
  ]);

  // ─────────────────────────────────────────────────────────────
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
    const errKeys5 = Object.keys(section5Errors);
    if (errKeys5.length > 0) {
      setMessage({
        text: `Please fix Section 5 validation error(s): ${section5Errors[errKeys5[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys6 = Object.keys(section6Errors);
    if (errKeys6.length > 0) {
      setMessage({
        text: `Please fix Section 6 validation error(s): ${section6Errors[errKeys6[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys7 = Object.keys(section7Errors);
    if (errKeys7.length > 0) {
      setMessage({
        text: `Please fix Section 7 validation error(s): ${section7Errors[errKeys7[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys8 = Object.keys(section8Errors);
    if (errKeys8.length > 0) {
      setMessage({
        text: `Please fix Section 8 validation error(s): ${section8Errors[errKeys8[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys10 = Object.keys(section10Errors);
    if (errKeys10.length > 0) {
      setMessage({
        text: `Please fix Section 10 validation error(s): ${section10Errors[errKeys10[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys11 = Object.keys(section11Errors);
    if (errKeys11.length > 0) {
      setMessage({
        text: `Please fix Section 11 validation error(s): ${section11Errors[errKeys11[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys12 = Object.keys(section12Errors);
    if (errKeys12.length > 0) {
      setMessage({
        text: `Please fix Section 12 validation error(s): ${section12Errors[errKeys12[0]]}`,
        type: 'error',
      });
      return;
    }
    const errKeys13 = Object.keys(section13Errors);
    if (errKeys13.length > 0) {
      setMessage({
        text: `Please fix Section 13 validation error(s): ${section13Errors[errKeys13[0]]}`,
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

    const c25PhotosForPdf: { bytes: Uint8Array; label?: string }[] = [];
    for (const p of includedPhotos12) {
      const stampText = p.stampEnabled
        ? p.stampEditOn
          ? String(p.stampText || '')
          : formatIndusBbgPhotoStamp(p, String(fields.indusBbgDateOfVisit || ''), parsedLat11, parsedLon11)
        : '';
      let b: Uint8Array | null = null;
      if (p.rotation || stampText) {
        try {
          const transformed = await renderIndusBbgPhotoExportDataUrl(p.url, p.rotation || 0, stampText);
          b = await resolveIndusBbgImageBytes(transformed);
        } catch {
          b = await resolveIndusBbgImageBytes(p.url);
        }
      } else {
        b = await resolveIndusBbgImageBytes(p.url);
      }
      if (b) {
        c25PhotosForPdf.push({ bytes: b, label: getIndusBbgPhotoCaption(p) });
      }
    }

    const locMapPrimarySrc = fields.indusBbgLocationMapCustomEditOn
      ? fields.indusBbgLocationMapCustomImage
      : fields.indusBbgLocationMapSnapshot || fields.indusBbgLocationMapCustomImage || (fields.locationMapImages?.[0] || '');
    const indusBbgLocationMapBytes = await resolveIndusBbgImageBytes(locMapPrimarySrc);
    const locMapBytes = (await Promise.all((fields.locationMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const mouzaMapBytes = (await Promise.all((fields.mouzaMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const sketchMapBytes = (await Promise.all((fields.sketchMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const cadastralMapBytes = (await Promise.all((fields.cadastralMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const bdaMapBytes = (await Promise.all((fields.bdaMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);

    const footerSigBytes =
      fields.indusBbgFooterAttachSigSeal && fields.indusBbgFooterSigImage
        ? await resolveIndusBbgImageBytes(String(fields.indusBbgFooterSigImage))
        : null;

    const renderer = new PDFIndusIndBBGRenderer({
      ...fields,
      projectCode,
      indusBbgLocationMapImageBytes: indusBbgLocationMapBytes,
      indusBbgFooterSigImageBytes: footerSigBytes,
      indusBbgSection12Photos: c25PhotosForPdf,
      indusBbgShowPhotoCaptions: showCaptions12,
      indusBbgPhotoGridCols: photoGridCols12,
      documents: docBytesList,
      photos: [],
      locationMapImages: indusBbgLocationMapBytes ? [] : locMapBytes,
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
    const errKeys10 = Object.keys(section10Errors);
    if (errKeys10.length > 0) {
      setMessage({
        text: section10Errors[errKeys10[0]],
        type: 'error',
      });
      return;
    }
    const errKeys11 = Object.keys(section11Errors);
    if (errKeys11.length > 0) {
      setMessage({
        text: section11Errors[errKeys11[0]],
        type: 'error',
      });
      return;
    }
    const errKeys12 = Object.keys(section12Errors);
    if (errKeys12.length > 0) {
      setMessage({
        text: section12Errors[errKeys12[0]],
        type: 'error',
      });
      return;
    }
    const errKeys13 = Object.keys(section13Errors);
    if (errKeys13.length > 0) {
      setMessage({
        text: section13Errors[errKeys13[0]],
        type: 'error',
      });
      return;
    }
    try {
      const pdfBytes = await compilePdfBytes();
      const blob = new Blob([pdfBytes.buffer as ArrayBuffer], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`IndusInd_BBG_${projectCode || projectId}`)}.pdf`;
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
    { id: 'section-10', title: 'Declaration' },
    { id: 'section-11', title: 'Property Location Map' },
    { id: 'section-12', title: 'Photographs' },
    { id: 'section-13', title: 'Sign-Off Footer' },
    { id: 'section-documents', title: 'Documents' },
    { id: 'section-maps', title: 'Additional Maps' },
  ];

  return (
    <div className="space-y-6 pb-28 w-full">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        {/* Center Main Form */}
        <div className="flex-1 min-w-0 space-y-8 w-full">
          {/* Standardized Universal Bank Report Header */}
          <BankReportHeader
            bankName={fields.organisationTemplate || 'INDUSIND BANK'}
            subclass={fields.organisationSubTemplate || 'BBG'}
            serviceType={resolveReportService(prefill, fields)}
            subjectType={resolveReportSubject(prefill, fields)}
            layoutLabel={fields.indusBbgValuationMode === 'flat' ? 'Flat / Shop' : 'Land & Building'}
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
                    htmlFor="indus-bbg-report-title"
                    className="text-xs sm:text-sm font-bold text-[#111827] tracking-wide"
                  >
                    {INDUS_BBG_REPORT_TITLE_DEFAULT}
                  </label>
                  <IndusBbgEditSwitch
                    checked={Boolean(fields.indusBbgReportTitleEditOn)}
                    onToggle={(next) => updateField('indusBbgReportTitleEditOn', next)}
                    showReset={
                      fields.indusBbgReportTitle !== INDUS_BBG_REPORT_TITLE_DEFAULT ||
                      Boolean(fields.indusBbgReportTitleCustomMode)
                    }
                    onReset={() =>
                      setFields((prev: any) => ({
                        ...prev,
                        indusBbgReportTitle: INDUS_BBG_REPORT_TITLE_DEFAULT,
                        indusBbgReportTitleEditOn: false,
                        indusBbgReportTitleCustomMode: false,
                      }))
                    }
                    disabled={isReadOnly}
                    ariaLabel="Toggle edit for document title banner"
                  />
                </div>
                <IndusBbgDropdownWithCustom
                  id="indus-bbg-report-title"
                  ariaLabel="Document Title Banner"
                  value={fields.indusBbgReportTitle || ''}
                  customMode={Boolean(fields.indusBbgReportTitleCustomMode)}
                  customText={fields.indusBbgReportTitleCustomText || ''}
                  options={INDUS_BBG_REPORT_TITLE_OPTIONS}
                  locked={!fields.indusBbgReportTitleEditOn || isReadOnly}
                  editOn={Boolean(fields.indusBbgReportTitleEditOn)}
                  showLockIcon={true}
                  disabled={isReadOnly}
                  hasError={Boolean(section1Errors.indusBbgReportTitle)}
                  errorText={section1Errors.indusBbgReportTitle}
                  onSelectPreset={(preset) =>
                    setFields((prev: any) => ({
                      ...prev,
                      indusBbgReportTitle: preset,
                      indusBbgReportTitleCustomMode: false,
                    }))
                  }
                  onSelectCustom={() =>
                    setFields((prev: any) => ({
                      ...prev,
                      indusBbgReportTitleCustomMode: true,
                      indusBbgReportTitle: prev.indusBbgReportTitleCustomText || '',
                    }))
                  }
                  onCustomTextChange={(txt) =>
                    setFields((prev: any) => ({
                      ...prev,
                      indusBbgReportTitleCustomMode: true,
                      indusBbgReportTitleCustomText: txt,
                      indusBbgReportTitle: txt,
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
                      <label htmlFor="indus-bbg-1a" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">A</span>
                        Valuation request given by
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgValuationRequestedByEditOn)}
                        onToggle={(next) => updateField('indusBbgValuationRequestedByEditOn', next)}
                        showReset={
                          fields.indusBbgValuationRequestedBy !== INDUS_BBG_REQUESTED_BY_DEFAULT ||
                          Boolean(fields.indusBbgValuationRequestedByCustomMode)
                        }
                        onReset={() =>
                          setFields((prev: any) => ({
                            ...prev,
                            indusBbgValuationRequestedBy: INDUS_BBG_REQUESTED_BY_DEFAULT,
                            indusBbgValuationRequestedByEditOn: false,
                            indusBbgValuationRequestedByCustomMode: false,
                          }))
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Valuation request given by"
                      />
                    </div>
                    <IndusBbgDropdownWithCustom
                      id="indus-bbg-1a"
                      ariaLabel="Valuation request given by"
                      value={fields.indusBbgValuationRequestedBy || ''}
                      customMode={Boolean(fields.indusBbgValuationRequestedByCustomMode)}
                      customText={fields.indusBbgValuationRequestedByCustomText || ''}
                      options={INDUS_BBG_REQUESTED_BY_OPTIONS}
                      locked={!fields.indusBbgValuationRequestedByEditOn || isReadOnly}
                      editOn={Boolean(fields.indusBbgValuationRequestedByEditOn)}
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusBbgValuationRequestedBy)}
                      errorText={section1Errors.indusBbgValuationRequestedBy}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgValuationRequestedBy: preset,
                          indusBbgValuationRequestedByCustomMode: false,
                        }))
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgValuationRequestedByCustomMode: true,
                          indusBbgValuationRequestedBy: prev.indusBbgValuationRequestedByCustomText || '',
                        }))
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgValuationRequestedByCustomMode: true,
                          indusBbgValuationRequestedByCustomText: txt,
                          indusBbgValuationRequestedBy: txt,
                        }))
                      }
                    />
                  </div>

                  {/* R004 - 1.B (Manual - no Edit Switch) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <label htmlFor="indus-bbg-1b" className="text-xs sm:text-sm font-semibold text-[#111827] pt-1.5">
                      <span className="inline-block w-5 font-bold">B</span>
                      The property is occupied by
                    </label>
                    <IndusBbgDropdownWithCustom
                      id="indus-bbg-1b"
                      ariaLabel="The property is occupied by"
                      value={fields.indusBbgPropertyOccupiedBy || ''}
                      customMode={Boolean(fields.indusBbgPropertyOccupiedByCustomMode)}
                      customText={fields.indusBbgPropertyOccupiedByCustomText || ''}
                      options={INDUS_BBG_OCCUPIED_BY_OPTIONS}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusBbgPropertyOccupiedBy)}
                      errorText={section1Errors.indusBbgPropertyOccupiedBy}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => {
                          const m = {
                            ...prev,
                            indusBbgPropertyOccupiedBy: preset,
                            indusBbgPropertyOccupiedByCustomMode: false,
                          };
                          const after6 = { ...m, ...computeSyncedSection6State(m) };
                          return { ...after6, ...computeSyncedSection9State(after6) };
                        })
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => {
                          const m = {
                            ...prev,
                            indusBbgPropertyOccupiedByCustomMode: true,
                            indusBbgPropertyOccupiedBy: prev.indusBbgPropertyOccupiedByCustomText || '',
                          };
                          const after6 = { ...m, ...computeSyncedSection6State(m) };
                          return { ...after6, ...computeSyncedSection9State(after6) };
                        })
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => {
                          const m = {
                            ...prev,
                            indusBbgPropertyOccupiedByCustomMode: true,
                            indusBbgPropertyOccupiedByCustomText: txt,
                            indusBbgPropertyOccupiedBy: txt,
                          };
                          const after6 = { ...m, ...computeSyncedSection6State(m) };
                          return { ...after6, ...computeSyncedSection9State(after6) };
                        })
                      }
                    />
                  </div>

                  {/* R005 - 1.C */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-bbg-1c" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">C</span>
                        Purpose of valuation
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgPurposeOfValuationEditOn)}
                        onToggle={(next) => updateField('indusBbgPurposeOfValuationEditOn', next)}
                        showReset={
                          fields.indusBbgPurposeOfValuation !== INDUS_BBG_PURPOSE_DEFAULT ||
                          Boolean(fields.indusBbgPurposeOfValuationCustomMode)
                        }
                        onReset={() =>
                          setFields((prev: any) => ({
                            ...prev,
                            indusBbgPurposeOfValuation: INDUS_BBG_PURPOSE_DEFAULT,
                            indusBbgPurposeOfValuationEditOn: false,
                            indusBbgPurposeOfValuationCustomMode: false,
                          }))
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Purpose of valuation"
                      />
                    </div>
                    <IndusBbgDropdownWithCustom
                      id="indus-bbg-1c"
                      ariaLabel="Purpose of valuation"
                      value={fields.indusBbgPurposeOfValuation || ''}
                      customMode={Boolean(fields.indusBbgPurposeOfValuationCustomMode)}
                      customText={fields.indusBbgPurposeOfValuationCustomText || ''}
                      options={INDUS_BBG_PURPOSE_OPTIONS}
                      locked={!fields.indusBbgPurposeOfValuationEditOn || isReadOnly}
                      editOn={Boolean(fields.indusBbgPurposeOfValuationEditOn)}
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusBbgPurposeOfValuation)}
                      errorText={section1Errors.indusBbgPurposeOfValuation}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgPurposeOfValuation: preset,
                          indusBbgPurposeOfValuationCustomMode: false,
                        }))
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgPurposeOfValuationCustomMode: true,
                          indusBbgPurposeOfValuation: prev.indusBbgPurposeOfValuationCustomText || '',
                        }))
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgPurposeOfValuationCustomMode: true,
                          indusBbgPurposeOfValuationCustomText: txt,
                          indusBbgPurposeOfValuation: txt,
                        }))
                      }
                    />
                  </div>

                  {/* R006 - 1.D */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-bbg-1d" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">D</span>
                        Date of Valuation report
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgDateOfReportEditOn)}
                        onToggle={(next) => updateField('indusBbgDateOfReportEditOn', next)}
                        showReset={toIndusBbgISODate(fields.indusBbgDateOfReport) !== getTodayISODate()}
                        onReset={() => {
                          const today = getTodayISODate();
                          setFields((prev: any) => {
                            const m = {
                              ...prev,
                              indusBbgDateOfReport: today,
                              indusBbgDateOfReportEditOn: false,
                              indusBbgDateOfVisit:
                                prev.indusBbgVisitDateSameAsReport && !prev.indusBbgDateOfVisitEditOn
                                  ? today
                                  : prev.indusBbgDateOfVisit,
                            };
                            return { ...m, ...computeSyncedSection13State(m) };
                          });
                        }}
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Date of Valuation report"
                      />
                    </div>
                    <div className="w-full">
                      <IndusBbgPrefillFieldWrapper
                        id="indus-bbg-1d"
                        locked={!fields.indusBbgDateOfReportEditOn || isReadOnly}
                        editOn={Boolean(fields.indusBbgDateOfReportEditOn)}
                        showLockIcon={true}
                      >
                        <input
                          id="indus-bbg-1d"
                          type="date"
                          value={toIndusBbgISODate(fields.indusBbgDateOfReport)}
                          readOnly={!fields.indusBbgDateOfReportEditOn || isReadOnly}
                          onChange={(e) => {
                            if (!fields.indusBbgDateOfReportEditOn || isReadOnly) return;
                            handleReportDateChange(e.target.value);
                          }}
                          className={`w-full h-[38px] rounded-md border px-3 pr-9 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors ${
                            !fields.indusBbgDateOfReportEditOn || isReadOnly
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                          } ${section1Errors.indusBbgDateOfReport ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                      </IndusBbgPrefillFieldWrapper>
                      {section1Errors.indusBbgDateOfReport && (
                        <p className="mt-1 text-[11px] font-medium text-red-700">
                          {section1Errors.indusBbgDateOfReport}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* R007 - 1.E (Two inline value cells matching Excel merges C5-C6 & C7-C8) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                    <div className="space-y-1.5 pt-1.5">
                      <label htmlFor="indus-bbg-1e-name" className="text-xs sm:text-sm font-semibold text-[#111827] block">
                        <span className="inline-block w-5 font-bold">E</span>
                        Valuation done by (Name of field engineer) &amp; date of visit
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none pl-5">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgVisitDateSameAsReport)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFields((prev: any) => ({
                              ...prev,
                              indusBbgVisitDateSameAsReport: checked,
                              indusBbgDateOfVisitEditOn: false,
                              indusBbgDateOfVisit: checked
                                ? toIndusBbgISODate(prev.indusBbgDateOfReport)
                                : prev.indusBbgDateOfVisit,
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
                        <IndusBbgDropdownWithCustom
                          id="indus-bbg-1e-name"
                          ariaLabel="Field Engineer Name"
                          value={fields.indusBbgFieldEngineerName || ''}
                          customMode={Boolean(fields.indusBbgFieldEngineerNameCustomMode)}
                          customText={fields.indusBbgFieldEngineerNameCustomText || ''}
                          options={fieldEngineerOptions}
                          placeholder="-- Select Engineer --"
                          disabled={isReadOnly}
                          hasError={Boolean(section1Errors.indusBbgFieldEngineerName)}
                          errorText={section1Errors.indusBbgFieldEngineerName}
                          onSelectPreset={(preset) =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusBbgFieldEngineerName: preset,
                              indusBbgFieldEngineerNameCustomMode: false,
                            }))
                          }
                          onSelectCustom={() =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusBbgFieldEngineerNameCustomMode: true,
                              indusBbgFieldEngineerName: prev.indusBbgFieldEngineerNameCustomText || '',
                            }))
                          }
                          onCustomTextChange={(txt) =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusBbgFieldEngineerNameCustomMode: true,
                              indusBbgFieldEngineerNameCustomText: txt,
                              indusBbgFieldEngineerName: txt,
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
                          {Boolean(fields.indusBbgVisitDateSameAsReport) && (
                            <IndusBbgEditSwitch
                              checked={Boolean(fields.indusBbgDateOfVisitEditOn)}
                              onToggle={(next) => updateField('indusBbgDateOfVisitEditOn', next)}
                              showReset={
                                toIndusBbgISODate(fields.indusBbgDateOfVisit) !==
                                toIndusBbgISODate(fields.indusBbgDateOfReport)
                              }
                              onReset={() =>
                                setFields((prev: any) => ({
                                  ...prev,
                                  indusBbgDateOfVisit: toIndusBbgISODate(prev.indusBbgDateOfReport),
                                  indusBbgDateOfVisitEditOn: false,
                                }))
                              }
                              disabled={isReadOnly}
                              ariaLabel="Toggle edit for Date of Visit"
                            />
                          )}
                        </div>
                        <IndusBbgPrefillFieldWrapper
                          id="indus-bbg-1e-date"
                          locked={
                            Boolean(fields.indusBbgVisitDateSameAsReport) &&
                            (!fields.indusBbgDateOfVisitEditOn || isReadOnly)
                          }
                          editOn={
                            Boolean(fields.indusBbgVisitDateSameAsReport) &&
                            Boolean(fields.indusBbgDateOfVisitEditOn)
                          }
                          tooltip={
                            fields.indusBbgVisitDateSameAsReport
                              ? 'Prefill from section 1.D, "Date of Valuation report"'
                              : ''
                          }
                          showLockIcon={Boolean(fields.indusBbgVisitDateSameAsReport)}
                        >
                          <input
                            id="indus-bbg-1e-date"
                            type="date"
                            value={toIndusBbgISODate(fields.indusBbgDateOfVisit)}
                            max={toIndusBbgISODate(fields.indusBbgDateOfReport) || undefined}
                            readOnly={
                              (Boolean(fields.indusBbgVisitDateSameAsReport) &&
                                !fields.indusBbgDateOfVisitEditOn) ||
                              isReadOnly
                            }
                            onChange={(e) => {
                              if (
                                (fields.indusBbgVisitDateSameAsReport &&
                                  !fields.indusBbgDateOfVisitEditOn) ||
                                isReadOnly
                              ) {
                                return;
                              }
                              updateField('indusBbgDateOfVisit', e.target.value);
                            }}
                            className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 transition-colors ${
                              fields.indusBbgVisitDateSameAsReport ? 'pr-9' : ''
                            } ${
                              Boolean(fields.indusBbgVisitDateSameAsReport) &&
                              (!fields.indusBbgDateOfVisitEditOn || isReadOnly)
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : Boolean(fields.indusBbgVisitDateSameAsReport) &&
                                    Boolean(fields.indusBbgDateOfVisitEditOn)
                                  ? 'bg-white border-[#16A34A] text-[#111827]'
                                  : 'bg-white border-[#D1D5DB] text-[#111827]'
                            } ${section1Errors.indusBbgDateOfVisit ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                          />
                        </IndusBbgPrefillFieldWrapper>
                        {section1Errors.indusBbgDateOfVisit && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">
                            {section1Errors.indusBbgDateOfVisit}
                          </p>
                        )}
                        <EarliestFieldVisitBadge
                          fieldVisit={getEarliestFieldVisit(bucketImages, prefill)}
                          currentValue={fields.indusBbgDateOfVisit}
                          onSync={(dt) =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusBbgVisitDateSameAsReport: false,
                              indusBbgDateOfVisitEditOn: false,
                              indusBbgDateOfVisit: toIndusBbgISODate(dt),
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
                      <label htmlFor="indus-bbg-1f" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">F</span>
                        Name of the person who has done assessment of FMV &amp; vetted field investigation report &amp; signed the report
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgVettedByNameEditOn)}
                        onToggle={(next) => updateField('indusBbgVettedByNameEditOn', next)}
                        showReset={
                          fields.indusBbgVettedByName !== INDUS_BBG_SIGNING_VALUER_DEFAULT ||
                          Boolean(fields.indusBbgVettedByNameCustomMode)
                        }
                        onReset={() =>
                          setFields((prev: any) => ({
                            ...prev,
                            indusBbgVettedByName: INDUS_BBG_SIGNING_VALUER_DEFAULT,
                            indusBbgVettedByNameEditOn: false,
                            indusBbgVettedByNameCustomMode: false,
                          }))
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for signing valuer"
                      />
                    </div>
                    <IndusBbgDropdownWithCustom
                      id="indus-bbg-1f"
                      ariaLabel="Name of the person who has done assessment of FMV & vetted field investigation report & signed the report"
                      value={fields.indusBbgVettedByName || ''}
                      customMode={Boolean(fields.indusBbgVettedByNameCustomMode)}
                      customText={fields.indusBbgVettedByNameCustomText || ''}
                      options={INDUS_BBG_SIGNING_VALUER_OPTIONS}
                      locked={!fields.indusBbgVettedByNameEditOn || isReadOnly}
                      editOn={Boolean(fields.indusBbgVettedByNameEditOn)}
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section1Errors.indusBbgVettedByName)}
                      errorText={section1Errors.indusBbgVettedByName}
                      onSelectPreset={(preset) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgVettedByName: preset,
                          indusBbgVettedByNameCustomMode: false,
                        }))
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgVettedByNameCustomMode: true,
                          indusBbgVettedByName: prev.indusBbgVettedByNameCustomText || '',
                        }))
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => ({
                          ...prev,
                          indusBbgVettedByNameCustomMode: true,
                          indusBbgVettedByNameCustomText: txt,
                          indusBbgVettedByName: txt,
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
                    htmlFor="indus-bbg-2a"
                    className="text-xs sm:text-sm font-bold text-[#111827] pt-1.5"
                  >
                    <span className="inline-block w-5 font-bold">A</span>
                    Name of Customer/Applicant
                  </label>
                  <div className="w-full">
                    <input
                      id="indus-bbg-2a"
                      type="text"
                      value={fields.indusBbgCustomerName || ''}
                      disabled={isReadOnly}
                      placeholder="Enter customer / applicant name"
                      onChange={(e) => handleCustomerNameChange(e.target.value)}
                      onBlur={() => {
                        const trimmed = String(fields.indusBbgCustomerName || '').trim().toUpperCase();
                        if (trimmed !== fields.indusBbgCustomerName) {
                          handleCustomerNameChange(trimmed);
                        }
                      }}
                      className={`w-full h-[38px] rounded-md border px-3 text-sm font-semibold uppercase bg-white border-[#D1D5DB] text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30 disabled:opacity-60 ${
                        section2Errors.indusBbgCustomerName ? 'border-red-500 ring-1 ring-red-400' : ''
                      }`.trim()}
                    />
                    {section2Errors.indusBbgCustomerName && (
                      <p className="mt-1 text-[11px] font-medium text-red-700">
                        {section2Errors.indusBbgCustomerName}
                      </p>
                    )}
                  </div>
                </div>

                {/* R011 - 2.B (Manual, Fixed-Size, optional N.A.) */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <label
                      htmlFor="indus-bbg-2b"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">B</span>
                      Application Number (of file)
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusBbgApplicationNumberNA)}
                        disabled={isReadOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFields((prev: any) => ({
                            ...prev,
                            indusBbgApplicationNumberNA: checked,
                            indusBbgApplicationNumber: checked ? 'N.A.' : '',
                          }));
                        }}
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <div className="w-full">
                    <input
                      id="indus-bbg-2b"
                      type="text"
                      value={fields.indusBbgApplicationNumberNA ? 'N.A.' : fields.indusBbgApplicationNumber || ''}
                      disabled={isReadOnly || Boolean(fields.indusBbgApplicationNumberNA)}
                      title={fields.indusBbgApplicationNumberNA ? 'Marked as N.A.' : undefined}
                      placeholder="e.g. A50600696"
                      onChange={(e) =>
                        updateField('indusBbgApplicationNumber', e.target.value.replace(/\s+/g, '').toUpperCase())
                      }
                      className={`w-full h-[38px] rounded-md border px-3 text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                        fields.indusBbgApplicationNumberNA
                          ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                          : 'bg-white border-[#D1D5DB] text-[#111827] uppercase'
                      } ${section2Errors.indusBbgApplicationNumber ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                    />
                    {fields.indusBbgApplicationNumberNA && (
                      <p className="mt-1 text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                    )}
                    {section2Errors.indusBbgApplicationNumber && (
                      <p className="mt-1 text-[11px] font-medium text-red-700">
                        {section2Errors.indusBbgApplicationNumber}
                      </p>
                    )}
                  </div>
                </div>

                {/* R012 - 2.C (Variable-Size Auto-Grow Textarea, Conditional Prefill from 2.A) */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                  <div className="space-y-1.5 pt-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="indus-bbg-2c"
                        className="text-xs sm:text-sm font-semibold text-[#111827]"
                      >
                        <span className="inline-block w-5 font-bold">C</span>
                        Property Owner Name (as reported)
                      </label>
                      {Boolean(fields.indusBbgOwnerSameAsCustomer) && (
                        <IndusBbgEditSwitch
                          checked={Boolean(fields.indusBbgPropertyOwnerNameEditOn)}
                          onToggle={(next) => updateField('indusBbgPropertyOwnerNameEditOn', next)}
                          showReset={
                            String(fields.indusBbgPropertyOwnerName || '') !==
                            String(fields.indusBbgCustomerName || '')
                          }
                          onReset={() =>
                            setFields((prev: any) => ({
                              ...prev,
                              indusBbgPropertyOwnerName: prev.indusBbgCustomerName || '',
                              indusBbgPropertyOwnerNameEditOn: false,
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
                        checked={Boolean(fields.indusBbgOwnerSameAsCustomer)}
                        disabled={isReadOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          setFields((prev: any) => ({
                            ...prev,
                            indusBbgOwnerSameAsCustomer: checked,
                            indusBbgPropertyOwnerNameEditOn: false,
                            indusBbgPropertyOwnerName: checked
                              ? prev.indusBbgCustomerName || ''
                              : prev.indusBbgPropertyOwnerName,
                          }));
                        }}
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                      />
                      <span>Same as Customer/Applicant (2.A)</span>
                    </label>
                  </div>
                  <div className="w-full">
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-2c"
                      locked={
                        Boolean(fields.indusBbgOwnerSameAsCustomer) &&
                        (!fields.indusBbgPropertyOwnerNameEditOn || isReadOnly)
                      }
                      editOn={
                        Boolean(fields.indusBbgOwnerSameAsCustomer) &&
                        Boolean(fields.indusBbgPropertyOwnerNameEditOn)
                      }
                      tooltip={
                        fields.indusBbgOwnerSameAsCustomer
                          ? 'Prefill from section 2.A, "Name of Customer/Applicant"'
                          : ''
                      }
                      showLockIcon={Boolean(fields.indusBbgOwnerSameAsCustomer)}
                    >
                      <IndusBbgAutoTextarea
                        id="indus-bbg-2c"
                        ariaLabel="Property Owner Name (as reported)"
                        value={fields.indusBbgPropertyOwnerName || ''}
                        minRows={2}
                        placeholder="Enter owner name (e.g. NAME, S/O-FATHER NAME or co-owners)"
                        readOnly={
                          (Boolean(fields.indusBbgOwnerSameAsCustomer) &&
                            !fields.indusBbgPropertyOwnerNameEditOn) ||
                          isReadOnly
                        }
                        onChange={(val) => updateField('indusBbgPropertyOwnerName', val)}
                        className={`${
                          fields.indusBbgOwnerSameAsCustomer ? 'pr-9' : ''
                        } ${
                          Boolean(fields.indusBbgOwnerSameAsCustomer) &&
                          (!fields.indusBbgPropertyOwnerNameEditOn || isReadOnly)
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : Boolean(fields.indusBbgOwnerSameAsCustomer) &&
                                Boolean(fields.indusBbgPropertyOwnerNameEditOn)
                              ? 'bg-white border-[#16A34A] text-[#111827]'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                        } ${section2Errors.indusBbgPropertyOwnerName ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                      />
                    </IndusBbgPrefillFieldWrapper>
                    {section2Errors.indusBbgPropertyOwnerName && (
                      <p className="mt-1 text-[11px] font-medium text-red-700">
                        {section2Errors.indusBbgPropertyOwnerName}
                      </p>
                    )}
                  </div>
                </div>

                {/* R013 - 2.D (Split into Person Met Name + Phone Number, concatenated on export) */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 md:gap-4 items-start">
                  <div className="space-y-1.5 pt-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor="indus-bbg-2d-name"
                        className="text-xs sm:text-sm font-semibold text-[#111827]"
                      >
                        <span className="inline-block w-5 font-bold">D</span>
                        Name of the person met (With phone no)
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgPersonMetNA)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFields((prev: any) => {
                              const nextPhoneNA = checked ? true : prev.indusBbgPersonMetPhoneNA;
                              const nextName = checked ? '' : prev.indusBbgPersonMetName;
                              const nextPhone = checked ? '' : prev.indusBbgPersonMetPhone;
                              return {
                                ...prev,
                                indusBbgPersonMetNA: checked,
                                indusBbgPersonMetPhoneNA: nextPhoneNA,
                                indusBbgPersonMetNameEditOn: checked
                                  ? false
                                  : prev.indusBbgPersonMetNameEditOn,
                                indusBbgPersonMetName: nextName,
                                indusBbgPersonMetPhone: nextPhone,
                                indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(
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
                    {!fields.indusBbgPersonMetNA && (
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none pl-5">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgPersonMetSameAsCustomer)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            setFields((prev: any) => {
                              const nextName = checked
                                ? prev.indusBbgCustomerName || ''
                                : prev.indusBbgPersonMetName;
                              return {
                                ...prev,
                                indusBbgPersonMetSameAsCustomer: checked,
                                indusBbgPersonMetNameEditOn: false,
                                indusBbgPersonMetName: nextName,
                                indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(
                                  false,
                                  nextName,
                                  Boolean(prev.indusBbgPersonMetPhoneNA),
                                  prev.indusBbgPersonMetPhone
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
                          {!fields.indusBbgPersonMetNA && Boolean(fields.indusBbgPersonMetSameAsCustomer) && (
                            <IndusBbgEditSwitch
                              checked={Boolean(fields.indusBbgPersonMetNameEditOn)}
                              onToggle={(next) => updateField('indusBbgPersonMetNameEditOn', next)}
                              showReset={
                                String(fields.indusBbgPersonMetName || '') !==
                                String(fields.indusBbgCustomerName || '')
                              }
                              onReset={() =>
                                setFields((prev: any) => {
                                  const nextName = prev.indusBbgCustomerName || '';
                                  return {
                                    ...prev,
                                    indusBbgPersonMetName: nextName,
                                    indusBbgPersonMetNameEditOn: false,
                                    indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(
                                      false,
                                      nextName,
                                      Boolean(prev.indusBbgPersonMetPhoneNA),
                                      prev.indusBbgPersonMetPhone
                                    ),
                                  };
                                })
                              }
                              disabled={isReadOnly}
                              ariaLabel="Toggle edit for Person Met Name"
                            />
                          )}
                        </div>
                        <IndusBbgPrefillFieldWrapper
                          id="indus-bbg-2d-name"
                          locked={
                            !fields.indusBbgPersonMetNA &&
                            Boolean(fields.indusBbgPersonMetSameAsCustomer) &&
                            (!fields.indusBbgPersonMetNameEditOn || isReadOnly)
                          }
                          editOn={
                            !fields.indusBbgPersonMetNA &&
                            Boolean(fields.indusBbgPersonMetSameAsCustomer) &&
                            Boolean(fields.indusBbgPersonMetNameEditOn)
                          }
                          tooltip={
                            !fields.indusBbgPersonMetNA && fields.indusBbgPersonMetSameAsCustomer
                              ? 'Prefill from section 2.A, "Name of Customer/Applicant"'
                              : ''
                          }
                          showLockIcon={
                            !fields.indusBbgPersonMetNA && Boolean(fields.indusBbgPersonMetSameAsCustomer)
                          }
                        >
                          <input
                            id="indus-bbg-2d-name"
                            type="text"
                            value={fields.indusBbgPersonMetNA ? 'N.A.' : fields.indusBbgPersonMetName || ''}
                            disabled={isReadOnly || Boolean(fields.indusBbgPersonMetNA)}
                            readOnly={
                              !fields.indusBbgPersonMetNA &&
                              Boolean(fields.indusBbgPersonMetSameAsCustomer) &&
                              !fields.indusBbgPersonMetNameEditOn
                            }
                            title={fields.indusBbgPersonMetNA ? 'Marked as N.A.' : undefined}
                            placeholder="Enter person met name"
                            onChange={(e) => {
                              const nextName = e.target.value;
                              setFields((prev: any) => ({
                                ...prev,
                                indusBbgPersonMetName: nextName,
                                indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(
                                  false,
                                  nextName,
                                  Boolean(prev.indusBbgPersonMetPhoneNA),
                                  prev.indusBbgPersonMetPhone
                                ),
                              }));
                            }}
                            className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              !fields.indusBbgPersonMetNA && fields.indusBbgPersonMetSameAsCustomer
                                ? 'pr-9'
                                : ''
                            } ${
                              fields.indusBbgPersonMetNA
                                ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                : Boolean(fields.indusBbgPersonMetSameAsCustomer) &&
                                    !fields.indusBbgPersonMetNameEditOn
                                  ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                  : Boolean(fields.indusBbgPersonMetSameAsCustomer) &&
                                      Boolean(fields.indusBbgPersonMetNameEditOn)
                                    ? 'bg-white border-[#16A34A] text-[#111827]'
                                    : 'bg-white border-[#D1D5DB] text-[#111827]'
                            } ${section2Errors.indusBbgPersonMetName ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                          />
                        </IndusBbgPrefillFieldWrapper>
                        {section2Errors.indusBbgPersonMetName && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">
                            {section2Errors.indusBbgPersonMetName}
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
                              checked={Boolean(fields.indusBbgPersonMetPhoneNA)}
                              disabled={isReadOnly || Boolean(fields.indusBbgPersonMetNA)}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                setFields((prev: any) => {
                                  const nextPhone = checked ? '' : prev.indusBbgPersonMetPhone;
                                  return {
                                    ...prev,
                                    indusBbgPersonMetPhoneNA: checked,
                                    indusBbgPersonMetPhone: nextPhone,
                                    indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(
                                      Boolean(prev.indusBbgPersonMetNA),
                                      prev.indusBbgPersonMetName,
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
                          id="indus-bbg-2d-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={
                            fields.indusBbgPersonMetNA || fields.indusBbgPersonMetPhoneNA
                              ? 'N.A.'
                              : fields.indusBbgPersonMetPhone || ''
                          }
                          disabled={
                            isReadOnly ||
                            Boolean(fields.indusBbgPersonMetNA) ||
                            Boolean(fields.indusBbgPersonMetPhoneNA)
                          }
                          title={
                            fields.indusBbgPersonMetNA || fields.indusBbgPersonMetPhoneNA
                              ? 'Marked as N.A.'
                              : undefined
                          }
                          placeholder="10-digit number"
                          onChange={(e) => {
                            const clean = sanitizeIndusBbgPhone(e.target.value);
                            setFields((prev: any) => ({
                              ...prev,
                              indusBbgPersonMetPhone: clean,
                              indusBbgPersonMetAtSite: formatIndusBbgPersonMetExport(
                                false,
                                prev.indusBbgPersonMetName,
                                false,
                                clean
                              ),
                              ...syncPhoneFrom2DTo3A(prev, clean, false),
                            }));
                          }}
                          className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            fields.indusBbgPersonMetNA || fields.indusBbgPersonMetPhoneNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                          } ${section2Errors.indusBbgPersonMetPhone ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                        {section2Errors.indusBbgPersonMetPhone && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">
                            {section2Errors.indusBbgPersonMetPhone}
                          </p>
                        )}
                        {!section2Errors.indusBbgPersonMetPhone && section2Warnings.indusBbgPersonMetPhone && (
                          <p className="mt-1 text-[11px] font-medium text-amber-800">
                            {section2Warnings.indusBbgPersonMetPhone}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="text-[11px] text-[#374151]">
                      {fields.indusBbgPersonMetNA ? (
                        <span>Marked as N.A. — Export value: <strong className="text-[#111827]">N.A.</strong></span>
                      ) : (
                        <span>
                          Export value:{' '}
                          <strong className="text-[#111827]">
                            {formatIndusBbgPersonMetExport(
                              false,
                              fields.indusBbgPersonMetName,
                              Boolean(fields.indusBbgPersonMetPhoneNA),
                              fields.indusBbgPersonMetPhone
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
                      htmlFor="indus-bbg-3a"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">A</span>
                      Address of Property (at site) i.e. Postal address with Pin-code &amp; Phone no of customer
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgSiteAddrUseHelper)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateSection3({
                              indusBbgSiteAddrUseHelper: checked,
                              indusBbgSiteAddrEditOn: false,
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                        />
                        <span>Use structured address helper fields</span>
                      </label>
                      {Boolean(fields.indusBbgSiteAddrUseHelper) && (
                        <IndusBbgEditSwitch
                          checked={Boolean(fields.indusBbgSiteAddrEditOn)}
                          onToggle={(next) => updateSection3({ indusBbgSiteAddrEditOn: next })}
                          showReset={
                            String(fields.indusBbgPropertyAddressSiteBase || '') !==
                            composeIndusBbgStructuredAddress({
                              khata: fields.indusBbgAddrKhataNo,
                              plot: fields.indusBbgAddrPlotNo,
                              scheme: fields.indusBbgAddrScheme,
                              house: fields.indusBbgAddrHouseNo,
                              mouza: fields.indusBbgAddrMouza,
                              tahasil: fields.indusBbgAddrTahasil,
                              ps: fields.indusBbgAddrPS,
                              dist: fields.indusBbgAddrDist,
                              state: fields.indusBbgAddrState,
                              pin: fields.indusBbgAddrPin,
                            })
                          }
                          onReset={() => updateSection3({ indusBbgSiteAddrEditOn: false })}
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for composed site address"
                        />
                      )}
                    </div>
                  </div>

                  {/* Optional Collapsible Structured Helper Grid inside 3.A */}
                  {Boolean(fields.indusBbgSiteAddrUseHelper) && (
                    <div className="rounded-md border border-[#22C55E]/50 bg-white/75 p-3.5 space-y-3">
                      <div className="text-[11px] font-bold uppercase tracking-wider text-[#374151]">
                        Structured Address Helper Fields
                      </div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-khata" className="block text-[11px] font-medium text-[#374151]">
                            Khata No. / Survey No.
                          </label>
                          <input
                            id="indus-bbg-addr-khata"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="e.g. 715/329"
                            value={fields.indusBbgAddrKhataNo || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrKhataNo: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-plot" className="block text-[11px] font-medium text-[#374151]">
                            Plot No.
                          </label>
                          <input
                            id="indus-bbg-addr-plot"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="e.g. 652/1577/2317"
                            value={fields.indusBbgAddrPlotNo || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrPlotNo: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-scheme" className="block text-[11px] font-medium text-[#374151]">
                            Scheme / Colony / Apartment
                          </label>
                          <input
                            id="indus-bbg-addr-scheme"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Optional"
                            value={fields.indusBbgAddrScheme || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrScheme: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-house" className="block text-[11px] font-medium text-[#374151]">
                            House No. / Flat No.
                          </label>
                          <input
                            id="indus-bbg-addr-house"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Optional"
                            value={fields.indusBbgAddrHouseNo || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrHouseNo: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-mouza" className="block text-[11px] font-medium text-[#374151]">
                            Mouza / Village / Locality
                          </label>
                          <input
                            id="indus-bbg-addr-mouza"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter mouza / locality"
                            value={fields.indusBbgAddrMouza || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrMouza: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-tahasil" className="block text-[11px] font-medium text-[#374151]">
                            Tahasil / Tehsil
                          </label>
                          <input
                            id="indus-bbg-addr-tahasil"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter tahasil"
                            value={fields.indusBbgAddrTahasil || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrTahasil: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-ps" className="block text-[11px] font-medium text-[#374151]">
                            PS (Police Station)
                          </label>
                          <input
                            id="indus-bbg-addr-ps"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter police station"
                            value={fields.indusBbgAddrPS || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrPS: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-dist" className="block text-[11px] font-medium text-[#374151]">
                            Dist (District)
                          </label>
                          <input
                            id="indus-bbg-addr-dist"
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter district"
                            value={fields.indusBbgAddrDist || ''}
                            onChange={(e) => updateSection3({ indusBbgAddrDist: e.target.value })}
                            className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-state" className="block text-[11px] font-medium text-[#374151]">
                            State
                          </label>
                          <IndusBbgDropdownWithCustom
                            id="indus-bbg-addr-state"
                            ariaLabel="State"
                            value={fields.indusBbgAddrState || ''}
                            customMode={Boolean(fields.indusBbgAddrStateCustomMode)}
                            customText={fields.indusBbgAddrStateCustomText || ''}
                            options={INDUS_BBG_STATE_OPTIONS}
                            disabled={isReadOnly}
                            hasError={Boolean(section3Errors.indusBbgAddrState)}
                            errorText={section3Errors.indusBbgAddrState}
                            onSelectPreset={(preset) =>
                              updateSection3({
                                indusBbgAddrState: preset,
                                indusBbgAddrStateCustomMode: false,
                              })
                            }
                            onSelectCustom={() =>
                              updateSection3({
                                indusBbgAddrStateCustomMode: true,
                                indusBbgAddrState: fields.indusBbgAddrStateCustomText || '',
                              })
                            }
                            onCustomTextChange={(txt) =>
                              updateSection3({
                                indusBbgAddrStateCustomMode: true,
                                indusBbgAddrStateCustomText: txt,
                                indusBbgAddrState: txt,
                              })
                            }
                          />
                        </div>
                        <div className="space-y-1">
                          <label htmlFor="indus-bbg-addr-pin" className="block text-[11px] font-medium text-[#374151]">
                            Pin-code
                          </label>
                          <input
                            id="indus-bbg-addr-pin"
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            disabled={isReadOnly}
                            placeholder="6-digit Pin-code"
                            value={fields.indusBbgAddrPin || ''}
                            onChange={(e) =>
                              updateSection3({
                                indusBbgAddrPin: e.target.value.replace(/\D/g, '').slice(0, 6),
                              })
                            }
                            className={`w-full h-[38px] rounded-md border bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              section3Errors.indusBbgAddrPin ? 'border-red-500 ring-1 ring-red-400' : 'border-[#D1D5DB]'
                            }`.trim()}
                          />
                          {section3Errors.indusBbgAddrPin && (
                            <p className="text-[11px] font-medium text-red-700">
                              {section3Errors.indusBbgAddrPin}
                            </p>
                          )}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* Primary Full Address Output (Variable-Size Auto-Grow Textarea) */}
                  <IndusBbgPrefillFieldWrapper
                    id="indus-bbg-3a"
                    locked={Boolean(fields.indusBbgSiteAddrUseHelper) && (!fields.indusBbgSiteAddrEditOn || isReadOnly)}
                    editOn={Boolean(fields.indusBbgSiteAddrUseHelper) && Boolean(fields.indusBbgSiteAddrEditOn)}
                    tooltip={
                      fields.indusBbgSiteAddrUseHelper
                        ? 'Auto calculating from join(Khata No., Plot No., Scheme, House No., Mouza, Tahasil, PS, Dist, State, Pin-code, Phone)'
                        : ''
                    }
                    showLockIcon={Boolean(fields.indusBbgSiteAddrUseHelper)}
                  >
                    <IndusBbgAutoTextarea
                      id="indus-bbg-3a"
                      ariaLabel="Address of Property (at site)"
                      minRows={3}
                      placeholder="Enter full postal address with Pin-code"
                      value={fields.indusBbgPropertyAddressSiteBase || ''}
                      readOnly={
                        (Boolean(fields.indusBbgSiteAddrUseHelper) && !fields.indusBbgSiteAddrEditOn) ||
                        isReadOnly
                      }
                      onChange={(val) => updateSection3({ indusBbgPropertyAddressSiteBase: val })}
                      className={`${fields.indusBbgSiteAddrUseHelper ? 'pr-9' : ''} ${
                        Boolean(fields.indusBbgSiteAddrUseHelper) && (!fields.indusBbgSiteAddrEditOn || isReadOnly)
                          ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                          : Boolean(fields.indusBbgSiteAddrUseHelper) && Boolean(fields.indusBbgSiteAddrEditOn)
                            ? 'bg-white border-[#16A34A] text-[#111827]'
                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                      } ${section3Errors.indusBbgPropertyAddressSite ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                    />
                  </IndusBbgPrefillFieldWrapper>
                  {section3Errors.indusBbgPropertyAddressSite && (
                    <p className="text-[11px] font-medium text-red-700">
                      {section3Errors.indusBbgPropertyAddressSite}
                    </p>
                  )}
                  {!section3Errors.indusBbgPropertyAddressSite && section3Warnings.indusBbgPropertyAddressSite && (
                    <p className="text-[11px] font-medium text-amber-800">
                      {section3Warnings.indusBbgPropertyAddressSite}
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
                            checked={Boolean(fields.indusBbgSitePhoneFrom2D)}
                            disabled={isReadOnly || Boolean(fields.indusBbgSitePhoneNA)}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              const nextPhone = checked
                                ? fields.indusBbgPersonMetPhoneNA
                                  ? ''
                                  : sanitizeIndusBbgPhone(fields.indusBbgPersonMetPhone || '')
                                : fields.indusBbgSitePhone;
                              updateSection3({
                                indusBbgSitePhoneFrom2D: checked,
                                indusBbgSitePhoneEditOn: false,
                                indusBbgSitePhone: nextPhone,
                              });
                            }}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Include Customer Phone from 2.D</span>
                        </label>
                      </div>
                      <div className="flex flex-wrap items-center gap-3">
                        {!fields.indusBbgSitePhoneNA && Boolean(fields.indusBbgSitePhoneFrom2D) && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgSitePhoneEditOn)}
                            onToggle={(next) => updateSection3({ indusBbgSitePhoneEditOn: next })}
                            showReset={
                              String(fields.indusBbgSitePhone || '') !==
                              (fields.indusBbgPersonMetPhoneNA
                                ? ''
                                : sanitizeIndusBbgPhone(fields.indusBbgPersonMetPhone || ''))
                            }
                            onReset={() =>
                              updateSection3({
                                indusBbgSitePhoneEditOn: false,
                                indusBbgSitePhone: fields.indusBbgPersonMetPhoneNA
                                  ? ''
                                  : sanitizeIndusBbgPhone(fields.indusBbgPersonMetPhone || ''),
                              })
                            }
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for 3.A Customer Phone"
                          />
                        )}
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgSitePhoneNA)}
                            disabled={isReadOnly}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateSection3({
                                indusBbgSitePhoneNA: checked,
                                indusBbgSitePhoneEditOn: checked ? false : fields.indusBbgSitePhoneEditOn,
                                indusBbgSitePhone: checked ? '' : fields.indusBbgSitePhone,
                              });
                            }}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>

                    <div className="max-w-xs">
                      <IndusBbgPrefillFieldWrapper
                        id="indus-bbg-3a-phone"
                        locked={
                          !fields.indusBbgSitePhoneNA &&
                          Boolean(fields.indusBbgSitePhoneFrom2D) &&
                          (!fields.indusBbgSitePhoneEditOn || isReadOnly)
                        }
                        editOn={
                          !fields.indusBbgSitePhoneNA &&
                          Boolean(fields.indusBbgSitePhoneFrom2D) &&
                          Boolean(fields.indusBbgSitePhoneEditOn)
                        }
                        tooltip={
                          !fields.indusBbgSitePhoneNA && fields.indusBbgSitePhoneFrom2D
                            ? 'Prefill from section 2.D, "Name of the person met (With phone no)"'
                            : ''
                        }
                        showLockIcon={!fields.indusBbgSitePhoneNA && Boolean(fields.indusBbgSitePhoneFrom2D)}
                      >
                        <input
                          id="indus-bbg-3a-phone"
                          type="tel"
                          inputMode="numeric"
                          maxLength={10}
                          value={fields.indusBbgSitePhoneNA ? 'N.A.' : fields.indusBbgSitePhone || ''}
                          disabled={isReadOnly || Boolean(fields.indusBbgSitePhoneNA)}
                          readOnly={
                            !fields.indusBbgSitePhoneNA &&
                            Boolean(fields.indusBbgSitePhoneFrom2D) &&
                            !fields.indusBbgSitePhoneEditOn
                          }
                          title={fields.indusBbgSitePhoneNA ? 'Marked as N.A.' : undefined}
                          placeholder="10-digit customer phone (optional)"
                          onChange={(e) =>
                            updateSection3({ indusBbgSitePhone: sanitizeIndusBbgPhone(e.target.value) })
                          }
                          className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            !fields.indusBbgSitePhoneNA && fields.indusBbgSitePhoneFrom2D ? 'pr-9' : ''
                          } ${
                            fields.indusBbgSitePhoneNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : Boolean(fields.indusBbgSitePhoneFrom2D) && !fields.indusBbgSitePhoneEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : Boolean(fields.indusBbgSitePhoneFrom2D) && Boolean(fields.indusBbgSitePhoneEditOn)
                                  ? 'bg-white border-[#16A34A] text-[#111827]'
                                  : 'bg-white border-[#D1D5DB] text-[#111827]'
                          } ${section3Errors.indusBbgSitePhone ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                      </IndusBbgPrefillFieldWrapper>
                    </div>
                    {fields.indusBbgSitePhoneNA && (
                      <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                    )}
                    {section3Errors.indusBbgSitePhone && (
                      <p className="text-[11px] font-medium text-red-700">
                        {section3Errors.indusBbgSitePhone}
                      </p>
                    )}
                    {!section3Errors.indusBbgSitePhone && section3Warnings.indusBbgSitePhone && (
                      <p className="text-[11px] font-medium text-amber-800">
                        {section3Warnings.indusBbgSitePhone}
                      </p>
                    )}
                    <p className="text-[11px] text-[#374151]">
                      Export value (3.A):{' '}
                      <strong className="text-[#111827]">
                        {fields.indusBbgPropertyAddressSite || '—'}
                      </strong>
                    </p>
                  </div>
                </div>

                {/* R016 - 3.B Address as per Legal document */}
                <div className="space-y-2 pt-2 border-t border-[#22C55E]/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="indus-bbg-3b"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">B</span>
                      Address as per Legal document (Sur.no/ Kh. no / Plot no)
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      {!fields.indusBbgPropertyAddressLegalNA && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgLegalAddrSameAsSite)}
                            disabled={isReadOnly}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateSection3({
                                indusBbgLegalAddrSameAsSite: checked,
                                indusBbgPropertyAddressLegalEditOn: false,
                                indusBbgPropertyAddressLegal: checked
                                  ? stripTrailingMobSuffix(fields.indusBbgPropertyAddressSiteBase || '')
                                  : fields.indusBbgPropertyAddressLegal,
                              });
                            }}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Same as Site Address (3.A)</span>
                        </label>
                      )}
                      {!fields.indusBbgPropertyAddressLegalNA && Boolean(fields.indusBbgLegalAddrSameAsSite) && (
                        <IndusBbgEditSwitch
                          checked={Boolean(fields.indusBbgPropertyAddressLegalEditOn)}
                          onToggle={(next) =>
                            updateSection3({ indusBbgPropertyAddressLegalEditOn: next })
                          }
                          showReset={
                            String(fields.indusBbgPropertyAddressLegal || '') !==
                            stripTrailingMobSuffix(fields.indusBbgPropertyAddressSiteBase || '')
                          }
                          onReset={() =>
                            updateSection3({ indusBbgPropertyAddressLegalEditOn: false })
                          }
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for Legal document address"
                        />
                      )}
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgPropertyAddressLegalNA)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateSection3({
                              indusBbgPropertyAddressLegalNA: checked,
                              indusBbgPropertyAddressLegalEditOn: checked
                                ? false
                                : fields.indusBbgPropertyAddressLegalEditOn,
                              indusBbgPropertyAddressLegal: checked ? 'N.A.' : '',
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                  </div>
                  <IndusBbgPrefillFieldWrapper
                    id="indus-bbg-3b"
                    locked={
                      !fields.indusBbgPropertyAddressLegalNA &&
                      Boolean(fields.indusBbgLegalAddrSameAsSite) &&
                      (!fields.indusBbgPropertyAddressLegalEditOn || isReadOnly)
                    }
                    editOn={
                      !fields.indusBbgPropertyAddressLegalNA &&
                      Boolean(fields.indusBbgLegalAddrSameAsSite) &&
                      Boolean(fields.indusBbgPropertyAddressLegalEditOn)
                    }
                    tooltip={
                      !fields.indusBbgPropertyAddressLegalNA && fields.indusBbgLegalAddrSameAsSite
                        ? 'Prefill from section 3.A, "Address of Property (at site) i.e. Postal address with Pin-code & Phone no of customer"'
                        : ''
                    }
                    showLockIcon={
                      !fields.indusBbgPropertyAddressLegalNA && Boolean(fields.indusBbgLegalAddrSameAsSite)
                    }
                  >
                    <IndusBbgAutoTextarea
                      id="indus-bbg-3b"
                      ariaLabel="Address as per Legal document"
                      minRows={3}
                      value={
                        fields.indusBbgPropertyAddressLegalNA
                          ? 'N.A.'
                          : fields.indusBbgPropertyAddressLegal || ''
                      }
                      disabled={isReadOnly || Boolean(fields.indusBbgPropertyAddressLegalNA)}
                      readOnly={
                        !fields.indusBbgPropertyAddressLegalNA &&
                        Boolean(fields.indusBbgLegalAddrSameAsSite) &&
                        !fields.indusBbgPropertyAddressLegalEditOn
                      }
                      placeholder="Enter address as per legal document (Sur.no / Kh. no / Plot no)"
                      onChange={(val) => updateSection3({ indusBbgPropertyAddressLegal: val })}
                      className={`${
                        !fields.indusBbgPropertyAddressLegalNA && fields.indusBbgLegalAddrSameAsSite
                          ? 'pr-9'
                          : ''
                      } ${
                        fields.indusBbgPropertyAddressLegalNA
                          ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                          : Boolean(fields.indusBbgLegalAddrSameAsSite) &&
                              !fields.indusBbgPropertyAddressLegalEditOn
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : Boolean(fields.indusBbgLegalAddrSameAsSite) &&
                                Boolean(fields.indusBbgPropertyAddressLegalEditOn)
                              ? 'bg-white border-[#16A34A] text-[#111827]'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                      } ${section3Errors.indusBbgPropertyAddressLegal ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                    />
                  </IndusBbgPrefillFieldWrapper>
                  {fields.indusBbgPropertyAddressLegalNA && (
                    <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                  )}
                  {section3Errors.indusBbgPropertyAddressLegal && (
                    <p className="text-[11px] font-medium text-red-700">
                      {section3Errors.indusBbgPropertyAddressLegal}
                    </p>
                  )}
                </div>

                {/* R017 - 3.C Nearby landmark (Manual, Fixed-Size, optional N.A.) */}
                <div className="space-y-1.5 pt-2 border-t border-[#22C55E]/30">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="indus-bbg-3c"
                      className="text-xs sm:text-sm font-semibold text-[#111827]"
                    >
                      <span className="inline-block w-5 font-bold">C</span>
                      Nearby landmark
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusBbgNearbyLandmarkNA)}
                        disabled={isReadOnly}
                        onChange={(e) => {
                          const checked = e.target.checked;
                          updateField('indusBbgNearbyLandmarkNA', checked);
                          updateField('indusBbgNearbyLandmark', checked ? 'N.A.' : '');
                        }}
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <input
                    id="indus-bbg-3c"
                    type="text"
                    value={fields.indusBbgNearbyLandmarkNA ? 'N.A.' : fields.indusBbgNearbyLandmark || ''}
                    disabled={isReadOnly || Boolean(fields.indusBbgNearbyLandmarkNA)}
                    title={fields.indusBbgNearbyLandmarkNA ? 'Marked as N.A.' : undefined}
                    placeholder="Enter nearby landmark"
                    onChange={(e) => updateField('indusBbgNearbyLandmark', e.target.value)}
                    className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                      fields.indusBbgNearbyLandmarkNA
                        ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                        : 'bg-white border-[#D1D5DB] text-[#111827]'
                    } ${section3Errors.indusBbgNearbyLandmark ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                  />
                  {fields.indusBbgNearbyLandmarkNA && (
                    <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                  )}
                  {section3Errors.indusBbgNearbyLandmark && (
                    <p className="text-[11px] font-medium text-red-700">
                      {section3Errors.indusBbgNearbyLandmark}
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
                        checked={Boolean(fields.indusBbgSingleApprovalRef)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection4({
                            indusBbgSingleApprovalRef: e.target.checked,
                            indusBbgBuildingDateNumberEditOn: false,
                            indusBbgConstDateNumberEditOn: false,
                          })
                        }
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                      />
                      <span>Use single Approval Date &amp; Number across all provided rows</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusBbgSeparateApprovalInputs)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection4({
                            indusBbgSeparateApprovalInputs: e.target.checked,
                            indusBbgLayoutDateNumberEditOn: false,
                            indusBbgBuildingDateNumberEditOn: false,
                            indusBbgConstDateNumberEditOn: false,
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
                            ynKey: 'indusBbgLayoutPlanProvided',
                            authKey: 'indusBbgLayoutAuthority',
                            authNAKey: 'indusBbgLayoutAuthorityNA',
                            authEditKey: 'indusBbgLayoutAuthorityEditOn',
                            authCMKey: 'indusBbgLayoutAuthorityCustomMode',
                            authCTKey: 'indusBbgLayoutAuthorityCustomText',
                            dateKey: 'indusBbgLayoutDateNumber',
                            dateNAKey: 'indusBbgLayoutDateNumberNA',
                            dateEditKey: 'indusBbgLayoutDateNumberEditOn',
                            refNoKey: 'indusBbgLayoutRefNo',
                            hDateKey: 'indusBbgLayoutApprovalDate',
                          },
                          {
                            letter: 'B',
                            label: 'Building Plan Provided',
                            ynKey: 'indusBbgBuildingPlanProvided',
                            authKey: 'indusBbgBuildingAuthority',
                            authNAKey: 'indusBbgBuildingAuthorityNA',
                            authEditKey: 'indusBbgBuildingAuthorityEditOn',
                            authCMKey: 'indusBbgBuildingAuthorityCustomMode',
                            authCTKey: 'indusBbgBuildingAuthorityCustomText',
                            dateKey: 'indusBbgBuildingDateNumber',
                            dateNAKey: 'indusBbgBuildingDateNumberNA',
                            dateEditKey: 'indusBbgBuildingDateNumberEditOn',
                            refNoKey: 'indusBbgBuildingRefNo',
                            hDateKey: 'indusBbgBuildingApprovalDate',
                          },
                          {
                            letter: 'C',
                            label: 'Construction permission',
                            ynKey: 'indusBbgConstPermissionProvided',
                            authKey: 'indusBbgConstAuthority',
                            authNAKey: 'indusBbgConstAuthorityNA',
                            authEditKey: 'indusBbgConstAuthorityEditOn',
                            authCMKey: 'indusBbgConstAuthorityCustomMode',
                            authCTKey: 'indusBbgConstAuthorityCustomText',
                            dateKey: 'indusBbgConstDateNumber',
                            dateNAKey: 'indusBbgConstDateNumberNA',
                            dateEditKey: 'indusBbgConstDateNumberEditOn',
                            refNoKey: 'indusBbgConstRefNo',
                            hDateKey: 'indusBbgConstApprovalDate',
                          },
                        ] as const
                      ).map((r) => {
                        const yn = fields[r.ynKey] as '' | 'Yes' | 'No';
                        const isRowNo = yn === 'No';
                        const isA = r.letter === 'A';
                        const canInheritFromA = !isA && fields.indusBbgLayoutPlanProvided === 'Yes';

                        const authNA = Boolean(fields[r.authNAKey]);
                        const dateNA = Boolean(fields[r.dateNAKey]);
                        const authEditOn = Boolean(fields[r.authEditKey]);
                        const dateEditOn = Boolean(fields[r.dateEditKey]);

                        const inheritsAuth =
                          canInheritFromA && !fields.indusBbgLayoutAuthorityNA && yn === 'Yes';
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
                          Boolean(fields.indusBbgSingleApprovalRef) &&
                          canInheritFromA &&
                          !fields.indusBbgLayoutDateNumberNA &&
                          yn === 'Yes';
                        const usesHelperDate =
                          Boolean(fields.indusBbgSeparateApprovalInputs) &&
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
                                    name={`indus-bbg-4-${r.letter}`}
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
                                            ? INDUS_BBG_AUTHORITY_DEFAULT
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
                                    name={`indus-bbg-4-${r.letter}`}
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
                                  <IndusBbgEditSwitch
                                    checked={authEditOn}
                                    onToggle={(next) => updateSection4({ [r.authEditKey]: next })}
                                    showReset={
                                      isA
                                        ? fields[r.authKey] !== INDUS_BBG_AUTHORITY_DEFAULT ||
                                          Boolean(fields[r.authCMKey])
                                        : fields[r.authKey] !== fields.indusBbgLayoutAuthority
                                    }
                                    onReset={() =>
                                      updateSection4({
                                        [r.authEditKey]: false,
                                        [r.authCMKey]: false,
                                        [r.authKey]: isA
                                          ? INDUS_BBG_AUTHORITY_DEFAULT
                                          : fields.indusBbgLayoutAuthority,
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
                                <IndusBbgDropdownWithCustom
                                  id={`indus-bbg-4${r.letter}-auth`}
                                  ariaLabel={`4.${r.letter} Approving Authority`}
                                  value={fields[r.authKey] || ''}
                                  customMode={Boolean(fields[r.authCMKey])}
                                  customText={fields[r.authCTKey] || ''}
                                  options={INDUS_BBG_AUTHORITY_OPTIONS}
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
                                  <IndusBbgEditSwitch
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
                                      max={toIndusBbgISODate(fields.indusBbgDateOfReport) || undefined}
                                      value={toIndusBbgISODate(fields[r.hDateKey])}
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

                              <IndusBbgPrefillFieldWrapper
                                id={`indus-bbg-4${r.letter}-date`}
                                locked={!dateNA && (dateLocked || isReadOnly)}
                                editOn={!dateNA && dateEditOn && (inheritsSingleDate || usesHelperDate)}
                                tooltip={dateTooltip}
                                showLockIcon={!dateNA && (inheritsSingleDate || usesHelperDate)}
                              >
                                <IndusBbgAutoTextarea
                                  id={`indus-bbg-4${r.letter}-date`}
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
                              </IndusBbgPrefillFieldWrapper>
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
                      <label htmlFor="indus-bbg-4d" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">D</span>
                        Type of approved usage as per plan
                      </label>
                      <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgApprovedUsageNA)}
                          disabled={isReadOnly}
                          onChange={(e) => {
                            const checked = e.target.checked;
                            updateSection4({
                              indusBbgApprovedUsageNA: checked,
                              indusBbgApprovedUsageCustomMode: checked
                                ? false
                                : fields.indusBbgApprovedUsageCustomMode,
                              indusBbgApprovedUsage: checked ? 'N.A.' : '',
                            });
                          }}
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                    <div className="w-full">
                      {fields.indusBbgApprovedUsageNA ? (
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
                        <IndusBbgDropdownWithCustom
                          id="indus-bbg-4d"
                          ariaLabel="Type of approved usage as per plan"
                          value={fields.indusBbgApprovedUsage || ''}
                          customMode={Boolean(fields.indusBbgApprovedUsageCustomMode)}
                          customText={fields.indusBbgApprovedUsageCustomText || ''}
                          options={INDUS_BBG_USAGE_OPTIONS}
                          disabled={isReadOnly}
                          placeholder="-- Select Usage --"
                          hasError={Boolean(section4Errors.indusBbgApprovedUsage)}
                          errorText={section4Errors.indusBbgApprovedUsage}
                          onSelectPreset={(preset) =>
                            updateSection4({
                              indusBbgApprovedUsage: preset,
                              indusBbgApprovedUsageCustomMode: false,
                            })
                          }
                          onSelectCustom={() =>
                            updateSection4({
                              indusBbgApprovedUsageCustomMode: true,
                              indusBbgApprovedUsage: fields.indusBbgApprovedUsageCustomText || '',
                            })
                          }
                          onCustomTextChange={(txt) =>
                            updateSection4({
                              indusBbgApprovedUsageCustomMode: true,
                              indusBbgApprovedUsageCustomText: txt,
                              indusBbgApprovedUsage: txt,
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
                        <label htmlFor="indus-bbg-4e" className="text-xs sm:text-sm font-semibold text-[#111827]">
                          <span className="inline-block w-5 font-bold">E</span>
                          Type of Usage at site
                        </label>
                        <div className="flex items-center gap-2">
                          {!fields.indusBbgUsageAtSiteNA && Boolean(fields.indusBbgUsageSameAsApproved) && (
                            <IndusBbgEditSwitch
                              checked={Boolean(fields.indusBbgUsageAtSiteEditOn)}
                              onToggle={(next) =>
                                updateSection4({ indusBbgUsageAtSiteEditOn: next })
                              }
                              showReset={
                                String(fields.indusBbgUsageAtSite || '') !==
                                String(fields.indusBbgApprovedUsage || '')
                              }
                              onReset={() =>
                                updateSection4({
                                  indusBbgUsageAtSiteEditOn: false,
                                  indusBbgUsageAtSiteCustomMode: false,
                                })
                              }
                              disabled={isReadOnly}
                              ariaLabel="Toggle edit for Type of Usage at site"
                            />
                          )}
                          <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={Boolean(fields.indusBbgUsageAtSiteNA)}
                              disabled={isReadOnly}
                              onChange={(e) => {
                                const checked = e.target.checked;
                                updateSection4({
                                  indusBbgUsageAtSiteNA: checked,
                                  indusBbgUsageAtSiteEditOn: checked
                                    ? false
                                    : fields.indusBbgUsageAtSiteEditOn,
                                  indusBbgUsageAtSiteCustomMode: checked
                                    ? false
                                    : fields.indusBbgUsageAtSiteCustomMode,
                                  indusBbgUsageAtSite: checked ? 'N.A.' : '',
                                });
                              }}
                              className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                            />
                            <span>N.A.</span>
                          </label>
                        </div>
                      </div>
                      {!fields.indusBbgUsageAtSiteNA && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none pl-5">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgUsageSameAsApproved)}
                            disabled={isReadOnly || Boolean(fields.indusBbgApprovedUsageNA)}
                            onChange={(e) =>
                              updateSection4({
                                indusBbgUsageSameAsApproved: e.target.checked,
                                indusBbgUsageAtSiteEditOn: false,
                                indusBbgUsageAtSiteCustomMode: false,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Same as approved usage (4.D)</span>
                        </label>
                      )}
                    </div>
                    <div className="w-full space-y-1">
                      {fields.indusBbgUsageAtSiteNA ? (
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
                        <IndusBbgDropdownWithCustom
                          id="indus-bbg-4e"
                          ariaLabel="Type of Usage at site"
                          value={fields.indusBbgUsageAtSite || ''}
                          customMode={Boolean(fields.indusBbgUsageAtSiteCustomMode)}
                          customText={fields.indusBbgUsageAtSiteCustomText || ''}
                          options={INDUS_BBG_USAGE_OPTIONS}
                          locked={
                            Boolean(fields.indusBbgUsageSameAsApproved) &&
                            (!fields.indusBbgUsageAtSiteEditOn || isReadOnly)
                          }
                          editOn={
                            Boolean(fields.indusBbgUsageSameAsApproved) &&
                            Boolean(fields.indusBbgUsageAtSiteEditOn)
                          }
                          tooltip={
                            fields.indusBbgUsageSameAsApproved
                              ? 'Prefill from section 4.D, "Type of approved usage as per plan"'
                              : ''
                          }
                          showLockIcon={Boolean(fields.indusBbgUsageSameAsApproved)}
                          disabled={isReadOnly}
                          placeholder="-- Select Usage --"
                          hasError={Boolean(section4Errors.indusBbgUsageAtSite)}
                          errorText={section4Errors.indusBbgUsageAtSite}
                          onSelectPreset={(preset) =>
                            updateSection4({
                              indusBbgUsageAtSite: preset,
                              indusBbgUsageAtSiteCustomMode: false,
                            })
                          }
                          onSelectCustom={() =>
                            updateSection4({
                              indusBbgUsageAtSiteCustomMode: true,
                              indusBbgUsageAtSite: fields.indusBbgUsageAtSiteCustomText || '',
                            })
                          }
                          onCustomTextChange={(txt) =>
                            updateSection4({
                              indusBbgUsageAtSiteCustomMode: true,
                              indusBbgUsageAtSiteCustomText: txt,
                              indusBbgUsageAtSite: txt,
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
                      <label htmlFor="indus-bbg-4f" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">F</span>
                        List of property document produced for perusal
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgDocListPerusalNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgDocListPerusalEditOn)}
                            onToggle={(next) =>
                              updateSection4({ indusBbgDocListPerusalEditOn: next })
                            }
                            showReset={Boolean(fields.indusBbgDocListPerusalEditOn)}
                            onReset={() => updateSection4({ indusBbgDocListPerusalEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for list of property documents"
                          />
                        )}
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgDocListPerusalNA)}
                            disabled={isReadOnly}
                            onChange={(e) => {
                              const checked = e.target.checked;
                              updateSection4({
                                indusBbgDocListPerusalNA: checked,
                                indusBbgDocListPerusalEditOn: checked
                                  ? false
                                  : fields.indusBbgDocListPerusalEditOn,
                                indusBbgDocListPerusal: checked ? 'N.A.' : '',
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
                        {INDUS_BBG_PERUSAL_DOCS_OPTIONS.map((doc) => {
                          const selectedDocs: string[] = Array.isArray(fields.indusBbgSelectedPerusalDocs)
                            ? fields.indusBbgSelectedPerusalDocs
                            : [];
                          const isChecked = selectedDocs.includes(doc);
                          return (
                            <label
                              key={doc}
                              className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full border text-[11px] font-semibold transition-colors select-none ${
                                fields.indusBbgDocListPerusalNA || isReadOnly
                                  ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                  : isChecked
                                    ? 'bg-[#7E22CE] border-[#6B21A8] text-white cursor-pointer'
                                    : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-purple-50 cursor-pointer'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                disabled={isReadOnly || Boolean(fields.indusBbgDocListPerusalNA)}
                                onChange={(e) => {
                                  const nextDocs = e.target.checked
                                    ? [...selectedDocs, doc]
                                    : selectedDocs.filter((x) => x !== doc);
                                  updateSection4({ indusBbgSelectedPerusalDocs: nextDocs });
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
                            fields.indusBbgDocListPerusalNA || isReadOnly
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : fields.indusBbgDocOtherChecked
                                ? 'bg-[#7E22CE] border-[#6B21A8] text-white cursor-pointer'
                                : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-purple-50 cursor-pointer'
                          }`}
                        >
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgDocOtherChecked)}
                            disabled={isReadOnly || Boolean(fields.indusBbgDocListPerusalNA)}
                            onChange={(e) =>
                              updateSection4({
                                indusBbgDocOtherChecked: e.target.checked,
                                indusBbgDocOtherText: e.target.checked ? fields.indusBbgDocOtherText : '',
                              })
                            }
                            className="sr-only"
                          />
                          <span>Other</span>
                        </label>
                      </div>

                      {!fields.indusBbgDocListPerusalNA && Boolean(fields.indusBbgDocOtherChecked) && (
                        <div>
                          <input
                            type="text"
                            disabled={isReadOnly}
                            placeholder="Enter other document name"
                            value={fields.indusBbgDocOtherText || ''}
                            onChange={(e) =>
                              updateSection4({ indusBbgDocOtherText: e.target.value })
                            }
                            className={`w-full h-[38px] rounded-md border bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              section4Errors.indusBbgDocOtherText
                                ? 'border-red-500 ring-1 ring-red-400'
                                : 'border-[#D1D5DB]'
                            }`.trim()}
                          />
                          {section4Errors.indusBbgDocOtherText && (
                            <p className="mt-1 text-[11px] font-medium text-red-700">
                              {section4Errors.indusBbgDocOtherText}
                            </p>
                          )}
                        </div>
                      )}

                      <IndusBbgPrefillFieldWrapper
                        id="indus-bbg-4f"
                        locked={
                          !fields.indusBbgDocListPerusalNA &&
                          (!fields.indusBbgDocListPerusalEditOn || isReadOnly)
                        }
                        editOn={
                          !fields.indusBbgDocListPerusalNA &&
                          Boolean(fields.indusBbgDocListPerusalEditOn)
                        }
                        tooltip={
                          fields.indusBbgDocListPerusalNA
                            ? ''
                            : 'Auto calculating from join(selected checkboxes in section 4.F, ", " and " & ")'
                        }
                        showLockIcon={!fields.indusBbgDocListPerusalNA}
                      >
                        <IndusBbgAutoTextarea
                          id="indus-bbg-4f"
                          ariaLabel="List of property document produced for perusal"
                          minRows={2}
                          value={
                            fields.indusBbgDocListPerusalNA
                              ? 'N.A.'
                              : fields.indusBbgDocListPerusal || ''
                          }
                          disabled={isReadOnly || Boolean(fields.indusBbgDocListPerusalNA)}
                          readOnly={
                            !fields.indusBbgDocListPerusalNA &&
                            !fields.indusBbgDocListPerusalEditOn
                          }
                          placeholder="Selected documents will auto-compose here"
                          onChange={(val) => updateSection4({ indusBbgDocListPerusal: val })}
                          className={`${!fields.indusBbgDocListPerusalNA ? 'pr-9' : ''} ${
                            fields.indusBbgDocListPerusalNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusBbgDocListPerusalEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          } ${section4Errors.indusBbgDocListPerusal ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                        />
                      </IndusBbgPrefillFieldWrapper>
                      {fields.indusBbgDocListPerusalNA && (
                        <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                      )}
                      {section4Errors.indusBbgDocListPerusal && (
                        <p className="text-[11px] font-medium text-red-700">
                          {section4Errors.indusBbgDocListPerusal}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* Section 5: Physical Details (Containers C07–C11) */}
          <Section id="section-5" title="Physical Details" number={5}>
            <div className="space-y-5">
              {/* Container C07: A. Boundaries on Site — Light Orange (#FED7AA / #F97316) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                style={{ backgroundColor: '#FED7AA', border: '1px solid #F97316', borderLeftWidth: '4px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F97316]/40 pb-2">
                  <span className="text-sm font-bold text-[#111827] uppercase tracking-wider">
                    5.A Boundaries on Site
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(fields.indusBbgCopyAllBoundaries)}
                      disabled={isReadOnly}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const patch: Record<string, any> = { indusBbgCopyAllBoundaries: checked };
                        for (const dir of INDUS_BBG_DIRECTIONS) {
                          patch[`indusBbgBoundary${dir}SameAsDoc`] = checked;
                          if (checked) patch[`indusBbgBoundary${dir}SiteEditOn`] = false;
                        }
                        updateSection5(patch);
                      }}
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                    />
                    <span>Copy all &quot;As per documents&quot; to &quot;Actual at site&quot;</span>
                  </label>
                </div>

                <div className="overflow-x-auto rounded-md border border-[#F97316]/60 bg-white/80">
                  <table className="w-full text-left border-collapse min-w-[640px] text-xs">
                    <thead>
                      <tr className="bg-[#FFEDD5] border-b border-[#F97316]/60 text-[11px] font-bold uppercase tracking-wider text-[#111827]">
                        <th className="p-2.5 border-r border-[#F97316]/40 w-[14%]">Directions</th>
                        <th className="p-2.5 border-r border-[#F97316]/40 w-[43%]">As per documents</th>
                        <th className="p-2.5 w-[43%]">Actual at site</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#F97316]/40">
                      {INDUS_BBG_DIRECTIONS.map((dir) => {
                        const docKey = `indusBbgBoundary${dir}Doc`;
                        const docNAKey = `indusBbgBoundary${dir}DocNA`;
                        const siteKey = `indusBbgBoundary${dir}Site`;
                        const sameKey = `indusBbgBoundary${dir}SameAsDoc`;
                        const editKey = `indusBbgBoundary${dir}SiteEditOn`;

                        const docNA = Boolean(fields[docNAKey]);
                        const sameDoc = Boolean(fields[sameKey]);
                        const editOn = Boolean(fields[editKey]);
                        const siteLocked = !docNA && sameDoc && (!editOn || isReadOnly);

                        return (
                          <tr key={dir} className="align-top">
                            <td className="p-2.5 border-r border-[#F97316]/40 font-bold text-[#111827]">
                              {dir}
                            </td>
                            <td className="p-2.5 border-r border-[#F97316]/40 space-y-1">
                              <div className="flex justify-end">
                                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={docNA}
                                    disabled={isReadOnly}
                                    onChange={(e) =>
                                      updateSection5({
                                        [docNAKey]: e.target.checked,
                                        [docKey]: e.target.checked ? 'N.A.' : '',
                                        [sameKey]: e.target.checked ? false : fields[sameKey],
                                      })
                                    }
                                    className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                                  />
                                  <span>N.A.</span>
                                </label>
                              </div>
                              <input
                                type="text"
                                value={docNA ? 'N.A.' : fields[docKey] || ''}
                                disabled={isReadOnly || docNA}
                                title={docNA ? 'Marked as N.A.' : undefined}
                                placeholder={`${dir} boundary as per documents`}
                                onChange={(e) => updateSection5({ [docKey]: e.target.value })}
                                className={`w-full h-[36px] rounded-md border px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                                  docNA
                                    ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                    : 'bg-white border-[#D1D5DB] text-[#111827]'
                                }`}
                              />
                              {docNA && <p className="text-[10px] text-[#374151]">Marked as N.A.</p>}
                            </td>
                            <td className="p-2.5 space-y-1">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                                  <input
                                    type="checkbox"
                                    checked={sameDoc}
                                    disabled={isReadOnly || docNA}
                                    onChange={(e) =>
                                      updateSection5({
                                        [sameKey]: e.target.checked,
                                        [editKey]: false,
                                      })
                                    }
                                    className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                                  />
                                  <span>Same as doc</span>
                                </label>
                                {sameDoc && !docNA && (
                                  <IndusBbgEditSwitch
                                    checked={editOn}
                                    onToggle={(next) => updateSection5({ [editKey]: next })}
                                    showReset={String(fields[siteKey] || '').trim() !== String(fields[docKey] || '').trim()}
                                    onReset={() => updateSection5({ [editKey]: false })}
                                    disabled={isReadOnly}
                                    ariaLabel={`Toggle edit for ${dir} actual boundary`}
                                  />
                                )}
                              </div>
                              <IndusBbgPrefillFieldWrapper
                                id={`indus-bbg-5a-site-${dir}`}
                                locked={siteLocked}
                                editOn={sameDoc && editOn && !docNA}
                                tooltip={sameDoc && !docNA ? `Prefill from section 5.A, "${dir} - As per documents"` : ''}
                                showLockIcon={sameDoc && !docNA}
                              >
                                <input
                                  id={`indus-bbg-5a-site-${dir}`}
                                  type="text"
                                  value={fields[siteKey] || ''}
                                  readOnly={siteLocked}
                                  disabled={isReadOnly}
                                  placeholder={`${dir} boundary at site`}
                                  onChange={(e) => updateSection5({ [siteKey]: e.target.value })}
                                  className={`w-full h-[36px] rounded-md border px-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                                    sameDoc && !docNA ? 'pr-9' : ''
                                  } ${
                                    siteLocked
                                      ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                      : sameDoc && editOn
                                        ? 'bg-white border-[#16A34A] text-[#111827]'
                                        : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  }`}
                                />
                              </IndusBbgPrefillFieldWrapper>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Container C08: B. Boundaries Matching — Light Teal (#99F6E4 / #14B8A6) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                style={{ backgroundColor: '#99F6E4', border: '1px solid #14B8A6', borderLeftWidth: '4px' }}
              >
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,35%)_minmax(0,65%)] gap-4 items-start">
                  {/* Boundaries Matching Radio */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">B</span>
                        Boundaries Matching
                      </span>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgBoundariesMatchingNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgBoundariesMatchingEditOn)}
                            onToggle={(next) => updateSection5({ indusBbgBoundariesMatchingEditOn: next })}
                            showReset={Boolean(fields.indusBbgBoundariesMatchingEditOn)}
                            onReset={() => updateSection5({ indusBbgBoundariesMatchingEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Boundaries Matching"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgBoundariesMatchingNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusBbgBoundariesMatchingNA: e.target.checked,
                                indusBbgBoundariesMatchingEditOn: e.target.checked ? false : fields.indusBbgBoundariesMatchingEditOn,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>

                    {fields.indusBbgBoundariesMatchingNA ? (
                      <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                        Marked as N.A.
                      </div>
                    ) : (
                      <IndusBbgPrefillFieldWrapper
                        id="indus-bbg-5b-match"
                        locked={!fields.indusBbgBoundariesMatchingEditOn || isReadOnly}
                        editOn={Boolean(fields.indusBbgBoundariesMatchingEditOn)}
                        tooltip='Auto calculating from allMatch(5.A East..South "As per documents" == "Actual at site", ignoreCase) ? "Yes" : "No"'
                        showLockIcon={true}
                        isSelect={true}
                      >
                        <div
                          className={`flex items-center gap-4 rounded-md border px-3 py-2 pr-9 ${
                            !fields.indusBbgBoundariesMatchingEditOn || isReadOnly
                              ? 'bg-[#F9FAFB] border-[#D1D5DB]'
                              : 'bg-white border-[#16A34A]'
                          }`}
                        >
                          {(['Yes', 'No'] as const).map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111827] cursor-pointer">
                              <input
                                type="radio"
                                name="indus-bbg-5b-match"
                                value={opt}
                                checked={fields.indusBbgBoundariesMatching === opt}
                                disabled={isReadOnly}
                                onChange={() => updateSection5({ indusBbgBoundariesMatching: opt })}
                                className="w-3.5 h-3.5 text-[#16A34A]"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      </IndusBbgPrefillFieldWrapper>
                    )}
                    {section5Errors.indusBbgBoundariesMatching && (
                      <p className="text-[11px] font-medium text-red-700">{section5Errors.indusBbgBoundariesMatching}</p>
                    )}
                    {(section5Warnings.boundaryPartial || boundaryMatchMeta.hasPartialWarning) && (
                      <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-amber-100 border border-amber-400 text-amber-900 text-[11px] font-semibold">
                        <span>⚠</span>
                        <span>Partial wording difference — review before confirming</span>
                      </div>
                    )}
                  </div>

                  {/* Remarks Auto-Grow Textarea */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-5b-remarks" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Remarks
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgBoundariesRemarksNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgBoundariesRemarksEditOn)}
                            onToggle={(next) => updateSection5({ indusBbgBoundariesRemarksEditOn: next })}
                            showReset={Boolean(fields.indusBbgBoundariesRemarksEditOn)}
                            onReset={() => updateSection5({ indusBbgBoundariesRemarksEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Boundaries Remarks"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgBoundariesRemarksNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusBbgBoundariesRemarksNA: e.target.checked,
                                indusBbgBoundariesRemarksEditOn: e.target.checked ? false : fields.indusBbgBoundariesRemarksEditOn,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-5b-remarks"
                      locked={!fields.indusBbgBoundariesRemarksNA && (!fields.indusBbgBoundariesRemarksEditOn || isReadOnly)}
                      editOn={!fields.indusBbgBoundariesRemarksNA && Boolean(fields.indusBbgBoundariesRemarksEditOn)}
                      tooltip={
                        fields.indusBbgBoundariesRemarksNA
                          ? ''
                          : 'Auto calculating from (5.B "Boundaries Matching" == "Yes" ? "Boundary matching as per document" : "Boundary mismatch observed — specify side")'
                      }
                      showLockIcon={!fields.indusBbgBoundariesRemarksNA}
                    >
                      <IndusBbgAutoTextarea
                        id="indus-bbg-5b-remarks"
                        ariaLabel="Boundaries Remarks"
                        minRows={2}
                        value={fields.indusBbgBoundariesRemarksNA ? 'N.A.' : fields.indusBbgBoundariesRemarks || ''}
                        disabled={isReadOnly || Boolean(fields.indusBbgBoundariesRemarksNA)}
                        readOnly={!fields.indusBbgBoundariesRemarksNA && !fields.indusBbgBoundariesRemarksEditOn}
                        onChange={(val) => updateSection5({ indusBbgBoundariesRemarks: val })}
                        className={`${!fields.indusBbgBoundariesRemarksNA ? 'pr-9' : ''} ${
                          fields.indusBbgBoundariesRemarksNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusBbgBoundariesRemarksEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        }`}
                      />
                    </IndusBbgPrefillFieldWrapper>
                    {fields.indusBbgBoundariesRemarksNA && (
                      <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
                    )}
                  </div>
                </div>
              </div>

              {/* Container C09: Plot, Locality & Property Info (C–L) — Light Pink (#FBCFE8 / #EC4899) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-4"
                style={{ backgroundColor: '#FBCFE8', border: '1px solid #EC4899', borderLeftWidth: '4px' }}
              >
                {/* 5.C Plot details as per document */}
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label htmlFor="indus-bbg-5c" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">C</span>
                      Plot details as per document
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      {!fields.indusBbgPlotDetailsDocNA && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgPlotDetailsExtract3B)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusBbgPlotDetailsExtract3B: e.target.checked,
                                indusBbgPlotDetailsDocEditOn: false,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Extract Khata/Plot from 3.B</span>
                        </label>
                      )}
                      {!fields.indusBbgPlotDetailsDocNA && Boolean(fields.indusBbgPlotDetailsExtract3B) && (
                        <IndusBbgEditSwitch
                          checked={Boolean(fields.indusBbgPlotDetailsDocEditOn)}
                          onToggle={(next) => updateSection5({ indusBbgPlotDetailsDocEditOn: next })}
                          showReset={Boolean(fields.indusBbgPlotDetailsDocEditOn)}
                          onReset={() => updateSection5({ indusBbgPlotDetailsDocEditOn: false })}
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for Plot details"
                        />
                      )}
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgPlotDetailsDocNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusBbgPlotDetailsDocNA: e.target.checked,
                              indusBbgPlotDetailsDocEditOn: e.target.checked ? false : fields.indusBbgPlotDetailsDocEditOn,
                              indusBbgPlotDetailsDoc: e.target.checked ? 'N.A.' : '',
                            })
                          }
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                  </div>
                  <IndusBbgPrefillFieldWrapper
                    id="indus-bbg-5c"
                    locked={!fields.indusBbgPlotDetailsDocNA && Boolean(fields.indusBbgPlotDetailsExtract3B) && (!fields.indusBbgPlotDetailsDocEditOn || isReadOnly)}
                    editOn={!fields.indusBbgPlotDetailsDocNA && Boolean(fields.indusBbgPlotDetailsExtract3B) && Boolean(fields.indusBbgPlotDetailsDocEditOn)}
                    tooltip={
                      !fields.indusBbgPlotDetailsDocNA && fields.indusBbgPlotDetailsExtract3B
                        ? 'Auto calculating from extractPlotAndKhata(3.B "Address as per Legal document (Sur.no/ Kh. no / Plot no)")'
                        : ''
                    }
                    showLockIcon={!fields.indusBbgPlotDetailsDocNA && Boolean(fields.indusBbgPlotDetailsExtract3B)}
                  >
                    <IndusBbgAutoTextarea
                      id="indus-bbg-5c"
                      ariaLabel="Plot details as per document"
                      minRows={2}
                      value={fields.indusBbgPlotDetailsDocNA ? 'N.A.' : fields.indusBbgPlotDetailsDoc || ''}
                      disabled={isReadOnly || Boolean(fields.indusBbgPlotDetailsDocNA)}
                      readOnly={!fields.indusBbgPlotDetailsDocNA && Boolean(fields.indusBbgPlotDetailsExtract3B) && !fields.indusBbgPlotDetailsDocEditOn}
                      placeholder="Enter plot/khata details as per document"
                      onChange={(val) => updateSection5({ indusBbgPlotDetailsDoc: val })}
                      className={`${!fields.indusBbgPlotDetailsDocNA && fields.indusBbgPlotDetailsExtract3B ? 'pr-9' : ''} ${
                        fields.indusBbgPlotDetailsDocNA
                          ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                          : fields.indusBbgPlotDetailsExtract3B && !fields.indusBbgPlotDetailsDocEditOn
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : fields.indusBbgPlotDetailsExtract3B && fields.indusBbgPlotDetailsDocEditOn
                              ? 'bg-white border-[#16A34A] text-[#111827]'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                      }`}
                    />
                  </IndusBbgPrefillFieldWrapper>
                  {fields.indusBbgPlotDetailsDocNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
                </div>

                {/* 5.D - 5.L 2-Column Form Grid */}
                <div className="space-y-3 pt-2 border-t border-[#EC4899]/30">
                  {/* 5.D */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-center">
                    <span className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">D</span>
                      Flat / Plot demarcated at site
                    </span>
                    <div>
                      <div className="flex flex-wrap gap-4">
                        {(['Yes', 'No'] as const).map((opt) => (
                          <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                            <input
                              type="radio"
                              name="indus-bbg-5d"
                              checked={fields.indusBbgPlotDemarcated === opt}
                              disabled={isReadOnly}
                              onChange={() => updateSection5({ indusBbgPlotDemarcated: opt })}
                              className="w-3.5 h-3.5 text-pink-600"
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                      {section5Errors.indusBbgPlotDemarcated && (
                        <p className="mt-0.5 text-[11px] font-medium text-red-700">{section5Errors.indusBbgPlotDemarcated}</p>
                      )}
                    </div>
                  </div>

                  {/* 5.E Approved Land/Building Use. (Closed Dropdown, Prefill from 4.D) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-bbg-5e" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">E</span>
                        Approved Land/Building Use.
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgApprovedLandUseNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgApprovedLandUseEditOn)}
                            onToggle={(next) => updateSection5({ indusBbgApprovedLandUseEditOn: next })}
                            showReset={Boolean(fields.indusBbgApprovedLandUseEditOn)}
                            onReset={() => updateSection5({ indusBbgApprovedLandUseEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Approved Land/Building Use"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgApprovedLandUseNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusBbgApprovedLandUseNA: e.target.checked,
                                indusBbgApprovedLandUseEditOn: e.target.checked ? false : fields.indusBbgApprovedLandUseEditOn,
                                indusBbgApprovedLandUse: e.target.checked ? 'NA' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <div>
                      <IndusBbgPrefillFieldWrapper
                        id="indus-bbg-5e"
                        locked={!fields.indusBbgApprovedLandUseNA && (!fields.indusBbgApprovedLandUseEditOn || isReadOnly)}
                        editOn={!fields.indusBbgApprovedLandUseNA && Boolean(fields.indusBbgApprovedLandUseEditOn)}
                        tooltip={fields.indusBbgApprovedLandUseNA ? '' : 'Prefill from section 4.D, "Type of approved usage as per plan"'}
                        showLockIcon={!fields.indusBbgApprovedLandUseNA}
                        isSelect={true}
                      >
                        <select
                          id="indus-bbg-5e"
                          value={fields.indusBbgApprovedLandUseNA ? 'NA' : fields.indusBbgApprovedLandUse || ''}
                          disabled={isReadOnly || Boolean(fields.indusBbgApprovedLandUseNA)}
                          aria-disabled={!fields.indusBbgApprovedLandUseNA && !fields.indusBbgApprovedLandUseEditOn ? 'true' : undefined}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateSection5({
                              indusBbgApprovedLandUse: val,
                              indusBbgApprovedLandUseNA: val === 'NA',
                            });
                          }}
                          className={`w-full h-[38px] rounded-md border px-3 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            fields.indusBbgApprovedLandUseNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusBbgApprovedLandUseEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          }`}
                        >
                          <option value="">-- Select --</option>
                          {INDUS_BBG_LAND_USE_OPTIONS.map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                      </IndusBbgPrefillFieldWrapper>
                      {fields.indusBbgApprovedLandUseNA && <p className="mt-1 text-[11px] text-[#374151]">Marked as N.A.</p>}
                      {section5Errors.indusBbgApprovedLandUse && (
                        <p className="mt-1 text-[11px] font-medium text-red-700">{section5Errors.indusBbgApprovedLandUse}</p>
                      )}
                    </div>
                  </div>

                  {/* 5.F, 5.G, 5.H Closed Radio Rows */}
                  {(
                    [
                      { letter: 'F', label: 'Infrastructure of the surrounding area', key: 'indusBbgSurroundingInfrastructure', opts: INDUS_BBG_INFRA_OPTIONS },
                      { letter: 'G', label: 'Nature of Locality', key: 'indusBbgNatureOfLocality', opts: INDUS_BBG_LOCALITY_NATURE_OPTIONS },
                      { letter: 'H', label: 'Class of Locality', key: 'indusBbgClassOfLocality', opts: INDUS_BBG_LOCALITY_CLASS_OPTIONS },
                    ] as const
                  ).map((row) => (
                    <div key={row.letter} className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-center">
                      <span className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">{row.letter}</span>
                        {row.label}
                      </span>
                      <div>
                        <div className="flex flex-wrap gap-x-4 gap-y-1.5">
                          {row.opts.map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                              <input
                                type="radio"
                                name={`indus-bbg-5-${row.letter}`}
                                checked={fields[row.key] === opt}
                                disabled={isReadOnly}
                                onChange={() => updateSection5({ [row.key]: opt })}
                                className="w-3.5 h-3.5 text-pink-600"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                        {section5Errors[row.key] && (
                          <p className="mt-0.5 text-[11px] font-medium text-red-700">{section5Errors[row.key]}</p>
                        )}
                      </div>
                    </div>
                  ))}

                  {/* 5.I Property Location (Mapped from 4.A, Dropdown + Custom) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-bbg-5i" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">I</span>
                        Property Location
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgPropertyLocationLimitEditOn)}
                        onToggle={(next) => updateSection5({ indusBbgPropertyLocationLimitEditOn: next })}
                        showReset={Boolean(fields.indusBbgPropertyLocationLimitEditOn)}
                        onReset={() =>
                          updateSection5({
                            indusBbgPropertyLocationLimitEditOn: false,
                            indusBbgPropertyLocationLimitCustomMode: false,
                          })
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Property Location"
                      />
                    </div>
                    <IndusBbgDropdownWithCustom
                      id="indus-bbg-5i"
                      ariaLabel="Property Location"
                      value={fields.indusBbgPropertyLocationLimit || ''}
                      customMode={Boolean(fields.indusBbgPropertyLocationLimitCustomMode)}
                      customText={fields.indusBbgPropertyLocationLimitCustomText || ''}
                      options={INDUS_BBG_LOCATION_LIMIT_OPTIONS}
                      locked={!fields.indusBbgPropertyLocationLimitEditOn || isReadOnly}
                      editOn={Boolean(fields.indusBbgPropertyLocationLimitEditOn)}
                      tooltip='Auto calculating from authorityLimitMap(4.A "Layout Plan Provided - Approving Authority")'
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section5Errors.indusBbgPropertyLocationLimit)}
                      errorText={section5Errors.indusBbgPropertyLocationLimit}
                      onSelectPreset={(preset) =>
                        updateSection5({
                          indusBbgPropertyLocationLimit: preset,
                          indusBbgPropertyLocationLimitCustomMode: false,
                        })
                      }
                      onSelectCustom={() =>
                        updateSection5({
                          indusBbgPropertyLocationLimitCustomMode: true,
                          indusBbgPropertyLocationLimit: fields.indusBbgPropertyLocationLimitCustomText || '',
                        })
                      }
                      onCustomTextChange={(txt) =>
                        updateSection5({
                          indusBbgPropertyLocationLimitCustomMode: true,
                          indusBbgPropertyLocationLimitCustomText: txt,
                          indusBbgPropertyLocationLimit: txt,
                        })
                      }
                    />
                  </div>

                  {/* 5.J Distance from Indusind office (Km) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-center">
                    <label htmlFor="indus-bbg-5j" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">J</span>
                      Distance from Indusind office (Km)
                    </label>
                    <input
                      id="indus-bbg-5j"
                      type="text"
                      value={fields.indusBbgDistanceFromOffice || ''}
                      disabled={isReadOnly}
                      placeholder="e.g. 1-2 Kms"
                      onChange={(e) => updateSection5({ indusBbgDistanceFromOffice: e.target.value })}
                      className="w-full max-w-xs h-[38px] rounded-md border border-[#D1D5DB] bg-white px-3 text-sm text-[#111827] focus:outline-none focus:ring-2 focus:ring-blue-500/30"
                    />
                  </div>

                  {/* 5.K Electricity service connection (Closed Radio + N.A.) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-center">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">K</span>
                        Electricity service connection
                      </span>
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgElectricityConnectionNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusBbgElectricityConnectionNA: e.target.checked,
                              indusBbgElectricityConnection: e.target.checked ? 'N.A.' : '',
                            })
                          }
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                    <div>
                      {fields.indusBbgElectricityConnectionNA ? (
                        <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                          Marked as N.A.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-4">
                          {INDUS_BBG_ELECTRICITY_OPTIONS.map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                              <input
                                type="radio"
                                name="indus-bbg-5k"
                                checked={fields.indusBbgElectricityConnection === opt}
                                disabled={isReadOnly}
                                onChange={() => updateSection5({ indusBbgElectricityConnection: opt })}
                                className="w-3.5 h-3.5 text-pink-600"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      )}
                      {section5Errors.indusBbgElectricityConnection && (
                        <p className="mt-0.5 text-[11px] font-medium text-red-700">{section5Errors.indusBbgElectricityConnection}</p>
                      )}
                    </div>
                  </div>

                  {/* 5.L Type of Property (Prefill from 4.E, Dropdown + Custom) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-bbg-5l" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">L</span>
                        Type of Property
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgTypeOfPropertyEditOn)}
                        onToggle={(next) => updateSection5({ indusBbgTypeOfPropertyEditOn: next })}
                        showReset={Boolean(fields.indusBbgTypeOfPropertyEditOn)}
                        onReset={() =>
                          updateSection5({
                            indusBbgTypeOfPropertyEditOn: false,
                            indusBbgTypeOfPropertyCustomMode: false,
                          })
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Type of Property"
                      />
                    </div>
                    <div className="space-y-1">
                      <IndusBbgDropdownWithCustom
                        id="indus-bbg-5l"
                        ariaLabel="Type of Property"
                        value={fields.indusBbgTypeOfProperty || ''}
                        customMode={Boolean(fields.indusBbgTypeOfPropertyCustomMode)}
                        customText={fields.indusBbgTypeOfPropertyCustomText || ''}
                        options={INDUS_BBG_PROPERTY_TYPE_OPTIONS}
                        locked={!fields.indusBbgTypeOfPropertyEditOn || isReadOnly}
                        editOn={Boolean(fields.indusBbgTypeOfPropertyEditOn)}
                        tooltip='Prefill from section 4.E, "Type of Usage at site"'
                        showLockIcon={true}
                        disabled={isReadOnly}
                        hasError={Boolean(section5Errors.indusBbgTypeOfProperty)}
                        errorText={section5Errors.indusBbgTypeOfProperty}
                        onSelectPreset={(preset) =>
                          updateSection5({
                            indusBbgTypeOfProperty: preset,
                            indusBbgTypeOfPropertyCustomMode: false,
                          })
                        }
                        onSelectCustom={() =>
                          updateSection5({
                            indusBbgTypeOfPropertyCustomMode: true,
                            indusBbgTypeOfProperty: fields.indusBbgTypeOfPropertyCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection5({
                            indusBbgTypeOfPropertyCustomMode: true,
                            indusBbgTypeOfPropertyCustomText: txt,
                            indusBbgTypeOfProperty: txt,
                          })
                        }
                      />
                      {section5Warnings.landAssist && (
                        <p className="text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-400 rounded px-2 py-1">
                          💡 {section5Warnings.landAssist}
                        </p>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Container C10: M. Property description (Floor-wise) — Light Indigo (#C7D2FE / #6366F1) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                style={{ backgroundColor: '#C7D2FE', border: '1px solid #6366F1', borderLeftWidth: '4px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#6366F1]/40 pb-2">
                  <span className="text-sm font-bold text-[#111827] uppercase tracking-wider">
                    5.M Property description (Floor-wise)
                  </span>
                  <button
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => {
                      const cur: any[] = Array.isArray(fields.indusBbgFloorDescriptionItems)
                        ? fields.indusBbgFloorDescriptionItems
                        : [];
                      const nextOrdinal = Math.max(3, cur.length);
                      const suffix = nextOrdinal === 3 ? 'rd' : 'th';
                      updateSection5({
                        indusBbgFloorDescriptionItems: [
                          ...cur,
                          {
                            floor: `${nextOrdinal}${suffix} Floor`,
                            included: true,
                            isCustomFloor: true,
                            rooms: '',
                            kitchens: '',
                            bathrooms: '',
                            halls: '',
                            usage: '',
                            usageNA: false,
                            usageEditOn: false,
                            usageCustomMode: false,
                            usageCustomText: '',
                          },
                        ],
                      });
                    }}
                    className="px-3 py-1 rounded-md bg-[#4F46E5] hover:bg-[#4338CA] text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
                  >
                    + Add Floor
                  </button>
                </div>

                <div className="overflow-x-auto rounded-md border border-[#6366F1]/60 bg-white/80">
                  <table className="w-full text-left border-collapse min-w-[820px] text-xs">
                    <thead>
                      <tr className="bg-[#E0E7FF] border-b border-[#6366F1]/60 text-[11px] font-bold uppercase tracking-wider text-[#111827]">
                        <th className="p-2 border-r border-[#6366F1]/40 w-[18%]">Include / Floor</th>
                        <th className="p-2 border-r border-[#6366F1]/40 w-[10%]">No. of Rooms</th>
                        <th className="p-2 border-r border-[#6366F1]/40 w-[10%]">No. of Kitchens</th>
                        <th className="p-2 border-r border-[#6366F1]/40 w-[10%]">No. of Bathrooms</th>
                        <th className="p-2 border-r border-[#6366F1]/40 w-[10%]">No. of Hall</th>
                        <th className="p-2 w-[42%]">Usage &amp; Remarks if any</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#6366F1]/40">
                      {(fields.indusBbgFloorDescriptionItems || []).map((f: any, idx: number) => {
                        const inc = f.included !== false;
                        const rowDisabled = isReadOnly || !inc;
                        const updateFloor = (patch: Record<string, any>) => {
                          const copy = [...(fields.indusBbgFloorDescriptionItems || [])];
                          copy[idx] = { ...copy[idx], ...patch };
                          updateSection5({ indusBbgFloorDescriptionItems: copy });
                        };

                        return (
                          <tr key={`${f.floor}-${idx}`} className={!inc ? 'bg-[#F3F4F6]/80' : 'align-top'}>
                            <td className="p-2 border-r border-[#6366F1]/40">
                              <div className="flex items-center justify-between gap-2">
                                <label className="inline-flex items-center gap-1.5 font-semibold text-[#111827] cursor-pointer">
                                  <input
                                    type="checkbox"
                                    checked={inc}
                                    disabled={isReadOnly}
                                    onChange={(e) => updateFloor({ included: e.target.checked })}
                                    className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-indigo-600 focus:ring-indigo-500"
                                  />
                                  <span>{f.floor}</span>
                                </label>
                                {f.isCustomFloor && !isReadOnly && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      const copy = (fields.indusBbgFloorDescriptionItems || []).filter(
                                        (_: any, i: number) => i !== idx
                                      );
                                      updateSection5({ indusBbgFloorDescriptionItems: copy });
                                    }}
                                    className="text-red-600 hover:text-red-800 text-[11px] font-bold cursor-pointer"
                                    title="Remove added floor"
                                  >
                                    ✕
                                  </button>
                                )}
                              </div>
                            </td>
                            {(['rooms', 'kitchens', 'bathrooms', 'halls'] as const).map((cntKey) => (
                              <td key={cntKey} className="p-2 border-r border-[#6366F1]/40">
                                <input
                                  type="number"
                                  min={0}
                                  step={1}
                                  disabled={rowDisabled}
                                  value={inc ? f[cntKey] || '' : ''}
                                  onChange={(e) =>
                                    updateFloor({
                                      [cntKey]: e.target.value === '' ? '' : String(Math.max(0, parseInt(e.target.value, 10) || 0)),
                                    })
                                  }
                                  className={`w-full h-[34px] rounded-md border px-2 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                                    rowDisabled
                                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                      : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  }`}
                                />
                              </td>
                            ))}
                            <td className="p-2 space-y-1">
                              {inc && (
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  {!f.usageNA && (
                                    <IndusBbgEditSwitch
                                      checked={Boolean(f.usageEditOn)}
                                      onToggle={(next) => updateFloor({ usageEditOn: next })}
                                      showReset={Boolean(f.usageEditOn)}
                                      onReset={() =>
                                        updateFloor({
                                          usageEditOn: false,
                                          usageCustomMode: false,
                                        })
                                      }
                                      disabled={isReadOnly}
                                      ariaLabel={`Toggle edit for ${f.floor} usage`}
                                    />
                                  )}
                                  <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none ml-auto">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(f.usageNA)}
                                      disabled={rowDisabled}
                                      onChange={(e) =>
                                        updateFloor({
                                          usageNA: e.target.checked,
                                          usageEditOn: e.target.checked ? false : f.usageEditOn,
                                          usageCustomMode: e.target.checked ? false : f.usageCustomMode,
                                          usage: e.target.checked ? 'N.A.' : '',
                                        })
                                      }
                                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                                    />
                                    <span>N.A.</span>
                                  </label>
                                </div>
                              )}
                              {!inc || f.usageNA ? (
                                <input
                                  type="text"
                                  value={inc ? 'N.A.' : ''}
                                  disabled
                                  className="w-full h-[34px] rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-2 text-xs text-[#6B7280] cursor-not-allowed"
                                />
                              ) : (
                                <IndusBbgDropdownWithCustom
                                  id={`indus-bbg-5m-usage-${idx}`}
                                  ariaLabel={`${f.floor} usage`}
                                  value={f.usage || ''}
                                  customMode={Boolean(f.usageCustomMode)}
                                  customText={f.usageCustomText || ''}
                                  options={INDUS_BBG_FLOOR_USAGE_OPTIONS}
                                  locked={!f.usageEditOn || isReadOnly}
                                  editOn={Boolean(f.usageEditOn)}
                                  tooltip='Prefill from section 4.E, "Type of Usage at site"'
                                  showLockIcon={true}
                                  disabled={isReadOnly}
                                  hasError={Boolean(section5Errors[`floor_${idx}_usage`])}
                                  errorText={section5Errors[`floor_${idx}_usage`]}
                                  onSelectPreset={(preset) =>
                                    updateFloor({ usage: preset, usageCustomMode: false })
                                  }
                                  onSelectCustom={() =>
                                    updateFloor({ usageCustomMode: true, usage: f.usageCustomText || '' })
                                  }
                                  onCustomTextChange={(txt) =>
                                    updateFloor({ usageCustomMode: true, usageCustomText: txt, usage: txt })
                                  }
                                />
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Container C11: Structure, Finishing, Age & Amenities (N–R) — Light Cyan (#A5F3FC / #06B6D4) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-4"
                style={{ backgroundColor: '#A5F3FC', border: '1px solid #06B6D4', borderLeftWidth: '4px' }}
              >
                {/* 5.N Type of Structure */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,38%)_minmax(0,62%)] gap-2 md:gap-4 items-start">
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <label htmlFor="indus-bbg-5n" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">N</span>
                      Type of Structure
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusBbgTypeOfStructureNA)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection5({
                            indusBbgTypeOfStructureNA: e.target.checked,
                            indusBbgTypeOfStructureCustomMode: e.target.checked ? false : fields.indusBbgTypeOfStructureCustomMode,
                            indusBbgTypeOfStructure: e.target.checked ? 'N.A.' : '',
                          })
                        }
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <div>
                    {fields.indusBbgTypeOfStructureNA ? (
                      <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                        Marked as N.A.
                      </div>
                    ) : (
                      <IndusBbgDropdownWithCustom
                        id="indus-bbg-5n"
                        ariaLabel="Type of Structure"
                        value={fields.indusBbgTypeOfStructure || ''}
                        customMode={Boolean(fields.indusBbgTypeOfStructureCustomMode)}
                        customText={fields.indusBbgTypeOfStructureCustomText || ''}
                        options={INDUS_BBG_STRUCTURE_TYPE_OPTIONS}
                        disabled={isReadOnly}
                        hasError={Boolean(section5Errors.indusBbgTypeOfStructure)}
                        errorText={section5Errors.indusBbgTypeOfStructure}
                        onSelectPreset={(preset) =>
                          updateSection5({ indusBbgTypeOfStructure: preset, indusBbgTypeOfStructureCustomMode: false })
                        }
                        onSelectCustom={() =>
                          updateSection5({
                            indusBbgTypeOfStructureCustomMode: true,
                            indusBbgTypeOfStructure: fields.indusBbgTypeOfStructureCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection5({
                            indusBbgTypeOfStructureCustomMode: true,
                            indusBbgTypeOfStructureCustomText: txt,
                            indusBbgTypeOfStructure: txt,
                          })
                        }
                      />
                    )}
                  </div>
                </div>

                {/* 5.O Interiors finishing & Exteriors */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#06B6D4]/30">
                  {(
                    [
                      { label: 'Interiors finishing', prefix: 'O', key: 'indusBbgInteriorsFinishing', naKey: 'indusBbgInteriorsFinishingNA' },
                      { label: 'Exteriors', prefix: '', key: 'indusBbgExteriorsFinishing', naKey: 'indusBbgExteriorsFinishingNA' },
                    ] as const
                  ).map((item) => (
                    <div key={item.key} className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs sm:text-sm font-semibold text-[#111827]">
                          {item.prefix && <span className="inline-block w-5 font-bold">{item.prefix}</span>}
                          {item.label}
                        </span>
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields[item.naKey])}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                [item.naKey]: e.target.checked,
                                [item.key]: e.target.checked ? 'N.A.' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                      {fields[item.naKey] ? (
                        <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                          Marked as N.A.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-3">
                          {INDUS_BBG_RATING_OPTIONS.map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                              <input
                                type="radio"
                                name={`indus-bbg-5-${item.key}`}
                                checked={fields[item.key] === opt}
                                disabled={isReadOnly}
                                onChange={() => updateSection5({ [item.key]: opt })}
                                className="w-3.5 h-3.5 text-cyan-700"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      )}
                      {section5Errors[item.key] && (
                        <p className="text-[11px] font-medium text-red-700">{section5Errors[item.key]}</p>
                      )}
                    </div>
                  ))}
                </div>

                {/* 5.P Maintenance level */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,38%)_minmax(0,62%)] gap-2 md:gap-4 items-center pt-2 border-t border-[#06B6D4]/30">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">P</span>
                      Maintenance level
                    </span>
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusBbgMaintenanceLevelNA)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection5({
                            indusBbgMaintenanceLevelNA: e.target.checked,
                            indusBbgMaintenanceLevel: e.target.checked ? 'N.A.' : '',
                          })
                        }
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <div>
                    {fields.indusBbgMaintenanceLevelNA ? (
                      <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                        Marked as N.A.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-4">
                        {INDUS_BBG_RATING_OPTIONS.map((opt) => (
                          <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                            <input
                              type="radio"
                              name="indus-bbg-5p"
                              checked={fields.indusBbgMaintenanceLevel === opt}
                              disabled={isReadOnly}
                              onChange={() => updateSection5({ indusBbgMaintenanceLevel: opt })}
                              className="w-3.5 h-3.5 text-cyan-700"
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {section5Errors.indusBbgMaintenanceLevel && (
                      <p className="text-[11px] font-medium text-red-700">{section5Errors.indusBbgMaintenanceLevel}</p>
                    )}
                  </div>
                </div>

                {/* 5.Q Age of Property & Residual age (in years): */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#06B6D4]/30">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-5q-age" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">Q</span>
                        Age of Property
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgAgeOfPropertyNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusBbgAgeOfPropertyNA: e.target.checked,
                              indusBbgAgeOfProperty: e.target.checked ? 'N.A.' : '',
                              indusBbgResidualAgeNA: e.target.checked ? true : false,
                              indusBbgResidualAgeEditOn: e.target.checked ? false : fields.indusBbgResidualAgeEditOn,
                            })
                          }
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                    <div className="flex items-center">
                      <input
                        id="indus-bbg-5q-age"
                        type="number"
                        min={0}
                        step={1}
                        disabled={isReadOnly || Boolean(fields.indusBbgAgeOfPropertyNA)}
                        value={fields.indusBbgAgeOfPropertyNA ? '' : cleanIndusBbgYearsNum(fields.indusBbgAgeOfProperty)}
                        placeholder={fields.indusBbgAgeOfPropertyNA ? 'N.A.' : 'e.g. 13'}
                        onChange={(e) =>
                          updateSection5({
                            indusBbgAgeOfProperty: e.target.value === '' ? '' : String(Math.max(0, parseInt(e.target.value, 10) || 0)),
                          })
                        }
                        className={`w-full h-[38px] rounded-l-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                          fields.indusBbgAgeOfPropertyNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                        }`}
                      />
                      <span className="h-[38px] px-3 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold text-[#374151] shrink-0">
                        -Years
                      </span>
                    </div>
                    {section5Warnings.indusBbgAgeOfProperty && (
                      <p className="text-[11px] font-medium text-amber-800">{section5Warnings.indusBbgAgeOfProperty}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-5q-res" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Residual age (in years):
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgResidualAgeNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgResidualAgeEditOn)}
                            onToggle={(next) => updateSection5({ indusBbgResidualAgeEditOn: next })}
                            showReset={Boolean(fields.indusBbgResidualAgeEditOn)}
                            onReset={() => updateSection5({ indusBbgResidualAgeEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Residual age"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgResidualAgeNA)}
                            disabled={isReadOnly || Boolean(fields.indusBbgAgeOfPropertyNA)}
                            onChange={(e) =>
                              updateSection5({
                                indusBbgResidualAgeNA: e.target.checked,
                                indusBbgResidualAgeEditOn: e.target.checked ? false : fields.indusBbgResidualAgeEditOn,
                                indusBbgResidualAge: e.target.checked ? 'N.A.' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-5q-res"
                      locked={!fields.indusBbgResidualAgeNA && (!fields.indusBbgResidualAgeEditOn || isReadOnly)}
                      editOn={!fields.indusBbgResidualAgeNA && Boolean(fields.indusBbgResidualAgeEditOn)}
                      tooltip={
                        fields.indusBbgResidualAgeNA
                          ? ''
                          : `Auto calculating from max(0, ${getStructureBaseLife(fields.indusBbgTypeOfStructure || '')} - 5.Q "Age of Property")`
                      }
                      showLockIcon={!fields.indusBbgResidualAgeNA}
                    >
                      <div className="flex items-center">
                        <input
                          id="indus-bbg-5q-res"
                          type="number"
                          min={0}
                          step={1}
                          disabled={isReadOnly || Boolean(fields.indusBbgResidualAgeNA)}
                          readOnly={!fields.indusBbgResidualAgeNA && !fields.indusBbgResidualAgeEditOn}
                          value={fields.indusBbgResidualAgeNA ? '' : cleanIndusBbgYearsNum(fields.indusBbgResidualAge)}
                          placeholder={fields.indusBbgResidualAgeNA ? 'N.A.' : 'Auto'}
                          onChange={(e) =>
                            updateSection5({
                              indusBbgResidualAge: e.target.value === '' ? '' : String(Math.max(0, parseInt(e.target.value, 10) || 0)),
                            })
                          }
                          className={`w-full h-[38px] rounded-l-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            !fields.indusBbgResidualAgeNA ? 'pr-9' : ''
                          } ${
                            fields.indusBbgResidualAgeNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusBbgResidualAgeEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          }`}
                        />
                        <span className="h-[38px] px-3 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold text-[#374151] shrink-0">
                          -Years
                        </span>
                      </div>
                    </IndusBbgPrefillFieldWrapper>
                  </div>
                </div>

                {/* 5.R Amenities */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,38%)_minmax(0,62%)] gap-2 md:gap-4 items-start pt-2 border-t border-[#06B6D4]/30">
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <label htmlFor="indus-bbg-5r" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">R</span>
                      Amenities
                    </label>
                    <div className="flex items-center gap-2">
                      {!fields.indusBbgAmenitiesNA && (
                        <IndusBbgEditSwitch
                          checked={Boolean(fields.indusBbgAmenitiesEditOn)}
                          onToggle={(next) => updateSection5({ indusBbgAmenitiesEditOn: next })}
                          showReset={Boolean(fields.indusBbgAmenitiesEditOn)}
                          onReset={() => updateSection5({ indusBbgAmenitiesEditOn: false })}
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for Amenities"
                        />
                      )}
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgAmenitiesNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusBbgAmenitiesNA: e.target.checked,
                              indusBbgAmenitiesEditOn: e.target.checked ? false : fields.indusBbgAmenitiesEditOn,
                              indusBbgAmenities: e.target.checked ? 'N.A.' : '',
                            })
                          }
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex flex-wrap gap-1.5">
                      {INDUS_BBG_AMENITIES_OPTIONS.map((am) => {
                        const sel: string[] = Array.isArray(fields.indusBbgSelectedAmenities)
                          ? fields.indusBbgSelectedAmenities
                          : [];
                        const isChecked = sel.includes(am);
                        return (
                          <label
                            key={am}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold select-none ${
                              fields.indusBbgAmenitiesNA || isReadOnly
                                ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                : isChecked
                                  ? 'bg-[#0E7490] border-[#155E75] text-white cursor-pointer'
                                  : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-cyan-50 cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={isReadOnly || Boolean(fields.indusBbgAmenitiesNA)}
                              onChange={(e) => {
                                const nextSel = e.target.checked
                                  ? [...sel, am]
                                  : sel.filter((x) => x !== am);
                                updateSection5({ indusBbgSelectedAmenities: nextSel });
                              }}
                              className="sr-only"
                            />
                            <span>{am}</span>
                          </label>
                        );
                      })}
                      <label
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold select-none ${
                          fields.indusBbgAmenitiesNA || isReadOnly
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : fields.indusBbgAmenitiesOtherChecked
                              ? 'bg-[#0E7490] border-[#155E75] text-white cursor-pointer'
                              : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-cyan-50 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusBbgAmenitiesOtherChecked)}
                          disabled={isReadOnly || Boolean(fields.indusBbgAmenitiesNA)}
                          onChange={(e) =>
                            updateSection5({
                              indusBbgAmenitiesOtherChecked: e.target.checked,
                              indusBbgAmenitiesOtherText: e.target.checked ? fields.indusBbgAmenitiesOtherText : '',
                            })
                          }
                          className="sr-only"
                        />
                        <span>Other</span>
                      </label>
                    </div>
                    {!fields.indusBbgAmenitiesNA && Boolean(fields.indusBbgAmenitiesOtherChecked) && (
                      <div>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Enter other amenity"
                          value={fields.indusBbgAmenitiesOtherText || ''}
                          onChange={(e) => updateSection5({ indusBbgAmenitiesOtherText: e.target.value })}
                          className={`w-full h-[38px] rounded-md border bg-white px-3 text-sm text-[#111827] ${
                            section5Errors.indusBbgAmenitiesOtherText ? 'border-red-500 ring-1 ring-red-400' : 'border-[#D1D5DB]'
                          }`}
                        />
                        {section5Errors.indusBbgAmenitiesOtherText && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">{section5Errors.indusBbgAmenitiesOtherText}</p>
                        )}
                      </div>
                    )}
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-5r"
                      locked={!fields.indusBbgAmenitiesNA && (!fields.indusBbgAmenitiesEditOn || isReadOnly)}
                      editOn={!fields.indusBbgAmenitiesNA && Boolean(fields.indusBbgAmenitiesEditOn)}
                      tooltip={fields.indusBbgAmenitiesNA ? '' : 'Auto calculating from join(selected checkboxes in section 5.R, ", ")'}
                      showLockIcon={!fields.indusBbgAmenitiesNA}
                    >
                      <IndusBbgAutoTextarea
                        id="indus-bbg-5r"
                        ariaLabel="Amenities"
                        minRows={2}
                        value={fields.indusBbgAmenitiesNA ? 'N.A.' : fields.indusBbgAmenities || ''}
                        disabled={isReadOnly || Boolean(fields.indusBbgAmenitiesNA)}
                        readOnly={!fields.indusBbgAmenitiesNA && !fields.indusBbgAmenitiesEditOn}
                        placeholder="Selected amenities will auto-compose here"
                        onChange={(val) => updateSection5({ indusBbgAmenities: val })}
                        className={`${!fields.indusBbgAmenitiesNA ? 'pr-9' : ''} ${
                          fields.indusBbgAmenitiesNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusBbgAmenitiesEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        }`}
                      />
                    </IndusBbgPrefillFieldWrapper>
                    {fields.indusBbgAmenitiesNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* Section 6: Occupancy Details (Container C12 — Light Lime #D9F99D / #84CC16) */}
          <Section id="section-6" title="Occupancy Details" number={6}>
            <div
              className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-4"
              style={{
                backgroundColor: '#D9F99D',
                border: '1px solid #84CC16',
                borderLeftWidth: '4px',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#84CC16]/50 pb-2">
                <span className="text-sm font-bold text-[#111827] uppercase tracking-wider">
                  6. OCCUPANCY DETAILS
                </span>
                {section6Warnings.differsFrom1B && (
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-md bg-amber-100 border border-amber-400 text-amber-900 text-[11px] font-semibold">
                    <span>⚠</span>
                    <span>{section6Warnings.differsFrom1B}</span>
                  </span>
                )}
              </div>

              <div className="space-y-4">
                {/* R053: Status of Occupancy | Occupied by */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-6-status" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Status of Occupancy (Mention floor wise)
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgOccupancyStatusEditOn)}
                        onToggle={(next) => updateSection6({ indusBbgOccupancyStatusEditOn: next })}
                        showReset={Boolean(fields.indusBbgOccupancyStatusEditOn)}
                        onReset={() =>
                          updateSection6({
                            indusBbgOccupancyStatusEditOn: false,
                            indusBbgOccupancyStatusCustomMode: false,
                          })
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Status of Occupancy"
                      />
                    </div>
                    <IndusBbgDropdownWithCustom
                      id="indus-bbg-6-status"
                      ariaLabel="Status of Occupancy (Mention floor wise)"
                      value={fields.indusBbgOccupancyStatus || ''}
                      customMode={Boolean(fields.indusBbgOccupancyStatusCustomMode)}
                      customText={fields.indusBbgOccupancyStatusCustomText || ''}
                      options={INDUS_BBG_OCC_STATUS_OPTIONS}
                      locked={!fields.indusBbgOccupancyStatusEditOn || isReadOnly}
                      editOn={Boolean(fields.indusBbgOccupancyStatusEditOn)}
                      tooltip='Auto calculating from (1.B "The property is occupied by" == "Vacant" ? "Vacant" : 1.B == "Mixed" ? "Partially Occupied" : "Occupied")'
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section6Errors.indusBbgOccupancyStatus)}
                      errorText={section6Errors.indusBbgOccupancyStatus}
                      onSelectPreset={(preset) =>
                        updateSection6({
                          indusBbgOccupancyStatus: preset,
                          indusBbgOccupancyStatusCustomMode: false,
                        })
                      }
                      onSelectCustom={() =>
                        updateSection6({
                          indusBbgOccupancyStatusCustomMode: true,
                          indusBbgOccupancyStatus: fields.indusBbgOccupancyStatusCustomText || '',
                        })
                      }
                      onCustomTextChange={(txt) =>
                        updateSection6({
                          indusBbgOccupancyStatusCustomMode: true,
                          indusBbgOccupancyStatusCustomText: txt,
                          indusBbgOccupancyStatus: txt,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-6-occby" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Occupied by
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgOccupiedByNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgOccupiedByEditOn)}
                            onToggle={(next) => updateSection6({ indusBbgOccupiedByEditOn: next })}
                            showReset={Boolean(fields.indusBbgOccupiedByEditOn)}
                            onReset={() =>
                              updateSection6({
                                indusBbgOccupiedByEditOn: false,
                                indusBbgOccupiedByCustomMode: false,
                              })
                            }
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Occupied by"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgOccupiedByNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusBbgOccupiedByNA: e.target.checked,
                                indusBbgOccupiedByEditOn: e.target.checked ? false : fields.indusBbgOccupiedByEditOn,
                                indusBbgOccupiedByCustomMode: e.target.checked ? false : fields.indusBbgOccupiedByCustomMode,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    {fields.indusBbgOccupiedByNA ? (
                      <>
                        <input
                          type="text"
                          value="N.A."
                          disabled
                          title="Marked as N.A."
                          className="w-full h-[38px] rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 text-sm text-[#6B7280] cursor-not-allowed"
                        />
                        <p className="text-[11px] text-[#374151]">Marked as N.A.</p>
                      </>
                    ) : (
                      <IndusBbgDropdownWithCustom
                        id="indus-bbg-6-occby"
                        ariaLabel="Occupied by"
                        value={fields.indusBbgOccupiedBy || ''}
                        customMode={Boolean(fields.indusBbgOccupiedByCustomMode)}
                        customText={fields.indusBbgOccupiedByCustomText || ''}
                        options={INDUS_BBG_OCC_BY_OPTIONS}
                        locked={!fields.indusBbgOccupiedByEditOn || isReadOnly}
                        editOn={Boolean(fields.indusBbgOccupiedByEditOn)}
                        tooltip='Prefill from section 1.B, "The property is occupied by"'
                        showLockIcon={true}
                        disabled={isReadOnly}
                        hasError={Boolean(section6Errors.indusBbgOccupiedBy)}
                        errorText={section6Errors.indusBbgOccupiedBy}
                        onSelectPreset={(preset) =>
                          updateSection6({
                            indusBbgOccupiedBy: preset,
                            indusBbgOccupiedByCustomMode: false,
                          })
                        }
                        onSelectCustom={() =>
                          updateSection6({
                            indusBbgOccupiedByCustomMode: true,
                            indusBbgOccupiedBy: fields.indusBbgOccupiedByCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection6({
                            indusBbgOccupiedByCustomMode: true,
                            indusBbgOccupiedByCustomText: txt,
                            indusBbgOccupiedBy: txt,
                          })
                        }
                      />
                    )}
                  </div>
                </div>

                {/* R054: Relationship of Occupant with customer | Since */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start pt-2 border-t border-[#84CC16]/40">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-6-rel" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Relationship of Occupant with customer
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgRelationshipOccupantNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgRelationshipOccupantEditOn)}
                            onToggle={(next) => updateSection6({ indusBbgRelationshipOccupantEditOn: next })}
                            showReset={Boolean(fields.indusBbgRelationshipOccupantEditOn)}
                            onReset={() => updateSection6({ indusBbgRelationshipOccupantEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Relationship of Occupant"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgRelationshipOccupantNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusBbgRelationshipOccupantNA: e.target.checked,
                                indusBbgRelationshipOccupantEditOn: e.target.checked ? false : true,
                                indusBbgRelationshipOccupant: e.target.checked ? 'NA' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-6-rel"
                      locked={!fields.indusBbgRelationshipOccupantNA && (!fields.indusBbgRelationshipOccupantEditOn || isReadOnly)}
                      editOn={!fields.indusBbgRelationshipOccupantNA && Boolean(fields.indusBbgRelationshipOccupantEditOn)}
                      tooltip={
                        fields.indusBbgRelationshipOccupantNA
                          ? ''
                          : 'Auto calculating from (6. "Occupied by" in ["Owner", "Vacant", "N.A."] ? "NA" : "")'
                      }
                      showLockIcon={!fields.indusBbgRelationshipOccupantNA}
                    >
                      <input
                        id="indus-bbg-6-rel"
                        type="text"
                        value={fields.indusBbgRelationshipOccupantNA ? 'NA' : fields.indusBbgRelationshipOccupant || ''}
                        disabled={isReadOnly || Boolean(fields.indusBbgRelationshipOccupantNA)}
                        readOnly={!fields.indusBbgRelationshipOccupantNA && !fields.indusBbgRelationshipOccupantEditOn}
                        placeholder="e.g. Son, Brother, Lessee"
                        onChange={(e) => updateSection6({ indusBbgRelationshipOccupant: e.target.value })}
                        className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                          !fields.indusBbgRelationshipOccupantNA ? 'pr-9' : ''
                        } ${
                          fields.indusBbgRelationshipOccupantNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusBbgRelationshipOccupantEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        } ${section6Errors.indusBbgRelationshipOccupant ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                      />
                    </IndusBbgPrefillFieldWrapper>
                    {fields.indusBbgRelationshipOccupantNA && <p className="text-[11px] text-[#374151]">Marked as N.A. (exports as NA)</p>}
                    {section6Errors.indusBbgRelationshipOccupant && (
                      <p className="text-[11px] font-medium text-red-700">{section6Errors.indusBbgRelationshipOccupant}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-6-since" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Since
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgOccupantSinceNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgOccupantSinceEditOn)}
                            onToggle={(next) => updateSection6({ indusBbgOccupantSinceEditOn: next })}
                            showReset={Boolean(fields.indusBbgOccupantSinceEditOn)}
                            onReset={() => updateSection6({ indusBbgOccupantSinceEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Since"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgOccupantSinceNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusBbgOccupantSinceNA: e.target.checked,
                                indusBbgOccupantSinceEditOn: e.target.checked ? false : true,
                                indusBbgOccupantSince: e.target.checked ? 'N.A.' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-6-since"
                      locked={!fields.indusBbgOccupantSinceNA && (!fields.indusBbgOccupantSinceEditOn || isReadOnly)}
                      editOn={!fields.indusBbgOccupantSinceNA && Boolean(fields.indusBbgOccupantSinceEditOn)}
                      tooltip={
                        fields.indusBbgOccupantSinceNA
                          ? ''
                          : 'Auto calculating from (6. "Status of Occupancy" == "Vacant" ? "N.A." : "")'
                      }
                      showLockIcon={!fields.indusBbgOccupantSinceNA}
                    >
                      <input
                        id="indus-bbg-6-since"
                        type="text"
                        value={fields.indusBbgOccupantSinceNA ? 'N.A.' : fields.indusBbgOccupantSince || ''}
                        disabled={isReadOnly || Boolean(fields.indusBbgOccupantSinceNA)}
                        readOnly={!fields.indusBbgOccupantSinceNA && !fields.indusBbgOccupantSinceEditOn}
                        placeholder="e.g. 2018 or 04/2021"
                        onChange={(e) => updateSection6({ indusBbgOccupantSince: e.target.value })}
                        className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                          !fields.indusBbgOccupantSinceNA ? 'pr-9' : ''
                        } ${
                          fields.indusBbgOccupantSinceNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusBbgOccupantSinceEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        } ${section6Errors.indusBbgOccupantSince ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                      />
                    </IndusBbgPrefillFieldWrapper>
                    {fields.indusBbgOccupantSinceNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
                    {section6Errors.indusBbgOccupantSince && (
                      <p className="text-[11px] font-medium text-red-700">{section6Errors.indusBbgOccupantSince}</p>
                    )}
                  </div>
                </div>

                {/* R055: Completion Status of building / property | Rental value */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start pt-2 border-t border-[#84CC16]/40">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-6-comp" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Completion Status of building / property
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgCompletionStatusNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgCompletionStatusEditOn)}
                            onToggle={(next) => updateSection6({ indusBbgCompletionStatusEditOn: next })}
                            showReset={Number(fields.indusBbgCompletionStatusPct) !== 100}
                            onReset={() =>
                              updateSection6({
                                indusBbgCompletionStatusEditOn: false,
                                indusBbgCompletionStatusPct: 100,
                              })
                            }
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Completion Status"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgCompletionStatusNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusBbgCompletionStatusNA: e.target.checked,
                                indusBbgCompletionStatusEditOn: e.target.checked ? false : fields.indusBbgCompletionStatusEditOn,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    {fields.indusBbgCompletionStatusNA ? (
                      <>
                        <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                          Marked as N.A.
                        </div>
                      </>
                    ) : (
                      <div className="flex items-center gap-3">
                        <input
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          disabled={isReadOnly || !fields.indusBbgCompletionStatusEditOn}
                          value={Number(fields.indusBbgCompletionStatusPct ?? 100)}
                          onChange={(e) =>
                            updateSection6({ indusBbgCompletionStatusPct: clampIndusBbgPct(e.target.value) })
                          }
                          className="flex-1 accent-[#16A34A] disabled:opacity-50"
                        />
                        <div className="flex items-center shrink-0">
                          <input
                            id="indus-bbg-6-comp"
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            readOnly={!fields.indusBbgCompletionStatusEditOn || isReadOnly}
                            disabled={isReadOnly}
                            value={Number(fields.indusBbgCompletionStatusPct ?? 100)}
                            onChange={(e) =>
                              updateSection6({ indusBbgCompletionStatusPct: clampIndusBbgPct(e.target.value) })
                            }
                            className={`w-20 h-[38px] rounded-l-md border px-2 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              !fields.indusBbgCompletionStatusEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                            }`}
                          />
                          <span className="h-[38px] px-2.5 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold text-[#374151]">
                            %
                          </span>
                        </div>
                      </div>
                    )}
                    {section6Errors.indusBbgCompletionStatus && (
                      <p className="text-[11px] font-medium text-red-700">{section6Errors.indusBbgCompletionStatus}</p>
                    )}
                    {section6Warnings.incomplete && (
                      <p className="text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-400 rounded px-2 py-0.5">
                        ⚠ {section6Warnings.incomplete}
                      </p>
                    )}
                    {section6Warnings.landComp && (
                      <p className="text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-400 rounded px-2 py-0.5">
                        💡 {section6Warnings.landComp}
                      </p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-6-rent" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Rental value
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBbgRentalValueNA && (
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgRentalValueEditOn)}
                            onToggle={(next) => updateSection6({ indusBbgRentalValueEditOn: next })}
                            showReset={Boolean(fields.indusBbgRentalValueEditOn)}
                            onReset={() => updateSection6({ indusBbgRentalValueEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Rental value"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBbgRentalValueNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusBbgRentalValueNA: e.target.checked,
                                indusBbgRentalValueEditOn: e.target.checked ? false : true,
                                indusBbgRentalValue: e.target.checked ? 'N.A.' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-6-rent"
                      locked={!fields.indusBbgRentalValueNA && (!fields.indusBbgRentalValueEditOn || isReadOnly)}
                      editOn={!fields.indusBbgRentalValueNA && Boolean(fields.indusBbgRentalValueEditOn)}
                      tooltip={
                        fields.indusBbgRentalValueNA
                          ? ''
                          : 'Auto calculating from (6. "Occupied by" != "Tenant" ? "N.A." : "")'
                      }
                      showLockIcon={!fields.indusBbgRentalValueNA}
                    >
                      <div className="flex items-center">
                        <span className="h-[38px] px-2.5 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold text-[#374151]">
                          Rs.
                        </span>
                        <input
                          id="indus-bbg-6-rent"
                          type="number"
                          min={0}
                          disabled={isReadOnly || Boolean(fields.indusBbgRentalValueNA)}
                          readOnly={!fields.indusBbgRentalValueNA && !fields.indusBbgRentalValueEditOn}
                          value={fields.indusBbgRentalValueNA ? '' : String(fields.indusBbgRentalValue ?? '').replace(/[^0-9.]/g, '')}
                          placeholder={fields.indusBbgRentalValueNA ? 'N.A.' : '0'}
                          onChange={(e) =>
                            updateSection6({
                              indusBbgRentalValue: e.target.value === '' ? '' : String(Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className={`w-full h-[38px] border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            !fields.indusBbgRentalValueNA ? 'pr-9' : ''
                          } ${
                            fields.indusBbgRentalValueNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusBbgRentalValueEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          }`}
                        />
                        <span className="h-[38px] px-2.5 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-medium text-[#374151] shrink-0">
                          /month
                        </span>
                      </div>
                    </IndusBbgPrefillFieldWrapper>
                    {fields.indusBbgRentalValueNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
                    {section6Warnings.rentalPrompt && (
                      <p className="text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-400 rounded px-2 py-0.5">
                        ⚠ {section6Warnings.rentalPrompt}
                      </p>
                    )}
                    {!fields.indusBbgRentalValueNA && fields.indusBbgRentalValue && (
                      <p className="text-[11px] text-[#374151]">
                        Export: <strong className="text-[#111827]">{formatIndusBbgCurrencyDisplay(fields.indusBbgRentalValue, false)}</strong>
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* Section 7: Specific comments on property :- (Container C13 — Light Amber #FDE68A / #F59E0B) */}
          <Section id="section-7" title="Specific Comments" number={7}>
            <div
              className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
              style={{
                backgroundColor: '#FDE68A',
                border: '1px solid #F59E0B',
                borderLeftWidth: '4px',
              }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#F59E0B]/40 pb-2">
                <label htmlFor="indus-bbg-7" className="text-sm font-bold text-[#111827]">
                  <span className="mr-1.5">7.</span>
                  <span className="font-semibold">Specific comments on property :-</span>
                </label>
                <div className="flex items-center gap-3">
                  {!fields.indusBbgSpecificCommentsNA && (
                    <IndusBbgEditSwitch
                      checked={Boolean(fields.indusBbgSpecificCommentsEditOn)}
                      onToggle={(next) => updateSection7({ indusBbgSpecificCommentsEditOn: next })}
                      showReset={
                        Boolean(fields.indusBbgSpecificCommentsEditOn) ||
                        String(fields.indusBbgSpecificComments ?? '') !== deriveIndusBbgSpecificComment(fields)
                      }
                      onReset={() => updateSection7({ indusBbgSpecificCommentsEditOn: false })}
                      disabled={isReadOnly}
                      ariaLabel="Toggle edit for Specific comments on property"
                    />
                  )}
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(fields.indusBbgSpecificCommentsNA)}
                      disabled={isReadOnly}
                      onChange={(e) =>
                        updateSection7({
                          indusBbgSpecificCommentsNA: e.target.checked,
                          indusBbgSpecificCommentsEditOn: e.target.checked
                            ? false
                            : fields.indusBbgSpecificCommentsEditOn,
                        })
                      }
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>N.A.</span>
                  </label>
                </div>
              </div>

              <IndusBbgPrefillFieldWrapper
                id="indus-bbg-7"
                locked={!fields.indusBbgSpecificCommentsNA && (!fields.indusBbgSpecificCommentsEditOn || isReadOnly)}
                editOn={!fields.indusBbgSpecificCommentsNA && Boolean(fields.indusBbgSpecificCommentsEditOn)}
                tooltip={
                  fields.indusBbgSpecificCommentsNA
                    ? ''
                    : 'Auto calculating from "Subject property is a " + floorConfig(5.M) + " " + lowercase(5.L) + " building."'
                }
                showLockIcon={!fields.indusBbgSpecificCommentsNA}
              >
                <IndusBbgAutoTextarea
                  id="indus-bbg-7"
                  ariaLabel="Specific comments on property"
                  minRows={2}
                  value={fields.indusBbgSpecificCommentsNA ? 'N.A.' : fields.indusBbgSpecificComments || ''}
                  disabled={isReadOnly || Boolean(fields.indusBbgSpecificCommentsNA)}
                  readOnly={!fields.indusBbgSpecificCommentsNA && !fields.indusBbgSpecificCommentsEditOn}
                  placeholder="Auto-drafted from Section 5.M & 5.L (flip Edit ON to customize)"
                  onChange={(val) => updateSection7({ indusBbgSpecificComments: val })}
                  className={`text-justify ${!fields.indusBbgSpecificCommentsNA ? 'pr-9' : ''} ${
                    fields.indusBbgSpecificCommentsNA
                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                      : !fields.indusBbgSpecificCommentsEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#16A34A] text-[#111827]'
                  } ${section7Errors.indusBbgSpecificComments ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                />
              </IndusBbgPrefillFieldWrapper>

              {fields.indusBbgSpecificCommentsNA && (
                <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
              )}
              {section7Errors.indusBbgSpecificComments && (
                <p className="text-[11px] font-medium text-red-700">
                  {section7Errors.indusBbgSpecificComments}
                </p>
              )}
              {!fields.indusBbgSpecificCommentsNA &&
                !fields.indusBbgCompletionStatusNA &&
                Number(fields.indusBbgCompletionStatusPct ?? 100) < 100 && (
                  <p className="text-[11px] font-medium text-amber-900 bg-white/70 border border-[#F59E0B]/60 rounded px-2.5 py-1">
                    💡 Section 6 completion is {fields.indusBbgCompletionStatusPct}% — consider noting the unfinished stage here (flip Edit ON).
                  </p>
                )}
            </div>
          </Section>

          {/* Section 8: 8. VALUATION (Sub-sections a, b, c — Containers C14–C20) */}
          <Section id="section-8" title="Valuation & Calculations" number={8}>
            <div className="space-y-5">
              {/* Top-Level Closed Valuation Mode Selector */}
              <div className="rounded-lg border border-slate-300 bg-white p-4 space-y-2">
                <div className="text-xs font-bold uppercase tracking-wider text-[#111827]">
                  Valuation Mode Selector (Draft UI Control)
                </div>
                <div className="flex flex-wrap gap-6 text-sm text-[#111827]">
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="indus-bbg-val-mode"
                      checked={fields.indusBbgValuationMode === 'land_building'}
                      disabled={isReadOnly}
                      onChange={() =>
                        updateSection8({
                          indusBbgValuationMode: 'land_building',
                          indusBbg8aNA: false,
                          indusBbg8bNA: true,
                        })
                      }
                      className="w-4 h-4 text-[#059669]"
                    />
                    <span>8a. Area details &amp; deviations ( Row house / Bungalow / Kothi )</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="indus-bbg-val-mode"
                      checked={fields.indusBbgValuationMode === 'flat'}
                      disabled={isReadOnly}
                      onChange={() =>
                        updateSection8({
                          indusBbgValuationMode: 'flat',
                          indusBbg8aNA: true,
                          indusBbg8bNA: false,
                        })
                      }
                      className="w-4 h-4 text-[#C026D3]"
                    />
                    <span>8b. Area details &amp; deviations (Flat /Shop)</span>
                  </label>
                </div>
                {section8Warnings.fmvZero && (
                  <p className="text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-400 rounded px-2.5 py-1 inline-block">
                    ⚠ {section8Warnings.fmvZero}
                  </p>
                )}
              </div>

              {/* ───────── SUB-SECTION 8a ───────── */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="text-sm font-bold text-[#111827]">
                    a. Area details &amp; deviations ( Row house / Bungalow / Kothi )
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#374151] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(fields.indusBbg8aNA)}
                      disabled={isReadOnly}
                      onChange={(e) => updateSection8({ indusBbg8aNA: e.target.checked })}
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>Mark entire 8a as N.A.</span>
                  </label>
                </div>

                {fields.indusBbg8aNA ? (
                  <div className="rounded-lg border border-[#D1D5DB] bg-[#F3F4F6] p-4 text-sm text-[#6B7280] font-medium">
                    Sub-section 8a is marked as N.A. (Declaration (4) routes to 8b).
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* C14: Area Details — Light Rose (#F8C8DC / #E11D48) */}
                    <div
                      className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                      style={{ backgroundColor: '#F8C8DC', border: '1px solid #E11D48', borderLeftWidth: '4px' }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#E11D48]/40 pb-2">
                        <span className="text-sm font-bold uppercase tracking-wider">Area Details (C14)</span>
                        {section8Warnings.floorSync && (
                          <span className="text-[11px] font-semibold text-amber-900 bg-amber-100 border border-amber-400 rounded px-2 py-0.5">
                            ⚠ {section8Warnings.floorSync}
                          </span>
                        )}
                      </div>
                      <div className="overflow-x-auto rounded-md border border-[#E11D48]/50 bg-white/80">
                        <table className="w-full text-left border-collapse min-w-[680px] text-xs">
                          <thead>
                            <tr className="bg-[#FCE7F3] border-b border-[#E11D48]/50 text-[11px] font-bold uppercase text-[#111827]">
                              <th className="p-2 border-r border-[#E11D48]/40 w-[30%]">Description</th>
                              <th className="p-2 border-r border-[#E11D48]/40 w-[35%] text-center">Approved Area (As per Bylaws/Plan)</th>
                              <th className="p-2 w-[35%] text-center">Actual area (as per measured)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#E11D48]/30">
                            {/* R060 Land area */}
                            <tr>
                              <td className="p-2 border-r border-[#E11D48]/30 font-semibold">Land area</td>
                              <td className="p-2 border-r border-[#E11D48]/30">
                                <div className="flex items-center">
                                  <input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    disabled={isReadOnly}
                                    value={fields.indusBbgValuationLandAreaApp || ''}
                                    onChange={(e) => updateSection8({ indusBbgValuationLandAreaApp: e.target.value })}
                                    className="w-full h-[34px] rounded-l-md border border-[#D1D5DB] bg-white px-2 text-sm text-[#111827]"
                                  />
                                  <span className="h-[34px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">sqft</span>
                                </div>
                              </td>
                              <td className="p-2 space-y-1">
                                <div className="flex items-center justify-between gap-2">
                                  <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(fields.indusBbgLandActualSameAsApproved)}
                                      disabled={isReadOnly}
                                      onChange={(e) =>
                                        updateSection8({
                                          indusBbgLandActualSameAsApproved: e.target.checked,
                                          indusBbgValuationLandAreaActEditOn: false,
                                        })
                                      }
                                      className="w-3 h-3"
                                    />
                                    <span>Actual = Approved</span>
                                  </label>
                                  {Boolean(fields.indusBbgLandActualSameAsApproved) && (
                                    <IndusBbgEditSwitch
                                      checked={Boolean(fields.indusBbgValuationLandAreaActEditOn)}
                                      onToggle={(n) => updateSection8({ indusBbgValuationLandAreaActEditOn: n })}
                                      showReset={Boolean(fields.indusBbgValuationLandAreaActEditOn)}
                                      onReset={() => updateSection8({ indusBbgValuationLandAreaActEditOn: false })}
                                      disabled={isReadOnly}
                                    />
                                  )}
                                </div>
                                <IndusBbgPrefillFieldWrapper
                                  id="indus-bbg-8a-land-act"
                                  locked={Boolean(fields.indusBbgLandActualSameAsApproved) && (!fields.indusBbgValuationLandAreaActEditOn || isReadOnly)}
                                  editOn={Boolean(fields.indusBbgLandActualSameAsApproved) && Boolean(fields.indusBbgValuationLandAreaActEditOn)}
                                  tooltip={fields.indusBbgLandActualSameAsApproved ? 'Prefill from section 8a, "Land area - Approved Area (As per Bylaws/Plan)"' : ''}
                                  showLockIcon={Boolean(fields.indusBbgLandActualSameAsApproved)}
                                >
                                  <div className="flex items-center">
                                    <input
                                      id="indus-bbg-8a-land-act"
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      disabled={isReadOnly}
                                      readOnly={Boolean(fields.indusBbgLandActualSameAsApproved) && !fields.indusBbgValuationLandAreaActEditOn}
                                      value={fields.indusBbgValuationLandAreaAct || ''}
                                      onChange={(e) => updateSection8({ indusBbgValuationLandAreaAct: e.target.value })}
                                      className={`w-full h-[34px] rounded-l-md border px-2 text-sm ${
                                        fields.indusBbgLandActualSameAsApproved && !fields.indusBbgValuationLandAreaActEditOn
                                          ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                          : fields.indusBbgLandActualSameAsApproved && fields.indusBbgValuationLandAreaActEditOn
                                            ? 'bg-white border-[#16A34A] text-[#111827]'
                                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                                      }`}
                                    />
                                    <span className="h-[34px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">sqft</span>
                                  </div>
                                </IndusBbgPrefillFieldWrapper>
                              </td>
                            </tr>

                            {/* Floor Rows (synced from 5.M) */}
                            {(fields.indusBbgBldgValueRows || []).map((row: any, idx: number) => {
                              const updateRow = (patch: Record<string, any>) => {
                                const copy = [...(fields.indusBbgBldgValueRows || [])];
                                copy[idx] = { ...copy[idx], ...patch };
                                updateSection8({ indusBbgBldgValueRows: copy });
                              };
                              const inactiveTip = !row.included
                                ? `Auto calculating from (5.M "${row.desc}" Include == unchecked ? 0 : manual_entry)`
                                : '';
                              return (
                                <tr key={`${row.desc}-${idx}`} className={!row.included ? 'bg-[#F3F4F6]/70' : ''}>
                                  <td className="p-2 border-r border-[#E11D48]/30 font-medium">
                                    {row.desc}
                                    {!row.included && <span className="ml-1.5 text-[10px] text-[#6B7280]">(unchecked in 5.M)</span>}
                                  </td>
                                  {(['app', 'act'] as const).map((side) => {
                                    const valKey = side === 'app' ? 'appArea' : 'actArea';
                                    const naKey = side === 'app' ? 'appNA' : 'actNA';
                                    const editKey = side === 'app' ? 'appEditOn' : 'actEditOn';
                                    const isNA = Boolean(row[naKey]);
                                    const locked = !isNA && !row.included && !row[editKey];
                                    return (
                                      <td key={side} className={`p-2 space-y-1 ${side === 'app' ? 'border-r border-[#E11D48]/30' : ''}`}>
                                        <div className="flex items-center justify-between gap-2">
                                          {!isNA && !row.included && (
                                            <IndusBbgEditSwitch
                                              checked={Boolean(row[editKey])}
                                              onToggle={(n) => updateRow({ [editKey]: n })}
                                              showReset={Boolean(row[editKey])}
                                              onReset={() => updateRow({ [editKey]: false })}
                                              disabled={isReadOnly}
                                            />
                                          )}
                                          <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer ml-auto">
                                            <input
                                              type="checkbox"
                                              checked={isNA}
                                              disabled={isReadOnly}
                                              onChange={(e) => updateRow({ [naKey]: e.target.checked, [valKey]: e.target.checked ? 'N.A.' : '' })}
                                              className="w-3 h-3"
                                            />
                                            <span>N.A.</span>
                                          </label>
                                        </div>
                                        <IndusBbgPrefillFieldWrapper
                                          id={`indus-bbg-8a-c14-${idx}-${side}`}
                                          locked={locked}
                                          editOn={!isNA && !row.included && Boolean(row[editKey])}
                                          tooltip={isNA ? '' : inactiveTip}
                                          showLockIcon={!isNA && !row.included}
                                        >
                                          <div className="flex items-center">
                                            <input
                                              id={`indus-bbg-8a-c14-${idx}-${side}`}
                                              type="number"
                                              min={0}
                                              step="0.01"
                                              disabled={isReadOnly || isNA}
                                              readOnly={locked}
                                              value={isNA ? '' : row[valKey] || ''}
                                              placeholder={isNA ? 'N.A.' : '0.00'}
                                              onChange={(e) => updateRow({ [valKey]: e.target.value })}
                                              className={`w-full h-[34px] rounded-l-md border px-2 text-sm ${
                                                isNA
                                                  ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                                  : locked
                                                    ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                                    : 'bg-white border-[#D1D5DB] text-[#111827]'
                                              }`}
                                            />
                                            <span className="h-[34px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">sqft</span>
                                          </div>
                                        </IndusBbgPrefillFieldWrapper>
                                      </td>
                                    );
                                  })}
                                </tr>
                              );
                            })}

                            {/* R065 Total Built-up Area */}
                            <tr className="bg-[#FCE7F3]/70 font-bold">
                              <td className="p-2 border-r border-[#E11D48]/30">Total Built-up Area</td>
                              {(['App', 'Act'] as const).map((side) => {
                                const key = side === 'App' ? 'indusBbgTotalAppBUA' : 'indusBbgTotalActBUA';
                                const editKey = `${key}EditOn`;
                                const tip =
                                  side === 'App'
                                    ? 'Auto calculating from SUM(8a Approved: Basement Floor + Ground Floor + First Floor + Second Floor)'
                                    : 'Auto calculating from SUM(8a Actual: Basement Floor + Ground Floor + First Floor + Second Floor)';
                                return (
                                  <td key={side} className={`p-2 space-y-1 ${side === 'App' ? 'border-r border-[#E11D48]/30' : ''}`}>
                                    <div className="flex justify-end">
                                      <IndusBbgEditSwitch
                                        checked={Boolean(fields[editKey])}
                                        onToggle={(n) => updateSection8({ [editKey]: n })}
                                        showReset={Boolean(fields[editKey])}
                                        onReset={() => updateSection8({ [editKey]: false })}
                                        disabled={isReadOnly}
                                      />
                                    </div>
                                    <IndusBbgPrefillFieldWrapper
                                      id={`indus-bbg-8a-tot-${side}`}
                                      locked={!fields[editKey] || isReadOnly}
                                      editOn={Boolean(fields[editKey])}
                                      tooltip={tip}
                                      showLockIcon={true}
                                    >
                                      <div className="flex items-center">
                                        <input
                                          id={`indus-bbg-8a-tot-${side}`}
                                          type="number"
                                          min={0}
                                          step="0.01"
                                          disabled={isReadOnly}
                                          readOnly={!fields[editKey]}
                                          value={fields[key] || ''}
                                          onChange={(e) => updateSection8({ [key]: e.target.value })}
                                          className={`w-full h-[34px] rounded-l-md border px-2 text-sm font-bold ${
                                            !fields[editKey]
                                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                              : 'bg-white border-[#16A34A] text-[#111827]'
                                          }`}
                                        />
                                        <span className="h-[34px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">sqft</span>
                                      </div>
                                    </IndusBbgPrefillFieldWrapper>
                                  </td>
                                );
                              })}
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* C15: Land Valuation — Light Violet (#D6BCFA / #7C3AED) */}
                    <div
                      className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                      style={{ backgroundColor: '#D6BCFA', border: '1px solid #7C3AED', borderLeftWidth: '4px' }}
                    >
                      <div className="text-sm font-bold uppercase tracking-wider border-b border-[#7C3AED]/40 pb-2">
                        Land Valuation (C15)
                      </div>
                      <div className="space-y-3">
                        {/* R066 Range Low/High */}
                        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-3 items-center">
                          <span className="text-xs sm:text-sm font-semibold">Prevailing Market Range/ Rate of Land in the locality</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <div className="flex items-center flex-1 min-w-[140px]">
                              <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                              <input
                                type="number"
                                min={0}
                                disabled={isReadOnly}
                                value={fields.indusBbgPrevailingLandLow || ''}
                                onChange={(e) => updateSection8({ indusBbgPrevailingLandLow: e.target.value })}
                                placeholder="Low"
                                className="w-full h-[36px] border border-[#D1D5DB] bg-white px-2 text-sm"
                              />
                              <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">/- to</span>
                            </div>
                            <div className="flex items-center flex-1 min-w-[160px]">
                              <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">@ Rs.</span>
                              <input
                                type="number"
                                min={0}
                                disabled={isReadOnly}
                                value={fields.indusBbgPrevailingLandHigh || ''}
                                onChange={(e) => updateSection8({ indusBbgPrevailingLandHigh: e.target.value })}
                                placeholder="High"
                                className={`w-full h-[36px] border bg-white px-2 text-sm ${
                                  section8Errors.indusBbgPrevailingLandHigh ? 'border-red-500' : 'border-[#D1D5DB]'
                                }`}
                              />
                              <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">
                                /- {fields.indusBbgLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sqft'}
                              </span>
                            </div>
                          </div>
                        </div>
                        {section8Errors.indusBbgPrevailingLandHigh && (
                          <p className="text-[11px] font-medium text-red-700">{section8Errors.indusBbgPrevailingLandHigh}</p>
                        )}

                        {/* R067 Adopted Rate + Unit Helper */}
                        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-3 items-start">
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                            <label htmlFor="indus-bbg-8a-rate" className="text-xs sm:text-sm font-semibold">
                              Land Rate adopted in Rs. (In Per Sqyds)
                            </label>
                            <IndusBbgEditSwitch
                              checked={Boolean(fields.indusBbgLandRateAdoptedEditOn)}
                              onToggle={(n) => updateSection8({ indusBbgLandRateAdoptedEditOn: n })}
                              showReset={Boolean(fields.indusBbgLandRateAdoptedEditOn)}
                              onReset={() => updateSection8({ indusBbgLandRateAdoptedEditOn: false })}
                              disabled={isReadOnly}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex-1 min-w-[160px]">
                                <IndusBbgPrefillFieldWrapper
                                  id="indus-bbg-8a-rate"
                                  locked={!fields.indusBbgLandRateAdoptedEditOn || isReadOnly}
                                  editOn={Boolean(fields.indusBbgLandRateAdoptedEditOn)}
                                  tooltip='Prefill from section 8a, "Prevailing Market Range/ Rate of Land in the locality (High)"'
                                  showLockIcon={true}
                                >
                                  <div className="flex items-center">
                                    <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                                    <input
                                      id="indus-bbg-8a-rate"
                                      type="number"
                                      min={0}
                                      disabled={isReadOnly}
                                      readOnly={!fields.indusBbgLandRateAdoptedEditOn}
                                      value={fields.indusBbgLandRateAdopted || ''}
                                      onChange={(e) => updateSection8({ indusBbgLandRateAdopted: e.target.value })}
                                      className={`w-full h-[36px] rounded-r-md border px-2 pr-8 text-sm ${
                                        !fields.indusBbgLandRateAdoptedEditOn
                                          ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                          : 'bg-white border-[#16A34A] text-[#111827]'
                                      }`}
                                    />
                                  </div>
                                </IndusBbgPrefillFieldWrapper>
                              </div>
                              <select
                                value={fields.indusBbgLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sq.ft'}
                                disabled={isReadOnly}
                                onChange={(e) => {
                                  const nextUnit = e.target.value as 'Per Sq.ft' | 'Per Sq.yd';
                                  const areaMin = Math.min(toNum0(fields.indusBbgValuationLandAreaApp), toNum0(fields.indusBbgValuationLandAreaAct));
                                  const rateN = toNum0(fields.indusBbgLandRateAdopted);
                                  const recalc = nextUnit === 'Per Sq.yd' ? Math.round((areaMin / 9) * rateN) : Math.round(areaMin * rateN);
                                  updateSection8({ indusBbgLandRateUnit: nextUnit });
                                  setMessage({
                                    text: `Unit switched to ${nextUnit} — Total Land Value recalculated to ${fmtIndusBbgRs(recalc)}`,
                                    type: 'success',
                                  });
                                  setTimeout(() => setMessage(null), 3500);
                                }}
                                className="h-[36px] rounded-md border border-[#D1D5DB] bg-white px-2.5 text-xs font-semibold text-[#111827]"
                              >
                                <option value="Per Sq.ft">Per Sq.ft</option>
                                <option value="Per Sq.yd">Per Sq.yd</option>
                              </select>
                            </div>
                            <p className="text-[11px] font-medium text-amber-950 bg-amber-100 border border-amber-400 rounded px-2 py-1">
                              Note: Source sheet label prints &quot;Per Sqyds&quot; while sample math multiplies directly in Sq.ft. Select <strong>Per Sq.yd</strong> only to apply ÷9 conversion.
                            </p>
                            {section8Warnings.landRateOutsideRange && (
                              <p className="text-[11px] font-medium text-amber-900">⚠ {section8Warnings.landRateOutsideRange}</p>
                            )}
                          </div>
                        </div>

                        {/* R068 Total Land value */}
                        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-3 items-center pt-1 border-t border-[#7C3AED]/30">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs sm:text-sm font-bold">Total Land value:</span>
                            <IndusBbgEditSwitch
                              checked={Boolean(fields.indusBbgTotalLandValueEditOn)}
                              onToggle={(n) => updateSection8({ indusBbgTotalLandValueEditOn: n })}
                              showReset={Boolean(fields.indusBbgTotalLandValueEditOn)}
                              onReset={() => updateSection8({ indusBbgTotalLandValueEditOn: false })}
                              disabled={isReadOnly}
                            />
                          </div>
                          <IndusBbgPrefillFieldWrapper
                            id="indus-bbg-8a-land-tot"
                            locked={!fields.indusBbgTotalLandValueEditOn || isReadOnly}
                            editOn={Boolean(fields.indusBbgTotalLandValueEditOn)}
                            tooltip={
                              fields.indusBbgLandRateUnit === 'Per Sq.yd'
                                ? 'Auto calculating from (min(8a "Land area" Approved, 8a "Land area" Actual) / 9) * 8a "Land Rate adopted in Rs. (In Per Sqyds)"'
                                : 'Auto calculating from min(8a "Land area" Approved, 8a "Land area" Actual) * 8a "Land Rate adopted in Rs. (In Per Sqyds)"'
                            }
                            showLockIcon={true}
                          >
                            <div className="flex items-center">
                              <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                              <input
                                id="indus-bbg-8a-land-tot"
                                type="number"
                                min={0}
                                disabled={isReadOnly}
                                readOnly={!fields.indusBbgTotalLandValueEditOn}
                                value={fields.indusBbgTotalLandValueNum ?? 0}
                                onChange={(e) => updateSection8({ indusBbgTotalLandValueNum: toNum0(e.target.value) })}
                                className={`w-full h-[36px] border px-2 pr-8 text-sm font-bold ${
                                  !fields.indusBbgTotalLandValueEditOn
                                    ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                    : 'bg-white border-[#16A34A] text-[#111827]'
                                }`}
                              />
                              <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                            </div>
                          </IndusBbgPrefillFieldWrapper>
                        </div>
                      </div>
                    </div>

                    {/* C16: Building value — Light Sky (#BAE6FD / #0284C7) */}
                    <div
                      className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                      style={{ backgroundColor: '#BAE6FD', border: '1px solid #0284C7', borderLeftWidth: '4px' }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#0284C7]/40 pb-2">
                        <span className="text-sm font-bold uppercase tracking-wider">Building value (as per approved area) (C16)</span>
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={fields.indusBbgUseLeastArea !== false}
                            disabled={isReadOnly}
                            onChange={(e) => updateSection8({ indusBbgUseLeastArea: e.target.checked })}
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A]"
                          />
                          <span>Use Least of (Approved, Actual) area per floor</span>
                        </label>
                      </div>

                      <div className="overflow-x-auto rounded-md border border-[#0284C7]/50 bg-white/80">
                        <table className="w-full text-left border-collapse min-w-[700px] text-xs">
                          <thead>
                            <tr className="bg-[#E0F2FE] border-b border-[#0284C7]/50 text-[11px] font-bold uppercase">
                              <th className="p-2 border-r border-[#0284C7]/30 w-[26%]">Floor</th>
                              <th className="p-2 border-r border-[#0284C7]/30 w-[26%]">Area (sqft)</th>
                              <th className="p-2 border-r border-[#0284C7]/30 w-[22%]">Rate (Per sqft)</th>
                              <th className="p-2 w-[26%]">Total (Rs.)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#0284C7]/30">
                            {(fields.indusBbgBldgValueRows || []).map((row: any, idx: number) => {
                              const updateRow = (patch: Record<string, any>) => {
                                const copy = [...(fields.indusBbgBldgValueRows || [])];
                                copy[idx] = { ...copy[idx], ...patch };
                                updateSection8({ indusBbgBldgValueRows: copy });
                              };
                              const areaNA = Boolean(row.areaNA);
                              const useLeast = fields.indusBbgUseLeastArea !== false;
                              const areaTip = useLeast
                                ? `Auto calculating from min(8a "${row.desc}" Approved, 8a "${row.desc}" Actual)`
                                : `Prefill from section 8a, "${row.desc} - Approved Area (As per Bylaws/Plan)"`;
                              return (
                                <tr key={`bldg-${row.desc}-${idx}`}>
                                  <td className="p-2 border-r border-[#0284C7]/30 font-semibold">{row.desc}</td>
                                  <td className="p-2 border-r border-[#0284C7]/30 space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      {!areaNA && (
                                        <IndusBbgEditSwitch
                                          checked={Boolean(row.areaEditOn)}
                                          onToggle={(n) => updateRow({ areaEditOn: n })}
                                          showReset={Boolean(row.areaEditOn)}
                                          onReset={() => updateRow({ areaEditOn: false })}
                                          disabled={isReadOnly}
                                        />
                                      )}
                                      <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer ml-auto">
                                        <input
                                          type="checkbox"
                                          checked={areaNA}
                                          disabled={isReadOnly}
                                          onChange={(e) => updateRow({ areaNA: e.target.checked, areaEditOn: false })}
                                          className="w-3 h-3"
                                        />
                                        <span>N.A.</span>
                                      </label>
                                    </div>
                                    <IndusBbgPrefillFieldWrapper
                                      id={`indus-bbg-8a-barea-${idx}`}
                                      locked={!areaNA && (!row.areaEditOn || isReadOnly)}
                                      editOn={!areaNA && Boolean(row.areaEditOn)}
                                      tooltip={areaNA ? '' : areaTip}
                                      showLockIcon={!areaNA}
                                    >
                                      <input
                                        id={`indus-bbg-8a-barea-${idx}`}
                                        type="number"
                                        min={0}
                                        step="0.01"
                                        disabled={isReadOnly || areaNA}
                                        readOnly={!areaNA && !row.areaEditOn}
                                        value={areaNA ? '' : row.area || ''}
                                        placeholder={areaNA ? 'N.A.' : '0.00'}
                                        onChange={(e) => updateRow({ area: e.target.value })}
                                        className={`w-full h-[34px] rounded-md border px-2 pr-8 text-sm ${
                                          areaNA
                                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]'
                                            : !row.areaEditOn
                                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                              : 'bg-white border-[#16A34A] text-[#111827]'
                                        }`}
                                      />
                                    </IndusBbgPrefillFieldWrapper>
                                  </td>
                                  <td className="p-2 border-r border-[#0284C7]/30 align-bottom">
                                    <div className="flex items-center">
                                      <span className="h-[34px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                                      <input
                                        type="number"
                                        min={0}
                                        disabled={isReadOnly || areaNA}
                                        value={areaNA ? '' : row.rate || ''}
                                        placeholder="0"
                                        onChange={(e) => updateRow({ rate: e.target.value })}
                                        className={`w-full h-[34px] rounded-r-md border px-2 text-sm ${
                                          areaNA ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]' : 'bg-white border-[#D1D5DB] text-[#111827]'
                                        }`}
                                      />
                                    </div>
                                  </td>
                                  <td className="p-2 space-y-1">
                                    {!areaNA && (
                                      <div className="flex justify-end">
                                        <IndusBbgEditSwitch
                                          checked={Boolean(row.totalEditOn)}
                                          onToggle={(n) => updateRow({ totalEditOn: n })}
                                          showReset={Boolean(row.totalEditOn)}
                                          onReset={() => updateRow({ totalEditOn: false })}
                                          disabled={isReadOnly}
                                        />
                                      </div>
                                    )}
                                    <IndusBbgPrefillFieldWrapper
                                      id={`indus-bbg-8a-btot-${idx}`}
                                      locked={!areaNA && (!row.totalEditOn || isReadOnly)}
                                      editOn={!areaNA && Boolean(row.totalEditOn)}
                                      tooltip={areaNA ? '' : `Auto calculating from 8a Building "${row.desc} Area" * 8a Building "${row.desc} Rate (Per sqft)"`}
                                      showLockIcon={!areaNA}
                                    >
                                      <input
                                        id={`indus-bbg-8a-btot-${idx}`}
                                        type="number"
                                        min={0}
                                        disabled={isReadOnly || areaNA}
                                        readOnly={!areaNA && !row.totalEditOn}
                                        value={areaNA ? '' : row.total || ''}
                                        placeholder={areaNA ? 'N.A.' : '0'}
                                        onChange={(e) => updateRow({ total: e.target.value })}
                                        className={`w-full h-[34px] rounded-md border px-2 pr-8 text-sm font-semibold ${
                                          areaNA
                                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]'
                                            : !row.totalEditOn
                                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                              : 'bg-white border-[#16A34A] text-[#111827]'
                                        }`}
                                      />
                                    </IndusBbgPrefillFieldWrapper>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* C17: Construction & FMV Summary — Light Emerald (#A7F3D0 / #059669) */}
                    <div
                      className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                      style={{ backgroundColor: '#A7F3D0', border: '1px solid #059669', borderLeftWidth: '4px' }}
                    >
                      <div className="text-sm font-bold uppercase tracking-wider border-b border-[#059669]/40 pb-2">
                        Construction &amp; FMV Summary (C17)
                      </div>

                      {/* R073 Total Construction */}
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 items-center">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-semibold">Total Construction:</span>
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgTotalConstructionValEditOn)}
                            onToggle={(n) => updateSection8({ indusBbgTotalConstructionValEditOn: n })}
                            showReset={Boolean(fields.indusBbgTotalConstructionValEditOn)}
                            onReset={() => updateSection8({ indusBbgTotalConstructionValEditOn: false })}
                            disabled={isReadOnly}
                          />
                        </div>
                        <IndusBbgPrefillFieldWrapper
                          id="indus-bbg-8a-const-tot"
                          locked={!fields.indusBbgTotalConstructionValEditOn || isReadOnly}
                          editOn={Boolean(fields.indusBbgTotalConstructionValEditOn)}
                          tooltip="Auto calculating from SUM(8a Building value: Basement Floor Total + Ground Floor Total + First/Second Floor Total)"
                          showLockIcon={true}
                        >
                          <div className="flex items-center">
                            <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                            <input
                              id="indus-bbg-8a-const-tot"
                              type="number"
                              min={0}
                              disabled={isReadOnly}
                              readOnly={!fields.indusBbgTotalConstructionValEditOn}
                              value={fields.indusBbgTotalConstructionValNum ?? 0}
                              onChange={(e) => updateSection8({ indusBbgTotalConstructionValNum: toNum0(e.target.value) })}
                              className={`w-full h-[36px] border px-2 pr-8 text-sm font-semibold ${
                                !fields.indusBbgTotalConstructionValEditOn ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]' : 'bg-white border-[#16A34A] text-[#111827]'
                              }`}
                            />
                            <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                          </div>
                        </IndusBbgPrefillFieldWrapper>
                      </div>

                      {/* R074 Depreciation considered */}
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 items-start">
                        <div className="space-y-1">
                          <span className="text-xs sm:text-sm font-semibold block">Depreciation considered (on building value)</span>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(fields.indusBbgDepSuggestFromAge)}
                                disabled={isReadOnly || Boolean(fields.indusBbgDepreciationNA)}
                                onChange={(e) => updateSection8({ indusBbgDepSuggestFromAge: e.target.checked, indusBbgDepreciationPctEditOn: false })}
                                className="w-3.5 h-3.5"
                              />
                              <span>Suggest % from 5.Q Age</span>
                            </label>
                            <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(fields.indusBbgDepreciationNA)}
                                disabled={isReadOnly}
                                onChange={(e) => updateSection8({ indusBbgDepreciationNA: e.target.checked, indusBbgDepreciationPctEditOn: false, indusBbgDepreciatedConstValEditOn: false })}
                                className="w-3.5 h-3.5"
                              />
                              <span>N.A.</span>
                            </label>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            {!fields.indusBbgDepreciationNA && fields.indusBbgDepSuggestFromAge && (
                              <div className="flex justify-end">
                                <IndusBbgEditSwitch
                                  checked={Boolean(fields.indusBbgDepreciationPctEditOn)}
                                  onToggle={(n) => updateSection8({ indusBbgDepreciationPctEditOn: n })}
                                  showReset={Boolean(fields.indusBbgDepreciationPctEditOn)}
                                  onReset={() => updateSection8({ indusBbgDepreciationPctEditOn: false })}
                                  disabled={isReadOnly}
                                />
                              </div>
                            )}
                            <IndusBbgPrefillFieldWrapper
                              id="indus-bbg-8a-dep-pct"
                              locked={!fields.indusBbgDepreciationNA && Boolean(fields.indusBbgDepSuggestFromAge) && !fields.indusBbgDepreciationPctEditOn}
                              editOn={!fields.indusBbgDepreciationNA && Boolean(fields.indusBbgDepSuggestFromAge) && Boolean(fields.indusBbgDepreciationPctEditOn)}
                              tooltip={!fields.indusBbgDepreciationNA && fields.indusBbgDepSuggestFromAge ? `Auto calculating from round((5.Q "Age of Property" / ${getStructureBaseLife(fields.indusBbgTypeOfStructure || '')}) * 100, 2)` : ''}
                              showLockIcon={!fields.indusBbgDepreciationNA && Boolean(fields.indusBbgDepSuggestFromAge)}
                            >
                              <div className="flex items-center">
                                <input
                                  id="indus-bbg-8a-dep-pct"
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.01"
                                  disabled={isReadOnly || Boolean(fields.indusBbgDepreciationNA)}
                                  readOnly={!fields.indusBbgDepreciationNA && Boolean(fields.indusBbgDepSuggestFromAge) && !fields.indusBbgDepreciationPctEditOn}
                                  value={fields.indusBbgDepreciationNA ? '' : fields.indusBbgDepreciationPct}
                                  placeholder={fields.indusBbgDepreciationNA ? 'N.A.' : '0'}
                                  onChange={(e) => updateSection8({ indusBbgDepreciationPct: e.target.value })}
                                  className={`w-full h-[36px] rounded-l-md border px-2 text-sm ${
                                    fields.indusBbgDepreciationNA ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]' : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  }`}
                                />
                                <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">%</span>
                              </div>
                            </IndusBbgPrefillFieldWrapper>
                            {!fields.indusBbgDepreciationNA && (
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={fields.indusBbgDepreciationBasisNote || ''}
                                onChange={(e) => updateSection8({ indusBbgDepreciationBasisNote: e.target.value })}
                                placeholder="Basis note e.g. (average cost)"
                                className="w-full h-[30px] rounded border border-[#D1D5DB] bg-white px-2 text-xs text-[#111827]"
                              />
                            )}
                          </div>
                          <div className="space-y-1">
                            {!fields.indusBbgDepreciationNA && (
                              <div className="flex justify-end">
                                <IndusBbgEditSwitch
                                  checked={Boolean(fields.indusBbgDepreciatedConstValEditOn)}
                                  onToggle={(n) => updateSection8({ indusBbgDepreciatedConstValEditOn: n })}
                                  showReset={Boolean(fields.indusBbgDepreciatedConstValEditOn)}
                                  onReset={() => updateSection8({ indusBbgDepreciatedConstValEditOn: false })}
                                  disabled={isReadOnly}
                                />
                              </div>
                            )}
                            <IndusBbgPrefillFieldWrapper
                              id="indus-bbg-8a-after-dep"
                              locked={!fields.indusBbgDepreciationNA && !fields.indusBbgDepreciatedConstValEditOn}
                              editOn={!fields.indusBbgDepreciationNA && Boolean(fields.indusBbgDepreciatedConstValEditOn)}
                              tooltip={!fields.indusBbgDepreciationNA ? 'Auto calculating from 8a "Total Construction:" * (1 - (8a "Depreciation %" / 100))' : ''}
                              showLockIcon={!fields.indusBbgDepreciationNA}
                            >
                              <div className="flex items-center">
                                <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                                <input
                                  id="indus-bbg-8a-after-dep"
                                  type="number"
                                  min={0}
                                  disabled={isReadOnly || Boolean(fields.indusBbgDepreciationNA)}
                                  readOnly={!fields.indusBbgDepreciationNA && !fields.indusBbgDepreciatedConstValEditOn}
                                  value={fields.indusBbgDepreciationNA ? '' : fields.indusBbgDepreciatedConstValNum ?? 0}
                                  placeholder={fields.indusBbgDepreciationNA ? 'N.A.' : '0'}
                                  onChange={(e) => updateSection8({ indusBbgDepreciatedConstValNum: toNum0(e.target.value) })}
                                  className={`w-full h-[36px] border px-2 pr-8 text-sm ${
                                    fields.indusBbgDepreciationNA ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]' : !fields.indusBbgDepreciatedConstValEditOn ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]' : 'bg-white border-[#16A34A] text-[#111827]'
                                  }`}
                                />
                                <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                              </div>
                            </IndusBbgPrefillFieldWrapper>
                            {!fields.indusBbgDepreciationNA && (
                              <span className="inline-block text-[10px] font-medium text-[#374151]">
                                - {fmtIndusBbgRs(fields.indusBbgDepreciationDeductedNum || 0)} deducted
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* R075 Total value of construction (after depreciated) */}
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 items-center">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold">Total value of construction (after depreciated)</span>
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgFinalConstValEditOn)}
                            onToggle={(n) => updateSection8({ indusBbgFinalConstValEditOn: n })}
                            showReset={Boolean(fields.indusBbgFinalConstValEditOn)}
                            onReset={() => updateSection8({ indusBbgFinalConstValEditOn: false })}
                            disabled={isReadOnly}
                          />
                        </div>
                        <IndusBbgPrefillFieldWrapper
                          id="indus-bbg-8a-final-const"
                          locked={!fields.indusBbgFinalConstValEditOn || isReadOnly}
                          editOn={Boolean(fields.indusBbgFinalConstValEditOn)}
                          tooltip={
                            fields.indusBbgDepreciationNA
                              ? 'Auto calculating from (R074 == "N.A." ? R073 "Total Construction:" : R074 "Value After Depreciation")'
                              : 'Prefill from section 8a, "Depreciation considered (on building value) - Value After Depreciation"'
                          }
                          showLockIcon={true}
                        >
                          <div className="flex items-center">
                            <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                            <input
                              id="indus-bbg-8a-final-const"
                              type="number"
                              min={0}
                              disabled={isReadOnly}
                              readOnly={!fields.indusBbgFinalConstValEditOn}
                              value={fields.indusBbgFinalConstValNum ?? 0}
                              onChange={(e) => updateSection8({ indusBbgFinalConstValNum: toNum0(e.target.value) })}
                              className={`w-full h-[36px] border px-2 pr-8 text-sm font-bold ${
                                !fields.indusBbgFinalConstValEditOn ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]' : 'bg-white border-[#16A34A] text-[#111827]'
                              }`}
                            />
                            <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                          </div>
                        </IndusBbgPrefillFieldWrapper>
                      </div>

                      {/* R076 Fair market value (Land & Building) */}
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 items-center pt-2 border-t border-[#059669]/40">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold">Fair market value of the property (Land &amp; Building):</span>
                          <IndusBbgEditSwitch
                            checked={Boolean(fields.indusBbgTotalFMV8aEditOn)}
                            onToggle={(n) => updateSection8({ indusBbgTotalFMV8aEditOn: n })}
                            showReset={Boolean(fields.indusBbgTotalFMV8aEditOn)}
                            onReset={() => updateSection8({ indusBbgTotalFMV8aEditOn: false })}
                            disabled={isReadOnly}
                          />
                        </div>
                        <div className="space-y-1">
                          <IndusBbgPrefillFieldWrapper
                            id="indus-bbg-8a-fmv"
                            locked={!fields.indusBbgTotalFMV8aEditOn || isReadOnly}
                            editOn={Boolean(fields.indusBbgTotalFMV8aEditOn)}
                            tooltip='Auto calculating from 8a "Total Land value:" + 8a "Total value of construction (after depreciated)"'
                            showLockIcon={true}
                          >
                            <div className="flex items-center">
                              <span className="h-[40px] px-2.5 inline-flex items-center rounded-l-md border border-r-0 border-[#059669] bg-white text-xs font-bold">Rs.</span>
                              <input
                                id="indus-bbg-8a-fmv"
                                type="number"
                                min={0}
                                disabled={isReadOnly}
                                readOnly={!fields.indusBbgTotalFMV8aEditOn}
                                value={fields.indusBbgTotalFMV8aNum ?? 0}
                                onChange={(e) => updateSection8({ indusBbgTotalFMV8aNum: toNum0(e.target.value) })}
                                className={`w-full h-[40px] border px-3 pr-9 text-base font-extrabold ${
                                  !fields.indusBbgTotalFMV8aEditOn ? 'bg-[#F9FAFB] border-[#059669] text-[#065F46]' : 'bg-white border-[#16A34A] text-[#111827]'
                                }`}
                              />
                              <span className="h-[40px] px-2.5 inline-flex items-center rounded-r-md border border-l-0 border-[#059669] bg-white text-xs font-bold">/-</span>
                            </div>
                          </IndusBbgPrefillFieldWrapper>
                          <p className="text-[11px] font-semibold italic text-[#065F46]">
                            {rupeesInWords(fields.indusBbgTotalFMV8aNum || 0)}
                          </p>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* ───────── SUB-SECTION 8b ───────── */}
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 px-1">
                  <span className="text-sm font-bold text-[#111827]">
                    b. Area details &amp; deviations (Flat /Shop)
                  </span>
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#374151] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(fields.indusBbg8bNA)}
                      disabled={isReadOnly}
                      onChange={(e) => updateSection8({ indusBbg8bNA: e.target.checked })}
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>Mark entire 8b as N.A.</span>
                  </label>
                </div>

                {fields.indusBbg8bNA ? (
                  <div className="rounded-lg border border-[#D1D5DB] bg-[#F3F4F6] p-4 text-sm text-[#6B7280] font-medium">
                    Sub-section 8b is marked as N.A. (Declaration (4) routes to 8a).
                  </div>
                ) : (
                  <div className="space-y-4">
                    {/* C18: Flat / Shop Area & Value Table — Light Fuchsia (#F5D0FE / #C026D3) */}
                    <div
                      className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                      style={{ backgroundColor: '#F5D0FE', border: '1px solid #C026D3', borderLeftWidth: '4px' }}
                    >
                      <div className="text-sm font-bold uppercase tracking-wider border-b border-[#C026D3]/40 pb-2">
                        Flat / Shop Area &amp; Value Table (C18)
                      </div>
                      <div className="overflow-x-auto rounded-md border border-[#C026D3]/50 bg-white/80">
                        <table className="w-full text-left border-collapse min-w-[680px] text-xs">
                          <thead>
                            <tr className="bg-[#FAE8FF] border-b border-[#C026D3]/50 text-[11px] font-bold uppercase">
                              <th className="p-2 border-r border-[#C026D3]/30 w-[34%]">Item</th>
                              <th className="p-2 border-r border-[#C026D3]/30 w-[33%]">As per approved Plan</th>
                              <th className="p-2 w-[33%]">Actual area (as observed/measured)</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#C026D3]/30">
                            {(
                              [
                                { label: 'Land Area/UDS (wherever possible)', app: 'indusBbgFlatApp_UDS', act: 'indusBbgFlatAct_UDS', unit: 'sqft', allowNA: true },
                                { label: 'Built up area (mandatory as per actual measurement)', app: 'indusBbgFlatApp_BUA', act: 'indusBbgFlatAct_BUA', unit: 'sqft', allowNA: true, actRequired: true },
                                { label: 'Terrace Area', app: 'indusBbgFlatApp_Terrace', act: 'indusBbgFlatAct_Terrace', unit: 'sqft', allowNA: true },
                                { label: 'Super Built up/Saleable area', app: 'indusBbgFlatApp_SBUA', act: 'indusBbgFlatAct_SBUA', unit: 'sqft', allowNA: true },
                                { label: 'Prevailing Market rate', app: 'indusBbgFlatRateApp', act: 'indusBbgFlatRateAct', unit: 'Rs./sqft', allowNA: true },
                                { label: 'Amenities cost', app: 'indusBbgFlatAmenitiesApp', act: 'indusBbgFlatAmenitiesAct', unit: 'Rs.', allowNA: true },
                              ] as const
                            ).map((r) => (
                              <tr key={r.app}>
                                <td className="p-2 border-r border-[#C026D3]/30 font-semibold">{r.label}</td>
                                {(['app', 'act'] as const).map((side) => {
                                  const key = r[side];
                                  const naKey = `${key}NA`;
                                  const hideNA = side === 'act' && (r as any).actRequired;
                                  const isNA = !hideNA && Boolean(fields[naKey]);
                                  return (
                                    <td key={side} className={`p-2 space-y-1 ${side === 'app' ? 'border-r border-[#C026D3]/30' : ''}`}>
                                      {!hideNA && (
                                        <div className="flex justify-end">
                                          <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer">
                                            <input
                                              type="checkbox"
                                              checked={isNA}
                                              disabled={isReadOnly}
                                              onChange={(e) => updateSection8({ [naKey]: e.target.checked, [key]: e.target.checked ? '' : fields[key] })}
                                              className="w-3 h-3"
                                            />
                                            <span>N.A.</span>
                                          </label>
                                        </div>
                                      )}
                                      <input
                                        type="number"
                                        min={0}
                                        disabled={isReadOnly || isNA}
                                        value={isNA ? '' : fields[key] || ''}
                                        placeholder={isNA ? 'N.A.' : r.unit}
                                        onChange={(e) => updateSection8({ [key]: e.target.value })}
                                        className={`w-full h-[34px] rounded-md border px-2 text-sm ${
                                          isNA ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]' : 'bg-white border-[#D1D5DB] text-[#111827]'
                                        } ${hideNA && section8Errors.indusBbgFlatAct_BUA ? 'border-red-500 ring-1 ring-red-400' : ''}`}
                                      />
                                      {hideNA && section8Errors.indusBbgFlatAct_BUA && (
                                        <p className="text-[10px] font-medium text-red-700">{section8Errors.indusBbgFlatAct_BUA}</p>
                                      )}
                                    </td>
                                  );
                                })}
                              </tr>
                            ))}

                            {/* R084 Flat/Shop/ value (auto-calc) */}
                            <tr>
                              <td className="p-2 border-r border-[#C026D3]/30 font-semibold">Flat/Shop/ value (as per approved area)</td>
                              {(['App', 'Act'] as const).map((side) => {
                                const key = `indusBbgFlatVal${side}`;
                                const editKey = `${key}EditOn`;
                                return (
                                  <td key={side} className={`p-2 space-y-1 ${side === 'App' ? 'border-r border-[#C026D3]/30' : ''}`}>
                                    <div className="flex justify-end">
                                      <IndusBbgEditSwitch
                                        checked={Boolean(fields[editKey])}
                                        onToggle={(n) => updateSection8({ [editKey]: n })}
                                        showReset={Boolean(fields[editKey])}
                                        onReset={() => updateSection8({ [editKey]: false })}
                                        disabled={isReadOnly}
                                      />
                                    </div>
                                    <IndusBbgPrefillFieldWrapper
                                      id={`indus-bbg-8b-val-${side}`}
                                      locked={!fields[editKey]}
                                      editOn={Boolean(fields[editKey])}
                                      tooltip={`Auto calculating from (8b "Super Built up/Saleable area" ${side === 'App' ? 'Approved' : 'Actual'} || 8b "Built up area" ${side === 'App' ? 'Approved' : 'Actual'}) * 8b "Prevailing Market rate" ${side === 'App' ? 'Approved' : 'Actual'}`}
                                      showLockIcon={true}
                                    >
                                      <input
                                        id={`indus-bbg-8b-val-${side}`}
                                        type="number"
                                        min={0}
                                        disabled={isReadOnly}
                                        readOnly={!fields[editKey]}
                                        value={fields[key] || 0}
                                        onChange={(e) => updateSection8({ [key]: e.target.value })}
                                        className={`w-full h-[34px] rounded-md border px-2 pr-8 text-sm font-semibold ${
                                          !fields[editKey] ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]' : 'bg-white border-[#16A34A] text-[#111827]'
                                        }`}
                                      />
                                    </IndusBbgPrefillFieldWrapper>
                                  </td>
                                );
                              })}
                            </tr>

                            {/* R085 Terrace value + rate helper */}
                            <tr>
                              <td className="p-2 border-r border-[#C026D3]/30 space-y-1">
                                <div className="font-semibold">Terrace</div>
                                <input
                                  type="number"
                                  min={0}
                                  disabled={isReadOnly}
                                  value={fields.indusBbgFlatTerraceRate || ''}
                                  onChange={(e) => updateSection8({ indusBbgFlatTerraceRate: e.target.value })}
                                  placeholder="Adopted Terrace Rate (Rs./sqft)"
                                  className="w-full h-[30px] rounded border border-[#D1D5DB] bg-white px-2 text-xs"
                                />
                              </td>
                              <td className="p-2 border-r border-[#C026D3]/30">
                                <input type="text" readOnly value={fields.indusBbgFlatApp_TerraceNA ? 'N.A.' : fields.indusBbgFlatTerrValApp || '0'} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-sm" />
                              </td>
                              <td className="p-2">
                                <input type="text" readOnly value={fields.indusBbgFlatAct_TerraceNA ? 'N.A.' : fields.indusBbgFlatTerrValAct || '0'} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-sm" />
                              </td>
                            </tr>

                            {/* R087 Depreciation */}
                            <tr>
                              <td className="p-2 border-r border-[#C026D3]/30 font-semibold">
                                Depreciation considered (on building value)
                                <label className="ml-2 inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer">
                                  <input type="checkbox" checked={Boolean(fields.indusBbgFlatDepNA)} disabled={isReadOnly} onChange={(e) => updateSection8({ indusBbgFlatDepNA: e.target.checked })} className="w-3 h-3" />
                                  <span>N.A.</span>
                                </label>
                              </td>
                              <td className="p-2 border-r border-[#C026D3]/30">
                                <input type="number" min={0} max={100} disabled={isReadOnly || Boolean(fields.indusBbgFlatDepNA)} value={fields.indusBbgFlatDepNA ? '' : fields.indusBbgFlatDepPct} placeholder="% (0–100)" onChange={(e) => updateSection8({ indusBbgFlatDepPct: e.target.value })} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-white px-2 text-sm" />
                              </td>
                              <td className="p-2">
                                <input type="text" readOnly value={fields.indusBbgFlatDepNA ? 'N.A.' : fields.indusBbgFlatDepAmt || '0'} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-sm" />
                              </td>
                            </tr>
                          </tbody>
                        </table>
                      </div>
                    </div>

                    {/* C19: Flat / Shop FMV Summary — Light Peach (#FBD3B6 / #EA580C) */}
                    <div
                      className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                      style={{ backgroundColor: '#FBD3B6', border: '1px solid #EA580C', borderLeftWidth: '4px' }}
                    >
                      <div className="text-sm font-bold uppercase tracking-wider border-b border-[#EA580C]/40 pb-2">
                        Flat / Shop FMV Summary (C19)
                      </div>
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                        <div className="rounded bg-white/80 border border-[#EA580C]/40 p-3">
                          <span className="text-xs font-semibold text-[#374151] block">Fair market value of the Flat Rs.</span>
                          <span className="text-base font-bold text-[#111827]">{fields.indusBbgFlatFMV}</span>
                        </div>
                        <div className="rounded bg-white/80 border border-[#EA580C]/40 p-3">
                          <span className="text-xs font-semibold text-[#374151] block">Fair market value of the Terrace Rs.</span>
                          <span className="text-base font-bold text-[#111827]">{fields.indusBbgTerraceFMV}</span>
                        </div>
                      </div>
                      <div className="rounded bg-white/90 border border-[#EA580C] p-3 flex flex-wrap justify-between items-center gap-2">
                        <span className="text-sm font-extrabold">Fair market value of the property Rs.</span>
                        <div className="text-right">
                          <div className="text-lg font-extrabold text-[#9A3412]">{fields.indusBbgPropertyFMVFlat}</div>
                          <div className="text-[11px] font-medium italic text-[#7C2D12]">{rupeesInWords(fields.indusBbgPropertyFMVFlatNum || 0)}</div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* C20: c. Remarks — Light Lavender (#E6E6FA / #818CF8) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-2"
                style={{ backgroundColor: '#E6E6FA', border: '1px solid #818CF8', borderLeftWidth: '4px' }}
              >
                <div className="flex items-center justify-between gap-2 border-b border-[#818CF8]/40 pb-2">
                  <label htmlFor="indus-bbg-8c-remarks" className="text-sm font-bold text-[#111827]">
                    c. Remarks
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(fields.indusBbgValuationRemarksNA)}
                      disabled={isReadOnly}
                      onChange={(e) =>
                        updateSection8({
                          indusBbgValuationRemarksNA: e.target.checked,
                          indusBbgValuationRemarks: e.target.checked ? 'NA' : '',
                        })
                      }
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>N.A.</span>
                  </label>
                </div>
                <IndusBbgAutoTextarea
                  id="indus-bbg-8c-remarks"
                  ariaLabel="Valuation Remarks"
                  minRows={2}
                  value={fields.indusBbgValuationRemarksNA ? 'NA' : fields.indusBbgValuationRemarks || ''}
                  disabled={isReadOnly || Boolean(fields.indusBbgValuationRemarksNA)}
                  placeholder="Enter valuation remarks (e.g. extra ACC roofing details)"
                  onChange={(val) => updateSection8({ indusBbgValuationRemarks: val })}
                  className={
                    fields.indusBbgValuationRemarksNA
                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                      : 'bg-white border-[#D1D5DB] text-[#111827]'
                  }
                />
              </div>
            </div>
          </Section>

          {/* Section 9: SPECIFIC DETAILS OF DEVIATION AT SITE (Containers C21 & C22) */}
          <Section id="section-9" title="Deviation Details" number={9}>
            <div className="space-y-5">
              {/* Container C21: Deviation Table — Light Sage (#D8ECDC / #4D9B6A) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-3"
                style={{ backgroundColor: '#D8ECDC', border: '1px solid #4D9B6A', borderLeftWidth: '4px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#4D9B6A]/40 pb-2">
                  <span className="text-sm font-bold uppercase tracking-wider text-[#111827]">
                    SPECIFIC DETAILS OF DEVIATION AT SITE
                  </span>
                  {fields.indusBbgValuationMode === 'flat' && (
                    <span className="text-[11px] font-semibold text-amber-900 bg-amber-100 border border-amber-400 rounded px-2 py-0.5">
                      Valuation Mode is 8b (Flat/Shop) — enter manually or mark inapplicable rows N.A.
                    </span>
                  )}
                </div>

                <div className="overflow-x-auto rounded-md border border-[#4D9B6A]/60 bg-white/85">
                  <table className="w-full text-left border-collapse min-w-[820px] text-xs">
                    <thead>
                      <tr className="bg-[#E6F4EA] border-b border-[#4D9B6A]/60 text-[11px] font-bold uppercase text-[#111827]">
                        <th className="p-2 border-r border-[#4D9B6A]/40 w-[26%]">Detail</th>
                        <th className="p-2 border-r border-[#4D9B6A]/40 w-[18%] text-center">As Per Approved</th>
                        <th className="p-2 border-r border-[#4D9B6A]/40 w-[18%] text-center">As per Site</th>
                        <th className="p-2 border-r border-[#4D9B6A]/40 w-[19%] text-center">Deviation in Sqft</th>
                        <th className="p-2 w-[19%] text-center">Percentage of deviation</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#4D9B6A]/40">
                      {(fields.indusBbgDeviationRows || []).map((d: any, idx: number) => {
                        const updateDevRow = (patch: Record<string, any>) => {
                          const copy = [...(fields.indusBbgDeviationRows || [])];
                          copy[idx] = { ...copy[idx], ...patch };
                          updateSection9({ indusBbgDeviationRows: copy });
                        };
                        const isCount = d.kind === 'count';
                        const isSyncedApp = d.sourceKind === 'land_8a' || d.sourceKind === 'total_bua_8a' || d.sourceKind === 'floor_8a';
                        const isSyncedSite = isSyncedApp || d.sourceKind === 'floors_5m';
                        const rowNA = Boolean(d.rowNA);
                        const devMeta = calcDevVal(d.app, d.site, d.kind);
                        const devColor =
                          rowNA || isCount
                            ? 'text-[#111827]'
                            : devMeta.devNum < 0
                              ? 'text-amber-700 font-semibold'
                              : devMeta.devNum > 0
                                ? 'text-red-700 font-semibold'
                                : 'text-[#111827]';

                        return (
                          <tr key={`${d.detail}-${idx}`} className={rowNA ? 'bg-[#F3F4F6]/80 align-top' : 'align-top'}>
                            <td className="p-2 border-r border-[#4D9B6A]/40 font-semibold">
                              <div className="flex items-center justify-between gap-2">
                                <span>{d.detail}</span>
                                {(['Basement', 'Ground Floor', 'First Floor', 'Second Floor', 'FSI', 'Plot Coverage'].includes(d.detail) || d.floorIdx >= 0) && (
                                  <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={rowNA}
                                      disabled={isReadOnly}
                                      onChange={(e) => updateDevRow({ rowNA: e.target.checked, appEditOn: false, siteEditOn: false, devEditOn: false, pctEditOn: false })}
                                      className="w-3 h-3"
                                    />
                                    <span>N.A.</span>
                                  </label>
                                )}
                              </div>
                            </td>

                            {/* As Per Approved */}
                            <td className="p-2 border-r border-[#4D9B6A]/40 space-y-1">
                              {!rowNA && isSyncedApp && fields.indusBbgValuationMode !== 'flat' && (
                                <div className="flex justify-end">
                                  <IndusBbgEditSwitch
                                    checked={Boolean(d.appEditOn)}
                                    onToggle={(n) => updateDevRow({ appEditOn: n })}
                                    showReset={Boolean(d.appEditOn)}
                                    onReset={() => updateDevRow({ appEditOn: false })}
                                    disabled={isReadOnly}
                                  />
                                </div>
                              )}
                              <IndusBbgPrefillFieldWrapper
                                id={`indus-bbg-9-app-${idx}`}
                                locked={!rowNA && isSyncedApp && fields.indusBbgValuationMode !== 'flat' && !d.appEditOn}
                                editOn={!rowNA && isSyncedApp && Boolean(d.appEditOn)}
                                tooltip={isSyncedApp ? `Prefill from section 8a, "${d.detail} - Approved Area"` : ''}
                                showLockIcon={!rowNA && isSyncedApp && fields.indusBbgValuationMode !== 'flat'}
                              >
                                <input
                                  id={`indus-bbg-9-app-${idx}`}
                                  type="text"
                                  disabled={isReadOnly || rowNA}
                                  readOnly={!rowNA && isSyncedApp && fields.indusBbgValuationMode !== 'flat' && !d.appEditOn}
                                  value={rowNA ? 'N.A.' : d.app}
                                  onChange={(e) => updateDevRow({ app: e.target.value })}
                                  className={`w-full h-[32px] rounded border px-2 text-xs text-center ${
                                    rowNA
                                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]'
                                      : isSyncedApp && fields.indusBbgValuationMode !== 'flat' && !d.appEditOn
                                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                        : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  }`}
                                />
                              </IndusBbgPrefillFieldWrapper>
                            </td>

                            {/* As per Site */}
                            <td className="p-2 border-r border-[#4D9B6A]/40 space-y-1">
                              {!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusBbgValuationMode !== 'flat') && (
                                <div className="flex justify-end">
                                  <IndusBbgEditSwitch
                                    checked={Boolean(d.siteEditOn)}
                                    onToggle={(n) => updateDevRow({ siteEditOn: n })}
                                    showReset={Boolean(d.siteEditOn)}
                                    onReset={() => updateDevRow({ siteEditOn: false })}
                                    disabled={isReadOnly}
                                  />
                                </div>
                              )}
                              <IndusBbgPrefillFieldWrapper
                                id={`indus-bbg-9-site-${idx}`}
                                locked={!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusBbgValuationMode !== 'flat') && !d.siteEditOn}
                                editOn={!rowNA && isSyncedSite && Boolean(d.siteEditOn)}
                                tooltip={
                                  d.sourceKind === 'floors_5m'
                                    ? 'Auto calculating from COUNT(5.M active/checked floor rows)'
                                    : isSyncedApp
                                      ? `Prefill from section 8a, "${d.detail} - Actual area"`
                                      : ''
                                }
                                showLockIcon={!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusBbgValuationMode !== 'flat')}
                              >
                                <input
                                  id={`indus-bbg-9-site-${idx}`}
                                  type="text"
                                  disabled={isReadOnly || rowNA}
                                  readOnly={!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusBbgValuationMode !== 'flat') && !d.siteEditOn}
                                  value={rowNA ? 'N.A.' : d.site}
                                  onChange={(e) => updateDevRow({ site: e.target.value })}
                                  className={`w-full h-[32px] rounded border px-2 text-xs text-center ${
                                    rowNA
                                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]'
                                      : isSyncedSite && !d.siteEditOn
                                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                        : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  }`}
                                />
                              </IndusBbgPrefillFieldWrapper>
                            </td>

                            {/* Deviation */}
                            <td className="p-2 border-r border-[#4D9B6A]/40 space-y-1">
                              {!rowNA && !isCount && (
                                <div className="flex justify-end">
                                  <IndusBbgEditSwitch
                                    checked={Boolean(d.devEditOn)}
                                    onToggle={(n) => updateDevRow({ devEditOn: n })}
                                    showReset={Boolean(d.devEditOn)}
                                    onReset={() => updateDevRow({ devEditOn: false })}
                                    disabled={isReadOnly}
                                  />
                                </div>
                              )}
                              <IndusBbgPrefillFieldWrapper
                                id={`indus-bbg-9-dev-${idx}`}
                                locked={!rowNA && !isCount && !d.devEditOn}
                                editOn={!rowNA && !isCount && Boolean(d.devEditOn)}
                                tooltip={!rowNA && !isCount ? 'Auto calculating from As per Site - As Per Approved' : ''}
                                showLockIcon={!rowNA && !isCount}
                              >
                                <input
                                  id={`indus-bbg-9-dev-${idx}`}
                                  type="text"
                                  disabled={isReadOnly || rowNA || isCount}
                                  readOnly={!rowNA && !isCount && !d.devEditOn}
                                  value={rowNA ? 'N.A.' : isCount ? '-' : d.dev}
                                  onChange={(e) => updateDevRow({ dev: e.target.value })}
                                  className={`w-full h-[32px] rounded border px-2 text-xs text-center ${devColor} ${
                                    rowNA || isCount
                                      ? 'bg-[#F3F4F6] border-[#D1D5DB]'
                                      : !d.devEditOn
                                        ? 'bg-[#F9FAFB] border-[#D1D5DB]'
                                        : 'bg-white border-[#16A34A]'
                                  }`}
                                />
                              </IndusBbgPrefillFieldWrapper>
                            </td>

                            {/* Percentage */}
                            <td className="p-2 space-y-1">
                              {!rowNA && (
                                <div className="flex items-center justify-between gap-1">
                                  <IndusBbgEditSwitch
                                    checked={Boolean(d.pctEditOn)}
                                    onToggle={(n) => updateDevRow({ pctEditOn: n })}
                                    showReset={Boolean(d.pctEditOn)}
                                    onReset={() => updateDevRow({ pctEditOn: false })}
                                    disabled={isReadOnly}
                                  />
                                  <label className="inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer">
                                    <input
                                      type="checkbox"
                                      checked={Boolean(d.pctNA)}
                                      disabled={isReadOnly}
                                      onChange={(e) => updateDevRow({ pctNA: e.target.checked, pctEditOn: true, pct: e.target.checked ? 'NA' : '' })}
                                      className="w-3 h-3"
                                    />
                                    <span>N.A.</span>
                                  </label>
                                </div>
                              )}
                              <IndusBbgPrefillFieldWrapper
                                id={`indus-bbg-9-pct-${idx}`}
                                locked={!rowNA && !d.pctNA && !d.pctEditOn}
                                editOn={!rowNA && !d.pctNA && Boolean(d.pctEditOn)}
                                tooltip={!rowNA && !d.pctNA ? 'Auto calculating from (As Per Approved == 0 ? "NA" : ((As per Site - As Per Approved) / As Per Approved) * 100)' : ''}
                                showLockIcon={!rowNA && !d.pctNA}
                              >
                                <input
                                  id={`indus-bbg-9-pct-${idx}`}
                                  type="text"
                                  disabled={isReadOnly || rowNA || Boolean(d.pctNA)}
                                  readOnly={!rowNA && !d.pctNA && !d.pctEditOn}
                                  value={rowNA ? 'N.A.' : d.pctNA ? 'NA' : d.pct}
                                  onChange={(e) => updateDevRow({ pct: e.target.value })}
                                  className={`w-full h-[32px] rounded border px-2 text-xs text-center ${devColor} ${
                                    rowNA || d.pctNA
                                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]'
                                      : !d.pctEditOn
                                        ? 'bg-[#F9FAFB] border-[#D1D5DB]'
                                        : 'bg-white border-[#16A34A]'
                                  }`}
                                />
                              </IndusBbgPrefillFieldWrapper>
                            </td>
                          </tr>
                        );
                      })}

                      {/* R105 Setbacks Sub-Header */}
                      <tr className="bg-[#E6F4EA] font-bold">
                        <td className="p-2 border-r border-[#4D9B6A]/40">Setbacks:</td>
                        <td className="p-2 border-r border-[#4D9B6A]/40" colSpan={2}>
                          <div className="flex flex-wrap items-center gap-2">
                            <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(fields.indusBbgSetbacksNA)}
                                disabled={isReadOnly}
                                onChange={(e) =>
                                  updateSection9({
                                    indusBbgSetbacksNA: e.target.checked,
                                    indusBbgSetbackPlanNoteEditOn: false,
                                    indusBbgSetbackRows: buildDefaultSetbackRows(fields.indusBbgSetbackRows).map((s) => ({
                                      ...s,
                                      rowNA: e.target.checked,
                                    })),
                                  })
                                }
                                className="w-3.5 h-3.5"
                              />
                              <span>Plan details not provided (Setbacks N.A.)</span>
                            </label>
                            {!fields.indusBbgSetbacksNA && (
                              <div className="inline-flex rounded overflow-hidden border border-[#4D9B6A]/60 text-[10px]">
                                {(['ft', 'm'] as const).map((u) => (
                                  <button
                                    key={u}
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={() => updateSection9({ indusBbgSetbackUnit: u })}
                                    className={`px-2 py-0.5 font-bold cursor-pointer ${
                                      fields.indusBbgSetbackUnit === u
                                        ? 'bg-[#4D9B6A] text-white'
                                        : 'bg-white text-[#374151]'
                                    }`}
                                  >
                                    {u}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        </td>
                        <td className="p-2" colSpan={2}>
                          <div className="flex items-center gap-2">
                            <IndusBbgPrefillFieldWrapper
                              id="indus-bbg-9-sb-note"
                              locked={Boolean(fields.indusBbgSetbacksNA) && !fields.indusBbgSetbackPlanNoteEditOn}
                              editOn={Boolean(fields.indusBbgSetbacksNA) && Boolean(fields.indusBbgSetbackPlanNoteEditOn)}
                              tooltip={fields.indusBbgSetbacksNA ? 'Auto calculating from (R105 checkbox == checked ? "Plan details not provided" : "")' : ''}
                              showLockIcon={Boolean(fields.indusBbgSetbacksNA)}
                            >
                              <input
                                id="indus-bbg-9-sb-note"
                                type="text"
                                disabled={isReadOnly}
                                readOnly={Boolean(fields.indusBbgSetbacksNA) && !fields.indusBbgSetbackPlanNoteEditOn}
                                value={fields.indusBbgSetbackPlanNote || ''}
                                placeholder="Setbacks status note"
                                onChange={(e) => updateSection9({ indusBbgSetbackPlanNote: e.target.value })}
                                className={`w-full h-[30px] rounded border px-2 text-xs font-normal ${
                                  fields.indusBbgSetbacksNA && !fields.indusBbgSetbackPlanNoteEditOn
                                    ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                    : 'bg-white border-[#D1D5DB] text-[#111827]'
                                }`}
                              />
                            </IndusBbgPrefillFieldWrapper>
                            {Boolean(fields.indusBbgSetbacksNA) && (
                              <IndusBbgEditSwitch
                                checked={Boolean(fields.indusBbgSetbackPlanNoteEditOn)}
                                onToggle={(n) => updateSection9({ indusBbgSetbackPlanNoteEditOn: n })}
                                showReset={Boolean(fields.indusBbgSetbackPlanNoteEditOn)}
                                onReset={() => updateSection9({ indusBbgSetbackPlanNoteEditOn: false })}
                                disabled={isReadOnly}
                              />
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* R106–R109 Front / Rear / Left / Right */}
                      {(fields.indusBbgSetbackRows || []).map((sb: any, sIdx: number) => {
                        const rowNA = Boolean(fields.indusBbgSetbacksNA) || Boolean(sb.rowNA);
                        const updateSb = (patch: Record<string, any>) => {
                          const copy = [...(fields.indusBbgSetbackRows || [])];
                          copy[sIdx] = { ...copy[sIdx], ...patch };
                          updateSection9({ indusBbgSetbackRows: copy });
                        };
                        return (
                          <tr key={sb.side} className={rowNA ? 'bg-[#F3F4F6]/80' : ''}>
                            <td className="p-2 border-r border-[#4D9B6A]/40 font-medium pl-5">{sb.side}</td>
                            <td className="p-2 border-r border-[#4D9B6A]/40">
                              <input
                                type="text"
                                disabled={isReadOnly || rowNA}
                                value={rowNA ? 'N.A.' : sb.app}
                                placeholder={fields.indusBbgSetbackUnit || 'ft'}
                                onChange={(e) => updateSb({ app: e.target.value })}
                                className={`w-full h-[30px] rounded border px-2 text-xs text-center ${rowNA ? 'bg-[#F3F4F6] text-[#6B7280]' : 'bg-white'}`}
                              />
                            </td>
                            <td className="p-2 border-r border-[#4D9B6A]/40">
                              <input
                                type="text"
                                disabled={isReadOnly || rowNA}
                                value={rowNA ? 'N.A.' : sb.site}
                                placeholder={fields.indusBbgSetbackUnit || 'ft'}
                                onChange={(e) => updateSb({ site: e.target.value })}
                                className={`w-full h-[30px] rounded border px-2 text-xs text-center ${rowNA ? 'bg-[#F3F4F6] text-[#6B7280]' : 'bg-white'}`}
                              />
                            </td>
                            <td className="p-2 border-r border-[#4D9B6A]/40">
                              <input
                                type="text"
                                readOnly
                                disabled={rowNA}
                                value={rowNA ? 'N.A.' : sb.dev}
                                className="w-full h-[30px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-xs text-center"
                              />
                            </td>
                            <td className="p-2">
                              <input
                                type="text"
                                readOnly
                                disabled={rowNA}
                                value={rowNA ? 'N.A.' : sb.pct}
                                className="w-full h-[30px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-xs text-center"
                              />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>

              {/* Container C22: Remarks : Block — Light Coral (#F9C6B8 / #DC4A30) */}
              <div
                className="rounded-lg p-4 sm:p-5 text-[#111827] space-y-2.5"
                style={{ backgroundColor: '#F9C6B8', border: '1px solid #DC4A30', borderLeftWidth: '4px' }}
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#DC4A30]/40 pb-2">
                  <label htmlFor="indus-bbg-9-remarks" className="text-sm font-bold text-[#111827]">
                    Remarks :
                  </label>
                  <IndusBbgEditSwitch
                    checked={Boolean(fields.indusBbgSynthesizedRemarksEditOn)}
                    onToggle={(n) => updateSection9({ indusBbgSynthesizedRemarksEditOn: n })}
                    showReset={Boolean(fields.indusBbgSynthesizedRemarksEditOn)}
                    onReset={() => updateSection9({ indusBbgSynthesizedRemarksEditOn: false })}
                    disabled={isReadOnly}
                    ariaLabel="Toggle edit for Deviation Remarks narrative"
                  />
                </div>
                <IndusBbgPrefillFieldWrapper
                  id="indus-bbg-9-remarks"
                  locked={!fields.indusBbgSynthesizedRemarksEditOn || isReadOnly}
                  editOn={Boolean(fields.indusBbgSynthesizedRemarksEditOn)}
                  tooltip='Auto calculating from template(5.L, 5.M, 8a "Land area", 8a "Total Built-up Area", 4.A "Approving Authority", 4.A "Approval date & Number", 5.J, 5.A "North", 1.B)'
                  showLockIcon={true}
                >
                  <IndusBbgAutoTextarea
                    id="indus-bbg-9-remarks"
                    ariaLabel="Remarks narrative"
                    minRows={4}
                    value={fields.indusBbgSynthesizedRemarks || ''}
                    disabled={isReadOnly}
                    readOnly={!fields.indusBbgSynthesizedRemarksEditOn}
                    placeholder="Auto-drafted narrative summary..."
                    onChange={(val) => updateSection9({ indusBbgSynthesizedRemarks: val })}
                    className={`pr-9 text-justify ${
                      !fields.indusBbgSynthesizedRemarksEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#16A34A] text-[#111827]'
                    }`}
                  />
                </IndusBbgPrefillFieldWrapper>
              </div>
            </div>
          </Section>

          {/* Section 10: Declaration : (C23 Light Sand) & Sign-off */}
          <Section id="section-10" title="Declaration :" number={10}>
            <div className="space-y-4">
              {/* C23: Light Sand Container */}
              <div className="rounded-lg border border-[#C4A035] border-l-4 bg-[#F3E5AB] p-4 md:p-5 space-y-4 print:bg-white print:border-black print:break-inside-avoid">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#C4A035]/60 pb-2">
                  <h4 className="text-sm font-bold text-[#111827]">Declaration :</h4>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={() => {
                        const allChecked =
                          Boolean(fields.indusBbgDeclConfirm1) &&
                          Boolean(fields.indusBbgDeclConfirm2) &&
                          Boolean(fields.indusBbgDeclConfirm3);
                        updateSection10({
                          indusBbgDeclConfirm1: !allChecked,
                          indusBbgDeclConfirm2: !allChecked,
                          indusBbgDeclConfirm3: !allChecked,
                        });
                      }}
                      className="text-xs font-semibold px-2.5 py-1 rounded border border-[#C4A035] bg-white text-[#111827] hover:bg-[#FEFCE8] cursor-pointer print:hidden"
                    >
                      {fields.indusBbgDeclConfirm1 && fields.indusBbgDeclConfirm2 && fields.indusBbgDeclConfirm3
                        ? 'Uncheck all declarations'
                        : 'Check all declarations'}
                    </button>
                  )}
                </div>

                <p className="text-sm font-medium text-[#111827]">I/We hereby declare that :</p>

                {/* Required Confirmation Checkboxes (1)-(3) */}
                <div className="space-y-2.5">
                  {(
                    [
                      {
                        key: 'indusBbgDeclConfirm1',
                        text: '(1) The property was inspected by me/us',
                      },
                      {
                        key: 'indusBbgDeclConfirm2',
                        text: '(2) I/We have no direct or Indirect Interest in the property valued',
                      },
                      {
                        key: 'indusBbgDeclConfirm3',
                        text: '(3) The information furnished above is true and correct to my/our knowledge',
                      },
                    ] as const
                  ).map((clause) => (
                    <label
                      key={clause.key}
                      className="flex items-start gap-2.5 rounded border border-[#C4A035]/50 bg-white/70 px-3 py-2 text-sm text-[#111827] cursor-pointer hover:bg-white transition-colors"
                    >
                      <input
                        type="checkbox"
                        checked={Boolean(fields[clause.key])}
                        disabled={isReadOnly}
                        onChange={(e) => updateSection10({ [clause.key]: e.target.checked })}
                        className="mt-0.5 h-4 w-4 accent-[#16A34A] shrink-0 print:hidden"
                      />
                      <span className="leading-snug">{clause.text}</span>
                    </label>
                  ))}
                  {section10Errors.confirmations && (
                    <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1.5 print:hidden">
                      {section10Errors.confirmations}
                    </p>
                  )}
                </div>

                {/* Emphasized Two-Row FMV Summary Box: R116 + R117 */}
                <div className="rounded-md border border-[#C4A035] bg-white/80 p-3.5 space-y-3">
                  {/* R116: (4) Total Fair Market Value */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-sm font-bold text-[#111827]">
                        (4) Total Fair Market Value of the property is
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgDeclFMVEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusBbgDeclFMVEditOn)}
                        ariaLabel="Toggle manual override for declared Fair Market Value"
                        onToggle={(next) => updateSection10({ indusBbgDeclFMVEditOn: next })}
                        onReset={() => updateSection10({ indusBbgDeclFMVEditOn: false })}
                      />
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-decl-fmv-wrapper"
                      locked={!fields.indusBbgDeclFMVEditOn}
                      editOn={Boolean(fields.indusBbgDeclFMVEditOn)}
                      tooltip={
                        fields.indusBbgValuationMode === 'flat'
                          ? 'Prefill from section 8b, "Fair market value of the of the property Rs."'
                          : 'Prefill from section 8a, "Fair market value of the of the property (Land & Building):"'
                      }
                    >
                      <div className="flex items-center w-full gap-2">
                        <div className="flex items-center flex-1 min-w-0">
                          <span className="inline-flex items-center h-[38px] px-2.5 rounded-l border border-r-0 border-[#D1D5DB] bg-[#F3F4F6] text-xs font-semibold text-[#374151]">
                            Rs.
                          </span>
                          <input
                            type="number"
                            min={0}
                            step="1"
                            readOnly={!fields.indusBbgDeclFMVEditOn || isReadOnly}
                            value={fields.indusBbgDeclFMVNum ?? 0}
                            onChange={(e) =>
                              updateSection10({ indusBbgDeclFMVNum: Math.round(toNum0(e.target.value)) })
                            }
                            className={`flex-1 min-w-0 h-[38px] border px-3 text-sm font-bold text-right focus:outline-none ${
                              fields.indusBbgDeclFMVEditOn && !isReadOnly
                                ? 'bg-white border-[#16A34A] text-[#111827]'
                                : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#111827]'
                            }`}
                          />
                          <span className="inline-flex items-center h-[38px] px-2.5 rounded-r border border-l-0 border-[#D1D5DB] bg-[#F3F4F6] text-xs font-semibold text-[#374151]">
                            /-
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-[#374151] whitespace-nowrap shrink-0">
                          Rs. {formatIndianWhole(fields.indusBbgDeclFMVNum)}/-
                        </span>
                      </div>
                    </IndusBbgPrefillFieldWrapper>
                    {section10Errors.fmv && (
                      <p className="text-xs font-semibold text-red-700 print:hidden">{section10Errors.fmv}</p>
                    )}
                    {section10Warnings.fmvMismatch && (
                      <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded px-2.5 py-1 print:hidden">
                        {section10Warnings.fmvMismatch}
                      </p>
                    )}
                    {section10Warnings.fmvZeroOverride && (
                      <p className="text-xs font-semibold text-amber-800 print:hidden">
                        {section10Warnings.fmvZeroOverride}
                      </p>
                    )}
                  </div>

                  {/* R117: Amount in Words (Parenthesized Indian Currency Words) */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="text-xs font-semibold text-[#374151]">
                        Amount in words (Indian currency format)
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgDeclFMVWordsEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusBbgDeclFMVWordsEditOn)}
                        ariaLabel="Toggle manual override for declared FMV in words"
                        onToggle={(next) => updateSection10({ indusBbgDeclFMVWordsEditOn: next })}
                        onReset={() => updateSection10({ indusBbgDeclFMVWordsEditOn: false })}
                      />
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-decl-fmv-words-wrapper"
                      locked={!fields.indusBbgDeclFMVWordsEditOn}
                      editOn={Boolean(fields.indusBbgDeclFMVWordsEditOn)}
                      tooltip='Auto calculating from toIndianCurrencyWords(Declaration "(4) Total Fair Market Value of the property is")'
                    >
                      <IndusBbgAutoTextarea
                        id="indus-bbg-decl-fmv-words"
                        minRows={2}
                        readOnly={!fields.indusBbgDeclFMVWordsEditOn || isReadOnly}
                        value={fields.indusBbgFMVWords || ''}
                        placeholder="(Rupees Zero Only)"
                        onChange={(val) => updateSection10({ indusBbgFMVWords: val })}
                        className={`w-full rounded border px-3 py-2 text-sm font-bold resize-y focus:outline-none ${
                          fields.indusBbgDeclFMVWordsEditOn && !isReadOnly
                            ? 'bg-white border-[#16A34A] text-[#111827]'
                            : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#111827]'
                        }`}
                      />
                    </IndusBbgPrefillFieldWrapper>
                    {section10Errors.fmvWords && (
                      <p className="text-xs font-semibold text-red-700 print:hidden">{section10Errors.fmvWords}</p>
                    )}
                    {section10Warnings.wordsOverride && (
                      <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded px-2.5 py-1 print:hidden">
                        {section10Warnings.wordsOverride}
                      </p>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* SECTION 11: PROPERTY LOCATION MAP (C24 Light Aqua) */}
          <Section id="section-11" title="PROPERTY LOCATION MAP" number={11}>
            <div className="rounded-lg border border-[#0891B2] border-l-4 bg-[#C6F0F5] p-4 md:p-5 space-y-4 print:bg-white print:border-black print:break-inside-avoid">
              {/* Top Coordinate Bar */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {/* Latitude */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="indus-bbg-map-lat" className="text-xs font-bold text-[#111827]">
                      Latitude-
                    </label>
                    {fields.indusBbgLatCaptured && (
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgLatEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusBbgLatEditOn)}
                        ariaLabel="Toggle manual edit for Latitude"
                        onToggle={(n) => updateField('indusBbgLatEditOn', n)}
                        onReset={() => updateField('indusBbgLatEditOn', false)}
                      />
                    )}
                  </div>
                  <input
                    id="indus-bbg-map-lat"
                    type="text"
                    inputMode="decimal"
                    readOnly={isReadOnly || (Boolean(fields.indusBbgLatCaptured) && !fields.indusBbgLatEditOn)}
                    value={fields.indusBbgLatitude ?? ''}
                    placeholder="e.g. 20.271370"
                    onChange={(e) => updateCoord11('lat', e.target.value)}
                    className={`w-full h-[38px] rounded border px-3 text-sm font-mono focus:outline-none ${
                      fields.indusBbgLatCaptured && !fields.indusBbgLatEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#0891B2] text-[#111827]'
                    }`}
                  />
                  {section11Errors.indusBbgLatitude && (
                    <p className="text-xs font-semibold text-red-700 print:hidden">{section11Errors.indusBbgLatitude}</p>
                  )}
                </div>

                {/* Longitude */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="indus-bbg-map-lon" className="text-xs font-bold text-[#111827]">
                      Longitude-
                    </label>
                    {fields.indusBbgLonCaptured && (
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgLonEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusBbgLonEditOn)}
                        ariaLabel="Toggle manual edit for Longitude"
                        onToggle={(n) => updateField('indusBbgLonEditOn', n)}
                        onReset={() => updateField('indusBbgLonEditOn', false)}
                      />
                    )}
                  </div>
                  <input
                    id="indus-bbg-map-lon"
                    type="text"
                    inputMode="decimal"
                    readOnly={isReadOnly || (Boolean(fields.indusBbgLonCaptured) && !fields.indusBbgLonEditOn)}
                    value={fields.indusBbgLongitude ?? ''}
                    placeholder="e.g. 85.859150"
                    onChange={(e) => updateCoord11('lon', e.target.value)}
                    className={`w-full h-[38px] rounded border px-3 text-sm font-mono focus:outline-none ${
                      fields.indusBbgLonCaptured && !fields.indusBbgLonEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#0891B2] text-[#111827]'
                    }`}
                  />
                  {section11Errors.indusBbgLongitude && (
                    <p className="text-xs font-semibold text-red-700 print:hidden">{section11Errors.indusBbgLongitude}</p>
                  )}
                </div>
              </div>

              {/* Helper Buttons & Satellite / Zoom Controls */}
              {!isReadOnly && (
                <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={mapGeoBusy}
                      onClick={handleUseCurrentGPS}
                      className="inline-flex items-center gap-1.5 rounded border border-[#0891B2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#ECFEFF] cursor-pointer disabled:opacity-50"
                    >
                      <Navigation className="w-3.5 h-3.5 text-[#0891B2]" />
                      <span>Use Current GPS</span>
                    </button>
                    <button
                      type="button"
                      disabled={mapGeoBusy}
                      onClick={handleLocateFrom3A}
                      className="inline-flex items-center gap-1.5 rounded border border-[#0891B2] bg-white px-2.5 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#ECFEFF] cursor-pointer disabled:opacity-50"
                    >
                      <Search className="w-3.5 h-3.5 text-[#0891B2]" />
                      <span>Locate from 3.A Address</span>
                    </button>
                  </div>

                  <div className="flex flex-wrap items-center gap-3">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={satellite11}
                        onChange={(e) => updateField('indusBbgLocationMapSatellite', e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#0891B2]"
                      />
                      <span>Include satellite view</span>
                    </label>
                    <div className="inline-flex items-center gap-1 rounded border border-[#0891B2]/60 bg-white px-1.5 py-0.5 text-xs">
                      <button
                        type="button"
                        aria-label="Zoom out"
                        onClick={() => updateField('indusBbgLocationMapZoom', Math.max(12, zoom11 - 1))}
                        className="p-0.5 hover:bg-[#ECFEFF] rounded cursor-pointer"
                      >
                        <ZoomOut className="w-3.5 h-3.5 text-[#111827]" />
                      </button>
                      <span className="font-mono px-1 text-[#111827]">z{zoom11}</span>
                      <button
                        type="button"
                        aria-label="Zoom in"
                        onClick={() => updateField('indusBbgLocationMapZoom', Math.min(19, zoom11 + 1))}
                        className="p-0.5 hover:bg-[#ECFEFF] rounded cursor-pointer"
                      >
                        <ZoomIn className="w-3.5 h-3.5 text-[#111827]" />
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {mapCoordNote && (
                <p className="text-xs font-medium text-[#0E7490] bg-white/80 border border-[#0891B2]/40 rounded px-2.5 py-1 print:hidden">
                  {mapCoordNote}
                </p>
              )}

              {section11Warnings.swapped && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-amber-300 bg-amber-50 px-3 py-1.5 text-xs font-semibold text-amber-800 print:hidden">
                  <span>{section11Warnings.swapped}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setFields((prev: any) => ({
                        ...prev,
                        indusBbgLatitude: prev.indusBbgLongitude,
                        indusBbgLongitude: prev.indusBbgLatitude,
                      }))
                    }
                    className="inline-flex items-center gap-1 rounded border border-amber-400 bg-white px-2 py-0.5 text-xs font-semibold text-amber-900 hover:bg-amber-100 cursor-pointer"
                  >
                    <ArrowLeftRight className="w-3 h-3" />
                    <span>Swap Lat/Lon</span>
                  </button>
                </div>
              )}

              {/* Read-Only R118 Exported Heading Preview Strip */}
              <IndusBbgPrefillFieldWrapper
                id="indus-bbg-map-heading-preview"
                locked={true}
                editOn={false}
                tooltip='Auto calculating from template("PROPERTY LOCATION MAP (Latitude-{Latitude.toFixed(6)}, Longitude-{Longitude.toFixed(6)})")'
              >
                <div className="w-full rounded border border-[#111827] bg-white px-3 py-2 text-center text-xs font-bold text-[#111827]">
                  {getIndusBbgLocationMapHeading(fields.indusBbgLatitude, fields.indusBbgLongitude)}
                </div>
              </IndusBbgPrefillFieldWrapper>

              {/* R119: Location Map Image Frame */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111827]">
                    Location Map Image <span className="font-normal text-[#374151]">(~1.89:1 landscape frame)</span>
                  </span>
                  <IndusBbgEditSwitch
                    checked={customMapMode11}
                    disabled={isReadOnly}
                    showReset={customMapMode11}
                    ariaLabel="Toggle custom map image upload override"
                    onToggle={(next) =>
                      updateField('indusBbgLocationMapCustomEditOn', next)
                    }
                    onReset={() => {
                      setFields((prev: any) => ({
                        ...prev,
                        indusBbgLocationMapCustomEditOn: false,
                        indusBbgLocationMapCustomImage: '',
                        indusBbgLocationMapCustomAspectWarning: false,
                        indusBbgLocationMapCoordsChangedSinceUpload: false,
                      }));
                      lastSnapSigRef.current = '';
                    }}
                  />
                </div>

                {section11Warnings.coordsChanged && (
                  <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded px-2.5 py-1 print:hidden">
                    {section11Warnings.coordsChanged}
                  </p>
                )}
                {section11Warnings.portrait && (
                  <p className="text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-300 rounded px-2.5 py-1 print:hidden">
                    {section11Warnings.portrait}
                  </p>
                )}

                <IndusBbgPrefillFieldWrapper
                  id="indus-bbg-map-snapshot-wrapper"
                  locked={!customMapMode11}
                  editOn={customMapMode11}
                  showLockIcon={false}
                  tooltip="Auto calculating from renderMapSnapshot(Latitude, Longitude, includeSatelliteView)"
                >
                  <div
                    className={`relative w-full aspect-[1.89/1] rounded border overflow-hidden flex items-center justify-center ${
                      customMapMode11
                        ? 'border-[#16A34A] bg-white'
                        : 'border-[#111827] bg-[#F9FAFB]'
                    }`}
                    onMouseDown={(e) => {
                      if (customMapMode11 || isReadOnly || parsedLat11 === null || parsedLon11 === null) return;
                      if (fields.indusBbgLatCaptured && !fields.indusBbgLatEditOn) return;
                      setMapPinDrag({
                        startX: e.clientX,
                        startY: e.clientY,
                        startLat: parsedLat11,
                        startLon: parsedLon11,
                      });
                    }}
                    onMouseMove={(e) => {
                      if (!mapPinDrag) return;
                      const dx = e.clientX - mapPinDrag.startX;
                      const dy = e.clientY - mapPinDrag.startY;
                      const c0 = indusBbgLatLonToTile(mapPinDrag.startLat, mapPinDrag.startLon, zoom11);
                      const moved = indusBbgTileToLatLon(c0.x - dx / 256, c0.y - dy / 256, zoom11);
                      setFields((prev: any) => ({
                        ...prev,
                        indusBbgLatitude: moved.lat.toFixed(6),
                        indusBbgLongitude: moved.lon.toFixed(6),
                      }));
                    }}
                    onMouseUp={() => setMapPinDrag(null)}
                    onMouseLeave={() => setMapPinDrag(null)}
                  >
                    {customMapMode11 ? (
                      fields.indusBbgLocationMapCustomImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={fields.indusBbgLocationMapCustomImage}
                          alt="Uploaded Location Map"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-center p-4 space-y-1 text-xs text-[#374151]">
                          <Upload className="w-6 h-6 mx-auto text-[#0891B2]" />
                          <p className="font-semibold">Upload a custom map screenshot (JPG, PNG, or WEBP)</p>
                        </div>
                      )
                    ) : fields.indusBbgLocationMapSnapshot && mapSnapshotStatus !== 'error' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={fields.indusBbgLocationMapSnapshot}
                        alt="Generated Location Map Snapshot"
                        draggable={false}
                        className="w-full h-full object-contain select-none"
                      />
                    ) : mapSnapshotStatus === 'loading' ? (
                      <div className="text-xs font-medium text-[#374151]">
                        Rendering map snapshot...
                      </div>
                    ) : mapSnapshotStatus === 'error' ? (
                      <div className="text-center p-4 space-y-2 text-xs text-[#374151]">
                        <p className="font-semibold text-red-700">{mapSnapshotError || 'Map tiles unreachable.'}</p>
                        <p>Retry loading tiles or flip the Edit Switch <strong>ON</strong> (Green) to upload a saved map screenshot manually.</p>
                        <button
                          type="button"
                          onClick={() => regenerateMapSnapshot(true)}
                          className="inline-flex items-center gap-1 rounded border border-[#0891B2] bg-white px-2.5 py-1 text-xs font-semibold text-[#111827] hover:bg-[#ECFEFF] cursor-pointer"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          <span>Retry Snapshot</span>
                        </button>
                      </div>
                    ) : (
                      <div className="text-center p-4 space-y-1 text-xs text-[#374151]">
                        <MapPin className="w-6 h-6 mx-auto text-[#0891B2]" />
                        <p>Enter Latitude &amp; Longitude (or click <strong>Use Current GPS</strong>) to render map snapshot.</p>
                      </div>
                    )}
                  </div>
                </IndusBbgPrefillFieldWrapper>

                {customMapMode11 && !isReadOnly && (
                  <div className="flex flex-wrap items-center gap-2 pt-1 print:hidden">
                    <label className="inline-flex items-center gap-1.5 rounded border border-[#16A34A] bg-white px-3 py-1.5 text-xs font-semibold text-[#15803D] hover:bg-green-50 cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      <span>{mapUploadBusy ? 'Uploading...' : 'Upload Map Screenshot (JPG/PNG/WEBP)'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        disabled={mapUploadBusy}
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          void handleCustomMapUpload(f);
                          e.target.value = '';
                        }}
                        className="sr-only"
                      />
                    </label>
                    <span className="text-[11px] text-[#374151]">Max 5 MB recommended (auto-compressed if larger).</span>
                  </div>
                )}

                {section11Errors.mapImage && (
                  <p className="text-xs font-semibold text-red-700 print:hidden">{section11Errors.mapImage}</p>
                )}
              </div>
            </div>
          </Section>

          {/* SECTION 12: PHOTOGRAPHS (C25 Light Mauve) */}
          <Section id="section-12" title="PHOTOGRAPHS" number={12}>
            <div className="rounded-lg border border-[#9D4E88] border-l-4 bg-[#EAD6E5] p-4 md:p-5 space-y-4 print:bg-white print:border-black print:break-before-page">
              {/* Top Toolbar Strip */}
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#9D4E88]/40 pb-3 print:hidden">
                <div className="flex flex-wrap items-center gap-2">
                  {!isReadOnly && (
                    <>
                      <label className="inline-flex items-center gap-1.5 rounded border border-[#9D4E88] bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#FAF5F9] cursor-pointer">
                        <Upload className="w-3.5 h-3.5 text-[#9D4E88]" />
                        <span>{c25Uploading ? 'Uploading...' : 'Add Photos (JPG/PNG/WEBP)'}</span>
                        <input
                          type="file"
                          multiple
                          accept="image/jpeg,image/png,image/webp"
                          disabled={c25Uploading}
                          onChange={(e) => {
                            void handleC25AddFiles(e.target.files);
                            e.target.value = '';
                          }}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        onClick={() => setShowBucketModal(true)}
                        className="inline-flex items-center gap-1.5 rounded border border-[#9D4E88]/70 bg-white px-3 py-1.5 text-xs font-semibold text-[#111827] hover:bg-[#FAF5F9] cursor-pointer"
                      >
                        <ImageIcon className="w-3.5 h-3.5 text-[#9D4E88]" />
                        <span>Bucket ({bucketImages?.length || 0})</span>
                      </button>
                    </>
                  )}

                  {/* Included Photos Count Badge (Type 2 Lock Tooltip) */}
                  <IndusBbgPrefillFieldWrapper
                    id="indus-bbg-c25-count-badge"
                    locked={true}
                    showLockIcon={true}
                    tooltip="Auto calculating from COUNT(C25 photos where includeInExport == true)"
                  >
                    <span className="inline-flex items-center rounded border border-[#9D4E88]/50 bg-[#F9FAFB] px-2.5 py-1 text-xs font-semibold text-[#111827]">
                      {includedPhotos12.length} / {photoItems12.length} photos included
                    </span>
                  </IndusBbgPrefillFieldWrapper>

                  {/* Export Grid Preview Badge (Type 2 Lock Tooltip) */}
                  <IndusBbgPrefillFieldWrapper
                    id="indus-bbg-c25-grid-badge"
                    locked={true}
                    showLockIcon={true}
                    tooltip="Auto calculating from gridLayout(includedPhotos, rows=[R121, R122], cols=selectedCols)"
                  >
                    <span className="inline-flex items-center rounded border border-[#9D4E88]/50 bg-[#F9FAFB] px-2.5 py-1 text-xs font-semibold text-[#374151]">
                      {photoGridCols12} cols × {Math.max(1, Math.ceil(includedPhotos12.length / photoGridCols12))} rows
                    </span>
                  </IndusBbgPrefillFieldWrapper>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCaptions12}
                      disabled={isReadOnly}
                      onChange={(e) => updateField('indusBbgShowPhotoCaptions', e.target.checked)}
                      className="w-3.5 h-3.5 accent-[#9D4E88]"
                    />
                    <span>Show captions under photos in PDF/Print export</span>
                  </label>
                  <div className="inline-flex items-center gap-1 rounded border border-[#9D4E88]/50 bg-white px-2 py-0.5 text-xs">
                    <span className="text-[#374151] font-medium">Grid:</span>
                    {([2, 3] as const).map((cols) => (
                      <button
                        key={cols}
                        type="button"
                        disabled={isReadOnly}
                        onClick={() => updateField('indusBbgPhotoGridCols', cols)}
                        className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                          photoGridCols12 === cols ? 'bg-[#9D4E88] text-white' : 'text-[#374151] hover:bg-[#FAF5F9]'
                        }`}
                      >
                        {cols}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Drop Zone when empty or dragging */}
              {!isReadOnly && (
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setC25DragOver(true);
                  }}
                  onDragLeave={() => setC25DragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setC25DragOver(false);
                    if (e.dataTransfer.files?.length > 0) {
                      void handleC25AddFiles(e.dataTransfer.files);
                    }
                  }}
                  className={`rounded-md border-2 border-dashed px-4 py-3 text-center text-xs transition-colors print:hidden ${
                    c25DragOver
                      ? 'border-[#9D4E88] bg-white text-[#111827]'
                      : 'border-[#9D4E88]/50 bg-white/60 text-[#374151]'
                  }`}
                >
                  Drag &amp; drop multiple site photos here (JPG, PNG, WEBP — recommended max 10 MB each).
                </div>
              )}

              {c25UploadErr && (
                <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1.5 print:hidden">
                  {c25UploadErr}
                </p>
              )}
              {section12Errors.minPhotos && (
                <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1.5 print:hidden">
                  {section12Errors.minPhotos}
                </p>
              )}
              {section12Errors.customCaption && (
                <p className="text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded px-3 py-1.5 print:hidden">
                  {section12Errors.customCaption}
                </p>
              )}
              {section12Warnings.recommended && (
                <p className="text-xs font-medium text-amber-800 bg-amber-50 border border-amber-300 rounded px-3 py-1.5 print:hidden">
                  {section12Warnings.recommended}
                </p>
              )}

              {/* Reorderable Photo Gallery Grid */}
              {photoItems12.length > 0 && (
                <div className={`grid grid-cols-1 md:grid-cols-2 ${photoGridCols12 === 3 ? 'lg:grid-cols-3' : 'lg:grid-cols-2'} gap-4`}>
                  {photoItems12.map((p, idx) => {
                    const isDup = duplicatePhotoIds12.has(p.id);
                    const hasExifGps = typeof p.exifLat === 'number' && typeof p.exifLng === 'number';
                    const distM =
                      hasExifGps && parsedLat11 !== null && parsedLon11 !== null
                        ? haversineMeters(p.exifLat!, p.exifLng!, parsedLat11, parsedLon11)
                        : null;
                    const farFromPin = distM !== null && distM > 500;
                    const reportDateIso = toIndusBbgISODate(fields.indusBbgDateOfReport || '');
                    const visitDateIso = toIndusBbgISODate(fields.indusBbgDateOfVisit || '');
                    const dateFlag =
                      p.exifDate &&
                      ((reportDateIso && p.exifDate > reportDateIso) ||
                        (visitDateIso &&
                          Math.abs(new Date(p.exifDate).getTime() - new Date(visitDateIso).getTime()) >
                            30 * 86400 * 1000));
                    const autoStamp = formatIndusBbgPhotoStamp(
                      p,
                      String(fields.indusBbgDateOfVisit || ''),
                      parsedLat11,
                      parsedLon11
                    );
                    const patchPhoto = (patch: Partial<IndusBbgPhotoItem>) => {
                      const copy = [...photoItems12];
                      copy[idx] = { ...copy[idx], ...patch };
                      updatePhotoItems12(copy);
                    };

                    return (
                      <div
                        key={p.id}
                        draggable={!isReadOnly}
                        onDragStart={() => setC25DragIdx(idx)}
                        onDragOver={(e) => e.preventDefault()}
                        onDrop={(e) => {
                          e.preventDefault();
                          if (c25DragIdx !== null && c25DragIdx !== idx) {
                            movePhoto12(c25DragIdx, idx);
                          }
                          setC25DragIdx(null);
                        }}
                        className={`rounded-lg border bg-white p-3 space-y-2.5 shadow-sm transition-opacity ${
                          p.includeInExport ? 'border-[#9D4E88]/60' : 'border-dashed border-gray-300 opacity-70'
                        }`}
                      >
                        {/* Card Top Actions */}
                        <div className="flex items-center justify-between gap-2 print:hidden">
                          <div className="inline-flex items-center gap-1.5 min-w-0">
                            {!isReadOnly && <GripVertical className="w-3.5 h-3.5 text-gray-400 cursor-grab shrink-0" />}
                            <span className="text-[11px] font-bold text-[#111827] truncate">
                              #{idx + 1} · {p.name}
                            </span>
                          </div>
                          {!isReadOnly && (
                            <div className="inline-flex items-center gap-1 shrink-0">
                              <button
                                type="button"
                                title="Rotate left 90°"
                                onClick={() => patchPhoto({ rotation: (p.rotation + 270) % 360 })}
                                className="p-1 rounded hover:bg-gray-100 text-[#374151] cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Rotate right 90°"
                                onClick={() => patchPhoto({ rotation: (p.rotation + 90) % 360 })}
                                className="p-1 rounded hover:bg-gray-100 text-[#374151] cursor-pointer"
                              >
                                <RotateCw className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Move up"
                                disabled={idx === 0}
                                onClick={() => movePhoto12(idx, idx - 1)}
                                className="p-1 rounded hover:bg-gray-100 text-[#374151] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowUp className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Move down"
                                disabled={idx === photoItems12.length - 1}
                                onClick={() => movePhoto12(idx, idx + 1)}
                                className="p-1 rounded hover:bg-gray-100 text-[#374151] disabled:opacity-30 cursor-pointer"
                              >
                                <ArrowDown className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                title="Delete photo"
                                onClick={() => updatePhotoItems12(photoItems12.filter((_, i) => i !== idx))}
                                className="p-1 rounded hover:bg-red-50 text-red-600 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Thumbnail */}
                        <div className="w-full aspect-[4/3] rounded border border-gray-200 bg-[#F9FAFB] overflow-hidden flex items-center justify-center">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={p.url}
                            alt={getIndusBbgPhotoCaption(p) || p.name}
                            style={{ transform: `rotate(${p.rotation || 0}deg)` }}
                            className="w-full h-full object-contain transition-transform"
                          />
                        </div>

                        {/* Include Checkbox */}
                        <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111827] cursor-pointer print:hidden">
                          <input
                            type="checkbox"
                            checked={p.includeInExport !== false}
                            disabled={isReadOnly}
                            onChange={(e) => patchPhoto({ includeInExport: e.target.checked })}
                            className="w-3.5 h-3.5 accent-[#16A34A]"
                          />
                          <span>Include in PDF/Print export</span>
                        </label>

                        {/* Caption Dropdown + Custom Fixed-Size Input */}
                        <div className="space-y-1">
                          <span className="block text-[11px] font-semibold text-[#374151]">Caption</span>
                          <IndusBbgDropdownWithCustom
                            id={`indus-bbg-photo-cap-${p.id}`}
                            value={p.captionPreset}
                            customMode={p.captionCustomMode}
                            customText={p.captionCustomText}
                            options={INDUS_BBG_PHOTO_CAPTION_OPTIONS}
                            disabled={isReadOnly}
                            placeholder="Select caption..."
                            customPlaceholder="Enter custom caption"
                            hasError={Boolean(
                              p.includeInExport && p.captionCustomMode && !p.captionCustomText.trim()
                            )}
                            errorText="Custom caption text is required."
                            onSelectPreset={(val) =>
                              patchPhoto({ captionPreset: val, captionCustomMode: false })
                            }
                            onSelectCustom={() =>
                              patchPhoto({ captionCustomMode: true, captionPreset: '' })
                            }
                            onCustomTextChange={(txt) => patchPhoto({ captionCustomText: txt })}
                          />
                        </div>

                        {/* Metadata & Verification Chips */}
                        <div className="flex flex-wrap items-center gap-1.5 print:hidden">
                          {isDup && (
                            <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Possible duplicate
                            </span>
                          )}
                          <IndusBbgPrefillFieldWrapper
                            id={`indus-bbg-photo-gps-${p.id}`}
                            locked={true}
                            showLockIcon={true}
                            tooltip='Auto calculating from haversineDistance(photo.exifLat, photo.exifLng, C24 "Latitude-", C24 "Longitude-")'
                          >
                            <span
                              className={`inline-flex items-center rounded border px-2 py-0.5 text-[10px] font-semibold ${
                                farFromPin
                                  ? 'border-amber-300 bg-amber-50 text-amber-800'
                                  : distM !== null
                                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                                  : 'border-gray-200 bg-[#F9FAFB] text-[#374151]'
                              }`}
                            >
                              {farFromPin
                                ? `EXIF GPS is ~${formatDistanceMeters(distM!)} from Section 11 pin — verify photo`
                                : distM !== null
                                ? `~${formatDistanceMeters(distM)} from pin`
                                : 'No GPS metadata'}
                            </span>
                          </IndusBbgPrefillFieldWrapper>
                          {dateFlag && (
                            <span className="inline-flex items-center rounded border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Check capture date ({p.exifDate})
                            </span>
                          )}
                        </div>

                        {/* Optional Watermark / Timestamp Control */}
                        <div className="pt-1 border-t border-gray-100 space-y-1.5 print:hidden">
                          <div className="flex items-center justify-between gap-2">
                            <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#374151] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(p.stampEnabled)}
                                disabled={isReadOnly}
                                onChange={(e) => patchPhoto({ stampEnabled: e.target.checked })}
                                className="w-3 h-3 accent-[#9D4E88]"
                              />
                              <span>Stamp date/GPS on export</span>
                            </label>
                            {p.stampEnabled && (
                              <IndusBbgEditSwitch
                                checked={Boolean(p.stampEditOn)}
                                disabled={isReadOnly}
                                showReset={Boolean(p.stampEditOn)}
                                ariaLabel={`Toggle custom watermark text for photo ${idx + 1}`}
                                onToggle={(next) =>
                                  patchPhoto({
                                    stampEditOn: next,
                                    stampText: next ? p.stampText || autoStamp : '',
                                  })
                                }
                                onReset={() => patchPhoto({ stampEditOn: false, stampText: '' })}
                              />
                            )}
                          </div>
                          {p.stampEnabled && (
                            <IndusBbgPrefillFieldWrapper
                              id={`indus-bbg-photo-stamp-${p.id}`}
                              locked={!p.stampEditOn}
                              editOn={Boolean(p.stampEditOn)}
                              tooltip='Auto calculating from formatPhotoStamp(photo.exifDate || 1.E "date of visit", photo.exifLatLng || C24)'
                            >
                              <input
                                type="text"
                                readOnly={isReadOnly || !p.stampEditOn}
                                value={p.stampEditOn ? p.stampText || '' : autoStamp}
                                onChange={(e) => patchPhoto({ stampText: e.target.value })}
                                placeholder="Date / GPS watermark"
                                className={`w-full h-[30px] rounded border px-2 text-[11px] focus:outline-none ${
                                  p.stampEditOn
                                    ? 'bg-white border-[#16A34A] text-[#111827]'
                                    : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                }`}
                              />
                            </IndusBbgPrefillFieldWrapper>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </Section>

          {/* SECTION 13: Sign-Off Footer (C26 Light Stone, R124-R126) */}
          <Section id="section-13" title="Sign-Off Footer" number={13}>
            <div className="rounded-lg border border-[#78716C] border-l-4 bg-[#ECEAE6] p-4 md:p-5 print:bg-white print:border-black print:break-inside-avoid">
              <div className="grid grid-cols-1 md:grid-cols-[minmax(0,55%)_minmax(0,45%)] gap-5 items-start">
                {/* Left Pane: Signature & Seal of Valuer (C0-C4) */}
                <div className="space-y-3">
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-footer-firm" className="text-xs font-bold text-[#111827]">
                        Signature &amp; Seal of Valuer <span className="font-normal text-[#374151]">(Firm Name)</span>
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgFooterFirmNameEditOn)}
                        disabled={isReadOnly}
                        showReset={
                          Boolean(fields.indusBbgFooterFirmNameEditOn) ||
                          fields.indusBbgFooterFirmName !== INDUS_BBG_FOOTER_FIRM_DEFAULT
                        }
                        ariaLabel="Toggle manual edit for firm name"
                        onToggle={(next) => updateSection13({ indusBbgFooterFirmNameEditOn: next })}
                        onReset={() =>
                          updateSection13({
                            indusBbgFooterFirmName: INDUS_BBG_FOOTER_FIRM_DEFAULT,
                            indusBbgFooterFirmNameEditOn: false,
                          })
                        }
                      />
                    </div>
                    <input
                      id="indus-bbg-footer-firm"
                      type="text"
                      readOnly={isReadOnly || !fields.indusBbgFooterFirmNameEditOn}
                      value={fields.indusBbgFooterFirmName ?? ''}
                      onChange={(e) => updateSection13({ indusBbgFooterFirmName: e.target.value })}
                      className={`w-full h-[36px] rounded border px-3 text-sm font-medium focus:outline-none ${
                        fields.indusBbgFooterFirmNameEditOn && !isReadOnly
                          ? 'bg-white border-[#16A34A] text-[#111827]'
                          : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                      }`}
                    />
                    <p className="text-[11px] text-[#374151]">
                      Signing valuer (1.F): <span className="font-semibold text-[#111827]">{fields.indusBbgVettedByName || '-'}</span>
                    </p>
                    {section13Errors.firmName && (
                      <p className="text-xs font-semibold text-red-700 print:hidden">{section13Errors.firmName}</p>
                    )}
                  </div>

                  {/* Attach saved digital signature & seal */}
                  <div className="space-y-2 rounded border border-[#78716C]/50 bg-white/80 p-3">
                    <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#111827] cursor-pointer print:hidden">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusBbgFooterAttachSigSeal)}
                        disabled={isReadOnly}
                        onChange={(e) => updateSection13({ indusBbgFooterAttachSigSeal: e.target.checked })}
                        className="w-3.5 h-3.5 accent-[#16A34A]"
                      />
                      <span>Attach saved Digital Signature &amp; Seal image</span>
                    </label>

                    {fields.indusBbgFooterAttachSigSeal && (
                      <div className="rounded border border-dashed border-[#78716C]/50 bg-white p-2.5 flex items-center justify-center gap-4 min-h-[76px]">
                        {fields.indusBbgFooterSigImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={fields.indusBbgFooterSigImage}
                            alt="Custom Signature & Seal"
                            className="max-h-[70px] max-w-full object-contain"
                          />
                        ) : (
                          <>
                            {DEFAULT_VALUER_SIGNATURE && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={DEFAULT_VALUER_SIGNATURE}
                                alt="Saved Valuer Signature"
                                className="max-h-[42px] object-contain"
                              />
                            )}
                            {DEFAULT_VALUER_STAMP && (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                src={DEFAULT_VALUER_STAMP}
                                alt="Saved Official Seal"
                                className="max-h-[64px] object-contain"
                              />
                            )}
                          </>
                        )}
                      </div>
                    )}

                    {section13Warnings.sigMissing && (
                      <p className="text-xs font-medium text-amber-800 print:hidden">{section13Warnings.sigMissing}</p>
                    )}

                    {!isReadOnly && (
                      <div className="flex flex-wrap items-center gap-2 print:hidden">
                        <label className="inline-flex items-center gap-1.5 rounded border border-[#78716C] bg-white px-2.5 py-1 text-xs font-semibold text-[#111827] hover:bg-stone-50 cursor-pointer">
                          <Upload className="w-3.5 h-3.5" />
                          <span>{sigUploadBusy ? 'Loading...' : 'Upload Sig/Seal'}</span>
                          <input
                            type="file"
                            accept="image/png,image/jpeg,image/webp"
                            disabled={sigUploadBusy}
                            onChange={(e) => {
                              void handleSigUpload13(e.target.files?.[0]);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="button"
                          onClick={() => setSigPadOpen((v) => !v)}
                          className="inline-flex items-center gap-1.5 rounded border border-[#78716C] bg-white px-2.5 py-1 text-xs font-semibold text-[#111827] hover:bg-stone-50 cursor-pointer"
                        >
                          <PenTool className="w-3.5 h-3.5" />
                          <span>{sigPadOpen ? 'Hide Pad' : 'Draw Signature'}</span>
                        </button>
                        {fields.indusBbgFooterSigImage && (
                          <button
                            type="button"
                            onClick={() => updateSection13({ indusBbgFooterSigImage: '' })}
                            className="text-xs font-semibold text-[#78716C] hover:text-[#111827] underline cursor-pointer"
                          >
                            Use Profile Default
                          </button>
                        )}
                      </div>
                    )}

                    {sigPadOpen && !isReadOnly && (
                      <div className="space-y-2 pt-1 print:hidden">
                        <canvas
                          ref={sigCanvasRef}
                          width={340}
                          height={96}
                          className="w-full max-w-[340px] h-[96px] rounded border border-[#78716C] bg-white cursor-crosshair touch-none"
                          onMouseDown={(e) => {
                            const c = sigCanvasRef.current;
                            const ctx = c?.getContext('2d');
                            if (!c || !ctx) return;
                            const r = c.getBoundingClientRect();
                            ctx.strokeStyle = '#111827';
                            ctx.lineWidth = 2;
                            ctx.lineCap = 'round';
                            ctx.beginPath();
                            ctx.moveTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
                            setSigPadDrawing(true);
                          }}
                          onMouseMove={(e) => {
                            if (!sigPadDrawing) return;
                            const c = sigCanvasRef.current;
                            const ctx = c?.getContext('2d');
                            if (!c || !ctx) return;
                            const r = c.getBoundingClientRect();
                            ctx.lineTo(((e.clientX - r.left) / r.width) * c.width, ((e.clientY - r.top) / r.height) * c.height);
                            ctx.stroke();
                          }}
                          onMouseUp={() => setSigPadDrawing(false)}
                          onMouseLeave={() => setSigPadDrawing(false)}
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const c = sigCanvasRef.current;
                              const ctx = c?.getContext('2d');
                              if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
                            }}
                            className="rounded border border-gray-300 bg-white px-2.5 py-1 text-xs font-semibold text-[#374151] cursor-pointer"
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const c = sigCanvasRef.current;
                              if (!c) return;
                              updateSection13({
                                indusBbgFooterSigImage: c.toDataURL('image/png'),
                                indusBbgFooterAttachSigSeal: true,
                              });
                              setSigPadOpen(false);
                            }}
                            className="rounded border border-[#16A34A] bg-[#16A34A] px-2.5 py-1 text-xs font-semibold text-white cursor-pointer"
                          >
                            Save Drawn Signature
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                {/* Right Pane: Date: (R124) & Place: / Palace: (R125) */}
                <div className="space-y-4">
                  {/* R124: Date: */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-footer-date" className="text-xs font-bold text-[#111827]">
                        Date:
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#374151] cursor-pointer print:hidden">
                          <input
                            type="checkbox"
                            checked={fields.indusBbgFooterDateSameAsReport !== false}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection13({
                                indusBbgFooterDateSameAsReport: e.target.checked,
                                indusBbgFooterDateEditOn: false,
                              })
                            }
                            className="w-3.5 h-3.5 accent-[#16A34A]"
                          />
                          <span>Same as Report Date (1.D)</span>
                        </label>
                        <IndusBbgEditSwitch
                          checked={Boolean(fields.indusBbgFooterDateEditOn)}
                          disabled={isReadOnly}
                          showReset={Boolean(fields.indusBbgFooterDateEditOn)}
                          ariaLabel="Toggle manual edit for signing date"
                          onToggle={(next) => updateSection13({ indusBbgFooterDateEditOn: next })}
                          onReset={() => updateSection13({ indusBbgFooterDateEditOn: false })}
                        />
                      </div>
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-footer-date-wrapper"
                      locked={fields.indusBbgFooterDateSameAsReport !== false && !fields.indusBbgFooterDateEditOn}
                      editOn={Boolean(fields.indusBbgFooterDateEditOn)}
                      tooltip={
                        fields.indusBbgFooterDateSameAsReport !== false
                          ? 'Prefill from section 1.D, "Date of Valuation report"'
                          : undefined
                      }
                    >
                      <input
                        id="indus-bbg-footer-date"
                        type="date"
                        readOnly={
                          isReadOnly ||
                          (fields.indusBbgFooterDateSameAsReport !== false && !fields.indusBbgFooterDateEditOn)
                        }
                        value={toIndusBbgISODate(fields.indusBbgFooterDate)}
                        onChange={(e) => updateSection13({ indusBbgFooterDate: e.target.value })}
                        className={`w-full h-[36px] rounded border px-3 text-sm focus:outline-none ${
                          fields.indusBbgFooterDateSameAsReport !== false && !fields.indusBbgFooterDateEditOn
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : fields.indusBbgFooterDateEditOn
                            ? 'bg-white border-[#16A34A] text-[#111827]'
                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                        }`}
                      />
                    </IndusBbgPrefillFieldWrapper>
                    {section13Errors.date && (
                      <p className="text-xs font-semibold text-red-700 print:hidden">{section13Errors.date}</p>
                    )}
                    {section13Warnings.dateBeforeVisit && (
                      <p className="text-xs font-medium text-amber-800 print:hidden">{section13Warnings.dateBeforeVisit}</p>
                    )}
                    {section13Warnings.dateDiffers && (
                      <p className="text-xs font-medium text-amber-800 print:hidden">{section13Warnings.dateDiffers}</p>
                    )}
                  </div>

                  {/* R125: Place: (Template cell: Palace:) */}
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-bbg-footer-place" className="text-xs font-bold text-[#111827]">
                        Place: <span className="text-[11px] font-normal text-[#374151] print:hidden">(Template cell: Palace:)</span>
                      </label>
                      <IndusBbgEditSwitch
                        checked={Boolean(fields.indusBbgValuationPlaceEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusBbgValuationPlaceEditOn)}
                        ariaLabel="Toggle manual edit for signing place"
                        onToggle={(next) => updateSection13({ indusBbgValuationPlaceEditOn: next })}
                        onReset={() => updateSection13({ indusBbgValuationPlaceEditOn: false })}
                      />
                    </div>
                    <IndusBbgPrefillFieldWrapper
                      id="indus-bbg-footer-place-wrapper"
                      locked={!fields.indusBbgValuationPlaceEditOn}
                      editOn={Boolean(fields.indusBbgValuationPlaceEditOn)}
                      isSelect={true}
                      tooltip='Auto calculating from extractCityOrDistrict(3.A "Address of Property (at site) i.e. Postal address with Pin-code & Phone no of customer")'
                    >
                      <IndusBbgDropdownWithCustom
                        id="indus-bbg-footer-place"
                        value={fields.indusBbgValuationPlace || ''}
                        customMode={Boolean(fields.indusBbgValuationPlaceCustomMode)}
                        customText={fields.indusBbgValuationPlaceCustomText || ''}
                        options={INDUS_BBG_FOOTER_PLACE_OPTIONS}
                        disabled={isReadOnly || !fields.indusBbgValuationPlaceEditOn}
                        customPlaceholder="Enter custom city / place"
                        hasError={Boolean(section13Errors.place)}
                        errorText={section13Errors.place}
                        onSelectPreset={(val) =>
                          updateSection13({
                            indusBbgValuationPlace: val,
                            indusBbgValuationPlaceCustomMode: false,
                          })
                        }
                        onSelectCustom={() =>
                          updateSection13({
                            indusBbgValuationPlaceCustomMode: true,
                            indusBbgValuationPlace: fields.indusBbgValuationPlaceCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection13({
                            indusBbgValuationPlaceCustomMode: true,
                            indusBbgValuationPlaceCustomText: txt,
                            indusBbgValuationPlace: txt,
                          })
                        }
                      />
                    </IndusBbgPrefillFieldWrapper>
                  </div>
                </div>
              </div>
            </div>
          </Section>

          {/* SECTION 14: Documents */}
          <BaseDocumentsSection
            title="Documents" sectionNumber={14}
            sectionId="section-documents"
            isReadOnly={isReadOnly}
            {...getDocumentSectionProps(fields)}
          />

          {/* SECTION 15: Additional Maps */}
          <BaseMapsSection
            title="Additional Maps" sectionNumber={15}
            sectionId="section-maps"
            latitude={fields.indusBbgLatitude}
            longitude={fields.indusBbgLongitude}
            technicalAddress={fields.indusBbgPropertyAddressSite || ''}
            propertyAddress={fields.indusBbgPropertyAddressLegal || ''}
            isReadOnly={isReadOnly}
            {...getMapSectionProps(fields)}
          />

          {/* STANDARDIZED ACTION BAR */}
          <ReportActionBar
            isReadOnly={isReadOnly}
            userRole={userRole}
            autoSaveStatus={autoSaveStatus}
            message={message}
            loading={saving || submitting || previewing || docUploading || !!mapUploading || c25Uploading || mapUploadBusy || sigUploadBusy}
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
            setFields((prev: any) => {
              const existing: IndusBbgPhotoItem[] = Array.isArray(prev.indusBbgPhotoItems) ? prev.indusBbgPhotoItems : [];
              const nextItems: IndusBbgPhotoItem[] = [
                ...existing,
                ...selectedUrls.map((url, i) => ({
                  id: `photo-bucket-${Date.now()}-${i}`,
                  url,
                  name: `Photograph ${existing.length + i + 1}`,
                  captionPreset: '',
                  captionCustomMode: false,
                  captionCustomText: '',
                  includeInExport: true,
                  rotation: 0,
                  exifLat: null,
                  exifLng: null,
                  exifDate: '',
                  stampEnabled: false,
                  stampEditOn: false,
                  stampText: '',
                })),
              ];
              return { ...prev, ...syncLegacyPhotoArrays(nextItems) };
            });
            setShowBucketModal(false);
          }}
        />
      )}
    </div>
  );
}
