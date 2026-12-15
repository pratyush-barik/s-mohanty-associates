'use client';

import { sanitizeFilenameCode } from '@/lib/utils';

import { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import Image from 'next/image';
import {
  Plus,
  Trash2,
  Lock,
  Search,
  ChevronDown,
  Sparkles,
  ExternalLink,
  MapPin,
  Upload,
} from 'lucide-react';

import { saveReportDraft } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import { BANK_FIS_LIST } from '../../constants';
import {
  SignatureStampControl,
  getEarliestFieldVisit,
  BankReportHeader,
  FloatingNavigator,
  ReportActionBar,
  Field,
  Section,
  BaseDateInput,
  BasePhotographsSection,
  BasePhotoBucketModal,
  formatReportDate,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  resolveReportService,
  resolveReportSubject,
} from '../BaseBankReportComponents';

import {
  sanitizePositiveFloat,
  sanitizePositiveInt,
  sanitizePercentage,
  parseSafeFloat,
  multiplyExactDecimals,
  sumDecimals,
  calculatePercentageValue,
} from '@/lib/bank-input-constraints';

import { PDFSuryodayRenderer } from '@/lib/banks/pdf-suryoday-renderer';
import { formatIndianCurrency } from '@/lib/numberToWords';

interface BuildingRow {
  id: string;
  floor: string;
  area: string;
  rate: string;
  stage: string;
  stageEditOn?: boolean;
  buildingValue?: string;
  buildingValueEditOn?: boolean;
}

interface ScheduleRow {
  activity: string;
  proposed: string;
  proposedEditOn?: boolean;
  completed: string;
  done?: boolean;
  progress: string;
  progressEditOn?: boolean;
  recommend: string;
  recommendEditOn?: boolean;
}

type SuryodayPrefillEmployee = string | { name?: string; fullName?: string; full_name?: string };

interface SuryodayPrefillData {
  ownerName?: string;
  ownerAddress?: string;
  propertyAddress?: string;
  propertyType?: string;
  purpose?: string;
  contactName?: string;
  contactPhone?: string;
  contactEmail?: string;
  fieldEmployees?: SuryodayPrefillEmployee[];
  firstFieldAgentName?: string;
  reportEmployeeName?: string;
  organizationNameAndRegNo?: string;
  organizationDetails?: string;
  firmDetails?: string;
  applicantName?: string;
  city?: string;
  organizationCity?: string;
  pinCode?: string;
  pincode?: string;
  nearestLandmark?: string;
  latitude?: string | number;
  longitude?: string | number;
  plotArea?: string;
  boundaryEast?: string;
  boundaryWest?: string;
  boundaryNorth?: string;
  boundarySouth?: string;
}

type SuryodayFormValue =
  | string
  | number
  | boolean
  | string[]
  | ScheduleRow[]
  | BuildingRow[]
  | null
  | undefined;

interface SuryodayFormState {
  [key: string]: SuryodayFormValue;
  refNo?: string;
  bankName?: string;
  bankNameEditOn?: boolean;
  bankNameCustomMode?: boolean;
  bankNameCustom?: string;
  organizationNameAndRegNo?: string;
  organizationNameEditOn?: boolean;
  applicationNo?: string;
  applicationNoNA?: boolean;
  dateOfInspection?: string;
  dateOfReport?: string;
  dateOfReportEditOn?: boolean;
  sameAsDateOfInspection?: boolean;
  customerFullName?: string;
  customerPhone?: string;
  customerName?: string;
  currentOwner?: string;
  currentOwnerSameAsCustomer?: boolean;
  currentOwnerEditOn?: boolean;
  proposedOwner?: string;
  proposedOwnerSameAsCurrentOwner?: boolean;
  proposedOwnerEditOn?: boolean;
  propertyAddressDocs?: string;
  propertyAddressInspectionText?: string;
  propertyInspectionPin?: string;
  addressInspectionSameAsDocs?: boolean;
  addressInspectionEditOn?: boolean;
  propertyAddressInspection?: string;
  landmark?: string;
  landmarkNA?: boolean;
  latitude?: string;
  longitude?: string;
  latLong?: string;
  identifiedThroughName?: string;
  identifiedThroughPhone?: string;
  identifiedThroughRelationship?: string;
  identifiedThroughSelfCustomer?: boolean;
  identifiedThroughEditOn?: boolean;
  propertyIdentifiedThrough?: string;
  occupiedBy?: string;
  occupiedSince?: string;
  occupiedSinceNA?: boolean;
  withinLimitationOf?: string;
  habitationVicinity?: string;
  classificationLocality?: string;
  approachRoadCondition?: string;
  amenitiesAvailability?: string;
  propertyDescription?: string;
  propertyType?: string;
  propertyUsage?: string;
  propertyUsageSameAsType?: boolean;
  propertyUsageEditOn?: boolean;
  boundaryEastSite?: string;
  boundaryWestSite?: string;
  boundaryNorthSite?: string;
  boundarySouthSite?: string;
  boundaryEastDeed?: string;
  boundaryWestDeed?: string;
  boundaryNorthDeed?: string;
  boundarySouthDeed?: string;
  boundaryEastSameAsSite?: boolean;
  boundaryWestSameAsSite?: boolean;
  boundaryNorthSameAsSite?: boolean;
  boundarySouthSameAsSite?: boolean;
  boundaryEastDeedEditOn?: boolean;
  boundaryWestDeedEditOn?: boolean;
  boundaryNorthDeedEditOn?: boolean;
  boundarySouthDeedEditOn?: boolean;
  plotDemarcated?: string;
  boundaryRemark?: string;
  boundaryRemarkNA?: boolean;
  boundaryRemarkEditOn?: boolean;
  ownershipType?: string;
  typeOfStructure?: string;
  typeOfStructureNA?: boolean;
  noOfFloorsSite?: string;
  noOfFloorsPlan?: string;
  noOfFloorsPlanNotProvided?: boolean;
  noOfFloorsPlanNA?: boolean;
  noOfFloorsSiteAndPlan?: string;
  noOfWings?: string;
  noOfWingsNA?: boolean;
  noOfFlatsPerFloor?: string;
  noOfFlatsPerFloorNA?: boolean;
  noOfLifts?: string;
  noOfLiftsNA?: boolean;
  constructionProgress?: string;
  constructionProgressEditOn?: boolean;
  constructionRecommend?: string;
  constructionRecommendEditOn?: boolean;
  ageOfProperty?: string;
  ageOfPropertyNA?: boolean;
  futureLife?: string;
  futureLifeNA?: boolean;
  futureLifeEditOn?: boolean;
  residualAge?: string;
  qualityOfConstruction?: string;
  qualityOfConstructionNA?: boolean;
  saleDeedDetails?: string;
  saleDeedDetailsNA?: boolean;
  constructionPermission?: string;
  constructionPermissionNA?: boolean;
  constructionPermissionPlanNotProvided?: boolean;
  completionCertificate?: string;
  completionCertificateNA?: boolean;
  approvedBuildingPlan?: string;
  approvedBuildingPlanNA?: boolean;
  approvedBuildingPlanPlanNotProvided?: boolean;
  approvedPlanStatus?: string;
  landTenure?: string;
  natureOfLand?: string;
  otherDocuments?: string;
  otherDocumentsNA?: boolean;
  documentsProduced?: string;
  reraApplicable?: string;
  reraRegNo?: string;
  reraRegNoNA?: boolean;
  reraRegNoEditOn?: boolean;
  readyReckonerRate?: string;
  readyReckonerNA?: boolean;
  readyReckonerNotAvailable?: boolean;
  guidelineRateLand?: string;
  marketRateVicinity?: string;
  marketRateLand?: string;
  inquiriesFrom?: string;
  areaApprovedPlan?: string;
  areaApprovedPlanNA?: boolean;
  areaApprovedPlanNotProvided?: boolean;
  areaDocument?: string;
  areaDocumentNA?: boolean;
  deedArea?: string;
  areaSiteMeasurement?: string;
  areaSiteMeasurementNA?: boolean;
  actualArea?: string;
  areaConsideredFar?: string;
  areaConsideredSameAsSite?: boolean;
  areaConsideredEditOn?: boolean;
  consideredArea?: string;
  landMeasurementRemark?: string;
  farValue?: string;
  deviationSanctionPlan?: string;
  deviationSanctionPlanNA?: boolean;
  areaDeviation?: string;
  riskOfDemolition?: string;
  builtUpAreaSite?: string;
  builtUpAreaPlan?: string;
  carpetAreaSite?: string;
  carpetAreaPlan?: string;
  superBuiltUpAreaSite?: string;
  superBuiltUpAreaPlan?: string;
  landArea?: string;
  landRate?: string;
  landValue?: string;
  landValueEditOn?: boolean;
  landRemark?: string;
  landRemarkNA?: boolean;
  buildingRows?: BuildingRow[];
  totalBuildingValue?: string;
  totalBuildingValueEditOn?: boolean;
  presentFMV?: string;
  presentFMVEditOn?: boolean;
  completedBuildingValue100?: string;
  completedBuildingValue100EditOn?: boolean;
  completedFMV?: string;
  completedFMVEditOn?: boolean;
  distressValue?: string;
  distressValueEditOn?: boolean;
  replacementInsuranceValue?: string;
  replacementInsuranceValueEditOn?: boolean;
  constructionEstimateCustomer?: string;
  constructionEstimateCustomerNA?: boolean;
  justifiedValue?: string;
  justifiedValueEditOn?: boolean;
  justifiedValueNA?: boolean;
  flatSectionSkipNA?: boolean;
  flatAreaApprovedPlan?: string;
  flatAreaApprovedPlanNA?: boolean;
  flatAreaSiteMeasurement?: string;
  flatAreaSiteMeasurementNA?: boolean;
  flatAreaDocument?: string;
  flatAreaDocumentNA?: boolean;
  flatSuperBuiltUpArea?: string;
  flatSuperBuiltUpAreaNA?: boolean;
  flatDeviation?: string;
  flatDeviationNA?: boolean;
  flatRiskDemolition?: string;
  flatRiskDemolitionNA?: boolean;
  salesSkipNA?: boolean;
  salesSbua?: string;
  salesRate?: string;
  salesAmenities?: string;
  salesPresentMarketValue?: string;
  salesPresentMarketValueEditOn?: boolean;
  salesFmvCompleted?: string;
  salesFmvCompletedEditOn?: boolean;
  salesStage?: string;
  salesStageEditOn?: boolean;
  salesFmvPresent?: string;
  salesFmvPresentEditOn?: boolean;
  salesDistressVal?: string;
  salesDistressValEditOn?: boolean;
  salesInsuranceVal?: string;
  salesInsuranceValNA?: boolean;
  observations?: string;
  observationsNA?: boolean;
  observationsNil?: boolean;
  remarks?: string;
  remarksNA?: boolean;
  marketabilityForSale?: string;
  marketabilityForLease?: string;
  marketabilityForLeaseNA?: boolean;
  inspectingEngineer?: string;
  inspectingEngineerEditOn?: boolean;
  inspectionDate?: string;
  inspectionDateEditOn?: boolean;
  reportValidityDays?: string;
  reportValidityDaysEditOn?: boolean;
  reportPlace?: string;
  reportPlaceEditOn?: boolean;
  declarationReportDate?: string;
  declarationReportDateEditOn?: boolean;
  reportDate?: string;
  valuerStampEditOn?: boolean;
  photoListSelected?: string[];
  photoListCustomText?: string;
  photoListNames?: string;
  photoSheetCustomerName?: string;
  photoSheetCustomerNameEditOn?: boolean;
  photoSheetAddress?: string;
  photoSheetAddressEditOn?: boolean;
  propertyImages?: string[];
  propertyImageNames?: string[];
  documentImages?: string[];
  documentImageNames?: string[];
  locationMapImages?: string[];
  locationMapLatitude?: string;
  locationMapLatitudeEditOn?: boolean;
  locationMapLongitude?: string;
  locationMapLongitudeEditOn?: boolean;
  mouzaMapImages?: string[];
  sketchMapImages?: string[];
  cadastralMapImages?: string[];
  bdaMapImages?: string[];
  scheduleIRows?: ScheduleRow[];
  scheduleTotalProposed?: string;
  scheduleTotalProposedEditOn?: boolean;
  scheduleTotalProgress?: string;
  scheduleTotalProgressEditOn?: boolean;
  scheduleTotalRecommend?: string;
  scheduleTotalRecommendEditOn?: boolean;
  scheduleWorkDescription?: string;
  scheduleWorkDescriptionEditOn?: boolean;
}

const readFormStr = (obj: SuryodayFormState, key: string): string => {
  const val = obj[key];
  return val == null ? '' : String(val);
};

export const SURYODAY_CONFIG: BankConfig = {
  bankId: 'SURYODAY SMALL FINANCE BANK',
  subTemplateId: '',
  displayName: 'Suryoday Small Finance Bank Limited',
  defaultValues: {
  },
};

const DEFAULT_SURYODAY_BANK_NAME = 'Suryoday Small Finance Bank Limited';
const DEFAULT_ORGANIZATION_REG_DETAILS = [
  'S MOHANTY ASSOCIATES',
  'EMPANELLED VALUER & CHARTERED ENGINEER',
  'Plot No-3183/3678(P),PP-56,Road no-3,Pandav Nagar, Tankapani Road,Bhubaneswar-751018 Regd No.1787/2016/BMC',
].join('\n');

const SURYODAY_BANK_OPTIONS: string[] = [
  DEFAULT_SURYODAY_BANK_NAME,
  ...BANK_FIS_LIST.filter(
    b => b.toUpperCase() !== 'SURYODAY SMALL FINANCE BANK'
  ),
];

/** Suryoday Edit Switch: Default OFF (#FFFFFF white + grey border) -> Active ON (#22C55E green + white text) */
function SuryodayEditSwitch({
  checked,
  onToggle,
  disabled = false,
}: {
  checked: boolean;
  onToggle: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onToggle(!checked)}
      disabled={disabled}
      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-semibold border transition-colors shrink-0 normal-case tracking-normal ${
        checked
          ? 'bg-[#22C55E] border-[#16A34A] text-white'
          : 'bg-white border-gray-300 text-[#1F2937] hover:bg-gray-50'
      } ${disabled ? 'opacity-50 cursor-not-allowed' : 'cursor-pointer'}`}
    >
      <span className={`w-2 h-2 rounded-full ${checked ? 'bg-white' : 'bg-gray-400'}`} />
      <span>{checked ? 'Edit ON' : 'Edit OFF'}</span>
    </button>
  );
}

/** Shared NA / Helper checkbox rendered neatly beside field labels */
function SuryodayInlineCheckbox({
  label,
  checked,
  onChange,
  disabled = false,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none font-semibold text-[11px] text-[#1F2937] normal-case tracking-normal shrink-0">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onChange(e.target.checked)}
        disabled={disabled}
        className="w-3.5 h-3.5 rounded border-gray-300 text-emerald-600 focus:ring-emerald-500"
      />
      <span>{label}</span>
    </label>
  );
}

/** Searchable Dropdown with pinned final 'Custom' option and conditional fixed input box below */
function SearchableBankDropdownWithCustom({
  value,
  isCustomMode,
  customValue,
  options,
  disabled,
  onSelectPreset,
  onSelectCustom,
  onCustomInputChange,
}: {
  value: string;
  isCustomMode: boolean;
  customValue: string;
  options: string[];
  disabled: boolean;
  onSelectPreset: (opt: string) => void;
  onSelectCustom: () => void;
  onCustomInputChange: (val: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapperRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutsideClick = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const filteredOptions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options;
    return options.filter(opt => opt.toLowerCase().includes(q));
  }, [options, query]);

  const displayLabel = isCustomMode ? 'Custom' : value || DEFAULT_SURYODAY_BANK_NAME;

  return (
    <div ref={wrapperRef} className="space-y-2 relative">
      <button
        type="button"
        disabled={disabled}
        onClick={() => {
          if (!disabled) {
            setQuery('');
            setOpen(prev => !prev);
          }
        }}
        className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-[#1F2937] text-sm flex items-center justify-between gap-2 text-left transition-all ${
          disabled
            ? 'cursor-not-allowed text-[#1F2937] opacity-90'
            : 'hover:border-gray-400 focus:outline-none focus:ring-2 focus:ring-emerald-500/30 cursor-pointer'
        }`}
      >
        <span className="truncate">{displayLabel}</span>
        <ChevronDown className={`w-4 h-4 text-gray-500 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && !disabled && (
        <div className="absolute left-0 right-0 z-50 mt-1 rounded-lg border border-gray-300 bg-white shadow-lg overflow-hidden">
          <div className="p-2 border-b border-gray-200 flex items-center gap-2 bg-gray-50">
            <Search className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <input
              type="text"
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder="Search bank / client..."
              autoFocus
              className="w-full text-xs text-[#1F2937] bg-transparent focus:outline-none"
            />
          </div>
          <div className="max-h-56 overflow-y-auto divide-y divide-gray-100">
            {filteredOptions.map(opt => {
              const selected = !isCustomMode && value === opt;
              return (
                <button
                  key={opt}
                  type="button"
                  onClick={() => {
                    onSelectPreset(opt);
                    setOpen(false);
                  }}
                  className={`w-full px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                    selected
                      ? 'bg-emerald-50 text-emerald-900 font-semibold'
                      : 'text-[#1F2937] hover:bg-slate-50'
                  }`}
                >
                  {opt}
                </button>
              );
            })}
            {filteredOptions.length === 0 && (
              <div className="px-3 py-2 text-xs text-gray-400 italic">No matching banks</div>
            )}
            <button
              type="button"
              onClick={() => {
                onSelectCustom();
                setOpen(false);
              }}
              className={`w-full px-3 py-2 text-left text-xs font-semibold border-t border-gray-200 transition-colors cursor-pointer ${
                isCustomMode
                  ? 'bg-emerald-50 text-emerald-900'
                  : 'bg-gray-50/70 text-[#1F2937] hover:bg-gray-100'
              }`}
            >
              Custom
            </button>
          </div>
        </div>
      )}

      {isCustomMode && (
        <input
          type="text"
          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
          value={customValue}
          onChange={e => onCustomInputChange(e.target.value)}
          disabled={disabled}
          placeholder="Enter custom Bank / Client Name..."
        />
      )}
    </div>
  );
}

const SURYODAY_OCCUPIED_OPTIONS = ['Owner', 'Self', 'Tenant', 'Vacant'] as const;

const sanitizePhoneInput = (val: unknown): string =>
  String(val ?? '').replace(/[^0-9+\-\s]/g, '').slice(0, 15);

const sanitizePinInput = (val: unknown): string =>
  String(val ?? '').replace(/[^0-9]/g, '').slice(0, 6);

const sanitizeDecimalCoord = (val: unknown): string => {
  const cleaned = String(val ?? '')
    .replace(/[^0-9.-]/g, '')
    .replace(/(?!^)-/g, '');
  const parts = cleaned.split('.');
  return parts.length > 2 ? `${parts[0]}.${parts.slice(1).join('')}` : cleaned;
};

const parseCustomerNameAndPhone = (raw: unknown): { name: string; phone: string } => {
  const s = String(raw ?? '').trim();
  if (!s) return { name: '', phone: '' };
  const mobMatch = s.match(/[,;\s]*(?:Mob|Ph|Phone|Contact)[\s.:-]*([0-9+\-\s]{7,15})$/i);
  if (mobMatch) {
    const name = s.slice(0, mobMatch.index).replace(/^[M|m]r\.?\s+/, '').replace(/[,\s]+$/, '').trim();
    return { name, phone: sanitizePhoneInput(mobMatch[1].trim()) };
  }
  return { name: s, phone: '' };
};

const composeCustomerName = (name: string, phone: string): string => {
  const n = String(name || '').trim();
  const p = String(phone || '').trim();
  if (n && p) return `${n}, Mob- ${p}`;
  if (n) return n;
  if (p) return `Mob- ${p}`;
  return '';
};

const parseAddressAndPin = (raw: unknown): { address: string; pin: string } => {
  const s = String(raw ?? '').trim();
  if (!s) return { address: '', pin: '' };
  const pinMatch = s.match(/[,;\s]*(?:Pin(?:\s*Code)?\s*[:\-]?\s*)(\d{6})\b[\s.]*$/i);
  if (pinMatch) {
    return {
      address: s.slice(0, pinMatch.index).replace(/[,\s]+$/, '').trim(),
      pin: pinMatch[1],
    };
  }
  const trailingPin = s.match(/[,\s-]+(\d{6})$/);
  if (trailingPin) {
    return {
      address: s.slice(0, trailingPin.index).replace(/[,\s]+$/, '').trim(),
      pin: trailingPin[1],
    };
  }
  return { address: s, pin: '' };
};

const composeAddressWithPin = (addr: string, pin: string): string => {
  const cleanAddr = String(addr || '').trim();
  const cleanPin = sanitizePinInput(pin);
  if (!cleanPin) return cleanAddr;
  if (!cleanAddr) return `Pin - ${cleanPin}`;
  if (new RegExp(`\\b${cleanPin}\\b`).test(cleanAddr)) return cleanAddr;
  return `${cleanAddr}, Pin - ${cleanPin}`;
};

const parseLatLongPair = (raw: unknown): { latitude: string; longitude: string } => {
  const s = String(raw ?? '').trim();
  if (!s) return { latitude: '', longitude: '' };
  const latM = s.match(/LAT[:\s-]*([0-9.-]+)/i);
  const lngM = s.match(/LONG[:\s-]*([0-9.-]+)/i);
  if (latM || lngM) {
    return {
      latitude: latM ? latM[1] : '',
      longitude: lngM ? lngM[1] : '',
    };
  }
  const parts = s.split(/[,\s]+/).filter(Boolean);
  return {
    latitude: parts[0] ? sanitizeDecimalCoord(parts[0]) : '',
    longitude: parts[1] ? sanitizeDecimalCoord(parts[1]) : '',
  };
};

const composeLatLong = (lat: string, lng: string): string => {
  const la = String(lat || '').trim();
  const lo = String(lng || '').trim();
  if (la && lo) return `LAT:-${la}, LONG- ${lo}`;
  if (la) return `LAT:-${la}`;
  if (lo) return `LONG- ${lo}`;
  return '';
};

const parseIdentifiedThrough = (raw: unknown): {
  name: string;
  phone: string;
  relationship: string;
} => {
  const s = String(raw ?? '').trim();
  if (!s) return { name: '', phone: '', relationship: '' };
  let rest = s;
  let rel = '';
  const parenRel = rest.match(/\(([^)]+)\)\s*$/);
  if (parenRel) {
    rel = parenRel[1].trim();
    rest = rest.slice(0, parenRel.index).trim();
  }
  let phone = '';
  const mobM = rest.match(/[,;\s]*(?:Mob|Ph|Phone|Contact)[\s.:-]*([0-9+\-\s]{7,15})/i);
  if (mobM) {
    phone = sanitizePhoneInput(mobM[1].trim());
    const afterMob = rest.slice((mobM.index || 0) + mobM[0].length).replace(/^[,\s-]+/, '').trim();
    if (!rel && afterMob) rel = afterMob;
    rest = rest.slice(0, mobM.index).trim();
  }
  const name = rest.replace(/^Mr\.?\s+/i, '').replace(/[,\s]+$/, '').trim();
  return { name, phone, relationship: rel };
};

const composeIdentifiedThrough = (
  name: string,
  phone: string,
  relationship: string
): string => {
  const n = String(name || '').trim();
  const p = String(phone || '').trim();
  const r = String(relationship || '').trim();
  const base = [n, p ? `Mob- ${p}` : ''].filter(Boolean).join(', ');
  if (base && r) return `${base} (${r})`;
  return base || r;
};

const syncGeneralDetailsDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  next.customerName = composeCustomerName(next.customerFullName || '', next.customerPhone || '');

  if (next.currentOwnerSameAsCustomer && !next.currentOwnerEditOn) {
    next.currentOwner = next.customerFullName || '';
  }

  if (next.proposedOwnerSameAsCurrentOwner && !next.proposedOwnerEditOn) {
    next.proposedOwner = next.currentOwner || '';
  }

  if (next.addressInspectionSameAsDocs && !next.addressInspectionEditOn) {
    next.propertyAddressInspectionText = next.propertyAddressDocs || '';
  }

  next.propertyAddressInspection = composeAddressWithPin(
    next.propertyAddressInspectionText || '',
    next.propertyInspectionPin || ''
  );

  next.latLong = composeLatLong(next.latitude || '', next.longitude || '');

  if (next.identifiedThroughSelfCustomer && !next.identifiedThroughEditOn) {
    next.identifiedThroughName = next.customerFullName || '';
    next.identifiedThroughPhone = next.customerPhone || '';
    next.identifiedThroughRelationship = 'Self (Customer)';
  }

  next.propertyIdentifiedThrough = composeIdentifiedThrough(
    next.identifiedThroughName || '',
    next.identifiedThroughPhone || '',
    next.identifiedThroughRelationship || ''
  );

  if (next.occupiedBy === 'Vacant') {
    next.occupiedSinceNA = true;
    next.occupiedSince = 'NA';
  } else if (next.occupiedSinceNA) {
    next.occupiedSince = 'NA';
  }

  return next;
};

/** Variable Input Box: Auto-expanding textarea growing vertically with typed or prefilled content */
function SuryodayAutoTextarea({
  value,
  onChange,
  disabled = false,
  readOnly = false,
  placeholder = '',
  title,
  className = '',
  minRows = 2,
}: {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  title?: string;
  className?: string;
  minRows?: number;
}) {
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    const minHeight = minRows * 22 + 22;
    el.style.height = `${Math.max(el.scrollHeight, minHeight)}px`;
  }, [value, minRows]);

  return (
    <textarea
      ref={textareaRef}
      rows={minRows}
      className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 resize-none overflow-hidden transition-all ${
        disabled || readOnly ? 'cursor-not-allowed' : ''
      } ${className}`.trim()}
      value={value}
      onChange={e => onChange(e.target.value)}
      disabled={disabled}
      readOnly={readOnly}
      placeholder={placeholder}
      title={title}
    />
  );
}

/** Wraps a synced/prefilled control with Lock UI + hover tooltip across both entire input box and lock icon */
function SuryodayLockWrapper({
  locked,
  tooltip,
  isTextarea = false,
  children,
}: {
  locked: boolean;
  tooltip: string;
  isTextarea?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`relative ${locked ? 'cursor-help' : ''}`}
      title={locked ? tooltip : undefined}
    >
      {children}
      {locked && (
        <div
          className={`absolute ${
            isTextarea ? 'top-2.5 right-3' : 'inset-y-0 right-3 flex items-center'
          } cursor-help`}
          title={tooltip}
        >
          <Lock className="w-3.5 h-3.5 text-emerald-700" />
        </div>
      )}
    </div>
  );
}

const SURYODAY_LIMITATION_OPTIONS = [
  'Within Municipal Limit',
  'Within CDA Limit',
  'Within BDA Limit',
  'Within NAC Limit',
  'Within Panchayat Limit',
] as const;

const SURYODAY_HABITATION_OPTIONS = [
  'Residential',
  'Commercial',
  'Mixed',
  'Industrial',
  'Agricultural',
] as const;

const SURYODAY_CLASSIFICATION_OPTIONS = [
  'High Class',
  'Upper Middle Class',
  'Middle Class',
  'Lower Middle Class',
  'Lower Class',
] as const;

const SURYODAY_AMENITY_TAGS = [
  'Drinking Water',
  'Drainage Line',
  'Electricity',
] as const;

const hasAmenityQuickTag = (text: unknown, tag: string): boolean => {
  const s = String(text || '').trim();
  if (!s) return false;
  return s
    .split(',')
    .map(part => part.trim().toLowerCase())
    .includes(tag.toLowerCase());
};

const toggleAmenityQuickTag = (text: unknown, tag: string, checked: boolean): string => {
  const parts = String(text || '')
    .split(',')
    .map(part => part.trim())
    .filter(Boolean);
  const exists = parts.some(part => part.toLowerCase() === tag.toLowerCase());
  if (checked) {
    return exists ? parts.join(', ') : [...parts, tag].join(', ');
  }
  return parts.filter(part => part.toLowerCase() !== tag.toLowerCase()).join(', ');
};

/** Dropdown with 'Custom' as the final option, rendering a Fixed Input Box directly below when Custom is selected */
function SuryodayDropdownWithCustom({
  value,
  options,
  onChange,
  disabled = false,
  isNA = false,
  locked = false,
  lockTooltip,
  placeholder = '-- Select --',
  customPlaceholder = 'Enter custom value...',
}: {
  value: string;
  options: readonly string[];
  onChange: (val: string) => void;
  disabled?: boolean;
  isNA?: boolean;
  locked?: boolean;
  lockTooltip?: string;
  placeholder?: string;
  customPlaceholder?: string;
}) {
  const isCustomValue = Boolean(!isNA && value && !options.includes(value));
  const [customTrigger, setCustomTrigger] = useState<{
    active: boolean;
    snapshotNA: boolean;
    snapshotLocked: boolean;
  }>({
    active: false,
    snapshotNA: isNA,
    snapshotLocked: locked,
  });
  const manualCustomActive =
    customTrigger.active &&
    customTrigger.snapshotNA === isNA &&
    customTrigger.snapshotLocked === locked &&
    !value;
  const customMode = !isNA && (isCustomValue || manualCustomActive);

  const selectValue = isNA
    ? '__NA__'
    : customMode
    ? '__CUSTOM__'
    : options.includes(value)
    ? value
    : '';
  const isControlLocked = disabled || locked || isNA;

  return (
    <div
      className={`space-y-2 ${locked && lockTooltip ? 'cursor-help' : ''}`}
      title={locked && lockTooltip ? lockTooltip : undefined}
    >
      <div className="relative">
        <div className={locked ? 'pointer-events-none' : ''}>
          <select
            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all ${
              locked ? 'pr-12' : ''
            } ${isNA ? 'disabled:text-gray-500' : ''}`}
            value={selectValue}
            onChange={e => {
              const picked = e.target.value;
              if (picked === '__CUSTOM__') {
                setCustomTrigger({
                  active: true,
                  snapshotNA: isNA,
                  snapshotLocked: locked,
                });
                onChange(isCustomValue ? value : '');
              } else {
                setCustomTrigger({
                  active: false,
                  snapshotNA: isNA,
                  snapshotLocked: locked,
                });
                onChange(picked);
              }
            }}
            disabled={isControlLocked}
            title={locked && lockTooltip ? lockTooltip : undefined}
          >
            {isNA && <option value="__NA__">NA</option>}
            <option value="">{placeholder}</option>
            {options.map(opt => (
              <option key={opt} value={opt}>
                {opt}
              </option>
            ))}
            <option value="__CUSTOM__">Custom</option>
          </select>
        </div>
        {locked && lockTooltip && (
          <div
            className="absolute inset-y-0 right-8 flex items-center cursor-help"
            title={lockTooltip}
          >
            <Lock className="w-3.5 h-3.5 text-emerald-700" />
          </div>
        )}
      </div>

      {customMode && (
        <SuryodayLockWrapper locked={locked} tooltip={lockTooltip || ''}>
          <input
            type="text"
            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
              locked ? 'pr-9 cursor-not-allowed' : ''
            } ${disabled ? 'cursor-not-allowed' : ''}`}
            value={value || ''}
            onChange={e => onChange(e.target.value)}
            disabled={disabled}
            readOnly={locked}
            title={locked && lockTooltip ? lockTooltip : undefined}
            placeholder={customPlaceholder}
          />
        </SuryodayLockWrapper>
      )}
    </div>
  );
}

const SURYODAY_PROPERTY_TYPE_OPTIONS = [
  'Residential',
  'Commercial',
  'Industrial',
  'Open Plot',
  'Mixed',
] as const;

const SURYODAY_PROPERTY_USAGE_OPTIONS = [
  'Residential',
  'Commercial',
  'Industrial',
  'Mixed',
  'Vacant',
] as const;

