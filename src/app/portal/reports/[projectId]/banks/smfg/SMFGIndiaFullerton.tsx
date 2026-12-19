'use client';

import { parseSafeFloat } from '@/lib/bank-input-constraints';
import { sanitizeFilenameCode } from '@/lib/utils';

import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { Lock } from 'lucide-react';
import { saveReportDraft } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import {
  SignatureStampControl,
  BankReportHeader,
  Section,
  Field,
  UnitInput,
  SelectWithCustom,
  STANDARD_STRUCTURE_OPTIONS,
  STANDARD_ROOF_OPTIONS,
  inputCls,
  selectCls,
  textareaCls,
  renderedParagraphCls,
  renderedBoxedContentCls,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotographsSection,
  ReportActionBar,
  FloatingNavigator,
  NavItem,
  BaseDateInput,
  formatReportDate,
  getEarliestFieldVisit,
  BasePhotoBucketModal,
  DocumentsProvidedCheckboxGroup,
  resolveReportService,
  resolveReportSubject,
  useDocumentUploadHandlers,
  useMapUploadHandlers,
  usePhotoUploadHandlers,
} from '../BaseBankReportComponents';
import { formatIndianCurrency } from '@/lib/numberToWords';
import { PDFSMFGIndiaFullertonRenderer } from '@/lib/banks/pdf-smfg-india-fullerton-renderer';

const DEFAULT_SMFG_PURPOSE = 'TO ASSESS THE FAIR MARKET VALUE OF THE COLLATERAL SECURITY';

const SMFG_PURPOSE_OPTIONS = [
  DEFAULT_SMFG_PURPOSE,
  'Home Loan',
  'Loan Against Property (LAP)',
  'Revaluation',
] as const;

const SMFG_VERTICAL_OPTIONS = ['Retail', 'SME', 'HL', 'LAP'] as const;

const SMFG_TYPE_OF_CASE_OPTIONS = [
  'Mass LAP',
  'Home Loan',
  'LAP',
  'NPA',
  'Revaluation',
] as const;

const SMFG_PROPERTY_TYPE_OPTIONS = [
  'Single storied Residential building',
  'Multi storied Residential building',
  'Flat / Apartment',
  'Commercial Building',
  'Vacant Land',
] as const;

const SMFG_CURRENT_USAGE_OPTIONS = [
  'Residential',
  'Commercial',
  'Industrial',
  'Mixed',
  'Vacant',
] as const;

const DEFAULT_SMFG_PREPARED_BY = [
  'S MOHANTY ASSOCIATES',
  'EMPANELLED VALUER & CHARTERED ENGINEER',
  'Plot no-859/2494/3232 & 858/2493/3295, Shiv Nagar Tankapani Road, Bhubaneswar, Odisha - 751018',
].join('\n');
const DEFAULT_SMFG_PHONE = '06742381145';
const DEFAULT_SMFG_MOBILE = '9937023855/9437074855';

interface SMFGPrefillData extends NonNullable<BankReportBuilderProps['prefill']> {
  applicantName?: string;
  nearestLandmark?: string;
  latitude?: string | number;
  longitude?: string | number;
  plotArea?: string;
  boundaryEast?: string;
  boundaryWest?: string;
  boundaryNorth?: string;
  boundarySouth?: string;
  organizationNameAndRegNo?: string;
  organizationDetails?: string;
  firmDetails?: string;
  organizationPhone?: string;
  organizationMobile?: string;
  preparedByPhone?: string;
  preparedByMobile?: string;
}

const resolveSMFGProfilePreparedBy = (p?: SMFGPrefillData): string => {
  const raw =
    p?.organizationNameAndRegNo || p?.organizationDetails || p?.firmDetails || '';
  return String(raw).trim() || DEFAULT_SMFG_PREPARED_BY;
};

const resolveSMFGProfilePhone = (p?: SMFGPrefillData): string => {
  const raw = p?.organizationPhone || p?.preparedByPhone || '';
  return String(raw).trim() || DEFAULT_SMFG_PHONE;
};

const resolveSMFGProfileMobile = (p?: SMFGPrefillData): string => {
  const raw = p?.organizationMobile || p?.preparedByMobile || '';
  return String(raw).trim() || DEFAULT_SMFG_MOBILE;
};

const formatSMFGCoverRs = (val: unknown): string => {
  const raw = String(val ?? '').trim();
  if (!raw) return '';
  if (/^n\/?a$/i.test(raw)) return 'NA';
  const num = parseFloat(raw.replace(/,/g, '').replace(/Rs\.?|₹|\/-/gi, '').trim());
  if (!Number.isFinite(num) || num <= 0) return '';
  return `Rs. ${num.toLocaleString('en-IN', { maximumFractionDigits: 2 })}/-`;
};

