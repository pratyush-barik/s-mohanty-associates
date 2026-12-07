'use client';

import { sanitizeFilenameCode } from '@/lib/utils';

import React, { useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { saveReportDraft } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import {
  BankReportHeader,
  Section,
  Field,
  inputCls,
  selectCls,
  ReportActionBar,
  FloatingNavigator,
  NavItem,
  formatReportDate,
  toISODate,
  BaseDateInput,
  getEarliestFieldVisit,
  BasePhotoBucketModal,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotographsSection,
  DocumentsProvidedCheckboxGroup,
  UnitInput,
  SelectWithCustom,
} from '../BaseBankReportComponents';
import { supabaseBrowser, STORAGE_BUCKETS } from '@/lib/supabase-client';
import { Lock } from 'lucide-react';
import { sanitizePositiveFloat, sanitizePositiveInt, parseSafeFloat } from '@/lib/bank-input-constraints';
import { PDFShriramFinanceRenderer } from '@/lib/banks/pdf-shriram-finance-renderer';

const SHRIRAM_BRANCH_SUGGESTIONS = [
  'Bhubaneswar',
  'Cuttack',
  'Puri',
  'Rourkela',
  'Sambalpur',
  'Berhampur',
  'Balasore',
  'Bhadrak',
  'Jajpur',
  'Angul',
  'Jharsuguda',
  'Khurda',
];

const TYPE_OF_CASE_OPTIONS = ['NPA', 'Fresh Loan', 'Re-valuation', 'Takeover', 'Top-up'];
const VALUER_NAME_OPTIONS = ['Er. Satyajit Mohanty'];
const TYPE_OF_PROPERTY_OPTIONS = ['Residential Flat', 'Independent House', 'Commercial Shop', 'Open Plot', 'Industrial'];
const CURRENT_USAGE_OPTIONS = ['Vacant', 'Self-Occupied', 'Rented', 'Under Construction', 'Commercial'];
const RELATION_WITH_APPLICANT_OPTIONS = ['Owner', 'Self', 'Tenant', 'Family Member'];
const TYPE_OF_STRUCTURE_OPTIONS = [
  'RCC framed structure',
  'Load bearing structure',
  'Composite structure',
  'Steel/Tin shed',
];
const NO_OF_FLOORS_OPTIONS = ['G+1', 'G+2', 'G+3', 'S+3', '5(S+4)', 'S+5'];
const FLOOR_NO_OPTIONS = [
  'Ground Floor',
  '1st Floor',
  '2nd Floor',
  '3rd Floor',
  '4th Floor',
  '5th Floor',
  '6th Floor',
  '7th Floor',
];
const NO_OF_ROOMS_OPTIONS = ['1BHK', '2BHK', '3BHK', '4BHK', 'Studio'];
const LAND_UDS_UNIT_OPTIONS = ['sqft', 'sqmt', 'Decimal'];
const SBUA_UNIT_OPTIONS = ['Sft.', 'Sq.mt.'];

const PROPERTY_DOCUMENTS_VERIFIED_OPTIONS = [
  'Copy of Agreement for sale',
  'Allotment letter',
  'Sale Deed',
  'ROR / Patta',
  'EC',
  'Sanctioned Plan',
];
const PERMISSIBLE_USAGE_OPTIONS = ['Residential', 'Commercial', 'Mixed', 'Industrial', 'Agricultural'];
const SETBACK_REMARKS_OPTIONS = ['Plan not provided', 'Nil', 'Within permissible limit'];

const SETBACK_ROWS = [
  { id: 'Front', label: 'Front', prefix: 'setbackFront', defaultRemarks: 'Plan not provided' },
  { id: 'Side1', label: 'Side1(Left)', prefix: 'setbackSide1', defaultRemarks: '' },
  { id: 'Side2', label: 'Side2(Right)', prefix: 'setbackSide2', defaultRemarks: '' },
  { id: 'Rear', label: 'Rear', prefix: 'setbackRear', defaultRemarks: '' },
] as const;

interface FloorAreaColumn {
  id: string;
  label: string;
  permKey?: string;
  constKey?: string;
}

interface FloorAreaCellValues {
  perm?: string;
  permNA?: boolean;
  permEditOn?: boolean;
  const?: string;
  constNA?: boolean;
  constEditOn?: boolean;
}

const DEFAULT_FLOOR_COLUMNS: FloorAreaColumn[] = [
  { id: 'basement', label: 'Basement', permKey: 'permBasement', constKey: 'constBasement' },
  { id: 'ground', label: 'Ground', permKey: 'permGround', constKey: 'constGround' },
  { id: 'first', label: 'First', permKey: 'permFirst', constKey: 'constFirst' },
  { id: 'second', label: 'Second', permKey: 'permSecond', constKey: 'constSecond' },
  { id: 'floor4', label: '4th Floor', permKey: 'perm4th', constKey: 'const4th' },
  { id: 'floor7', label: '7th Floor', permKey: 'perm7th', constKey: 'const7th' },
];

const parseNumericAndUnit = (
  raw: any,
  defaultUnit: string,
  unitMatcher: (u: string) => string
): { value: string; unit: string } => {
  const s = String(raw || '').trim();
  if (!s || s.toUpperCase() === 'NA') return { value: '', unit: defaultUnit };
  const numMatch = s.match(/([0-9]+(?:\.[0-9]+)?)/);
  const value = numMatch ? numMatch[1] : '';
  const unitPart = s.replace(/([0-9]+(?:\.[0-9]+)?)/, '').trim();
  return { value, unit: unitMatcher(unitPart) };
};

const isNaLike = (val: any): boolean => {
  const s = String(val || '').trim().toUpperCase();
  return s === 'NA' || s === 'N.A' || s === 'N.A.';
};

const parseDocumentsVerified = (raw: any): {
  selected: string[];
  customChecked: boolean;
  customText: string;
} => {
  const s = String(raw || '').trim();
  if (!s) return { selected: [], customChecked: false, customText: '' };
  const tokens = s.split(/\s*(?:,|&)\s*/).map(t => t.trim()).filter(Boolean);
  const selected: string[] = [];
  const customParts: string[] = [];
  for (const tok of tokens) {
    const matched = PROPERTY_DOCUMENTS_VERIFIED_OPTIONS.find(
      opt => opt.toLowerCase() === tok.toLowerCase()
    );
    if (matched) {
      if (!selected.includes(matched)) selected.push(matched);
    } else {
      customParts.push(tok);
    }
  }
  return {
    selected,
    customChecked: customParts.length > 0,
    customText: customParts.join(', '),
  };
};

const formatDocumentsVerified = (
  selected: string[],
  customChecked: boolean,
  customText: string
): string => {
  const ordered = PROPERTY_DOCUMENTS_VERIFIED_OPTIONS.filter(opt => selected.includes(opt));
  const custom = customChecked ? customText.trim() : '';
  if (custom) ordered.push(custom);
  return ordered.join(', ');
};

const parseWithinMunicipalLimits = (raw: any): { choice: 'Yes' | 'No'; note: string } => {
  const s = String(raw || '').trim();
  if (!s) return { choice: 'No', note: '' };
  const match = s.match(/^(Yes|No)\s*(?:\((.*)\))?$/i);
  if (match) {
    const choice = match[1].toLowerCase() === 'yes' ? 'Yes' : 'No';
    return { choice, note: (match[2] || '').trim() };
  }
  return { choice: /^yes/i.test(s) ? 'Yes' : 'No', note: s };
};

const formatWithinMunicipalLimits = (choice: string, note: string): string => {
  const c = choice === 'Yes' ? 'Yes' : 'No';
  const n = note.trim();
  return n ? `${c}(${n})` : c;
};

const computeSetbackDeviation = (
  planVal: any,
  planNA: boolean,
  siteVal: any,
  siteNA: boolean
): string => {
  const pNA = planNA || isNaLike(planVal);
  const sNA = siteNA || isNaLike(siteVal);
  if (pNA && sNA) return 'Nil';
  if (pNA || sNA) return 'N.A';

  const parseNumAndUnit = (raw: any): { num: number; unit: string } | null => {
    const str = String(raw || '').trim();
    if (!str) return null;
    const m = str.match(/^([+-]?\d+(?:\.\d+)?)\s*(.*)$/);
    if (!m) return null;
    const num = parseSafeFloat(m[1]);
    if (!Number.isFinite(num)) return null;
    return { num, unit: m[2].trim() };
  };

  const p = parseNumAndUnit(planVal);
  const s = parseNumAndUnit(siteVal);
  if (!p || !s) return '';
  const diff = Math.round((s.num - p.num) * 100) / 100;
  const unit = s.unit || p.unit;
  return unit ? `${diff} ${unit}` : String(diff);
};

const computeMergedSetbackDeviation = (fieldsObj: Record<string, any>): string => {
  const allBothNA = SETBACK_ROWS.every(r => {
    const pNA = !!fieldsObj[`${r.prefix}PlanNA`] || isNaLike(fieldsObj[`${r.prefix}Plan`]);
    const sNA = !!fieldsObj[`${r.prefix}SiteNA`] || isNaLike(fieldsObj[`${r.prefix}Site`]);
    return pNA && sNA;
  });
  if (allBothNA) return 'Nil';

  const devs = SETBACK_ROWS.map(r =>
    computeSetbackDeviation(
      fieldsObj[`${r.prefix}Plan`],
      !!fieldsObj[`${r.prefix}PlanNA`],
      fieldsObj[`${r.prefix}Site`],
      !!fieldsObj[`${r.prefix}SiteNA`]
    )
  ).filter(Boolean);

  if (devs.length === 0) return '';
  const unique = Array.from(new Set(devs));
  if (unique.length === 1) return unique[0];
  return SETBACK_ROWS.map(r => {
    const d = computeSetbackDeviation(
      fieldsObj[`${r.prefix}Plan`],
      !!fieldsObj[`${r.prefix}PlanNA`],
      fieldsObj[`${r.prefix}Site`],
      !!fieldsObj[`${r.prefix}SiteNA`]
    );
    return d ? `${r.id}: ${d}` : '';
  })
    .filter(Boolean)
    .join(', ');
};

const FLOOR_TOKEN_ALIASES: Record<string, string> = {
  basement: 'basement',
  ground: '0',
  g: '0',
  first: '1',
  second: '2',
  third: '3',
  fourth: '4',
  fifth: '5',
  sixth: '6',
  seventh: '7',
  eighth: '8',
  ninth: '9',
  tenth: '10',
};

const normalizeFloorToken = (raw: any): string => {
  const s = String(raw || '')
    .toLowerCase()
    .replace(/\bfloor\b/g, '')
    .replace(/[^a-z0-9]/g, '')
    .trim();
  if (!s) return '';
  if (FLOOR_TOKEN_ALIASES[s]) return FLOOR_TOKEN_ALIASES[s];
  const ordMatch = s.match(/^(\d+)(?:st|nd|rd|th)?$/);
  if (ordMatch) return ordMatch[1];
  return s;
};

const doesFloorMatch = (colLabel: string, locatedFloor: string): boolean => {
  const a = normalizeFloorToken(colLabel);
  const b = normalizeFloorToken(locatedFloor);
  return Boolean(a && b && a === b);
};

const getSbuaInSqftString = (fieldsObj: Record<string, any>): string => {
  let numStr = String(fieldsObj.builtUpAreaSbuaValue || '').trim();
  let unit = String(fieldsObj.builtUpAreaSbuaUnit || 'Sft.');
  if (!numStr && fieldsObj.builtUpAreaSbua) {
    const parsed = parseNumericAndUnit(fieldsObj.builtUpAreaSbua, 'Sft.', u => {
      const lower = u.toLowerCase();
      if (lower.includes('sqmt') || lower.includes('sq.m') || lower.includes('m2')) return 'Sq.mt.';
      return 'Sft.';
    });
    numStr = parsed.value;
    unit = parsed.unit;
  }
  const num = parseSafeFloat(numStr);
  if (!numStr || !Number.isFinite(num)) return '';
  if (unit === 'Sq.mt.') {
    const sqft = Math.round(num * 10.7639 * 100) / 100;
    return String(sqft);
  }
  return numStr;
};

const syncLegacyFloorKeys = (
  target: Record<string, any>,
  cols: FloorAreaColumn[],
  values: Record<string, FloorAreaCellValues>
) => {
  const sbuaSqft = getSbuaInSqftString(target);
  const locatedFloor = target.floorNoNA ? '' : String(target.floorNo || '').trim();
  for (const col of cols) {
    const cell = values[col.id] || {};
    const isSubject = doesFloorMatch(col.label, locatedFloor);
    const permVal = cell.permNA
      ? 'NA'
      : isSubject && !cell.permEditOn && sbuaSqft
        ? sbuaSqft
        : String(cell.perm || '').trim();
    const constVal = cell.constNA
      ? 'NA'
      : isSubject && !cell.constEditOn && sbuaSqft
        ? sbuaSqft
        : String(cell.const || '').trim();

    if (col.permKey) {
      target[col.permKey] = !permVal ? '' : permVal.toUpperCase() === 'NA' ? 'NA' : `${permVal}sqft`;
    }
    if (col.constKey) {
      target[col.constKey] = !constVal ? '' : constVal.toUpperCase() === 'NA' ? 'NA' : `${constVal}sqft`;
    }
  }
};

const AMENITY_ITEMS = [
  { key: 'amenityCarParking', label: 'Car Parking', defaultVal: 'Including' },
  { key: 'amenityPLC', label: 'PLC', defaultVal: 'NA' },
  { key: 'amenityIDC', label: 'IDC', defaultVal: 'NA' },
  { key: 'amenityEDC', label: 'EDC', defaultVal: 'NA' },
  { key: 'amenityPowerBackup', label: 'Power Backup', defaultVal: 'NA' },
  { key: 'amenityMisc', label: 'Misc.', defaultVal: 'NA' },
] as const;

const parsePositiveFloatOrNull = (val: any): number | null => {
  if (val === null || val === undefined) return null;
  const s = String(val).replace(/,/g, '').replace(/Rs.?|â‚¹/gi, '').trim();
  if (!s || isNaLike(s) || /^including$/i.test(s)) return null;
  const n = parseSafeFloat(s, NaN);
  return Number.isFinite(n) ? n : null;
};

const roundCleanNumber = (n: number): string => {
  const rounded = Math.round(n * 100) / 100;
  return Number.isFinite(rounded) ? String(rounded) : '';
};

const formatIndianNumberStr = (val: any): string => {
  if (val === null || val === undefined) return '';
  const s = String(val).trim();
  if (!s) return '';
  const num = parsePositiveFloatOrNull(s);
  if (num === null) return s;
  return num.toLocaleString('en-IN', { maximumFractionDigits: 2 });
};

const computeTotalAmenitiesCharges = (f: Record<string, any>): string => {
  let sum = 0;
  let hasNumeric = false;
  let hasIncluding = false;

  for (const item of AMENITY_ITEMS) {
    if (f[`${item.key}NA`]) continue;
    const mode = f[`${item.key}Mode`] || '';
    if (mode === 'Including' || /^including$/i.test(String(f[item.key] || '').trim())) {
      hasIncluding = true;
    } else if (mode === 'Amount (Rs.)') {
      const amt = parsePositiveFloatOrNull(f[`${item.key}Amount`] ?? f[item.key]);
      if (amt !== null) {
        sum += amt;
        hasNumeric = true;
      }
    }
  }

  if (hasNumeric) return roundCleanNumber(sum);
  if (hasIncluding) return 'Including';
  return 'NA';
};

const isAmenityUnfilled = (f: Record<string, any>, key: string): boolean => {
  if (f[`${key}NA`]) return false;
  const mode = String(f[`${key}Mode`] || '');
  if (!mode) return true;
  if (mode === 'Amount (Rs.)' && !String(f[`${key}Amount`] || '').trim()) return true;
  return false;
};

const recalculateSection7Valuation = (target: Record<string, any>): Record<string, any> => {
  const sbuaSqft = getSbuaInSqftString(target);

  // 1. Land row
  if (target.landRowNA) {
    target.landArea = 'NA';
    target.landRate = 'NA';
    target.landAmount = 'NA';
  } else if (!target.landAmountEditOn) {
    const la = parsePositiveFloatOrNull(target.landArea);
    const lr = parsePositiveFloatOrNull(target.landRate);
    target.landAmount = la !== null && lr !== null ? roundCleanNumber(la * lr) : '';
  }

  // 2. Construction (SBUA) on 100% completion
  if (!target.area100EditOn) {
    target.area100 = sbuaSqft;
  }
  if (!target.amount100EditOn) {
    const a100 = parsePositiveFloatOrNull(target.area100);
    const r100 = parsePositiveFloatOrNull(target.rate100);
    target.amount100 = a100 !== null && r100 !== null ? roundCleanNumber(a100 * r100) : '';
  }

  // 3. Construction (SBUA) on As on date
  if (target.constructionAsOnDateNA) {
    target.areaAsOnDate = 'NA';
    target.rateAsOnDate = 'NA';
    target.amountAsOnDate = 'NA';
  } else {
    if (!target.areaAsOnDateEditOn) {
      target.areaAsOnDate = sbuaSqft;
    }
    const r100 = parsePositiveFloatOrNull(target.rate100);
    const compPct = parsePositiveFloatOrNull(target.completionStagePercent);
    if (!target.rateAsOnDateEditOn) {
      target.rateAsOnDate = r100 !== null && compPct !== null ? roundCleanNumber(r100 * (compPct / 100)) : '';
    }
    if (!target.amountAsOnDateEditOn) {
      const aDate = parsePositiveFloatOrNull(target.areaAsOnDate);
      const rDate = parsePositiveFloatOrNull(target.rateAsOnDate);
      target.amountAsOnDate = aDate !== null && rDate !== null ? roundCleanNumber(aDate * rDate) : '';
    }
  }

  // 4. Total Amenities charges
  if (!target.totalAmenitiesChargesEditOn) {
    target.totalAmenitiesCharges = computeTotalAmenitiesCharges(target);
  }

  // 5. Market Values, Realizable Value, Distress Value
  const landNum = parsePositiveFloatOrNull(target.landAmount);
  const amt100Num = parsePositiveFloatOrNull(target.amount100);
  const amtDateNum = parsePositiveFloatOrNull(target.amountAsOnDate);
  const amenNum = parsePositiveFloatOrNull(target.totalAmenitiesCharges);

  if (!target.marketValue100EditOn) {
    if (landNum !== null || amt100Num !== null || amenNum !== null) {
      target.marketValue100 = roundCleanNumber((landNum || 0) + (amt100Num || 0) + (amenNum || 0));
    } else if (target.landRowNA && isNaLike(target.amount100)) {
      target.marketValue100 = 'NA';
    } else {
      target.marketValue100 = '';
    }
  }

  if (!target.marketValueAsOnDateEditOn) {
    if (landNum !== null || amtDateNum !== null || amenNum !== null) {
      target.marketValueAsOnDate = roundCleanNumber((landNum || 0) + (amtDateNum || 0) + (amenNum || 0));
    } else if (target.constructionAsOnDateNA && (target.landRowNA || landNum === null) && amenNum === null) {
      target.marketValueAsOnDate = 'NA';
    } else {
      target.marketValueAsOnDate = '';
    }
  }

  const mvDateNum = parsePositiveFloatOrNull(target.marketValueAsOnDate);
  if (!target.realizableValueEditOn) {
    const rPct = parsePositiveFloatOrNull(target.realizablePercent);
    target.realizableValue = mvDateNum !== null && rPct !== null ? roundCleanNumber(mvDateNum * (rPct / 100)) : '';
  }
  if (!target.distressValueEditOn) {
    const dPct = parsePositiveFloatOrNull(target.distressPercent);
    target.distressValue = mvDateNum !== null && dPct !== null ? roundCleanNumber(mvDateNum * (dPct / 100)) : '';
  }

  syncCoverPageValuesFromValuation(target);

  return target;
};

const DEFAULT_COVER_PURPOSE = 'TO ASSESS THE FAIR MARKET VALUE OF THE COLLATERAL SECURITY';

const formatCoverRs = (val: any): string => {
  const s = String(val ?? '').trim();
  if (!s) return '';
  if (isNaLike(s)) return 'NA';
  const num = parsePositiveFloatOrNull(s);
  if (num === null || num <= 0) return '';
  return `Rs. ${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}/-`;
};

const syncCoverPageValuesFromValuation = (target: Record<string, any>): void => {
  if (!target.coverEnableValueEdit) {
    target.coverMarketValue100 = formatCoverRs(target.marketValue100);
    target.coverPresentMarketValue = formatCoverRs(target.marketValueAsOnDate);
    target.coverRealizableValue = formatCoverRs(target.realizableValue);
    target.coverDistressSaleValue = formatCoverRs(target.distressValue);
  }
};

const BOUNDARY_DIRECTIONS = [
  { dir: 'EAST', docKey: 'boundaryEastDoc', siteKey: 'boundaryEastSite', label: 'EAST' },
  { dir: 'WEST', docKey: 'boundaryWestDoc', siteKey: 'boundaryWestSite', label: 'WEST' },
  { dir: 'NORTH', docKey: 'boundaryNorthDoc', siteKey: 'boundaryNorthSite', label: 'NORTH' },
  { dir: 'SOUTH', docKey: 'boundarySouthDoc', siteKey: 'boundarySouthSite', label: 'SOUTH' },
] as const;

const BOUNDARIES_MATCHING_OPTIONS = [
  'Yes',
  'No',
  'Partially Matching',
  'NA(Not mentioned in agreement for sale)',
];

const isNotMentionedStr = (val: any): boolean => {
  const s = String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return s === 'not mentioned';
};

const normalizeBoundaryCompare = (val: any): string =>
  String(val || '').trim().toLowerCase().replace(/\s+/g, ' ');

const computeBoundariesMatching = (f: Record<string, any>): string => {
  const docVals = BOUNDARY_DIRECTIONS.map(d => {
    if (f.boundariesDocAllNotMentioned) return 'Not Mentioned';
    if (f[`${d.docKey}NA`]) return 'NA';
    return String(f[d.docKey] || '').trim();
  });

  const siteVals = BOUNDARY_DIRECTIONS.map(d => {
    if (f[`${d.siteKey}NA`]) return 'NA';
    if (f.boundariesSiteSameAsAgreement && !f[`${d.siteKey}EditOn`]) {
      return f.boundariesDocAllNotMentioned
        ? 'Not Mentioned'
        : f[`${d.docKey}NA`]
          ? 'NA'
          : String(f[d.docKey] || '').trim();
    }
    return String(f[d.siteKey] || '').trim();
  });

  if (
    f.boundariesDocAllNotMentioned ||
    docVals.every(v => isNotMentionedStr(v))
  ) {
    return 'NA(Not mentioned in agreement for sale)';
  }

  const hasAnyDoc = docVals.some(Boolean);
  const hasAnySite = siteVals.some(Boolean);
  if (!hasAnyDoc && !hasAnySite) return '';

  let exactMatches = 0;
  let comparablePairs = 0;
  for (let i = 0; i < BOUNDARY_DIRECTIONS.length; i++) {
    const dv = normalizeBoundaryCompare(docVals[i]);
    const sv = normalizeBoundaryCompare(siteVals[i]);
    if (dv || sv) {
      comparablePairs++;
      if (dv === sv) exactMatches++;
    }
  }

  if (comparablePairs === 0) return '';
  if (exactMatches === comparablePairs && BOUNDARY_DIRECTIONS.every((_, i) => normalizeBoundaryCompare(docVals[i]) === normalizeBoundaryCompare(siteVals[i]))) {
    return 'Yes';
  }
  if (exactMatches > 0) return 'Partially Matching';
  return 'No';
};

const syncSection8Boundaries = (target: Record<string, any>): Record<string, any> => {
  for (const d of BOUNDARY_DIRECTIONS) {
    if (target.boundariesDocAllNotMentioned) {
      target[`${d.docKey}NA`] = false;
      target[d.docKey] = 'Not Mentioned';
    } else if (target[`${d.docKey}NA`]) {
      target[d.docKey] = 'NA';
    }

    if (target.boundariesSiteSameAsAgreement) {
      if (target[`${d.siteKey}NA`]) {
        target[d.siteKey] = 'NA';
      } else if (!target[`${d.siteKey}EditOn`]) {
        target[d.siteKey] = target[d.docKey] || '';
      }
    } else if (target[`${d.siteKey}NA`]) {
      target[d.siteKey] = 'NA';
    }
  }

  if (!target.boundariesMatchingEditOn) {
    const computed = computeBoundariesMatching(target);
    target.boundariesMatching = computed;
    target.boundariesMatchingDropdown = computed;
    target.boundariesMatchingCustom = '';
  }

  return target;
};

const composeAutoDraftRemarks = (f: Record<string, any>): string => {
  const cleanVal = (v: any, isNAFlag?: boolean): string => {
    if (isNAFlag) return '';
    const s = String(v || '').trim();
    return !s || isNaLike(s) ? '' : s;
  };

  const propType = cleanVal(f.propertyType) || 'Property';
  const address = cleanVal(f.addressAtSite);
  const floorNo = cleanVal(f.floorNo, !!f.floorNoNA);
  const noOfFloors = cleanVal(f.noOfFloors, !!f.noOfFloorsNA);
  const rawUnits = cleanVal(f.noOfUnits, !!f.noOfUnitsNA);
  const insideVisitNotDone =
    !!f.noOfUnitsInsideVisitNotDone || /inside\s*visit\s*not\s*done/i.test(rawUnits);
  const sbua =
    cleanVal(f.builtUpAreaSbua) ||
    (getSbuaInSqftString(f) ? `${getSbuaInSqftString(f)} Sft.` : '');

  const sanctionPlan = cleanVal(f.sanctionPlanNo, !!f.sanctionPlanNoNA);
  const siteDev = cleanVal(f.siteDevStatus);
  const civic = cleanVal(f.proximityCivicAmenities);
  const cityDist = cleanVal(f.distanceFromCityCenter);
  const compPct = f.constructionAsOnDateNA
    ? '100% (Completed)'
    : cleanVal(f.completionStagePercent)
      ? `${cleanVal(f.completionStagePercent)}%`
      : '70%';
  const bndMatching = String(f.boundariesMatching || '').trim();

  const sentences: string[] = [];

  const detailsParts: string[] = [];
  if (floorNo) detailsParts.push(`located on ${floorNo}`);
  if (noOfFloors) detailsParts.push(`in a ${noOfFloors} structure`);
  if (rawUnits && !insideVisitNotDone) detailsParts.push(`comprising ${rawUnits} unit(s)`);
  if (address) detailsParts.push(`situated at ${address}`);
  sentences.push(
    `1. The subject property under valuation is a ${propType}${detailsParts.length ? ` (${detailsParts.join(', ')})` : ''}.`
  );

  if (sanctionPlan) {
    sentences.push(`2. Sanctioned building plan has been verified with approval details: ${sanctionPlan}.`);
  } else {
    sentences.push(`2. Approved sanctioned building plan details were not available / marked as NA during verification.`);
  }

  const locParts: string[] = [];
  if (siteDev) locParts.push(`situated in a ${siteDev.toLowerCase()} locality`);
  if (civic) locParts.push(`with proximity to civic amenities/public transport (${civic})`);
  if (cityDist) locParts.push(`at a distance of ${cityDist} from the city center`);
  if (locParts.length > 0) {
    sentences.push(`3. The property is ${locParts.join(', ')}.`);
  }

  const visitObs = insideVisitNotDone
    ? 'Inside inspection of the unit could not be carried out (inside visit not done); observation is based on external/site inspection.'
    : 'Site inspection of the property was carried out on the date of visit.';
  sentences.push(`4. ${visitObs} Present stage of construction is assessed at ${compPct}.`);

  if (bndMatching) {
    if (/not mentioned/i.test(bndMatching)) {
      sentences.push(`5. Boundaries are not mentioned in the agreement for sale (${bndMatching}).`);
    } else {
      sentences.push(`5. Boundaries matching status as compared between agreement and site: ${bndMatching}.`);
    }
  } else {
    sentences.push(`5. Boundary verification status is recorded under the Boundaries schedule.`);
  }

  if (sbua) {
    sentences.push(`6. The valuation has been assessed considering the Super Built-up Area (SBUA) of ${sbua} based on prevailing market rates and site observations.`);
  } else {
    sentences.push(`6. The valuation is assessed on Super Built-up Area (SBUA) basis as per prevailing market enquiry.`);
  }

  return sentences.join('\n');
};

const DECLARATION_CLAUSES = [
  {
    num: 1,
    key: 'declarationClause1',
    defaultText:
      '1. I hereby declare that, I have no direct and indirect interest in the property valued and the information furnished in the report is true and correct to the best of my knowledge of belief.',
  },
  {
    num: 2,
    key: 'declarationClause2',
    defaultText:
      '2. Any additions or alterations after the date of inspection shall not fall under the scope of this report.',
  },
  {
    num: 3,
    key: 'declarationClause3',
    defaultText:
      '3. The legal aspects are not in the scope of evaluation of the property.',
  },
  {
    num: 4,
    key: 'declarationClause4',
    defaultText:
      '4. The Property is identified by the owner before the valuer.This valuation report is prepared without any prejudice and bias to any person or institution.',
  },
  {
    num: 5,
    key: 'declarationClause5',
    defaultText:
      '5. This report has been prepared on basis of verifications in the locality.',
  },
  {
    num: 6,
    key: 'declarationClause6',
    defaultText:
      '6. I am not required to give testimony or appear in court by any reason of this appraisal report, with reference to the property in question.',
  },
] as const;

const FIRM_SIGNATORY_PRESET = 'Er. Satyajit Mohanty (Authorized Signatory)';

const syncSection10Declarations = (target: Record<string, any>) => {
  target.declarationClauses = DECLARATION_CLAUSES.filter(
    c => target[`${c.key}Include`] !== false
  ).map(c => String(target[c.key] || c.defaultText));
};

const STRUCTURED_ADDRESS_FIELDS: Array<{
  key: string;
  label: string;
  placeholder: string;
  isPin?: boolean;
}> = [
  { key: 'addrKhataNo', label: 'Khata No', placeholder: 'e.g. 311/2959' },
  { key: 'addrPlotNo', label: 'Plot No', placeholder: 'e.g. 765/2546' },
  { key: 'addrBuildingName', label: 'Building Name', placeholder: 'e.g. Sai Residency' },
  { key: 'addrFlatNo', label: 'Flat No', placeholder: 'e.g. Flat No. 402' },
  { key: 'addrFloor', label: 'Floor', placeholder: 'e.g. 4th Floor' },
  { key: 'addrUnitSbua', label: 'Unit/SBUA', placeholder: 'e.g. 1159 Sq.ft' },
  { key: 'addrMouza', label: 'Mouza', placeholder: 'e.g. Patia' },
  { key: 'addrTahasil', label: 'Tahasil', placeholder: 'e.g. Bhubaneswar' },
  { key: 'addrPs', label: 'PS', placeholder: 'e.g. Chandrasekharpur' },
  { key: 'addrDist', label: 'Dist', placeholder: 'e.g. Khurda' },
  { key: 'addrState', label: 'State', placeholder: 'e.g. Odisha' },
  { key: 'addrPin', label: '6-digit PIN', placeholder: 'e.g. 751024', isPin: true },
];

const composeStructuredAddress = (f: Record<string, any>): string => {
  const parts: string[] = [];
  for (const cfg of STRUCTURED_ADDRESS_FIELDS) {
    const val = String(f[cfg.key] || '').trim();
    if (val) {
      parts.push(cfg.isPin ? `PIN: ${val}` : `${cfg.label}: ${val}`);
    }
  }
  return parts.join(', ');
};

const formatPreviousValuation = (choice?: string, when?: string, forWhom?: string): string => {
  if (choice !== 'Yes') return 'No';
  const w = (when || '').trim();
  const fw = (forWhom || '').trim();
  if (w && fw) return `Yes (When: ${w}, For Whom: ${fw})`;
  if (w) return `Yes (When: ${w})`;
  if (fw) return `Yes (For Whom: ${fw})`;
  return 'Yes';
};

/** Shared Edit On / Edit Off toggle switch (Default Off / White -> On / Green) */
function EditToggleSwitch({
  checked,
  onToggle,
  disabled,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  disabled: boolean;
}) {
  return (
    <div className="flex items-center gap-1.5 shrink-0 font-normal normal-case tracking-normal">
      <span className={`text-[10px] font-bold uppercase tracking-wider ${checked ? 'text-emerald-700' : 'text-gray-400'}`}>
        {checked ? 'Edit On' : 'Edit Off'}
      </span>
      <button
        type="button"
        onClick={() => onToggle(!checked)}
        disabled={disabled}
        className={`relative inline-flex h-4.5 w-8.5 items-center rounded-full transition-colors duration-200 focus:outline-none ${checked ? 'bg-emerald-500' : 'bg-gray-300'} ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
      >
        <span
          className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform duration-200 shadow ${checked ? 'translate-x-4' : 'translate-x-0.5'}`}
        />
      </button>
    </div>
  );
}

/** Multi-entry Title Case Tag Input supporting single or multiple co-applicants */
function ApplicantTagInput({
  tags,
  onChangeTags,
  disabled,
}: {
  tags: string[];
  onChangeTags: (tags: string[], combined: string) => void;
  disabled: boolean;
}) {
  const [draft, setDraft] = useState('');

  const commitDraft = (raw: string) => {
    const cleaned = toTitleCase(raw).trim();
    if (!cleaned) return;
    const nextTags = [...tags, cleaned];
    setDraft('');
    onChangeTags(nextTags, nextTags.join(', '));
  };

  const removeTag = (index: number) => {
    const nextTags = tags.filter((_, i) => i !== index);
    const combined = [...nextTags, draft.trim()].filter(Boolean).join(', ');
    onChangeTags(nextTags, combined);
  };

  return (
    <div
      className={`w-full min-h-10.5 px-3 py-2 rounded-lg border border-[#dee2e6] bg-white flex flex-wrap items-center gap-2 focus-within:ring-2 focus-within:ring-accent-500/30 focus-within:border-accent-500 transition-all ${disabled ? 'bg-[#f1f3f5] text-[#6c757d]' : ''}`}
    >
      {tags.map((tag, idx) => (
        <span
          key={`${tag}-${idx}`}
          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 border border-emerald-300 text-xs font-semibold"
        >
          <span>{tag}</span>
          {!disabled && (
            <button
              type="button"
              onClick={() => removeTag(idx)}
              className="text-emerald-700 hover:text-red-600 font-bold leading-none cursor-pointer"
              title="Remove applicant"
            >
              Ã—
            </button>
          )}
        </span>
      ))}
      <div className="flex-1 min-w-48 flex items-center gap-2">
        <input
          type="text"
          className="w-full bg-transparent text-sm text-[#212529] focus:outline-none disabled:cursor-not-allowed"
          value={draft}
          onChange={e => {
            const val = toTitleCase(e.target.value);
            setDraft(val);
            const combined = [...tags, val.trim()].filter(Boolean).join(', ');
            onChangeTags(tags, combined);
          }}
          onKeyDown={e => {
            if (e.key === 'Enter' || e.key === ',') {
              e.preventDefault();
              commitDraft(draft);
            } else if (e.key === 'Backspace' && !draft && tags.length > 0) {
              removeTag(tags.length - 1);
            }
          }}
          onBlur={() => commitDraft(draft)}
          disabled={disabled}
          placeholder={
            tags.length === 0
              ? 'Type Applicant / Co-Applicant name & press Enter...'
              : 'Add Co-Applicant name & press Enter...'
          }
        />
        {!disabled && draft.trim().length > 0 && (
          <button
            type="button"
            onMouseDown={e => e.preventDefault()}
            onClick={() => commitDraft(draft)}
            className="px-2 py-0.5 text-[11px] font-semibold bg-emerald-600 hover:bg-emerald-700 text-white rounded cursor-pointer shrink-0"
          >
            + Add
          </button>
        )}
      </div>
    </div>
  );
}

const toTitleCase = (str: string): string =>
  str.replace(/\w\S*/g, txt => txt.charAt(0).toUpperCase() + txt.substring(1).toLowerCase());

const formatContactPerson = (name?: string, mobile?: string): string => {
  const n = (name || '').trim();
  const m = (mobile || '').trim();
  if (n && m) return `${n}, Mob:- ${m}`;
  if (n) return n;
  if (m) return `Mob:- ${m}`;
  return '';
};

const parseContactPerson = (combined?: string): { name: string; mobile: string } => {
  const raw = (combined || '').trim();
  if (!raw || raw.toUpperCase() === 'NA') return { name: '', mobile: '' };
  const mobMatch = raw.match(/(\d{10})/);
  const mobile = mobMatch ? mobMatch[1] : '';
  const name = raw
    .replace(/(?:,\s*)?Mob\s*[:-]*\s*\d*/i, '')
    .replace(/\b\d{10}\b/, '')
    .replace(/[,\s]+$/, '')
    .trim();
  return { name, mobile };
};

/** Shared NA checkbox toggle rendered alongside a Field label */
function NaCheckbox({
  checked,
  onToggle,
  disabled,
}: {
  checked: boolean;
  onToggle: (checked: boolean) => void;
  disabled: boolean;
}) {
  return (
    <label className="flex items-center gap-1.5 cursor-pointer select-none font-normal normal-case tracking-normal ml-2 shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onToggle(e.target.checked)}
        disabled={disabled}
        className="w-3.5 h-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
      />
      <span className="text-[10px] font-bold uppercase text-gray-500 tracking-wider">NA</span>
    </label>
  );
}

/** Shared dropdown with 'Custom' as the last option, optional NA checkbox, and fixed-size custom input below */
function DropdownWithCustomInput({
  label,
  fieldKey,
  options,
  fields,
  handleChange,
  isReadOnly,
  naKey,
  customPlaceholder = 'Enter custom value...',
}: {
  label: React.ReactNode;
  fieldKey: string;
  options: string[];
  fields: Record<string, any>;
  handleChange: (key: string, value: any) => void;
  isReadOnly: boolean;
  naKey?: string;
  customPlaceholder?: string;
}) {
  const isNA = naKey ? !!fields[naKey] : false;
  const dropdownKey = `${fieldKey}Dropdown`;
  const customKey = `${fieldKey}Custom`;
  const currentVal = fields[fieldKey] || '';
  const dropdownVal = isNA
    ? ''
    : fields[dropdownKey] !== undefined
      ? fields[dropdownKey]
      : (!currentVal || currentVal.toUpperCase() === 'NA'
          ? ''
          : options.includes(currentVal)
            ? currentVal
            : 'Custom');
  const isCustom = !isNA && dropdownVal === 'Custom';
  const customInputVal = fields[customKey] !== undefined
    ? fields[customKey]
    : (options.includes(currentVal) || currentVal.toUpperCase() === 'NA' ? '' : currentVal);

  const labelNode = naKey ? (
    <>
      <span>{label}</span>
      <NaCheckbox
        checked={isNA}
        onToggle={checked => {
          handleChange(naKey, checked);
          if (checked) {
            handleChange(dropdownKey, '');
            handleChange(customKey, '');
            handleChange(fieldKey, 'NA');
          } else {
            handleChange(fieldKey, '');
          }
        }}
        disabled={isReadOnly}
      />
    </>
  ) : (
    label
  );

  return (
    <Field label={labelNode}>
      <div>
        <select
          className={selectCls}
          value={dropdownVal}
          onChange={e => {
            const v = e.target.value;
            handleChange(dropdownKey, v);
            if (v === 'Custom') {
              handleChange(fieldKey, fields[customKey] || '');
            } else {
              handleChange(customKey, '');
              handleChange(fieldKey, v);
            }
          }}
          disabled={isReadOnly || isNA}
        >
          <option value="">{isNA ? 'NA' : 'Select'}</option>
          {options.map(opt => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
          <option value="Custom">Custom</option>
        </select>
        {isCustom && (
          <input
            type="text"
            className={`${inputCls} mt-2`}
            value={customInputVal || ''}
            onChange={e => {
              handleChange(customKey, e.target.value);
              handleChange(fieldKey, e.target.value);
            }}
            disabled={isReadOnly || isNA}
            placeholder={customPlaceholder}
          />
        )}
      </div>
    </Field>
  );
}

/** Shared integer stepper input with minimum bound and optional NA checkbox */
function IntegerStepperInput({
  label,
  fieldKey,
  naKey,
  min,
  fields,
  handleChange,
  isReadOnly,
  placeholder,
}: {
  label: string;
  fieldKey: string;
  naKey: string;
  min: number;
  fields: Record<string, any>;
  handleChange: (key: string, value: any) => void;
  isReadOnly: boolean;
  placeholder?: string;
}) {
  const isNA = !!fields[naKey];
  const rawVal = isNA ? '' : String(fields[fieldKey] ?? '');
  const numericVal = parseInt(rawVal, 10);
  const hasNum = !isNaN(numericVal);

  const stepBy = (delta: number) => {
    const base = hasNum ? numericVal : min;
    const next = Math.max(min, base + delta);
    handleChange(fieldKey, String(next));
  };

  return (
    <Field
      label={
        <>
          <span>{label}</span>
          <NaCheckbox
            checked={isNA}
            onToggle={checked => {
              handleChange(naKey, checked);
              handleChange(fieldKey, checked ? 'NA' : '');
            }}
            disabled={isReadOnly}
          />
        </>
      }
    >
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={() => stepBy(-1)}
          disabled={isReadOnly || isNA || (hasNum && numericVal <= min)}
          className="h-10.5 w-10 rounded-lg border border-[#dee2e6] bg-white hover:bg-slate-100 text-slate-700 font-bold text-base disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
          aria-label={`Decrease ${label}`}
        >
          -
        </button>
        <input
          type="text"
          inputMode="numeric"
          className={`${inputCls} text-center font-semibold`}
          value={isNA ? 'NA' : rawVal}
          onChange={e => handleChange(fieldKey, sanitizePositiveInt(e.target.value))}
          onBlur={() => {
            if (!isNA && rawVal !== '') {
              const n = parseInt(rawVal, 10);
              if (isNaN(n) || n < min) handleChange(fieldKey, String(min));
            }
          }}
          disabled={isReadOnly || isNA}
          placeholder={placeholder}
        />
        <button
          type="button"
          onClick={() => stepBy(1)}
          disabled={isReadOnly || isNA}
          className="h-10.5 w-10 rounded-lg border border-[#dee2e6] bg-white hover:bg-slate-100 text-slate-700 font-bold text-base disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer shrink-0 transition-colors"
          aria-label={`Increase ${label}`}
        >
          +
        </button>
      </div>
    </Field>
  );
}

/** Shared Deviation cell input with Edit toggle (Off/White/Lock -> On/Green) and exact tooltip */
function SetbackDeviationInput({
  value,
  editOn,
  onToggleEdit,
  onChangeValue,
  isReadOnly,
}: {
  value: string;
  editOn: boolean;
  onToggleEdit: (next: boolean) => void;
  onChangeValue: (val: string) => void;
  isReadOnly: boolean;
}) {
  const hoverTooltip = '>>Auto calculating from [Actual at site - As per plan/ Bye laws]<<';
  return (
    <div className="space-y-1.5 min-w-44">
      <div className="flex justify-end">
        <EditToggleSwitch checked={editOn} onToggle={onToggleEdit} disabled={isReadOnly} />
      </div>
      <div className="relative" title={!editOn ? hoverTooltip : undefined}>
        <input
          type="text"
          className={`${inputCls} pr-9 text-xs ${
            editOn
              ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-medium'
              : '!bg-white text-gray-700 cursor-not-allowed'
          }`}
          value={value}
          onChange={e => onChangeValue(e.target.value)}
          disabled={isReadOnly}
          readOnly={!editOn}
          placeholder="Deviation"
          title={!editOn ? hoverTooltip : undefined}
        />
        {!editOn && (
          <div
            className="absolute inset-y-0 right-0 flex items-center pr-2.5 cursor-help"
            title={hoverTooltip}
          >
            <Lock className="w-3.5 h-3.5 text-emerald-700" />
          </div>
        )}
      </div>
    </div>
  );
}

/** Shared Setback Remarks control (Dropdown + Custom input below + NA checkbox storing "N.A") */
function SetbackRemarksControl({
  value,
  dropdownVal,
  customVal,
  isNA,
  onChangeDropdown,
  onChangeCustom,
  onToggleNA,
  isReadOnly,
}: {
  value: string;
  dropdownVal: string | undefined;
  customVal: string | undefined;
  isNA: boolean;
  onChangeDropdown: (val: string) => void;
  onChangeCustom: (val: string) => void;
  onToggleNA: (checked: boolean) => void;
  isReadOnly: boolean;
}) {
  const effectiveDropdown = isNA
    ? ''
    : dropdownVal !== undefined
      ? dropdownVal
      : (!value || isNaLike(value)
          ? ''
          : SETBACK_REMARKS_OPTIONS.includes(value)
            ? value
            : 'Custom');
  const isCustom = !isNA && effectiveDropdown === 'Custom';
  const effectiveCustom = customVal !== undefined
    ? customVal
    : (SETBACK_REMARKS_OPTIONS.includes(value) || isNaLike(value) ? '' : value);

  return (
    <div className="space-y-1.5 min-w-44">
      <div className="flex justify-end">
        <NaCheckbox checked={isNA} onToggle={onToggleNA} disabled={isReadOnly} />
      </div>
      <select
        className={`${selectCls} text-xs`}
        value={effectiveDropdown}
        onChange={e => onChangeDropdown(e.target.value)}
        disabled={isReadOnly || isNA}
      >
        <option value="">{isNA ? 'N.A' : 'Select'}</option>
        {SETBACK_REMARKS_OPTIONS.map(opt => (
          <option key={opt} value={opt}>{opt}</option>
        ))}
        <option value="Custom">Custom</option>
      </select>
      {isCustom && (
        <input
          type="text"
          className={`${inputCls} text-xs`}
          value={effectiveCustom}
          onChange={e => onChangeCustom(e.target.value)}
          disabled={isReadOnly || isNA}
          placeholder="Enter custom remark..."
        />
      )}
    </div>
  );
}

/** Shared Floor Wise Area cell control supporting per-cell NA and Subject Floor prefill/edit toggle */
function FloorWiseCellControl({
  rowType,
  col,
  cell,
  isSubjectFloor,
  sbuaSqft,
  onUpdateCell,
  isReadOnly,
}: {
  rowType: 'perm' | 'const';
  col: FloorAreaColumn;
  cell: FloorAreaCellValues;
  isSubjectFloor: boolean;
  sbuaSqft: string;
  onUpdateCell: (patch: Partial<FloorAreaCellValues>) => void;
  isReadOnly: boolean;
}) {
  const isNA = rowType === 'perm' ? !!cell.permNA : !!cell.constNA;
  const editOn = rowType === 'perm' ? !!cell.permEditOn : !!cell.constEditOn;
  const storedVal = rowType === 'perm' ? (cell.perm || '') : (cell.const || '');
  const isAutoPrefilled = isSubjectFloor && !isNA && !editOn;
  const isGreenEditable = isSubjectFloor && !isNA && editOn;
  const hoverTooltip = '>>Prefill from section 5, "Built up area(SBUA)"<<';
  const displayVal = isNA
    ? 'NA'
    : isAutoPrefilled
      ? sbuaSqft
      : storedVal;

  return (
    <div className="space-y-1.5 min-w-36">
      <div className="flex items-center justify-between gap-2">
        <NaCheckbox
          checked={isNA}
          onToggle={checked => {
            if (rowType === 'perm') {
              onUpdateCell({
                permNA: checked,
                perm: checked ? 'NA' : (!cell.permEditOn && isSubjectFloor ? sbuaSqft : ''),
              });
            } else {
              onUpdateCell({
                constNA: checked,
                const: checked ? 'NA' : (!cell.constEditOn && isSubjectFloor ? sbuaSqft : ''),
              });
            }
          }}
          disabled={isReadOnly}
        />
        {isSubjectFloor && (
          <EditToggleSwitch
            checked={editOn}
            onToggle={nextEdit => {
              if (rowType === 'perm') {
                onUpdateCell({
                  permEditOn: nextEdit,
                  perm: nextEdit ? (displayVal === 'NA' ? '' : displayVal) : sbuaSqft,
                });
              } else {
                onUpdateCell({
                  constEditOn: nextEdit,
                  const: nextEdit ? (displayVal === 'NA' ? '' : displayVal) : sbuaSqft,
                });
              }
            }}
            disabled={isReadOnly || isNA}
          />
        )}
      </div>

      <div className="relative" title={isAutoPrefilled ? hoverTooltip : undefined}>
        <input
          type="text"
          inputMode="decimal"
          className={`${inputCls} text-xs ${!isNA ? (isAutoPrefilled ? 'pr-16' : 'pr-10') : ''} ${
            isAutoPrefilled
              ? '!bg-white text-gray-700 cursor-not-allowed'
              : isGreenEditable
                ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold'
                : ''
          }`}
          value={displayVal}
          onChange={e => {
            const cleaned = sanitizePositiveFloat(e.target.value);
            onUpdateCell(rowType === 'perm' ? { perm: cleaned } : { const: cleaned });
          }}
          disabled={isReadOnly || isNA}
          readOnly={isAutoPrefilled}
          placeholder={isSubjectFloor && sbuaSqft ? sbuaSqft : 'sqft'}
          title={isAutoPrefilled ? hoverTooltip : undefined}
        />
        {!isNA && (
          <div className="absolute inset-y-0 right-0 flex items-center gap-1 pr-2.5">
            <span className="text-[10px] font-semibold text-slate-400 pointer-events-none">sqft</span>
            {isAutoPrefilled && (
              <span className="cursor-help flex items-center" title={hoverTooltip}>
                <Lock className="w-3.5 h-3.5 text-emerald-700" />
              </span>
            )}
          </div>
        )}
      </div>
      {isSubjectFloor && (
        <div className="text-[10px] font-semibold text-fuchsia-700">
          Subject floor ({col.label})
        </div>
      )}
    </div>
  );
}

/** Shared input with Edit Toggle (Default Off/White/Lock -> On/Green), exact tooltip, optional prefix/suffix */
function LockedToggleInput({
  value,
  editOn,
  onToggleEdit,
  onChangeValue,
  hoverTooltip,
  rowDisabled = false,
  isReadOnly,
  isCurrency = false,
  formatLockedAsIndian = false,
  placeholder = '',
  sanitize = (v: string) => v,
  inputMode = 'decimal',
  minWidthClass = 'min-w-40',
}: {
  value: string;
  editOn: boolean;
  onToggleEdit: (next: boolean) => void;
  onChangeValue: (val: string) => void;
  hoverTooltip: string;
  rowDisabled?: boolean;
  isReadOnly: boolean;
  isCurrency?: boolean;
  formatLockedAsIndian?: boolean;
  placeholder?: string;
  sanitize?: (v: string) => string;
  inputMode?: 'text' | 'decimal' | 'numeric';
  minWidthClass?: string;
}) {
  const isLocked = !rowDisabled && !editOn;
  const isGreen = !rowDisabled && editOn;
  const isNumericVal = parsePositiveFloatOrNull(value) !== null;
  const showCurrencySymbol = isCurrency && !rowDisabled && isNumericVal;
  const displayValue = rowDisabled
    ? (value || 'NA')
    : isLocked && formatLockedAsIndian && isNumericVal
      ? formatIndianNumberStr(value)
      : value;

  return (
    <div className={`space-y-1.5 ${minWidthClass}`}>
      <div className="flex justify-end">
        <EditToggleSwitch
          checked={editOn}
          onToggle={onToggleEdit}
          disabled={isReadOnly || rowDisabled}
        />
      </div>
      <div className="relative flex items-center" title={isLocked ? hoverTooltip : undefined}>
        {showCurrencySymbol && (
          <span className="absolute left-3 text-xs font-semibold text-slate-500 pointer-events-none">
            â‚¹
          </span>
        )}
        <input
          type="text"
          inputMode={inputMode}
          className={`${inputCls} text-xs ${showCurrencySymbol ? 'pl-7' : ''} ${isLocked ? 'pr-9' : ''} ${
            rowDisabled
              ? 'bg-[#f1f3f5] text-[#6c757d] cursor-not-allowed'
              : isLocked
                ? '!bg-white text-gray-700 cursor-not-allowed font-medium'
                : isGreen
                  ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold'
                  : ''
          }`}
          value={displayValue}
          onChange={e => onChangeValue(sanitize(e.target.value))}
          disabled={isReadOnly || rowDisabled}
          readOnly={isLocked}
          placeholder={placeholder}
          title={isLocked ? hoverTooltip : undefined}
        />
        {isLocked && (
          <div
            className="absolute inset-y-0 right-0 flex items-center pr-2.5 cursor-help"
            title={hoverTooltip}
          >
            <Lock className="w-3.5 h-3.5 text-emerald-700" />
          </div>
        )}
      </div>
    </div>
  );
}

export const SHRIRAM_FINANCE_CONFIG: BankConfig = {
  bankId: 'SHRIRAM FINANCE',
  subTemplateId: '',
  displayName: 'Shriram Finance Ltd',
  defaultValues: {
    purpose: 'Standard Valuation / NPA / Retail & Commercial Housing',
  },
};

export interface ShriramFinanceProps extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
  onResetWizard?: () => void;
}

export default function ShriramFinance({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  onResetWizard,
}: ShriramFinanceProps) {
  const router = useRouter();
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [uploading, setUploading] = useState<string | boolean>(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [showBucketModal, setShowBucketModal] = useState(false);

  const navSections: NavItem[] = [
    { id: 'sec-cover', title: 'Cover Page Details' },
    { id: 'sec-valuation-report', title: 'VALUATION REPORT' },
    { id: 'sec-basic-details', title: 'BASIC DETAILS' },
    { id: 'sec-sanction', title: 'Sanction Plan & Approvals' },
    { id: 'sec-property-details', title: 'PROPERTY DETAILS' },
    { id: 'sec-sanction-approval', title: 'SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS' },
    { id: 'sec-valuation', title: 'VALUATION' },
    { id: 'sec-boundaries', title: 'BOUNDARIES' },
    { id: 'sec-remarks', title: 'Remarks:-' },
    { id: 'sec-declaration', title: 'Declaration:-' },
    { id: 'sec-documents', title: 'Documents' },
    { id: 'sec-maps', title: 'Maps' },
    { id: 'sec-photographs', title: 'Photographs' },
  ];

  const earliestVisit = useMemo(() => {
    return getEarliestFieldVisit(bucketImages, prefill);
  }, [bucketImages, prefill]);

  // Initial Fields with smart prefill fallback
  const [fields, setFields] = useState<Record<string, any>>(() => {
    const d = { ...(rawInitialFields || {}), refNo: rawInitialFields?.refNo || projectCode || '' };
    const p = (prefill || {}) as any;

    // Section 1: Cover Page Details (isolated cover* keys â€” independent from Arka & Sections 2-10)
    if (!Array.isArray(d.coverPropertyOwners) || d.coverPropertyOwners.length === 0) {
      d.coverPropertyOwners = [{ name: '', relationship: 'S/O', relativeName: '' }];
    }
    if (d.coverAddressOfTheProperty === undefined) d.coverAddressOfTheProperty = '';
    if (d.coverMarketValue100 === undefined) d.coverMarketValue100 = '';
    if (d.coverPresentMarketValue === undefined) d.coverPresentMarketValue = '';
    if (d.coverRealizableValue === undefined) d.coverRealizableValue = '';
    if (d.coverDistressSaleValue === undefined) d.coverDistressSaleValue = '';
    if (d.coverEnableValueEdit === undefined) d.coverEnableValueEdit = false;
    if (d.coverPurposeOfValuationDropdown === undefined) d.coverPurposeOfValuationDropdown = 'default';
    if (d.coverPurposeOfValuation === undefined) d.coverPurposeOfValuation = DEFAULT_COVER_PURPOSE;
    if (d.coverPreparedByCompany === undefined) d.coverPreparedByCompany = 'S MOHANTY ASSOCIATES';
    if (d.coverPreparedByDesignation === undefined) {
      d.coverPreparedByDesignation = 'EMPANELLED VALUER & CHARTERED ENGINEER';
    }
    if (d.coverPreparedByPlotNo === undefined) {
      d.coverPreparedByPlotNo = 'Plot no-859/2494/3232 & 858/2493/3295';
    }
    if (d.coverPreparedByStreet === undefined) d.coverPreparedByStreet = 'Shiv Nagar Tankapani Road';
    if (d.coverPreparedByCity === undefined) d.coverPreparedByCity = 'Bhubaneswar';
    if (d.coverPreparedByState === undefined) d.coverPreparedByState = 'Odisha';
    if (d.coverPreparedByPinCode === undefined) d.coverPreparedByPinCode = '751018';
    if (d.coverPreparedByPhone === undefined) d.coverPreparedByPhone = '06742381145';
    if (d.coverPreparedByMobile === undefined) d.coverPreparedByMobile = '9937023855/9437074855';
    if (d.coverDateOfReport === undefined) d.coverDateOfReport = '';

    // Header & Meta Details (Section 2: VALUATION REPORT)
    if (!d.branchName) d.branchName = 'Bhubaneswar';
    if (!d.typeOfCase) d.typeOfCase = 'NPA';
    if (d.typeOfCaseDropdown === undefined) {
      if (TYPE_OF_CASE_OPTIONS.includes(d.typeOfCase)) {
        d.typeOfCaseDropdown = d.typeOfCase;
      } else {
        d.typeOfCaseDropdown = 'Custom';
        if (d.typeOfCaseCustom === undefined) d.typeOfCaseCustom = d.typeOfCase;
      }
    }
    if (!d.valuerName) d.valuerName = 'Er. Satyajit Mohanty';
    if (d.valuerNameDropdown === undefined) {
      if (VALUER_NAME_OPTIONS.includes(d.valuerName)) {
        d.valuerNameDropdown = d.valuerName;
      } else {
        d.valuerNameDropdown = 'Custom';
        if (d.valuerNameCustom === undefined) d.valuerNameCustom = d.valuerName;
      }
    }
    d.dateOfVisit = d.dateOfVisit
      ? formatReportDate(d.dateOfVisit, '')
      : (earliestVisit ? formatReportDate(earliestVisit.date) : formatReportDate(new Date()));
    d.dateOfReport = d.dateOfReport
      ? formatReportDate(d.dateOfReport, formatReportDate(new Date()))
      : formatReportDate(new Date());

    if (d.shriramCaseRefNoNA === undefined) {
      d.shriramCaseRefNoNA = String(d.shriramCaseRefNo || '').trim().toUpperCase() === 'NA';
    }
    if (d.shriramCaseRefNo === undefined) {
      d.shriramCaseRefNo = d.shriramCaseRefNoNA ? 'NA' : '';
    }

    if (d.contactPersonInspectionNA === undefined) {
      d.contactPersonInspectionNA = String(d.contactPersonInspection || '').trim().toUpperCase() === 'NA';
    }
    if (d.contactPersonInspectionNA) {
      d.contactPersonName = 'NA';
      d.contactPersonMobile = 'NA';
      d.contactPersonInspection = 'NA';
    } else {
      if (d.contactPersonName === undefined && d.contactPersonMobile === undefined) {
        if (d.contactPersonInspection) {
          const parsed = parseContactPerson(d.contactPersonInspection);
          d.contactPersonName = parsed.name;
          d.contactPersonMobile = parsed.mobile;
        } else {
          d.contactPersonName = (p.contactName || '').trim();
          d.contactPersonMobile = String(p.contactPhone || '').replace(/\D/g, '').slice(0, 10);
        }
      } else {
        if (d.contactPersonName === undefined) d.contactPersonName = '';
        if (d.contactPersonMobile === undefined) d.contactPersonMobile = '';
      }
      if (!d.contactPersonInspection) {
        d.contactPersonInspection = formatContactPerson(d.contactPersonName, d.contactPersonMobile);
      }
    }

    // Section 3: BASIC DETAILS
    if (!d.applicantName) d.applicantName = toTitleCase(p.applicantName || '');
    if (!Array.isArray(d.applicantNames)) {
      d.applicantNames = d.applicantName
        ? String(d.applicantName)
            .split(',')
            .map((s: string) => toTitleCase(s).trim())
            .filter(Boolean)
        : [];
    }
    if (!d.propertyType) d.propertyType = 'Residential Flat';
    if (d.propertyTypeDropdown === undefined) {
      if (TYPE_OF_PROPERTY_OPTIONS.includes(d.propertyType)) {
        d.propertyTypeDropdown = d.propertyType;
      } else {
        d.propertyTypeDropdown = 'Custom';
        if (d.propertyTypeCustom === undefined) d.propertyTypeCustom = d.propertyType;
      }
    }

    if (!d.currentUsage) d.currentUsage = 'Vacant';
    if (d.currentUsageDropdown === undefined) {
      if (CURRENT_USAGE_OPTIONS.includes(d.currentUsage)) {
        d.currentUsageDropdown = d.currentUsage;
      } else {
        d.currentUsageDropdown = 'Custom';
        if (d.currentUsageCustom === undefined) d.currentUsageCustom = d.currentUsage;
      }
    }

    if (!d.addressAtSite) d.addressAtSite = p.propertyAddress || '';
    if (d.sameAsAddressAtSite === undefined) {
      if (d.addressAsPerDocument && d.addressAtSite && d.addressAsPerDocument.trim() !== d.addressAtSite.trim()) {
        d.sameAsAddressAtSite = false;
        if (d.addressAsPerDocumentEditOn === undefined) d.addressAsPerDocumentEditOn = true;
      } else {
        d.sameAsAddressAtSite = true;
        if (d.addressAsPerDocumentEditOn === undefined) d.addressAsPerDocumentEditOn = false;
      }
    }
    if (d.sameAsAddressAtSite !== false && !d.addressAsPerDocumentEditOn) {
      d.addressAsPerDocument = d.addressAtSite;
    } else if (!d.addressAsPerDocument) {
      d.addressAsPerDocument = d.addressAtSite;
    }

    if (!d.previousValuation) d.previousValuation = 'No';
    if (d.previousValuationChoice === undefined) {
      const pv = String(d.previousValuation || '').trim();
      if (/^yes/i.test(pv)) {
        d.previousValuationChoice = 'Yes';
        const whenMatch = pv.match(/When:\s*([^,)]+)/i);
        const whomMatch = pv.match(/For Whom:\s*([^)]+)/i);
        if (whenMatch && d.previousValuationWhen === undefined) d.previousValuationWhen = whenMatch[1].trim();
        if (whomMatch && d.previousValuationForWhom === undefined) d.previousValuationForWhom = whomMatch[1].trim();
      } else {
        d.previousValuationChoice = 'No';
      }
    }

    // 2. Surrounding & Locality Details
    if (!d.localityType) d.localityType = 'Residential';
    if (!d.localityClass) d.localityClass = 'Middle Class';
    if (!d.siteDevStatus) d.siteDevStatus = 'Developed';
    if (!d.proximityCivicAmenities) d.proximityCivicAmenities = '';
    if (!d.railwayStationDistance) d.railwayStationDistance = '';
    if (!d.busStopDistance) d.busStopDistance = '';
    if (!d.vicinityLandmark) d.vicinityLandmark = p.nearestLandmark || '';
    if (!d.distanceFromCityCenter) d.distanceFromCityCenter = '';
    if (!d.approachRoad) d.approachRoad = '';

    // Section 5: PROPERTY DETAILS
    const autoVacantOcc = (d.currentUsage || 'Vacant') === 'Vacant' ? 'Vacant' : 'Occupied';
    if (d.occupancyStatusEditOn === undefined) d.occupancyStatusEditOn = false;
    if (!d.occupancyStatusEditOn) {
      d.occupancyStatus = autoVacantOcc;
    } else if (!d.occupancyStatus) {
      d.occupancyStatus = autoVacantOcc;
    }

    if (d.occupantNameEditOn === undefined) d.occupantNameEditOn = false;
    if (d.occupantNameNA === undefined) {
      d.occupantNameNA = String(d.occupantName || '').trim().toUpperCase() === 'NA';
    }
    if (d.occupantNameNA) {
      d.occupantName = 'NA';
    } else if (d.occupancyStatus === 'Vacant' && !d.occupantNameEditOn) {
      d.occupantName = 'NA(Vacant)';
    } else if (!d.occupantName) {
      d.occupantName = '';
    }

    if (d.occupantRelationNA === undefined) {
      d.occupantRelationNA = String(d.occupantRelation || '').trim().toUpperCase() === 'NA';
    }
    if (!d.occupantRelation) d.occupantRelation = '';
    if (d.occupantRelationDropdown === undefined && d.occupantRelation && !d.occupantRelationNA) {
      if (RELATION_WITH_APPLICANT_OPTIONS.includes(d.occupantRelation)) {
        d.occupantRelationDropdown = d.occupantRelation;
      } else {
        d.occupantRelationDropdown = 'Custom';
        if (d.occupantRelationCustom === undefined) d.occupantRelationCustom = d.occupantRelation;
      }
    }

    if (!d.propertyDemarcation) d.propertyDemarcation = 'Yes';
    if (d.propertyIdentifiedThroughEditOn === undefined) d.propertyIdentifiedThroughEditOn = false;
    if (!d.propertyIdentifiedThroughEditOn) {
      d.propertyIdentifiedThrough = d.contactPersonInspection || '';
    } else if (!d.propertyIdentifiedThrough) {
      d.propertyIdentifiedThrough = d.contactPersonInspection || '';
    }

    if (!d.structureType) d.structureType = 'RCC framed structure';
    if (d.structureTypeDropdown === undefined) {
      if (TYPE_OF_STRUCTURE_OPTIONS.includes(d.structureType)) {
        d.structureTypeDropdown = d.structureType;
      } else {
        d.structureTypeDropdown = 'Custom';
        if (d.structureTypeCustom === undefined) d.structureTypeCustom = d.structureType;
      }
    }

    if (d.plotAreaUds === undefined) d.plotAreaUds = 'NA';
    if (d.plotAreaUdsNA === undefined) {
      d.plotAreaUdsNA = String(d.plotAreaUds || '').trim().toUpperCase() === 'NA';
    }
    if (d.plotAreaUdsValue === undefined && d.plotAreaUdsUnit === undefined) {
      const parsedUds = parseNumericAndUnit(d.plotAreaUds, 'sqft', u => {
        const lower = u.toLowerCase();
        if (lower.includes('sqmt') || lower.includes('sq.m') || lower.includes('m2')) return 'sqmt';
        if (lower.includes('dec')) return 'Decimal';
        return 'sqft';
      });
      d.plotAreaUdsValue = parsedUds.value;
      d.plotAreaUdsUnit = parsedUds.unit;
    } else if (!d.plotAreaUdsUnit) {
      d.plotAreaUdsUnit = 'sqft';
    }

    if (d.noOfBlocksNA === undefined) {
      d.noOfBlocksNA = String(d.noOfBlocks || '').trim().toUpperCase() === 'NA';
    }
    if (!d.noOfBlocks) d.noOfBlocks = d.noOfBlocksNA ? 'NA' : '1';

    if (d.noOfUnits === undefined) d.noOfUnits = '';
    if (d.noOfUnitsNA === undefined) {
      d.noOfUnitsNA = String(d.noOfUnits || '').trim().toUpperCase() === 'NA';
    }
    if (d.noOfUnitsInsideVisitNotDone === undefined) {
      d.noOfUnitsInsideVisitNotDone = /inside\s*visit\s*not\s*done/i.test(String(d.noOfUnits || ''));
    }

    if (d.noOfFloorsNA === undefined) {
      d.noOfFloorsNA = String(d.noOfFloors || '').trim().toUpperCase() === 'NA';
    }
    if (!d.noOfFloors) d.noOfFloors = '';
    if (d.noOfFloorsDropdown === undefined && d.noOfFloors && !d.noOfFloorsNA) {
      if (NO_OF_FLOORS_OPTIONS.includes(d.noOfFloors)) {
        d.noOfFloorsDropdown = d.noOfFloors;
      } else {
        d.noOfFloorsDropdown = 'Custom';
        if (d.noOfFloorsCustom === undefined) d.noOfFloorsCustom = d.noOfFloors;
      }
    }

    if (d.noOfLiftsNA === undefined) {
      d.noOfLiftsNA = String(d.noOfLifts || '').trim().toUpperCase() === 'NA';
    }
    if (d.noOfLifts === undefined) d.noOfLifts = '';

    if (d.floorNoNA === undefined) {
      d.floorNoNA = String(d.floorNo || '').trim().toUpperCase() === 'NA';
    }
    if (!d.floorNo) d.floorNo = '';
    if (d.floorNoDropdown === undefined && d.floorNo && !d.floorNoNA) {
      if (FLOOR_NO_OPTIONS.includes(d.floorNo)) {
        d.floorNoDropdown = d.floorNo;
      } else {
        d.floorNoDropdown = 'Custom';
        if (d.floorNoCustom === undefined) d.floorNoCustom = d.floorNo;
      }
    }

    if (d.noOfRoomsNA === undefined) {
      d.noOfRoomsNA = String(d.noOfRooms || '').trim().toUpperCase() === 'NA';
    }
    if (!d.noOfRooms) d.noOfRooms = '';
    if (d.noOfRoomsDropdown === undefined && d.noOfRooms && !d.noOfRoomsNA) {
      if (NO_OF_ROOMS_OPTIONS.includes(d.noOfRooms)) {
        d.noOfRoomsDropdown = d.noOfRooms;
      } else {
        d.noOfRoomsDropdown = 'Custom';
        if (d.noOfRoomsCustom === undefined) d.noOfRoomsCustom = d.noOfRooms;
      }
    }

    if (!d.builtUpAreaSbua) d.builtUpAreaSbua = '';
    if (d.builtUpAreaSbuaValue === undefined && d.builtUpAreaSbuaUnit === undefined) {
      const parsedSbua = parseNumericAndUnit(d.builtUpAreaSbua, 'Sft.', u => {
        const lower = u.toLowerCase();
        if (lower.includes('sqmt') || lower.includes('sq.m') || lower.includes('m2')) return 'Sq.mt.';
        return 'Sft.';
      });
      d.builtUpAreaSbuaValue = parsedSbua.value;
      d.builtUpAreaSbuaUnit = parsedSbua.unit;
    } else if (!d.builtUpAreaSbuaUnit) {
      d.builtUpAreaSbuaUnit = 'Sft.';
    }

    if (!d.carpetArea) d.carpetArea = '';
    if (d.carpetAreaNA === undefined) {
      d.carpetAreaNA = String(d.carpetArea || '').trim().toUpperCase() === 'NA';
    }
    if (d.carpetAreaValue === undefined) {
      d.carpetAreaValue = d.carpetAreaNA
        ? ''
        : parseNumericAndUnit(d.carpetArea, 'sqft', () => 'sqft').value;
    }

    if (d.viewRemarks === undefined) d.viewRemarks = 'NA';
    if (d.viewRemarksNA === undefined) {
      d.viewRemarksNA = String(d.viewRemarks || '').trim().toUpperCase() === 'NA';
    }

    if (!d.constructionQualityExterior) d.constructionQualityExterior = 'Good';
    if (/^average$/i.test(String(d.constructionQualityExterior).trim())) {
      d.constructionQualityExterior = 'Avg.';
    }
    if (!d.constructionQualityInterior) d.constructionQualityInterior = 'Good';
    if (/^average$/i.test(String(d.constructionQualityInterior).trim())) {
      d.constructionQualityInterior = 'Avg.';
    }
    if (d.constructionQualityInteriorNA === undefined) {
      d.constructionQualityInteriorNA = String(d.constructionQualityInterior || '').trim().toUpperCase() === 'NA';
    }

    if (d.propertyAge === undefined) d.propertyAge = 'Under construction';
    if (d.propertyAgeNA === undefined) {
      d.propertyAgeNA = String(d.propertyAge || '').trim().toUpperCase() === 'NA';
    }
    if (d.propertyAgeUnderConstruction === undefined) {
      d.propertyAgeUnderConstruction = /under\s*construction/i.test(String(d.propertyAge || ''));
    }
    if (d.propertyAgeYears === undefined) {
      d.propertyAgeYears = (d.propertyAgeNA || d.propertyAgeUnderConstruction)
        ? ''
        : parseNumericAndUnit(d.propertyAge, 'Years', () => 'Years').value;
    }

    if (d.residualLife === undefined) d.residualLife = '60-Years';
    if (d.residualLifeNA === undefined) {
      d.residualLifeNA = String(d.residualLife || '').trim().toUpperCase() === 'NA';
    }
    if (d.residualLifeValue === undefined) {
      d.residualLifeValue = d.residualLifeNA
        ? ''
        : parseNumericAndUnit(d.residualLife, 'Years', () => 'Years').value;
    }

    // Section 6: SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS
    if (d.sanctionPlanNo === undefined) d.sanctionPlanNo = '';
    if (d.sanctionPlanNoNA === undefined) {
      d.sanctionPlanNoNA = String(d.sanctionPlanNo || '').trim().toUpperCase() === 'NA';
    }

    if (!d.ownershipType) {
      d.ownershipType = 'Freehold';
    } else if (/^leasehold$/i.test(String(d.ownershipType).trim())) {
      d.ownershipType = 'Leasehold';
    } else {
      d.ownershipType = 'Freehold';
    }

    if (d.documentsVerified === undefined) {
      d.documentsVerified = 'Copy of Agreement for sale & Allotment letter';
    }
    if (d.documentsVerifiedList === undefined) {
      const parsedDocs = parseDocumentsVerified(d.documentsVerified);
      d.documentsVerifiedList = parsedDocs.selected;
      if (d.documentsVerifiedCustomChecked === undefined) {
        d.documentsVerifiedCustomChecked = parsedDocs.customChecked;
      }
      if (d.documentsVerifiedCustom === undefined) {
        d.documentsVerifiedCustom = parsedDocs.customText;
      }
    }

    if (d.withinMunicipalLimits === undefined) {
      d.withinMunicipalLimits = 'No(Within BDA limit)';
    }
    if (d.withinMunicipalLimitsChoice === undefined || d.withinMunicipalLimitsNote === undefined) {
      const parsedMunicipal = parseWithinMunicipalLimits(d.withinMunicipalLimits);
      if (d.withinMunicipalLimitsChoice === undefined) {
        d.withinMunicipalLimitsChoice = parsedMunicipal.choice;
      }
      if (d.withinMunicipalLimitsNote === undefined) {
        d.withinMunicipalLimitsNote = parsedMunicipal.note;
      }
    }

    if (!d.permissibleUsage) d.permissibleUsage = 'Residential';
    if (d.permissibleUsageDropdown === undefined) {
      if (PERMISSIBLE_USAGE_OPTIONS.includes(d.permissibleUsage)) {
        d.permissibleUsageDropdown = d.permissibleUsage;
      } else {
        d.permissibleUsageDropdown = 'Custom';
        if (d.permissibleUsageCustom === undefined) d.permissibleUsageCustom = d.permissibleUsage;
      }
    }

    // Table 6.2: 19. Setbacks
    if (d.setbacksMergeDevAndRemarks === undefined) d.setbacksMergeDevAndRemarks = false;
    if (d.setbacksMergedDevEditOn === undefined) d.setbacksMergedDevEditOn = false;

    for (const row of SETBACK_ROWS) {
      const pKey = `${row.prefix}Plan`;
      const sKey = `${row.prefix}Site`;
      const dKey = `${row.prefix}Dev`;
      const rKey = `${row.prefix}Remarks`;

      if (d[pKey] === undefined) d[pKey] = 'N.A';
      if (d[sKey] === undefined) d[sKey] = 'N.A';
      if (d[`${pKey}NA`] === undefined) d[`${pKey}NA`] = isNaLike(d[pKey]);
      if (d[`${sKey}NA`] === undefined) d[`${sKey}NA`] = isNaLike(d[sKey]);
      if (d[`${dKey}EditOn`] === undefined) d[`${dKey}EditOn`] = false;

      if (!d[`${dKey}EditOn`]) {
        const autoDev = computeSetbackDeviation(d[pKey], !!d[`${pKey}NA`], d[sKey], !!d[`${sKey}NA`]);
        if (autoDev) {
          d[dKey] = autoDev;
        } else if (d[dKey] === undefined) {
          d[dKey] = 'Nil';
        }
      } else if (d[dKey] === undefined) {
        d[dKey] = 'Nil';
      }

      if (d[rKey] === undefined) d[rKey] = row.defaultRemarks;
      if (d[`${rKey}NA`] === undefined) d[`${rKey}NA`] = isNaLike(d[rKey]);
      if (d[`${rKey}Dropdown`] === undefined && d[rKey] && !d[`${rKey}NA`]) {
        if (SETBACK_REMARKS_OPTIONS.includes(d[rKey])) {
          d[`${rKey}Dropdown`] = d[rKey];
        } else {
          d[`${rKey}Dropdown`] = 'Custom';
          if (d[`${rKey}Custom`] === undefined) d[`${rKey}Custom`] = d[rKey];
        }
      }
    }

    if (d.setbacksMergedDev === undefined) {
      d.setbacksMergedDev = computeMergedSetbackDeviation(d) || d.setbackFrontDev || 'Nil';
    }
    if (d.setbacksMergedRemarks === undefined) {
      d.setbacksMergedRemarks = d.setbackFrontRemarks || 'Plan not provided';
    }
    if (d.setbacksMergedRemarksNA === undefined) {
      d.setbacksMergedRemarksNA = isNaLike(d.setbacksMergedRemarks);
    }
    if (
      d.setbacksMergedRemarksDropdown === undefined &&
      d.setbacksMergedRemarks &&
      !d.setbacksMergedRemarksNA
    ) {
      if (SETBACK_REMARKS_OPTIONS.includes(d.setbacksMergedRemarks)) {
        d.setbacksMergedRemarksDropdown = d.setbacksMergedRemarks;
      } else {
        d.setbacksMergedRemarksDropdown = 'Custom';
        if (d.setbacksMergedRemarksCustom === undefined) {
          d.setbacksMergedRemarksCustom = d.setbacksMergedRemarks;
        }
      }
    }

    // Table 6.3: 20. Floor Wise Area (In Sft.)
    if (!Array.isArray(d.floorWiseColumns) || d.floorWiseColumns.length === 0) {
      d.floorWiseColumns = DEFAULT_FLOOR_COLUMNS.map(col => ({ ...col }));
    }
    if (d.floorWiseAutoFillSubject === undefined) d.floorWiseAutoFillSubject = false;

    const initFloorVals: Record<string, FloorAreaCellValues> =
      d.floorWiseValues && typeof d.floorWiseValues === 'object'
        ? { ...d.floorWiseValues }
        : {};

    const parseLegacyFloorCell = (rawVal: any): { val: string; na: boolean } => {
      const rawStr = String(rawVal || '').trim();
      if (!rawStr) return { val: '', na: false };
      if (isNaLike(rawStr)) return { val: 'NA', na: true };
      const parsed = parseNumericAndUnit(rawStr, 'sqft', () => 'sqft').value;
      return { val: parsed || rawStr, na: false };
    };

    for (const col of d.floorWiseColumns as FloorAreaColumn[]) {
      const existing = initFloorVals[col.id] ? { ...initFloorVals[col.id] } : {};
      if (existing.perm === undefined && col.permKey && d[col.permKey] !== undefined) {
        const pParsed = parseLegacyFloorCell(d[col.permKey]);
        existing.perm = pParsed.val;
        existing.permNA = pParsed.na;
      } else if (existing.permNA === undefined && existing.perm !== undefined) {
        existing.permNA = isNaLike(existing.perm);
      }

      if (existing.const === undefined && col.constKey && d[col.constKey] !== undefined) {
        const cParsed = parseLegacyFloorCell(d[col.constKey]);
        existing.const = cParsed.val;
        existing.constNA = cParsed.na;
      } else if (existing.constNA === undefined && existing.const !== undefined) {
        existing.constNA = isNaLike(existing.const);
      }

      if (existing.permEditOn === undefined) existing.permEditOn = false;
      if (existing.constEditOn === undefined) existing.constEditOn = false;
      initFloorVals[col.id] = existing;
    }

    if (!d.perm4th && initFloorVals.floor4?.perm === undefined) {
      initFloorVals.floor4 = {
        ...(initFloorVals.floor4 || {}),
        perm: '1159',
        permNA: false,
      };
    }
    if (!d.const4th && initFloorVals.floor4?.const === undefined) {
      initFloorVals.floor4 = {
        ...(initFloorVals.floor4 || {}),
        const: '1159',
        constNA: false,
      };
    }

    d.floorWiseValues = initFloorVals;
    syncLegacyFloorKeys(d, d.floorWiseColumns, d.floorWiseValues);

    // Section 7: VALUATION
    if (d.landArea === undefined) d.landArea = 'NA';
    if (d.landRate === undefined) d.landRate = 'NA';
    if (d.landAmount === undefined) d.landAmount = 'NA';
    if (d.landRowNA === undefined) {
      d.landRowNA = isNaLike(d.landArea) && isNaLike(d.landRate) && isNaLike(d.landAmount);
    }
    if (d.landAmountEditOn === undefined) d.landAmountEditOn = false;

    if (d.area100 === undefined) d.area100 = '';
    if (d.area100EditOn === undefined) d.area100EditOn = false;
    if (d.rate100 === undefined) d.rate100 = '';
    if (d.amount100 === undefined) d.amount100 = '';
    if (d.amount100EditOn === undefined) d.amount100EditOn = false;

    if (d.constructionAsOnDateNA === undefined) {
      d.constructionAsOnDateNA =
        isNaLike(d.areaAsOnDate) && isNaLike(d.rateAsOnDate) && isNaLike(d.amountAsOnDate);
    }
    if (d.completionStagePercent === undefined || (!d.completionStagePercent && !d.constructionAsOnDateNA)) {
      d.completionStagePercent = '70';
    }
    if (d.areaAsOnDate === undefined) d.areaAsOnDate = '';
    if (d.areaAsOnDateEditOn === undefined) d.areaAsOnDateEditOn = false;
    if (d.rateAsOnDate === undefined) d.rateAsOnDate = '';
    if (d.rateAsOnDateEditOn === undefined) d.rateAsOnDateEditOn = false;
    if (d.amountAsOnDate === undefined) d.amountAsOnDate = '';
    if (d.amountAsOnDateEditOn === undefined) d.amountAsOnDateEditOn = false;

    // Table 7.2: Extra Amenities
    for (const item of AMENITY_ITEMS) {
      if (d[item.key] === undefined || d[item.key] === '') {
        d[item.key] = item.defaultVal;
      }
      const rawAmenity = String(d[item.key] || '').trim();
      if (d[`${item.key}NA`] === undefined) {
        d[`${item.key}NA`] = isNaLike(rawAmenity);
      }
      if (d[`${item.key}Mode`] === undefined) {
        if (d[`${item.key}NA`] || !rawAmenity) {
          d[`${item.key}Mode`] = '';
        } else if (/^including$/i.test(rawAmenity)) {
          d[`${item.key}Mode`] = 'Including';
        } else {
          d[`${item.key}Mode`] = 'Amount (Rs.)';
        }
      }
      if (d[`${item.key}Amount`] === undefined) {
        const parsedAmt = parsePositiveFloatOrNull(rawAmenity);
        d[`${item.key}Amount`] = parsedAmt !== null ? String(parsedAmt) : '';
      }
    }
    if (d.amenitiesMarkAllUnfilledNA === undefined) d.amenitiesMarkAllUnfilledNA = false;
    if (!Array.isArray(d.amenitiesAutoMarkedNAKeys)) d.amenitiesAutoMarkedNAKeys = [];

    // Container 7.3: Summary & Rentals
    if (d.totalAmenitiesCharges === undefined) d.totalAmenitiesCharges = 'Including';
    if (d.totalAmenitiesChargesEditOn === undefined) d.totalAmenitiesChargesEditOn = false;
    if (d.marketValue100 === undefined) d.marketValue100 = '';
    if (d.marketValue100EditOn === undefined) d.marketValue100EditOn = false;
    if (d.marketValueAsOnDate === undefined) d.marketValueAsOnDate = '';
    if (d.marketValueAsOnDateEditOn === undefined) d.marketValueAsOnDateEditOn = false;
    if (d.realizablePercent === undefined || d.realizablePercent === '') d.realizablePercent = '85';
    if (d.realizableValue === undefined) d.realizableValue = '';
    if (d.realizableValueEditOn === undefined) d.realizableValueEditOn = false;
    if (d.distressPercent === undefined || d.distressPercent === '') d.distressPercent = '80';
    if (d.distressValue === undefined) d.distressValue = '';
    if (d.distressValueEditOn === undefined) d.distressValueEditOn = false;

    if (d.rentalValue === undefined) d.rentalValue = '';
    if (d.rentalValueNA === undefined) d.rentalValueNA = isNaLike(d.rentalValue);
    if (d.rentalValueAmount === undefined) {
      d.rentalValueAmount = d.rentalValueNA
        ? ''
        : parseNumericAndUnit(d.rentalValue, 'Per month', () => 'Per month').value;
    }

    recalculateSection7Valuation(d);

    // Section 8: BOUNDARIES
    for (const dir of BOUNDARY_DIRECTIONS) {
      if (d[dir.docKey] === undefined) d[dir.docKey] = '';
      if (d[`${dir.docKey}NA`] === undefined) d[`${dir.docKey}NA`] = isNaLike(d[dir.docKey]);
      if (d[dir.siteKey] === undefined) {
        d[dir.siteKey] = (p as Record<string, any>)[dir.dir === 'EAST' ? 'boundaryEast' : dir.dir === 'WEST' ? 'boundaryWest' : dir.dir === 'NORTH' ? 'boundaryNorth' : 'boundarySouth'] || '';
      }
      if (d[`${dir.siteKey}NA`] === undefined) d[`${dir.siteKey}NA`] = isNaLike(d[dir.siteKey]);
      if (d[`${dir.siteKey}EditOn`] === undefined) d[`${dir.siteKey}EditOn`] = false;
    }

    if (d.boundariesDocAllNotMentioned === undefined) {
      d.boundariesDocAllNotMentioned = BOUNDARY_DIRECTIONS.every(dir => isNotMentionedStr(d[dir.docKey]));
    }
    if (d.boundariesSiteSameAsAgreement === undefined) {
      d.boundariesSiteSameAsAgreement = false;
    }
    if (d.boundariesMatchingEditOn === undefined) {
      d.boundariesMatchingEditOn = false;
    }

    syncSection8Boundaries(d);

    if (!d.boundariesMatching) d.boundariesMatching = '';
    if (d.boundariesMatchingDropdown === undefined && d.boundariesMatching) {
      if (BOUNDARIES_MATCHING_OPTIONS.includes(d.boundariesMatching)) {
        d.boundariesMatchingDropdown = d.boundariesMatching;
      } else {
        d.boundariesMatchingDropdown = 'Custom';
        if (d.boundariesMatchingCustom === undefined) {
          d.boundariesMatchingCustom = d.boundariesMatching;
        }
      }
    }

    // Section 9: Remarks:-
    if (d.remarksNA === undefined) {
      d.remarksNA = isNaLike(d.remarks);
    }
    const autoDraftedRemarks = composeAutoDraftRemarks(d);
    if (d.remarksAutoDraft === undefined) {
      if (!d.remarks || d.remarks === autoDraftedRemarks) {
        d.remarksAutoDraft = !d.remarksNA;
      } else {
        d.remarksAutoDraft = false;
      }
    }
    if (d.remarksEditOn === undefined) d.remarksEditOn = false;

    if (d.remarksNA) {
      d.remarks = 'NA';
    } else if (d.remarksAutoDraft && !d.remarksEditOn) {
      d.remarks = autoDraftedRemarks;
    } else if (d.remarks === undefined) {
      d.remarks = '';
    }

    // Section 10: Declaration:- & Engineer/Signatory
    for (const clause of DECLARATION_CLAUSES) {
      if (d[`${clause.key}Include`] === undefined) d[`${clause.key}Include`] = true;
      if (d[`${clause.key}EditOn`] === undefined) d[`${clause.key}EditOn`] = false;
      if (d[clause.key] === undefined) d[clause.key] = clause.defaultText;
    }
    syncSection10Declarations(d);

    if (d.visitingEngineerEditOn === undefined) d.visitingEngineerEditOn = false;
    if (!d.visitingEngineerEditOn) {
      d.visitingEngineer = d.valuerName || 'Er. Satyajit Mohanty';
    } else if (!d.visitingEngineer) {
      d.visitingEngineer = d.valuerName || 'Er. Satyajit Mohanty';
    }

    if (d.authorizedSignatoryEditOn === undefined) d.authorizedSignatoryEditOn = false;
    if (!d.authorizedSignatoryEditOn) {
      d.authorizedSignatory = FIRM_SIGNATORY_PRESET;
    } else if (!d.authorizedSignatory) {
      d.authorizedSignatory = FIRM_SIGNATORY_PRESET;
    }
    if (d.leaveBlankForPhysicalSignature === undefined) {
      d.leaveBlankForPhysicalSignature = d.includeSignatureStamp === false;
    }
    if (d.includeSignatureStamp === undefined) {
      d.includeSignatureStamp = !d.leaveBlankForPhysicalSignature;
    }

    // Coordinates
    if (!d.latitude) d.latitude = p.latitude || '';
    if (!d.longitude) d.longitude = p.longitude || '';

    // Attachments
    if (!d.documentImages) d.documentImages = [];
    if (!d.documentImageNames) d.documentImageNames = [];
    if (!d.locationMapImages) d.locationMapImages = [];
    if (!d.mouzaMapImages) d.mouzaMapImages = [];
    if (!d.sketchMapImages) d.sketchMapImages = [];
    if (!d.propertyImages) d.propertyImages = [];
    if (!d.propertyImageNames) d.propertyImageNames = [];

    return d;
  });

  const handleChange = useCallback((key: string, value: any) => {
    setFields(prev => {
      const next = { ...prev, [key]: value };

      if (key === 'coverEnableValueEdit') {
        if (!value) {
          syncCoverPageValuesFromValuation(next);
        }
      }

      if (key === 'valuerName' && !next.visitingEngineerEditOn) {
        next.visitingEngineer = value;
      }

      if (key === 'visitingEngineerEditOn') {
        if (!value) {
          next.visitingEngineer = next.valuerName || 'Er. Satyajit Mohanty';
        } else if (!next.visitingEngineer) {
          next.visitingEngineer = next.valuerName || 'Er. Satyajit Mohanty';
        }
      }

      if (key === 'authorizedSignatoryEditOn') {
        if (!value) {
          next.authorizedSignatory = FIRM_SIGNATORY_PRESET;
        } else if (!next.authorizedSignatory) {
          next.authorizedSignatory = FIRM_SIGNATORY_PRESET;
        }
      }

      if (key === 'leaveBlankForPhysicalSignature') {
        next.includeSignatureStamp = !value;
        if (value) {
          next.authorizedSignatoryEditOn = false;
        }
      }

      for (const clause of DECLARATION_CLAUSES) {
        if (key === `${clause.key}EditOn` && !value) {
          next[clause.key] = clause.defaultText;
        }
        if (
          key === clause.key ||
          key === `${clause.key}Include` ||
          key === `${clause.key}EditOn`
        ) {
          syncSection10Declarations(next);
        }
      }

      if (key === 'currentUsage' && !next.occupancyStatusEditOn) {
        const occVal = value === 'Vacant' ? 'Vacant' : 'Occupied';
        next.occupancyStatus = occVal;
        if (!next.occupantNameNA && !next.occupantNameEditOn) {
          next.occupantName = occVal === 'Vacant' ? 'NA(Vacant)' : '';
        }
      }

      if (key === 'occupancyStatusEditOn') {
        const autoOcc = (next.currentUsage || 'Vacant') === 'Vacant' ? 'Vacant' : 'Occupied';
        if (value) {
          if (!next.occupancyStatus) next.occupancyStatus = autoOcc;
        } else {
          next.occupancyStatus = autoOcc;
          if (!next.occupantNameNA && !next.occupantNameEditOn) {
            next.occupantName = autoOcc === 'Vacant' ? 'NA(Vacant)' : '';
          }
        }
      }

      if (key === 'occupancyStatus') {
        if (!next.occupantNameNA && !next.occupantNameEditOn) {
          if (value === 'Vacant') {
            next.occupantName = 'NA(Vacant)';
          } else if (next.occupantName === 'NA(Vacant)') {
            next.occupantName = '';
          }
        }
      }

      if (key === 'occupantNameEditOn') {
        const isVac = (next.occupancyStatusEditOn ? next.occupancyStatus : ((next.currentUsage || 'Vacant') === 'Vacant' ? 'Vacant' : 'Occupied')) === 'Vacant';
        if (!next.occupantNameNA) {
          if (value) {
            if (next.occupantName === 'NA(Vacant)') next.occupantName = '';
          } else if (isVac) {
            next.occupantName = 'NA(Vacant)';
          }
        }
      }

      if (key === 'occupantNameNA') {
        const isVac = (next.occupancyStatusEditOn ? next.occupancyStatus : ((next.currentUsage || 'Vacant') === 'Vacant' ? 'Vacant' : 'Occupied')) === 'Vacant';
        if (value) {
          next.occupantName = 'NA';
        } else {
          next.occupantName = (isVac && !next.occupantNameEditOn) ? 'NA(Vacant)' : '';
        }
      }

      if (key === 'propertyIdentifiedThroughEditOn') {
        if (value) {
          if (!next.propertyIdentifiedThrough) {
            next.propertyIdentifiedThrough = next.contactPersonInspection || '';
          }
        } else {
          next.propertyIdentifiedThrough = next.contactPersonInspection || '';
        }
      }

      if (key === 'plotAreaUdsNA') {
        if (value) {
          next.plotAreaUdsValue = '';
          next.plotAreaUds = 'NA';
        } else {
          next.plotAreaUds = '';
        }
      }

      if (key === 'plotAreaUdsValue' || key === 'plotAreaUdsUnit') {
        if (!next.plotAreaUdsNA) {
          const v = key === 'plotAreaUdsValue' ? value : next.plotAreaUdsValue;
          const u = key === 'plotAreaUdsUnit' ? value : (next.plotAreaUdsUnit || 'sqft');
          next.plotAreaUds = v ? `${v} ${u}` : '';
        }
      }

      if (key === 'noOfUnitsInsideVisitNotDone') {
        if (value) {
          next.noOfUnitsNA = false;
          next.noOfUnits = 'Inside visit not done';
        } else {
          next.noOfUnits = '';
        }
      }

      if (key === 'noOfUnitsNA') {
        if (value) {
          next.noOfUnitsInsideVisitNotDone = false;
          next.noOfUnits = 'NA';
        } else {
          next.noOfUnits = '';
        }
      }

      if (key === 'builtUpAreaSbuaValue' || key === 'builtUpAreaSbuaUnit') {
        const v = key === 'builtUpAreaSbuaValue' ? value : next.builtUpAreaSbuaValue;
        const u = key === 'builtUpAreaSbuaUnit' ? value : (next.builtUpAreaSbuaUnit || 'Sft.');
        next.builtUpAreaSbua = v ? `${v} ${u}` : '';
        if (next.floorWiseAutoFillSubject && Array.isArray(next.floorWiseColumns)) {
          const sbuaSqft = getSbuaInSqftString(next);
          const locatedFloor = next.floorNoNA ? '' : String(next.floorNo || '').trim();
          const updatedVals: Record<string, FloorAreaCellValues> = { ...(next.floorWiseValues || {}) };
          for (const col of next.floorWiseColumns as FloorAreaColumn[]) {
            if (doesFloorMatch(col.label, locatedFloor)) {
              const cur = updatedVals[col.id] || {};
              updatedVals[col.id] = {
                ...cur,
                ...(cur.permEditOn || cur.permNA ? {} : { perm: sbuaSqft }),
                ...(cur.constEditOn || cur.constNA ? {} : { const: sbuaSqft }),
              };
            }
          }
          next.floorWiseValues = updatedVals;
        }
        if (Array.isArray(next.floorWiseColumns)) {
          syncLegacyFloorKeys(next, next.floorWiseColumns, next.floorWiseValues || {});
        }
        recalculateSection7Valuation(next);
      }

      if (
        (key === 'floorNo' || key === 'floorNoNA') &&
        Array.isArray(next.floorWiseColumns)
      ) {
        if (next.floorWiseAutoFillSubject) {
          const sbuaSqft = getSbuaInSqftString(next);
          const locatedFloor = next.floorNoNA ? '' : String(next.floorNo || '').trim();
          const updatedVals: Record<string, FloorAreaCellValues> = { ...(next.floorWiseValues || {}) };
          for (const col of next.floorWiseColumns as FloorAreaColumn[]) {
            const cur = updatedVals[col.id] || {};
            if (locatedFloor && doesFloorMatch(col.label, locatedFloor)) {
              updatedVals[col.id] = {
                ...cur,
                permNA: false,
                permEditOn: false,
                perm: sbuaSqft,
                constNA: false,
                constEditOn: false,
                const: sbuaSqft,
              };
            } else {
              updatedVals[col.id] = {
                ...cur,
                permNA: true,
                perm: 'NA',
                constNA: true,
                const: 'NA',
              };
            }
          }
          next.floorWiseValues = updatedVals;
        }
        syncLegacyFloorKeys(next, next.floorWiseColumns, next.floorWiseValues || {});
      }

      // Section 6 sync logic
      if (key === 'sanctionPlanNoNA') {
        next.sanctionPlanNo = value ? 'NA' : '';
      }

      if (key === 'documentsVerifiedList' || key === 'documentsVerifiedCustomChecked' || key === 'documentsVerifiedCustom') {
        next.documentsVerified = formatDocumentsVerified(
          next.documentsVerifiedList || [],
          !!next.documentsVerifiedCustomChecked,
          next.documentsVerifiedCustom || ''
        );
      }

      if (key === 'withinMunicipalLimitsChoice' || key === 'withinMunicipalLimitsNote') {
        next.withinMunicipalLimits = formatWithinMunicipalLimits(
          next.withinMunicipalLimitsChoice || 'No',
          next.withinMunicipalLimitsNote || ''
        );
      }

      if (key === 'setbacksMarkAllNA') {
        for (const row of SETBACK_ROWS) {
          next[`${row.prefix}PlanNA`] = !!value;
          next[`${row.prefix}SiteNA`] = !!value;
          next[`${row.prefix}Plan`] = value ? 'N.A' : '';
          next[`${row.prefix}Site`] = value ? 'N.A' : '';
          if (!next[`${row.prefix}DevEditOn`]) {
            next[`${row.prefix}Dev`] = value ? 'Nil' : '';
          }
        }
        if (next.setbacksMergeDevAndRemarks && !next.setbacksMergedDevEditOn) {
          const merged = computeMergedSetbackDeviation(next);
          next.setbacksMergedDev = merged;
          for (const row of SETBACK_ROWS) {
            next[`${row.prefix}Dev`] = merged;
          }
        }
      }

      if (key === 'setbacksMergeDevAndRemarks') {
        if (value) {
          const mergedDev = computeMergedSetbackDeviation(next) || next.setbackFrontDev || 'Nil';
          next.setbacksMergedDev = mergedDev;
          for (const row of SETBACK_ROWS) {
            next[`${row.prefix}Dev`] = mergedDev;
          }
          const baseRem = next.setbackFrontRemarks ?? 'Plan not provided';
          next.setbacksMergedRemarks = baseRem;
          next.setbacksMergedRemarksNA = isNaLike(baseRem);
          if (next.setbacksMergedRemarksNA) {
            next.setbacksMergedRemarksDropdown = '';
            next.setbacksMergedRemarksCustom = '';
          } else if (!baseRem) {
            next.setbacksMergedRemarksDropdown = '';
            next.setbacksMergedRemarksCustom = '';
          } else if (SETBACK_REMARKS_OPTIONS.includes(baseRem)) {
            next.setbacksMergedRemarksDropdown = baseRem;
            next.setbacksMergedRemarksCustom = '';
          } else {
            next.setbacksMergedRemarksDropdown = 'Custom';
            next.setbacksMergedRemarksCustom = baseRem;
          }
          for (const row of SETBACK_ROWS) {
            next[`${row.prefix}Remarks`] = baseRem;
            next[`${row.prefix}RemarksNA`] = !!next.setbacksMergedRemarksNA;
            next[`${row.prefix}RemarksDropdown`] = next.setbacksMergedRemarksDropdown || '';
            next[`${row.prefix}RemarksCustom`] = next.setbacksMergedRemarksCustom || '';
          }
        }
      }

      if (key === 'setbacksMergedDevEditOn') {
        if (!value) {
          const merged = computeMergedSetbackDeviation(next);
          next.setbacksMergedDev = merged;
          for (const row of SETBACK_ROWS) {
            next[`${row.prefix}Dev`] = merged;
          }
        }
      }

      if (key === 'setbacksMergedDev') {
        for (const row of SETBACK_ROWS) {
          next[`${row.prefix}Dev`] = value;
        }
      }

      if (key === 'floorWiseAutoFillSubject') {
        const cols: FloorAreaColumn[] = Array.isArray(next.floorWiseColumns) ? next.floorWiseColumns : [];
        const updatedVals: Record<string, FloorAreaCellValues> = { ...(next.floorWiseValues || {}) };
        if (value) {
          const sbuaSqft = getSbuaInSqftString(next);
          const locatedFloor = next.floorNoNA ? '' : String(next.floorNo || '').trim();
          for (const col of cols) {
            const cur = updatedVals[col.id] || {};
            if (locatedFloor && doesFloorMatch(col.label, locatedFloor)) {
              updatedVals[col.id] = {
                ...cur,
                permNA: false,
                permEditOn: false,
                perm: sbuaSqft,
                constNA: false,
                constEditOn: false,
                const: sbuaSqft,
              };
            } else {
              updatedVals[col.id] = {
                ...cur,
                permNA: true,
                perm: 'NA',
                constNA: true,
                const: 'NA',
              };
            }
          }
          next.floorWiseValues = updatedVals;
          syncLegacyFloorKeys(next, cols, updatedVals);
        }
      }

      if (key === 'carpetAreaNA') {
        if (value) {
          next.carpetAreaValue = '';
          next.carpetArea = 'NA';
        } else {
          next.carpetArea = '';
        }
      }

      if (key === 'carpetAreaValue' && !next.carpetAreaNA) {
        next.carpetArea = value ? `${value} sqft` : '';
      }

      if (key === 'viewRemarksNA') {
        next.viewRemarks = value ? 'NA' : '';
      }

      if (key === 'constructionQualityInteriorNA') {
        next.constructionQualityInterior = value ? 'NA' : 'Good';
      }

      if (key === 'propertyAgeUnderConstruction') {
        if (value) {
          next.propertyAgeNA = false;
          next.propertyAgeYears = '';
          next.propertyAge = 'Under construction';
        } else {
          next.propertyAge = '';
        }
      }

      if (key === 'propertyAgeNA') {
        if (value) {
          next.propertyAgeUnderConstruction = false;
          next.propertyAgeYears = '';
          next.propertyAge = 'NA';
        } else {
          next.propertyAge = '';
        }
      }

      if (key === 'propertyAgeYears' && !next.propertyAgeNA && !next.propertyAgeUnderConstruction) {
        next.propertyAge = value ? `${value} Years` : '';
      }

      if (key === 'residualLifeNA') {
        if (value) {
          next.residualLifeValue = '';
          next.residualLife = 'NA';
        } else {
          next.residualLife = '';
        }
      }

      if (key === 'residualLifeValue' && !next.residualLifeNA) {
        next.residualLife = value ? `${value}-Years` : '';
      }

      if (key === 'addressAtSite') {
        if (next.sameAsAddressAtSite !== false && !next.addressAsPerDocumentEditOn) {
          next.addressAsPerDocument = value;
        }
      }

      if (key === 'useStructuredAddressHelper' && value === true) {
        const composed = composeStructuredAddress(next);
        if (composed) {
          next.addressAtSite = composed;
          if (next.sameAsAddressAtSite !== false && !next.addressAsPerDocumentEditOn) {
            next.addressAsPerDocument = composed;
          }
        }
      }

      if (STRUCTURED_ADDRESS_FIELDS.some(f => f.key === key) && next.useStructuredAddressHelper) {
        const composed = composeStructuredAddress(next);
        next.addressAtSite = composed;
        if (next.sameAsAddressAtSite !== false && !next.addressAsPerDocumentEditOn) {
          next.addressAsPerDocument = composed;
        }
      }

      if (key === 'sameAsAddressAtSite') {
        if (value) {
          next.addressAsPerDocumentEditOn = false;
          next.addressAsPerDocument = next.addressAtSite || '';
        } else {
          next.addressAsPerDocumentEditOn = true;
        }
      }

      if (key === 'addressAsPerDocumentEditOn') {
        if (value) {
          next.sameAsAddressAtSite = false;
          if (!next.addressAsPerDocument) {
            next.addressAsPerDocument = next.addressAtSite || '';
          }
        } else {
          next.sameAsAddressAtSite = true;
          next.addressAsPerDocument = next.addressAtSite || '';
        }
      }

      if (key === 'previousValuationChoice') {
        if (value === 'No') {
          next.previousValuationWhen = '';
          next.previousValuationForWhom = '';
          next.previousValuation = 'No';
        } else {
          next.previousValuation = formatPreviousValuation('Yes', next.previousValuationWhen, next.previousValuationForWhom);
        }
      }

      if (key === 'previousValuationWhen' || key === 'previousValuationForWhom') {
        next.previousValuation = formatPreviousValuation(
          next.previousValuationChoice || 'Yes',
          key === 'previousValuationWhen' ? value : next.previousValuationWhen,
          key === 'previousValuationForWhom' ? value : next.previousValuationForWhom
        );
      }

      if (key === 'shriramCaseRefNoNA') {
        next.shriramCaseRefNo = value ? 'NA' : '';
      }

      if (key === 'contactPersonInspectionNA') {
        if (value) {
          next.contactPersonName = 'NA';
          next.contactPersonMobile = 'NA';
          next.contactPersonInspection = 'NA';
          if (!next.propertyIdentifiedThroughEditOn) {
            next.propertyIdentifiedThrough = 'NA';
          }
        } else {
          next.contactPersonName = '';
          next.contactPersonMobile = '';
          next.contactPersonInspection = '';
          if (!next.propertyIdentifiedThroughEditOn) {
            next.propertyIdentifiedThrough = '';
          }
        }
      }

      if (key === 'contactPersonName' || key === 'contactPersonMobile') {
        const combined = formatContactPerson(
          key === 'contactPersonName' ? value : next.contactPersonName,
          key === 'contactPersonMobile' ? value : next.contactPersonMobile
        );
        next.contactPersonInspection = combined;
        if (!next.propertyIdentifiedThroughEditOn) {
          next.propertyIdentifiedThrough = combined;
        }
      }

      // Section 7: Valuation sync & cascade
      if (key === 'landRowNA') {
        if (value) {
          next.landArea = 'NA';
          next.landRate = 'NA';
          next.landAmount = 'NA';
        } else {
          next.landArea = '';
          next.landRate = '';
          next.landAmount = '';
        }
        recalculateSection7Valuation(next);
      }

      if (key === 'constructionAsOnDateNA') {
        if (value) {
          next.areaAsOnDate = 'NA';
          next.rateAsOnDate = 'NA';
          next.amountAsOnDate = 'NA';
        } else {
          if (!next.completionStagePercent) next.completionStagePercent = '70';
          next.areaAsOnDate = '';
          next.rateAsOnDate = '';
          next.amountAsOnDate = '';
        }
        recalculateSection7Valuation(next);
      }

      if (key === 'amenitiesMarkAllUnfilledNA') {
        if (value) {
          const markedKeys: string[] = [];
          for (const item of AMENITY_ITEMS) {
            if (isAmenityUnfilled(next, item.key)) {
              next[`${item.key}NA`] = true;
              next[`${item.key}Mode`] = '';
              next[`${item.key}Amount`] = '';
              next[item.key] = 'NA';
              markedKeys.push(item.key);
            }
          }
          next.amenitiesAutoMarkedNAKeys = markedKeys;
        } else {
          const autoKeys: string[] = Array.isArray(next.amenitiesAutoMarkedNAKeys)
            ? next.amenitiesAutoMarkedNAKeys
            : [];
          for (const k of autoKeys) {
            next[`${k}NA`] = false;
            next[`${k}Mode`] = '';
            next[`${k}Amount`] = '';
            next[k] = '';
          }
          next.amenitiesAutoMarkedNAKeys = [];
        }
        recalculateSection7Valuation(next);
      }

      if (key === 'rentalValueNA') {
        if (value) {
          next.rentalValueAmount = '';
          next.rentalValue = 'NA';
        } else {
          next.rentalValue = '';
        }
      }

      if (key === 'rentalValueAmount' && !next.rentalValueNA) {
        next.rentalValue = value ? `${value} Per month` : '';
      }

      // Section 8: Boundaries sync & matching comparison
      if (key === 'boundariesDocAllNotMentioned') {
        if (!value) {
          for (const dir of BOUNDARY_DIRECTIONS) {
            if (isNotMentionedStr(next[dir.docKey])) {
              next[dir.docKey] = '';
            }
          }
        }
        syncSection8Boundaries(next);
      }

      if (key === 'boundariesSiteSameAsAgreement') {
        for (const dir of BOUNDARY_DIRECTIONS) {
          next[`${dir.siteKey}EditOn`] = false;
          if (value) {
            next[`${dir.siteKey}NA`] = !!next[`${dir.docKey}NA`];
          }
        }
        syncSection8Boundaries(next);
      }

      if (key === 'boundariesMatchingEditOn') {
        if (!value) {
          syncSection8Boundaries(next);
        }
      }

      if (
        BOUNDARY_DIRECTIONS.some(
          d =>
            key === d.docKey ||
            key === `${d.docKey}NA` ||
            key === d.siteKey ||
            key === `${d.siteKey}NA` ||
            key === `${d.siteKey}EditOn`
        )
      ) {
        syncSection8Boundaries(next);
      }

      if (
        key === 'landArea' ||
        key === 'landRate' ||
        key === 'landAmount' ||
        key === 'landAmountEditOn' ||
        key === 'area100' ||
        key === 'area100EditOn' ||
        key === 'rate100' ||
        key === 'amount100' ||
        key === 'amount100EditOn' ||
        key === 'completionStagePercent' ||
        key === 'areaAsOnDate' ||
        key === 'areaAsOnDateEditOn' ||
        key === 'rateAsOnDate' ||
        key === 'rateAsOnDateEditOn' ||
        key === 'amountAsOnDate' ||
        key === 'amountAsOnDateEditOn' ||
        key === 'totalAmenitiesCharges' ||
        key === 'totalAmenitiesChargesEditOn' ||
        key === 'marketValue100' ||
        key === 'marketValue100EditOn' ||
        key === 'marketValueAsOnDate' ||
        key === 'marketValueAsOnDateEditOn' ||
        key === 'realizablePercent' ||
        key === 'realizableValue' ||
        key === 'realizableValueEditOn' ||
        key === 'distressPercent' ||
        key === 'distressValue' ||
        key === 'distressValueEditOn'
      ) {
        recalculateSection7Valuation(next);
      }

      // Section 9: Remarks:- sync logic
      if (key === 'remarksAutoDraft') {
        if (value) {
          next.remarksNA = false;
          next.remarksEditOn = false;
          next.remarks = composeAutoDraftRemarks(next);
        }
      } else if (key === 'remarksNA') {
        if (value) {
          next.remarks = 'NA';
        } else {
          next.remarks = next.remarksAutoDraft && !next.remarksEditOn
            ? composeAutoDraftRemarks(next)
            : '';
        }
      } else if (key === 'remarksEditOn') {
        if (!value && next.remarksAutoDraft && !next.remarksNA) {
          next.remarks = composeAutoDraftRemarks(next);
        }
      } else if (key !== 'remarks' && next.remarksAutoDraft && !next.remarksEditOn && !next.remarksNA) {
        next.remarks = composeAutoDraftRemarks(next);
      }

      return next;
    });
  }, []);

  // Save draft action
  const handleSaveDraft = async () => {
    setSaving(true);
    setAutoSaveStatus('saving');
    try {
      await saveReportDraft(projectId, {
        custom_fields: fields,
        valuation_amount: parseSafeFloat(fields.marketValueAsOnDate || fields.amountAsOnDate || 0) || 0,
        updated_at: new Date().toISOString(),
      });
      setAutoSaveStatus('saved');
      setMessage({ text: 'Report draft saved successfully!', type: 'success' });
      setTimeout(() => setAutoSaveStatus('idle'), 3000);
    } catch (e: any) {
      setAutoSaveStatus('error');
      setMessage({ text: e.message || 'Error saving report draft', type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const visitDateISO = toISODate(fields.dateOfVisit);
  const isAddressDocEditable = !!fields.addressAsPerDocumentEditOn && fields.sameAsAddressAtSite === false;
  const autoVacantOccupied = (fields.currentUsage || 'Vacant') === 'Vacant' ? 'Vacant' : 'Occupied';
  const effectiveVacantOccupied = fields.occupancyStatusEditOn
    ? (fields.occupancyStatus || autoVacantOccupied)
    : autoVacantOccupied;
  const isOccupantNameAutoLocked = effectiveVacantOccupied === 'Vacant' && !fields.occupantNameEditOn && !fields.occupantNameNA;
  const isOccupantNameGreenEditable = !!fields.occupantNameEditOn && !fields.occupantNameNA;
  const sbuaNumericVal = parseFloat(String(fields.builtUpAreaSbuaValue || '').replace(/[^0-9.]/g, '')) || 0;
  const sbuaInSqft = (fields.builtUpAreaSbuaUnit || 'Sft.') === 'Sq.mt.' ? sbuaNumericVal * 10.7639 : sbuaNumericVal;
  const carpetNumericVal = fields.carpetAreaNA
    ? 0
    : (parseFloat(String(fields.carpetAreaValue || '').replace(/[^0-9.]/g, '')) || 0);
  const isCarpetExceedsSbua = !fields.carpetAreaNA && sbuaInSqft > 0 && carpetNumericVal > sbuaInSqft;
  const reportDateISO = toISODate(fields.dateOfReport);
  const isVisitAfterReport = Boolean(visitDateISO && reportDateISO && visitDateISO > reportDateISO);

  // Submit action
  const handleSubmitReport = async () => {
    if (isVisitAfterReport) {
      setMessage({ text: `Date of Visit (${fields.dateOfVisit}) must be on or before Date of Report (${fields.dateOfReport}). Please update it before submitting.`, type: 'error' });
      return;
    }
    if (!confirm('Are you sure you want to finalize and submit this valuation report?')) return;
    setSubmitting(true);
    try {
      await handleSaveDraft();
      router.push(`/portal/reports/${projectId}?status=submitted`);
    } catch (e: any) {
      setMessage({ text: `Error submitting report: ${e.message}`, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  // Generate PDF Bytes
  const generatePdfBytes = async (): Promise<Uint8Array> => {
    const renderer = new PDFShriramFinanceRenderer({ ...fields, projectCode });
    return await renderer.render();
  };

  // Preview PDF action
  const handlePreviewPdf = async () => {
    setPreviewing(true);
    try {
      const pdfBytes = await generatePdfBytes();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (e: any) {
      setMessage({ text: `Error generating PDF preview: ${e.message}`, type: 'error' });
    } finally {
      setPreviewing(false);
    }
  };

  // Download PDF action
  const handleDownloadPdf = async () => {
    setPreviewing(true);
    try {
      const pdfBytes = await generatePdfBytes();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`Shriram_Finance_Valuation_${(fields.refNo || projectCode || 'Report')}.pdf`)}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (e: any) {
      setMessage({ text: `Error downloading PDF: ${e.message}`, type: 'error' });
    } finally {
      setPreviewing(false);
    }
  };

  // Document upload handler
  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading('documents');
    try {
      const newUrls: string[] = [];
      const newNames: string[] = [];

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const ext = file.name.split('.').pop() || 'png';
        const fileName = `shriram_doc_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
        const filePath = `${projectId}/${fileName}`;

        const { error: uploadError } = await supabaseBrowser.storage
          .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
          .upload(filePath, file);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabaseBrowser.storage
          .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
          .getPublicUrl(filePath);

        newUrls.push(urlData.publicUrl);
        newNames.push(file.name.replace(/\.[^/.]+$/, ''));
      }

      setFields(prev => ({
        ...prev,
        documentImages: [...(prev.documentImages || []), ...newUrls],
        documentImageNames: [...(prev.documentImageNames || []), ...newNames],
      }));
    } catch (err: any) {
      setMessage({ text: `Error uploading documents: ${err.message}`, type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  // Map upload handler
  const handleMapUpload = async (mapField: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(mapField);
    try {
      const ext = file.name.split('.').pop() || 'png';
      const fileName = `shriram_map_${mapField}_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
      const filePath = `${projectId}/${fileName}`;

      const { error: uploadError } = await supabaseBrowser.storage
        .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
        .upload(filePath, file);

      if (uploadError) throw uploadError;

      const { data: urlData } = supabaseBrowser.storage
        .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
        .getPublicUrl(filePath);

      setFields(prev => ({
        ...prev,
        [mapField]: [...(prev[mapField] || []), urlData.publicUrl],
      }));
    } catch (err: any) {
      setMessage({ text: `Error uploading map: ${err.message}`, type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  // Photo upload handler
  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading('photos');
    try {
      const newUrls: string[] = [];
      const newNames: string[] = [];

      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        const ext = file.name.split('.').pop() || 'jpg';
        const fileName = `shriram_photo_${Date.now()}_${Math.random().toString(36).substring(7)}.${ext}`;
        const filePath = `${projectId}/${fileName}`;

        const { error: uploadError } = await supabaseBrowser.storage
          .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
          .upload(filePath, file);

        if (uploadError) throw uploadError;

        const { data: urlData } = supabaseBrowser.storage
          .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
          .getPublicUrl(filePath);

        newUrls.push(urlData.publicUrl);
        newNames.push(`Photograph ${((fields.propertyImages || []).length + i + 1)}`);
      }

      setFields(prev => ({
        ...prev,
        propertyImages: [...(prev.propertyImages || []), ...newUrls],
        propertyImageNames: [...(prev.propertyImageNames || []), ...newNames],
      }));
    } catch (err: any) {
      setMessage({ text: `Error uploading photographs: ${err.message}`, type: 'error' });
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start animate-fade-in relative w-full text-slate-900">
      {/* â”€â”€ Main Form Column â”€â”€ */}
      <div className="flex-1 min-w-0 space-y-6 w-full">
        {/* Wizard Selection Banner */}
        {/* Universal Bank Report Header */}
        <BankReportHeader
          bankName="Shriram Finance Ltd"
          subclass="Standard Format"
          formatName="Retail & Commercial Assets, Housing Loans & NPA Valuation Format"
          clientType="organisation"
          category="Retail & Commercial Assets"
          serviceType="Valuation Report Builder"
          subjectType="Standard Valuation / NPA / Retail & Commercial Housing"
          onResetWizard={onResetWizard}
          earliestVisit={earliestVisit}
          projectCode={projectCode}
          message={message}
        />

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 1: COVER PAGE DETAILS
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section id="sec-cover" title="Cover Page Details" number={1} defaultOpen>
          <div className="border border-blue-200 bg-blue-50/50 rounded-xl p-4 mb-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <Field label="Ref. No:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.refNo || projectCode || ''}
                  placeholder="SMA-YYYY/MM-NNNN"
                  disabled={true}
                  readOnly={true}
                />
              </Field>
              <Field label="Date of Valuation Report:">
                <BaseDateInput
                  value={fields.coverDateOfReport || ''}
                  onChange={val => handleChange('coverDateOfReport', val)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </div>

          <div className="border border-blue-200 bg-[#f8fafc] rounded-md p-4 mb-4">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-gray-700">PROPERTY OWNER</h3>
              <button
                type="button"
                className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1 text-sm rounded-md shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                onClick={() =>
                  handleChange('coverPropertyOwners', [
                    ...(fields.coverPropertyOwners || []),
                    { name: '', relationship: 'S/O', relativeName: '' },
                  ])
                }
                disabled={isReadOnly}
              >
                + Add Row
              </button>
            </div>
            <div className="space-y-4">
              {(fields.coverPropertyOwners || [{ name: '', relationship: 'S/O', relativeName: '' }]).map(
                (owner: any, idx: number) => (
                  <div
                    key={idx}
                    className="flex flex-wrap md:flex-nowrap gap-4 items-end bg-white p-3 rounded-md border border-gray-100 shadow-sm"
                  >
                    <Field label="OWNER'S NAME" className="flex-1 min-w-48">
                      <input
                        className={inputCls}
                        value={owner.name || ''}
                        onChange={e => {
                          const arr = [...(fields.coverPropertyOwners || [])];
                          arr[idx] = { ...arr[idx], name: e.target.value };
                          handleChange('coverPropertyOwners', arr);
                        }}
                        disabled={isReadOnly}
                        placeholder="e.g. PRASANNA NAYAK"
                      />
                    </Field>
                    <Field label="Relationship" className="w-40">
                      <input
                        list={`shriram-cover-relations-${idx}`}
                        className={inputCls}
                        value={owner.relationship || ''}
                        onChange={e => {
                          const arr = [...(fields.coverPropertyOwners || [])];
                          arr[idx] = { ...arr[idx], relationship: e.target.value };
                          handleChange('coverPropertyOwners', arr);
                        }}
                        disabled={isReadOnly}
                        placeholder="e.g. S/O"
                      />
                      <datalist id={`shriram-cover-relations-${idx}`}>
                        <option value="S/O" />
                        <option value="D/O" />
                        <option value="W/O" />
                        <option value="C/O" />
                      </datalist>
                    </Field>
                    <Field label="OWNER'S RELATIVE'S NAME" className="flex-1 min-w-48">
                      <input
                        className={inputCls}
                        value={owner.relativeName || owner.fatherName || ''}
                        onChange={e => {
                          const arr = [...(fields.coverPropertyOwners || [])];
                          arr[idx] = { ...arr[idx], relativeName: e.target.value, fatherName: e.target.value };
                          handleChange('coverPropertyOwners', arr);
                        }}
                        disabled={isReadOnly}
                        placeholder="e.g. PRAHALLAD NAYAK"
                      />
                    </Field>
                    {(fields.coverPropertyOwners?.length > 1 || idx > 0) && (
                      <button
                        type="button"
                        className="bg-red-50 hover:bg-red-100 text-red-600 px-3 py-2 text-sm rounded-md shadow-sm transition-colors h-10 cursor-pointer"
                        onClick={() => {
                          const arr = [...(fields.coverPropertyOwners || [])];
                          arr.splice(idx, 1);
                          handleChange('coverPropertyOwners', arr);
                        }}
                        disabled={isReadOnly}
                      >
                        Remove
                      </button>
                    )}
                  </div>
                )
              )}
            </div>
          </div>

          <div className="mt-4 mb-4">
            <Field label="ADDRESS OF THE PROPERTY">
              <textarea
                className={inputCls}
                rows={3}
                value={fields.coverAddressOfTheProperty || ''}
                onChange={e => handleChange('coverAddressOfTheProperty', e.target.value)}
                disabled={isReadOnly}
              />
            </Field>
          </div>

          <div className="border border-red-200 bg-[#fff5f5] rounded-xl p-4 mb-4 relative">
            <div className="flex justify-between items-center mb-4">
              <h3 className="font-bold text-gray-700">VALUE OF THE PROPERTY</h3>
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleChange('coverEnableValueEdit', !fields.coverEnableValueEdit)}
                  disabled={isReadOnly}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors duration-200 focus:outline-none ${fields.coverEnableValueEdit ? 'bg-emerald-500' : 'bg-gray-300'} ${isReadOnly ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform duration-200 shadow ${fields.coverEnableValueEdit ? 'translate-x-6' : 'translate-x-1'}`}
                  />
                </button>
                <span className={`text-xs font-medium ${fields.coverEnableValueEdit ? 'text-emerald-700' : 'text-gray-500'}`}>
                  {fields.coverEnableValueEdit ? 'Edit On' : 'Edit Off'}
                </span>
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-md shadow-sm divide-y divide-gray-200">
              {(() => {
                const editOn = !!fields.coverEnableValueEdit;
                const compStageBadge = fields.constructionAsOnDateNA
                  ? 'NA'
                  : `${fields.completionStagePercent ?? '70'}%`;
                const realizablePct = fields.realizablePercent ?? '85';
                const distressPct = fields.distressPercent ?? '80';

                const coverValueRows = [
                  {
                    key: 'coverMarketValue100',
                    label: 'MARKET VALUE(100%)',
                    hint: 'Total Market Value of Property (100%) field from Section 7.',
                    tooltip: '>>Prefill from section 7, "Total Market Value of Property (100%)"<<',
                  },
                  {
                    key: 'coverPresentMarketValue',
                    label: `PRESENT MARKET VALUE AS ON DATE (${compStageBadge})`,
                    hint: `Total Market Value of Property As on date(${compStageBadge}) field from Section 7.`,
                    tooltip: '>>Prefill from section 7, "Total Market Value of Property As on date"<<',
                  },
                  {
                    key: 'coverRealizableValue',
                    label: 'REALIZABLE VALUE',
                    hint: `Realizable value(${realizablePct}%) field from Section 7.`,
                    tooltip: '>>Prefill from section 7, "Realizable value"<<',
                  },
                  {
                    key: 'coverDistressSaleValue',
                    label: 'DISTRESS SALE VALUE',
                    hint: `Forced Sale Value / Distress Value(${distressPct}%) field from Section 7.`,
                    tooltip: '>>Prefill from section 7, "Forced Sale Value / Distress Value"<<',
                  },
                ] as const;

                return coverValueRows.map(row => (
                  <div key={row.key} className="flex">
                    <div className="w-1/2 md:w-[40%] p-3 border-r border-gray-200 flex items-center">
                      <span className="text-sm font-medium text-gray-700">{row.label}</span>
                    </div>
                    <div className="w-1/2 md:w-[60%] p-2 flex flex-col justify-center">
                      <div className="relative" title={!editOn ? row.tooltip : undefined}>
                        <input
                          className={`${inputCls} ${
                            editOn
                              ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold'
                              : 'pr-10 !bg-white text-gray-700 cursor-not-allowed'
                          }`}
                          value={fields[row.key] || ''}
                          onChange={e => handleChange(row.key, e.target.value)}
                          disabled={isReadOnly || !editOn}
                          readOnly={!editOn}
                          title={!editOn ? row.tooltip : undefined}
                        />
                        {!editOn && (
                          <div
                            className="absolute inset-y-0 right-0 flex items-center pr-3 cursor-help"
                            title={row.tooltip}
                          >
                            <Lock className="w-4 h-4 text-emerald-700" />
                          </div>
                        )}
                      </div>
                      <span className="text-[10px] text-gray-500 mt-1 pl-1">{row.hint}</span>
                    </div>
                  </div>
                ));
              })()}
            </div>
          </div>

          <div className="mt-4 mb-4">
            <Field label="PURPOSE OF VALUATION">
              <select
                className={inputCls}
                value={fields.coverPurposeOfValuationDropdown || 'default'}
                onChange={e => {
                  const val = e.target.value;
                  handleChange('coverPurposeOfValuationDropdown', val);
                  if (val === 'default') {
                    handleChange('coverPurposeOfValuation', DEFAULT_COVER_PURPOSE);
                  } else {
                    handleChange('coverPurposeOfValuation', '');
                  }
                }}
                disabled={isReadOnly}
              >
                <option value="default">{DEFAULT_COVER_PURPOSE}</option>
                <option value="other">Other</option>
              </select>
            </Field>
            {fields.coverPurposeOfValuationDropdown === 'other' && (
              <div className="mt-3">
                <textarea
                  className={inputCls}
                  rows={3}
                  placeholder="Enter custom purpose of valuation..."
                  value={fields.coverPurposeOfValuation || ''}
                  onChange={e => handleChange('coverPurposeOfValuation', e.target.value)}
                  disabled={isReadOnly}
                />
              </div>
            )}
          </div>

          <div className="border border-green-200 bg-green-50 rounded-xl p-4 mb-4">
            <h3 className="font-bold text-gray-700 mb-4">PREPARED BY</h3>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Company/Entity Name">
                <input
                  className={inputCls}
                  value={fields.coverPreparedByCompany || ''}
                  onChange={e => handleChange('coverPreparedByCompany', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Professional Designation">
                <input
                  className={inputCls}
                  value={fields.coverPreparedByDesignation || ''}
                  onChange={e => handleChange('coverPreparedByDesignation', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
            <div className="border border-blue-200 bg-blue-50 rounded-md p-4 mt-4 mb-4">
              <h4 className="font-bold text-gray-700 mb-3">Address</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Plot Number">
                  <input
                    className={inputCls}
                    value={fields.coverPreparedByPlotNo || ''}
                    onChange={e => handleChange('coverPreparedByPlotNo', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Street/Locality">
                  <input
                    className={inputCls}
                    value={fields.coverPreparedByStreet || ''}
                    onChange={e => handleChange('coverPreparedByStreet', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="City">
                  <input
                    className={inputCls}
                    value={fields.coverPreparedByCity || ''}
                    onChange={e => handleChange('coverPreparedByCity', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="State">
                  <input
                    className={inputCls}
                    value={fields.coverPreparedByState || ''}
                    onChange={e => handleChange('coverPreparedByState', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="PIN Code">
                  <input
                    className={inputCls}
                    value={fields.coverPreparedByPinCode || ''}
                    onChange={e => handleChange('coverPreparedByPinCode', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Phone (Landline)">
                <input
                  className={inputCls}
                  value={fields.coverPreparedByPhone || ''}
                  onChange={e => handleChange('coverPreparedByPhone', e.target.value.replace(/[^0-9]/g, ''))}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Mobile Number">
                <input
                  className={inputCls}
                  value={fields.coverPreparedByMobile || ''}
                  onChange={e => handleChange('coverPreparedByMobile', e.target.value.replace(/[a-zA-Z]/g, ''))}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 2: VALUATION REPORT
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="VALUATION REPORT" number={2} id="sec-valuation-report">
          {/* Container 2.1: Case & Visit Metadata (Without visible heading in UI) */}
          <div
            className="rounded-xl border p-5 shadow-xs"
            style={{ backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }}
          >
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Branch Name">
                <input
                  type="text"
                  list="shriram-branch-list"
                  className={inputCls}
                  value={fields.branchName || ''}
                  onChange={e => handleChange('branchName', toTitleCase(e.target.value))}
                  onBlur={e => handleChange('branchName', toTitleCase(e.target.value).trim())}
                  disabled={isReadOnly}
                  placeholder="e.g. Bhubaneswar"
                />
                <datalist id="shriram-branch-list">
                  {SHRIRAM_BRANCH_SUGGESTIONS.map(branch => (
                    <option key={branch} value={branch} />
                  ))}
                </datalist>
              </Field>

              <DropdownWithCustomInput
                label="Type of Case"
                fieldKey="typeOfCase"
                options={TYPE_OF_CASE_OPTIONS}
                fields={fields}
                handleChange={handleChange}
                isReadOnly={isReadOnly}
                customPlaceholder="Enter custom type of case..."
              />

              <DropdownWithCustomInput
                label="Valuer Name"
                fieldKey="valuerName"
                options={VALUER_NAME_OPTIONS}
                fields={fields}
                handleChange={handleChange}
                isReadOnly={isReadOnly}
                customPlaceholder="Enter custom valuer name..."
              />

              <Field label="Date of Visit">
                <div>
                  <BaseDateInput
                    value={fields.dateOfVisit || ''}
                    onChange={val => handleChange('dateOfVisit', val)}
                    max={fields.dateOfReport || undefined}
                    disabled={isReadOnly}
                    placeholder="DD/MM/YYYY"
                    className={isVisitAfterReport ? '!border-red-500 !ring-red-500/30 !bg-red-50/40' : ''}
                  />
                  {isVisitAfterReport && (
                    <p className="mt-1 text-xs font-medium text-red-600">
                      Date of Visit must be less than or equal to Date of Report ({formatReportDate(fields.dateOfReport)}).
                    </p>
                  )}
                </div>
              </Field>

              <Field
                label={
                  <>
                    <span>Case Ref. No</span>
                    <NaCheckbox
                      checked={!!fields.shriramCaseRefNoNA}
                      onToggle={checked => handleChange('shriramCaseRefNoNA', checked)}
                      disabled={isReadOnly}
                    />
                  </>
                }
              >
                <input
                  type="text"
                  className={inputCls}
                  value={fields.shriramCaseRefNoNA ? 'NA' : (fields.shriramCaseRefNo || '')}
                  onChange={e =>
                    handleChange('shriramCaseRefNo', e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))
                  }
                  disabled={isReadOnly || !!fields.shriramCaseRefNoNA}
                  placeholder="Alphanumeric Uppercase (e.g. SHFL2026001)"
                />
              </Field>

              <Field label="Date of Report">
                <BaseDateInput
                  value={fields.dateOfReport || ''}
                  onChange={val => handleChange('dateOfReport', val)}
                  disabled={isReadOnly}
                  placeholder="DD/MM/YYYY"
                />
              </Field>

              <Field
                span={2}
                label={
                  <>
                    <span>Contacted Person for property inspection (Name/ Mobile)</span>
                    <NaCheckbox
                      checked={!!fields.contactPersonInspectionNA}
                      onToggle={checked => handleChange('contactPersonInspectionNA', checked)}
                      disabled={isReadOnly}
                    />
                  </>
                }
              >
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.contactPersonInspectionNA ? 'NA' : (fields.contactPersonName || '')}
                    onChange={e => handleChange('contactPersonName', e.target.value)}
                    disabled={isReadOnly || !!fields.contactPersonInspectionNA}
                    placeholder="Contact Person Name"
                  />
                  <div>
                    <input
                      type="text"
                      inputMode="numeric"
                      maxLength={10}
                      className={inputCls}
                      value={fields.contactPersonInspectionNA ? 'NA' : (fields.contactPersonMobile || '')}
                      onChange={e =>
                        handleChange('contactPersonMobile', e.target.value.replace(/\D/g, '').slice(0, 10))
                      }
                      disabled={isReadOnly || !!fields.contactPersonInspectionNA}
                      placeholder="10-digit Mobile Number"
                    />
                    {!fields.contactPersonInspectionNA &&
                      fields.contactPersonMobile &&
                      fields.contactPersonMobile.length > 0 &&
                      fields.contactPersonMobile.length < 10 && (
                        <p className="mt-1 text-xs font-medium text-amber-700">
                          Please enter a 10-digit mobile number ({fields.contactPersonMobile.length}/10).
                        </p>
                      )}
                  </div>
                </div>
              </Field>
            </div>
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 3: BASIC DETAILS
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="BASIC DETAILS" number={3} id="sec-basic-details">
          <div className="space-y-5">
            {/* Container 3.1: Applicant & Property Classification (Without visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs"
              style={{ backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="1. Applicant/s Name/s" span={2}>
                  <ApplicantTagInput
                    tags={Array.isArray(fields.applicantNames) ? fields.applicantNames : []}
                    onChangeTags={(nextTags, combined) => {
                      setFields(prev => ({
                        ...prev,
                        applicantNames: nextTags,
                        applicantName: combined,
                      }));
                    }}
                    disabled={isReadOnly}
                  />
                </Field>

                <DropdownWithCustomInput
                  label="2. Type of property"
                  fieldKey="propertyType"
                  options={TYPE_OF_PROPERTY_OPTIONS}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  customPlaceholder="Enter custom property type..."
                />

                <DropdownWithCustomInput
                  label="Current Usage"
                  fieldKey="currentUsage"
                  options={CURRENT_USAGE_OPTIONS}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  customPlaceholder="Enter custom usage..."
                />
              </div>
            </div>

            {/* Container 3.2: Property Addresses (Without visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#FEF2F2', borderColor: '#FECACA' }}
            >
              <Field
                label={
                  <>
                    <span>3. Address at site</span>
                    <label className="flex items-center gap-1.5 cursor-pointer select-none font-normal normal-case tracking-normal ml-3 shrink-0">
                      <input
                        type="checkbox"
                        checked={!!fields.useStructuredAddressHelper}
                        onChange={e => handleChange('useStructuredAddressHelper', e.target.checked)}
                        disabled={isReadOnly}
                        className="w-3.5 h-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                      />
                      <span className="text-[11px] font-semibold text-slate-600">
                        Use Structured Address Helper
                      </span>
                    </label>
                  </>
                }
              >
                <div className="space-y-3">
                  {fields.useStructuredAddressHelper && (
                    <div className="bg-white/90 border border-rose-200 rounded-lg p-3.5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                      {STRUCTURED_ADDRESS_FIELDS.map(cfg => (
                        <div key={cfg.key}>
                          <label className="block text-[11px] font-semibold text-slate-600 uppercase tracking-wide mb-1">
                            {cfg.label}
                          </label>
                          <input
                            type="text"
                            inputMode={cfg.isPin ? 'numeric' : undefined}
                            maxLength={cfg.isPin ? 6 : undefined}
                            className={inputCls}
                            value={fields[cfg.key] || ''}
                            onChange={e => {
                              const nextVal = cfg.isPin
                                ? e.target.value.replace(/\D/g, '').slice(0, 6)
                                : e.target.value;
                              handleChange(cfg.key, nextVal);
                            }}
                            disabled={isReadOnly}
                            placeholder={cfg.placeholder}
                          />
                          {cfg.isPin &&
                            fields[cfg.key] &&
                            String(fields[cfg.key]).length > 0 &&
                            String(fields[cfg.key]).length < 6 && (
                              <p className="mt-1 text-[11px] font-medium text-amber-700">
                                Enter 6-digit PIN ({String(fields[cfg.key]).length}/6)
                              </p>
                            )}
                        </div>
                      ))}
                    </div>
                  )}

                  <textarea
                    rows={3}
                    className={`${inputCls} resize-y min-h-20`}
                    value={fields.addressAtSite || ''}
                    onChange={e => handleChange('addressAtSite', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="Enter full address at site..."
                  />
                </div>
              </Field>

              <Field
                label={
                  <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                    <span>Address as per document</span>
                    <div className="flex items-center gap-4">
                      <label className="flex items-center gap-1.5 cursor-pointer select-none font-normal normal-case tracking-normal">
                        <input
                          type="checkbox"
                          checked={fields.sameAsAddressAtSite !== false}
                          onChange={e => handleChange('sameAsAddressAtSite', e.target.checked)}
                          disabled={isReadOnly}
                          className="w-3.5 h-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span className="text-[11px] font-semibold text-slate-600">
                          Same as Address at site
                        </span>
                      </label>
                      <EditToggleSwitch
                        checked={isAddressDocEditable}
                        onToggle={next => handleChange('addressAsPerDocumentEditOn', next)}
                        disabled={isReadOnly}
                      />
                    </div>
                  </div>
                }
              >
                <div
                  className="relative"
                  title={!isAddressDocEditable ? '>>Prefill from section 3, "Address at site"<<' : undefined}
                >
                  <textarea
                    rows={3}
                    className={`${inputCls} pr-10 resize-y min-h-20 ${
                      isAddressDocEditable
                        ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950'
                        : '!bg-white text-gray-700 cursor-not-allowed'
                    }`}
                    value={isAddressDocEditable ? (fields.addressAsPerDocument || '') : (fields.addressAtSite || '')}
                    onChange={e => handleChange('addressAsPerDocument', e.target.value)}
                    disabled={isReadOnly}
                    readOnly={!isAddressDocEditable}
                    placeholder="Enter address as per document..."
                    title={!isAddressDocEditable ? '>>Prefill from section 3, "Address at site"<<' : undefined}
                  />
                  {!isAddressDocEditable && (
                    <div
                      className="absolute top-2.5 right-3 flex items-center cursor-help"
                      title='>>Prefill from section 3, "Address at site"<<'
                    >
                      <Lock className="w-4 h-4 text-emerald-700" />
                    </div>
                  )}
                </div>
              </Field>
            </div>

            {/* Container 3.3: Prior Valuation History (Without visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#FEFCE8', borderColor: '#FEF08A' }}
            >
              <Field label="4. Has the valuator done valuation of this property before this? If yes, when, for whom?">
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-6 pt-1">
                    {(['No', 'Yes'] as const).map(choice => (
                      <label key={choice} className="flex items-center gap-2 cursor-pointer select-none">
                        <input
                          type="radio"
                          name="shriramPreviousValuationChoice"
                          value={choice}
                          checked={(fields.previousValuationChoice || 'No') === choice}
                          onChange={() => handleChange('previousValuationChoice', choice)}
                          disabled={isReadOnly}
                          className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                        />
                        <span className="text-sm font-medium text-slate-800">{choice}</span>
                      </label>
                    ))}
                  </div>

                  {fields.previousValuationChoice === 'Yes' && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
                      <Field label="When">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.previousValuationWhen || ''}
                          onChange={e => handleChange('previousValuationWhen', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="e.g. DD/MM/YYYY or Year"
                        />
                      </Field>
                      <Field label="For Whom">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.previousValuationForWhom || ''}
                          onChange={e => handleChange('previousValuationForWhom', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="e.g. Client / Institution name"
                        />
                      </Field>
                    </div>
                  )}
                </div>
              </Field>
            </div>
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 4: SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="Sanction Plan Approval & Document Details" number={4} id="sec-sanction">
          <div className="space-y-6">
            <div className="grid md:grid-cols-2 gap-4">
              <div className="md:col-span-2">
                <Field label="14. Sanctioned plans verified with approval no">
                  <textarea
                    rows={2}
                    className={inputCls}
                    value={fields.sanctionPlanNo || ''}
                    onChange={e => handleChange('sanctionPlanNo', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>

              <Field label="15. Ownership type (Leasehold/ Freehold)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.ownershipType || ''}
                  onChange={e => handleChange('ownershipType', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="16. Property documents verified" span={2}>
                <DocumentsProvidedCheckboxGroup
                  value={fields.documentsVerified}
                  onChange={(val) => handleChange('documentsVerified', val)}
                  isReadOnly={isReadOnly}
                />
              </Field>

              <Field label="17. Is the property within Municipal Limits">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.withinMunicipalLimits || ''}
                  onChange={e => handleChange('withinMunicipalLimits', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="18. Permissible usage allow as per master plan">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.permissibleUsage || ''}
                  onChange={e => handleChange('permissibleUsage', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>

            {/* Setbacks Table */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                19. Setbacks Details
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-slate-800">
                  <thead className="bg-slate-200 text-slate-700 font-bold">
                    <tr>
                      <th className="p-2 text-left">Setbacks</th>
                      <th className="p-2 text-left">As per plan/ Bye laws</th>
                      <th className="p-2 text-left">Actual at site</th>
                      <th className="p-2 text-left">Deviation</th>
                      <th className="p-2 text-left">Remarks</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="p-2 font-bold">Front</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackFrontPlan || ''} onChange={e => handleChange('setbackFrontPlan', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackFrontSite || ''} onChange={e => handleChange('setbackFrontSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackFrontDev || ''} onChange={e => handleChange('setbackFrontDev', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackFrontRemarks || ''} onChange={e => handleChange('setbackFrontRemarks', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold">Side 1 (Left)</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide1Plan || ''} onChange={e => handleChange('setbackSide1Plan', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide1Site || ''} onChange={e => handleChange('setbackSide1Site', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide1Dev || ''} onChange={e => handleChange('setbackSide1Dev', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide1Remarks || ''} onChange={e => handleChange('setbackSide1Remarks', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold">Side 2 (Right)</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide2Plan || ''} onChange={e => handleChange('setbackSide2Plan', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide2Site || ''} onChange={e => handleChange('setbackSide2Site', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide2Dev || ''} onChange={e => handleChange('setbackSide2Dev', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackSide2Remarks || ''} onChange={e => handleChange('setbackSide2Remarks', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold">Rear</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackRearPlan || ''} onChange={e => handleChange('setbackRearPlan', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackRearSite || ''} onChange={e => handleChange('setbackRearSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackRearDev || ''} onChange={e => handleChange('setbackRearDev', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.setbackRearRemarks || ''} onChange={e => handleChange('setbackRearRemarks', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Floor Wise Area Table */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                20. Floor Wise Area (In Sft.)
              </h4>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Permissible Area (SBUA)">
                  <UnitInput
                    className={inputCls}
                    value={fields.perm4th || ''}
                    onChange={val => handleChange('perm4th', val)}
                    disabled={isReadOnly}
                    suffix="Sq.ft."
                  />
                </Field>
                <Field label="Total Constructed Area (SBUA)">
                  <UnitInput
                    className={inputCls}
                    value={fields.const4th || ''}
                    onChange={val => handleChange('const4th', val)}
                    disabled={isReadOnly}
                    suffix="Sq.ft."
                  />
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 5: PROPERTY DETAILS
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="PROPERTY DETAILS" number={5} id="sec-property-details">
          <div className="space-y-5">
            {/* Container 5.1: 9. Occupant (With visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#FAF5FF', borderColor: '#E9D5FF' }}
            >
              <h3 className="text-xs font-bold text-purple-900 uppercase tracking-wider border-b border-purple-200 pb-2">
                9. Occupant
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field
                  label={
                    <div className="flex items-center justify-between w-full gap-2">
                      <span>Vacant/Occupied</span>
                      <EditToggleSwitch
                        checked={!!fields.occupancyStatusEditOn}
                        onToggle={next => handleChange('occupancyStatusEditOn', next)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <div
                    className={`relative flex items-center justify-between min-h-10.5 px-3 py-2 rounded-lg border transition-all ${
                      fields.occupancyStatusEditOn
                        ? 'bg-[#DCFCE7] border-emerald-500 text-emerald-950'
                        : 'bg-white border-[#dee2e6] text-gray-700 cursor-not-allowed'
                    }`}
                    title={
                      !fields.occupancyStatusEditOn
                        ? '>>Auto calculating from [Section 3 "Current Usage" == "Vacant" ? "Vacant" : "Occupied"]<<'
                        : undefined
                    }
                  >
                    <div className="flex items-center gap-5">
                      {(['Vacant', 'Occupied'] as const).map(opt => (
                        <label
                          key={opt}
                          className={`flex items-center gap-2 select-none text-sm font-medium ${
                            isReadOnly || !fields.occupancyStatusEditOn ? 'cursor-not-allowed opacity-90' : 'cursor-pointer'
                          }`}
                        >
                          <input
                            type="radio"
                            name="shriramVacantOccupied"
                            value={opt}
                            checked={effectiveVacantOccupied === opt}
                            onChange={() => handleChange('occupancyStatus', opt)}
                            disabled={isReadOnly || !fields.occupancyStatusEditOn}
                            className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                    {!fields.occupancyStatusEditOn && (
                      <div
                        className="flex items-center cursor-help shrink-0 pl-2"
                        title='>>Auto calculating from [Section 3 "Current Usage" == "Vacant" ? "Vacant" : "Occupied"]<<'
                      >
                        <Lock className="w-4 h-4 text-emerald-700" />
                      </div>
                    )}
                  </div>
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <div className="flex items-center">
                        <span>Name of Occupant</span>
                        <NaCheckbox
                          checked={!!fields.occupantNameNA}
                          onToggle={checked => handleChange('occupantNameNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                      <EditToggleSwitch
                        checked={!!fields.occupantNameEditOn}
                        onToggle={next => handleChange('occupantNameEditOn', next)}
                        disabled={isReadOnly || !!fields.occupantNameNA}
                      />
                    </div>
                  }
                >
                  <div
                    className="relative"
                    title={
                      isOccupantNameAutoLocked
                        ? '>>Auto calculating from [Section 5 "Vacant/Occupied" == "Vacant" ? "NA(Vacant)" : Manual Entry]<<'
                        : undefined
                    }
                  >
                    <input
                      type="text"
                      className={`${inputCls} ${isOccupantNameAutoLocked ? 'pr-10 !bg-white text-gray-700 cursor-not-allowed' : isOccupantNameGreenEditable ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950' : ''}`}
                      value={
                        fields.occupantNameNA
                          ? 'NA'
                          : isOccupantNameAutoLocked
                            ? 'NA(Vacant)'
                            : (fields.occupantName || '')
                      }
                      onChange={e => handleChange('occupantName', e.target.value)}
                      disabled={isReadOnly || !!fields.occupantNameNA}
                      readOnly={isOccupantNameAutoLocked}
                      placeholder={
                        effectiveVacantOccupied === 'Occupied'
                          ? 'Enter occupant name...'
                          : 'NA(Vacant)'
                      }
                      title={
                        isOccupantNameAutoLocked
                          ? '>>Auto calculating from [Section 5 "Vacant/Occupied" == "Vacant" ? "NA(Vacant)" : Manual Entry]<<'
                          : undefined
                      }
                    />
                    {isOccupantNameAutoLocked && (
                      <div
                        className="absolute inset-y-0 right-0 flex items-center pr-3 cursor-help"
                        title='>>Auto calculating from [Section 5 "Vacant/Occupied" == "Vacant" ? "NA(Vacant)" : Manual Entry]<<'
                      >
                        <Lock className="w-4 h-4 text-emerald-700" />
                      </div>
                    )}
                  </div>
                </Field>

                <DropdownWithCustomInput
                  label="Relation with applicant"
                  fieldKey="occupantRelation"
                  options={RELATION_WITH_APPLICANT_OPTIONS}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  naKey="occupantRelationNA"
                  customPlaceholder="Enter custom relation..."
                />
              </div>
            </div>

            {/* Container 5.2: 10. Building details (With visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#F0FDFA', borderColor: '#99F6E4' }}
            >
              <h3 className="text-xs font-bold text-teal-900 uppercase tracking-wider border-b border-teal-200 pb-2">
                10. Building details
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Property Demarcation">
                  <div className="flex items-center gap-5 min-h-10.5 px-3 py-2 rounded-lg border border-[#dee2e6] bg-white">
                    {(['Yes', 'No', 'Partial'] as const).map(opt => (
                      <label key={opt} className="flex items-center gap-2 cursor-pointer select-none text-sm font-medium text-slate-800">
                        <input
                          type="radio"
                          name="shriramPropertyDemarcation"
                          value={opt}
                          checked={(fields.propertyDemarcation || '') === opt}
                          onChange={() => handleChange('propertyDemarcation', opt)}
                          disabled={isReadOnly}
                          className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </Field>

                <Field
                  span={2}
                  label={
                    <div className="flex items-center justify-between w-full gap-2">
                      <span>Property Identified through</span>
                      <EditToggleSwitch
                        checked={!!fields.propertyIdentifiedThroughEditOn}
                        onToggle={next => handleChange('propertyIdentifiedThroughEditOn', next)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <div
                    className="relative"
                    title={
                      !fields.propertyIdentifiedThroughEditOn
                        ? '>>Prefill from section 2, "Contacted Person for property inspection (Name/ Mobile)"<<'
                        : undefined
                    }
                  >
                    <input
                      type="text"
                      className={`${inputCls} pr-10 ${
                        fields.propertyIdentifiedThroughEditOn
                          ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950'
                          : '!bg-white text-gray-700 cursor-not-allowed'
                      }`}
                      value={
                        fields.propertyIdentifiedThroughEditOn
                          ? (fields.propertyIdentifiedThrough || '')
                          : (fields.contactPersonInspection || '')
                      }
                      onChange={e => handleChange('propertyIdentifiedThrough', e.target.value)}
                      disabled={isReadOnly}
                      readOnly={!fields.propertyIdentifiedThroughEditOn}
                      placeholder="Identified through..."
                      title={
                        !fields.propertyIdentifiedThroughEditOn
                          ? '>>Prefill from section 2, "Contacted Person for property inspection (Name/ Mobile)"<<'
                          : undefined
                      }
                    />
                    {!fields.propertyIdentifiedThroughEditOn && (
                      <div
                        className="absolute inset-y-0 right-0 flex items-center pr-3 cursor-help"
                        title='>>Prefill from section 2, "Contacted Person for property inspection (Name/ Mobile)"<<'
                      >
                        <Lock className="w-4 h-4 text-emerald-700" />
                      </div>
                    )}
                  </div>
                </Field>

                <Field label="Type of structure">
                  <SelectWithCustom
                    multiple
                    options={TYPE_OF_STRUCTURE_OPTIONS}
                    includeNA
                    value={fields.structureType || ''}
                    onChange={val => handleChange('structureType', val)}
                    disabled={isReadOnly}
                    customPlaceholder="Enter custom structure type..."
                  />
                </Field>

                <Field
                  label={
                    <>
                      <span>Land/Plot Area(UDS)</span>
                      <NaCheckbox
                        checked={!!fields.plotAreaUdsNA}
                        onToggle={checked => handleChange('plotAreaUdsNA', checked)}
                        disabled={isReadOnly}
                      />
                    </>
                  }
                >
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      className={`${inputCls} flex-1`}
                      value={fields.plotAreaUdsNA ? 'NA' : (fields.plotAreaUdsValue || '')}
                      onChange={e => handleChange('plotAreaUdsValue', sanitizePositiveFloat(e.target.value))}
                      disabled={isReadOnly || !!fields.plotAreaUdsNA}
                      placeholder="Area"
                    />
                    <select
                      className={`${selectCls} w-28 shrink-0`}
                      value={fields.plotAreaUdsUnit || 'sqft'}
                      onChange={e => handleChange('plotAreaUdsUnit', e.target.value)}
                      disabled={isReadOnly || !!fields.plotAreaUdsNA}
                    >
                      {LAND_UDS_UNIT_OPTIONS.map(u => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>
                </Field>

                <IntegerStepperInput
                  label="No of Blocks"
                  fieldKey="noOfBlocks"
                  naKey="noOfBlocksNA"
                  min={1}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  placeholder="1"
                />

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span>No of Units</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 cursor-pointer select-none font-normal normal-case tracking-normal shrink-0">
                          <input
                            type="checkbox"
                            checked={!!fields.noOfUnitsInsideVisitNotDone}
                            onChange={e => handleChange('noOfUnitsInsideVisitNotDone', e.target.checked)}
                            disabled={isReadOnly}
                            className="w-3.5 h-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span className="text-[10px] font-semibold text-slate-600">Inside visit not done</span>
                        </label>
                        <NaCheckbox
                          checked={!!fields.noOfUnitsNA}
                          onToggle={checked => handleChange('noOfUnitsNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    </div>
                  }
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    className={inputCls}
                    value={
                      fields.noOfUnitsInsideVisitNotDone
                        ? 'Inside visit not done'
                        : fields.noOfUnitsNA
                          ? 'NA'
                          : (fields.noOfUnits || '')
                    }
                    onChange={e => handleChange('noOfUnits', sanitizePositiveInt(e.target.value))}
                    disabled={isReadOnly || !!fields.noOfUnitsInsideVisitNotDone || !!fields.noOfUnitsNA}
                    placeholder="Enter number of units"
                  />
                </Field>

                <DropdownWithCustomInput
                  label="No. of Floors"
                  fieldKey="noOfFloors"
                  options={NO_OF_FLOORS_OPTIONS}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  naKey="noOfFloorsNA"
                  customPlaceholder="Enter custom floors..."
                />

                <IntegerStepperInput
                  label="No. of Lifts"
                  fieldKey="noOfLifts"
                  naKey="noOfLiftsNA"
                  min={0}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  placeholder="0"
                />

                <DropdownWithCustomInput
                  label="Located on Floor No."
                  fieldKey="floorNo"
                  options={FLOOR_NO_OPTIONS}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  naKey="floorNoNA"
                  customPlaceholder="Enter custom floor..."
                />
              </div>
            </div>

            {/* Container 5.3: 11. Unit details (With visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#FDF2F8', borderColor: '#FBCFE8' }}
            >
              <h3 className="text-xs font-bold text-pink-900 uppercase tracking-wider border-b border-pink-200 pb-2">
                11. Unit details
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <DropdownWithCustomInput
                  label="No. of rooms"
                  fieldKey="noOfRooms"
                  options={NO_OF_ROOMS_OPTIONS}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  naKey="noOfRoomsNA"
                  customPlaceholder="Enter custom rooms..."
                />

                <Field label="Built up area(SBUA)">
                  <div className="flex gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      className={`${inputCls} flex-1 font-semibold text-slate-900`}
                      value={fields.builtUpAreaSbuaValue || ''}
                      onChange={e => handleChange('builtUpAreaSbuaValue', sanitizePositiveFloat(e.target.value))}
                      disabled={isReadOnly}
                    />
                    <select
                      className={`${selectCls} w-28 shrink-0`}
                      value={fields.builtUpAreaSbuaUnit || 'Sft.'}
                      onChange={e => handleChange('builtUpAreaSbuaUnit', e.target.value)}
                      disabled={isReadOnly}
                    >
                      {SBUA_UNIT_OPTIONS.map(u => (
                        <option key={u} value={u}>{u}</option>
                      ))}
                    </select>
                  </div>
                </Field>

                <Field
                  label={
                    <>
                      <span>Carpet area(approx.)</span>
                      <NaCheckbox
                        checked={!!fields.carpetAreaNA}
                        onToggle={checked => handleChange('carpetAreaNA', checked)}
                        disabled={isReadOnly}
                      />
                    </>
                  }
                >
                  <div>
                    <div className="relative flex items-center">
                      <input
                        type="text"
                        inputMode="decimal"
                        className={`${inputCls} pr-14 ${isCarpetExceedsSbua ? '!border-amber-500 !bg-amber-50/40' : ''}`}
                        value={fields.carpetAreaNA ? 'NA' : (fields.carpetAreaValue || '')}
                        onChange={e => handleChange('carpetAreaValue', sanitizePositiveFloat(e.target.value))}
                        disabled={isReadOnly || !!fields.carpetAreaNA}
                      />
                      {!fields.carpetAreaNA && (
                        <span className="absolute right-3 text-xs font-semibold text-slate-500 pointer-events-none">
                          sqft
                        </span>
                      )}
                    </div>
                    {isCarpetExceedsSbua && (
                      <p className="mt-1 text-xs font-medium text-amber-700">
                        Soft warning: Carpet area ({carpetNumericVal} sqft) exceeds Built up area (SBUA: {sbuaNumericVal} {fields.builtUpAreaSbuaUnit || 'Sft.'}).
                      </p>
                    )}
                  </div>
                </Field>

                <Field
                  span={3}
                  label={
                    <>
                      <span>Remarks on view from property</span>
                      <NaCheckbox
                        checked={!!fields.viewRemarksNA}
                        onToggle={checked => handleChange('viewRemarksNA', checked)}
                        disabled={isReadOnly}
                      />
                    </>
                  }
                >
                  <textarea
                    rows={2}
                    className={`${inputCls} resize-y min-h-16`}
                    value={fields.viewRemarksNA ? 'NA' : (fields.viewRemarks || '')}
                    onChange={e => handleChange('viewRemarks', e.target.value)}
                    disabled={isReadOnly || !!fields.viewRemarksNA}
                    placeholder="Enter remarks on view from property..."
                  />
                </Field>
              </div>
            </div>

            {/* Container 5.4: 12. Quality of construction (Good /Avg./ Bad) (With visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }}
            >
              <h3 className="text-xs font-bold text-indigo-900 uppercase tracking-wider border-b border-indigo-200 pb-2">
                12. Quality of construction (Good /Avg./ Bad)
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Exteriors">
                  <div className="flex items-center gap-6 min-h-10.5 px-3 py-2 rounded-lg border border-[#dee2e6] bg-white">
                    {(['Good', 'Avg.', 'Bad'] as const).map(opt => (
                      <label key={opt} className="flex items-center gap-2 cursor-pointer select-none text-sm font-medium text-slate-800">
                        <input
                          type="radio"
                          name="shriramExteriorQuality"
                          value={opt}
                          checked={(fields.constructionQualityExterior || 'Good') === opt}
                          onChange={() => handleChange('constructionQualityExterior', opt)}
                          disabled={isReadOnly}
                          className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </Field>

                <Field
                  label={
                    <>
                      <span>Interiors</span>
                      <NaCheckbox
                        checked={!!fields.constructionQualityInteriorNA}
                        onToggle={checked => handleChange('constructionQualityInteriorNA', checked)}
                        disabled={isReadOnly}
                      />
                    </>
                  }
                >
                  <div
                    className={`flex items-center gap-6 min-h-10.5 px-3 py-2 rounded-lg border border-[#dee2e6] ${
                      fields.constructionQualityInteriorNA ? 'bg-[#f1f3f5] text-[#6c757d]' : 'bg-white text-slate-800'
                    }`}
                  >
                    {(['Good', 'Avg.', 'Bad'] as const).map(opt => (
                      <label
                        key={opt}
                        className={`flex items-center gap-2 select-none text-sm font-medium ${
                          isReadOnly || !!fields.constructionQualityInteriorNA ? 'cursor-not-allowed opacity-70' : 'cursor-pointer'
                        }`}
                      >
                        <input
                          type="radio"
                          name="shriramInteriorQuality"
                          value={opt}
                          checked={!fields.constructionQualityInteriorNA && (fields.constructionQualityInterior || 'Good') === opt}
                          onChange={() => handleChange('constructionQualityInterior', opt)}
                          disabled={isReadOnly || !!fields.constructionQualityInteriorNA}
                          className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </Field>
              </div>
            </div>

            {/* Container 5.5: Age & Residual Life (Without visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs"
              style={{ backgroundColor: '#F7FEE7', borderColor: '#D9F99D' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span>13. Age of the property</span>
                      <div className="flex items-center gap-3">
                        <label className="flex items-center gap-1.5 cursor-pointer select-none font-normal normal-case tracking-normal shrink-0">
                          <input
                            type="checkbox"
                            checked={!!fields.propertyAgeUnderConstruction}
                            onChange={e => handleChange('propertyAgeUnderConstruction', e.target.checked)}
                            disabled={isReadOnly}
                            className="w-3.5 h-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span className="text-[10px] font-semibold text-slate-600">Under construction</span>
                        </label>
                        <NaCheckbox
                          checked={!!fields.propertyAgeNA}
                          onToggle={checked => handleChange('propertyAgeNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    </div>
                  }
                >
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      inputMode="numeric"
                      className={`${inputCls} ${!fields.propertyAgeUnderConstruction && !fields.propertyAgeNA ? 'pr-16' : ''}`}
                      value={
                        fields.propertyAgeUnderConstruction
                          ? 'Under construction'
                          : fields.propertyAgeNA
                            ? 'NA'
                            : (fields.propertyAgeYears || '')
                      }
                      onChange={e => handleChange('propertyAgeYears', sanitizePositiveInt(e.target.value))}
                      disabled={isReadOnly || !!fields.propertyAgeUnderConstruction || !!fields.propertyAgeNA}
                    />
                    {!fields.propertyAgeUnderConstruction && !fields.propertyAgeNA && (
                      <span className="absolute right-3 text-xs font-semibold text-slate-500 pointer-events-none">
                        Years
                      </span>
                    )}
                  </div>
                </Field>

                <Field
                  label={
                    <>
                      <span>Residual life</span>
                      <NaCheckbox
                        checked={!!fields.residualLifeNA}
                        onToggle={checked => handleChange('residualLifeNA', checked)}
                        disabled={isReadOnly}
                      />
                    </>
                  }
                >
                  <div className="relative flex items-center">
                    <input
                      type="text"
                      inputMode="numeric"
                      className={`${inputCls} ${!fields.residualLifeNA ? 'pr-16' : ''}`}
                      value={fields.residualLifeNA ? 'NA' : (fields.residualLifeValue || '')}
                      onChange={e => handleChange('residualLifeValue', sanitizePositiveInt(e.target.value))}
                      disabled={isReadOnly || !!fields.residualLifeNA}
                    />
                    {!fields.residualLifeNA && (
                      <span className="absolute right-3 text-xs font-semibold text-slate-500 pointer-events-none">
                        -Years
                      </span>
                    )}
                  </div>
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 6: SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS" number={6} id="sec-sanction-approval">
          <div className="space-y-5">
            {/* Container 6.1: Approvals & Legal Verification (Without visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field
                  span={2}
                  label={
                    <>
                      <span>14. Sanctioned plans verified with approval no</span>
                      <NaCheckbox
                        checked={!!fields.sanctionPlanNoNA}
                        onToggle={checked => handleChange('sanctionPlanNoNA', checked)}
                        disabled={isReadOnly}
                      />
                    </>
                  }
                >
                  <textarea
                    rows={2}
                    className={`${inputCls} resize-y min-h-16`}
                    value={fields.sanctionPlanNoNA ? 'NA' : (fields.sanctionPlanNo || '')}
                    onChange={e => handleChange('sanctionPlanNo', e.target.value)}
                    disabled={isReadOnly || !!fields.sanctionPlanNoNA}
                    placeholder="Enter sanctioned plan approval details..."
                  />
                </Field>

                <Field span={2} label="15. Ownership type (Leasehold/ Freehold)">
                  <div className="flex items-center gap-6 min-h-10.5 px-3 py-2 rounded-lg border border-[#dee2e6] bg-white">
                    {(['Freehold', 'Leasehold'] as const).map(opt => (
                      <label key={opt} className="flex items-center gap-2 cursor-pointer select-none text-sm font-medium text-slate-800">
                        <input
                          type="radio"
                          name="shriramOwnershipType"
                          value={opt}
                          checked={(fields.ownershipType || 'Freehold') === opt}
                          onChange={() => handleChange('ownershipType', opt)}
                          disabled={isReadOnly}
                          className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                </Field>

                <Field span={2} label="16. Property documents verified">
                  <DocumentsProvidedCheckboxGroup
                    value={fields.documentsVerified}
                    onChange={(val) => handleChange('documentsVerified', val)}
                    options={PROPERTY_DOCUMENTS_VERIFIED_OPTIONS}
                    isReadOnly={isReadOnly}
                  />
                </Field>

                <Field label="17. Is the property within Municipal Limits">
                  <div className="space-y-2.5">
                    <div className="flex items-center gap-6 min-h-10.5 px-3 py-2 rounded-lg border border-[#dee2e6] bg-white">
                      {(['Yes', 'No'] as const).map(opt => (
                        <label key={opt} className="flex items-center gap-2 cursor-pointer select-none text-sm font-medium text-slate-800">
                          <input
                            type="radio"
                            name="shriramWithinMunicipalLimits"
                            value={opt}
                            checked={(fields.withinMunicipalLimitsChoice || '') === opt}
                            onChange={() => handleChange('withinMunicipalLimitsChoice', opt)}
                            disabled={isReadOnly}
                            className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                          />
                          <span>{opt}</span>
                        </label>
                      ))}
                    </div>
                    {(fields.withinMunicipalLimitsChoice === 'Yes' || fields.withinMunicipalLimitsChoice === 'No') && (
                      <input
                        type="text"
                        className={inputCls}
                        value={fields.withinMunicipalLimitsNote || ''}
                        onChange={e => handleChange('withinMunicipalLimitsNote', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="Jurisdiction note (e.g., Within BDA limit)"
                      />
                    )}
                  </div>
                </Field>

                <DropdownWithCustomInput
                  label="18. Permissible usage allow as per master plan"
                  fieldKey="permissibleUsage"
                  options={PERMISSIBLE_USAGE_OPTIONS}
                  fields={fields}
                  handleChange={handleChange}
                  isReadOnly={isReadOnly}
                  customPlaceholder="Enter custom permissible usage..."
                />
              </div>
            </div>

            {/* Table 6.2: 19. Setbacks (With visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-sky-200 pb-2">
                <h3 className="text-xs font-bold text-sky-900 uppercase tracking-wider">
                  19. Setbacks
                </h3>
                <div className="flex flex-wrap items-center gap-4">
                  <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-sky-900">
                    <input
                      type="checkbox"
                      checked={SETBACK_ROWS.every(r => !!fields[`${r.prefix}PlanNA`] && !!fields[`${r.prefix}SiteNA`])}
                      onChange={e => handleChange('setbacksMarkAllNA', e.target.checked)}
                      disabled={isReadOnly}
                      className="w-3.5 h-3.5 rounded border-sky-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Mark All N.A.</span>
                  </label>
                  <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-sky-900">
                    <input
                      type="checkbox"
                      checked={!!fields.setbacksMergeDevAndRemarks}
                      onChange={e => handleChange('setbacksMergeDevAndRemarks', e.target.checked)}
                      disabled={isReadOnly}
                      className="w-3.5 h-3.5 rounded border-sky-300 text-emerald-600 focus:ring-emerald-500"
                    />
                    <span>Merge Deviation & Remarks across all rows</span>
                  </label>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-slate-800 border-collapse">
                  <thead>
                    <tr className="bg-sky-100/80 text-sky-950 font-bold border-b border-sky-200">
                      <th className="p-2.5 text-left">Setbacks</th>
                      <th className="p-2.5 text-left">As per plan/ Bye laws</th>
                      <th className="p-2.5 text-left">Actual at site</th>
                      <th className="p-2.5 text-left">Deviation</th>
                      <th className="p-2.5 text-left">Remarks, if any</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-sky-200/70">
                    {SETBACK_ROWS.map((row, rowIdx) => {
                      const planKey = `${row.prefix}Plan`;
                      const siteKey = `${row.prefix}Site`;
                      const devKey = `${row.prefix}Dev`;
                      const remKey = `${row.prefix}Remarks`;
                      const planNA = !!fields[`${planKey}NA`];
                      const siteNA = !!fields[`${siteKey}NA`];

                      const updatePlanOrSiteCell = (
                        colKey: string,
                        colNAKey: string,
                        newVal: string,
                        newNA?: boolean
                      ) => {
                        setFields(prev => {
                          const next = { ...prev, [colKey]: newVal };
                          if (newNA !== undefined) next[colNAKey] = newNA;
                          const autoRowDev = computeSetbackDeviation(
                            next[planKey],
                            !!next[`${planKey}NA`],
                            next[siteKey],
                            !!next[`${siteKey}NA`]
                          );
                          if (!next[`${devKey}EditOn`]) {
                            next[devKey] = autoRowDev;
                          }
                          if (next.setbacksMergeDevAndRemarks && !next.setbacksMergedDevEditOn) {
                            const merged = computeMergedSetbackDeviation(next);
                            next.setbacksMergedDev = merged;
                            for (const r of SETBACK_ROWS) {
                              next[`${r.prefix}Dev`] = merged;
                            }
                          }
                          return next;
                        });
                      };

                      return (
                        <tr key={row.id} className="align-top">
                          <td className="p-2.5 font-bold text-slate-800 whitespace-nowrap pt-4">{row.label}</td>
                          <td className="p-2.5 min-w-36">
                            <div className="space-y-1.5">
                              <div className="flex justify-end">
                                <NaCheckbox
                                  checked={planNA}
                                  onToggle={checked =>
                                    updatePlanOrSiteCell(planKey, `${planKey}NA`, checked ? 'N.A' : '', checked)
                                  }
                                  disabled={isReadOnly}
                                />
                              </div>
                              <input
                                type="text"
                                className={`${inputCls} text-xs`}
                                value={planNA ? 'N.A' : (fields[planKey] || '')}
                                onChange={e => updatePlanOrSiteCell(planKey, `${planKey}NA`, e.target.value)}
                                disabled={isReadOnly || planNA}
                                placeholder="e.g. 3.0 m"
                              />
                            </div>
                          </td>
                          <td className="p-2.5 min-w-36">
                            <div className="space-y-1.5">
                              <div className="flex justify-end">
                                <NaCheckbox
                                  checked={siteNA}
                                  onToggle={checked =>
                                    updatePlanOrSiteCell(siteKey, `${siteKey}NA`, checked ? 'N.A' : '', checked)
                                  }
                                  disabled={isReadOnly}
                                />
                              </div>
                              <input
                                type="text"
                                className={`${inputCls} text-xs`}
                                value={siteNA ? 'N.A' : (fields[siteKey] || '')}
                                onChange={e => updatePlanOrSiteCell(siteKey, `${siteKey}NA`, e.target.value)}
                                disabled={isReadOnly || siteNA}
                                placeholder="e.g. 3.0 m"
                              />
                            </div>
                          </td>
                          {(!fields.setbacksMergeDevAndRemarks || rowIdx === 0) && (
                            <>
                              <td
                                rowSpan={fields.setbacksMergeDevAndRemarks ? SETBACK_ROWS.length : 1}
                                className="p-2.5 align-top"
                              >
                                {fields.setbacksMergeDevAndRemarks ? (
                                  <SetbackDeviationInput
                                    value={fields.setbacksMergedDev ?? 'Nil'}
                                    editOn={!!fields.setbacksMergedDevEditOn}
                                    onToggleEdit={nextEdit => handleChange('setbacksMergedDevEditOn', nextEdit)}
                                    onChangeValue={val => handleChange('setbacksMergedDev', val)}
                                    isReadOnly={isReadOnly}
                                  />
                                ) : (
                                  <SetbackDeviationInput
                                    value={fields[devKey] ?? 'Nil'}
                                    editOn={!!fields[`${devKey}EditOn`]}
                                    onToggleEdit={nextEdit => {
                                      setFields(prev => {
                                        const next = { ...prev, [`${devKey}EditOn`]: nextEdit };
                                        if (!nextEdit) {
                                          next[devKey] = computeSetbackDeviation(
                                            next[planKey],
                                            !!next[`${planKey}NA`],
                                            next[siteKey],
                                            !!next[`${siteKey}NA`]
                                          );
                                        }
                                        return next;
                                      });
                                    }}
                                    onChangeValue={val => handleChange(devKey, val)}
                                    isReadOnly={isReadOnly}
                                  />
                                )}
                              </td>
                              <td
                                rowSpan={fields.setbacksMergeDevAndRemarks ? SETBACK_ROWS.length : 1}
                                className="p-2.5 align-top"
                              >
                                {fields.setbacksMergeDevAndRemarks ? (
                                  <SetbackRemarksControl
                                    value={fields.setbacksMergedRemarks || ''}
                                    dropdownVal={fields.setbacksMergedRemarksDropdown}
                                    customVal={fields.setbacksMergedRemarksCustom}
                                    isNA={!!fields.setbacksMergedRemarksNA}
                                    onToggleNA={checked => {
                                      const val = checked ? 'N.A' : '';
                                      setFields(prev => {
                                        const next: Record<string, any> = {
                                          ...prev,
                                          setbacksMergedRemarksNA: checked,
                                          setbacksMergedRemarksDropdown: '',
                                          setbacksMergedRemarksCustom: '',
                                          setbacksMergedRemarks: val,
                                        };
                                        for (const r of SETBACK_ROWS) {
                                          next[`${r.prefix}RemarksNA`] = checked;
                                          next[`${r.prefix}RemarksDropdown`] = '';
                                          next[`${r.prefix}RemarksCustom`] = '';
                                          next[`${r.prefix}Remarks`] = val;
                                        }
                                        return next;
                                      });
                                    }}
                                    onChangeDropdown={v => {
                                      setFields(prev => {
                                        const customText = prev.setbacksMergedRemarksCustom || '';
                                        const resolved = v === 'Custom' ? customText : v;
                                        const next: Record<string, any> = {
                                          ...prev,
                                          setbacksMergedRemarksDropdown: v,
                                          ...(v !== 'Custom' ? { setbacksMergedRemarksCustom: '' } : {}),
                                          setbacksMergedRemarks: resolved,
                                        };
                                        for (const r of SETBACK_ROWS) {
                                          next[`${r.prefix}RemarksDropdown`] = v;
                                          if (v !== 'Custom') next[`${r.prefix}RemarksCustom`] = '';
                                          next[`${r.prefix}Remarks`] = resolved;
                                        }
                                        return next;
                                      });
                                    }}
                                    onChangeCustom={v => {
                                      setFields(prev => {
                                        const next: Record<string, any> = {
                                          ...prev,
                                          setbacksMergedRemarksCustom: v,
                                          setbacksMergedRemarks: v,
                                        };
                                        for (const r of SETBACK_ROWS) {
                                          next[`${r.prefix}RemarksCustom`] = v;
                                          next[`${r.prefix}Remarks`] = v;
                                        }
                                        return next;
                                      });
                                    }}
                                    isReadOnly={isReadOnly}
                                  />
                                ) : (
                                  <SetbackRemarksControl
                                    value={fields[remKey] || ''}
                                    dropdownVal={fields[`${remKey}Dropdown`]}
                                    customVal={fields[`${remKey}Custom`]}
                                    isNA={!!fields[`${remKey}NA`]}
                                    onToggleNA={checked => {
                                      handleChange(`${remKey}NA`, checked);
                                      if (checked) {
                                        handleChange(`${remKey}Dropdown`, '');
                                        handleChange(`${remKey}Custom`, '');
                                        handleChange(remKey, 'N.A');
                                      } else {
                                        handleChange(remKey, '');
                                      }
                                    }}
                                    onChangeDropdown={v => {
                                      handleChange(`${remKey}Dropdown`, v);
                                      if (v === 'Custom') {
                                        handleChange(remKey, fields[`${remKey}Custom`] || '');
                                      } else {
                                        handleChange(`${remKey}Custom`, '');
                                        handleChange(remKey, v);
                                      }
                                    }}
                                    onChangeCustom={v => {
                                      handleChange(`${remKey}Custom`, v);
                                      handleChange(remKey, v);
                                    }}
                                    isReadOnly={isReadOnly}
                                  />
                                )}
                              </td>
                            </>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Table 6.3: 20. Floor Wise Area (In Sft.) (With visible heading in UI) */}
            {(() => {
              const floorCols: FloorAreaColumn[] = Array.isArray(fields.floorWiseColumns)
                ? fields.floorWiseColumns
                : DEFAULT_FLOOR_COLUMNS;
              const floorVals: Record<string, FloorAreaCellValues> = fields.floorWiseValues || {};
              const locatedFloor = fields.floorNoNA ? '' : String(fields.floorNo || '').trim();
              const sbuaSqft = getSbuaInSqftString(fields);

              const updateFloorCell = (colId: string, patch: Partial<FloorAreaCellValues>) => {
                setFields(prev => {
                  const cols: FloorAreaColumn[] = Array.isArray(prev.floorWiseColumns)
                    ? prev.floorWiseColumns
                    : DEFAULT_FLOOR_COLUMNS;
                  const prevVals: Record<string, FloorAreaCellValues> = prev.floorWiseValues || {};
                  const nextVals: Record<string, FloorAreaCellValues> = {
                    ...prevVals,
                    [colId]: { ...(prevVals[colId] || {}), ...patch },
                  };
                  const next = { ...prev, floorWiseValues: nextVals };
                  syncLegacyFloorKeys(next, cols, nextVals);
                  return next;
                });
              };

              const addFloorColumn = () => {
                setFields(prev => {
                  const cols: FloorAreaColumn[] = Array.isArray(prev.floorWiseColumns)
                    ? prev.floorWiseColumns
                    : DEFAULT_FLOOR_COLUMNS;
                  const newId = `floor_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
                  const nextCols: FloorAreaColumn[] = [
                    ...cols,
                    { id: newId, label: `Floor ${cols.length + 1}` },
                  ];
                  const prevVals: Record<string, FloorAreaCellValues> = prev.floorWiseValues || {};
                  const nextVals: Record<string, FloorAreaCellValues> = {
                    ...prevVals,
                    [newId]: prev.floorWiseAutoFillSubject
                      ? { permNA: true, perm: 'NA', constNA: true, const: 'NA', permEditOn: false, constEditOn: false }
                      : { permNA: false, perm: '', constNA: false, const: '', permEditOn: false, constEditOn: false },
                  };
                  const next = { ...prev, floorWiseColumns: nextCols, floorWiseValues: nextVals };
                  syncLegacyFloorKeys(next, nextCols, nextVals);
                  return next;
                });
              };

              const renameFloorColumn = (colId: string, newLabel: string) => {
                setFields(prev => {
                  const cols: FloorAreaColumn[] = Array.isArray(prev.floorWiseColumns)
                    ? prev.floorWiseColumns
                    : DEFAULT_FLOOR_COLUMNS;
                  const nextCols = cols.map(c => (c.id === colId ? { ...c, label: newLabel } : c));
                  const next = { ...prev, floorWiseColumns: nextCols };
                  syncLegacyFloorKeys(next, nextCols, prev.floorWiseValues || {});
                  return next;
                });
              };

              const removeFloorColumn = (colId: string) => {
                setFields(prev => {
                  const cols: FloorAreaColumn[] = Array.isArray(prev.floorWiseColumns)
                    ? prev.floorWiseColumns
                    : DEFAULT_FLOOR_COLUMNS;
                  if (cols.length <= 1) return prev;
                  const nextCols = cols.filter(c => c.id !== colId);
                  const nextVals = { ...(prev.floorWiseValues || {}) };
                  delete nextVals[colId];
                  const next = { ...prev, floorWiseColumns: nextCols, floorWiseValues: nextVals };
                  syncLegacyFloorKeys(next, nextCols, nextVals);
                  return next;
                });
              };

              return (
                <div
                  className="rounded-xl border p-5 shadow-xs space-y-4"
                  style={{ backgroundColor: '#FDF4FF', borderColor: '#F5D0FE' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-fuchsia-200 pb-2">
                    <h3 className="text-xs font-bold text-fuchsia-950 uppercase tracking-wider">
                      20. Floor Wise Area (In Sft.)
                    </h3>
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-fuchsia-950">
                        <input
                          type="checkbox"
                          checked={!!fields.floorWiseAutoFillSubject}
                          onChange={e => handleChange('floorWiseAutoFillSubject', e.target.checked)}
                          disabled={isReadOnly}
                          className="w-3.5 h-3.5 rounded border-fuchsia-300 text-emerald-600 focus:ring-emerald-500"
                        />
                        <span>Auto-fill Subject Floor from Section 5 SBUA</span>
                      </label>
                      {!isReadOnly && (
                        <button
                          type="button"
                          onClick={addFloorColumn}
                          className="px-2.5 py-1 rounded-lg bg-fuchsia-700 hover:bg-fuchsia-800 text-white text-xs font-semibold cursor-pointer transition-colors"
                        >
                          + Add Floor Column
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-xs text-slate-800 border-collapse">
                      <thead>
                        <tr className="bg-fuchsia-100/80 text-fuchsia-950 font-bold border-b border-fuchsia-200">
                          <th className="p-2.5 text-left min-w-44 whitespace-nowrap">Area&apos;s</th>
                          {floorCols.map(col => (
                            <th key={col.id} className="p-2 text-left min-w-40">
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  className="w-full px-2 py-1 rounded border border-fuchsia-200 bg-white/90 text-xs font-bold text-fuchsia-950 focus:outline-none focus:ring-2 focus:ring-fuchsia-400"
                                  value={col.label}
                                  onChange={e => renameFloorColumn(col.id, e.target.value)}
                                  disabled={isReadOnly}
                                  aria-label={`Rename column ${col.label}`}
                                  title="Inline rename floor column"
                                />
                                {!isReadOnly && floorCols.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() => removeFloorColumn(col.id)}
                                    className="px-1.5 py-0.5 rounded bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold text-xs cursor-pointer shrink-0"
                                    title={`Remove ${col.label} column`}
                                    aria-label={`Remove ${col.label} column`}
                                  >
                                    Ã—
                                  </button>
                                )}
                              </div>
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-fuchsia-200/70">
                        {(['perm', 'const'] as const).map(rowType => (
                          <tr key={rowType} className="align-top">
                            <td className="p-2.5 font-bold text-slate-800 whitespace-nowrap pt-4">
                              {rowType === 'perm' ? 'Permissible area(SBUA)' : 'Total Constructed(SBUA)'}
                            </td>
                            {floorCols.map(col => (
                              <td key={col.id} className="p-2.5 align-top">
                                <FloorWiseCellControl
                                  rowType={rowType}
                                  col={col}
                                  cell={floorVals[col.id] || {}}
                                  isSubjectFloor={doesFloorMatch(col.label, locatedFloor)}
                                  sbuaSqft={sbuaSqft}
                                  onUpdateCell={patch => updateFloorCell(col.id, patch)}
                                  isReadOnly={isReadOnly}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              );
            })()}
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 7: VALUATION
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="VALUATION" number={7} id="sec-valuation">
          <div className="space-y-5">
            {/* Table 7.1: 21. (A)Description of Constructed Area and Rates (With visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }}
            >
              <h3 className="text-xs font-bold text-emerald-950 uppercase tracking-wider border-b border-emerald-200 pb-2">
                21. (A)Description of Constructed Area and Rates
              </h3>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-slate-800 border-collapse">
                  <thead>
                    <tr className="bg-emerald-100/80 text-emerald-950 font-bold border-b border-emerald-200">
                      <th className="p-2.5 text-left min-w-56">Description</th>
                      <th className="p-2.5 text-left min-w-44">Area(Sft.)</th>
                      <th className="p-2.5 text-left min-w-44">Rate/(Sft.)</th>
                      <th className="p-2.5 text-left min-w-48">Amount (Rs.)</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-emerald-200/70">
                    {/* Row 1: Land */}
                    <tr className="align-top">
                      <td className="p-2.5 pt-4 font-bold text-slate-800">
                        <div className="flex items-center justify-between gap-2">
                          <span>Land</span>
                          <NaCheckbox
                            checked={!!fields.landRowNA}
                            onToggle={checked => handleChange('landRowNA', checked)}
                            disabled={isReadOnly}
                          />
                        </div>
                      </td>
                      <td className="p-2.5 align-top">
                        <div className="pt-6">
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`${inputCls} text-xs`}
                            value={fields.landRowNA ? 'NA' : (fields.landArea || '')}
                            onChange={e => handleChange('landArea', sanitizePositiveFloat(e.target.value))}
                            disabled={isReadOnly || !!fields.landRowNA}
                          />
                        </div>
                      </td>
                      <td className="p-2.5 align-top">
                        <div className="pt-6 relative flex items-center">
                          {!fields.landRowNA && (
                            <span className="absolute left-3 text-xs font-semibold text-slate-500 pointer-events-none">
                              â‚¹
                            </span>
                          )}
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`${inputCls} text-xs ${!fields.landRowNA ? 'pl-7' : ''}`}
                            value={fields.landRowNA ? 'NA' : (fields.landRate || '')}
                            onChange={e => handleChange('landRate', sanitizePositiveFloat(e.target.value))}
                            disabled={isReadOnly || !!fields.landRowNA}
                          />
                        </div>
                      </td>
                      <td className="p-2.5 align-top">
                        <LockedToggleInput
                          value={fields.landRowNA ? 'NA' : (fields.landAmount || '')}
                          editOn={!!fields.landAmountEditOn}
                          onToggleEdit={next => handleChange('landAmountEditOn', next)}
                          onChangeValue={val => handleChange('landAmount', val)}
                          hoverTooltip=">>Auto calculating from [Land Area(Sft.) Ã— Land Rate/(Sft.)]<<"
                          rowDisabled={!!fields.landRowNA}
                          isReadOnly={isReadOnly}
                          isCurrency={true}
                          formatLockedAsIndian={true}
                          sanitize={sanitizePositiveFloat}
                        />
                      </td>
                    </tr>

                    {/* Row 2: Construction (SBUA) on 100% completion */}
                    <tr className="align-top">
                      <td className="p-2.5 pt-7 font-bold text-slate-800">
                        Construction (SBUA)on 100% completion
                      </td>
                      <td className="p-2.5 align-top">
                        <LockedToggleInput
                          value={fields.area100 || ''}
                          editOn={!!fields.area100EditOn}
                          onToggleEdit={next => handleChange('area100EditOn', next)}
                          onChangeValue={val => handleChange('area100', val)}
                          hoverTooltip='>>Prefill from section 5, "Built up area(SBUA)"<<'
                          isReadOnly={isReadOnly}
                          sanitize={sanitizePositiveFloat}
                        />
                      </td>
                      <td className="p-2.5 align-top">
                        <div className="pt-6 relative flex items-center">
                          <span className="absolute left-3 text-xs font-semibold text-slate-500 pointer-events-none">
                            â‚¹
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`${inputCls} text-xs pl-7 font-semibold`}
                            value={fields.rate100 || ''}
                            onChange={e => handleChange('rate100', sanitizePositiveFloat(e.target.value))}
                            disabled={isReadOnly}
                          />
                        </div>
                      </td>
                      <td className="p-2.5 align-top">
                        <LockedToggleInput
                          value={fields.amount100 || ''}
                          editOn={!!fields.amount100EditOn}
                          onToggleEdit={next => handleChange('amount100EditOn', next)}
                          onChangeValue={val => handleChange('amount100', val)}
                          hoverTooltip=">>Auto calculating from [Construction (SBUA)on 100% completion Area(Sft.) Ã— Construction (SBUA)on 100% completion Rate/(Sft.)]<<"
                          isReadOnly={isReadOnly}
                          isCurrency={true}
                          formatLockedAsIndian={true}
                          sanitize={sanitizePositiveFloat}
                        />
                      </td>
                    </tr>

                    {/* Row 3: Construction (SBUA) on As on date [__%] */}
                    <tr className="align-top">
                      <td className="p-2.5 pt-4 font-bold text-slate-800">
                        <div className="space-y-2">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span>Construction (SBUA)on As on date</span>
                            <div className="inline-flex items-center gap-1">
                              <input
                                type="text"
                                inputMode="decimal"
                                className="w-14 px-2 py-1 rounded border border-emerald-300 bg-white text-xs font-bold text-center text-emerald-950 focus:outline-none focus:ring-2 focus:ring-emerald-400 disabled:bg-[#f1f3f5] disabled:text-[#6c757d]"
                                value={fields.constructionAsOnDateNA ? 'NA' : (fields.completionStagePercent ?? '')}
                                onChange={e => handleChange('completionStagePercent', sanitizePositiveFloat(e.target.value))}
                                disabled={isReadOnly || !!fields.constructionAsOnDateNA}
                                placeholder="70"
                                aria-label="Completion stage percentage"
                              />
                              <span className="font-bold text-emerald-900">%</span>
                            </div>
                          </div>
                          <NaCheckbox
                            checked={!!fields.constructionAsOnDateNA}
                            onToggle={checked => handleChange('constructionAsOnDateNA', checked)}
                            disabled={isReadOnly}
                          />
                        </div>
                      </td>
                      <td className="p-2.5 align-top">
                        <LockedToggleInput
                          value={fields.constructionAsOnDateNA ? 'NA' : (fields.areaAsOnDate || '')}
                          editOn={!!fields.areaAsOnDateEditOn}
                          onToggleEdit={next => handleChange('areaAsOnDateEditOn', next)}
                          onChangeValue={val => handleChange('areaAsOnDate', val)}
                          hoverTooltip='>>Prefill from section 5, "Built up area(SBUA)"<<'
                          rowDisabled={!!fields.constructionAsOnDateNA}
                          isReadOnly={isReadOnly}
                          sanitize={sanitizePositiveFloat}
                        />
                      </td>
                      <td className="p-2.5 align-top">
                        <LockedToggleInput
                          value={fields.constructionAsOnDateNA ? 'NA' : (fields.rateAsOnDate || '')}
                          editOn={!!fields.rateAsOnDateEditOn}
                          onToggleEdit={next => handleChange('rateAsOnDateEditOn', next)}
                          onChangeValue={val => handleChange('rateAsOnDate', val)}
                          hoverTooltip=">>Auto calculating from [Construction (SBUA)on 100% completion Rate/(Sft.) Ã— (Completion % / 100)]<<"
                          rowDisabled={!!fields.constructionAsOnDateNA}
                          isReadOnly={isReadOnly}
                          isCurrency={true}
                          formatLockedAsIndian={true}
                          sanitize={sanitizePositiveFloat}
                        />
                      </td>
                      <td className="p-2.5 align-top">
                        <LockedToggleInput
                          value={fields.constructionAsOnDateNA ? 'NA' : (fields.amountAsOnDate || '')}
                          editOn={!!fields.amountAsOnDateEditOn}
                          onToggleEdit={next => handleChange('amountAsOnDateEditOn', next)}
                          onChangeValue={val => handleChange('amountAsOnDate', val)}
                          hoverTooltip=">>Auto calculating from [Construction (SBUA)on As on date Area(Sft.) Ã— Construction (SBUA)on As on date Rate/(Sft.)]<<"
                          rowDisabled={!!fields.constructionAsOnDateNA}
                          isReadOnly={isReadOnly}
                          isCurrency={true}
                          formatLockedAsIndian={true}
                          sanitize={sanitizePositiveFloat}
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>

            {/* Table 7.2: (B)Value of Extra Amenities if applicable (With visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#FFF1F2', borderColor: '#FECDD3' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rose-200 pb-2">
                <h3 className="text-xs font-bold text-rose-950 uppercase tracking-wider">
                  (B)Value of Extra Amenities if applicable
                </h3>
                <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-rose-950">
                  <input
                    type="checkbox"
                    checked={!!fields.amenitiesMarkAllUnfilledNA}
                    onChange={e => handleChange('amenitiesMarkAllUnfilledNA', e.target.checked)}
                    disabled={isReadOnly}
                    className="w-3.5 h-3.5 rounded border-rose-300 text-emerald-600 focus:ring-emerald-500"
                  />
                  <span>Mark All Unfilled as NA</span>
                </label>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {AMENITY_ITEMS.map(item => {
                  const isNA = !!fields[`${item.key}NA`];
                  const mode = isNA ? '' : String(fields[`${item.key}Mode`] || '');
                  const amtVal = String(fields[`${item.key}Amount`] || '');

                  const updateAmenity = (patch: Record<string, any>) => {
                    setFields(prev => {
                      const next = { ...prev, ...patch };
                      const rowNA = !!next[`${item.key}NA`];
                      const rowMode = next[`${item.key}Mode`] || '';
                      const rowAmt = String(next[`${item.key}Amount`] || '').trim();
                      if (rowNA) {
                        next[item.key] = 'NA';
                      } else if (rowMode === 'Including') {
                        next[item.key] = 'Including';
                      } else if (rowMode === 'Amount (Rs.)') {
                        next[item.key] = rowAmt;
                      } else {
                        next[item.key] = '';
                      }
                      return recalculateSection7Valuation(next);
                    });
                  };

                  return (
                    <Field
                      key={item.key}
                      label={
                        <>
                          <span>{item.label}</span>
                          <NaCheckbox
                            checked={isNA}
                            onToggle={checked =>
                              updateAmenity({
                                [`${item.key}NA`]: checked,
                                [`${item.key}Mode`]: '',
                                [`${item.key}Amount`]: '',
                                amenitiesMarkAllUnfilledNA: checked ? fields.amenitiesMarkAllUnfilledNA : false,
                              })
                            }
                            disabled={isReadOnly}
                          />
                        </>
                      }
                    >
                      <div className="space-y-2">
                        <select
                          className={selectCls}
                          value={mode}
                          onChange={e => {
                            const nextMode = e.target.value;
                            updateAmenity({
                              [`${item.key}Mode`]: nextMode,
                              ...(nextMode !== 'Amount (Rs.)' ? { [`${item.key}Amount`]: '' } : {}),
                              amenitiesMarkAllUnfilledNA: false,
                            });
                          }}
                          disabled={isReadOnly || isNA}
                        >
                          <option value="">{isNA ? 'NA' : 'Select mode'}</option>
                          <option value="Amount (Rs.)">Amount (Rs.)</option>
                          <option value="Including">Including</option>
                        </select>

                        {!isNA && mode === 'Amount (Rs.)' && (
                          <div className="relative flex items-center">
                            <span className="absolute left-3 text-xs font-semibold text-slate-500 pointer-events-none">
                              â‚¹
                            </span>
                            <input
                              type="text"
                              inputMode="decimal"
                              className={`${inputCls} pl-7`}
                              value={amtVal}
                              onChange={e =>
                                updateAmenity({
                                  [`${item.key}Amount`]: sanitizePositiveFloat(e.target.value),
                                })
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        )}
                      </div>
                    </Field>
                  );
                })}
              </div>
            </div>

            {/* Container 7.3: Valuation Summary & Rentals (Without visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Total Amenities charges">
                  <LockedToggleInput
                    value={fields.totalAmenitiesCharges ?? 'Including'}
                    editOn={!!fields.totalAmenitiesChargesEditOn}
                    onToggleEdit={next => handleChange('totalAmenitiesChargesEditOn', next)}
                    onChangeValue={val => handleChange('totalAmenitiesCharges', val)}
                    hoverTooltip=">>Auto calculating from [Car Parking + PLC + IDC + EDC + Power Backup + Misc.]<<"
                    isReadOnly={isReadOnly}
                    isCurrency={true}
                    formatLockedAsIndian={true}
                    inputMode="text"
                    placeholder="Amount, Including, or NA"
                  />
                </Field>

                <Field label="Total Market Value of Property (100%)">
                  <LockedToggleInput
                    value={fields.marketValue100 || ''}
                    editOn={!!fields.marketValue100EditOn}
                    onToggleEdit={next => handleChange('marketValue100EditOn', next)}
                    onChangeValue={val => handleChange('marketValue100', val)}
                    hoverTooltip=">>Auto calculating from [Land Amount (Rs.) + Construction (SBUA)on 100% completion Amount (Rs.) + Total Amenities charges]<<"
                    isReadOnly={isReadOnly}
                    isCurrency={true}
                    formatLockedAsIndian={true}
                    sanitize={sanitizePositiveFloat}
                    placeholder="Total Market Value (100%)"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>Total Market Value of Property As on date(</span>
                      <span
                        className="inline-block px-2 py-0.5 rounded bg-white border border-violet-300 text-violet-900 font-bold text-[11px]"
                        title="Synced Completion % from Table 7.1"
                      >
                        {fields.constructionAsOnDateNA ? 'NA' : `${fields.completionStagePercent ?? '70'}%`}
                      </span>
                      <span>)</span>
                    </div>
                  }
                >
                  <LockedToggleInput
                    value={fields.marketValueAsOnDate || ''}
                    editOn={!!fields.marketValueAsOnDateEditOn}
                    onToggleEdit={next => handleChange('marketValueAsOnDateEditOn', next)}
                    onChangeValue={val => handleChange('marketValueAsOnDate', val)}
                    hoverTooltip=">>Auto calculating from [Land Amount (Rs.) + Construction (SBUA)on As on date Amount (Rs.) + Total Amenities charges]<<"
                    isReadOnly={isReadOnly}
                    isCurrency={true}
                    formatLockedAsIndian={true}
                    sanitize={sanitizePositiveFloat}
                    placeholder="Market Value As on date"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>Realizable value(</span>
                      <div className="inline-flex items-center gap-0.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          className="w-12 px-1.5 py-0.5 rounded border border-violet-300 bg-white text-[11px] font-bold text-center text-violet-950 focus:outline-none focus:ring-2 focus:ring-violet-400"
                          value={fields.realizablePercent ?? ''}
                          onChange={e => handleChange('realizablePercent', sanitizePositiveFloat(e.target.value))}
                          disabled={isReadOnly}
                          placeholder="85"
                          aria-label="Realizable value percentage"
                        />
                        <span>%</span>
                      </div>
                      <span>)</span>
                    </div>
                  }
                >
                  <LockedToggleInput
                    value={fields.realizableValue || ''}
                    editOn={!!fields.realizableValueEditOn}
                    onToggleEdit={next => handleChange('realizableValueEditOn', next)}
                    onChangeValue={val => handleChange('realizableValue', val)}
                    hoverTooltip=">>Auto calculating from [Total Market Value of Property As on date Ã— (Realizable % / 100)]<<"
                    isReadOnly={isReadOnly}
                    isCurrency={true}
                    formatLockedAsIndian={true}
                    sanitize={sanitizePositiveFloat}
                    placeholder="Realizable value"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span>Forced Sale Value / Distress Value (</span>
                      <div className="inline-flex items-center gap-0.5">
                        <input
                          type="text"
                          inputMode="decimal"
                          className="w-12 px-1.5 py-0.5 rounded border border-violet-300 bg-white text-[11px] font-bold text-center text-violet-950 focus:outline-none focus:ring-2 focus:ring-violet-400"
                          value={fields.distressPercent ?? ''}
                          onChange={e => handleChange('distressPercent', sanitizePositiveFloat(e.target.value))}
                          disabled={isReadOnly}
                          placeholder="80"
                          aria-label="Forced sale distress percentage"
                        />
                        <span>%</span>
                      </div>
                      <span>)</span>
                    </div>
                  }
                >
                  <LockedToggleInput
                    value={fields.distressValue || ''}
                    editOn={!!fields.distressValueEditOn}
                    onToggleEdit={next => handleChange('distressValueEditOn', next)}
                    onChangeValue={val => handleChange('distressValue', val)}
                    hoverTooltip=">>Auto calculating from [Total Market Value of Property As on date Ã— (Distress % / 100)]<<"
                    isReadOnly={isReadOnly}
                    isCurrency={true}
                    formatLockedAsIndian={true}
                    sanitize={sanitizePositiveFloat}
                    placeholder="Distress value"
                  />
                </Field>

                <Field
                  label={
                    <>
                      <span>Approx. Rentals in case of 100% complete property</span>
                      <NaCheckbox
                        checked={!!fields.rentalValueNA}
                        onToggle={checked => handleChange('rentalValueNA', checked)}
                        disabled={isReadOnly}
                      />
                    </>
                  }
                >
                  <div className="pt-6 relative flex items-center">
                    {!fields.rentalValueNA && (
                      <span className="absolute left-3 text-xs font-semibold text-slate-500 pointer-events-none">
                        â‚¹
                      </span>
                    )}
                    <input
                      type="text"
                      inputMode="decimal"
                      className={`${inputCls} ${!fields.rentalValueNA ? 'pl-7 pr-24' : ''}`}
                      value={fields.rentalValueNA ? 'NA' : (fields.rentalValueAmount || '')}
                      onChange={e => handleChange('rentalValueAmount', sanitizePositiveFloat(e.target.value))}
                      disabled={isReadOnly || !!fields.rentalValueNA}
                    />
                    {!fields.rentalValueNA && (
                      <span className="absolute right-3 text-xs font-semibold text-slate-500 pointer-events-none">
                        Per month
                      </span>
                    )}
                  </div>
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 8: BOUNDARIES
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="BOUNDARIES" number={8} id="sec-boundaries">
          <div
            className="rounded-xl border p-5 shadow-xs space-y-4"
            style={{ backgroundColor: '#FEF6E4', borderColor: '#FCD9A4' }}
          >
            <h3 className="text-xs font-bold text-amber-950 uppercase tracking-wider border-b border-amber-300/70 pb-2">
              22. Boundaries
            </h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-slate-800 border-collapse">
                <thead>
                  <tr className="bg-amber-100/80 text-amber-950 font-bold border-b border-amber-300/70">
                    <th className="p-2.5 text-left min-w-56">Boundaries</th>
                    {BOUNDARY_DIRECTIONS.map(d => (
                      <th key={d.dir} className="p-2.5 text-left min-w-44">{d.label}</th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-amber-300/60">
                  {/* Row 1: As per agreement to sale */}
                  <tr className="align-top">
                    <td className="p-2.5 pt-4 font-bold text-slate-800">
                      <div className="space-y-2">
                        <div>As per agreement to sale</div>
                        <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-[11px] text-amber-950">
                          <input
                            type="checkbox"
                            checked={!!fields.boundariesDocAllNotMentioned}
                            onChange={e => handleChange('boundariesDocAllNotMentioned', e.target.checked)}
                            disabled={isReadOnly}
                            className="w-3.5 h-3.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>All Not Mentioned</span>
                        </label>
                      </div>
                    </td>
                    {BOUNDARY_DIRECTIONS.map(d => {
                      const isRowLocked = !!fields.boundariesDocAllNotMentioned;
                      const isNA = !isRowLocked && !!fields[`${d.docKey}NA`];
                      return (
                        <td key={d.docKey} className="p-2.5 align-top">
                          <div className="space-y-1.5">
                            <div className="flex justify-end">
                              <NaCheckbox
                                checked={isNA}
                                onToggle={checked => handleChange(`${d.docKey}NA`, checked)}
                                disabled={isReadOnly || isRowLocked}
                              />
                            </div>
                            <input
                              type="text"
                              className={`${inputCls} text-xs`}
                              value={isRowLocked ? 'Not Mentioned' : isNA ? 'NA' : (fields[d.docKey] || '')}
                              onChange={e => handleChange(d.docKey, e.target.value)}
                              disabled={isReadOnly || isRowLocked || isNA}
                              placeholder={`Enter ${d.label} boundary...`}
                            />
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Row 2: At site (As Per Project Boundaries) */}
                  <tr className="align-top">
                    <td className="p-2.5 pt-4 font-bold text-slate-800">
                      <div className="space-y-2">
                        <div>At site (As Per Project Boundaries)</div>
                        <label className="flex items-center gap-2 cursor-pointer select-none font-semibold text-[11px] text-amber-950">
                          <input
                            type="checkbox"
                            checked={!!fields.boundariesSiteSameAsAgreement}
                            onChange={e => handleChange('boundariesSiteSameAsAgreement', e.target.checked)}
                            disabled={isReadOnly}
                            className="w-3.5 h-3.5 rounded border-amber-400 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>Same as Agreement</span>
                        </label>
                      </div>
                    </td>
                    {BOUNDARY_DIRECTIONS.map(d => {
                      const isSameAsAgreement = !!fields.boundariesSiteSameAsAgreement;
                      const isNA = !!fields[`${d.siteKey}NA`];
                      const editOn = !!fields[`${d.siteKey}EditOn`];
                      const isAutoPrefilled = isSameAsAgreement && !isNA && !editOn;
                      const isGreenEditable = isSameAsAgreement && !isNA && editOn;
                      const hoverTooltip = `>>Prefill from section 8, "As per agreement to sale (${d.label})"<<`;
                      const mirroredDocVal = fields.boundariesDocAllNotMentioned
                        ? 'Not Mentioned'
                        : fields[`${d.docKey}NA`]
                          ? 'NA'
                          : (fields[d.docKey] || '');
                      const displayVal = isNA
                        ? 'NA'
                        : isAutoPrefilled
                          ? mirroredDocVal
                          : (fields[d.siteKey] || '');

                      return (
                        <td key={d.siteKey} className="p-2.5 align-top">
                          <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <NaCheckbox
                                checked={isNA}
                                onToggle={checked => handleChange(`${d.siteKey}NA`, checked)}
                                disabled={isReadOnly}
                              />
                              {isSameAsAgreement && (
                                <EditToggleSwitch
                                  checked={editOn}
                                  onToggle={nextEdit => handleChange(`${d.siteKey}EditOn`, nextEdit)}
                                  disabled={isReadOnly || isNA}
                                />
                              )}
                            </div>
                            <div className="relative" title={isAutoPrefilled ? hoverTooltip : undefined}>
                              <input
                                type="text"
                                className={`${inputCls} text-xs ${isAutoPrefilled ? 'pr-9 !bg-white text-gray-700 cursor-not-allowed' : isGreenEditable ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold' : ''}`}
                                value={displayVal}
                                onChange={e => handleChange(d.siteKey, e.target.value)}
                                disabled={isReadOnly || isNA}
                                readOnly={isAutoPrefilled}
                                placeholder={`Enter ${d.label} boundary...`}
                                title={isAutoPrefilled ? hoverTooltip : undefined}
                              />
                              {isAutoPrefilled && (
                                <div
                                  className="absolute inset-y-0 right-0 flex items-center pr-2.5 cursor-help"
                                  title={hoverTooltip}
                                >
                                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                                </div>
                              )}
                            </div>
                          </div>
                        </td>
                      );
                    })}
                  </tr>

                  {/* Bottom Row: Boundaries Matching (spanning all 4 direction columns) */}
                  <tr className="align-top">
                    <td className="p-2.5 pt-4 font-bold text-slate-800">
                      <div className="flex items-center justify-between gap-2">
                        <span>Boundaries Matching</span>
                        <EditToggleSwitch
                          checked={!!fields.boundariesMatchingEditOn}
                          onToggle={nextEdit => handleChange('boundariesMatchingEditOn', nextEdit)}
                          disabled={isReadOnly}
                        />
                      </div>
                    </td>
                    <td colSpan={4} className="p-2.5 align-top">
                      {(() => {
                        const editOn = !!fields.boundariesMatchingEditOn;
                        const matchingTooltip =
                          '>>Auto calculating from [Exact Match Comparison(As per agreement to sale [EAST, WEST, NORTH, SOUTH] == At site [EAST, WEST, NORTH, SOUTH])]<<';
                        const currentVal = String(fields.boundariesMatching || '');
                        const dropdownVal = !editOn
                          ? (!currentVal ? '' : BOUNDARIES_MATCHING_OPTIONS.includes(currentVal) ? currentVal : 'Custom')
                          : fields.boundariesMatchingDropdown !== undefined
                            ? fields.boundariesMatchingDropdown
                            : (!currentVal ? '' : BOUNDARIES_MATCHING_OPTIONS.includes(currentVal) ? currentVal : 'Custom');
                        const isCustom = dropdownVal === 'Custom';
                        const customVal = fields.boundariesMatchingCustom !== undefined
                          ? fields.boundariesMatchingCustom
                          : (BOUNDARIES_MATCHING_OPTIONS.includes(currentVal) ? '' : currentVal);

                        return (
                          <div className="space-y-2 max-w-md">
                            <div
                              className="relative"
                              title={!editOn ? matchingTooltip : undefined}
                            >
                              <select
                                className={`${selectCls} text-xs pr-9 ${
                                  editOn
                                    ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold'
                                    : '!bg-white text-gray-700 cursor-not-allowed'
                                }`}
                                value={dropdownVal}
                                tabIndex={editOn ? 0 : -1}
                                aria-disabled={isReadOnly || !editOn}
                                title={!editOn ? matchingTooltip : undefined}
                                onMouseDown={e => {
                                  if (!editOn) e.preventDefault();
                                }}
                                onKeyDown={e => {
                                  if (!editOn && e.key !== 'Tab') e.preventDefault();
                                }}
                                onChange={e => {
                                  if (!editOn) return;
                                  const v = e.target.value;
                                  handleChange('boundariesMatchingDropdown', v);
                                  if (v === 'Custom') {
                                    handleChange('boundariesMatching', fields.boundariesMatchingCustom || '');
                                  } else {
                                    handleChange('boundariesMatchingCustom', '');
                                    handleChange('boundariesMatching', v);
                                  }
                                }}
                                disabled={isReadOnly}
                              >
                                <option value="">Select</option>
                                {BOUNDARIES_MATCHING_OPTIONS.map(opt => (
                                  <option key={opt} value={opt}>{opt}</option>
                                ))}
                                <option value="Custom">Custom</option>
                              </select>
                              {!editOn && (
                                <div
                                  className="absolute inset-y-0 right-7 flex items-center cursor-help"
                                  title={matchingTooltip}
                                >
                                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                                </div>
                              )}
                            </div>

                            {isCustom && (
                              <input
                                type="text"
                                className={`${inputCls} text-xs ${editOn ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold' : ''}`}
                                value={customVal}
                                onChange={e => {
                                  handleChange('boundariesMatchingCustom', e.target.value);
                                  handleChange('boundariesMatching', e.target.value);
                                }}
                                disabled={isReadOnly || !editOn}
                                readOnly={!editOn}
                                placeholder="Enter custom boundaries matching note..."
                              />
                            )}
                          </div>
                        );
                      })()}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>
          </div>
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 9: Remarks:-
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="Remarks:-" number={9} id="sec-remarks">
          {(() => {
            const isNA = !!fields.remarksNA;
            const isAutoDraft = !!fields.remarksAutoDraft;
            const editOn = !!fields.remarksEditOn;
            const isAutoLocked = !isNA && isAutoDraft && !editOn;
            const isGreenEditable = !isNA && isAutoDraft && editOn;
            const remarksTooltip =
              '>>Auto calculating from [Section 3 ("Type of property", "Address at site") + Section 4 ("Site is (Dev, Under Dev)", "Proximity to civic amenities/public transport", "Distance from City Center") + Section 5 ("Located on Floor No.", "No. of Floors", "No of Units", "Built up area(SBUA)") + Section 6 ("Sanctioned plans verified with approval no") + Section 7 ("Completion %") + Section 8 ("Boundaries Matching")]<<';
            const displayVal = isNA ? 'NA' : (fields.remarks || '');
            const lineCount = String(displayVal)
              .split('\n')
              .reduce((acc: number, line: string) => acc + Math.max(1, Math.ceil(line.length / 95)), 0);
            const remarksRows = Math.max(5, Math.min(18, lineCount + 1));

            return (
              <div
                className="rounded-xl border p-5 shadow-xs space-y-4"
                style={{ backgroundColor: '#EEF4FF', borderColor: '#C6D8FF' }}
              >
                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-3 w-full">
                      <div className="flex flex-wrap items-center gap-4">
                        <span>Remarks:-</span>
                        <label className="flex items-center gap-1.5 cursor-pointer select-none font-semibold text-xs text-slate-700 normal-case tracking-normal">
                          <input
                            type="checkbox"
                            checked={isAutoDraft}
                            onChange={e => handleChange('remarksAutoDraft', e.target.checked)}
                            disabled={isReadOnly}
                            className="w-3.5 h-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>Auto-Draft Summary from Form</span>
                        </label>
                        <NaCheckbox
                          checked={isNA}
                          onToggle={checked => handleChange('remarksNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                      {isAutoDraft && (
                        <EditToggleSwitch
                          checked={editOn}
                          onToggle={nextEdit => handleChange('remarksEditOn', nextEdit)}
                          disabled={isReadOnly || isNA}
                        />
                      )}
                    </div>
                  }
                >
                  <div
                    className="relative"
                    title={isAutoLocked ? remarksTooltip : undefined}
                  >
                    <textarea
                      rows={remarksRows}
                      className={`${inputCls} resize-y min-h-28 ${isAutoLocked ? 'pr-10 !bg-white text-gray-700 cursor-not-allowed' : isGreenEditable ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-medium' : ''}`}
                      value={displayVal}
                      onChange={e => handleChange('remarks', e.target.value)}
                      disabled={isReadOnly || isNA}
                      readOnly={isAutoLocked}
                      placeholder="Enter valuation remarks..."
                      title={isAutoLocked ? remarksTooltip : undefined}
                    />
                    {isAutoLocked && (
                      <div
                        className="absolute top-3 right-3 flex items-center cursor-help"
                        title={remarksTooltip}
                      >
                        <Lock className="w-4 h-4 text-emerald-700" />
                      </div>
                    )}
                  </div>
                </Field>
              </div>
            );
          })()}
        </Section>

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            SECTION 10: Declaration:-
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <Section title="Declaration:-" number={10} id="sec-declaration">
          <div className="space-y-5">
            {/* Container 10.1: Declaration Clauses (Without visible sub-heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-4"
              style={{ backgroundColor: '#F8FAFC', borderColor: '#CBD5E1' }}
            >
              <div className="space-y-3">
                {DECLARATION_CLAUSES.map(clause => {
                  const isIncluded = fields[`${clause.key}Include`] !== false;
                  const editOn = !!fields[`${clause.key}EditOn`];
                  const isStaticLocked = isIncluded && !editOn;
                  const isGreenEditable = isIncluded && editOn;
                  const clauseTooltip =
                    'Static declaration template (locked â€” toggle Edit On to customize clause text)';
                  const clauseVal = String(fields[clause.key] ?? clause.defaultText);
                  const clauseRows = Math.max(
                    2,
                    Math.min(5, Math.ceil(clauseVal.length / 95))
                  );

                  return (
                    <div
                      key={clause.key}
                      className={`rounded-lg border p-3.5 transition-colors space-y-2 ${
                        isIncluded ? 'border-slate-200 bg-white/70' : 'border-slate-200/70 bg-slate-100/80 opacity-75'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-slate-700">
                          <input
                            type="checkbox"
                            checked={isIncluded}
                            onChange={e => handleChange(`${clause.key}Include`, e.target.checked)}
                            disabled={isReadOnly}
                            className="w-3.5 h-3.5 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>Include Clause {clause.num}</span>
                        </label>
                        <EditToggleSwitch
                          checked={editOn}
                          onToggle={nextEdit => handleChange(`${clause.key}EditOn`, nextEdit)}
                          disabled={isReadOnly || !isIncluded}
                        />
                      </div>

                      <div
                        className="relative"
                        title={isStaticLocked ? clauseTooltip : undefined}
                      >
                        <textarea
                          rows={clauseRows}
                          className={`${inputCls} text-xs resize-y ${
                            !isIncluded
                              ? 'bg-[#f1f3f5] text-[#6c757d] line-through cursor-not-allowed'
                              : isStaticLocked
                                ? 'pr-9 !bg-white text-gray-700 cursor-not-allowed'
                                : isGreenEditable
                                  ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-medium'
                                  : ''
                          }`}
                          value={clauseVal}
                          onChange={e => handleChange(clause.key, e.target.value)}
                          disabled={isReadOnly || !isIncluded}
                          readOnly={isStaticLocked}
                          title={isStaticLocked ? clauseTooltip : undefined}
                        />
                        {isStaticLocked && (
                          <div
                            className="absolute top-2.5 right-3 flex items-center cursor-help"
                            title={clauseTooltip}
                          >
                            <Lock className="w-3.5 h-3.5 text-emerald-700" />
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Container 10.2: Engineer & Signatory (Without visible heading in UI) */}
            <div
              className="rounded-xl border p-5 shadow-xs space-y-5"
              style={{ backgroundColor: '#F5F5F4', borderColor: '#D6D3D1' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 items-start">
                {/* Name of Engineer who visited the property:- */}
                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span>Name of Engineer who visited the property:-</span>
                      <EditToggleSwitch
                        checked={!!fields.visitingEngineerEditOn}
                        onToggle={nextEdit => handleChange('visitingEngineerEditOn', nextEdit)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  {(() => {
                    const editOn = !!fields.visitingEngineerEditOn;
                    const engineerTooltip = '>>Prefill from section 2, "Valuer Name"<<';
                    const displayEngineer = editOn
                      ? (fields.visitingEngineer || '')
                      : (fields.valuerName || 'Er. Satyajit Mohanty');

                    return (
                      <div className="relative" title={!editOn ? engineerTooltip : undefined}>
                        <input
                          type="text"
                          className={`${inputCls} ${
                            editOn
                              ? '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold'
                              : 'pr-10 !bg-white text-gray-700 cursor-not-allowed'
                          }`}
                          value={displayEngineer}
                          onChange={e => handleChange('visitingEngineer', e.target.value)}
                          disabled={isReadOnly}
                          readOnly={!editOn}
                          placeholder="Enter visiting engineer name..."
                          title={!editOn ? engineerTooltip : undefined}
                        />
                        {!editOn && (
                          <div
                            className="absolute inset-y-0 right-0 flex items-center pr-3 cursor-help"
                            title={engineerTooltip}
                          >
                            <Lock className="w-4 h-4 text-emerald-700" />
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </Field>

                {/* (Authorized Signatory) */}
                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span>(Authorized Signatory)</span>
                      <EditToggleSwitch
                        checked={!!fields.authorizedSignatoryEditOn}
                        onToggle={nextEdit => handleChange('authorizedSignatoryEditOn', nextEdit)}
                        disabled={isReadOnly || !!fields.leaveBlankForPhysicalSignature}
                      />
                    </div>
                  }
                >
                  {(() => {
                    const leaveBlank = !!fields.leaveBlankForPhysicalSignature;
                    const editOn = !leaveBlank && !!fields.authorizedSignatoryEditOn;
                    const isLockedPreset = !leaveBlank && !editOn;
                    const currentSig = fields.includeSignatureImage || '/assets/valuer/valuer-signature.png';
                    const currentStamp = fields.includeStampImage || '/assets/valuer/valuer-stamp.png';

                    const handleSignatoryFileUpload = (
                      targetKey: 'includeSignatureImage' | 'includeStampImage',
                      e: React.ChangeEvent<HTMLInputElement>
                    ) => {
                      const file = e.target.files?.[0];
                      if (file) {
                        const reader = new FileReader();
                        reader.onload = () => {
                          handleChange(targetKey, reader.result);
                          handleChange('leaveBlankForPhysicalSignature', false);
                        };
                        reader.readAsDataURL(file);
                      }
                      e.target.value = '';
                    };

                    return (
                      <div className="space-y-3">
                        {/* Leave Blank for Physical Signature */}
                        <label className="flex items-center gap-2 cursor-pointer select-none text-xs font-semibold text-stone-700">
                          <input
                            type="checkbox"
                            checked={leaveBlank}
                            onChange={e => handleChange('leaveBlankForPhysicalSignature', e.target.checked)}
                            disabled={isReadOnly}
                            className="w-3.5 h-3.5 rounded border-stone-300 text-emerald-600 focus:ring-emerald-500"
                          />
                          <span>Leave Blank for Physical Signature</span>
                        </label>

                        {/* Optional Firm Preset Signatory Name */}
                        <div className="relative">
                          <input
                            type="text"
                            className={`${inputCls} ${
                              leaveBlank
                                ? 'bg-[#f1f3f5] text-[#6c757d] cursor-not-allowed'
                                : isLockedPreset
                                  ? 'pr-10 !bg-white text-gray-700 cursor-not-allowed font-medium'
                                  : '!bg-[#DCFCE7] !border-emerald-500 text-emerald-950 font-semibold'
                            }`}
                            value={
                              leaveBlank
                                ? 'Left blank for physical signature'
                                : editOn
                                  ? (fields.authorizedSignatory || '')
                                  : FIRM_SIGNATORY_PRESET
                            }
                            onChange={e => handleChange('authorizedSignatory', e.target.value)}
                            disabled={isReadOnly || leaveBlank}
                            readOnly={isLockedPreset}
                            placeholder="Authorized Signatory preset..."
                          />
                          {isLockedPreset && (
                            <div
                              className="absolute inset-y-0 right-0 flex items-center pr-3 cursor-help"
                              title="Firm preset signatory (locked â€” toggle Edit On to customize)"
                            >
                              <Lock className="w-4 h-4 text-emerald-700" />
                            </div>
                          )}
                        </div>

                        {/* Digital Signature & Stamp/Seal File Upload (PNG / JPG) */}
                        {!leaveBlank && (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                            <div className="rounded-lg border border-stone-300/80 bg-white p-2.5 space-y-2">
                              <div className="flex items-center justify-between text-[11px] font-bold text-stone-700">
                                <span>Digital Signature (PNG / JPG)</span>
                                {fields.includeSignatureImage && (
                                  <button
                                    type="button"
                                    onClick={() => handleChange('includeSignatureImage', '')}
                                    disabled={isReadOnly}
                                    className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                              <div className="h-12 flex items-center justify-center rounded border border-stone-200 bg-stone-50 p-1">
                                <img src={currentSig} alt="Signature preview" className="max-h-10 max-w-full object-contain" />
                              </div>
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                                onChange={e => handleSignatoryFileUpload('includeSignatureImage', e)}
                                disabled={isReadOnly}
                                className="w-full text-[11px] text-stone-600 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-stone-200 file:text-stone-800 hover:file:bg-stone-300 cursor-pointer"
                              />
                            </div>

                            <div className="rounded-lg border border-stone-300/80 bg-white p-2.5 space-y-2">
                              <div className="flex items-center justify-between text-[11px] font-bold text-stone-700">
                                <span>Official Stamp / Seal (PNG / JPG)</span>
                                {fields.includeStampImage && (
                                  <button
                                    type="button"
                                    onClick={() => handleChange('includeStampImage', '')}
                                    disabled={isReadOnly}
                                    className="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                                  >
                                    Reset
                                  </button>
                                )}
                              </div>
                              <div className="h-12 flex items-center justify-center rounded border border-stone-200 bg-stone-50 p-1">
                                <img src={currentStamp} alt="Official stamp preview" className="max-h-10 max-w-full object-contain" />
                              </div>
                              <input
                                type="file"
                                accept=".png,.jpg,.jpeg,image/png,image/jpeg"
                                onChange={e => handleSignatoryFileUpload('includeStampImage', e)}
                                disabled={isReadOnly}
                                className="w-full text-[11px] text-stone-600 file:mr-2 file:py-1 file:px-2 file:rounded file:border-0 file:text-[11px] file:font-semibold file:bg-stone-200 file:text-stone-800 hover:file:bg-stone-300 cursor-pointer"
                              />
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })()}
                </Field>
              </div>
            </div>
          </div>
        </Section>

        <BaseDocumentsSection
          title="Documents"
          sectionId="sec-documents"
          documentImages={fields.documentImages || []}
          documentImageNames={fields.documentImageNames || []}
          isReadOnly={isReadOnly}
          uploading={uploading}
          onUploadDocument={handleDocumentUpload}
          onRemoveDocument={(idx) => setFields((p: any) => ({
            ...p,
            documentImages: (p.documentImages || []).filter((_: any, i: number) => i !== idx),
            documentImageNames: (p.documentImageNames || []).filter((_: any, i: number) => i !== idx),
          }))}
          onDocumentNameChange={(idx, name) => {
            const arr = [...(fields.documentImageNames || [])];
            while (arr.length <= idx) arr.push('');
            arr[idx] = name;
            setFields((p: any) => ({ ...p, documentImageNames: arr }));
          }}
          onReorderDocuments={(newImgs, newNames) => setFields((p: any) => ({
            ...p,
            documentImages: newImgs,
            documentImageNames: newNames,
          }))}
        />

        <BaseMapsSection
          title="Maps"
          sectionId="sec-maps"
          locationMapImages={fields.locationMapImages || []}
          mouzaMapImages={fields.mouzaMapImages || []}
          sketchMapImages={fields.sketchMapImages || []}
          cadastralMapImages={fields.cadastralMapImages || []}
          bdaMapImages={fields.bdaMapImages || []}
          latitude={fields.latitude || ''}
          longitude={fields.longitude || ''}
          onLatitudeChange={(v) => handleChange('latitude', v)}
          onLongitudeChange={(v) => handleChange('longitude', v)}
          technicalAddress={fields.addressAtSite || ''}
          propertyAddress={fields.addressAsPerDocument || fields.addressAtSite || ''}
          fields={fields}
          isReadOnly={isReadOnly}
          uploading={uploading}
          onLocationMapUpload={(e) => handleMapUpload('locationMapImages', e)}
          onLocationMapRemove={(idx) => setFields((p: any) => ({
            ...p,
            locationMapImages: (p.locationMapImages || []).filter((_: any, i: number) => i !== (idx ?? 0)),
          }))}
          onMouzaMapUpload={(e) => handleMapUpload('mouzaMapImages', e)}
          onMouzaMapRemove={(idx) => setFields((p: any) => ({
            ...p,
            mouzaMapImages: (p.mouzaMapImages || []).filter((_: any, i: number) => i !== (idx ?? 0)),
          }))}
          onSketchMapUpload={(e) => handleMapUpload('sketchMapImages', e)}
          onSketchMapRemove={(idx) => setFields((p: any) => ({
            ...p,
            sketchMapImages: (p.sketchMapImages || []).filter((_: any, i: number) => i !== idx),
          }))}
          onCadastralMapUpload={(e) => handleMapUpload('cadastralMapImages', e)}
          onCadastralMapRemove={(idx) => setFields((p: any) => ({
            ...p,
            cadastralMapImages: (p.cadastralMapImages || []).filter((_: any, i: number) => i !== (idx ?? 0)),
          }))}
          onBdaMapUpload={(e) => handleMapUpload('bdaMapImages', e)}
          onBdaMapRemove={(idx) => setFields((p: any) => ({
            ...p,
            bdaMapImages: (p.bdaMapImages || []).filter((_: any, i: number) => i !== (idx ?? 0)),
          }))}
          onReorderLocationMap={(newImgs) => setFields((p: any) => ({ ...p, locationMapImages: newImgs }))}
          onReorderMouzaMap={(newImgs) => setFields((p: any) => ({ ...p, mouzaMapImages: newImgs }))}
          onReorderSketchMap={(newImgs) => setFields((p: any) => ({ ...p, sketchMapImages: newImgs }))}
          onReorderCadastralMap={(newImgs) => setFields((p: any) => ({ ...p, cadastralMapImages: newImgs }))}
          onReorderBdaMap={(newImgs) => setFields((p: any) => ({ ...p, bdaMapImages: newImgs }))}
        />

        <BasePhotographsSection
          title="Photographs"
          sectionId="sec-photographs"
          propertyImages={fields.propertyImages || []}
          propertyImageNames={fields.propertyImageNames || []}
          isReadOnly={isReadOnly}
          uploading={uploading}
          bucketCount={bucketImages?.length || 0}
          onOpenBucketPicker={() => setShowBucketModal(true)}
          onUploadImages={handlePhotoUpload}
          onRemoveImage={(idx) => setFields((p: any) => ({
            ...p,
            propertyImages: (p.propertyImages || []).filter((_: any, i: number) => i !== idx),
            propertyImageNames: (p.propertyImageNames || []).filter((_: any, i: number) => i !== idx),
          }))}
          onImageNameChange={(idx, name) => {
            const arr = [...(fields.propertyImageNames || [])];
            while (arr.length <= idx) arr.push('');
            arr[idx] = name;
            setFields((p: any) => ({ ...p, propertyImageNames: arr }));
          }}
          onReorderImages={(newImgs, newNames) => setFields((p: any) => ({
            ...p,
            propertyImages: newImgs,
            propertyImageNames: newNames,
          }))}
        />

        {/* â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•
            REPORT ACTION BAR
        â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â•â• */}
        <ReportActionBar
          isReadOnly={isReadOnly}
          userRole={userRole}
          autoSaveStatus={autoSaveStatus}
          message={message}
          loading={saving || submitting || previewing || !!uploading}
          onSaveDraft={handleSaveDraft}
          onSubmit={handleSubmitReport}
          onPreviewPDF={handlePreviewPdf}
          onDownloadPDF={handleDownloadPdf}
        />
      </div>

      {/* â”€â”€ Floating Navigator Column â”€â”€ */}
      <FloatingNavigator sections={navSections} />

      {/* â”€â”€ Photo Bucket Picker Modal â”€â”€ */}
      {showBucketModal && (
        <BasePhotoBucketModal
          isOpen={showBucketModal}
          bucketImages={bucketImages}
          mode="propertyImages"
          onClose={() => setShowBucketModal(false)}
          onConfirm={(selectedUrls: string[]) => {
            setFields(prev => ({
              ...prev,
              propertyImages: [...(prev.propertyImages || []), ...selectedUrls],
              propertyImageNames: [
                ...(prev.propertyImageNames || []),
                ...selectedUrls.map((_, i) => `Photograph ${((prev.propertyImages || []).length + i + 1)}`),
              ],
            }));
            setShowBucketModal(false);
          }}
        />
      )}
    </div>
  );
}