const SURYODAY_BOUNDARY_DIRECTIONS = [
  { dir: 'East', label: 'East', siteKey: 'boundaryEastSite', deedKey: 'boundaryEastDeed', sameKey: 'boundaryEastSameAsSite', editKey: 'boundaryEastDeedEditOn' },
  { dir: 'West', label: 'West', siteKey: 'boundaryWestSite', deedKey: 'boundaryWestDeed', sameKey: 'boundaryWestSameAsSite', editKey: 'boundaryWestDeedEditOn' },
  { dir: 'North', label: 'North', siteKey: 'boundaryNorthSite', deedKey: 'boundaryNorthDeed', sameKey: 'boundaryNorthSameAsSite', editKey: 'boundaryNorthDeedEditOn' },
  { dir: 'South', label: 'South', siteKey: 'boundarySouthSite', deedKey: 'boundarySouthDeed', sameKey: 'boundarySouthSameAsSite', editKey: 'boundarySouthDeedEditOn' },
] as const;

const SURYODAY_DEFAULT_BOUNDARY_REMARK = 'Boundary matches as per sale deed';
const SURYODAY_PLOT_DEMARCATED_OPTIONS = ['Yes', 'No'] as const;

const syncPropertyDetailsDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.propertyUsageSameAsType && !next.propertyUsageEditOn) {
    next.propertyUsage = next.propertyType || '';
  }

  SURYODAY_BOUNDARY_DIRECTIONS.forEach(b => {
    if (next[b.sameKey] && !next[b.editKey]) {
      next[b.deedKey] = next[b.siteKey] || '';
    }
  });

  if (next.boundaryRemarkNA) {
    next.boundaryRemark = 'NA';
  } else if (!next.boundaryRemarkEditOn) {
    next.boundaryRemark = SURYODAY_DEFAULT_BOUNDARY_REMARK;
  }

  return next;
};

const SURYODAY_STRUCTURE_TYPE_OPTIONS = [
  'RCC framed structure',
  'Load bearing structure',
  'Composite structure',
  'Asbestos / Tin Shed',
] as const;

const SURYODAY_QUALITY_CONSTRUCTION_OPTIONS = [
  'Excellent',
  'Good',
  'Average',
  'Below Average',
  'Poor',
] as const;

const parseFloorsSiteAndPlan = (raw: unknown): { site: string; plan: string } => {
  const s = String(raw ?? '').trim();
  if (!s) return { site: '', plan: '' };
  const explicitMatch = s.match(/Site\s*:\s*(.*?)(?:[,;/|]+\s*Plan\s*:\s*(.*))?$/i);
  if (explicitMatch && (explicitMatch[1] !== undefined || explicitMatch[2] !== undefined)) {
    return {
      site: (explicitMatch[1] || '').trim(),
      plan: (explicitMatch[2] || '').trim(),
    };
  }
  return { site: s, plan: '' };
};

const composeFloorsSiteAndPlan = (site: string, plan: string): string => {
  const s = String(site || '').trim();
  const p = String(plan || '').trim();
  if (s && p) return `Site: ${s}, Plan: ${p}`;
  if (s) return s;
  if (p) return `Plan: ${p}`;
  return '';
};

const computeScheduleITotals = (
  rows: ScheduleRow[] = []
): { totalProposed: string; totalProgress: string; totalRecommend: string } => {
  let prop = 0;
  let prog = 0;
  let rec = 0;
  (rows || []).forEach(r => {
    prop = sumDecimals([prop, parseSafeFloat(r.proposed)]);
    prog = sumDecimals([prog, parseSafeFloat(r.progress)]);
    rec = sumDecimals([rec, parseSafeFloat(r.recommend)]);
  });
  return {
    totalProposed: Number(prop.toFixed(2)).toString(),
    totalProgress: Number(prog.toFixed(2)).toString(),
    totalRecommend: Number(rec.toFixed(2)).toString(),
  };
};

const getEffectiveScheduleITotals = (
  next: SuryodayFormState
): { totalProposed: string; totalProgress: string; totalRecommend: string } => {
  const computed = computeScheduleITotals(next.scheduleIRows || []);
  return {
    totalProposed: next.scheduleTotalProposedEditOn
      ? (next.scheduleTotalProposed ?? computed.totalProposed)
      : computed.totalProposed,
    totalProgress: next.scheduleTotalProgressEditOn
      ? (next.scheduleTotalProgress ?? computed.totalProgress)
      : computed.totalProgress,
    totalRecommend: next.scheduleTotalRecommendEditOn
      ? (next.scheduleTotalRecommend ?? computed.totalRecommend)
      : computed.totalRecommend,
  };
};

const computeFutureLifeFromAge = (ageRaw: unknown): string => {
  const s = String(ageRaw ?? '').trim();
  if (!s || /^n\/?a$/i.test(s)) return '';
  const num = parseFloat(s.replace(/[^0-9.]/g, ''));
  if (isNaN(num)) return '';
  const diff = Math.max(0, 60 - num);
  return Number(diff.toFixed(2)).toString();
};

const syncStructuralDetailsDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.typeOfStructureNA) {
    next.typeOfStructure = 'NA';
  }

  if (next.noOfFloorsPlanNotProvided) {
    next.noOfFloorsPlan = 'Plan not provided';
  } else if (next.noOfFloorsPlanNA) {
    next.noOfFloorsPlan = 'NA';
  }
  next.noOfFloorsSiteAndPlan = composeFloorsSiteAndPlan(
    next.noOfFloorsSite || '',
    next.noOfFloorsPlan || ''
  );

  if (next.noOfWingsNA) next.noOfWings = 'NA';
  if (next.noOfFlatsPerFloorNA) next.noOfFlatsPerFloor = 'NA';
  if (next.noOfLiftsNA) next.noOfLifts = 'NA';

  const { totalProgress, totalRecommend } = getEffectiveScheduleITotals(next);
  if (!next.constructionProgressEditOn) {
    next.constructionProgress = totalProgress;
  }
  if (!next.constructionRecommendEditOn) {
    next.constructionRecommend = totalRecommend;
  }

  if (next.ageOfPropertyNA) {
    next.ageOfProperty = 'NA';
  }
  if (next.futureLifeNA) {
    next.futureLife = 'NA';
  } else if (!next.futureLifeEditOn) {
    next.futureLife = computeFutureLifeFromAge(next.ageOfProperty);
  }
  next.residualAge = next.futureLife || '';

  if (next.qualityOfConstructionNA) {
    next.qualityOfConstruction = 'NA';
  }

  return next;
};

const SURYODAY_LAND_TENURE_OPTIONS = ['Freehold', 'Leasehold'] as const;
const SURYODAY_RERA_APPLICABILITY_OPTIONS = ['Applicable', 'Not applicable'] as const;

const syncDocumentsDetailsDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.saleDeedDetailsNA) {
    next.saleDeedDetails = 'NA';
  }
  if (next.constructionPermissionPlanNotProvided) {
    next.constructionPermission = 'Plan not provided';
  } else if (next.constructionPermissionNA) {
    next.constructionPermission = 'NA';
  }
  if (next.completionCertificateNA) {
    next.completionCertificate = 'NA';
  }
  if (next.approvedBuildingPlanPlanNotProvided) {
    next.approvedBuildingPlan = 'Plan not provided';
  } else if (next.approvedBuildingPlanNA) {
    next.approvedBuildingPlan = 'NA';
  }
  if (next.otherDocumentsNA) {
    next.otherDocuments = 'NA';
  }
  next.documentsProduced = next.otherDocuments || '';

  if (next.reraRegNoNA) {
    next.reraRegNo = 'NA';
  } else if (next.reraApplicable === 'Not applicable' && !next.reraRegNoEditOn) {
    next.reraRegNo = 'NA';
  }

  return next;
};

const SURYODAY_INQUIRIES_FROM_OPTIONS = [
  'Broker & Local Market',
  'Local Broker',
  'Local Market',
  'Neighbors',
  'Builder',
] as const;

const syncValuationSectionDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.readyReckonerNotAvailable) {
    next.readyReckonerRate = 'Not Available';
  } else if (next.readyReckonerNA) {
    next.readyReckonerRate = 'NA';
  }
  next.guidelineRateLand = next.readyReckonerRate || '';
  next.marketRateLand = next.marketRateVicinity || '';
  return next;
};

const SURYODAY_RISK_OF_DEMOLITION_OPTIONS = ['Nil', 'Low', 'Medium', 'High'] as const;

const syncAreaLandBuildingDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.areaApprovedPlanNotProvided) {
    next.areaApprovedPlan = 'Plan not provided';
  } else if (next.areaApprovedPlanNA) {
    next.areaApprovedPlan = 'NA';
  }

  if (next.areaDocumentNA) {
    next.areaDocument = 'NA';
  }
  next.deedArea = next.areaDocument || '';

  if (next.areaSiteMeasurementNA) {
    next.areaSiteMeasurement = 'NA';
  }
  next.actualArea = next.areaSiteMeasurement || '';

  if (next.areaConsideredSameAsSite && !next.areaConsideredEditOn) {
    next.areaConsideredFar = next.areaSiteMeasurement || '';
  }
  next.consideredArea = next.areaConsideredFar || '';

  if (next.deviationSanctionPlanNA) {
    next.deviationSanctionPlan = 'NA';
  }
  next.areaDeviation = next.deviationSanctionPlan || '';

  return next;
};

const applyAllSuryodayDerivedFields = (next: SuryodayFormState): SuryodayFormState =>
  syncLocationMapDerivedFields(
    syncPhotoSheetDerivedFields(
      syncDeclarationDerivedFields(
        syncMarketabilityDerivedFields(
          syncRemarksSectionDerivedFields(
            syncObservationSectionDerivedFields(
              syncSalesComparisonDerivedFields(
                syncFlatAreaSectionDerivedFields(
                  syncLandAndBuildingValuationDerivedFields(
                    syncAreaLandBuildingDerivedFields(
                      syncValuationSectionDerivedFields(
                        syncDocumentsDetailsDerivedFields(
                          syncStructuralDetailsDerivedFields(
                            syncPropertyDetailsDerivedFields(
                              syncGeneralDetailsDerivedFields(syncScheduleIDerivedFields(next))
                            )
                          )
                        )
                      )
                    )
                  )
                )
              )
            )
          )
        )
      )
    )
  );

export interface SuryodaySmallFinanceBankProps extends BankReportBuilderProps {
  initialData?: unknown;
  isReadOnly?: boolean;
  onResetWizard?: () => void;
}

const SURYODAY_SCHEDULE_STATUS_OPTIONS = [
  'Completed work on site',
  'In Progress',
  'Not Started',
] as const;

const DEFAULT_SCHEDULE_ROWS: ScheduleRow[] = [
  { activity: 'Plinth', proposed: '20', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '20', progressEditOn: false, recommend: '20', recommendEditOn: false },
  { activity: 'RCC', proposed: '40', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '40', progressEditOn: false, recommend: '40', recommendEditOn: false },
  { activity: 'B/W', proposed: '10', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '10', progressEditOn: false, recommend: '10', recommendEditOn: false },
  { activity: 'Plaster Internal', proposed: '5', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '5', progressEditOn: false, recommend: '5', recommendEditOn: false },
  { activity: 'Plaster External', proposed: '5', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '5', progressEditOn: false, recommend: '5', recommendEditOn: false },
  { activity: 'Flooring', proposed: '5', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '5', progressEditOn: false, recommend: '5', recommendEditOn: false },
  { activity: 'Electrification', proposed: '5', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '5', progressEditOn: false, recommend: '5', recommendEditOn: false },
  { activity: 'Plumbing', proposed: '5', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '5', progressEditOn: false, recommend: '5', recommendEditOn: false },
  { activity: 'Woodwork', proposed: '3', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '3', progressEditOn: false, recommend: '3', recommendEditOn: false },
  { activity: 'Painting Internal', proposed: '1', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '1', progressEditOn: false, recommend: '1', recommendEditOn: false },
  { activity: 'Painting External', proposed: '1', proposedEditOn: false, completed: 'Completed work on site', done: true, progress: '1', progressEditOn: false, recommend: '1', recommendEditOn: false },
];

const SURYODAY_FLOOR_OPTIONS = ['GF', 'FF', 'SF', 'TF', 'G+1', 'G+2', 'G+3'] as const;

const isNALikeValue = (v: unknown): boolean => /^n\/?a$/i.test(String(v ?? '').trim());

const formatCompactDecimal = (n: number): string => Number(n.toFixed(2)).toString();

const buildScheduleWorkDescription = (totalProgressStr: string): string => {
  const pct = parseSafeFloat(totalProgressStr);
  if (pct >= 100) return '100% completed.';
  return `${formatCompactDecimal(pct)}% completed.`;
};

const normalizeScheduleRows = (rows?: Array<Partial<ScheduleRow>>): ScheduleRow[] =>
  DEFAULT_SCHEDULE_ROWS.map((defRow, idx) => {
    const raw = Array.isArray(rows)
      ? rows.find(r => r?.activity === defRow.activity) || rows[idx]
      : undefined;

    const cleanRawProposed = String(raw?.proposed ?? '').replace(/%/g, '').trim();
    const proposedEditOn =
      raw?.proposedEditOn !== undefined
        ? !!raw.proposedEditOn
        : Boolean(
            cleanRawProposed !== '' &&
              parseSafeFloat(cleanRawProposed) !== parseSafeFloat(defRow.proposed)
          );
    const proposed = proposedEditOn ? cleanRawProposed : defRow.proposed;

    const rawCompleted = String(raw?.completed ?? '').trim();
    const completed =
      rawCompleted === 'Completed'
        ? 'Completed work on site'
        : rawCompleted === 'Completed work on site' ||
          rawCompleted === 'In Progress' ||
          rawCompleted === 'Not Started'
        ? rawCompleted
        : defRow.completed;

    const hasSavedProgress = raw?.progress !== undefined && String(raw.progress).trim() !== '';
    const rawProgress = hasSavedProgress
      ? String(raw.progress).replace(/%/g, '').trim()
      : defRow.progress;

    const done =
      raw?.done !== undefined
        ? !!raw.done
        : completed === 'Completed work on site' &&
          parseSafeFloat(rawProgress) === parseSafeFloat(proposed);

    const progressEditOn = !!raw?.progressEditOn;
    const progress = done && !progressEditOn ? proposed : rawProgress;

    const hasSavedRecommend = raw?.recommend !== undefined && String(raw.recommend).trim() !== '';
    const rawRecommend = hasSavedRecommend
      ? String(raw.recommend).replace(/%/g, '').trim()
      : progress;
    const recommendEditOn =
      raw?.recommendEditOn !== undefined
        ? !!raw.recommendEditOn
        : Boolean(
            hasSavedRecommend && parseSafeFloat(rawRecommend) !== parseSafeFloat(progress)
          );
    const recommend = !recommendEditOn ? progress : rawRecommend;

    return {
      activity: defRow.activity,
      proposed,
      proposedEditOn,
      completed,
      done,
      progress,
      progressEditOn,
      recommend,
      recommendEditOn,
    };
  });

const syncScheduleIDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  const sourceRows = Array.isArray(next.scheduleIRows) ? next.scheduleIRows : DEFAULT_SCHEDULE_ROWS;
  const syncedRows: ScheduleRow[] = DEFAULT_SCHEDULE_ROWS.map((defRow, idx) => {
    const raw = sourceRows[idx] || defRow;
    const proposedEditOn = !!raw.proposedEditOn;
    const proposed = proposedEditOn ? (raw.proposed ?? '') : defRow.proposed;
    const done = !!raw.done;
    const progressEditOn = !!raw.progressEditOn;
    const progress = done && !progressEditOn ? proposed : (raw.progress ?? '');
    const recommendEditOn = !!raw.recommendEditOn;
    const recommend = !recommendEditOn ? progress : (raw.recommend ?? '');

    return {
      ...raw,
      activity: defRow.activity,
      proposed,
      proposedEditOn,
      done,
      progress,
      progressEditOn,
      recommend,
      recommendEditOn,
    };
  });

  next.scheduleIRows = syncedRows;

  const computed = computeScheduleITotals(syncedRows);
  if (!next.scheduleTotalProposedEditOn) {
    next.scheduleTotalProposed = computed.totalProposed;
  }
  if (!next.scheduleTotalProgressEditOn) {
    next.scheduleTotalProgress = computed.totalProgress;
  }
  if (!next.scheduleTotalRecommendEditOn) {
    next.scheduleTotalRecommend = computed.totalRecommend;
  }
  if (!next.scheduleWorkDescriptionEditOn) {
    next.scheduleWorkDescription = buildScheduleWorkDescription(
      next.scheduleTotalProgress || '0'
    );
  }

  return next;
};

function SuryodaySchedulePercentCell({
  value,
  onChange,
  disabled,
  editChecked,
  onToggleEdit,
  showEditSwitch = true,
  locked = false,
  lockTooltip = '',
}: {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  editChecked?: boolean;
  onToggleEdit?: (next: boolean) => void;
  showEditSwitch?: boolean;
  locked?: boolean;
  lockTooltip?: string;
}) {
  return (
    <div className="space-y-1 min-w-[96px]">
      {showEditSwitch && onToggleEdit && (
        <div className="flex justify-end">
          <SuryodayEditSwitch
            checked={!!editChecked}
            onToggle={onToggleEdit}
            disabled={disabled}
          />
        </div>
      )}
      <SuryodayLockWrapper locked={locked} tooltip={lockTooltip}>
        <div className="relative flex items-center">
          <input
            type="text"
            inputMode="decimal"
            value={value}
            onChange={e => onChange(e.target.value)}
            disabled={disabled}
            readOnly={locked || (showEditSwitch && !editChecked)}
            title={locked ? lockTooltip : undefined}
            className={`w-full pl-2.5 py-1.5 text-xs font-medium rounded-lg border border-gray-300 !bg-white !text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-emerald-500/30 ${
              locked ? 'pr-10 cursor-not-allowed' : 'pr-6'
            } ${disabled ? 'cursor-not-allowed' : ''}`}
          />
          <span
            className={`absolute ${
              locked ? 'right-7' : 'right-2.5'
            } text-xs font-semibold text-gray-500 pointer-events-none select-none`}
          >
            %
          </span>
        </div>
      </SuryodayLockWrapper>
    </div>
  );
}

const syncLandAndBuildingValuationDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  const { totalProgress } = getEffectiveScheduleITotals(next);

  if (next.landRemarkNA) {
    next.landRemark = 'NA';
  }

  const isLandInputNA = isNALikeValue(next.landArea) || isNALikeValue(next.landRate);
  if (!next.landValueEditOn) {
    if (isLandInputNA) {
      next.landValue = 'NA';
    } else {
      const lVal = multiplyExactDecimals(
        parseSafeFloat(next.landArea),
        parseSafeFloat(next.landRate)
      );
      next.landValue = formatCompactDecimal(lVal);
    }
  }
  const effectiveLandVal = isNALikeValue(next.landValue) ? 0 : parseSafeFloat(next.landValue);

  let sumPresentBldgVal = 0;
  let sumCompleted100BldgVal = 0;
  const updatedRows: BuildingRow[] = (next.buildingRows || []).map((row: BuildingRow) => {
    const stageVal = !row.stageEditOn ? totalProgress : row.stage;
    const rowNA = isNALikeValue(row.area) || isNALikeValue(row.rate);
    const areaNum = rowNA ? 0 : parseSafeFloat(row.area);
    const rateNum = rowNA ? 0 : parseSafeFloat(row.rate);
    const stageNum = isNALikeValue(stageVal) ? 100 : parseSafeFloat(stageVal);
    const full100Val = rowNA ? 0 : multiplyExactDecimals(areaNum, rateNum);
    const autoPresentVal = rowNA ? 0 : calculatePercentageValue(full100Val, stageNum);
    const buildingValueStr = !row.buildingValueEditOn
      ? rowNA
        ? 'NA'
        : formatCompactDecimal(autoPresentVal)
      : (row.buildingValue ?? '');

    if (!rowNA) {
      sumCompleted100BldgVal = sumDecimals([sumCompleted100BldgVal, full100Val]);
    }
    if (!isNALikeValue(buildingValueStr)) {
      sumPresentBldgVal = sumDecimals([sumPresentBldgVal, parseSafeFloat(buildingValueStr)]);
    }

    return {
      ...row,
      stage: stageVal,
      buildingValue: buildingValueStr,
    };
  });
  next.buildingRows = updatedRows;

  if (!next.totalBuildingValueEditOn) {
    next.totalBuildingValue = formatCompactDecimal(sumPresentBldgVal);
  }
  const effectiveTotalBuildingVal = isNALikeValue(next.totalBuildingValue)
    ? 0
    : parseSafeFloat(next.totalBuildingValue);

  if (!next.presentFMVEditOn) {
    next.presentFMV = formatCompactDecimal(
      sumDecimals([effectiveLandVal, effectiveTotalBuildingVal])
    );
  }
  const effectivePresentFMV = isNALikeValue(next.presentFMV)
    ? 0
    : parseSafeFloat(next.presentFMV);

  if (!next.completedBuildingValue100EditOn) {
    next.completedBuildingValue100 = formatCompactDecimal(sumCompleted100BldgVal);
  }
  const effectiveCompleted100 = isNALikeValue(next.completedBuildingValue100)
    ? 0
    : parseSafeFloat(next.completedBuildingValue100);

  if (!next.completedFMVEditOn) {
    next.completedFMV = formatCompactDecimal(
      sumDecimals([effectiveLandVal, effectiveCompleted100])
    );
  }

  if (!next.distressValueEditOn) {
    next.distressValue = formatCompactDecimal(
      calculatePercentageValue(effectivePresentFMV, 80)
    );
  }

  if (!next.replacementInsuranceValueEditOn) {
    next.replacementInsuranceValue = next.totalBuildingValue || '0';
  }

  if (next.constructionEstimateCustomerNA) {
    next.constructionEstimateCustomer = 'NA';
  }

  if (next.justifiedValueNA) {
    next.justifiedValue = 'NA';
  } else if (!next.justifiedValueEditOn) {
    next.justifiedValue = next.totalBuildingValue || '0';
  }

  return next;
};

const SURYODAY_FLAT_AREA_FIELD_PAIRS = [
  { field: 'flatAreaApprovedPlan', na: 'flatAreaApprovedPlanNA' },
  { field: 'flatAreaSiteMeasurement', na: 'flatAreaSiteMeasurementNA' },
  { field: 'flatAreaDocument', na: 'flatAreaDocumentNA' },
  { field: 'flatSuperBuiltUpArea', na: 'flatSuperBuiltUpAreaNA' },
  { field: 'flatDeviation', na: 'flatDeviationNA' },
  { field: 'flatRiskDemolition', na: 'flatRiskDemolitionNA' },
] as const;

const SURYODAY_FLAT_RISK_DEMOLITION_OPTIONS = [
  'Nil',
  'Low',
  'Medium',
  'High',
  'No',
] as const;

const syncFlatAreaSectionDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.flatSectionSkipNA) {
    SURYODAY_FLAT_AREA_FIELD_PAIRS.forEach(({ field, na }) => {
      next[na] = true;
      next[field] = 'NA';
    });
    return next;
  }

  SURYODAY_FLAT_AREA_FIELD_PAIRS.forEach(({ field, na }) => {
    if (next[na]) {
      next[field] = 'NA';
    }
  });

  return next;
};

const syncSalesComparisonDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.salesSkipNA) {
    next.salesSbua = '0';
    next.salesRate = '0';
    next.salesAmenities = '0';
    next.salesPresentMarketValue = '0';
    next.salesFmvCompleted = '0';
    next.salesStage = '0';
    next.salesFmvPresent = '0';
    next.salesDistressVal = '0';
    next.salesInsuranceValNA = false;
    next.salesInsuranceVal = '0';
    return next;
  }

  const { totalProgress } = getEffectiveScheduleITotals(next);

  if (!next.salesPresentMarketValueEditOn) {
    const sbuaNum = isNALikeValue(next.salesSbua) ? 0 : parseSafeFloat(next.salesSbua);
    const rateNum = isNALikeValue(next.salesRate) ? 0 : parseSafeFloat(next.salesRate);
    const amenNum = isNALikeValue(next.salesAmenities) ? 0 : parseSafeFloat(next.salesAmenities);
    const presentMkt = sumDecimals([multiplyExactDecimals(sbuaNum, rateNum), amenNum]);
    next.salesPresentMarketValue = formatCompactDecimal(presentMkt);
  }

  if (!next.salesFmvCompletedEditOn) {
    next.salesFmvCompleted = next.salesPresentMarketValue || '0';
  }

  if (!next.salesStageEditOn) {
    next.salesStage = totalProgress;
  }

  if (!next.salesFmvPresentEditOn) {
    const fmvCompNum = isNALikeValue(next.salesFmvCompleted)
      ? 0
      : parseSafeFloat(next.salesFmvCompleted);
    const stageNum = isNALikeValue(next.salesStage) ? 100 : parseSafeFloat(next.salesStage);
    next.salesFmvPresent = formatCompactDecimal(
      calculatePercentageValue(fmvCompNum, stageNum)
    );
  }

  if (!next.salesDistressValEditOn) {
    const fmvPresNum = isNALikeValue(next.salesFmvPresent)
      ? 0
      : parseSafeFloat(next.salesFmvPresent);
    next.salesDistressVal = formatCompactDecimal(calculatePercentageValue(fmvPresNum, 80));
  }

  if (next.salesInsuranceValNA) {
    next.salesInsuranceVal = 'NA';
  }

  return next;
};

const syncObservationSectionDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.observationsNA) {
    next.observations = 'NA';
  } else if (next.observationsNil) {
    next.observations = 'Nil';
  }
  return next;
};

const syncRemarksSectionDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.remarksNA) {
    next.remarks = 'NA';
  }
  return next;
};

const SURYODAY_MARKETABILITY_SALE_OPTIONS = [
  'Good marketability (1 to 3 months)',
  'Average marketability (1 to 6 months)',
  'Slow marketability (6 to 12 months)',
] as const;

const syncMarketabilityDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (next.marketabilityForLeaseNA) {
    next.marketabilityForLease = 'NA';
  }
  return next;
};

const extractEngineersFromPrefill = (p?: SuryodayPrefillData): string[] => {
  const raw: string[] = [];
  if (p?.firstFieldAgentName) raw.push(String(p.firstFieldAgentName).trim());
  if (Array.isArray(p?.fieldEmployees)) {
    p.fieldEmployees.forEach(emp => {
      const name =
        typeof emp === 'string'
          ? emp
          : emp?.name || emp?.fullName || emp?.full_name || '';
      if (name && String(name).trim()) raw.push(String(name).trim());
    });
  }
  if (p?.reportEmployeeName) raw.push(String(p.reportEmployeeName).trim());
  raw.push('Er. Satyajit Mohanty');
  return Array.from(new Set(raw.filter(Boolean)));
};

const resolveProfileEngineer = (p?: SuryodayPrefillData): string =>
  extractEngineersFromPrefill(p)[0] || 'Er. Satyajit Mohanty';

const resolveProfileCity = (p?: SuryodayPrefillData): string =>
  String(p?.city || p?.organizationCity || '').trim() || 'Bhubaneswar';

const syncDeclarationDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (!next.inspectionDateEditOn) {
    next.inspectionDate = next.dateOfInspection || '';
  }
  if (!next.declarationReportDateEditOn) {
    next.declarationReportDate = next.dateOfReport || '';
  }
  next.reportDate = next.declarationReportDate || next.dateOfReport || '';
  return next;
};

const SURYODAY_PHOTO_LIST_OPTIONS = [
  'Approach road',
  'Selfie of Engineer',
  'Building',
  'Name Board',
  'Hall',
  'Kitchen',
  'Line Plan as per site',
] as const;

const parsePhotoListState = (
  rawList: unknown
): { selected: string[]; customText: string } => {
  const parts = String(rawList || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const selected: string[] = [];
  const customParts: string[] = [];
  const optionLookup = new Map<string, string>(
    SURYODAY_PHOTO_LIST_OPTIONS.map(opt => [opt.toLowerCase(), opt])
  );
  parts.forEach(part => {
    const matched = optionLookup.get(part.toLowerCase());
    if (matched) {
      if (!selected.includes(matched)) selected.push(matched);
    } else {
      customParts.push(part);
    }
  });
  return { selected, customText: customParts.join(', ') };
};

const composePhotoListNames = (
  selected: string[],
  customText: string
): string => {
  const orderedStandard = SURYODAY_PHOTO_LIST_OPTIONS.filter(opt =>
    selected.includes(opt)
  );
  const customItems = String(customText || '')
    .split(',')
    .map(s => s.trim())
    .filter(Boolean);
  const seen = new Set<string>(orderedStandard.map(s => s.toLowerCase()));
  const uniqueCustom = customItems.filter(item => {
    const lower = item.toLowerCase();
    if (seen.has(lower)) return false;
    seen.add(lower);
    return true;
  });
  return [...orderedStandard, ...uniqueCustom].join(', ');
};

const syncPhotoSheetDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  next.photoListNames = composePhotoListNames(
    Array.isArray(next.photoListSelected) ? next.photoListSelected : [],
    next.photoListCustomText || ''
  );

  if (!next.photoSheetCustomerNameEditOn) {
    next.photoSheetCustomerName = next.customerName || next.customerFullName || '';
  }

  if (!next.photoSheetAddressEditOn) {
    next.photoSheetAddress =
      next.propertyAddressInspection || next.propertyAddressInspectionText || '';
  }

  return next;
};

const syncLocationMapDerivedFields = (next: SuryodayFormState): SuryodayFormState => {
  if (!next.locationMapLatitudeEditOn) {
    next.locationMapLatitude = next.latitude || '';
  }
  if (!next.locationMapLongitudeEditOn) {
    next.locationMapLongitude = next.longitude || '';
  }
  return next;
};

const buildSuryodayRemarksSummary = (f: SuryodayFormState): string => {
  const cleanText = (v: unknown) => {
    const s = String(v ?? '').trim();
    return s && !isNALikeValue(s) ? s : '';
  };

  const parts: string[] = [];

  const desc = cleanText(f.propertyDescription);
  const pType = cleanText(f.propertyType);
  const pUsage = cleanText(f.propertyUsage);
  const addr = cleanText(f.propertyAddressInspection) || cleanText(f.propertyAddressDocs);
  const owner =
    cleanText(f.currentOwner) ||
    cleanText(f.customerFullName) ||
    cleanText(f.customerName);

  const introBits: string[] = [];
  if (desc) {
    introBits.push(desc);
  } else if (pType || pUsage) {
    introBits.push(
      `The property is a ${[pType, pUsage ? `(${pUsage} usage)` : '']
        .filter(Boolean)
        .join(' ')}`
    );
  } else {
    introBits.push('The subject property was inspected');
  }
  if (addr) introBits.push(`situated at ${addr}`);
  if (owner) introBits.push(`in the name of ${owner}`);
  parts.push(`${introBits.join(', ')}.`);

  const occ = cleanText(f.occupiedBy);
  const occSince = cleanText(f.occupiedSince);
  const demarcated = cleanText(f.plotDemarcated);
  const bRemark = cleanText(f.boundaryRemark);
  const statusBits: string[] = [];
  if (occ) {
    statusBits.push(
      occ === 'Vacant'
        ? 'The property is currently Vacant'
        : `Currently occupied by ${occ}${occSince ? ` since ${occSince}` : ''}`
    );
  }
  if (demarcated) statusBits.push(`plot demarcated at site: ${demarcated}`);
  if (bRemark) statusBits.push(`boundaries: ${bRemark}`);
  if (statusBits.length > 0) parts.push(`${statusBits.join('; ')}.`);

  const docArea = cleanText(f.areaDocument);
  const siteArea = cleanText(f.areaSiteMeasurement);
  const consArea = cleanText(f.areaConsideredFar);
  const farVal = cleanText(f.farValue);
  const devPlan = String(f.deviationSanctionPlan ?? '').trim();
  const risk = cleanText(f.riskOfDemolition);
  const areaBits: string[] = [];
  if (docArea) areaBits.push(`document area: ${docArea}`);
  if (siteArea) areaBits.push(`site area: ${siteArea}`);
  if (consArea) {
    areaBits.push(
      `area considered for valuation${farVal ? ` (FAR ${farVal})` : ''}: ${consArea}`
    );
  }
  if (devPlan) areaBits.push(`sanction plan deviation: ${devPlan}`);
  if (risk) areaBits.push(`demolition risk: ${risk}`);
  if (areaBits.length > 0) parts.push(`Area verification indicates ${areaBits.join('; ')}.`);

  const presentFmvNum = isNALikeValue(f.presentFMV) ? 0 : parseSafeFloat(f.presentFMV);
  const compFmvNum = isNALikeValue(f.completedFMV) ? 0 : parseSafeFloat(f.completedFMV);
  const distressNum = isNALikeValue(f.distressValue) ? 0 : parseSafeFloat(f.distressValue);
  if (presentFmvNum > 0 || compFmvNum > 0 || distressNum > 0) {
    const valBits: string[] = [];
    if (presentFmvNum > 0) {
      valBits.push(`Present Fair Market Value: Rs. ${formatIndianCurrency(presentFmvNum)}/-`);
    }
    if (compFmvNum > 0) {
      valBits.push(
        `100% Completed Fair Market Value: Rs. ${formatIndianCurrency(compFmvNum)}/-`
      );
    }
    if (distressNum > 0) {
      valBits.push(
        `Forced/Distress Sale Value (80%): Rs. ${formatIndianCurrency(distressNum)}/-`
      );
    }
    parts.push(`Under Land & Building Method, ${valBits.join(', ')}.`);
  }

  return parts.join(' ');
};