const extractSMFGValuerNameFromPreparedBy = (preparedBy: unknown): string => {
  const lines = String(preparedBy ?? '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean);
  return lines[0] || '';
};

const formatSMFGPreviousValuation = (
  choice?: string,
  when?: string,
  forWhom?: string
): string => {
  if (choice !== 'Yes') return 'No';
  const w = (when || '').trim();
  const fw = (forWhom || '').trim();
  if (w && fw) return `Yes (When: ${w}, For Whom: ${fw})`;
  if (w) return `Yes (When: ${w})`;
  if (fw) return `Yes (For Whom: ${fw})`;
  return 'Yes';
};

const syncSMFGDerivedFields = (next: Record<string, unknown>): void => {
  // Section 2 derivations
  if (!next.valuerNameEditOn) {
    next.valuerName = extractSMFGValuerNameFromPreparedBy(next.preparedBy);
  }
  if (next.verticalNA) {
    next.vertical = 'NA';
  }
  if (next.addressAsPerFiringNA) {
    next.addressAsPerFiring = 'NA';
  } else if (next.addressFiringSameAsDoc && !next.addressFiringEditOn) {
    next.addressAsPerFiring = String(next.addressAsPerDocument ?? '');
  }
  if (next.addressSiteSameAsDoc && !next.addressSiteEditOn) {
    next.addressAtSite = String(next.addressAsPerDocument ?? '');
  }
  next.previousValuation = formatSMFGPreviousValuation(
    String(next.previousValuationChoice ?? 'No'),
    String(next.previousValuationWhen ?? ''),
    String(next.previousValuationForWhom ?? '')
  );

  // Section 1 derivations
  if (!next.coverAddressEditOn) {
    next.coverAddressOfProperty = String(
      next.addressAsPerDocument ?? next.addressAtSite ?? ''
    );
  }
  if (!next.presentMarketValueEditOn) {
    next.presentMarketValue = formatSMFGCoverRs(
      next.marketValueAsOnDate ?? next.marketValue ?? ''
    );
  }
  if (!next.distressSaleValueEditOn) {
    next.distressSaleValue = formatSMFGCoverRs(
      next.forcedSaleValue ?? next.distressValue ?? ''
    );
  }
  if (next.preparedByPhoneNA) {
    next.preparedByPhone = 'NA';
  }
};

/** SMFG Edit Switch: OFF (White) by default -> ON (Green) when unlocked for manual override */
function SMFGEditSwitch({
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

/** Shared inline checkbox rendered beside SMFG labels (NA & Helper Checkboxes) */
function SMFGInlineCheckbox({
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

/** Shared NA checkbox rendered beside applicable SMFG labels */
function SMFGNaCheckbox({
  checked,
  onChange,
  disabled = false,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <SMFGInlineCheckbox
      label="NA"
      checked={checked}
      onChange={onChange}
      disabled={disabled}
    />
  );
}

/** Variable-size auto-expanding textarea */
function SMFGAutoTextarea({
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

/** Wraps locked prefilled controls so hovering over EITHER the Lock icon OR the entire input box displays the tooltip */
function SMFGLockInputWrapper({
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

/** Dropdown with 'Custom' as the final option that reveals a Fixed-Size Input Box below */
function SMFGDropdownWithCustom({
  value,
  options,
  onChange,
  disabled = false,
  placeholder = '-- Select --',
  customPlaceholder = 'Enter custom value...',
  isNA = false,
}: {
  value: string;
  options: readonly string[];
  onChange: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
  customPlaceholder?: string;
  isNA?: boolean;
}) {
  const isCustomValue = !isNA && Boolean(value && !options.includes(value));
  const [manualCustom, setManualCustom] = useState<{ active: boolean; snapshotDisabled: boolean }>({
    active: false,
    snapshotDisabled: disabled,
  });
  const manualCustomActive =
    !isNA && manualCustom.active && manualCustom.snapshotDisabled === disabled && !value;
  const isCustomMode = isCustomValue || manualCustomActive;

  const selectValue = isNA
    ? 'NA'
    : isCustomMode
      ? '__CUSTOM__'
      : options.includes(value)
        ? value
        : '';

  return (
    <div className="space-y-2">
      <select
        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
        value={selectValue}
        onChange={e => {
          const picked = e.target.value;
          if (picked === '__CUSTOM__') {
            setManualCustom({ active: true, snapshotDisabled: disabled });
            onChange(isCustomValue ? value : '');
          } else {
            setManualCustom({ active: false, snapshotDisabled: disabled });
            onChange(picked);
          }
        }}
        disabled={disabled || isNA}
      >
        {isNA && <option value="NA">NA</option>}
        <option value="">{placeholder}</option>
        {options.map(opt => (
          <option key={opt} value={opt}>
            {opt}
          </option>
        ))}
        <option value="__CUSTOM__">Custom</option>
      </select>
      {isCustomMode && (
        <input
          type="text"
          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
          value={isCustomValue ? value : ''}
          onChange={e => {
            if (!e.target.value) {
              setManualCustom({ active: true, snapshotDisabled: disabled });
            }
            onChange(e.target.value);
          }}
          disabled={disabled}
          placeholder={customPlaceholder}
        />
      )}
    </div>
  );
}

export const SMFG_FULLERTON_CONFIG: BankConfig = {
  bankId: 'SMFG INDIA-FULLERTON',
  subTemplateId: '',
  displayName: 'SMFG India Credit (Fullerton India)',
  defaultValues: {},
};

export interface SMFGIndiaFullertonProps extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
  onResetWizard?: () => void;
}

export default function SMFGIndiaFullerton({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  onResetWizard,
}: SMFGIndiaFullertonProps) {
  const router = useRouter();
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);
  const [showBucketModal, setShowBucketModal] = useState(false);

  const navSections: NavItem[] = [
    { id: 'sec-valuation-immovable-property', title: 'VALUATION OF IMMOVABLE PROPERTY' },
    { id: 'sec-valuation-report', title: 'VALUATION REPORT' },
    { id: 'sec-sanction', title: 'Sanction Plan & Docs' },
    { id: 'sec-boundaries', title: 'Boundaries & Occupant' },
    { id: 'sec-building', title: 'Building & Unit Details' },
    { id: 'sec-valuation', title: 'Valuation & Calculations' },
    { id: 'sec-documents', title: 'Documents' },
    { id: 'sec-maps', title: 'Maps' },
    { id: 'sec-photographs', title: 'Photographs' },
  ];

  const earliestVisit = useMemo(() => {
    return getEarliestFieldVisit(bucketImages, prefill);
  }, [bucketImages, prefill]);

  const profilePreparedBy = useMemo(
    () => resolveSMFGProfilePreparedBy(prefill as SMFGPrefillData),
    [prefill]
  );
  const profilePhone = useMemo(
    () => resolveSMFGProfilePhone(prefill as SMFGPrefillData),
    [prefill]
  );
  const profileMobile = useMemo(
    () => resolveSMFGProfileMobile(prefill as SMFGPrefillData),
    [prefill]
  );

  // Initial Fields with smart prefill fallback
  const [fields, setFields] = useState<Record<string, any>>(() => {
    const d: Record<string, any> = {
      ...(rawInitialFields || {}),
      refNo: rawInitialFields?.refNo || projectCode || '',
    };
    const p = (prefill || {}) as SMFGPrefillData;

    // Section 1: VALUATION OF IMMOVABLE PROPERTY
    if (!d.propertyOwner) d.propertyOwner = p.contactName ? `${p.contactName}` : '';
    if (d.purposeOfValuation === undefined) d.purposeOfValuation = DEFAULT_SMFG_PURPOSE;

    const initProfPreparedBy = resolveSMFGProfilePreparedBy(p);
    const initProfPhone = resolveSMFGProfilePhone(p);
    const initProfMobile = resolveSMFGProfileMobile(p);

    if (d.preparedByEditOn === undefined) {
      d.preparedByEditOn = Boolean(
        d.preparedBy && String(d.preparedBy).trim() !== initProfPreparedBy
      );
    }
    if (!d.preparedByEditOn) {
      d.preparedBy = initProfPreparedBy;
    }

    if (d.preparedByPhoneNA === undefined) {
      d.preparedByPhoneNA = /^n\/?a$/i.test(String(d.preparedByPhone ?? '').trim());
    }
    if (d.preparedByPhoneEditOn === undefined) {
      d.preparedByPhoneEditOn = Boolean(
        !d.preparedByPhoneNA &&
          d.preparedByPhone &&
          String(d.preparedByPhone).trim() !== initProfPhone
      );
    }
    if (d.preparedByPhoneNA) {
      d.preparedByPhone = 'NA';
    } else if (!d.preparedByPhoneEditOn) {
      d.preparedByPhone = initProfPhone;
    }

    if (d.preparedByMobileEditOn === undefined) {
      d.preparedByMobileEditOn = Boolean(
        d.preparedByMobile && String(d.preparedByMobile).trim() !== initProfMobile
      );
    }
    if (!d.preparedByMobileEditOn) {
      d.preparedByMobile = initProfMobile;
    }

    // Section 2: VALUATION REPORT
    if (!d.dealNo) d.dealNo = '';
    if (d.verticalNA === undefined) {
      d.verticalNA = /^n\/?a$/i.test(String(d.vertical ?? '').trim());
    }
    if (d.verticalNA) {
      d.vertical = 'NA';
    } else if (d.vertical === undefined) {
      d.vertical = '';
    }
    if (d.branchName === undefined) d.branchName = '';
    if (d.typeOfCase === undefined) d.typeOfCase = 'Mass LAP';
    const baseValuerName = extractSMFGValuerNameFromPreparedBy(d.preparedBy);
    if (d.valuerNameEditOn === undefined) {
      d.valuerNameEditOn = Boolean(
        d.valuerName &&
          String(d.valuerName).trim() !== baseValuerName.trim()
      );
    }
    if (!d.valuerNameEditOn) {
      d.valuerName = baseValuerName;
    }
    if (!d.dateOfInitiate) d.dateOfInitiate = formatReportDate(new Date());
    if (!d.dateOfVisit) {
      d.dateOfVisit = earliestVisit
        ? formatReportDate(earliestVisit.date)
        : formatReportDate(new Date());
    }
    if (!d.dateOfReport) d.dateOfReport = formatReportDate(new Date());
    if (!d.contactPerson) {
      d.contactPerson = p.contactName
        ? `${p.contactName}${p.contactPhone ? `, Mob:- ${p.contactPhone}` : ''}`
        : '';
    }

    // Section 2: Applicant & Property Details
    if (!d.applicantName) d.applicantName = p.applicantName || '';
    if (d.propertyType === undefined) d.propertyType = 'Single storied Residential building';
    if (d.currentUsage === undefined) d.currentUsage = 'Residential';
    if (!d.addressAsPerDocument) {
      d.addressAsPerDocument = d.addressAtSite || p.propertyAddress || '';
    }
    if (d.addressAsPerFiringNA === undefined) {
      d.addressAsPerFiringNA = /^n\/?a$/i.test(String(d.addressAsPerFiring ?? '').trim());
    }
    if (d.addressAsPerFiringNA) {
      d.addressAsPerFiring = 'NA';
      d.addressFiringSameAsDoc = false;
      d.addressFiringEditOn = false;
    } else {
      if (d.addressFiringSameAsDoc === undefined) {
        d.addressFiringSameAsDoc = !(
          d.addressAsPerFiring &&
          String(d.addressAsPerFiring).trim() !== String(d.addressAsPerDocument).trim()
        );
      }
      if (d.addressFiringEditOn === undefined) {
        d.addressFiringEditOn = Boolean(
          d.addressFiringSameAsDoc &&
            d.addressAsPerFiring &&
            String(d.addressAsPerFiring).trim() !== String(d.addressAsPerDocument).trim()
        );
      }
    }
    if (d.addressSiteSameAsDoc === undefined) {
      d.addressSiteSameAsDoc = !(
        d.addressAtSite &&
        String(d.addressAtSite).trim() !== String(d.addressAsPerDocument).trim()
      );
    }
    if (d.addressSiteEditOn === undefined) {
      d.addressSiteEditOn = Boolean(
        d.addressSiteSameAsDoc &&
          d.addressAtSite &&
          String(d.addressAtSite).trim() !== String(d.addressAsPerDocument).trim()
      );
    }
    if (!d.previousValuation) d.previousValuation = 'No';
    if (d.previousValuationChoice === undefined) {
      const pv = String(d.previousValuation || '').trim();
      if (/^yes/i.test(pv)) {
        d.previousValuationChoice = 'Yes';
        const whenMatch = pv.match(/When:\s*([^,)]+)/i);
        const whomMatch = pv.match(/For Whom:\s*([^)]+)/i);
        if (whenMatch && d.previousValuationWhen === undefined) {
          d.previousValuationWhen = whenMatch[1].trim();
        }
        if (whomMatch && d.previousValuationForWhom === undefined) {
          d.previousValuationForWhom = whomMatch[1].trim();
        }
      } else {
        d.previousValuationChoice = 'No';
      }
    }

    // 2. Sanction Plan & Documents Details
    if (!d.sanctionPlanDetails) d.sanctionPlanDetails = 'Plan no. NA, Structure: NA, Authority: NA, Area: NA';
    if (!d.documentsVerified) d.documentsVerified = 'Copy of Sale Deed, ROR & Sketch map';
    if (!d.ownershipType) d.ownershipType = 'Freehold';
    if (!d.constructionCompliance) d.constructionCompliance = 'Bye Laws';
    if (!d.permissibleUsage) d.permissibleUsage = 'Master Plan not Publish';
    if (!d.demolitionList) d.demolitionList = 'Not observed';

    // 3. Boundaries & Occupancy Details
    if (!d.boundaryEastDoc) d.boundaryEastDoc = p.boundaryEast || '';
    if (!d.boundaryWestDoc) d.boundaryWestDoc = p.boundaryWest || '';
    if (!d.boundaryNorthDoc) d.boundaryNorthDoc = p.boundaryNorth || '';
    if (!d.boundarySouthDoc) d.boundarySouthDoc = p.boundarySouth || '';

    if (!d.boundaryEastSketch) d.boundaryEastSketch = '';
    if (!d.boundaryWestSketch) d.boundaryWestSketch = '';
    if (!d.boundaryNorthSketch) d.boundaryNorthSketch = '';
    if (!d.boundarySouthSketch) d.boundarySouthSketch = '';

    if (!d.boundaryEastSite) d.boundaryEastSite = p.boundaryEast || '';
    if (!d.boundaryWestSite) d.boundaryWestSite = p.boundaryWest || '';
    if (!d.boundaryNorthSite) d.boundaryNorthSite = p.boundaryNorth || '';
    if (!d.boundarySouthSite) d.boundarySouthSite = p.boundarySouth || '';

    if (!d.boundariesMatching) d.boundariesMatching = 'Yes';

    if (!d.occupancyStatus) d.occupancyStatus = '';
    if (!d.occupiedFrom) d.occupiedFrom = '';
    if (!d.occupantName) d.occupantName = '';
    if (!d.occupantRelation) d.occupantRelation = '';
    if (!d.propertyDemarcation) d.propertyDemarcation = '';
    if (!d.identifiedThrough) d.identifiedThrough = d.contactPerson || 'Customer';

    // 4. Building & Unit Details
    if (!d.structureType) d.structureType = 'RCC';
    if (!d.plotArea) d.plotArea = p.plotArea || '';
    if (!d.noOfFloors) d.noOfFloors = '';
    if (!d.floorValued) d.floorValued = '';
    if (!d.unitsPerFloor) d.unitsPerFloor = '';
    if (!d.liftsCount) d.liftsCount = 'Nil';

    if (!d.unitRooms) d.unitRooms = '';
    if (!d.sbuaPermissible) d.sbuaPermissible = '';
    if (!d.carpetArea) d.carpetArea = '';
    if (!d.viewRemarks) d.viewRemarks = '';

    if (!d.constructionQuality) d.constructionQuality = 'Good';
    if (!d.propertyAge) d.propertyAge = '';
    if (!d.localityType) d.localityType = 'Residential';
    if (!d.localityClass) d.localityClass = 'Middle class';
    if (!d.siteDevStatus) d.siteDevStatus = 'Developing';
    if (!d.proximityAmenities) d.proximityAmenities = '';
    if (!d.landmark) d.landmark = p.nearestLandmark || '';
    if (!d.municipalLimits) d.municipalLimits = '';
    if (!d.municipalityName) d.municipalityName = '';
    if (!d.siteAccessRoad) d.siteAccessRoad = '';
    if (!d.basicAmenitiesAvailable) d.basicAmenitiesAvailable = 'Yes';
    if (!d.marketability) d.marketability = 'Good';
    if (!d.electricityMeterNo) d.electricityMeterNo = '';

    // 21. Floor Wise Area
    if (!d.actualBuaBase) d.actualBuaBase = '';
    if (!d.actualBuaStilt) d.actualBuaStilt = '';
    if (!d.actualBuaGround) d.actualBuaGround = '';
    if (!d.actualBuaFirst) d.actualBuaFirst = '';
    if (!d.actualBuaSecond) d.actualBuaSecond = '';
    if (!d.actualBuaThird) d.actualBuaThird = '';

    if (!d.permissibleBuaBase) d.permissibleBuaBase = '';
    if (!d.permissibleBuaStilt) d.permissibleBuaStilt = '';
    if (!d.permissibleBuaGround) d.permissibleBuaGround = '';
    if (!d.permissibleBuaFirst) d.permissibleBuaFirst = '';
    if (!d.permissibleBuaSecond) d.permissibleBuaSecond = '';
    if (!d.permissibleBuaThird) d.permissibleBuaThird = 'Nil';

    if (!d.extraCoverageBase) d.extraCoverageBase = '';
    if (!d.extraCoverageStilt) d.extraCoverageStilt = '';
    if (!d.extraCoverageGround) d.extraCoverageGround = '';
    if (!d.extraCoverageFirst) d.extraCoverageFirst = '';
    if (!d.extraCoverageSecond) d.extraCoverageSecond = '';
    if (!d.extraCoverageThird) d.extraCoverageThird = '';

    if (!d.totalActualBua) d.totalActualBua = '';
    if (!d.totalPermissibleBua) d.totalPermissibleBua = '';
    if (!d.saleableArea) d.saleableArea = '';
    if (!d.compositeExtraCoverage) d.compositeExtraCoverage = '';

    // 22. Valuation & Rates
    if (!d.landArea) d.landArea = '';
    if (!d.landRate) d.landRate = '';
    if (!d.landValue) d.landValue = '';

    if (!d.constArea) d.constArea = '';
    if (!d.constRate) d.constRate = '';
    if (!d.buildingValue) d.buildingValue = '';

    if (!d.stageOfConstruction) d.stageOfConstruction = '100%';
    if (!d.stagePercent) d.stagePercent = '100%';
    if (!d.recommendedPercent) d.recommendedPercent = '100%';
    if (!d.marketValue) d.marketValue = '';
    if (!d.distressValue) d.distressValue = '';
    if (!d.circleRate) d.circleRate = '';

    // Extra Amenities
    if (!d.amenityCarParking) d.amenityCarParking = '';
    if (!d.amenityPlc) d.amenityPlc = '';
    if (!d.amenityIdc) d.amenityIdc = '';
    if (!d.amenityEdc) d.amenityEdc = '';
    if (!d.amenityPowerBackup) d.amenityPowerBackup = '';
    if (!d.amenityClub) d.amenityClub = '';
    if (!d.amenityOther) d.amenityOther = '';
    if (!d.totalAmenitiesCharges) d.totalAmenitiesCharges = 'Nil';
    if (!d.approxRentals) d.approxRentals = '-';

    // Structural specs
    if (!d.seismicZone) d.seismicZone = 'III';
    if (!d.footingType) d.footingType = 'Independent Footing';
    if (!d.roofType) d.roofType = 'RCC slab';
    if (!d.masonryType) d.masonryType = 'Brick';
    if (!d.soilType) d.soilType = 'Red soil';

    // Page 3: Floorwise Details of Usage of Property
    if (!d.floorwiseUsageRows) {
      d.floorwiseUsageRows = [
        { floor: 'Basement', usage: 'NA', units: '', tenantedYear: '', rentalAssessment: '' },
        { floor: 'Ground', usage: 'Residential', units: '', tenantedYear: 'Self', rentalAssessment: 'NA' },
        { floor: 'First', usage: 'NA', units: '', tenantedYear: 'NA', rentalAssessment: 'NA' },
        { floor: 'Second', usage: 'NA', units: '', tenantedYear: 'NA', rentalAssessment: 'NA' },
        { floor: 'Third', usage: 'NA', units: '', tenantedYear: '', rentalAssessment: '' },
        { floor: '4th/above', usage: 'NA', units: '', tenantedYear: '', rentalAssessment: '' },
      ];
    }

    // Remarks & Declaration
    if (!d.remarks) {
      d.remarks = '';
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
    if (!d.cadastralMapImages) d.cadastralMapImages = [];
    if (!d.bdaMapImages) d.bdaMapImages = [];
    if (!d.propertyImages) d.propertyImages = [];
    if (!d.propertyImageNames) d.propertyImageNames = [];

    // Section 1 cross-section prefill Edit Switch state
    const baseCoverAddr = String(d.addressAsPerDocument ?? d.addressAtSite ?? '');
    if (d.coverAddressEditOn === undefined) {
      d.coverAddressEditOn = Boolean(
        d.coverAddressOfProperty &&
          String(d.coverAddressOfProperty).trim() !== baseCoverAddr.trim()
      );
    }

    const basePresentMkt = formatSMFGCoverRs(d.marketValueAsOnDate ?? d.marketValue ?? '');
    if (d.presentMarketValueEditOn === undefined) {
      d.presentMarketValueEditOn = Boolean(
        d.presentMarketValue &&
          String(d.presentMarketValue).trim() !== basePresentMkt.trim()
      );
    }

    const baseDistressVal = formatSMFGCoverRs(d.forcedSaleValue ?? d.distressValue ?? '');
    if (d.distressSaleValueEditOn === undefined) {
      d.distressSaleValueEditOn = Boolean(
        d.distressSaleValue &&
          String(d.distressSaleValue).trim() !== baseDistressVal.trim()
      );
    }

    syncSMFGDerivedFields(d);
    return d;
  });

  const handleChange = useCallback((key: string, value: unknown) => {
    setFields(prev => {
      const next: Record<string, any> = { ...prev, [key]: value };

      // Section 1: VALUATION OF IMMOVABLE PROPERTY Edit Switch & NA resets
      if (key === 'preparedByEditOn' && !value) {
        next.preparedBy = profilePreparedBy;
      }
      if (key === 'preparedByPhoneNA') {
        if (value) {
          next.preparedByPhone = 'NA';
          next.preparedByPhoneEditOn = false;
        } else {
          next.preparedByPhone = profilePhone;
        }
      }
      if (key === 'preparedByPhoneEditOn' && !value && !next.preparedByPhoneNA) {
        next.preparedByPhone = profilePhone;
      }
      if (key === 'preparedByMobileEditOn' && !value) {
        next.preparedByMobile = profileMobile;
      }

      // Section 2: VALUATION REPORT Edit Switch, Helper & NA resets
      if (key === 'valuerNameEditOn' && !value) {
        next.valuerName = extractSMFGValuerNameFromPreparedBy(next.preparedBy);
      }
      if (key === 'verticalNA') {
        next.vertical = value ? 'NA' : '';
      }
      if (key === 'addressAsPerFiringNA') {
        if (value) {
          next.addressAsPerFiring = 'NA';
          next.addressFiringSameAsDoc = false;
          next.addressFiringEditOn = false;
        } else {
          next.addressAsPerFiring = '';
        }
      }
      if (key === 'addressFiringSameAsDoc') {
        if (value) {
          next.addressAsPerFiringNA = false;
          next.addressFiringEditOn = false;
          next.addressAsPerFiring = String(next.addressAsPerDocument ?? '');
        } else {
          next.addressFiringEditOn = false;
        }
      }
      if (
        key === 'addressFiringEditOn' &&
        !value &&
        next.addressFiringSameAsDoc &&
        !next.addressAsPerFiringNA
      ) {
        next.addressAsPerFiring = String(next.addressAsPerDocument ?? '');
      }
      if (key === 'addressSiteSameAsDoc') {
        if (value) {
          next.addressSiteEditOn = false;
          next.addressAtSite = String(next.addressAsPerDocument ?? '');
        } else {
          next.addressSiteEditOn = false;
        }
      }
      if (key === 'addressSiteEditOn' && !value && next.addressSiteSameAsDoc) {
        next.addressAtSite = String(next.addressAsPerDocument ?? '');
      }
      if (key === 'previousValuationChoice' && value === 'No') {
        next.previousValuationWhen = '';
        next.previousValuationForWhom = '';
      }

      // Live auto-calculation for SMFG Valuation
      if (key === 'landArea' || key === 'landRate' || key === 'constArea' || key === 'constRate' || key === 'distressPct') {
        const lArea = parseFloat(String(next.landArea).replace(/[^0-9.]/g, '')) || 0;
        const lRate = parseFloat(String(next.landRate).replace(/[^0-9.]/g, '')) || 0;
        const cArea = parseFloat(String(next.constArea).replace(/[^0-9.]/g, '')) || 0;
        const cRate = parseFloat(String(next.constRate).replace(/[^0-9.]/g, '')) || 0;
        const dPctNum = parseFloat(String(next.distressPct ?? '80').trim());
        const dPct = !isNaN(dPctNum) ? dPctNum : 80;

        const lVal = Math.round(lArea * lRate);
        const cVal = Math.round(cArea * cRate);
        const mVal = lVal + cVal;
        const dVal = Math.round(mVal * (dPct / 100));

        next.landValue = lVal.toString();
        next.buildingValue = cVal.toString();
        next.marketValue = mVal.toString();
        next.distressValue = dVal.toString();
      }

      syncSMFGDerivedFields(next);
      return next;
    });
  }, [profilePreparedBy, profilePhone, profileMobile]);

  const handleFloorwiseUsageChange = useCallback((index: number, colKey: string, val: string) => {
    setFields(prev => {
      const rows = [...(prev.floorwiseUsageRows || [])];
      rows[index] = { ...rows[index], [colKey]: val };
      return { ...prev, floorwiseUsageRows: rows };
    });
  }, []);

  // Save draft action
  const handleSaveDraft = async () => {
    setSaving(true);
    setAutoSaveStatus('saving');
    try {
      await saveReportDraft(projectId, {
        custom_fields: fields,
        valuation_amount: parseSafeFloat(fields.marketValue || 0) || 0,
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

  // Submit action
  const handleSubmitReport = async () => {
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
    const renderer = new PDFSMFGIndiaFullertonRenderer({ ...fields, projectCode });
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
      a.download = `${sanitizeFilenameCode(`SMFG_India_Valuation_${fields.refNo || projectCode || 'Report'}.pdf`)}.pdf`;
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

  const { docUploading, getDocumentSectionProps } = useDocumentUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { uploading: mapUploading, getMapSectionProps } = useMapUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { photoUploading, getPhotoSectionProps } = usePhotoUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });

  return (
    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start animate-fade-in relative w-full text-slate-900">
      {/* ── Main Form Column ── */}
      <div className="flex-1 min-w-0 space-y-6 w-full">
        {/* Universal Bank Report Header */}
        <BankReportHeader
          bankName="SMFG India Credit (Fullerton India)"
          subclass="Mass LAP"
          formatName="Retail & MSME Mortgages, Loan Against Property (LAP) Valuation Format"
          serviceType={resolveReportService(prefill, fields)}
          subjectType={resolveReportSubject(prefill, fields)}
          prefill={prefill}
          clientType="organisation"
          category="Bank & FIS"
          onResetWizard={onResetWizard}
          earliestVisit={earliestVisit}
          projectCode={projectCode}
          message={message}
        />

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 1: VALUATION OF IMMOVABLE PROPERTY
        ═══════════════════════════════════════════════════════════════ */}
        <Section
          title="VALUATION OF IMMOVABLE PROPERTY"
          number={1}
          id="sec-valuation-immovable-property"
          defaultOpen={true}
        >
          <div className="space-y-4">
            {/* Container: PROPERTY OWNER (Light Red #FFEBEE) */}
            <div
              className="rounded-xl border p-5 space-y-3 text-[#1F2937]"
              style={{ backgroundColor: '#FFEBEE', borderColor: '#FFCDD2' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937] uppercase tracking-wide">
                PROPERTY OWNER
              </h3>
              <Field label={<span className="text-[#1F2937]">PROPERTY OWNER</span>}>
                <input
                  type="text"
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                  value={fields.propertyOwner || ''}
                  onChange={e => handleChange('propertyOwner', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Enter owner name & S/O (e.g. PRASANNA NAYAK S/O PRAHALLAD NAYAK)"
                />
              </Field>
            </div>

            {/* Container: ADDRESS OF THE PROPERTY (Light Blue #E3F2FD) */}
            <div
              className="rounded-xl border p-5 space-y-3 text-[#1F2937]"
              style={{ backgroundColor: '#E3F2FD', borderColor: '#BBDEFB' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937] uppercase tracking-wide">
                ADDRESS OF THE PROPERTY
              </h3>
              {(() => {
                const isLocked = !fields.coverAddressEditOn;
                const tooltip = 'Prefill from section 2, "3. Address as per document"';
                return (
                  <Field
                    label={
                      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">ADDRESS OF THE PROPERTY</span>
                        <SMFGEditSwitch
                          checked={!!fields.coverAddressEditOn}
                          onToggle={next => handleChange('coverAddressEditOn', next)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <SMFGLockInputWrapper
                      locked={isLocked}
                      tooltip={tooltip}
                      isTextarea={true}
                    >
                      <SMFGAutoTextarea
                        value={fields.coverAddressOfProperty || ''}
                        onChange={val => handleChange('coverAddressOfProperty', val)}
                        disabled={isReadOnly}
                        readOnly={isLocked}
                        title={isLocked ? tooltip : undefined}
                        className={isLocked ? 'pr-9' : ''}
                        placeholder="Property address as per document..."
                      />
                    </SMFGLockInputWrapper>
                  </Field>
                );
              })()}
            </div>

            {/* Container: VALUE OF THE PROPERTY (Light Green #E8F5E9) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#E8F5E9', borderColor: '#C8E6C9' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937] uppercase tracking-wide">
                VALUE OF THE PROPERTY
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                {[
                  {
                    label: 'PRESENT MARKET VALUE:',
                    fieldKey: 'presentMarketValue',
                    editKey: 'presentMarketValueEditOn',
                    tooltip:
                      'Prefill from section 3, "Market Value of Property as on date of Valuation (in Rs.) (i+ii)"',
                    placeholder: 'e.g. Rs. 44,04,200/-',
                  },
                  {
                    label: 'DISTRESS SALE VALUE:',
                    fieldKey: 'distressSaleValue',
                    editKey: 'distressSaleValueEditOn',
                    tooltip: 'Prefill from section 3, "Forced Sale Value (80%)"',
                    placeholder: 'e.g. Rs. 35,23,360/-',
                  },
                ].map(cfg => {
                  const isLocked = !fields[cfg.editKey];
                  return (
                    <Field
                      key={cfg.fieldKey}
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">{cfg.label}</span>
                          <SMFGEditSwitch
                            checked={!!fields[cfg.editKey]}
                            onToggle={next => handleChange(cfg.editKey, next)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGLockInputWrapper locked={isLocked} tooltip={cfg.tooltip}>
                        <input
                          type="text"
                          className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                            isLocked ? 'pr-9 cursor-not-allowed' : ''
                          } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                          value={fields[cfg.fieldKey] || ''}
                          onChange={e => handleChange(cfg.fieldKey, e.target.value)}
                          disabled={isReadOnly}
                          readOnly={isLocked}
                          title={isLocked ? cfg.tooltip : undefined}
                          placeholder={cfg.placeholder}
                        />
                      </SMFGLockInputWrapper>
                    </Field>
                  );
                })}
              </div>
            </div>

            {/* Container: PURPOSE OF VALUATION (Light Yellow #FFFDE7) */}
            <div
              className="rounded-xl border p-5 space-y-3 text-[#1F2937]"
              style={{ backgroundColor: '#FFFDE7', borderColor: '#FFF59D' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937] uppercase tracking-wide">
                PURPOSE OF VALUATION
              </h3>
              <Field label={<span className="text-[#1F2937]">PURPOSE OF VALUATION</span>}>
                <SMFGDropdownWithCustom
                  value={fields.purposeOfValuation || ''}
                  options={SMFG_PURPOSE_OPTIONS}
                  onChange={val => handleChange('purposeOfValuation', val)}
                  disabled={isReadOnly}
                  placeholder="Select purpose of valuation"
                  customPlaceholder="Enter custom purpose of valuation"
                />
              </Field>
            </div>

            {/* Container: PREPARED BY (Light Purple #F3E5F5) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#F3E5F5', borderColor: '#E1BEE7' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937] uppercase tracking-wide">
                PREPARED BY
              </h3>

              <Field
                label={
                  <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                    <span className="text-[#1F2937]">
                      PREPARED BY <span className="font-normal normal-case text-gray-600">(Firm Name, Designation, Address)</span>
                    </span>
                    <SMFGEditSwitch
                      checked={!!fields.preparedByEditOn}
                      onToggle={next => handleChange('preparedByEditOn', next)}
                      disabled={isReadOnly}
                    />
                  </div>
                }
              >
                <SMFGAutoTextarea
                  value={fields.preparedBy || ''}
                  onChange={val => handleChange('preparedBy', val)}
                  disabled={isReadOnly}
                  readOnly={!fields.preparedByEditOn}
                  placeholder="Firm Name, Designation & Address..."
                  minRows={3}
                />
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">PHONE-</span>
                      <div className="flex items-center gap-2.5">
                        <SMFGNaCheckbox
                          checked={!!fields.preparedByPhoneNA}
                          onChange={checked => handleChange('preparedByPhoneNA', checked)}
                          disabled={isReadOnly}
                        />
                        <SMFGEditSwitch
                          checked={!!fields.preparedByPhoneEditOn}
                          onToggle={next => handleChange('preparedByPhoneEditOn', next)}
                          disabled={isReadOnly || !!fields.preparedByPhoneNA}
                        />
                      </div>
                    </div>
                  }
                >
                  <input
                    type="tel"
                    inputMode="tel"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.preparedByPhoneNA ? 'NA' : (fields.preparedByPhone || '')}
                    onChange={e => handleChange('preparedByPhone', e.target.value)}
                    disabled={isReadOnly || !!fields.preparedByPhoneNA}
                    readOnly={!fields.preparedByPhoneEditOn}
                    placeholder="Landline Phone No."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">MOBILE-</span>
                      <SMFGEditSwitch
                        checked={!!fields.preparedByMobileEditOn}
                        onToggle={next => handleChange('preparedByMobileEditOn', next)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <input
                    type="tel"
                    inputMode="tel"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.preparedByMobile || ''}
                    onChange={e => handleChange('preparedByMobile', e.target.value)}
                    disabled={isReadOnly}
                    readOnly={!fields.preparedByMobileEditOn}
                    placeholder="Mobile No."
                  />
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 2: VALUATION REPORT
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="VALUATION REPORT" number={2} id="sec-valuation-report">
          <div className="space-y-4">
            {/* Container: Report Header (No Heading - Light Orange #FFF3E0) */}
            <div
              className="rounded-xl border p-5 text-[#1F2937]"
              style={{ backgroundColor: '#FFF3E0', borderColor: '#FFE0B2' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                <Field label={<span className="text-[#1F2937]">Ref</span>}>
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.refNo || ''}
                    onChange={e => handleChange('refNo', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. SMA-2026/07-0001"
                  />
                </Field>

                {(() => {
                  const isValuerLocked = !fields.valuerNameEditOn;
                  const valuerTooltip = 'Prefill from section 1, "PREPARED BY"';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">Valuer Name</span>
                          <SMFGEditSwitch
                            checked={!!fields.valuerNameEditOn}
                            onToggle={next => handleChange('valuerNameEditOn', next)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGLockInputWrapper locked={isValuerLocked} tooltip={valuerTooltip}>
                        <input
                          type="text"
                          className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-medium focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                            isValuerLocked ? 'pr-9 cursor-not-allowed' : ''
                          } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                          value={fields.valuerName || ''}
                          onChange={e => handleChange('valuerName', e.target.value)}
                          disabled={isReadOnly}
                          readOnly={isValuerLocked}
                          title={isValuerLocked ? valuerTooltip : undefined}
                          placeholder="Valuer Name"
                        />
                      </SMFGLockInputWrapper>
                    </Field>
                  );
                })()}

                <Field label={<span className="text-[#1F2937]">Deal No</span>}>
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.dealNo || ''}
                    onChange={e => handleChange('dealNo', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="Enter Deal No"
                  />
                </Field>
              </div>
            </div>

            {/* Table: Case Details (No Heading - Light Teal #E0F2F1) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#E0F2F1', borderColor: '#B2DFDB' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Vertical</span>
                      <SMFGNaCheckbox
                        checked={!!fields.verticalNA}
                        onChange={checked => handleChange('verticalNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.vertical || ''}
                    options={SMFG_VERTICAL_OPTIONS}
                    onChange={val => handleChange('vertical', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.verticalNA}
                    placeholder="-- Select Vertical --"
                    customPlaceholder="Enter custom vertical..."
                  />
                </Field>

                <Field label={<span className="text-[#1F2937]">Branch Name</span>}>
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.branchName || ''}
                    onChange={e => handleChange('branchName', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="Enter Branch Name"
                  />
                </Field>

                <Field label={<span className="text-[#1F2937]">Type of Case</span>}>
                  <SMFGDropdownWithCustom
                    value={fields.typeOfCase || ''}
                    options={SMFG_TYPE_OF_CASE_OPTIONS}
                    onChange={val => handleChange('typeOfCase', val)}
                    disabled={isReadOnly}
                    placeholder="-- Select Type of Case --"
                    customPlaceholder="Enter custom type of case..."
                  />
                </Field>

                <Field label={<span className="text-[#1F2937]">Date of Initiate</span>}>
                  <BaseDateInput
                    value={fields.dateOfInitiate || ''}
                    onChange={val => handleChange('dateOfInitiate', val)}
                    disabled={isReadOnly}
                    className="border-gray-300 !bg-white !text-[#1F2937]"
                  />
                </Field>

                <Field label={<span className="text-[#1F2937]">Date of visit</span>}>
                  <BaseDateInput
                    value={fields.dateOfVisit || ''}
                    onChange={val => handleChange('dateOfVisit', val)}
                    disabled={isReadOnly}
                    className="border-gray-300 !bg-white !text-[#1F2937]"
                  />
                </Field>

                <Field label={<span className="text-[#1F2937]">Date of Report</span>}>
                  <BaseDateInput
                    value={fields.dateOfReport || ''}
                    onChange={val => handleChange('dateOfReport', val)}
                    disabled={isReadOnly}
                    className="border-gray-300 !bg-white !text-[#1F2937]"
                  />
                </Field>

                <div className="md:col-span-3">
                  <Field
                    label={
                      <span className="text-[#1F2937]">
                        Contacted Person at site (ID proof details)
                      </span>
                    }
                  >
                    <SMFGAutoTextarea
                      value={fields.contactPerson || ''}
                      onChange={val => handleChange('contactPerson', val)}
                      disabled={isReadOnly}
                      placeholder="Name, Mobile & ID proof details..."
                    />
                  </Field>
                </div>
              </div>
            </div>

            {/* Table: Applicant & Property Details (No Heading - Light Pink #FCE4EC) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#FCE4EC', borderColor: '#F8BBD0' }}
            >
              <Field label={<span className="text-[#1F2937]">1. Name/s of the applicant/s</span>}>
                <input
                  type="text"
                  className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                  value={fields.applicantName || ''}
                  onChange={e => handleChange('applicantName', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Enter applicant name(s)"
                />
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <Field label={<span className="text-[#1F2937]">2. Type of property</span>}>
                  <SMFGDropdownWithCustom
                    value={fields.propertyType || ''}
                    options={SMFG_PROPERTY_TYPE_OPTIONS}
                    onChange={val => handleChange('propertyType', val)}
                    disabled={isReadOnly}
                    placeholder="-- Select Type of property --"
                    customPlaceholder="Enter custom property type..."
                  />
                </Field>

                <Field label={<span className="text-[#1F2937]">2. Current Usage</span>}>
                  <SMFGDropdownWithCustom
                    value={fields.currentUsage || ''}
                    options={SMFG_CURRENT_USAGE_OPTIONS}
                    onChange={val => handleChange('currentUsage', val)}
                    disabled={isReadOnly}
                    placeholder="-- Select Current Usage --"
                    customPlaceholder="Enter custom current usage..."
                  />
                </Field>
              </div>

              {(() => {
                const isFiringNA = !!fields.addressAsPerFiringNA;
                const isFiringSynced = !isFiringNA && !!fields.addressFiringSameAsDoc;
                const isFiringLocked = isFiringSynced && !fields.addressFiringEditOn;
                const firingTooltip = 'Prefill from section 2, "3. Address as per document"';
                return (
                  <Field
                    label={
                      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">3. Address as per firing</span>
                        <div className="flex flex-wrap items-center gap-3">
                          <SMFGInlineCheckbox
                            label="Same as Address as per document"
                            checked={!!fields.addressFiringSameAsDoc && !isFiringNA}
                            onChange={checked => handleChange('addressFiringSameAsDoc', checked)}
                            disabled={isReadOnly}
                          />
                          {isFiringSynced && (
                            <SMFGEditSwitch
                              checked={!!fields.addressFiringEditOn}
                              onToggle={next => handleChange('addressFiringEditOn', next)}
                              disabled={isReadOnly}
                            />
                          )}
                          <SMFGNaCheckbox
                            checked={isFiringNA}
                            onChange={checked => handleChange('addressAsPerFiringNA', checked)}
                            disabled={isReadOnly}
                          />
                        </div>
                      </div>
                    }
                  >
                    <SMFGLockInputWrapper
                      locked={isFiringLocked}
                      tooltip={firingTooltip}
                      isTextarea={true}
                    >
                      <SMFGAutoTextarea
                        value={isFiringNA ? 'NA' : (fields.addressAsPerFiring || '')}
                        onChange={val => handleChange('addressAsPerFiring', val)}
                        disabled={isReadOnly || isFiringNA}
                        readOnly={isFiringLocked}
                        title={isFiringLocked ? firingTooltip : undefined}
                        className={`${isFiringLocked ? 'pr-9' : ''} ${
                          isFiringNA ? 'text-gray-500' : 'text-justify'
                        }`.trim()}
                        placeholder="Enter address as per firing..."
                      />
                    </SMFGLockInputWrapper>
                  </Field>
                );
              })()}

              {(() => {
                const isSiteSynced = !!fields.addressSiteSameAsDoc;
                const isSiteLocked = isSiteSynced && !fields.addressSiteEditOn;
                const siteTooltip = 'Prefill from section 2, "3. Address as per document"';
                return (
                  <Field
                    label={
                      <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">3. Address at site</span>
                        <div className="flex flex-wrap items-center gap-3">
                          <SMFGInlineCheckbox
                            label="Same as Address as per document"
                            checked={isSiteSynced}
                            onChange={checked => handleChange('addressSiteSameAsDoc', checked)}
                            disabled={isReadOnly}
                          />
                          {isSiteSynced && (
                            <SMFGEditSwitch
                              checked={!!fields.addressSiteEditOn}
                              onToggle={next => handleChange('addressSiteEditOn', next)}
                              disabled={isReadOnly}
                            />
                          )}
                        </div>
                      </div>
                    }
                  >
                    <SMFGLockInputWrapper
                      locked={isSiteLocked}
                      tooltip={siteTooltip}
                      isTextarea={true}
                    >
                      <SMFGAutoTextarea
                        value={fields.addressAtSite || ''}
                        onChange={val => handleChange('addressAtSite', val)}
                        disabled={isReadOnly}
                        readOnly={isSiteLocked}
                        title={isSiteLocked ? siteTooltip : undefined}
                        className={`${isSiteLocked ? 'pr-9' : ''} text-justify`.trim()}
                        placeholder="Enter address at site..."
                      />
                    </SMFGLockInputWrapper>
                  </Field>
                );
              })()}

              <Field label={<span className="text-[#1F2937]">3. Address as per document</span>}>
                <SMFGAutoTextarea
                  value={fields.addressAsPerDocument || ''}
                  onChange={val => handleChange('addressAsPerDocument', val)}
                  disabled={isReadOnly}
                  className="text-justify"
                  placeholder="Enter master address as per document..."
                />
              </Field>

              <Field
                label={
                  <span className="text-[#1F2937]">
                    4. Has the valuator done valuation of this property before this? If yes, when, for whom?
                  </span>
                }
              >
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-6 pt-1">
                    {(['No', 'Yes'] as const).map(choice => (
                      <label
                        key={choice}
                        className="flex items-center gap-2 cursor-pointer select-none"
                      >
                        <input
                          type="radio"
                          name="smfgPreviousValuationChoice"
                          value={choice}
                          checked={(fields.previousValuationChoice || 'No') === choice}
                          onChange={() => handleChange('previousValuationChoice', choice)}
                          disabled={isReadOnly}
                          className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
                        />
                        <span className="text-sm font-medium text-[#1F2937]">{choice}</span>
                      </label>
                    ))}
                  </div>

                  {fields.previousValuationChoice === 'Yes' && (
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
                      <Field label={<span className="text-[#1F2937]">When</span>}>
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                          value={fields.previousValuationWhen || ''}
                          onChange={e => handleChange('previousValuationWhen', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="e.g. DD/MM/YYYY or Year"
                        />
                      </Field>
                      <Field label={<span className="text-[#1F2937]">For Whom</span>}>
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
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
            SECTION 3: SANCTION PLAN & DOCUMENTS DETAILS
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="Sanction Plan & Documents Details" number={3} id="sec-sanction">
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="5. Sanctioned plans verified with approval no">
              <input
                type="text"
                className={inputCls}
                value={fields.sanctionPlanDetails || ''}
                onChange={e => handleChange('sanctionPlanDetails', e.target.value)}
                disabled={isReadOnly}
                placeholder="Plan no. NA, Structure: NA, Authority: NA, Area: NA"
              />
            </Field>

            <Field label="6. Property Documents verified" span={2}>
              <DocumentsProvidedCheckboxGroup
                value={fields.documentsVerified}
                onChange={(val) => handleChange('documentsVerified', val)}
                isReadOnly={isReadOnly}
              />
            </Field>

            <Field label="7. Ownership type">
              <input
                type="text"
                className={inputCls}
                value={fields.ownershipType || ''}
                onChange={e => handleChange('ownershipType', e.target.value)}
                disabled={isReadOnly}
                placeholder="Freehold / Leasehold"
              />
            </Field>

            <Field label="8. Construction as per approved Building plan/Bye Laws">
              <input
                type="text"
                className={inputCls}
                value={fields.constructionCompliance || ''}
                onChange={e => handleChange('constructionCompliance', e.target.value)}
                disabled={isReadOnly}
                placeholder="Bye Laws / Approved Plan"
              />
            </Field>

            <Field label="9. Permissible usage allows as per master plan">
              <input
                type="text"
                className={inputCls}
                value={fields.permissibleUsage || ''}
                onChange={e => handleChange('permissibleUsage', e.target.value)}
                disabled={isReadOnly}
                placeholder="Master Plan not Publish"
              />
            </Field>

            <Field label="10. Is the property in demolition list">
              <input
                type="text"
                className={inputCls}
                value={fields.demolitionList || ''}
                onChange={e => handleChange('demolitionList', e.target.value)}
                disabled={isReadOnly}
                placeholder="Not observed"
              />
            </Field>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 4: BOUNDARIES & OCCUPANCY DETAILS
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="Boundaries & Occupancy Details" number={4} id="sec-boundaries">
          <div className="space-y-6">
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                11. Boundaries as Per Documents & Site
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-slate-800">
                  <thead className="bg-slate-200 text-slate-700 font-bold">
                    <tr>
                      <th className="p-2 text-left">Schedule</th>
                      <th className="p-2 text-left">EAST</th>
                      <th className="p-2 text-left">WEST</th>
                      <th className="p-2 text-left">NORTH</th>
                      <th className="p-2 text-left">SOUTH</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="p-2 font-bold">As per Documents</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryEastDoc || ''} onChange={e => handleChange('boundaryEastDoc', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryWestDoc || ''} onChange={e => handleChange('boundaryWestDoc', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryNorthDoc || ''} onChange={e => handleChange('boundaryNorthDoc', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundarySouthDoc || ''} onChange={e => handleChange('boundarySouthDoc', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold">As per Sketch map</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryEastSketch || ''} onChange={e => handleChange('boundaryEastSketch', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryWestSketch || ''} onChange={e => handleChange('boundaryWestSketch', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryNorthSketch || ''} onChange={e => handleChange('boundaryNorthSketch', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundarySouthSketch || ''} onChange={e => handleChange('boundarySouthSketch', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                    <tr>
                      <td className="p-2 font-bold">At site</td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryEastSite || ''} onChange={e => handleChange('boundaryEastSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryWestSite || ''} onChange={e => handleChange('boundaryWestSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundaryNorthSite || ''} onChange={e => handleChange('boundaryNorthSite', e.target.value)} disabled={isReadOnly} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={fields.boundarySouthSite || ''} onChange={e => handleChange('boundarySouthSite', e.target.value)} disabled={isReadOnly} /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="mt-3">
                <Field label="Boundaries Matching:">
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

            {/* Occupant Details */}
            <div className="grid md:grid-cols-3 gap-4">
              <Field label="12. Occupancy Status:">
                <select
                  className={selectCls}
                  value={fields.occupancyStatus || 'Occupied'}
                  onChange={e => handleChange('occupancyStatus', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Occupied">Occupied</option>
                  <option value="Self occupied">Self occupied</option>
                  <option value="Vacant">Vacant</option>
                  <option value="Tenant">Tenant</option>
                </select>
              </Field>

              <Field label="Occupied From:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.occupiedFrom || ''}
                  onChange={e => handleChange('occupiedFrom', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Since 2020 / NA"
                />
              </Field>

              <Field label="Name of Occupant:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.occupantName || ''}
                  onChange={e => handleChange('occupantName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Relation with applicant:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.occupantRelation || ''}
                  onChange={e => handleChange('occupantRelation', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="13. Property Demarcation:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.propertyDemarcation || ''}
                  onChange={e => handleChange('propertyDemarcation', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Yes / No"
                />
              </Field>

              <div className="md:col-span-2">
                <Field label="Property Identified through:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.identifiedThrough || ''}
                    onChange={e => handleChange('identifiedThrough', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 5: BUILDING & UNIT SPECIFICATIONS
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="Building & Unit Specifications" number={5} id="sec-building">
          <div className="space-y-6">
            <div className="grid md:grid-cols-3 gap-4">
              <Field label="Type of Structure:">
                <SelectWithCustom
                  multiple
                  className={inputCls}
                  value={fields.structureType || ''}
                  onChange={val => handleChange('structureType', val)}
                  options={STANDARD_STRUCTURE_OPTIONS}
                  includeNA
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Plot Area (Sq.ft.):">
                <input
                  type="text"
                  className={`${inputCls} font-bold`}
                  value={fields.plotArea || ''}
                  onChange={e => handleChange('plotArea', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="No. of Floors:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.noOfFloors || ''}
                  onChange={e => handleChange('noOfFloors', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="GF"
                />
              </Field>

              <Field label="Floor Valued:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.floorValued || ''}
                  onChange={e => handleChange('floorValued', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="No of unit per floor:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.unitsPerFloor || ''}
                  onChange={e => handleChange('unitsPerFloor', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="No. of Lifts:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.liftsCount || ''}
                  onChange={e => handleChange('liftsCount', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <div className="md:col-span-2">
                <Field label="14. No. of rooms (Unit details):">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.unitRooms || ''}
                    onChange={e => handleChange('unitRooms', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="GF:- 3-Room, 1-Toilets, 1-Hall, 1-Kitchen"
                  />
                </Field>
              </div>

              <Field label="Carpet area (Actual):">
                <UnitInput
                  suffix="Sq.ft."
                  value={fields.carpetArea}
                  onChange={v => handleChange('carpetArea', v)}
                  naToggle
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="15. Quality of construction:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.constructionQuality || ''}
                  onChange={e => handleChange('constructionQuality', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Good / Average"
                />
              </Field>

              <Field label="16. Age of property:">
                <UnitInput
                  suffix="Years"
                  naToggle
                  value={fields.propertyAge}
                  onChange={v => handleChange('propertyAge', v)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Class of Locality:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.localityClass || ''}
                  onChange={e => handleChange('localityClass', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Middle class"
                />
              </Field>

              <Field label="Site Development:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.siteDevStatus || ''}
                  onChange={e => handleChange('siteDevStatus', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Developing"
                />
              </Field>

              <Field label="Proximity to civic amenities:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.proximityAmenities || ''}
                  onChange={e => handleChange('proximityAmenities', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="17. Close Vicinity / Landmark:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.landmark || ''}
                  onChange={e => handleChange('landmark', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="18. Municipal Limits:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.municipalLimits || ''}
                  onChange={e => handleChange('municipalLimits', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Name of Municipality / GP:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.municipalityName || ''}
                  onChange={e => handleChange('municipalityName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="19. Site Access Road:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.siteAccessRoad || ''}
                  onChange={e => handleChange('siteAccessRoad', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="20. Marketability:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.marketability || ''}
                  onChange={e => handleChange('marketability', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Latitude:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.latitude || ''}
                  onChange={e => handleChange('latitude', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>

              <Field label="Longitude:">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.longitude || ''}
                  onChange={e => handleChange('longitude', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 6: VALUATION & CALCULATIONS
        ═══════════════════════════════════════════════════════════════ */}
        <Section title="Valuation & Calculations" number={6} id="sec-valuation">
          <div className="space-y-6">
            {/* 21. Floor Wise Area (In Sqft.) Table */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                21. Floor Wise Area (In Sq.ft.)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse border border-slate-300">
                  <thead className="bg-slate-100 font-bold text-slate-700">
                    <tr>
                      <th className="border border-slate-300 p-2">Area&apos;s</th>
                      <th className="border border-slate-300 p-2">Base.</th>
                      <th className="border border-slate-300 p-2">Stilt</th>
                      <th className="border border-slate-300 p-2">Ground</th>
                      <th className="border border-slate-300 p-2">First</th>
                      <th className="border border-slate-300 p-2">Second</th>
                      <th className="border border-slate-300 p-2">Third/above</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <td className="border border-slate-300 p-2 font-semibold">Actual BUA</td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.actualBuaBase || ''}
                          onChange={e => handleChange('actualBuaBase', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.actualBuaStilt || ''}
                          onChange={e => handleChange('actualBuaStilt', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs font-bold`}
                          value={fields.actualBuaGround || ''}
                          onChange={e => handleChange('actualBuaGround', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.actualBuaFirst || ''}
                          onChange={e => handleChange('actualBuaFirst', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.actualBuaSecond || ''}
                          onChange={e => handleChange('actualBuaSecond', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.actualBuaThird || ''}
                          onChange={e => handleChange('actualBuaThird', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 p-2 font-semibold">Permissible</td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.permissibleBuaBase || ''}
                          onChange={e => handleChange('permissibleBuaBase', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.permissibleBuaStilt || ''}
                          onChange={e => handleChange('permissibleBuaStilt', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.permissibleBuaGround || ''}
                          onChange={e => handleChange('permissibleBuaGround', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.permissibleBuaFirst || ''}
                          onChange={e => handleChange('permissibleBuaFirst', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.permissibleBuaSecond || ''}
                          onChange={e => handleChange('permissibleBuaSecond', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.permissibleBuaThird ?? ''}
                          onChange={e => handleChange('permissibleBuaThird', e.target.value)}
                          disabled={isReadOnly} placeholder="Nil" />
                      </td>
                    </tr>
                    <tr>
                      <td className="border border-slate-300 p-2 font-semibold">Extra Coverage (%)</td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.extraCoverageBase || ''}
                          onChange={e => handleChange('extraCoverageBase', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.extraCoverageStilt || ''}
                          onChange={e => handleChange('extraCoverageStilt', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.extraCoverageGround || ''}
                          onChange={e => handleChange('extraCoverageGround', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.extraCoverageFirst || ''}
                          onChange={e => handleChange('extraCoverageFirst', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.extraCoverageSecond || ''}
                          onChange={e => handleChange('extraCoverageSecond', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                      <td className="border border-slate-300 p-1">
                        <input
                          type="text"
                          className={`${inputCls} py-1 text-xs`}
                          value={fields.extraCoverageThird || ''}
                          onChange={e => handleChange('extraCoverageThird', e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
              <div className="grid md:grid-cols-4 gap-3 pt-2">
                <Field label="Total Actual (In Sq.ft.):">
                  <input
                    type="text"
                    className={`${inputCls} font-bold`}
                    value={fields.totalActualBua || ''}
                    onChange={e => handleChange('totalActualBua', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Total Permissible (In Sq.ft.):">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.totalPermissibleBua || ''}
                    onChange={e => handleChange('totalPermissibleBua', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Saleable (In Sq.ft.):">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.saleableArea || ''}
                    onChange={e => handleChange('saleableArea', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Composite Extra Coverage:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.compositeExtraCoverage || ''}
                    onChange={e => handleChange('compositeExtraCoverage', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            {/* 22. (A) Description of Constructed Area and Rates */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide mb-3">
                22. (A) Description of Constructed Area and Rates
              </h4>
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="Land Area (Sq.ft.):">
                  <UnitInput
                    suffix="Sq.ft."
                    inputClassName="font-bold"
                    value={fields.landArea}
                    onChange={v => handleChange('landArea', v)}
                    naToggle
                  disabled={isReadOnly}
                  />
                </Field>

                <Field label="Land Rate (Rs./Sq.ft.):">
                  <UnitInput
                    prefix="Rs."
                    suffix="/Sq.ft."
                    inputClassName="font-bold"
                    value={fields.landRate}
                    onChange={v => handleChange('landRate', v)}
                    naToggle
                  disabled={isReadOnly}
                  />
                </Field>

                <Field label="Total Land Value:">
                  <input
                    type="text"
                    className={`${inputCls} font-bold bg-indigo-50 text-indigo-900`}
                    value={fields.landValue ? `₹ ${formatIndianCurrency(fields.landValue)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <Field label="Measured RCC BUA (Sq.ft.):">
                  <UnitInput
                    suffix="Sq.ft."
                    inputClassName="font-bold"
                    value={fields.constArea}
                    onChange={v => handleChange('constArea', v)}
                    naToggle
                  disabled={isReadOnly}
                  />
                </Field>

                <Field label="Construction Rate (Rs./Sq.ft.):">
                  <UnitInput
                    prefix="Rs."
                    suffix="/Sq.ft."
                    inputClassName="font-bold"
                    value={fields.constRate}
                    onChange={v => handleChange('constRate', v)}
                    naToggle
                  disabled={isReadOnly}
                  />
                </Field>

                <Field label="Total Building Value:">
                  <input
                    type="text"
                    className={`${inputCls} font-bold bg-indigo-50 text-indigo-900`}
                    value={fields.buildingValue ? `₹ ${formatIndianCurrency(fields.buildingValue)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>
              </div>
            </div>

            {/* 22. (B) Value of Extra Amenities */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                22. (B) Value of Extra Amenities
              </h4>
              <div className="grid md:grid-cols-4 gap-3">
                <Field label="Car Parking:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityCarParking || ''}
                    onChange={e => handleChange('amenityCarParking', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="PLC:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityPlc || ''}
                    onChange={e => handleChange('amenityPlc', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="IDC:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityIdc || ''}
                    onChange={e => handleChange('amenityIdc', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="EDC:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityEdc || ''}
                    onChange={e => handleChange('amenityEdc', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Power Backup:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityPowerBackup || ''}
                    onChange={e => handleChange('amenityPowerBackup', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Club Membership:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityClub || ''}
                    onChange={e => handleChange('amenityClub', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Other:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.amenityOther || ''}
                    onChange={e => handleChange('amenityOther', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Total Amenities Charges (in Rs.):">
                  <UnitInput
                    prefix="Rs."
                    naToggle
                    value={fields.totalAmenitiesCharges}
                    onChange={v => handleChange('totalAmenitiesCharges', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Approx. Rentals (100% complete):" className="md:col-span-2">
                  <UnitInput
                    prefix="Rs."
                    suffix="/Month"
                    naToggle
                    value={fields.approxRentals}
                    onChange={v => handleChange('approxRentals', v)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            {/* Valuation Summary Box */}
            <div className="bg-indigo-500/10 border border-indigo-500/30 p-5 rounded-2xl space-y-4">
              <h4 className="text-xs font-bold text-indigo-900 uppercase tracking-wider">
                📊 Valuation Summary
              </h4>
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="Market Value of Property as on date:">
                  <input
                    type="text"
                    className={`${inputCls} font-bold text-base bg-white text-emerald-700`}
                    value={fields.marketValue ? `₹ ${formatIndianCurrency(fields.marketValue)}` : ''}
                    readOnly
                    disabled
                  />
                </Field>

                <Field label={`Forced Sale / Distress Value (${String(fields.distressPct ?? '80').trim() || '0'}%):`}>
                  <div className="flex gap-2 items-center">
                    <div className="w-24 shrink-0">
                      <UnitInput
                        className={inputCls}
                        value={fields.distressPct ?? '80'}
                        onChange={(v) => handleChange('distressPct', v)}
                        disabled={isReadOnly}
                        suffix="%"
                      />
                    </div>
                    <input
                      type="text"
                      className={`${inputCls} font-bold text-base bg-white text-rose-700 flex-1`}
                      value={fields.distressValue ? `₹ ${formatIndianCurrency(fields.distressValue)}` : ''}
                      readOnly
                      disabled
                    />
                  </div>
                </Field>

                <Field label="Govt. Circle Rate (in Rs.):">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.circleRate || ''}
                    onChange={e => handleChange('circleRate', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>

                <Field label="Stage of Construction:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.stageOfConstruction ?? ''}
                    onChange={e => handleChange('stageOfConstruction', e.target.value)}
                    disabled={isReadOnly} />
                </Field>
              </div>
            </div>

            {/* Structural & Engineering Specifications */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wide">
                Structural & Engineering Specifications
              </h4>
              <div className="grid md:grid-cols-3 gap-3">
                <Field label="Seismic Zone:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.seismicZone ?? ''}
                    onChange={e => handleChange('seismicZone', e.target.value)}
                    disabled={isReadOnly} placeholder="III" />
                </Field>
                <Field label="Type of Footing:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.footingType ?? ''}
                    onChange={e => handleChange('footingType', e.target.value)}
                    disabled={isReadOnly} placeholder="Independent Footing" />
                </Field>
                <Field label="Type of Roof:">
                  <SelectWithCustom
                    className={inputCls}
                    value={fields.roofType ?? ''}
                    onChange={val => handleChange('roofType', val)}
                    options={STANDARD_ROOF_OPTIONS}
                    includeNA
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Type of Masonry:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.masonryType ?? ''}
                    onChange={e => handleChange('masonryType', e.target.value)}
                    disabled={isReadOnly} placeholder="Brick" />
                </Field>
                <Field label="Type of Soil:">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.soilType ?? ''}
                    onChange={e => handleChange('soilType', e.target.value)}
                    disabled={isReadOnly} placeholder="Red soil" />
                </Field>
              </div>
            </div>

            {/* Page 3: FLOORWISE DETAILS OF USAGE OF PROPERTY */}
            <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                Floorwise Details of Usage of Property (Page 3)
              </h4>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left border-collapse border border-slate-300">
                  <thead className="bg-slate-100 font-bold text-slate-700">
                    <tr>
                      <th className="border border-slate-300 p-2">Floor</th>
                      <th className="border border-slate-300 p-2">Usage</th>
                      <th className="border border-slate-300 p-2">Units</th>
                      <th className="border border-slate-300 p-2">If Tenanted, Yr of Current Tenancy</th>
                      <th className="border border-slate-300 p-2">Rental Assessment</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(fields.floorwiseUsageRows || []).map((row: any, idx: number) => (
                      <tr key={idx} className="hover:bg-slate-100/50">
                        <td className="border border-slate-300 p-2 font-semibold">
                          <input
                            type="text"
                            className={`${inputCls} py-1 text-xs font-bold bg-transparent border-0 focus:ring-1`}
                            value={row.floor || ''}
                            onChange={e => handleFloorwiseUsageChange(idx, 'floor', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="border border-slate-300 p-1">
                          <input
                            type="text"
                            className={`${inputCls} py-1 text-xs`}
                            value={row.usage || ''}
                            onChange={e => handleFloorwiseUsageChange(idx, 'usage', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="border border-slate-300 p-1">
                          <input
                            type="text"
                            className={`${inputCls} py-1 text-xs`}
                            value={row.units || ''}
                            onChange={e => handleFloorwiseUsageChange(idx, 'units', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="border border-slate-300 p-1">
                          <input
                            type="text"
                            className={`${inputCls} py-1 text-xs`}
                            value={row.tenantedYear || ''}
                            onChange={e => handleFloorwiseUsageChange(idx, 'tenantedYear', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="border border-slate-300 p-1">
                          <input
                            type="text"
                            className={`${inputCls} py-1 text-xs`}
                            value={row.rentalAssessment || ''}
                            onChange={e => handleFloorwiseUsageChange(idx, 'rentalAssessment', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* Remarks & Declaration */}
            <Field label="Remarks:">
              <textarea
                rows={4}
                className={textareaCls}
                value={fields.remarks || ''}
                onChange={e => handleChange('remarks', e.target.value)}
                disabled={isReadOnly}
              />
            </Field>

            <div className={renderedBoxedContentCls}>
              <h4 className="font-bold text-slate-800 uppercase tracking-wide">
                Declaration:
              </h4>
              <p className={renderedParagraphCls}>1. The property is physically inspected by our Engineer/Representative.</p>
              <p className={renderedParagraphCls}>2. We have no direct/indirect interest in the property valued.</p>
              <p className={renderedParagraphCls}>3. The information furnished above is true & correct to the best of our knowledge and belief and takes account information and or document submitted or shown to us by the client.</p>
              <p className={renderedParagraphCls}>4. The ownership papers/sale deeds may please be verified at your end to ascertain the right title & area.</p>
              <p className={renderedParagraphCls}>5. The fair market value indicated in the report is an opinion of the value prevailing on the date of the said report and is based on market feedback on values of similar properties.</p>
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
          isReadOnly={isReadOnly}
          {...getDocumentSectionProps(fields)}
        />

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 8: MAPS
        ═══════════════════════════════════════════════════════════════ */}
        <BaseMapsSection
          title="Maps"
          sectionNumber={8}
          sectionId="sec-maps"
          latitude={fields.latitude || ''}
          longitude={fields.longitude || ''}
          technicalAddress={fields.addressAtSite || ''}
          propertyAddress={fields.addressAsPerDocument || fields.addressAtSite || ''}
          hasExternalCoordinatesField={true}
          coordinatesSectionName="Location Coordinates"
          isReadOnly={isReadOnly}
          onLatitudeChange={v => handleChange('latitude', v)}
          onLongitudeChange={v => handleChange('longitude', v)}
          {...getMapSectionProps(fields)}
        />

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 9: PHOTOGRAPHS
        ═══════════════════════════════════════════════════════════════ */}
        <BasePhotographsSection
          title="Photographs"
          sectionNumber={9}
          sectionId="sec-photographs"
          isReadOnly={isReadOnly}
          bucketCount={bucketImages.length}
          onOpenBucketPicker={() => setShowBucketModal(true)}
          {...getPhotoSectionProps(fields)}
        />

        {/* ═══════════════════════════════════════════════════════════════
            REPORT ACTION BAR
        ═══════════════════════════════════════════════════════════════ */}
        <ReportActionBar
          isReadOnly={isReadOnly}
          userRole={userRole}
          autoSaveStatus={autoSaveStatus}
          message={message}
          loading={saving || submitting || previewing || docUploading || !!mapUploading || photoUploading}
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
