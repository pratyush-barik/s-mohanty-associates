'use client';

import { useState, useMemo, useRef, useCallback, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { saveReportDraft, submitReportForVerification, getBucketImages, deleteBucketImage } from '@/app/actions/project';
import { SERVICES_LIST } from './constants';
import { supabaseBrowser, STORAGE_BUCKETS } from '@/lib/supabase-client';
import { rupeesInWords, formatIndianCurrency } from '@/lib/numberToWords';
import { PDFGeneralRenderer, formatReportDate } from '@/lib/pdf-general-renderer';
import AiAssistPanel from '@/components/AiAssistPanel';
import type { Suggestion } from '@/lib/ai/predictor';
import { decodeHtmlEntities, decodeHtmlEntitiesDeep } from '@/lib/html-entities';
import { sanitizeFilenameCode } from '@/lib/utils';
import { UnitInput } from '@/components/UnitInput';
import { SelectWithCustom, STANDARD_ROOF_OPTIONS } from '@/components/SelectWithCustom';
import { formatYearsValue, formatRupeesValue, formatRatePerUnitValue } from '@/lib/unit-input-formatters';
// @ts-ignore
import * as XLSX from 'xlsx';

// ─── Annexure Types & Helpers ──────────────────────────────────────────
export interface AnnexureItem {
  id: string;
  label: string;
  title?: string;
  category?: string;
  excelFileUrl: string;
  excelFileName: string;
  parsedData?: {
    headers: string[];
    rows: string[][];
    allRows?: string[][];
    merges?: { sr: number; sc: number; er: number; ec: number }[];
    colWidths?: number[];
  };
}

export function reorderAndLabelAnnexures(
  annexures: AnnexureItem[],
  annexureRef?: string,
  legalAnnexureRef?: string,
  annexureEnabled?: boolean,
  legalAnnexureEnabled?: boolean
): AnnexureItem[] {
  const technicalItem = (annexureEnabled && annexureRef)
    ? annexures.find(a => a.id === annexureRef)
    : undefined;

  const legalItem = (legalAnnexureEnabled && legalAnnexureRef)
    ? annexures.find(a => a.id === legalAnnexureRef)
    : undefined;

  const otherItems = (annexures || []).filter(
    a => a.id !== technicalItem?.id && a.id !== legalItem?.id
  );

  const ordered: AnnexureItem[] = [];
  if (technicalItem) ordered.push(technicalItem);
  if (legalItem) ordered.push(legalItem);
  ordered.push(...otherItems);

  return ordered.map((item, index) => ({
    ...item,
    label: String.fromCharCode(65 + index),
  }));
}

// ─── Dynamic Floor Naming ──────────────────────────────────────────────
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

// ─── Field Visit Info & Helpers ─────────────────────────────────────────
export interface FieldVisitInfo {
  dateStr: string;
  date?: string;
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

const fmtDate = (d?: string | null) => formatReportDate(d, '________');

// ─── Types ─────────────────────────────────────────────────────────
interface FloorRow {
  id: string;
  name: string;
  basisOfValuation?: 'Carpet Area' | 'Built-up Area' | 'Super Built-up Area' | string;
  area: string;
  rate: string;
  yearBuilt: string;
  lifeYears: string;
  ageYears: string;
  depreciationPct: string;
}

export function deriveApproachRoadWidthRange(actualStr: string): string {
  if (!actualStr || !actualStr.trim()) return '';
  const numMatch = actualStr.match(/[\d.]+/);
  if (!numMatch) return '';
  let valInFeet = parseFloat(numMatch[0]);
  if (isNaN(valInFeet) || valInFeet <= 0) return '';
  if (/m|meter|mtr/i.test(actualStr)) {
    valInFeet = valInFeet * 3.28084;
  }
  if (valInFeet >= 60) return '>=60 Feet Road';
  if (valInFeet >= 40) return '60-40 Feet Road';
  if (valInFeet >= 20) return '40-20 Feet Road';
  return '<20 Feet Road';
}

export function deriveAgeOfPropertyRange(actualStr: string): string {
  if (!actualStr || !actualStr.trim()) return '';
  if (/new|under construction/i.test(actualStr.trim())) return '1-10 years';
  const numMatch = actualStr.match(/[\d.]+/);
  if (!numMatch) return '';
  const age = parseFloat(numMatch[0]);
  if (isNaN(age) || age < 0) return '';
  if (age <= 10) return '1-10 years';
  if (age <= 25) return '11-25 years';
  if (age <= 50) return '26-50 years';
  return '>50 years';
}

const STRUCTURE_TYPE_OPTIONS = [
  'RCC',
  'Load Bearing',
  'Steel Structure',
  'Composite Structure',
  'Industrial Shed',
  'A/C Sheet',
  'G/I Sheet',
  'Asbestos Roofing',
  'NA',
];

const cleanAddressForMap = (rawAddr: string): string => {
  if (!rawAddr || !rawAddr.trim()) return '';
  let str = decodeHtmlEntities(rawAddr.trim());

  // 1. Remove parenthetical notes like "(AS PER ROR)", "(AS PER SALE DEED)", "(AS PER ACTUAL)"
  str = str.replace(/\([^)]*\)/gi, '');

  // 2. Remove technical ROR/Deed keywords & specs: AREA-..., KISSAM:..., KHATA..., PLOT...
  str = str.replace(/\bAREA-?[^,]+/gi, '');
  str = str.replace(/\bKISSAM:?[^,]+/gi, '');
  str = str.replace(/\b(KHATA|PLOT|SURVEY|STREET|WARD)\s*NO:?[^,]+/gi, '');

  // 3. Remove owner name prefixes (MR., MRS., DR., M/S, & OTHERS)
  str = str.replace(/^(MR|MRS|DR|MS|M\/S)\.?[^,]+,?\s*/gi, '');
  str = str.replace(/^[A-Z\s.&]+\s*&\s*OTHERS,?\s*/gi, '');

  // 4. Remove labels like AT/PO:, PS:, DIST:, THANA:, TAHASIL:, MOUZA:
  str = str.replace(/\b(AT\/PO|PS|DIST|THANA|TAHASIL|MOUZA):?\s*/gi, '');

  // 5. Remove standalone numbers and fractions like "211/386", "909", "30", "360/428"
  str = str.replace(/\b\d+([\/\-]\d+)*\b/g, '');

  // 6. Clean up trailing commas, periods, double spaces
  str = str
    .replace(/["';]/g, '')
    .replace(/\s*,\s*/g, ', ')
    .replace(/(,\s*)+/g, ', ')
    .replace(/^[\s,.-]+|[\s,.-]+$/g, '')
    .trim();

  return str;
};

const UNIT_SQFT_MAP: Record<string, number> = {
  'DEC': 435.6,
  'DECIMAL': 435.6,
  'ACRE': 43560,
  'ACRES': 43560,
  'SQFT': 1,
  'SQ.FT.': 1,
  'SQ FT': 1,
  'SFT': 1,
  'SQMT': 10.7639,
  'SQ.MTR.': 10.7639,
  'SQ.M.': 10.7639,
  'SMT': 10.7639,
  'GUNTHA': 1089,
  'CENT': 435.6,
};

const getSqftFactor = (unitStr: string): number => {
  if (!unitStr) return 435.6;
  const u = unitStr.toUpperCase().trim();
  if (UNIT_SQFT_MAP[u]) return UNIT_SQFT_MAP[u];
  if (u.includes('ACRE')) return 43560;
  if (u.includes('SQFT') || u.includes('SQ.FT') || u.includes('SFT') || u === 'SF') return 1;
  if (u.includes('SQMT') || u.includes('SQ.M') || u.includes('SMT') || u === 'SM') return 10.7639;
  if (u.includes('GUNTHA')) return 1089;
  if (u.includes('CENT')) return 435.6;
  return 435.6;
};

const calculateTotalLandValue = (
  areaStr: string,
  areaUnit: string,
  rateStr: string,
  rateUnit?: string
): number => {
  const areaNum = parseFloat(String(areaStr).replace(/[^0-9.]/g, '')) || 0;
  const rateNum = parseFloat(String(rateStr).replace(/[^0-9.]/g, '')) || 0;
  if (!areaNum || !rateNum) return 0;

  const areaSqft = areaNum * getSqftFactor(areaUnit);
  const rateSqftFactor = getSqftFactor(rateUnit || areaUnit);

  const totalValue = (areaSqft / rateSqftFactor) * rateNum;
  return Math.round((totalValue + Number.EPSILON) * 100) / 100;
};

const blockNegativeKeys = (e: React.KeyboardEvent<HTMLInputElement>) => {
  if (['-', '+', 'e', 'E'].includes(e.key)) {
    e.preventDefault();
  }
};

const sanitizePositiveDecimal = (val: string): string => {
  if (!val) return '';
  let cleaned = val.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = parts[0] + '.' + parts.slice(1).join('');
  }
  return cleaned;
};

interface ReportFields {
  // Section 1 – General Details
  propertyType: string;
  propertyTypeOther?: string;
  ownerName: string;
  ownerAddress: string;
  city: string;
  pincode: string;
  landmark: string;
  loanApplicationType?: string;
  loanApplicationNo: string;
  documentHolderName: string;
  legalAddress: string;
  legalState: string;
  legalPincode: string;
  dateOfInspection: string;
  dateOfValuation: string;
  refNo: string;
  bankName: string;
  branchName: string;
  to: string;
  purpose: string;

  // Section 2 – Surrounding Locality Details
  wardNo: string;
  vicinity: string;
  classOfLocality: string;
  approachRoadWidth: string;
  approachRoadWidthActual: string;
  plotDemarcated: string;
  distanceRailwayStation: string;
  distanceBusStop: string;
  distanceHospital: string;
  railwayStationName: string;
  busStopName: string;
  hospitalName: string;
  propertyIdentification: string;
  propertyIdentificationRemarks: string;
  proximityToFacilities: string;
  landmarkRailway: string;
  landmarkBusStop: string;
  landmarkHospital: string;
  landmarkNearest: string;

  // Section 3 – Property Details
  usageType: string;
  usageTypeOther?: string;
  additionalAmenities: string;
  legalStatus: string;

  // Section 4 – Subject Property Details
  premisesType: string;
  premisesTypeOther?: string;
  occupiedBy: string;
  isPropertyRented: string;
  rentedOccupants: string;
  propertyTaxation: string;
  boundaryDocType?: string;
  boundaryNorth: string;
  boundarySouth: string;
  boundaryEast: string;
  boundaryWest: string;
  buildingBoundaryNorth: string;
  buildingBoundarySouth: string;
  buildingBoundaryEast: string;
  buildingBoundaryWest: string;

  // Section 5 – Structural Details
  structureType: string;
  numberOfFloors: string;
  numberOfWings: string;
  unitsPerFloor: string;
  internalComposition: string;
  numberOfLifts: string;
  ageOfProperty: string;
  ageOfPropertyActual: string;
  estimatedFutureLife: string;
  exteriors: string;
  qualityOfConstruction: string;
  maintenanceCondition: string;
  commonAreasRemarks: string;
  otherObservations: string;
  flooringType: string;
  roofType: string;
  qualityOfFixtures: string;
  foundation: string;
  superstructure: string;
  doorsWindows: string;
  plastering: string;
  sanitary: string;
  electrification: string;

  // Section 6 – Plan Approvals
  constructionApproved: string;
  approvalDetails: string;
  constructionPermission: string;
  violationsObserved: string;
  conformsToByelaws: string;
  documentsVerified: string;

  // Section 7 – Floor-wise
  floors: FloorRow[];
  floorAreaUnit: string;

  // Section 8 – Land Valuation
  landArea: string;
  landAreaUnit: string;
  landRatePerUnit: string;
  govtLandRate: string;
  recommendedRateBasis: string;
  buaAsPerApprovals: string;
  aptRecommendedRateAndBasis?: string;

  // Valuation extras
  marketability: string;
  valuationResult: string;
  replacementCost: string;
  deviations: string;

  // Abstract & Govt Guideline
  realizablePct: string;
  distressPct: string;
  guidelineValue: string;
  guidelineLandArea: string;
  guidelineLandRate: string;
  guidelineBuildingBua: string;
  guidelineBuildingRate: string;
  guidelineUdsArea: string;
  guidelineUdsRate: string;
  guidelineFlatBua: string;
  guidelineFlatRate: string;

  // Remarks & Declaration
  demarcation: string;
  possession: string;
  remarks: string;
  representativeName: string;
  representativeFatherName?: string;

  // Photos & Maps & Documents
  propertyImages: string[];
  propertyImageNames: string[];
  documentImages: string[];
  documentImageNames: string[];
  locationMapImage: string;
  locationMapImages?: string[];
  mouzaMapImage?: string | string[];
  mouzaMapImages: string[];
  sketchMapImages: string[];
  cadastralMapImage?: string | string[];
  cadastralMapImages: string[];
  bdaMapImages: string[];
  latitude: string;
  longitude: string;

  // Legacy backward-compat fields
  localityType: string;
  khataNo: string;
  plotNo: string;
  mouza: string;
  tahasil: string;
  district: string;
  state: string;
  developmentStatus: string;
  civicAmenities: string[];
  civicAmenitiesOther: string;
  distanceMainRoad: string;
  distanceMainRoadUnit: string;
  distanceRailway: string;
  distanceRailwayUnit: string;
  nearbyLandmarks: string;
  reworkNotes?: string;
  clientType?: string;
  organisationTemplate?: string;
  organisationSubTemplate?: string;
  institutionCategory?: string;
  serviceType?: string;
  subjectType?: string;
  valuationLayout?: 'land_building' | 'apartment';

  // Annexure
  annexureEnabled: boolean;
  annexureRef: string;          // Which annexure ID the technical address refers to
  annexureRefShowAlso: boolean; // Also show address field alongside annexure ref
  legalAnnexureEnabled: boolean;
  legalAnnexureRef: string;          // Which annexure ID the legal address refers to
  legalAnnexureRefShowAlso: boolean; // Also show legal address field alongside annexure ref
  annexures: AnnexureItem[];
}

const DEFAULT_FIELDS: ReportFields = {
  valuationLayout: 'land_building',
  propertyType: 'Residential',
  propertyTypeOther: '',
  ownerName: '',
  ownerAddress: '',
  city: '',
  pincode: '',
  landmark: '',
  loanApplicationType: '',
  loanApplicationNo: '',
  documentHolderName: '',
  legalAddress: '',
  legalState: '',
  legalPincode: '',
  dateOfInspection: formatReportDate(new Date()),
  dateOfValuation: formatReportDate(new Date()),
  refNo: '',
  bankName: '',
  branchName: '',
  to: '',
  purpose: 'Home Loan',

  wardNo: '',
  vicinity: 'Residential',
  classOfLocality: 'Middle Class',
  approachRoadWidth: '',
  approachRoadWidthActual: '',
  plotDemarcated: 'Yes',
  distanceRailwayStation: '',
  distanceBusStop: '',
  distanceHospital: '',
  railwayStationName: '',
  busStopName: '',
  hospitalName: '',
  propertyIdentification: 'Easy to Identify',
  propertyIdentificationRemarks: '',
  proximityToFacilities: '1-3 Kms',
  landmarkRailway: '',
  landmarkBusStop: '',
  landmarkHospital: '',
  landmarkNearest: '',

  usageType: 'Residential',
  usageTypeOther: '',
  additionalAmenities: 'Not Applicable',
  legalStatus: 'Freehold',

  premisesType: 'Row House',
  premisesTypeOther: '',
  occupiedBy: 'Self Occupied',
  isPropertyRented: '',
  rentedOccupants: '',
  propertyTaxation: 'Average',
  boundaryDocType: '',
  boundaryNorth: '',
  boundarySouth: '',
  boundaryEast: '',
  boundaryWest: '',
  buildingBoundaryNorth: '',
  buildingBoundarySouth: '',
  buildingBoundaryEast: '',
  buildingBoundaryWest: '',

  structureType: 'RCC',
  numberOfFloors: '1',
  numberOfWings: '',
  unitsPerFloor: '',
  internalComposition: 'Good',
  numberOfLifts: '',
  ageOfProperty: '',
  ageOfPropertyActual: '',
  estimatedFutureLife: '',
  exteriors: 'Beam & Column Structure',
  qualityOfConstruction: 'Good',
  maintenanceCondition: 'Good',
  commonAreasRemarks: 'Normal',
  otherObservations: '',
  flooringType: 'Tile Flooring',
  roofType: 'RCC Roofing',
  qualityOfFixtures: 'Good Quality Fittings',
  foundation: 'RCC',
  superstructure: 'Brick Masonry',
  doorsWindows: 'Wooden/UPVC',
  plastering: 'Cement Plastering',
  sanitary: 'Standard',
  electrification: 'Concealed',

  constructionApproved: 'Yes',
  approvalDetails: '',
  constructionPermission: '',
  violationsObserved: 'Low',
  conformsToByelaws: '',
  documentsVerified: '',

  floors: [{ id: '1', name: 'Ground', basisOfValuation: 'Built-up Area', area: '', rate: '', yearBuilt: '', lifeYears: '60', ageYears: '', depreciationPct: '' }],
  floorAreaUnit: 'Sqft',

  landArea: '',
  landAreaUnit: 'Sqft',
  landRatePerUnit: '',
  govtLandRate: '',
  recommendedRateBasis: '',
  buaAsPerApprovals: '',

  marketability: 'Good',
  valuationResult: 'Positive',
  replacementCost: '',
  deviations: '',
  aptRecommendedRateAndBasis: 'NA',

  realizablePct: '90',
  distressPct: '80',
  guidelineValue: '',
  guidelineLandArea: '',
  guidelineLandRate: '',
  guidelineBuildingBua: '',
  guidelineBuildingRate: '',
  guidelineUdsArea: '',
  guidelineUdsRate: '',
  guidelineFlatBua: '',
  guidelineFlatRate: '',

  demarcation: 'Clear',
  possession: 'With Owner',
  remarks: '',
  representativeName: '',
  representativeFatherName: '',

  propertyImages: [],
  propertyImageNames: [],
  documentImages: [],
  documentImageNames: [],
  locationMapImage: '',
  locationMapImages: [],
  mouzaMapImage: '',
  mouzaMapImages: [],
  sketchMapImages: [],
  cadastralMapImage: '',
  cadastralMapImages: [],
  bdaMapImages: [],
  latitude: '',
  longitude: '',

  localityType: 'Residential',
  khataNo: '',
  plotNo: '',
  mouza: '',
  tahasil: '',
  district: '',
  state: '',
  developmentStatus: 'Developed',
  civicAmenities: [],
  civicAmenitiesOther: '',
  distanceMainRoad: '',
  distanceMainRoadUnit: 'Meters',
  distanceRailway: '',
  distanceRailwayUnit: 'Km',
  nearbyLandmarks: '',
  clientType: '',
  organisationTemplate: '',
  organisationSubTemplate: '',
  institutionCategory: '',
  serviceType: '',
  subjectType: '',
  annexureEnabled: false,
  annexureRef: '',
  annexureRefShowAlso: false,
  legalAnnexureEnabled: false,
  legalAnnexureRef: '',
  legalAnnexureRefShowAlso: false,
  annexures: [],
};

const parseNum = (v: any): number => {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  if (typeof v === 'string') return parseFloat(v.replace(/,/g, '') || '0') || 0;
  return 0;
};

function computeDepreciation(lifeYears: number, ageYears: number): number {
  if (lifeYears <= 0 || ageYears < 0) return 0;
  return Math.min(Math.round((ageYears / lifeYears) * 100), 90);
}

// ─── UI Components ─────────────────────────────────────────────────
function Section({ title, number, id, children, defaultOpen = true }: { title: string; number: number | string; id?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const sectionId = id || `section-${number}`;
  return (
    <div id={sectionId} className="card border border-[#e9ecef] overflow-hidden scroll-mt-24">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-6 py-4 bg-gradient-to-r from-[#0a1628] to-[#162d4a] text-white hover:from-[#0f1e35] hover:to-[#1e3a5f] transition-all"
      >
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-lg bg-[#b8860b] flex items-center justify-center text-sm font-bold">{number}</span>
          <span className="font-semibold text-sm">{title}</span>
        </div>
        <svg className={`w-5 h-5 transition-transform ${open ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
        </svg>
      </button>
      {open && <div className="p-6 space-y-5">{children}</div>}
    </div>
  );
}

function Field({ label, children, span = 1 }: { label: string; children: React.ReactNode; span?: number }) {
  return (
    <div className={span === 2 ? 'md:col-span-2' : ''}>
      <label className="block text-xs font-semibold text-[#495057] uppercase tracking-wider mb-1.5">{label}</label>
      {children}
    </div>
  );
}

const inputCls = "w-full px-3 py-2.5 rounded-lg border border-[#dee2e6] bg-white text-[#212529] text-sm focus:outline-none focus:ring-2 focus:ring-[#b8860b]/30 focus:border-[#b8860b] disabled:bg-[#f1f3f5] disabled:text-[#6c757d] read-only:bg-[#f1f3f5] read-only:text-[#495057] read-only:cursor-not-allowed";
const selectCls = inputCls;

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

export function BaseDateInput({
  value,
  onChange,
  label,
  placeholder = 'DD/MM/YYYY',
  disabled = false,
  span,
  className = '',
  max,
  min,
}: {
  value?: string | null;
  onChange: (val: string) => void;
  label?: React.ReactNode;
  placeholder?: string;
  disabled?: boolean;
  span?: number;
  className?: string;
  max?: string;
  min?: string;
}) {
  const hiddenDateRef = useRef<HTMLInputElement>(null);
  const strVal = value || '';
  const isoVal = toISODate(strVal);

  const handleOpenPicker = () => {
    if (disabled) return;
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
    <div className="relative flex items-center w-full group">
      <input
        type="text"
        className={`${inputCls} pr-10 ${className}`.trim()}
        value={strVal}
        onChange={e => onChange(e.target.value)}
        onBlur={() => {
          if (strVal && strVal.trim() && strVal !== 'NA' && strVal !== 'N/A') {
            const formatted = formatReportDate(strVal);
            if (formatted && formatted !== '________' && formatted !== strVal) {
              onChange(formatted);
            }
          }
        }}
        disabled={disabled}
        placeholder={placeholder}
      />
      {!disabled ? (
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
                onChange(formatReportDate(e.target.value));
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
      <Field label={typeof label === 'string' ? label : ''} span={span}>
        {inputContent}
      </Field>
    );
  }
  return inputContent;
}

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
  sectionNumber = 11,
  sectionId = 'section-11',
  title = 'Property Photographs',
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
                    ? 'border-2 border-dashed border-[#b8860b] ring-2 ring-[#b8860b]/20 shadow-md bg-amber-50/20'
                    : 'border-[#dee2e6] hover:border-slate-300'
                }`}
              >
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
                      className="w-full text-xs font-semibold text-[#0f2038] bg-transparent border-b border-transparent hover:border-slate-300 focus:border-[#b8860b] focus:bg-slate-50 rounded px-1 py-0.5 outline-none truncate transition-colors"
                      value={currentLabel}
                      onChange={(e) => onImageNameChange?.(idx, e.target.value)}
                      placeholder="Site Picture"
                      disabled={isReadOnly}
                    />
                  </div>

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

                <div className="relative rounded-xl overflow-hidden border border-[#dee2e6] bg-slate-100 h-52 flex items-center justify-center cursor-grab active:cursor-grabbing">
                  <img src={url} alt={currentLabel || 'Site Picture'} className="w-full h-full object-cover pointer-events-none select-none" />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {!isReadOnly && (
        <div className={`flex flex-wrap items-center justify-between gap-3 ${validPhotos.length > 0 ? 'pt-3 border-t border-slate-100' : ''}`}>
          <div className="flex flex-wrap items-center gap-3">
            <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl border border-[#b8860b] text-[#b8860b] text-sm font-semibold cursor-pointer hover:bg-[#b8860b]/10 transition-all shadow-xs">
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

/** 3-Column Option Field matching sample report format:
 * Col1 = Label | Col2 = All Options (clickable) | Col3 = Selected Value */
function OptionField({ label, options, value, onChange, disabled, customValue, onCustomChange, showCustomInput = false }: {
  label: string; options: string[]; value: string; onChange: (v: string) => void; disabled?: boolean;
  customValue?: string; onCustomChange?: (v: string) => void; showCustomInput?: boolean;
}) {
  return (
    <div className="border border-[#c8d6e5] rounded-lg overflow-hidden">
      <div className="flex min-h-[40px]">
        {/* Col 1: Label */}
        <div className="w-44 md:w-52 shrink-0 bg-[#d5e8f5] px-3 py-2 text-[10px] font-bold text-[#1a3a5c] uppercase tracking-wider border-r border-[#c8d6e5] flex items-start pt-2.5">
          {label}
        </div>
        {/* Col 2: Options List */}
        <div className="w-48 md:w-56 shrink-0 border-r border-[#c8d6e5]">
          {options.map(opt => (
            <div
              key={opt}
              onClick={() => !disabled && onChange(opt)}
              className={`px-3 py-1.5 text-xs border-b border-[#c8d6e5] last:border-b-0 transition-colors
                ${value === opt ? 'bg-[#a8cce0] font-bold text-[#0f2038]' : 'bg-[#e8f0f8] text-[#333]'}
                ${disabled ? 'cursor-default opacity-70' : 'cursor-pointer hover:bg-[#c5ddf0]'}`}
            >
              {opt}
            </div>
          ))}
        </div>
        {/* Col 3: Selected Value */}
        <div className="flex-1 flex items-center px-4 py-2 bg-white min-w-0">
          {showCustomInput ? (
            <div className="w-full space-y-1.5">
              <span className="text-sm font-semibold text-[#0f2038] block">{value || '\u2014'}</span>
              <input
                className="w-full px-2 py-1.5 rounded border border-[#dee2e6] bg-white text-[#212529] text-xs focus:outline-none focus:ring-1 focus:ring-[#b8860b]/30 disabled:bg-[#f1f3f5]"
                value={customValue || ''}
                onChange={e => onCustomChange?.(e.target.value)}
                disabled={disabled}
                placeholder="Additional remarks..."
              />
            </div>
          ) : (
            <span className="text-sm font-semibold text-[#0f2038]">{value || '\u2014'}</span>
          )}
        </div>
      </div>
    </div>
  );
}

/** Landmark/Distance field: Label | Sub-labels | Input values */
function LandmarkField({ label, rows, disabled }: {
  label: string;
  rows: { subLabel: string; value: string; onChange: (v: string) => void }[];
  disabled?: boolean;
}) {
  return (
    <div className="border border-[#c8d6e5] rounded-lg overflow-hidden">
      <div className="flex min-h-[40px]">
        <div className="w-44 md:w-52 shrink-0 bg-[#d5e8f5] px-3 py-2 text-[10px] font-bold text-[#1a3a5c] uppercase tracking-wider border-r border-[#c8d6e5] flex items-start pt-2.5">
          {label}
        </div>
        <div className="w-48 md:w-56 shrink-0 border-r border-[#c8d6e5]">
          {rows.map((r, i) => (
            <div key={i} className="px-3 py-1.5 text-xs border-b border-[#c8d6e5] last:border-b-0 bg-[#e8f0f8] font-semibold text-[#333]">
              {r.subLabel}
            </div>
          ))}
        </div>
        <div className="flex-1 min-w-0">
          {rows.map((r, i) => (
            <div key={i} className="border-b border-[#c8d6e5] last:border-b-0">
              <input
                className="w-full px-3 py-1.5 text-xs bg-white text-[#212529] focus:outline-none focus:bg-[#fffbf0] disabled:bg-[#f1f3f5] disabled:text-[#6c757d]"
                value={r.value}
                onChange={e => r.onChange(e.target.value)}
                disabled={disabled}
                placeholder="Enter details..."
              />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

const DEFAULT_DOCUMENT_LABEL = 'Document';

function normalizeMapImages(input?: string | string[]): string[] {
  if (!input) return [];
  if (Array.isArray(input)) return input.filter(Boolean);
  return typeof input === 'string' && input.trim() ? [input.trim()] : [];
}

function DocumentsSection({
  documentImages = [],
  documentImageNames = [],
  isReadOnly = false,
  uploading = false,
  onUploadDocument,
  onRemoveDocument,
  onDocumentNameChange,
  onReorderDocuments,
  sectionNumber,
  sectionId = 'sec-documents',
  title = 'Documents',
  defaultOpen = false,
}: {
  documentImages?: string[];
  documentImageNames?: string[];
  isReadOnly?: boolean;
  uploading?: boolean | string;
  onUploadDocument?: (e: React.ChangeEvent<HTMLInputElement>) => void | Promise<void>;
  onRemoveDocument?: (idx: number) => void;
  onDocumentNameChange?: (idx: number, name: string) => void;
  onReorderDocuments?: (newImages: string[], newNames: string[]) => void;
  sectionNumber?: number | string;
  sectionId?: string;
  title?: string;
  defaultOpen?: boolean;
}) {
  const [draggedIdx, setDraggedIdx] = useState<number | null>(null);
  const [dragOverIdx, setDragOverIdx] = useState<number | null>(null);

  const isDocUploading = uploading === true || uploading === 'documents' || uploading === 'documentImages';

  const moveDoc = (fromIdx: number, toIdx: number) => {
    if (isReadOnly || !onReorderDocuments) return;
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
    onReorderDocuments(reorderedImgs, reorderedNames);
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

  return (
    <Section title={title || "DOCUMENTS"} number={sectionNumber ?? 12} id={sectionId} defaultOpen={defaultOpen}>
      <div className="space-y-4">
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
                        onChange={(e) => onDocumentNameChange?.(idx, e.target.value)}
                        placeholder={DEFAULT_DOCUMENT_LABEL}
                        disabled={isReadOnly}
                      />
                    </div>

                    {!isReadOnly && onRemoveDocument && (
                      <div className="flex items-center gap-1 shrink-0">
                        {onReorderDocuments && documentImages.length > 1 && (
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
                          onClick={() => onRemoveDocument(idx)}
                          className="w-7 h-7 flex items-center justify-center rounded-lg border border-red-200 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors text-xs font-bold shadow-2xs cursor-pointer ml-0.5"
                          title="Remove Document"
                        >
                          ✕
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="relative rounded-xl overflow-hidden border border-[#dee2e6] bg-slate-100 h-64 flex items-center justify-center cursor-grab active:cursor-grabbing">
                    <img src={url} alt={currentLabel || `Document ${idx + 1}`} className="w-full h-full object-contain pointer-events-none select-none" />
                  </div>
                </div>
              );
            })}
          </div>
        )}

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
                  onChange={onUploadDocument}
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
    </Section>
  );
}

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
    <div className="p-3 border border-[#dee2e6] rounded-2xl bg-white shadow-xs space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-100">
        <div className="flex items-center gap-2">
          <span className="text-base">{icon}</span>
          <span className="text-xs font-bold text-[#0f2038] uppercase tracking-wider">{title}</span>
          {images.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold border border-slate-200">
              {images.length} {images.length === 1 ? 'map' : 'maps'}
            </span>
          )}
        </div>

        {!isReadOnly && onUpload && (
          <label className="inline-flex items-center gap-1.5 px-3 py-1 rounded-xl border border-accent-500 text-accent-500 text-xs font-bold cursor-pointer hover:bg-amber-50 transition-all shadow-2xs">
            {uploading ? '⏳ Uploading...' : `+ Add ${btnLabel}`}
            <input
              type="file"
              accept="image/*"
              multiple
              className="hidden"
              onChange={onUpload}
              disabled={uploading}
            />
          </label>
        )}
      </div>

      {headerExtra}

      {images.length > 0 ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          {images.map((url, idx) => {
            const isDragging = draggedIdx === idx;
            const isDragOver = dragOverIdx === idx;
            const canDrag = !isReadOnly && images.length > 1;

            return (
              <div
                key={`${categoryLabel}-${url}-${idx}`}
                draggable={canDrag}
                onDragStart={(e) => handleDragStart(e, idx)}
                onDragOver={(e) => handleDragOver(e, idx)}
                onDragLeave={handleDragLeave}
                onDrop={(e) => handleDrop(e, idx)}
                onDragEnd={() => {
                  setDraggedIdx(null);
                  setDragOverIdx(null);
                }}
                className={`relative rounded-xl overflow-hidden border bg-slate-50 transition-all duration-200 ${
                  isDragging ? 'opacity-40 scale-[0.98]' : 'opacity-100'
                } ${
                  isDragOver
                    ? 'border-2 border-dashed border-accent-500 ring-2 ring-accent-500/20 shadow-md bg-amber-50/20'
                    : 'border-slate-200 hover:border-slate-300'
                }`}
              >
                <div className="absolute top-2 left-2 z-10 flex items-center gap-1">
                  <span
                    className="px-2 py-0.5 rounded bg-black/75 backdrop-blur-xs text-white text-[10px] font-bold select-none flex items-center gap-1 shadow-sm"
                    title="Drag map card to reposition or use arrow buttons"
                  >
                    {canDrag && <span className="cursor-grab active:cursor-grabbing text-slate-300">⠿</span>}
                    <span>Map #{idx + 1}</span>
                  </span>
                </div>

                {!isReadOnly && onRemove && (
                  <div className="absolute top-2 right-2 z-10 flex items-center gap-1 bg-white/90 backdrop-blur-xs p-0.5 rounded-lg shadow-sm border border-slate-200">
                    {onReorder && images.length > 1 && (
                      <>
                        <button
                          type="button"
                          onClick={() => moveMap(idx, idx - 1)}
                          disabled={idx === 0}
                          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs font-bold cursor-pointer"
                          title="Move Map Left / Previous"
                        >
                          ◀
                        </button>
                        <button
                          type="button"
                          onClick={() => moveMap(idx, idx + 1)}
                          disabled={idx === images.length - 1}
                          className="w-6 h-6 flex items-center justify-center rounded border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 hover:text-slate-900 disabled:opacity-30 disabled:cursor-not-allowed transition-all text-xs font-bold cursor-pointer"
                          title="Move Map Right / Next"
                        >
                          ▶
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => onRemove(idx)}
                      className="w-6 h-6 flex items-center justify-center rounded border border-red-200 bg-red-50 text-red-600 hover:bg-red-600 hover:text-white transition-colors text-xs font-bold cursor-pointer"
                      title="Remove Map"
                    >
                      ✕
                    </button>
                  </div>
                )}

                <div className="h-48 flex items-center justify-center p-1 cursor-grab active:cursor-grabbing">
                  <img
                    src={url}
                    alt={`${title} #${idx + 1}`}
                    className="max-h-full max-w-full object-contain rounded-lg pointer-events-none select-none"
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <div className="text-center py-6 px-4 border border-dashed border-slate-200 rounded-xl bg-slate-50/50">
          <p className="text-xs text-slate-400 font-medium">{emptyMessage}</p>
        </div>
      )}
    </div>
  );
}

function MapsSection({
  locationMapImages,
  latitude = '',
  longitude = '',
  propertyAddress = '',
  technicalAddress = '',
  sketchMapImages = [],
  mouzaMapImages,
  cadastralMapImages,
  bdaMapImages,
  isReadOnly = false,
  uploading = false,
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
  onBdaMapUpload,
  onBdaMapRemove,
  onReorderBdaMap,
  hasExternalCoordinatesField = false,
  coordinatesSectionName = 'Report Details',
  sectionNumber = 10,
  sectionId = 'section-maps',
  title = 'Maps',
  defaultOpen = false,
}: {
  locationMapImages?: string[];
  latitude?: string;
  longitude?: string;
  propertyAddress?: string;
  technicalAddress?: string;
  sketchMapImages?: string[];
  mouzaMapImages?: string[];
  cadastralMapImages?: string[];
  bdaMapImages?: string[];
  isReadOnly?: boolean;
  uploading?: boolean | string;
  hasExternalCoordinatesField?: boolean;
  coordinatesSectionName?: string;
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
  sectionNumber?: number | string;
  sectionId?: string;
  title?: string;
  defaultOpen?: boolean;
}) {
  const [localLat, setLocalLat] = useState(latitude || '');
  const [localLng, setLocalLng] = useState(longitude || '');

  useEffect(() => {
    setLocalLat(latitude || '');
  }, [latitude]);

  useEffect(() => {
    setLocalLng(longitude || '');
  }, [longitude]);

  const isExternal = Boolean(hasExternalCoordinatesField);
  const activeLat = isExternal ? (latitude || '') : (onLatitudeChange ? (latitude || '') : localLat);
  const activeLng = isExternal ? (longitude || '') : (onLongitudeChange ? (longitude || '') : localLng);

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
  const effectiveAddress = cleanTechnicalAddress || cleanPropertyAddress;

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

  const queryParam = hasCoordinates
    ? `${cleanLat},${cleanLng}`
    : effectiveAddress.replace(/[\r\n]+/g, ' ').trim();

  const encodedQuery = encodeURIComponent(queryParam);
  const hasQuery = Boolean(hasCoordinates || effectiveAddress.length > 0);

  const googleMapsUrl = hasCoordinates
    ? `https://www.google.com/maps?q=${cleanLat},${cleanLng}&z=17&t=k`
    : `https://www.google.com/maps/search/${encodeURIComponent(effectiveAddress)}`;

  const normLocationImages = normalizeMapImages(locationMapImages);
  const normMouzaImages = normalizeMapImages(mouzaMapImages);
  const normSketchImages = normalizeMapImages(sketchMapImages);
  const normCadastralImages = normalizeMapImages(cadastralMapImages);
  const normBdaImages = normalizeMapImages(bdaMapImages);

  return (
    <Section title={title} number={sectionNumber} id={sectionId} defaultOpen={defaultOpen}>
      <div className="space-y-4">
        {/* Google Satellite Map */}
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
              {/* Controls bar: either Linked Badge (Rule 2) or Direct Inputs (Rule 3) */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                {isExternal ? (
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-200 text-xs text-slate-700">
                    <span className="font-semibold text-slate-600">🧭 Linked from {coordinatesSectionName}:</span>
                    <span className="font-mono font-bold text-slate-900">
                      {hasCoordinates ? `${cleanLat}, ${cleanLng}` : 'Not set in report details (Using Address)'}
                    </span>
                  </div>
                ) : (
                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Lat:</span>
                      <input
                        type="text"
                        placeholder="20.2961"
                        value={activeLat}
                        onChange={(e) => handleLatChange(e.target.value)}
                        disabled={isReadOnly}
                        className="w-24 px-2 py-1 rounded-lg border border-[#dee2e6] bg-white text-xs font-mono font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 outline-none focus:ring-1 focus:ring-accent-500"
                      />
                    </div>
                    <div className="flex items-center gap-1">
                      <span className="text-[10px] font-bold text-slate-500 uppercase">Lng:</span>
                      <input
                        type="text"
                        placeholder="85.8245"
                        value={activeLng}
                        onChange={(e) => handleLngChange(e.target.value)}
                        disabled={isReadOnly}
                        className="w-24 px-2 py-1 rounded-lg border border-[#dee2e6] bg-white text-xs font-mono font-semibold text-slate-800 disabled:bg-slate-100 disabled:text-slate-500 outline-none focus:ring-1 focus:ring-accent-500"
                      />
                    </div>
                  </div>
                )}

                {(hasCoordinates || effectiveAddress.length > 0) && (
                  <a
                    href={googleMapsUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 px-3 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-bold border border-blue-200 hover:bg-blue-100 transition-colors ml-auto"
                  >
                    <span>📍 Open in Google Maps ↗</span>
                  </a>
                )}
              </div>

              {/* Live Google Satellite Map Embed (Rule 1 & Rule 3) */}
              {hasQuery ? (
                <div className="rounded-xl overflow-hidden border border-[#c8d6e5] shadow-xs w-full">
                  <div className="bg-[#d5e8f5] px-3.5 py-1.5 flex items-center justify-between">
                    <span className="text-xs font-bold text-[#1a3a5c] uppercase tracking-wider flex items-center gap-1.5">
                      📍 Live Satellite Pin {hasCoordinates ? `(${cleanLat}, ${cleanLng})` : `— ${cleanTechnicalAddress ? 'Technical Address' : 'Property Address'}`}
                    </span>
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
                    title="Property Satellite Location Map"
                  />
                </div>
              ) : (
                <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-center text-xs text-slate-500 w-full">
                  Enter property address or coordinates in report details to view live satellite map preview.
                </div>
              )}

              {/* Map Reference Source Banner */}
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
                          ? `(Linked from ${coordinatesSectionName})`
                          : '(Direct coordinate entry above)'}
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
                        ? `Coordinates empty in ${coordinatesSectionName}; map referencing address`
                        : 'Enter coordinates above to override for higher accuracy'}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-700 pl-4 font-normal truncate" title={effectiveAddress}>
                    <span className="font-semibold text-blue-900">Address text:</span> {effectiveAddress}
                  </div>
                </div>
              ) : null}
            </div>
          }
        />

        {/* Mouza Map */}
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

        {/* Sketch Map */}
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

        {/* Cadastral Map */}
        <MapImageCategoryCard
          images={normCadastralImages}
          categoryLabel="Cadastral Map"
          isReadOnly={isReadOnly}
          uploading={isCadastralUploading}
          icon="📜"
          title="Cadastral Map"
          btnLabel="Cadastral Map"
          onUpload={onCadastralMapUpload}
          onRemove={onCadastralMapRemove}
          onReorder={onReorderCadastralMap}
          emptyMessage="No Cadastral Map uploaded yet. Click '+ Add Cadastral Map' to upload one or more maps."
        />

        {/* BDA / Development Authority Map */}
        <MapImageCategoryCard
          images={normBdaImages}
          categoryLabel="BDA / Development Authority Map"
          isReadOnly={isReadOnly}
          uploading={isBdaUploading}
          icon="🏛️"
          title="BDA / Development Authority Map"
          btnLabel="BDA Map"
          onUpload={onBdaMapUpload}
          onRemove={onBdaMapRemove}
          onReorder={onReorderBdaMap}
          emptyMessage="No BDA / Development Authority Map uploaded yet. Click '+ Add BDA Map' to upload one or more maps."
        />
      </div>
    </Section>
  );
}

const FloatingNavigator = ({ isApartmentFlat, annexureEnabled }: { isApartmentFlat: boolean; annexureEnabled: boolean }) => {
  const [activeId, setActiveId] = useState<string>('');

  const NAV_SECTIONS = [
    { id: 'section-1', title: 'General Details' },
    { id: 'section-2', title: 'Surrounding Locality Details' },
    { id: 'section-3', title: 'Property Details' },
    { id: 'section-4', title: 'Subject Property Details' },
    { id: 'section-5', title: 'Structural Details' },
    { id: 'section-6', title: 'Plan Approvals' },
    { id: 'layout-config', title: 'Layout Structure', special: true },
    { id: 'section-7', title: isApartmentFlat ? 'Apartment Valuation' : 'Building Valuation' },
    ...(isApartmentFlat ? [] : [{ id: 'section-8', title: 'Land Valuation' }]),
    { id: 'section-abstract', title: 'Abstract of Valuation' },
    { id: 'section-remarks', title: 'Remarks' },
    { id: 'section-declaration', title: 'Declaration' },
    { id: 'section-certificate', title: 'Valuation Certificate' },
    { id: 'sec-documents', title: 'Documents' },
    { id: 'section-maps', title: 'Maps' },
    { id: 'section-photographs', title: 'Property Photographs' },
    { id: 'section-annexures', title: 'Annexures' },
  ];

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

    NAV_SECTIONS.forEach(sec => {
      const el = document.getElementById(sec.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [isApartmentFlat, annexureEnabled]);

  const scrollTo = (id: string) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  return (
    <>
      <div className="lg:hidden w-full order-first sticky top-2 z-30 bg-white/95 backdrop-blur-md shadow-sm border border-[#e9ecef] p-2 rounded-xl overflow-hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-black text-neutral-400 uppercase tracking-wider px-2 shrink-0 select-none">Sections</span>
          {NAV_SECTIONS.map((sec: any) => {
            const isActive = activeId === sec.id;
            const rawTitle = sec.title || '';
            const cleanTitle = rawTitle
              .replace(/^(?:section|sec|part)\s+[0-9a-zivxlcdm]+[\.\s\-:]*\s*/i, '')
              .replace(/^(?:\d+|[ivxlcdm]+)[\.\)\s\-:]+\s*/i, '')
              .replace(/^\([0-9a-zivxlcdm]+\)[\.\s\-:]*\s*/i, '')
              .trim();
            return (
              <button
                key={`mob-${sec.id}`}
                type="button"
                onClick={() => scrollTo(sec.id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold whitespace-nowrap shrink-0 transition-all ${
                  isActive ? 'bg-[#b8860b] text-white shadow-xs' : 'bg-indigo-50 text-indigo-800 border border-indigo-100 hover:bg-indigo-100'
                }`}
              >
                {cleanTitle}
              </button>
            );
          })}
        </div>
      </div>

      <aside className="hidden lg:flex flex-col gap-0.5 bg-white/85 backdrop-blur-md shadow-[0_0_15px_rgba(0,0,0,0.08)] border border-[#e9ecef] p-2 rounded-2xl w-full sticky top-4 shrink-0 z-30 max-h-[calc(100vh-2rem)] overflow-y-auto custom-scrollbar">
      <div className="text-[10px] font-black text-neutral-400 mb-1 px-2 uppercase tracking-widest text-center">Sections</div>
      {NAV_SECTIONS.map((sec: any) => {
        const isActive = activeId === sec.id;
        const isSpecial = sec.special;
        const rawTitle = sec.title || '';
        const cleanTitle = rawTitle
          .replace(/^(?:section|sec|part)\s+[0-9a-zivxlcdm]+[\.\s\-:]*\s*/i, '')
          .replace(/^(?:\d+|[ivxlcdm]+)[\.\)\s\-:]+\s*/i, '')
          .replace(/^\([0-9a-zivxlcdm]+\)[\.\s\-:]*\s*/i, '')
          .trim();
        return (
          <button
            key={sec.id}
            type="button"
            onClick={() => scrollTo(sec.id)}
            className={`text-center py-1.5 px-2.5 rounded-lg transition-all flex flex-col items-center justify-center ${
              isSpecial
                ? isActive ? 'bg-red-500 text-black font-extrabold shadow-md border border-red-600 my-1' : 'bg-red-500 text-black font-bold hover:bg-red-600 hover:text-black border border-red-600 my-1'
                : !sec.indent
                  ? 'my-0.5 font-extrabold bg-indigo-50 text-indigo-800 border border-indigo-100 shadow-sm'
                  : 'text-slate-600 hover:bg-[#b8860b]/10 hover:text-[#b8860b]'
            } ${
              !isSpecial && isActive
                ? '!bg-[#b8860b] !text-white !border-[#b8860b] shadow-md'
                : ''
            }`}
          >
            <span className={`leading-snug whitespace-normal break-words w-full text-center ${sec.indent ? 'text-[10.5px] font-bold' : 'text-[11px]'}`}>
              {cleanTitle}
            </span>
            {sec.sub && (
              <span className={`text-[9px] font-semibold tracking-wider mt-0.5 text-center ${isActive && !isSpecial ? 'text-amber-100' : 'text-slate-400'}`}>
                {sec.sub}
              </span>
            )}
          </button>
        );
      })}
      </aside>
    </>
  );
};

// ─── Main Component ────────────────────────────────────────────────
interface BucketImageItem {
  id: string;
  url: string;
  fileName: string;
  size: number;
  createdAt: string;
  employee: { name: string; employeeId: string };
}

interface GeneralReportBuilderProps {
  projectId: string;
  projectCode: string;
  initialFields: any;
  status: string;
  userRole?: string;
  bucketImages?: BucketImageItem[];
  prefill?: {
    ownerName?: string;
    ownerAddress?: string;
    propertyAddress?: string;
    propertyType?: string;
    purpose?: string;
    contactName?: string;
    contactPhone?: string;
    contactEmail?: string;
  };
  onWizardComplete?: () => void;
  onNavigateToBuilder?: (target: 'ibbi' | 'income_tax' | 'bank', updatedFields: any) => void;
  onResetWizard?: () => void;
}

export default function GeneralReportBuilder({ projectId, projectCode, initialFields, status, userRole = 'REPORT_EMPLOYEE', bucketImages = [], prefill, onWizardComplete, onNavigateToBuilder, onResetWizard }: GeneralReportBuilderProps) {
  const mappedServiceId = prefill?.propertyType
    ? SERVICES_LIST.find(s => s.title.toLowerCase() === prefill.propertyType?.toLowerCase())?.id
    : undefined;

  const initialServiceType = initialFields?.serviceType;
  const isValidServiceType = initialServiceType && SERVICES_LIST.some(s => s.id === initialServiceType);

  const finalServiceType = isValidServiceType
    ? initialServiceType
    : (mappedServiceId || DEFAULT_FIELDS.serviceType);

  const finalSubjectType = initialFields?.subjectType || prefill?.purpose || DEFAULT_FIELDS.subjectType;
  const finalValuationLayout = initialFields?.valuationLayout ||
    (/apartment|flat/i.test(finalSubjectType || '') ? 'apartment' : 'land_building');

  const firstFieldAgentVisit = useMemo(() => {
    return getEarliestFieldVisit(bucketImages, prefill);
  }, [bucketImages, prefill]);

  const merged = {
    ...DEFAULT_FIELDS,
    ...(typeof initialFields === 'object' && initialFields !== null ? initialFields : {}),
    refNo: initialFields?.refNo || projectCode || DEFAULT_FIELDS.refNo,
    to: initialFields?.to || DEFAULT_FIELDS.to,
    boundaryDocType: initialFields?.boundaryDocType !== undefined ? initialFields.boundaryDocType : DEFAULT_FIELDS.boundaryDocType,
    city: initialFields?.city || DEFAULT_FIELDS.city,
    pincode: initialFields?.pincode || DEFAULT_FIELDS.pincode,
    serviceType: finalServiceType,
    subjectType: finalSubjectType,
    dateOfInspection: initialFields?.dateOfInspection ? formatReportDate(initialFields.dateOfInspection) : (firstFieldAgentVisit.dateStr || DEFAULT_FIELDS.dateOfInspection),
    dateOfValuation: initialFields?.dateOfValuation ? formatReportDate(initialFields.dateOfValuation) : (firstFieldAgentVisit.dateStr || DEFAULT_FIELDS.dateOfValuation),
    ownerName: initialFields?.ownerName || prefill?.contactName || DEFAULT_FIELDS.ownerName,
    ownerAddress: initialFields?.ownerAddress || prefill?.propertyAddress || DEFAULT_FIELDS.ownerAddress,
    propertyImages: Array.isArray(initialFields?.propertyImages) ? initialFields.propertyImages : (typeof initialFields?.propertyImages === 'string' && initialFields.propertyImages ? [initialFields.propertyImages] : DEFAULT_FIELDS.propertyImages),
    propertyImageNames: Array.isArray(initialFields?.propertyImageNames) ? initialFields.propertyImageNames : DEFAULT_FIELDS.propertyImageNames,
    documentImages: Array.isArray(initialFields?.documentImages) ? initialFields.documentImages : (typeof initialFields?.documentImages === 'string' && initialFields.documentImages ? [initialFields.documentImages] : DEFAULT_FIELDS.documentImages),
    documentImageNames: Array.isArray(initialFields?.documentImageNames) ? initialFields.documentImageNames : DEFAULT_FIELDS.documentImageNames,
    locationMapImage: initialFields?.locationMapImage || DEFAULT_FIELDS.locationMapImage,
    locationMapImages: Array.isArray(initialFields?.locationMapImages) ? initialFields.locationMapImages : (Array.isArray(initialFields?.locationMapImage) ? initialFields.locationMapImage : (typeof initialFields?.locationMapImage === 'string' && initialFields.locationMapImage ? [initialFields.locationMapImage] : DEFAULT_FIELDS.locationMapImages)),
    mouzaMapImage: initialFields?.mouzaMapImage || DEFAULT_FIELDS.mouzaMapImage,
    mouzaMapImages: Array.isArray(initialFields?.mouzaMapImages) ? initialFields.mouzaMapImages : (Array.isArray(initialFields?.mouzaMapImage) ? initialFields.mouzaMapImage : (typeof initialFields?.mouzaMapImage === 'string' && initialFields.mouzaMapImage ? [initialFields.mouzaMapImage] : DEFAULT_FIELDS.mouzaMapImages)),
    sketchMapImages: Array.isArray(initialFields?.sketchMapImages) 
      ? initialFields.sketchMapImages 
      : (typeof initialFields?.sketchMapImage === 'string' && initialFields.sketchMapImage ? [initialFields.sketchMapImage] : DEFAULT_FIELDS.sketchMapImages),
    cadastralMapImage: initialFields?.cadastralMapImage || DEFAULT_FIELDS.cadastralMapImage,
    cadastralMapImages: Array.isArray(initialFields?.cadastralMapImages) ? initialFields.cadastralMapImages : (Array.isArray(initialFields?.cadastralMapImage) ? initialFields.cadastralMapImage : (typeof initialFields?.cadastralMapImage === 'string' && initialFields.cadastralMapImage ? [initialFields.cadastralMapImage] : DEFAULT_FIELDS.cadastralMapImages)),
    bdaMapImages: Array.isArray(initialFields?.bdaMapImages) ? initialFields.bdaMapImages : (typeof initialFields?.bdaMapImage === 'string' && initialFields.bdaMapImage ? [initialFields.bdaMapImage] : DEFAULT_FIELDS.bdaMapImages),
    civicAmenities: Array.isArray(initialFields?.civicAmenities) ? initialFields.civicAmenities : DEFAULT_FIELDS.civicAmenities,
    ageOfPropertyActual: typeof initialFields?.ageOfPropertyActual === 'string' ? initialFields.ageOfPropertyActual : DEFAULT_FIELDS.ageOfPropertyActual,
    representativeName: initialFields?.representativeName || firstFieldAgentVisit.engineerName || DEFAULT_FIELDS.representativeName || '',
    representativeFatherName: initialFields?.representativeFatherName || DEFAULT_FIELDS.representativeFatherName || '',
    valuationLayout: finalValuationLayout,
    aptRecommendedRateAndBasis: initialFields?.aptRecommendedRateAndBasis !== undefined ? initialFields.aptRecommendedRateAndBasis : 'NA',
  };
  if (!Array.isArray(merged.floors) || merged.floors.length === 0) {
    merged.floors = DEFAULT_FIELDS.floors;
  }

  const [fields, setFields] = useState<ReportFields>(() => decodeHtmlEntitiesDeep(merged));
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Loading...');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [uploading, setUploading] = useState<boolean | string>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Bucket Picker State (Property Photographs only)
  const [bucketPickerOpen, setBucketPickerOpen] = useState(false);
  const [bucketSelected, setBucketSelected] = useState<Set<string>>(new Set());
  const [bucketPickerAgent, setBucketPickerAgent] = useState<string | null>(null);

  const [localBucketImages, setLocalBucketImages] = useState<any[]>(bucketImages);

  const handleDeleteBucketImage = async (img: any) => {
    if (!confirm('Delete this photo from the bucket?')) return;
    try {
      await supabaseBrowser.storage
        .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
        .remove([img.storagePath]);

      const res = await deleteBucketImage(img.id);
      if (res.error) {
        alert(res.error);
      } else {
        setLocalBucketImages(prev => prev.filter(i => i.id !== img.id));
        setBucketSelected(prev => {
          const next = new Set(prev);
          next.delete(img.id);
          return next;
        });
      }
    } catch (e) {
      console.error('Delete error:', e);
      alert('Failed to delete photo.');
    }
  };

  const openBucketPicker = async () => {
    setBucketSelected(new Set());
    setBucketPickerAgent(null);
    setBucketPickerOpen(true);
    // Auto-fetch latest DB records each time the picker opens
    try {
      const res = await getBucketImages(projectId);
      if (res.images) {
        setLocalBucketImages(res.images.map((img: any) => ({
          ...img,
          createdAt: img.createdAt instanceof Date ? img.createdAt.toISOString() : String(img.createdAt)
        })));
      }
    } catch (e) {
      console.error('Bucket fetch error:', e);
    }
  };

  const handleBucketConfirm = () => {
    const selectedImages = localBucketImages.filter(img => bucketSelected.has(img.id));
    if (selectedImages.length === 0) { setBucketPickerOpen(false); return; }

    const newUrls = [...(fields.propertyImages || []), ...selectedImages.map(img => img.url)];
    handleChange('propertyImages', newUrls);

    setBucketPickerOpen(false);
    setBucketSelected(new Set());
    setMessage({ type: 'success', text: `${selectedImages.length} photo${selectedImages.length > 1 ? 's' : ''} added from bucket!` });
    setTimeout(() => setMessage(null), 3000);
  };

  const toggleBucketImage = (id: string) => {
    setBucketSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  };
  
  // Rework Modal State
  const [showReworkModal, setShowReworkModal] = useState(false);
  const [reworkComment, setReworkComment] = useState('');

  // Additional Amenities Checkbox States
  const PREDEFINED_AMENITIES = [
    "Garden",
    "Swimming Pool",
    "Gymnasium",
    "Club House",
    "Children's Play Area",
    "Community Hall",
    "Power Backup"
  ];

  const [isOtherChecked, setIsOtherChecked] = useState(false);
  const [otherText, setOtherText] = useState('');

  useEffect(() => {
    const val = initialFields?.additionalAmenities || merged.additionalAmenities || '';
    if (typeof val === 'string' && val && val !== 'Not Applicable' && val !== 'N/A') {
      const selected = val.split(', ').map(s => s.trim()).filter(Boolean);
      const hasOther = selected.some(item => !PREDEFINED_AMENITIES.includes(item));
      setIsOtherChecked(hasOther);
      const others = selected.filter(item => !PREDEFINED_AMENITIES.includes(item));
      setOtherText(others.join(', '));
    } else {
      setIsOtherChecked(false);
      setOtherText('');
    }
  }, [projectId]);

  const isReadOnly = status === 'COMPLETED' || (status === 'MANAGER_REVIEW' && userRole === 'REPORT_EMPLOYEE');
  const bypassUnloadRef = useRef(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const isInitialMount = useRef(true);
  const debouncedSaveTimer = useRef<NodeJS.Timeout | null>(null);

  useEffect(() => {
    if (isInitialMount.current) {
      isInitialMount.current = false;
      return;
    }
    if (isReadOnly) return;

    setAutoSaveStatus('saving');

    if (debouncedSaveTimer.current) {
      clearTimeout(debouncedSaveTimer.current);
    }

    debouncedSaveTimer.current = setTimeout(async () => {
      try {
        const res = await saveReportDraft(projectId, fields);
        if (res?.error) {
          setAutoSaveStatus('error');
        } else {
          setAutoSaveStatus('saved');
        }
      } catch (err) {
        console.error('Auto-save error:', err);
        setAutoSaveStatus('error');
      }
    }, 800);

    return () => {
      if (debouncedSaveTimer.current) {
        clearTimeout(debouncedSaveTimer.current);
      }
    };
  }, [fields, projectId, isReadOnly]);

  useEffect(() => {
    const handleBeforeUnload = () => {
      if (bypassUnloadRef.current || isReadOnly) return;
      try {
        navigator.sendBeacon('/api/save-draft', JSON.stringify({ projectId, fields }));
      } catch {}
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [projectId, fields, isReadOnly]);

  const reportRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const getSelectedAmenities = () => {
    const valStr = fields.additionalAmenities || '';
    if (typeof valStr !== 'string' || !valStr || valStr === 'Not Applicable' || valStr === 'N/A') return [];
    return valStr.split(', ').map(s => s.trim()).filter(Boolean);
  };

  const handleAmenityCheckboxChange = (amenity: string, checked: boolean) => {
    const selected = getSelectedAmenities();
    let next = selected.filter(item => item !== 'Not Applicable');
    if (checked) {
      if (!next.includes(amenity)) next.push(amenity);
    } else {
      next = next.filter(item => item !== amenity);
    }
    // Append otherText if other is checked and has text
    if (isOtherChecked && otherText.trim()) {
      // Remove previous other values first to avoid duplication
      next = next.filter(item => PREDEFINED_AMENITIES.includes(item));
      next.push(otherText.trim());
    }
    handleChange('additionalAmenities', next.length > 0 ? next.join(', ') : 'Not Applicable');
  };

  const handleOtherCheckboxChange = (checked: boolean) => {
    setIsOtherChecked(checked);
    if (!checked) {
      setOtherText('');
      const selected = getSelectedAmenities();
      const next = selected.filter(item => PREDEFINED_AMENITIES.includes(item));
      handleChange('additionalAmenities', next.length > 0 ? next.join(', ') : 'Not Applicable');
    }
  };

  const handleOtherTextChange = (text: string) => {
    setOtherText(text);
    const selected = getSelectedAmenities();
    const next = selected.filter(item => PREDEFINED_AMENITIES.includes(item));
    if (text.trim()) {
      next.push(text.trim());
    }
    handleChange('additionalAmenities', next.length > 0 ? next.join(', ') : 'Not Applicable');
  };

  const handleResetWizard = async () => {
    if (confirm("Are you sure you want to change report parameters? This will permanently clear all your typed data and reset the report.")) {
      if (onResetWizard) {
        onResetWizard();
      }
    }
  };
  const isManagerOrOwner = userRole === 'MANAGER' || userRole === 'OWNER';

  const handleChange = useCallback((field: keyof ReportFields, value: any) => {
    setFields(prev => ({ ...prev, [field]: value }));
  }, []);

  const getFullAddress = useCallback(() => {
    const parts = [
      fields.ownerAddress,
      fields.state,
      fields.pincode ? `PIN: ${fields.pincode}` : ''
    ].filter(Boolean);
    return parts.join(', ');
  }, [fields.ownerAddress, fields.state, fields.pincode]);

  const getLegalFullAddress = useCallback(() => {
    const parts = [
      fields.legalAddress,
      fields.legalState,
      fields.legalPincode ? `PIN: ${fields.legalPincode}` : ''
    ].filter(Boolean);
    return parts.join(', ');
  }, [fields.legalAddress, fields.legalState, fields.legalPincode]);

  // ── Floor helpers ──
  const addFloor = () => {
    handleChange('floors', [...fields.floors, {
      id: String(Date.now()), name: getFloorName(fields.floors.length), area: '', rate: '',
      yearBuilt: '', lifeYears: '60', ageYears: '', depreciationPct: '',
    }]);
  };
  const removeFloor = (id: string) => {
    if (fields.floors.length <= 1) return;
    handleChange('floors', fields.floors.filter(f => f.id !== id));
  };
  const updateFloor = (id: string, key: keyof FloorRow, value: string) => {
    handleChange('floors', fields.floors.map(f => f.id === id ? { ...f, [key]: value } : f));
  };

  // ── Annexure helpers (Strictly ordered: 1. Technical, 2. Legal, 3+. Custom) ──
  const addAnnexure = () => {
    const newAnnexure = {
      id: String(Date.now()),
      label: 'A',
      title: '',
      excelFileUrl: '',
      excelFileName: '',
    };
    const updated = [...fields.annexures, newAnnexure];
    handleChange('annexures', reorderAndLabelAnnexures(
      updated,
      fields.annexureRef,
      fields.legalAnnexureRef,
      fields.annexureEnabled,
      fields.legalAnnexureEnabled
    ));
  };

  const removeAnnexure = (id: string) => {
    const isTech = fields.annexureRef === id;
    const isLegal = fields.legalAnnexureRef === id;
    const remaining = fields.annexures.filter(a => a.id !== id);
    const nextTechEnabled = isTech ? false : fields.annexureEnabled;
    const nextTechRef = isTech ? '' : fields.annexureRef;
    const nextLegalEnabled = isLegal ? false : fields.legalAnnexureEnabled;
    const nextLegalRef = isLegal ? '' : fields.legalAnnexureRef;

    setFields(prev => ({
      ...prev,
      annexureEnabled: nextTechEnabled,
      annexureRef: nextTechRef,
      annexureRefShowAlso: isTech ? false : prev.annexureRefShowAlso,
      legalAnnexureEnabled: nextLegalEnabled,
      legalAnnexureRef: nextLegalRef,
      legalAnnexureRefShowAlso: isLegal ? false : prev.legalAnnexureRefShowAlso,
      annexures: reorderAndLabelAnnexures(
        remaining,
        nextTechRef,
        nextLegalRef,
        nextTechEnabled,
        nextLegalEnabled
      ),
    }));
  };

  const updateAnnexureTitle = (id: string, title: string) => {
    handleChange('annexures', fields.annexures.map(a => a.id === id ? { ...a, title } : a));
  };
  const handleAnnexureUpload = async (annexureId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setUploadError('File exceeds 10MB limit.'); return; }

    setUploading(true);
    setUploadError(null);

    // Parse Excel/CSV — cell-by-cell to preserve merge info and column widths
    let parsedData: AnnexureItem['parsedData'] | undefined;
    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      const ws = workbook.Sheets[workbook.SheetNames[0]];
      const ref = ws['!ref'];
      if (ref) {
        const range = XLSX.utils.decode_range(ref);
        // Read every cell into a 2-D array
        let rawAllRows: string[][] = [];
        for (let r = range.s.r; r <= range.e.r; r++) {
          const row: string[] = [];
          for (let c = range.s.c; c <= range.e.c; c++) {
            const addr = XLSX.utils.encode_cell({ r, c });
            const cell = ws[addr];
            row.push(cell ? String(XLSX.utils.format_cell(cell)) : '');
          }
          rawAllRows.push(row);
        }
        const rawMerges = ((ws['!merges'] || []) as any[]).map((m: any) => ({
          sr: m.s.r - range.s.r, sc: m.s.c - range.s.c,
          er: m.e.r - range.s.r, ec: m.e.c - range.s.c,
        }));
        const wsCols: any[] = ws['!cols'] || [];
        const numCols = range.e.c - range.s.c + 1;
        const rawW: number[] = [];
        for (let c = 0; c < numCols; c++) {
          const col = wsCols[range.s.c + c];
          rawW.push(col?.wpx || (col?.wch ? col.wch * 7 : 0) || 64);
        }

        // Trim leading/trailing blank columns and rows
        let minCol = 0;
        while (minCol < numCols) {
          if (!rawAllRows.every(row => !row[minCol] || row[minCol].trim() === '')) break;
          minCol++;
        }
        let maxCol = numCols - 1;
        while (maxCol >= minCol) {
          if (!rawAllRows.every(row => !row[maxCol] || row[maxCol].trim() === '')) break;
          maxCol--;
        }
        let minRow = 0;
        while (minRow < rawAllRows.length) {
          if (!rawAllRows[minRow].every(cell => !cell || cell.trim() === '')) break;
          minRow++;
        }
        let maxRow = rawAllRows.length - 1;
        while (maxRow >= minRow) {
          if (!rawAllRows[maxRow].every(cell => !cell || cell.trim() === '')) break;
          maxRow--;
        }

        if (minCol <= maxCol && minRow <= maxRow) {
          const allRows = rawAllRows.slice(minRow, maxRow + 1).map(row => row.slice(minCol, maxCol + 1));
          const trimmedRawW = rawW.slice(minCol, maxCol + 1);
          const totalW = trimmedRawW.reduce((s, w) => s + w, 0) || (maxCol - minCol + 1) * 64;
          const colWidths = trimmedRawW.map(w => w / totalW);

          const newNumRows = maxRow - minRow + 1;
          const newNumCols = maxCol - minCol + 1;
          const merges: { sr: number; sc: number; er: number; ec: number }[] = [];

          for (const m of rawMerges) {
            const sr = m.sr - minRow;
            const er = m.er - minRow;
            const sc = m.sc - minCol;
            const ec = m.ec - minCol;
            if (er < 0 || sr >= newNumRows || ec < 0 || sc >= newNumCols) continue;
            merges.push({
              sr: Math.max(0, sr),
              sc: Math.max(0, sc),
              er: Math.min(newNumRows - 1, er),
              ec: Math.min(newNumCols - 1, ec),
            });
          }

          // Auto-detect horizontal row merges for single-entry rows (e.g. section titles)
          for (let r = 0; r < allRows.length; r++) {
            const row = allRows[r];
            const nonEmpties = row.map((cell, c) => ({ cell: cell.trim(), c })).filter(item => item.cell !== '');
            if (nonEmpties.length === 1 && newNumCols > 1) {
              const firstCol = nonEmpties[0].c;
              const existing = merges.find(m => m.sr === r && m.sc === firstCol);
              if (!existing) {
                merges.push({ sr: r, sc: firstCol, er: r, ec: newNumCols - 1 });
              }
            }
          }

          parsedData = {
            headers: allRows[0]?.map(h => String(h)) || [],
            rows: allRows.slice(1).map(row => row.map(c => String(c))),
            allRows,
            merges,
            colWidths,
          };
        }
      }
    } catch (parseErr) {
      console.warn('Could not parse Excel/CSV file:', parseErr);
    }

    const ext = file.name.split('.').pop();
    const fileName = `annexure-${annexureId}-${Date.now()}.${ext}`;
    const filePath = `annexures/${projectId}/${fileName}`;

    const { error } = await supabaseBrowser.storage
      .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
      .upload(filePath, file);

    if (error) {
      setUploadError(`Upload failed: ${error.message}`);
    } else {
      const { data } = supabaseBrowser.storage
        .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
        .getPublicUrl(filePath);
      handleChange('annexures', fields.annexures.map(a =>
        a.id === annexureId ? { ...a, excelFileUrl: data.publicUrl, excelFileName: file.name, parsedData } : a
      ));
    }
    setUploading(false);
  };
  const removeAnnexureFile = (annexureId: string) => {
    handleChange('annexures', fields.annexures.map(a =>
      a.id === annexureId ? { ...a, excelFileUrl: '', excelFileName: '', parsedData: undefined } : a
    ));
  };

  // ── AI Assist handlers ──
  const handleAiAcceptSuggestion = useCallback((fieldKey: string, value: string) => {
    handleChange(fieldKey as keyof ReportFields, value);
  }, [handleChange]);

  const handleAiAcceptFloorSuggestion = useCallback((floorId: string, fieldName: string, value: string) => {
    handleChange('floors', fields.floors.map(f => f.id === floorId ? { ...f, [fieldName]: value } : f));
  }, [handleChange, fields.floors]);

  const handleAiAcceptAll = useCallback((suggestions: Record<string, Suggestion>) => {
    setFields(prev => {
      const updated = { ...prev };
      const floorUpdates: Record<string, Record<string, string>> = {};

      for (const [key, suggestion] of Object.entries(suggestions)) {
        const floorMatch = key.match(/^floor_(.+)_(rate|lifeYears|depreciationPct|ageYears)$/);
        if (floorMatch) {
          const [, floorId, fieldName] = floorMatch;
          if (!floorUpdates[floorId]) floorUpdates[floorId] = {};
          floorUpdates[floorId][fieldName] = suggestion.value;
        } else {
          (updated as any)[key] = suggestion.value;
        }
      }

      if (Object.keys(floorUpdates).length > 0 && Array.isArray(updated.floors)) {
        updated.floors = updated.floors.map(f => {
          if (floorUpdates[f.id]) {
            return { ...f, ...floorUpdates[f.id] };
          }
          return f;
        });
      }

      return updated;
    });
  }, []);

  // ── Computed values ──
  const totalPlinthArea = fields.floors.reduce((sum, f) => sum + parseNum(f.area), 0);
  const landValue = calculateTotalLandValue(fields.landArea, fields.landAreaUnit, fields.landRatePerUnit);

  const floorValuations = fields.floors.map(f => {
    const area = parseNum(f.area);
    const rate = parseNum(f.rate);
    const estimated = area * rate;
    const life = parseNum(f.lifeYears);
    const age = parseNum(f.ageYears);
    const depPct = f.depreciationPct ? parseNum(f.depreciationPct) : computeDepreciation(life, age);
    const depAmount = estimated * depPct / 100;
    const netValue = estimated - depAmount;
    return { ...f, area, rate, estimated, depPct, depAmount, netValue };
  });

  const totalBuildingValue = floorValuations.reduce((sum, f) => sum + f.netValue, 0);

  // UI derived states
  const isApartmentFlat = fields.valuationLayout === 'apartment';

  const totalPropertyValue = isApartmentFlat ? totalBuildingValue : landValue + totalBuildingValue;
  const realizableValue = totalPropertyValue * (parseNum(fields.realizablePct || '90') / 100);
  const distressValue = totalPropertyValue * (parseNum(fields.distressPct || '80') / 100);

  const guidelineLandVal = (parseNum(fields.guidelineLandArea) * parseNum(fields.guidelineLandRate)) || 0;
  const guidelineBldgVal = (parseNum(fields.guidelineBuildingBua) * parseNum(fields.guidelineBuildingRate)) || 0;
  const guidelineUdsVal = (parseNum(fields.guidelineUdsArea) * parseNum(fields.guidelineUdsRate)) || 0;
  const guidelineFlatVal = (parseNum(fields.guidelineFlatBua) * parseNum(fields.guidelineFlatRate)) || 0;
  const computedGuidelineTotal = isApartmentFlat
    ? (guidelineUdsVal + guidelineFlatVal)
    : (guidelineLandVal + guidelineBldgVal);
  // ── Document handlers ──
  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading('documentImages');
    setUploadError(null);
    try {
      const newUrls = [...(fields.documentImages || [])];
      const newNames = [...(fields.documentImageNames || [])];
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        if (file.size > 10 * 1024 * 1024) {
          setUploadError(`${file.name}: exceeds 10MB.`);
          continue;
        }
        const ext = file.name.split('.').pop();
        const fileName = `doc-${projectId}-${Math.random().toString(36).substring(2)}.${ext}`;
        const filePath = `temp-photos/${projectId}/${fileName}`;
        const { error } = await supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).upload(filePath, file);
        if (error) {
          setUploadError(`Failed: ${error.message}`);
          continue;
        }
        const { data } = supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).getPublicUrl(filePath);
        newUrls.push(data.publicUrl);
        const nameWithoutExt = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
        newNames.push(nameWithoutExt || 'Document');
      }
      setFields(prev => ({
        ...prev,
        documentImages: newUrls,
        documentImageNames: newNames,
      }));
    } catch (err: any) {
      setUploadError(`Failed: ${err?.message || String(err)}`);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDocumentRemove = (index: number) => {
    setFields(prev => ({
      ...prev,
      documentImages: (prev.documentImages || []).filter((_, i) => i !== index),
      documentImageNames: (prev.documentImageNames || []).filter((_, i) => i !== index),
    }));
  };

  const handleDocumentNameChange = (index: number, name: string) => {
    setFields(prev => {
      const updated = [...(prev.documentImageNames || [])];
      while (updated.length <= index) {
        updated.push('');
      }
      updated[index] = name;
      return { ...prev, documentImageNames: updated };
    });
  };

  const handleDocumentReorder = (newImages: string[], newNames: string[]) => {
    setFields(prev => ({
      ...prev,
      documentImages: newImages,
      documentImageNames: newNames,
    }));
  };

  // ── Unified Map Upload Handlers ──
  const handleMapUploadHelper = async (
    e: React.ChangeEvent<HTMLInputElement>,
    fieldKey: 'locationMapImages' | 'mouzaMapImages' | 'sketchMapImages' | 'cadastralMapImages' | 'bdaMapImages',
    uploadTag: string
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading(uploadTag);
    setUploadError(null);
    try {
      const currentImages = normalizeMapImages(fields[fieldKey]);
      const newUrls = [...currentImages];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 10 * 1024 * 1024) {
          setUploadError(`${file.name}: exceeds 10MB.`);
          continue;
        }
        const ext = file.name.split('.').pop();
        const fileName = `map-${uploadTag}-${projectId}-${Date.now()}-${Math.random().toString(36).substring(2)}.${ext}`;
        const filePath = `temp-photos/${projectId}/${fileName}`;
        const { error } = await supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).upload(filePath, file);
        if (error) {
          setUploadError(`Failed: ${error.message}`);
          continue;
        }
        const { data } = supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).getPublicUrl(filePath);
        newUrls.push(data.publicUrl);
      }
      setFields(prev => ({
        ...prev,
        [fieldKey]: newUrls,
        ...(fieldKey === 'locationMapImages' ? { locationMapImage: newUrls[0] || '' } : {}),
        ...(fieldKey === 'mouzaMapImages' ? { mouzaMapImage: newUrls } : {}),
        ...(fieldKey === 'cadastralMapImages' ? { cadastralMapImage: newUrls } : {}),
      }));
    } catch (err: any) {
      setUploadError(`Failed: ${err?.message || String(err)}`);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleLocationMapUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleMapUploadHelper(e, 'locationMapImages', 'location');
  };
  const handleLocationMapRemove = (index?: number) => {
    const current = normalizeMapImages(fields.locationMapImages || fields.locationMapImage);
    const updated = typeof index === 'number' ? current.filter((_, i) => i !== index) : [];
    setFields(prev => ({
      ...prev,
      locationMapImages: updated,
      locationMapImage: updated[0] || '',
    }));
  };
  const handleLocationMapReorder = (newImages: string[]) => {
    setFields(prev => ({
      ...prev,
      locationMapImages: newImages,
      locationMapImage: newImages[0] || '',
    }));
  };

  const handleMouzaMapUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleMapUploadHelper(e, 'mouzaMapImages', 'mouza');
  };
  const handleMouzaMapRemove = (index?: number) => {
    const current = normalizeMapImages(fields.mouzaMapImages || fields.mouzaMapImage);
    const updated = typeof index === 'number' ? current.filter((_, i) => i !== index) : [];
    setFields(prev => ({
      ...prev,
      mouzaMapImages: updated,
      mouzaMapImage: updated,
    }));
  };
  const handleMouzaMapReorder = (newImages: string[]) => {
    setFields(prev => ({
      ...prev,
      mouzaMapImages: newImages,
      mouzaMapImage: newImages,
    }));
  };

  const handleSketchMapUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleMapUploadHelper(e, 'sketchMapImages', 'sketch');
  };
  const handleSketchMapRemove = (index: number) => {
    const current = normalizeMapImages(fields.sketchMapImages);
    const updated = current.filter((_, i) => i !== index);
    setFields(prev => ({
      ...prev,
      sketchMapImages: updated,
    }));
  };
  const handleSketchMapReorder = (newImages: string[]) => {
    setFields(prev => ({
      ...prev,
      sketchMapImages: newImages,
    }));
  };

  const handleCadastralMapUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleMapUploadHelper(e, 'cadastralMapImages', 'cadastral');
  };
  const handleCadastralMapRemove = (index?: number) => {
    const current = normalizeMapImages(fields.cadastralMapImages || fields.cadastralMapImage);
    const updated = typeof index === 'number' ? current.filter((_, i) => i !== index) : [];
    setFields(prev => ({
      ...prev,
      cadastralMapImages: updated,
      cadastralMapImage: updated,
    }));
  };
  const handleCadastralMapReorder = (newImages: string[]) => {
    setFields(prev => ({
      ...prev,
      cadastralMapImages: newImages,
      cadastralMapImage: newImages,
    }));
  };

  const handleBdaMapUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    handleMapUploadHelper(e, 'bdaMapImages', 'bda');
  };
  const handleBdaMapRemove = (index?: number) => {
    const current = normalizeMapImages(fields.bdaMapImages);
    const updated = typeof index === 'number' ? current.filter((_, i) => i !== index) : [];
    setFields(prev => ({
      ...prev,
      bdaMapImages: updated,
    }));
  };
  const handleBdaMapReorder = (newImages: string[]) => {
    setFields(prev => ({
      ...prev,
      bdaMapImages: newImages,
    }));
  };

  // ── File upload (photos) ──
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldName: 'propertyImages') => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading(true);
    setUploadError(null);

    try {
      const newUrls = [...(fields[fieldName] || [])];
      for (let i = 0; i < fileList.length; i++) {
        const file = fileList[i];
        if (file.size > 10 * 1024 * 1024) { setUploadError(`${file.name}: exceeds 10MB.`); continue; }
        const ext = file.name.split('.').pop();
        const fileName = `${projectId}-${Math.random().toString(36).substring(2)}.${ext}`;
        const filePath = `temp-photos/${projectId}/${fileName}`;
        const { error } = await supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).upload(filePath, file);
        if (error) { setUploadError(`Failed: ${error.message}`); continue; }
        const { data } = supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).getPublicUrl(filePath);
        newUrls.push(data.publicUrl);
      }
      handleChange(fieldName, newUrls);
    } catch (err: any) {
      setUploadError(`Failed: ${err?.message || String(err)}`);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const removeImage = (index: number) => {
    handleChange('propertyImages', fields.propertyImages.filter((_, i) => i !== index));
    if (fields.propertyImageNames) {
      handleChange('propertyImageNames', fields.propertyImageNames.filter((_, i) => i !== index));
    }
  };

  // ── Save / Submit / Finalize ──
  const handleSaveDraft = async () => {
    setLoading(true); setMessage(null);
    const result = await saveReportDraft(projectId, fields);
    setMessage(result.error ? { type: 'error', text: result.error } : { type: 'success', text: 'Draft saved successfully!' });
    setLoading(false);
  };

  const handleSubmit = async () => {
    if (!Array.isArray(fields.propertyImages) || fields.propertyImages.length < 2) {
      setMessage({ type: 'error', text: 'Please upload at least 2 property photographs before submitting.' });
      return;
    }
    if (!confirm('Submit this report for manager verification? You cannot edit it until the manager returns it.')) return;
    setLoading(true); setMessage(null);
    await saveReportDraft(projectId, fields);
    const result = await submitReportForVerification(projectId);
    if (result.error) setMessage({ type: 'error', text: result.error });
    else {
      setMessage({ type: 'success', text: 'Report submitted for verification!' });
      router.refresh();
    }
    setLoading(false);
  };

  const handleGeneratePDF = async () => {
    try {
      // ── Fetch images safely (handling missing ones correctly) ──
      const fetchBytes = async (url: string | undefined): Promise<Uint8Array | null> => {
        if (!url) return null;
        try {
          const resp = await fetch(url);
          const buf = await resp.arrayBuffer();
          return new Uint8Array(buf);
        } catch { return null; }
      };

      const propertyImgs = Array.isArray(fields.propertyImages) ? fields.propertyImages.filter(img => typeof img === 'string' && img.length > 0) : [];
      const documentImgs = Array.isArray(fields.documentImages) ? fields.documentImages.filter(img => typeof img === 'string' && img.length > 0) : [];

      const locationImgs = normalizeMapImages(fields.locationMapImages || fields.locationMapImage);
      const mouzaImgs = normalizeMapImages(fields.mouzaMapImages || fields.mouzaMapImage);
      const sketchImgs = normalizeMapImages(fields.sketchMapImages);
      const cadastralImgs = normalizeMapImages(fields.cadastralMapImages || fields.cadastralMapImage);
      const bdaImgs = normalizeMapImages(fields.bdaMapImages);

      const [
        propImageResults,
        docImageResults,
        locationMapResults,
        mouzaMapResults,
        sketchMapResults,
        cadastralMapResults,
        bdaMapResults,
      ] = await Promise.all([
        Promise.all(propertyImgs.map(u => fetchBytes(u))),
        Promise.all(documentImgs.map(u => fetchBytes(u))),
        Promise.all(locationImgs.map(u => fetchBytes(u))),
        Promise.all(mouzaImgs.map(u => fetchBytes(u))),
        Promise.all(sketchImgs.map(u => fetchBytes(u))),
        Promise.all(cadastralImgs.map(u => fetchBytes(u))),
        Promise.all(bdaImgs.map(u => fetchBytes(u))),
      ]);

      const propImageBytes: Uint8Array[] = propImageResults.filter(Boolean) as Uint8Array[];

      // ── Initialize the renderer (automatically defaults letterhead) ──
      const r = new PDFGeneralRenderer();
      await r.init();

      // Date formatter: YYYY-MM-DD → DD/MM/YYYY
      const fmtDate = (d: string) => {
        if (!d || !d.trim()) return '________';
        const t = d.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const [y,m,dd] = t.split('-'); return `${dd}/${m}/${y}`; }
        return t;
      };

      // ── Title block ──
      let titleText = 'VALUATION REPORT';

      r.drawTextBlock('To', { bold: true });
      r.drawTextBlock(fields.to || '________', { bold: true });
      r.drawRichTextBlock([{ text: 'Date of valuation report: ' }, { text: fmtDate(fields.dateOfValuation), bold: true }]);
      r.drawRichTextBlock([{ text: 'Ref: ' }, { text: fields.refNo || '________', bold: true }]);
      r.advanceCursor(6);
      r.drawCenteredTitle(titleText);
      r.advanceCursor(8);

      // ── General Details ──
      r.drawSectionHeader('GENERAL DETAILS');
      const effectivePropertyType = fields.propertyType === 'Other'
        ? (fields.propertyTypeOther?.trim() || 'Other')
        : fields.propertyType;
      r.drawOptionRow('Type of property', ['Residential', 'Commercial', 'Residential cum Commercial', 'Industrial', 'Institutional', 'Vacant Plot', 'Other'], effectivePropertyType);
      r.drawSimpleRow('Name of the Customer(s)', `"${fields.ownerName || 'N/A'}"`);
      // Property Address & Landmark — show annexure reference if enabled
      if (fields.annexureEnabled && fields.annexures.length > 0 && !fields.annexureRefShowAlso) {
        // Annexure only — single row pointing to the annexure
        const linkedAnn = fields.annexureRef
          ? fields.annexures.find(a => a.id === fields.annexureRef)
          : (fields.annexures.find(a => a.parsedData) || fields.annexures[0]);
        const annexureTitle = linkedAnn ? (linkedAnn.title || `Annexure ${linkedAnn.label}`) : 'Annexure';
        r.drawSimpleRow('Property Address', `Refer to annexure ${annexureTitle}`);
      } else {
        // No annexure, or annexure + also-show-address: single plain address row
        r.drawSimpleRow('Property Address', getFullAddress());
        r.drawSimpleRow('Landmark', fields.landmark || '');
      }
      const loanAppLabel = fields.loanApplicationType ? `${fields.loanApplicationType} Application number` : 'Application number';
      r.drawSimpleRow(loanAppLabel, fields.loanApplicationNo);
      r.drawSimpleRow('Name of Document holder', fields.documentHolderName || fields.ownerName);

      if (fields.legalAnnexureEnabled && fields.annexures.length > 0 && !fields.legalAnnexureRefShowAlso) {
        // Annexure only — single row pointing to the annexure
        const linkedAnn = fields.legalAnnexureRef
          ? fields.annexures.find(a => a.id === fields.legalAnnexureRef)
          : (fields.annexures.find(a => a.parsedData) || fields.annexures[0]);
        const annexureTitle = linkedAnn ? (linkedAnn.title || `Annexure ${linkedAnn.label}`) : 'Annexure';
        r.drawSimpleRow('Legal address of property ( Hissa No / Survey no / khasra No : - )', `Refer to annexure ${annexureTitle}`);
      } else {
        r.drawSimpleRow('Legal address of property ( Hissa No / Survey no / khasra No : - )', getLegalFullAddress() || '');
      }

      r.drawSimpleRow('Date of Inspection', fmtDate(fields.dateOfInspection));
      r.drawSimpleRow('Date of Valuation Report', fmtDate(fields.dateOfValuation));
      if (fields.clientType === 'organisation') {
        const fullBankText = fields.organisationSubTemplate ? `${fields.bankName || fields.organisationTemplate} (${fields.organisationSubTemplate})` : (fields.bankName || fields.organisationTemplate);
        r.drawSimpleRow('Name of Bank / Institution', fullBankText || 'N/A');
        r.drawSimpleRow('Branch Name', fields.branchName || 'N/A');
      }
      r.advanceCursor(8);

      // ── Surrounding Locality Details ──
      r.drawSectionHeader('SURROUNDING LOCALITY DETAILS');
      r.drawSimpleRow('Ward No / Municipal Land No', fields.wardNo);
      r.drawOptionRow('Vicinity', ['Slum', 'Residential', 'Commercial', 'Mixed', 'Industrial'], fields.vicinity);
      r.drawOptionRow('Locality Type', ['Elite/Posh/High Class', 'Upper Middle Class', 'Middle Class', 'Lower Middle Class'], fields.classOfLocality);
      const roadRange = fields.approachRoadWidthActual
        ? deriveApproachRoadWidthRange(fields.approachRoadWidthActual)
        : (fields.approachRoadWidth || '');
      const roadActualDisplay = fields.approachRoadWidthActual
        ? (fields.approachRoadWidthActual.toLowerCase().includes('ft') || fields.approachRoadWidthActual.toLowerCase().includes('feet') || fields.approachRoadWidthActual.toLowerCase().includes('m')
            ? fields.approachRoadWidthActual
            : `${fields.approachRoadWidthActual} Feet`)
        : (fields.approachRoadWidth || '');
      r.drawAgeOptionRow('Approach Road Width', ['>=60 Feet Road', '60-40 Feet Road', '40-20 Feet Road', '<20 Feet Road'], roadRange, roadActualDisplay);
      r.drawOptionRow('Plot Demarcated at Site', ['Yes', 'No'], fields.plotDemarcated);

      const formatCivicItem = (num: number, name?: string, dist?: string) => {
        const n = (name || '').trim();
        const d = (dist || '').trim();
        if (!n && !d) return `${num}. `;
        if (n && d) return `${num}. ${n} — ${d} km`;
        if (n) return `${num}. ${n}`;
        return `${num}. ${d} km`;
      };

      r.drawProximityRow('Proximity to Civic Amenities',
        ['Nearest Railway Station', 'Nearest Bus Stop', 'Nearest Hospital'],
        [
          formatCivicItem(1, fields.railwayStationName, fields.distanceRailwayStation),
          formatCivicItem(2, fields.busStopName, fields.distanceBusStop),
          formatCivicItem(3, fields.hospitalName, fields.distanceHospital),
        ]
      );
      r.drawOptionRow('Property Identification', ['Easy to Identify', 'Identification by documents', 'Additional documents required', 'Difficult to identify'], fields.propertyIdentification);
      r.drawOptionRow('Proximity to Facilities', ['<1 Km', '1-3 Kms', '3-5 Kms', '>5 Kms'], fields.proximityToFacilities);

      const formatLandmarkItem = (num: number, val?: string) => {
        const v = (val || '').trim();
        return v ? `${num}. ${v}` : `${num}. `;
      };

      r.drawProximityRow('Landmark Details',
        ['Nearest Railway Station', 'Nearest Bus Stop', 'Nearest Hospital', 'Nearest Landmark'],
        [
          formatLandmarkItem(1, fields.landmarkRailway),
          formatLandmarkItem(2, fields.landmarkBusStop),
          formatLandmarkItem(3, fields.landmarkHospital),
          formatLandmarkItem(4, fields.landmarkNearest || fields.landmark),
        ]
      );
      r.advanceCursor(8);

      // ── Property Details ──
      r.drawSectionHeader('PROPERTY DETAILS');
      r.drawInlineSlashOptionRow(
        'Type of Usage of entire property- ',
        ['Institutional', 'Residential', 'Commercial', 'Commercial cum Residential', 'Industrial', 'Vacant Plot'],
        fields.usageType,
        fields.usageTypeOther,
        '/ '
      );
      r.drawSimpleRow('Additional Amenities', fields.additionalAmenities || 'N/A');
      r.drawOptionRow('Legal Status of Property', ['Freehold', 'Lease hold >30 yrs.', 'Lease hold 15-30 yrs.', 'Lease hold <15 yrs.'], fields.legalStatus);
      r.advanceCursor(8);

      // ── Subject Property Details ──
      r.drawSectionHeader('SUBJECT PROPERTY DETAILS');
      r.drawInlineSlashOptionRow(
        'Type of Premises-',
        ['Residential flat', 'Gala', 'Shop', 'Bungalow', 'Row House', 'Office', 'Chawl', 'Open Plot', 'Showroom', 'Duplex Flat', 'Pent House', 'Factory', 'Hotel', 'Lodge'],
        fields.premisesType,
        fields.premisesTypeOther,
        '/ '
      );
      r.drawSimpleRow('Occupied by / Vacant', fields.occupiedBy);
      r.drawSimpleRow('Is Property Rented', fields.isPropertyRented);
      r.drawSimpleRow('If Rented, List of Occupants', fields.rentedOccupants);
      r.drawOptionRow('Property Taxation / Maintenance', ['Low', 'Average', 'High', 'Very High'], fields.propertyTaxation);
      const rawDoc = fields.boundaryDocType !== undefined ? fields.boundaryDocType : 'Sketch Map';
      const cleanDoc = (rawDoc || '').trim().replace(/^as per\s+/i, '');
      const boundaryDocLabel = cleanDoc ? `Boundary (As per ${cleanDoc})` : 'Boundary';
      r.drawSimpleRow(boundaryDocLabel, `N: ${fields.boundaryNorth || '-'}  |  E: ${fields.boundaryEast || '-'}  |  S: ${fields.boundarySouth || '-'}  |  W: ${fields.boundaryWest || '-'}`);
      r.drawSimpleRow('Boundary (At Site)', `N: ${fields.buildingBoundaryNorth || '-'}  |  E: ${fields.buildingBoundaryEast || '-'}  |  S: ${fields.buildingBoundarySouth || '-'}  |  W: ${fields.buildingBoundaryWest || '-'}`);
      r.advanceCursor(8);

      // ── Structural Details ──
      r.drawSectionHeader('STRUCTURAL DETAILS');
      r.drawOptionRow('Type of Structure', ['RCC', 'Load Bearing', 'Steel Structure', 'Composite Structure', 'Industrial Shed', 'A/C Sheet', 'G/I Sheet', 'Asbestos Roofing', 'NA'], fields.structureType);
      r.drawSimpleRow('No. of Floors', fields.numberOfFloors);
      r.drawSimpleRow('No. of Wings', fields.numberOfWings);
      r.drawSimpleRow('No. of Units on Each Floor', fields.unitsPerFloor);
      r.drawSimpleRow('Internal Composition', fields.internalComposition);
      r.drawSimpleRow('No. of Lifts', fields.numberOfLifts);
      const ageRange = fields.ageOfPropertyActual
        ? deriveAgeOfPropertyRange(fields.ageOfPropertyActual)
        : (fields.ageOfProperty || '');
      const ageActualDisplay = fields.ageOfPropertyActual
        ? (fields.ageOfPropertyActual.toLowerCase().includes('yr') || fields.ageOfPropertyActual.toLowerCase().includes('year')
            ? fields.ageOfPropertyActual
            : `${fields.ageOfPropertyActual} Years`)
        : (fields.ageOfProperty || '');
      r.drawAgeOptionRow('Age of Property', ['1-10 years', '11-25 years', '26-50 years', '>50 years'], ageRange, ageActualDisplay);
      r.drawSimpleRow('Estimated Future Life', formatYearsValue(fields.estimatedFutureLife, ''));
      r.drawSimpleRow('Exteriors', fields.exteriors);
      r.drawOptionRow('Quality of Construction', ['Very Good', 'Good', 'Average', 'Poor'], fields.qualityOfConstruction);
      r.drawSimpleRow('Common Areas Remarks', fields.commonAreasRemarks);
      r.drawSimpleRow('Other Observations', fields.otherObservations);
      r.drawSimpleRow('Flooring & Finishing', fields.flooringType);
      r.drawSimpleRow('Roofing & Terracing', fields.roofType);
      r.drawSimpleRow('Quality of Fixtures', fields.qualityOfFixtures);
      r.advanceCursor(8);

      // ── Plan Approvals ──
      r.drawSectionHeader('PLAN APPROVALS');
      r.drawOptionRow('Construction as per Approved Plans', ['Yes', 'No'], fields.constructionApproved);
      r.drawSimpleRow('Details of Approved Plan', fields.approvalDetails);
      r.drawSimpleRow('Construction Permission No. & Date', fields.constructionPermission || 'Not mentioned');
      r.drawSimpleRow('Violations / Risk of Demolition', fields.violationsObserved);
      r.drawSimpleRow('Conforms to Local Byelaws', fields.conformsToByelaws);
      r.drawSimpleRow('Other Documents Verified', fields.documentsVerified);
      r.advanceCursor(8);

      // ── 1. Flat & Apartment Valuation Table (Always rendered first in PDF) ──
      r.drawCenteredTitle('VALUATION - APARTMENT/FLAT');
      r.advanceCursor(4);
      const aptUnit = fields.floorAreaUnit || fields.landAreaUnit || 'Sqft';
      const aptHeaders = ['Floor', 'Basis of Valuation', `Area (${aptUnit})`, `Rate (Rs./${aptUnit})`, 'Estimated (Rs.)', 'Life (Yr)', 'Age (Yr)', 'Dep%', 'Net Value (Rs.)'];

      if (isApartmentFlat) {
        // Active mode: render actual floor valuations
        r.drawFloorTable(
          aptHeaders,
          floorValuations.map(f => ({
            name: f.name,
            basis: f.basisOfValuation || 'Built-up Area',
            area: formatIndianCurrency(f.area),
            rate: `Rs.${formatIndianCurrency(f.rate)}`,
            estimated: `Rs.${formatIndianCurrency(f.estimated)}`,
            life: String(f.lifeYears),
            age: String(f.ageYears),
            dep: `${f.depPct}%`,
            netValue: `Rs.${formatIndianCurrency(f.netValue)}`,
          })),
          'Total Apartment/Flat Value',
          `Rs.${formatIndianCurrency(totalBuildingValue)}`,
        );
      } else {
        // Toggled off: auto-fill with NA
        r.drawFloorTable(
          aptHeaders,
          [{
            name: 'Ground',
            basis: 'NA',
            area: 'NA',
            rate: 'NA',
            estimated: 'NA',
            life: 'NA',
            age: 'NA',
            dep: 'NA',
            netValue: 'NA',
          }],
          'Total Apartment/Flat Value',
          'NA',
        );
      }
      r.drawSimpleRow('Recommended Rate and basis for recommendation', isApartmentFlat ? (fields.aptRecommendedRateAndBasis || 'NA') : 'NA');
      r.advanceCursor(8);

      // ── 2. Land Valuation (Rendered second in PDF) ──
      r.drawCenteredTitle('VALUATION - LAND');
      r.advanceCursor(4);
      if (!isApartmentFlat) {
        // Active mode: render actual land values
        r.drawSimpleRow('Land Area', `${fields.landArea || '0'} ${fields.landAreaUnit}`);
        r.drawSimpleRow('Current Govt. Approved Rates for Land', (fields.govtLandRate || fields.guidelineValue) ? formatRatePerUnitValue(fields.govtLandRate || fields.guidelineValue, fields.landAreaUnit, 'N/A') : `Rs.N/A/- Per ${fields.landAreaUnit}`);
        r.drawSimpleRow('Recommended Rate & Basis', `${fields.landRatePerUnit ? formatRatePerUnitValue(fields.landRatePerUnit, fields.landAreaUnit, 'N/A') : `Rs.N/A/- Per ${fields.landAreaUnit}`} ${fields.recommendedRateBasis ? '(' + fields.recommendedRateBasis + ')' : ''}`);
        r.drawSimpleRow('Land Value', `${fields.landArea || '0'} ${fields.landAreaUnit} \u00D7 ${formatRupeesValue(fields.landRatePerUnit || '0', 'Rs.0/-')} = Rs.${formatIndianCurrency(landValue)}/-`);
        r.drawSimpleRow('Actual BUA of Premises', `${formatIndianCurrency(totalPlinthArea)} ${fields.floorAreaUnit || 'Sqft'}`);
        if (fields.buaAsPerApprovals) r.drawSimpleRow('BUA as per Approvals', fields.buaAsPerApprovals);
      } else {
        // Toggled off: auto-fill with NA
        r.drawSimpleRow('Land Area', 'NA');
        r.drawSimpleRow('Current Govt. Approved Rates for Land', 'NA');
        r.drawSimpleRow('Recommended Rate & Basis', 'NA');
        r.drawSimpleRow('Land Value', 'NA');
        r.drawSimpleRow('Actual BUA of Premises', 'NA');
        r.drawSimpleRow('BUA as per Approvals', 'NA');
      }
      r.advanceCursor(8);

      // ── 3. Building Valuation Table ──
      r.drawCenteredTitle('VALUATION - BUILDING');
      r.advanceCursor(4);
      const bldgUnit = fields.floorAreaUnit || fields.landAreaUnit || 'Sqft';
      const bldgHeaders = ['Floor', `Area (${bldgUnit})`, `Rate (Rs./${bldgUnit})`, 'Estimated (Rs.)', 'Life (Yr)', 'Age (Yr)', 'Dep%', 'Net Value (Rs.)'];

      if (!isApartmentFlat) {
        // Active mode: render actual floor valuations
        r.drawFloorTable(
          bldgHeaders,
          floorValuations.map(f => ({
            name: f.name,
            area: formatIndianCurrency(f.area),
            rate: `Rs.${formatIndianCurrency(f.rate)}`,
            estimated: `Rs.${formatIndianCurrency(f.estimated)}`,
            life: String(f.lifeYears),
            age: String(f.ageYears),
            dep: `${f.depPct}%`,
            netValue: `Rs.${formatIndianCurrency(f.netValue)}`,
          })),
          'Total Building Value',
          `Rs.${formatIndianCurrency(totalBuildingValue)}`,
        );
      } else {
        // Toggled off: auto-fill with NA
        r.drawFloorTable(
          bldgHeaders,
          [{
            name: 'Ground',
            area: 'NA',
            rate: 'NA',
            estimated: 'NA',
            life: 'NA',
            age: 'NA',
            dep: 'NA',
            netValue: 'NA',
          }],
          'Total Building Value',
          'NA',
        );
      }
      r.advanceCursor(8);

      // ── Abstract of Valuation ──
      r.drawSectionHeader('ABSTRACT OF VALUATION');
      r.drawSimpleRow(
        isApartmentFlat ? 'Market Value (Apartment/Flat)' : 'Market Value (Land + Building)',
        `Rs.${formatIndianCurrency(totalPropertyValue)}/- (${rupeesInWords(totalPropertyValue)})`
      );
      r.drawSimpleRow(`Realizable Value (${fields.realizablePct || '90'}%)`, `Rs.${formatIndianCurrency(realizableValue)}/-`);
      r.drawSimpleRow(`Forced Sale / Distress Value (${fields.distressPct || '80'}%)`, `Rs.${formatIndianCurrency(distressValue)}/- (${rupeesInWords(distressValue)})`);
      r.drawOptionRow('Marketability', ['Excellent', 'Very Good', 'Good', 'Difficult'], fields.marketability);
      r.drawOptionRow('Valuation Result', ['Positive', 'Negative'], fields.valuationResult);
      r.drawSimpleRow('Replacement Cost / Insurance Value', fields.replacementCost ? `Rs.${formatIndianCurrency(fields.replacementCost)}/-` : 'N/A');
      r.drawSimpleRow('Deviations in Property', fields.deviations);
      if (computedGuidelineTotal > 0) {
        if (!isApartmentFlat) {
          if (guidelineLandVal > 0) {
            r.drawSimpleRow('Guideline Value (Land)', `${fields.guidelineLandArea || '0'} ${fields.landAreaUnit || 'Sqft'} \u00D7 Rs.${fields.guidelineLandRate || '0'}/- = Rs.${formatIndianCurrency(guidelineLandVal)}/-`);
          }
          if (guidelineBldgVal > 0) {
            r.drawSimpleRow('Guideline Value (Building)', `${fields.guidelineBuildingBua || '0'} ${fields.floorAreaUnit || 'Sqft'} \u00D7 Rs.${fields.guidelineBuildingRate || '0'}/- = Rs.${formatIndianCurrency(guidelineBldgVal)}/-`);
          }
        } else {
          if (guidelineUdsVal > 0) {
            r.drawSimpleRow('Guideline Value (Undivided Land Share)', `${fields.guidelineUdsArea || '0'} ${fields.landAreaUnit || 'Sqft'} \u00D7 Rs.${fields.guidelineUdsRate || '0'}/- = Rs.${formatIndianCurrency(guidelineUdsVal)}/-`);
          }
          if (guidelineFlatVal > 0) {
            r.drawSimpleRow('Guideline Value (Flat/Building)', `${fields.guidelineFlatBua || '0'} ${fields.floorAreaUnit || 'Sqft'} \u00D7 Rs.${fields.guidelineFlatRate || '0'}/- = Rs.${formatIndianCurrency(guidelineFlatVal)}/-`);
          }
        }
        r.drawSimpleRow('Total Govt. / Guideline Value', `Rs.${formatIndianCurrency(computedGuidelineTotal)}/- (${rupeesInWords(computedGuidelineTotal)})`);
      } else if (fields.guidelineValue) {
        r.drawSimpleRow('Govt./Guideline Value', `Rs.${formatIndianCurrency(fields.guidelineValue)}/-`);
      }
      r.advanceCursor(8);

      // ── Demarcation & Possession ──
      r.drawSectionHeader('DEMARCATION & POSSESSION');
      r.drawSimpleRow('Demarcation', fields.demarcation);
      r.drawSimpleRow('Possession', fields.possession);
      r.advanceCursor(8);

      // ── Remarks ──
      const remarksText = (fields.remarks || '').trim();
      r.checkPageBreak(50);
      r.drawTextBlock('Remarks if any:-', { bold: true });
      r.advanceCursor(4);
      if (remarksText) {
        for (const line of remarksText.split('\n')) {
          const trimmed = line.trim();
          if (!trimmed) {
            r.advanceCursor(4);
            continue;
          }
          r.checkPageBreak(25);
          r.drawTextBlock(trimmed, { bold: false, align: 'justify' });
          r.advanceCursor(3);
        }
      } else {
        r.drawTextBlock('Nil', { bold: false });
      }
      r.advanceCursor(8);

      // ── Declaration ──
      const effectiveRepName = fields.representativeName || firstFieldAgentVisit.engineerName || '';
      r.drawTextBlock('Declaration:', { bold: true, fontSize: 14 });
      r.advanceCursor(2);
      r.drawTextBlock('I hereby declare that:');
      r.advanceCursor(2);
      r.drawTextBlock(`\u2022 I have deputed my representative ${effectiveRepName ? 'Mr. ' + effectiveRepName : '______'} to inspect the property on ${fmtDate(fields.dateOfInspection)}.`);
      r.drawTextBlock('\u2022 I have no direct or indirect interest in the property valued.');
      r.drawTextBlock('\u2022 The information furnished is true and correct to the best of my knowledge and belief.');
      r.advanceCursor(10);

      // ── Valuation Certificate ──
      r.checkPageBreak(200);
      r.drawCenteredTitle('VALUATION CERTIFICATE', undefined, true);
      r.advanceCursor(6);
      r.drawCertificateBox([
        {
          segments: [
            { text: 'This is to certify that the undersigned has personally inspected the property belonging to ' },
            { text: fields.ownerName, bold: true },
            { text: ' situated at ' },
            { text: fields.annexureEnabled && fields.annexures.length > 0 ? `address as provided in Annexure ${(fields.annexures.find(a => a.parsedData) || fields.annexures[0]).label}` : getFullAddress(), bold: true },
            { text: ' on ' },
            { text: fmtDate(fields.dateOfInspection), bold: true },
            { text: ' and after careful examination and consideration of all relevant factors, the Fair Market Value of the said property is assessed as under:' },
          ],
        },
        { segments: [{ text: `Fair Market Value: Rs. ${formatIndianCurrency(totalPropertyValue)} (${rupeesInWords(totalPropertyValue)})`, bold: true }] },
        { segments: [{ text: `Realizable Value (${fields.realizablePct || '90'}%): Rs. ${formatIndianCurrency(realizableValue)} (${rupeesInWords(realizableValue)})`, bold: true }] },
        { segments: [{ text: `Distress Sale Value (${fields.distressPct || '80'}%): Rs. ${formatIndianCurrency(distressValue)} (${rupeesInWords(distressValue)})`, bold: true }] },
      ]);

      // ── Signature ──
      r.drawSignatureBlock([
        { text: '_______________________________' },
        { text: 'Er. Satyajit Mohanty', bold: true, fontSize: 14 },
        { text: 'B.E.(Civil), M.Tech (Structural)', italic: true },
        { text: 'Registered Valuer \u2014 IBBI/RV/02/2019/10594', italic: true },
        { text: 'S MOHANTY ASSOCIATES, Bhubaneswar', italic: true },
      ]);

      // ── Documents Gallery ──
      const validDocBytes = docImageResults
        .map((bytes, idx) => ({
          bytes,
          name: fields.documentImageNames?.[idx] || `Document ${idx + 1}`,
        }))
        .filter((item): item is { bytes: Uint8Array; name: string } => Boolean(item.bytes && item.bytes.length > 0));

      if (validDocBytes.length > 0) {
        await r.drawDocumentsGallery(validDocBytes, 'DOCUMENTS', 240, false);
      }

      // ── Maps Gallery ──
      const validLocation = locationMapResults.filter((b): b is Uint8Array => Boolean(b && b.length > 0));
      if (validLocation.length > 0) {
        await r.drawMapGallery(validLocation, 'GOOGLE SATELLITE MAP', 240, false);
      }

      const validMouza = mouzaMapResults.filter((b): b is Uint8Array => Boolean(b && b.length > 0));
      if (validMouza.length > 0) {
        await r.drawMapGallery(validMouza, 'MOUZA MAP', 240, false);
      }

      const validSketch = sketchMapResults.filter((b): b is Uint8Array => Boolean(b && b.length > 0));
      if (validSketch.length > 0) {
        await r.drawMapGallery(validSketch, 'SKETCH MAP', 240, false);
      }

      const validCadastral = cadastralMapResults.filter((b): b is Uint8Array => Boolean(b && b.length > 0));
      if (validCadastral.length > 0) {
        await r.drawMapGallery(validCadastral, 'CADASTRAL MAP', 240, false);
      }

      const validBda = bdaMapResults.filter((b): b is Uint8Array => Boolean(b && b.length > 0));
      if (validBda.length > 0) {
        await r.drawMapGallery(validBda, 'BDA MAP', 240, false);
      }

      // ── Property Photographs (Starts on fresh page) ──
      if (propImageBytes.length > 0) {
        r.newPage();
        r.drawCenteredTitle('PROPERTY PHOTOGRAPHS');
        r.advanceCursor(8);

        for (let i = 0; i < propImageBytes.length; i += 2) {
          const caption1 = fields.propertyImageNames?.[i] !== undefined
            ? fields.propertyImageNames[i]
            : 'Site Picture';
          const img2 = i + 1 < propImageBytes.length ? propImageBytes[i + 1] : null;
          const caption2 = (i + 1 < propImageBytes.length)
            ? (fields.propertyImageNames?.[i + 1] !== undefined ? fields.propertyImageNames[i + 1] : 'Site Picture')
            : '';

          await r.drawImagePair(propImageBytes[i], caption1, img2, caption2);
          r.advanceCursor(4);
        }
      }
      // ── Annexure Sections ──
      if (fields.annexures && fields.annexures.length > 0) {
        for (const annexure of fields.annexures) {
          if (annexure.parsedData && annexure.parsedData.headers.length > 0) {
            r.newPage();
            r.drawCenteredTitle(annexure.title ? `ANNEXURE ${annexure.label} - ${annexure.title.toUpperCase()}` : `ANNEXURE ${annexure.label}`);
            r.advanceCursor(8);
            // Use merged-cell renderer when full data available, fall back to flat table
            if (annexure.parsedData.allRows && annexure.parsedData.merges && annexure.parsedData.colWidths) {
              r.drawMergedTable(
                annexure.parsedData.allRows,
                annexure.parsedData.merges,
                annexure.parsedData.colWidths,
              );
            } else {
              r.drawDataTable(annexure.parsedData.headers, annexure.parsedData.rows);
            }
          }
        }
      }

      // ── Generate PDF blob ──
      return await r.toBlob();
    } catch (err) {
      console.error('PDF generation failed:', err);
      throw err;
    }
  };

  const handlePreviewPDF = async () => {
    // Open a blank tab synchronously in the click handler to bypass browser pop-up blockers
    const previewWindow = window.open('', '_blank');
    if (previewWindow) {
      previewWindow.document.write(`
        <html>
          <head><title>Generating PDF Preview...</title></head>
          <body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; display: flex; align-items: center; justify-content: center; height: 100vh; margin: 0; background: #f8f9fa; color: #495057;">
            <div style="text-align: center;">
              <div style="border: 4px solid #dee2e6; border-top: 4px solid #b8860b; border-radius: 50%; width: 40px; height: 40px; animation: spin 1s linear infinite; margin: 0 auto 16px;"></div>
              <p style="font-size: 16px; font-weight: 600; margin: 0;">Generating PDF Preview...</p>
              <p style="font-size: 12px; color: #6c757d; margin: 8px 0 0;">Please wait while the document compiles.</p>
            </div>
            <style>
              @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
            </style>
          </body>
        </html>
      `);
      previewWindow.document.close();
    }

    try {
      const blob = await handleGeneratePDF();
      if (blob && previewWindow) {
        const url = URL.createObjectURL(blob);
        previewWindow.location.href = url;
      } else if (previewWindow) {
        previewWindow.close();
        setMessage({ type: 'error', text: 'Failed to generate PDF preview.' });
      }
    } catch (err: any) {
      if (previewWindow) previewWindow.close();
      setMessage({ type: 'error', text: 'PDF Error: ' + (err?.message || String(err)) });
    }
  };

  const handleDownloadPDF = async () => {
    setMessage({ type: 'success', text: 'Generating PDF for download...' });
    try {
      const blob = await handleGeneratePDF();
      if (blob) {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `${fields.ownerName ? fields.ownerName.replace(/\s+/g, '_') : 'Valuation'}_Report_${sanitizeFilenameCode(fields.refNo || projectCode || projectId)}.pdf`;
        document.body.appendChild(a); a.click(); document.body.removeChild(a); URL.revokeObjectURL(url);
      }
      setMessage(null);
    } catch (err: any) {
      setMessage({ type: 'error', text: 'PDF Error: ' + (err?.message || String(err)) });
    }
  };

  const handleFinalize = async () => {
    if (!Array.isArray(fields.propertyImages) || fields.propertyImages.length < 2) {
      setMessage({ type: 'error', text: 'Please upload at least 2 property photographs before finalizing.' });
      return;
    }
    if (!confirm('Finalize this report and share it with the client? This will generate the official PDF and delete temporary draft images.')) return;
    setLoading(true);
    setMessage({ type: 'success', text: 'Generating final PDF...' });
    try {
      await saveReportDraft(projectId, fields);
      const pdfBlob = await handleGeneratePDF();
      if (pdfBlob) {
        const pdfFileName = `${projectId}-report-${Date.now()}.pdf`;
        const pdfPath = `reports/pdfs/${pdfFileName}`;
        const { error: uploadErr } = await supabaseBrowser.storage
          .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
          .upload(pdfPath, pdfBlob, { contentType: 'application/pdf' });
        if (!uploadErr) {
          const { data: urlData } = supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).getPublicUrl(pdfPath);
          const finalFields = { ...fields };
          await saveReportDraft(projectId, finalFields);
          const { finalizeReport } = await import('@/app/actions/project');
          const res = await finalizeReport(projectId, urlData.publicUrl);
          if (res.error) setMessage({ type: 'error', text: res.error });
          else { setFields(finalFields); setMessage({ type: 'success', text: 'Project Finalized Successfully! PDF is now available to the client.' }); }
        } else {
          setMessage({ type: 'error', text: 'Failed to upload PDF.' });
        }
      }
    } catch (err: any) {
      setMessage({ type: 'error', text: 'PDF Error: ' + (err?.message || String(err)) });
    } finally {
      setLoading(false);
    }
  };

  const handleReworkClick = () => {
    setShowReworkModal(true);
  };

  const submitRework = async () => {
    if (!reworkComment.trim()) {
      setMessage({ type: 'error', text: 'Please provide a comment for rework.' });
      return;
    }
    setLoading(true);
    const { sendReportForRework } = await import('@/app/actions/project');
    const res = await sendReportForRework(projectId, reworkComment);
    if (res.error) setMessage({ type: 'error', text: res.error });
    else {
      setMessage({ type: 'success', text: 'Report sent for rework.' });
      setShowReworkModal(false);
      router.refresh();
    }
    setLoading(false);
  };

  const handleCancelSubmission = async () => {
    if (!confirm('Cancel this submission and return to drafting?')) return;
    setLoading(true);
    const { cancelReportSubmission } = await import('@/app/actions/project');
    const res = await cancelReportSubmission(projectId);
    if (res.error) setMessage({ type: 'error', text: res.error });
    else {
      setMessage({ type: 'success', text: 'Submission cancelled. You can now edit the report.' });
      router.refresh();
    }
    setLoading(false);
  };

  // ── PDF Content Blocks (dynamically paginated) ──
  function generatePDFBlocks(): string[] {
    const ff = "'Times New Roman', serif";
    const ts = `width:100%;border-collapse:collapse;font-family:${ff};`;
    const cellBorder = '1px solid #000';
    const cellPad = '4px 6px 4px 6px';
    const lblBg = 'rgba(219, 230, 240, 0.5)';
    const optLblBg = 'rgba(219, 230, 240, 0.5)';

    // ── Row helpers ──
    // Simple inline row: full-width "Label: - Value"
    const simpleRow = (label: string, val: string) => {
      return `<tr><td colspan="3" style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${label}: - <b>${val || 'N/A'}</b></td></tr>`;
    };

    // Inline slash option row: full-width bordered box with slash-separated options, only selected bolded
    const inlineSlashOptionRow = (
      prefix: string,
      options: string[],
      selectedVal: string,
      otherVal?: string,
      separator: string = '/ '
    ) => {
      const selLower = (selectedVal || '').trim().toLowerCase();
      const isOther = selLower === 'other' || (!options.some(o => o.toLowerCase() === selLower) && Boolean(selectedVal && selectedVal !== 'N/A'));
      const customVal = isOther ? (otherVal?.trim() || (selLower !== 'other' ? selectedVal.trim() : '')) : '';

      const partsHtml = options.map((opt, i) => {
        const isSelected = !isOther && opt.toLowerCase() === selLower;
        const boldTag = isSelected ? `<b>${opt}</b>` : opt;
        return (i > 0 ? separator : '') + boldTag;
      }).join('');

      const otherHtml = customVal ? `${separator}<b>${customVal}</b>` : '';

      return `<tr><td colspan="3" style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;line-height:1.25em;word-break:break-word;word-wrap:break-word;overflow:visible;">${prefix}${partsHtml}${otherHtml}</td></tr>`;
    };

    // Option row: 3 columns — Label | Options list (matching option is bolded) | Selected value
    const optionRow = (label: string, rawOpts: string[], val: string) => {
      const selectedList = val ? val.split(',').map(s => s.trim().toLowerCase()).filter(Boolean) : [];
      let opts = [...rawOpts];
      const otherIdx = opts.findIndex(o => o.toLowerCase() === 'other');
      if (otherIdx !== -1) {
        const isPredefined = opts.some(o => o.toLowerCase() !== 'other' && (o.toLowerCase() === val.toLowerCase() || selectedList.includes(o.toLowerCase())));
        if (!isPredefined && val && val.toLowerCase() !== 'other') {
          opts[otherIdx] = val;
        } else {
          opts.splice(otherIdx, 1);
        }
      } else {
        const isPredefined = opts.some(o => o.toLowerCase() === val.toLowerCase() || selectedList.includes(o.toLowerCase()));
        if (!isPredefined && val && val.toLowerCase() !== 'other' && val !== 'N/A') {
          opts.push(val);
        }
      }

      const selectedItems = val ? val.split(',').map(s => s.trim()).filter(Boolean) : [];
      let col3HTML = val || 'N/A';
      if (selectedItems.length > 1) {
        const sortedSelected = [...selectedItems].sort((a, b) => {
          const idxA = opts.findIndex(o => o.toLowerCase() === a.toLowerCase());
          const idxB = opts.findIndex(o => o.toLowerCase() === b.toLowerCase());
          if (idxA !== -1 && idxB !== -1) return idxA - idxB;
          return 0;
        });
        col3HTML = sortedSelected.map((it, idx) => idx < sortedSelected.length - 1 ? `${it},` : it).join('<br/>');
      }

      const n = opts.length;
      const innerDivs = opts.map((o, i) => {
        const isSelected = Boolean(val && (o.toLowerCase() === val.toLowerCase() || selectedList.includes(o.toLowerCase())));
        const fontStyle = isSelected ? 'font-weight:bold;' : '';
        return `<div style="border-bottom:${i === n - 1 ? 'none' : '1px solid #000'};padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;background:${optLblBg};word-break:break-word;word-wrap:break-word;overflow:visible;${fontStyle}">${o}</div>`;
      }).join('');
      return `<tr>
        <td style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;font-weight:bold;background:${lblBg};line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;" width="28%">${label}</td>
        <td style="border:${cellBorder};padding:0;font-family:${ff};font-size:12pt;vertical-align:top;background:${optLblBg};" width="35%">${innerDivs}</td>
        <td style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;font-weight:bold;text-align:center;background:${optLblBg};line-height:1.2em;word-break:break-word;word-wrap:break-word;overflow:visible;" width="37%">${col3HTML}</td>
      </tr>`;
    };

    // Age option row: 3 columns — Label | Options list (selected range is bolded) | Actual age value
    const ageOptionRow = (label: string, opts: string[], selectedOpt: string, actualVal: string) => {
      const n = opts.length;
      const innerDivs = opts.map((o, i) => {
        const isSelected = Boolean(selectedOpt && o.toLowerCase() === selectedOpt.toLowerCase());
        const fontStyle = isSelected ? 'font-weight:bold;' : '';
        return `<div style="border-bottom:${i === n - 1 ? 'none' : '1px solid #000'};padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;background:${optLblBg};word-break:break-word;word-wrap:break-word;overflow:visible;${fontStyle}">${o}</div>`;
      }).join('');
      return `<tr>
        <td style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;font-weight:bold;background:${lblBg};line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;" width="28%">${label}</td>
        <td style="border:${cellBorder};padding:0;font-family:${ff};font-size:12pt;vertical-align:top;background:${optLblBg};" width="35%">${innerDivs}</td>
        <td style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;font-weight:bold;text-align:center;background:${optLblBg};line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;" width="37%">${actualVal || ''}</td>
      </tr>`;
    };

    // Section header row
    const sectionHeader = (title: string) => {
      const upperTitle = (title || '').toUpperCase();
      return `<tr><td colspan="3" style="border:${cellBorder};padding:4px 8px 4px 8px;font-family:${ff};font-size:14pt;font-weight:bold;text-transform:uppercase;background:${lblBg};vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${upperTitle}</td></tr>`;
    };

    // Wrap rows in a table
    const wrapTable = (rows: string) => `<table style="${ts};margin-bottom:10px;">${rows}</table>`;

    // ═══════════════════════════════════════════════════════════════════
    // Build content blocks — each block is an independently measurable chunk
    // ═══════════════════════════════════════════════════════════════════
    const allBlocks: string[] = [];

    let titleText = '• &nbsp;VALUATION REPORT';

    // ── BLOCK: "To" block + Title (always page 1 start) ──
    allBlocks.push(`<div style="font-family:${ff};font-size:12pt;margin-bottom:10px;line-height:0.5em;">
      <p style="margin:0;"><b>To</b></p>
      <p style="margin:0;"><b>${fields.to || '________'}</b></p>
      <p style="margin:0;">Date of valuation report: <b>${fields.dateOfValuation ? (() => { const t = fields.dateOfValuation.trim(); if (/^\\d{4}-\\d{2}-\\d{2}$/.test(t)) { const [y,m,d] = t.split('-'); return d+'/'+m+'/'+y; } return t; })() : '________'}</b></p>
      <p style="margin:0;">Ref: <b>${fields.refNo || '________'}</b></p>
    </div>
    <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin:6px 0 12px;">${titleText}</p>`);

    // ── BLOCK: General Details ──
    const loanAppLabel = fields.loanApplicationType ? `${fields.loanApplicationType} Application number` : 'Application number';
    const effectivePropertyType = fields.propertyType === 'Other'
      ? (fields.propertyTypeOther?.trim() || 'Other')
      : fields.propertyType;
    allBlocks.push(wrapTable(`
      ${sectionHeader('GENERAL DETAILS')}
      ${optionRow('Type of property', ['Residential', 'Commercial', 'Residential cum Commercial', 'Industrial', 'Institutional', 'Vacant Plot', 'Other'], effectivePropertyType)}
      ${simpleRow('Name of the Customer(s)', `"${fields.ownerName || 'N/A'}"`)}
      ${fields.annexureEnabled && fields.annexures.length > 0 && !fields.annexureRefShowAlso
        ? (() => {
            const linkedAnn = fields.annexureRef
              ? fields.annexures.find(a => a.id === fields.annexureRef)
              : (fields.annexures.find(a => a.parsedData) || fields.annexures[0]);
            const annexureTitle = linkedAnn ? (linkedAnn.title || `Annexure ${linkedAnn.label}`) : 'Annexure';
            return simpleRow('Property Address', `Refer to annexure ${annexureTitle}`);
          })()
        : `${simpleRow('Property Address', getFullAddress())}
           ${simpleRow('Landmark', fields.landmark || '')}`
      }
      ${simpleRow(loanAppLabel, fields.loanApplicationNo)}
      ${simpleRow('Name of Document holder', fields.documentHolderName || fields.ownerName)}
      ${simpleRow('Date of Inspection', fmtDate(fields.dateOfInspection))}
      ${simpleRow('Date of Valuation Report', fmtDate(fields.dateOfValuation))}
      ${fields.clientType === 'organisation'
        ? `${simpleRow('Name of Bank / Institution', fields.organisationSubTemplate ? `${fields.bankName || fields.organisationTemplate || 'N/A'} (${fields.organisationSubTemplate})` : (fields.bankName || fields.organisationTemplate || 'N/A'))}
           ${simpleRow('Branch Name', fields.branchName || 'N/A')}`
        : ''
      }
    `));

    const roadRange = fields.approachRoadWidthActual
      ? deriveApproachRoadWidthRange(fields.approachRoadWidthActual)
      : (fields.approachRoadWidth || '');
    const roadActualDisplay = fields.approachRoadWidthActual
      ? (fields.approachRoadWidthActual.toLowerCase().includes('ft') || fields.approachRoadWidthActual.toLowerCase().includes('feet') || fields.approachRoadWidthActual.toLowerCase().includes('m')
          ? fields.approachRoadWidthActual
          : `${fields.approachRoadWidthActual} Feet`)
      : (fields.approachRoadWidth || '');

    const formatCivicItem = (num: number, name?: string, dist?: string) => {
      const n = (name || '').trim();
      const d = (dist || '').trim();
      if (!n && !d) return `${num}. `;
      if (n && d) return `${num}. ${n} — ${d} km`;
      if (n) return `${num}. ${n}`;
      return `${num}. ${d} km`;
    };

    const formatLandmarkItem = (num: number, val?: string) => {
      const v = (val || '').trim();
      return v ? `${num}. ${v}` : `${num}. `;
    };

    // ── BLOCK: Surrounding Locality Details ──
    allBlocks.push(wrapTable(`
      ${sectionHeader('SURROUNDING LOCALITY DETAILS')}
      ${simpleRow('Ward No / Municipal Land No', fields.wardNo)}
      ${optionRow('Vicinity', ['Slum', 'Residential', 'Commercial', 'Mixed', 'Industrial'], fields.vicinity)}
      ${optionRow('Locality Type', ['Elite/Posh/High Class', 'Upper Middle Class', 'Middle Class', 'Lower Middle Class'], fields.classOfLocality)}
      ${ageOptionRow('Approach Road Width', ['>=60 Feet Road', '60-40 Feet Road', '40-20 Feet Road', '<20 Feet Road'], roadRange, roadActualDisplay)}
      ${optionRow('Plot Demarcated at Site', ['Yes', 'No'], fields.plotDemarcated)}
      <tr>
        <td style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;font-weight:bold;background:${lblBg};line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;" width="28%">Proximity to Civic Amenities</td>
        <td style="border:${cellBorder};padding:0;font-family:${ff};font-size:12pt;vertical-align:top;background:${optLblBg};" width="35%">
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">Nearest Railway Station</div>
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">Nearest Bus Stop</div>
          <div style="padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">Nearest Hospital</div>
        </td>
        <td style="border:${cellBorder};padding:0;font-family:${ff};font-size:12pt;vertical-align:top;background:${optLblBg};" width="37%">
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatCivicItem(1, fields.railwayStationName, fields.distanceRailwayStation)}</div>
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatCivicItem(2, fields.busStopName, fields.distanceBusStop)}</div>
          <div style="padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatCivicItem(3, fields.hospitalName, fields.distanceHospital)}</div>
        </td>
      </tr>
      ${optionRow('Property Identification', ['Easy to Identify', 'Identification by documents', 'Additional documents required', 'Difficult to identify'], fields.propertyIdentification)}
      ${optionRow('Proximity to Facilities', ['<1 Km', '1-3 Kms', '3-5 Kms', '>5 Kms'], fields.proximityToFacilities)}
      <tr>
        <td style="border:${cellBorder};padding:${cellPad};font-family:${ff};font-size:12pt;vertical-align:middle;font-weight:bold;background:${lblBg};line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;" width="28%">Landmark Details</td>
        <td style="border:${cellBorder};padding:0;font-family:${ff};font-size:12pt;vertical-align:top;background:${optLblBg};" width="35%">
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">Nearest Railway Station</div>
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">Nearest Bus Stop</div>
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">Nearest Hospital</div>
          <div style="padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">Nearest Landmark</div>
        </td>
        <td style="border:${cellBorder};padding:0;font-family:${ff};font-size:12pt;vertical-align:top;background:${optLblBg};" width="37%">
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatLandmarkItem(1, fields.landmarkRailway)}</div>
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatLandmarkItem(2, fields.landmarkBusStop)}</div>
          <div style="border-bottom:1px solid #000;padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatLandmarkItem(3, fields.landmarkHospital)}</div>
          <div style="padding:4px 6px 4px 6px;font-family:${ff};font-size:12pt;line-height:0.5em;box-sizing:border-box;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatLandmarkItem(4, fields.landmarkNearest || fields.landmark)}</div>
        </td>
      </tr>
    `));

    // ── BLOCK: Property Details ──
    allBlocks.push(wrapTable(`
      ${sectionHeader('PROPERTY DETAILS')}
      ${inlineSlashOptionRow(
        'Type of Usage of entire property- ',
        ['Institutional', 'Residential', 'Commercial', 'Commercial cum Residential', 'Industrial', 'Vacant Plot'],
        fields.usageType,
        fields.usageTypeOther,
        '/ '
      )}
      ${simpleRow('Additional Amenities', fields.additionalAmenities || 'N/A')}
      ${optionRow('Legal Status of Property', ['Freehold', 'Lease hold >30 yrs.', 'Lease hold 15-30 yrs.', 'Lease hold <15 yrs.'], fields.legalStatus)}
    `));

    // ── BLOCK: Subject Property Details ──
    allBlocks.push(wrapTable(`
      ${sectionHeader('SUBJECT PROPERTY DETAILS')}
      ${inlineSlashOptionRow(
        'Type of Premises-',
        ['Residential flat', 'Gala', 'Shop', 'Bungalow', 'Row House', 'Office', 'Chawl', 'Open Plot', 'Showroom', 'Duplex Flat', 'Pent House', 'Factory', 'Hotel', 'Lodge'],
        fields.premisesType,
        fields.premisesTypeOther,
        '/ '
      )}
      ${simpleRow('Occupied by / Vacant', fields.occupiedBy)}
      ${simpleRow('Is Property Rented', fields.isPropertyRented)}
      ${simpleRow('If Rented, List of Occupants', fields.rentedOccupants)}
      ${optionRow('Property Taxation / Maintenance', ['Low', 'Average', 'High', 'Very High'], fields.propertyTaxation)}
      ${(() => {
        const rawDoc = fields.boundaryDocType !== undefined ? fields.boundaryDocType : 'Sketch Map';
        const cleanDoc = (rawDoc || '').trim().replace(/^as per\s+/i, '');
        const boundaryDocLabel = cleanDoc ? `Boundary (As per ${cleanDoc})` : 'Boundary';
        return simpleRow(boundaryDocLabel, `N: ${fields.boundaryNorth || '-'} &nbsp;|&nbsp; E: ${fields.boundaryEast || '-'} &nbsp;|&nbsp; S: ${fields.boundarySouth || '-'} &nbsp;|&nbsp; W: ${fields.boundaryWest || '-'}`);
      })()}
      ${simpleRow('Boundary (At Site)', `N: ${fields.buildingBoundaryNorth || '-'} &nbsp;|&nbsp; E: ${fields.buildingBoundaryEast || '-'} &nbsp;|&nbsp; S: ${fields.buildingBoundarySouth || '-'} &nbsp;|&nbsp; W: ${fields.buildingBoundaryWest || '-'}`)}
    `));

    const ageRange = fields.ageOfPropertyActual
      ? deriveAgeOfPropertyRange(fields.ageOfPropertyActual)
      : (fields.ageOfProperty || '');
    const ageActualDisplay = fields.ageOfPropertyActual
      ? (fields.ageOfPropertyActual.toLowerCase().includes('yr') || fields.ageOfPropertyActual.toLowerCase().includes('year')
          ? fields.ageOfPropertyActual
          : `${fields.ageOfPropertyActual} Years`)
      : (fields.ageOfProperty || '');

    // ── BLOCK: Structural Details ──
    allBlocks.push(wrapTable(`
      ${sectionHeader('STRUCTURAL DETAILS')}
      ${optionRow('Type of Structure', ['RCC', 'Load Bearing', 'Steel Structure', 'Composite Structure', 'Industrial Shed', 'A/C Sheet', 'G/I Sheet', 'Asbestos Roofing'], fields.structureType)}
      ${simpleRow('No. of Floors', fields.numberOfFloors)}
      ${simpleRow('No. of Wings', fields.numberOfWings)}
      ${simpleRow('No. of Units on Each Floor', fields.unitsPerFloor)}
      ${simpleRow('Internal Composition', fields.internalComposition)}
      ${simpleRow('No. of Lifts', fields.numberOfLifts)}
      ${ageOptionRow('Age of Property', ['1-10 years', '11-25 years', '26-50 years', '>50 years'], ageRange, ageActualDisplay)}
      ${simpleRow('Estimated Future Life', formatYearsValue(fields.estimatedFutureLife, ''))}
      ${simpleRow('Exteriors', fields.exteriors)}
      ${optionRow('Quality of Construction', ['Very Good', 'Good', 'Average', 'Poor'], fields.qualityOfConstruction)}
      ${simpleRow('Common Areas Remarks', fields.commonAreasRemarks)}
      ${simpleRow('Other Observations', fields.otherObservations)}
      ${simpleRow('Flooring &amp; Finishing', fields.flooringType)}
      ${simpleRow('Roofing &amp; Terracing', fields.roofType)}
      ${simpleRow('Quality of Fixtures', fields.qualityOfFixtures)}
    `));

    // ── BLOCK: Plan Approvals ──
    allBlocks.push(wrapTable(`
      ${sectionHeader('PLAN APPROVALS')}
      ${optionRow('Construction as per Approved Plans', ['Yes', 'No'], fields.constructionApproved)}
      ${simpleRow('Details of Approved Plan', fields.approvalDetails)}
      ${simpleRow('Construction Permission No. &amp; Date', fields.constructionPermission || 'Not mentioned')}
      ${simpleRow('Violations / Risk of Demolition', fields.violationsObserved)}
      ${simpleRow('Conforms to Local Byelaws', fields.conformsToByelaws)}
      ${simpleRow('Other Documents Verified', fields.documentsVerified)}
    `));

    // ── BLOCK: 1. Flat & Apartment Valuation (Always rendered first in PDF) ──
    const aptRowsHTML = isApartmentFlat
      ? floorValuations.map((f, idx) => {
          const bg = idx % 2 === 0 ? '#FFF' : '#F5F5F5';
          return `<tr style="background:${bg};">
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.name}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.basisOfValuation || 'Built-up Area'}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatIndianCurrency(f.area)}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">\u20B9${formatIndianCurrency(f.rate)}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">\u20B9${formatIndianCurrency(f.estimated)}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.lifeYears}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.ageYears}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.depPct}%</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">\u20B9${formatIndianCurrency(f.netValue)}</td>
          </tr>`;
        }).join('')
      : `<tr style="background:#FFF;">
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;">Ground</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
        </tr>`;

    allBlocks.push(`
      <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin:8px 0 6px;">VALUATION - APARTMENT/FLAT</p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:10px;font-family:${ff};font-size:12pt;">
        <tr style="background:#000;">
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Floor</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:left;">Basis of Valuation</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Area</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Rate (\u20B9)</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Estimated (\u20B9)</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Life</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Age</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Dep%</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Net Value (\u20B9)</th>
        </tr>
        ${aptRowsHTML}
        <tr style="font-weight:bold;">
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;" colspan="8"><b>Total Apartment/Flat Value</b></td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;"><b>${isApartmentFlat ? `\u20B9${formatIndianCurrency(totalBuildingValue)}` : 'NA'}</b></td>
        </tr>
      </table>
    `);

    allBlocks.push(wrapTable(`
      ${simpleRow('Recommended Rate and basis for recommendation', isApartmentFlat ? (fields.aptRecommendedRateAndBasis || 'NA') : 'NA')}
    `));

    // ── BLOCK: 2. Land Valuation (Rendered second in PDF) ──
    const landTableRows = !isApartmentFlat
      ? `
        ${simpleRow('Land Area', `${fields.landArea || '0'} ${fields.landAreaUnit}`)}
        ${simpleRow('Current Govt. Approved Rates for Land', (fields.govtLandRate || fields.guidelineValue) ? formatRatePerUnitValue(fields.govtLandRate || fields.guidelineValue, fields.landAreaUnit, 'N/A') : `Rs.N/A/- Per ${fields.landAreaUnit}`)}
        ${simpleRow('Recommended Rate &amp; Basis', `${fields.landRatePerUnit ? formatRatePerUnitValue(fields.landRatePerUnit, fields.landAreaUnit, 'N/A') : `Rs.N/A/- Per ${fields.landAreaUnit}`} ${fields.recommendedRateBasis ? '(' + fields.recommendedRateBasis + ')' : ''}`)}
        ${simpleRow('Land Value', `${fields.landArea || '0'} ${fields.landAreaUnit} \u00D7 ${formatRupeesValue(fields.landRatePerUnit || '0', 'Rs.0/-')} = Rs.${formatIndianCurrency(landValue)}/-`)}
        ${simpleRow('Actual BUA of Premises', `${formatIndianCurrency(totalPlinthArea)} ${fields.floorAreaUnit || 'Sqft'}`)}
        ${fields.buaAsPerApprovals ? simpleRow('BUA as per Approvals', fields.buaAsPerApprovals) : ''}
      `
      : `
        ${simpleRow('Land Area', 'NA')}
        ${simpleRow('Current Govt. Approved Rates for Land', 'NA')}
        ${simpleRow('Recommended Rate &amp; Basis', 'NA')}
        ${simpleRow('Land Value', 'NA')}
        ${simpleRow('Actual BUA of Premises', 'NA')}
        ${simpleRow('BUA as per Approvals', 'NA')}
      `;

    allBlocks.push(`
      <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin:8px 0 6px;">VALUATION - LAND</p>
      ${wrapTable(landTableRows)}
    `);

    // ── BLOCK: 3. Building Valuation ──
    const bldgRowsHTML = !isApartmentFlat
      ? floorValuations.map((f, idx) => {
          const bg = idx % 2 === 0 ? '#FFF' : '#F5F5F5';
          return `<tr style="background:${bg};">
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.name}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${formatIndianCurrency(f.area)}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">\u20B9${formatIndianCurrency(f.rate)}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">\u20B9${formatIndianCurrency(f.estimated)}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.lifeYears}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.ageYears}</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">${f.depPct}%</td>
            <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;vertical-align:middle;line-height:0.5em;word-break:break-word;word-wrap:break-word;overflow:visible;">\u20B9${formatIndianCurrency(f.netValue)}</td>
          </tr>`;
        }).join('')
      : `<tr style="background:#FFF;">
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;">Ground</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:center;">NA</td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;">NA</td>
        </tr>`;

    allBlocks.push(`
      <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin:8px 0 6px;">VALUATION - BUILDING</p>
      <table style="width:100%;border-collapse:collapse;margin-bottom:10px;font-family:${ff};font-size:12pt;">
        <tr style="background:#000;">
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Floor</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Area</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Rate (\u20B9)</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Estimated (\u20B9)</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Life</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Age</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:center;">Dep%</th>
          <th style="border:${cellBorder};padding:4px 6px;color:#FFF;font-weight:bold;text-align:right;">Net Value (\u20B9)</th>
        </tr>
        ${bldgRowsHTML}
        <tr style="font-weight:bold;">
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;" colspan="7"><b>Total Building Value</b></td>
          <td style="border:${cellBorder};padding:4px 6px;font-family:${ff};font-size:12pt;text-align:right;"><b>${!isApartmentFlat ? `\u20B9${formatIndianCurrency(totalBuildingValue)}` : 'NA'}</b></td>
        </tr>
      </table>
    `);

    // ── BLOCK: Abstract of Valuation ──
    allBlocks.push(wrapTable(`
      ${sectionHeader('ABSTRACT OF VALUATION')}
      ${simpleRow(isApartmentFlat ? 'Market Value (Apartment/Flat)' : 'Market Value (Land + Building)', `Rs.${formatIndianCurrency(totalPropertyValue)}/- (${rupeesInWords(totalPropertyValue)})`)}
      ${simpleRow(`Realizable Value (${fields.realizablePct || '90'}%)`, `Rs.${formatIndianCurrency(realizableValue)}/-`)}
      ${simpleRow(`Forced Sale / Distress Value (${fields.distressPct || '80'}%)`, `Rs.${formatIndianCurrency(distressValue)}/- (${rupeesInWords(distressValue)})`)}
      ${optionRow('Marketability', ['Excellent', 'Very Good', 'Good', 'Difficult'], fields.marketability)}
      ${optionRow('Valuation Result', ['Positive', 'Negative'], fields.valuationResult)}
      ${simpleRow('Replacement Cost / Insurance Value', fields.replacementCost ? `Rs.${formatIndianCurrency(fields.replacementCost)}/-` : 'N/A')}
      ${simpleRow('Deviations in Property', fields.deviations)}
      ${fields.guidelineValue ? simpleRow('Govt./Guideline Value', `Rs.${formatIndianCurrency(fields.guidelineValue)}/-`) : ''}
    `));

    // ── BLOCK: Demarcation & Possession ──
    allBlocks.push(wrapTable(`
      ${sectionHeader('DEMARCATION & POSSESSION')}
      ${simpleRow('Demarcation', fields.demarcation)}
      ${simpleRow('Possession', fields.possession)}
    `));

    // ── BLOCK: Remarks ──
    const remarksText = (fields.remarks || '').trim();
    const remarkParagraphs = remarksText
      ? remarksText.split('\n').filter(l => l.trim()).map(l =>
          `<p style="margin:6px 0;text-align:justify;line-height:1.4em;font-weight:normal;">${l.trim()}</p>`
        ).join('')
      : '<p style="margin:6px 0;font-weight:normal;">Nil</p>';
    allBlocks.push(`
      <div style="font-family:${ff};font-size:12pt;margin-top:12px;margin-bottom:10px;">
        <p style="font-weight:bold;margin-bottom:6px;">Remarks if any:-</p>
        <div style="font-weight:normal;text-align:justify;">
          ${remarkParagraphs}
        </div>
      </div>
    `);

    // ── BLOCK: Declaration ──
    const effectiveRepName = fields.representativeName || firstFieldAgentVisit.engineerName || '';
    allBlocks.push(`<div style="margin-top:10px;font-family:${ff};font-size:12pt;line-height:0.5em;">
      <p style="font-weight:bold;font-size:14pt;margin-bottom:4px;">Declaration:</p>
      <p style="margin-bottom:3px;">I hereby declare that:</p>
      <p style="margin-bottom:3px;">\u2022 I have deputed my representative <b>${effectiveRepName ? 'Mr. ' + effectiveRepName : '______'}</b> to inspect the property on <b>${fmtDate(fields.dateOfInspection) || '______'}</b>.</p>
      <p style="margin-bottom:3px;">\u2022 I have no direct or indirect interest in the property valued.</p>
      <p style="margin-bottom:3px;">\u2022 The information furnished is true and correct to the best of my knowledge and belief.</p>
    </div>`);

    // ── BLOCK: Valuation Certificate + Signature ──
    allBlocks.push(`
      <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin:14px 0 8px;">VALUATION CERTIFICATE</p>
      <div style="border:1.5px solid #000;padding:12px;font-family:${ff};font-size:12pt;line-height:0.5em;">
        <p style="margin-top:0;">This is to certify that the undersigned has personally inspected the property belonging to
        <b>${fields.ownerName}</b> situated at <b>${fields.annexureEnabled && fields.annexures.length > 0 ? `address as provided in Annexure ${(fields.annexures.find(a => a.parsedData) || fields.annexures[0]).label}` : (getFullAddress() || '________')}</b> on
        <b>${fmtDate(fields.dateOfInspection)}</b> and after careful examination and consideration of all relevant factors,
        the Fair Market Value of the said property is assessed as under:</p>
        <p style="padding:4px 0;margin:4px 0;"><b>Fair Market Value: \u20B9 ${formatIndianCurrency(totalPropertyValue)} (${rupeesInWords(totalPropertyValue)})</b></p>
        <p style="padding:4px 0;margin:2px 0;"><b>Realizable Value (${fields.realizablePct || '90'}%): \u20B9 ${formatIndianCurrency(realizableValue)} (${rupeesInWords(realizableValue)})</b></p>
        <p style="padding:4px 0;margin:2px 0;"><b>Distress Sale Value (${fields.distressPct || '80'}%): \u20B9 ${formatIndianCurrency(distressValue)} (${rupeesInWords(distressValue)})</b></p>
      </div>
      <div style="margin-top:28px;text-align:right;font-family:${ff};font-size:12pt;line-height:0.5em;">
        <p style="margin:0;">_______________________________</p>
        <p style="font-weight:bold;margin:3px 0;font-size:14pt;">Er. Satyajit Mohanty</p>
        <p style="margin:2px 0;font-style:italic;font-size:12pt;">B.E.(Civil), M.Tech (Structural)</p>
        <p style="margin:2px 0;font-style:italic;font-size:12pt;">Registered Valuer \u2014 IBBI/RV/02/2019/10594</p>
        <p style="margin:2px 0;font-style:italic;font-size:12pt;">S MOHANTY ASSOCIATES, Bhubaneswar</p>
      </div>
    `);

    // ── BLOCKS: Documents ──
    if (Array.isArray(fields.documentImages) && fields.documentImages.length > 0) {
      fields.documentImages.forEach((docUrl, idx) => {
        if (!docUrl) return;
        const docName = fields.documentImageNames?.[idx] || `Document ${idx + 1}`;
        allBlocks.push(`<div style="font-family:${ff};color:#000;">
          <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin-bottom:12px;">${docName.toUpperCase()}</p>
          <div style="text-align:center;border:1px solid #000;padding:6px;">
            <img src="${docUrl}" style="max-width:100%;max-height:680px;" crossOrigin="anonymous" />
          </div>
        </div>`);
      });
    }

    // ── BLOCK: Location Map ──
    if (fields.locationMapImage || (fields.locationMapImages && fields.locationMapImages.length > 0)) {
      const locImgs = fields.locationMapImages && fields.locationMapImages.length > 0 ? fields.locationMapImages : (fields.locationMapImage ? [fields.locationMapImage] : []);
      locImgs.forEach((imgUrl) => {
        if (!imgUrl) return;
        allBlocks.push(`<div style="font-family:${ff};color:#000;">
          <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin-bottom:12px;">GOOGLE SATELLITE MAP</p>
          <div style="text-align:center;border:1px solid #000;padding:6px;">
            <img src="${imgUrl}" style="max-width:100%;max-height:630px;" crossOrigin="anonymous" />
          </div>
          ${fields.latitude || fields.longitude ? `<p style="text-align:center;font-family:${ff};font-size:12pt;margin-top:6px;font-weight:bold;">Lat: ${fields.latitude || 'N/A'}, Long: ${fields.longitude || 'N/A'}</p>` : ''}
          <p style="font-family:${ff};font-size:12pt;font-style:italic;text-align:center;margin-top:2px;">Source: Site Visit dated ${fmtDate(fields.dateOfInspection) || 'N/A'}</p>
        </div>`);
      });
    }

    // ── BLOCK: Mouza, Sketch, Cadastral & BDA Maps ──
    const extraMapCategories: { imgs: string[]; title: string }[] = [
      { imgs: normalizeMapImages(fields.mouzaMapImages || fields.mouzaMapImage), title: 'MOUZA MAP' },
      { imgs: normalizeMapImages(fields.sketchMapImages), title: 'SKETCH MAP' },
      { imgs: normalizeMapImages(fields.cadastralMapImages || fields.cadastralMapImage), title: 'CADASTRAL MAP' },
      { imgs: normalizeMapImages(fields.bdaMapImages), title: 'BDA MAP' },
    ];
    for (const cat of extraMapCategories) {
      cat.imgs.forEach((imgUrl, idx) => {
        if (!imgUrl) return;
        allBlocks.push(`<div style="font-family:${ff};color:#000;">
          <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin-bottom:12px;">${cat.title}${cat.imgs.length > 1 ? ` ${idx + 1}` : ''}</p>
          <div style="text-align:center;border:1px solid #000;padding:6px;">
            <img src="${imgUrl}" style="max-width:100%;max-height:680px;" crossOrigin="anonymous" />
          </div>
          <p style="font-family:${ff};font-size:12pt;font-style:italic;text-align:center;margin-top:4px;">Source: Site Visit dated ${fmtDate(fields.dateOfInspection) || 'N/A'}</p>
        </div>`);
      });
    }

    // ── BLOCKS: Property Photographs (6 per page) ──
    if (Array.isArray(fields.propertyImages) && fields.propertyImages.length > 0) {
      const IMGS_PER_PAGE = 6;
      const totalImages = fields.propertyImages.length;
      const totalPhotoPages = Math.ceil(totalImages / IMGS_PER_PAGE);

      for (let pg = 0; pg < totalPhotoPages; pg++) {
        const startIdx = pg * IMGS_PER_PAGE;
        const pageImages = fields.propertyImages.slice(startIdx, startIdx + IMGS_PER_PAGE);
        const imgCount = pageImages.length;
        const rows = Math.ceil(imgCount / 2);
        const availableH = 680;
        const gapBetweenRows = rows > 1 ? Math.min(16, Math.floor((availableH - rows * 160) / (rows + 1))) : 20;
        const imgH = Math.min(220, Math.max(140, Math.floor((availableH - (rows + 1) * gapBetweenRows - rows * 22) / rows)));

        const title = pg === 0
          ? `<p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin-bottom:${gapBetweenRows}px;">PROPERTY PHOTOGRAPHS</p>`
          : `<p style="font-family:${ff};font-size:12pt;font-weight:bold;text-align:center;margin-bottom:${gapBetweenRows}px;font-style:italic;">Property Photographs (Contd.)</p>`;

        let gridHTML = '';
        for (let r = 0; r < rows; r++) {
          const img1 = pageImages[r * 2];
          const img2 = pageImages[r * 2 + 1];
          const gIdx1 = startIdx + r * 2;
          const gIdx2 = startIdx + r * 2 + 1;
          const caption1 = fields.propertyImageNames?.[gIdx1] !== undefined ? fields.propertyImageNames[gIdx1] : 'Site Picture';
          const caption2 = fields.propertyImageNames?.[gIdx2] !== undefined ? fields.propertyImageNames[gIdx2] : 'Site Picture';

          gridHTML += `<tr>`;
          gridHTML += `<td style="width:50%;padding:${r === 0 ? 0 : gapBetweenRows}px 4px 0 0;vertical-align:top;"><div style="border:1px solid #000;padding:4px;text-align:center;"><img src="${img1}" style="width:100%;height:${imgH}px;object-fit:cover;" crossOrigin="anonymous" /><p style="font-family:${ff};font-size:10pt;margin:4px 0 0;font-style:italic;">${caption1}</p></div></td>`;
          if (img2) {
            gridHTML += `<td style="width:50%;padding:${r === 0 ? 0 : gapBetweenRows}px 0 0 4px;vertical-align:top;"><div style="border:1px solid #000;padding:4px;text-align:center;"><img src="${img2}" style="width:100%;height:${imgH}px;object-fit:cover;" crossOrigin="anonymous" /><p style="font-family:${ff};font-size:10pt;margin:4px 0 0;font-style:italic;">${caption2}</p></div></td>`;
          } else {
            gridHTML += `<td style="width:50%;padding:0;"></td>`;
          }
          gridHTML += `</tr>`;
        }

        allBlocks.push(`<div style="font-family:${ff};color:#000;">
          ${title}
          <table style="width:100%;border-collapse:collapse;">${gridHTML}</table>
        </div>`);
      }
    }

    // ── BLOCKS: Annexure Sections ──
    if ((fields.annexureEnabled || fields.legalAnnexureEnabled) && fields.annexures.length > 0) {
      for (const annexure of fields.annexures) {
        if (annexure.parsedData && annexure.parsedData.headers.length > 0) {
          const numCols = annexure.parsedData.headers.length;
          const isFullWidth = (row: string[]) => row.length > 0 && row[0].trim() !== '' && (row.slice(1).every(c => !c || c.trim() === ''));
          
          let headerCells = '';
          if (isFullWidth(annexure.parsedData.headers)) {
            headerCells = `<th colspan="${numCols}" style="border:1px solid #000;padding:4px 6px;font-family:${ff};font-size:10pt;font-weight:bold;background:${lblBg};text-align:left;">${annexure.parsedData.headers[0]}</th>`;
          } else {
            headerCells = annexure.parsedData.headers.map((h: string) =>
              `<th style="border:1px solid #000;padding:4px 6px;font-family:${ff};font-size:10pt;font-weight:bold;background:${lblBg};text-align:left;">${h}</th>`
            ).join('');
          }

          const dataRows = annexure.parsedData.rows.map((row: string[]) => {
            if (isFullWidth(row)) {
              return `<tr><td colspan="${numCols}" style="border:1px solid #000;padding:3px 6px;font-family:${ff};font-size:10pt;">${row[0]}</td></tr>`;
            } else {
              return `<tr>${row.map((cell: string) =>
                `<td style="border:1px solid #000;padding:3px 6px;font-family:${ff};font-size:10pt;">${cell}</td>`
              ).join('')}</tr>`;
            }
          }).join('');
          allBlocks.push(`<div style="font-family:${ff};color:#000;">
            <p style="font-family:${ff};font-size:14pt;font-weight:bold;text-align:center;margin-bottom:8px;">ANNEXURE ${annexure.label}${annexure.title ? ` - ${annexure.title.toUpperCase()}` : ''}</p>
            <table style="width:100%;border-collapse:collapse;">
              <thead><tr>${headerCells}</tr></thead>
              <tbody>${dataRows}</tbody>
            </table>
          </div>`);
        }
      }
    }

    return allBlocks;
  }

  // ═══════════════════════════════════════════════════════════
  // RENDER
  // ═══════════════════════════════════════════════════════════
  if (loading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[500px] p-8 bg-gradient-to-br from-[#f8f9fa] to-[#e9ecef] rounded-2xl border border-neutral-200 shadow-md">
        <div className="animate-spin rounded-full h-12 w-12 border-4 border-[#b8860b] border-t-transparent"></div>
        <p className="mt-4 text-sm font-bold text-[#0f2038]">{loadingText}</p>
      </div>
    );
  }

  // Feature flag: AI Assist panel visibility
  const aiAssistEnabled = process.env.NEXT_PUBLIC_AI_ASSIST_ENABLED === 'true';

  return (
    <div className={`grid grid-cols-1 ${aiAssistEnabled ? 'lg:grid-cols-[minmax(0,1fr)_340px] gap-4' : 'lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)]'} items-start w-full`} ref={reportRef}>
      {/* ── Main Form Column ── */}
      <div className="min-w-0 w-full space-y-4">
        {/* Active Configuration Banner (Individual Report) */}
        <div className="p-3 sm:p-4 bg-white border border-[#dee2e6] flex flex-wrap items-center justify-between gap-3 shadow-md rounded-2xl sticky top-2 z-40">
          <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
            <div className="text-[10px] font-black text-slate-400 uppercase tracking-wider leading-tight min-w-[80px] select-none">
              Active<br />Configuration
            </div>
            <div className="flex flex-wrap gap-2">
              <span className="text-xs font-bold text-[#0f2038] bg-white px-3 py-1.5 rounded-full border border-[#dee2e6] shadow-sm flex items-center gap-1.5 uppercase">
                Individual
              </span>
              <span className="text-xs font-bold text-[#0f2038] bg-white px-3 py-1.5 rounded-full border border-[#dee2e6] shadow-sm flex items-center gap-1.5 uppercase">
                Service: {(SERVICES_LIST.find(s => s.id === fields.serviceType)?.title || fields.serviceType || '').replace(/_/g, ' ')}
              </span>
              <span className="text-xs font-bold text-[#0f2038] bg-white px-3 py-1.5 rounded-full border border-[#dee2e6] shadow-sm flex items-center gap-1.5 uppercase">
                Subject: {(fields.subjectType || '').replace(/_/g, ' ')}
              </span>
              {fields.valuationLayout && (
                <span className="text-xs font-bold text-[#0f2038] bg-white px-3 py-1.5 rounded-full border border-[#dee2e6] shadow-sm flex items-center gap-1.5 uppercase">
                  <span className={`w-1.5 h-1.5 rounded-full ${fields.valuationLayout === 'apartment' ? 'bg-purple-500' : 'bg-green-500'}`}></span>
                  {fields.valuationLayout === 'apartment' ? 'Flat / Apartment' : 'Land & Building'}
                </span>
              )}
            </div>
          </div>
          {onResetWizard && (
            <button
              type="button"
              onClick={onResetWizard}
              className="text-xs text-[#b8860b] hover:text-[#8a6507] hover:underline font-bold transition-colors shrink-0 pr-2 uppercase cursor-pointer"
            >
              Change Parameters
            </button>
          )}
        </div>

      {/* Rework Banner */}
      {fields.reworkNotes && status === 'REPORT_DRAFTING' && (
        <div className="card p-5 border-2 border-red-200 bg-red-50 shadow-md">
          <div className="flex items-center gap-3 mb-2">
            <span className="text-xl">⚠️</span>
            <h2 className="text-sm font-bold text-red-800 uppercase tracking-wider">Manager Rework Requested</h2>
          </div>
          <p className="text-sm text-red-700 bg-white/60 p-4 rounded-lg border border-red-100 whitespace-pre-wrap">
            {fields.reworkNotes}
          </p>
        </div>
      )}

      {/* ── Section 1: General Details ── */}
      <Section title="General Details" number={1}>
        <div className="space-y-4">
          <div className="grid md:grid-cols-2 gap-4 bg-amber-50/30 p-4 rounded-xl border border-amber-200/50 mb-2">
            <Field label="To (Recipient / Bank)" span={2}>
              <input className={inputCls} value={fields.to} onChange={e => handleChange('to', e.target.value)} disabled={isReadOnly} placeholder="e.g. HDFC BANK LTD., Bhubaneswar" />
            </Field>
            <BaseDateInput
              label="Date of Valuation Report"
              value={fields.dateOfValuation || ''}
              onChange={(val: string) => handleChange('dateOfValuation', val)}
              disabled={isReadOnly}
            />
            <Field label="Ref No. (Locked)">
              <input className={inputCls} value={fields.refNo} disabled={true} readOnly={true} placeholder="Project ID" />
            </Field>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Type of Property">
              <select
                className={selectCls}
                value={fields.propertyType}
                onChange={e => handleChange('propertyType', e.target.value)}
                disabled={isReadOnly}
              >
                <option>Residential</option>
                <option>Commercial</option>
                <option>Residential cum Commercial</option>
                <option>Industrial</option>
                <option>Institutional</option>
                <option>Vacant Plot</option>
                <option>Other</option>
              </select>
            </Field>
            {fields.propertyType === 'Other' && (
              <Field label="Specify Other Property Type">
                <input
                  className={inputCls}
                  value={fields.propertyTypeOther || ''}
                  onChange={e => handleChange('propertyTypeOther', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Enter custom property type (e.g. Educational Hostel)"
                />
              </Field>
            )}
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Name of Customer(s)">
              <input className={inputCls} value={fields.ownerName} onChange={e => handleChange('ownerName', e.target.value)} disabled={isReadOnly} placeholder="Full name of property owner" />
            </Field>
            {/* Technical Address Container */}
            <div className="md:col-span-2 bg-white p-4 rounded-xl border border-neutral-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <h3 className="text-sm font-bold text-[#0f2038]">Technical Address</h3>
                {!isReadOnly && (
                  <div className="flex items-center gap-3 flex-wrap justify-end">
                    <span className="text-[10px] font-bold text-[#6c757d] uppercase tracking-wide">Use Annexure</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFields(prev => {
                          if (prev.annexureEnabled) {
                            const remaining = (prev.annexures || []).filter(a => a.id !== prev.annexureRef);
                            return {
                              ...prev,
                              annexureEnabled: false,
                              annexureRef: '',
                              annexureRefShowAlso: false,
                              annexures: reorderAndLabelAnnexures(
                                remaining,
                                '',
                                prev.legalAnnexureRef,
                                false,
                                prev.legalAnnexureEnabled
                              ),
                            };
                          } else {
                            const newId = String(Date.now());
                            const newAnnexure: AnnexureItem = {
                              id: newId,
                              label: 'A',
                              title: 'Technical Address',
                              excelFileUrl: '',
                              excelFileName: '',
                            };
                            const updated = [...(prev.annexures || []), newAnnexure];
                            return {
                              ...prev,
                              annexureEnabled: true,
                              annexureRef: newId,
                              annexures: reorderAndLabelAnnexures(
                                updated,
                                newId,
                                prev.legalAnnexureRef,
                                true,
                                prev.legalAnnexureEnabled
                              ),
                            };
                          }
                        });
                      }}
                      className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${fields.annexureEnabled ? 'bg-[#b8860b]' : 'bg-[#ccc]'}`}
                      title={fields.annexureEnabled ? 'Disable Annexure' : 'Enable Annexure'}
                    >
                      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${fields.annexureEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                    {fields.annexureEnabled && (
                      <>
                        <span className="w-px h-4 bg-neutral-200" />
                        <span className="text-[10px] font-bold text-[#6c757d] uppercase tracking-wide">Also show address</span>
                        <button
                          type="button"
                          onClick={() => handleChange('annexureRefShowAlso', !fields.annexureRefShowAlso)}
                          className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${fields.annexureRefShowAlso ? 'bg-emerald-500' : 'bg-[#ccc]'}`}
                          title={fields.annexureRefShowAlso ? 'Hide address field' : 'Also show address field'}
                        >
                          <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${fields.annexureRefShowAlso ? 'translate-x-5' : 'translate-x-0'}`} />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {(!fields.annexureEnabled || fields.annexureRefShowAlso) && (
                <>
                  <Field label="Address Line 1">
                    <input className={inputCls} value={fields.ownerAddress} onChange={e => handleChange('ownerAddress', e.target.value)} disabled={isReadOnly} placeholder="Plot/Building No, Street/Locality" />
                  </Field>
                  <div className="grid md:grid-cols-2 gap-4">
                    <Field label="State">
                      <input list="states-list" className={inputCls} value={fields.state || ''} onChange={e => handleChange('state', e.target.value)} disabled={isReadOnly} placeholder="Search or enter state..." />
                      <datalist id="states-list">
                        <option value="Andhra Pradesh" /><option value="Arunachal Pradesh" /><option value="Assam" /><option value="Bihar" /><option value="Chhattisgarh" /><option value="Goa" /><option value="Gujarat" /><option value="Haryana" /><option value="Himachal Pradesh" /><option value="Jharkhand" /><option value="Karnataka" /><option value="Kerala" /><option value="Madhya Pradesh" /><option value="Maharashtra" /><option value="Manipur" /><option value="Meghalaya" /><option value="Mizoram" /><option value="Nagaland" /><option value="Odisha" /><option value="Punjab" /><option value="Rajasthan" /><option value="Sikkim" /><option value="Tamil Nadu" /><option value="Telangana" /><option value="Tripura" /><option value="Uttar Pradesh" /><option value="Uttarakhand" /><option value="West Bengal" /><option value="Andaman and Nicobar Islands" /><option value="Chandigarh" /><option value="Dadra and Nagar Haveli and Daman and Diu" /><option value="Delhi" /><option value="Jammu and Kashmir" /><option value="Ladakh" /><option value="Lakshadweep" /><option value="Puducherry" />
                      </datalist>
                    </Field>
                    <Field label="Pincode">
                      <input className={inputCls} value={fields.pincode || ''} onChange={e => handleChange('pincode', e.target.value)} disabled={isReadOnly} placeholder="e.g. 751001" maxLength={6} />
                    </Field>
                  </div>
                </>
              )}

              {fields.annexureEnabled && (
                <div className="space-y-2">
                  {/* Chip selector — only when 2+ annexures */}
                  {fields.annexures.length > 1 && (
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-[#6c757d] uppercase tracking-wider">Select Annexure</label>
                      <div className="flex flex-wrap gap-2">
                        {fields.annexures.map(ann => {
                          const isSelected = fields.annexureRef === ann.id;
                          const displayTitle = ann.title || `Annexure ${ann.label}`;
                          return (
                            <button
                              key={ann.id}
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => handleChange('annexureRef', isSelected ? '' : ann.id)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                                isSelected
                                  ? 'bg-[#b8860b] text-white border-[#b8860b] shadow-sm'
                                  : 'bg-white text-[#6c757d] border-[#dee2e6] hover:border-[#b8860b] hover:text-[#b8860b]'
                              }`}
                            >
                              <span className={`w-4 h-4 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${isSelected ? 'bg-white/30' : 'bg-[#f0ead6] text-[#b8860b]'}`}>{ann.label}</span>
                              {displayTitle}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {/* Linked confirmation pill */}
                  {(() => {
                    const linked = fields.annexures.find(a => a.id === fields.annexureRef);
                    if (!linked) return null;
                    const displayTitle = linked.title || `Annexure ${linked.label}`;
                    return (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#fff8e1] border border-[#ffe082] text-xs text-[#7b6b2e]">
                        <svg className="w-3.5 h-3.5 shrink-0 text-[#b8860b]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                        <span>In report: <strong>Property Address — Refer to annexure {displayTitle}</strong></span>
                        <span className="ml-auto text-[10px] text-[#b8860b]/60">Edit title &amp; file in Annexure section ↓</span>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>

            <Field label="Landmark">
              <input className={inputCls} value={fields.landmark || ''} onChange={e => handleChange('landmark', e.target.value)} disabled={isReadOnly} placeholder="e.g. Near UP School" />
            </Field>
            <div className="hidden md:block"></div>

            <div className="md:col-span-2 grid md:grid-cols-2 gap-4 bg-neutral-50/50 p-4 rounded-xl border border-neutral-200/60">
              <Field label="Application Type (Optional)">
                <input className={inputCls} value={fields.loanApplicationType || ''} onChange={e => handleChange('loanApplicationType', e.target.value)} disabled={isReadOnly} placeholder="e.g. Housing Loan, LAP, SME" />
              </Field>
              <Field label="Application Number">
                <input className={inputCls} value={fields.loanApplicationNo || ''} onChange={e => handleChange('loanApplicationNo', e.target.value)} disabled={isReadOnly} placeholder="e.g. 123456" />
              </Field>
            </div>
            <Field label="Name of Document Holder">
              <input className={inputCls} value={fields.documentHolderName || ''} onChange={e => handleChange('documentHolderName', e.target.value)} disabled={isReadOnly} />
            </Field>
            <div className="hidden md:block"></div>

            {/* Legal Address Container */}
            <div className="md:col-span-2 bg-white p-4 rounded-xl border border-neutral-200 shadow-sm space-y-4">
              <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
                <h3 className="text-sm font-bold text-[#0f2038]">Legal Address <span className="text-[10px] font-normal text-[#6c757d] normal-case">(Hissa / Survey / Khasra No)</span></h3>
                {!isReadOnly && (
                  <div className="flex items-center gap-3 flex-wrap justify-end">
                    <span className="text-[10px] font-bold text-[#6c757d] uppercase tracking-wide">Use Annexure</span>
                    <button
                      type="button"
                      onClick={() => {
                        setFields(prev => {
                          if (prev.legalAnnexureEnabled) {
                            const remaining = (prev.annexures || []).filter(a => a.id !== prev.legalAnnexureRef);
                            return {
                              ...prev,
                              legalAnnexureEnabled: false,
                              legalAnnexureRef: '',
                              legalAnnexureRefShowAlso: false,
                              annexures: reorderAndLabelAnnexures(
                                remaining,
                                prev.annexureRef,
                                '',
                                prev.annexureEnabled,
                                false
                              ),
                            };
                          } else {
                            const newId = String(Date.now());
                            const newAnnexure: AnnexureItem = {
                              id: newId,
                              label: 'B',
                              title: 'Legal Address',
                              excelFileUrl: '',
                              excelFileName: '',
                            };
                            const updated = [...(prev.annexures || []), newAnnexure];
                            return {
                              ...prev,
                              legalAnnexureEnabled: true,
                              legalAnnexureRef: newId,
                              annexures: reorderAndLabelAnnexures(
                                updated,
                                prev.annexureRef,
                                newId,
                                prev.annexureEnabled,
                                true
                              ),
                            };
                          }
                        });
                      }}
                      className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${fields.legalAnnexureEnabled ? 'bg-[#b8860b]' : 'bg-[#ccc]'}`}
                      title={fields.legalAnnexureEnabled ? 'Disable Annexure' : 'Enable Annexure'}
                    >
                      <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${fields.legalAnnexureEnabled ? 'translate-x-5' : 'translate-x-0'}`} />
                    </button>
                    {fields.legalAnnexureEnabled && (
                      <>
                        <span className="w-px h-4 bg-neutral-200" />
                        <span className="text-[10px] font-bold text-[#6c757d] uppercase tracking-wide">Also show address</span>
                        <button
                          type="button"
                          onClick={() => handleChange('legalAnnexureRefShowAlso', !fields.legalAnnexureRefShowAlso)}
                          className={`relative inline-flex h-5 w-10 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out focus:outline-none ${fields.legalAnnexureRefShowAlso ? 'bg-emerald-500' : 'bg-[#ccc]'}`}
                          title={fields.legalAnnexureRefShowAlso ? 'Hide address field' : 'Also show address field'}
                        >
                          <span className={`pointer-events-none inline-block h-4 w-4 transform rounded-full bg-white shadow ring-0 transition duration-200 ease-in-out ${fields.legalAnnexureRefShowAlso ? 'translate-x-5' : 'translate-x-0'}`} />
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>

              {(!fields.legalAnnexureEnabled || fields.legalAnnexureRefShowAlso) && (
                <>
                  <Field label="Address Line 1">
                    <input className={inputCls} value={fields.legalAddress || ''} onChange={e => handleChange('legalAddress', e.target.value)} disabled={isReadOnly} placeholder="Plot/Building No, Street/Locality" />
                  </Field>
                  <div className="grid md:grid-cols-2 gap-4">
                    <Field label="State">
                      <input list="states-list" className={inputCls} value={fields.legalState || ''} onChange={e => handleChange('legalState', e.target.value)} disabled={isReadOnly} placeholder="Search or enter state..." />
                    </Field>
                    <Field label="Pincode">
                      <input className={inputCls} value={fields.legalPincode || ''} onChange={e => handleChange('legalPincode', e.target.value)} disabled={isReadOnly} placeholder="e.g. 751001" maxLength={6} />
                    </Field>
                  </div>
                </>
              )}

              {fields.legalAnnexureEnabled && (
                <div className="space-y-2">
                  {/* Chip selector — only when 2+ annexures */}
                  {fields.annexures.length > 1 && (
                    <div className="space-y-1">
                      <label className="block text-[10px] font-bold text-[#6c757d] uppercase tracking-wider">Select Annexure</label>
                      <div className="flex flex-wrap gap-2">
                        {fields.annexures.map(ann => {
                          const isSelected = fields.legalAnnexureRef === ann.id;
                          const displayTitle = ann.title || `Annexure ${ann.label}`;
                          return (
                            <button
                              key={ann.id}
                              type="button"
                              disabled={isReadOnly}
                              onClick={() => handleChange('legalAnnexureRef', isSelected ? '' : ann.id)}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-semibold border transition-all ${
                                isSelected
                                  ? 'bg-[#b8860b] text-white border-[#b8860b] shadow-sm'
                                  : 'bg-white text-[#6c757d] border-[#dee2e6] hover:border-[#b8860b] hover:text-[#b8860b]'
                              }`}
                            >
                              <span className={`w-4 h-4 rounded-full text-[10px] font-black flex items-center justify-center shrink-0 ${isSelected ? 'bg-white/30' : 'bg-[#f0ead6] text-[#b8860b]'}`}>{ann.label}</span>
                              {displayTitle}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  {/* Linked confirmation pill */}
                  {(() => {
                    const linked = fields.annexures.find(a => a.id === fields.legalAnnexureRef);
                    if (!linked) return null;
                    const displayTitle = linked.title || `Annexure ${linked.label}`;
                    return (
                      <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-[#fff8e1] border border-[#ffe082] text-xs text-[#7b6b2e]">
                        <svg className="w-3.5 h-3.5 shrink-0 text-[#b8860b]" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                        <span>In report: <strong>Legal Address — Refer to annexure {displayTitle}</strong></span>
                        <span className="ml-auto text-[10px] text-[#b8860b]/60">Edit title &amp; file in Annexure section ↓</span>
                      </div>
                    );
                  })()}
                </div>
              )}
            </div>
            <div>
              <BaseDateInput
                label="Date of Inspection"
                value={fields.dateOfInspection || ''}
                onChange={(val: string) => handleChange('dateOfInspection', val)}
                disabled={isReadOnly}
              />
              <EarliestFieldVisitBadge
                fieldVisit={firstFieldAgentVisit}
                currentValue={fields.dateOfInspection}
                onSync={(d: string) => handleChange('dateOfInspection', d)}
                isReadOnly={isReadOnly}
              />
            </div>
          </div>
        </div>
      </Section>

      {/* ── Section 2: Surrounding Locality Details ── */}
      <Section title="Surrounding Locality Details" number={2} defaultOpen={false}>
        <div className="space-y-3">
          <Field label="Ward No / Municipal Land No" span={2}>
            <input className={inputCls} value={fields.wardNo} onChange={e => handleChange('wardNo', e.target.value)} disabled={isReadOnly} />
          </Field>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Vicinity">
              <select className={selectCls} value={fields.vicinity} onChange={e => handleChange('vicinity', e.target.value)} disabled={isReadOnly}>
                <option>Slum</option><option>Residential</option><option>Commercial</option><option>Mixed</option><option>Industrial</option>
              </select>
            </Field>
            <Field label="Locality Type">
              <select className={selectCls} value={fields.classOfLocality} onChange={e => handleChange('classOfLocality', e.target.value)} disabled={isReadOnly}>
                <option>Elite/Posh/High Class</option><option>Upper Middle Class</option><option>Middle Class</option><option>Lower Middle Class</option>
              </select>
            </Field>
            <Field label="Approach Road Width (Actual Value)">
              <div className="space-y-1.5">
                <input
                  className={inputCls}
                  value={fields.approachRoadWidthActual || ''}
                  onChange={e => {
                    const actualVal = e.target.value;
                    const range = deriveApproachRoadWidthRange(actualVal);
                    setFields(prev => ({
                      ...prev,
                      approachRoadWidthActual: actualVal,
                      approachRoadWidth: range,
                    }));
                  }}
                  disabled={isReadOnly}
                  placeholder="e.g. 40 Feet, 30 ft, 12 m"
                />
                {fields.approachRoadWidthActual && (
                  <div className="flex items-center gap-2 text-xs text-neutral-600 bg-neutral-50 px-2.5 py-1 rounded-md border border-neutral-200">
                    <span className="font-semibold text-neutral-700">Auto-classified Range:</span>
                    <span className="font-bold text-[#b8860b] bg-[#fffaf0] px-2 py-0.5 rounded border border-[#b8860b]/30">
                      {deriveApproachRoadWidthRange(fields.approachRoadWidthActual) || 'Determining...'}
                    </span>
                  </div>
                )}
              </div>
            </Field>
            <Field label="Plot Demarcated at Site">
              <select className={selectCls} value={fields.plotDemarcated} onChange={e => handleChange('plotDemarcated', e.target.value)} disabled={isReadOnly}>
                <option>Yes</option><option>No</option>
              </select>
            </Field>
          </div>
          <div className="p-4 bg-[#f0faf4] rounded-xl border border-[#dcfce7]">
            <p className="text-xs font-semibold text-[#166534] uppercase tracking-wider mb-3">Proximity to Civic Amenities</p>
            <div className="space-y-4">
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Nearest Railway Station Name"><input className={inputCls} value={fields.railwayStationName} onChange={e => handleChange('railwayStationName', e.target.value)} disabled={isReadOnly} placeholder="e.g. Bhubaneswar Railway Station" /></Field>
                <Field label="Distance"><UnitInput className={inputCls} value={fields.distanceRailwayStation} onChange={val => handleChange('distanceRailwayStation', val)} disabled={isReadOnly} suffix="Km" /></Field>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Nearest Bus Stop Name"><input className={inputCls} value={fields.busStopName} onChange={e => handleChange('busStopName', e.target.value)} disabled={isReadOnly} placeholder="e.g. Rajarani Bus Stop" /></Field>
                <Field label="Distance"><UnitInput className={inputCls} value={fields.distanceBusStop} onChange={val => handleChange('distanceBusStop', val)} disabled={isReadOnly} suffix="Km" /></Field>
              </div>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Nearest Hospital Name"><input className={inputCls} value={fields.hospitalName} onChange={e => handleChange('hospitalName', e.target.value)} disabled={isReadOnly} placeholder="e.g. Apollo Hospital" /></Field>
                <Field label="Distance"><UnitInput className={inputCls} value={fields.distanceHospital} onChange={val => handleChange('distanceHospital', val)} disabled={isReadOnly} suffix="Km" /></Field>
              </div>
            </div>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Property Identification">
              <select className={selectCls} value={fields.propertyIdentification} onChange={e => handleChange('propertyIdentification', e.target.value)} disabled={isReadOnly}>
                <option>Easy to Identify</option><option>Identification by documents</option><option>Additional documents required</option><option>Difficult to identify</option>
              </select>
            </Field>
            <Field label="Identification Remarks"><input className={inputCls} value={fields.propertyIdentificationRemarks} onChange={e => handleChange('propertyIdentificationRemarks', e.target.value)} disabled={isReadOnly} placeholder="Additional remarks..." /></Field>
            <Field label="Proximity to Facilities (Educational, Recreational)">
              <select className={selectCls} value={fields.proximityToFacilities} onChange={e => handleChange('proximityToFacilities', e.target.value)} disabled={isReadOnly}>
                <option>{'<'}1 Km</option><option>1-3 Kms</option><option>3-5 Kms</option><option>{'>'}5 Kms</option>
              </select>
            </Field>
          </div>
          <div className="p-4 bg-[#f0faf4] rounded-xl border border-[#dcfce7]">
            <p className="text-xs font-semibold text-[#166534] uppercase tracking-wider mb-3">Landmark Details</p>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Nearest Railway Station"><input className={inputCls} value={fields.landmarkRailway} onChange={e => handleChange('landmarkRailway', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="Nearest Bus Stop"><input className={inputCls} value={fields.landmarkBusStop} onChange={e => handleChange('landmarkBusStop', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="Nearest Hospital"><input className={inputCls} value={fields.landmarkHospital} onChange={e => handleChange('landmarkHospital', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="Nearest Landmark"><input className={inputCls} value={fields.landmarkNearest} onChange={e => handleChange('landmarkNearest', e.target.value)} disabled={isReadOnly} /></Field>
            </div>
          </div>
        </div>
      </Section>

      {/* ── Section 3: Property Details ── */}
      <Section title="Property Details" number={3} defaultOpen={false}>
        <div className="space-y-3">
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Type of Usage of Entire Property">
              <select className={selectCls} value={fields.usageType} onChange={e => handleChange('usageType', e.target.value)} disabled={isReadOnly}>
                <option>Institutional</option>
                <option>Residential</option>
                <option>Commercial</option>
                <option>Residential cum Commercial</option>
                <option>Industrial</option>
                <option>Vacant Plot</option>
                <option>Other</option>
              </select>
            </Field>
            {fields.usageType === 'Other' && (
              <Field label="Specify Other Usage Type">
                <input
                  className={inputCls}
                  value={fields.usageTypeOther || ''}
                  onChange={e => handleChange('usageTypeOther', e.target.value)}
                  placeholder="e.g. Commercial (Hotel)"
                  disabled={isReadOnly}
                />
              </Field>
            )}
            <Field label="Additional Amenities" span={2}>
              <div className="p-4 bg-[#f8f9fa] border border-[#dee2e6] rounded-xl space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {PREDEFINED_AMENITIES.map(amenity => {
                    const isChecked = getSelectedAmenities().includes(amenity);
                    return (
                      <label key={amenity} className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          disabled={isReadOnly}
                          onChange={(e) => handleAmenityCheckboxChange(amenity, e.target.checked)}
                          className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                        />
                        {amenity}
                      </label>
                    );
                  })}
                  
                  {/* Other Checkbox */}
                  <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={isOtherChecked}
                      disabled={isReadOnly}
                      onChange={(e) => handleOtherCheckboxChange(e.target.checked)}
                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    Other
                  </label>

                  {/* Not Applicable Checkbox */}
                  <label className="flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={getSelectedAmenities().length === 0 || getSelectedAmenities().includes('Not Applicable')}
                      disabled={isReadOnly}
                      onChange={(e) => {
                        if (e.target.checked) {
                          setIsOtherChecked(false);
                          setOtherText('');
                          handleChange('additionalAmenities', 'Not Applicable');
                        }
                      }}
                      className="w-4 h-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500 cursor-pointer"
                    />
                    Not Applicable
                  </label>
                </div>

                {/* Show other text input when "Other" is checked */}
                {isOtherChecked && (
                  <div className="pt-2 border-t border-[#dee2e6] mt-2">
                    <input
                      type="text"
                      value={otherText}
                      onChange={(e) => handleOtherTextChange(e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Specify other amenities (comma separated)..."
                      className={`${inputCls} text-xs`}
                    />
                  </div>
                )}
              </div>
            </Field>
            <Field label="Legal Status of Property">
              <select className={selectCls} value={fields.legalStatus} onChange={e => handleChange('legalStatus', e.target.value)} disabled={isReadOnly}>
                <option>Freehold</option><option>Lease hold {'>'}30 yrs.</option><option>Lease hold 15-30 yrs.</option><option>Lease hold {'<'}15 yrs.</option>
              </select>
            </Field>
          </div>
        </div>
      </Section>

      {/* ── Section 4: Subject Property Details ── */}
      <Section title="Subject Property Details" number={4} defaultOpen={false}>
        <div className="space-y-3">
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Type of Premises">
              <select
                className={selectCls}
                value={fields.premisesType}
                onChange={e => handleChange('premisesType', e.target.value)}
                disabled={isReadOnly}
              >
                <option>Residential flat</option>
                <option>Gala</option>
                <option>Shop</option>
                <option>Bungalow</option>
                <option>Row House</option>
                <option>Office</option>
                <option>Chawl</option>
                <option>Open Plot</option>
                <option>Showroom</option>
                <option>Duplex Flat</option>
                <option>Pent House</option>
                <option>Factory</option>
                <option>Hotel</option>
                <option>Lodge</option>
                <option>Other</option>
              </select>
            </Field>
            {fields.premisesType === 'Other' && (
              <Field label="Specify Other Premises Type">
                <input
                  className={inputCls}
                  value={fields.premisesTypeOther || ''}
                  onChange={e => handleChange('premisesTypeOther', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Enter custom premises type (e.g. Institutional (School))"
                />
              </Field>
            )}
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Occupied by / Is Property Vacant">
              <input className={inputCls} value={fields.occupiedBy} onChange={e => handleChange('occupiedBy', e.target.value)} disabled={isReadOnly} placeholder="e.g. Self Occupied" />
            </Field>
            <Field label="Is Property Rented">
              <input className={inputCls} value={fields.isPropertyRented} onChange={e => handleChange('isPropertyRented', e.target.value)} disabled={isReadOnly} placeholder="NA" />
            </Field>
            <Field label="If Rented, List of Occupants" span={2}>
              <input className={inputCls} value={fields.rentedOccupants} onChange={e => handleChange('rentedOccupants', e.target.value)} disabled={isReadOnly} placeholder="NA" />
            </Field>
          </div>
          <Field label="Property Taxation / Maintenance Cost">
            <select className={selectCls} value={fields.propertyTaxation} onChange={e => handleChange('propertyTaxation', e.target.value)} disabled={isReadOnly}>
              <option>Low</option><option>Average</option><option>High</option><option>Very High</option>
            </select>
          </Field>
          <div className="p-4 bg-[#f0faf4] rounded-xl border border-[#dcfce7]">
            <div className="flex flex-wrap items-center gap-2 mb-3">
              <label htmlFor="boundaryDocType" className="text-xs font-semibold text-[#166534] uppercase tracking-wider">
                Boundary Details: As per
              </label>
              <input
                id="boundaryDocType"
                list="boundary-doc-types"
                type="text"
                className="text-xs font-semibold text-[#0f2038] bg-white border border-[#86efac] focus:border-[#166534] focus:ring-1 focus:ring-[#166534] rounded-lg px-2.5 py-1 outline-none min-w-[180px] sm:w-64 shadow-2xs placeholder:text-gray-400 placeholder:font-normal"
                value={fields.boundaryDocType || ''}
                onChange={e => handleChange('boundaryDocType', e.target.value)}
                disabled={isReadOnly}
                placeholder="e.g. Sketch Map, Sale Deed, Deed"
              />
              <datalist id="boundary-doc-types">
                <option value="Sketch Map" />
                <option value="Sale Deed" />
                <option value="Title Deed" />
                <option value="Deed" />
                <option value="Approved Plan" />
                <option value="ROR" />
                <option value="Patta" />
                <option value="Possession Certificate" />
              </datalist>
            </div>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="North"><input className={inputCls} value={fields.boundaryNorth} onChange={e => handleChange('boundaryNorth', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="East"><input className={inputCls} value={fields.boundaryEast} onChange={e => handleChange('boundaryEast', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="South"><input className={inputCls} value={fields.boundarySouth} onChange={e => handleChange('boundarySouth', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="West"><input className={inputCls} value={fields.boundaryWest} onChange={e => handleChange('boundaryWest', e.target.value)} disabled={isReadOnly} /></Field>
            </div>
          </div>
          <div className="p-4 bg-[#f0faf4] rounded-xl border border-[#dcfce7]">
            <p className="text-xs font-semibold text-[#166534] uppercase tracking-wider mb-3">Boundary Details: At Site</p>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="North"><input className={inputCls} value={fields.buildingBoundaryNorth} onChange={e => handleChange('buildingBoundaryNorth', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="East"><input className={inputCls} value={fields.buildingBoundaryEast} onChange={e => handleChange('buildingBoundaryEast', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="South"><input className={inputCls} value={fields.buildingBoundarySouth} onChange={e => handleChange('buildingBoundarySouth', e.target.value)} disabled={isReadOnly} /></Field>
              <Field label="West"><input className={inputCls} value={fields.buildingBoundaryWest} onChange={e => handleChange('buildingBoundaryWest', e.target.value)} disabled={isReadOnly} /></Field>
            </div>
          </div>
        </div>
      </Section>

      {/* ── Section 5: Structural Details ── */}
      <Section title="Structural Details" number={5} defaultOpen={false}>
        <div className="space-y-3">
          <Field label="Type of Structure (Select all that apply)" span={2}>
            <div className="flex flex-wrap gap-2 pt-1">
              {STRUCTURE_TYPE_OPTIONS.map(opt => {
                const currentList = (fields.structureType || '')
                  .split(',')
                  .map(s => s.trim())
                  .filter(Boolean);
                const isSelected = opt === 'NA'
                  ? currentList.includes('NA') || currentList.includes('Not Applicable') || currentList.includes('N/A')
                  : currentList.includes(opt);

                return (
                  <button
                    key={opt}
                    type="button"
                    disabled={isReadOnly}
                    onClick={() => {
                      if (isReadOnly) return;
                      let nextList: string[] = [];
                      if (opt === 'NA') {
                        nextList = isSelected ? [] : ['NA'];
                      } else {
                        const withoutNA = currentList.filter(s => !['NA', 'Not Applicable', 'N/A'].includes(s));
                        if (isSelected) {
                          nextList = withoutNA.filter(s => s !== opt);
                        } else {
                          nextList = [...withoutNA, opt];
                        }
                      }
                      handleChange('structureType', nextList.join(', '));
                    }}
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold border transition-all ${
                      isSelected
                        ? 'bg-[#0a1628] text-white border-[#0a1628] shadow-xs'
                        : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isSelected}
                      readOnly
                      className="w-3.5 h-3.5 rounded text-[#b8860b] focus:ring-0 pointer-events-none"
                    />
                    <span>{opt}</span>
                  </button>
                );
              })}
            </div>
          </Field>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="No. of Floors"><input className={inputCls} value={fields.numberOfFloors} onChange={e => handleChange('numberOfFloors', e.target.value)} disabled={isReadOnly} /></Field>
            <Field label="No. of Wings"><input className={inputCls} value={fields.numberOfWings} onChange={e => handleChange('numberOfWings', e.target.value)} disabled={isReadOnly} placeholder="NA" /></Field>
            <Field label="No. of Units on Each Floor"><input className={inputCls} value={fields.unitsPerFloor} onChange={e => handleChange('unitsPerFloor', e.target.value)} disabled={isReadOnly} placeholder="NA" /></Field>
            <Field label="Internal Composition"><input className={inputCls} value={fields.internalComposition} onChange={e => handleChange('internalComposition', e.target.value)} disabled={isReadOnly} /></Field>
            <Field label="No. of Lifts"><input className={inputCls} value={fields.numberOfLifts} onChange={e => handleChange('numberOfLifts', e.target.value)} disabled={isReadOnly} placeholder="NA" /></Field>
            <Field label="Age of the Property">
              <div className="space-y-1.5">
                <UnitInput
                  className={inputCls}
                  value={fields.ageOfPropertyActual || ''}
                  onChange={actualVal => {
                    const range = deriveAgeOfPropertyRange(actualVal);
                    setFields(prev => ({
                      ...prev,
                      ageOfPropertyActual: actualVal,
                      ageOfProperty: range,
                    }));
                  }}
                  disabled={isReadOnly}
                  suffix="Years"
                />
                {fields.ageOfPropertyActual && (
                  <div className="flex items-center gap-2 text-xs text-neutral-600 bg-neutral-50 px-2.5 py-1 rounded-md border border-neutral-200">
                    <span className="font-semibold text-neutral-700">Auto-classified Range:</span>
                    <span className="font-bold text-[#b8860b] bg-[#fffaf0] px-2 py-0.5 rounded border border-[#b8860b]/30">
                      {deriveAgeOfPropertyRange(fields.ageOfPropertyActual) || 'Determining...'}
                    </span>
                  </div>
                )}
              </div>
            </Field>
          </div>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Estimated Future Life"><UnitInput className={inputCls} value={fields.estimatedFutureLife} onChange={val => handleChange('estimatedFutureLife', val)} disabled={isReadOnly} suffix="Years" /></Field>
            <Field label="Exteriors"><input className={inputCls} value={fields.exteriors} onChange={e => handleChange('exteriors', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
          <Field label="Quality of Construction, Appearance & Maintenance">
            <select className={selectCls} value={fields.qualityOfConstruction} onChange={e => handleChange('qualityOfConstruction', e.target.value)} disabled={isReadOnly}>
              <option>Very Good</option><option>Good</option><option>Average</option><option>Poor</option>
            </select>
          </Field>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Common Areas Remarks"><input className={inputCls} value={fields.commonAreasRemarks} onChange={e => handleChange('commonAreasRemarks', e.target.value)} disabled={isReadOnly} /></Field>
            <Field label="Other Observations" span={2}>
              <textarea className={inputCls + ' resize-none'} rows={2} value={fields.otherObservations} onChange={e => handleChange('otherObservations', e.target.value)} disabled={isReadOnly} placeholder="e.g. No appearance of cracks or major defects observed" />
            </Field>
          </div>
          <p className="text-xs font-semibold text-[#495057] uppercase tracking-wider mt-4">Interiors</p>
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="Flooring & Finishing"><input className={inputCls} value={fields.flooringType} onChange={e => handleChange('flooringType', e.target.value)} disabled={isReadOnly} /></Field>
            <Field label="Roofing & Terracing">
              <SelectWithCustom
                options={STANDARD_ROOF_OPTIONS}
                includeNA
                value={fields.roofType}
                onChange={val => handleChange('roofType', val)}
                disabled={isReadOnly}
              />
            </Field>
            <Field label="Quality of Fixtures & Fittings"><input className={inputCls} value={fields.qualityOfFixtures} onChange={e => handleChange('qualityOfFixtures', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
        </div>
      </Section>

      {/* ── Section 6: Plan Approvals ── */}
      <Section title="Plan Approvals" number={6} defaultOpen={false}>
        <div className="space-y-3">
          <Field label="Construction as per Approved Plans">
            <select className={selectCls} value={fields.constructionApproved} onChange={e => handleChange('constructionApproved', e.target.value)} disabled={isReadOnly}>
              <option>Yes</option><option>No</option>
            </select>
          </Field>
          <div className="space-y-4">
            <Field label="Details of Approved Plan (Approval No. & Date)" span={2}>
              <textarea className={inputCls + ' resize-none'} rows={2} value={fields.approvalDetails} onChange={e => handleChange('approvalDetails', e.target.value)} disabled={isReadOnly} />
            </Field>
            <Field label="Construction Permission No. & Date">
              <input className={inputCls} value={fields.constructionPermission} onChange={e => handleChange('constructionPermission', e.target.value)} disabled={isReadOnly} placeholder="Not mentioned" />
            </Field>
            <Field label="Violations Observed / Risk of Demolition">
              <input className={inputCls} value={fields.violationsObserved} onChange={e => handleChange('violationsObserved', e.target.value)} disabled={isReadOnly} />
            </Field>
            <Field label="If Plans Not Available, Does Structure Conform to Local Byelaws">
              <input className={inputCls} value={fields.conformsToByelaws} onChange={e => handleChange('conformsToByelaws', e.target.value)} disabled={isReadOnly} placeholder="NA (Plan available)" />
            </Field>
            <Field label="Other Documents Verified" span={2}>
              <textarea className={inputCls + ' resize-none'} rows={2} value={fields.documentsVerified} onChange={e => handleChange('documentsVerified', e.target.value)} disabled={isReadOnly} placeholder="e.g. Xerox copy of Sale deed, ROR, Sketch map & approved plan verified" />
            </Field>
          </div>
        </div>
      </Section>

      {/* ── Valuation Layout Selection (after Section 6) ── */}
      <div id="layout-config" className="card p-5 bg-white border border-[#dee2e6] rounded-xl shadow-sm flex flex-col md:flex-row items-center justify-between gap-4 my-6 scroll-mt-24">
        <div>
          <h4 className="text-sm font-bold text-[#0f2038] uppercase tracking-wider">Property Layout Structure</h4>
          <p className="text-xs text-[#6c757d] mt-1">Select the structural layout to configure the corresponding valuation sections.</p>
        </div>
        <div className="flex bg-[#f1f3f5] p-1 rounded-lg border border-[#dee2e6] shrink-0">
          <button
            type="button"
            onClick={() => handleChange('valuationLayout', 'apartment')}
            className={`px-4 py-2 rounded-md text-xs font-bold uppercase transition-all ${
              fields.valuationLayout === 'apartment'
                ? 'bg-[#1e3a5f] text-white shadow-sm'
                : 'text-[#6c757d] hover:text-[#0f2038]'
            }`}
          >
            Flat / Apartment
          </button>
          <button
            type="button"
            onClick={() => handleChange('valuationLayout', 'land_building')}
            className={`px-4 py-2 rounded-md text-xs font-bold uppercase transition-all ${
              fields.valuationLayout === 'land_building' || !fields.valuationLayout
                ? 'bg-[#1e3a5f] text-white shadow-sm'
                : 'text-[#6c757d] hover:text-[#0f2038]'
            }`}
          >
            Land & Building
          </button>
        </div>
      </div>

      {/* ── Sections 7+ only visible after layout is chosen ── */}
      {fields.valuationLayout && (<>

      {/* ── Section 7: Area & Building/Apartment Valuation ── */}
      <Section title={isApartmentFlat ? 'Apartment Valuation' : 'Building Valuation'} number={7} id="section-7">
        <div className="flex justify-between items-center mb-4">
          <h4 className="text-sm font-semibold text-[#0f2038]">{isApartmentFlat ? 'Apartment/Flat Valuation Details' : 'Building Valuation Details'}</h4>
          <div className="flex items-center gap-2">
            <span className="text-xs text-[#6c757d] font-bold uppercase tracking-wide">Floor Unit:</span>
            <select
              className={selectCls + ' !py-1 !text-xs w-28'}
              value={fields.floorAreaUnit || fields.landAreaUnit || 'Sqft'}
              onChange={e => handleChange('floorAreaUnit', e.target.value)}
              disabled={isReadOnly}
            >
              <option>Sqft</option><option>Decimal</option><option>Acre</option><option>Sqm</option>
            </select>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm border-collapse">
            <thead>
              <tr className="bg-[#0a1628] text-white">
                <th className="px-3 py-2.5 text-left font-semibold text-xs">Floor</th>
                {isApartmentFlat && (
                  <th className="px-3 py-2.5 text-left font-semibold text-xs">Basis of Valuation</th>
                )}
                <th className="px-3 py-2.5 text-right font-semibold text-xs">Area ({fields.floorAreaUnit || fields.landAreaUnit || 'Sqft'})</th>
                <th className="px-3 py-2.5 text-right font-semibold text-xs">Rate (&#8377;/{fields.floorAreaUnit || fields.landAreaUnit || 'Sqft'})</th>
                <th className="px-3 py-2.5 text-right font-semibold text-xs">Estimated (&#8377;)</th>
                <th className="px-3 py-2.5 text-center font-semibold text-xs">Life (Yr)</th>
                <th className="px-3 py-2.5 text-center font-semibold text-xs">Age (Yr)</th>
                <th className="px-3 py-2.5 text-center font-semibold text-xs">Dep %</th>
                <th className="px-3 py-2.5 text-right font-semibold text-xs">Net Value (&#8377;)</th>
                {!isReadOnly && <th className="px-3 py-2.5 w-10"></th>}
              </tr>
            </thead>
            <tbody>
              {floorValuations.map((f, idx) => (
                <tr key={f.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#f8f9fa]'}>
                  <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                    <input className={inputCls + ' !py-1.5 text-xs'} value={f.name || ''} onChange={e => updateFloor(f.id, 'name', e.target.value)} disabled={isReadOnly} />
                  </td>
                  {isApartmentFlat && (
                    <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                      <select
                        className={selectCls + ' !py-1 text-xs'}
                        value={f.basisOfValuation || 'Built-up Area'}
                        onChange={e => updateFloor(f.id, 'basisOfValuation', e.target.value)}
                        disabled={isReadOnly}
                      >
                        <option value="Carpet Area">Carpet Area</option>
                        <option value="Built-up Area">Built-up Area</option>
                        <option value="Super Built-up Area">Super Built-up Area</option>
                      </select>
                    </td>
                  )}
                  <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                    <input type="number" min="0" step="any" className={inputCls + ' !py-1.5 text-xs text-right'} value={f.area || ''} onChange={e => updateFloor(f.id, 'area', e.target.value)} onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()} disabled={isReadOnly} placeholder="0" />
                  </td>
                  <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                    <input type="number" min="0" step="any" className={inputCls + ' !py-1.5 text-xs text-right'} value={f.rate || ''} onChange={e => updateFloor(f.id, 'rate', e.target.value)} onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()} disabled={isReadOnly} placeholder="0" />
                  </td>
                  <td className="px-2 py-1.5 border-b border-[#e9ecef] text-right text-xs font-medium text-[#0f2038]">
                    &#8377;{formatIndianCurrency(f.estimated)}
                  </td>
                  <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                    <input type="number" min="0" className={inputCls + ' !py-1.5 text-xs text-center'} value={f.lifeYears || ''} onChange={e => updateFloor(f.id, 'lifeYears', e.target.value)} onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()} disabled={isReadOnly} />
                  </td>
                  <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                    <input type="number" min="0" className={inputCls + ' !py-1.5 text-xs text-center'} value={f.ageYears || ''} onChange={e => updateFloor(f.id, 'ageYears', e.target.value)} onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()} disabled={isReadOnly} />
                  </td>
                  <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                    <input
                      type="number" min="0"
                      className={inputCls + ' !py-1.5 text-xs text-center font-bold text-[#b8860b]'}
                      value={f.depreciationPct !== undefined && f.depreciationPct !== null ? f.depreciationPct : ''}
                      onChange={e => updateFloor(f.id, 'depreciationPct', e.target.value)}
                      onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()}
                      disabled={isReadOnly}
                      placeholder={`${computeDepreciation(parseNum(f.lifeYears), parseNum(f.ageYears))}`}
                    />
                  </td>
                  <td className="px-2 py-1.5 border-b border-[#e9ecef] text-right text-xs font-bold text-[#0f2038]">
                    &#8377;{formatIndianCurrency(f.netValue)}
                  </td>
                  {!isReadOnly && (
                    <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                      <button onClick={() => removeFloor(f.id)} className="text-red-400 hover:text-red-600 text-lg" title="Remove floor">&times;</button>
                    </td>
                  )}
                </tr>
              ))}
              <tr className="bg-[#f0ead6] font-bold">
                <td className="px-3 py-2.5 text-xs" colSpan={isApartmentFlat ? 2 : 1}>TOTAL</td>
                <td className="px-3 py-2.5 text-right text-xs">{formatIndianCurrency(totalPlinthArea)} {fields.floorAreaUnit || fields.landAreaUnit || 'Sqft'}</td>
                <td className="px-3 py-2.5" colSpan={5}></td>
                <td className="px-3 py-2.5 text-right text-xs text-[#0f2038]">&#8377;{formatIndianCurrency(totalBuildingValue)}</td>
                {!isReadOnly && <td></td>}
              </tr>
            </tbody>
          </table>
        </div>
        {!isReadOnly && (
          <button onClick={addFloor} className="mt-3 text-sm text-[#b8860b] hover:text-[#96700a] font-medium flex items-center gap-1">
            <span className="text-lg">+</span> Add Floor
          </button>
        )}
        {isApartmentFlat && (
          <div className="mt-4 pt-3 border-t border-[#e9ecef]">
            <Field label="Recommended Rate and basis for recommendation">
              <input
                className={inputCls}
                value={fields.aptRecommendedRateAndBasis !== undefined ? fields.aptRecommendedRateAndBasis : 'NA'}
                onChange={e => handleChange('aptRecommendedRateAndBasis', e.target.value)}
                disabled={isReadOnly}
                placeholder="Recommended Rate and basis for recommendation (default NA)"
              />
            </Field>
          </div>
        )}
      </Section>

      {/* ── Section 8: Valuation of Land (hidden for Apartment/Flat) ── */}
      {!isApartmentFlat && (
        <Section title="Land Valuation" number={8} id="section-8" defaultOpen={false}>
          <div className="space-y-4">
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Land Area">
                <UnitInput
                  className={inputCls}
                  value={fields.landArea}
                  onChange={val => handleChange('landArea', val)}
                  disabled={isReadOnly}
                  suffix={fields.landAreaUnit || 'Sqft'}
                />
              </Field>
              <Field label="Land Area Unit">
                <select className={selectCls} value={fields.landAreaUnit} onChange={e => handleChange('landAreaUnit', e.target.value)} disabled={isReadOnly}>
                  <option>Sqft</option><option>Decimal</option><option>Acre</option><option>Sqm</option>
                </select>
              </Field>
              <Field label="Current Govt. Approved Rate">
                <UnitInput
                  className={inputCls}
                  value={fields.govtLandRate}
                  onChange={val => handleChange('govtLandRate', val)}
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix={`/${fields.landAreaUnit || 'Sqft'}`}
                />
              </Field>
              <Field label={`Recommended Rate per ${fields.landAreaUnit}`}>
                <UnitInput
                  className={inputCls}
                  value={fields.landRatePerUnit}
                  onChange={val => handleChange('landRatePerUnit', val)}
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix={`/${fields.landAreaUnit || 'Sqft'}`}
                />
              </Field>
              <Field label="Basis for Recommendation" span={2}>
                <input className={inputCls} value={fields.recommendedRateBasis} onChange={e => handleChange('recommendedRateBasis', e.target.value)} disabled={isReadOnly} placeholder="e.g. As per local feedback and market survey" />
              </Field>
            </div>
            <div className="px-4 py-3 rounded-lg bg-[#f0ead6] border border-[#d4c5a9] text-sm font-bold text-[#0f2038]">
              Total Land Value: &#8377; {formatIndianCurrency(landValue)}
            </div>
            <Field label="BUA as per Approvals">
              <input className={inputCls} value={fields.buaAsPerApprovals} onChange={e => handleChange('buaAsPerApprovals', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
        </Section>
      )}

      {/* ── Section 9: Abstract of Valuation ── */}
      <Section title="Abstract of Valuation" number={isApartmentFlat ? 8 : 9} id="section-abstract">
        <div className="space-y-3">
          {isApartmentFlat ? (
            /* Apartment/Flat: single value row */
            <div className="flex items-center justify-between py-2 border-b border-[#e9ecef]">
              <span className="text-sm text-[#495057]">Value of Apartment/Flat (After Depreciation)</span>
              <span className="text-sm font-semibold text-[#0f2038]">&#8377; {formatIndianCurrency(totalBuildingValue)}</span>
            </div>
          ) : (
            /* Land & Building: two value rows */
            [
              { label: 'A. Value of Land', value: landValue },
              { label: 'B. Value of Building (After Depreciation)', value: totalBuildingValue },
            ].map(item => (
              <div key={item.label} className="flex items-center justify-between py-2 border-b border-[#e9ecef]">
                <span className="text-sm text-[#495057]">{item.label}</span>
                <span className="text-sm font-semibold text-[#0f2038]">&#8377; {formatIndianCurrency(item.value)}</span>
              </div>
            ))
          )}
          <div className="flex items-center justify-between py-3 bg-gradient-to-r from-[#f0ead6] to-[#f8f4eb] px-4 rounded-lg border border-[#d4c5a9]">
            <span className="text-sm font-bold text-[#0f2038]">{isApartmentFlat ? 'TOTAL FAIR MARKET VALUE' : 'TOTAL FAIR MARKET VALUE (A + B)'}</span>
            <span className="text-lg font-bold text-[#b8860b]">&#8377; {formatIndianCurrency(totalPropertyValue)}</span>
          </div>
          <p className="text-xs text-[#6c757d] italic pl-1">{rupeesInWords(totalPropertyValue)}</p>

          <div className="flex items-center justify-between py-2 border-b border-[#e9ecef]">
            <div className="flex items-center gap-2">
              <span className="text-sm text-[#495057]">Realizable Value</span>
              <div className="flex items-center gap-1">
                <span className="text-sm text-[#495057]">(</span>
                <input type="number" min="0" className={inputCls + ' !py-1 !px-2 text-xs w-16 text-center'} value={fields.realizablePct} onChange={e => handleChange('realizablePct', e.target.value)} onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()} disabled={isReadOnly} placeholder="90" />
                <span className="text-sm text-[#495057]">%)</span>
              </div>
            </div>
            <span className="text-sm font-semibold text-green-700">&#8377; {formatIndianCurrency(realizableValue)}</span>
          </div>
          <div className="flex items-center justify-between py-2 border-b border-[#e9ecef]">
            <div className="flex items-center gap-2">
              <span className="text-sm text-[#495057]">Distress / Forced Sale Value</span>
              <div className="flex items-center gap-1">
                <span className="text-sm text-[#495057]">(</span>
                <input type="number" min="0" className={inputCls + ' !py-1 !px-2 text-xs w-16 text-center'} value={fields.distressPct} onChange={e => handleChange('distressPct', e.target.value)} onKeyDown={e => ['e', 'E', '+', '-'].includes(e.key) && e.preventDefault()} disabled={isReadOnly} placeholder="80" />
                <span className="text-sm text-[#495057]">%)</span>
              </div>
            </div>
            <span className="text-sm font-semibold text-orange-700">&#8377; {formatIndianCurrency(distressValue)}</span>
          </div>

          <div className="mt-4">
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-5">
              <Field label="Marketability">
                <select className={selectCls} value={fields.marketability} onChange={e => handleChange('marketability', e.target.value)} disabled={isReadOnly}>
                  <option>Excellent</option><option>Very Good</option><option>Good</option><option>Difficult</option>
                </select>
              </Field>
              <Field label="Valuation Result">
                <select className={selectCls} value={fields.valuationResult} onChange={e => handleChange('valuationResult', e.target.value)} disabled={isReadOnly}>
                  <option>Positive</option><option>Negative</option>
                </select>
              </Field>
              <Field label="Replacement Cost / Insurance Value">
                <UnitInput className={inputCls} value={fields.replacementCost} onChange={val => handleChange('replacementCost', val)} disabled={isReadOnly} prefix="Rs." />
              </Field>
              <Field label="Deviations in Property">
                <input className={inputCls} value={fields.deviations} onChange={e => handleChange('deviations', e.target.value)} disabled={isReadOnly} placeholder="NA" />
              </Field>
            </div>
          </div>

          {/* Govt. Guideline Valuation Breakdown */}
          <div className="mt-4 p-4 bg-[#f8fafc] rounded-xl border border-[#cbd5e1]">
            <div className="flex items-center justify-between mb-3">
              <p className="text-xs font-bold text-[#1e293b] uppercase tracking-wider flex items-center gap-1.5">
                <span>Govt. Guideline Valuation Breakdown</span>
                <span className="text-[10px] font-normal text-[#64748b] bg-slate-200 px-2 py-0.5 rounded">
                  {isApartmentFlat ? 'Undivided Land Share & Flat / Building' : 'Land & Building'}
                </span>
              </p>
              {computedGuidelineTotal > 0 && (
                <span className="text-xs font-bold text-[#b8860b]">
                  Total: &#8377; {formatIndianCurrency(computedGuidelineTotal)}
                </span>
              )}
            </div>

            {!isApartmentFlat ? (
              <div className="space-y-3">
                {/* Land Guideline */}
                <div className="p-3 bg-white rounded-lg border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-[#334155] mb-2">1. Land Guideline Value (Area &times; Rate)</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <Field label="Land Area">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineLandArea}
                        onChange={val => handleChange('guidelineLandArea', val)}
                        disabled={isReadOnly}
                        suffix={fields.landAreaUnit || 'Sqft'}
                      />
                    </Field>
                    <Field label="Govt. Land Rate">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineLandRate}
                        onChange={val => handleChange('guidelineLandRate', val)}
                        disabled={isReadOnly}
                        prefix="Rs."
                        suffix={`/${fields.landAreaUnit || 'Sqft'}`}
                      />
                    </Field>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Land Guideline Value</label>
                      <div className="py-2 px-3 bg-slate-50 rounded border border-slate-200 text-xs font-bold text-[#0f2038]">
                        &#8377; {formatIndianCurrency(guidelineLandVal)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Building Guideline */}
                <div className="p-3 bg-white rounded-lg border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-[#334155] mb-2">2. Building Guideline Value (Built-up Area &times; Rate)</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <Field label="Built-up Area">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineBuildingBua}
                        onChange={val => handleChange('guidelineBuildingBua', val)}
                        disabled={isReadOnly}
                        suffix={fields.floorAreaUnit || 'Sqft'}
                      />
                    </Field>
                    <Field label="Govt. Building Rate">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineBuildingRate}
                        onChange={val => handleChange('guidelineBuildingRate', val)}
                        disabled={isReadOnly}
                        prefix="Rs."
                        suffix={`/${fields.floorAreaUnit || 'Sqft'}`}
                      />
                    </Field>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Building Guideline Value</label>
                      <div className="py-2 px-3 bg-slate-50 rounded border border-slate-200 text-xs font-bold text-[#0f2038]">
                        &#8377; {formatIndianCurrency(guidelineBldgVal)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-3">
                {/* UDS Guideline */}
                <div className="p-3 bg-white rounded-lg border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-[#334155] mb-2">1. Undivided Land Share (UDS) Guideline Value (Area &times; Rate)</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <Field label="UDS Area">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineUdsArea}
                        onChange={val => handleChange('guidelineUdsArea', val)}
                        disabled={isReadOnly}
                        suffix={fields.landAreaUnit || 'Sqft'}
                      />
                    </Field>
                    <Field label="Govt. UDS Rate">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineUdsRate}
                        onChange={val => handleChange('guidelineUdsRate', val)}
                        disabled={isReadOnly}
                        prefix="Rs."
                        suffix={`/${fields.landAreaUnit || 'Sqft'}`}
                      />
                    </Field>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">UDS Guideline Value</label>
                      <div className="py-2 px-3 bg-slate-50 rounded border border-slate-200 text-xs font-bold text-[#0f2038]">
                        &#8377; {formatIndianCurrency(guidelineUdsVal)}
                      </div>
                    </div>
                  </div>
                </div>

                {/* Flat / Building Guideline */}
                <div className="p-3 bg-white rounded-lg border border-[#e2e8f0]">
                  <p className="text-xs font-semibold text-[#334155] mb-2">2. Flat / Building Guideline Value (Built-up Area &times; Rate)</p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3 items-end">
                    <Field label="Built-up Area">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineFlatBua}
                        onChange={val => handleChange('guidelineFlatBua', val)}
                        disabled={isReadOnly}
                        suffix={fields.floorAreaUnit || 'Sqft'}
                      />
                    </Field>
                    <Field label="Govt. Flat Rate">
                      <UnitInput
                        className={inputCls}
                        value={fields.guidelineFlatRate}
                        onChange={val => handleChange('guidelineFlatRate', val)}
                        disabled={isReadOnly}
                        prefix="Rs."
                        suffix={`/${fields.floorAreaUnit || 'Sqft'}`}
                      />
                    </Field>
                    <div>
                      <label className="block text-xs font-semibold text-gray-600 mb-1">Flat Guideline Value</label>
                      <div className="py-2 px-3 bg-slate-50 rounded border border-slate-200 text-xs font-bold text-[#0f2038]">
                        &#8377; {formatIndianCurrency(guidelineFlatVal)}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Total Guideline Value Summary */}
            <div className="mt-3 p-3 bg-gradient-to-r from-[#f0ead6] to-[#fdfcf8] rounded-lg border border-[#d4c5a9] flex flex-col md:flex-row md:items-center justify-between gap-2">
              <div>
                <span className="text-xs font-bold text-[#0f2038] uppercase">
                  Total Govt. / Guideline Value {computedGuidelineTotal > 0 ? `(${isApartmentFlat ? 'UDS + Flat' : 'Land + Building'})` : ''}
                </span>
                {computedGuidelineTotal > 0 && (
                  <p className="text-[11px] text-[#6c757d] italic">{rupeesInWords(computedGuidelineTotal)}</p>
                )}
              </div>
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-[#b8860b]">
                  &#8377; {formatIndianCurrency(computedGuidelineTotal > 0 ? computedGuidelineTotal : parseNum(fields.guidelineValue))}
                </span>
              </div>
            </div>
          </div>
        </div>
      </Section>

      {/* ── Section 10: Remarks ── */}
      <Section title="Remarks" number={isApartmentFlat ? 9 : 10} id="section-remarks" defaultOpen={false}>
        <div className="space-y-4">
          <Field label="Demarcation" span={2}>
            <textarea className={inputCls + ' resize-none'} rows={2} value={fields.demarcation} onChange={e => handleChange('demarcation', e.target.value)} disabled={isReadOnly} placeholder="Demarcation details..." />
          </Field>
          <Field label="Possession" span={2}>
            <input className={inputCls} value={fields.possession} onChange={e => handleChange('possession', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Remarks / Observations" span={2}>
            <textarea className={inputCls + ' resize-none'} rows={4} value={fields.remarks} onChange={e => handleChange('remarks', e.target.value)} disabled={isReadOnly} placeholder="Detailed remarks about the property..." />
          </Field>
        </div>
      </Section>

      {/* ── Section 11: Declaration ── */}
      <Section title="Declaration" number={isApartmentFlat ? 10 : 11} id="section-declaration" defaultOpen={false}>
        <div className="space-y-4">
          <Field label="Name of Representative who Inspected">
            <input
              className={inputCls}
              value={fields.representativeName}
              onChange={e => handleChange('representativeName', e.target.value)}
              disabled={isReadOnly}
              placeholder={firstFieldAgentVisit.engineerName ? `e.g. ${firstFieldAgentVisit.engineerName}` : 'e.g. Dinesh Das'}
            />
          </Field>

          {/* Declaration Box */}
          <div className="p-4 bg-[#f8fafc] rounded-xl border border-[#cbd5e1] text-xs leading-relaxed text-[#334155]">
            <p className="font-bold text-sm text-[#0f2038] mb-2">Declaration</p>
            <p className="mb-2">I hereby declare that:</p>
            <ul className="space-y-1.5 list-disc pl-5 text-justify">
              <li>
                I have deputed my representative{' '}
                <strong>{(fields.representativeName || firstFieldAgentVisit.engineerName) ? `Mr. ${fields.representativeName || firstFieldAgentVisit.engineerName}` : '______'}</strong> to inspect the property on{' '}
                <strong>{fmtDate(fields.dateOfInspection)}</strong>.
              </li>
              <li>
                I have no direct or indirect interest in the property valued.
              </li>
              <li>
                The information furnished is true and correct to the best of my knowledge and belief.
              </li>
            </ul>
          </div>
        </div>
      </Section>

      {/* ── Section 12: Valuation Certificate ── */}
      <Section title="Valuation Certificate" number={isApartmentFlat ? 11 : 12} id="section-certificate" defaultOpen={false}>
        <div className="bg-[#fdfcf8] border border-[#d4c5a9] rounded-xl p-6 text-sm leading-relaxed text-[#333]">
          <p className="text-center font-bold text-base mb-4 underline">VALUATION CERTIFICATE</p>
          <p className="mb-3 text-justify">
            This is to certify that the undersigned has personally inspected the property belonging to
            <strong> {fields.ownerName || '________'}</strong> situated at
            <strong> {fields.annexureEnabled && fields.annexures.length > 0 ? `address as provided in Annexure ${(fields.annexures.find(a => a.parsedData) || fields.annexures[0]).label}` : (getFullAddress() || '________')}</strong> on
            <strong> {fmtDate(fields.dateOfInspection) || '________'}</strong> and after careful examination and consideration
            of all relevant factors, the Fair Market Value of the said property is assessed as under:
          </p>
          <div className="space-y-2 my-4 pl-4 border-l-4 border-[#b8860b]">
            <p><strong>Fair Market Value:</strong> &#8377; {formatIndianCurrency(totalPropertyValue)} ({rupeesInWords(totalPropertyValue)})</p>
            <p><strong>Realizable Value ({fields.realizablePct || '90'}%):</strong> &#8377; {formatIndianCurrency(realizableValue)} ({rupeesInWords(realizableValue)})</p>
            <p><strong>Distress Sale Value ({fields.distressPct || '80'}%):</strong> &#8377; {formatIndianCurrency(distressValue)} ({rupeesInWords(distressValue)})</p>
          </div>
          <div className="text-right mt-8">
            <p className="font-bold">Er. Satyajit Mohanty</p>
            <p className="text-xs text-[#6c757d]">B.E.(Civil), M.Tech (Structural)</p>
            <p className="text-xs text-[#6c757d]">Registered Valuer &mdash; IBBI/RV/02/2019/10594</p>
            <p className="text-xs text-[#6c757d]">S MOHANTY ASSOCIATES, Bhubaneswar</p>
          </div>
        </div>
      </Section>

      {uploadError && (
        <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
          ⚠️ {uploadError}
        </div>
      )}

      {(!isReadOnly || (Array.isArray(fields.documentImages) && fields.documentImages.length > 0)) && (
        <DocumentsSection
          documentImages={fields.documentImages || []}
          documentImageNames={fields.documentImageNames || []}
          isReadOnly={isReadOnly}
          uploading={uploading}
          onUploadDocument={handleDocumentUpload}
          onRemoveDocument={handleDocumentRemove}
          onDocumentNameChange={handleDocumentNameChange}
          onReorderDocuments={handleDocumentReorder}
          sectionNumber={isApartmentFlat ? 12 : 13}
          sectionId="sec-documents"
          title="Documents"
          defaultOpen={false}
        />
      )}

      {(!isReadOnly || [
        ...(fields.locationMapImages || (fields.locationMapImage ? [fields.locationMapImage] : [])),
        ...(fields.mouzaMapImages || (fields.mouzaMapImage ? [fields.mouzaMapImage] : [])),
        ...(fields.sketchMapImages || []),
        ...(fields.cadastralMapImages || (fields.cadastralMapImage ? [fields.cadastralMapImage] : [])),
        ...(fields.bdaMapImages || []),
      ].length > 0) && (
        <MapsSection
          locationMapImages={fields.locationMapImages || (fields.locationMapImage ? [fields.locationMapImage] : [])}
          mouzaMapImages={fields.mouzaMapImages || (fields.mouzaMapImage ? [fields.mouzaMapImage] : [])}
          sketchMapImages={fields.sketchMapImages || []}
          cadastralMapImages={fields.cadastralMapImages || (fields.cadastralMapImage ? [fields.cadastralMapImage] : [])}
          bdaMapImages={fields.bdaMapImages || []}
          latitude={fields.latitude || ''}
          longitude={fields.longitude || ''}
          propertyAddress={getFullAddress()}
          technicalAddress={cleanAddressForMap(getFullAddress())}
          isReadOnly={isReadOnly}
          uploading={uploading}
          onLatitudeChange={(val) => handleChange('latitude', val)}
          onLongitudeChange={(val) => handleChange('longitude', val)}
          onLocationMapUpload={handleLocationMapUpload}
          onLocationMapRemove={handleLocationMapRemove}
          onReorderLocationMap={handleLocationMapReorder}
          onMouzaMapUpload={handleMouzaMapUpload}
          onMouzaMapRemove={handleMouzaMapRemove}
          onReorderMouzaMap={handleMouzaMapReorder}
          onSketchMapUpload={handleSketchMapUpload}
          onSketchMapRemove={handleSketchMapRemove}
          onReorderSketchMap={handleSketchMapReorder}
          onCadastralMapUpload={handleCadastralMapUpload}
          onCadastralMapRemove={handleCadastralMapRemove}
          onReorderCadastralMap={handleCadastralMapReorder}
          onBdaMapUpload={handleBdaMapUpload}
          onBdaMapRemove={handleBdaMapRemove}
          onReorderBdaMap={handleBdaMapReorder}
          sectionNumber={isApartmentFlat ? 13 : 14}
          sectionId="section-maps"
          title="Maps"
          defaultOpen={false}
        />
      )}

      {(!isReadOnly || (Array.isArray(fields.propertyImages) && fields.propertyImages.length > 0)) && (
        <BasePhotographsSection
          propertyImages={fields.propertyImages || []}
          propertyImageNames={fields.propertyImageNames || []}
          isReadOnly={isReadOnly}
          uploading={uploading}
          bucketCount={bucketImages?.length || 0}
          onImageNameChange={(idx: number, name: string) => {
            const updatedNames = [...(fields.propertyImageNames || [])];
            while (updatedNames.length <= idx) {
              updatedNames.push('');
            }
            updatedNames[idx] = name;
            handleChange('propertyImageNames', updatedNames);
          }}
          onRemoveImage={removeImage}
          onReorderImages={(newImages: string[], newNames: string[]) => {
            handleChange('propertyImages', newImages);
            handleChange('propertyImageNames', newNames);
          }}
          onUploadImages={(e: React.ChangeEvent<HTMLInputElement>) => handleFileUpload(e, 'propertyImages')}
          onOpenBucketPicker={openBucketPicker}
          sectionNumber={isApartmentFlat ? 14 : 15}
          sectionId="section-photographs"
          title="Property Photographs"
        />
      )}

      {/* ── Section 16: Annexures (Always available) ── */}
      <Section title="Annexures" number={isApartmentFlat ? 15 : 16} id="section-annexures" defaultOpen={true}>
        <div className="space-y-4">
          {/* Info banner */}
          <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-gradient-to-r from-[#0a1628]/5 to-[#b8860b]/5 border border-[#b8860b]/20">
            <svg className="w-5 h-5 text-[#b8860b] shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
            <p className="text-xs text-[#495057]">
              Upload detailed property address schedules, khasra details, or other annexure data in Excel format (.xlsx, .xls, .csv).
            </p>
          </div>

          {/* Annexure Cards */}
          {fields.annexures.map((annexure) => (
            <div key={annexure.id} className="rounded-xl border border-[#dee2e6] overflow-hidden">
              {/* Annexure header */}
              <div className="flex items-center justify-between px-5 py-3 bg-gradient-to-r from-[#162d4a] to-[#1e3a5f]">
                <div className="flex items-center gap-2">
                  <span className="w-7 h-7 rounded-lg bg-[#b8860b] flex items-center justify-center text-xs font-bold text-white">{annexure.label}</span>
                  <span className="text-sm font-semibold text-white">Annexure {annexure.label}</span>
                </div>
                {!isReadOnly && (
                  <button
                    type="button"
                    onClick={() => removeAnnexure(annexure.id)}
                    className="text-red-300 hover:text-red-100 hover:bg-red-500/20 p-1 rounded-lg transition-colors"
                    title="Remove this annexure"
                  >
                    <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
                  </button>
                )}
              </div>
              {/* Annexure body */}
              <div className="p-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#495057] uppercase tracking-wider mb-1.5">Annexure Title / Heading</label>
                  <input
                    type="text"
                    value={annexure.title || ''}
                    onChange={e => updateAnnexureTitle(annexure.id, e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. Schedule of Property Details"
                    className={inputCls}
                  />
                </div>
                <label className="block text-xs font-semibold text-[#495057] uppercase tracking-wider">Excel Upload</label>
                {annexure.excelFileUrl ? (
                  <div className="flex items-center gap-3 px-4 py-3 rounded-lg bg-green-50 border border-green-200">
                    <svg className="w-8 h-8 text-green-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M9 12h6m-6 4h6m2 5H7a2 2 0 01-2-2V5a2 2 0 012-2h5.586a1 1 0 01.707.293l5.414 5.414a1 1 0 01.293.707V19a2 2 0 01-2 2z" /></svg>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-semibold text-green-800 truncate">{annexure.excelFileName}</p>
                      <a href={annexure.excelFileUrl} target="_blank" rel="noopener noreferrer" className="text-xs text-green-600 hover:underline">
                        Download / View file &#x2197;
                      </a>
                    </div>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={() => removeAnnexureFile(annexure.id)}
                        className="px-2 py-1 rounded text-xs font-medium bg-red-100 text-red-700 hover:bg-red-200 transition-colors"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                ) : (
                  !isReadOnly && (
                    <label className="flex flex-col items-center justify-center gap-2 px-6 py-8 rounded-xl border-2 border-dashed border-[#b8860b]/30 bg-[#fffaf0] cursor-pointer hover:bg-[#fff5e0] hover:border-[#b8860b]/50 transition-all group">
                      <svg className="w-10 h-10 text-[#b8860b]/40 group-hover:text-[#b8860b]/70 transition-colors" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.9M15 13l-3-3m0 0l-3 3m3-3v12" /></svg>
                      <span className="text-sm font-medium text-[#b8860b]">
                        {uploading ? 'Uploading...' : 'Click to upload Excel file'}
                      </span>
                      <span className="text-[10px] text-[#999]">Supports .xlsx, .xls, .csv (max 10MB)</span>
                      <input
                        type="file"
                        accept=".xlsx,.xls,.csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet,application/vnd.ms-excel,text/csv"
                        className="hidden"
                        onChange={e => handleAnnexureUpload(annexure.id, e)}
                        disabled={!!uploading}
                      />
                    </label>
                  )
                )}
              </div>
            </div>
          ))}

          {/* Add Annexure button */}
          {!isReadOnly && (
            <button onClick={addAnnexure} className="mt-1 text-sm text-[#b8860b] hover:text-[#96700a] font-medium flex items-center gap-1">
              <span className="text-lg">+</span> Add Annexure
            </button>
          )}
        </div>
      </Section>

      </>)}

      {/* Status Message */}
      {message && (
        <div className={`p-4 rounded-xl text-sm font-medium ${message.type === 'success' ? 'bg-green-50 text-green-700 border border-green-200' : 'bg-red-50 text-red-700 border border-red-200'}`}>
          {message.text}
        </div>
      )}

      {/* ── Action Buttons ── */}
      <div className="p-3 sm:p-4 bg-[#556B2F] border-2 border-[#3F5021] rounded-2xl shadow-xl flex flex-wrap items-center justify-between gap-3 sticky bottom-3 z-30">
        {status === 'COMPLETED' && (
          <div className="w-full p-4 rounded-xl bg-green-50 border border-green-200 text-green-800 font-bold flex items-center gap-2">
            <span>&#x2705;</span> Verified and Completed (Pushed to storage for client download)
          </div>
        )}

        {status === 'MANAGER_REVIEW' && userRole === 'REPORT_EMPLOYEE' && (
          <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 font-semibold mb-2">
            <span>&#x23F3; Currently Under Manager Review.</span>
            <button
              onClick={handleCancelSubmission}
              disabled={loading}
              className="px-4 py-2 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg text-xs font-bold transition-colors"
            >
              &#x21A9;&#xFE0F; Cancel Submission (Pull back to Draft)
            </button>
          </div>
        )}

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

        <div className="flex flex-wrap items-center gap-3">
          {!isReadOnly && (
            <>
              <button
                onClick={handleSaveDraft}
                disabled={loading}
                className="px-6 py-2.5 rounded-full bg-white border-2 border-[#b8860b] text-[#b8860b] font-bold text-sm hover:bg-amber-50 transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm"
              >
                {loading ? '\u23F3 Saving...' : '\uD83D\uDCBE Save Draft'}
              </button>
              {userRole === 'REPORT_EMPLOYEE' && (
                <button
                  onClick={handleSubmit}
                  disabled={loading}
                  className="px-6 py-2.5 rounded-full bg-[#1e3a5f] text-white font-bold text-sm hover:bg-[#0f2038] shadow-md hover:shadow-lg transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  {loading ? '\u23F3 Submitting...' : '\uD83D\uDCE4 Submit to Manager'}
                </button>
              )}
            </>
          )}

          <button
            onClick={handlePreviewPDF}
            disabled={loading}
            className="px-6 py-2.5 rounded-full bg-white border border-gray-300 text-gray-800 font-bold text-sm hover:bg-gray-100 transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm"
          >
            &#x1F441;&#xFE0F; Preview PDF
          </button>

          <button
            onClick={handleDownloadPDF}
            disabled={loading}
            className="px-6 py-2.5 rounded-full bg-white border border-gray-300 text-gray-800 font-bold text-sm hover:bg-gray-100 transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm"
          >
            &#x1F4E5; Download PDF
          </button>

          {status === 'MANAGER_REVIEW' && isManagerOrOwner && (
            <>
              <button
                onClick={handleReworkClick}
                disabled={loading}
                className="px-6 py-2.5 rounded-full border-2 border-red-500 text-red-600 font-bold text-sm hover:bg-red-50 transition-all disabled:opacity-50 flex items-center gap-2"
              >
                &#x274C; Send for Rework
              </button>
              <button
                onClick={handleFinalize}
                disabled={loading}
                className="px-6 py-2.5 rounded-full bg-green-600 text-white font-bold text-sm hover:bg-green-700 shadow-md hover:shadow-lg transition-all disabled:opacity-50 flex items-center gap-2"
              >
                &#x2705; Finalize & Share to Client
              </button>
            </>
          )}
        </div>
      </div>

      {/* Rework Modal */}
      {showReworkModal && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden flex flex-col">
            <div className="p-6 border-b border-[#e9ecef] bg-[#f8f9fa]">
              <h2 className="text-xl font-bold text-[#0f2038]" style={{ fontFamily: 'var(--font-heading)' }}>
                Send for Rework
              </h2>
              <p className="text-xs text-[#6c757d] mt-1">Please provide specific feedback for the report analyst.</p>
            </div>
            <div className="p-6">
              <textarea
                value={reworkComment}
                onChange={(e) => setReworkComment(e.target.value)}
                placeholder="List the changes required..."
                className="w-full min-h-[150px] p-4 text-sm rounded-xl border border-[#dee2e6] bg-[#f8f9fa] focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500 resize-y"
                autoFocus
              />
            </div>
            <div className="p-4 border-t border-[#e9ecef] bg-[#f8f9fa] flex justify-end gap-3">
              <button
                onClick={() => { setShowReworkModal(false); setReworkComment(''); }}
                className="px-5 py-2.5 rounded-xl border border-[#dee2e6] text-sm font-semibold text-[#495057] hover:bg-white transition-colors"
                disabled={loading}
              >
                Cancel
              </button>
              <button
                onClick={submitRework}
                disabled={loading || !reworkComment.trim()}
                className="px-5 py-2.5 rounded-xl bg-red-600 text-white text-sm font-bold hover:bg-red-700 transition-colors disabled:opacity-50"
              >
                {loading ? 'Sending...' : 'Confirm Rework'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Bucket Picker Modal */}
      {bucketPickerOpen && (
        <div className="fixed inset-0 z-[110] flex items-center justify-center bg-black/60 backdrop-blur-sm p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl max-h-[90vh] overflow-hidden flex flex-col animate-fade-in-up">
            <div className="p-5 border-b border-[#e9ecef] bg-[#f8f9fa] flex items-center justify-between">
              <div>
                <h2 className="text-xl font-bold text-[#0f2038] flex items-center gap-2" style={{ fontFamily: 'var(--font-heading)' }}>
                  📸 Pick from Photo Bucket
                </h2>
                <p className="text-xs text-[#6c757d] mt-1">
                  Select one or more inspection photos to add to the valuation report
                </p>
              </div>
              <button
                onClick={() => setBucketPickerOpen(false)}
                className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-gray-200 text-gray-500 transition-colors"
              >
                ✕
              </button>
            </div>
            
            <div className="flex-1 overflow-y-auto p-6 bg-gray-50">
              {localBucketImages && localBucketImages.length > 0 ? (
                (() => {
                  const uniqueAgentIds = Array.from(new Set(localBucketImages.map(img => img.employee?.employeeId || img.employee?.name || 'Agent').filter(Boolean)));
                  const displayedImages = bucketPickerAgent
                    ? localBucketImages.filter(img => (img.employee?.employeeId === bucketPickerAgent || img.employee?.name === bucketPickerAgent))
                    : localBucketImages;

                  return (
                    <div className="space-y-4">
                      {/* Agent Filter Header (if multiple agents exist) */}
                      {uniqueAgentIds.length > 1 && (
                        <div className="flex flex-wrap items-center gap-2 pb-2 border-b border-gray-200">
                          <button
                            type="button"
                            onClick={() => setBucketPickerAgent(null)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                              bucketPickerAgent === null
                                ? 'bg-[#1e3a5f] text-white shadow-xs'
                                : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-100'
                            }`}
                          >
                            All Photos ({localBucketImages.length})
                          </button>
                          {uniqueAgentIds.map(agentId => {
                            const agentImgs = localBucketImages.filter(img => (img.employee?.employeeId === agentId || img.employee?.name === agentId));
                            const agentName = agentImgs[0]?.employee?.name || agentId;
                            const isSelected = bucketPickerAgent === agentId;
                            return (
                              <button
                                key={agentId}
                                type="button"
                                onClick={() => setBucketPickerAgent(agentId)}
                                className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all flex items-center gap-1.5 ${
                                  isSelected
                                    ? 'bg-[#1e3a5f] text-white shadow-xs'
                                    : 'bg-white border border-gray-300 text-gray-700 hover:bg-gray-100'
                                }`}
                              >
                                <span>👤 {agentName}</span>
                                <span className="text-[10px] opacity-75">({agentImgs.length})</span>
                              </button>
                            );
                          })}
                        </div>
                      )}

                      {/* Photo Grid */}
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                        {displayedImages.map((img) => {
                          const isSelected = bucketSelected.has(img.id);
                          return (
                            <div
                              key={img.id}
                              onClick={() => toggleBucketImage(img.id)}
                              className={`relative group bg-white rounded-xl border-2 overflow-hidden cursor-pointer transition-all ${
                                isSelected ? 'border-[#1e3a5f] shadow-md scale-[0.98]' : 'border-gray-200 hover:border-gray-300 shadow-xs'
                              }`}
                            >
                              <div className="aspect-square bg-gray-100 flex flex-col items-center justify-center overflow-hidden relative">
                                <img
                                  src={img.url || ''}
                                  alt={img.fileName || 'Bucket image'}
                                  className="w-full h-full object-cover"
                                  loading="lazy"
                                  onError={() => {
                                    // Automatically remove dead photo from state & purge from DB silently
                                    setLocalBucketImages(prev => prev.filter(i => i.id !== img.id));
                                    deleteBucketImage(img.id).catch(() => {});
                                  }}
                                />
                              </div>
                              <div className="p-2 border-t border-gray-100 bg-white">
                                <p className="text-[10px] font-bold text-[#0f2038] truncate">{img.employee?.name || 'Field Agent'}</p>
                                <p className="text-[9px] text-[#6c757d]">
                                  {img.createdAt ? new Date(img.createdAt).toLocaleDateString() : ''}
                                </p>
                              </div>
                              {isSelected && (
                                <div className="absolute top-2 right-2 w-6 h-6 bg-[#1e3a5f] text-white rounded-full flex items-center justify-center shadow-sm text-xs font-bold">
                                  ✓
                                </div>
                              )}
                              {!isSelected && (
                                <div className="absolute top-2 right-2 w-6 h-6 bg-black/20 border-2 border-white/50 text-white rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity animate-fade-in" />
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleDeleteBucketImage(img);
                                }}
                                className="absolute top-2 left-2 w-6 h-6 bg-red-600 text-white rounded-full flex items-center justify-center text-xs font-bold opacity-80 group-hover:opacity-100 transition-opacity hover:bg-red-700 shadow-sm"
                                title="Delete from bucket"
                              >
                                🗑️
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  );
                })()
              ) : (
                <div className="text-center py-12">
                  <div className="text-4xl mb-3">📷</div>
                  <p className="text-sm font-medium text-[#6c757d]">No photos in the bucket yet.</p>
                  <p className="text-xs text-[#adb5bd] mt-1">Field engineers or editors can upload photos to this project bucket.</p>
                </div>
              )}
            </div>

            <div className="p-4 border-t border-[#e9ecef] bg-white flex justify-end gap-3">
              <button
                onClick={() => setBucketPickerOpen(false)}
                className="px-5 py-2.5 rounded-xl border border-[#dee2e6] text-sm font-semibold text-[#495057] hover:bg-gray-50 transition-colors"
              >
                Cancel
              </button>
              <button
                onClick={handleBucketConfirm}
                disabled={bucketSelected.size === 0}
                className="px-5 py-2.5 rounded-xl bg-[#1e3a5f] text-white text-sm font-bold hover:bg-[#0f2038] transition-colors disabled:opacity-50 flex items-center gap-2"
              >
                Add Selected ({bucketSelected.size})
              </button>
            </div>
          </div>
        </div>
      )}
    </div>

    {!aiAssistEnabled && <FloatingNavigator isApartmentFlat={isApartmentFlat} annexureEnabled={fields.annexureEnabled || fields.legalAnnexureEnabled} />}

    {/* ── AI Assist Sidebar (hidden until NEXT_PUBLIC_AI_ASSIST_ENABLED=true) ── */}
    {aiAssistEnabled && (
      <>
        <div className="hidden lg:block w-[340px] shrink-0">
          <AiAssistPanel
            fields={fields}
            onAcceptSuggestion={handleAiAcceptSuggestion}
            onAcceptFloorSuggestion={handleAiAcceptFloorSuggestion}
            onAcceptAll={handleAiAcceptAll}
            isReadOnly={isReadOnly}
          />
        </div>
        <div className="lg:hidden">
          <AiAssistPanel
            fields={fields}
            onAcceptSuggestion={handleAiAcceptSuggestion}
            onAcceptFloorSuggestion={handleAiAcceptFloorSuggestion}
            onAcceptAll={handleAiAcceptAll}
            isReadOnly={isReadOnly}
          />
        </div>
      </>
    )}
    </div>
  );
}