/** Currency input supporting auto-calculated Lock UI, Edit ON/OFF override, and optional NA disable */
function SuryodayAutoCurrencyBox({
  value,
  onChange,
  locked,
  tooltip,
  disabled = false,
  isNA = false,
  placeholder = '0',
}: {
  value: string;
  onChange: (val: string) => void;
  locked: boolean;
  tooltip: string;
  disabled?: boolean;
  isNA?: boolean;
  placeholder?: string;
}) {
  const isEffectivelyNA = isNA || (locked && isNALikeValue(value));
  const showLock = locked && !isEffectivelyNA;
  const displayValue = isEffectivelyNA
    ? 'NA'
    : showLock
    ? (String(value ?? '').trim() === '' ? '0' : formatIndianCurrency(parseSafeFloat(value)))
    : (value ?? '');

  return (
    <div
      className={`relative ${showLock ? 'cursor-help' : ''}`}
      title={showLock ? tooltip : undefined}
    >
      {!isEffectivelyNA && (
        <span className="absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
          ₹
        </span>
      )}
      <input
        type="text"
        inputMode="decimal"
        className={`w-full py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
          isEffectivelyNA
            ? 'px-3 disabled:text-gray-500 disabled:cursor-not-allowed'
            : showLock
            ? 'pl-7 pr-9 cursor-not-allowed'
            : 'pl-7 pr-3'
        } ${disabled ? 'cursor-not-allowed' : ''}`}
        value={displayValue}
        onChange={e => onChange(sanitizePositiveFloat(e.target.value))}
        disabled={disabled || isEffectivelyNA}
        readOnly={showLock}
        title={showLock ? tooltip : undefined}
        placeholder={placeholder}
      />
      {showLock && (
        <div
          className="absolute inset-y-0 right-3 flex items-center cursor-help"
          title={tooltip}
        >
          <Lock className="w-3.5 h-3.5 text-emerald-700" />
        </div>
      )}
    </div>
  );
}

