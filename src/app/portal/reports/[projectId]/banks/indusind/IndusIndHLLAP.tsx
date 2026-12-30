'use client';

import { parseSafeFloat } from '@/lib/bank-input-constraints';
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
  BaseMapsSection,
  BasePhotoBucketModal,
  fetchBytes,
  EarliestFieldVisitBadge,
  resolveReportService,
  resolveReportSubject,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  uploadReportMediaFiles,
} from '../BaseBankReportComponents';
import { rupeesInWords, formatIndianCurrency } from '@/lib/numberToWords';
import { BankConfig } from '@/lib/bank-fields';
import { PDFIndusIndHLLAPRenderer } from '@/lib/banks/pdf-indusind-hllap-renderer';
import { DEFAULT_VALUER_SIGNATURE, DEFAULT_VALUER_STAMP } from '@/lib/valuer-defaults';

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

// Section 5 (C07-C11) Constants & Helpers
const INDUS_DIRECTIONS = ['East', 'West', 'North', 'South'] as const;
const INDUS_LAND_USE_OPTIONS = ['Residential', 'Commercial', 'Industrial', 'Agriculture', 'NA'] as const;
const INDUS_INFRA_OPTIONS = ['Residential-developed', 'Commercial-developed', 'Mixed-developed'] as const;
const INDUS_LOCALITY_NATURE_OPTIONS = ['Developed', 'Developing', 'Under Developed'] as const;
const INDUS_LOCALITY_CLASS_OPTIONS = ['Posh', 'Upper Middle Class', 'Middle Class', 'Lower Middle Class'] as const;
const INDUS_LOCATION_LIMIT_OPTIONS = ['B.D.A. Limit', 'Nagar Nigam', 'Municipal Limit', 'Gram Panchayat'] as const;
const INDUS_ELECTRICITY_OPTIONS = ['Residential', 'Commercial'] as const;
const INDUS_PROPERTY_TYPE_OPTIONS = ['Residential', 'Commercial', 'Industrial', 'Land'] as const;
const INDUS_FLOOR_USAGE_OPTIONS = ['Residential', 'Commercial', 'Parking', 'Storage', 'Vacant'] as const;
const INDUS_STRUCTURE_TYPE_OPTIONS = ['RCC Framed', 'Load Bearing', 'Mixed'] as const;
const INDUS_RATING_OPTIONS = ['Good', 'Fair', 'Average', 'Poor'] as const;
const INDUS_AMENITIES_OPTIONS = [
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

function stripIndusPlaceholderSlash(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s) return '';
  if (/^(yes\s*\/\s*no)$/i.test(s)) return '';
  if (s.includes('/') && /(residential|developed|posh|good|rcc framed|b\.d\.a\. limit)/i.test(s)) return '';
  return s;
}

function cleanIndusCount(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s || s === '`') return '';
  const n = parseInt(s.replace(/[^\d]/g, ''), 10);
  return Number.isNaN(n) || n < 0 ? '' : String(n);
}

function cleanIndusYearsNum(v: unknown): string {
  const s = String(v ?? '').trim();
  if (!s || /^n\/?\.?a\.?$/i.test(s)) return '';
  const match = s.match(/\d+/);
  return match ? String(Math.max(0, parseInt(match[0], 10))) : '';
}

