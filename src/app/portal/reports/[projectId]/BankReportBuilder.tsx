'use client';

import { useState, useMemo, useRef, useCallback, useEffect, ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { saveReportDraft, submitReportForVerification, getBucketImages, deleteBucketImage } from '@/app/actions/project';
import { SERVICES_LIST } from './constants';
import { supabaseBrowser, STORAGE_BUCKETS } from '@/lib/supabase-client';
import { rupeesInWords, formatIndianCurrency } from '@/lib/numberToWords';
import { PDFBankRenderer, fetchBytes, formatReportDate } from '@/lib/pdf-bank-renderer';
import { sanitizeFilenameCode } from '@/lib/utils';
import AiAssistPanel from '@/components/AiAssistPanel';
import type { Suggestion } from '@/lib/ai/predictor';
import type { BaseReportFields, BankConfig, FloorRow, AnnexureItem, ExtraFieldConfig } from '@/lib/bank-fields';
import { reorderAndLabelAnnexures, normalizeMapImages } from '@/lib/bank-fields';
import {
  getFloorName,
  BaseDocumentsSection,
  BasePhotographsSection,
  BaseMapsSection,
  BaseAnnexureSection,
  AnnexureRefSelector,
  BankReportHeader,
  ActiveConfigBanner,
  BankReportTitleCard,
  BasePhotoBucketModal,
  BaseDateInput,
  getEarliestFieldVisit,
  EarliestFieldVisitBadge,
  getConstructionDetailsForStructure,
  getNdmaStructureTypeForStructure,
  getWorkProgressStructureLabel,
  StructureDerivationBadge,
  DEFAULT_DOCUMENT_LABEL,
  DEFAULT_PHOTO_LABEL,
  SignatureStampControl,
  UnitInput,
  SelectWithCustom,
  STANDARD_STRUCTURE_OPTIONS,
  STANDARD_ROOF_OPTIONS,
} from './banks/BaseBankReportComponents';
import {
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
} from '@/lib/bank-input-constraints';
import { decodeHtmlEntities, decodeHtmlEntitiesDeep } from '@/lib/html-entities';
import * as XLSX from 'xlsx';

const fmtDate = (d?: string | null) => formatReportDate(d, '________');

const cleanAddressForMap = (rawAddr: string): string => {
  if (!rawAddr || !rawAddr.trim()) return '';
  let str = decodeHtmlEntities(rawAddr.trim());
  str = str.replace(/\([^)]*\)/gi, '');
  str = str.replace(/\bAREA-?[^,]+/gi, '');
  str = str.replace(/\bKISSAM:?[^,]+/gi, '');
  str = str.replace(/\b(KHATA|PLOT|SURVEY|STREET|WARD)\s*NO:?[^,]+/gi, '');
  str = str.replace(/^(MR|MRS|DR|MS|M\/S)\.?[^,]+,?\s*/gi, '');
  str = str.replace(/^[A-Z\s.&]+\s*&\s*OTHERS,?\s*/gi, '');
  str = str.replace(/\b(AT\/PO|PS|DIST|THANA|TAHASIL|MOUZA):?\s*/gi, '');
  str = str.replace(/\b\d+([\/\-]\d+)*\b/g, '');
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

const parseNum = (v: any): number => {
  if (typeof v === 'number') return isNaN(v) ? 0 : v;
  if (typeof v === 'string') return parseFloat(v.replace(/,/g, '') || '0') || 0;
  return 0;
};

function computeDepreciation(lifeYears: number, ageYears: number): number {
  if (lifeYears <= 0 || ageYears < 0) return 0;
  return Math.min(Math.round((ageYears / lifeYears) * 100), 90);
}

const DEFAULT_BASE_FIELDS: BaseReportFields = {
  valuationLayout: 'land_building',
  propertyType: 'Residential',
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
  approachRoadWidth: '40-20 Feet Road',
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
  additionalAmenities: 'Not Applicable',
  legalStatus: 'Freehold',

  premisesType: 'Row House',
  occupiedBy: 'Self Occupied',
  isPropertyRented: '',
  rentedOccupants: '',
  propertyTaxation: 'Average',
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

  floors: [{ id: '1', name: 'Ground', area: '', rate: '', yearBuilt: '', lifeYears: '60', ageYears: '', depreciationPct: '' }],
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

  realizablePct: '90',
  distressPct: '80',
  guidelineValue: '',

  demarcation: 'Clear',
  possession: 'With Owner',
  remarks: '',
  representativeName: '',
  representativeFatherName: '',

  propertyImages: [],
  propertyImageNames: [],
  sketchMapImages: [],
  locationMapImage: '',
  locationMapImages: [],
  mouzaMapImage: '',
  mouzaMapImages: [],
  cadastralMapImage: '',
  cadastralMapImages: [],
  latitude: '',
  longitude: '',

  // Annexure
  annexureEnabled: false,
  annexureRef: '',
  annexureRefShowAlso: false,
  legalAnnexureEnabled: false,
  legalAnnexureRef: '',
  legalAnnexureRefShowAlso: false,
  annexures: [],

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
  clientType: 'organisation',
  organisationTemplate: '',
  organisationSubTemplate: '',
  institutionCategory: 'Bank & FIS',
  serviceType: '',
  subjectType: '',
};

// ─── UI Components ─────────────────────────────────────────────────
function Section({ title, number, id, children, defaultOpen = true }: { title: string; number?: number | string; id?: string; children: React.ReactNode; defaultOpen?: boolean }) {
  const [open, setOpen] = useState(defaultOpen);
  const secId = id || (number ? `section-${number}` : undefined);
  return (
    <div id={secId} className="card border border-[#e9ecef] overflow-hidden scroll-mt-24">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="w-full flex items-center justify-between px-6 py-4 bg-linear-to-r from-[#0a1628] to-[#162d4a] text-white hover:from-[#0f1e35] hover:to-[#1e3a5f] transition-all"
      >
        <div className="flex items-center gap-3">
          {number && <span className="w-8 h-8 rounded-lg bg-accent-500 flex items-center justify-center text-sm font-bold">{number}</span>}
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

const inputCls = "w-full px-3 py-2.5 rounded-lg border border-[#dee2e6] bg-white text-[#212529] text-sm focus:outline-none focus:ring-2 focus:ring-[#b8860b]/30 focus:border-accent-500 disabled:bg-[#f1f3f5] disabled:text-[#6c757d] read-only:bg-[#f1f3f5] read-only:text-[#495057] read-only:cursor-not-allowed";
const selectCls = inputCls;

const FloatingNavigator = ({ sections }: { sections: { id: string; title: string; shortName?: string; special?: boolean }[] }) => {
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
      const el = document.getElementById(sec.id);
      if (el) observer.observe(el);
    });

    return () => observer.disconnect();
  }, [sections]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const cleanTitleFor = (sec: { id: string; title: string; shortName?: string }) => {
    const rawTitle = sec.title || '';
    let cleanTitle = rawTitle.trim();
    cleanTitle = cleanTitle.replace(/^(?:section|sec|part|pt|points?)\s+[0-9a-zivxlcdm]+(?:\s*(?:to|-|–)\s*[0-9a-zivxlcdm]+)?[\.\s\-:]*\s*/i, '');
    cleanTitle = cleanTitle.replace(/^\(?[0-9]+(?:\s*(?:[-–—/]|to)\s*[0-9]+)?\)?[.\s\-–—:]*\s*/i, '');
    cleanTitle = cleanTitle.replace(/^[ivxlcdm]+(?:\s*(?:&|and|-|–)\s*[ivxlcdm]+)?[.\)\s\-–—:]+\s*/i, '');
    cleanTitle = cleanTitle.replace(/^[a-z][.\)\s\-–—:]+\s*/i, '');
    cleanTitle = cleanTitle.replace(/\s*\((?:points?|pt|sec|section)?\s*[0-9ivxlcdm\s\-–—to]+\)$/i, '');
    cleanTitle = cleanTitle.replace(/^[0-9]+[.\s\-–—:]*\s*/, '');
    cleanTitle = cleanTitle.replace(/^[\s.\-–—:]+/, '').trim();
    return sec.shortName || cleanTitle || rawTitle;
  };

  return (
    <>
      {/* Mobile / Narrow-Viewport Section Jump Strip */}
      <div className="lg:hidden w-full order-first sticky top-2 z-30 bg-white/95 backdrop-blur-md shadow-sm border border-[#e9ecef] p-2 rounded-xl overflow-hidden">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5">
          <span className="text-[10px] font-black text-emerald-600 uppercase tracking-wider px-2 shrink-0 select-none">
            Sections
          </span>
          {sections.map((sec) => {
            const isActive = activeId === sec.id;
            const mainTitle = cleanTitleFor(sec);
            return (
              <button
                key={`mob-${sec.id}`}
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
          {sections.map((sec) => {
            const isActive = activeId === sec.id;
            const mainTitle = cleanTitleFor(sec);

            return (
              <button
                key={sec.id}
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
};

// ─── Main Component ────────────────────────────────────────────────
export interface BucketImageItem {
  id: string;
  url: string;
  fileName: string;
  size: number;
  createdAt: string;
  employee: { name: string; employeeId: string };
}

export interface BankReportBuilderProps {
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
    fieldEmployees?: { name: string }[];
  };
  config?: BankConfig;
  onResetWizard?: () => void;
}

export default function BankReportBuilder({
  projectId,
  projectCode,
  initialFields,
  status,
  userRole = 'REPORT_EMPLOYEE',
  bucketImages = [],
  prefill,
  config,
  onResetWizard,
}: BankReportBuilderProps) {
  const mappedServiceId = prefill?.propertyType
    ? SERVICES_LIST.find(s => s.title.toLowerCase() === prefill.propertyType?.toLowerCase())?.id
    : undefined;

  const initialServiceType = initialFields?.serviceType;
  const isValidServiceType = initialServiceType && SERVICES_LIST.some(s => s.id === initialServiceType);

  const finalServiceType = isValidServiceType
    ? initialServiceType
    : (mappedServiceId || DEFAULT_BASE_FIELDS.serviceType);

  const finalSubjectType = initialFields?.subjectType || prefill?.purpose || DEFAULT_BASE_FIELDS.subjectType;
  const finalValuationLayout = initialFields?.valuationLayout ||
    (/apartment|flat/i.test(finalSubjectType || '') ? 'apartment' : 'land_building');

  const firstFieldAgentVisit = useMemo(() => {
    return getEarliestFieldVisit(bucketImages, prefill);
  }, [bucketImages, prefill]);

  const defaultBank = config?.bankId || initialFields?.bankName || initialFields?.organisationTemplate || '';
  const defaultSub = config?.subTemplateId || initialFields?.organisationSubTemplate || '';

  const merged: BaseReportFields = {
    ...DEFAULT_BASE_FIELDS,
    ...(config?.defaultValues || {}),
    ...(typeof initialFields === 'object' && initialFields !== null ? initialFields : {}),
    refNo: initialFields?.refNo || projectCode || DEFAULT_BASE_FIELDS.refNo,
    to: initialFields?.to || (defaultBank ? (defaultSub ? `${defaultBank} - ${defaultSub}` : defaultBank) : DEFAULT_BASE_FIELDS.to),
    city: initialFields?.city || DEFAULT_BASE_FIELDS.city,
    pincode: initialFields?.pincode || DEFAULT_BASE_FIELDS.pincode,
    serviceType: finalServiceType,
    subjectType: finalSubjectType,
    ownerName: initialFields?.ownerName || prefill?.contactName || DEFAULT_BASE_FIELDS.ownerName,
    ownerAddress: initialFields?.ownerAddress || prefill?.propertyAddress || DEFAULT_BASE_FIELDS.ownerAddress,
    bankName: initialFields?.bankName || defaultBank,
    organisationTemplate: initialFields?.organisationTemplate || defaultBank,
    organisationSubTemplate: initialFields?.organisationSubTemplate || defaultSub,
    clientType: 'organisation',
    institutionCategory: initialFields?.institutionCategory || 'Bank & FIS',
    dateOfInspection: initialFields?.dateOfInspection ? formatReportDate(initialFields.dateOfInspection) : (firstFieldAgentVisit.dateStr || DEFAULT_BASE_FIELDS.dateOfInspection),
    dateOfValuation: initialFields?.dateOfValuation ? formatReportDate(initialFields.dateOfValuation) : (firstFieldAgentVisit.dateStr || DEFAULT_BASE_FIELDS.dateOfValuation),
    nameOfEngineerVisitingProperty: initialFields?.nameOfEngineerVisitingProperty || (prefill?.fieldEmployees || []).map((e: any) => e.name).filter(Boolean).join(', ') || '',
    propertyImages: Array.isArray(initialFields?.propertyImages) ? initialFields.propertyImages : (typeof initialFields?.propertyImages === 'string' && initialFields.propertyImages ? [initialFields.propertyImages] : DEFAULT_BASE_FIELDS.propertyImages),
    propertyImageNames: Array.isArray(initialFields?.propertyImageNames) ? initialFields.propertyImageNames : DEFAULT_BASE_FIELDS.propertyImageNames,
    sketchMapImages: Array.isArray(initialFields?.sketchMapImages) 
      ? initialFields.sketchMapImages 
      : (typeof initialFields?.sketchMapImage === 'string' && initialFields.sketchMapImage ? [initialFields.sketchMapImage] : DEFAULT_BASE_FIELDS.sketchMapImages),
    civicAmenities: Array.isArray(initialFields?.civicAmenities) ? initialFields.civicAmenities : DEFAULT_BASE_FIELDS.civicAmenities,
    ageOfPropertyActual: typeof initialFields?.ageOfPropertyActual === 'string' ? initialFields.ageOfPropertyActual : DEFAULT_BASE_FIELDS.ageOfPropertyActual,
    valuationLayout: finalValuationLayout,
  };

  if (!Array.isArray(merged.floors) || merged.floors.length === 0) {
    merged.floors = DEFAULT_BASE_FIELDS.floors;
  }

  const [fields, setFields] = useState<BaseReportFields>(() => decodeHtmlEntitiesDeep(merged));
  const [loading, setLoading] = useState(false);
  const [loadingText, setLoadingText] = useState('Loading...');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [uploading, setUploading] = useState<string | boolean>(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  // Bucket Picker State
  const [bucketPickerOpen, setBucketPickerOpen] = useState(false);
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
      }
    } catch (e) {
      console.error('Delete error:', e);
      alert('Failed to delete photo.');
    }
  };

  const openBucketPicker = async () => {
    setBucketPickerOpen(true);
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

  const handleBucketConfirm = (selectedUrls: string[]) => {
    if (selectedUrls.length === 0) {
      setBucketPickerOpen(false);
      return;
    }

    const newUrls = [...(fields.propertyImages || []), ...selectedUrls];
    handleChange('propertyImages', newUrls);

    setBucketPickerOpen(false);
    setMessage({ type: 'success', text: `${selectedUrls.length} photo${selectedUrls.length > 1 ? 's' : ''} added from bucket!` });
    setTimeout(() => setMessage(null), 3000);
  };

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

  const isManagerOrOwner = userRole === 'MANAGER' || userRole === 'OWNER';
  const isReadOnly = status === 'COMPLETED' || (status === 'MANAGER_REVIEW' && userRole === 'REPORT_EMPLOYEE');
  const bypassUnloadRef = useRef(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [showReworkModal, setShowReworkModal] = useState(false);
  const [reworkComment, setReworkComment] = useState('');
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
      // sendBeacon is fire-and-forget and guaranteed to complete even on tab close,
      // unlike async fetch/server actions which are killed by the browser immediately.
      try {
        navigator.sendBeacon('/api/save-draft', JSON.stringify({ projectId, fields }));
      } catch {}
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [projectId, fields, isReadOnly]);


  const reportRef = useRef<HTMLDivElement>(null);
  const router = useRouter();

  const handleReset = async () => {
    if (confirm("Are you sure you want to change report parameters? This will permanently clear all your typed data and reset the report.")) {
      if (onResetWizard) {
        onResetWizard();
      }
    }
  };

  const handleChange = useCallback((field: string, value: any) => {
    setFields(prev => {
      const next = { ...prev, [field]: value };
      if (field === 'structureType') {
        const prevConst = getConstructionDetailsForStructure(prev.structureType);
        if (!prev.exteriors || prev.exteriors === prevConst) {
          next.exteriors = getConstructionDetailsForStructure(value);
        }
        const valLower = String(value || '').toLowerCase();
        if (valLower.includes('load')) {
          if (!prev.foundation || prev.foundation === 'RCC') next.foundation = 'Brick/Stone Masonry';
          if (!prev.roofType || prev.roofType === 'RCC Roofing') next.roofType = 'Load Bearing Slab/Roof';
        } else if (valLower.includes('aluform')) {
          if (!prev.foundation || prev.foundation === 'RCC') next.foundation = 'RCC Raft/Piles';
          if (!prev.roofType || prev.roofType === 'RCC Roofing') next.roofType = 'Aluform Monolithic Slab';
        } else if (valLower.includes('rcc')) {
          if (!prev.foundation || prev.foundation === 'Brick/Stone Masonry') next.foundation = 'RCC';
          if (!prev.roofType || prev.roofType === 'Load Bearing Slab/Roof') next.roofType = 'RCC Roofing';
        }
      }
      return next;
    });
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
    const newAnnexure: AnnexureItem = {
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

    let modeKeyToReset: string | undefined = undefined;
    if (config?.bankId === 'BANK OF BARODA') {
      const removedCategory = fields.annexures.find((a: any) => a.id === id)?.category;
      if (removedCategory && removedCategory !== 'general') {
        const modeKey: Record<string, string> = {
          'grid-valuation': 'bobBuildingValuationMode',
          'grid-amenities': 'bobAmenitiesMode',
          'grid-misc': 'bobMiscMode',
          'grid-services': 'bobServicesMode',
          'grid-abstract': 'bobAbstractMode',
        };
        const key = modeKey[removedCategory];
        if (key) {
          const stillHasFile = remaining.some((a: any) => a.category === removedCategory && a.excelFileUrl);
          if (!stillHasFile) {
            modeKeyToReset = key;
          }
        }
      }
    }

    setFields(prev => ({
      ...prev,
      ...(modeKeyToReset ? { [modeKeyToReset]: 'manual' } : {}),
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
  const updateAnnexureCategory = (id: string, category: string) => {
    // Update the annexure's category
    const updatedAnnexures = fields.annexures.map((a: any) => a.id === id ? { ...a, category } : a);
    handleChange('annexures', updatedAnnexures);

    // BOB auto-toggle: map category keys to container mode keys
    if (config?.bankId === 'BANK OF BARODA') {
      const categoryToModeKey: Record<string, string> = {
        'grid-valuation': 'bobBuildingValuationMode',
        'grid-amenities': 'bobAmenitiesMode',
        'grid-misc': 'bobMiscMode',
        'grid-services': 'bobServicesMode',
        'grid-abstract': 'bobAbstractMode',
      };

      // Get the OLD category of this annexure (before change) to potentially reset its mode
      const oldCategory = fields.annexures.find((a: any) => a.id === id)?.category;
      if (oldCategory && oldCategory !== 'general' && categoryToModeKey[oldCategory]) {
        // Check if any OTHER annexure still has this old category
        const otherHasOldCategory = updatedAnnexures.some((a: any) => a.id !== id && a.category === oldCategory && a.excelFileUrl);
        if (!otherHasOldCategory) {
          handleChange(categoryToModeKey[oldCategory], 'manual');
        }
      }

      // Set new category's container to 'annexure' mode (if it's a grid category)
      if (category !== 'general' && categoryToModeKey[category]) {
        handleChange(categoryToModeKey[category], 'annexure');
      }
    }
  };
  const handleAnnexureUpload = async (annexureId: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) { setUploadError('File exceeds 10MB limit.'); return; }

    setUploading(true);
    setUploadError(null);

    let parsedData: AnnexureItem['parsedData'] | undefined;
    try {
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      const ws = workbook.Sheets[workbook.SheetNames[0]];
      const ref = ws['!ref'];
      if (ref) {
        const range = XLSX.utils.decode_range(ref);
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
    let modeKeyToReset: string | undefined = undefined;
    if (config?.bankId === 'BANK OF BARODA') {
      const removedCategory = fields.annexures.find((a: any) => a.id === annexureId)?.category;
      if (removedCategory && removedCategory !== 'general') {
        const modeKey: Record<string, string> = {
          'grid-valuation': 'bobBuildingValuationMode',
          'grid-amenities': 'bobAmenitiesMode',
          'grid-misc': 'bobMiscMode',
          'grid-services': 'bobServicesMode',
          'grid-abstract': 'bobAbstractMode',
        };
        const key = modeKey[removedCategory];
        if (key) {
          const stillHasFile = fields.annexures.some((a: any) => a.id !== annexureId && a.category === removedCategory && a.excelFileUrl);
          if (!stillHasFile) {
            modeKeyToReset = key;
          }
        }
      }
    }

    setFields(prev => ({
      ...prev,
      ...(modeKeyToReset ? { [modeKeyToReset]: 'manual' } : {}),
      annexures: prev.annexures.map(a =>
        a.id === annexureId ? { ...a, excelFileUrl: '', excelFileName: '', parsedData: undefined } : a
      )
    }));
  };

  // ── AI Assist handlers ──
  const handleAiAcceptSuggestion = useCallback((fieldKey: string, value: string) => {
    handleChange(fieldKey, value);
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

  const isApartmentFlat = fields.valuationLayout === 'apartment';
  const totalPropertyValue = isApartmentFlat ? totalBuildingValue : landValue + totalBuildingValue;
  const realizableValue = totalPropertyValue * (parseNum(fields.realizablePct || '90') / 100);
  const distressValue = totalPropertyValue * (parseNum(fields.distressPct || '80') / 100);

  // ── File upload ──
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldName: string) => {
    const fileList = e.target.files;
    if (!fileList || fileList.length === 0) return;
    setUploading(fieldName);
    setUploadError(null);

    try {
      const arrayFields = ['propertyImages', 'sketchMapImages', 'locationMapImages', 'mouzaMapImages', 'cadastralMapImages', 'bdaMapImages'];
      if (arrayFields.includes(fieldName)) {
        const currentList = Array.isArray((fields as any)[fieldName])
          ? [...(fields as any)[fieldName]]
          : normalizeMapImages((fields as any)[fieldName]);
        const newUrls = [...currentList];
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
        handleChange(fieldName as any, newUrls);
        if (fieldName === 'locationMapImages') handleChange('locationMapImage', newUrls[0] || '');
        if (fieldName === 'mouzaMapImages') handleChange('mouzaMapImage', newUrls[0] || '');
        if (fieldName === 'cadastralMapImages') handleChange('cadastralMapImage', newUrls[0] || '');
      } else {
        const file = fileList[0];
        if (file.size > 10 * 1024 * 1024) { setUploadError(`${file.name}: exceeds 10MB.`); return; }
        const ext = file.name.split('.').pop();
        const fileName = `${projectId}-${fieldName}-${Date.now()}.${ext}`;
        const filePath = `temp-photos/${projectId}/${fileName}`;
        const { error } = await supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).upload(filePath, file);
        if (error) { setUploadError(`Failed: ${error.message}`); }
        else {
          const { data } = supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).getPublicUrl(filePath);
          handleChange(fieldName as any, data.publicUrl);
        }
      }
    } catch (err: any) {
      setUploadError(`Upload failed: ${err?.message || String(err)}`);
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

  const removeMapImage = (field: 'locationMapImages' | 'mouzaMapImages' | 'sketchMapImages' | 'cadastralMapImages' | 'bdaMapImages', index?: number) => {
    const currentList = normalizeMapImages((fields as any)[field] || (fields as any)[field.replace(/s$/, '')]);
    const updated = typeof index === 'number' ? currentList.filter((_, i) => i !== index) : [];
    handleChange(field as any, updated);
    if (field === 'locationMapImages') handleChange('locationMapImage', updated[0] || '');
    if (field === 'mouzaMapImages') handleChange('mouzaMapImage', updated[0] || '');
    if (field === 'cadastralMapImages') handleChange('cadastralMapImage', updated[0] || '');
  };

  const reorderMapImage = (field: 'locationMapImages' | 'mouzaMapImages' | 'sketchMapImages' | 'cadastralMapImages' | 'bdaMapImages', newImages: string[]) => {
    handleChange(field as any, newImages);
    if (field === 'locationMapImages') handleChange('locationMapImage', newImages[0] || '');
    if (field === 'mouzaMapImages') handleChange('mouzaMapImage', newImages[0] || '');
    if (field === 'cadastralMapImages') handleChange('cadastralMapImage', newImages[0] || '');
  };

  // ── Documents Handlers ──
  const handleDocumentUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setUploading('documentImages');
    try {
      const urls: string[] = [];
      const names: string[] = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        if (file.size > 10 * 1024 * 1024) continue;
        const ext = file.name.split('.').pop() || 'jpg';
        const fileName = `${projectId}-doc-${Date.now()}-${i}.${ext}`;
        const filePath = `temp-photos/${projectId}/${fileName}`;
        const { error } = await supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).upload(filePath, file);
        if (error) throw error;
        const { data } = supabaseBrowser.storage.from(STORAGE_BUCKETS.VALUATION_DOCUMENTS).getPublicUrl(filePath);
        urls.push(data.publicUrl);
        names.push('');
      }
      handleChange('documentImages' as any, [...(fields.documentImages || []), ...urls]);
      handleChange('documentImageNames' as any, [...(fields.documentImageNames || []), ...names]);
    } catch (err: any) {
      setUploadError(`Document upload failed: ${err?.message || String(err)}`);
      alert(`Upload error: ${err?.message || String(err)}`);
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleDocumentRemove = (idx: number) => {
    const nextUrls = (fields.documentImages || []).filter((_: string, i: number) => i !== idx);
    const nextNames = (fields.documentImageNames || []).filter((_: string, i: number) => i !== idx);
    handleChange('documentImages' as any, nextUrls);
    handleChange('documentImageNames' as any, nextNames);
  };

  const handleDocumentRename = (idx: number, name: string) => {
    const arr = [...(fields.documentImageNames || [])];
    while (arr.length <= idx) arr.push('');
    arr[idx] = name;
    handleChange('documentImageNames' as any, arr);
  };

  const handleDocumentReorder = (newImages: string[], newNames: string[]) => {
    handleChange('documentImages' as any, newImages);
    handleChange('documentImageNames' as any, newNames);
  };

  const removeSketchMap = (index: number) => {
    removeMapImage('sketchMapImages', index);
  };

  // ── Save / Submit / Finalize ──
  const handleSaveDraft = async () => {
    setLoading(true); setMessage(null);
    const result = await saveReportDraft(projectId, fields);
    setMessage(result.error ? { type: 'error', text: result.error } : { type: 'success', text: 'Draft saved successfully!' });
    setLoading(false);
  };

  // BOB-specific: validate that all required annexure grid files are uploaded & tagged
  const getMissingAnnexures = (): string[] => {
    if (config?.bankId !== 'BANK OF BARODA') return [];
    const toggles = [
      { stateKey: 'bobBuildingValuationMode', categoryKey: 'grid-valuation', label: 'Details of Valuation' },
      { stateKey: 'bobAmenitiesMode', categoryKey: 'grid-amenities', label: 'Part D (Amenities)' },
      { stateKey: 'bobMiscMode', categoryKey: 'grid-misc', label: 'Part E (Miscellaneous)' },
      { stateKey: 'bobServicesMode', categoryKey: 'grid-services', label: 'Part F (Services)' },
      { stateKey: 'bobAbstractMode', categoryKey: 'grid-abstract', label: 'Total Abstract' },
    ];
    const missing: string[] = [];
    for (const t of toggles) {
      if (fields[t.stateKey] === 'annexure') {
        const hasFile = (fields.annexures || []).some((a: any) => a.category === t.categoryKey && a.excelFileUrl);
        if (!hasFile) missing.push(t.label);
      }
    }
    return missing;
  };

  const handleSubmit = async () => {
    // Validate annexure uploads before submit
    const missingAnnexuresSubmit = getMissingAnnexures();
    if (missingAnnexuresSubmit.length > 0) {
      setMessage({ type: 'error', text: `Missing Annexure: Please upload the required data grid for ${missingAnnexuresSubmit.join(', ')} in Section 13.` });
      return;
    }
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
      const propertyImgs = Array.isArray(fields.propertyImages) ? fields.propertyImages.filter(img => typeof img === 'string' && img.length > 0) : [];

      const normLocationImages = normalizeMapImages(fields.locationMapImages || fields.locationMapImage);
      const normMouzaImages = fields.mouzaMapImages || normalizeMapImages(fields.mouzaMapImage);
      const normCadastralImages = fields.cadastralMapImages || normalizeMapImages(fields.cadastralMapImage);
      const normBdaImages = normalizeMapImages(fields.bdaMapImages);

      const imageResults = await Promise.all([
        ...propertyImgs.map(url => fetchBytes(url)),
        ...normLocationImages.map(url => fetchBytes(url)),
        ...normMouzaImages.map(url => fetchBytes(url)),
        ...(fields.sketchMapImages && fields.sketchMapImages.length > 0 ? fields.sketchMapImages.map(u => fetchBytes(u)) : []),
        ...normCadastralImages.map(url => fetchBytes(url)),
        ...normBdaImages.map(url => fetchBytes(url)),
      ]);

      const propImageBytes: Uint8Array[] = imageResults.slice(0, propertyImgs.length).filter(Boolean) as Uint8Array[];
      let imgIdx = propertyImgs.length;
      const locationBytesList = normLocationImages.length > 0 ? imageResults.slice(imgIdx, imgIdx + normLocationImages.length).filter(Boolean) as Uint8Array[] : null;
      if (normLocationImages.length) imgIdx += normLocationImages.length;

      const mouzaBytesList = normMouzaImages.length > 0 ? imageResults.slice(imgIdx, imgIdx + normMouzaImages.length).filter(Boolean) as Uint8Array[] : null;
      if (normMouzaImages.length) imgIdx += normMouzaImages.length;

      const sketchBytesList = fields.sketchMapImages?.length ? imageResults.slice(imgIdx, imgIdx + fields.sketchMapImages.length) : null;
      if (fields.sketchMapImages?.length) imgIdx += fields.sketchMapImages.length;

      const cadastralBytesList = normCadastralImages.length > 0 ? imageResults.slice(imgIdx, imgIdx + normCadastralImages.length).filter(Boolean) as Uint8Array[] : null;
      if (normCadastralImages.length) imgIdx += normCadastralImages.length;

      const bdaBytesList = normBdaImages.length > 0 ? imageResults.slice(imgIdx, imgIdx + normBdaImages.length).filter(Boolean) as Uint8Array[] : null;
      if (normBdaImages.length) imgIdx += normBdaImages.length;

      // Date formatter: YYYY-MM-DD → DD/MM/YYYY
      const fmtDate = (d: string) => {
        if (!d || !d.trim()) return '________';
        const t = d.trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(t)) { const [y,m,dd] = t.split('-'); return `${dd}/${m}/${y}`; }
        return t;
      };

      // If bank has a fully custom PDF generator, delegate to it
      // generateCustomPDF returns Uint8Array, but callers expect Blob for URL.createObjectURL()
      if (config?.generateCustomPDF) {
        const pdfBytes = await config.generateCustomPDF(fields, null, imageResults, fmtDate);
        return new Blob([pdfBytes as any], { type: 'application/pdf' });
      }

      // Instantiate renderer: use config custom renderer or default base renderer (automatically defaults letterhead)
      const r = config?.getPDFRenderer ? config.getPDFRenderer(fields, projectCode) : new PDFBankRenderer();
      await r.init();
      await r.embedSignatureStampImages(fields);

      let titleText = 'VALUATION REPORT';

      if (!isFieldHidden('to')) {
        r.drawTextBlock('To', { bold: true });
        r.drawTextBlock(fields.to || '________', { bold: true });
      }
      if (!isFieldHidden('dateOfValuation')) {
        r.drawRichTextBlock([{ text: 'Date of valuation report: ' }, { text: fmtDate(fields.dateOfValuation), bold: true }]);
      }
      if (!isFieldHidden('refNo')) {
        r.drawRichTextBlock([{ text: 'Ref: ' }, { text: fields.refNo || '________', bold: true }]);
      }
      r.advanceCursor(6);
      if (typeof (r as any).drawContent === 'function') {
        await (r as any).drawContent();
      } else {
      r.drawCenteredTitle(titleText);
      r.advanceCursor(8);

      const drawExtraPDFFields = (secId: string) => {
        if (config?.extraFields?.[secId]) {
          for (const ef of config.extraFields[secId]) {
            if (ef.dependsOn && fields[ef.dependsOn.field] !== ef.dependsOn.value) continue;
            let val = fields[ef.key];
    if (val === undefined || val === null || val === '') {
      val = ef.dynamicDefaultField ? (fields[ef.dynamicDefaultField as keyof typeof fields] as string || '') : (ef.default || '');
    }
            if (val !== '' && val !== null && val !== undefined) {
              r.drawSimpleRow(ef.label, String(val));
            }
          }
        }
      };

      // ── Extra Bank-Specific Sections (Start) ──
      if (config?.extraSectionsStart) {
        for (const sec of config.extraSectionsStart) {
          if (sec.id === 'section-cover') continue;
          r.drawSectionHeader(sec.title.toUpperCase());
          drawExtraPDFFields(sec.id);
          r.advanceCursor(8);
        }
      }

      // ── Optional Split Section 1a ──
      if (config?.navSections?.some(s => s.id === 'section-1a') && !isSectionHidden('section-1a')) {
        r.drawSectionHeader(getSectionTitle('section-1a', 'BASIC DETAILS').toUpperCase());
        drawExtraPDFFields('section-1a');
        r.advanceCursor(8);
      }

      // ── General Details ──
      if (!isSectionHidden('section-1')) {
        r.drawSectionHeader(getSectionTitle('section-1', 'GENERAL DETAILS').toUpperCase());
        r.drawOptionRow('Type of property', ['Residential', 'Commercial', 'Residential cum Commercial', 'Industrial', 'Vacant Plot'], fields.propertyType);
        r.drawSimpleRow(config?.fieldLabels?.ownerName || 'Name of the Customer(s)', `"${fields.ownerName || 'N/A'}"`);
        
        if (fields.annexureEnabled && fields.annexures.length > 0 && !fields.annexureRefShowAlso) {
          const linkedAnn = fields.annexureRef
            ? fields.annexures.find(a => a.id === fields.annexureRef)
            : (fields.annexures.find(a => a.parsedData) || fields.annexures[0]);
          const annexureTitle = linkedAnn ? (linkedAnn.title || `Annexure ${linkedAnn.label}`) : 'Annexure';
          r.drawSimpleRow(config?.fieldLabels?.ownerAddress || 'Property Address', `Refer to annexure ${annexureTitle}`);
        } else {
          r.drawSimpleRow(config?.fieldLabels?.ownerAddress || 'Property Address', getFullAddress());
          r.drawSimpleRow('Landmark', fields.landmark || '');
        }
        const loanAppLabel = fields.loanApplicationType ? `${fields.loanApplicationType} Application number` : (config?.fieldLabels?.loanApplicationNo || 'Application number');
        r.drawSimpleRow(loanAppLabel, fields.loanApplicationNo);
        r.drawSimpleRow(config?.fieldLabels?.documentHolderName || 'Name of Document holder', fields.documentHolderName || fields.ownerName);

        if (fields.legalAnnexureEnabled && fields.annexures.length > 0 && !fields.legalAnnexureRefShowAlso) {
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
        
        const fullBankText = fields.organisationSubTemplate ? `${fields.bankName || fields.organisationTemplate} (${fields.organisationSubTemplate})` : (fields.bankName || fields.organisationTemplate);
        r.drawSimpleRow('Name of Bank / Institution', fullBankText || 'N/A');
        r.drawSimpleRow('Branch Name', fields.branchName || 'N/A');
        drawExtraPDFFields('section-1');
        r.advanceCursor(8);
      }

      // ── Surrounding Locality Details ──
      if (!isSectionHidden('section-2')) {
        r.drawSectionHeader(getSectionTitle('section-2', 'SURROUNDING LOCALITY DETAILS').toUpperCase());
        r.drawSimpleRow('Ward No / Municipal Land No', fields.wardNo);
        r.drawOptionRow('Vicinity', ['Slum', 'Residential', 'Commercial', 'Mixed', 'Industrial'], fields.vicinity);
        r.drawOptionRow('Locality Type', ['Elite/Posh/High Class', 'Upper Middle Class', 'Middle Class', 'Lower Middle Class'], fields.classOfLocality);
        r.drawOptionRow('Approach Road Width', ['>=60 Feet Road', '60-40 Feet Road', '40-20 Feet Road', '<20 Feet Road'], fields.approachRoadWidth);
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
        r.drawProximityRow('Landmark Details',
          ['Nearest Railway Station', 'Nearest Bus Stop', 'Nearest Hospital', 'Nearest Landmark'],
          [
            formatLandmarkItem(1, fields.landmarkRailway),
            formatLandmarkItem(2, fields.landmarkBusStop),
            formatLandmarkItem(3, fields.landmarkHospital),
            formatLandmarkItem(4, fields.landmarkNearest || fields.landmark),
          ]
        );
        drawExtraPDFFields('section-2');
        r.advanceCursor(8);
      }

      // ── Property Details ──
      if (!isSectionHidden('section-3')) {
        r.drawSectionHeader(getSectionTitle('section-3', 'PROPERTY DETAILS').toUpperCase());
        r.drawSimpleRow('Type of Usage of Entire Property', fields.usageType);
        r.drawSimpleRow('Additional Amenities', fields.additionalAmenities || 'N/A');
        r.drawOptionRow('Legal Status of Property', ['Freehold', 'Lease hold >30 yrs.', 'Lease hold 15-30 yrs.', 'Lease hold <15 yrs.'], fields.legalStatus);
        drawExtraPDFFields('section-3');
        r.advanceCursor(8);
      }

      // ── Subject Property Details ──
      if (!isSectionHidden('section-4')) {
        r.drawSectionHeader('SUBJECT PROPERTY DETAILS');
        r.drawSimpleRow('Type of Premises', fields.premisesType);
        r.drawSimpleRow('Occupied by / Vacant', fields.occupiedBy);
        r.drawSimpleRow('Is Property Rented', fields.isPropertyRented);
        r.drawSimpleRow('If Rented, List of Occupants', fields.rentedOccupants);
        r.drawOptionRow('Property Taxation / Maintenance', ['Low', 'Average', 'High', 'Very High'], fields.propertyTaxation);
        r.drawSimpleRow('Boundary (As per Sketch Map)', `N: ${fields.boundaryNorth || '-'}  |  E: ${fields.boundaryEast || '-'}  |  S: ${fields.boundarySouth || '-'}  |  W: ${fields.boundaryWest || '-'}`);
        r.drawSimpleRow('Boundary (At Site)', `N: ${fields.buildingBoundaryNorth || '-'}  |  E: ${fields.buildingBoundaryEast || '-'}  |  S: ${fields.buildingBoundarySouth || '-'}  |  W: ${fields.buildingBoundaryWest || '-'}`);
        drawExtraPDFFields('section-4');
        r.advanceCursor(8);
      }

      // ── Structural Details ──
      if (!isSectionHidden('section-5')) {
        r.drawSectionHeader(getSectionTitle('section-5', 'STRUCTURAL DETAILS').toUpperCase());
        r.drawOptionRow('Type of Structure', ['RCC', 'Load Bearing', 'Steel Structure', 'Composite Structure', 'Industrial Shed', 'A/C Sheet', 'G/I Sheet', 'Asbestos Roofing'], fields.structureType);
        r.drawSimpleRow('No. of Floors', fields.numberOfFloors);
        r.drawSimpleRow('No. of Wings', fields.numberOfWings);
        r.drawSimpleRow('No. of Units on Each Floor', fields.unitsPerFloor);
        r.drawSimpleRow('Internal Composition', fields.internalComposition);
        r.drawSimpleRow('No. of Lifts', fields.numberOfLifts);
        r.drawAgeOptionRow('Age of Property', ['1-10 years', '11-25 years', '26-50 years', '>50 years'], fields.ageOfProperty, fields.ageOfPropertyActual);
        r.drawSimpleRow('Estimated Future Life', formatYearsValue(fields.estimatedFutureLife, ''));
        r.drawSimpleRow('Exteriors', fields.exteriors);
        r.drawOptionRow('Quality of Construction', ['Very Good', 'Good', 'Average', 'Poor'], fields.qualityOfConstruction);
        r.drawSimpleRow('Common Areas Remarks', fields.commonAreasRemarks);
        r.drawSimpleRow('Other Observations', fields.otherObservations);
        r.drawSimpleRow('Flooring & Finishing', fields.flooringType);
        r.drawSimpleRow('Roofing & Terracing', fields.roofType);
        r.drawSimpleRow('Quality of Fixtures', fields.qualityOfFixtures);
        drawExtraPDFFields('section-5');
        r.advanceCursor(8);
      }

      // ── Plan Approvals ──
      if (!isSectionHidden('section-6')) {
        r.drawSectionHeader('PLAN APPROVALS');
        r.drawOptionRow('Construction as per Approved Plans', ['Yes', 'No'], fields.constructionApproved);
        r.drawSimpleRow('Details of Approved Plan', fields.approvalDetails);
        r.drawSimpleRow('Construction Permission No. & Date', fields.constructionPermission || 'Not mentioned');
        r.drawSimpleRow('Violations / Risk of Demolition', fields.violationsObserved);
        r.drawSimpleRow('Conforms to Local Byelaws', fields.conformsToByelaws);
        r.drawSimpleRow('Other Documents Verified', fields.documentsVerified);
        drawExtraPDFFields('section-6');
        r.advanceCursor(8);
      }

      // ── Land Valuation ──
      if (!isApartmentFlat && !isSectionHidden('section-7b')) {
        r.drawCenteredTitle('VALUATION - LAND');
        r.advanceCursor(4);
        r.drawSimpleRow('Land Area', `${fields.landArea || '0'} ${fields.landAreaUnit}`);
        r.drawSimpleRow('Current Govt. Approved Rates for Land', fields.govtLandRate || fields.guidelineValue ? formatRatePerUnitValue(fields.govtLandRate || fields.guidelineValue, fields.landAreaUnit, 'N/A') : `Rs.N/A/- Per ${fields.landAreaUnit}`);
        r.drawSimpleRow('Recommended Rate & Basis', `${fields.landRatePerUnit ? formatRatePerUnitValue(fields.landRatePerUnit, fields.landAreaUnit, 'N/A') : `Rs.N/A/- Per ${fields.landAreaUnit}`} ${fields.recommendedRateBasis ? '(' + fields.recommendedRateBasis + ')' : ''}`);
        r.drawSimpleRow('Land Value', `${fields.landArea || '0'} ${fields.landAreaUnit} \u00D7 ${formatRupeesValue(fields.landRatePerUnit || '0', 'Rs.0/-')} = Rs.${formatIndianCurrency(landValue)}/-`);
        r.drawSimpleRow('Actual BUA of Premises', `${formatIndianCurrency(totalPlinthArea)} ${fields.floorAreaUnit || 'Sqft'}`);
        if (fields.buaAsPerApprovals) r.drawSimpleRow('BUA as per Approvals', fields.buaAsPerApprovals);
        drawExtraPDFFields('section-8');
        r.advanceCursor(8);
      }

      // ── Building / Apartment Valuation Table ──
      if (!isSectionHidden('section-7')) {
        r.drawCenteredTitle(isApartmentFlat ? 'VALUATION - APARTMENT/FLAT' : 'VALUATION - BUILDING');
        r.advanceCursor(4);
        const unit = fields.floorAreaUnit || fields.landAreaUnit || 'Sqft';
        r.drawFloorTable(
          ['Floor', `Area (${unit})`, `Rate (Rs./${unit})`, 'Estimated (Rs.)', 'Life (Yr)', 'Age (Yr)', 'Dep%', 'Net Value (Rs.)'],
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
        drawExtraPDFFields('section-7');
        r.advanceCursor(8);
      }

      // ── Extra Custom Bank Sections ──
      if (config?.extraSections) {
        for (const sec of config.extraSections) {
          r.drawSectionHeader(sec.title.toUpperCase());
          drawExtraPDFFields(sec.id);
          r.advanceCursor(8);
        }
      }

      // ── Abstract of Valuation ──
      if (!isSectionHidden('section-7c')) {
        r.drawSectionHeader(getSectionTitle('section-9', 'ABSTRACT OF VALUATION').toUpperCase());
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
        if (fields.guidelineValue) r.drawSimpleRow('Govt./Guideline Value', `Rs.${formatIndianCurrency(fields.guidelineValue)}/-`);
        drawExtraPDFFields('section-9');
        r.advanceCursor(8);
      }

      // ── Remarks ──
      if (!isSectionHidden('section-8')) {
        r.drawSectionHeader('REMARKS, DEMARCATION & POSSESSION');
        r.drawSimpleRow('Demarcation', fields.demarcation);
        r.drawSimpleRow('Possession', fields.possession);
        r.drawSimpleRow('Remarks / Observations', fields.remarks);
        drawExtraPDFFields('section-10');
        r.advanceCursor(8);
      }

      // ── Declaration & Valuation Certificate ──
      if (!config?.hideDefaultDeclarationAndCertificate) {
        // ── Declaration ──
        r.drawTextBlock('Declaration:', { bold: true, fontSize: 14 });
        r.advanceCursor(2);
        r.drawTextBlock('I hereby declare that:');
        r.advanceCursor(2);
        r.drawTextBlock(`\u2022 I have deputed my representative ${fields.representativeName ? 'Mr. ' + fields.representativeName : '______'}${fields.representativeFatherName ? ', S/o: ' + fields.representativeFatherName : ''} to inspect the property on ${fmtDate(fields.dateOfInspection)}.`);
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

      }
        // ── Signature ──
        r.drawSignatureBlock([
          { text: '_______________________________' },
          { text: 'Er. Satyajit Mohanty', bold: true, fontSize: 14 },
          { text: 'B.E.(Civil), M.Tech (Structural)', italic: true },
          { text: 'Registered Valuer \u2014 IBBI/RV/02/2019/10594', italic: true },
          { text: 'S MOHANTY ASSOCIATES, Bhubaneswar', italic: true },
        ]);
      }

      // ── 1. Documents Section (User-Uploaded Document Images) ──
      const docImages: string[] = fields.documentImages || [];
      const docNames: string[] = fields.documentImageNames || [];
      const validDocUrls = docImages.filter(u => Boolean(u && u.trim()));
      if (validDocUrls.length > 0) {
        const docBytesList: { bytes: Uint8Array; caption?: string }[] = [];
        for (let i = 0; i < validDocUrls.length; i++) {
          const b = await fetchBytes(validDocUrls[i]);
          if (b && b.length > 0) {
            const rawName = docNames[i];
            const caption = (rawName !== undefined && rawName !== null && rawName.trim() !== '') ? rawName.trim() : '';
            docBytesList.push({ bytes: b, caption });
          }
        }
        if (docBytesList.length > 0) {
          // No page break forced after documents; maps follow with line break
          const docSec = getSectionNumber('documents', '');
          const docTitle = config?.id === 'kotak-bbg' || config?.id === 'bank-of-baroda' ? '11. DOCUMENTS' : 'DOCUMENTS';
          await r.drawDocumentsGallery(docBytesList, docTitle, 240, false);
        }
      }

      // ── 2. Maps (Flows after documents without page break) ──
      let mapMainHeaderPrinted = false;
      const drawMapHeader = (subTitle: string) => {
        if (config?.id === 'bank-of-baroda') {
          if (!mapMainHeaderPrinted) {
            r.drawSectionHeader('12. LOCATION & SKECTH MAP OR MAPS');
            r.advanceCursor(8);
            mapMainHeaderPrinted = true;
          }
          r.drawSectionHeader(subTitle);
        } else {
          r.drawSectionHeader(subTitle);
        }
      };

      // ── 1. Google Satellite Map (Location Map) ──
      if (locationBytesList && locationBytesList.length > 0) {
        for (let i = 0; i < locationBytesList.length; i++) {
          const lBytes = locationBytesList[i];
          if (lBytes) {
            drawMapHeader(`GOOGLE SATELLITE MAP${locationBytesList.length > 1 ? ` ${i + 1}` : ''}`);
            r.advanceCursor(8);
            await r.drawImageBlock(lBytes, {
              maxWidth: 450, maxHeight: 300, centered: true,
            });
            r.advanceCursor(10);
          }
        }
      }

      // ── 2. Mouza Map ──
      if (mouzaBytesList && mouzaBytesList.length > 0) {
        for (let i = 0; i < mouzaBytesList.length; i++) {
          const mBytes = mouzaBytesList[i];
          if (mBytes) {
            drawMapHeader(`MOUZA MAP${mouzaBytesList.length > 1 ? ` ${i + 1}` : ''}`);
            r.advanceCursor(8);
            await r.drawImageBlock(mBytes, {
              maxWidth: 450, maxHeight: 300, centered: true,
            });
            r.advanceCursor(10);
          }
        }
      }

      // ── 3. Sketch Map ──
      if (sketchBytesList && sketchBytesList.length > 0) {
        for (let i = 0; i < sketchBytesList.length; i++) {
          const sBytes = sketchBytesList[i];
          if (sBytes) {
            drawMapHeader(`SKETCH MAP${sketchBytesList.length > 1 ? ` ${i + 1}` : ''}`);
            r.advanceCursor(8);
            await r.drawImageBlock(sBytes, {
              maxWidth: 450, maxHeight: 300, centered: true,
            });
            r.advanceCursor(10);
          }
        }
      }

      // ── 4. Cadastral Map ──
      if (cadastralBytesList && cadastralBytesList.length > 0) {
        for (let i = 0; i < cadastralBytesList.length; i++) {
          const cBytes = cadastralBytesList[i];
          if (cBytes) {
            const mapLabel = 'CADASTRAL MAP';
            drawMapHeader(`${mapLabel}${cadastralBytesList.length > 1 ? ` ${i + 1}` : ''}`);
            r.advanceCursor(8);
            await r.drawImageBlock(cBytes, {
              maxWidth: 450, maxHeight: 300, centered: true,
            });
            r.advanceCursor(10);
          }
        }
      }

      // ── 5. BDA Map ──
      if (bdaBytesList && bdaBytesList.length > 0) {
        for (let i = 0; i < bdaBytesList.length; i++) {
          const bBytes = bdaBytesList[i];
          if (bBytes) {
            drawMapHeader(`BDA MAP${bdaBytesList.length > 1 ? ` ${i + 1}` : ''}`);
            r.advanceCursor(8);
            await r.drawImageBlock(bBytes, {
              maxWidth: 450, maxHeight: 300, centered: true,
            });
            r.advanceCursor(10);
          }
        }
      }

      // ── 3. Property Photographs (Starts on fresh page) ──
      if (propImageBytes.length > 0) {
        r.newPage();
        const photoTitle = config?.id === 'bank-of-baroda' ? '13. PROPERTY PHOTOGRAPHS' : 'PROPERTY PHOTOGRAPHS';
        r.drawSectionHeader(photoTitle);
        r.advanceCursor(8);

        for (let i = 0; i < propImageBytes.length; i += 2) {
          const caption1 = (fields.propertyImageNames?.[i] !== undefined && fields.propertyImageNames?.[i] !== null)
            ? fields.propertyImageNames[i]
            : 'Site Picture';
          const img2 = i + 1 < propImageBytes.length ? propImageBytes[i + 1] : null;
          const caption2 = (i + 1 < propImageBytes.length)
            ? ((fields.propertyImageNames?.[i + 1] !== undefined && fields.propertyImageNames?.[i + 1] !== null) ? fields.propertyImageNames[i + 1] : 'Site Picture')
            : '';

          await r.drawImagePair(propImageBytes[i], caption1, img2, caption2);
          r.advanceCursor(4);
        }
      }

      // ── Annexure Sections ──
      if (!isSectionHidden('annexures') && fields.annexures && fields.annexures.length > 0) {
        for (const annexure of fields.annexures) {
          if (annexure.parsedData && annexure.parsedData.headers.length > 0) {
            r.newPage();
            r.drawCenteredTitle(annexure.title ? `ANNEXURE ${annexure.label} - ${annexure.title.toUpperCase()}` : `ANNEXURE ${annexure.label}`);
            r.advanceCursor(8);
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

      return await r.toBlob();
    } catch (err) {
      console.error('PDF generation failed:', err);
      throw err;
    }
  };

  const handlePreviewPDF = async () => {
    // Validate annexure uploads before preview
    const missingAnnexures = getMissingAnnexures();
    if (missingAnnexures.length > 0) {
      setMessage({ type: 'error', text: `Missing Annexure: Please upload the required data grid for ${missingAnnexures.join(', ')} in Section 13.` });
      return;
    }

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
          </body>
        </html>
      `);
    }

    try {
      setLoading(true);
      setLoadingText('Compiling PDF...');
      const blob = await handleGeneratePDF();
      const url = URL.createObjectURL(blob);

      if (previewWindow) {
        previewWindow.location.href = url;
      } else {
        const link = document.createElement('a');
        link.href = url;
        link.download = `${sanitizeFilenameCode(`Valuation-Report-${fields.refNo || projectId}`)}.pdf`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }
    } catch (err: any) {
      if (previewWindow) previewWindow.close();
      setMessage({ type: 'error', text: `Failed to compile PDF: ${err?.message || 'Unknown error'}` });
    } finally {
      setLoading(false);
      setLoadingText('Loading...');
    }
  };

  const handleDownloadPDF = async () => {
    // Validate annexure uploads before download
    const missingAnnexuresDownload = getMissingAnnexures();
    if (missingAnnexuresDownload.length > 0) {
      setMessage({ type: 'error', text: `Missing Annexure: Please upload the required data grid for ${missingAnnexuresDownload.join(', ')} in Section 13.` });
      return;
    }
    try {
      setLoading(true);
      setLoadingText('Downloading PDF...');
      const blob = await handleGeneratePDF();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${sanitizeFilenameCode(`${fields.bankName || 'Bank'}_Valuation_Report_${fields.refNo || projectId}`)}.pdf`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setMessage({ type: 'error', text: `Download failed: ${err?.message || 'Unknown error'}` });
    } finally {
      setLoading(false);
      setLoadingText('Loading...');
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

  const renderExtraField = (ef: ExtraFieldConfig) => {
    if (ef.dependsOn && fields[ef.dependsOn.field] !== ef.dependsOn.value) return null;
    
    if (ef.type === 'heading') {
      return (
        <div key={ef.key} className="md:col-span-2 bg-[#f0ead6] px-3 py-2.5 mt-2 mb-1 rounded-sm shadow-sm border border-[#e5dfcc]">
          <h4 className="text-xs font-bold text-[#0f2038] uppercase tracking-wider">{ef.label}</h4>
        </div>
      );
    }
    
    if (ef.type === 'fieldset') {
      let bgClass = "border-blue-200 bg-[#f8fafc]";
      if (ef.color === 'red') bgClass = "border-red-200 bg-[#fff5f5]";
      if (ef.color === 'green') bgClass = "border-green-200 bg-[#f0fdf4]";
      
      return (
        <div key={ef.key} className={`md:col-span-2 border ${bgClass} rounded-xl p-4 mt-2 shadow-sm space-y-4`}>
          <h3 className="text-sm font-bold text-[#0f2038] mb-4 flex items-baseline gap-1 lining-nums font-sans">{ef.label}</h3>
          <div className="grid md:grid-cols-2 gap-4">
            {ef.fields?.map(childEf => renderExtraField(childEf))}
          </div>
        </div>
      );
    }

    if (ef.type === 'table' && ef.rows) {
      let bgClass = "border-blue-200 bg-[#f8fafc]";
      if (ef.color === 'red') bgClass = "border-red-200 bg-[#fff5f5]";
      if (ef.color === 'green') bgClass = "border-green-200 bg-[#f0fdf4]";

      return (
        <div key={ef.key} className={`md:col-span-2 border ${bgClass} rounded-xl p-4 mt-2 shadow-sm overflow-x-auto`}>
          <h3 className="text-sm font-bold text-[#0f2038] mb-4 flex items-baseline gap-1 lining-nums font-sans">{ef.label}</h3>
          <table className="w-full text-left border-collapse">
            <thead>
              {ef.tableTopField && (
                <tr>
                  <th colSpan={(ef.columns?.length || 0) + 1} className="p-2 border border-slate-300 bg-slate-50 text-sm font-bold text-slate-800">
                    <div className="flex items-center gap-2">
                      <span>{ef.tableTopField.label}:</span>
                      <input
                        className={`${inputCls} max-w-62.5 font-semibold text-indigo-700 bg-white/80`}
                        value={fields[ef.tableTopField.key as keyof typeof fields] || ef.tableTopField.default || ''}
                        onChange={e => handleChange(ef.tableTopField!.key, e.target.value)}
                        disabled={isReadOnly}
                        placeholder={`Enter ${ef.tableTopField.label.toLowerCase()}...`}
                      />
                    </div>
                  </th>
                </tr>
              )}
              {!ef.hideHeaders && (
                <tr>
                  <th className="p-2 border border-slate-300 bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap">{ef.firstColumnHeader || 'Description'}</th>
                  {(ef.columns || []).map((col: string, idx: number) => (
                    <th key={idx} className="p-2 border border-slate-300 bg-slate-100 text-xs font-semibold text-slate-700 whitespace-nowrap">{col}</th>
                  ))}
                </tr>
              )}
            </thead>
            <tbody>
              {ef.rows.map((row: any, rIdx: number) => (
                <tr key={rIdx}>
                  {(row.label !== undefined || row.dynamicLabelTemplate !== undefined) && (
                    <td className="p-2 border border-slate-300 text-sm font-medium text-slate-800 bg-white whitespace-nowrap">
                      <div className="flex items-center gap-2">
                        <span>
                          {row.dynamicLabelTemplate
                            ? row.dynamicLabelTemplate.replace(/\{([^}]+)\}/g, (match: string, key: string) => {
                                let val = fields[key as keyof typeof fields] as string || '0';
                                // Prevent double % by stripping it out before injecting into a template that already has %
                                return val.replace(/%/g, '').trim();
                              })
                            : row.label}
                        </span>
                        {row.fields?.some((f: any) => f.editToggle) && (() => {
                          const toggleField = row.fields.find((f: any) => f.editToggle);
                          const editToggleKey = `_editToggle_${toggleField.key}`;
                          const isOn = (fields as any)[editToggleKey] === 'on';
                          return (
                            <button
                              type="button"
                              onClick={() => handleChange(editToggleKey, isOn ? '' : 'on')}
                              className={`ml-auto text-[10px] px-2 py-0.5 rounded-full border transition-all duration-200 font-bold ${
                                isOn
                                  ? 'bg-amber-100 text-amber-700 border-amber-300'
                                  : 'bg-slate-100 text-slate-400 border-slate-200 hover:bg-slate-200'
                              }`}
                              title={isOn ? 'Switch to auto-calculated' : 'Switch to manual edit'}
                            >
                              {isOn ? '✎ Edit ON' : '✎ Edit OFF'}
                            </button>
                          );
                        })()}
                      </div>
                    </td>
                  )}
                  {row.fields.map((field: any, fIdx: number) => {
                    if (field.isLabel) {
                      return (
                        <td key={fIdx} colSpan={field.colSpan || 1} className="p-2 border border-slate-300 text-sm font-medium text-slate-800 bg-white whitespace-nowrap">
                          {field.label}
                        </td>
                      );
                    }
                    // Compute sum if computedSumOf is specified
                    let cellVal = fields[field.key as keyof typeof fields] as string || '';
                    if (!cellVal && field.default) cellVal = field.default;
                    // Compute percentage if computedPercentOf is specified
                    if (field.computedPercentOf) {
                      const { percentField, totalField } = field.computedPercentOf;
                      const percentVal = parseFloat(String(fields[percentField as keyof typeof fields] || '0').replace(/,/g, '').replace(/%/g, ''));
                      const totalVal = parseFloat(String(fields[totalField as keyof typeof fields] || '0').replace(/,/g, '').replace(/%/g, ''));
                      
                      const editToggleKey = `_editToggle_${field.key}`;
                      const isEditMode = (fields as any)[editToggleKey] === 'on';
                      
                      if (!isEditMode) {
                        const calculated = (!isNaN(percentVal) && !isNaN(totalVal)) ? (percentVal / 100) * totalVal : 0;
                        cellVal = calculated > 0 ? calculated.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
                        if (fields[field.key as keyof typeof fields] !== cellVal) {
                          handleChange(field.key as string, cellVal);
                        }
                      }
                      return (
                        <td key={fIdx} colSpan={field.colSpan || 1} className="p-2 border border-slate-300 bg-white min-w-30">
                          <div className="flex items-center gap-2">
                            <input
                              className={`${inputCls} ${!isEditMode ? 'bg-slate-50 font-semibold text-emerald-700' : ''}`}
                              value={cellVal}
                              onChange={e => handleChange(field.key as string, e.target.value)}
                              disabled={isReadOnly || !isEditMode}
                              placeholder={field.placeholder || ''}
                              inputMode="decimal"
                            />
                          </div>
                        </td>
                      );
                    }
                    
                    // Compute words if computedWordsOf is specified
                    if (field.computedWordsOf) {
                      const sourceVal = fields[field.computedWordsOf as keyof typeof fields];
                      const wordVal = rupeesInWords(sourceVal || 0);
                      cellVal = wordVal;
                      // Auto-save the computed value
                      if (fields[field.key as keyof typeof fields] !== cellVal) {
                        handleChange(field.key as string, cellVal);
                      }
                      return (
                        <td key={fIdx} colSpan={field.colSpan || 1} className="p-2 border border-slate-300 bg-white min-w-30">
                          <input
                            className={`${inputCls} bg-slate-50 font-semibold text-slate-600`}
                            value={cellVal}
                            disabled={true}
                            readOnly={true}
                          />
                        </td>
                      );
                    }
                    if (field.computedSumOf && Array.isArray(field.computedSumOf)) {
                      const editToggleKey = `_editToggle_${field.key}`;
                      const isEditMode = (fields as any)[editToggleKey] === 'on';
                      if (!isEditMode) {
                        const sum = field.computedSumOf.reduce((acc: number, k: string) => {
                          const v = parseFloat(String(fields[k as keyof typeof fields] || '0').replace(/,/g, ''));
                          return acc + (isNaN(v) ? 0 : v);
                        }, 0);
                        cellVal = sum > 0 ? sum.toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '';
                        // Auto-save the computed value
                        if (fields[field.key as keyof typeof fields] !== cellVal) {
                          handleChange(field.key as string, cellVal);
                        }
                      }
                      return (
                        <td key={fIdx} colSpan={field.colSpan || 1} className="p-2 border border-slate-300 bg-white min-w-30">
                          <div className="flex items-center gap-2">
                            <input
                              className={`${inputCls} ${!isEditMode ? 'bg-slate-50 font-semibold text-emerald-700' : ''}`}
                              value={cellVal}
                              onChange={e => handleChange(field.key as string, e.target.value)}
                              disabled={isReadOnly || !isEditMode}
                              placeholder={field.placeholder || ''}
                              inputMode={field.inputType === 'number' ? 'decimal' : undefined}
                            />
                          </div>
                        </td>
                      );
                    }
                    // Handle readOnly with editToggle on the label side
                    const isNumeric = field.inputType === 'number';
                    return (
                      <td key={fIdx} colSpan={field.colSpan || 1} className="p-2 border border-slate-300 bg-white min-w-30">
                        {field.inputType === 'select' ? (
                          <select
                            className={selectCls}
                            value={cellVal || field.default || (field.options && field.options[0]) || ''}
                            onChange={e => handleChange(field.key as string, e.target.value)}
                            disabled={isReadOnly || field.readOnly}
                          >
                            {(field.options || []).map((opt: string) => (
                              <option key={opt} value={opt}>{opt}</option>
                            ))}
                          </select>
                        ) : (
                          <input
                            className={inputCls}
                            value={cellVal}
                            onChange={e => {
                              if (isNumeric) {
                                const v = e.target.value.replace(/[^0-9.,]/g, '');
                                handleChange(field.key as string, v);
                              } else {
                                handleChange(field.key as string, e.target.value);
                              }
                            }}
                            disabled={isReadOnly || field.readOnly}
                            placeholder={field.placeholder || ''}
                            inputMode={isNumeric ? 'decimal' : undefined}
                          />
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    
    let val = fields[ef.key];
            if (val === undefined || val === null || val === '') {
              val = ef.dynamicDefaultField ? (fields[ef.dynamicDefaultField as keyof typeof fields] as string || '') : (ef.default || '');
            }
    return (
      <Field key={ef.key} label={ef.label} span={ef.span || 1}>
        {ef.type === 'textarea' ? (
          <textarea
            className={inputCls}
            rows={3}
            value={val}
            onChange={e => handleChange(ef.key, e.target.value)}
            disabled={isReadOnly || ef.readOnly}
            placeholder={`Enter ${ef.label.toLowerCase()}...`}
          />
        ) : ef.type === 'multiselect' ? (
          <SelectWithCustom
            multiple
            options={ef.options || STANDARD_STRUCTURE_OPTIONS}
            includeNA
            value={val || ''}
            onChange={v => handleChange(ef.key, v)}
            disabled={isReadOnly || ef.readOnly}
          />
        ) : ef.type === 'select' ? (
          <select
            className={selectCls}
            value={val || ef.default || (ef.options && ef.options[0]) || ''}
            onChange={e => handleChange(ef.key, e.target.value)}
            disabled={isReadOnly || ef.readOnly}
          >
            {(ef.options || []).map(opt => (
              <option key={opt} value={opt}>{opt}</option>
            ))}
          </select>
        ) : ef.type === 'yesno' ? (
          <select
            className={selectCls}
            value={val || ef.default || 'No'}
            onChange={e => handleChange(ef.key, e.target.value)}
            disabled={isReadOnly || ef.readOnly}
          >
            <option value="No">No</option>
            <option value="Yes">Yes</option>
          </select>
        ) : ef.type === 'yearPicker' ? (
          (() => {
            const currentYear = new Date().getFullYear();
            let minYear = currentYear - 50;
            const maxYear = currentYear + 20;
            if (ef.constrainedByYear) {
              const constrainVal = fields[ef.constrainedByYear as keyof typeof fields] as string;
              if (constrainVal && constrainVal !== 'NA' && !isNaN(Number(constrainVal))) {
                minYear = Number(constrainVal);
              }
            }
            const yearOptions: string[] = [];
            for (let y = maxYear; y >= minYear; y--) {
              yearOptions.push(String(y));
            }
            return (
              <select
                className={selectCls}
                value={val || ef.default || 'NA'}
                onChange={e => handleChange(ef.key, e.target.value)}
                disabled={isReadOnly || ef.readOnly}
                style={{ maxHeight: '200px' }}
              >
                <option value="NA">NA</option>
                {yearOptions.map(yr => (
                  <option key={yr} value={yr}>{yr}</option>
                ))}
              </select>
            );
          })()
        ) : ef.type === 'date' ? (
          <BaseDateInput
            value={val || ''}
            onChange={v => handleChange(ef.key, v)}
            disabled={isReadOnly || ef.readOnly}
            placeholder="DD/MM/YYYY"
          />
        ) : (
          <input
            type={ef.type || 'text'}
            className={inputCls}
            value={val}
            onChange={e => handleChange(ef.key, e.target.value)}
            disabled={isReadOnly || ef.readOnly}
            placeholder={`Enter ${ef.label.toLowerCase()}...`}
          />
        )}
      </Field>
    );
  };

  const renderExtraFields = (sectionId: string) => {
    const extras = config?.extraFields?.[sectionId];
    if (!extras || extras.length === 0) return null;
    return (
      <div className="grid md:grid-cols-2 gap-4 pt-2 border-t border-[#e9ecef]/60">
        {extras.map(renderExtraField)}
      </div>
    );
  };

  const isFieldHidden = (key: string) => config?.hiddenFields?.includes(key) || false;
  const getSectionNumber = (id: string, fallback: number | string) => {
    const aliases =
      id === 'section-documents' ? [id, 'documents'] :
      id === 'section-maps' ? [id, 'section-12', 'maps'] :
      id === 'section-photographs' ? [id, 'section-11', 'photographs'] :
      [id];
    if (config?.sectionNumbers) {
      for (const key of aliases) {
        if (config.sectionNumbers[key] !== undefined) return config.sectionNumbers[key];
      }
    }
    if (!config?.navSections) return fallback;
    const index = config.navSections.findIndex(s => aliases.includes(s.id));
    return index !== -1 ? index + 1 : fallback;
  };
const getSectionTitle = (id: string, fallback: string) => config?.navSections?.find(s => s.id === id)?.title || fallback;
const isSectionHidden = (sectionId: string) => config?.hiddenSections?.includes(sectionId) || false;
  const getLabel = (key: string, fallback: string) => config?.fieldLabels?.[key] || fallback;

  const aiAssistEnabled = process.env.NEXT_PUBLIC_AI_ASSIST_ENABLED === 'true';

  return (
    <div className={`grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] ${aiAssistEnabled ? 'gap-4' : 'gap-[clamp(0.75rem,1.5vw,1.25rem)]'} items-start w-full`} ref={reportRef}>
      {/* ── Main Form Column ── */}
      <div className="min-w-0 w-full space-y-4">
        {/* Standardized Universal Bank Report Header */}
        <BankReportHeader
          clientType={fields.clientType}
          category={fields.institutionCategory || 'Bank & FIS'}
          bankName={fields.organisationTemplate || fields.bankName || config?.bankId || config?.displayName || ''}
          subclass={fields.organisationSubTemplate || config?.subTemplateId || undefined}
          serviceType={fields.serviceType}
          subjectType={fields.subjectType}
          onResetWizard={onResetWizard}
          title="Valuation Report Builder"
          description={config?.displayName ? `${config.displayName} Standard Valuation Format` : 'Standard institutional bank valuation template.'}
          earliestVisit={firstFieldAgentVisit}
          projectCode={projectCode}
          reworkNotes={fields.reworkNotes}
          status={status}
        />

        {/* ── Extra Bank-Specific Sections (Start) ── */}
        {config?.extraSectionsStart?.map(sec => (
          <Section key={sec.id} id={sec.id} title={sec.title} number={sec.number} defaultOpen={sec.defaultOpen ?? true}>
            {sec.render(fields, handleChange, isReadOnly, projectCode)}
          </Section>
        ))}

        {/* ── Section 1: General Details ── */}
        {!isSectionHidden('section-1') && (
          <Section id="section-1" title={getSectionTitle("section-1", "General Details")} number={getSectionNumber("section-1", 1)}>
            <div className="space-y-4">
              {(!isFieldHidden('to') || !isFieldHidden('dateOfValuation') || !isFieldHidden('refNo') || !isFieldHidden('bankName') || !isFieldHidden('branchName')) && (
                <div className="grid md:grid-cols-2 gap-4 bg-amber-50/30 p-4 rounded-xl border border-amber-200/50 mb-2">
                  {!isFieldHidden('to') && (
                    <Field label={getLabel('to', 'To (Recipient / Bank)')} span={2}>
                      <input className={inputCls} value={fields.to} onChange={e => handleChange('to', e.target.value)} disabled={isReadOnly} placeholder="e.g. HDFC BANK LTD., Bhubaneswar" />
                    </Field>
                  )}
                  {!isFieldHidden('dateOfValuation') && (
                    <div>
                      <BaseDateInput
                        label={getLabel('dateOfValuation', 'Date of Valuation Report')}
                        value={fields.dateOfValuation || ''}
                        onChange={val => handleChange('dateOfValuation', val)}
                        disabled={isReadOnly}
                      />
                      <EarliestFieldVisitBadge
                        fieldVisit={firstFieldAgentVisit}
                        currentValue={fields.dateOfValuation}
                        onSync={(d) => handleChange('dateOfValuation', d)}
                        isReadOnly={isReadOnly}
                      />
                    </div>
                  )}
                  {!isFieldHidden('refNo') && (
                    <Field label="Ref No. (Locked)">
                      <input className={inputCls} value={fields.refNo} disabled={true} readOnly={true} placeholder="SMA-YYYY/MM-NNNN" />
                    </Field>
                  )}
                  {!isFieldHidden('bankName') && (
                    <Field label={getLabel('bankName', 'Name of Bank / Institution')}>
                      <input className={inputCls} value={fields.bankName} onChange={e => handleChange('bankName', e.target.value)} disabled={isReadOnly} placeholder="e.g. State Bank of India" />
                    </Field>
                  )}
                  {!isFieldHidden('branchName') && (
                    <Field label={getLabel('branchName', 'Branch Name')}>
                      <input className={inputCls} value={fields.branchName} onChange={e => handleChange('branchName', e.target.value)} disabled={isReadOnly} placeholder="e.g. Commercial Branch, Cuttack" />
                    </Field>
                  )}
                </div>
              )}

              <div className="grid md:grid-cols-2 gap-4">
                {!isFieldHidden('propertyType') && (
                  <Field label={getLabel('propertyType', 'Type of Property')}>
                    <select className={selectCls} value={fields.propertyType} onChange={e => handleChange('propertyType', e.target.value)} disabled={isReadOnly}>
                      <option value="Residential">Residential</option>
                      <option value="Commercial">Commercial</option>
                      <option value="Residential cum Commercial">Residential cum Commercial</option>
                      <option value="Industrial">Industrial</option>
                      <option value="Vacant Plot">Vacant Plot</option>
                    </select>
                  </Field>
                )}
                {!isFieldHidden('ownerName') && (
                  <Field label={getLabel('ownerName', 'Name of Customer(s)')}>
                    <input className={inputCls} value={fields.ownerName} onChange={e => handleChange('ownerName', e.target.value)} disabled={isReadOnly} placeholder="e.g. Mr. Rajesh Kumar" />
                  </Field>
                )}
                {/* Property Address Card with Annexure Toggle */}
                {!isFieldHidden('ownerAddress') && (
                  <div className="md:col-span-2 bg-white p-4 rounded-xl border border-neutral-200 shadow-xs space-y-4">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-3 flex-wrap gap-2">
                      <h3 className="text-sm font-bold text-[#0f2038]">{getLabel('ownerAddress', 'Property Address')}</h3>
                      <AnnexureRefSelector
                        label="Property Address"
                        annexureEnabled={fields.annexureEnabled}
                        annexureRef={fields.annexureRef}
                        annexureRefShowAlso={fields.annexureRefShowAlso}
                        annexures={fields.annexures || []}
                        isReadOnly={isReadOnly}
                        onToggleEnabled={() => {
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
                                title: 'Property Address Schedule',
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
                        onToggleShowAlso={() => handleChange('annexureRefShowAlso', !fields.annexureRefShowAlso)}
                        onSelectRef={id => handleChange('annexureRef', id)}
                        reportRefText="Property Address"
                      />
                    </div>
                    {(!fields.annexureEnabled || fields.annexureRefShowAlso) && (
                      <Field label={getLabel('ownerAddress', 'Property Address')} span={2}>
                        <textarea className={inputCls} rows={2} value={fields.ownerAddress} onChange={e => handleChange('ownerAddress', e.target.value)} disabled={isReadOnly} placeholder="Detailed property address..." />
                      </Field>
                    )}
                  </div>
                )}

                {/* Legal Address Card with Annexure Toggle */}
                {!isFieldHidden('legalAddress') && (
                  <div className="md:col-span-2 bg-white p-4 rounded-xl border border-neutral-200 shadow-xs space-y-4">
                    <div className="flex items-center justify-between border-b border-neutral-100 pb-3 flex-wrap gap-2">
                      <h3 className="text-sm font-bold text-[#0f2038]">
                        Legal Address <span className="text-[10px] font-normal text-[#6c757d] normal-case">(Hissa / Survey / Khasra No)</span>
                      </h3>
                      <AnnexureRefSelector
                        label="Legal Address"
                        annexureEnabled={fields.legalAnnexureEnabled}
                        annexureRef={fields.legalAnnexureRef}
                        annexureRefShowAlso={fields.legalAnnexureRefShowAlso}
                        annexures={fields.annexures || []}
                        isReadOnly={isReadOnly}
                        onToggleEnabled={() => {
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
                        onToggleShowAlso={() => handleChange('legalAnnexureRefShowAlso', !fields.legalAnnexureRefShowAlso)}
                        onSelectRef={id => handleChange('legalAnnexureRef', id)}
                        reportRefText="Legal Address"
                      />
                    </div>
                    {(!fields.legalAnnexureEnabled || fields.legalAnnexureRefShowAlso) && (
                      <Field label="Legal Address (Hissa / Survey / Khasra No)" span={2}>
                        <textarea className={inputCls} rows={2} value={fields.legalAddress} onChange={e => handleChange('legalAddress', e.target.value)} disabled={isReadOnly} placeholder="Hissa / Survey / Khasra No..." />
                      </Field>
                    )}
                  </div>
                )}
                {!isFieldHidden('landmark') && (
                  <Field label={getLabel('landmark', 'Landmark')}>
                    <input className={inputCls} value={fields.landmark} onChange={e => handleChange('landmark', e.target.value)} disabled={isReadOnly} placeholder="e.g. Near SBI ATM" />
                  </Field>
                )}
                {!isFieldHidden('loanApplicationNo') && (
                  <Field label={getLabel('loanApplicationNo', 'Loan Application Number')}>
                    <input className={inputCls} value={fields.loanApplicationNo} onChange={e => handleChange('loanApplicationNo', e.target.value)} disabled={isReadOnly} placeholder="e.g. HL-2024-00123" />
                  </Field>
                )}
                {!isFieldHidden('documentHolderName') && (
                  <Field label={getLabel('documentHolderName', 'Document Holder Name')}>
                    <input className={inputCls} value={fields.documentHolderName} onChange={e => handleChange('documentHolderName', e.target.value)} disabled={isReadOnly} placeholder="e.g. Mr. Rajesh Kumar" />
                  </Field>
                )}
                {!isFieldHidden('dateOfInspection') && (
                  <div>
                    <BaseDateInput
                      label={getLabel('dateOfInspection', 'Date of Inspection')}
                      value={fields.dateOfInspection || ''}
                      onChange={val => handleChange('dateOfInspection', val)}
                      disabled={isReadOnly}
                    />
                    <EarliestFieldVisitBadge
                      fieldVisit={firstFieldAgentVisit}
                      currentValue={fields.dateOfInspection}
                      onSync={(d) => handleChange('dateOfInspection', d)}
                      isReadOnly={isReadOnly}
                    />
                  </div>
                )}
              </div>
              {renderExtraFields('section-1')}
            </div>
          </Section>
        )}

        {/* ── Section 1a: Optional Split Section ── */}
        {!isSectionHidden('section-1a') && config?.navSections?.some(s => s.id === 'section-1a') && (
          <Section id="section-1a" title={getSectionTitle('section-1a', 'Basic Details')} number={getSectionNumber('section-1a', 2)}>
            {renderExtraFields('section-1a')}
          </Section>
        )}

        {/* ── Section 2: Surrounding Locality Details ── */}
        {!isSectionHidden('section-2') && (
          <Section id="section-2" title={getSectionTitle("section-2", "Surrounding Locality Details")} number={getSectionNumber("section-2", 2)}>
            <div className="grid md:grid-cols-2 gap-4">
              {!isFieldHidden('wardNo') && (
              <Field label="Ward No / Municipal Land No">
                <input className={inputCls} value={fields.wardNo} onChange={e => handleChange('wardNo', e.target.value)} disabled={isReadOnly} placeholder="e.g. Ward 12" />
              </Field>
            )}
              {!isFieldHidden('vicinity') && (
              <Field label="Vicinity">
                <select className={selectCls} value={fields.vicinity} onChange={e => handleChange('vicinity', e.target.value)} disabled={isReadOnly}>
                  <option value="Residential">Residential</option>
                  <option value="Commercial">Commercial</option>
                  <option value="Mixed">Mixed</option>
                  <option value="Industrial">Industrial</option>
                  <option value="Slum">Slum</option>
                </select>
              </Field>
            )}
              {!isFieldHidden('classOfLocality') && (
              <Field label="Class of Locality">
                <select className={selectCls} value={fields.classOfLocality} onChange={e => handleChange('classOfLocality', e.target.value)} disabled={isReadOnly}>
                  <option value="Elite/Posh/High Class">Elite/Posh/High Class</option>
                  <option value="Upper Middle Class">Upper Middle Class</option>
                  <option value="Middle Class">Middle Class</option>
                  <option value="Lower Middle Class">Lower Middle Class</option>
                </select>
              </Field>
            )}
              {!isFieldHidden('approachRoadWidth') && (
              <Field label="Approach Road Width">
                <select className={selectCls} value={fields.approachRoadWidth} onChange={e => handleChange('approachRoadWidth', e.target.value)} disabled={isReadOnly}>
                  <option value=">=60 Feet Road">&gt;=60 Feet Road</option>
                  <option value="60-40 Feet Road">60-40 Feet Road</option>
                  <option value="40-20 Feet Road">40-20 Feet Road</option>
                  <option value="<20 Feet Road">&lt;20 Feet Road</option>
                </select>
              </Field>
            )}
              {!isFieldHidden('plotDemarcated') && (
              <Field label="Plot Demarcated at Site">
                <select className={selectCls} value={fields.plotDemarcated} onChange={e => handleChange('plotDemarcated', e.target.value)} disabled={isReadOnly}>
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </Field>
            )}
              {!isFieldHidden('proximityToFacilities') && (
              <Field label="Proximity to Facilities">
                <select className={selectCls} value={fields.proximityToFacilities} onChange={e => handleChange('proximityToFacilities', e.target.value)} disabled={isReadOnly}>
                  <option value="<1 Km">&lt;1 Km</option>
                  <option value="1-3 Kms">1-3 Kms</option>
                  <option value="3-5 Kms">3-5 Kms</option>
                  <option value=">5 Kms">&gt;5 Kms</option>
                </select>
              </Field>
            )}
            </div>
            {renderExtraFields('section-2')}
          </Section>
        )}

        {/* ── Section 3: Property Details ── */}
        {!isSectionHidden('section-3') && (
          <Section id="section-3" title={getSectionTitle("section-3", "Property Details")} number={getSectionNumber("section-3", 3)}>
            <div className="grid md:grid-cols-2 gap-4">
              {!isFieldHidden('usageType') && (
                <Field label="Usage Type">
                  <input className={inputCls} value={fields.usageType} onChange={e => handleChange('usageType', e.target.value)} disabled={isReadOnly} placeholder="e.g. Residential" />
                </Field>
              )}
              {!isFieldHidden('legalStatus') && (
                <Field label="Legal Status">
                  <select className={selectCls} value={fields.legalStatus} onChange={e => handleChange('legalStatus', e.target.value)} disabled={isReadOnly}>
                    <option value="Freehold">Freehold</option>
                    <option value="Lease hold >30 yrs.">Lease hold &gt;30 yrs.</option>
                    <option value="Lease hold 15-30 yrs.">Lease hold 15-30 yrs.</option>
                    <option value="Lease hold <15 yrs.">Lease hold &lt;15 yrs.</option>
                  </select>
                </Field>
              )}
            </div>
            {renderExtraFields('section-3')}
          </Section>
        )}

        {/* ── Section 4: Subject Property Details ── */}
        {!isSectionHidden('section-4') && (
          <Section id="section-4" title={getSectionTitle("section-4", "Subject Property Details")} number={getSectionNumber("section-4", 4)}>
            <div className="grid md:grid-cols-2 gap-4">
              {!isFieldHidden('premisesType') && (
                <Field label="Premises Type">
                  <input className={inputCls} value={fields.premisesType} onChange={e => handleChange('premisesType', e.target.value)} disabled={isReadOnly} placeholder="e.g. Row House / Independent Building" />
                </Field>
              )}
              {!isFieldHidden('occupiedBy') && (
                <Field label="Occupied By">
                  <select className={selectCls} value={fields.occupiedBy} onChange={e => handleChange('occupiedBy', e.target.value)} disabled={isReadOnly}>
                    <option value="Self Occupied">Self Occupied</option>
                    <option value="Tenant">Tenant</option>
                    <option value="Vacant">Vacant</option>
                  </select>
                </Field>
              )}
              {!isFieldHidden('boundaries') && (
                <Field label="Boundaries as per Sketch Map (N, S, E, W)" span={2}>
                  <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
                    <input className={inputCls} value={fields.boundaryNorth} onChange={e => handleChange('boundaryNorth', e.target.value)} disabled={isReadOnly} placeholder="North" />
                    <input className={inputCls} value={fields.boundarySouth} onChange={e => handleChange('boundarySouth', e.target.value)} disabled={isReadOnly} placeholder="South" />
                    <input className={inputCls} value={fields.boundaryEast} onChange={e => handleChange('boundaryEast', e.target.value)} disabled={isReadOnly} placeholder="East" />
                    <input className={inputCls} value={fields.boundaryWest} onChange={e => handleChange('boundaryWest', e.target.value)} disabled={isReadOnly} placeholder="West" />
                  </div>
                </Field>
              )}
            </div>
            {renderExtraFields('section-4')}
          </Section>
        )}

        {/* ── Section 5: Structural Details ── */}
        {!isSectionHidden('section-5') && (
          <Section id="section-5" title={getSectionTitle("section-5", "Structural Details")} number={getSectionNumber("section-5", 5)}>
            <div className="grid md:grid-cols-2 gap-4">
              {!isFieldHidden('structureType') && (
                <div>
                  <Field label="Type of Structure">
                    <SelectWithCustom
                      multiple
                      options={STANDARD_STRUCTURE_OPTIONS}
                      includeNA
                      value={fields.structureType || 'RCC'}
                      onChange={val => handleChange('structureType', val)}
                      disabled={isReadOnly}
                    />
                  </Field>
                  <p className="text-[11px] text-indigo-700/80 mt-1 font-medium">
                    ⚡ Automatically sets default foundation, roofing, and construction details
                  </p>
                </div>
              )}
              {!isFieldHidden('roofType') && (
                <Field label="Roofing & Terracing">
                  <SelectWithCustom
                    options={STANDARD_ROOF_OPTIONS}
                    includeNA
                    value={fields.roofType || ''}
                    onChange={val => handleChange('roofType', val)}
                    disabled={isReadOnly}
                  />
                </Field>
              )}
              {!isFieldHidden('numberOfFloors') && (
                <Field label="No. of Floors">
                  <input className={inputCls} value={fields.numberOfFloors} onChange={e => handleChange('numberOfFloors', e.target.value)} disabled={isReadOnly} placeholder="e.g. Ground + 2" />
                </Field>
              )}
              {!isFieldHidden('ageOfPropertyActual') && (
                <Field label="Age of Property">
                  <UnitInput className={inputCls} value={fields.ageOfPropertyActual} onChange={val => handleChange('ageOfPropertyActual', val)} disabled={isReadOnly} suffix="Years" />
                </Field>
              )}
              {!isFieldHidden('estimatedFutureLife') && (
                <Field label="Estimated Future Life">
                  <UnitInput className={inputCls} value={fields.estimatedFutureLife} onChange={val => handleChange('estimatedFutureLife', val)} disabled={isReadOnly} suffix="Years" />
                </Field>
              )}
              {!isFieldHidden('qualityOfConstruction') && (
                <Field label="Quality of Construction">
                  <select className={selectCls} value={fields.qualityOfConstruction} onChange={e => handleChange('qualityOfConstruction', e.target.value)} disabled={isReadOnly}>
                    <option value="Very Good">Very Good</option>
                    <option value="Good">Good</option>
                    <option value="Average">Average</option>
                    <option value="Poor">Poor</option>
                  </select>
                </Field>
              )}
              {!isFieldHidden('maintenanceCondition') && (
                <Field label="Maintenance Condition">
                  <select className={selectCls} value={fields.maintenanceCondition} onChange={e => handleChange('maintenanceCondition', e.target.value)} disabled={isReadOnly}>
                    <option value="Very Good">Very Good</option>
                    <option value="Good">Good</option>
                    <option value="Average">Average</option>
                    <option value="Poor">Poor</option>
                  </select>
                </Field>
              )}
            </div>
            {renderExtraFields('section-5')}
          </Section>
        )}

        {/* ── Section 6: Plan Approvals ── */}
        {!isSectionHidden('section-6') && (
          <Section id="section-6" title={getSectionTitle("section-6", "Plan Approvals")} number={getSectionNumber("section-6", 6)}>
            <div className="grid md:grid-cols-2 gap-4">
              {!isFieldHidden('constructionApproved') && (
                <Field label="Construction Approved">
                  <select className={selectCls} value={fields.constructionApproved} onChange={e => handleChange('constructionApproved', e.target.value)} disabled={isReadOnly}>
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </Field>
              )}
              {!isFieldHidden('approvalDetails') && (
                <Field label="Approval Details">
                  <input className={inputCls} value={fields.approvalDetails} onChange={e => handleChange('approvalDetails', e.target.value)} disabled={isReadOnly} placeholder="e.g. Approved by BDA/CMC" />
                </Field>
              )}
              {!isFieldHidden('violationsObserved') && (
                <Field label="Violations Observed">
                  <select className={selectCls} value={fields.violationsObserved} onChange={e => handleChange('violationsObserved', e.target.value)} disabled={isReadOnly}>
                    <option value="Low">Low</option>
                    <option value="Moderate">Moderate</option>
                    <option value="High">High</option>
                    <option value="None">None</option>
                  </select>
                </Field>
              )}
              {!isFieldHidden('conformsToByelaws') && (
                <Field label="Conforms to Byelaws">
                  <input className={inputCls} value={fields.conformsToByelaws} onChange={e => handleChange('conformsToByelaws', e.target.value)} disabled={isReadOnly} placeholder="e.g. Yes / Conforms to norms" />
                </Field>
              )}
            </div>
            {renderExtraFields('section-6')}
          </Section>
        )}

        {/* ── Section 7: Floor-wise Valuation ── */}
        {!isSectionHidden('section-7') && (
          <Section id="section-7" title={getSectionTitle("section-7", "Floor-wise Area & Building Valuation")} number={getSectionNumber("section-7", 7)}>
            <div className="space-y-4">
              {!isFieldHidden('floorValuations') && (
                <>
                  <div className="overflow-x-auto">
                    <table className="w-full text-sm border-collapse">
                  <thead>
                    <tr className="bg-[#0a1628] text-white">
                      <th className="px-3 py-2.5 text-left font-semibold text-xs uppercase tracking-wider">Floor</th>
                      <th className="px-3 py-2.5 text-right font-semibold text-xs uppercase tracking-wider">Area (Sqft)</th>
                      <th className="px-3 py-2.5 text-right font-semibold text-xs uppercase tracking-wider">Rate (Rs/Sqft)</th>
                      <th className="px-3 py-2.5 text-right font-semibold text-xs uppercase tracking-wider">Est. Cost (Rs)</th>
                      <th className="px-3 py-2.5 text-center font-semibold text-xs uppercase tracking-wider">Life (Yrs)</th>
                      <th className="px-3 py-2.5 text-center font-semibold text-xs uppercase tracking-wider">Age (Yrs)</th>
                      <th className="px-3 py-2.5 text-center font-semibold text-xs uppercase tracking-wider">Dep %</th>
                      <th className="px-3 py-2.5 text-right font-semibold text-xs uppercase tracking-wider">Net Value (Rs)</th>
                      {!isReadOnly && <th className="px-3 py-2.5 w-10"></th>}
                    </tr>
                  </thead>
                  <tbody>
                    {floorValuations.map((f, idx) => (
                      <tr key={f.id} className={idx % 2 === 0 ? 'bg-white' : 'bg-[#f8f9fa]'}>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                          <input className={inputCls + ' py-1.5! text-xs font-bold text-[#0f2038]'} value={f.name} onChange={e => updateFloor(f.id, 'name', e.target.value)} disabled={isReadOnly} />
                        </td>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                          <input className={inputCls + ' py-1.5! text-xs text-right'} value={f.area} onChange={e => updateFloor(f.id, 'area', e.target.value)} disabled={isReadOnly} />
                        </td>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                          <input className={inputCls + ' py-1.5! text-xs text-right'} value={f.rate} onChange={e => updateFloor(f.id, 'rate', e.target.value)} disabled={isReadOnly} />
                        </td>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef] text-right font-mono font-semibold text-[#0f2038] text-xs">
                          Rs. {formatIndianCurrency(f.estimated)}
                        </td>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                          <input className={inputCls + ' py-1.5! text-xs text-center'} value={f.lifeYears} onChange={e => updateFloor(f.id, 'lifeYears', e.target.value)} disabled={isReadOnly} />
                        </td>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                          <input className={inputCls + ' py-1.5! text-xs text-center'} value={f.ageYears} onChange={e => updateFloor(f.id, 'ageYears', e.target.value)} disabled={isReadOnly} />
                        </td>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef]">
                          <input className={inputCls + ' py-1.5! text-xs text-center font-bold text-accent-500'} value={f.depreciationPct} onChange={e => updateFloor(f.id, 'depreciationPct', e.target.value)} disabled={isReadOnly} placeholder={`${f.depPct}%`} />
                        </td>
                        <td className="px-2 py-1.5 border-b border-[#e9ecef] text-right font-mono font-bold text-[#0f2038] text-xs">
                          Rs. {formatIndianCurrency(f.netValue)}
                        </td>
                        {!isReadOnly && (
                          <td className="px-2 py-1.5 border-b border-[#e9ecef] text-center">
                            {fields.floors.length > 1 && (
                              <button type="button" onClick={() => removeFloor(f.id)} className="text-red-400 hover:text-red-600 text-lg leading-none" title="Remove Floor">&times;</button>
                            )}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr className="bg-[#f0ead6] font-bold text-[#0f2038]">
                      <td className="px-3 py-2.5 text-xs uppercase tracking-wider" colSpan={7}>Total Building Value</td>
                      <td className="px-3 py-2.5 text-right font-mono text-accent-500 text-sm" colSpan={2}>
                        Rs. {formatIndianCurrency(totalBuildingValue)}
                      </td>
                    </tr>
                  </tfoot>
                </table>
              </div>
                  {!isReadOnly && (
                    <button
                      type="button"
                      onClick={addFloor}
                      className="text-sm text-accent-500 hover:text-[#96700a] font-semibold flex items-center gap-1.5 pt-1"
                    >
                      <span className="text-lg leading-none">+</span> Add Floor
                    </button>
                  )}
                </>
              )}
              {renderExtraFields('section-7')}
            </div>
          </Section>
        )}

        {/* ── Section 8: Land Valuation (if not apartment) ── */}
        {!isApartmentFlat && !isSectionHidden('section-7b') && (
          <Section id="section-7b" title={getSectionTitle("section-7b", "Land Valuation")} number={getSectionNumber("section-7b", 8)}>
            <div className="grid md:grid-cols-2 gap-4">
              <Field label="Land Area">
                <UnitInput className={inputCls} value={fields.landArea} onChange={val => handleChange('landArea', val)} disabled={isReadOnly} suffix={fields.landAreaUnit || 'Sqft'} />
              </Field>
              <Field label="Land Area Unit">
                <select className={selectCls} value={fields.landAreaUnit} onChange={e => handleChange('landAreaUnit', e.target.value)} disabled={isReadOnly}>
                  <option value="Sqft">Sqft</option>
                  <option value="Dec">Dec (Decimal)</option>
                  <option value="Acre">Acre</option>
                  <option value="Sqmt">Sqmt</option>
                  <option value="Guntha">Guntha</option>
                </select>
              </Field>
              <Field label="Land Rate">
                <UnitInput className={inputCls} value={fields.landRatePerUnit} onChange={val => handleChange('landRatePerUnit', val)} disabled={isReadOnly} prefix="Rs." suffix={`/${fields.landAreaUnit || 'Sqft'}`} />
              </Field>
              <Field label="Govt / Guideline Rate">
                <UnitInput className={inputCls} value={fields.govtLandRate} onChange={val => handleChange('govtLandRate', val)} disabled={isReadOnly} prefix="Rs." suffix={`/${fields.landAreaUnit || 'Sqft'}`} />
              </Field>
              <div className="md:col-span-2 p-3 bg-amber-50 rounded-lg border border-amber-200 flex justify-between items-center">
                <span className="text-xs font-bold text-slate-700">Calculated Land Value:</span>
                <span className="text-sm font-bold font-mono text-accent-500">Rs. {formatIndianCurrency(landValue)}</span>
              </div>
            </div>
            {renderExtraFields('section-7b')}
          </Section>
        )}

        {/* ── Section 9: Valuation Abstract ── */}
        {!isSectionHidden('section-7c') && (
          <Section id="section-7c" title={getSectionTitle("section-7c", "Valuation Abstract")} number={getSectionNumber("section-7c", isApartmentFlat ? 8 : 9)}>
            <div className="grid md:grid-cols-3 gap-4">
              <div className="p-4 bg-slate-50 rounded-xl border border-slate-200">
                <p className="text-[10px] font-black text-slate-400 uppercase tracking-wider mb-1">Fair Market Value</p>
                <p className="text-lg font-bold font-mono text-[#0f2038]">Rs. {formatIndianCurrency(totalPropertyValue)}</p>
                <p className="text-[11px] text-slate-500 mt-1 italic">{rupeesInWords(totalPropertyValue)}</p>
              </div>
              <div className="p-4 bg-blue-50 rounded-xl border border-blue-200">
                <p className="text-[10px] font-black text-blue-500 uppercase tracking-wider mb-1">Realizable Value ({fields.realizablePct || '90'}%)</p>
                <p className="text-lg font-bold font-mono text-blue-900">Rs. {formatIndianCurrency(realizableValue)}</p>
              </div>
              <div className="p-4 bg-amber-50 rounded-xl border border-amber-200">
                <p className="text-[10px] font-black text-amber-600 uppercase tracking-wider mb-1">Distress Value ({fields.distressPct || '80'}%)</p>
                <p className="text-lg font-bold font-mono text-amber-900">Rs. {formatIndianCurrency(distressValue)}</p>
              </div>
              <Field label="Marketability">
                <select className={selectCls} value={fields.marketability} onChange={e => handleChange('marketability', e.target.value)} disabled={isReadOnly}>
                  <option value="Excellent">Excellent</option>
                  <option value="Very Good">Very Good</option>
                  <option value="Good">Good</option>
                  <option value="Difficult">Difficult</option>
                </select>
              </Field>
              <Field label="Valuation Result">
                <select className={selectCls} value={fields.valuationResult} onChange={e => handleChange('valuationResult', e.target.value)} disabled={isReadOnly}>
                  <option value="Positive">Positive</option>
                  <option value="Negative">Negative</option>
                </select>
              </Field>
            </div>
            {renderExtraFields('section-9')}
          </Section>
        )}

        {/* ── Section 8: Remarks & Declaration ── */}
        {!isSectionHidden('section-8') && (
          <Section id="section-8" title={getSectionTitle("section-8", "Remarks & Declaration")} number={getSectionNumber("section-8", isApartmentFlat ? 9 : 10)}>
            <div className="grid md:grid-cols-2 gap-4">
              {!isFieldHidden('demarcation') && (
                <Field label="Demarcation">
                  <input className={inputCls} value={fields.demarcation} onChange={e => handleChange('demarcation', e.target.value)} disabled={isReadOnly} placeholder="Clear" />
                </Field>
              )}
              {!isFieldHidden('possession') && (
                <Field label="Possession">
                  <input className={inputCls} value={fields.possession} onChange={e => handleChange('possession', e.target.value)} disabled={isReadOnly} placeholder="With Owner" />
                </Field>
              )}
              {!isFieldHidden('remarks') && (
                <Field label="Remarks / Observations" span={2}>
                  <textarea className={inputCls} rows={3} value={fields.remarks} onChange={e => handleChange('remarks', e.target.value)} disabled={isReadOnly} placeholder="General observations..." />
                </Field>
              )}
            </div>
            {renderExtraFields('section-8')}

            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
              sigKey="signatureImage"
              sigClearedKey="signatureImageCleared"
              stampKey="stampImage"
              stampClearedKey="stampImageCleared"
              includeKey="includeSignatureStamp"
            />
          </Section>
        )}

        {/* ── Extra Bank-Specific Sections ── */}
        {config?.extraSections?.map(sec => (
          <Section key={sec.id} id={sec.id} title={sec.title} number={sec.number} defaultOpen={sec.defaultOpen ?? true}>
            {sec.render(fields, handleChange, isReadOnly, projectCode)}
          </Section>
        ))}

        {uploadError && (
          <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs font-semibold text-red-700">
            ⚠️ {uploadError}
          </div>
        )}

        {/* ── Section Documents ── */}
        {!isSectionHidden('section-documents') && !isSectionHidden('documents') && (
          <BaseDocumentsSection
            title={config?.fieldLabels?.['section-documents-title'] || config?.fieldLabels?.['documents-title'] || 'Documents'}
            documentImages={fields.documentImages || []}
            documentImageNames={fields.documentImageNames || []}
            isReadOnly={isReadOnly}
            uploading={uploading === 'documentImages'}
            onImageNameChange={handleDocumentRename}
            onRemoveImage={handleDocumentRemove}
            onReorderImages={handleDocumentReorder}
            onUploadImages={handleDocumentUpload}
            sectionNumber={getSectionNumber('section-documents', isApartmentFlat ? 10 : 11)}
            sectionId="section-documents"
          />
        )}

        {/* ── Section Maps & Sketches (Multi-Photo Supported) ── */}
        {!isSectionHidden('section-maps') && !isSectionHidden('maps') && (() => {
          const allExtraSections = [
            ...(config?.extraSectionsStart || []),
            ...(config?.extraSections || []),
            ...(config?.extraSectionsEnd || []),
          ];
          const hasCoordsInConfig = Boolean(
            (config?.extraFields &&
              Object.values(config.extraFields).some((fieldList) =>
                Array.isArray(fieldList) && fieldList.some((f: any) => f.key === 'latitude' || f.key === 'longitude' || f.key === 'gpsCoordinates')
              )) ||
            (allExtraSections.length > 0 &&
              allExtraSections.some((sec: any) => {
                const s = typeof sec.render === 'function' ? sec.render.toString() : '';
                return s.includes('latitude') || s.includes('longitude') || s.includes('gpsCoordinates') || s.includes('ubiLatitude');
              }))
          );
          const technicalAddress = fields.propertyAddressSite || fields.propertyAddressAsVisit || fields.propertyAddress || getFullAddress() || fields.ownerAddress || '';
          return (
            <BaseMapsSection
              title={config?.fieldLabels?.['section-maps-title'] || config?.fieldLabels?.['section-12-title'] || 'Maps'}
              locationMapImages={fields.locationMapImages || normalizeMapImages(fields.locationMapImage)}
              mouzaMapImages={fields.mouzaMapImages || normalizeMapImages(fields.mouzaMapImage)}
              sketchMapImages={fields.sketchMapImages || []}
              cadastralMapImages={fields.cadastralMapImages || normalizeMapImages(fields.cadastralMapImage)}
              bdaMapImages={fields.bdaMapImages || []}
              latitude={fields.latitude}
              longitude={fields.longitude}
              onLatitudeChange={(val) => handleChange('latitude', val)}
              onLongitudeChange={(val) => handleChange('longitude', val)}
              technicalAddress={technicalAddress}
              propertyAddress={getFullAddress() || fields.ownerAddress || ''}
              fields={fields}
              hasExternalCoordinatesField={hasCoordsInConfig}
              coordinatesSectionName="Property Details"
              isReadOnly={isReadOnly}
              uploading={uploading}
              onLocationMapUpload={(e) => handleFileUpload(e, 'locationMapImages')}
              onLocationMapRemove={(idx) => removeMapImage('locationMapImages', idx)}
              onMouzaMapUpload={(e) => handleFileUpload(e, 'mouzaMapImages')}
              onMouzaMapRemove={(idx) => removeMapImage('mouzaMapImages', idx)}
              onSketchMapUpload={(e) => handleFileUpload(e, 'sketchMapImages')}
              onSketchMapRemove={(idx) => removeMapImage('sketchMapImages', idx)}
              onCadastralMapUpload={(e) => handleFileUpload(e, 'cadastralMapImages')}
              onCadastralMapRemove={(idx) => removeMapImage('cadastralMapImages', idx)}
              onBdaMapUpload={(e) => handleFileUpload(e, 'bdaMapImages')}
              onBdaMapRemove={(idx) => removeMapImage('bdaMapImages', idx)}
              onReorderLocationMap={(newImgs) => reorderMapImage('locationMapImages', newImgs)}
              onReorderMouzaMap={(newImgs) => reorderMapImage('mouzaMapImages', newImgs)}
              onReorderSketchMap={(newImgs) => reorderMapImage('sketchMapImages', newImgs)}
              onReorderCadastralMap={(newImgs) => reorderMapImage('cadastralMapImages', newImgs)}
              onReorderBdaMap={(newImgs) => reorderMapImage('bdaMapImages', newImgs)}
              sectionNumber={getSectionNumber('section-maps', isApartmentFlat ? 11 : 12)}
              sectionId="section-maps"
              mapOrder={config?.mapOrder || ['location', 'mouza', 'sketch', 'cadastral', 'bda']}
            />
          );
        })()}

        {/* ── Section Photographs ── */}
        {!isSectionHidden('section-photographs') && !isSectionHidden('photographs') && (
          <BasePhotographsSection
            title={config?.fieldLabels?.['section-photographs-title'] || config?.fieldLabels?.['section-11-title'] || 'Photographs'}
            propertyImages={fields.propertyImages || []}
            propertyImageNames={fields.propertyImageNames || []}
            isReadOnly={isReadOnly}
            uploading={uploading === 'propertyImages'}
            bucketCount={bucketImages?.length || 0}
            onImageNameChange={(idx, name) => {
              const updatedNames = [...(fields.propertyImageNames || [])];
              while (updatedNames.length <= idx) {
                updatedNames.push('');
              }
              updatedNames[idx] = name;
              handleChange('propertyImageNames', updatedNames);
            }}
            onRemoveImage={removeImage}
            onReorderImages={(newImages, newNames) => {
              handleChange('propertyImages', newImages);
              handleChange('propertyImageNames', newNames);
            }}
            onUploadImages={(e) => handleFileUpload(e, 'propertyImages')}
            onOpenBucketPicker={openBucketPicker}
            sectionNumber={getSectionNumber('section-photographs', isApartmentFlat ? 12 : 13)}
            sectionId="section-photographs"
          />
        )}

        {/* ── Extra Bank-Specific Sections (End) ── */}
        {config?.extraSectionsEnd?.map(sec => (
          <Section key={sec.id} id={sec.id} title={sec.title} number={sec.number} defaultOpen={sec.defaultOpen ?? true}>
            {sec.render(fields, handleChange, isReadOnly, projectCode)}
          </Section>
        ))}

        {/* ── Section 14 / 15: Annexures ── */}
        {!isSectionHidden(`section-${isApartmentFlat ? 14 : 15}`) && !isSectionHidden('annexures') && (() => {
          // BOB-specific annexure mode mapping
          const isBOB = config?.bankId === 'BANK OF BARODA';
          const bobModeToggles = isBOB ? [
            { stateKey: 'bobBuildingValuationMode', categoryKey: 'grid-valuation', label: 'Details of Valuation' },
            { stateKey: 'bobAmenitiesMode', categoryKey: 'grid-amenities', label: 'Part D (Amenities)' },
            { stateKey: 'bobMiscMode', categoryKey: 'grid-misc', label: 'Part E (Miscellaneous)' },
            { stateKey: 'bobServicesMode', categoryKey: 'grid-services', label: 'Part F (Services)' },
            { stateKey: 'bobAbstractMode', categoryKey: 'grid-abstract', label: 'Total Abstract' },
          ] : [];
          const bobPendingUploads = bobModeToggles
            .filter(t => fields[t.stateKey] === 'annexure')
            .map(t => ({ key: t.categoryKey, label: t.label }));
          const bobCategoryOptions = isBOB ? [
            { value: 'general', label: 'General Annexure / Schedule' },
            { value: 'grid-valuation', label: 'Grid: Details of Valuation' },
            { value: 'grid-amenities', label: 'Grid: Part D (Amenities)' },
            { value: 'grid-misc', label: 'Grid: Part E (Miscellaneous)' },
            { value: 'grid-services', label: 'Grid: Part F (Services)' },
            { value: 'grid-abstract', label: 'Grid: Total Abstract' },
          ] : undefined;

          return (
            <BaseAnnexureSection
              title={config?.fieldLabels?.['annexures-title'] || 'Annexures & Schedules'}
              annexures={fields.annexures || []}
              isReadOnly={isReadOnly}
              uploading={uploading}
              onAddAnnexure={addAnnexure}
              onRemoveAnnexure={removeAnnexure}
              onUpdateTitle={updateAnnexureTitle}
              onUploadExcel={handleAnnexureUpload}
              onRemoveFile={removeAnnexureFile}
              sectionNumber={getSectionNumber(`section-${isApartmentFlat ? 14 : 15}`, isBOB ? 13 : (isApartmentFlat ? 14 : 15))}
              sectionId="annexures"
              pendingUploads={bobPendingUploads.length > 0 ? bobPendingUploads : undefined}
              onUpdateCategory={isBOB ? updateAnnexureCategory : undefined}
              categoryOptions={bobCategoryOptions}
            />
          );
        })()}

        {/* ── Action Buttons Footer ── */}
        <div className="p-3 sm:p-4 bg-[#556B2F] border-2 border-[#3F5021] rounded-2xl shadow-xl flex flex-wrap items-center justify-between gap-3 sticky bottom-3 z-30">
          {status === 'MANAGER_REVIEW' && userRole === 'REPORT_EMPLOYEE' && (
            <div className="w-full flex flex-col sm:flex-row sm:items-center justify-between gap-4 p-4 rounded-xl bg-blue-50 border border-blue-200 text-blue-800 font-semibold mb-2">
              <span>⏳ Currently Under Manager Review.</span>
              <button
                type="button"
                onClick={handleCancelSubmission}
                disabled={loading}
                className="px-4 py-2 bg-red-100 text-red-700 hover:bg-red-200 rounded-lg text-xs font-bold transition-colors"
              >
                ↩️ Cancel Submission (Pull back to Draft)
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
                  type="button"
                  onClick={handleSaveDraft}
                  disabled={loading}
                  className="px-6 py-2.5 rounded-full bg-white border-2 border-accent-500 text-accent-500 font-bold text-sm hover:bg-amber-50 transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm"
                >
                  {loading ? '⏳ Saving...' : '💾 Save Draft'}
                </button>
                {userRole === 'REPORT_EMPLOYEE' && (
                  <button
                    type="button"
                    onClick={handleSubmit}
                    disabled={loading}
                    className="px-6 py-2.5 rounded-full bg-[#1e3a5f] text-white font-bold text-sm hover:bg-[#0f2038] shadow-md hover:shadow-lg transition-all disabled:opacity-50 flex items-center gap-2"
                  >
                    {loading ? '⏳ Submitting...' : '📤 Submit to Manager'}
                  </button>
                )}
              </>
            )}

            <button
              type="button"
              onClick={handlePreviewPDF}
              disabled={loading}
              className="px-6 py-2.5 rounded-full bg-white border border-gray-300 text-gray-800 font-bold text-sm hover:bg-gray-100 transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm"
            >
              👁️ Preview PDF
            </button>

            <button
              type="button"
              onClick={handleDownloadPDF}
              disabled={loading}
              className="px-6 py-2.5 rounded-full bg-white border border-gray-300 text-gray-800 font-bold text-sm hover:bg-gray-100 transition-all disabled:opacity-50 flex items-center gap-2 shadow-sm"
            >
              📥 Download PDF
            </button>

            {status === 'MANAGER_REVIEW' && isManagerOrOwner && (
              <>
                <button
                  type="button"
                  onClick={handleReworkClick}
                  disabled={loading}
                  className="px-6 py-2.5 rounded-full border-2 border-red-500 text-red-600 font-bold text-sm hover:bg-red-50 transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  ❌ Send for Rework
                </button>
                <button
                  type="button"
                  onClick={handleFinalize}
                  disabled={loading}
                  className="px-6 py-2.5 rounded-full bg-green-600 text-white font-bold text-sm hover:bg-green-700 shadow-md hover:shadow-lg transition-all disabled:opacity-50 flex items-center gap-2"
                >
                  ✅ Finalize & Share to Client
                </button>
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Floating Navigator ── */}
      <FloatingNavigator
        sections={
          config?.navSections || [
            ...(config?.extraSectionsStart || []).map((es, idx) => ({ id: es.id || `extra-section-start-${idx}`, title: es.title })),
            { id: 'section-1', title: 'General Details' },
            { id: 'section-2', title: 'Locality Details' },
            { id: 'section-3', title: 'Property Details' },
            { id: 'section-4', title: 'Subject Property' },
            { id: 'section-5', title: 'Structural Details' },
            { id: 'section-6', title: 'Plan Approvals' },
            { id: 'section-7', title: 'Area Valuation' },
            ...(isApartmentFlat ? [] : [{ id: 'section-8', title: 'Land Valuation' }]),
            { id: `section-${isApartmentFlat ? 8 : 9}`, title: 'Valuation Abstract' },
            { id: `section-${isApartmentFlat ? 9 : 10}`, title: 'Remarks' },
            { id: `section-${isApartmentFlat ? 10 : 11}`, title: 'Certificate' },
            ...(config?.extraSections || []).map((es, idx) => ({ id: es.id || `extra-section-${idx}`, title: es.title })),
            { id: 'section-documents', title: 'Documents' },
            { id: 'section-maps', title: 'Maps' },
            { id: 'section-photographs', title: 'Photographs' },
            ...(config?.extraSectionsEnd || []).map((es, idx) => ({ id: es.id || `extra-section-end-${idx}`, title: es.title })),
            { id: `section-${isApartmentFlat ? 14 : 15}`, title: 'Annexures' },
          ]
        }
      />

      {/* ── Rework Modal ── */}
      {showReworkModal && (
        <div className="fixed inset-0 z-100 flex items-center justify-center bg-black/50 backdrop-blur-sm p-4">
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
                className="w-full min-h-37.5 p-4 text-sm rounded-xl border border-[#dee2e6] bg-[#f8f9fa] focus:outline-none focus:ring-2 focus:ring-red-500/30 focus:border-red-500 resize-y"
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

      {/* ── Bucket Picker Modal ── */}
      <BasePhotoBucketModal
        isOpen={bucketPickerOpen}
        bucketImages={localBucketImages}
        mode="propertyImages"
        onClose={() => setBucketPickerOpen(false)}
        onConfirm={handleBucketConfirm}
        onDeleteImage={handleDeleteBucketImage}
      />
    </div>
  );
}