export default function SuryodaySmallFinanceBank({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  onResetWizard,
}: SuryodaySmallFinanceBankProps) {
  const isReadOnly = isReadOnlyProp || userRole === 'viewer' || status === 'completed';

  const profileOrgDetails = useMemo(() => {
    const p: SuryodayPrefillData = { ...(prefill || {}) };
    const rawOrg = p.organizationNameAndRegNo || p.organizationDetails || p.firmDetails || '';
    return String(rawOrg).trim() || DEFAULT_ORGANIZATION_REG_DETAILS;
  }, [prefill]);

  const engineerOptions = useMemo(() => extractEngineersFromPrefill(prefill), [prefill]);
  const profileInspectingEngineer = useMemo(
    () => resolveProfileEngineer(prefill),
    [prefill]
  );
  const profileReportPlace = useMemo(() => resolveProfileCity(prefill), [prefill]);

  const [form, setForm] = useState<SuryodayFormState>(() => {
    const f = (rawInitialFields || {}) as SuryodayFormState;
    const p: SuryodayPrefillData = { ...(prefill || {}) };
    const resolvedProfileOrg =
      String(p.organizationNameAndRegNo || p.organizationDetails || p.firmDetails || '').trim() ||
      DEFAULT_ORGANIZATION_REG_DETAILS;
    const initBankName = f.bankName || DEFAULT_SURYODAY_BANK_NAME;
    const initBankCustomMode =
      f.bankNameCustomMode !== undefined
        ? !!f.bankNameCustomMode
        : Boolean(initBankName && !SURYODAY_BANK_OPTIONS.includes(initBankName));
    const initAppNoNA =
      f.applicationNoNA !== undefined
        ? !!f.applicationNoNA
        : String(f.applicationNo || '').trim().toUpperCase() === 'NA';
    const initInspectionDate = f.dateOfInspection ?? '';
    const initSameAsInspection = !!f.sameAsDateOfInspection;
    const initDateOfReportEditOn = !!f.dateOfReportEditOn;
    const todayDate = formatReportDate(new Date());
    const initReportDate =
      initSameAsInspection && !initDateOfReportEditOn
        ? initInspectionDate
        : (f.dateOfReport || todayDate);

    // Section A: General details initialization
    const parsedLegacyCust = parseCustomerNameAndPhone(f.customerName);
    const initCustomerFullName =
      f.customerFullName !== undefined
        ? f.customerFullName
        : (parsedLegacyCust.name || p.contactName || '');
    const initCustomerPhone =
      f.customerPhone !== undefined
        ? f.customerPhone
        : (parsedLegacyCust.phone || sanitizePhoneInput(p.contactPhone || ''));

    const initCurrentOwnerSameAsCustomer = !!f.currentOwnerSameAsCustomer;
    const initCurrentOwnerEditOn = !!f.currentOwnerEditOn;
    const initCurrentOwner =
      initCurrentOwnerSameAsCustomer && !initCurrentOwnerEditOn
        ? initCustomerFullName
        : (f.currentOwner ?? p.applicantName ?? p.ownerName ?? '');

    const initProposedOwnerSameAsCurrentOwner = !!f.proposedOwnerSameAsCurrentOwner;
    const initProposedOwnerEditOn = !!f.proposedOwnerEditOn;
    const initProposedOwner =
      initProposedOwnerSameAsCurrentOwner && !initProposedOwnerEditOn
        ? initCurrentOwner
        : (f.proposedOwner ?? p.applicantName ?? p.ownerName ?? '');

    const initPropertyAddressDocs = f.propertyAddressDocs ?? p.propertyAddress ?? '';
    const initAddressInspectionSameAsDocs = !!f.addressInspectionSameAsDocs;
    const initAddressInspectionEditOn = !!f.addressInspectionEditOn;
    const parsedLegacyInspAddr = parseAddressAndPin(f.propertyAddressInspection || p.propertyAddress || '');
    const initPropertyInspectionPin =
      f.propertyInspectionPin !== undefined
        ? sanitizePinInput(f.propertyInspectionPin)
        : sanitizePinInput(p.pinCode || p.pincode || parsedLegacyInspAddr.pin || '');
    const initPropertyAddressInspectionText =
      initAddressInspectionSameAsDocs && !initAddressInspectionEditOn
        ? initPropertyAddressDocs
        : (f.propertyAddressInspectionText !== undefined
            ? f.propertyAddressInspectionText
            : parsedLegacyInspAddr.address);

    const initLandmarkNA =
      f.landmarkNA !== undefined
        ? !!f.landmarkNA
        : String(f.landmark || '').trim().toUpperCase() === 'NA';
    const initLandmark = initLandmarkNA ? 'NA' : (f.landmark ?? p.nearestLandmark ?? '');

    const parsedLatLng = parseLatLongPair(f.latLong);
    const initLatitude =
      f.latitude !== undefined
        ? sanitizeDecimalCoord(f.latitude)
        : (parsedLatLng.latitude || (p.latitude !== undefined && p.latitude !== null ? sanitizeDecimalCoord(p.latitude) : ''));
    const initLongitude =
      f.longitude !== undefined
        ? sanitizeDecimalCoord(f.longitude)
        : (parsedLatLng.longitude || (p.longitude !== undefined && p.longitude !== null ? sanitizeDecimalCoord(p.longitude) : ''));

    const initIdentifiedSelf = !!f.identifiedThroughSelfCustomer;
    const initIdentifiedEditOn = !!f.identifiedThroughEditOn;
    const parsedLegacyIdent = parseIdentifiedThrough(f.propertyIdentifiedThrough);
    const initIdentifiedName =
      initIdentifiedSelf && !initIdentifiedEditOn
        ? initCustomerFullName
        : (f.identifiedThroughName !== undefined
            ? f.identifiedThroughName
            : (parsedLegacyIdent.name || (p.contactName ? `Mr. ${p.contactName}` : '')));
    const initIdentifiedPhone =
      initIdentifiedSelf && !initIdentifiedEditOn
        ? initCustomerPhone
        : (f.identifiedThroughPhone !== undefined
            ? f.identifiedThroughPhone
            : (parsedLegacyIdent.phone || sanitizePhoneInput(p.contactPhone || '')));
    const initIdentifiedRel =
      initIdentifiedSelf && !initIdentifiedEditOn
        ? 'Self (Customer)'
        : (f.identifiedThroughRelationship !== undefined
            ? f.identifiedThroughRelationship
            : parsedLegacyIdent.relationship);

    const rawOccupied = String(f.occupiedBy || '').trim();
    const initOccupiedBy =
      rawOccupied.toLowerCase() === 'tenants' ? 'Tenant' : rawOccupied;
    const initOccupiedSinceNA =
      initOccupiedBy === 'Vacant' ||
      (f.occupiedSinceNA !== undefined
        ? !!f.occupiedSinceNA
        : String(f.occupiedSince || '').trim().toUpperCase() === 'NA');
    const initOccupiedSince = initOccupiedSinceNA ? 'NA' : (f.occupiedSince || '');

    // Section C: Property details initialization
    const initPropertyType = f.propertyType || prefill?.propertyType || 'Residential';
    const initPropertyUsageSameAsType =
      f.propertyUsageSameAsType !== undefined
        ? !!f.propertyUsageSameAsType
        : (!f.propertyUsage || f.propertyUsage === initPropertyType);
    const initPropertyUsageEditOn =
      f.propertyUsageEditOn !== undefined
        ? !!f.propertyUsageEditOn
        : !initPropertyUsageSameAsType;
    const initPropertyUsage =
      initPropertyUsageSameAsType && !initPropertyUsageEditOn
        ? initPropertyType
        : (f.propertyUsage || initPropertyType);

    const initBoundaryRemarkNA =
      f.boundaryRemarkNA !== undefined
        ? !!f.boundaryRemarkNA
        : String(f.boundaryRemark || '').trim().toUpperCase() === 'NA';
    const initBoundaryRemarkEditOn =
      f.boundaryRemarkEditOn !== undefined
        ? !!f.boundaryRemarkEditOn
        : Boolean(
            f.boundaryRemark &&
            f.boundaryRemark !== SURYODAY_DEFAULT_BOUNDARY_REMARK &&
            !initBoundaryRemarkNA
          );
    const initBoundaryRemark = initBoundaryRemarkNA
      ? 'NA'
      : (initBoundaryRemarkEditOn
          ? (f.boundaryRemark || '')
          : SURYODAY_DEFAULT_BOUNDARY_REMARK);

    // Section D & Schedule I initialization
    const initScheduleIRows = normalizeScheduleRows(f.scheduleIRows);
    const computedScheduleTotals = computeScheduleITotals(initScheduleIRows);

    const legacyTotProp = String(f.scheduleTotalProposed ?? '').replace(/%/g, '').trim();
    const initScheduleTotalProposedEditOn =
      f.scheduleTotalProposedEditOn !== undefined
        ? !!f.scheduleTotalProposedEditOn
        : Boolean(
            legacyTotProp !== '' &&
              parseSafeFloat(legacyTotProp) !== parseSafeFloat(computedScheduleTotals.totalProposed)
          );
    const initScheduleTotalProposed = initScheduleTotalProposedEditOn
      ? sanitizePercentage(legacyTotProp)
      : computedScheduleTotals.totalProposed;

    const legacyTotProg = String(f.scheduleTotalProgress ?? '').replace(/%/g, '').trim();
    const initScheduleTotalProgressEditOn =
      f.scheduleTotalProgressEditOn !== undefined
        ? !!f.scheduleTotalProgressEditOn
        : Boolean(
            legacyTotProg !== '' &&
              parseSafeFloat(legacyTotProg) !== parseSafeFloat(computedScheduleTotals.totalProgress)
          );
    const initScheduleTotalProgress = initScheduleTotalProgressEditOn
      ? sanitizePercentage(legacyTotProg)
      : computedScheduleTotals.totalProgress;

    const legacyTotRec = String(f.scheduleTotalRecommend ?? '').replace(/%/g, '').trim();
    const initScheduleTotalRecommendEditOn =
      f.scheduleTotalRecommendEditOn !== undefined
        ? !!f.scheduleTotalRecommendEditOn
        : Boolean(
            legacyTotRec !== '' &&
              parseSafeFloat(legacyTotRec) !== parseSafeFloat(computedScheduleTotals.totalRecommend)
          );
    const initScheduleTotalRecommend = initScheduleTotalRecommendEditOn
      ? sanitizePercentage(legacyTotRec)
      : computedScheduleTotals.totalRecommend;

    const initScheduleTotals = {
      totalProposed: initScheduleTotalProposed,
      totalProgress: initScheduleTotalProgress,
      totalRecommend: initScheduleTotalRecommend,
    };

    const defaultScheduleDesc = buildScheduleWorkDescription(initScheduleTotalProgress);
    const initScheduleWorkDescriptionEditOn =
      f.scheduleWorkDescriptionEditOn !== undefined
        ? !!f.scheduleWorkDescriptionEditOn
        : Boolean(
            f.scheduleWorkDescription &&
              String(f.scheduleWorkDescription).trim() !== '' &&
              String(f.scheduleWorkDescription).trim() !== defaultScheduleDesc
          );
    const initScheduleWorkDescription = initScheduleWorkDescriptionEditOn
      ? String(f.scheduleWorkDescription || '')
      : defaultScheduleDesc;

    const initTypeOfStructureNA =
      f.typeOfStructureNA !== undefined
        ? !!f.typeOfStructureNA
        : String(f.typeOfStructure || '').trim().toUpperCase() === 'NA';
    const initTypeOfStructure = initTypeOfStructureNA ? 'NA' : (f.typeOfStructure || '');

    const parsedLegacyFloors = parseFloorsSiteAndPlan(f.noOfFloorsSiteAndPlan);
    const initNoOfFloorsSite =
      f.noOfFloorsSite !== undefined ? f.noOfFloorsSite : parsedLegacyFloors.site;
    const initNoOfFloorsPlanRaw =
      f.noOfFloorsPlan !== undefined ? f.noOfFloorsPlan : parsedLegacyFloors.plan;
    const initNoOfFloorsPlanNotProvided =
      f.noOfFloorsPlanNotProvided !== undefined
        ? !!f.noOfFloorsPlanNotProvided
        : /plan\s*not\s*provided/i.test(String(initNoOfFloorsPlanRaw || ''));
    const initNoOfFloorsPlanNA =
      !initNoOfFloorsPlanNotProvided &&
      (f.noOfFloorsPlanNA !== undefined
        ? !!f.noOfFloorsPlanNA
        : /^n\/?a$/i.test(String(initNoOfFloorsPlanRaw || '').trim()));
    const initNoOfFloorsPlan = initNoOfFloorsPlanNotProvided
      ? 'Plan not provided'
      : initNoOfFloorsPlanNA
      ? 'NA'
      : initNoOfFloorsPlanRaw;

    const initNoOfWingsNA =
      f.noOfWingsNA !== undefined ? !!f.noOfWingsNA : /^n\/?a$/i.test(String(f.noOfWings || '').trim());
    const initNoOfWings = initNoOfWingsNA ? 'NA' : (f.noOfWings || '');

    const initNoOfFlatsPerFloorNA =
      f.noOfFlatsPerFloorNA !== undefined
        ? !!f.noOfFlatsPerFloorNA
        : /^n\/?a$/i.test(String(f.noOfFlatsPerFloor || '').trim());
    const initNoOfFlatsPerFloor = initNoOfFlatsPerFloorNA ? 'NA' : (f.noOfFlatsPerFloor || '');

    const initNoOfLiftsNA =
      f.noOfLiftsNA !== undefined ? !!f.noOfLiftsNA : /^n\/?a$/i.test(String(f.noOfLifts || '').trim());
    const initNoOfLifts = initNoOfLiftsNA ? 'NA' : (f.noOfLifts || '');

    const legacyProg = String(f.constructionProgress ?? '').replace(/%/g, '').trim();
    const initConstructionProgressEditOn =
      f.constructionProgressEditOn !== undefined
        ? !!f.constructionProgressEditOn
        : Boolean(legacyProg !== '' && legacyProg !== initScheduleTotals.totalProgress);
    const initConstructionProgress = initConstructionProgressEditOn
      ? legacyProg
      : initScheduleTotals.totalProgress;

    const legacyRec = String(f.constructionRecommend ?? '').replace(/%/g, '').trim();
    const initConstructionRecommendEditOn =
      f.constructionRecommendEditOn !== undefined
        ? !!f.constructionRecommendEditOn
        : Boolean(legacyRec !== '' && legacyRec !== initScheduleTotals.totalRecommend);
    const initConstructionRecommend = initConstructionRecommendEditOn
      ? legacyRec
      : initScheduleTotals.totalRecommend;

    const initAgeOfPropertyNA =
      f.ageOfPropertyNA !== undefined
        ? !!f.ageOfPropertyNA
        : /^n\/?a$/i.test(String(f.ageOfProperty || '').trim());
    const initAgeOfProperty = initAgeOfPropertyNA
      ? 'NA'
      : sanitizePositiveFloat(f.ageOfProperty || '');

    const legacyFutureRaw = f.futureLife !== undefined ? f.futureLife : f.residualAge;
    const initFutureLifeNA =
      f.futureLifeNA !== undefined
        ? !!f.futureLifeNA
        : /^n\/?a$/i.test(String(legacyFutureRaw || '').trim());
    const legacyFutureNum = initFutureLifeNA ? 'NA' : sanitizePositiveFloat(legacyFutureRaw || '');
    const autoFutureLife = computeFutureLifeFromAge(initAgeOfProperty);
    const initFutureLifeEditOn =
      f.futureLifeEditOn !== undefined
        ? !!f.futureLifeEditOn
        : Boolean(!initFutureLifeNA && legacyFutureNum !== '' && legacyFutureNum !== autoFutureLife);
    const initFutureLife = initFutureLifeNA
      ? 'NA'
      : initFutureLifeEditOn
      ? legacyFutureNum
      : autoFutureLife;

    const initQualityNA =
      f.qualityOfConstructionNA !== undefined
        ? !!f.qualityOfConstructionNA
        : /^n\/?a$/i.test(String(f.qualityOfConstruction || '').trim());
    const initQuality = initQualityNA ? 'NA' : (f.qualityOfConstruction || 'Good');

    // Section E: Documents details initialization
    const initSaleDeedNA =
      f.saleDeedDetailsNA !== undefined
        ? !!f.saleDeedDetailsNA
        : /^n\/?a$/i.test(String(f.saleDeedDetails || '').trim());
    const initSaleDeed = initSaleDeedNA ? 'NA' : (f.saleDeedDetails || '');

    const initConstPermPlanNotProvided =
      f.constructionPermissionPlanNotProvided !== undefined
        ? !!f.constructionPermissionPlanNotProvided
        : /plan\s*not\s*provided/i.test(String(f.constructionPermission || ''));
    const initConstPermNA =
      !initConstPermPlanNotProvided &&
      (f.constructionPermissionNA !== undefined
        ? !!f.constructionPermissionNA
        : /^n\/?a$/i.test(String(f.constructionPermission || '').trim()));
    const initConstPerm = initConstPermPlanNotProvided
      ? 'Plan not provided'
      : initConstPermNA
      ? 'NA'
      : (f.constructionPermission || '');

    const initCompCertNA =
      f.completionCertificateNA !== undefined
        ? !!f.completionCertificateNA
        : /^n\/?a$/i.test(String(f.completionCertificate || '').trim());
    const initCompCert = initCompCertNA ? 'NA' : (f.completionCertificate || '');

    const initApprovedPlanNotProvided =
      f.approvedBuildingPlanPlanNotProvided !== undefined
        ? !!f.approvedBuildingPlanPlanNotProvided
        : /plan\s*not\s*provided/i.test(String(f.approvedBuildingPlan || ''));
    const initApprovedPlanNA =
      !initApprovedPlanNotProvided &&
      (f.approvedBuildingPlanNA !== undefined
        ? !!f.approvedBuildingPlanNA
        : /^n\/?a$/i.test(String(f.approvedBuildingPlan || '').trim()));
    const initApprovedPlan = initApprovedPlanNotProvided
      ? 'Plan not provided'
      : initApprovedPlanNA
      ? 'NA'
      : (f.approvedBuildingPlan || '');

    const rawOtherDocs =
      f.otherDocuments !== undefined
        ? f.otherDocuments
        : f.documentsProduced !== undefined
        ? f.documentsProduced
        : '';
    const initOtherDocsNA =
      f.otherDocumentsNA !== undefined
        ? !!f.otherDocumentsNA
        : /^n\/?a$/i.test(String(rawOtherDocs || '').trim());
    const initOtherDocs = initOtherDocsNA ? 'NA' : rawOtherDocs;

    const rawReraApp = String(f.reraApplicable || '').trim();
    const initReraApplicable = /^not\s*applicable$/i.test(rawReraApp)
      ? 'Not applicable'
      : /^applicable$/i.test(rawReraApp)
      ? 'Applicable'
      : '';
    const initReraRegNoNA =
      f.reraRegNoNA !== undefined
        ? !!f.reraRegNoNA
        : Boolean(
            initReraApplicable !== 'Not applicable' &&
              /^n\/?a$/i.test(String(f.reraRegNo || '').trim())
          );
    const initReraRegNoEditOn =
      f.reraRegNoEditOn !== undefined
        ? !!f.reraRegNoEditOn
        : Boolean(
            initReraApplicable === 'Not applicable' &&
              f.reraRegNo &&
              !/^n\/?a$/i.test(String(f.reraRegNo).trim())
          );
    const initReraRegNo = initReraRegNoNA
      ? 'NA'
      : initReraApplicable === 'Not applicable' && !initReraRegNoEditOn
      ? 'NA'
      : (f.reraRegNo || '');

    // Section F: Valuation initialization
    const legacyReadyReckoner =
      f.readyReckonerRate !== undefined ? f.readyReckonerRate : f.guidelineRateLand || '';
    const initReadyReckonerNotAvailable =
      f.readyReckonerNotAvailable !== undefined
        ? !!f.readyReckonerNotAvailable
        : /^not\s*available$/i.test(String(legacyReadyReckoner || '').trim());
    const initReadyReckonerNA =
      !initReadyReckonerNotAvailable &&
      (f.readyReckonerNA !== undefined
        ? !!f.readyReckonerNA
        : /^n\/?a$/i.test(String(legacyReadyReckoner || '').trim()));
    const initReadyReckonerRate = initReadyReckonerNotAvailable
      ? 'Not Available'
      : initReadyReckonerNA
      ? 'NA'
      : legacyReadyReckoner;
    const initMarketRateVicinity =
      f.marketRateVicinity !== undefined ? f.marketRateVicinity : (f.marketRateLand || '');

    // Section G: Area details for Land & Building initialization
    const rawAreaApprovedPlan = f.areaApprovedPlan || '';
    const initAreaApprovedPlanNotProvided =
      f.areaApprovedPlanNotProvided !== undefined
        ? !!f.areaApprovedPlanNotProvided
        : /plan\s*not\s*provided/i.test(String(rawAreaApprovedPlan));
    const initAreaApprovedPlanNA =
      !initAreaApprovedPlanNotProvided &&
      (f.areaApprovedPlanNA !== undefined
        ? !!f.areaApprovedPlanNA
        : /^n\/?a$/i.test(String(rawAreaApprovedPlan).trim()));
    const initAreaApprovedPlan = initAreaApprovedPlanNotProvided
      ? 'Plan not provided'
      : initAreaApprovedPlanNA
      ? 'NA'
      : rawAreaApprovedPlan;

    const rawAreaDoc = f.areaDocument !== undefined ? f.areaDocument : (f.deedArea || p.plotArea || '');
    const initAreaDocNA =
      f.areaDocumentNA !== undefined
        ? !!f.areaDocumentNA
        : /^n\/?a$/i.test(String(rawAreaDoc).trim());
    const initAreaDoc = initAreaDocNA ? 'NA' : rawAreaDoc;

    const rawAreaSite =
      f.areaSiteMeasurement !== undefined ? f.areaSiteMeasurement : (f.actualArea || p.plotArea || '');
    const initAreaSiteNA =
      f.areaSiteMeasurementNA !== undefined
        ? !!f.areaSiteMeasurementNA
        : /^n\/?a$/i.test(String(rawAreaSite).trim());
    const initAreaSite = initAreaSiteNA ? 'NA' : rawAreaSite;

    const initAreaConsideredSameAsSite = !!f.areaConsideredSameAsSite;
    const initAreaConsideredEditOn = !!f.areaConsideredEditOn;
    const rawAreaConsidered =
      f.areaConsideredFar !== undefined ? f.areaConsideredFar : (f.consideredArea || p.plotArea || '');
    const initAreaConsideredFar =
      initAreaConsideredSameAsSite && !initAreaConsideredEditOn
        ? initAreaSite
        : rawAreaConsidered;
    const initFarValue = f.farValue !== undefined ? sanitizePositiveFloat(f.farValue) : '1.5';

    const rawDeviation =
      f.deviationSanctionPlan !== undefined ? f.deviationSanctionPlan : (f.areaDeviation || '');
    const initDeviationNA =
      f.deviationSanctionPlanNA !== undefined
        ? !!f.deviationSanctionPlanNA
        : /^n\/?a$/i.test(String(rawDeviation).trim());
    const initDeviation = initDeviationNA ? 'NA' : rawDeviation;

    // Section H: Valuation - By Land & Building Method initialization
    const initLandArea = f.landArea !== undefined ? String(f.landArea) : (p.plotArea || '');
    const initLandRate = f.landRate !== undefined ? String(f.landRate) : '';
    const initLandRemarkNA =
      f.landRemarkNA !== undefined
        ? !!f.landRemarkNA
        : isNALikeValue(f.landRemark);
    const initLandRemark = initLandRemarkNA ? 'NA' : (f.landRemark || '');

    const rawInitBuildingRows: BuildingRow[] = Array.isArray(f.buildingRows)
      ? f.buildingRows.map((row: Partial<BuildingRow>, idx: number) => {
          const cleanStage = String(row.stage ?? '').replace(/%/g, '').trim();
          const rowStageEditOn =
            row.stageEditOn !== undefined
              ? !!row.stageEditOn
              : Boolean(
                  f.buildingRows &&
                    cleanStage !== '' &&
                    cleanStage !== initScheduleTotals.totalProgress
                );
          return {
            id: row.id || String(idx + 1),
            floor: row.floor || 'GF',
            area: String(row.area ?? ''),
            rate: String(row.rate ?? ''),
            stage: rowStageEditOn ? cleanStage : initScheduleTotals.totalProgress,
            stageEditOn: rowStageEditOn,
            buildingValue: String(row.buildingValue ?? ''),
            buildingValueEditOn: !!row.buildingValueEditOn,
          };
        })
      : [
          {
            id: '1',
            floor: 'GF',
            area: '',
            rate: '',
            stage: initScheduleTotals.totalProgress,
            stageEditOn: false,
            buildingValue: '0',
            buildingValueEditOn: false,
          },
        ];

    const initConstEstNA =
      f.constructionEstimateCustomerNA !== undefined
        ? !!f.constructionEstimateCustomerNA
        : isNALikeValue(f.constructionEstimateCustomer);
    const initConstEst = initConstEstNA ? 'NA' : (f.constructionEstimateCustomer || '');

    const initJustifiedNA =
      f.justifiedValueNA !== undefined
        ? !!f.justifiedValueNA
        : isNALikeValue(f.justifiedValue);
    const initJustified = initJustifiedNA ? 'NA' : String(f.justifiedValue ?? '');

    // Section I: Flat / Shop / Office / Floor Area Details initialization
    const initFlatSkipNA = !!f.flatSectionSkipNA;
    const initFlatApprovedNA = initFlatSkipNA || (f.flatAreaApprovedPlanNA !== undefined ? !!f.flatAreaApprovedPlanNA : isNALikeValue(f.flatAreaApprovedPlan));
    const initFlatSiteNA = initFlatSkipNA || (f.flatAreaSiteMeasurementNA !== undefined ? !!f.flatAreaSiteMeasurementNA : isNALikeValue(f.flatAreaSiteMeasurement));
    const initFlatDocNA = initFlatSkipNA || (f.flatAreaDocumentNA !== undefined ? !!f.flatAreaDocumentNA : isNALikeValue(f.flatAreaDocument));
    const initFlatSbuaNA = initFlatSkipNA || (f.flatSuperBuiltUpAreaNA !== undefined ? !!f.flatSuperBuiltUpAreaNA : isNALikeValue(f.flatSuperBuiltUpArea));
    const initFlatDevNA = initFlatSkipNA || (f.flatDeviationNA !== undefined ? !!f.flatDeviationNA : isNALikeValue(f.flatDeviation));
    const initFlatRiskNA = initFlatSkipNA || (f.flatRiskDemolitionNA !== undefined ? !!f.flatRiskDemolitionNA : isNALikeValue(f.flatRiskDemolition));

    // Section J: Valuation - By Sales Comparison Approach initialization
    const initSalesSkipNA = !!f.salesSkipNA;
    const initSalesSbua = f.salesSbua !== undefined ? String(f.salesSbua) : '';
    const initSalesRate = f.salesRate !== undefined ? String(f.salesRate) : '';
    const initSalesAmenities = f.salesAmenities !== undefined ? String(f.salesAmenities) : '';
    const legacySalesStage = String(f.salesStage ?? '').replace(/%/g, '').trim();
    const initSalesStageEditOn =
      f.salesStageEditOn !== undefined
        ? !!f.salesStageEditOn
        : Boolean(
            !initSalesSkipNA &&
              legacySalesStage !== '' &&
              legacySalesStage !== initScheduleTotals.totalProgress
          );
    const initSalesInsuranceNA =
      !initSalesSkipNA &&
      (f.salesInsuranceValNA !== undefined
        ? !!f.salesInsuranceValNA
        : isNALikeValue(f.salesInsuranceVal));
    const initSalesInsuranceVal = initSalesInsuranceNA
      ? 'NA'
      : (f.salesInsuranceVal !== undefined ? String(f.salesInsuranceVal) : '');

    // Section K: Observation initialization
    const initObservationsNil =
      f.observationsNil !== undefined
        ? !!f.observationsNil
        : /^nil$/i.test(String(f.observations || '').trim());
    const initObservationsNA =
      !initObservationsNil &&
      (f.observationsNA !== undefined
        ? !!f.observationsNA
        : isNALikeValue(f.observations));
    const initObservations = initObservationsNil
      ? 'Nil'
      : initObservationsNA
      ? 'NA'
      : (f.observations || '');

    // Section L: Remarks initialization
    const initRemarksNA =
      f.remarksNA !== undefined
        ? !!f.remarksNA
        : isNALikeValue(f.remarks);
    const initRemarks = initRemarksNA ? 'NA' : (f.remarks || '');

    // Section M: Marketability initialization
    const initMarketabilityForLeaseNA =
      f.marketabilityForLeaseNA !== undefined
        ? !!f.marketabilityForLeaseNA
        : isNALikeValue(f.marketabilityForLease);
    const initMarketabilityForLease = initMarketabilityForLeaseNA
      ? 'NA'
      : (f.marketabilityForLease || '');

    // Section N: Declaration initialization
    const initProfEngineer = resolveProfileEngineer(p);
    const initProfCity = resolveProfileCity(p);
    const initEngEditOn =
      f.inspectingEngineerEditOn !== undefined
        ? !!f.inspectingEngineerEditOn
        : Boolean(f.inspectingEngineer && f.inspectingEngineer !== initProfEngineer);
    const initInspectingEngineer = initEngEditOn
      ? (f.inspectingEngineer || initProfEngineer)
      : initProfEngineer;

    const initInspDateDeclEditOn =
      f.inspectionDateEditOn !== undefined
        ? !!f.inspectionDateEditOn
        : Boolean(f.inspectionDate && f.inspectionDate !== initInspectionDate);

    const initValidityDaysEditOn =
      f.reportValidityDaysEditOn !== undefined
        ? !!f.reportValidityDaysEditOn
        : Boolean(
            f.reportValidityDays !== undefined &&
              String(f.reportValidityDays).trim() !== '' &&
              String(f.reportValidityDays).trim() !== '45'
          );
    const initValidityDays = initValidityDaysEditOn
      ? sanitizePositiveInt(f.reportValidityDays || '45')
      : '45';

    const initPlaceEditOn =
      f.reportPlaceEditOn !== undefined
        ? !!f.reportPlaceEditOn
        : Boolean(f.reportPlace && f.reportPlace !== initProfCity);
    const initReportPlace = initPlaceEditOn ? (f.reportPlace || initProfCity) : initProfCity;

    const legacyDeclReportDate = f.declarationReportDate ?? f.reportDate ?? '';
    const initDeclReportDateEditOn =
      f.declarationReportDateEditOn !== undefined
        ? !!f.declarationReportDateEditOn
        : Boolean(legacyDeclReportDate && legacyDeclReportDate !== initReportDate);
    const initDeclReportDate = initDeclReportDateEditOn
      ? legacyDeclReportDate
      : initReportDate;

    // Section 16: Property Photos (Photo Sheet Header)
    const parsedPhotoList = parsePhotoListState(f.photoListNames);
    const initPhotoListSelected = Array.isArray(f.photoListSelected)
      ? f.photoListSelected
      : parsedPhotoList.selected;
    const initPhotoListCustomText =
      f.photoListCustomText !== undefined
        ? f.photoListCustomText
        : parsedPhotoList.customText;

    const basePhotoCustomerName = composeCustomerName(
      initCustomerFullName,
      initCustomerPhone
    );
    const initPhotoCustomerEditOn =
      f.photoSheetCustomerNameEditOn !== undefined
        ? !!f.photoSheetCustomerNameEditOn
        : Boolean(
            f.photoSheetCustomerName &&
              f.photoSheetCustomerName !== basePhotoCustomerName
          );
    const initPhotoCustomerName = initPhotoCustomerEditOn
      ? f.photoSheetCustomerName || ''
      : basePhotoCustomerName;

    const basePhotoAddress = composeAddressWithPin(
      initPropertyAddressInspectionText,
      initPropertyInspectionPin
    );
    const initPhotoAddressEditOn =
      f.photoSheetAddressEditOn !== undefined
        ? !!f.photoSheetAddressEditOn
        : Boolean(
            f.photoSheetAddress && f.photoSheetAddress !== basePhotoAddress
          );
    const initPhotoAddress = initPhotoAddressEditOn
      ? f.photoSheetAddress || ''
      : basePhotoAddress;

    // Section 17: Location Map
    const initLocMapLatEditOn =
      f.locationMapLatitudeEditOn !== undefined
        ? !!f.locationMapLatitudeEditOn
        : Boolean(
            f.locationMapLatitude &&
              sanitizeDecimalCoord(f.locationMapLatitude) !== initLatitude
          );
    const initLocMapLat = initLocMapLatEditOn
      ? sanitizeDecimalCoord(f.locationMapLatitude || '')
      : initLatitude;

    const initLocMapLngEditOn =
      f.locationMapLongitudeEditOn !== undefined
        ? !!f.locationMapLongitudeEditOn
        : Boolean(
            f.locationMapLongitude &&
              sanitizeDecimalCoord(f.locationMapLongitude) !== initLongitude
          );
    const initLocMapLng = initLocMapLngEditOn
      ? sanitizeDecimalCoord(f.locationMapLongitude || '')
      : initLongitude;

    return applyAllSuryodayDerivedFields({
      refNo: f.refNo || projectCode || '',
      bankName: initBankName,
      bankNameEditOn: !!f.bankNameEditOn,
      bankNameCustomMode: initBankCustomMode,
      bankNameCustom: f.bankNameCustom ?? (initBankCustomMode ? initBankName : ''),
      organizationNameAndRegNo: f.organizationNameEditOn
        ? (f.organizationNameAndRegNo ?? resolvedProfileOrg)
        : resolvedProfileOrg,
      organizationNameEditOn: !!f.organizationNameEditOn,
      applicationNo: initAppNoNA ? 'NA' : (f.applicationNo || ''),
      applicationNoNA: initAppNoNA,
      dateOfInspection: initInspectionDate,
      dateOfReport: initReportDate,
      dateOfReportEditOn: initDateOfReportEditOn,
      sameAsDateOfInspection: initSameAsInspection,

      // Section A: General details
      customerFullName: initCustomerFullName,
      customerPhone: initCustomerPhone,
      customerName: composeCustomerName(initCustomerFullName, initCustomerPhone),
      currentOwner: initCurrentOwner,
      currentOwnerSameAsCustomer: initCurrentOwnerSameAsCustomer,
      currentOwnerEditOn: initCurrentOwnerEditOn,
      proposedOwner: initProposedOwner,
      proposedOwnerSameAsCurrentOwner: initProposedOwnerSameAsCurrentOwner,
      proposedOwnerEditOn: initProposedOwnerEditOn,
      propertyAddressDocs: initPropertyAddressDocs,
      propertyAddressInspectionText: initPropertyAddressInspectionText,
      propertyInspectionPin: initPropertyInspectionPin,
      addressInspectionSameAsDocs: initAddressInspectionSameAsDocs,
      addressInspectionEditOn: initAddressInspectionEditOn,
      propertyAddressInspection: composeAddressWithPin(initPropertyAddressInspectionText, initPropertyInspectionPin),
      landmark: initLandmark,
      landmarkNA: initLandmarkNA,
      latitude: initLatitude,
      longitude: initLongitude,
      latLong: composeLatLong(initLatitude, initLongitude),
      identifiedThroughName: initIdentifiedName,
      identifiedThroughPhone: initIdentifiedPhone,
      identifiedThroughRelationship: initIdentifiedRel,
      identifiedThroughSelfCustomer: initIdentifiedSelf,
      identifiedThroughEditOn: initIdentifiedEditOn,
      propertyIdentifiedThrough: composeIdentifiedThrough(initIdentifiedName, initIdentifiedPhone, initIdentifiedRel),
      occupiedBy: initOccupiedBy,
      occupiedSince: initOccupiedSince,
      occupiedSinceNA: initOccupiedSinceNA,

      // Section B: Surrounding locality details
      withinLimitationOf: f.withinLimitationOf || '',
      habitationVicinity: f.habitationVicinity || '',
      classificationLocality: f.classificationLocality || '',
      approachRoadCondition: f.approachRoadCondition || '',
      amenitiesAvailability: f.amenitiesAvailability || '',

      // Section C: Property details
      propertyDescription: f.propertyDescription || '',
      propertyType: initPropertyType,
      propertyUsage: initPropertyUsage,
      propertyUsageSameAsType: initPropertyUsageSameAsType,
      propertyUsageEditOn: initPropertyUsageEditOn,

      // Boundaries
      boundaryEastSite: f.boundaryEastSite || p.boundaryEast || '',
      boundaryEastDeed: f.boundaryEastDeed || p.boundaryEast || '',
      boundaryEastSameAsSite: !!f.boundaryEastSameAsSite,
      boundaryEastDeedEditOn: !!f.boundaryEastDeedEditOn,
      boundaryWestSite: f.boundaryWestSite || p.boundaryWest || '',
      boundaryWestDeed: f.boundaryWestDeed || p.boundaryWest || '',
      boundaryWestSameAsSite: !!f.boundaryWestSameAsSite,
      boundaryWestDeedEditOn: !!f.boundaryWestDeedEditOn,
      boundaryNorthSite: f.boundaryNorthSite || p.boundaryNorth || '',
      boundaryNorthDeed: f.boundaryNorthDeed || p.boundaryNorth || '',
      boundaryNorthSameAsSite: !!f.boundaryNorthSameAsSite,
      boundaryNorthDeedEditOn: !!f.boundaryNorthDeedEditOn,
      boundarySouthSite: f.boundarySouthSite || p.boundarySouth || '',
      boundarySouthDeed: f.boundarySouthDeed || p.boundarySouth || '',
      boundarySouthSameAsSite: !!f.boundarySouthSameAsSite,
      boundarySouthDeedEditOn: !!f.boundarySouthDeedEditOn,
      boundaryRemark: initBoundaryRemark,
      boundaryRemarkEditOn: initBoundaryRemarkEditOn,
      boundaryRemarkNA: initBoundaryRemarkNA,
      plotDemarcated: f.plotDemarcated || 'No',

      // Section D: Structural details
      typeOfStructure: initTypeOfStructure,
      typeOfStructureNA: initTypeOfStructureNA,
      noOfFloorsSite: initNoOfFloorsSite,
      noOfFloorsPlan: initNoOfFloorsPlan,
      noOfFloorsPlanNotProvided: initNoOfFloorsPlanNotProvided,
      noOfFloorsPlanNA: initNoOfFloorsPlanNA,
      noOfFloorsSiteAndPlan: composeFloorsSiteAndPlan(initNoOfFloorsSite, initNoOfFloorsPlan),
      noOfWings: initNoOfWings,
      noOfWingsNA: initNoOfWingsNA,
      noOfFlatsPerFloor: initNoOfFlatsPerFloor,
      noOfFlatsPerFloorNA: initNoOfFlatsPerFloorNA,
      noOfLifts: initNoOfLifts,
      noOfLiftsNA: initNoOfLiftsNA,
      constructionProgress: initConstructionProgress,
      constructionProgressEditOn: initConstructionProgressEditOn,
      constructionRecommend: initConstructionRecommend,
      constructionRecommendEditOn: initConstructionRecommendEditOn,
      ageOfProperty: initAgeOfProperty,
      ageOfPropertyNA: initAgeOfPropertyNA,
      futureLife: initFutureLife,
      futureLifeEditOn: initFutureLifeEditOn,
      futureLifeNA: initFutureLifeNA,
      residualAge: initFutureLife,
      qualityOfConstruction: initQuality,
      qualityOfConstructionNA: initQualityNA,

      // Section E: Document details
      saleDeedDetails: initSaleDeed,
      saleDeedDetailsNA: initSaleDeedNA,
      constructionPermission: initConstPerm,
      constructionPermissionNA: initConstPermNA,
      constructionPermissionPlanNotProvided: initConstPermPlanNotProvided,
      completionCertificate: initCompCert,
      completionCertificateNA: initCompCertNA,
      approvedBuildingPlan: initApprovedPlan,
      approvedBuildingPlanNA: initApprovedPlanNA,
      approvedBuildingPlanPlanNotProvided: initApprovedPlanNotProvided,
      landTenure: f.landTenure || 'Freehold',
      otherDocuments: initOtherDocs,
      otherDocumentsNA: initOtherDocsNA,
      reraApplicable: initReraApplicable,
      reraRegNo: initReraRegNo,
      reraRegNoNA: initReraRegNoNA,
      reraRegNoEditOn: initReraRegNoEditOn,
      documentsProduced: initOtherDocs,
      ownershipType: f.ownershipType || '',
      approvedPlanStatus: f.approvedPlanStatus || 'No',

      // Section F: Valuation & Market Rates
      readyReckonerRate: initReadyReckonerRate,
      readyReckonerNotAvailable: initReadyReckonerNotAvailable,
      readyReckonerNA: initReadyReckonerNA,
      guidelineRateLand: initReadyReckonerRate,
      marketRateVicinity: initMarketRateVicinity,
      marketRateLand: initMarketRateVicinity,
      inquiriesFrom: f.inquiriesFrom || '',
      natureOfLand: f.natureOfLand || '',

      // Section G: Area Details (Land & Building)
      areaApprovedPlan: initAreaApprovedPlan,
      areaApprovedPlanNotProvided: initAreaApprovedPlanNotProvided,
      areaApprovedPlanNA: initAreaApprovedPlanNA,
      areaDocument: initAreaDoc,
      areaDocumentNA: initAreaDocNA,
      deedArea: initAreaDoc,
      areaSiteMeasurement: initAreaSite,
      areaSiteMeasurementNA: initAreaSiteNA,
      actualArea: initAreaSite,
      areaConsideredFar: initAreaConsideredFar,
      areaConsideredSameAsSite: initAreaConsideredSameAsSite,
      areaConsideredEditOn: initAreaConsideredEditOn,
      consideredArea: initAreaConsideredFar,
      farValue: initFarValue,
      deviationSanctionPlan: initDeviation,
      deviationSanctionPlanNA: initDeviationNA,
      riskOfDemolition: f.riskOfDemolition || 'Low',
      landMeasurementRemark: f.landMeasurementRemark || '',

      carpetAreaPlan: f.carpetAreaPlan || '',
      carpetAreaSite: f.carpetAreaSite || '',
      builtUpAreaPlan: f.builtUpAreaPlan || '',
      builtUpAreaSite: f.builtUpAreaSite || '',
      superBuiltUpAreaPlan: f.superBuiltUpAreaPlan || '',
      superBuiltUpAreaSite: f.superBuiltUpAreaSite || '',
      areaDeviation: initDeviation,

      // Section H: Valuation Details (Land & Building Method)
      landArea: initLandArea,
      landRate: initLandRate,
      landValue: String(f.landValue ?? ''),
      landValueEditOn: !!f.landValueEditOn,
      landRemark: initLandRemark,
      landRemarkNA: initLandRemarkNA,

      buildingRows: rawInitBuildingRows,
      totalBuildingValue: String(f.totalBuildingValue ?? ''),
      totalBuildingValueEditOn: !!f.totalBuildingValueEditOn,

      presentFMV: String(f.presentFMV ?? ''),
      presentFMVEditOn: !!f.presentFMVEditOn,
      completedBuildingValue100: String(f.completedBuildingValue100 ?? ''),
      completedBuildingValue100EditOn: !!f.completedBuildingValue100EditOn,
      completedFMV: String(f.completedFMV ?? ''),
      completedFMVEditOn: !!f.completedFMVEditOn,
      distressValue: String(f.distressValue ?? ''),
      distressValueEditOn: !!f.distressValueEditOn,
      replacementInsuranceValue: String(f.replacementInsuranceValue ?? ''),
      replacementInsuranceValueEditOn: !!f.replacementInsuranceValueEditOn,

      constructionEstimateCustomer: initConstEst,
      constructionEstimateCustomerNA: initConstEstNA,
      justifiedValue: initJustified,
      justifiedValueEditOn: !!f.justifiedValueEditOn,
      justifiedValueNA: initJustifiedNA,

      // Section I: Flat / Shop Area Details
      flatSectionSkipNA: initFlatSkipNA,
      flatAreaApprovedPlan: initFlatApprovedNA ? 'NA' : (f.flatAreaApprovedPlan || ''),
      flatAreaApprovedPlanNA: initFlatApprovedNA,
      flatAreaSiteMeasurement: initFlatSiteNA ? 'NA' : (f.flatAreaSiteMeasurement || ''),
      flatAreaSiteMeasurementNA: initFlatSiteNA,
      flatAreaDocument: initFlatDocNA ? 'NA' : (f.flatAreaDocument || ''),
      flatAreaDocumentNA: initFlatDocNA,
      flatSuperBuiltUpArea: initFlatSbuaNA ? 'NA' : (f.flatSuperBuiltUpArea || ''),
      flatSuperBuiltUpAreaNA: initFlatSbuaNA,
      flatDeviation: initFlatDevNA ? 'NA' : (f.flatDeviation || ''),
      flatDeviationNA: initFlatDevNA,
      flatRiskDemolition: initFlatRiskNA ? 'NA' : (f.flatRiskDemolition || 'No'),
      flatRiskDemolitionNA: initFlatRiskNA,

      // Section J: Valuation - By Sales Comparison Approach
      salesSkipNA: initSalesSkipNA,
      salesSbua: initSalesSbua,
      salesRate: initSalesRate,
      salesAmenities: initSalesAmenities,
      salesPresentMarketValue: String(f.salesPresentMarketValue ?? ''),
      salesPresentMarketValueEditOn: !!f.salesPresentMarketValueEditOn,
      salesFmvCompleted: String(f.salesFmvCompleted ?? ''),
      salesFmvCompletedEditOn: !!f.salesFmvCompletedEditOn,
      salesStage: initSalesStageEditOn ? legacySalesStage : initScheduleTotals.totalProgress,
      salesStageEditOn: initSalesStageEditOn,
      salesFmvPresent: String(f.salesFmvPresent ?? ''),
      salesFmvPresentEditOn: !!f.salesFmvPresentEditOn,
      salesDistressVal: String(f.salesDistressVal ?? ''),
      salesDistressValEditOn: !!f.salesDistressValEditOn,
      salesInsuranceVal: initSalesInsuranceVal,
      salesInsuranceValNA: initSalesInsuranceNA,

      // Section K & L: Observation & Remarks
      observations: initObservations,
      observationsNA: initObservationsNA,
      observationsNil: initObservationsNil,
      remarks: initRemarks,
      remarksNA: initRemarksNA,

      // Section M: Marketability
      marketabilityForSale: f.marketabilityForSale || '',
      marketabilityForLease: initMarketabilityForLease,
      marketabilityForLeaseNA: initMarketabilityForLeaseNA,

      // Section N: Declaration
      inspectingEngineer: initInspectingEngineer,
      inspectingEngineerEditOn: initEngEditOn,
      inspectionDate: initInspDateDeclEditOn ? (f.inspectionDate || '') : initInspectionDate,
      inspectionDateEditOn: initInspDateDeclEditOn,
      reportValidityDays: initValidityDays,
      reportValidityDaysEditOn: initValidityDaysEditOn,
      reportPlace: initReportPlace,
      reportPlaceEditOn: initPlaceEditOn,
      declarationReportDate: initDeclReportDate,
      declarationReportDateEditOn: initDeclReportDateEditOn,
      reportDate: initDeclReportDate,
      valuerStampEditOn: !!f.valuerStampEditOn,

      // Section 18: Schedule I
      scheduleIRows: initScheduleIRows,
      scheduleTotalProposed: initScheduleTotalProposed,
      scheduleTotalProposedEditOn: initScheduleTotalProposedEditOn,
      scheduleTotalProgress: initScheduleTotalProgress,
      scheduleTotalProgressEditOn: initScheduleTotalProgressEditOn,
      scheduleTotalRecommend: initScheduleTotalRecommend,
      scheduleTotalRecommendEditOn: initScheduleTotalRecommendEditOn,
      scheduleWorkDescription: initScheduleWorkDescription,
      scheduleWorkDescriptionEditOn: initScheduleWorkDescriptionEditOn,

      // Section 16 & Media Annexures
      photoListSelected: initPhotoListSelected,
      photoListCustomText: initPhotoListCustomText,
      photoListNames: composePhotoListNames(initPhotoListSelected, initPhotoListCustomText),
      photoSheetCustomerName: initPhotoCustomerName,
      photoSheetCustomerNameEditOn: initPhotoCustomerEditOn,
      photoSheetAddress: initPhotoAddress,
      photoSheetAddressEditOn: initPhotoAddressEditOn,
      propertyImages: f.propertyImages || [],
      propertyImageNames: f.propertyImageNames || [],
      documentImages: f.documentImages || [],
      documentImageNames: f.documentImageNames || [],
      locationMapImages: f.locationMapImages || [],
      locationMapLatitude: initLocMapLat,
      locationMapLatitudeEditOn: initLocMapLatEditOn,
      locationMapLongitude: initLocMapLng,
      locationMapLongitudeEditOn: initLocMapLngEditOn,
      mouzaMapImages: f.mouzaMapImages || [],
      sketchMapImages: f.sketchMapImages || [],
      cadastralMapImages: f.cadastralMapImages || [],
      bdaMapImages: f.bdaMapImages || [],
    });
  });

  const [saving, setSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'saved' | 'saving' | 'error'>('saved');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [showBucketModal, setShowBucketModal] = useState(false);

  const updateField = useCallback((key: string, value: SuryodayFormValue) => {
    setForm(prev => {
      const next: SuryodayFormState = { ...prev, [key]: value };
      const scalarVal = typeof value === 'string' || typeof value === 'number' ? value : '';
      const todayDate = formatReportDate(new Date());

      if (key === 'bankNameEditOn' && !value) {
        next.bankName = DEFAULT_SURYODAY_BANK_NAME;
        next.bankNameCustomMode = false;
        next.bankNameCustom = '';
      }

      if (key === 'organizationNameEditOn' && !value) {
        next.organizationNameAndRegNo = profileOrgDetails;
      }

      if (key === 'applicationNoNA') {
        next.applicationNo = value ? 'NA' : '';
      }

      if (key === 'dateOfInspection') {
        const strDate = String(value ?? '');
        next.inspectionDate = strDate;
        if (next.sameAsDateOfInspection && !next.dateOfReportEditOn) {
          next.dateOfReport = strDate;
          next.reportDate = strDate;
        }
      }

      if (key === 'sameAsDateOfInspection') {
        next.dateOfReportEditOn = false;
        const syncedDate = value ? (next.dateOfInspection || '') : todayDate;
        next.dateOfReport = syncedDate;
        next.reportDate = syncedDate;
      }

      if (key === 'dateOfReportEditOn') {
        if (!value) {
          const fallbackDate = next.sameAsDateOfInspection ? (next.dateOfInspection || '') : todayDate;
          next.dateOfReport = fallbackDate;
          next.reportDate = fallbackDate;
        }
      }

      if (key === 'dateOfReport') {
        next.reportDate = String(value ?? '');
      }

      // Section A: General details constraints & toggles
      if (key === 'customerPhone') {
        next.customerPhone = sanitizePhoneInput(value);
      }
      if (key === 'currentOwnerSameAsCustomer') {
        next.currentOwnerEditOn = false;
      }
      if (key === 'proposedOwnerSameAsCurrentOwner') {
        next.proposedOwnerEditOn = false;
      }
      if (key === 'addressInspectionSameAsDocs') {
        next.addressInspectionEditOn = false;
      }
      if (key === 'propertyInspectionPin') {
        next.propertyInspectionPin = sanitizePinInput(value);
      }
      if (key === 'landmarkNA') {
        next.landmark = value ? 'NA' : '';
      }
      if (key === 'latitude') {
        next.latitude = sanitizeDecimalCoord(value);
      }
      if (key === 'longitude') {
        next.longitude = sanitizeDecimalCoord(value);
      }
      if (key === 'identifiedThroughPhone') {
        next.identifiedThroughPhone = sanitizePhoneInput(value);
      }
      if (key === 'identifiedThroughSelfCustomer') {
        next.identifiedThroughEditOn = false;
        if (!value && prev.identifiedThroughRelationship === 'Self (Customer)') {
          next.identifiedThroughRelationship = '';
        }
      }
      if (key === 'occupiedBy') {
        if (value !== 'Vacant' && prev.occupiedBy === 'Vacant') {
          next.occupiedSinceNA = false;
          if (next.occupiedSince === 'NA') next.occupiedSince = '';
        }
      }
      if (key === 'occupiedSinceNA' && next.occupiedBy !== 'Vacant') {
        next.occupiedSince = value ? 'NA' : '';
      }

      // Section C: Property details constraints & toggles
      if (key === 'propertyUsageSameAsType') {
        next.propertyUsageEditOn = !value;
      }
      if (key === 'propertyUsageEditOn') {
        if (!value) {
          next.propertyUsageSameAsType = true;
        }
      }
      SURYODAY_BOUNDARY_DIRECTIONS.forEach(b => {
        if (key === b.sameKey) {
          next[b.editKey] = false;
        }
      });
      if (key === 'boundaryRemarkNA') {
        if (value) {
          next.boundaryRemark = 'NA';
        } else {
          next.boundaryRemark = next.boundaryRemarkEditOn
            ? ''
            : SURYODAY_DEFAULT_BOUNDARY_REMARK;
        }
      }
      if (key === 'boundaryRemarkEditOn' && !value && !next.boundaryRemarkNA) {
        next.boundaryRemark = SURYODAY_DEFAULT_BOUNDARY_REMARK;
      }

      // Section D: Structural details constraints & toggles
      if (key === 'typeOfStructureNA') {
        next.typeOfStructure = value ? 'NA' : '';
      }
      if (key === 'noOfFloorsPlanNotProvided') {
        if (value) next.noOfFloorsPlanNA = false;
        next.noOfFloorsPlan = value ? 'Plan not provided' : '';
      }
      if (key === 'noOfFloorsPlanNA') {
        if (value) next.noOfFloorsPlanNotProvided = false;
        next.noOfFloorsPlan = value ? 'NA' : '';
      }
      if (key === 'noOfWingsNA') {
        next.noOfWings = value ? 'NA' : '';
      }
      if (key === 'noOfFlatsPerFloorNA') {
        next.noOfFlatsPerFloor = value ? 'NA' : '';
      }
      if (key === 'noOfLiftsNA') {
        next.noOfLifts = value ? 'NA' : '';
      }
      if (key === 'constructionProgress') {
        next.constructionProgress = sanitizePercentage(scalarVal);
      }
      if (key === 'constructionRecommend') {
        next.constructionRecommend = sanitizePercentage(scalarVal);
      }
      if (key === 'ageOfPropertyNA') {
        next.ageOfProperty = value ? 'NA' : '';
      }
      if (key === 'ageOfProperty') {
        next.ageOfProperty = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'futureLifeNA') {
        next.futureLife = value ? 'NA' : '';
        if (value) next.futureLifeEditOn = false;
      }
      if (key === 'futureLife') {
        next.futureLife = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'qualityOfConstructionNA') {
        next.qualityOfConstruction = value ? 'NA' : 'Good';
      }

      // Section E: Documents details constraints & toggles
      if (key === 'saleDeedDetailsNA') {
        next.saleDeedDetails = value ? 'NA' : '';
      }
      if (key === 'constructionPermissionPlanNotProvided') {
        if (value) next.constructionPermissionNA = false;
        next.constructionPermission = value ? 'Plan not provided' : '';
      }
      if (key === 'constructionPermissionNA') {
        if (value) next.constructionPermissionPlanNotProvided = false;
        next.constructionPermission = value ? 'NA' : '';
      }
      if (key === 'completionCertificateNA') {
        next.completionCertificate = value ? 'NA' : '';
      }
      if (key === 'approvedBuildingPlanPlanNotProvided') {
        if (value) next.approvedBuildingPlanNA = false;
        next.approvedBuildingPlan = value ? 'Plan not provided' : '';
      }
      if (key === 'approvedBuildingPlanNA') {
        if (value) next.approvedBuildingPlanPlanNotProvided = false;
        next.approvedBuildingPlan = value ? 'NA' : '';
      }
      if (key === 'otherDocumentsNA') {
        next.otherDocuments = value ? 'NA' : '';
      }
      if (key === 'reraApplicable') {
        if (value === 'Not applicable') {
          next.reraRegNoEditOn = false;
        } else if (prev.reraApplicable === 'Not applicable') {
          next.reraRegNoEditOn = false;
          if (!next.reraRegNoNA && next.reraRegNo === 'NA') {
            next.reraRegNo = '';
          }
        }
      }
      if (key === 'reraRegNoNA') {
        next.reraRegNo = value ? 'NA' : '';
        if (value) next.reraRegNoEditOn = false;
      }
      if (key === 'reraRegNoEditOn' && !value && next.reraApplicable === 'Not applicable' && !next.reraRegNoNA) {
        next.reraRegNo = 'NA';
      }

      // Section F: Valuation constraints & toggles
      if (key === 'readyReckonerNotAvailable') {
        if (value) next.readyReckonerNA = false;
        next.readyReckonerRate = value ? 'Not Available' : '';
      }
      if (key === 'readyReckonerNA') {
        if (value) next.readyReckonerNotAvailable = false;
        next.readyReckonerRate = value ? 'NA' : '';
      }

      // Section G: Area details for Land & Building constraints & toggles
      if (key === 'areaApprovedPlanNotProvided') {
        if (value) next.areaApprovedPlanNA = false;
        next.areaApprovedPlan = value ? 'Plan not provided' : '';
      }
      if (key === 'areaApprovedPlanNA') {
        if (value) next.areaApprovedPlanNotProvided = false;
        next.areaApprovedPlan = value ? 'NA' : '';
      }
      if (key === 'areaDocumentNA') {
        next.areaDocument = value ? 'NA' : '';
      }
      if (key === 'areaSiteMeasurementNA') {
        next.areaSiteMeasurement = value ? 'NA' : '';
      }
      if (key === 'areaConsideredSameAsSite') {
        next.areaConsideredEditOn = false;
      }
      if (key === 'farValue') {
        next.farValue = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'deviationSanctionPlanNA') {
        next.deviationSanctionPlan = value ? 'NA' : '';
      }

      // Section H: Valuation - By Land & Building Method constraints & toggles
      if (key === 'landArea') {
        next.landArea = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'landRate') {
        next.landRate = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'landValue') {
        next.landValue = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'landRemarkNA') {
        next.landRemark = value ? 'NA' : '';
      }
      if (key === 'totalBuildingValue') {
        next.totalBuildingValue = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'presentFMV') {
        next.presentFMV = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'completedBuildingValue100') {
        next.completedBuildingValue100 = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'completedFMV') {
        next.completedFMV = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'distressValue') {
        next.distressValue = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'replacementInsuranceValue') {
        next.replacementInsuranceValue = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'constructionEstimateCustomerNA') {
        next.constructionEstimateCustomer = value ? 'NA' : '';
      }
      if (key === 'justifiedValue') {
        next.justifiedValue = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'justifiedValueNA') {
        next.justifiedValue = value ? 'NA' : '';
        if (value) next.justifiedValueEditOn = false;
      }

      // Section I: Flat / Shop / Office / Floor Area Details constraints & skip-all NA
      if (key === 'flatSectionSkipNA') {
        SURYODAY_FLAT_AREA_FIELD_PAIRS.forEach(({ field, na }) => {
          next[na] = !!value;
          next[field] = value ? 'NA' : '';
        });
      }
      SURYODAY_FLAT_AREA_FIELD_PAIRS.forEach(({ field, na }) => {
        if (key === na) {
          if (!value) {
            next.flatSectionSkipNA = false;
            next[field] = '';
          } else {
            next[field] = 'NA';
          }
        }
      });

      // Section J: Sales Comparison Approach constraints & skip-all
      if (key === 'salesSkipNA') {
        if (!value) {
          next.salesSbua = '';
          next.salesRate = '';
          next.salesAmenities = '';
          next.salesPresentMarketValueEditOn = false;
          next.salesFmvCompletedEditOn = false;
          next.salesStageEditOn = false;
          next.salesFmvPresentEditOn = false;
          next.salesDistressValEditOn = false;
          next.salesInsuranceValNA = false;
          next.salesInsuranceVal = '';
        }
      }
      if (key === 'salesSbua') {
        next.salesSbua = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesRate') {
        next.salesRate = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesAmenities') {
        next.salesAmenities = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesPresentMarketValue') {
        next.salesPresentMarketValue = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesFmvCompleted') {
        next.salesFmvCompleted = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesStage') {
        next.salesStage = sanitizePercentage(scalarVal);
      }
      if (key === 'salesFmvPresent') {
        next.salesFmvPresent = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesDistressVal') {
        next.salesDistressVal = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesInsuranceVal') {
        next.salesInsuranceVal = sanitizePositiveFloat(scalarVal);
      }
      if (key === 'salesInsuranceValNA') {
        next.salesInsuranceVal = value ? 'NA' : '';
      }

      // Section K: Observation constraints & toggles
      if (key === 'observationsNA') {
        if (value) next.observationsNil = false;
        next.observations = value ? 'NA' : '';
      }
      if (key === 'observationsNil') {
        if (value) next.observationsNA = false;
        next.observations = value ? 'Nil' : '';
      }

      // Section L: Remarks constraints
      if (key === 'remarksNA') {
        next.remarks = value ? 'NA' : '';
      }

      // Section M: Marketability constraints
      if (key === 'marketabilityForLeaseNA') {
        next.marketabilityForLease = value ? 'NA' : '';
      }

      // Section N: Declaration constraints & Edit Switch resets
      if (key === 'inspectingEngineerEditOn' && !value) {
        next.inspectingEngineer = profileInspectingEngineer;
      }
      if (key === 'reportValidityDays') {
        next.reportValidityDays = sanitizePositiveInt(scalarVal);
      }
      if (key === 'reportValidityDaysEditOn' && !value) {
        next.reportValidityDays = '45';
      }
      if (key === 'reportPlaceEditOn' && !value) {
        next.reportPlace = profileReportPlace;
      }

      // Section 17: Location Map coordinate sanitization
      if (key === 'locationMapLatitude') {
        next.locationMapLatitude = sanitizeDecimalCoord(value);
      }
      if (key === 'locationMapLongitude') {
        next.locationMapLongitude = sanitizeDecimalCoord(value);
      }

      // Section 18: Schedule I Footer Totals sanitization
      if (
        key === 'scheduleTotalProposed' ||
        key === 'scheduleTotalProgress' ||
        key === 'scheduleTotalRecommend'
      ) {
        next[key] = sanitizePercentage(scalarVal);
      }

      return applyAllSuryodayDerivedFields(next);
    });
  }, [profileOrgDetails, profileInspectingEngineer, profileReportPlace]);

  const earliestVisit = useMemo(() => {
    return getEarliestFieldVisit(form.propertyImages, prefill);
  }, [form.propertyImages, prefill]);

  const handleScheduleRowChange = (index: number, field: keyof ScheduleRow, val: unknown) => {
    setForm(prev => {
      const nextRows = [...(prev.scheduleIRows || DEFAULT_SCHEDULE_ROWS)];
      const current = nextRows[index] || DEFAULT_SCHEDULE_ROWS[index];
      const updated: ScheduleRow = { ...current };
      const scalarVal = typeof val === 'string' || typeof val === 'number' ? val : '';

      if (field === 'proposed') {
        updated.proposed = sanitizePercentage(scalarVal);
      } else if (field === 'proposedEditOn') {
        updated.proposedEditOn = !!val;
        if (!val) {
          updated.proposed = DEFAULT_SCHEDULE_ROWS[index].proposed;
        }
      } else if (field === 'completed') {
        updated.completed = String(val ?? '');
        if (val !== 'Completed work on site') {
          updated.done = false;
          updated.progressEditOn = false;
        }
        if (val === 'Not Started') {
          updated.progress = '0';
        }
      } else if (field === 'done') {
        updated.done = !!val;
        if (val) {
          updated.completed = 'Completed work on site';
          updated.progressEditOn = false;
          updated.progress = updated.proposed;
        } else {
          updated.progressEditOn = false;
        }
      } else if (field === 'progress') {
        updated.progress = sanitizePercentage(scalarVal);
      } else if (field === 'progressEditOn') {
        updated.progressEditOn = !!val;
      } else if (field === 'recommend') {
        updated.recommend = sanitizePercentage(scalarVal);
      } else if (field === 'recommendEditOn') {
        updated.recommendEditOn = !!val;
      }

      nextRows[index] = updated;
      return applyAllSuryodayDerivedFields({ ...prev, scheduleIRows: nextRows });
    });
  };

  const handleScheduleMarkAllCompleted = (checked: boolean) => {
    setForm(prev => {
      const sourceRows = Array.isArray(prev.scheduleIRows)
        ? prev.scheduleIRows
        : DEFAULT_SCHEDULE_ROWS;
      const nextRows = DEFAULT_SCHEDULE_ROWS.map((defRow, idx) => {
        const row = sourceRows[idx] || defRow;
        if (checked) {
          const proposedVal = row.proposedEditOn ? row.proposed : defRow.proposed;
          return {
            ...row,
            activity: defRow.activity,
            proposed: proposedVal,
            completed: 'Completed work on site',
            done: true,
            progressEditOn: false,
            progress: proposedVal,
            recommendEditOn: false,
            recommend: proposedVal,
          };
        }
        return {
          ...row,
          activity: defRow.activity,
          done: false,
          progressEditOn: false,
        };
      });
      return applyAllSuryodayDerivedFields({ ...prev, scheduleIRows: nextRows });
    });
  };

  const handleBuildingRowChange = (index: number, field: keyof BuildingRow, val: unknown) => {
    setForm(prev => {
      const nextRows = [...(prev.buildingRows || [])];
      const existing = nextRows[index];
      if (!existing) return prev;
      const scalarVal = typeof val === 'string' || typeof val === 'number' ? val : '';
      if (field === 'stageEditOn' || field === 'buildingValueEditOn') {
        nextRows[index] = { ...existing, [field]: Boolean(val) };
      } else if (field === 'area' || field === 'rate' || field === 'buildingValue') {
        const nextVal = /^n\/?a$/i.test(String(val ?? '').trim()) ? 'NA' : sanitizePositiveFloat(scalarVal);
        nextRows[index] = { ...existing, [field]: nextVal };
      } else if (field === 'stage') {
        nextRows[index] = { ...existing, stage: sanitizePercentage(scalarVal) };
      } else {
        nextRows[index] = { ...existing, [field]: String(val ?? '') };
      }
      return applyAllSuryodayDerivedFields({ ...prev, buildingRows: nextRows });
    });
  };

  const handleAddBuildingRow = () => {
    setForm(prev =>
      applyAllSuryodayDerivedFields({
        ...prev,
        buildingRows: [
          ...(prev.buildingRows || []),
          {
            id: String(Date.now()),
            floor: 'GF',
            area: '',
            rate: '',
            stage: '',
            stageEditOn: false,
            buildingValue: '0',
            buildingValueEditOn: false,
          },
        ],
      })
    );
  };

  const handleRemoveBuildingRow = (index: number) => {
    setForm(prev =>
      applyAllSuryodayDerivedFields({
        ...prev,
        buildingRows: (prev.buildingRows || []).filter((_, i: number) => i !== index),
      })
    );
  };

  // Upload handlers
  const { docUploading } = useDocumentUploadHandlers({
    projectId,
    fields: form,
    setFields: setForm,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { uploading: mapUploading, getMapSectionProps } = useMapUploadHandlers({
    projectId,
    fields: form,
    setFields: setForm,
    onFieldChange: (fieldKey, nextUrls) =>
      fieldKey === 'locationMapImages' && nextUrls.length > 1
        ? { locationMapImages: [nextUrls[nextUrls.length - 1]] }
        : {},
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { photoUploading, getPhotoSectionProps } = usePhotoUploadHandlers({
    projectId,
    fields: form,
    setFields: setForm,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const uploading = docUploading || !!mapUploading || photoUploading;
  // ═══════════════════════════════════════════════
  // AUTO-SAVE DRAFT ACTION
  // ═══════════════════════════════════════════════
  const handleSaveDraft = async () => {
    setSaving(true);
    setAutoSaveStatus('saving');
    try {
      await saveReportDraft(projectId, form);
      setAutoSaveStatus('saved');
      setMessage({ text: 'Report draft saved successfully', type: 'success' });
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setAutoSaveStatus('error');
      setMessage({ text: 'Failed to save draft: ' + errMsg, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewPDF = async () => {
    setPreviewing(true);
    try {
      const renderer = new PDFSuryodayRenderer({ ...form, projectCode });
      const pdfBytes = await renderer.render();
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setMessage({ text: 'Failed to generate PDF preview: ' + errMsg, type: 'error' });
    } finally {
      setPreviewing(false);
    }
  };

  const handleDownloadPDF = async () => {
    try {
      const renderer = new PDFSuryodayRenderer({ ...form, projectCode });
      const pdfBytes = await renderer.render();
      const blob = new Blob([new Uint8Array(pdfBytes)], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`Suryoday_Valuation_${form.refNo || projectCode || 'Report'}`)}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      const errMsg = err instanceof Error ? err.message : String(err);
      setMessage({ text: 'Failed to download PDF: ' + errMsg, type: 'error' });
    }
  };

  // 18 Floating Navigator Sections (0 numeric prefixes)
  const navSections = useMemo(
    () => [
      { id: 'sec-valuation-report', title: 'VALUATION REPORT' },
      { id: 'sec-general-details', title: 'A) General details' },
      { id: 'sec-surrounding-locality', title: 'B) Surrounding locality details' },
      { id: 'sec-property-details', title: 'C) Property details' },
      { id: 'sec-structural-details', title: 'D) Structural details' },
      { id: 'sec-documents-details', title: 'E) Documents details (Complete Details is to be mentioned)' },
      { id: 'sec-valuation', title: 'F) Valuation' },
      { id: 'sec-area-land-building', title: 'G) Area details for Land & Building (Min. Area to be consider for Valuation )' },
      { id: 'sec-valuation-land-building', title: 'H) Valuation - By Land & Building Method :' },
      { id: 'sec-flat-area', title: 'I) Area details for flat/shop/office/floor (Min. Area to be consider for Valuation )' },
      { id: 'sec-valuation-sales-comparison', title: 'J) Valuation - By Sales Comparison Approach' },
      { id: 'sec-observation', title: 'K) Observation (if any)' },
      { id: 'sec-remarks', title: 'L) Remarks (if any)' },
      { id: 'sec-marketability-details', title: 'M) MARKETABILITY :' },
      { id: 'sec-declaration', title: 'N) Declaration' },
      { id: 'sec-property-photos', title: 'Property Photos' },
      { id: 'sec-location-map', title: 'Location Map' },
      { id: 'sec-schedule-i', title: 'Schedule I' },
    ],
    []
  );

  return (
    <div className="space-y-6 pb-28 w-full">
      {/* ── Main Layout: Form (Left) & Floating Navigator (Right) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        {/* ── Left Form Column ── */}
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* Universal Bank Report Header */}
          <BankReportHeader
            bankName="Suryoday Small Finance Bank Limited"
            subclass="Standard Format"
            formatName="Affordable Housing / MSME Finance Valuation Format"
            serviceType={resolveReportService(prefill, form)}
            subjectType={resolveReportSubject(prefill, form)}
            prefill={prefill}
            clientType="organisation"
            category="Bank & FIS"
            onResetWizard={onResetWizard}
            earliestVisit={earliestVisit}
            projectCode={projectCode}
            message={message}
          />

          {/* 1. VALUATION REPORT (Top Header Section) */}
          <div id="sec-valuation-report">
            <Section title="VALUATION REPORT" number={1} defaultOpen={true}>
              <div className="space-y-4">
                {/* Container 1: Organization Header (Unheaded Container - Light Rose #FFF1F2) */}
                <div
                  className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                  style={{ backgroundColor: '#FFF1F2', borderColor: '#FECDD3' }}
                >
                  <div className="grid grid-cols-1 gap-4">
                    <Field
                      label={
                        <div className="flex items-center justify-between gap-3 w-full">
                          <span className="text-[#1F2937]">Bank / Client Name</span>
                          <SuryodayEditSwitch
                            checked={!!form.bankNameEditOn}
                            onToggle={next => updateField('bankNameEditOn', next)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SearchableBankDropdownWithCustom
                        value={form.bankName || DEFAULT_SURYODAY_BANK_NAME}
                        isCustomMode={!!form.bankNameCustomMode}
                        customValue={form.bankNameCustom || ''}
                        options={SURYODAY_BANK_OPTIONS}
                        disabled={isReadOnly || !form.bankNameEditOn}
                        onSelectPreset={opt => {
                          setForm(prev => ({
                            ...prev,
                            bankNameCustomMode: false,
                            bankNameCustom: '',
                            bankName: opt,
                          }));
                        }}
                        onSelectCustom={() => {
                          setForm(prev => ({
                            ...prev,
                            bankNameCustomMode: true,
                            bankName: prev.bankNameCustom || '',
                          }));
                        }}
                        onCustomInputChange={val => {
                          setForm(prev => ({
                            ...prev,
                            bankNameCustom: val,
                            bankName: val,
                          }));
                        }}
                      />
                    </Field>

                    <Field
                      label={
                        <div className="flex items-center justify-between gap-3 w-full">
                          <span className="text-[#1F2937]">Name of Organization & Register No.</span>
                          <SuryodayEditSwitch
                            checked={!!form.organizationNameEditOn}
                            onToggle={next => updateField('organizationNameEditOn', next)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      {(() => {
                        const orgText = String(form.organizationNameAndRegNo || '');
                        const orgLineCount = orgText
                          .split('\n')
                          .reduce((acc, line) => acc + Math.max(1, Math.ceil(line.length / 88)), 0);
                        const orgRows = Math.max(3, Math.min(10, orgLineCount));
                        const orgLocked = !form.organizationNameEditOn;
                        return (
                          <textarea
                            rows={orgRows}
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 bg-white text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 resize-y transition-all ${
                              orgLocked ? '!bg-white text-[#1F2937] cursor-not-allowed' : ''
                            }`}
                            value={orgText}
                            onChange={e => updateField('organizationNameAndRegNo', e.target.value)}
                            disabled={isReadOnly}
                            readOnly={orgLocked}
                            placeholder="Organization Name & Registration No..."
                          />
                        );
                      })()}
                    </Field>
                  </div>
                </div>

                {/* Container 2: Report Metadata (Unheaded Container - Light Sky Blue #F0F9FF) */}
                <div
                  className="rounded-xl border p-5 text-[#1F2937]"
                  style={{ backgroundColor: '#F0F9FF', borderColor: '#BAE6FD' }}
                >
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                    <Field
                      label={
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">Application. No. :</span>
                          <SuryodayInlineCheckbox
                            label="NA"
                            checked={!!form.applicationNoNA}
                            onChange={checked => updateField('applicationNoNA', checked)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <input
                        type="text"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                        value={form.applicationNoNA ? 'NA' : (form.applicationNo || '')}
                        onChange={e => updateField('applicationNo', e.target.value)}
                        disabled={isReadOnly || !!form.applicationNoNA}
                        placeholder="Enter Application No."
                      />
                    </Field>

                    <Field label={<span className="text-[#1F2937]">Date of inspection</span>}>
                      <BaseDateInput
                        value={form.dateOfInspection || ''}
                        onChange={val => updateField('dateOfInspection', val)}
                        disabled={isReadOnly}
                        className="border-gray-300 !bg-white !text-[#1F2937]"
                      />
                    </Field>

                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">Date of Report</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="Same as Date of inspection"
                              checked={!!form.sameAsDateOfInspection}
                              onChange={checked => updateField('sameAsDateOfInspection', checked)}
                              disabled={isReadOnly}
                            />
                            <SuryodayEditSwitch
                              checked={!!form.dateOfReportEditOn}
                              onToggle={next => updateField('dateOfReportEditOn', next)}
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      {(() => {
                        const isReportLocked = !form.dateOfReportEditOn;
                        const isSyncedWithInspection = !!form.sameAsDateOfInspection && isReportLocked;
                        const reportSyncTooltip = 'Prefill from section VALUATION REPORT, "Date of inspection"';
                        const reportDisplayDate = isSyncedWithInspection
                          ? (form.dateOfInspection || '')
                          : (form.dateOfReport || '');

                        return (
                          <div
                            className={`relative ${isSyncedWithInspection ? 'cursor-help' : ''}`}
                            title={isSyncedWithInspection ? reportSyncTooltip : undefined}
                          >
                            <div className={isSyncedWithInspection ? 'pointer-events-none' : ''}>
                              <BaseDateInput
                                value={reportDisplayDate}
                                onChange={val => updateField('dateOfReport', val)}
                                disabled={isReadOnly || isReportLocked}
                                className={`border-gray-300 !bg-white !text-[#1F2937] ${
                                  isSyncedWithInspection ? 'pr-14' : ''
                                }`}
                              />
                            </div>
                            {isSyncedWithInspection && (
                              <div
                                className="absolute inset-y-0 right-8 flex items-center cursor-help"
                                title={reportSyncTooltip}
                              >
                                <Lock className="w-3.5 h-3.5 text-emerald-700" />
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
          </div>

          {/* 2. A) General details */}
          <div id="sec-general-details">
            <Section title="A) General details" number={2} defaultOpen={true}>
              {/* Container 1: General details (Unheaded Container - Light Mint Green #ECFDF5) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#ECFDF5', borderColor: '#A7F3D0' }}
              >
                {/* 1. Name of the customer (Fixed Text + Fixed Phone) */}
                <Field label={<span className="text-[#1F2937]">1. Name of the customer</span>}>
                  <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_240px] gap-3">
                    <input
                      type="text"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                      value={form.customerFullName || ''}
                      onChange={e => updateField('customerFullName', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Customer Name"
                    />
                    <input
                      type="tel"
                      inputMode="numeric"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                      value={form.customerPhone || ''}
                      onChange={e => updateField('customerPhone', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Phone / Mobile No."
                    />
                  </div>
                </Field>

                {/* 2. Name of current owner & 3. Name of Proposed owner */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  {[
                    {
                      label: '2. Name of current owner',
                      fieldKey: 'currentOwner',
                      sameKey: 'currentOwnerSameAsCustomer',
                      editKey: 'currentOwnerEditOn',
                      sameLabel: 'Same as Customer',
                      tooltip: 'Prefill from section A, "Name of the customer"',
                      placeholder: 'Current Owner Name',
                    },
                    {
                      label: '3. Name of Proposed owner',
                      fieldKey: 'proposedOwner',
                      sameKey: 'proposedOwnerSameAsCurrentOwner',
                      editKey: 'proposedOwnerEditOn',
                      sameLabel: 'Same as Current Owner',
                      tooltip: 'Prefill from section A, "Name of current owner"',
                      placeholder: 'Proposed Owner Name',
                    },
                  ].map(cfg => {
                    const isSynced = !!form[cfg.sameKey];
                    const isLocked = isSynced && !form[cfg.editKey];
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <SuryodayInlineCheckbox
                                label={cfg.sameLabel}
                                checked={isSynced}
                                onChange={checked => updateField(cfg.sameKey, checked)}
                                disabled={isReadOnly}
                              />
                              {isSynced && (
                                <SuryodayEditSwitch
                                  checked={!!form[cfg.editKey]}
                                  onToggle={next => updateField(cfg.editKey, next)}
                                  disabled={isReadOnly}
                                />
                              )}
                            </div>
                          </div>
                        }
                      >
                        <SuryodayLockWrapper locked={isLocked} tooltip={cfg.tooltip}>
                          <input
                            type="text"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isLocked ? 'pr-9 cursor-not-allowed' : ''
                            } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                            value={readFormStr(form, cfg.fieldKey)}
                            onChange={e => updateField(cfg.fieldKey, e.target.value)}
                            disabled={isReadOnly}
                            readOnly={isLocked}
                            title={isLocked ? cfg.tooltip : undefined}
                            placeholder={cfg.placeholder}
                          />
                        </SuryodayLockWrapper>
                      </Field>
                    );
                  })}
                </div>

                {/* 4. Property address (as per docs) */}
                <Field label={<span className="text-[#1F2937]">4. Property address (as per docs)</span>}>
                  <SuryodayAutoTextarea
                    value={form.propertyAddressDocs || ''}
                    onChange={val => updateField('propertyAddressDocs', val)}
                    disabled={isReadOnly}
                    placeholder="Enter property address as per documents..."
                  />
                </Field>

                {/* 5. Property address (on inspection) with Pin code */}
                {(() => {
                  const isInspAddrSynced = !!form.addressInspectionSameAsDocs;
                  const isInspAddrLocked = isInspAddrSynced && !form.addressInspectionEditOn;
                  const inspAddrTooltip = 'Prefill from section A, "Property address (as per docs)"';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            5. Property address (on inspection) with Pin code
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="Same as Address (as per docs)"
                              checked={isInspAddrSynced}
                              onChange={checked => updateField('addressInspectionSameAsDocs', checked)}
                              disabled={isReadOnly}
                            />
                            {isInspAddrSynced && (
                              <SuryodayEditSwitch
                                checked={!!form.addressInspectionEditOn}
                                onToggle={next => updateField('addressInspectionEditOn', next)}
                                disabled={isReadOnly}
                              />
                            )}
                          </div>
                        </div>
                      }
                    >
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_180px] gap-3 items-start">
                        <SuryodayLockWrapper
                          locked={isInspAddrLocked}
                          tooltip={inspAddrTooltip}
                          isTextarea={true}
                        >
                          <SuryodayAutoTextarea
                            value={form.propertyAddressInspectionText || ''}
                            onChange={val => updateField('propertyAddressInspectionText', val)}
                            disabled={isReadOnly}
                            readOnly={isInspAddrLocked}
                            title={isInspAddrLocked ? inspAddrTooltip : undefined}
                            className={isInspAddrLocked ? 'pr-9' : ''}
                            placeholder="Enter property address on inspection..."
                          />
                        </SuryodayLockWrapper>
                        <input
                          type="text"
                          inputMode="numeric"
                          maxLength={6}
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                          value={form.propertyInspectionPin || ''}
                          onChange={e => updateField('propertyInspectionPin', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="Pin Code (6-digit)"
                        />
                      </div>
                    </Field>
                  );
                })()}

                {/* 6. Landmark & 7. Latitude & Longitude */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  <Field
                    label={
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">6. Landmark</span>
                        <SuryodayInlineCheckbox
                          label="NA"
                          checked={!!form.landmarkNA}
                          onChange={checked => updateField('landmarkNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <input
                      type="text"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                      value={form.landmarkNA ? 'NA' : (form.landmark || '')}
                      onChange={e => updateField('landmark', e.target.value)}
                      disabled={isReadOnly || !!form.landmarkNA}
                      placeholder="Nearest landmark"
                    />
                  </Field>

                  <Field label={<span className="text-[#1F2937]">7. Latitude & Longitude</span>}>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        inputMode="decimal"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                        value={form.latitude || ''}
                        onChange={e => updateField('latitude', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="Latitude (e.g. 20.2961)"
                      />
                      <input
                        type="text"
                        inputMode="decimal"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                        value={form.longitude || ''}
                        onChange={e => updateField('longitude', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="Longitude (e.g. 85.8245)"
                      />
                    </div>
                  </Field>
                </div>

                {/* 8. Property identified through Along with Contact no & Relationship with the customer. */}
                {(() => {
                  const isIdentSelf = !!form.identifiedThroughSelfCustomer;
                  const isIdentLocked = isIdentSelf && !form.identifiedThroughEditOn;
                  const identTooltip = 'Prefill from section A, "Name of the customer"';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            8. Property identified through Along with Contact no & Relationship with the customer.
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="Self (Customer)"
                              checked={isIdentSelf}
                              onChange={checked => updateField('identifiedThroughSelfCustomer', checked)}
                              disabled={isReadOnly}
                            />
                            {isIdentSelf && (
                              <SuryodayEditSwitch
                                checked={!!form.identifiedThroughEditOn}
                                onToggle={next => updateField('identifiedThroughEditOn', next)}
                                disabled={isReadOnly}
                              />
                            )}
                          </div>
                        </div>
                      }
                    >
                      <SuryodayLockWrapper locked={isIdentLocked} tooltip={identTooltip}>
                        <div
                          className={`grid grid-cols-1 md:grid-cols-3 gap-3 ${
                            isIdentLocked ? 'pr-8' : ''
                          }`}
                          title={isIdentLocked ? identTooltip : undefined}
                        >
                          <input
                            type="text"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isIdentLocked || isReadOnly ? 'cursor-not-allowed' : ''
                            }`}
                            value={form.identifiedThroughName || ''}
                            onChange={e => updateField('identifiedThroughName', e.target.value)}
                            disabled={isReadOnly}
                            readOnly={isIdentLocked}
                            title={isIdentLocked ? identTooltip : undefined}
                            placeholder="Person Name"
                          />
                          <input
                            type="tel"
                            inputMode="numeric"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isIdentLocked || isReadOnly ? 'cursor-not-allowed' : ''
                            }`}
                            value={form.identifiedThroughPhone || ''}
                            onChange={e => updateField('identifiedThroughPhone', e.target.value)}
                            disabled={isReadOnly}
                            readOnly={isIdentLocked}
                            title={isIdentLocked ? identTooltip : undefined}
                            placeholder="Contact No."
                          />
                          <input
                            type="text"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isIdentLocked || isReadOnly ? 'cursor-not-allowed' : ''
                            }`}
                            value={form.identifiedThroughRelationship || ''}
                            onChange={e => updateField('identifiedThroughRelationship', e.target.value)}
                            disabled={isReadOnly}
                            readOnly={isIdentLocked}
                            title={isIdentLocked ? identTooltip : undefined}
                            placeholder="Relationship with customer"
                          />
                        </div>
                      </SuryodayLockWrapper>
                    </Field>
                  );
                })()}

                {/* 9. Property currently occupied by & 10. If occupied, then since when */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  <Field
                    label={
                      <span className="text-[#1F2937]">
                        9. Property currently occupied by (owner/self/tenant/vacant)
                      </span>
                    }
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SURYODAY_OCCUPIED_OPTIONS.map(option => {
                        const isSelected = form.occupiedBy === option;
                        return (
                          <label
                            key={option}
                            className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all select-none !bg-white !text-[#1F2937] ${
                              isSelected
                                ? 'border-emerald-600 ring-2 ring-emerald-500/25'
                                : 'border-gray-300 hover:border-gray-400'
                            } ${isReadOnly ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                          >
                            <input
                              type="radio"
                              name="suryoday-occupied-by"
                              value={option}
                              checked={isSelected}
                              onChange={() => updateField('occupiedBy', option)}
                              disabled={isReadOnly}
                              className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>{option}</span>
                          </label>
                        );
                      })}
                    </div>
                  </Field>

                  {(() => {
                    const isVacantOccupied = form.occupiedBy === 'Vacant';
                    const isOccupiedSinceNA = isVacantOccupied || !!form.occupiedSinceNA;
                    return (
                      <Field
                        label={
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">10. If occupied, then since when</span>
                            <div
                              title={
                                isVacantOccupied
                                  ? 'Auto-set to NA when occupied by Vacant'
                                  : undefined
                              }
                            >
                              <SuryodayInlineCheckbox
                                label="NA"
                                checked={isOccupiedSinceNA}
                                onChange={checked => updateField('occupiedSinceNA', checked)}
                                disabled={isReadOnly || isVacantOccupied}
                              />
                            </div>
                          </div>
                        }
                      >
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                          value={isOccupiedSinceNA ? 'NA' : (form.occupiedSince || '')}
                          onChange={e => updateField('occupiedSince', e.target.value)}
                          disabled={isReadOnly || isOccupiedSinceNA}
                          placeholder="e.g. 2018 or Since 5 years"
                        />
                      </Field>
                    );
                  })()}
                </div>
              </div>
            </Section>
          </div>

          {/* 3. B) Surrounding locality details */}
          <div id="sec-surrounding-locality">
            <Section title="B) Surrounding locality details" number={3} defaultOpen={true}>
              {/* Container 1: Surrounding locality details (Unheaded Container - Light Amber #FFFBEB) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#FFFBEB', borderColor: '#FDE68A' }}
              >
                {/* 1, 2, 3: Limitation, Habitation & Vicinity, Classification of locality */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  {[
                    {
                      label: '1. With in the Limitation of',
                      fieldKey: 'withinLimitationOf',
                      options: SURYODAY_LIMITATION_OPTIONS,
                      customPlaceholder: 'Enter custom limit...',
                    },
                    {
                      label: '2. Habitation & Vicinity ( Surrounding Area )',
                      fieldKey: 'habitationVicinity',
                      options: SURYODAY_HABITATION_OPTIONS,
                      customPlaceholder: 'Enter custom habitation / vicinity...',
                    },
                    {
                      label: '3. Classification of locality.',
                      fieldKey: 'classificationLocality',
                      options: SURYODAY_CLASSIFICATION_OPTIONS,
                      customPlaceholder: 'Enter custom locality classification...',
                    },
                  ].map(cfg => (
                    <Field
                      key={cfg.fieldKey}
                      label={<span className="text-[#1F2937]">{cfg.label}</span>}
                    >
                      <SuryodayDropdownWithCustom
                        value={readFormStr(form, cfg.fieldKey)}
                        options={cfg.options}
                        onChange={val => updateField(cfg.fieldKey, val)}
                        disabled={isReadOnly}
                        customPlaceholder={cfg.customPlaceholder}
                      />
                    </Field>
                  ))}
                </div>

                {/* 4. Approach Road & 5. Availability of Amenities */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <Field
                    label={
                      <span className="text-[#1F2937]">
                        4. Condition of approach road along with road width
                      </span>
                    }
                  >
                    <input
                      type="text"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                      value={form.approachRoadCondition || ''}
                      onChange={e => updateField('approachRoadCondition', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="e.g. 10-Feet wide Road"
                    />
                  </Field>

                  <Field
                    label={
                      <span className="text-[#1F2937]">
                        5. Availability of Amenities such as Drinking water, Drainage Line, electricity, etc. and from.
                      </span>
                    }
                  >
                    <div className="space-y-2.5">
                      <input
                        type="text"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                        value={form.amenitiesAvailability || ''}
                        onChange={e => updateField('amenitiesAvailability', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="e.g. Within 1-2 Kms"
                      />
                      <div className="flex flex-wrap items-center gap-3 pt-0.5">
                        {SURYODAY_AMENITY_TAGS.map(tag => (
                          <SuryodayInlineCheckbox
                            key={tag}
                            label={tag}
                            checked={hasAmenityQuickTag(form.amenitiesAvailability, tag)}
                            onChange={checked =>
                              updateField(
                                'amenitiesAvailability',
                                toggleAmenityQuickTag(form.amenitiesAvailability, tag, checked)
                              )
                            }
                            disabled={isReadOnly}
                          />
                        ))}
                      </div>
                    </div>
                  </Field>
                </div>
              </div>
            </Section>
          </div>

          {/* 4. C) Property details */}
          <div id="sec-property-details">
            <Section title="C) Property details" number={4} defaultOpen={true}>
              <div className="space-y-4">
                {/* Container 1: Property details (Unheaded Container - Light Lavender #F5F3FF) */}
                <div
                  className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                  style={{ backgroundColor: '#F5F3FF', borderColor: '#DDD6FE' }}
                >
                  {/* 1. Description of property */}
                  <Field
                    label={<span className="text-[#1F2937]">1. Description of property</span>}
                  >
                    <SuryodayAutoTextarea
                      value={form.propertyDescription || ''}
                      onChange={val => updateField('propertyDescription', val)}
                      disabled={isReadOnly}
                      placeholder="e.g. Subject property is a G+2 residential building"
                    />
                  </Field>

                  {/* 2. Type of property & 3. Type of usage of entire property */}
                  {(() => {
                    const isUsageSynced = !!form.propertyUsageSameAsType;
                    const isUsageLocked = isUsageSynced && !form.propertyUsageEditOn;
                    const usageTooltip = 'Prefill from section C, "Type of property"';
                    return (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                        <Field
                          label={<span className="text-[#1F2937]">2. Type of property</span>}
                        >
                          <SuryodayDropdownWithCustom
                            value={form.propertyType || ''}
                            options={SURYODAY_PROPERTY_TYPE_OPTIONS}
                            onChange={val => updateField('propertyType', val)}
                            disabled={isReadOnly}
                            customPlaceholder="Enter custom Type of property..."
                          />
                        </Field>

                        <Field
                          label={
                            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                              <span className="text-[#1F2937]">
                                3. Type of usage of entire property
                              </span>
                              <div className="flex flex-wrap items-center gap-2">
                                <SuryodayInlineCheckbox
                                  label="Same as Type of Property"
                                  checked={isUsageSynced}
                                  onChange={checked =>
                                    updateField('propertyUsageSameAsType', checked)
                                  }
                                  disabled={isReadOnly}
                                />
                                <SuryodayEditSwitch
                                  checked={!!form.propertyUsageEditOn}
                                  onToggle={next => updateField('propertyUsageEditOn', next)}
                                  disabled={isReadOnly}
                                />
                              </div>
                            </div>
                          }
                        >
                          <SuryodayDropdownWithCustom
                            value={form.propertyUsage || ''}
                            options={SURYODAY_PROPERTY_USAGE_OPTIONS}
                            onChange={val => updateField('propertyUsage', val)}
                            disabled={isReadOnly}
                            locked={isUsageLocked}
                            lockTooltip={usageTooltip}
                            customPlaceholder="Enter custom property usage..."
                          />
                        </Field>
                      </div>
                    );
                  })()}
                </div>

                {/* Table 1: 4. Boundaries (Fixed 4-Row Table - Light Cyan #ECFEFF) */}
                <div
                  className="rounded-xl border p-5 space-y-3 text-[#1F2937]"
                  style={{ backgroundColor: '#ECFEFF', borderColor: '#A5F3FC' }}
                >
                  <h3 className="text-sm font-bold text-[#1F2937]">4. Boundaries</h3>
                  <div className="overflow-x-auto rounded-lg border border-[#A5F3FC] bg-white">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#ECFEFF]/70 text-[#1F2937] font-semibold border-b border-[#A5F3FC]">
                        <tr>
                          <th className="px-4 py-2.5 w-32">Direction</th>
                          <th className="px-4 py-2.5">As Per Site</th>
                          <th className="px-4 py-2.5">As per Sale deed</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#CFFAFE]">
                        {SURYODAY_BOUNDARY_DIRECTIONS.map(b => {
                          const isRowSynced = !!form[b.sameKey];
                          const isRowLocked = isRowSynced && !form[b.editKey];
                          const boundaryTooltip =
                            'Prefill from section C, "Boundaries - As Per Site"';
                          return (
                            <tr key={b.dir} className="align-bottom">
                              <td className="px-4 py-3 font-semibold text-[#1F2937] align-middle">
                                {b.label}
                              </td>
                              <td className="px-3 py-2.5">
                                <input
                                  type="text"
                                  className="w-full px-3 py-2 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                                  value={form[b.siteKey] || ''}
                                  onChange={e => updateField(b.siteKey, e.target.value)}
                                  disabled={isReadOnly}
                                  placeholder={`Enter ${b.label} boundary at site`}
                                />
                              </td>
                              <td className="px-3 py-2.5 space-y-1.5">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <SuryodayInlineCheckbox
                                    label="Same as Site"
                                    checked={isRowSynced}
                                    onChange={checked => updateField(b.sameKey, checked)}
                                    disabled={isReadOnly}
                                  />
                                  {isRowSynced && (
                                    <SuryodayEditSwitch
                                      checked={!!form[b.editKey]}
                                      onToggle={next => updateField(b.editKey, next)}
                                      disabled={isReadOnly}
                                    />
                                  )}
                                </div>
                                <SuryodayLockWrapper
                                  locked={isRowLocked}
                                  tooltip={boundaryTooltip}
                                >
                                  <input
                                    type="text"
                                    className={`w-full px-3 py-2 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                                      isRowLocked ? 'pr-9 cursor-not-allowed' : ''
                                    } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                                    value={form[b.deedKey] || ''}
                                    onChange={e => updateField(b.deedKey, e.target.value)}
                                    disabled={isReadOnly}
                                    readOnly={isRowLocked}
                                    title={isRowLocked ? boundaryTooltip : undefined}
                                    placeholder={`Enter ${b.label} boundary as per sale deed`}
                                  />
                                </SuryodayLockWrapper>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Container 2: Boundary Remarks & Demarcation (Unheaded Container - Light Peach #FFF7ED) */}
                <div
                  className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                  style={{ backgroundColor: '#FFF7ED', borderColor: '#FED7AA' }}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                    {(() => {
                      const isRemarkNA = !!form.boundaryRemarkNA;
                      const isRemarkEditable = !!form.boundaryRemarkEditOn && !isRemarkNA;
                      const isRemarkLocked = !isRemarkNA && !form.boundaryRemarkEditOn;
                      return (
                        <Field
                          label={
                            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                              <span className="text-[#1F2937]">Any Remark on Boundaries</span>
                              <div className="flex flex-wrap items-center gap-2">
                                <SuryodayInlineCheckbox
                                  label="NA"
                                  checked={isRemarkNA}
                                  onChange={checked => updateField('boundaryRemarkNA', checked)}
                                  disabled={isReadOnly}
                                />
                                <SuryodayEditSwitch
                                  checked={!!form.boundaryRemarkEditOn}
                                  onToggle={next => updateField('boundaryRemarkEditOn', next)}
                                  disabled={isReadOnly || isRemarkNA}
                                />
                              </div>
                            </div>
                          }
                        >
                          <SuryodayAutoTextarea
                            value={isRemarkNA ? 'NA' : (form.boundaryRemark || '')}
                            onChange={val => updateField('boundaryRemark', val)}
                            disabled={isReadOnly || isRemarkNA}
                            readOnly={isRemarkLocked}
                            placeholder={
                              isRemarkEditable
                                ? 'Enter remarks on boundaries...'
                                : SURYODAY_DEFAULT_BOUNDARY_REMARK
                            }
                          />
                        </Field>
                      );
                    })()}

                    <Field
                      label={
                        <span className="text-[#1F2937]">5. Plot demarcated at site</span>
                      }
                    >
                      <div className="grid grid-cols-2 gap-3">
                        {SURYODAY_PLOT_DEMARCATED_OPTIONS.map(option => {
                          const isSelected = form.plotDemarcated === option;
                          return (
                            <label
                              key={option}
                              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all select-none !bg-white !text-[#1F2937] ${
                                isSelected
                                  ? 'border-emerald-600 ring-2 ring-emerald-500/25'
                                  : 'border-gray-300 hover:border-gray-400'
                              } ${isReadOnly ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                            >
                              <input
                                type="radio"
                                name="suryoday-plot-demarcated"
                                value={option}
                                checked={isSelected}
                                onChange={() => updateField('plotDemarcated', option)}
                                disabled={isReadOnly}
                                className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500"
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    </Field>
                  </div>
                </div>
              </div>
            </Section>
          </div>

          {/* 5. D) Structural details */}
          <div id="sec-structural-details">
            <Section title="D) Structural details" number={5} defaultOpen={true}>
              {/* Container 1: Structural details (Unheaded Container - Light Indigo #EEF2FF) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#EEF2FF', borderColor: '#C7D2FE' }}
              >
                {/* 1. Type of structure & 2. No. of floors as per site and as per Plan */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <Field
                    label={
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">1. Type of structure</span>
                        <SuryodayInlineCheckbox
                          label="NA"
                          checked={!!form.typeOfStructureNA}
                          onChange={checked => updateField('typeOfStructureNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <SuryodayDropdownWithCustom
                      value={form.typeOfStructure || ''}
                      options={SURYODAY_STRUCTURE_TYPE_OPTIONS}
                      onChange={val => updateField('typeOfStructure', val)}
                      disabled={isReadOnly}
                      isNA={!!form.typeOfStructureNA}
                      customPlaceholder="Enter custom Type of structure..."
                    />
                  </Field>

                  <Field
                    label={
                      <span className="text-[#1F2937]">
                        2. No. of floors as per site and as per Plan
                      </span>
                    }
                  >
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
                      <div className="space-y-1">
                        <span className="block text-[11px] font-semibold text-[#1F2937] normal-case">
                          As per Site
                        </span>
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                          value={form.noOfFloorsSite || ''}
                          onChange={e => updateField('noOfFloorsSite', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="e.g. G+2"
                        />
                      </div>

                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-semibold text-[#1F2937] normal-case">
                            As per Plan
                          </span>
                          <div className="flex items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="Plan not provided"
                              checked={!!form.noOfFloorsPlanNotProvided}
                              onChange={checked =>
                                updateField('noOfFloorsPlanNotProvided', checked)
                              }
                              disabled={isReadOnly}
                            />
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={!!form.noOfFloorsPlanNA}
                              onChange={checked => updateField('noOfFloorsPlanNA', checked)}
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                          value={
                            form.noOfFloorsPlanNotProvided
                              ? 'Plan not provided'
                              : form.noOfFloorsPlanNA
                              ? 'NA'
                              : (form.noOfFloorsPlan || '')
                          }
                          onChange={e => updateField('noOfFloorsPlan', e.target.value)}
                          disabled={
                            isReadOnly ||
                            !!form.noOfFloorsPlanNotProvided ||
                            !!form.noOfFloorsPlanNA
                          }
                          placeholder="e.g. G+2"
                        />
                      </div>
                    </div>
                  </Field>
                </div>

                {/* 3. No. of wings, 4. No. of flats on each floor & Position of Unit, 5. No. of lifts in Building */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {[
                    {
                      label: '3. No. of wings',
                      fieldKey: 'noOfWings',
                      naKey: 'noOfWingsNA',
                      placeholder: 'e.g. 1 / 2',
                    },
                    {
                      label: '4. No. of flats on each floor & Position of Unit',
                      fieldKey: 'noOfFlatsPerFloor',
                      naKey: 'noOfFlatsPerFloorNA',
                      placeholder: 'e.g. 4 Flats / Corner Unit',
                    },
                    {
                      label: '5. No. of lifts in Building',
                      fieldKey: 'noOfLifts',
                      naKey: 'noOfLiftsNA',
                      placeholder: 'e.g. 1 / 2',
                    },
                  ].map(cfg => {
                    const isNA = !!form[cfg.naKey];
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={isNA}
                              onChange={checked => updateField(cfg.naKey, checked)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                          value={isNA ? 'NA' : readFormStr(form, cfg.fieldKey)}
                          onChange={e => updateField(cfg.fieldKey, e.target.value)}
                          disabled={isReadOnly || isNA}
                          placeholder={cfg.placeholder}
                        />
                      </Field>
                    );
                  })}
                </div>

                {/* 6. Stage of Construction (Progress & Recommend prefilled from Schedule I) */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  {[
                    {
                      label:
                        '6. Stage of Construction (For Details Please refer Schedule I ) — Progress',
                      fieldKey: 'constructionProgress',
                      editKey: 'constructionProgressEditOn',
                      tooltip: 'Prefill from section Schedule I, "Total - Progress"',
                      placeholder: '0',
                    },
                    {
                      label:
                        '6. Stage of Construction (For Details Please refer Schedule I ) — Recommend',
                      fieldKey: 'constructionRecommend',
                      editKey: 'constructionRecommendEditOn',
                      tooltip: 'Prefill from section Schedule I, "Total - Recommend"',
                      placeholder: '0',
                    },
                  ].map(cfg => {
                    const isLocked = !form[cfg.editKey];
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayEditSwitch
                              checked={!!form[cfg.editKey]}
                              onToggle={next => updateField(cfg.editKey, next)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <div
                          className={`relative ${isLocked ? 'cursor-help' : ''}`}
                          title={isLocked ? cfg.tooltip : undefined}
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isLocked ? 'pr-14 cursor-not-allowed' : 'pr-9'
                            } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                            value={readFormStr(form, cfg.fieldKey)}
                            onChange={e => updateField(cfg.fieldKey, e.target.value)}
                            disabled={isReadOnly}
                            readOnly={isLocked}
                            title={isLocked ? cfg.tooltip : undefined}
                            placeholder={cfg.placeholder}
                          />
                          <div className="absolute inset-y-0 right-3 flex items-center gap-1.5">
                            {isLocked && (
                              <span
                                className="cursor-help flex items-center"
                                title={cfg.tooltip}
                              >
                                <Lock className="w-3.5 h-3.5 text-emerald-700" />
                              </span>
                            )}
                            <span className="text-xs font-semibold text-gray-500 pointer-events-none">
                              %
                            </span>
                          </div>
                        </div>
                      </Field>
                    );
                  })}
                </div>

                {/* 7. Age, 8. Future life (Auto: 60 - Age), 9. Quality of construction */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {/* 7. Age of the property */}
                  <Field
                    label={
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">7. Age of the property</span>
                        <SuryodayInlineCheckbox
                          label="NA"
                          checked={!!form.ageOfPropertyNA}
                          onChange={checked => updateField('ageOfPropertyNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <div className="relative">
                      <input
                        type="text"
                        inputMode="decimal"
                        className="w-full px-3 py-2.5 pr-14 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                        value={form.ageOfPropertyNA ? 'NA' : (form.ageOfProperty || '')}
                        onChange={e => updateField('ageOfProperty', e.target.value)}
                        disabled={isReadOnly || !!form.ageOfPropertyNA}
                        placeholder="e.g. 5"
                      />
                      {!form.ageOfPropertyNA && (
                        <span className="absolute inset-y-0 right-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
                          Years
                        </span>
                      )}
                    </div>
                  </Field>

                  {/* 8. Future life of the property */}
                  {(() => {
                    const isFutureNA = !!form.futureLifeNA;
                    const isFutureLocked = !isFutureNA && !form.futureLifeEditOn;
                    const futureTooltip = 'Auto calculating from 60 - Age of the property';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">8. Future life of the property</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <SuryodayInlineCheckbox
                                label="NA"
                                checked={isFutureNA}
                                onChange={checked => updateField('futureLifeNA', checked)}
                                disabled={isReadOnly}
                              />
                              <SuryodayEditSwitch
                                checked={!!form.futureLifeEditOn}
                                onToggle={next => updateField('futureLifeEditOn', next)}
                                disabled={isReadOnly || isFutureNA}
                              />
                            </div>
                          </div>
                        }
                      >
                        <div
                          className={`relative ${isFutureLocked ? 'cursor-help' : ''}`}
                          title={isFutureLocked ? futureTooltip : undefined}
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isFutureNA
                                ? 'disabled:text-gray-500 disabled:cursor-not-allowed'
                                : isFutureLocked
                                ? 'pr-20 cursor-not-allowed'
                                : 'pr-14'
                            } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                            value={isFutureNA ? 'NA' : (form.futureLife || '')}
                            onChange={e => updateField('futureLife', e.target.value)}
                            disabled={isReadOnly || isFutureNA}
                            readOnly={isFutureLocked}
                            title={isFutureLocked ? futureTooltip : undefined}
                            placeholder="e.g. 55"
                          />
                          {!isFutureNA && (
                            <div className="absolute inset-y-0 right-3 flex items-center gap-1.5">
                              {isFutureLocked && (
                                <span
                                  className="cursor-help flex items-center"
                                  title={futureTooltip}
                                >
                                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                                </span>
                              )}
                              <span className="text-xs font-semibold text-gray-500 pointer-events-none">
                                Years
                              </span>
                            </div>
                          )}
                        </div>
                      </Field>
                    );
                  })()}

                  {/* 9. Quality of construction */}
                  <Field
                    label={
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">9. Quality of construction</span>
                        <SuryodayInlineCheckbox
                          label="NA"
                          checked={!!form.qualityOfConstructionNA}
                          onChange={checked => updateField('qualityOfConstructionNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <select
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                      value={
                        form.qualityOfConstructionNA ? '__NA__' : (form.qualityOfConstruction || '')
                      }
                      onChange={e => updateField('qualityOfConstruction', e.target.value)}
                      disabled={isReadOnly || !!form.qualityOfConstructionNA}
                    >
                      {form.qualityOfConstructionNA && <option value="__NA__">NA</option>}
                      <option value="">-- Select --</option>
                      {SURYODAY_QUALITY_CONSTRUCTION_OPTIONS.map(opt => (
                        <option key={opt} value={opt}>
                          {opt}
                        </option>
                      ))}
                    </select>
                  </Field>
                </div>
              </div>
            </Section>
          </div>

          {/* 6. E) Documents details (Complete Details is to be mentioned) */}
          <div id="sec-documents-details">
            <Section
              title="E) Documents details (Complete Details is to be mentioned)"
              number={6}
              defaultOpen={true}
            >
              {/* Container 1: Documents details (Unheaded Container - Light Lime #F7FEE7) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#F7FEE7', borderColor: '#D9F99D' }}
              >
                {/* 1. Sale Deed or Agreement for Sale */}
                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        1. Sale Deed or Agreement for Sale or any other, Etc. ( Input the details such as Agreement between, Dated, Regd. No., Sro No., Agreement Amount )
                      </span>
                      <SuryodayInlineCheckbox
                        label="NA"
                        checked={!!form.saleDeedDetailsNA}
                        onChange={checked => updateField('saleDeedDetailsNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SuryodayAutoTextarea
                    value={form.saleDeedDetailsNA ? 'NA' : (form.saleDeedDetails || '')}
                    onChange={val => updateField('saleDeedDetails', val)}
                    disabled={isReadOnly || !!form.saleDeedDetailsNA}
                    placeholder="Agreement between, Dated, Regd. No., SRO No., Agreement Amount..."
                  />
                </Field>

                {/* 2. Construction Permission, 3. Completion Certificate, 4. Approved Building Plan */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {[
                    {
                      label: '2. Construction Permission (with Authority name & Sanction No.)',
                      fieldKey: 'constructionPermission',
                      naKey: 'constructionPermissionNA',
                      planNotProvidedKey: 'constructionPermissionPlanNotProvided',
                      placeholder: 'Authority name & Sanction No.',
                    },
                    {
                      label: '3. Completion Certificate (with Authority name & Sanction No.)',
                      fieldKey: 'completionCertificate',
                      naKey: 'completionCertificateNA',
                      placeholder: 'Authority name & Sanction No.',
                    },
                    {
                      label: '4. Approved Building Plan ( with Sanction No & Date )',
                      fieldKey: 'approvedBuildingPlan',
                      naKey: 'approvedBuildingPlanNA',
                      planNotProvidedKey: 'approvedBuildingPlanPlanNotProvided',
                      placeholder: 'Sanction No. & Date',
                    },
                  ].map(cfg => {
                    const isNA = !!form[cfg.naKey];
                    const isPlanNotProvided = Boolean(
                      cfg.planNotProvidedKey && form[cfg.planNotProvidedKey]
                    );
                    const isStatusLocked = isNA || isPlanNotProvided;
                    const displayValue = isPlanNotProvided
                      ? 'Plan not provided'
                      : isNA
                      ? 'NA'
                      : readFormStr(form, cfg.fieldKey);
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <div className="flex flex-wrap items-center gap-2">
                              {cfg.planNotProvidedKey && (
                                <SuryodayInlineCheckbox
                                  label="Plan not provided"
                                  checked={isPlanNotProvided}
                                  onChange={checked =>
                                    updateField(cfg.planNotProvidedKey!, checked)
                                  }
                                  disabled={isReadOnly}
                                />
                              )}
                              <SuryodayInlineCheckbox
                                label="NA"
                                checked={isNA}
                                onChange={checked => updateField(cfg.naKey, checked)}
                                disabled={isReadOnly}
                              />
                            </div>
                          </div>
                        }
                      >
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                          value={displayValue}
                          onChange={e => updateField(cfg.fieldKey, e.target.value)}
                          disabled={isReadOnly || isStatusLocked}
                          placeholder={cfg.placeholder}
                        />
                      </Field>
                    );
                  })}
                </div>

                {/* 5. Land freehold or leasehold & 6. Other Documents if any */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <Field
                    label={<span className="text-[#1F2937]">5. Land freehold or leasehold</span>}
                  >
                    <div className="grid grid-cols-2 gap-3">
                      {SURYODAY_LAND_TENURE_OPTIONS.map(option => {
                        const isSelected = form.landTenure === option;
                        return (
                          <label
                            key={option}
                            className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all select-none !bg-white !text-[#1F2937] ${
                              isSelected
                                ? 'border-emerald-600 ring-2 ring-emerald-500/25'
                                : 'border-gray-300 hover:border-gray-400'
                            } ${isReadOnly ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                          >
                            <input
                              type="radio"
                              name="suryoday-land-tenure"
                              value={option}
                              checked={isSelected}
                              onChange={() => updateField('landTenure', option)}
                              disabled={isReadOnly}
                              className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>{option}</span>
                          </label>
                        );
                      })}
                    </div>
                  </Field>

                  <Field
                    label={
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">6. Other Documents if any</span>
                        <SuryodayInlineCheckbox
                          label="NA"
                          checked={!!form.otherDocumentsNA}
                          onChange={checked => updateField('otherDocumentsNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <SuryodayAutoTextarea
                      value={form.otherDocumentsNA ? 'NA' : (form.otherDocuments || '')}
                      onChange={val => updateField('otherDocuments', val)}
                      disabled={isReadOnly || !!form.otherDocumentsNA}
                      placeholder="List any other documents produced..."
                    />
                  </Field>
                </div>

                {/* 7. RERA (Applicable / Not applicable) & RERA (REG No:-) */}
                {(() => {
                  const isReraNotApplicable = form.reraApplicable === 'Not applicable';
                  const isReraRegNA = !!form.reraRegNoNA;
                  const isReraRegLocked =
                    !isReraRegNA && isReraNotApplicable && !form.reraRegNoEditOn;
                  return (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                      <Field
                        label={
                          <span className="text-[#1F2937]">
                            7. RERA (Applicable / Not applicable)
                          </span>
                        }
                      >
                        <div className="grid grid-cols-2 gap-3">
                          {SURYODAY_RERA_APPLICABILITY_OPTIONS.map(option => {
                            const isSelected = form.reraApplicable === option;
                            return (
                              <label
                                key={option}
                                className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all select-none !bg-white !text-[#1F2937] ${
                                  isSelected
                                    ? 'border-emerald-600 ring-2 ring-emerald-500/25'
                                    : 'border-gray-300 hover:border-gray-400'
                                } ${isReadOnly ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                              >
                                <input
                                  type="radio"
                                  name="suryoday-rera-applicable"
                                  value={option}
                                  checked={isSelected}
                                  onChange={() => updateField('reraApplicable', option)}
                                  disabled={isReadOnly}
                                  className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500"
                                />
                                <span>{option}</span>
                              </label>
                            );
                          })}
                        </div>
                      </Field>

                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">7. RERA (REG No:-)</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <SuryodayInlineCheckbox
                                label="NA"
                                checked={isReraRegNA}
                                onChange={checked => updateField('reraRegNoNA', checked)}
                                disabled={isReadOnly}
                              />
                              {isReraNotApplicable && (
                                <SuryodayEditSwitch
                                  checked={!!form.reraRegNoEditOn}
                                  onToggle={next => updateField('reraRegNoEditOn', next)}
                                  disabled={isReadOnly || isReraRegNA}
                                />
                              )}
                            </div>
                          </div>
                        }
                      >
                        <input
                          type="text"
                          className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all ${
                            isReraRegLocked ? 'cursor-not-allowed' : ''
                          }`}
                          value={isReraRegNA ? 'NA' : (form.reraRegNo || '')}
                          onChange={e => updateField('reraRegNo', e.target.value)}
                          disabled={isReadOnly || isReraRegNA}
                          readOnly={isReraRegLocked}
                          placeholder="Enter RERA Registration No."
                        />
                      </Field>
                    </div>
                  );
                })()}
              </div>
            </Section>
          </div>

          {/* 7. F) Valuation */}
          <div id="sec-valuation">
            <Section title="F) Valuation" number={7} defaultOpen={true}>
              {/* Container 1: Valuation (Unheaded Container - Light Pink #FDF2F8) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#FDF2F8', borderColor: '#FBCFE8' }}
              >
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                  {/* 1. Ready Reckoner Rate */}
                  {(() => {
                    const isReadyNotAvailable = !!form.readyReckonerNotAvailable;
                    const isReadyNA = !!form.readyReckonerNA;
                    const isReadyLocked = isReadyNotAvailable || isReadyNA;
                    const readyDisplayValue = isReadyNotAvailable
                      ? 'Not Available'
                      : isReadyNA
                      ? 'NA'
                      : (form.readyReckonerRate || '');
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">1. Ready Reckoner Rate</span>
                            <div className="flex flex-wrap items-center gap-2">
                              <SuryodayInlineCheckbox
                                label="Not Available"
                                checked={isReadyNotAvailable}
                                onChange={checked =>
                                  updateField('readyReckonerNotAvailable', checked)
                                }
                                disabled={isReadOnly}
                              />
                              <SuryodayInlineCheckbox
                                label="NA"
                                checked={isReadyNA}
                                onChange={checked => updateField('readyReckonerNA', checked)}
                                disabled={isReadOnly}
                              />
                            </div>
                          </div>
                        }
                      >
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                          value={readyDisplayValue}
                          onChange={e => updateField('readyReckonerRate', e.target.value)}
                          disabled={isReadOnly || isReadyLocked}
                          placeholder="e.g. Rs. 2500/- per sqft"
                        />
                      </Field>
                    );
                  })()}

                  {/* 2. Market rates (Range) of properties in the vicinity and surrounding area */}
                  <Field
                    label={
                      <span className="text-[#1F2937]">
                        2. Market rates (Range) of properties in the vicinity and surrounding area
                      </span>
                    }
                  >
                    <input
                      type="text"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                      value={form.marketRateVicinity || ''}
                      onChange={e => updateField('marketRateVicinity', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="e.g. Rs.3000/- to Rs.3500/- per sqft of land"
                    />
                  </Field>

                  {/* 3. Inquiries made from */}
                  <Field label={<span className="text-[#1F2937]">3. Inquiries made from</span>}>
                    <SuryodayDropdownWithCustom
                      value={form.inquiriesFrom || ''}
                      options={SURYODAY_INQUIRIES_FROM_OPTIONS}
                      onChange={val => updateField('inquiriesFrom', val)}
                      disabled={isReadOnly}
                      customPlaceholder="Enter custom inquiry source..."
                    />
                  </Field>
                </div>

                {/* Static Footer Note (Read-only UI Text) */}
                <div className="rounded-lg border border-[#FBCFE8] bg-white/80 px-4 py-2.5 text-sm font-semibold text-[#1F2937] select-none">
                  The valuation of the property is as Follow ( Based on details available & provided) :-
                </div>
              </div>
            </Section>
          </div>

          {/* 8. G) Area details for Land & Building (Min. Area to be consider for Valuation ) */}
          <div id="sec-area-land-building">
            <Section
              title="G) Area details for Land & Building (Min. Area to be consider for Valuation )"
              number={8}
              defaultOpen={true}
            >
              {/* Container 1: Area details for Land & Building (Unheaded Container - Light Teal #F0FDFA) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#F0FDFA', borderColor: '#99F6E4' }}
              >
                {/* 1. Land Area & BUA as per Approved Plan (Sq. Ft.) */}
                {(() => {
                  const isPlanNotProvided = !!form.areaApprovedPlanNotProvided;
                  const isPlanNA = !!form.areaApprovedPlanNA;
                  const isPlanLocked = isPlanNotProvided || isPlanNA;
                  const planDisplay = isPlanNotProvided
                    ? 'Plan not provided'
                    : isPlanNA
                    ? 'NA'
                    : (form.areaApprovedPlan || '');
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            1. Land Area & BUA as per Approved Plan (Sq. Ft.)
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="Plan not provided"
                              checked={isPlanNotProvided}
                              onChange={checked =>
                                updateField('areaApprovedPlanNotProvided', checked)
                              }
                              disabled={isReadOnly}
                            />
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={isPlanNA}
                              onChange={checked => updateField('areaApprovedPlanNA', checked)}
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SuryodayAutoTextarea
                        value={planDisplay}
                        onChange={val => updateField('areaApprovedPlan', val)}
                        disabled={isReadOnly || isPlanLocked}
                        placeholder="Enter Land Area & BUA as per Approved Plan (Sq. Ft.)..."
                      />
                    </Field>
                  );
                })()}

                {/* 2. As per Document & 3. As per Site Measurement */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {[
                    {
                      label: '2. Land Area & BUA as per Document. (Sq. Ft.)',
                      fieldKey: 'areaDocument',
                      naKey: 'areaDocumentNA',
                      placeholder: 'Enter Land Area & BUA as per Document...',
                    },
                    {
                      label: '3. Land Area & BUA as per Site Measurement (Sq. Ft.)',
                      fieldKey: 'areaSiteMeasurement',
                      naKey: 'areaSiteMeasurementNA',
                      placeholder: 'Enter Land Area & BUA as per Site Measurement...',
                    },
                  ].map(cfg => {
                    const isNA = !!form[cfg.naKey];
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={isNA}
                              onChange={checked => updateField(cfg.naKey, checked)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SuryodayAutoTextarea
                          value={isNA ? 'NA' : readFormStr(form, cfg.fieldKey)}
                          onChange={val => updateField(cfg.fieldKey, val)}
                          disabled={isReadOnly || isNA}
                          placeholder={cfg.placeholder}
                        />
                      </Field>
                    );
                  })}
                </div>

                {/* 4. Area Considered for Valuation (Sq. Ft.)as per FAR=1.5 */}
                {(() => {
                  const isConsideredSynced = !!form.areaConsideredSameAsSite;
                  const isConsideredLocked = isConsideredSynced && !form.areaConsideredEditOn;
                  const consideredTooltip =
                    'Prefill from section G, "Land Area & BUA as per Site Measurement (Sq. Ft.)"';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            4. Area Considered for Valuation (Sq. Ft.)as per FAR=1.5
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="Same as Site Measurement"
                              checked={isConsideredSynced}
                              onChange={checked =>
                                updateField('areaConsideredSameAsSite', checked)
                              }
                              disabled={isReadOnly}
                            />
                            {isConsideredSynced && (
                              <SuryodayEditSwitch
                                checked={!!form.areaConsideredEditOn}
                                onToggle={next => updateField('areaConsideredEditOn', next)}
                                disabled={isReadOnly}
                              />
                            )}
                          </div>
                        </div>
                      }
                    >
                      <div className="grid grid-cols-1 md:grid-cols-[minmax(0,1fr)_160px] gap-3 items-start">
                        <SuryodayLockWrapper
                          locked={isConsideredLocked}
                          tooltip={consideredTooltip}
                          isTextarea={true}
                        >
                          <SuryodayAutoTextarea
                            value={form.areaConsideredFar || ''}
                            onChange={val => updateField('areaConsideredFar', val)}
                            disabled={isReadOnly}
                            readOnly={isConsideredLocked}
                            title={isConsideredLocked ? consideredTooltip : undefined}
                            className={isConsideredLocked ? 'pr-9' : ''}
                            placeholder="Enter area considered for valuation..."
                          />
                        </SuryodayLockWrapper>

                        <div className="relative">
                          <span className="absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
                            FAR =
                          </span>
                          <input
                            type="text"
                            inputMode="decimal"
                            className="w-full pl-14 pr-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                            value={form.farValue ?? '1.5'}
                            onChange={e => updateField('farValue', e.target.value)}
                            disabled={isReadOnly}
                            placeholder="1.5"
                          />
                        </div>
                      </div>
                    </Field>
                  );
                })()}

                {/* 5. Deviation & 6. Risk of demolition */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <Field
                    label={
                      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">
                          5. Deviation from sanction plan/building byelaws (if any)
                        </span>
                        <SuryodayInlineCheckbox
                          label="NA"
                          checked={!!form.deviationSanctionPlanNA}
                          onChange={checked =>
                            updateField('deviationSanctionPlanNA', checked)
                          }
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <SuryodayAutoTextarea
                      value={
                        form.deviationSanctionPlanNA
                          ? 'NA'
                          : (form.deviationSanctionPlan || '')
                      }
                      onChange={val => updateField('deviationSanctionPlan', val)}
                      disabled={isReadOnly || !!form.deviationSanctionPlanNA}
                      placeholder="Enter any deviation from sanction plan..."
                    />
                  </Field>

                  <Field
                    label={
                      <span className="text-[#1F2937]">
                        6. Risk of demolition (valuers views) (Nil, Low/High/Medium)
                      </span>
                    }
                  >
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {SURYODAY_RISK_OF_DEMOLITION_OPTIONS.map(option => {
                        const isSelected = form.riskOfDemolition === option;
                        return (
                          <label
                            key={option}
                            className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all select-none !bg-white !text-[#1F2937] ${
                              isSelected
                                ? 'border-emerald-600 ring-2 ring-emerald-500/25'
                                : 'border-gray-300 hover:border-gray-400'
                            } ${isReadOnly ? 'cursor-not-allowed opacity-80' : 'cursor-pointer'}`}
                          >
                            <input
                              type="radio"
                              name="suryoday-risk-of-demolition"
                              value={option}
                              checked={isSelected}
                              onChange={() => updateField('riskOfDemolition', option)}
                              disabled={isReadOnly}
                              className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>{option}</span>
                          </label>
                        );
                      })}
                    </div>
                  </Field>
                </div>
              </div>
            </Section>
          </div>

          {/* 9. H) Valuation - By Land & Building Method : */}
          <div id="sec-valuation-land-building">
            <Section
              title="H) Valuation - By Land & Building Method :"
              number={9}
              defaultOpen={true}
            >
              <div className="space-y-4">
                {/* Table 1: 1. Land Valuation (Single-Row Table - Light Yellow #FEFCE8) */}
                <div
                  className="rounded-xl border p-5 space-y-3 text-[#1F2937]"
                  style={{ backgroundColor: '#FEFCE8', borderColor: '#FEF08A' }}
                >
                  <h3 className="text-sm font-bold text-[#1F2937]">1. Land Valuation</h3>
                  <div className="overflow-x-auto rounded-lg border border-[#FEF08A] bg-white">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#FEFCE8]/70 text-[#1F2937] font-semibold border-b border-[#FEF08A]">
                        <tr>
                          <th className="px-4 py-2.5">Land area (Sq. Ft.)</th>
                          <th className="px-4 py-2.5">Rate adopted / (Sq. Ft.)</th>
                          <th className="px-4 py-2.5">Land value</th>
                          <th className="px-4 py-2.5">Remark (If any)</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="align-bottom">
                          <td className="px-3 py-3 min-w-[140px]">
                            <input
                              type="text"
                              inputMode="decimal"
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                              value={form.landArea || ''}
                              onChange={e => updateField('landArea', e.target.value)}
                              disabled={isReadOnly}
                              placeholder="0"
                            />
                          </td>
                          <td className="px-3 py-3 min-w-[150px]">
                            <div className="relative">
                              <span className="absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
                                ₹
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                className="w-full pl-7 pr-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                                value={form.landRate || ''}
                                onChange={e => updateField('landRate', e.target.value)}
                                disabled={isReadOnly}
                                placeholder="0"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 space-y-1.5 min-w-[190px]">
                            <div className="flex justify-end">
                              <SuryodayEditSwitch
                                checked={!!form.landValueEditOn}
                                onToggle={next => updateField('landValueEditOn', next)}
                                disabled={isReadOnly}
                              />
                            </div>
                            <SuryodayAutoCurrencyBox
                              value={form.landValue || ''}
                              onChange={val => updateField('landValue', val)}
                              locked={!form.landValueEditOn}
                              tooltip="Auto calculating from Land area (Sq. Ft.) * Rate adopted / (Sq. Ft.)"
                              disabled={isReadOnly}
                            />
                          </td>
                          <td className="px-3 py-3 space-y-1.5 min-w-[180px]">
                            <div className="flex justify-end">
                              <SuryodayInlineCheckbox
                                label="NA"
                                checked={!!form.landRemarkNA}
                                onChange={checked => updateField('landRemarkNA', checked)}
                                disabled={isReadOnly}
                              />
                            </div>
                            <input
                              type="text"
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                              value={form.landRemarkNA ? 'NA' : (form.landRemark || '')}
                              onChange={e => updateField('landRemark', e.target.value)}
                              disabled={isReadOnly || !!form.landRemarkNA}
                              placeholder="Enter remark..."
                            />
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Table 2: 2. Built up area (Sq. Ft.) RCC roofing Only (Dynamic Multi-Row Table - Light Fuchsia #FDF4FF) */}
                <div
                  className="rounded-xl border p-5 space-y-3 text-[#1F2937]"
                  style={{ backgroundColor: '#FDF4FF', borderColor: '#F5D0FE' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-bold text-[#1F2937]">
                      2. Built up area (Sq. Ft.) RCC roofing Only
                    </h3>
                    {!isReadOnly && (
                      <button
                        type="button"
                        onClick={handleAddBuildingRow}
                        className="px-3 py-1.5 rounded-lg border border-[#F5D0FE] bg-white text-[#1F2937] text-xs font-semibold hover:bg-fuchsia-50 transition flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Add Row
                      </button>
                    )}
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#F5D0FE] bg-white">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#FDF4FF]/70 text-[#1F2937] font-semibold border-b border-[#F5D0FE]">
                        <tr>
                          <th className="px-3 py-2.5">Floor</th>
                          <th className="px-3 py-2.5">Built up area (Sq. Ft.)</th>
                          <th className="px-3 py-2.5">Rate adopted / (Sq. Ft.)</th>
                          <th className="px-3 py-2.5">Stage of Construction</th>
                          <th className="px-3 py-2.5">Building value</th>
                          {!isReadOnly && <th className="px-3 py-2.5 w-14 text-center">Action</th>}
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#FAE8FF]">
                        {(form.buildingRows || []).map((row: BuildingRow, idx: number) => {
                          const isStageLocked = !row.stageEditOn;
                          const stageTooltip =
                            'Prefill from section Schedule I, "Total - Progress"';
                          const isBldgValLocked = !row.buildingValueEditOn;
                          const bldgValTooltip =
                            'Auto calculating from Built up area (Sq. Ft.) * Rate adopted / (Sq. Ft.) * Stage of Construction';
                          return (
                            <tr key={row.id || idx} className="align-bottom">
                              <td className="px-3 py-2.5 min-w-[155px] align-top">
                                <SuryodayDropdownWithCustom
                                  value={row.floor || ''}
                                  options={SURYODAY_FLOOR_OPTIONS}
                                  onChange={val => handleBuildingRowChange(idx, 'floor', val)}
                                  disabled={isReadOnly}
                                  customPlaceholder="Enter custom floor..."
                                />
                              </td>
                              <td className="px-3 py-2.5 min-w-[135px]">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                                  value={row.area || ''}
                                  onChange={e =>
                                    handleBuildingRowChange(idx, 'area', e.target.value)
                                  }
                                  disabled={isReadOnly}
                                  placeholder="0"
                                />
                              </td>
                              <td className="px-3 py-2.5 min-w-[140px]">
                                <div className="relative">
                                  <span className="absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
                                    ₹
                                  </span>
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    className="w-full pl-7 pr-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                                    value={row.rate || ''}
                                    onChange={e =>
                                      handleBuildingRowChange(idx, 'rate', e.target.value)
                                    }
                                    disabled={isReadOnly}
                                    placeholder="0"
                                  />
                                </div>
                              </td>
                              <td className="px-3 py-2.5 space-y-1.5 min-w-[155px]">
                                <div className="flex justify-end">
                                  <SuryodayEditSwitch
                                    checked={!!row.stageEditOn}
                                    onToggle={next =>
                                      handleBuildingRowChange(idx, 'stageEditOn', next)
                                    }
                                    disabled={isReadOnly}
                                  />
                                </div>
                                <div
                                  className={`relative ${isStageLocked ? 'cursor-help' : ''}`}
                                  title={isStageLocked ? stageTooltip : undefined}
                                >
                                  <input
                                    type="text"
                                    inputMode="decimal"
                                    className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                                      isStageLocked ? 'pr-14 cursor-not-allowed' : 'pr-9'
                                    } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                                    value={row.stage || ''}
                                    onChange={e =>
                                      handleBuildingRowChange(idx, 'stage', e.target.value)
                                    }
                                    disabled={isReadOnly}
                                    readOnly={isStageLocked}
                                    title={isStageLocked ? stageTooltip : undefined}
                                    placeholder="0"
                                  />
                                  <div className="absolute inset-y-0 right-3 flex items-center gap-1.5">
                                    {isStageLocked && (
                                      <span
                                        className="cursor-help flex items-center"
                                        title={stageTooltip}
                                      >
                                        <Lock className="w-3.5 h-3.5 text-emerald-700" />
                                      </span>
                                    )}
                                    <span className="text-xs font-semibold text-gray-500 pointer-events-none">
                                      %
                                    </span>
                                  </div>
                                </div>
                              </td>
                              <td className="px-3 py-2.5 space-y-1.5 min-w-[180px]">
                                <div className="flex justify-end">
                                  <SuryodayEditSwitch
                                    checked={!!row.buildingValueEditOn}
                                    onToggle={next =>
                                      handleBuildingRowChange(idx, 'buildingValueEditOn', next)
                                    }
                                    disabled={isReadOnly}
                                  />
                                </div>
                                <SuryodayAutoCurrencyBox
                                  value={row.buildingValue || '0'}
                                  onChange={val =>
                                    handleBuildingRowChange(idx, 'buildingValue', val)
                                  }
                                  locked={isBldgValLocked}
                                  tooltip={bldgValTooltip}
                                  disabled={isReadOnly}
                                />
                              </td>
                              {!isReadOnly && (
                                <td className="px-3 py-3 text-center align-middle">
                                  <button
                                    type="button"
                                    onClick={() => handleRemoveBuildingRow(idx)}
                                    className="p-1.5 text-rose-600 hover:text-rose-800 hover:bg-rose-50 rounded transition cursor-pointer"
                                    title="Delete Row"
                                  >
                                    <Trash2 className="w-4 h-4" />
                                  </button>
                                </td>
                              )}
                            </tr>
                          );
                        })}
                      </tbody>
                      <tfoot className="bg-[#FDF4FF]/60 border-t border-[#F5D0FE]">
                        <tr>
                          <td
                            colSpan={4}
                            className="px-4 py-3 text-right font-bold text-[#1F2937]"
                          >
                            Total :
                          </td>
                          <td className="px-3 py-2.5 space-y-1.5">
                            <div className="flex justify-end">
                              <SuryodayEditSwitch
                                checked={!!form.totalBuildingValueEditOn}
                                onToggle={next => updateField('totalBuildingValueEditOn', next)}
                                disabled={isReadOnly}
                              />
                            </div>
                            <SuryodayAutoCurrencyBox
                              value={form.totalBuildingValue || '0'}
                              onChange={val => updateField('totalBuildingValue', val)}
                              locked={!form.totalBuildingValueEditOn}
                              tooltip="Auto calculating from SUM(Building value)"
                              disabled={isReadOnly}
                            />
                          </td>
                          {!isReadOnly && <td />}
                        </tr>
                      </tfoot>
                    </table>
                  </div>
                </div>

                {/* Container 1: Valuation Summary (Unheaded Container - Light Slate Blue #F1F5F9) */}
                <div
                  className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                  style={{ backgroundColor: '#F1F5F9', borderColor: '#CBD5E1' }}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                    {[
                      {
                        label:
                          '3. Fair Market Value of the Property as on Present Stage of Construction (1+2)',
                        fieldKey: 'presentFMV',
                        editKey: 'presentFMVEditOn',
                        tooltip: 'Auto calculating from Land value + Total Building value',
                      },
                      {
                        label: '4. Total value of Building after 100% Completed.',
                        fieldKey: 'completedBuildingValue100',
                        editKey: 'completedBuildingValue100EditOn',
                        tooltip:
                          'Auto calculating from SUM(Built up area (Sq. Ft.) * Rate adopted / (Sq. Ft.))',
                      },
                      {
                        label:
                          '5. Fair Market Value of the Property after 100% Completed (1+4)',
                        fieldKey: 'completedFMV',
                        editKey: 'completedFMVEditOn',
                        tooltip:
                          'Auto calculating from Land value + Total value of Building after 100% Completed',
                      },
                      {
                        label:
                          '6. Forced/Distress sale value (80%) on Present Fair Market Value.',
                        fieldKey: 'distressValue',
                        editKey: 'distressValueEditOn',
                        tooltip:
                          'Auto calculating from 0.80 * Fair Market Value of the Property as on Present Stage of Construction (1+2)',
                      },
                      {
                        label: '7. Replacement value for insurance purposes',
                        fieldKey: 'replacementInsuranceValue',
                        editKey: 'replacementInsuranceValueEditOn',
                        tooltip: 'Prefill from section H, "Total : (Building value)"',
                      },
                    ].map(cfg => (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayEditSwitch
                              checked={!!form[cfg.editKey]}
                              onToggle={next => updateField(cfg.editKey, next)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SuryodayAutoCurrencyBox
                          value={readFormStr(form, cfg.fieldKey) || '0'}
                          onChange={val => updateField(cfg.fieldKey, val)}
                          locked={!form[cfg.editKey]}
                          tooltip={cfg.tooltip}
                          disabled={isReadOnly}
                        />
                      </Field>
                    ))}

                    {/* I) Construction estimate given by the customer */}
                    <Field
                      label={
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            I) Construction estimate given by the customer
                          </span>
                          <SuryodayInlineCheckbox
                            label="NA"
                            checked={!!form.constructionEstimateCustomerNA}
                            onChange={checked =>
                              updateField('constructionEstimateCustomerNA', checked)
                            }
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <input
                        type="text"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                        value={
                          form.constructionEstimateCustomerNA
                            ? 'NA'
                            : (form.constructionEstimateCustomer || '')
                        }
                        onChange={e =>
                          updateField('constructionEstimateCustomer', e.target.value)
                        }
                        disabled={isReadOnly || !!form.constructionEstimateCustomerNA}
                        placeholder="Enter customer construction estimate..."
                      />
                    </Field>

                    {/* II) Justified Value of the Building */}
                    <Field
                      span={2}
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            II) Justified Value of the Building
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={!!form.justifiedValueNA}
                              onChange={checked => updateField('justifiedValueNA', checked)}
                              disabled={isReadOnly}
                            />
                            <SuryodayEditSwitch
                              checked={!!form.justifiedValueEditOn}
                              onToggle={next => updateField('justifiedValueEditOn', next)}
                              disabled={isReadOnly || !!form.justifiedValueNA}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SuryodayAutoCurrencyBox
                        value={form.justifiedValue || '0'}
                        onChange={val => updateField('justifiedValue', val)}
                        locked={!form.justifiedValueEditOn}
                        tooltip='Prefill from section H, "Total : (Building value)"'
                        disabled={isReadOnly}
                        isNA={!!form.justifiedValueNA}
                      />
                    </Field>
                  </div>
                </div>
              </div>
            </Section>
          </div>

          {/* 10. I) Area details for flat/shop/office/floor (Min. Area to be consider for Valuation ) */}
          <div id="sec-flat-area">
            <Section
              title="I) Area details for flat/shop/office/floor (Min. Area to be consider for Valuation )"
              number={10}
              defaultOpen={true}
            >
              {/* Container 1: Area details for flat/shop/office/floor (Unheaded Container - Light Red / Coral #FEF2F2) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#FEF2F2', borderColor: '#FECACA' }}
              >
                {/* Container-Level NA Checkbox */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-[#FECACA]">
                  <SuryodayInlineCheckbox
                    label="NA (Skip Entire Flat/Shop/Office Section)"
                    checked={!!form.flatSectionSkipNA}
                    onChange={checked => updateField('flatSectionSkipNA', checked)}
                    disabled={isReadOnly}
                  />
                </div>

                {/* 1, 2, 3: Carpet / Document Areas */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {[
                    {
                      label: '1. Area as per Approved Plan (Carpet) (Sq. Ft.)',
                      fieldKey: 'flatAreaApprovedPlan',
                      naKey: 'flatAreaApprovedPlanNA',
                      placeholder: 'e.g. 950 Sq. Ft.',
                    },
                    {
                      label: '2. Area as per Site Measurement (Carpet) (Sq. Ft.)',
                      fieldKey: 'flatAreaSiteMeasurement',
                      naKey: 'flatAreaSiteMeasurementNA',
                      placeholder: 'e.g. 950 Sq. Ft.',
                    },
                    {
                      label: '3. Area as per Document (Capert/BUA/SBUA) (Sq. Ft.)',
                      fieldKey: 'flatAreaDocument',
                      naKey: 'flatAreaDocumentNA',
                      placeholder: 'e.g. 1150 Sq. Ft.',
                    },
                  ].map(cfg => {
                    const isFieldNA = !!form.flatSectionSkipNA || !!form[cfg.naKey];
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={isFieldNA}
                              onChange={checked => updateField(cfg.naKey, checked)}
                              disabled={isReadOnly || !!form.flatSectionSkipNA}
                            />
                          </div>
                        }
                      >
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                          value={isFieldNA ? 'NA' : readFormStr(form, cfg.fieldKey)}
                          onChange={e => updateField(cfg.fieldKey, e.target.value)}
                          disabled={isReadOnly || isFieldNA}
                          placeholder={cfg.placeholder}
                        />
                      </Field>
                    );
                  })}
                </div>

                {/* 4. Super Built up Area & 5. Deviation from sanction plan */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  {[
                    {
                      label:
                        '4. Super Built up Area (Sq. Ft.) based on ---- (Derive the calculation)',
                      fieldKey: 'flatSuperBuiltUpArea',
                      naKey: 'flatSuperBuiltUpAreaNA',
                      placeholder: 'Enter Super Built up Area calculation & value...',
                    },
                    {
                      label:
                        '5. Deviation from sanction plan/building byelaws (if any)',
                      fieldKey: 'flatDeviation',
                      naKey: 'flatDeviationNA',
                      placeholder: 'Enter any deviation details...',
                    },
                  ].map(cfg => {
                    const isFieldNA = !!form.flatSectionSkipNA || !!form[cfg.naKey];
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={isFieldNA}
                              onChange={checked => updateField(cfg.naKey, checked)}
                              disabled={isReadOnly || !!form.flatSectionSkipNA}
                            />
                          </div>
                        }
                      >
                        <SuryodayAutoTextarea
                          value={isFieldNA ? 'NA' : readFormStr(form, cfg.fieldKey)}
                          onChange={val => updateField(cfg.fieldKey, val)}
                          disabled={isReadOnly || isFieldNA}
                          placeholder={cfg.placeholder}
                        />
                      </Field>
                    );
                  })}
                </div>

                {/* 6. Risk of demolition (valuers views) (Nill, Low/High/Medium) */}
                {(() => {
                  const isRiskNA =
                    !!form.flatSectionSkipNA || !!form.flatRiskDemolitionNA;
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            6. Risk of demolition (valuers views) (Nill, Low/High/Medium)
                          </span>
                          <SuryodayInlineCheckbox
                            label="NA"
                            checked={isRiskNA}
                            onChange={checked =>
                              updateField('flatRiskDemolitionNA', checked)
                            }
                            disabled={isReadOnly || !!form.flatSectionSkipNA}
                          />
                        </div>
                      }
                    >
                      <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                        {SURYODAY_FLAT_RISK_DEMOLITION_OPTIONS.map(option => {
                          const isSelected = !isRiskNA && form.flatRiskDemolition === option;
                          return (
                            <label
                              key={option}
                              className={`flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg border text-xs font-semibold transition-all select-none !bg-white !text-[#1F2937] ${
                                isSelected
                                  ? 'border-emerald-600 ring-2 ring-emerald-500/25'
                                  : 'border-gray-300 hover:border-gray-400'
                              } ${
                                isReadOnly || isRiskNA
                                  ? 'cursor-not-allowed opacity-70'
                                  : 'cursor-pointer'
                              }`}
                            >
                              <input
                                type="radio"
                                name="suryoday-flat-risk-demolition"
                                value={option}
                                checked={isSelected}
                                onChange={() => updateField('flatRiskDemolition', option)}
                                disabled={isReadOnly || isRiskNA}
                                className="w-3.5 h-3.5 text-emerald-600 focus:ring-emerald-500"
                              />
                              <span>{option}</span>
                            </label>
                          );
                        })}
                      </div>
                    </Field>
                  );
                })()}
              </div>
            </Section>
          </div>

          {/* 11. J) Valuation - By Sales Comparison Approach */}
          <div id="sec-valuation-sales-comparison">
            <Section
              title="J) Valuation - By Sales Comparison Approach"
              number={11}
              defaultOpen={true}
            >
              <div className="space-y-4">
                {/* Table 1: Sales Comparison Approach (Single-Row Table - Light Azure #EFF6FF) */}
                <div
                  className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                  style={{ backgroundColor: '#EFF6FF', borderColor: '#BFDBFE' }}
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-sm font-bold text-[#1F2937]">
                      Sales Comparison Approach
                    </h3>
                    <SuryodayInlineCheckbox
                      label="NA (Skip Sales Comparison Approach)"
                      checked={!!form.salesSkipNA}
                      onChange={checked => updateField('salesSkipNA', checked)}
                      disabled={isReadOnly}
                    />
                  </div>

                  <div className="overflow-x-auto rounded-lg border border-[#BFDBFE] bg-white">
                    <table className="w-full text-sm text-left">
                      <thead className="bg-[#EFF6FF]/70 text-[#1F2937] font-semibold border-b border-[#BFDBFE]">
                        <tr>
                          <th className="px-4 py-2.5">Super Built-Up Area (Sq. Ft.)</th>
                          <th className="px-4 py-2.5">Rate adopted</th>
                          <th className="px-4 py-2.5">Other Amenities</th>
                          <th className="px-4 py-2.5">Present Market value</th>
                        </tr>
                      </thead>
                      <tbody>
                        <tr className="align-bottom">
                          <td className="px-3 py-3 min-w-[160px]">
                            <input
                              type="text"
                              inputMode="decimal"
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                              value={form.salesSkipNA ? '0' : (form.salesSbua || '')}
                              onChange={e => updateField('salesSbua', e.target.value)}
                              disabled={isReadOnly || !!form.salesSkipNA}
                              placeholder="0"
                            />
                          </td>
                          <td className="px-3 py-3 min-w-[155px]">
                            <div className="relative">
                              <span className="absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
                                ₹
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                className="w-full pl-7 pr-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                                value={form.salesSkipNA ? '0' : (form.salesRate || '')}
                                onChange={e => updateField('salesRate', e.target.value)}
                                disabled={isReadOnly || !!form.salesSkipNA}
                                placeholder="0"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 min-w-[155px]">
                            <div className="relative">
                              <span className="absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
                                ₹
                              </span>
                              <input
                                type="text"
                                inputMode="decimal"
                                className="w-full pl-7 pr-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                                value={form.salesSkipNA ? '0' : (form.salesAmenities || '')}
                                onChange={e => updateField('salesAmenities', e.target.value)}
                                disabled={isReadOnly || !!form.salesSkipNA}
                                placeholder="0"
                              />
                            </div>
                          </td>
                          <td className="px-3 py-3 space-y-1.5 min-w-[200px]">
                            <div className="flex justify-end">
                              <SuryodayEditSwitch
                                checked={!!form.salesPresentMarketValueEditOn}
                                onToggle={next =>
                                  updateField('salesPresentMarketValueEditOn', next)
                                }
                                disabled={isReadOnly || !!form.salesSkipNA}
                              />
                            </div>
                            <SuryodayAutoCurrencyBox
                              value={form.salesPresentMarketValue || '0'}
                              onChange={val => updateField('salesPresentMarketValue', val)}
                              locked={!form.salesSkipNA && !form.salesPresentMarketValueEditOn}
                              tooltip="Auto calculating from (Super Built-Up Area (Sq. Ft.) * Rate adopted) + Other Amenities"
                              disabled={isReadOnly || !!form.salesSkipNA}
                            />
                          </td>
                        </tr>
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Container 1: Sales Comparison Summary (Unheaded Container - Light Emerald #F0FDF4) */}
                <div
                  className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                  style={{ backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' }}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                    {/* 1. Fair Market Value of the property after 100% Completed */}
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            1. Fair Market Value of the property after 100% Completed
                          </span>
                          <SuryodayEditSwitch
                            checked={!!form.salesFmvCompletedEditOn}
                            onToggle={next => updateField('salesFmvCompletedEditOn', next)}
                            disabled={isReadOnly || !!form.salesSkipNA}
                          />
                        </div>
                      }
                    >
                      <SuryodayAutoCurrencyBox
                        value={form.salesFmvCompleted || '0'}
                        onChange={val => updateField('salesFmvCompleted', val)}
                        locked={!form.salesSkipNA && !form.salesFmvCompletedEditOn}
                        tooltip='Prefill from section J, "Present Market value"'
                        disabled={isReadOnly || !!form.salesSkipNA}
                      />
                    </Field>

                    {/* 2. Stage of Construction */}
                    {(() => {
                      const isStageLocked = !form.salesSkipNA && !form.salesStageEditOn;
                      const stageTooltip =
                        'Prefill from section Schedule I, "Total - Progress"';
                      return (
                        <Field
                          label={
                            <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                              <span className="text-[#1F2937]">
                                2. Stage of Construction
                              </span>
                              <SuryodayEditSwitch
                                checked={!!form.salesStageEditOn}
                                onToggle={next => updateField('salesStageEditOn', next)}
                                disabled={isReadOnly || !!form.salesSkipNA}
                              />
                            </div>
                          }
                        >
                          <div
                            className={`relative ${isStageLocked ? 'cursor-help' : ''}`}
                            title={isStageLocked ? stageTooltip : undefined}
                          >
                            <input
                              type="text"
                              inputMode="decimal"
                              className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all ${
                                isStageLocked ? 'pr-14 cursor-not-allowed' : 'pr-9'
                              } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                              value={form.salesSkipNA ? '0' : (form.salesStage || '')}
                              onChange={e => updateField('salesStage', e.target.value)}
                              disabled={isReadOnly || !!form.salesSkipNA}
                              readOnly={isStageLocked}
                              title={isStageLocked ? stageTooltip : undefined}
                              placeholder="0"
                            />
                            <div className="absolute inset-y-0 right-3 flex items-center gap-1.5">
                              {isStageLocked && (
                                <span
                                  className="cursor-help flex items-center"
                                  title={stageTooltip}
                                >
                                  <Lock className="w-3.5 h-3.5 text-emerald-700" />
                                </span>
                              )}
                              <span className="text-xs font-semibold text-gray-500 pointer-events-none">
                                %
                              </span>
                            </div>
                          </div>
                        </Field>
                      );
                    })()}

                    {/* 3 & 4: Present FMV & Forced/Distress Sale Value */}
                    {[
                      {
                        label:
                          '3. Fair Market Value of the Property as on Present Stage of Construction.',
                        fieldKey: 'salesFmvPresent',
                        editKey: 'salesFmvPresentEditOn',
                        tooltip:
                          'Auto calculating from Fair Market Value of the property after 100% Completed * Stage of Construction',
                      },
                      {
                        label:
                          '4. Forced/distress sale value (80%) on Present Fair Market Value.',
                        fieldKey: 'salesDistressVal',
                        editKey: 'salesDistressValEditOn',
                        tooltip:
                          'Auto calculating from 0.80 * Fair Market Value of the Property as on Present Stage of Construction',
                      },
                    ].map(cfg => (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayEditSwitch
                              checked={!!form[cfg.editKey]}
                              onToggle={next => updateField(cfg.editKey, next)}
                              disabled={isReadOnly || !!form.salesSkipNA}
                            />
                          </div>
                        }
                      >
                        <SuryodayAutoCurrencyBox
                          value={readFormStr(form, cfg.fieldKey) || '0'}
                          onChange={val => updateField(cfg.fieldKey, val)}
                          locked={!form.salesSkipNA && !form[cfg.editKey]}
                          tooltip={cfg.tooltip}
                          disabled={isReadOnly || !!form.salesSkipNA}
                        />
                      </Field>
                    ))}

                    {/* 5. Replacement value for insurance purposes */}
                    <Field
                      span={2}
                      label={
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            5. Replacement value for insurance purposes
                          </span>
                          <SuryodayInlineCheckbox
                            label="NA"
                            checked={!!form.salesInsuranceValNA}
                            onChange={checked => updateField('salesInsuranceValNA', checked)}
                            disabled={isReadOnly || !!form.salesSkipNA}
                          />
                        </div>
                      }
                    >
                      <div className="relative">
                        {!form.salesInsuranceValNA && (
                          <span className="absolute inset-y-0 left-3 flex items-center text-xs font-semibold text-gray-500 pointer-events-none">
                            ₹
                          </span>
                        )}
                        <input
                          type="text"
                          inputMode="decimal"
                          className={`w-full py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all ${
                            form.salesInsuranceValNA ? 'px-3' : 'pl-7 pr-3'
                          }`}
                          value={
                            form.salesSkipNA
                              ? '0'
                              : form.salesInsuranceValNA
                              ? 'NA'
                              : (form.salesInsuranceVal || '')
                          }
                          onChange={e => updateField('salesInsuranceVal', e.target.value)}
                          disabled={
                            isReadOnly || !!form.salesSkipNA || !!form.salesInsuranceValNA
                          }
                          placeholder="0"
                        />
                      </div>
                    </Field>
                  </div>
                </div>
              </div>
            </Section>
          </div>

          {/* 12. K) Observation (if any) */}
          <div id="sec-observation">
            <Section title="K) Observation (if any)" number={12} defaultOpen={true}>
              {/* Container 1: Observation (Unheaded Container - Light Apricot #FFEDD5) */}
              <div
                className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                style={{ backgroundColor: '#FFEDD5', borderColor: '#FDBA74' }}
              >
                {(() => {
                  const isObsNA = !!form.observationsNA;
                  const isObsNil = !!form.observationsNil;
                  const isObsLocked = isObsNA || isObsNil;
                  const obsDisplay = isObsNA
                    ? 'NA'
                    : isObsNil
                    ? 'Nil'
                    : (form.observations || '');
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">Observation (if any)</span>
                          <div className="flex flex-wrap items-center gap-2">
                            <SuryodayInlineCheckbox
                              label="Nil"
                              checked={isObsNil}
                              onChange={checked => updateField('observationsNil', checked)}
                              disabled={isReadOnly}
                            />
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={isObsNA}
                              onChange={checked => updateField('observationsNA', checked)}
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SuryodayAutoTextarea
                        value={obsDisplay}
                        onChange={val => updateField('observations', val)}
                        disabled={isReadOnly || isObsLocked}
                        minRows={3}
                        placeholder="Enter any property observations..."
                      />
                    </Field>
                  );
                })()}
              </div>
            </Section>
          </div>

          {/* 13. L) Remarks (if any) */}
          <div id="sec-remarks">
            <Section title="L) Remarks (if any)" number={13} defaultOpen={true}>
              {/* Container 1: Remarks (Unheaded Container - Light Violet #FAF5FF) */}
              <div
                className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                style={{ backgroundColor: '#FAF5FF', borderColor: '#E9D5FF' }}
              >
                {(() => {
                  const isRemarksNA = !!form.remarksNA;
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">Remarks (if any)</span>
                          <div className="flex flex-wrap items-center gap-3">
                            {!isReadOnly && (
                              <button
                                type="button"
                                onClick={() =>
                                  updateField('remarks', buildSuryodayRemarksSummary(form))
                                }
                                disabled={isRemarksNA}
                                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border border-[#E9D5FF] bg-white text-[#1F2937] text-[11px] font-semibold normal-case tracking-normal hover:bg-purple-50 transition-colors disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                                <span>Auto-draft Summary</span>
                              </button>
                            )}
                            <SuryodayInlineCheckbox
                              label="NA"
                              checked={isRemarksNA}
                              onChange={checked => updateField('remarksNA', checked)}
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SuryodayAutoTextarea
                        value={isRemarksNA ? 'NA' : (form.remarks || '')}
                        onChange={val => updateField('remarks', val)}
                        disabled={isReadOnly || isRemarksNA}
                        minRows={5}
                        placeholder="Enter valuation remarks or click Auto-draft Summary..."
                      />
                    </Field>
                  );
                })()}
              </div>
            </Section>
          </div>

          {/* 14. M) MARKETABILITY : */}
          <div id="sec-marketability-details">
            <Section title="M) MARKETABILITY :" number={14} defaultOpen={true}>
              {/* Container 1: MARKETABILITY (Unheaded Container - Light Aqua #E0F2FE) */}
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#E0F2FE', borderColor: '#BAE6FD' }}
              >
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                  <Field
                    label={
                      <span className="text-[#1F2937]">1. For sale (Mention the period)</span>
                    }
                  >
                    <SuryodayDropdownWithCustom
                      value={form.marketabilityForSale || ''}
                      options={SURYODAY_MARKETABILITY_SALE_OPTIONS}
                      onChange={val => updateField('marketabilityForSale', val)}
                      disabled={isReadOnly}
                      customPlaceholder="Enter custom marketability period..."
                    />
                  </Field>

                  <Field
                    label={
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">
                          2. For lease – estimated rental Income
                        </span>
                        <SuryodayInlineCheckbox
                          label="NA"
                          checked={!!form.marketabilityForLeaseNA}
                          onChange={checked => updateField('marketabilityForLeaseNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <input
                      type="text"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                      value={
                        form.marketabilityForLeaseNA
                          ? 'NA'
                          : (form.marketabilityForLease || '')
                      }
                      onChange={e => updateField('marketabilityForLease', e.target.value)}
                      disabled={isReadOnly || !!form.marketabilityForLeaseNA}
                      placeholder="e.g. Rs. 15,000/- per month"
                    />
                  </Field>
                </div>
              </div>
            </Section>
          </div>

          {/* 15. N) Declaration */}
          <div id="sec-declaration">
            <Section title="N) Declaration" number={15} defaultOpen={true}>
              <div className="space-y-4">
                {/* Container 1: Declaration (Light Warm Sand) */}
                <div
                  className="p-4 rounded-xl border space-y-4 text-[#1F2937]"
                  style={{ backgroundColor: '#FAF8F5', borderColor: '#E5DEC9' }}
                >
                  {/* Clause 1: Engineer & Inspection Date */}
                  <div className="p-3 rounded-lg bg-white border border-[#E5DEC9] space-y-3">
                    <p className="text-sm text-[#1F2937] leading-relaxed">
                      1. Property was Inspected by our Engineer{' '}
                      <span className="font-semibold">
                        {form.inspectingEngineer || '[Engineer Name]'}
                      </span>{' '}
                      who has personally inspected the property on dated-
                      <span className="font-semibold">
                        {form.inspectionDate || '[Date]'}
                      </span>
                    </p>
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-[#1F2937]">
                            Inspecting Engineer Name
                          </label>
                          <SuryodayEditSwitch
                            checked={!!form.inspectingEngineerEditOn}
                            onToggle={() =>
                              updateField(
                                'inspectingEngineerEditOn',
                                !form.inspectingEngineerEditOn
                              )
                            }
                            disabled={isReadOnly}
                          />
                        </div>
                        <SuryodayDropdownWithCustom
                          value={form.inspectingEngineer || ''}
                          options={engineerOptions}
                          onChange={(val) => updateField('inspectingEngineer', val)}
                          disabled={isReadOnly || !form.inspectingEngineerEditOn}
                          placeholder="Select Inspecting Engineer"
                          customPlaceholder="Enter inspecting engineer name"
                        />
                      </div>

                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between gap-2">
                          <label className="text-xs font-medium text-[#1F2937]">
                            Inspection Date
                          </label>
                          <SuryodayEditSwitch
                            checked={!!form.inspectionDateEditOn}
                            onToggle={() =>
                              updateField('inspectionDateEditOn', !form.inspectionDateEditOn)
                            }
                            disabled={isReadOnly}
                          />
                        </div>
                        {(() => {
                          const lockTooltip =
                            'Prefill from section VALUATION REPORT, "Date of inspection"';
                          const isLocked = !form.inspectionDateEditOn;
                          return isLocked ? (
                            <div className="relative cursor-help" title={lockTooltip}>
                              <div className="pointer-events-none">
                                <BaseDateInput
                                  value={form.inspectionDate || ''}
                                  onChange={(val) => updateField('inspectionDate', val)}
                                  disabled={true}
                                  className="border-gray-300 !bg-white !text-[#1F2937] pr-14"
                                />
                              </div>
                              <div
                                className="absolute inset-y-0 right-8 flex items-center cursor-help"
                                title={lockTooltip}
                              >
                                <Lock className="w-3.5 h-3.5 text-emerald-700" />
                              </div>
                            </div>
                          ) : (
                            <BaseDateInput
                              value={form.inspectionDate || ''}
                              onChange={(val) => updateField('inspectionDate', val)}
                              disabled={isReadOnly}
                              className="border-gray-300 !bg-white !text-[#1F2937]"
                            />
                          );
                        })()}
                      </div>
                    </div>
                  </div>

                  {/* Clauses 2 - 5 */}
                  {[
                    '2. I have no direct or indirect interest in the property valued.',
                    '3. Information furnished in the report is true and correct to the best of my knowledge and belief.',
                    '4. Documents to be verified at your end to ascertain the right title & areas.',
                    '5. Fair market value indicated in the report is an opinion of the value prevailing on the date of the said report and is based on market feedback on values of similar properties. Client is free to obtain other independent opinions on the same. Fair, market value of such properties/localities may increase or decrease, depending on the future market conditions & scenarios. This report does not certify or confirm any ownership or title of the property that has been valued.',
                  ].map((clause) => (
                    <div
                      key={clause.slice(0, 12)}
                      className="p-3 rounded-lg bg-white border border-[#E5DEC9] text-sm text-[#1F2937] leading-relaxed"
                    >
                      {clause}
                    </div>
                  ))}

                  {/* Clause 6: Validity days */}
                  <div className="p-3 rounded-lg bg-white border border-[#E5DEC9]">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2 text-sm text-[#1F2937]">
                        <span>6. Validity of this report is for</span>
                        <input
                          type="text"
                          inputMode="numeric"
                          value={form.reportValidityDays ?? '45'}
                          onChange={(e) =>
                            updateField('reportValidityDays', e.target.value)
                          }
                          readOnly={isReadOnly || !form.reportValidityDaysEditOn}
                          className="w-20 px-2.5 py-1 text-sm text-center rounded-md border border-gray-300 bg-white text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                        <span>days from date.</span>
                      </div>
                      <SuryodayEditSwitch
                        checked={!!form.reportValidityDaysEditOn}
                        onToggle={() =>
                          updateField(
                            'reportValidityDaysEditOn',
                            !form.reportValidityDaysEditOn
                          )
                        }
                        disabled={isReadOnly}
                      />
                    </div>
                  </div>

                  {/* Clause 7 */}
                  <div className="p-3 rounded-lg bg-white border border-[#E5DEC9] text-sm text-[#1F2937] leading-relaxed">
                    7. Area considered for valuation are as per Norms &amp; ByLaws.
                  </div>
                </div>

                {/* Container 2: Sign-off (Light Sage) */}
                <div
                  className="p-4 rounded-xl border space-y-4 text-[#1F2937]"
                  style={{ backgroundColor: '#F2F8F3', borderColor: '#CFE4D3' }}
                >
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-[#1F2937]">
                          Place :
                        </label>
                        <SuryodayEditSwitch
                          checked={!!form.reportPlaceEditOn}
                          onToggle={() =>
                            updateField('reportPlaceEditOn', !form.reportPlaceEditOn)
                          }
                          disabled={isReadOnly}
                        />
                      </div>
                      <input
                        type="text"
                        value={form.reportPlace || ''}
                        onChange={(e) => updateField('reportPlace', e.target.value)}
                        readOnly={isReadOnly || !form.reportPlaceEditOn}
                        placeholder="Enter place"
                        className="w-full px-3 py-2 text-sm rounded-lg border border-gray-300 bg-white text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-emerald-500"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-xs font-medium text-[#1F2937]">
                          Date :
                        </label>
                        <SuryodayEditSwitch
                          checked={!!form.declarationReportDateEditOn}
                          onToggle={() =>
                            updateField(
                              'declarationReportDateEditOn',
                              !form.declarationReportDateEditOn
                            )
                          }
                          disabled={isReadOnly}
                        />
                      </div>
                      {(() => {
                        const lockTooltip =
                          'Prefill from section VALUATION REPORT, "Date of Report"';
                        const isLocked = !form.declarationReportDateEditOn;
                        return isLocked ? (
                          <div className="relative cursor-help" title={lockTooltip}>
                            <div className="pointer-events-none">
                              <BaseDateInput
                                value={form.declarationReportDate || ''}
                                onChange={(val) =>
                                  updateField('declarationReportDate', val)
                                }
                                disabled={true}
                                className="border-gray-300 !bg-white !text-[#1F2937] pr-14"
                              />
                            </div>
                            <div
                              className="absolute inset-y-0 right-8 flex items-center cursor-help"
                              title={lockTooltip}
                            >
                              <Lock className="w-3.5 h-3.5 text-emerald-700" />
                            </div>
                          </div>
                        ) : (
                          <BaseDateInput
                            value={form.declarationReportDate || ''}
                            onChange={(val) =>
                              updateField('declarationReportDate', val)
                            }
                            disabled={isReadOnly}
                            className="border-gray-300 !bg-white !text-[#1F2937]"
                          />
                        );
                      })()}
                    </div>
                  </div>

                  <div className="space-y-2 pt-2 border-t border-[#CFE4D3]">
                    <div className="flex items-center justify-between gap-2">
                      <label className="text-xs font-medium text-[#1F2937]">
                        Name of Valuer &amp; Stamp
                      </label>
                      <SuryodayEditSwitch
                        checked={!!form.valuerStampEditOn}
                        onToggle={() =>
                          updateField('valuerStampEditOn', !form.valuerStampEditOn)
                        }
                        disabled={isReadOnly}
                      />
                    </div>
                    <SignatureStampControl
                      fields={form}
                      handleChange={updateField}
                      isReadOnly={isReadOnly || !form.valuerStampEditOn}
                      title="Name of Valuer & Stamp"
                    />
                  </div>
                </div>
              </div>
            </Section>
          </div>

          {/* 16. Property Photos */}
          <div id="sec-property-photos">
            <Section title="Property Photos" number={16} defaultOpen={true}>
              <div className="space-y-4">
                {/* Container 1: Photo Sheet Header (Unheaded Container - Light Periwinkle #EEF4FF) */}
                <div
                  className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                  style={{ backgroundColor: '#EEF4FF', borderColor: '#C7D7FE' }}
                >
                  {/* List of Photographs */}
                  <Field
                    label={<span className="text-[#1F2937]">List of Photographs</span>}
                  >
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 p-3 rounded-lg border border-gray-300 bg-white">
                        {SURYODAY_PHOTO_LIST_OPTIONS.map(option => {
                          const selectedList: string[] = Array.isArray(
                            form.photoListSelected
                          )
                            ? form.photoListSelected
                            : [];
                          const checked = selectedList.includes(option);
                          return (
                            <SuryodayInlineCheckbox
                              key={option}
                              label={option}
                              checked={checked}
                              onChange={isChecked => {
                                const nextSelected = isChecked
                                  ? [...selectedList, option]
                                  : selectedList.filter(item => item !== option);
                                updateField('photoListSelected', nextSelected);
                              }}
                              disabled={isReadOnly}
                            />
                          );
                        })}
                      </div>
                      <input
                        type="text"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                        value={form.photoListCustomText || ''}
                        onChange={e =>
                          updateField('photoListCustomText', e.target.value)
                        }
                        disabled={isReadOnly}
                        placeholder="Custom photograph items (comma-separated, e.g. Front Gate, Terrace)"
                      />
                      <div className="px-3 py-2 rounded-lg border border-[#C7D7FE] bg-white/80 text-xs text-[#1F2937]">
                        <span className="font-semibold">
                          Generated comma-separated list:{' '}
                        </span>
                        <span>{form.photoListNames || 'None selected'}</span>
                      </div>
                    </div>
                  </Field>

                  {/* Name of customer */}
                  {(() => {
                    const isCustomerLocked = !form.photoSheetCustomerNameEditOn;
                    const customerTooltip =
                      'Prefill from section A, "Name of the customer"';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">
                              Name of customer
                            </span>
                            <SuryodayEditSwitch
                              checked={!!form.photoSheetCustomerNameEditOn}
                              onToggle={next =>
                                updateField('photoSheetCustomerNameEditOn', next)
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SuryodayLockWrapper
                          locked={isCustomerLocked}
                          tooltip={customerTooltip}
                        >
                          <input
                            type="text"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isCustomerLocked ? 'pr-9 cursor-not-allowed' : ''
                            } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                            value={form.photoSheetCustomerName || ''}
                            onChange={e =>
                              updateField(
                                'photoSheetCustomerName',
                                e.target.value
                              )
                            }
                            disabled={isReadOnly}
                            readOnly={isCustomerLocked}
                            title={
                              isCustomerLocked ? customerTooltip : undefined
                            }
                            placeholder="Customer Name"
                          />
                        </SuryodayLockWrapper>
                      </Field>
                    );
                  })()}

                  {/* Address of property */}
                  {(() => {
                    const isAddressLocked = !form.photoSheetAddressEditOn;
                    const addressTooltip =
                      'Prefill from section A, "Property address (on inspection) with Pin code"';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">
                              Address of property
                            </span>
                            <SuryodayEditSwitch
                              checked={!!form.photoSheetAddressEditOn}
                              onToggle={next =>
                                updateField('photoSheetAddressEditOn', next)
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SuryodayLockWrapper
                          locked={isAddressLocked}
                          tooltip={addressTooltip}
                          isTextarea={true}
                        >
                          <SuryodayAutoTextarea
                            value={form.photoSheetAddress || ''}
                            onChange={val =>
                              updateField('photoSheetAddress', val)
                            }
                            disabled={isReadOnly}
                            readOnly={isAddressLocked}
                            title={isAddressLocked ? addressTooltip : undefined}
                            className={isAddressLocked ? 'pr-9' : ''}
                            placeholder="Property address on inspection..."
                          />
                        </SuryodayLockWrapper>
                      </Field>
                    );
                  })()}
                </div>

                {/* Container 2: Property Photos (Headed Media Container - Light Blush #FFF0F6) */}
                <div
                  className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                  style={{ backgroundColor: '#FFF0F6', borderColor: '#FBCFE8' }}
                >
                  <h3 className="text-sm font-bold text-[#1F2937]">
                    Property Photos
                  </h3>
                  <BasePhotographsSection
                    withoutSectionWrapper={true}
                    isReadOnly={isReadOnly}
                    bucketCount={bucketImages?.length || 0}
                    onOpenBucketPicker={() => setShowBucketModal(true)}
                    {...getPhotoSectionProps(form)}
                  />
                </div>
              </div>
            </Section>
          </div>

          {/* 17. Location Map */}
          <div id="sec-location-map">
            <Section title="Location Map" number={17} defaultOpen={true}>
              <div
                className="rounded-xl border p-5 space-y-5 text-[#1F2937]"
                style={{ backgroundColor: '#E6FFFA', borderColor: '#99F6E4' }}
              >
                <h3 className="text-sm font-bold text-[#1F2937]">
                  Location Map (Screen Short of live Google Location in Satellite View is Mandatory)
                </h3>

                {/* Field 1: Satellite Map Screenshot (Single Image Upload - Mandatory) */}
                {(() => {
                  const mapProps = getMapSectionProps(form);
                  const screenshotUrl: string =
                    Array.isArray(mapProps.locationMapImages) &&
                    mapProps.locationMapImages[0]
                      ? String(mapProps.locationMapImages[0])
                      : '';
                  const isLocUploading =
                    mapProps.uploading === 'locationMapImages' ||
                    mapProps.uploading === 'location';

                  const cleanLat = String(
                    form.locationMapLatitude || form.latitude || ''
                  ).trim();
                  const cleanLng = String(
                    form.locationMapLongitude || form.longitude || ''
                  ).trim();
                  const latNum = parseFloat(cleanLat);
                  const lngNum = parseFloat(cleanLng);
                  const hasValidCoords =
                    Boolean(cleanLat && cleanLng) &&
                    !isNaN(latNum) &&
                    !isNaN(lngNum) &&
                    latNum >= -90 &&
                    latNum <= 90 &&
                    lngNum >= -180 &&
                    lngNum <= 180;
                  const fallbackAddress = String(
                    form.photoSheetAddress ||
                      form.propertyAddressInspection ||
                      form.propertyAddressDocs ||
                      ''
                  ).trim();
                  const googleSatelliteUrl = hasValidCoords
                    ? `https://www.google.com/maps?q=${cleanLat},${cleanLng}&z=17&t=k`
                    : fallbackAddress
                      ? `https://www.google.com/maps/search/${encodeURIComponent(fallbackAddress)}?t=k`
                      : 'https://www.google.com/maps/@?api=1&map_action=map&basemap=satellite';

                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937] flex items-center gap-1.5">
                            <span>Satellite Map Screenshot</span>
                            <span className="text-red-600 font-bold">*</span>
                          </span>
                          <div className="flex flex-wrap items-center gap-2">
                            <a
                              href={googleSatelliteUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#99F6E4] bg-white text-[#1F2937] text-[11px] font-semibold hover:bg-gray-50 transition-colors normal-case tracking-normal"
                            >
                              <MapPin className="w-3 h-3 text-emerald-700" />
                              <span>Open Google Satellite View</span>
                              <ExternalLink className="w-3 h-3" />
                            </a>
                            <span
                              className={`px-2 py-0.5 rounded text-[11px] font-semibold normal-case tracking-normal ${
                                screenshotUrl
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                                  : 'bg-amber-100 text-amber-800 border border-amber-200'
                              }`}
                            >
                              {screenshotUrl
                                ? '1 / 1 Mandatory Uploaded'
                                : '0 / 1 Mandatory Required'}
                            </span>
                          </div>
                        </div>
                      }
                    >
                      <div className="space-y-3">
                        {mapProps.uploadError && (
                          <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                            <span>{mapProps.uploadError}</span>
                            <button
                              type="button"
                              onClick={mapProps.onDismissError}
                              className="px-2 py-0.5 rounded border border-red-200 bg-white text-red-700 font-semibold hover:bg-red-100 cursor-pointer"
                            >
                              Dismiss
                            </button>
                          </div>
                        )}

                        {screenshotUrl ? (
                          <div className="rounded-xl border border-gray-300 bg-white p-3 space-y-3">
                            <div className="relative rounded-lg overflow-hidden border border-gray-200 bg-slate-50 max-h-80 flex items-center justify-center">
                              <Image
                                src={screenshotUrl}
                                alt="Satellite Map Screenshot"
                                width={800}
                                height={400}
                                unoptimized
                                className="max-h-80 w-full h-auto object-contain"
                              />
                            </div>
                            {!isReadOnly && (
                              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-gray-100">
                                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 bg-white text-[#1F2937] text-xs font-semibold hover:bg-gray-50 cursor-pointer transition-colors">
                                  <Upload className="w-3.5 h-3.5" />
                                  <span>
                                    {isLocUploading
                                      ? 'Uploading...'
                                      : 'Replace Screenshot'}
                                  </span>
                                  <input
                                    type="file"
                                    accept="image/*"
                                    className="hidden"
                                    onChange={mapProps.onLocationMapUpload}
                                    disabled={isLocUploading}
                                  />
                                </label>
                                <button
                                  type="button"
                                  onClick={() => mapProps.onLocationMapRemove(0)}
                                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-200 bg-white text-red-600 text-xs font-semibold hover:bg-red-50 cursor-pointer transition-colors"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                  <span>Remove</span>
                                </button>
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="rounded-xl border-2 border-dashed border-gray-300 bg-white p-6 text-center space-y-2.5">
                            <p className="text-xs text-[#1F2937]">
                              Upload a single live Google Satellite View map screenshot of the property location.
                            </p>
                            {!isReadOnly && (
                              <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-gray-300 bg-white text-[#1F2937] text-xs font-semibold hover:bg-gray-50 cursor-pointer transition-colors shadow-2xs">
                                <Upload className="w-4 h-4 text-emerald-700" />
                                <span>
                                  {isLocUploading
                                    ? 'Uploading Satellite Screenshot...'
                                    : 'Upload Satellite Map Screenshot'}
                                </span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={mapProps.onLocationMapUpload}
                                  disabled={isLocUploading}
                                />
                              </label>
                            )}
                          </div>
                        )}
                      </div>
                    </Field>
                  );
                })()}

                {/* Fields 2 & 3: Latitude : & Longitude : */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                  {[
                    {
                      label: 'Latitude :',
                      fieldKey: 'locationMapLatitude',
                      editKey: 'locationMapLatitudeEditOn',
                      tooltip:
                        'Prefill from section A, "Latitude & Longitude (Latitude)"',
                      placeholder: 'e.g. 20.2961',
                    },
                    {
                      label: 'Longitude :',
                      fieldKey: 'locationMapLongitude',
                      editKey: 'locationMapLongitudeEditOn',
                      tooltip:
                        'Prefill from section A, "Latitude & Longitude (Longitude)"',
                      placeholder: 'e.g. 85.8245',
                    },
                  ].map(cfg => {
                    const isLocked = !form[cfg.editKey];
                    return (
                      <Field
                        key={cfg.fieldKey}
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">{cfg.label}</span>
                            <SuryodayEditSwitch
                              checked={!!form[cfg.editKey]}
                              onToggle={next => updateField(cfg.editKey, next)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SuryodayLockWrapper
                          locked={isLocked}
                          tooltip={cfg.tooltip}
                        >
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isLocked ? 'pr-9 cursor-not-allowed' : ''
                            } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                            value={readFormStr(form, cfg.fieldKey)}
                            onChange={e =>
                              updateField(cfg.fieldKey, e.target.value)
                            }
                            disabled={isReadOnly}
                            readOnly={isLocked}
                            title={isLocked ? cfg.tooltip : undefined}
                            placeholder={cfg.placeholder}
                          />
                        </SuryodayLockWrapper>
                      </Field>
                    );
                  })}
                </div>
              </div>
            </Section>
          </div>

          {/* 18. Schedule I */}
          <div id="sec-schedule-i">
            <Section title="Schedule I" number={18} defaultOpen={true}>
              {(() => {
                const scheduleRows: ScheduleRow[] =
                  Array.isArray(form.scheduleIRows) && form.scheduleIRows.length > 0
                    ? form.scheduleIRows
                    : DEFAULT_SCHEDULE_ROWS;
                const allCompleted =
                  scheduleRows.length > 0 && scheduleRows.every(r => !!r.done);
                const isDescLocked = !form.scheduleWorkDescriptionEditOn;
                const descTooltip =
                  'Auto calculating from Total Progress % status';
                const totalRowTooltip =
                  'Auto calculating from SUM(All 11 Activity Rows)';

                return (
                  <div
                    className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
                    style={{
                      backgroundColor: '#FEF9C3',
                      borderColor: '#FDE047',
                    }}
                  >
                    {/* Header, Helper Text & Table-Level Checkbox */}
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="space-y-1">
                        <h3 className="text-sm font-bold text-[#1F2937]">
                          Stage of Construction
                        </h3>
                        <p className="text-xs text-[#1F2937]/80">
                          Construction stage is considered based on Building activity / work / Progress, not as per individual Floor / Flat
                        </p>
                      </div>
                      <SuryodayInlineCheckbox
                        label="Mark All 100% Completed"
                        checked={allCompleted}
                        onChange={handleScheduleMarkAllCompleted}
                        disabled={isReadOnly}
                      />
                    </div>

                    {/* Fixed 11-Row Table */}
                    <div className="overflow-x-auto rounded-lg border border-[#FDE047] bg-white">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead className="bg-[#FEF9C3]/70 text-[#1F2937] font-semibold border-b border-[#FDE047]">
                          <tr>
                            <th className="px-3 py-2.5 min-w-[140px]">Activity</th>
                            <th className="px-3 py-2.5 min-w-[115px]">Proposed work</th>
                            <th className="px-3 py-2.5 min-w-[190px]">Completed work on site</th>
                            <th className="px-3 py-2.5 min-w-[115px]">Progress</th>
                            <th className="px-3 py-2.5 min-w-[115px]">Recommend</th>
                            <th className="px-3 py-2.5 min-w-[230px]">Discription of the work</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#FEF08A]">
                          {scheduleRows.map((row, idx) => (
                            <tr key={row.activity} className="align-top bg-white">
                              <td className="px-3 py-2.5 font-semibold text-[#1F2937]">
                                {row.activity}
                              </td>
                              <td className="px-3 py-2">
                                <SuryodaySchedulePercentCell
                                  value={row.proposed ?? ''}
                                  onChange={val =>
                                    handleScheduleRowChange(idx, 'proposed', val)
                                  }
                                  disabled={isReadOnly}
                                  editChecked={!!row.proposedEditOn}
                                  onToggleEdit={next =>
                                    handleScheduleRowChange(
                                      idx,
                                      'proposedEditOn',
                                      next
                                    )
                                  }
                                />
                              </td>
                              <td className="px-3 py-2 space-y-1.5">
                                <select
                                  value={row.completed || 'Completed work on site'}
                                  onChange={e =>
                                    handleScheduleRowChange(
                                      idx,
                                      'completed',
                                      e.target.value
                                    )
                                  }
                                  disabled={isReadOnly}
                                  className="w-full px-2.5 py-1.5 text-xs rounded-lg border border-gray-300 bg-white text-[#1F2937] focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed"
                                >
                                  {SURYODAY_SCHEDULE_STATUS_OPTIONS.map(opt => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                                <SuryodayInlineCheckbox
                                  label="Done"
                                  checked={!!row.done}
                                  onChange={checked =>
                                    handleScheduleRowChange(idx, 'done', checked)
                                  }
                                  disabled={isReadOnly}
                                />
                              </td>
                              <td className="px-3 py-2">
                                <SuryodaySchedulePercentCell
                                  value={row.progress ?? ''}
                                  onChange={val =>
                                    handleScheduleRowChange(idx, 'progress', val)
                                  }
                                  disabled={isReadOnly}
                                  showEditSwitch={!!row.done}
                                  editChecked={!!row.progressEditOn}
                                  onToggleEdit={next =>
                                    handleScheduleRowChange(
                                      idx,
                                      'progressEditOn',
                                      next
                                    )
                                  }
                                  locked={!!row.done && !row.progressEditOn}
                                  lockTooltip='Prefill from section Schedule I, "Proposed work"'
                                />
                              </td>
                              <td className="px-3 py-2">
                                <SuryodaySchedulePercentCell
                                  value={row.recommend ?? ''}
                                  onChange={val =>
                                    handleScheduleRowChange(idx, 'recommend', val)
                                  }
                                  disabled={isReadOnly}
                                  editChecked={!!row.recommendEditOn}
                                  onToggleEdit={next =>
                                    handleScheduleRowChange(
                                      idx,
                                      'recommendEditOn',
                                      next
                                    )
                                  }
                                  locked={!row.recommendEditOn}
                                  lockTooltip='Prefill from section Schedule I, "Progress"'
                                />
                              </td>
                              {idx === 0 && (
                                <td
                                  rowSpan={scheduleRows.length}
                                  className="px-3 py-2.5 border-l border-[#FEF08A] align-top bg-white"
                                >
                                  <div className="space-y-2">
                                    <div className="flex justify-end">
                                      <SuryodayEditSwitch
                                        checked={
                                          !!form.scheduleWorkDescriptionEditOn
                                        }
                                        onToggle={next =>
                                          updateField(
                                            'scheduleWorkDescriptionEditOn',
                                            next
                                          )
                                        }
                                        disabled={isReadOnly}
                                      />
                                    </div>
                                    <SuryodayLockWrapper
                                      locked={isDescLocked}
                                      tooltip={descTooltip}
                                      isTextarea={true}
                                    >
                                      <SuryodayAutoTextarea
                                        value={
                                          form.scheduleWorkDescription || ''
                                        }
                                        onChange={val =>
                                          updateField(
                                            'scheduleWorkDescription',
                                            val
                                          )
                                        }
                                        disabled={isReadOnly}
                                        readOnly={isDescLocked}
                                        title={
                                          isDescLocked ? descTooltip : undefined
                                        }
                                        className={`text-xs ${
                                          isDescLocked ? 'pr-9' : ''
                                        }`}
                                        minRows={8}
                                        placeholder="Stage description summary..."
                                      />
                                    </SuryodayLockWrapper>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                        <tfoot className="bg-[#FEF9C3]/70 border-t-2 border-[#FDE047]">
                          <tr className="align-top">
                            <td className="px-3 py-3 font-bold text-[#1F2937] align-middle">
                              Total
                            </td>
                            <td className="px-3 py-2.5">
                              <SuryodaySchedulePercentCell
                                value={form.scheduleTotalProposed ?? '100'}
                                onChange={val =>
                                  updateField('scheduleTotalProposed', val)
                                }
                                disabled={isReadOnly}
                                editChecked={!!form.scheduleTotalProposedEditOn}
                                onToggleEdit={next =>
                                  updateField('scheduleTotalProposedEditOn', next)
                                }
                                locked={!form.scheduleTotalProposedEditOn}
                                lockTooltip={totalRowTooltip}
                              />
                            </td>
                            <td className="px-3 py-3 text-xs text-[#1F2937]/70 align-middle">
                              SUM(All 11 Activity Rows)
                            </td>
                            <td className="px-3 py-2.5">
                              <SuryodaySchedulePercentCell
                                value={form.scheduleTotalProgress ?? '100'}
                                onChange={val =>
                                  updateField('scheduleTotalProgress', val)
                                }
                                disabled={isReadOnly}
                                editChecked={!!form.scheduleTotalProgressEditOn}
                                onToggleEdit={next =>
                                  updateField('scheduleTotalProgressEditOn', next)
                                }
                                locked={!form.scheduleTotalProgressEditOn}
                                lockTooltip={totalRowTooltip}
                              />
                            </td>
                            <td className="px-3 py-2.5">
                              <SuryodaySchedulePercentCell
                                value={form.scheduleTotalRecommend ?? '100'}
                                onChange={val =>
                                  updateField('scheduleTotalRecommend', val)
                                }
                                disabled={isReadOnly}
                                editChecked={!!form.scheduleTotalRecommendEditOn}
                                onToggleEdit={next =>
                                  updateField(
                                    'scheduleTotalRecommendEditOn',
                                    next
                                  )
                                }
                                locked={!form.scheduleTotalRecommendEditOn}
                                lockTooltip={totalRowTooltip}
                              />
                            </td>
                            <td className="px-3 py-3 text-[11px] font-medium text-[#1F2937]/80 border-l border-[#FEF08A] align-middle">
                              Feeds D.6, H.2 &amp; J.2
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                );
              })()}
            </Section>
          </div>
          {/* Action Bar */}
          <ReportActionBar
            autoSaveStatus={autoSaveStatus}
            userRole={userRole}
            message={message}
            loading={saving || previewing || !!uploading}
            onSaveDraft={handleSaveDraft}
            onPreviewPDF={handlePreviewPDF}
            onDownloadPDF={handleDownloadPDF}
            isReadOnly={isReadOnly}
          />
        </div>

        {/* ── Right Sections Nav Panel ── */}
        <FloatingNavigator sections={navSections} />
      </div>


      {/* Cloud Storage Photo Picker Modal */}
      {showBucketModal && (
        <BasePhotoBucketModal
          isOpen={showBucketModal}
          bucketImages={bucketImages}
          mode="propertyImages"
          onClose={() => setShowBucketModal(false)}
          onConfirm={(selectedUrls: string[]) => {
            const nextImgs = [...(form.propertyImages || []), ...selectedUrls];
            const nextNames = [...(form.propertyImageNames || [])];
            selectedUrls.forEach((_, i) => {
              nextNames.push(`Photograph ${(form.propertyImages?.length || 0) + i + 1}`);
            });
            setForm(prev => ({
              ...prev,
              propertyImages: nextImgs,
              propertyImageNames: nextNames,
            }));
            setShowBucketModal(false);
          }}
        />
      )}
    </div>
  );
}
