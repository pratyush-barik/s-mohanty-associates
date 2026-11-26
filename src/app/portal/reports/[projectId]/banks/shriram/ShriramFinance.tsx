'use client';

import { sanitizeFilenameCode } from '@/lib/utils';

import React, { useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { saveReportDraft } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import { SignatureStampControl,
  BankReportHeader,
  Section,
  Field,
  inputCls,
  selectCls,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotographsSection,
  ReportActionBar,
  FloatingNavigator,
  NavItem,
  formatReportDate,
  toISODate,
  BaseDateInput,
  getEarliestFieldVisit,
  BasePhotoBucketModal,
} from '../BaseBankReportComponents';
import { formatIndianCurrency, rupeesInWords } from '@/lib/numberToWords';
import { supabaseBrowser, STORAGE_BUCKETS } from '@/lib/supabase-client';
import { Lock } from 'lucide-react';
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
              ×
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

/** Shared dropdown with 'Custom' as the last option, revealing a fixed-size text input below */
function DropdownWithCustomInput({
  label,
  fieldKey,
  options,
  fields,
  handleChange,
  isReadOnly,
  customPlaceholder = 'Enter custom value...',
}: {
  label: React.ReactNode;
  fieldKey: string;
  options: string[];
  fields: Record<string, any>;
  handleChange: (key: string, value: any) => void;
  isReadOnly: boolean;
  customPlaceholder?: string;
}) {
  const dropdownKey = `${fieldKey}Dropdown`;
  const customKey = `${fieldKey}Custom`;
  const currentVal = fields[fieldKey] || '';
  const dropdownVal = fields[dropdownKey] !== undefined
    ? fields[dropdownKey]
    : (!currentVal ? '' : options.includes(currentVal) ? currentVal : 'Custom');
  const isCustom = dropdownVal === 'Custom';
  const customInputVal = fields[customKey] !== undefined
    ? fields[customKey]
    : (options.includes(currentVal) ? '' : currentVal);

  return (
    <Field label={label}>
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
          disabled={isReadOnly}
        >
          <option value="">Select</option>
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
            disabled={isReadOnly}
            placeholder={customPlaceholder}
          />
        )}
      </div>
    </Field>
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
    { id: 'sec-basic', title: 'Basic Details' },
    { id: 'sec-valuation-report', title: 'VALUATION REPORT' },
    { id: 'sec-basic-details', title: 'BASIC DETAILS' },
    { id: 'sec-sanction', title: 'Sanction Plan & Approvals' },
    { id: 'sec-valuation', title: 'Valuation' },
    { id: 'sec-boundaries', title: 'Boundaries & Declaration' },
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

    // 3. Property Details
    if (!d.occupancyStatus) d.occupancyStatus = d.currentUsage || 'Vacant';
    if (!d.occupantName) d.occupantName = '';
    if (!d.occupantRelation) d.occupantRelation = '';
    if (!d.propertyDemarcation) d.propertyDemarcation = '';
    if (!d.propertyIdentifiedThrough) d.propertyIdentifiedThrough = d.contactPersonInspection;

    if (!d.structureType) d.structureType = 'RCC framed structure';
    if (!d.plotAreaUds) d.plotAreaUds = 'NA';
    if (!d.noOfBlocks) d.noOfBlocks = '';
    if (!d.noOfUnits) d.noOfUnits = '';
    if (!d.noOfFloors) d.noOfFloors = '';
    if (!d.noOfLifts) d.noOfLifts = '';

    if (!d.floorNo) d.floorNo = '';
    if (!d.noOfRooms) d.noOfRooms = '';
    if (!d.builtUpAreaSbua) d.builtUpAreaSbua = '';
    if (!d.carpetArea) d.carpetArea = '';
    if (!d.viewRemarks) d.viewRemarks = 'NA';

    if (!d.constructionQualityExterior) d.constructionQualityExterior = 'Good';
    if (!d.constructionQualityInterior) d.constructionQualityInterior = 'Good';
    if (!d.propertyAge) d.propertyAge = 'Under construction';
    if (!d.residualLife) d.residualLife = '60-Years';

    // 4. Sanction Plan & Documents Details
    if (!d.sanctionPlanNo) d.sanctionPlanNo = '';
    if (!d.ownershipType) d.ownershipType = 'Freehold';
    if (!d.documentsVerified) d.documentsVerified = 'Copy of Agreement for sale & Allotment letter';
    if (!d.withinMunicipalLimits) d.withinMunicipalLimits = 'No(Within BDA limit)';
    if (!d.permissibleUsage) d.permissibleUsage = 'Residential';

    // Setbacks
    if (!d.setbackFrontPlan) d.setbackFrontPlan = 'N.A';
    if (!d.setbackFrontSite) d.setbackFrontSite = 'N.A';
    if (!d.setbackFrontDev) d.setbackFrontDev = 'Nil';
    if (!d.setbackFrontRemarks) d.setbackFrontRemarks = 'Plan not provided';

    if (!d.setbackSide1Plan) d.setbackSide1Plan = 'N.A';
    if (!d.setbackSide1Site) d.setbackSide1Site = 'N.A';
    if (!d.setbackSide1Dev) d.setbackSide1Dev = 'Nil';
    if (!d.setbackSide1Remarks) d.setbackSide1Remarks = '';

    if (!d.setbackSide2Plan) d.setbackSide2Plan = 'N.A';
    if (!d.setbackSide2Site) d.setbackSide2Site = 'N.A';
    if (!d.setbackSide2Dev) d.setbackSide2Dev = 'Nil';
    if (!d.setbackSide2Remarks) d.setbackSide2Remarks = '';

    if (!d.setbackRearPlan) d.setbackRearPlan = 'N.A';
    if (!d.setbackRearSite) d.setbackRearSite = 'N.A';
    if (!d.setbackRearDev) d.setbackRearDev = 'Nil';
    if (!d.setbackRearRemarks) d.setbackRearRemarks = '';

    // Floor areas
    if (!d.perm4th) d.perm4th = '1159sqft';
    if (!d.const4th) d.const4th = '1159sqft';

    // 5. Valuation
    if (!d.landArea) d.landArea = 'NA';
    if (!d.landRate) d.landRate = 'NA';
    if (!d.landAmount) d.landAmount = 'NA';

    if (!d.area100) d.area100 = '';
    if (!d.rate100) d.rate100 = '';
    if (!d.amount100) d.amount100 = '';

    if (!d.completionStagePercent) d.completionStagePercent = '';
    if (!d.areaAsOnDate) d.areaAsOnDate = '';
    if (!d.rateAsOnDate) d.rateAsOnDate = '';
    if (!d.amountAsOnDate) d.amountAsOnDate = '';

    if (!d.amenityCarParking) d.amenityCarParking = 'Including';
    if (!d.amenityPLC) d.amenityPLC = 'NA';
    if (!d.amenityIDC) d.amenityIDC = 'NA';
    if (!d.amenityEDC) d.amenityEDC = 'NA';
    if (!d.amenityPowerBackup) d.amenityPowerBackup = 'NA';
    if (!d.amenityMisc) d.amenityMisc = 'NA';
    if (!d.totalAmenitiesCharges) d.totalAmenitiesCharges = 'Including';

    if (!d.marketValue100) d.marketValue100 = '';
    if (!d.marketValueAsOnDate) d.marketValueAsOnDate = '';
    if (!d.realizableValue) d.realizableValue = '';
    if (!d.distressValue) d.distressValue = '';
    if (!d.rentalValue) d.rentalValue = '';

    // 6. Boundaries & Declaration
    if (!d.boundaryEastDoc) d.boundaryEastDoc = '';
    if (!d.boundaryWestDoc) d.boundaryWestDoc = '';
    if (!d.boundaryNorthDoc) d.boundaryNorthDoc = '';
    if (!d.boundarySouthDoc) d.boundarySouthDoc = '';

    if (!d.boundaryEastSite) d.boundaryEastSite = p.boundaryEast || '';
    if (!d.boundaryWestSite) d.boundaryWestSite = p.boundaryWest || '';
    if (!d.boundaryNorthSite) d.boundaryNorthSite = p.boundaryNorth || '';
    if (!d.boundarySouthSite) d.boundarySouthSite = p.boundarySouth || '';

    if (!d.boundariesMatching) d.boundariesMatching = 'Yes';

    if (!d.remarks) {
      d.remarks = '';
    }

    if (!d.visitingEngineer) d.visitingEngineer = d.valuerName || 'Er. Satyajit Mohanty';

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

      if (key === 'valuerName' && !next.visitingEngineerEditOn) {
        next.visitingEngineer = value;
      }

      if (key === 'currentUsage' && !next.occupancyStatusEditOn) {
        next.occupancyStatus = value;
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

      // Auto-calculate valuation amounts
      if (key === 'area100' || key === 'rate100' || key === 'completionStagePercent') {
        const a100 = parseFloat(next.area100) || 0;
        const r100 = parseFloat(next.rate100) || 0;
        const pct = parseFloat(next.completionStagePercent) || 70;

        const amt100 = Math.round(a100 * r100);
        next.amount100 = amt100.toString();
        next.marketValue100 = amt100.toString();

        const rateDate = Math.round(r100 * (pct / 100));
        next.rateAsOnDate = rateDate.toString();
        next.areaAsOnDate = a100.toString();

        const amtDate = Math.round(a100 * rateDate);
        next.amountAsOnDate = amtDate.toString();
        next.marketValueAsOnDate = amtDate.toString();

        next.realizableValue = Math.round(amtDate * 0.85).toString();
        next.distressValue = Math.round(amtDate * 0.80).toString();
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
        valuation_amount: parseFloat(fields.marketValueAsOnDate || fields.amountAsOnDate || 0) || 0,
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
  const reportDateISO = toISODate(fields.dateOfReport);
  const isVisitAfterReport = Boolean(visitDateISO && reportDateISO && visitDateISO > reportDateISO);

  // Submit action
  const handleSubmitReport = async () => {
    if (isVisitAfterReport) {
      alert(`Date of Visit (${fields.dateOfVisit}) must be on or before Date of Report (${fields.dateOfReport}). Please update it before submitting.`);
      return;
    }
    if (!confirm('Are you sure you want to finalize and submit this valuation report?')) return;
    setSubmitting(true);
    try {
      await handleSaveDraft();
      router.push(`/portal/reports/${projectId}?status=submitted`);
    } catch (e: any) {
      alert(`Error submitting report: ${e.message}`);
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
      alert(`Error generating PDF preview: ${e.message}`);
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
      alert(`Error downloading PDF: ${e.message}`);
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
      alert(`Error uploading documents: ${err.message}`);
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
      alert(`Error uploading map: ${err.message}`);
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
      alert(`Error uploading photographs: ${err.message}`);
    } finally {
      setUploading(false);
    }
  };

  return (
    <div className="flex flex-col xl:flex-row gap-6 items-start animate-fade-in relative w-full bg-[#f8f9fa] min-h-screen p-4 sm:p-6 text-slate-900">
      {/* ── Main Form Column ── */}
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

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 1: BASIC DETAILS
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="Basic Details" number={1} id="sec-basic">
          {/* Header Meta Information Container */}
          <div className="border border-amber-200 bg-amber-50/50 rounded-xl p-5 mb-5 shadow-xs">
            <h3 className="font-semibold text-amber-900 mb-4 text-sm tracking-wide uppercase">
              🏛️ Valuation Report Meta Details
            </h3>
            <div className="grid md:grid-cols-4 gap-4">
              <Field label="Branch Name">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.branchName || ''}
                  onChange={e => handleChange('branchName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Type of Case">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.typeOfCase || ''}
                  onChange={e => handleChange('typeOfCase', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. NPA / Housing / Retail"
                />
              </Field>

              <Field label="Valuer Name">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.valuerName || ''}
                  onChange={e => handleChange('valuerName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Date of Visit">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.dateOfVisit || ''}
                  onChange={e => handleChange('dateOfVisit', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="DD/MM/YYYY"
                />
              </Field>

              <Field label="Case Ref. No">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.refNo || projectCode || ''} disabled={true} readOnly={true} placeholder="SMA-YYYY/MM-NNNN"
                />
              </Field>

              <Field label="Date of Report">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.dateOfReport || ''}
                  onChange={e => handleChange('dateOfReport', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="DD/MM/YYYY"
                />
              </Field>

              <div className="md:col-span-2">
                <Field label="Contacted Person for property inspection (Name/ Mobile)">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.contactPersonInspection || ''}
                    onChange={e => handleChange('contactPersonInspection', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. Mr. Rudranarayan, Mob:- 8908015464"
                  />
                </Field>
              </div>
            </div>
          </div>

          <div className="grid md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <Field label="1. Applicant/s Name/s">
                <input
                  type="text"
                  className={`${inputCls} font-semibold text-slate-900`}
                  value={fields.applicantName || ''}
                  onChange={e => handleChange('applicantName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>

            <Field label="2. Type of property">
              <input
                type="text"
                className={inputCls}
                value={fields.propertyType || ''}
                onChange={e => handleChange('propertyType', e.target.value)}
                disabled={isReadOnly}
                placeholder="Residential Flat / Commercial / Land"
              />
            </Field>

            <Field label="Current Usage">
              <input
                type="text"
                className={inputCls}
                value={fields.currentUsage || ''}
                onChange={e => handleChange('currentUsage', e.target.value)}
                disabled={isReadOnly}
                placeholder="Vacant / Self-Occupied / Rented"
              />
            </Field>

            <div className="md:col-span-2">
              <Field label="3. Address at site">
                <textarea
                  rows={2}
                  className={inputCls}
                  value={fields.addressAtSite || ''}
                  onChange={e => handleChange('addressAtSite', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>

            <div className="md:col-span-2">
              <Field label="Address as per document">
                <textarea
                  rows={2}
                  className={inputCls}
                  value={fields.addressAsPerDocument || ''}
                  onChange={e => handleChange('addressAsPerDocument', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>

            <div className="md:col-span-2">
              <Field label="4. Has the valuator done valuation of this property before this? If yes, when, for whom?">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.previousValuation || ''}
                  onChange={e => handleChange('previousValuation', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="No / Yes (give details)"
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 2: VALUATION REPORT
        ═══════════════════════════════════════════════════════════════ */}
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

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 3: BASIC DETAILS
        ═══════════════════════════════════════════════════════════════ */}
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

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 4: SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS
        ═══════════════════════════════════════════════════════════════ */}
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

              <Field label="16. Property documents verified">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.documentsVerified || ''}
                  onChange={e => handleChange('documentsVerified', e.target.value)}
                  disabled={isReadOnly}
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
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.perm4th || ''}
                    onChange={e => handleChange('perm4th', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. 1159 sqft"
                  />
                </Field>
                <Field label="Total Constructed Area (SBUA)">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.const4th || ''}
                    onChange={e => handleChange('const4th', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. 1159 sqft"
                  />
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 5: VALUATION
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="Valuation" number={5} id="sec-valuation">
          <div className="space-y-6">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                (A) Description of Constructed Area and Rates
              </h4>
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="21. Area on 100% completion (Sft.)">
                  <input
                    type="number"
                    className={`${inputCls} font-bold`}
                    value={fields.area100 || ''}
                    onChange={e => handleChange('area100', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>

                <Field label="Rate per Sft. (100% Completion)">
                  <input
                    type="number"
                    className={`${inputCls} font-bold`}
                    value={fields.rate100 || ''}
                    onChange={e => handleChange('rate100', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>

                <Field label="Total Amount (100% Completion)">
                  <input
                    type="text"
                    className={`${inputCls} font-bold bg-amber-50 text-amber-900`}
                    value={fields.amount100 ? `₹ ${formatIndianCurrency(fields.amount100)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <Field label="Completion Stage Percentage (%)">
                  <input
                    type="number"
                    className={inputCls}
                    value={fields.completionStagePercent || '70'}
                    onChange={e => handleChange('completionStagePercent', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>

                <Field label="Rate per Sft. (As On Date)">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.rateAsOnDate ? `₹ ${fields.rateAsOnDate}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <Field label="Total Amount (As On Date)">
                  <input
                    type="text"
                    className={`${inputCls} font-bold bg-amber-50 text-amber-900`}
                    value={fields.amountAsOnDate ? `₹ ${formatIndianCurrency(fields.amountAsOnDate)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>
              </div>
            </div>

            {/* Extra Amenities */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                (B) Value of Extra Amenities if applicable
              </h4>
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="Car Parking">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityCarParking || ''}
                    onChange={e => handleChange('amenityCarParking', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Power Backup">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityPowerBackup || ''}
                    onChange={e => handleChange('amenityPowerBackup', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Total Amenities Charges">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.totalAmenitiesCharges || ''}
                    onChange={e => handleChange('totalAmenitiesCharges', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            {/* Valuation Summary Card */}
            <div className="bg-amber-500/10 border border-amber-500/30 p-5 rounded-2xl space-y-4">
              <h4 className="text-xs font-bold text-amber-900 uppercase tracking-wider">
                📊 Valuation Summary Metrics
              </h4>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Total Market Value of Property (100%)">
                  <input
                    type="text"
                    className={`${inputCls} font-bold text-base bg-white text-slate-900`}
                    value={fields.marketValue100 ? `₹ ${formatIndianCurrency(fields.marketValue100)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <Field label={`Total Market Value As on date (${fields.completionStagePercent || 70}%)`}>
                  <input
                    type="text"
                    className={`${inputCls} font-bold text-base bg-white text-emerald-700`}
                    value={fields.marketValueAsOnDate ? `₹ ${formatIndianCurrency(fields.marketValueAsOnDate)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <Field label="Realizable Value (85%)">
                  <input
                    type="text"
                    className={`${inputCls} font-bold text-base bg-white text-slate-900`}
                    value={fields.realizableValue ? `₹ ${formatIndianCurrency(fields.realizableValue)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <Field label="Forced Sale / Distress Value (80%)">
                  <input
                    type="text"
                    className={`${inputCls} font-bold text-base bg-white text-rose-700`}
                    value={fields.distressValue ? `₹ ${formatIndianCurrency(fields.distressValue)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <div className="md:col-span-2">
                  <Field label="Approx. Rentals in case of 100% complete property">
                    <input
                      type="text"
                      className={`${inputCls} bg-white text-slate-900 font-semibold`}
                      value={fields.rentalValue || ''}
                      onChange={e => handleChange('rentalValue', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                </div>
              </div>
            </div>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 6: BOUNDARIES, REMARKS & DECLARATION
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="Boundaries, Remarks & Declaration" number={6} id="sec-boundaries">
          <div className="space-y-6">
            {/* Boundaries Table */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                22. Boundaries
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-slate-800">
                  <thead className="bg-slate-200 text-slate-700 font-bold">
                    <tr>
                      <th className="p-2 text-left">Boundaries</th>
                      <th className="p-2 text-left">EAST</th>
                      <th className="p-2 text-left">WEST</th>
                      <th className="p-2 text-left">NORTH</th>
                      <th className="p-2 text-left">SOUTH</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="p-2 font-bold">As per agreement to sale</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryEastDoc || ''} onChange={e => handleChange('boundaryEastDoc', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryWestDoc || ''} onChange={e => handleChange('boundaryWestDoc', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryNorthDoc || ''} onChange={e => handleChange('boundaryNorthDoc', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundarySouthDoc || ''} onChange={e => handleChange('boundarySouthDoc', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold">At site (Project Boundaries)</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryEastSite || ''} onChange={e => handleChange('boundaryEastSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryWestSite || ''} onChange={e => handleChange('boundaryWestSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryNorthSite || ''} onChange={e => handleChange('boundaryNorthSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundarySouthSite || ''} onChange={e => handleChange('boundarySouthSite', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="mt-3">
                <Field label="Boundaries Matching">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.boundariesMatching || ''}
                    onChange={e => handleChange('boundariesMatching', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            {/* Remarks */}
            <Field label="Remarks:-">
              <textarea
                rows={4}
                className={inputCls}
                value={fields.remarks || ''}
                onChange={e => handleChange('remarks', e.target.value)}
                disabled={isReadOnly}
              />
            </Field>

            {/* Declaration */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2 text-xs text-slate-700 leading-relaxed text-justify">
              <h4 className="font-bold text-slate-800 uppercase tracking-wide">
                Declaration:-
              </h4>
              <p>1. I hereby declare that, I have no direct and indirect interest in the property valued and the information furnished in the report is true and correct to the best of my knowledge of belief.</p>
              <p>2. Any additions or alterations after the date of inspection shall not fall under the scope of this report.</p>
              <p>3. The legal aspects are not in the scope of evaluation of the property.</p>
              <p>4. The Property is identified by the owner before the valuer. This valuation report is prepared without any prejudice and bias to any person or institution.</p>
              <p>5. This report has been prepared on basis of verifications in the locality.</p>
              <p>6. I am not required to given testimony or appear in court by any reason of this appraisal report, with reference to the property in question.</p>
            </div>

            {/* Engineer & Signatures */}
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Name of Engineer who visited the property">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.visitingEngineer || ''}
                  onChange={e => handleChange('visitingEngineer', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Authorized Signatory">
                <input
                  type="text"
                  className={`${inputCls} bg-slate-100 font-semibold`}
                  value="Er. Satyajit Mohanty (Authorized Signatory)"
                  disabled
                  readOnly
                />
              </Field>
            </div>
          </div>
        
            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
            />
          </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 7: DOCUMENTS
        ═══════════════════════════════════════════════════════════════ */}
        <BaseDocumentsSection
          title="Documents"
          sectionNumber={7}
          sectionId="sec-documents"
          documentImages={fields.documentImages || []}
          documentImageNames={fields.documentImageNames || []}
          isReadOnly={isReadOnly}
          uploading={uploading === 'documents'}
          onUploadDocument={handleDocumentUpload}
          onRemoveDocument={idx => {
            setFields(prev => ({
              ...prev,
              documentImages: (prev.documentImages || []).filter((_: any, i: number) => i !== idx),
              documentImageNames: (prev.documentImageNames || []).filter((_: any, i: number) => i !== idx),
            }));
          }}
          onDocumentNameChange={(idx, name) => {
            const next = [...(fields.documentImageNames || [])];
            while (next.length <= idx) next.push('');
            next[idx] = name;
            handleChange('documentImageNames', next);
          }}
          onReorderDocuments={(newImages, newNames) => {
            setFields(prev => ({
              ...prev,
              documentImages: newImages,
              documentImageNames: newNames,
            }));
          }}
        />

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 8: MAPS
        ═══════════════════════════════════════════════════════════════ */}
        <BaseMapsSection
          title="Maps"
          sectionNumber={8}
          sectionId="sec-maps"
          latitude={fields.latitude || '20.353400'}
          longitude={fields.longitude || '85.841866'}
          technicalAddress={fields.addressAtSite || ''}
          propertyAddress={fields.addressAsPerDocument || fields.addressAtSite || ''}
          hasExternalCoordinatesField={true}
          coordinatesSectionName="Location Coordinates"
          locationMapImages={fields.locationMapImages || []}
          mouzaMapImages={fields.mouzaMapImages || []}
          sketchMapImages={fields.sketchMapImages || []}
          isReadOnly={isReadOnly}
          uploading={typeof uploading === 'string' && uploading.includes('Map')}
          onLocationMapUpload={e => handleMapUpload('locationMapImages', e)}
          onLocationMapRemove={idx => {
            setFields(prev => ({
              ...prev,
              locationMapImages: (prev.locationMapImages || []).filter((_: any, i: number) => i !== idx),
            }));
          }}
          onMouzaMapUpload={e => handleMapUpload('mouzaMapImages', e)}
          onMouzaMapRemove={idx => {
            setFields(prev => ({
              ...prev,
              mouzaMapImages: (prev.mouzaMapImages || []).filter((_: any, i: number) => i !== idx),
            }));
          }}
          onSketchMapUpload={e => handleMapUpload('sketchMapImages', e)}
          onSketchMapRemove={idx => {
            setFields(prev => ({
              ...prev,
              sketchMapImages: (prev.sketchMapImages || []).filter((_: any, i: number) => i !== idx),
            }));
          }}
          onReorderLocationMap={newImgs => handleChange('locationMapImages', newImgs)}
          onReorderMouzaMap={newImgs => handleChange('mouzaMapImages', newImgs)}
          onReorderSketchMap={newImgs => handleChange('sketchMapImages', newImgs)}
        />

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 9: PHOTOGRAPHS
        ═══════════════════════════════════════════════════════════════ */}
        <BasePhotographsSection
          title="Photographs"
          sectionNumber={9}
          sectionId="sec-photographs"
          propertyImages={fields.propertyImages || []}
          propertyImageNames={fields.propertyImageNames || []}
          isReadOnly={isReadOnly}
          uploading={uploading === 'photos'}
          bucketCount={bucketImages.length}
          onImageNameChange={(idx, name) => {
            const next = [...(fields.propertyImageNames || [])];
            while (next.length <= idx) next.push('');
            next[idx] = name;
            handleChange('propertyImageNames', next);
          }}
          onRemoveImage={idx => {
            setFields(prev => ({
              ...prev,
              propertyImages: (prev.propertyImages || []).filter((_: any, i: number) => i !== idx),
              propertyImageNames: (prev.propertyImageNames || []).filter((_: any, i: number) => i !== idx),
            }));
          }}
          onReorderImages={(newImages, newNames) => {
            setFields(prev => ({
              ...prev,
              propertyImages: newImages,
              propertyImageNames: newNames,
            }));
          }}
          onUploadImages={handlePhotoUpload}
          onOpenBucketPicker={() => setShowBucketModal(true)}
        />

        {/* ═══════════════════════════════════════════════════════════════
            REPORT ACTION BAR
        ═══════════════════════════════════════════════════════════════ */}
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

      {/* ── Floating Navigator Column ── */}
      <FloatingNavigator sections={navSections} />

      {/* ── Photo Bucket Picker Modal ── */}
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