function formatIndusYearsExport(v: unknown, isNA: boolean): string {
  if (isNA) return 'N.A.';
  const n = cleanIndusYearsNum(v);
  return n ? `${n}-Years` : '';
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

function computeIndusBoundaryMatch(state: Record<string, any>): {
  match: '' | 'Yes' | 'No';
  hasPartialWarning: boolean;
} {
  let anyEntered = false;
  let allStrict = true;
  let anyPartialDiff = false;

  for (const dir of INDUS_DIRECTIONS) {
    const docNA = Boolean(state[`indusBoundary${dir}DocNA`]);
    const d = docNA ? '' : String(state[`indusBoundary${dir}Doc`] ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
    const s = String(state[`indusBoundary${dir}Site`] ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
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

function getDefaultIndusFloors(rawFloors?: any[]): any[] {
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
      rooms: cleanIndusCount(f.rooms),
      kitchens: cleanIndusCount(f.kitchens),
      bathrooms: cleanIndusCount(f.bathrooms),
      halls: cleanIndusCount(f.halls),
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
  for (const dir of INDUS_DIRECTIONS) {
    const docNA = Boolean(next[`indusBoundary${dir}DocNA`]);
    const sameDoc = Boolean(next[`indusBoundary${dir}SameAsDoc`]);
    const editOn = Boolean(next[`indusBoundary${dir}SiteEditOn`]);
    if (docNA) {
      patch[`indusBoundary${dir}Doc`] = 'N.A.';
    }
    if (sameDoc && !editOn && !docNA) {
      patch[`indusBoundary${dir}Site`] = String(next[`indusBoundary${dir}Doc`] ?? '').trim();
    }
  }

  const mergedForMatch = { ...next, ...patch };
  const matchEval = computeIndusBoundaryMatch(mergedForMatch);

  // 5.B Matching & Remarks
  const matchNA = Boolean(next.indusBoundariesMatchingNA);
  const remarksNA = Boolean(next.indusBoundariesRemarksNA);
  const nextMatch = matchNA
    ? 'N.A.'
    : !next.indusBoundariesMatchingEditOn
      ? matchEval.match
      : String(next.indusBoundariesMatching ?? '');
  patch.indusBoundariesMatching = nextMatch;

  patch.indusBoundariesRemarks = remarksNA
    ? 'N.A.'
    : !next.indusBoundariesRemarksEditOn
      ? nextMatch === 'Yes'
        ? 'Boundary matching as per document'
        : nextMatch === 'No'
          ? 'Boundary mismatch observed — specify side'
          : ''
      : String(next.indusBoundariesRemarks ?? '');

  // 5.C Plot details extraction from 3.B
  const plotDocNA = Boolean(next.indusPlotDetailsDocNA);
  patch.indusPlotDetailsDoc = plotDocNA
    ? 'N.A.'
    : next.indusPlotDetailsExtract3B && !next.indusPlotDetailsDocEditOn
      ? extractPlotAndKhataFrom3B(next.indusPropertyAddressLegal || '')
      : String(next.indusPlotDetailsDoc ?? '');

  // 5.E Approved Land/Building Use from 4.D
  const landUseNA = Boolean(next.indusApprovedLandUseNA);
  if (landUseNA) {
    patch.indusApprovedLandUse = 'NA';
  } else if (!next.indusApprovedLandUseEditOn) {
    const u4D = String(next.indusApprovedUsage ?? '').trim();
    if (u4D && (INDUS_LAND_USE_OPTIONS as readonly string[]).includes(u4D)) {
      patch.indusApprovedLandUse = u4D;
    } else if (/^n\/?\.?a\.?$/i.test(u4D)) {
      patch.indusApprovedLandUse = 'NA';
    }
  }

  // 5.I Property Location from 4.A Approving Authority
  if (!next.indusPropertyLocationLimitEditOn) {
    const mapped = authorityLimitMap(next.indusLayoutAuthority || '');
    if (mapped) {
      patch.indusPropertyLocationLimit = mapped;
    }
  }

  // 5.L Type of Property from 4.E
  if (!next.indusTypeOfPropertyEditOn) {
    const u4E = String(next.indusUsageAtSite ?? '').trim();
    if (['Residential', 'Commercial', 'Industrial'].includes(u4E)) {
      patch.indusTypeOfProperty = u4E;
    }
  }

  // 5.M Floor usage prefill from 4.E
  const u4EForFloor = String(next.indusUsageAtSite ?? '').trim();
  const floors: any[] = Array.isArray(next.indusFloorDescriptionItems)
    ? next.indusFloorDescriptionItems
    : [];
  patch.indusFloorDescriptionItems = floors.map((f) => {
    if (!f.included) return f;
    if (f.usageNA) return { ...f, usage: 'N.A.' };
    if (!f.usageEditOn && u4EForFloor && !/^n\/?\.?a\.?$/i.test(u4EForFloor)) {
      return { ...f, usage: u4EForFloor };
    }
    return f;
  });

  // 5.Q Age & Residual Age
  const ageNA = Boolean(next.indusAgeOfPropertyNA);
  const resNA = ageNA ? true : Boolean(next.indusResidualAgeNA);
  const baseLife = getStructureBaseLife(next.indusTypeOfStructure || '');
  patch.indusResidualAgeNA = resNA;
  if (ageNA) {
    patch.indusAgeOfProperty = 'N.A.';
  }
  if (resNA) {
    patch.indusResidualAge = 'N.A.';
  } else if (!next.indusResidualAgeEditOn) {
    const ageNum = cleanIndusYearsNum(next.indusAgeOfProperty);
    patch.indusResidualAge = ageNum ? String(Math.max(0, baseLife - parseInt(ageNum, 10))) : '';
  }

  // 5.R Amenities
  const amenNA = Boolean(next.indusAmenitiesNA);
  const selAmen: string[] = Array.isArray(next.indusSelectedAmenities)
    ? next.indusSelectedAmenities
    : [];
  patch.indusAmenities = amenNA
    ? 'N.A.'
    : !next.indusAmenitiesEditOn
      ? [
          ...selAmen.filter(Boolean),
          ...(next.indusAmenitiesOtherChecked && String(next.indusAmenitiesOtherText ?? '').trim()
            ? [String(next.indusAmenitiesOtherText).trim()]
            : []),
        ].join(', ')
      : String(next.indusAmenities ?? '');

  return patch;
}

// Section 6 (C12) Constants & Helpers
const INDUS_OCC_STATUS_OPTIONS = ['Occupied', 'Vacant', 'Partially Occupied'] as const;
const INDUS_OCC_BY_OPTIONS = ['Owner', 'Tenant', 'Relative', 'Vacant'] as const;

function deriveOccupancyStatusFrom1B(occ1B: unknown): string {
  const s = String(occ1B ?? '').trim();
  if (!s) return '';
  if (s === 'Vacant') return 'Vacant';
  if (s === 'Mixed') return 'Partially Occupied';
  return 'Occupied';
}

function clampIndusPct(val: unknown): number {
  const n = parseFloat(String(val ?? '').replace(/[^0-9.\-]/g, ''));
  if (Number.isNaN(n)) return 100;
  return Math.min(100, Math.max(0, Math.round(n)));
}

function formatIndusCurrencyDisplay(val: unknown, isNA: boolean): string {
  if (isNA) return 'N.A.';
  const s = String(val ?? '').replace(/[^0-9.]/g, '');
  if (!s) return '';
  const n = parseFloat(s);
  if (Number.isNaN(n)) return '';
  return `Rs. ${formatIndianCurrency(Math.round(n))}/-`;
}

/** Single-pass sync for Section 6 (C12: Occupancy Details) driven by 1.B and internal R053 rules */
function computeSyncedSection6State(next: Record<string, any>) {
  const occ1B = String(next.indusPropertyOccupiedBy ?? '').trim();

  // R053 Left: Status of Occupancy (derived from 1.B when Edit Switch is OFF)
  const occStatus = !next.indusOccupancyStatusEditOn
    ? deriveOccupancyStatusFrom1B(occ1B) || String(next.indusOccupancyStatus ?? '')
    : String(next.indusOccupancyStatus ?? '');

  // R053 Right: Occupied by (direct prefill from 1.B when Edit Switch is OFF & not N.A.)
  const occByNA = Boolean(next.indusOccupiedByNA);
  const occBy = occByNA
    ? 'N.A.'
    : !next.indusOccupiedByEditOn
      ? occ1B || String(next.indusOccupiedBy ?? '')
      : String(next.indusOccupiedBy ?? '');

  // R054 Left: Relationship of Occupant with customer
  const autoRelNA = ['Owner', 'Vacant', 'N.A.'].includes(occBy);
  const relNA = !next.indusRelationshipOccupantEditOn
    ? autoRelNA
    : Boolean(next.indusRelationshipOccupantNA);
  const relVal = relNA ? 'NA' : String(next.indusRelationshipOccupant ?? '');

  // R054 Right: Since
  const autoSinceNA = occStatus === 'Vacant';
  const sinceNA = !next.indusOccupantSinceEditOn
    ? autoSinceNA
    : Boolean(next.indusOccupantSinceNA);
  const sinceVal = sinceNA ? 'N.A.' : String(next.indusOccupantSince ?? '');

  // R055 Left: Completion Status (default 100% / 1.0 decimal for XLS 0% parity)
  const compNA = Boolean(next.indusCompletionStatusNA);
  const compPct = compNA ? 0 : clampIndusPct(next.indusCompletionStatusPct ?? next.indusCompletionStatus ?? 100);
  const compExport = compNA ? 'N.A.' : `${compPct}%`;
  const compDecimal = compNA ? null : Number((compPct / 100).toFixed(4));

  // R055 Right: Rental value
  const isTenantLike = occBy.toLowerCase().includes('tenant');
  const autoRentNA = !isTenantLike;
  const rentNA = !next.indusRentalValueEditOn
    ? autoRentNA
    : Boolean(next.indusRentalValueNA);
  const rentRaw = rentNA ? '' : String(next.indusRentalValue ?? '').replace(/[^0-9.]/g, '');

  return {
    indusOccupancyStatus: occStatus,
    indusOccupiedByNA: occByNA,
    indusOccupiedBy: occBy,
    indusRelationshipOccupantNA: relNA,
    indusRelationshipOccupant: relVal,
    indusOccupantSinceNA: sinceNA,
    indusOccupantSince: sinceVal,
    indusCompletionStatusNA: compNA,
    indusCompletionStatusPct: compPct,
    indusCompletionStatus: compExport,
    indusCompletionStatusDecimal: compDecimal,
    indusRentalValueNA: rentNA,
    indusRentalValue: rentNA ? 'N.A.' : rentRaw,
  };
}

// Section 7 (C13) Auto-Draft Helper
function deriveIndusFloorConfig(floors: any[]): string {
  const active = (Array.isArray(floors) ? floors : []).filter((f) => f && f.included !== false);
  if (active.length === 0) return '';
  const hasBasement = active.some((f) => String(f.floor || '').toLowerCase().includes('basement'));
  const aboveCount = active.filter((f) => !String(f.floor || '').toLowerCase().includes('basement')).length;
  const gPart = aboveCount <= 0 ? '' : aboveCount === 1 ? 'G' : `G+${aboveCount - 1}`;
  if (hasBasement && gPart) return `B+${gPart}`;
  if (hasBasement) return 'Basement';
  return gPart;
}

function deriveIndusSpecificComment(state: Record<string, any>): string {
  const propType = String(state.indusTypeOfProperty ?? '').trim();
  const fc = deriveIndusFloorConfig(state.indusFloorDescriptionItems || []);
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
  const isNA = Boolean(next.indusSpecificCommentsNA);
  if (isNA) {
    return {
      indusSpecificCommentsNA: true,
      indusSpecificComments: 'N.A.',
    };
  }
  const autoDraft = deriveIndusSpecificComment(next);
  return {
    indusSpecificCommentsNA: false,
    indusSpecificComments: !next.indusSpecificCommentsEditOn
      ? autoDraft || String(next.indusSpecificComments ?? '')
      : String(next.indusSpecificComments ?? ''),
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

function fmtIndusRs(n: number): string {
  return `Rs.${formatIndianCurrency(Math.round(n))}/-`;
}

function normalizeIndusBldgRows(rawRows: any, floorItems: any[]): any[] {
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
  const mode: 'land_building' | 'flat' = next.indusValuationMode === 'flat' ? 'flat' : 'land_building';
  const sec8aNA = mode === 'flat' ? true : Boolean(next.indus8aNA);
  const sec8bNA = mode === 'land_building' ? true : Boolean(next.indus8bNA);

  // Sync C14 & C16 floor rows from 5.M
  const syncedRows = normalizeIndusBldgRows(next.indusBldgValueRows, next.indusFloorDescriptionItems || []);

  // C14 Land Area
  const landAppNum = toNum0(next.indusValuationLandAreaApp);
  const landAct = next.indusLandActualSameAsApproved && !next.indusValuationLandAreaActEditOn
    ? String(next.indusValuationLandAreaApp ?? '')
    : String(next.indusValuationLandAreaAct ?? '');
  const landActNum = toNum0(landAct);

  // C14 Floors & Totals
  let totalAppBUA = 0;
  let totalActBUA = 0;
  let totalConstCost = 0;
  const useLeast = next.indusUseLeastArea !== false;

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

  const finalAppBUA = next.indusTotalAppBUAEditOn ? toNum0(next.indusTotalAppBUA) : totalAppBUA;
  const finalActBUA = next.indusTotalActBUAEditOn ? toNum0(next.indusTotalActBUA) : totalActBUA;

  // C15 Land Valuation
  const rateLowNum = toNum0(next.indusPrevailingLandLow);
  const rateHighNum = toNum0(next.indusPrevailingLandHigh);
  const adoptedRate = !next.indusLandRateAdoptedEditOn
    ? String(next.indusPrevailingLandHigh ?? '')
    : String(next.indusLandRateAdopted ?? '');
  const adoptedRateNum = toNum0(adoptedRate);
  const rateUnit: 'Per Sq.ft' | 'Per Sq.yd' = next.indusLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sq.ft';
  const minLandArea = Math.min(landAppNum, landActNum);
  const calcLandVal = sec8aNA
    ? 0
    : rateUnit === 'Per Sq.yd'
      ? Math.round((minLandArea / 9) * adoptedRateNum)
      : Math.round(minLandArea * adoptedRateNum);
  const finalLandVal = next.indusTotalLandValueEditOn ? toNum0(next.indusTotalLandValueNum) : calcLandVal;

  // C17 Construction & FMV Summary
  const finalConstVal = next.indusTotalConstructionValEditOn ? toNum0(next.indusTotalConstructionValNum) : totalConstCost;
  const depNA = Boolean(next.indusDepreciationNA);
  const age5Q = parseInt(cleanIndusYearsNum(next.indusAgeOfProperty), 10);
  const baseLife = getStructureBaseLife(next.indusTypeOfStructure || '');
  const autoAgeDepPct = !Number.isNaN(age5Q) ? Math.min(100, Math.max(0, Number(((age5Q / baseLife) * 100).toFixed(2)))) : 0;
  const depPct = depNA
    ? 0
    : next.indusDepSuggestFromAge && !next.indusDepreciationPctEditOn
      ? autoAgeDepPct
      : Math.min(100, Math.max(0, toNum0(next.indusDepreciationPct)));
  const depDeducted = depNA ? 0 : Math.round((finalConstVal * depPct) / 100);
  const calcAfterDep = Math.max(0, finalConstVal - depDeducted);
  const finalAfterDep = next.indusDepreciatedConstValEditOn ? toNum0(next.indusDepreciatedConstValNum) : calcAfterDep;
  const finalConstTotal = next.indusFinalConstValEditOn
    ? toNum0(next.indusFinalConstValNum)
    : depNA
      ? finalConstVal
      : finalAfterDep;
  const calcFMV8a = finalLandVal + finalConstTotal;
  const finalFMV8a = next.indusTotalFMV8aEditOn ? toNum0(next.indusTotalFMV8aNum) : calcFMV8a;

  // C18 & C19 Flat / Shop Valuation (8b)
  const flatBUAAppNum = next.indusFlatApp_BUANA ? 0 : toNum0(next.indusFlatApp_BUA);
  const flatBUAActNum = sec8bNA ? 0 : toNum0(next.indusFlatAct_BUA);
  const flatSBUAAppNum = next.indusFlatApp_SBUANA ? 0 : toNum0(next.indusFlatApp_SBUA);
  const flatSBUAActNum = next.indusFlatAct_SBUANA ? 0 : toNum0(next.indusFlatAct_SBUA);
  const flatTerrAppNum = next.indusFlatApp_TerraceNA ? 0 : toNum0(next.indusFlatApp_Terrace);
  const flatTerrActNum = next.indusFlatAct_TerraceNA ? 0 : toNum0(next.indusFlatAct_Terrace);
  const flatRateAppNum = toNum0(next.indusFlatRateApp);
  const flatRateActNum = toNum0(next.indusFlatRateAct);
  const flatTerrRateNum = toNum0(next.indusFlatTerraceRate);
  const flatAmenAppNum = next.indusFlatAmenitiesAppNA ? 0 : toNum0(next.indusFlatAmenitiesApp);
  const flatAmenActNum = next.indusFlatAmenitiesActNA ? 0 : toNum0(next.indusFlatAmenitiesAct);

  const flatValAppCalc = Math.round((flatSBUAAppNum > 0 ? flatSBUAAppNum : flatBUAAppNum) * flatRateAppNum);
  const flatValActCalc = Math.round((flatSBUAActNum > 0 ? flatSBUAActNum : flatBUAActNum) * flatRateActNum);
  const flatValAppFinal = next.indusFlatValAppEditOn ? toNum0(next.indusFlatValApp) : flatValAppCalc;
  const flatValActFinal = next.indusFlatValActEditOn ? toNum0(next.indusFlatValAct) : flatValActCalc;

  const terrValAppCalc = Math.round(flatTerrAppNum * flatTerrRateNum);
  const terrValActCalc = Math.round(flatTerrActNum * flatTerrRateNum);
  const terrValAppFinal = next.indusFlatTerrValAppEditOn ? toNum0(next.indusFlatTerrValApp) : terrValAppCalc;
  const terrValActFinal = next.indusFlatTerrValActEditOn ? toNum0(next.indusFlatTerrValAct) : terrValActCalc;

  const flatDepNA = sec8bNA ? true : Boolean(next.indusFlatDepNA);
  const flatDepPct = flatDepNA ? 0 : Math.min(100, Math.max(0, toNum0(next.indusFlatDepPct)));
  const flatDepAmtCalc = Math.round((flatValActFinal * flatDepPct) / 100);
  const flatDepAmtFinal = next.indusFlatDepAmtEditOn ? toNum0(next.indusFlatDepAmt) : flatDepAmtCalc;

  const fmvFlatCalc = Math.max(0, flatValActFinal + flatAmenActNum - (flatDepNA ? 0 : flatDepAmtFinal));
  const fmvFlatFinal = next.indusFlatFMVEditOn ? toNum0(next.indusFlatFMVNum) : fmvFlatCalc;
  const fmvTerrNA = sec8bNA || Boolean(next.indusFlatApp_TerraceNA && next.indusFlatAct_TerraceNA) || Boolean(next.indusTerraceFMVNA);
  const fmvTerrFinal = fmvTerrNA ? 0 : next.indusTerraceFMVEditOn ? toNum0(next.indusTerraceFMVNum) : terrValActFinal;
  const fmvProp8bCalc = fmvFlatFinal + fmvTerrFinal;
  const fmvProp8bFinal = next.indusPropertyFMVFlatEditOn ? toNum0(next.indusPropertyFMVFlatNum) : fmvProp8bCalc;

  // Routing Declaration (4) strictly from active mode
  const activeFMV = mode === 'flat' ? (sec8bNA ? 0 : fmvProp8bFinal) : (sec8aNA ? 0 : finalFMV8a);

  const prevailingRangeStr = rateLowNum || rateHighNum
    ? `Rs. ${formatIndianCurrency(Math.round(rateLowNum))}/- to @ Rs. ${formatIndianCurrency(Math.round(rateHighNum))}/- ${rateUnit}`
    : '';

  return {
    indusValuationMode: mode,
    indus8aNA: sec8aNA,
    indus8bNA: sec8bNA,
    indusValuationLandAreaAct: landAct,
    indusBldgValueRows: finalRows,
    indusTotalAppBUA: sec8aNA ? 'N.A.' : next.indusTotalAppBUAEditOn ? String(next.indusTotalAppBUA ?? '') : finalAppBUA.toFixed(2),
    indusTotalActBUA: sec8aNA ? 'N.A.' : next.indusTotalActBUAEditOn ? String(next.indusTotalActBUA ?? '') : finalActBUA.toFixed(2),
    indusPrevailingLandRange: sec8aNA ? 'N.A.' : prevailingRangeStr,
    indusLandRateAdopted: adoptedRate,
    indusLandRateUnit: rateUnit,
    indusTotalLandValueNum: finalLandVal,
    indusTotalLandValue: sec8aNA ? 'N.A.' : fmtIndusRs(finalLandVal),
    indusTotalConstructionValNum: finalConstVal,
    indusTotalConstructionVal: sec8aNA ? 'N.A.' : fmtIndusRs(finalConstVal),
    indusDepreciationPct: depNA ? 'N.A.' : String(depPct),
    indusDepreciationDeductedNum: depDeducted,
    indusDepreciationPctText: depNA
      ? 'N.A.'
      : `${depPct}%${next.indusDepreciationBasisNote ? ` ${String(next.indusDepreciationBasisNote).trim()}` : ''}`,
    indusDepreciatedConstValNum: finalAfterDep,
    indusDepreciatedConstVal: sec8aNA || depNA ? 'N.A.' : fmtIndusRs(finalAfterDep),
    indusFinalConstValNum: finalConstTotal,
    indusFinalConstVal: sec8aNA ? 'N.A.' : fmtIndusRs(finalConstTotal),
    indusTotalFMV8aNum: finalFMV8a,
    indusTotalFMV8a: sec8aNA ? 'N.A.' : fmtIndusRs(finalFMV8a),

    indusFlatValApp: sec8bNA || next.indusFlatValAppNA ? 'N.A.' : String(flatValAppFinal),
    indusFlatValAct: sec8bNA || next.indusFlatValActNA ? 'N.A.' : String(flatValActFinal),
    indusFlatTerrValApp: sec8bNA || next.indusFlatApp_TerraceNA ? 'N.A.' : String(terrValAppFinal),
    indusFlatTerrValAct: sec8bNA || next.indusFlatAct_TerraceNA ? 'N.A.' : String(terrValActFinal),
    indusFlatDepNA: flatDepNA,
    indusFlatDepPct: flatDepNA ? 'N.A.' : String(flatDepPct),
    indusFlatDepAmt: flatDepNA ? 'N.A.' : String(flatDepAmtFinal),
    indusFlatFMVNum: fmvFlatFinal,
    indusFlatFMV: sec8bNA ? 'NA' : fmtIndusRs(fmvFlatFinal),
    indusTerraceFMVNA: fmvTerrNA,
    indusTerraceFMVNum: fmvTerrFinal,
    indusTerraceFMV: fmvTerrNA ? 'NA' : fmtIndusRs(fmvTerrFinal),
    indusPropertyFMVFlatNum: fmvProp8bFinal,
    indusPropertyFMVFlat: sec8bNA ? 'NA' : fmtIndusRs(fmvProp8bFinal),

    indusActiveFMV8Num: activeFMV,
  };
}

// Section 9 (C21-C22) Deviation Table & Narrative Remarks Helpers
const INDUS_SETBACK_SIDES = ['Front', 'Rear', 'Left', 'Right'] as const;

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
  for (const dir of INDUS_DIRECTIONS) {
    const siteVal = String(state[`indusBoundary${dir}Site`] ?? '').trim();
    const docVal = state[`indusBoundary${dir}DocNA`] ? '' : String(state[`indusBoundary${dir}Doc`] ?? '').trim();
    if (/road/i.test(docVal)) return docVal;
    if (/road/i.test(siteVal)) return siteVal;
  }
  return 'accessible road';
}

function deriveIndusDeviationRemarks(state: Record<string, any>): string {
  const fc = deriveIndusFloorConfig(state.indusFloorDescriptionItems || []) || 'G';
  const propType = String(state.indusTypeOfProperty ?? '').trim().toLowerCase() || 'residential';
  const landArea = toNum0(state.indusValuationLandAreaAct || state.indusValuationLandAreaApp);
  const actualBUA = toNum0(state.indusTotalActBUA);
  const planSentence =
    state.indusLayoutPlanProvided === 'Yes' && !state.indusLayoutAuthorityNA
      ? `Plan has been approved by ${String(state.indusLayoutAuthority || '').trim()}${
          !state.indusLayoutDateNumberNA && String(state.indusLayoutDateNumber || '').trim()
            ? `, ${String(state.indusLayoutDateNumber).trim()}`
            : ''
        }.`
      : 'Approved plan was not provided.';
  const dist = String(state.indusDistanceFromOffice ?? '').trim() || 'nearby distance';
  const road = getApproachRoadFrom5A(state);
  const occ = String(state.indusPropertyOccupiedBy ?? '').trim().toLowerCase() || 'vacant';
  const basisSummary =
    state.indusValuationMode === 'flat'
      ? 'flat / unit area valuation basis'
      : `${state.indusUseLeastArea !== false ? 'least' : 'approved'} BUA of ${fc} ${propType} building`;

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
  return INDUS_SETBACK_SIDES.map((side) => {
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
  const is8aActive = next.indusValuationMode !== 'flat' && !next.indus8aNA;
  const bldgRows: any[] = Array.isArray(next.indusBldgValueRows) ? next.indusBldgValueRows : [];
  const floorItems5M: any[] = Array.isArray(next.indusFloorDescriptionItems) ? next.indusFloorDescriptionItems : [];
  const activeFloorCount = floorItems5M.filter((f) => f && f.included !== false).length;

  const baseRows = buildDefaultDeviationRows(next.indusDeviationRows, bldgRows);
  const syncedRows = baseRows.map((r) => {
    if (r.rowNA) {
      return { ...r, app: 'N.A.', site: 'N.A.', dev: 'N.A.', pct: 'N.A.', pctNA: true };
    }
    let appVal = r.app;
    let siteVal = r.site;

    if (r.sourceKind === 'land_8a' && is8aActive) {
      if (!r.appEditOn) appVal = String(toNum0(next.indusValuationLandAreaApp).toFixed(2));
      if (!r.siteEditOn) siteVal = String(toNum0(next.indusValuationLandAreaAct).toFixed(2));
    } else if (r.sourceKind === 'floors_5m') {
      if (!r.siteEditOn) siteVal = String(activeFloorCount);
    } else if (r.sourceKind === 'total_bua_8a' && is8aActive) {
      if (!r.appEditOn) appVal = String(toNum0(next.indusTotalAppBUA).toFixed(2));
      if (!r.siteEditOn) siteVal = String(toNum0(next.indusTotalActBUA).toFixed(2));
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
  const sbNA = Boolean(next.indusSetbacksNA);
  const sbUnit: 'ft' | 'm' = next.indusSetbackUnit === 'm' ? 'm' : 'ft';
  const sbNote = sbNA
    ? !next.indusSetbackPlanNoteEditOn
      ? 'Plan details not provided'
      : String(next.indusSetbackPlanNote ?? 'Plan details not provided')
    : String(next.indusSetbackPlanNote ?? '');
  const sbRows = buildDefaultSetbackRows(next.indusSetbackRows).map((sb) => {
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
  const autoRemarks = deriveIndusDeviationRemarks({ ...next, indusDeviationRows: syncedRows });
  const finalRemarks = !next.indusSynthesizedRemarksEditOn
    ? autoRemarks
    : String(next.indusSynthesizedRemarks ?? '');

  return {
    indusDeviationRows: syncedRows,
    indusSetbacksNA: sbNA,
    indusSetbackUnit: sbUnit,
    indusSetbackPlanNote: sbNote,
    indusSetbackRows: sbRows,
    indusSynthesizedRemarks: finalRemarks,
  };
}

// Section 10 (C23) Declaration & Indian Currency Words Helpers
function formatIndianWhole(amount: number | string | null | undefined): string {
  const n = Math.round(toNum0(amount));
  return formatIndianCurrency(n).replace(/\.00$/, '');
}

const INDUS_WORDS_ONES = [
  '', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine',
  'Ten', 'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen',
  'Seventeen', 'Eighteen', 'Nineteen',
];
const INDUS_WORDS_TENS = [
  '', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety',
];

function indusTwoDigits(n: number): string {
  if (n < 20) return INDUS_WORDS_ONES[n];
  return INDUS_WORDS_TENS[Math.floor(n / 10)] + (n % 10 ? ` ${INDUS_WORDS_ONES[n % 10]}` : '');
}

function indusThreeDigits(n: number): string {
  if (n === 0) return '';
  if (n < 100) return indusTwoDigits(n);
  return `${INDUS_WORDS_ONES[Math.floor(n / 100)]} Hundred${n % 100 ? ` ${indusTwoDigits(n % 100)}` : ''}`;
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
  if (crore > 0) parts.push(`${indusTwoDigits(crore)} ${crore === 1 ? 'Crore' : 'Crores'}`);
  if (lakh > 0) parts.push(`${indusTwoDigits(lakh)} ${lakh === 1 ? 'Lakh' : 'Lakhs'}`);
  if (thousand > 0) parts.push(`${indusTwoDigits(thousand)} Thousand`);
  if (remainder > 0) parts.push(indusThreeDigits(remainder));

  return `(Rupees ${parts.join(' ')} Only)`;
}

/** Single-pass sync for Section 10 (C23 Declaration) respecting Edit Switches */
function computeSyncedSection10State(next: Record<string, any>) {
  const mode = next.indusValuationMode === 'flat' ? 'flat' : 'land_building';
  const activeFMV8 =
    mode === 'flat'
      ? next.indus8bNA
        ? 0
        : Math.round(toNum0(next.indusPropertyFMVFlatNum))
      : next.indus8aNA
      ? 0
      : Math.round(toNum0(next.indusTotalFMV8aNum));

  const fmvEditOn = Boolean(next.indusDeclFMVEditOn);
  const declFMVNum = fmvEditOn ? Math.round(toNum0(next.indusDeclFMVNum)) : activeFMV8;
  const formattedFMV = fmtIndusRs(declFMVNum);

  const wordsEditOn = Boolean(next.indusDeclFMVWordsEditOn);
  const fmvWords = wordsEditOn ? String(next.indusFMVWords ?? '') : toIndianCurrencyWords(declFMVNum);

  return {
    indusActiveFMV8Num: activeFMV8,
    indusDeclFMVNum: declFMVNum,
    indusTotalFMVLandBldg: formattedFMV,
    indusFMVWords: fmvWords,
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 11 (C24): PROPERTY LOCATION MAP Helpers (R118-R119)
// ─────────────────────────────────────────────────────────────────────────────
function parseIndusCoord(raw: unknown, axis: 'lat' | 'lon'): number | null {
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

function parseIndusCombinedCoords(raw: string): { lat: string; lon: string } | null {
  const s = raw.trim();
  if (!s.includes(',') && !s.includes(' ')) return null;
  const parts = s.split(/[,\s]+/).filter(Boolean);
  if (parts.length !== 2) return null;
  const lat = parseIndusCoord(parts[0], 'lat');
  const lon = parseIndusCoord(parts[1], 'lon');
  if (lat === null || lon === null) return null;
  return { lat: lat.toFixed(6), lon: lon.toFixed(6) };
}

function getIndusLocationMapHeading(latVal: unknown, lonVal: unknown): string {
  const lat = parseIndusCoord(latVal, 'lat');
  const lon = parseIndusCoord(lonVal, 'lon');
  const latStr = lat !== null ? lat.toFixed(6) : '-';
  const lonStr = lon !== null ? lon.toFixed(6) : '-';
  return `PROPERTY LOCATION MAP (Latitude-${latStr}, Longitude-${lonStr})`;
}

function indusLatLonToTile(lat: number, lon: number, zoom: number): { x: number; y: number } {
  const n = Math.pow(2, zoom);
  const x = ((lon + 180) / 360) * n;
  const rad = (lat * Math.PI) / 180;
  const y = ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) * n;
  return { x, y };
}

function indusTileToLatLon(x: number, y: number, zoom: number): { lat: number; lon: number } {
  const n = Math.pow(2, zoom);
  const lon = (x / n) * 360 - 180;
  const latRad = Math.atan(Math.sinh(Math.PI * (1 - (2 * y) / n)));
  const lat = (latRad * 180) / Math.PI;
  return { lat: Math.round(lat * 1e6) / 1e6, lon: Math.round(lon * 1e6) / 1e6 };
}

function indusTileUrl(z: number, x: number, y: number, satellite: boolean): string {
  const n = Math.pow(2, z);
  const wrapX = ((x % n) + n) % n;
  if (satellite) {
    return `https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/${z}/${y}/${wrapX}`;
  }
  return `https://tile.openstreetmap.org/${z}/${wrapX}/${y}.png`;
}

async function resolveIndusImageBytes(src?: string | null): Promise<Uint8Array | null> {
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
async function renderIndusMapSnapshot(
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

  const center = indusLatLonToTile(lat, lon, zoom);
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
          img.src = indusTileUrl(zoom, tx, ty, includeSatelliteView);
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

async function compressIndusMapFileToDataUrl(file: File): Promise<string> {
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
const INDUS_PHOTO_CAPTION_OPTIONS = [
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

const INDUS_RECOMMENDED_CAPTIONS = [
  'Front Elevation',
  'Approach Road',
  'Living Room / Interior',
  'Valuer Selfie at Site',
] as const;

interface IndusPhotoItem {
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

function getIndusPhotoCaption(p: IndusPhotoItem): string {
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

function formatIndusPhotoStamp(
  p: IndusPhotoItem,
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

async function renderIndusPhotoExportDataUrl(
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

function hydrateIndusPhotoItems(raw: Record<string, any>): IndusPhotoItem[] {
  if (Array.isArray(raw.indusPhotoItems)) {
    return raw.indusPhotoItems.map((p: any, idx: number) => ({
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
    const isPreset = (INDUS_PHOTO_CAPTION_OPTIONS as readonly string[]).includes(nm);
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

function syncLegacyPhotoArrays(items: IndusPhotoItem[]) {
  return {
    indusPhotoItems: items,
    propertyImages: items.map((p) => p.url),
    propertyImageNames: items.map((p) => getIndusPhotoCaption(p) || p.name),
  };
}

// ─────────────────────────────────────────────────────────────────────────────
// Section 13 (C26): Sign-Off Footer Helpers (R124-R126)
// ─────────────────────────────────────────────────────────────────────────────
const INDUS_FOOTER_FIRM_DEFAULT = 'S MOHANTY ASSOCIATES';
const INDUS_FOOTER_PLACE_OPTIONS = [
  'Bhubaneswar',
  'Cuttack',
  'Puri',
  'Khorda',
  'Rourkela',
  'Sambalpur',
] as const;

function extractCityOrDistrictFrom3A(next: Record<string, any>): string {
  const tahasilHelper = String(next.indusAddrTahasil || '').trim();
  if (tahasilHelper) return tahasilHelper;

  const addr = String(next.indusPropertyAddressSite || '').trim();
  if (addr) {
    const cityMatch = addr.match(/(?:Tahasil|Tehsil|City)\s*[-:]\s*([A-Za-z][A-Za-z ]*?)(?=,|\s*(?:PS|Dist|Odisha|State|Pin|$))/i);
    if (cityMatch?.[1]?.trim()) return cityMatch[1].trim();
  }

  const distHelper = String(next.indusAddrDist || '').trim();
  if (distHelper) return distHelper;

  if (addr) {
    const distMatch = addr.match(/Dist(?:rict)?\s*[-:]\s*([A-Za-z][A-Za-z ]*?)(?=,|\s*(?:Odisha|State|Pin|$))/i);
    if (distMatch?.[1]?.trim()) return distMatch[1].trim();
  }

  return 'Bhubaneswar';
}

function computeSyncedSection13State(next: Record<string, any>) {
  const sameAsReport = next.indusFooterDateSameAsReport !== false;
  const dateEditOn = Boolean(next.indusFooterDateEditOn);
  const footerDate =
    sameAsReport && !dateEditOn
      ? toIndusISODate(next.indusDateOfReport)
      : toIndusISODate(next.indusFooterDate);

  const placeEditOn = Boolean(next.indusValuationPlaceEditOn);
  if (!placeEditOn) {
    const extracted = extractCityOrDistrictFrom3A(next);
    const matched = INDUS_FOOTER_PLACE_OPTIONS.find(
      (opt) => opt.toLowerCase() === extracted.toLowerCase()
    );
    if (matched) {
      return {
        indusFooterDate: footerDate,
        indusValuationPlace: matched,
        indusValuationPlaceCustomMode: false,
      };
    }
    return {
      indusFooterDate: footerDate,
      indusValuationPlace: extracted,
      indusValuationPlaceCustomMode: true,
      indusValuationPlaceCustomText: extracted,
    };
  }

  const curPlace = Boolean(next.indusValuationPlaceCustomMode)
    ? String(next.indusValuationPlaceCustomText || '').trim()
    : String(next.indusValuationPlace || '').trim();
  return {
    indusFooterDate: footerDate,
    indusValuationPlace: curPlace,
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
    const initState = {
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

      // 5 Physical Details (C07-C11)
      ...(() => {
        const bInit: Record<string, any> = {};
        for (const dir of INDUS_DIRECTIONS) {
          const dVal = String(raw[`indusBoundary${dir}Doc`] ?? (prefill as any)?.[`boundary${dir}`] ?? '').trim();
          const sVal = String(raw[`indusBoundary${dir}Site`] ?? (prefill as any)?.[`boundary${dir}`] ?? '').trim();
          const dNA = Boolean(raw[`indusBoundary${dir}DocNA`]) || /^n\/?\.?a\.?$/i.test(dVal);
          bInit[`indusBoundary${dir}DocNA`] = dNA;
          bInit[`indusBoundary${dir}Doc`] = dNA ? 'N.A.' : dVal;
          bInit[`indusBoundary${dir}SameAsDoc`] = Boolean(raw[`indusBoundary${dir}SameAsDoc`]);
          bInit[`indusBoundary${dir}SiteEditOn`] = Boolean(raw[`indusBoundary${dir}SiteEditOn`]);
          bInit[`indusBoundary${dir}Site`] = sVal;
        }
        const rawFloors = getDefaultIndusFloors(raw.indusFloorDescriptionItems);
        const ageRaw = String(raw.indusAgeOfProperty ?? '');
        const ageNA = Boolean(raw.indusAgeOfPropertyNA) || /^n\/?\.?a\.?$/i.test(ageRaw.trim());
        const resRaw = String(raw.indusResidualAge ?? '');
        const resNA = ageNA || Boolean(raw.indusResidualAgeNA) || /^n\/?\.?a\.?$/i.test(resRaw.trim());
        const base5 = {
          ...bInit,
          indusCopyAllBoundaries: Boolean(raw.indusCopyAllBoundaries),
          indusBoundariesMatching: stripIndusPlaceholderSlash(raw.indusBoundariesMatching),
          indusBoundariesMatchingNA: Boolean(raw.indusBoundariesMatchingNA),
          indusBoundariesMatchingEditOn: Boolean(raw.indusBoundariesMatchingEditOn),
          indusBoundariesRemarks: String(raw.indusBoundariesRemarks ?? '').trim(),
          indusBoundariesRemarksNA: Boolean(raw.indusBoundariesRemarksNA),
          indusBoundariesRemarksEditOn: Boolean(raw.indusBoundariesRemarksEditOn),

          indusPlotDetailsDoc: String(raw.indusPlotDetailsDoc ?? '').trim(),
          indusPlotDetailsDocNA: Boolean(raw.indusPlotDetailsDocNA),
          indusPlotDetailsExtract3B: Boolean(raw.indusPlotDetailsExtract3B),
          indusPlotDetailsDocEditOn: Boolean(raw.indusPlotDetailsDocEditOn),

          indusPlotDemarcated: stripIndusPlaceholderSlash(raw.indusPlotDemarcated),
          indusApprovedLandUse: stripIndusPlaceholderSlash(raw.indusApprovedLandUse),
          indusApprovedLandUseNA: Boolean(raw.indusApprovedLandUseNA) || String(raw.indusApprovedLandUse ?? '').trim().toUpperCase() === 'NA',
          indusApprovedLandUseEditOn: Boolean(raw.indusApprovedLandUseEditOn),
          indusSurroundingInfrastructure: stripIndusPlaceholderSlash(raw.indusSurroundingInfrastructure),
          indusNatureOfLocality: stripIndusPlaceholderSlash(raw.indusNatureOfLocality),
          indusClassOfLocality: stripIndusPlaceholderSlash(raw.indusClassOfLocality),
          indusPropertyLocationLimit: stripIndusPlaceholderSlash(raw.indusPropertyLocationLimit),
          indusPropertyLocationLimitEditOn: Boolean(raw.indusPropertyLocationLimitEditOn),
          indusPropertyLocationLimitCustomMode: Boolean(raw.indusPropertyLocationLimitCustomMode),
          indusPropertyLocationLimitCustomText: raw.indusPropertyLocationLimitCustomText || '',
          indusDistanceFromOffice: String(raw.indusDistanceFromOffice ?? '').trim(),
          indusElectricityConnection: stripIndusPlaceholderSlash(raw.indusElectricityConnection),
          indusElectricityConnectionNA: Boolean(raw.indusElectricityConnectionNA),
          indusTypeOfProperty: stripIndusPlaceholderSlash(raw.indusTypeOfProperty),
          indusTypeOfPropertyEditOn: Boolean(raw.indusTypeOfPropertyEditOn),
          indusTypeOfPropertyCustomMode: Boolean(raw.indusTypeOfPropertyCustomMode),
          indusTypeOfPropertyCustomText: raw.indusTypeOfPropertyCustomText || '',

          indusFloorDescriptionItems: rawFloors,

          indusTypeOfStructure: stripIndusPlaceholderSlash(raw.indusTypeOfStructure),
          indusTypeOfStructureNA: Boolean(raw.indusTypeOfStructureNA),
          indusTypeOfStructureCustomMode: Boolean(raw.indusTypeOfStructureCustomMode),
          indusTypeOfStructureCustomText: raw.indusTypeOfStructureCustomText || '',
          indusInteriorsFinishing: stripIndusPlaceholderSlash(raw.indusInteriorsFinishing),
          indusInteriorsFinishingNA: Boolean(raw.indusInteriorsFinishingNA),
          indusExteriorsFinishing: stripIndusPlaceholderSlash(raw.indusExteriorsFinishing),
          indusExteriorsFinishingNA: Boolean(raw.indusExteriorsFinishingNA),
          indusMaintenanceLevel: stripIndusPlaceholderSlash(raw.indusMaintenanceLevel),
          indusMaintenanceLevelNA: Boolean(raw.indusMaintenanceLevelNA),
          indusAgeOfProperty: ageNA ? 'N.A.' : cleanIndusYearsNum(ageRaw),
          indusAgeOfPropertyNA: ageNA,
          indusResidualAge: resNA ? 'N.A.' : cleanIndusYearsNum(resRaw),
          indusResidualAgeNA: resNA,
          indusResidualAgeEditOn: Boolean(raw.indusResidualAgeEditOn),
          indusSelectedAmenities: Array.isArray(raw.indusSelectedAmenities) ? raw.indusSelectedAmenities : [],
          indusAmenitiesOtherChecked: Boolean(raw.indusAmenitiesOtherChecked),
          indusAmenitiesOtherText: raw.indusAmenitiesOtherText || '',
          indusAmenitiesNA: Boolean(raw.indusAmenitiesNA),
          indusAmenitiesEditOn: Boolean(raw.indusAmenitiesEditOn),
          indusAmenities: String(raw.indusAmenities ?? '').trim(),
        };
        return base5;
      })(),

      // 6 Occupancy Details (C12)
      ...(() => {
        const compRaw = raw.indusCompletionStatus;
        const compNA = Boolean(raw.indusCompletionStatusNA) || /^n\/?\.?a\.?$/i.test(String(compRaw ?? '').trim());
        const compPct =
          raw.indusCompletionStatusPct !== undefined
            ? clampIndusPct(raw.indusCompletionStatusPct)
            : String(compRaw ?? '').trim()
              ? clampIndusPct(compRaw)
              : 100;
        const base6 = {
          indusOccupancyStatus: String(raw.indusOccupancyStatus ?? ''),
          indusOccupancyStatusEditOn: Boolean(raw.indusOccupancyStatusEditOn),
          indusOccupancyStatusCustomMode: Boolean(raw.indusOccupancyStatusCustomMode),
          indusOccupancyStatusCustomText: raw.indusOccupancyStatusCustomText || '',

          indusOccupiedBy: String(raw.indusOccupiedBy ?? ''),
          indusOccupiedByNA: Boolean(raw.indusOccupiedByNA),
          indusOccupiedByEditOn: Boolean(raw.indusOccupiedByEditOn),
          indusOccupiedByCustomMode: Boolean(raw.indusOccupiedByCustomMode),
          indusOccupiedByCustomText: raw.indusOccupiedByCustomText || '',

          indusRelationshipOccupant: String(raw.indusRelationshipOccupant ?? ''),
          indusRelationshipOccupantNA: Boolean(raw.indusRelationshipOccupantNA),
          indusRelationshipOccupantEditOn: Boolean(raw.indusRelationshipOccupantEditOn),

          indusOccupantSince: String(raw.indusOccupantSince ?? ''),
          indusOccupantSinceNA: Boolean(raw.indusOccupantSinceNA),
          indusOccupantSinceEditOn: Boolean(raw.indusOccupantSinceEditOn),

          indusCompletionStatusNA: compNA,
          indusCompletionStatusEditOn: Boolean(raw.indusCompletionStatusEditOn),
          indusCompletionStatusPct: compPct,
          indusCompletionStatus: compNA ? 'N.A.' : `${compPct}%`,
          indusCompletionStatusDecimal: compNA ? null : Number((compPct / 100).toFixed(4)),

          indusRentalValue: String(raw.indusRentalValue ?? ''),
          indusRentalValueNA: Boolean(raw.indusRentalValueNA),
          indusRentalValueEditOn: Boolean(raw.indusRentalValueEditOn),
        };
        return {
          ...base6,
          ...computeSyncedSection6State({
            ...base6,
            indusPropertyOccupiedBy: raw.indusPropertyOccupiedBy || 'Vacant',
          }),
        };
      })(),

      // 7 Specific comments (C13)
      ...(() => {
        const rawC = String(raw.indusSpecificComments ?? '').trim();
        const isNA = Boolean(raw.indusSpecificCommentsNA) || /^n\/?\.?a\.?$/i.test(rawC);
        const editOn =
          raw.indusSpecificCommentsEditOn !== undefined
            ? Boolean(raw.indusSpecificCommentsEditOn)
            : Boolean(rawC && !isNA);
        return {
          indusSpecificCommentsNA: isNA,
          indusSpecificCommentsEditOn: isNA ? false : editOn,
          indusSpecificComments: isNA ? 'N.A.' : rawC,
        };
      })(),

      // 8 Valuation (C14–C20)
      ...(() => {
        const mode: 'land_building' | 'flat' = raw.indusValuationMode === 'flat' ? 'flat' : 'land_building';
        const depRaw = String(raw.indusDepreciationPct ?? '').trim();
        const depNA = Boolean(raw.indusDepreciationNA) || isNAFlag(depRaw);
        const remRaw = String(raw.indusValuationRemarks ?? '').trim();
        const remNA = raw.indusValuationRemarksNA !== undefined ? Boolean(raw.indusValuationRemarksNA) : !remRaw || isNAFlag(remRaw);
        const base8 = {
          indusValuationMode: mode,
          indus8aNA: raw.indus8aNA !== undefined ? Boolean(raw.indus8aNA) : mode === 'flat',
          indus8bNA: raw.indus8bNA !== undefined ? Boolean(raw.indus8bNA) : mode === 'land_building',

          // C14
          indusValuationLandAreaApp: raw.indusValuationLandAreaApp ?? (p?.property?.plotArea ? String(p.property.plotArea) : ''),
          indusValuationLandAreaAct: raw.indusValuationLandAreaAct ?? (p?.property?.plotArea ? String(p.property.plotArea) : ''),
          indusLandActualSameAsApproved: Boolean(raw.indusLandActualSameAsApproved),
          indusValuationLandAreaActEditOn: Boolean(raw.indusValuationLandAreaActEditOn),
          indusTotalAppBUA: String(raw.indusTotalAppBUA ?? ''),
          indusTotalAppBUAEditOn: Boolean(raw.indusTotalAppBUAEditOn),
          indusTotalActBUA: String(raw.indusTotalActBUA ?? ''),
          indusTotalActBUAEditOn: Boolean(raw.indusTotalActBUAEditOn),

          // C15
          indusPrevailingLandLow: String(raw.indusPrevailingLandLow ?? ''),
          indusPrevailingLandHigh: String(raw.indusPrevailingLandHigh ?? (p?.property?.marketRate ? String(p.property.marketRate) : '')),
          indusLandRateAdopted: String(raw.indusLandRateAdopted ?? ''),
          indusLandRateAdoptedEditOn: Boolean(raw.indusLandRateAdoptedEditOn),
          indusLandRateUnit: raw.indusLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sq.ft',
          indusTotalLandValueNum: toNum0(raw.indusTotalLandValueNum),
          indusTotalLandValueEditOn: Boolean(raw.indusTotalLandValueEditOn),

          // C16
          indusUseLeastArea: raw.indusUseLeastArea !== undefined ? Boolean(raw.indusUseLeastArea) : true,
          indusBldgValueRows: normalizeIndusBldgRows(raw.indusBldgValueRows, raw.indusFloorDescriptionItems || []),

          // C17
          indusTotalConstructionValNum: toNum0(raw.indusTotalConstructionValNum),
          indusTotalConstructionValEditOn: Boolean(raw.indusTotalConstructionValEditOn),
          indusDepreciationNA: depNA,
          indusDepSuggestFromAge: Boolean(raw.indusDepSuggestFromAge),
          indusDepreciationPctEditOn: Boolean(raw.indusDepreciationPctEditOn),
          indusDepreciationPct: depNA ? 'N.A.' : String(toNum0(depRaw || 0)),
          indusDepreciationBasisNote: String(raw.indusDepreciationBasisNote ?? ''),
          indusDepreciatedConstValNum: toNum0(raw.indusDepreciatedConstValNum),
          indusDepreciatedConstValEditOn: Boolean(raw.indusDepreciatedConstValEditOn),
          indusFinalConstValNum: toNum0(raw.indusFinalConstValNum),
          indusFinalConstValEditOn: Boolean(raw.indusFinalConstValEditOn),
          indusTotalFMV8aNum: toNum0(raw.indusTotalFMV8aNum),
          indusTotalFMV8aEditOn: Boolean(raw.indusTotalFMV8aEditOn),

          // C18 & C19 (8b Flat / Shop)
          indusFlatApp_UDS: String(raw.indusFlatApp_UDS ?? ''),
          indusFlatApp_UDSNA: raw.indusFlatApp_UDSNA !== undefined ? Boolean(raw.indusFlatApp_UDSNA) : mode === 'land_building',
          indusFlatAct_UDS: String(raw.indusFlatAct_UDS ?? ''),
          indusFlatAct_UDSNA: raw.indusFlatAct_UDSNA !== undefined ? Boolean(raw.indusFlatAct_UDSNA) : mode === 'land_building',
          indusFlatApp_BUA: String(raw.indusFlatApp_BUA ?? ''),
          indusFlatApp_BUANA: raw.indusFlatApp_BUANA !== undefined ? Boolean(raw.indusFlatApp_BUANA) : mode === 'land_building',
          indusFlatAct_BUA: String(raw.indusFlatAct_BUA ?? ''),
          indusFlatApp_Terrace: String(raw.indusFlatApp_Terrace ?? ''),
          indusFlatApp_TerraceNA: raw.indusFlatApp_TerraceNA !== undefined ? Boolean(raw.indusFlatApp_TerraceNA) : mode === 'land_building',
          indusFlatAct_Terrace: String(raw.indusFlatAct_Terrace ?? ''),
          indusFlatAct_TerraceNA: raw.indusFlatAct_TerraceNA !== undefined ? Boolean(raw.indusFlatAct_TerraceNA) : mode === 'land_building',
          indusFlatApp_SBUA: String(raw.indusFlatApp_SBUA ?? ''),
          indusFlatApp_SBUANA: raw.indusFlatApp_SBUANA !== undefined ? Boolean(raw.indusFlatApp_SBUANA) : mode === 'land_building',
          indusFlatAct_SBUA: String(raw.indusFlatAct_SBUA ?? ''),
          indusFlatAct_SBUANA: raw.indusFlatAct_SBUANA !== undefined ? Boolean(raw.indusFlatAct_SBUANA) : mode === 'land_building',
          indusFlatRateApp: String(raw.indusFlatRateApp ?? ''),
          indusFlatRateAppNA: raw.indusFlatRateAppNA !== undefined ? Boolean(raw.indusFlatRateAppNA) : mode === 'land_building',
          indusFlatRateAct: String(raw.indusFlatRateAct ?? ''),
          indusFlatRateActNA: raw.indusFlatRateActNA !== undefined ? Boolean(raw.indusFlatRateActNA) : mode === 'land_building',
          indusFlatTerraceRate: String(raw.indusFlatTerraceRate ?? ''),
          indusFlatValApp: String(raw.indusFlatValApp ?? ''),
          indusFlatValAppNA: Boolean(raw.indusFlatValAppNA),
          indusFlatValAppEditOn: Boolean(raw.indusFlatValAppEditOn),
          indusFlatValAct: String(raw.indusFlatValAct ?? ''),
          indusFlatValActNA: Boolean(raw.indusFlatValActNA),
          indusFlatValActEditOn: Boolean(raw.indusFlatValActEditOn),
          indusFlatTerrValApp: String(raw.indusFlatTerrValApp ?? ''),
          indusFlatTerrValAppEditOn: Boolean(raw.indusFlatTerrValAppEditOn),
          indusFlatTerrValAct: String(raw.indusFlatTerrValAct ?? ''),
          indusFlatTerrValActEditOn: Boolean(raw.indusFlatTerrValActEditOn),
          indusFlatAmenitiesApp: String(raw.indusFlatAmenitiesApp ?? ''),
          indusFlatAmenitiesAppNA: raw.indusFlatAmenitiesAppNA !== undefined ? Boolean(raw.indusFlatAmenitiesAppNA) : mode === 'land_building',
          indusFlatAmenitiesAct: String(raw.indusFlatAmenitiesAct ?? ''),
          indusFlatAmenitiesActNA: raw.indusFlatAmenitiesActNA !== undefined ? Boolean(raw.indusFlatAmenitiesActNA) : mode === 'land_building',
          indusFlatDepNA: Boolean(raw.indusFlatDepNA),
          indusFlatDepPct: String(raw.indusFlatDepPct ?? '0'),
          indusFlatDepAmt: String(raw.indusFlatDepAmt ?? ''),
          indusFlatDepAmtEditOn: Boolean(raw.indusFlatDepAmtEditOn),
          indusFlatFMVNum: toNum0(raw.indusFlatFMVNum),
          indusFlatFMVEditOn: Boolean(raw.indusFlatFMVEditOn),
          indusTerraceFMVNA: Boolean(raw.indusTerraceFMVNA),
          indusTerraceFMVNum: toNum0(raw.indusTerraceFMVNum),
          indusTerraceFMVEditOn: Boolean(raw.indusTerraceFMVEditOn),
          indusPropertyFMVFlatNum: toNum0(raw.indusPropertyFMVFlatNum),
          indusPropertyFMVFlatEditOn: Boolean(raw.indusPropertyFMVFlatEditOn),

          // C20
          indusValuationRemarksNA: remNA,
          indusValuationRemarks: remNA ? 'NA' : remRaw,
        };
        return {
          ...base8,
          ...computeSyncedSection8State({
            ...base8,
            indusFloorDescriptionItems: raw.indusFloorDescriptionItems || [],
            indusAgeOfProperty: raw.indusAgeOfProperty || '',
            indusTypeOfStructure: raw.indusTypeOfStructure || '',
          }),
        };
      })(),

      // 9 Deviation & Remarks (C21 & C22 — omits broken #REF! row R102)
      ...(() => {
        const sbNA = raw.indusSetbacksNA !== undefined ? Boolean(raw.indusSetbacksNA) : true;
        const base9 = {
          indusDeviationRows: buildDefaultDeviationRows(raw.indusDeviationRows, raw.indusBldgValueRows || []),
          indusSetbacksNA: sbNA,
          indusSetbackUnit: raw.indusSetbackUnit === 'm' ? 'm' : 'ft',
          indusSetbackPlanNote: raw.indusSetbackPlanNote || (sbNA ? 'Plan details not provided' : ''),
          indusSetbackPlanNoteEditOn: Boolean(raw.indusSetbackPlanNoteEditOn),
          indusSetbackRows: buildDefaultSetbackRows(raw.indusSetbackRows),
          indusSynthesizedRemarks: String(raw.indusSynthesizedRemarks ?? ''),
          indusSynthesizedRemarksEditOn:
            raw.indusSynthesizedRemarksEditOn !== undefined
              ? Boolean(raw.indusSynthesizedRemarksEditOn)
              : Boolean(String(raw.indusSynthesizedRemarks ?? '').trim()),
        };
        return base9;
      })(),
      // 10 Declaration (C23)
      indusDeclConfirm1: Boolean(raw.indusDeclConfirm1),
      indusDeclConfirm2: Boolean(raw.indusDeclConfirm2),
      indusDeclConfirm3: Boolean(raw.indusDeclConfirm3),
      indusDeclFMVNum:
        raw.indusDeclFMVNum !== undefined
          ? Math.round(toNum0(raw.indusDeclFMVNum))
          : Math.round(toNum0(raw.indusTotalFMVLandBldg)),
      indusDeclFMVEditOn: Boolean(raw.indusDeclFMVEditOn),
      indusDeclFMVWordsEditOn: Boolean(raw.indusDeclFMVWordsEditOn),
      indusTotalFMVLandBldg: String(raw.indusTotalFMVLandBldg ?? ''),
      indusFMVWords: String(raw.indusFMVWords ?? ''),
      // 13 Sign-Off Footer (C26)
      indusFooterFirmName: String(raw.indusFooterFirmName || INDUS_FOOTER_FIRM_DEFAULT),
      indusFooterFirmNameEditOn: Boolean(raw.indusFooterFirmNameEditOn),
      indusFooterAttachSigSeal:
        raw.indusFooterAttachSigSeal !== undefined ? Boolean(raw.indusFooterAttachSigSeal) : true,
      indusFooterSigImage: String(raw.indusFooterSigImage || ''),
      indusFooterDateSameAsReport:
        raw.indusFooterDateSameAsReport !== undefined ? Boolean(raw.indusFooterDateSameAsReport) : true,
      indusFooterDateEditOn: Boolean(raw.indusFooterDateEditOn),
      indusFooterDate: toIndusISODate(raw.indusFooterDate || raw.indusDateOfReport) || getTodayISODate(),
      indusValuationPlace: raw.indusValuationPlace || 'Bhubaneswar',
      indusValuationPlaceEditOn: Boolean(raw.indusValuationPlaceEditOn),
      indusValuationPlaceCustomMode: Boolean(raw.indusValuationPlaceCustomMode),
      indusValuationPlaceCustomText: String(raw.indusValuationPlaceCustomText || ''),

      // 11 Location Map (C24)
      latitude: raw.latitude !== undefined && raw.latitude !== null ? String(raw.latitude) : '',
      longitude: raw.longitude !== undefined && raw.longitude !== null ? String(raw.longitude) : '',
      indusLatCaptured: Boolean(raw.indusLatCaptured),
      indusLonCaptured: Boolean(raw.indusLonCaptured),
      indusLatEditOn: Boolean(raw.indusLatEditOn),
      indusLonEditOn: Boolean(raw.indusLonEditOn),
      indusLocationMapSatellite: Boolean(raw.indusLocationMapSatellite),
      indusLocationMapZoom:
        Number(raw.indusLocationMapZoom) >= 12 && Number(raw.indusLocationMapZoom) <= 19
          ? Number(raw.indusLocationMapZoom)
          : 16,
      indusLocationMapCustomEditOn:
        raw.indusLocationMapCustomEditOn !== undefined
          ? Boolean(raw.indusLocationMapCustomEditOn)
          : Boolean(raw.indusLocationMapCustomImage || (Array.isArray(raw.locationMapImages) && raw.locationMapImages.length > 0)),
      indusLocationMapCustomImage: String(
        raw.indusLocationMapCustomImage || (Array.isArray(raw.locationMapImages) ? raw.locationMapImages[0] || '' : '')
      ),
      indusLocationMapSnapshot: String(raw.indusLocationMapSnapshot || ''),
      indusLocationMapCustomAspectWarning: Boolean(raw.indusLocationMapCustomAspectWarning),
      indusLocationMapCoordsChangedSinceUpload: Boolean(raw.indusLocationMapCoordsChangedSinceUpload),

      // 12 Photographs (C25)
      indusPhotoItems: hydrateIndusPhotoItems(raw),
      indusShowPhotoCaptions:
        raw.indusShowPhotoCaptions !== undefined ? Boolean(raw.indusShowPhotoCaptions) : true,
      indusPhotoGridCols: raw.indusPhotoGridCols === 3 ? 3 : 2,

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
        indusDateOfReport: nextDate,
        indusDateOfVisit:
          prev.indusVisitDateSameAsReport && !prev.indusDateOfVisitEditOn
            ? toIndusISODate(nextDate)
            : prev.indusDateOfVisit,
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

  const parsedLat11 = useMemo(() => parseIndusCoord(fields.latitude, 'lat'), [fields.latitude]);
  const parsedLon11 = useMemo(() => parseIndusCoord(fields.longitude, 'lon'), [fields.longitude]);
  const zoom11 = Number(fields.indusLocationMapZoom) || 16;
  const satellite11 = Boolean(fields.indusLocationMapSatellite);
  const customMapMode11 = Boolean(fields.indusLocationMapCustomEditOn);

  const regenerateMapSnapshot = (force = false) => {
    if (customMapMode11 || parsedLat11 === null || parsedLon11 === null) return;
    const sig = `${parsedLat11.toFixed(6)},${parsedLon11.toFixed(6)},${satellite11 ? 'sat' : 'str'},${zoom11}`;
    if (!force && lastSnapSigRef.current === sig && fields.indusLocationMapSnapshot) return;
    lastSnapSigRef.current = sig;
    setMapSnapshotStatus('loading');
    setMapSnapshotError('');
    const reqId = ++mapSnapshotRetryRef.current;
    renderIndusMapSnapshot(parsedLat11, parsedLon11, satellite11, zoom11)
      .then((dataUrl) => {
        if (reqId !== mapSnapshotRetryRef.current) return;
        setFields((prev: any) =>
          prev.indusLocationMapCustomEditOn ? prev : { ...prev, indusLocationMapSnapshot: dataUrl }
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
    const combined = parseIndusCombinedCoords(rawText);
    if (combined) {
      setFields((prev: any) => ({
        ...prev,
        latitude: combined.lat,
        longitude: combined.lon,
        indusLocationMapCoordsChangedSinceUpload: Boolean(prev.indusLocationMapCustomEditOn && prev.indusLocationMapCustomImage),
      }));
      setMapCoordNote('Auto-split pasted coordinates into Latitude & Longitude.');
      return;
    }
    setMapCoordNote('');
    setFields((prev: any) => ({
      ...prev,
      [axis === 'lat' ? 'latitude' : 'longitude']: rawText,
      indusLocationMapCoordsChangedSinceUpload: Boolean(prev.indusLocationMapCustomEditOn && prev.indusLocationMapCustomImage),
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
          latitude: pos.coords.latitude.toFixed(6),
          longitude: pos.coords.longitude.toFixed(6),
          indusLatCaptured: true,
          indusLonCaptured: true,
          indusLatEditOn: false,
          indusLonEditOn: false,
          indusLocationMapCoordsChangedSinceUpload: Boolean(prev.indusLocationMapCustomEditOn && prev.indusLocationMapCustomImage),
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
    const query = String(fields.indusPropertyAddressSite || fields.indusNearbyLandmark || '').trim();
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
      const hasExisting = String(fields.latitude || '').trim() || String(fields.longitude || '').trim();
      if (hasExisting && !confirm(`Replace existing coordinates with (${nextLat}, ${nextLon}) from "${data[0].display_name}"?`)) {
        return;
      }
      setFields((prev: any) => ({
        ...prev,
        latitude: nextLat,
        longitude: nextLon,
        indusLatCaptured: true,
        indusLonCaptured: true,
        indusLatEditOn: false,
        indusLonEditOn: false,
        indusLocationMapCoordsChangedSinceUpload: Boolean(prev.indusLocationMapCustomEditOn && prev.indusLocationMapCustomImage),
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
      const dataUrl = await compressIndusMapFileToDataUrl(file);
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
          const uploaded = await uploadReportMediaFiles(dt.files, projectId, 'locmap-c24', 5, '');
          if (uploaded?.[0]) storedUrl = uploaded[0];
        } catch {
          // Fallback cleanly to compressed data URL when offline / bucket unavailable
          storedUrl = dataUrl;
        }
      }
      setFields((prev: any) => ({
        ...prev,
        indusLocationMapCustomEditOn: true,
        indusLocationMapCustomImage: storedUrl,
        indusLocationMapCustomAspectWarning: isPortrait,
        indusLocationMapCoordsChangedSinceUpload: false,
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
      const dataUrl = await renderIndusPhotoExportDataUrl(URL.createObjectURL(file), 0, '', 800);
      updateSection13({ indusFooterSigImage: dataUrl, indusFooterAttachSigSeal: true });
    } catch {
      try {
        const fallbackUrl = await compressIndusMapFileToDataUrl(file);
        updateSection13({ indusFooterSigImage: fallbackUrl, indusFooterAttachSigSeal: true });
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
    const firm = String(fields.indusFooterFirmName || '').trim();
    if (firm.length < 2) errs.firmName = 'Firm Name is required inside Signature & Seal of Valuer.';

    const fDate = toIndusISODate(fields.indusFooterDate || '');
    if (!fDate) errs.date = 'Valid signing Date is required.';

    const vDate = toIndusISODate(fields.indusDateOfVisit || '');
    const rDate = toIndusISODate(fields.indusDateOfReport || '');
    if (fDate && vDate && fDate < vDate) {
      warns.dateBeforeVisit = `Signing Date (${fDate}) is earlier than Visit Date 1.E (${vDate}) — verify before export.`;
    }
    if (fDate && rDate && fDate !== rDate && fields.indusFooterDateEditOn) {
      warns.dateDiffers = `Differs from Section 1.D ('${rDate}') — verify before export`;
    }

    const placeVal = Boolean(fields.indusValuationPlaceCustomMode)
      ? String(fields.indusValuationPlaceCustomText || '').trim()
      : String(fields.indusValuationPlace || '').trim();
    if (placeVal.length < 2) {
      errs.place = fields.indusValuationPlaceCustomMode
        ? 'Enter a custom city / place (at least 2 characters).'
        : 'Place is required.';
    } else if (fields.indusValuationPlaceCustomMode && !/^[A-Za-z][A-Za-z\s-]{1,}$/.test(placeVal)) {
      errs.place = 'Custom city / place should contain letters, spaces, or hyphens.';
    }

    const hasProfileSig = Boolean(DEFAULT_VALUER_SIGNATURE || DEFAULT_VALUER_STAMP);
    if (fields.indusFooterAttachSigSeal && !fields.indusFooterSigImage && !hasProfileSig) {
      warns.sigMissing = 'Upload a signature/seal image or uncheck to leave blank for wet-ink signing';
    }
    return { section13Errors: errs, section13Warnings: warns };
  }, [
    fields.indusFooterFirmName,
    fields.indusFooterDate,
    fields.indusFooterDateEditOn,
    fields.indusDateOfVisit,
    fields.indusDateOfReport,
    fields.indusValuationPlace,
    fields.indusValuationPlaceCustomMode,
    fields.indusValuationPlaceCustomText,
    fields.indusFooterAttachSigSeal,
    fields.indusFooterSigImage,
  ]);

  // Section 12 (C25) Photographs state & handlers
  const [c25Uploading, setC25Uploading] = useState(false);
  const [c25DragOver, setC25DragOver] = useState(false);
  const [c25DragIdx, setC25DragIdx] = useState<number | null>(null);
  const [c25UploadErr, setC25UploadErr] = useState<string>('');

  const photoItems12: IndusPhotoItem[] = useMemo(
    () => (Array.isArray(fields.indusPhotoItems) ? fields.indusPhotoItems : []),
    [fields.indusPhotoItems]
  );
  const photoGridCols12: 2 | 3 = fields.indusPhotoGridCols === 3 ? 3 : 2;
  const showCaptions12 = fields.indusShowPhotoCaptions !== false;

  const updatePhotoItems12 = (nextItems: IndusPhotoItem[]) => {
    setFields((prev: any) => ({ ...prev, ...syncLegacyPhotoArrays(nextItems) }));
  };

  const handleC25AddFiles = async (fileList: FileList | File[] | null) => {
    if (!fileList || fileList.length === 0) return;
    const files = Array.from(fileList);
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    setC25Uploading(true);
    setC25UploadErr('');
    const added: IndusPhotoItem[] = [];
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
        const compressedUrl = await compressIndusMapFileToDataUrl(file);
        // Verify decodable
        let finalUrl = compressedUrl;
        if (file.size <= 10 * 1024 * 1024) {
          try {
            const dt = new DataTransfer();
            dt.items.add(file);
            const uploaded = await uploadReportMediaFiles(dt.files, projectId, 'photo-c25', 10, 'temp-photos');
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
        const existing: IndusPhotoItem[] = Array.isArray(prev.indusPhotoItems) ? prev.indusPhotoItems : [];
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
    const presentCaps = new Set(included.map((p) => getIndusPhotoCaption(p)));
    const missingRec = INDUS_RECOMMENDED_CAPTIONS.filter((c) => !presentCaps.has(c));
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
      errs.latitude = 'Valid Latitude (-90 to 90) is required.';
    }
    if (parsedLon11 === null) {
      errs.longitude = 'Valid Longitude (-180 to 180) is required.';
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
      ? String(fields.indusLocationMapCustomImage || '').trim()
      : String(fields.indusLocationMapSnapshot || fields.indusLocationMapCustomImage || '').trim();
    if (!activeMapImg) {
      errs.mapImage = 'Location Map Image is required (wait for snapshot or flip Edit Switch ON to upload).';
    }
    if (customMapMode11 && fields.indusLocationMapCustomAspectWarning) {
      warns.portrait = 'Uploaded image is portrait — it will letterbox inside the ~1.89:1 landscape frame.';
    }
    if (customMapMode11 && fields.indusLocationMapCoordsChangedSinceUpload) {
      warns.coordsChanged = 'Coordinates updated — custom map image kept; click Reset to regenerate snapshot';
    }
    return { section11Errors: errs, section11Warnings: warns };
  }, [
    parsedLat11,
    parsedLon11,
    customMapMode11,
    fields.indusLocationMapCustomImage,
    fields.indusLocationMapSnapshot,
    fields.indusLocationMapCustomAspectWarning,
    fields.indusLocationMapCoordsChangedSinceUpload,
  ]);

  // Section 10 Validation Rules & Soft Warnings (C23 Declaration)
  const { section10Errors, section10Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const c1 = Boolean(fields.indusDeclConfirm1);
    const c2 = Boolean(fields.indusDeclConfirm2);
    const c3 = Boolean(fields.indusDeclConfirm3);
    if (!c1 || !c2 || !c3) {
      errs.confirmations = 'Confirm all three declaration statements before exporting';
    }
    const mode = fields.indusValuationMode === 'flat' ? 'flat' : 'land_building';
    const activeFMV8 =
      mode === 'flat'
        ? fields.indus8bNA
          ? 0
          : Math.round(toNum0(fields.indusPropertyFMVFlatNum))
        : fields.indus8aNA
        ? 0
        : Math.round(toNum0(fields.indusTotalFMV8aNum));
    const declFMV = Math.round(toNum0(fields.indusDeclFMVNum));
    if (declFMV <= 0) {
      errs.fmv = 'Total Fair Market Value (4) must be greater than Rs. 0/- before exporting';
      if (fields.indusDeclFMVEditOn) {
        warns.fmvZeroOverride = 'Declared FMV is overridden to Rs. 0/- — verify before export.';
      }
    }
    if (fields.indusDeclFMVEditOn && declFMV !== activeFMV8) {
      warns.fmvMismatch = `Differs from Section 8 FMV ('Rs. ${formatIndianWhole(activeFMV8)}/-') — verify before export`;
    }
    const wordsStr = String(fields.indusFMVWords ?? '').trim();
    if (fields.indusDeclFMVWordsEditOn) {
      if (wordsStr.length < 10) {
        errs.fmvWords = 'Amount in words must be at least 10 characters.';
      }
      warns.wordsOverride = `Manual words override active — verify match with Rs. ${formatIndianWhole(declFMV)}/-`;
    }
    return { section10Errors: errs, section10Warnings: warns };
  }, [
    fields.indusDeclConfirm1,
    fields.indusDeclConfirm2,
    fields.indusDeclConfirm3,
    fields.indusValuationMode,
    fields.indus8aNA,
    fields.indus8bNA,
    fields.indusTotalFMV8aNum,
    fields.indusPropertyFMVFlatNum,
    fields.indusDeclFMVNum,
    fields.indusDeclFMVEditOn,
    fields.indusDeclFMVWordsEditOn,
    fields.indusFMVWords,
  ]);

  // Section 8 Validation Rules & Soft Warnings (C14–C20)
  const { section8Errors, section8Warnings } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const mode = fields.indusValuationMode === 'flat' ? 'flat' : 'land_building';

    if (mode === 'land_building' && !fields.indus8aNA) {
      const low = toNum0(fields.indusPrevailingLandLow);
      const high = toNum0(fields.indusPrevailingLandHigh);
      const adopted = toNum0(fields.indusLandRateAdopted);
      if (high > 0 && low > 0 && high < low) {
        errs.indusPrevailingLandHigh = 'Range High must be >= Range Low.';
      }
      if (low > 0 && high >= low && adopted > 0 && (adopted < low || adopted > high)) {
        warns.landRateOutsideRange = `Adopted rate (Rs. ${formatIndianCurrency(adopted)}) is outside range [Rs. ${formatIndianCurrency(low)} – Rs. ${formatIndianCurrency(high)}].`;
      }
      if (toNum0(fields.indusTotalFMV8aNum) <= 0) {
        warns.fmvZero = 'Active 8a Fair Market Value is Rs. 0/- — verify land/building entries.';
      }
      const bRows: any[] = Array.isArray(fields.indusBldgValueRows) ? fields.indusBldgValueRows : [];
      const mismatches = bRows.filter(
        (r) => r.included && toNum0(r.appArea) === 0 && toNum0(r.actArea) === 0
      );
      if (mismatches.length > 0) {
        warns.floorSync = `Active floor(s) in 5.M with 0 sqft in 8a: ${mismatches.map((m) => m.desc).join(', ')}.`;
      }
    }

    if (mode === 'flat' && !fields.indus8bNA) {
      if (toNum0(fields.indusFlatAct_BUA) <= 0) {
        errs.indusFlatAct_BUA = 'Actual Built-up area (R080) is mandatory and must be > 0 when 8b is active.';
      }
      if (toNum0(fields.indusPropertyFMVFlatNum) <= 0) {
        warns.fmvZero = 'Active 8b Fair Market Value is Rs. 0/- — verify flat area and rate.';
      }
    }

    return { section8Errors: errs, section8Warnings: warns };
  }, [
    fields.indusValuationMode,
    fields.indus8aNA,
    fields.indus8bNA,
    fields.indusPrevailingLandLow,
    fields.indusPrevailingLandHigh,
    fields.indusLandRateAdopted,
    fields.indusTotalFMV8aNum,
    fields.indusBldgValueRows,
    fields.indusFlatAct_BUA,
    fields.indusPropertyFMVFlatNum,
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
    if (!fields.indusSpecificCommentsNA && !String(fields.indusSpecificComments ?? '').trim()) {
      errs.indusSpecificComments = 'Specific comments on property is required (or mark N.A.).';
    }
    return errs;
  }, [fields.indusSpecificCommentsNA, fields.indusSpecificComments]);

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
    const occ1B = String(fields.indusPropertyOccupiedBy ?? '').trim();
    const expectedStatus = deriveOccupancyStatusFrom1B(occ1B);

    if (!String(fields.indusOccupancyStatus ?? '').trim()) {
      errs.indusOccupancyStatus = fields.indusOccupancyStatusCustomMode
        ? 'Enter custom occupancy status.'
        : 'Status of Occupancy is required.';
    }
    if (!fields.indusOccupiedByNA && !String(fields.indusOccupiedBy ?? '').trim()) {
      errs.indusOccupiedBy = fields.indusOccupiedByCustomMode
        ? 'Enter custom occupant type.'
        : 'Occupied by is required (or mark N.A.).';
    }
    if (
      occ1B &&
      ((fields.indusOccupancyStatus && expectedStatus && fields.indusOccupancyStatus !== expectedStatus) ||
        (!fields.indusOccupiedByNA && fields.indusOccupiedBy && fields.indusOccupiedBy !== occ1B))
    ) {
      warns.differsFrom1B = `Differs from Section 1.B ('${occ1B}') — verify before export`;
    }

    if (
      !fields.indusRelationshipOccupantNA &&
      ['Relative', 'Tenant'].includes(String(fields.indusOccupiedBy ?? '').trim()) &&
      !String(fields.indusRelationshipOccupant ?? '').trim()
    ) {
      errs.indusRelationshipOccupant = 'Relationship with customer is required (or mark N.A.).';
    }
    if (!fields.indusOccupantSinceNA && !String(fields.indusOccupantSince ?? '').trim()) {
      errs.indusOccupantSince = 'Enter occupancy Since (or mark N.A.).';
    }
    if (!fields.indusCompletionStatusNA) {
      const pct = Number(fields.indusCompletionStatusPct);
      if (Number.isNaN(pct) || pct < 0 || pct > 100) {
        errs.indusCompletionStatus = 'Completion % must be between 0 and 100.';
      } else if (pct < 100) {
        warns.incomplete = 'Completion is below 100% — note the unfinished stage in Section 7 / Remarks.';
      }
      if (String(fields.indusTypeOfProperty ?? '').trim() === 'Land') {
        warns.landComp = 'Property type is "Land" — consider marking Completion Status as N.A. (or 0%).';
      }
    }
    if (!fields.indusRentalValueNA) {
      const rStr = String(fields.indusRentalValue ?? '').replace(/[^0-9.]/g, '');
      const rNum = parseFloat(rStr);
      if (String(fields.indusOccupiedBy ?? '').toLowerCase().includes('tenant') && (!rStr || rNum === 0)) {
        warns.rentalPrompt = 'Occupied by Tenant — verify Rental value (currently empty or 0).';
      }
    }

    return { section6Errors: errs, section6Warnings: warns };
  }, [
    fields.indusPropertyOccupiedBy,
    fields.indusOccupancyStatus,
    fields.indusOccupancyStatusCustomMode,
    fields.indusOccupiedByNA,
    fields.indusOccupiedBy,
    fields.indusOccupiedByCustomMode,
    fields.indusRelationshipOccupantNA,
    fields.indusRelationshipOccupant,
    fields.indusOccupantSinceNA,
    fields.indusOccupantSince,
    fields.indusCompletionStatusNA,
    fields.indusCompletionStatusPct,
    fields.indusTypeOfProperty,
    fields.indusRentalValueNA,
    fields.indusRentalValue,
  ]);

  // Section 5 Validation Rules & Soft Warnings (C07-C11)
  const { section5Errors, section5Warnings, boundaryMatchMeta } = useMemo(() => {
    const errs: Record<string, string> = {};
    const warns: Record<string, string> = {};
    const meta = computeIndusBoundaryMatch(fields);

    if (meta.hasPartialWarning) {
      warns.boundaryPartial = 'Partial wording difference — review before confirming';
    }

    if (!fields.indusBoundariesMatchingNA && !['Yes', 'No'].includes(fields.indusBoundariesMatching)) {
      errs.indusBoundariesMatching = 'Select Yes or No for Boundaries Matching (or mark N.A.).';
    }
    if (!fields.indusPlotDemarcated) errs.indusPlotDemarcated = 'Select Yes or No for Flat / Plot demarcated at site.';
    if (!fields.indusApprovedLandUseNA && !fields.indusApprovedLandUse) {
      errs.indusApprovedLandUse = 'Select Approved Land/Building Use (or mark N.A.).';
    }
    if (!fields.indusSurroundingInfrastructure) errs.indusSurroundingInfrastructure = 'Select surrounding infrastructure.';
    if (!fields.indusNatureOfLocality) errs.indusNatureOfLocality = 'Select nature of locality.';
    if (!fields.indusClassOfLocality) errs.indusClassOfLocality = 'Select class of locality.';
    if (!String(fields.indusPropertyLocationLimit || '').trim()) {
      errs.indusPropertyLocationLimit = fields.indusPropertyLocationLimitCustomMode
        ? 'Enter custom property location.'
        : 'Select property location.';
    }
    if (!fields.indusElectricityConnectionNA && !fields.indusElectricityConnection) {
      errs.indusElectricityConnection = 'Select electricity connection type (or mark N.A.).';
    }
    if (!String(fields.indusTypeOfProperty || '').trim()) {
      errs.indusTypeOfProperty = fields.indusTypeOfPropertyCustomMode
        ? 'Enter custom property type.'
        : 'Select type of property.';
    }
    if (!fields.indusTypeOfStructureNA && !String(fields.indusTypeOfStructure || '').trim()) {
      errs.indusTypeOfStructure = fields.indusTypeOfStructureCustomMode
        ? 'Enter custom structure type.'
        : 'Select type of structure (or mark N.A.).';
    }
    if (!fields.indusInteriorsFinishingNA && !fields.indusInteriorsFinishing) {
      errs.indusInteriorsFinishing = 'Select interiors finishing (or mark N.A.).';
    }
    if (!fields.indusExteriorsFinishingNA && !fields.indusExteriorsFinishing) {
      errs.indusExteriorsFinishing = 'Select exteriors finishing (or mark N.A.).';
    }
    if (!fields.indusMaintenanceLevelNA && !fields.indusMaintenanceLevel) {
      errs.indusMaintenanceLevel = 'Select maintenance level (or mark N.A.).';
    }
    if (!fields.indusAgeOfPropertyNA) {
      const aNum = parseInt(cleanIndusYearsNum(fields.indusAgeOfProperty), 10);
      if (!Number.isNaN(aNum) && aNum > 100) {
        warns.indusAgeOfProperty = 'Age exceeds 100 years — please double-check.';
      }
    }
    if (!fields.indusAmenitiesNA && fields.indusAmenitiesOtherChecked && !String(fields.indusAmenitiesOtherText || '').trim()) {
      errs.indusAmenitiesOtherText = 'Enter the custom "Other" amenity name.';
    }

    const floors: any[] = Array.isArray(fields.indusFloorDescriptionItems) ? fields.indusFloorDescriptionItems : [];
    floors.forEach((f, idx) => {
      if (f.included && !f.usageNA && f.usageCustomMode && !String(f.usage || '').trim()) {
        errs[`floor_${idx}_usage`] = `Enter custom usage for ${f.floor || `row ${idx + 1}`}.`;
      }
    });

    if (String(fields.indusTypeOfProperty || '').trim() === 'Land') {
      warns.landAssist = 'Property type is "Land" — consider marking building-only items (5.K, 5.M floors, 5.N–5.Q) as N.A.';
    }

    return { section5Errors: errs, section5Warnings: warns, boundaryMatchMeta: meta };
  }, [fields]);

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

    const photoBytesList: { bytes: Uint8Array; label?: string }[] = [];
    for (let i = 0; i < (fields.propertyImages || []).length; i++) {
      const b = await fetchBytes(fields.propertyImages[i]);
      if (b) {
        photoBytesList.push({ bytes: b, label: fields.propertyImageNames?.[i] });
      }
    }

    const c25PhotosForPdf: { bytes: Uint8Array; label?: string }[] = [];
    for (const p of includedPhotos12) {
      const stampText = p.stampEnabled
        ? p.stampEditOn
          ? String(p.stampText || '')
          : formatIndusPhotoStamp(p, String(fields.indusDateOfVisit || ''), parsedLat11, parsedLon11)
        : '';
      let b: Uint8Array | null = null;
      if (p.rotation || stampText) {
        try {
          const transformed = await renderIndusPhotoExportDataUrl(p.url, p.rotation || 0, stampText);
          b = await resolveIndusImageBytes(transformed);
        } catch {
          b = await resolveIndusImageBytes(p.url);
        }
      } else {
        b = await resolveIndusImageBytes(p.url);
      }
      if (b) {
        c25PhotosForPdf.push({ bytes: b, label: getIndusPhotoCaption(p) });
      }
    }

    const locMapPrimarySrc = fields.indusLocationMapCustomEditOn
      ? fields.indusLocationMapCustomImage
      : fields.indusLocationMapSnapshot || fields.indusLocationMapCustomImage || (fields.locationMapImages?.[0] || '');
    const indusLocationMapBytes = await resolveIndusImageBytes(locMapPrimarySrc);
    const locMapBytes = (await Promise.all((fields.locationMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const mouzaMapBytes = (await Promise.all((fields.mouzaMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const sketchMapBytes = (await Promise.all((fields.sketchMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const cadastralMapBytes = (await Promise.all((fields.cadastralMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);
    const bdaMapBytes = (await Promise.all((fields.bdaMapImages || []).map(fetchBytes))).filter((b): b is Uint8Array => b !== null);

    const footerSigBytes =
      fields.indusFooterAttachSigSeal && fields.indusFooterSigImage
        ? await resolveIndusImageBytes(String(fields.indusFooterSigImage))
        : null;

    const renderer = new PDFIndusIndHLLAPRenderer({
      ...fields,
      projectCode,
      indusLocationMapImageBytes: indusLocationMapBytes,
      indusFooterSigImageBytes: footerSigBytes,
      indusSection12Photos: c25PhotosForPdf,
      indusShowPhotoCaptions: showCaptions12,
      indusPhotoGridCols: photoGridCols12,
      documents: docBytesList,
      photos: [],
      locationMapImages: indusLocationMapBytes ? [] : locMapBytes,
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
                        setFields((prev: any) => {
                          const m = {
                            ...prev,
                            indusPropertyOccupiedBy: preset,
                            indusPropertyOccupiedByCustomMode: false,
                          };
                          const after6 = { ...m, ...computeSyncedSection6State(m) };
                          return { ...after6, ...computeSyncedSection9State(after6) };
                        })
                      }
                      onSelectCustom={() =>
                        setFields((prev: any) => {
                          const m = {
                            ...prev,
                            indusPropertyOccupiedByCustomMode: true,
                            indusPropertyOccupiedBy: prev.indusPropertyOccupiedByCustomText || '',
                          };
                          const after6 = { ...m, ...computeSyncedSection6State(m) };
                          return { ...after6, ...computeSyncedSection9State(after6) };
                        })
                      }
                      onCustomTextChange={(txt) =>
                        setFields((prev: any) => {
                          const m = {
                            ...prev,
                            indusPropertyOccupiedByCustomMode: true,
                            indusPropertyOccupiedByCustomText: txt,
                            indusPropertyOccupiedBy: txt,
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
                          setFields((prev: any) => {
                            const m = {
                              ...prev,
                              indusDateOfReport: today,
                              indusDateOfReportEditOn: false,
                              indusDateOfVisit:
                                prev.indusVisitDateSameAsReport && !prev.indusDateOfVisitEditOn
                                  ? today
                                  : prev.indusDateOfVisit,
                            };
                            return { ...m, ...computeSyncedSection13State(m) };
                          });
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
                      checked={Boolean(fields.indusCopyAllBoundaries)}
                      disabled={isReadOnly}
                      onChange={(e) => {
                        const checked = e.target.checked;
                        const patch: Record<string, any> = { indusCopyAllBoundaries: checked };
                        for (const dir of INDUS_DIRECTIONS) {
                          patch[`indusBoundary${dir}SameAsDoc`] = checked;
                          if (checked) patch[`indusBoundary${dir}SiteEditOn`] = false;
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
                      {INDUS_DIRECTIONS.map((dir) => {
                        const docKey = `indusBoundary${dir}Doc`;
                        const docNAKey = `indusBoundary${dir}DocNA`;
                        const siteKey = `indusBoundary${dir}Site`;
                        const sameKey = `indusBoundary${dir}SameAsDoc`;
                        const editKey = `indusBoundary${dir}SiteEditOn`;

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
                                  <IndusEditSwitch
                                    checked={editOn}
                                    onToggle={(next) => updateSection5({ [editKey]: next })}
                                    showReset={String(fields[siteKey] || '').trim() !== String(fields[docKey] || '').trim()}
                                    onReset={() => updateSection5({ [editKey]: false })}
                                    disabled={isReadOnly}
                                    ariaLabel={`Toggle edit for ${dir} actual boundary`}
                                  />
                                )}
                              </div>
                              <IndusPrefillFieldWrapper
                                id={`indus-5a-site-${dir}`}
                                locked={siteLocked}
                                editOn={sameDoc && editOn && !docNA}
                                tooltip={sameDoc && !docNA ? `Prefill from section 5.A, "${dir} - As per documents"` : ''}
                                showLockIcon={sameDoc && !docNA}
                              >
                                <input
                                  id={`indus-5a-site-${dir}`}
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
                              </IndusPrefillFieldWrapper>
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
                        {!fields.indusBoundariesMatchingNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusBoundariesMatchingEditOn)}
                            onToggle={(next) => updateSection5({ indusBoundariesMatchingEditOn: next })}
                            showReset={Boolean(fields.indusBoundariesMatchingEditOn)}
                            onReset={() => updateSection5({ indusBoundariesMatchingEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Boundaries Matching"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBoundariesMatchingNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusBoundariesMatchingNA: e.target.checked,
                                indusBoundariesMatchingEditOn: e.target.checked ? false : fields.indusBoundariesMatchingEditOn,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>

                    {fields.indusBoundariesMatchingNA ? (
                      <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                        Marked as N.A.
                      </div>
                    ) : (
                      <IndusPrefillFieldWrapper
                        id="indus-5b-match"
                        locked={!fields.indusBoundariesMatchingEditOn || isReadOnly}
                        editOn={Boolean(fields.indusBoundariesMatchingEditOn)}
                        tooltip='Auto calculating from allMatch(5.A East..South "As per documents" == "Actual at site", ignoreCase) ? "Yes" : "No"'
                        showLockIcon={true}
                        isSelect={true}
                      >
                        <div
                          className={`flex items-center gap-4 rounded-md border px-3 py-2 pr-9 ${
                            !fields.indusBoundariesMatchingEditOn || isReadOnly
                              ? 'bg-[#F9FAFB] border-[#D1D5DB]'
                              : 'bg-white border-[#16A34A]'
                          }`}
                        >
                          {(['Yes', 'No'] as const).map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#111827] cursor-pointer">
                              <input
                                type="radio"
                                name="indus-5b-match"
                                value={opt}
                                checked={fields.indusBoundariesMatching === opt}
                                disabled={isReadOnly}
                                onChange={() => updateSection5({ indusBoundariesMatching: opt })}
                                className="w-3.5 h-3.5 text-[#16A34A]"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      </IndusPrefillFieldWrapper>
                    )}
                    {section5Errors.indusBoundariesMatching && (
                      <p className="text-[11px] font-medium text-red-700">{section5Errors.indusBoundariesMatching}</p>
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
                      <label htmlFor="indus-5b-remarks" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Remarks
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusBoundariesRemarksNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusBoundariesRemarksEditOn)}
                            onToggle={(next) => updateSection5({ indusBoundariesRemarksEditOn: next })}
                            showReset={Boolean(fields.indusBoundariesRemarksEditOn)}
                            onReset={() => updateSection5({ indusBoundariesRemarksEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Boundaries Remarks"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusBoundariesRemarksNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusBoundariesRemarksNA: e.target.checked,
                                indusBoundariesRemarksEditOn: e.target.checked ? false : fields.indusBoundariesRemarksEditOn,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-5b-remarks"
                      locked={!fields.indusBoundariesRemarksNA && (!fields.indusBoundariesRemarksEditOn || isReadOnly)}
                      editOn={!fields.indusBoundariesRemarksNA && Boolean(fields.indusBoundariesRemarksEditOn)}
                      tooltip={
                        fields.indusBoundariesRemarksNA
                          ? ''
                          : 'Auto calculating from (5.B "Boundaries Matching" == "Yes" ? "Boundary matching as per document" : "Boundary mismatch observed — specify side")'
                      }
                      showLockIcon={!fields.indusBoundariesRemarksNA}
                    >
                      <IndusAutoTextarea
                        id="indus-5b-remarks"
                        ariaLabel="Boundaries Remarks"
                        minRows={2}
                        value={fields.indusBoundariesRemarksNA ? 'N.A.' : fields.indusBoundariesRemarks || ''}
                        disabled={isReadOnly || Boolean(fields.indusBoundariesRemarksNA)}
                        readOnly={!fields.indusBoundariesRemarksNA && !fields.indusBoundariesRemarksEditOn}
                        onChange={(val) => updateSection5({ indusBoundariesRemarks: val })}
                        className={`${!fields.indusBoundariesRemarksNA ? 'pr-9' : ''} ${
                          fields.indusBoundariesRemarksNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusBoundariesRemarksEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        }`}
                      />
                    </IndusPrefillFieldWrapper>
                    {fields.indusBoundariesRemarksNA && (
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
                    <label htmlFor="indus-5c" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">C</span>
                      Plot details as per document
                    </label>
                    <div className="flex flex-wrap items-center gap-3">
                      {!fields.indusPlotDetailsDocNA && (
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusPlotDetailsExtract3B)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusPlotDetailsExtract3B: e.target.checked,
                                indusPlotDetailsDocEditOn: false,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-[#16A34A] focus:ring-[#16A34A]"
                          />
                          <span>Extract Khata/Plot from 3.B</span>
                        </label>
                      )}
                      {!fields.indusPlotDetailsDocNA && Boolean(fields.indusPlotDetailsExtract3B) && (
                        <IndusEditSwitch
                          checked={Boolean(fields.indusPlotDetailsDocEditOn)}
                          onToggle={(next) => updateSection5({ indusPlotDetailsDocEditOn: next })}
                          showReset={Boolean(fields.indusPlotDetailsDocEditOn)}
                          onReset={() => updateSection5({ indusPlotDetailsDocEditOn: false })}
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for Plot details"
                        />
                      )}
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusPlotDetailsDocNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusPlotDetailsDocNA: e.target.checked,
                              indusPlotDetailsDocEditOn: e.target.checked ? false : fields.indusPlotDetailsDocEditOn,
                              indusPlotDetailsDoc: e.target.checked ? 'N.A.' : '',
                            })
                          }
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                  </div>
                  <IndusPrefillFieldWrapper
                    id="indus-5c"
                    locked={!fields.indusPlotDetailsDocNA && Boolean(fields.indusPlotDetailsExtract3B) && (!fields.indusPlotDetailsDocEditOn || isReadOnly)}
                    editOn={!fields.indusPlotDetailsDocNA && Boolean(fields.indusPlotDetailsExtract3B) && Boolean(fields.indusPlotDetailsDocEditOn)}
                    tooltip={
                      !fields.indusPlotDetailsDocNA && fields.indusPlotDetailsExtract3B
                        ? 'Auto calculating from extractPlotAndKhata(3.B "Address as per Legal document (Sur.no/ Kh. no / Plot no)")'
                        : ''
                    }
                    showLockIcon={!fields.indusPlotDetailsDocNA && Boolean(fields.indusPlotDetailsExtract3B)}
                  >
                    <IndusAutoTextarea
                      id="indus-5c"
                      ariaLabel="Plot details as per document"
                      minRows={2}
                      value={fields.indusPlotDetailsDocNA ? 'N.A.' : fields.indusPlotDetailsDoc || ''}
                      disabled={isReadOnly || Boolean(fields.indusPlotDetailsDocNA)}
                      readOnly={!fields.indusPlotDetailsDocNA && Boolean(fields.indusPlotDetailsExtract3B) && !fields.indusPlotDetailsDocEditOn}
                      placeholder="Enter plot/khata details as per document"
                      onChange={(val) => updateSection5({ indusPlotDetailsDoc: val })}
                      className={`${!fields.indusPlotDetailsDocNA && fields.indusPlotDetailsExtract3B ? 'pr-9' : ''} ${
                        fields.indusPlotDetailsDocNA
                          ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                          : fields.indusPlotDetailsExtract3B && !fields.indusPlotDetailsDocEditOn
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : fields.indusPlotDetailsExtract3B && fields.indusPlotDetailsDocEditOn
                              ? 'bg-white border-[#16A34A] text-[#111827]'
                              : 'bg-white border-[#D1D5DB] text-[#111827]'
                      }`}
                    />
                  </IndusPrefillFieldWrapper>
                  {fields.indusPlotDetailsDocNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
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
                              name="indus-5d"
                              checked={fields.indusPlotDemarcated === opt}
                              disabled={isReadOnly}
                              onChange={() => updateSection5({ indusPlotDemarcated: opt })}
                              className="w-3.5 h-3.5 text-pink-600"
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                      {section5Errors.indusPlotDemarcated && (
                        <p className="mt-0.5 text-[11px] font-medium text-red-700">{section5Errors.indusPlotDemarcated}</p>
                      )}
                    </div>
                  </div>

                  {/* 5.E Approved Land/Building Use. (Closed Dropdown, Prefill from 4.D) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-5e" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">E</span>
                        Approved Land/Building Use.
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusApprovedLandUseNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusApprovedLandUseEditOn)}
                            onToggle={(next) => updateSection5({ indusApprovedLandUseEditOn: next })}
                            showReset={Boolean(fields.indusApprovedLandUseEditOn)}
                            onReset={() => updateSection5({ indusApprovedLandUseEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Approved Land/Building Use"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusApprovedLandUseNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection5({
                                indusApprovedLandUseNA: e.target.checked,
                                indusApprovedLandUseEditOn: e.target.checked ? false : fields.indusApprovedLandUseEditOn,
                                indusApprovedLandUse: e.target.checked ? 'NA' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <div>
                      <IndusPrefillFieldWrapper
                        id="indus-5e"
                        locked={!fields.indusApprovedLandUseNA && (!fields.indusApprovedLandUseEditOn || isReadOnly)}
                        editOn={!fields.indusApprovedLandUseNA && Boolean(fields.indusApprovedLandUseEditOn)}
                        tooltip={fields.indusApprovedLandUseNA ? '' : 'Prefill from section 4.D, "Type of approved usage as per plan"'}
                        showLockIcon={!fields.indusApprovedLandUseNA}
                        isSelect={true}
                      >
                        <select
                          id="indus-5e"
                          value={fields.indusApprovedLandUseNA ? 'NA' : fields.indusApprovedLandUse || ''}
                          disabled={isReadOnly || Boolean(fields.indusApprovedLandUseNA)}
                          aria-disabled={!fields.indusApprovedLandUseNA && !fields.indusApprovedLandUseEditOn ? 'true' : undefined}
                          onChange={(e) => {
                            const val = e.target.value;
                            updateSection5({
                              indusApprovedLandUse: val,
                              indusApprovedLandUseNA: val === 'NA',
                            });
                          }}
                          className={`w-full h-[38px] rounded-md border px-3 pr-11 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            fields.indusApprovedLandUseNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusApprovedLandUseEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          }`}
                        >
                          <option value="">-- Select --</option>
                          {INDUS_LAND_USE_OPTIONS.map((o) => (
                            <option key={o} value={o}>{o}</option>
                          ))}
                        </select>
                      </IndusPrefillFieldWrapper>
                      {fields.indusApprovedLandUseNA && <p className="mt-1 text-[11px] text-[#374151]">Marked as N.A.</p>}
                      {section5Errors.indusApprovedLandUse && (
                        <p className="mt-1 text-[11px] font-medium text-red-700">{section5Errors.indusApprovedLandUse}</p>
                      )}
                    </div>
                  </div>

                  {/* 5.F, 5.G, 5.H Closed Radio Rows */}
                  {(
                    [
                      { letter: 'F', label: 'Infrastructure of the surrounding area', key: 'indusSurroundingInfrastructure', opts: INDUS_INFRA_OPTIONS },
                      { letter: 'G', label: 'Nature of Locality', key: 'indusNatureOfLocality', opts: INDUS_LOCALITY_NATURE_OPTIONS },
                      { letter: 'H', label: 'Class of Locality', key: 'indusClassOfLocality', opts: INDUS_LOCALITY_CLASS_OPTIONS },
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
                                name={`indus-5-${row.letter}`}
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
                      <label htmlFor="indus-5i" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">I</span>
                        Property Location
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusPropertyLocationLimitEditOn)}
                        onToggle={(next) => updateSection5({ indusPropertyLocationLimitEditOn: next })}
                        showReset={Boolean(fields.indusPropertyLocationLimitEditOn)}
                        onReset={() =>
                          updateSection5({
                            indusPropertyLocationLimitEditOn: false,
                            indusPropertyLocationLimitCustomMode: false,
                          })
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Property Location"
                      />
                    </div>
                    <IndusDropdownWithCustom
                      id="indus-5i"
                      ariaLabel="Property Location"
                      value={fields.indusPropertyLocationLimit || ''}
                      customMode={Boolean(fields.indusPropertyLocationLimitCustomMode)}
                      customText={fields.indusPropertyLocationLimitCustomText || ''}
                      options={INDUS_LOCATION_LIMIT_OPTIONS}
                      locked={!fields.indusPropertyLocationLimitEditOn || isReadOnly}
                      editOn={Boolean(fields.indusPropertyLocationLimitEditOn)}
                      tooltip='Auto calculating from authorityLimitMap(4.A "Layout Plan Provided - Approving Authority")'
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section5Errors.indusPropertyLocationLimit)}
                      errorText={section5Errors.indusPropertyLocationLimit}
                      onSelectPreset={(preset) =>
                        updateSection5({
                          indusPropertyLocationLimit: preset,
                          indusPropertyLocationLimitCustomMode: false,
                        })
                      }
                      onSelectCustom={() =>
                        updateSection5({
                          indusPropertyLocationLimitCustomMode: true,
                          indusPropertyLocationLimit: fields.indusPropertyLocationLimitCustomText || '',
                        })
                      }
                      onCustomTextChange={(txt) =>
                        updateSection5({
                          indusPropertyLocationLimitCustomMode: true,
                          indusPropertyLocationLimitCustomText: txt,
                          indusPropertyLocationLimit: txt,
                        })
                      }
                    />
                  </div>

                  {/* 5.J Distance from Indusind office (Km) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-center">
                    <label htmlFor="indus-5j" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">J</span>
                      Distance from Indusind office (Km)
                    </label>
                    <input
                      id="indus-5j"
                      type="text"
                      value={fields.indusDistanceFromOffice || ''}
                      disabled={isReadOnly}
                      placeholder="e.g. 1-2 Kms"
                      onChange={(e) => updateSection5({ indusDistanceFromOffice: e.target.value })}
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
                          checked={Boolean(fields.indusElectricityConnectionNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusElectricityConnectionNA: e.target.checked,
                              indusElectricityConnection: e.target.checked ? 'N.A.' : '',
                            })
                          }
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                    <div>
                      {fields.indusElectricityConnectionNA ? (
                        <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                          Marked as N.A.
                        </div>
                      ) : (
                        <div className="flex flex-wrap gap-4">
                          {INDUS_ELECTRICITY_OPTIONS.map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                              <input
                                type="radio"
                                name="indus-5k"
                                checked={fields.indusElectricityConnection === opt}
                                disabled={isReadOnly}
                                onChange={() => updateSection5({ indusElectricityConnection: opt })}
                                className="w-3.5 h-3.5 text-pink-600"
                              />
                              <span>{opt}</span>
                            </label>
                          ))}
                        </div>
                      )}
                      {section5Errors.indusElectricityConnection && (
                        <p className="mt-0.5 text-[11px] font-medium text-red-700">{section5Errors.indusElectricityConnection}</p>
                      )}
                    </div>
                  </div>

                  {/* 5.L Type of Property (Prefill from 4.E, Dropdown + Custom) */}
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-2 md:gap-4 items-start">
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                      <label htmlFor="indus-5l" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">L</span>
                        Type of Property
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusTypeOfPropertyEditOn)}
                        onToggle={(next) => updateSection5({ indusTypeOfPropertyEditOn: next })}
                        showReset={Boolean(fields.indusTypeOfPropertyEditOn)}
                        onReset={() =>
                          updateSection5({
                            indusTypeOfPropertyEditOn: false,
                            indusTypeOfPropertyCustomMode: false,
                          })
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Type of Property"
                      />
                    </div>
                    <div className="space-y-1">
                      <IndusDropdownWithCustom
                        id="indus-5l"
                        ariaLabel="Type of Property"
                        value={fields.indusTypeOfProperty || ''}
                        customMode={Boolean(fields.indusTypeOfPropertyCustomMode)}
                        customText={fields.indusTypeOfPropertyCustomText || ''}
                        options={INDUS_PROPERTY_TYPE_OPTIONS}
                        locked={!fields.indusTypeOfPropertyEditOn || isReadOnly}
                        editOn={Boolean(fields.indusTypeOfPropertyEditOn)}
                        tooltip='Prefill from section 4.E, "Type of Usage at site"'
                        showLockIcon={true}
                        disabled={isReadOnly}
                        hasError={Boolean(section5Errors.indusTypeOfProperty)}
                        errorText={section5Errors.indusTypeOfProperty}
                        onSelectPreset={(preset) =>
                          updateSection5({
                            indusTypeOfProperty: preset,
                            indusTypeOfPropertyCustomMode: false,
                          })
                        }
                        onSelectCustom={() =>
                          updateSection5({
                            indusTypeOfPropertyCustomMode: true,
                            indusTypeOfProperty: fields.indusTypeOfPropertyCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection5({
                            indusTypeOfPropertyCustomMode: true,
                            indusTypeOfPropertyCustomText: txt,
                            indusTypeOfProperty: txt,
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
                      const cur: any[] = Array.isArray(fields.indusFloorDescriptionItems)
                        ? fields.indusFloorDescriptionItems
                        : [];
                      const nextOrdinal = Math.max(3, cur.length);
                      const suffix = nextOrdinal === 3 ? 'rd' : 'th';
                      updateSection5({
                        indusFloorDescriptionItems: [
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
                      {(fields.indusFloorDescriptionItems || []).map((f: any, idx: number) => {
                        const inc = f.included !== false;
                        const rowDisabled = isReadOnly || !inc;
                        const updateFloor = (patch: Record<string, any>) => {
                          const copy = [...(fields.indusFloorDescriptionItems || [])];
                          copy[idx] = { ...copy[idx], ...patch };
                          updateSection5({ indusFloorDescriptionItems: copy });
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
                                      const copy = (fields.indusFloorDescriptionItems || []).filter(
                                        (_: any, i: number) => i !== idx
                                      );
                                      updateSection5({ indusFloorDescriptionItems: copy });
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
                                    <IndusEditSwitch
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
                                <IndusDropdownWithCustom
                                  id={`indus-5m-usage-${idx}`}
                                  ariaLabel={`${f.floor} usage`}
                                  value={f.usage || ''}
                                  customMode={Boolean(f.usageCustomMode)}
                                  customText={f.usageCustomText || ''}
                                  options={INDUS_FLOOR_USAGE_OPTIONS}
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
                    <label htmlFor="indus-5n" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">N</span>
                      Type of Structure
                    </label>
                    <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                      <input
                        type="checkbox"
                        checked={Boolean(fields.indusTypeOfStructureNA)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection5({
                            indusTypeOfStructureNA: e.target.checked,
                            indusTypeOfStructureCustomMode: e.target.checked ? false : fields.indusTypeOfStructureCustomMode,
                            indusTypeOfStructure: e.target.checked ? 'N.A.' : '',
                          })
                        }
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <div>
                    {fields.indusTypeOfStructureNA ? (
                      <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                        Marked as N.A.
                      </div>
                    ) : (
                      <IndusDropdownWithCustom
                        id="indus-5n"
                        ariaLabel="Type of Structure"
                        value={fields.indusTypeOfStructure || ''}
                        customMode={Boolean(fields.indusTypeOfStructureCustomMode)}
                        customText={fields.indusTypeOfStructureCustomText || ''}
                        options={INDUS_STRUCTURE_TYPE_OPTIONS}
                        disabled={isReadOnly}
                        hasError={Boolean(section5Errors.indusTypeOfStructure)}
                        errorText={section5Errors.indusTypeOfStructure}
                        onSelectPreset={(preset) =>
                          updateSection5({ indusTypeOfStructure: preset, indusTypeOfStructureCustomMode: false })
                        }
                        onSelectCustom={() =>
                          updateSection5({
                            indusTypeOfStructureCustomMode: true,
                            indusTypeOfStructure: fields.indusTypeOfStructureCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection5({
                            indusTypeOfStructureCustomMode: true,
                            indusTypeOfStructureCustomText: txt,
                            indusTypeOfStructure: txt,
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
                      { label: 'Interiors finishing', prefix: 'O', key: 'indusInteriorsFinishing', naKey: 'indusInteriorsFinishingNA' },
                      { label: 'Exteriors', prefix: '', key: 'indusExteriorsFinishing', naKey: 'indusExteriorsFinishingNA' },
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
                          {INDUS_RATING_OPTIONS.map((opt) => (
                            <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                              <input
                                type="radio"
                                name={`indus-5-${item.key}`}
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
                        checked={Boolean(fields.indusMaintenanceLevelNA)}
                        disabled={isReadOnly}
                        onChange={(e) =>
                          updateSection5({
                            indusMaintenanceLevelNA: e.target.checked,
                            indusMaintenanceLevel: e.target.checked ? 'N.A.' : '',
                          })
                        }
                        className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                      />
                      <span>N.A.</span>
                    </label>
                  </div>
                  <div>
                    {fields.indusMaintenanceLevelNA ? (
                      <div className="rounded-md border border-[#D1D5DB] bg-[#F3F4F6] px-3 py-2 text-sm text-[#6B7280]">
                        Marked as N.A.
                      </div>
                    ) : (
                      <div className="flex flex-wrap gap-4">
                        {INDUS_RATING_OPTIONS.map((opt) => (
                          <label key={opt} className="inline-flex items-center gap-1.5 text-sm font-medium text-[#111827] cursor-pointer">
                            <input
                              type="radio"
                              name="indus-5p"
                              checked={fields.indusMaintenanceLevel === opt}
                              disabled={isReadOnly}
                              onChange={() => updateSection5({ indusMaintenanceLevel: opt })}
                              className="w-3.5 h-3.5 text-cyan-700"
                            />
                            <span>{opt}</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {section5Errors.indusMaintenanceLevel && (
                      <p className="text-[11px] font-medium text-red-700">{section5Errors.indusMaintenanceLevel}</p>
                    )}
                  </div>
                </div>

                {/* 5.Q Age of Property & Residual age (in years): */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-2 border-t border-[#06B6D4]/30">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <label htmlFor="indus-5q-age" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        <span className="inline-block w-5 font-bold">Q</span>
                        Age of Property
                      </label>
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusAgeOfPropertyNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusAgeOfPropertyNA: e.target.checked,
                              indusAgeOfProperty: e.target.checked ? 'N.A.' : '',
                              indusResidualAgeNA: e.target.checked ? true : false,
                              indusResidualAgeEditOn: e.target.checked ? false : fields.indusResidualAgeEditOn,
                            })
                          }
                          className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                        />
                        <span>N.A.</span>
                      </label>
                    </div>
                    <div className="flex items-center">
                      <input
                        id="indus-5q-age"
                        type="number"
                        min={0}
                        step={1}
                        disabled={isReadOnly || Boolean(fields.indusAgeOfPropertyNA)}
                        value={fields.indusAgeOfPropertyNA ? '' : cleanIndusYearsNum(fields.indusAgeOfProperty)}
                        placeholder={fields.indusAgeOfPropertyNA ? 'N.A.' : 'e.g. 13'}
                        onChange={(e) =>
                          updateSection5({
                            indusAgeOfProperty: e.target.value === '' ? '' : String(Math.max(0, parseInt(e.target.value, 10) || 0)),
                          })
                        }
                        className={`w-full h-[38px] rounded-l-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                          fields.indusAgeOfPropertyNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                        }`}
                      />
                      <span className="h-[38px] px-3 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold text-[#374151] shrink-0">
                        -Years
                      </span>
                    </div>
                    {section5Warnings.indusAgeOfProperty && (
                      <p className="text-[11px] font-medium text-amber-800">{section5Warnings.indusAgeOfProperty}</p>
                    )}
                  </div>

                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-5q-res" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Residual age (in years):
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusResidualAgeNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusResidualAgeEditOn)}
                            onToggle={(next) => updateSection5({ indusResidualAgeEditOn: next })}
                            showReset={Boolean(fields.indusResidualAgeEditOn)}
                            onReset={() => updateSection5({ indusResidualAgeEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Residual age"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusResidualAgeNA)}
                            disabled={isReadOnly || Boolean(fields.indusAgeOfPropertyNA)}
                            onChange={(e) =>
                              updateSection5({
                                indusResidualAgeNA: e.target.checked,
                                indusResidualAgeEditOn: e.target.checked ? false : fields.indusResidualAgeEditOn,
                                indusResidualAge: e.target.checked ? 'N.A.' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-5q-res"
                      locked={!fields.indusResidualAgeNA && (!fields.indusResidualAgeEditOn || isReadOnly)}
                      editOn={!fields.indusResidualAgeNA && Boolean(fields.indusResidualAgeEditOn)}
                      tooltip={
                        fields.indusResidualAgeNA
                          ? ''
                          : `Auto calculating from max(0, ${getStructureBaseLife(fields.indusTypeOfStructure || '')} - 5.Q "Age of Property")`
                      }
                      showLockIcon={!fields.indusResidualAgeNA}
                    >
                      <div className="flex items-center">
                        <input
                          id="indus-5q-res"
                          type="number"
                          min={0}
                          step={1}
                          disabled={isReadOnly || Boolean(fields.indusResidualAgeNA)}
                          readOnly={!fields.indusResidualAgeNA && !fields.indusResidualAgeEditOn}
                          value={fields.indusResidualAgeNA ? '' : cleanIndusYearsNum(fields.indusResidualAge)}
                          placeholder={fields.indusResidualAgeNA ? 'N.A.' : 'Auto'}
                          onChange={(e) =>
                            updateSection5({
                              indusResidualAge: e.target.value === '' ? '' : String(Math.max(0, parseInt(e.target.value, 10) || 0)),
                            })
                          }
                          className={`w-full h-[38px] rounded-l-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            !fields.indusResidualAgeNA ? 'pr-9' : ''
                          } ${
                            fields.indusResidualAgeNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusResidualAgeEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          }`}
                        />
                        <span className="h-[38px] px-3 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold text-[#374151] shrink-0">
                          -Years
                        </span>
                      </div>
                    </IndusPrefillFieldWrapper>
                  </div>
                </div>

                {/* 5.R Amenities */}
                <div className="grid grid-cols-1 md:grid-cols-[minmax(0,38%)_minmax(0,62%)] gap-2 md:gap-4 items-start pt-2 border-t border-[#06B6D4]/30">
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                    <label htmlFor="indus-5r" className="text-xs sm:text-sm font-semibold text-[#111827]">
                      <span className="inline-block w-5 font-bold">R</span>
                      Amenities
                    </label>
                    <div className="flex items-center gap-2">
                      {!fields.indusAmenitiesNA && (
                        <IndusEditSwitch
                          checked={Boolean(fields.indusAmenitiesEditOn)}
                          onToggle={(next) => updateSection5({ indusAmenitiesEditOn: next })}
                          showReset={Boolean(fields.indusAmenitiesEditOn)}
                          onReset={() => updateSection5({ indusAmenitiesEditOn: false })}
                          disabled={isReadOnly}
                          ariaLabel="Toggle edit for Amenities"
                        />
                      )}
                      <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusAmenitiesNA)}
                          disabled={isReadOnly}
                          onChange={(e) =>
                            updateSection5({
                              indusAmenitiesNA: e.target.checked,
                              indusAmenitiesEditOn: e.target.checked ? false : fields.indusAmenitiesEditOn,
                              indusAmenities: e.target.checked ? 'N.A.' : '',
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
                      {INDUS_AMENITIES_OPTIONS.map((am) => {
                        const sel: string[] = Array.isArray(fields.indusSelectedAmenities)
                          ? fields.indusSelectedAmenities
                          : [];
                        const isChecked = sel.includes(am);
                        return (
                          <label
                            key={am}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold select-none ${
                              fields.indusAmenitiesNA || isReadOnly
                                ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                                : isChecked
                                  ? 'bg-[#0E7490] border-[#155E75] text-white cursor-pointer'
                                  : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-cyan-50 cursor-pointer'
                            }`}
                          >
                            <input
                              type="checkbox"
                              checked={isChecked}
                              disabled={isReadOnly || Boolean(fields.indusAmenitiesNA)}
                              onChange={(e) => {
                                const nextSel = e.target.checked
                                  ? [...sel, am]
                                  : sel.filter((x) => x !== am);
                                updateSection5({ indusSelectedAmenities: nextSel });
                              }}
                              className="sr-only"
                            />
                            <span>{am}</span>
                          </label>
                        );
                      })}
                      <label
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border text-[11px] font-semibold select-none ${
                          fields.indusAmenitiesNA || isReadOnly
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : fields.indusAmenitiesOtherChecked
                              ? 'bg-[#0E7490] border-[#155E75] text-white cursor-pointer'
                              : 'bg-white border-[#D1D5DB] text-[#374151] hover:bg-cyan-50 cursor-pointer'
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={Boolean(fields.indusAmenitiesOtherChecked)}
                          disabled={isReadOnly || Boolean(fields.indusAmenitiesNA)}
                          onChange={(e) =>
                            updateSection5({
                              indusAmenitiesOtherChecked: e.target.checked,
                              indusAmenitiesOtherText: e.target.checked ? fields.indusAmenitiesOtherText : '',
                            })
                          }
                          className="sr-only"
                        />
                        <span>Other</span>
                      </label>
                    </div>
                    {!fields.indusAmenitiesNA && Boolean(fields.indusAmenitiesOtherChecked) && (
                      <div>
                        <input
                          type="text"
                          disabled={isReadOnly}
                          placeholder="Enter other amenity"
                          value={fields.indusAmenitiesOtherText || ''}
                          onChange={(e) => updateSection5({ indusAmenitiesOtherText: e.target.value })}
                          className={`w-full h-[38px] rounded-md border bg-white px-3 text-sm text-[#111827] ${
                            section5Errors.indusAmenitiesOtherText ? 'border-red-500 ring-1 ring-red-400' : 'border-[#D1D5DB]'
                          }`}
                        />
                        {section5Errors.indusAmenitiesOtherText && (
                          <p className="mt-1 text-[11px] font-medium text-red-700">{section5Errors.indusAmenitiesOtherText}</p>
                        )}
                      </div>
                    )}
                    <IndusPrefillFieldWrapper
                      id="indus-5r"
                      locked={!fields.indusAmenitiesNA && (!fields.indusAmenitiesEditOn || isReadOnly)}
                      editOn={!fields.indusAmenitiesNA && Boolean(fields.indusAmenitiesEditOn)}
                      tooltip={fields.indusAmenitiesNA ? '' : 'Auto calculating from join(selected checkboxes in section 5.R, ", ")'}
                      showLockIcon={!fields.indusAmenitiesNA}
                    >
                      <IndusAutoTextarea
                        id="indus-5r"
                        ariaLabel="Amenities"
                        minRows={2}
                        value={fields.indusAmenitiesNA ? 'N.A.' : fields.indusAmenities || ''}
                        disabled={isReadOnly || Boolean(fields.indusAmenitiesNA)}
                        readOnly={!fields.indusAmenitiesNA && !fields.indusAmenitiesEditOn}
                        placeholder="Selected amenities will auto-compose here"
                        onChange={(val) => updateSection5({ indusAmenities: val })}
                        className={`${!fields.indusAmenitiesNA ? 'pr-9' : ''} ${
                          fields.indusAmenitiesNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusAmenitiesEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        }`}
                      />
                    </IndusPrefillFieldWrapper>
                    {fields.indusAmenitiesNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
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
                      <label htmlFor="indus-6-status" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Status of Occupancy (Mention floor wise)
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusOccupancyStatusEditOn)}
                        onToggle={(next) => updateSection6({ indusOccupancyStatusEditOn: next })}
                        showReset={Boolean(fields.indusOccupancyStatusEditOn)}
                        onReset={() =>
                          updateSection6({
                            indusOccupancyStatusEditOn: false,
                            indusOccupancyStatusCustomMode: false,
                          })
                        }
                        disabled={isReadOnly}
                        ariaLabel="Toggle edit for Status of Occupancy"
                      />
                    </div>
                    <IndusDropdownWithCustom
                      id="indus-6-status"
                      ariaLabel="Status of Occupancy (Mention floor wise)"
                      value={fields.indusOccupancyStatus || ''}
                      customMode={Boolean(fields.indusOccupancyStatusCustomMode)}
                      customText={fields.indusOccupancyStatusCustomText || ''}
                      options={INDUS_OCC_STATUS_OPTIONS}
                      locked={!fields.indusOccupancyStatusEditOn || isReadOnly}
                      editOn={Boolean(fields.indusOccupancyStatusEditOn)}
                      tooltip='Auto calculating from (1.B "The property is occupied by" == "Vacant" ? "Vacant" : 1.B == "Mixed" ? "Partially Occupied" : "Occupied")'
                      showLockIcon={true}
                      disabled={isReadOnly}
                      hasError={Boolean(section6Errors.indusOccupancyStatus)}
                      errorText={section6Errors.indusOccupancyStatus}
                      onSelectPreset={(preset) =>
                        updateSection6({
                          indusOccupancyStatus: preset,
                          indusOccupancyStatusCustomMode: false,
                        })
                      }
                      onSelectCustom={() =>
                        updateSection6({
                          indusOccupancyStatusCustomMode: true,
                          indusOccupancyStatus: fields.indusOccupancyStatusCustomText || '',
                        })
                      }
                      onCustomTextChange={(txt) =>
                        updateSection6({
                          indusOccupancyStatusCustomMode: true,
                          indusOccupancyStatusCustomText: txt,
                          indusOccupancyStatus: txt,
                        })
                      }
                    />
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-6-occby" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Occupied by
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusOccupiedByNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusOccupiedByEditOn)}
                            onToggle={(next) => updateSection6({ indusOccupiedByEditOn: next })}
                            showReset={Boolean(fields.indusOccupiedByEditOn)}
                            onReset={() =>
                              updateSection6({
                                indusOccupiedByEditOn: false,
                                indusOccupiedByCustomMode: false,
                              })
                            }
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Occupied by"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusOccupiedByNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusOccupiedByNA: e.target.checked,
                                indusOccupiedByEditOn: e.target.checked ? false : fields.indusOccupiedByEditOn,
                                indusOccupiedByCustomMode: e.target.checked ? false : fields.indusOccupiedByCustomMode,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    {fields.indusOccupiedByNA ? (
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
                      <IndusDropdownWithCustom
                        id="indus-6-occby"
                        ariaLabel="Occupied by"
                        value={fields.indusOccupiedBy || ''}
                        customMode={Boolean(fields.indusOccupiedByCustomMode)}
                        customText={fields.indusOccupiedByCustomText || ''}
                        options={INDUS_OCC_BY_OPTIONS}
                        locked={!fields.indusOccupiedByEditOn || isReadOnly}
                        editOn={Boolean(fields.indusOccupiedByEditOn)}
                        tooltip='Prefill from section 1.B, "The property is occupied by"'
                        showLockIcon={true}
                        disabled={isReadOnly}
                        hasError={Boolean(section6Errors.indusOccupiedBy)}
                        errorText={section6Errors.indusOccupiedBy}
                        onSelectPreset={(preset) =>
                          updateSection6({
                            indusOccupiedBy: preset,
                            indusOccupiedByCustomMode: false,
                          })
                        }
                        onSelectCustom={() =>
                          updateSection6({
                            indusOccupiedByCustomMode: true,
                            indusOccupiedBy: fields.indusOccupiedByCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection6({
                            indusOccupiedByCustomMode: true,
                            indusOccupiedByCustomText: txt,
                            indusOccupiedBy: txt,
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
                      <label htmlFor="indus-6-rel" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Relationship of Occupant with customer
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusRelationshipOccupantNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusRelationshipOccupantEditOn)}
                            onToggle={(next) => updateSection6({ indusRelationshipOccupantEditOn: next })}
                            showReset={Boolean(fields.indusRelationshipOccupantEditOn)}
                            onReset={() => updateSection6({ indusRelationshipOccupantEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Relationship of Occupant"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusRelationshipOccupantNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusRelationshipOccupantNA: e.target.checked,
                                indusRelationshipOccupantEditOn: e.target.checked ? false : true,
                                indusRelationshipOccupant: e.target.checked ? 'NA' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-6-rel"
                      locked={!fields.indusRelationshipOccupantNA && (!fields.indusRelationshipOccupantEditOn || isReadOnly)}
                      editOn={!fields.indusRelationshipOccupantNA && Boolean(fields.indusRelationshipOccupantEditOn)}
                      tooltip={
                        fields.indusRelationshipOccupantNA
                          ? ''
                          : 'Auto calculating from (6. "Occupied by" in ["Owner", "Vacant", "N.A."] ? "NA" : "")'
                      }
                      showLockIcon={!fields.indusRelationshipOccupantNA}
                    >
                      <input
                        id="indus-6-rel"
                        type="text"
                        value={fields.indusRelationshipOccupantNA ? 'NA' : fields.indusRelationshipOccupant || ''}
                        disabled={isReadOnly || Boolean(fields.indusRelationshipOccupantNA)}
                        readOnly={!fields.indusRelationshipOccupantNA && !fields.indusRelationshipOccupantEditOn}
                        placeholder="e.g. Son, Brother, Lessee"
                        onChange={(e) => updateSection6({ indusRelationshipOccupant: e.target.value })}
                        className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                          !fields.indusRelationshipOccupantNA ? 'pr-9' : ''
                        } ${
                          fields.indusRelationshipOccupantNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusRelationshipOccupantEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        } ${section6Errors.indusRelationshipOccupant ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                      />
                    </IndusPrefillFieldWrapper>
                    {fields.indusRelationshipOccupantNA && <p className="text-[11px] text-[#374151]">Marked as N.A. (exports as NA)</p>}
                    {section6Errors.indusRelationshipOccupant && (
                      <p className="text-[11px] font-medium text-red-700">{section6Errors.indusRelationshipOccupant}</p>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-6-since" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Since
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusOccupantSinceNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusOccupantSinceEditOn)}
                            onToggle={(next) => updateSection6({ indusOccupantSinceEditOn: next })}
                            showReset={Boolean(fields.indusOccupantSinceEditOn)}
                            onReset={() => updateSection6({ indusOccupantSinceEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Since"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusOccupantSinceNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusOccupantSinceNA: e.target.checked,
                                indusOccupantSinceEditOn: e.target.checked ? false : true,
                                indusOccupantSince: e.target.checked ? 'N.A.' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-6-since"
                      locked={!fields.indusOccupantSinceNA && (!fields.indusOccupantSinceEditOn || isReadOnly)}
                      editOn={!fields.indusOccupantSinceNA && Boolean(fields.indusOccupantSinceEditOn)}
                      tooltip={
                        fields.indusOccupantSinceNA
                          ? ''
                          : 'Auto calculating from (6. "Status of Occupancy" == "Vacant" ? "N.A." : "")'
                      }
                      showLockIcon={!fields.indusOccupantSinceNA}
                    >
                      <input
                        id="indus-6-since"
                        type="text"
                        value={fields.indusOccupantSinceNA ? 'N.A.' : fields.indusOccupantSince || ''}
                        disabled={isReadOnly || Boolean(fields.indusOccupantSinceNA)}
                        readOnly={!fields.indusOccupantSinceNA && !fields.indusOccupantSinceEditOn}
                        placeholder="e.g. 2018 or 04/2021"
                        onChange={(e) => updateSection6({ indusOccupantSince: e.target.value })}
                        className={`w-full h-[38px] rounded-md border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                          !fields.indusOccupantSinceNA ? 'pr-9' : ''
                        } ${
                          fields.indusOccupantSinceNA
                            ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                            : !fields.indusOccupantSinceEditOn
                              ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                              : 'bg-white border-[#16A34A] text-[#111827]'
                        } ${section6Errors.indusOccupantSince ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                      />
                    </IndusPrefillFieldWrapper>
                    {fields.indusOccupantSinceNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
                    {section6Errors.indusOccupantSince && (
                      <p className="text-[11px] font-medium text-red-700">{section6Errors.indusOccupantSince}</p>
                    )}
                  </div>
                </div>

                {/* R055: Completion Status of building / property | Rental value */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start pt-2 border-t border-[#84CC16]/40">
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label htmlFor="indus-6-comp" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Completion Status of building / property
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusCompletionStatusNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusCompletionStatusEditOn)}
                            onToggle={(next) => updateSection6({ indusCompletionStatusEditOn: next })}
                            showReset={Number(fields.indusCompletionStatusPct) !== 100}
                            onReset={() =>
                              updateSection6({
                                indusCompletionStatusEditOn: false,
                                indusCompletionStatusPct: 100,
                              })
                            }
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Completion Status"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusCompletionStatusNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusCompletionStatusNA: e.target.checked,
                                indusCompletionStatusEditOn: e.target.checked ? false : fields.indusCompletionStatusEditOn,
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    {fields.indusCompletionStatusNA ? (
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
                          disabled={isReadOnly || !fields.indusCompletionStatusEditOn}
                          value={Number(fields.indusCompletionStatusPct ?? 100)}
                          onChange={(e) =>
                            updateSection6({ indusCompletionStatusPct: clampIndusPct(e.target.value) })
                          }
                          className="flex-1 accent-[#16A34A] disabled:opacity-50"
                        />
                        <div className="flex items-center shrink-0">
                          <input
                            id="indus-6-comp"
                            type="number"
                            min={0}
                            max={100}
                            step={1}
                            readOnly={!fields.indusCompletionStatusEditOn || isReadOnly}
                            disabled={isReadOnly}
                            value={Number(fields.indusCompletionStatusPct ?? 100)}
                            onChange={(e) =>
                              updateSection6({ indusCompletionStatusPct: clampIndusPct(e.target.value) })
                            }
                            className={`w-20 h-[38px] rounded-l-md border px-2 text-sm text-right focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                              !fields.indusCompletionStatusEditOn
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
                    {section6Errors.indusCompletionStatus && (
                      <p className="text-[11px] font-medium text-red-700">{section6Errors.indusCompletionStatus}</p>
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
                      <label htmlFor="indus-6-rent" className="text-xs sm:text-sm font-semibold text-[#111827]">
                        Rental value
                      </label>
                      <div className="flex items-center gap-2">
                        {!fields.indusRentalValueNA && (
                          <IndusEditSwitch
                            checked={Boolean(fields.indusRentalValueEditOn)}
                            onToggle={(next) => updateSection6({ indusRentalValueEditOn: next })}
                            showReset={Boolean(fields.indusRentalValueEditOn)}
                            onReset={() => updateSection6({ indusRentalValueEditOn: false })}
                            disabled={isReadOnly}
                            ariaLabel="Toggle edit for Rental value"
                          />
                        )}
                        <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={Boolean(fields.indusRentalValueNA)}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection6({
                                indusRentalValueNA: e.target.checked,
                                indusRentalValueEditOn: e.target.checked ? false : true,
                                indusRentalValue: e.target.checked ? 'N.A.' : '',
                              })
                            }
                            className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                          />
                          <span>N.A.</span>
                        </label>
                      </div>
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-6-rent"
                      locked={!fields.indusRentalValueNA && (!fields.indusRentalValueEditOn || isReadOnly)}
                      editOn={!fields.indusRentalValueNA && Boolean(fields.indusRentalValueEditOn)}
                      tooltip={
                        fields.indusRentalValueNA
                          ? ''
                          : 'Auto calculating from (6. "Occupied by" != "Tenant" ? "N.A." : "")'
                      }
                      showLockIcon={!fields.indusRentalValueNA}
                    >
                      <div className="flex items-center">
                        <span className="h-[38px] px-2.5 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold text-[#374151]">
                          Rs.
                        </span>
                        <input
                          id="indus-6-rent"
                          type="number"
                          min={0}
                          disabled={isReadOnly || Boolean(fields.indusRentalValueNA)}
                          readOnly={!fields.indusRentalValueNA && !fields.indusRentalValueEditOn}
                          value={fields.indusRentalValueNA ? '' : String(fields.indusRentalValue ?? '').replace(/[^0-9.]/g, '')}
                          placeholder={fields.indusRentalValueNA ? 'N.A.' : '0'}
                          onChange={(e) =>
                            updateSection6({
                              indusRentalValue: e.target.value === '' ? '' : String(Math.max(0, Number(e.target.value) || 0)),
                            })
                          }
                          className={`w-full h-[38px] border px-3 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500/30 ${
                            !fields.indusRentalValueNA ? 'pr-9' : ''
                          } ${
                            fields.indusRentalValueNA
                              ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                              : !fields.indusRentalValueEditOn
                                ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                : 'bg-white border-[#16A34A] text-[#111827]'
                          }`}
                        />
                        <span className="h-[38px] px-2.5 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-medium text-[#374151] shrink-0">
                          /month
                        </span>
                      </div>
                    </IndusPrefillFieldWrapper>
                    {fields.indusRentalValueNA && <p className="text-[11px] text-[#374151]">Marked as N.A.</p>}
                    {section6Warnings.rentalPrompt && (
                      <p className="text-[11px] font-medium text-amber-900 bg-amber-100 border border-amber-400 rounded px-2 py-0.5">
                        ⚠ {section6Warnings.rentalPrompt}
                      </p>
                    )}
                    {!fields.indusRentalValueNA && fields.indusRentalValue && (
                      <p className="text-[11px] text-[#374151]">
                        Export: <strong className="text-[#111827]">{formatIndusCurrencyDisplay(fields.indusRentalValue, false)}</strong>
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
                <label htmlFor="indus-7" className="text-sm font-bold text-[#111827]">
                  <span className="mr-1.5">7.</span>
                  <span className="font-semibold">Specific comments on property :-</span>
                </label>
                <div className="flex items-center gap-3">
                  {!fields.indusSpecificCommentsNA && (
                    <IndusEditSwitch
                      checked={Boolean(fields.indusSpecificCommentsEditOn)}
                      onToggle={(next) => updateSection7({ indusSpecificCommentsEditOn: next })}
                      showReset={
                        Boolean(fields.indusSpecificCommentsEditOn) ||
                        String(fields.indusSpecificComments ?? '') !== deriveIndusSpecificComment(fields)
                      }
                      onReset={() => updateSection7({ indusSpecificCommentsEditOn: false })}
                      disabled={isReadOnly}
                      ariaLabel="Toggle edit for Specific comments on property"
                    />
                  )}
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(fields.indusSpecificCommentsNA)}
                      disabled={isReadOnly}
                      onChange={(e) =>
                        updateSection7({
                          indusSpecificCommentsNA: e.target.checked,
                          indusSpecificCommentsEditOn: e.target.checked
                            ? false
                            : fields.indusSpecificCommentsEditOn,
                        })
                      }
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>N.A.</span>
                  </label>
                </div>
              </div>

              <IndusPrefillFieldWrapper
                id="indus-7"
                locked={!fields.indusSpecificCommentsNA && (!fields.indusSpecificCommentsEditOn || isReadOnly)}
                editOn={!fields.indusSpecificCommentsNA && Boolean(fields.indusSpecificCommentsEditOn)}
                tooltip={
                  fields.indusSpecificCommentsNA
                    ? ''
                    : 'Auto calculating from "Subject property is a " + floorConfig(5.M) + " " + lowercase(5.L) + " building."'
                }
                showLockIcon={!fields.indusSpecificCommentsNA}
              >
                <IndusAutoTextarea
                  id="indus-7"
                  ariaLabel="Specific comments on property"
                  minRows={2}
                  value={fields.indusSpecificCommentsNA ? 'N.A.' : fields.indusSpecificComments || ''}
                  disabled={isReadOnly || Boolean(fields.indusSpecificCommentsNA)}
                  readOnly={!fields.indusSpecificCommentsNA && !fields.indusSpecificCommentsEditOn}
                  placeholder="Auto-drafted from Section 5.M & 5.L (flip Edit ON to customize)"
                  onChange={(val) => updateSection7({ indusSpecificComments: val })}
                  className={`text-justify ${!fields.indusSpecificCommentsNA ? 'pr-9' : ''} ${
                    fields.indusSpecificCommentsNA
                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280] cursor-not-allowed'
                      : !fields.indusSpecificCommentsEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#16A34A] text-[#111827]'
                  } ${section7Errors.indusSpecificComments ? 'border-red-500 ring-1 ring-red-400' : ''}`.trim()}
                />
              </IndusPrefillFieldWrapper>

              {fields.indusSpecificCommentsNA && (
                <p className="text-[11px] font-medium text-[#374151]">Marked as N.A.</p>
              )}
              {section7Errors.indusSpecificComments && (
                <p className="text-[11px] font-medium text-red-700">
                  {section7Errors.indusSpecificComments}
                </p>
              )}
              {!fields.indusSpecificCommentsNA &&
                !fields.indusCompletionStatusNA &&
                Number(fields.indusCompletionStatusPct ?? 100) < 100 && (
                  <p className="text-[11px] font-medium text-amber-900 bg-white/70 border border-[#F59E0B]/60 rounded px-2.5 py-1">
                    💡 Section 6 completion is {fields.indusCompletionStatusPct}% — consider noting the unfinished stage here (flip Edit ON).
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
                      name="indus-val-mode"
                      checked={fields.indusValuationMode === 'land_building'}
                      disabled={isReadOnly}
                      onChange={() =>
                        updateSection8({
                          indusValuationMode: 'land_building',
                          indus8aNA: false,
                          indus8bNA: true,
                        })
                      }
                      className="w-4 h-4 text-[#059669]"
                    />
                    <span>8a. Area details &amp; deviations ( Row house / Bungalow / Kothi )</span>
                  </label>
                  <label className="inline-flex items-center gap-2 font-semibold cursor-pointer">
                    <input
                      type="radio"
                      name="indus-val-mode"
                      checked={fields.indusValuationMode === 'flat'}
                      disabled={isReadOnly}
                      onChange={() =>
                        updateSection8({
                          indusValuationMode: 'flat',
                          indus8aNA: true,
                          indus8bNA: false,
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
                      checked={Boolean(fields.indus8aNA)}
                      disabled={isReadOnly}
                      onChange={(e) => updateSection8({ indus8aNA: e.target.checked })}
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>Mark entire 8a as N.A.</span>
                  </label>
                </div>

                {fields.indus8aNA ? (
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
                                    value={fields.indusValuationLandAreaApp || ''}
                                    onChange={(e) => updateSection8({ indusValuationLandAreaApp: e.target.value })}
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
                                      checked={Boolean(fields.indusLandActualSameAsApproved)}
                                      disabled={isReadOnly}
                                      onChange={(e) =>
                                        updateSection8({
                                          indusLandActualSameAsApproved: e.target.checked,
                                          indusValuationLandAreaActEditOn: false,
                                        })
                                      }
                                      className="w-3 h-3"
                                    />
                                    <span>Actual = Approved</span>
                                  </label>
                                  {Boolean(fields.indusLandActualSameAsApproved) && (
                                    <IndusEditSwitch
                                      checked={Boolean(fields.indusValuationLandAreaActEditOn)}
                                      onToggle={(n) => updateSection8({ indusValuationLandAreaActEditOn: n })}
                                      showReset={Boolean(fields.indusValuationLandAreaActEditOn)}
                                      onReset={() => updateSection8({ indusValuationLandAreaActEditOn: false })}
                                      disabled={isReadOnly}
                                    />
                                  )}
                                </div>
                                <IndusPrefillFieldWrapper
                                  id="indus-8a-land-act"
                                  locked={Boolean(fields.indusLandActualSameAsApproved) && (!fields.indusValuationLandAreaActEditOn || isReadOnly)}
                                  editOn={Boolean(fields.indusLandActualSameAsApproved) && Boolean(fields.indusValuationLandAreaActEditOn)}
                                  tooltip={fields.indusLandActualSameAsApproved ? 'Prefill from section 8a, "Land area - Approved Area (As per Bylaws/Plan)"' : ''}
                                  showLockIcon={Boolean(fields.indusLandActualSameAsApproved)}
                                >
                                  <div className="flex items-center">
                                    <input
                                      id="indus-8a-land-act"
                                      type="number"
                                      min={0}
                                      step="0.01"
                                      disabled={isReadOnly}
                                      readOnly={Boolean(fields.indusLandActualSameAsApproved) && !fields.indusValuationLandAreaActEditOn}
                                      value={fields.indusValuationLandAreaAct || ''}
                                      onChange={(e) => updateSection8({ indusValuationLandAreaAct: e.target.value })}
                                      className={`w-full h-[34px] rounded-l-md border px-2 text-sm ${
                                        fields.indusLandActualSameAsApproved && !fields.indusValuationLandAreaActEditOn
                                          ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                          : fields.indusLandActualSameAsApproved && fields.indusValuationLandAreaActEditOn
                                            ? 'bg-white border-[#16A34A] text-[#111827]'
                                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                                      }`}
                                    />
                                    <span className="h-[34px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">sqft</span>
                                  </div>
                                </IndusPrefillFieldWrapper>
                              </td>
                            </tr>

                            {/* Floor Rows (synced from 5.M) */}
                            {(fields.indusBldgValueRows || []).map((row: any, idx: number) => {
                              const updateRow = (patch: Record<string, any>) => {
                                const copy = [...(fields.indusBldgValueRows || [])];
                                copy[idx] = { ...copy[idx], ...patch };
                                updateSection8({ indusBldgValueRows: copy });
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
                                            <IndusEditSwitch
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
                                        <IndusPrefillFieldWrapper
                                          id={`indus-8a-c14-${idx}-${side}`}
                                          locked={locked}
                                          editOn={!isNA && !row.included && Boolean(row[editKey])}
                                          tooltip={isNA ? '' : inactiveTip}
                                          showLockIcon={!isNA && !row.included}
                                        >
                                          <div className="flex items-center">
                                            <input
                                              id={`indus-8a-c14-${idx}-${side}`}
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
                                        </IndusPrefillFieldWrapper>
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
                                const key = side === 'App' ? 'indusTotalAppBUA' : 'indusTotalActBUA';
                                const editKey = `${key}EditOn`;
                                const tip =
                                  side === 'App'
                                    ? 'Auto calculating from SUM(8a Approved: Basement Floor + Ground Floor + First Floor + Second Floor)'
                                    : 'Auto calculating from SUM(8a Actual: Basement Floor + Ground Floor + First Floor + Second Floor)';
                                return (
                                  <td key={side} className={`p-2 space-y-1 ${side === 'App' ? 'border-r border-[#E11D48]/30' : ''}`}>
                                    <div className="flex justify-end">
                                      <IndusEditSwitch
                                        checked={Boolean(fields[editKey])}
                                        onToggle={(n) => updateSection8({ [editKey]: n })}
                                        showReset={Boolean(fields[editKey])}
                                        onReset={() => updateSection8({ [editKey]: false })}
                                        disabled={isReadOnly}
                                      />
                                    </div>
                                    <IndusPrefillFieldWrapper
                                      id={`indus-8a-tot-${side}`}
                                      locked={!fields[editKey] || isReadOnly}
                                      editOn={Boolean(fields[editKey])}
                                      tooltip={tip}
                                      showLockIcon={true}
                                    >
                                      <div className="flex items-center">
                                        <input
                                          id={`indus-8a-tot-${side}`}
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
                                    </IndusPrefillFieldWrapper>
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
                                value={fields.indusPrevailingLandLow || ''}
                                onChange={(e) => updateSection8({ indusPrevailingLandLow: e.target.value })}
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
                                value={fields.indusPrevailingLandHigh || ''}
                                onChange={(e) => updateSection8({ indusPrevailingLandHigh: e.target.value })}
                                placeholder="High"
                                className={`w-full h-[36px] border bg-white px-2 text-sm ${
                                  section8Errors.indusPrevailingLandHigh ? 'border-red-500' : 'border-[#D1D5DB]'
                                }`}
                              />
                              <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-[11px] font-semibold">
                                /- {fields.indusLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sqft'}
                              </span>
                            </div>
                          </div>
                        </div>
                        {section8Errors.indusPrevailingLandHigh && (
                          <p className="text-[11px] font-medium text-red-700">{section8Errors.indusPrevailingLandHigh}</p>
                        )}

                        {/* R067 Adopted Rate + Unit Helper */}
                        <div className="grid grid-cols-1 md:grid-cols-[minmax(0,40%)_minmax(0,60%)] gap-3 items-start">
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                            <label htmlFor="indus-8a-rate" className="text-xs sm:text-sm font-semibold">
                              Land Rate adopted in Rs. (In Per Sqyds)
                            </label>
                            <IndusEditSwitch
                              checked={Boolean(fields.indusLandRateAdoptedEditOn)}
                              onToggle={(n) => updateSection8({ indusLandRateAdoptedEditOn: n })}
                              showReset={Boolean(fields.indusLandRateAdoptedEditOn)}
                              onReset={() => updateSection8({ indusLandRateAdoptedEditOn: false })}
                              disabled={isReadOnly}
                            />
                          </div>
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex-1 min-w-[160px]">
                                <IndusPrefillFieldWrapper
                                  id="indus-8a-rate"
                                  locked={!fields.indusLandRateAdoptedEditOn || isReadOnly}
                                  editOn={Boolean(fields.indusLandRateAdoptedEditOn)}
                                  tooltip='Prefill from section 8a, "Prevailing Market Range/ Rate of Land in the locality (High)"'
                                  showLockIcon={true}
                                >
                                  <div className="flex items-center">
                                    <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                                    <input
                                      id="indus-8a-rate"
                                      type="number"
                                      min={0}
                                      disabled={isReadOnly}
                                      readOnly={!fields.indusLandRateAdoptedEditOn}
                                      value={fields.indusLandRateAdopted || ''}
                                      onChange={(e) => updateSection8({ indusLandRateAdopted: e.target.value })}
                                      className={`w-full h-[36px] rounded-r-md border px-2 pr-8 text-sm ${
                                        !fields.indusLandRateAdoptedEditOn
                                          ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                          : 'bg-white border-[#16A34A] text-[#111827]'
                                      }`}
                                    />
                                  </div>
                                </IndusPrefillFieldWrapper>
                              </div>
                              <select
                                value={fields.indusLandRateUnit === 'Per Sq.yd' ? 'Per Sq.yd' : 'Per Sq.ft'}
                                disabled={isReadOnly}
                                onChange={(e) => {
                                  const nextUnit = e.target.value as 'Per Sq.ft' | 'Per Sq.yd';
                                  const areaMin = Math.min(toNum0(fields.indusValuationLandAreaApp), toNum0(fields.indusValuationLandAreaAct));
                                  const rateN = toNum0(fields.indusLandRateAdopted);
                                  const recalc = nextUnit === 'Per Sq.yd' ? Math.round((areaMin / 9) * rateN) : Math.round(areaMin * rateN);
                                  updateSection8({ indusLandRateUnit: nextUnit });
                                  setMessage({
                                    text: `Unit switched to ${nextUnit} — Total Land Value recalculated to ${fmtIndusRs(recalc)}`,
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
                            <IndusEditSwitch
                              checked={Boolean(fields.indusTotalLandValueEditOn)}
                              onToggle={(n) => updateSection8({ indusTotalLandValueEditOn: n })}
                              showReset={Boolean(fields.indusTotalLandValueEditOn)}
                              onReset={() => updateSection8({ indusTotalLandValueEditOn: false })}
                              disabled={isReadOnly}
                            />
                          </div>
                          <IndusPrefillFieldWrapper
                            id="indus-8a-land-tot"
                            locked={!fields.indusTotalLandValueEditOn || isReadOnly}
                            editOn={Boolean(fields.indusTotalLandValueEditOn)}
                            tooltip={
                              fields.indusLandRateUnit === 'Per Sq.yd'
                                ? 'Auto calculating from (min(8a "Land area" Approved, 8a "Land area" Actual) / 9) * 8a "Land Rate adopted in Rs. (In Per Sqyds)"'
                                : 'Auto calculating from min(8a "Land area" Approved, 8a "Land area" Actual) * 8a "Land Rate adopted in Rs. (In Per Sqyds)"'
                            }
                            showLockIcon={true}
                          >
                            <div className="flex items-center">
                              <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                              <input
                                id="indus-8a-land-tot"
                                type="number"
                                min={0}
                                disabled={isReadOnly}
                                readOnly={!fields.indusTotalLandValueEditOn}
                                value={fields.indusTotalLandValueNum ?? 0}
                                onChange={(e) => updateSection8({ indusTotalLandValueNum: toNum0(e.target.value) })}
                                className={`w-full h-[36px] border px-2 pr-8 text-sm font-bold ${
                                  !fields.indusTotalLandValueEditOn
                                    ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                    : 'bg-white border-[#16A34A] text-[#111827]'
                                }`}
                              />
                              <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                            </div>
                          </IndusPrefillFieldWrapper>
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
                            checked={fields.indusUseLeastArea !== false}
                            disabled={isReadOnly}
                            onChange={(e) => updateSection8({ indusUseLeastArea: e.target.checked })}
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
                            {(fields.indusBldgValueRows || []).map((row: any, idx: number) => {
                              const updateRow = (patch: Record<string, any>) => {
                                const copy = [...(fields.indusBldgValueRows || [])];
                                copy[idx] = { ...copy[idx], ...patch };
                                updateSection8({ indusBldgValueRows: copy });
                              };
                              const areaNA = Boolean(row.areaNA);
                              const useLeast = fields.indusUseLeastArea !== false;
                              const areaTip = useLeast
                                ? `Auto calculating from min(8a "${row.desc}" Approved, 8a "${row.desc}" Actual)`
                                : `Prefill from section 8a, "${row.desc} - Approved Area (As per Bylaws/Plan)"`;
                              return (
                                <tr key={`bldg-${row.desc}-${idx}`}>
                                  <td className="p-2 border-r border-[#0284C7]/30 font-semibold">{row.desc}</td>
                                  <td className="p-2 border-r border-[#0284C7]/30 space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      {!areaNA && (
                                        <IndusEditSwitch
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
                                    <IndusPrefillFieldWrapper
                                      id={`indus-8a-barea-${idx}`}
                                      locked={!areaNA && (!row.areaEditOn || isReadOnly)}
                                      editOn={!areaNA && Boolean(row.areaEditOn)}
                                      tooltip={areaNA ? '' : areaTip}
                                      showLockIcon={!areaNA}
                                    >
                                      <input
                                        id={`indus-8a-barea-${idx}`}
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
                                    </IndusPrefillFieldWrapper>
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
                                        <IndusEditSwitch
                                          checked={Boolean(row.totalEditOn)}
                                          onToggle={(n) => updateRow({ totalEditOn: n })}
                                          showReset={Boolean(row.totalEditOn)}
                                          onReset={() => updateRow({ totalEditOn: false })}
                                          disabled={isReadOnly}
                                        />
                                      </div>
                                    )}
                                    <IndusPrefillFieldWrapper
                                      id={`indus-8a-btot-${idx}`}
                                      locked={!areaNA && (!row.totalEditOn || isReadOnly)}
                                      editOn={!areaNA && Boolean(row.totalEditOn)}
                                      tooltip={areaNA ? '' : `Auto calculating from 8a Building "${row.desc} Area" * 8a Building "${row.desc} Rate (Per sqft)"`}
                                      showLockIcon={!areaNA}
                                    >
                                      <input
                                        id={`indus-8a-btot-${idx}`}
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
                                    </IndusPrefillFieldWrapper>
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
                          <IndusEditSwitch
                            checked={Boolean(fields.indusTotalConstructionValEditOn)}
                            onToggle={(n) => updateSection8({ indusTotalConstructionValEditOn: n })}
                            showReset={Boolean(fields.indusTotalConstructionValEditOn)}
                            onReset={() => updateSection8({ indusTotalConstructionValEditOn: false })}
                            disabled={isReadOnly}
                          />
                        </div>
                        <IndusPrefillFieldWrapper
                          id="indus-8a-const-tot"
                          locked={!fields.indusTotalConstructionValEditOn || isReadOnly}
                          editOn={Boolean(fields.indusTotalConstructionValEditOn)}
                          tooltip="Auto calculating from SUM(8a Building value: Basement Floor Total + Ground Floor Total + First/Second Floor Total)"
                          showLockIcon={true}
                        >
                          <div className="flex items-center">
                            <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                            <input
                              id="indus-8a-const-tot"
                              type="number"
                              min={0}
                              disabled={isReadOnly}
                              readOnly={!fields.indusTotalConstructionValEditOn}
                              value={fields.indusTotalConstructionValNum ?? 0}
                              onChange={(e) => updateSection8({ indusTotalConstructionValNum: toNum0(e.target.value) })}
                              className={`w-full h-[36px] border px-2 pr-8 text-sm font-semibold ${
                                !fields.indusTotalConstructionValEditOn ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]' : 'bg-white border-[#16A34A] text-[#111827]'
                              }`}
                            />
                            <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                          </div>
                        </IndusPrefillFieldWrapper>
                      </div>

                      {/* R074 Depreciation considered */}
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 items-start">
                        <div className="space-y-1">
                          <span className="text-xs sm:text-sm font-semibold block">Depreciation considered (on building value)</span>
                          <div className="flex flex-wrap items-center gap-3">
                            <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(fields.indusDepSuggestFromAge)}
                                disabled={isReadOnly || Boolean(fields.indusDepreciationNA)}
                                onChange={(e) => updateSection8({ indusDepSuggestFromAge: e.target.checked, indusDepreciationPctEditOn: false })}
                                className="w-3.5 h-3.5"
                              />
                              <span>Suggest % from 5.Q Age</span>
                            </label>
                            <label className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#374151] cursor-pointer">
                              <input
                                type="checkbox"
                                checked={Boolean(fields.indusDepreciationNA)}
                                disabled={isReadOnly}
                                onChange={(e) => updateSection8({ indusDepreciationNA: e.target.checked, indusDepreciationPctEditOn: false, indusDepreciatedConstValEditOn: false })}
                                className="w-3.5 h-3.5"
                              />
                              <span>N.A.</span>
                            </label>
                          </div>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            {!fields.indusDepreciationNA && fields.indusDepSuggestFromAge && (
                              <div className="flex justify-end">
                                <IndusEditSwitch
                                  checked={Boolean(fields.indusDepreciationPctEditOn)}
                                  onToggle={(n) => updateSection8({ indusDepreciationPctEditOn: n })}
                                  showReset={Boolean(fields.indusDepreciationPctEditOn)}
                                  onReset={() => updateSection8({ indusDepreciationPctEditOn: false })}
                                  disabled={isReadOnly}
                                />
                              </div>
                            )}
                            <IndusPrefillFieldWrapper
                              id="indus-8a-dep-pct"
                              locked={!fields.indusDepreciationNA && Boolean(fields.indusDepSuggestFromAge) && !fields.indusDepreciationPctEditOn}
                              editOn={!fields.indusDepreciationNA && Boolean(fields.indusDepSuggestFromAge) && Boolean(fields.indusDepreciationPctEditOn)}
                              tooltip={!fields.indusDepreciationNA && fields.indusDepSuggestFromAge ? `Auto calculating from round((5.Q "Age of Property" / ${getStructureBaseLife(fields.indusTypeOfStructure || '')}) * 100, 2)` : ''}
                              showLockIcon={!fields.indusDepreciationNA && Boolean(fields.indusDepSuggestFromAge)}
                            >
                              <div className="flex items-center">
                                <input
                                  id="indus-8a-dep-pct"
                                  type="number"
                                  min={0}
                                  max={100}
                                  step="0.01"
                                  disabled={isReadOnly || Boolean(fields.indusDepreciationNA)}
                                  readOnly={!fields.indusDepreciationNA && Boolean(fields.indusDepSuggestFromAge) && !fields.indusDepreciationPctEditOn}
                                  value={fields.indusDepreciationNA ? '' : fields.indusDepreciationPct}
                                  placeholder={fields.indusDepreciationNA ? 'N.A.' : '0'}
                                  onChange={(e) => updateSection8({ indusDepreciationPct: e.target.value })}
                                  className={`w-full h-[36px] rounded-l-md border px-2 text-sm ${
                                    fields.indusDepreciationNA ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]' : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  }`}
                                />
                                <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">%</span>
                              </div>
                            </IndusPrefillFieldWrapper>
                            {!fields.indusDepreciationNA && (
                              <input
                                type="text"
                                disabled={isReadOnly}
                                value={fields.indusDepreciationBasisNote || ''}
                                onChange={(e) => updateSection8({ indusDepreciationBasisNote: e.target.value })}
                                placeholder="Basis note e.g. (average cost)"
                                className="w-full h-[30px] rounded border border-[#D1D5DB] bg-white px-2 text-xs text-[#111827]"
                              />
                            )}
                          </div>
                          <div className="space-y-1">
                            {!fields.indusDepreciationNA && (
                              <div className="flex justify-end">
                                <IndusEditSwitch
                                  checked={Boolean(fields.indusDepreciatedConstValEditOn)}
                                  onToggle={(n) => updateSection8({ indusDepreciatedConstValEditOn: n })}
                                  showReset={Boolean(fields.indusDepreciatedConstValEditOn)}
                                  onReset={() => updateSection8({ indusDepreciatedConstValEditOn: false })}
                                  disabled={isReadOnly}
                                />
                              </div>
                            )}
                            <IndusPrefillFieldWrapper
                              id="indus-8a-after-dep"
                              locked={!fields.indusDepreciationNA && !fields.indusDepreciatedConstValEditOn}
                              editOn={!fields.indusDepreciationNA && Boolean(fields.indusDepreciatedConstValEditOn)}
                              tooltip={!fields.indusDepreciationNA ? 'Auto calculating from 8a "Total Construction:" * (1 - (8a "Depreciation %" / 100))' : ''}
                              showLockIcon={!fields.indusDepreciationNA}
                            >
                              <div className="flex items-center">
                                <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                                <input
                                  id="indus-8a-after-dep"
                                  type="number"
                                  min={0}
                                  disabled={isReadOnly || Boolean(fields.indusDepreciationNA)}
                                  readOnly={!fields.indusDepreciationNA && !fields.indusDepreciatedConstValEditOn}
                                  value={fields.indusDepreciationNA ? '' : fields.indusDepreciatedConstValNum ?? 0}
                                  placeholder={fields.indusDepreciationNA ? 'N.A.' : '0'}
                                  onChange={(e) => updateSection8({ indusDepreciatedConstValNum: toNum0(e.target.value) })}
                                  className={`w-full h-[36px] border px-2 pr-8 text-sm ${
                                    fields.indusDepreciationNA ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]' : !fields.indusDepreciatedConstValEditOn ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]' : 'bg-white border-[#16A34A] text-[#111827]'
                                  }`}
                                />
                                <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                              </div>
                            </IndusPrefillFieldWrapper>
                            {!fields.indusDepreciationNA && (
                              <span className="inline-block text-[10px] font-medium text-[#374151]">
                                - {fmtIndusRs(fields.indusDepreciationDeductedNum || 0)} deducted
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      {/* R075 Total value of construction (after depreciated) */}
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 items-center">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs sm:text-sm font-bold">Total value of construction (after depreciated)</span>
                          <IndusEditSwitch
                            checked={Boolean(fields.indusFinalConstValEditOn)}
                            onToggle={(n) => updateSection8({ indusFinalConstValEditOn: n })}
                            showReset={Boolean(fields.indusFinalConstValEditOn)}
                            onReset={() => updateSection8({ indusFinalConstValEditOn: false })}
                            disabled={isReadOnly}
                          />
                        </div>
                        <IndusPrefillFieldWrapper
                          id="indus-8a-final-const"
                          locked={!fields.indusFinalConstValEditOn || isReadOnly}
                          editOn={Boolean(fields.indusFinalConstValEditOn)}
                          tooltip={
                            fields.indusDepreciationNA
                              ? 'Auto calculating from (R074 == "N.A." ? R073 "Total Construction:" : R074 "Value After Depreciation")'
                              : 'Prefill from section 8a, "Depreciation considered (on building value) - Value After Depreciation"'
                          }
                          showLockIcon={true}
                        >
                          <div className="flex items-center">
                            <span className="h-[36px] px-2 inline-flex items-center rounded-l-md border border-r-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">Rs.</span>
                            <input
                              id="indus-8a-final-const"
                              type="number"
                              min={0}
                              disabled={isReadOnly}
                              readOnly={!fields.indusFinalConstValEditOn}
                              value={fields.indusFinalConstValNum ?? 0}
                              onChange={(e) => updateSection8({ indusFinalConstValNum: toNum0(e.target.value) })}
                              className={`w-full h-[36px] border px-2 pr-8 text-sm font-bold ${
                                !fields.indusFinalConstValEditOn ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]' : 'bg-white border-[#16A34A] text-[#111827]'
                              }`}
                            />
                            <span className="h-[36px] px-2 inline-flex items-center rounded-r-md border border-l-0 border-[#D1D5DB] bg-gray-100 text-xs font-semibold">/-</span>
                          </div>
                        </IndusPrefillFieldWrapper>
                      </div>

                      {/* R076 Fair market value (Land & Building) */}
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,45%)_minmax(0,55%)] gap-2 items-center pt-2 border-t border-[#059669]/40">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-extrabold">Fair market value of the property (Land &amp; Building):</span>
                          <IndusEditSwitch
                            checked={Boolean(fields.indusTotalFMV8aEditOn)}
                            onToggle={(n) => updateSection8({ indusTotalFMV8aEditOn: n })}
                            showReset={Boolean(fields.indusTotalFMV8aEditOn)}
                            onReset={() => updateSection8({ indusTotalFMV8aEditOn: false })}
                            disabled={isReadOnly}
                          />
                        </div>
                        <div className="space-y-1">
                          <IndusPrefillFieldWrapper
                            id="indus-8a-fmv"
                            locked={!fields.indusTotalFMV8aEditOn || isReadOnly}
                            editOn={Boolean(fields.indusTotalFMV8aEditOn)}
                            tooltip='Auto calculating from 8a "Total Land value:" + 8a "Total value of construction (after depreciated)"'
                            showLockIcon={true}
                          >
                            <div className="flex items-center">
                              <span className="h-[40px] px-2.5 inline-flex items-center rounded-l-md border border-r-0 border-[#059669] bg-white text-xs font-bold">Rs.</span>
                              <input
                                id="indus-8a-fmv"
                                type="number"
                                min={0}
                                disabled={isReadOnly}
                                readOnly={!fields.indusTotalFMV8aEditOn}
                                value={fields.indusTotalFMV8aNum ?? 0}
                                onChange={(e) => updateSection8({ indusTotalFMV8aNum: toNum0(e.target.value) })}
                                className={`w-full h-[40px] border px-3 pr-9 text-base font-extrabold ${
                                  !fields.indusTotalFMV8aEditOn ? 'bg-[#F9FAFB] border-[#059669] text-[#065F46]' : 'bg-white border-[#16A34A] text-[#111827]'
                                }`}
                              />
                              <span className="h-[40px] px-2.5 inline-flex items-center rounded-r-md border border-l-0 border-[#059669] bg-white text-xs font-bold">/-</span>
                            </div>
                          </IndusPrefillFieldWrapper>
                          <p className="text-[11px] font-semibold italic text-[#065F46]">
                            {rupeesInWords(fields.indusTotalFMV8aNum || 0)}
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
                      checked={Boolean(fields.indus8bNA)}
                      disabled={isReadOnly}
                      onChange={(e) => updateSection8({ indus8bNA: e.target.checked })}
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>Mark entire 8b as N.A.</span>
                  </label>
                </div>

                {fields.indus8bNA ? (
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
                                { label: 'Land Area/UDS (wherever possible)', app: 'indusFlatApp_UDS', act: 'indusFlatAct_UDS', unit: 'sqft', allowNA: true },
                                { label: 'Built up area (mandatory as per actual measurement)', app: 'indusFlatApp_BUA', act: 'indusFlatAct_BUA', unit: 'sqft', allowNA: true, actRequired: true },
                                { label: 'Terrace Area', app: 'indusFlatApp_Terrace', act: 'indusFlatAct_Terrace', unit: 'sqft', allowNA: true },
                                { label: 'Super Built up/Saleable area', app: 'indusFlatApp_SBUA', act: 'indusFlatAct_SBUA', unit: 'sqft', allowNA: true },
                                { label: 'Prevailing Market rate', app: 'indusFlatRateApp', act: 'indusFlatRateAct', unit: 'Rs./sqft', allowNA: true },
                                { label: 'Amenities cost', app: 'indusFlatAmenitiesApp', act: 'indusFlatAmenitiesAct', unit: 'Rs.', allowNA: true },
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
                                        } ${hideNA && section8Errors.indusFlatAct_BUA ? 'border-red-500 ring-1 ring-red-400' : ''}`}
                                      />
                                      {hideNA && section8Errors.indusFlatAct_BUA && (
                                        <p className="text-[10px] font-medium text-red-700">{section8Errors.indusFlatAct_BUA}</p>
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
                                const key = `indusFlatVal${side}`;
                                const editKey = `${key}EditOn`;
                                return (
                                  <td key={side} className={`p-2 space-y-1 ${side === 'App' ? 'border-r border-[#C026D3]/30' : ''}`}>
                                    <div className="flex justify-end">
                                      <IndusEditSwitch
                                        checked={Boolean(fields[editKey])}
                                        onToggle={(n) => updateSection8({ [editKey]: n })}
                                        showReset={Boolean(fields[editKey])}
                                        onReset={() => updateSection8({ [editKey]: false })}
                                        disabled={isReadOnly}
                                      />
                                    </div>
                                    <IndusPrefillFieldWrapper
                                      id={`indus-8b-val-${side}`}
                                      locked={!fields[editKey]}
                                      editOn={Boolean(fields[editKey])}
                                      tooltip={`Auto calculating from (8b "Super Built up/Saleable area" ${side === 'App' ? 'Approved' : 'Actual'} || 8b "Built up area" ${side === 'App' ? 'Approved' : 'Actual'}) * 8b "Prevailing Market rate" ${side === 'App' ? 'Approved' : 'Actual'}`}
                                      showLockIcon={true}
                                    >
                                      <input
                                        id={`indus-8b-val-${side}`}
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
                                    </IndusPrefillFieldWrapper>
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
                                  value={fields.indusFlatTerraceRate || ''}
                                  onChange={(e) => updateSection8({ indusFlatTerraceRate: e.target.value })}
                                  placeholder="Adopted Terrace Rate (Rs./sqft)"
                                  className="w-full h-[30px] rounded border border-[#D1D5DB] bg-white px-2 text-xs"
                                />
                              </td>
                              <td className="p-2 border-r border-[#C026D3]/30">
                                <input type="text" readOnly value={fields.indusFlatApp_TerraceNA ? 'N.A.' : fields.indusFlatTerrValApp || '0'} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-sm" />
                              </td>
                              <td className="p-2">
                                <input type="text" readOnly value={fields.indusFlatAct_TerraceNA ? 'N.A.' : fields.indusFlatTerrValAct || '0'} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-sm" />
                              </td>
                            </tr>

                            {/* R087 Depreciation */}
                            <tr>
                              <td className="p-2 border-r border-[#C026D3]/30 font-semibold">
                                Depreciation considered (on building value)
                                <label className="ml-2 inline-flex items-center gap-1 text-[10px] font-semibold text-[#374151] cursor-pointer">
                                  <input type="checkbox" checked={Boolean(fields.indusFlatDepNA)} disabled={isReadOnly} onChange={(e) => updateSection8({ indusFlatDepNA: e.target.checked })} className="w-3 h-3" />
                                  <span>N.A.</span>
                                </label>
                              </td>
                              <td className="p-2 border-r border-[#C026D3]/30">
                                <input type="number" min={0} max={100} disabled={isReadOnly || Boolean(fields.indusFlatDepNA)} value={fields.indusFlatDepNA ? '' : fields.indusFlatDepPct} placeholder="% (0–100)" onChange={(e) => updateSection8({ indusFlatDepPct: e.target.value })} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-white px-2 text-sm" />
                              </td>
                              <td className="p-2">
                                <input type="text" readOnly value={fields.indusFlatDepNA ? 'N.A.' : fields.indusFlatDepAmt || '0'} className="w-full h-[34px] rounded border border-[#D1D5DB] bg-[#F9FAFB] px-2 text-sm" />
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
                          <span className="text-base font-bold text-[#111827]">{fields.indusFlatFMV}</span>
                        </div>
                        <div className="rounded bg-white/80 border border-[#EA580C]/40 p-3">
                          <span className="text-xs font-semibold text-[#374151] block">Fair market value of the Terrace Rs.</span>
                          <span className="text-base font-bold text-[#111827]">{fields.indusTerraceFMV}</span>
                        </div>
                      </div>
                      <div className="rounded bg-white/90 border border-[#EA580C] p-3 flex flex-wrap justify-between items-center gap-2">
                        <span className="text-sm font-extrabold">Fair market value of the property Rs.</span>
                        <div className="text-right">
                          <div className="text-lg font-extrabold text-[#9A3412]">{fields.indusPropertyFMVFlat}</div>
                          <div className="text-[11px] font-medium italic text-[#7C2D12]">{rupeesInWords(fields.indusPropertyFMVFlatNum || 0)}</div>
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
                  <label htmlFor="indus-8c-remarks" className="text-sm font-bold text-[#111827]">
                    c. Remarks
                  </label>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#374151] cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={Boolean(fields.indusValuationRemarksNA)}
                      disabled={isReadOnly}
                      onChange={(e) =>
                        updateSection8({
                          indusValuationRemarksNA: e.target.checked,
                          indusValuationRemarks: e.target.checked ? 'NA' : '',
                        })
                      }
                      className="w-3.5 h-3.5 rounded border-[#D1D5DB] text-blue-600 focus:ring-blue-500"
                    />
                    <span>N.A.</span>
                  </label>
                </div>
                <IndusAutoTextarea
                  id="indus-8c-remarks"
                  ariaLabel="Valuation Remarks"
                  minRows={2}
                  value={fields.indusValuationRemarksNA ? 'NA' : fields.indusValuationRemarks || ''}
                  disabled={isReadOnly || Boolean(fields.indusValuationRemarksNA)}
                  placeholder="Enter valuation remarks (e.g. extra ACC roofing details)"
                  onChange={(val) => updateSection8({ indusValuationRemarks: val })}
                  className={
                    fields.indusValuationRemarksNA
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
                  {fields.indusValuationMode === 'flat' && (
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
                      {(fields.indusDeviationRows || []).map((d: any, idx: number) => {
                        const updateDevRow = (patch: Record<string, any>) => {
                          const copy = [...(fields.indusDeviationRows || [])];
                          copy[idx] = { ...copy[idx], ...patch };
                          updateSection9({ indusDeviationRows: copy });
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
                              {!rowNA && isSyncedApp && fields.indusValuationMode !== 'flat' && (
                                <div className="flex justify-end">
                                  <IndusEditSwitch
                                    checked={Boolean(d.appEditOn)}
                                    onToggle={(n) => updateDevRow({ appEditOn: n })}
                                    showReset={Boolean(d.appEditOn)}
                                    onReset={() => updateDevRow({ appEditOn: false })}
                                    disabled={isReadOnly}
                                  />
                                </div>
                              )}
                              <IndusPrefillFieldWrapper
                                id={`indus-9-app-${idx}`}
                                locked={!rowNA && isSyncedApp && fields.indusValuationMode !== 'flat' && !d.appEditOn}
                                editOn={!rowNA && isSyncedApp && Boolean(d.appEditOn)}
                                tooltip={isSyncedApp ? `Prefill from section 8a, "${d.detail} - Approved Area"` : ''}
                                showLockIcon={!rowNA && isSyncedApp && fields.indusValuationMode !== 'flat'}
                              >
                                <input
                                  id={`indus-9-app-${idx}`}
                                  type="text"
                                  disabled={isReadOnly || rowNA}
                                  readOnly={!rowNA && isSyncedApp && fields.indusValuationMode !== 'flat' && !d.appEditOn}
                                  value={rowNA ? 'N.A.' : d.app}
                                  onChange={(e) => updateDevRow({ app: e.target.value })}
                                  className={`w-full h-[32px] rounded border px-2 text-xs text-center ${
                                    rowNA
                                      ? 'bg-[#F3F4F6] border-[#D1D5DB] text-[#6B7280]'
                                      : isSyncedApp && fields.indusValuationMode !== 'flat' && !d.appEditOn
                                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                        : 'bg-white border-[#D1D5DB] text-[#111827]'
                                  }`}
                                />
                              </IndusPrefillFieldWrapper>
                            </td>

                            {/* As per Site */}
                            <td className="p-2 border-r border-[#4D9B6A]/40 space-y-1">
                              {!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusValuationMode !== 'flat') && (
                                <div className="flex justify-end">
                                  <IndusEditSwitch
                                    checked={Boolean(d.siteEditOn)}
                                    onToggle={(n) => updateDevRow({ siteEditOn: n })}
                                    showReset={Boolean(d.siteEditOn)}
                                    onReset={() => updateDevRow({ siteEditOn: false })}
                                    disabled={isReadOnly}
                                  />
                                </div>
                              )}
                              <IndusPrefillFieldWrapper
                                id={`indus-9-site-${idx}`}
                                locked={!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusValuationMode !== 'flat') && !d.siteEditOn}
                                editOn={!rowNA && isSyncedSite && Boolean(d.siteEditOn)}
                                tooltip={
                                  d.sourceKind === 'floors_5m'
                                    ? 'Auto calculating from COUNT(5.M active/checked floor rows)'
                                    : isSyncedApp
                                      ? `Prefill from section 8a, "${d.detail} - Actual area"`
                                      : ''
                                }
                                showLockIcon={!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusValuationMode !== 'flat')}
                              >
                                <input
                                  id={`indus-9-site-${idx}`}
                                  type="text"
                                  disabled={isReadOnly || rowNA}
                                  readOnly={!rowNA && isSyncedSite && (d.sourceKind === 'floors_5m' || fields.indusValuationMode !== 'flat') && !d.siteEditOn}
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
                              </IndusPrefillFieldWrapper>
                            </td>

                            {/* Deviation */}
                            <td className="p-2 border-r border-[#4D9B6A]/40 space-y-1">
                              {!rowNA && !isCount && (
                                <div className="flex justify-end">
                                  <IndusEditSwitch
                                    checked={Boolean(d.devEditOn)}
                                    onToggle={(n) => updateDevRow({ devEditOn: n })}
                                    showReset={Boolean(d.devEditOn)}
                                    onReset={() => updateDevRow({ devEditOn: false })}
                                    disabled={isReadOnly}
                                  />
                                </div>
                              )}
                              <IndusPrefillFieldWrapper
                                id={`indus-9-dev-${idx}`}
                                locked={!rowNA && !isCount && !d.devEditOn}
                                editOn={!rowNA && !isCount && Boolean(d.devEditOn)}
                                tooltip={!rowNA && !isCount ? 'Auto calculating from As per Site - As Per Approved' : ''}
                                showLockIcon={!rowNA && !isCount}
                              >
                                <input
                                  id={`indus-9-dev-${idx}`}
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
                              </IndusPrefillFieldWrapper>
                            </td>

                            {/* Percentage */}
                            <td className="p-2 space-y-1">
                              {!rowNA && (
                                <div className="flex items-center justify-between gap-1">
                                  <IndusEditSwitch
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
                              <IndusPrefillFieldWrapper
                                id={`indus-9-pct-${idx}`}
                                locked={!rowNA && !d.pctNA && !d.pctEditOn}
                                editOn={!rowNA && !d.pctNA && Boolean(d.pctEditOn)}
                                tooltip={!rowNA && !d.pctNA ? 'Auto calculating from (As Per Approved == 0 ? "NA" : ((As per Site - As Per Approved) / As Per Approved) * 100)' : ''}
                                showLockIcon={!rowNA && !d.pctNA}
                              >
                                <input
                                  id={`indus-9-pct-${idx}`}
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
                              </IndusPrefillFieldWrapper>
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
                                checked={Boolean(fields.indusSetbacksNA)}
                                disabled={isReadOnly}
                                onChange={(e) =>
                                  updateSection9({
                                    indusSetbacksNA: e.target.checked,
                                    indusSetbackPlanNoteEditOn: false,
                                    indusSetbackRows: buildDefaultSetbackRows(fields.indusSetbackRows).map((s) => ({
                                      ...s,
                                      rowNA: e.target.checked,
                                    })),
                                  })
                                }
                                className="w-3.5 h-3.5"
                              />
                              <span>Plan details not provided (Setbacks N.A.)</span>
                            </label>
                            {!fields.indusSetbacksNA && (
                              <div className="inline-flex rounded overflow-hidden border border-[#4D9B6A]/60 text-[10px]">
                                {(['ft', 'm'] as const).map((u) => (
                                  <button
                                    key={u}
                                    type="button"
                                    disabled={isReadOnly}
                                    onClick={() => updateSection9({ indusSetbackUnit: u })}
                                    className={`px-2 py-0.5 font-bold cursor-pointer ${
                                      fields.indusSetbackUnit === u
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
                            <IndusPrefillFieldWrapper
                              id="indus-9-sb-note"
                              locked={Boolean(fields.indusSetbacksNA) && !fields.indusSetbackPlanNoteEditOn}
                              editOn={Boolean(fields.indusSetbacksNA) && Boolean(fields.indusSetbackPlanNoteEditOn)}
                              tooltip={fields.indusSetbacksNA ? 'Auto calculating from (R105 checkbox == checked ? "Plan details not provided" : "")' : ''}
                              showLockIcon={Boolean(fields.indusSetbacksNA)}
                            >
                              <input
                                id="indus-9-sb-note"
                                type="text"
                                disabled={isReadOnly}
                                readOnly={Boolean(fields.indusSetbacksNA) && !fields.indusSetbackPlanNoteEditOn}
                                value={fields.indusSetbackPlanNote || ''}
                                placeholder="Setbacks status note"
                                onChange={(e) => updateSection9({ indusSetbackPlanNote: e.target.value })}
                                className={`w-full h-[30px] rounded border px-2 text-xs font-normal ${
                                  fields.indusSetbacksNA && !fields.indusSetbackPlanNoteEditOn
                                    ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                                    : 'bg-white border-[#D1D5DB] text-[#111827]'
                                }`}
                              />
                            </IndusPrefillFieldWrapper>
                            {Boolean(fields.indusSetbacksNA) && (
                              <IndusEditSwitch
                                checked={Boolean(fields.indusSetbackPlanNoteEditOn)}
                                onToggle={(n) => updateSection9({ indusSetbackPlanNoteEditOn: n })}
                                showReset={Boolean(fields.indusSetbackPlanNoteEditOn)}
                                onReset={() => updateSection9({ indusSetbackPlanNoteEditOn: false })}
                                disabled={isReadOnly}
                              />
                            )}
                          </div>
                        </td>
                      </tr>

                      {/* R106–R109 Front / Rear / Left / Right */}
                      {(fields.indusSetbackRows || []).map((sb: any, sIdx: number) => {
                        const rowNA = Boolean(fields.indusSetbacksNA) || Boolean(sb.rowNA);
                        const updateSb = (patch: Record<string, any>) => {
                          const copy = [...(fields.indusSetbackRows || [])];
                          copy[sIdx] = { ...copy[sIdx], ...patch };
                          updateSection9({ indusSetbackRows: copy });
                        };
                        return (
                          <tr key={sb.side} className={rowNA ? 'bg-[#F3F4F6]/80' : ''}>
                            <td className="p-2 border-r border-[#4D9B6A]/40 font-medium pl-5">{sb.side}</td>
                            <td className="p-2 border-r border-[#4D9B6A]/40">
                              <input
                                type="text"
                                disabled={isReadOnly || rowNA}
                                value={rowNA ? 'N.A.' : sb.app}
                                placeholder={fields.indusSetbackUnit || 'ft'}
                                onChange={(e) => updateSb({ app: e.target.value })}
                                className={`w-full h-[30px] rounded border px-2 text-xs text-center ${rowNA ? 'bg-[#F3F4F6] text-[#6B7280]' : 'bg-white'}`}
                              />
                            </td>
                            <td className="p-2 border-r border-[#4D9B6A]/40">
                              <input
                                type="text"
                                disabled={isReadOnly || rowNA}
                                value={rowNA ? 'N.A.' : sb.site}
                                placeholder={fields.indusSetbackUnit || 'ft'}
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
                  <label htmlFor="indus-9-remarks" className="text-sm font-bold text-[#111827]">
                    Remarks :
                  </label>
                  <IndusEditSwitch
                    checked={Boolean(fields.indusSynthesizedRemarksEditOn)}
                    onToggle={(n) => updateSection9({ indusSynthesizedRemarksEditOn: n })}
                    showReset={Boolean(fields.indusSynthesizedRemarksEditOn)}
                    onReset={() => updateSection9({ indusSynthesizedRemarksEditOn: false })}
                    disabled={isReadOnly}
                    ariaLabel="Toggle edit for Deviation Remarks narrative"
                  />
                </div>
                <IndusPrefillFieldWrapper
                  id="indus-9-remarks"
                  locked={!fields.indusSynthesizedRemarksEditOn || isReadOnly}
                  editOn={Boolean(fields.indusSynthesizedRemarksEditOn)}
                  tooltip='Auto calculating from template(5.L, 5.M, 8a "Land area", 8a "Total Built-up Area", 4.A "Approving Authority", 4.A "Approval date & Number", 5.J, 5.A "North", 1.B)'
                  showLockIcon={true}
                >
                  <IndusAutoTextarea
                    id="indus-9-remarks"
                    ariaLabel="Remarks narrative"
                    minRows={4}
                    value={fields.indusSynthesizedRemarks || ''}
                    disabled={isReadOnly}
                    readOnly={!fields.indusSynthesizedRemarksEditOn}
                    placeholder="Auto-drafted narrative summary..."
                    onChange={(val) => updateSection9({ indusSynthesizedRemarks: val })}
                    className={`pr-9 text-justify ${
                      !fields.indusSynthesizedRemarksEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#16A34A] text-[#111827]'
                    }`}
                  />
                </IndusPrefillFieldWrapper>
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
                          Boolean(fields.indusDeclConfirm1) &&
                          Boolean(fields.indusDeclConfirm2) &&
                          Boolean(fields.indusDeclConfirm3);
                        updateSection10({
                          indusDeclConfirm1: !allChecked,
                          indusDeclConfirm2: !allChecked,
                          indusDeclConfirm3: !allChecked,
                        });
                      }}
                      className="text-xs font-semibold px-2.5 py-1 rounded border border-[#C4A035] bg-white text-[#111827] hover:bg-[#FEFCE8] cursor-pointer print:hidden"
                    >
                      {fields.indusDeclConfirm1 && fields.indusDeclConfirm2 && fields.indusDeclConfirm3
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
                        key: 'indusDeclConfirm1',
                        text: '(1) The property was inspected by me/us',
                      },
                      {
                        key: 'indusDeclConfirm2',
                        text: '(2) I/We have no direct or Indirect Interest in the property valued',
                      },
                      {
                        key: 'indusDeclConfirm3',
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
                      <IndusEditSwitch
                        checked={Boolean(fields.indusDeclFMVEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusDeclFMVEditOn)}
                        ariaLabel="Toggle manual override for declared Fair Market Value"
                        onToggle={(next) => updateSection10({ indusDeclFMVEditOn: next })}
                        onReset={() => updateSection10({ indusDeclFMVEditOn: false })}
                      />
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-decl-fmv-wrapper"
                      locked={!fields.indusDeclFMVEditOn}
                      editOn={Boolean(fields.indusDeclFMVEditOn)}
                      tooltip={
                        fields.indusValuationMode === 'flat'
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
                            readOnly={!fields.indusDeclFMVEditOn || isReadOnly}
                            value={fields.indusDeclFMVNum ?? 0}
                            onChange={(e) =>
                              updateSection10({ indusDeclFMVNum: Math.round(toNum0(e.target.value)) })
                            }
                            className={`flex-1 min-w-0 h-[38px] border px-3 text-sm font-bold text-right focus:outline-none ${
                              fields.indusDeclFMVEditOn && !isReadOnly
                                ? 'bg-white border-[#16A34A] text-[#111827]'
                                : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#111827]'
                            }`}
                          />
                          <span className="inline-flex items-center h-[38px] px-2.5 rounded-r border border-l-0 border-[#D1D5DB] bg-[#F3F4F6] text-xs font-semibold text-[#374151]">
                            /-
                          </span>
                        </div>
                        <span className="text-xs font-semibold text-[#374151] whitespace-nowrap shrink-0">
                          Rs. {formatIndianWhole(fields.indusDeclFMVNum)}/-
                        </span>
                      </div>
                    </IndusPrefillFieldWrapper>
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
                      <IndusEditSwitch
                        checked={Boolean(fields.indusDeclFMVWordsEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusDeclFMVWordsEditOn)}
                        ariaLabel="Toggle manual override for declared FMV in words"
                        onToggle={(next) => updateSection10({ indusDeclFMVWordsEditOn: next })}
                        onReset={() => updateSection10({ indusDeclFMVWordsEditOn: false })}
                      />
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-decl-fmv-words-wrapper"
                      locked={!fields.indusDeclFMVWordsEditOn}
                      editOn={Boolean(fields.indusDeclFMVWordsEditOn)}
                      tooltip='Auto calculating from toIndianCurrencyWords(Declaration "(4) Total Fair Market Value of the property is")'
                    >
                      <IndusAutoTextarea
                        id="indus-decl-fmv-words"
                        minRows={2}
                        readOnly={!fields.indusDeclFMVWordsEditOn || isReadOnly}
                        value={fields.indusFMVWords || ''}
                        placeholder="(Rupees Zero Only)"
                        onChange={(val) => updateSection10({ indusFMVWords: val })}
                        className={`w-full rounded border px-3 py-2 text-sm font-bold resize-y focus:outline-none ${
                          fields.indusDeclFMVWordsEditOn && !isReadOnly
                            ? 'bg-white border-[#16A34A] text-[#111827]'
                            : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#111827]'
                        }`}
                      />
                    </IndusPrefillFieldWrapper>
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
                    <label htmlFor="indus-map-lat" className="text-xs font-bold text-[#111827]">
                      Latitude-
                    </label>
                    {fields.indusLatCaptured && (
                      <IndusEditSwitch
                        checked={Boolean(fields.indusLatEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusLatEditOn)}
                        ariaLabel="Toggle manual edit for Latitude"
                        onToggle={(n) => updateField('indusLatEditOn', n)}
                        onReset={() => updateField('indusLatEditOn', false)}
                      />
                    )}
                  </div>
                  <input
                    id="indus-map-lat"
                    type="text"
                    inputMode="decimal"
                    readOnly={isReadOnly || (Boolean(fields.indusLatCaptured) && !fields.indusLatEditOn)}
                    value={fields.latitude ?? ''}
                    placeholder="e.g. 20.271370"
                    onChange={(e) => updateCoord11('lat', e.target.value)}
                    className={`w-full h-[38px] rounded border px-3 text-sm font-mono focus:outline-none ${
                      fields.indusLatCaptured && !fields.indusLatEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#0891B2] text-[#111827]'
                    }`}
                  />
                  {section11Errors.latitude && (
                    <p className="text-xs font-semibold text-red-700 print:hidden">{section11Errors.latitude}</p>
                  )}
                </div>

                {/* Longitude */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <label htmlFor="indus-map-lon" className="text-xs font-bold text-[#111827]">
                      Longitude-
                    </label>
                    {fields.indusLonCaptured && (
                      <IndusEditSwitch
                        checked={Boolean(fields.indusLonEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusLonEditOn)}
                        ariaLabel="Toggle manual edit for Longitude"
                        onToggle={(n) => updateField('indusLonEditOn', n)}
                        onReset={() => updateField('indusLonEditOn', false)}
                      />
                    )}
                  </div>
                  <input
                    id="indus-map-lon"
                    type="text"
                    inputMode="decimal"
                    readOnly={isReadOnly || (Boolean(fields.indusLonCaptured) && !fields.indusLonEditOn)}
                    value={fields.longitude ?? ''}
                    placeholder="e.g. 85.859150"
                    onChange={(e) => updateCoord11('lon', e.target.value)}
                    className={`w-full h-[38px] rounded border px-3 text-sm font-mono focus:outline-none ${
                      fields.indusLonCaptured && !fields.indusLonEditOn
                        ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                        : 'bg-white border-[#0891B2] text-[#111827]'
                    }`}
                  />
                  {section11Errors.longitude && (
                    <p className="text-xs font-semibold text-red-700 print:hidden">{section11Errors.longitude}</p>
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
                        onChange={(e) => updateField('indusLocationMapSatellite', e.target.checked)}
                        className="w-3.5 h-3.5 accent-[#0891B2]"
                      />
                      <span>Include satellite view</span>
                    </label>
                    <div className="inline-flex items-center gap-1 rounded border border-[#0891B2]/60 bg-white px-1.5 py-0.5 text-xs">
                      <button
                        type="button"
                        aria-label="Zoom out"
                        onClick={() => updateField('indusLocationMapZoom', Math.max(12, zoom11 - 1))}
                        className="p-0.5 hover:bg-[#ECFEFF] rounded cursor-pointer"
                      >
                        <ZoomOut className="w-3.5 h-3.5 text-[#111827]" />
                      </button>
                      <span className="font-mono px-1 text-[#111827]">z{zoom11}</span>
                      <button
                        type="button"
                        aria-label="Zoom in"
                        onClick={() => updateField('indusLocationMapZoom', Math.min(19, zoom11 + 1))}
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
                        latitude: prev.longitude,
                        longitude: prev.latitude,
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
              <IndusPrefillFieldWrapper
                id="indus-map-heading-preview"
                locked={true}
                editOn={false}
                tooltip='Auto calculating from template("PROPERTY LOCATION MAP (Latitude-{Latitude.toFixed(6)}, Longitude-{Longitude.toFixed(6)})")'
              >
                <div className="w-full rounded border border-[#111827] bg-white px-3 py-2 text-center text-xs font-bold text-[#111827]">
                  {getIndusLocationMapHeading(fields.latitude, fields.longitude)}
                </div>
              </IndusPrefillFieldWrapper>

              {/* R119: Location Map Image Frame */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-bold text-[#111827]">
                    Location Map Image <span className="font-normal text-[#374151]">(~1.89:1 landscape frame)</span>
                  </span>
                  <IndusEditSwitch
                    checked={customMapMode11}
                    disabled={isReadOnly}
                    showReset={customMapMode11}
                    ariaLabel="Toggle custom map image upload override"
                    onToggle={(next) =>
                      updateField('indusLocationMapCustomEditOn', next)
                    }
                    onReset={() => {
                      setFields((prev: any) => ({
                        ...prev,
                        indusLocationMapCustomEditOn: false,
                        indusLocationMapCustomImage: '',
                        indusLocationMapCustomAspectWarning: false,
                        indusLocationMapCoordsChangedSinceUpload: false,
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

                <IndusPrefillFieldWrapper
                  id="indus-map-snapshot-wrapper"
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
                      if (fields.indusLatCaptured && !fields.indusLatEditOn) return;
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
                      const c0 = indusLatLonToTile(mapPinDrag.startLat, mapPinDrag.startLon, zoom11);
                      const moved = indusTileToLatLon(c0.x - dx / 256, c0.y - dy / 256, zoom11);
                      setFields((prev: any) => ({
                        ...prev,
                        latitude: moved.lat.toFixed(6),
                        longitude: moved.lon.toFixed(6),
                      }));
                    }}
                    onMouseUp={() => setMapPinDrag(null)}
                    onMouseLeave={() => setMapPinDrag(null)}
                  >
                    {customMapMode11 ? (
                      fields.indusLocationMapCustomImage ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={fields.indusLocationMapCustomImage}
                          alt="Uploaded Location Map"
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="text-center p-4 space-y-1 text-xs text-[#374151]">
                          <Upload className="w-6 h-6 mx-auto text-[#0891B2]" />
                          <p className="font-semibold">Upload a custom map screenshot (JPG, PNG, or WEBP)</p>
                        </div>
                      )
                    ) : fields.indusLocationMapSnapshot && mapSnapshotStatus !== 'error' ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={fields.indusLocationMapSnapshot}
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
                </IndusPrefillFieldWrapper>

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
                  <IndusPrefillFieldWrapper
                    id="indus-c25-count-badge"
                    locked={true}
                    showLockIcon={true}
                    tooltip="Auto calculating from COUNT(C25 photos where includeInExport == true)"
                  >
                    <span className="inline-flex items-center rounded border border-[#9D4E88]/50 bg-[#F9FAFB] px-2.5 py-1 text-xs font-semibold text-[#111827]">
                      {includedPhotos12.length} / {photoItems12.length} photos included
                    </span>
                  </IndusPrefillFieldWrapper>

                  {/* Export Grid Preview Badge (Type 2 Lock Tooltip) */}
                  <IndusPrefillFieldWrapper
                    id="indus-c25-grid-badge"
                    locked={true}
                    showLockIcon={true}
                    tooltip="Auto calculating from gridLayout(includedPhotos, rows=[R121, R122], cols=selectedCols)"
                  >
                    <span className="inline-flex items-center rounded border border-[#9D4E88]/50 bg-[#F9FAFB] px-2.5 py-1 text-xs font-semibold text-[#374151]">
                      {photoGridCols12} cols × {Math.max(1, Math.ceil(includedPhotos12.length / photoGridCols12))} rows
                    </span>
                  </IndusPrefillFieldWrapper>
                </div>

                <div className="flex flex-wrap items-center gap-3">
                  <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#111827] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={showCaptions12}
                      disabled={isReadOnly}
                      onChange={(e) => updateField('indusShowPhotoCaptions', e.target.checked)}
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
                        onClick={() => updateField('indusPhotoGridCols', cols)}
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
                    const reportDateIso = toIndusISODate(fields.indusDateOfReport || '');
                    const visitDateIso = toIndusISODate(fields.indusDateOfVisit || '');
                    const dateFlag =
                      p.exifDate &&
                      ((reportDateIso && p.exifDate > reportDateIso) ||
                        (visitDateIso &&
                          Math.abs(new Date(p.exifDate).getTime() - new Date(visitDateIso).getTime()) >
                            30 * 86400 * 1000));
                    const autoStamp = formatIndusPhotoStamp(
                      p,
                      String(fields.indusDateOfVisit || ''),
                      parsedLat11,
                      parsedLon11
                    );
                    const patchPhoto = (patch: Partial<IndusPhotoItem>) => {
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
                            alt={getIndusPhotoCaption(p) || p.name}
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
                          <IndusDropdownWithCustom
                            id={`indus-photo-cap-${p.id}`}
                            value={p.captionPreset}
                            customMode={p.captionCustomMode}
                            customText={p.captionCustomText}
                            options={INDUS_PHOTO_CAPTION_OPTIONS}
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
                          <IndusPrefillFieldWrapper
                            id={`indus-photo-gps-${p.id}`}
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
                          </IndusPrefillFieldWrapper>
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
                              <IndusEditSwitch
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
                            <IndusPrefillFieldWrapper
                              id={`indus-photo-stamp-${p.id}`}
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
                            </IndusPrefillFieldWrapper>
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
                      <label htmlFor="indus-footer-firm" className="text-xs font-bold text-[#111827]">
                        Signature &amp; Seal of Valuer <span className="font-normal text-[#374151]">(Firm Name)</span>
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusFooterFirmNameEditOn)}
                        disabled={isReadOnly}
                        showReset={
                          Boolean(fields.indusFooterFirmNameEditOn) ||
                          fields.indusFooterFirmName !== INDUS_FOOTER_FIRM_DEFAULT
                        }
                        ariaLabel="Toggle manual edit for firm name"
                        onToggle={(next) => updateSection13({ indusFooterFirmNameEditOn: next })}
                        onReset={() =>
                          updateSection13({
                            indusFooterFirmName: INDUS_FOOTER_FIRM_DEFAULT,
                            indusFooterFirmNameEditOn: false,
                          })
                        }
                      />
                    </div>
                    <input
                      id="indus-footer-firm"
                      type="text"
                      readOnly={isReadOnly || !fields.indusFooterFirmNameEditOn}
                      value={fields.indusFooterFirmName ?? ''}
                      onChange={(e) => updateSection13({ indusFooterFirmName: e.target.value })}
                      className={`w-full h-[36px] rounded border px-3 text-sm font-medium focus:outline-none ${
                        fields.indusFooterFirmNameEditOn && !isReadOnly
                          ? 'bg-white border-[#16A34A] text-[#111827]'
                          : 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                      }`}
                    />
                    <p className="text-[11px] text-[#374151]">
                      Signing valuer (1.F): <span className="font-semibold text-[#111827]">{fields.indusVettedByName || '-'}</span>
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
                        checked={Boolean(fields.indusFooterAttachSigSeal)}
                        disabled={isReadOnly}
                        onChange={(e) => updateSection13({ indusFooterAttachSigSeal: e.target.checked })}
                        className="w-3.5 h-3.5 accent-[#16A34A]"
                      />
                      <span>Attach saved Digital Signature &amp; Seal image</span>
                    </label>

                    {fields.indusFooterAttachSigSeal && (
                      <div className="rounded border border-dashed border-[#78716C]/50 bg-white p-2.5 flex items-center justify-center gap-4 min-h-[76px]">
                        {fields.indusFooterSigImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={fields.indusFooterSigImage}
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
                        {fields.indusFooterSigImage && (
                          <button
                            type="button"
                            onClick={() => updateSection13({ indusFooterSigImage: '' })}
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
                                indusFooterSigImage: c.toDataURL('image/png'),
                                indusFooterAttachSigSeal: true,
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
                      <label htmlFor="indus-footer-date" className="text-xs font-bold text-[#111827]">
                        Date:
                      </label>
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#374151] cursor-pointer print:hidden">
                          <input
                            type="checkbox"
                            checked={fields.indusFooterDateSameAsReport !== false}
                            disabled={isReadOnly}
                            onChange={(e) =>
                              updateSection13({
                                indusFooterDateSameAsReport: e.target.checked,
                                indusFooterDateEditOn: false,
                              })
                            }
                            className="w-3.5 h-3.5 accent-[#16A34A]"
                          />
                          <span>Same as Report Date (1.D)</span>
                        </label>
                        <IndusEditSwitch
                          checked={Boolean(fields.indusFooterDateEditOn)}
                          disabled={isReadOnly}
                          showReset={Boolean(fields.indusFooterDateEditOn)}
                          ariaLabel="Toggle manual edit for signing date"
                          onToggle={(next) => updateSection13({ indusFooterDateEditOn: next })}
                          onReset={() => updateSection13({ indusFooterDateEditOn: false })}
                        />
                      </div>
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-footer-date-wrapper"
                      locked={fields.indusFooterDateSameAsReport !== false && !fields.indusFooterDateEditOn}
                      editOn={Boolean(fields.indusFooterDateEditOn)}
                      tooltip={
                        fields.indusFooterDateSameAsReport !== false
                          ? 'Prefill from section 1.D, "Date of Valuation report"'
                          : undefined
                      }
                    >
                      <input
                        id="indus-footer-date"
                        type="date"
                        readOnly={
                          isReadOnly ||
                          (fields.indusFooterDateSameAsReport !== false && !fields.indusFooterDateEditOn)
                        }
                        value={toIndusISODate(fields.indusFooterDate)}
                        onChange={(e) => updateSection13({ indusFooterDate: e.target.value })}
                        className={`w-full h-[36px] rounded border px-3 text-sm focus:outline-none ${
                          fields.indusFooterDateSameAsReport !== false && !fields.indusFooterDateEditOn
                            ? 'bg-[#F9FAFB] border-[#D1D5DB] text-[#374151]'
                            : fields.indusFooterDateEditOn
                            ? 'bg-white border-[#16A34A] text-[#111827]'
                            : 'bg-white border-[#D1D5DB] text-[#111827]'
                        }`}
                      />
                    </IndusPrefillFieldWrapper>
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
                      <label htmlFor="indus-footer-place" className="text-xs font-bold text-[#111827]">
                        Place: <span className="text-[11px] font-normal text-[#374151] print:hidden">(Template cell: Palace:)</span>
                      </label>
                      <IndusEditSwitch
                        checked={Boolean(fields.indusValuationPlaceEditOn)}
                        disabled={isReadOnly}
                        showReset={Boolean(fields.indusValuationPlaceEditOn)}
                        ariaLabel="Toggle manual edit for signing place"
                        onToggle={(next) => updateSection13({ indusValuationPlaceEditOn: next })}
                        onReset={() => updateSection13({ indusValuationPlaceEditOn: false })}
                      />
                    </div>
                    <IndusPrefillFieldWrapper
                      id="indus-footer-place-wrapper"
                      locked={!fields.indusValuationPlaceEditOn}
                      editOn={Boolean(fields.indusValuationPlaceEditOn)}
                      isSelect={true}
                      tooltip='Auto calculating from extractCityOrDistrict(3.A "Address of Property (at site) i.e. Postal address with Pin-code & Phone no of customer")'
                    >
                      <IndusDropdownWithCustom
                        id="indus-footer-place"
                        value={fields.indusValuationPlace || ''}
                        customMode={Boolean(fields.indusValuationPlaceCustomMode)}
                        customText={fields.indusValuationPlaceCustomText || ''}
                        options={INDUS_FOOTER_PLACE_OPTIONS}
                        disabled={isReadOnly || !fields.indusValuationPlaceEditOn}
                        customPlaceholder="Enter custom city / place"
                        hasError={Boolean(section13Errors.place)}
                        errorText={section13Errors.place}
                        onSelectPreset={(val) =>
                          updateSection13({
                            indusValuationPlace: val,
                            indusValuationPlaceCustomMode: false,
                          })
                        }
                        onSelectCustom={() =>
                          updateSection13({
                            indusValuationPlaceCustomMode: true,
                            indusValuationPlace: fields.indusValuationPlaceCustomText || '',
                          })
                        }
                        onCustomTextChange={(txt) =>
                          updateSection13({
                            indusValuationPlaceCustomMode: true,
                            indusValuationPlaceCustomText: txt,
                            indusValuationPlace: txt,
                          })
                        }
                      />
                    </IndusPrefillFieldWrapper>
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
            latitude={fields.latitude}
            longitude={fields.longitude}
            technicalAddress={fields.indusPropertyAddressSite || ''}
            propertyAddress={fields.indusPropertyAddressLegal || ''}
            isReadOnly={isReadOnly}
            {...getMapSectionProps(fields)}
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
            setFields((prev: any) => {
              const existing: IndusPhotoItem[] = Array.isArray(prev.indusPhotoItems) ? prev.indusPhotoItems : [];
              const nextItems: IndusPhotoItem[] = [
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
