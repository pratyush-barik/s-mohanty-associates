/**
 * bank-fields.ts — Shared field interfaces and configuration types
 * for the Bank/FIS Report Builder system.
 *
 * BaseReportFields contains the ~50 core fields shared by all bank reports
 * (extracted from GeneralReportBuilder's ReportFields interface).
 *
 * BankConfig is the delta configuration interface — each bank defines
 * only what differs from the GeneralReportBuilder defaults.
 */

import type { ReactNode } from 'react';
export { decodeHtmlEntities, decodeHtmlEntitiesDeep } from './html-entities';

// ─── Floor Row (shared across all bank builders) ────────────────────
export interface FloorRow {
  id: string;
  name: string;
  area: string;
  rate: string;
  yearBuilt: string;
  lifeYears: string;
  ageYears: string;
  depreciationPct: string;
}

// ─── Annexure Item (shared) ──────────────────────────────────────────
export interface AnnexureItem {
  id: string;
  label: string;
  title?: string;
  category?: string; // 'general' | 'grid-valuation' | 'grid-amenities' | 'grid-misc' | 'grid-services' | 'grid-abstract'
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

/**
 * Ensures annexures are always arranged and labeled strictly in priority order:
 * 1. Technical / Location Annexure (if enabled & present) -> gets Annexure A (1)
 * 2. Legal / Documentation Annexure (if enabled & present) -> gets Annexure B (2) [or A if no technical]
 * 3. All other custom / uploaded Annexures in sequence -> get subsequent letters (Annexure C, D...) (3+)
 */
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

// ─── Base Report Fields (identical to GeneralReportBuilder's ReportFields) ──

export interface ClixLegalDoc {
  id: string;
  docName: string;
  docNameCustom: string;
  docNameNA: boolean;
  status: string;
  statusCustom: string;
}

export interface ClixAccFloor {
  id: string;
  label: string;
  description: string;
  isNA: boolean;
}

export interface BaseReportFields {
  // Clix Capital
  clixReportType?: string;
  clixLoanType?: string;
  clixApplicationNo?: string;
  clixCollateralId?: string;
  clixBorrowerName?: string;
  clixBorrowerContactNo?: string;
  clixBorrowerRepName?: string;
  clixBorrowerRepContactNo?: string;
  clixRmName?: string;
  clixRmContactNo?: string;
  clixRepSameAsBorrower?: boolean;
  clixPropertyAddressInitiation?: string;
  clixPropertyAddressSite?: string;
  clixPropertyAddressSiteEdit?: boolean;
  clixPropertyAddressDocs?: string;
  clixPropertyAddressDocsEdit?: boolean;
  clixNearestLandmark?: string;
  clixCity?: string;
  clixState?: string;
  clixPinCode?: string;
  clixStateCustom?: string;
  clixContactPersonNameNA?: boolean;
  clixContactPersonNameEdit?: boolean;
  clixContactPersonName?: string;
  clixContactPersonMobileNoNA?: boolean;
  clixContactPersonMobileNoEdit?: boolean;
  clixContactPersonMobileNo?: string;
  clixRelationshipWithCustomer?: string;
  clixRelationshipWithCustomerCustom?: string;
  clixIdProofDetailsNA?: boolean;
  clixIdProofDetails?: string;
  clixPropertyIdentifiedThroughNA?: boolean;
  clixAccFloors?: ClixAccFloor[];
  clixLegalDocs?: ClixLegalDoc[];
  clixPropertyIdentifiedThrough?: string;

  clixCityCustom?: string;
  clixNearestLandmarkNA?: boolean;
  clixRmContactNoNA?: boolean;
  clixRmNameNA?: boolean;
  clixBorrowerRepContactNoEdit?: boolean;
  clixBorrowerRepContactNoNA?: boolean;
  clixBorrowerRepNameEdit?: boolean;
  clixBorrowerRepNameNA?: boolean;
  clixBorrowerContactNoNA?: boolean;
  clixCollateralIdNA?: boolean;
  clixApplicationNoNA?: boolean;
  clixReportTypeCustom?: string;



  // Section 1 – General Details
  propertyType: string;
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
  purpose?: string;

  // Section 2 – Surrounding Locality Details
  wardNo: string;
  vicinity: string;
  classOfLocality: string;
  approachRoadWidth: string;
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
  additionalAmenities: string;
  legalStatus: string;

  // Section 4 – Subject Property Details
  premisesType: string;
  occupiedBy: string;
  isPropertyRented: string;
  rentedOccupants: string;
  propertyTaxation: string;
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

  // Section 7 – Floor-wise Area & Building Valuation
  floors: FloorRow[];
  floorAreaUnit: string;

  // Section 8 – Land Valuation
  landArea: string;
  landAreaUnit: string;
  landRatePerUnit: string;
  govtLandRate: string;
  recommendedRateBasis: string;
  buaAsPerApprovals: string;

  // Valuation extras
  marketability: string;
  valuationResult: string;
  replacementCost: string;
  deviations: string;

  // Abstract
  realizablePct: string;
  distressPct: string;
  guidelineValue: string;

  // Remarks & Declaration
  demarcation: string;
  possession: string;
  remarks: string;
  representativeName: string;
  representativeFatherName: string;

  // Photos & Maps
  propertyImages: string[];
  propertyImageNames: string[];
  sketchMapImages: string[];
  locationMapImage: string;
  locationMapImages: string[];
  mouzaMapImage?: string;
  mouzaMapImages?: string[];
  cadastralMapImage?: string;
  cadastralMapImages?: string[];
  bdaMapImages?: string[];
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
  annexureRef: string;
  annexureRefShowAlso: boolean;
  legalAnnexureEnabled: boolean;
  legalAnnexureRef: string;
  legalAnnexureRefShowAlso: boolean;
  annexures: AnnexureItem[];

  // Allow bank-specific extra fields
  [key: string]: any;
}

// ─── Extra Field Config ──────────────────────────────────────────────
export interface ExtraFieldConfig {
  /** Unique field key — stored in the report JSON data */
  key: string;
  /** Display label in the form */
  label: string;
  /** Field type (defaults to 'text') */
  type?: 'text' | 'textarea' | 'select' | 'multiselect' | 'date' | 'number' | 'yesno' | 'heading' | 'fieldset' | 'table' | 'yearPicker';
  /** Options for select-type fields */
  options?: string[];
  /** Default value */
  default?: string;
  /** Dynamic default value mapped from a base field key */
  dynamicDefaultField?: string;
  /** Make the field read-only */
  readOnly?: boolean;
  /** Span 2 columns in the grid */
  span?: 1 | 2;
  /** Color theme for fieldset */

  color?: 'blue' | 'red' | 'green';

  /** For fieldset: Nested fields */

  fields?: ExtraFieldConfig[];
  /** For table: Header for the first column containing row labels */
  firstColumnHeader?: string;
  /** For table: Subsequent column headers */
  columns?: string[];
  /** For table: Optional field row above the column headers */
  tableTopField?: { key: string; label: string; default?: string };
  /** For table: Whether to hide column headers */
  hideHeaders?: boolean;
  /** For table: Row definitions */
  rows?: {
    label?: string;
    dynamicLabelTemplate?: string;
    fields: { key?: string; isLabel?: boolean; label?: string; colSpan?: number; placeholder?: string; default?: string; type?: 'text' | 'select' | 'yesno'; options?: string[]; inputType?: 'number' | 'text'; readOnly?: boolean; editToggle?: boolean; computedSumOf?: string[]; computedWordsOf?: string; computedPercentOf?: { percentField: string; totalField: string } }[];
  }[];

  /** Inline positioning hint: render this field in a 2-col inline pair */
  inline?: 'left' | 'right';
  /** For yearPicker: constrain min year based on another year field's value */
  constrainedByYear?: string;
  /** Make this field conditionally visible based on the value of another field */
  dependsOn?: { field: string; value: string };
}

// ─── Section Config ──────────────────────────────────────────────────
export interface SectionConfig {
  /** Unique section ID */
  id: string;
  /** Display title in the section header */
  title: string;
  /** Section number displayed in the accordion badge */
  number?: number | string;
  /** Whether the section is initially open */
  defaultOpen?: boolean;
  /** Render function for the section contents */
  render: (
    fields: BaseReportFields,
    handleChange: (key: string, value: any) => void,
    isReadOnly: boolean,
    projectCode?: string,
  ) => ReactNode;
}

// ─── Validation Rule ─────────────────────────────────────────────────
export interface ValidationRule {
  /** Field key to validate */
  field: string;
  /** Error message to show */
  message: string;
  /** Validation type */
  type: 'required' | 'minLength' | 'pattern';
  /** Value for minLength or pattern */
  value?: number | string;
}

// ─── Bank Config (Delta from General) ────────────────────────────────
/**
 * BankConfig defines ONLY what differs from the default GeneralReportBuilder.
 * Omit any property to use General defaults.
 */
export interface BankConfig {
  // ── Identity (always required) ──
  /** Internal ID for specific overrides (e.g., 'bank-of-baroda') */
  id?: string;
  /** Bank name key — matches organisationTemplate value (e.g. 'ADITYA BIRLA CAPITAL LTD') */
  bankId: string;
  /** Sub-template key — matches organisationSubTemplate value (e.g. 'STSL') */
  subTemplateId: string;
  /** Human-readable display name (e.g. 'Aditya Birla Capital – STSL') */
  displayName: string;
  /** Custom map order */
  mapOrder?: ("location" | "mouza" | "sketch" | "cadastral" | "bda")[];

  // ── Form Delta (all optional) ──
  /** Label overrides: base field key → new label text */
  fieldLabels?: Record<string, string>;
  /** Default value overrides merged into the base defaults */
  defaultValues?: Partial<BaseReportFields>;
  /** Derives initial field values dynamically from the project Subject on new/unsaved drafts */
  getSubjectDefaults?: (subject: string, saved: Record<string, any>) => Record<string, any>;
  /** Extra fields injected into existing sections: sectionId → field configs */
  extraFields?: Record<string, ExtraFieldConfig[]>;
  /** Entirely new sections added to the form */
  extraSectionsStart?: SectionConfig[];
  /** Entirely new sections added to the form */
  extraSections?: SectionConfig[];
  /** Entirely new sections added to the VERY END of the form (after Maps) */
  extraSectionsEnd?: SectionConfig[];
  /** Custom Nav Sections for FloatingNavigator */
  navSections?: { id: string; title: string; shortName?: string }[];
  /** Hidden base fields for this bank */
  hiddenFields?: string[];
  /** Hidden base sections for this bank */
  hiddenSections?: string[];
  /** Section number overrides: sectionId -> number or string */
  sectionNumbers?: Record<string, number | string>;
  /** Hide the default Declaration and Valuation Certificate sections at the end of the PDF */
  hideDefaultDeclarationAndCertificate?: boolean;
  /** Bank-specific validation rules added on top of base validation */
  validationRules?: ValidationRule[];

  // ── PDF Delta (optional) ──
  /** Factory function returning a bank-specific PDF renderer.
   *  If omitted, the default PDFGeneralRenderer is used. */
  getPDFRenderer?: (fields: any, projectCode?: string) => any; // Returns a PDFBankRenderer or PDFGeneralRenderer
  /** Complete custom PDF generator for templates with specialized layouts (e.g. Aditya Birla MLAP) */
  generateCustomPDF?: (
    fields: any,
    letterheadBytes: Uint8Array | null,
    imageResults: (Uint8Array | null)[],
    fmtDate: (d: string) => string
  ) => Promise<Uint8Array>;
}

export interface ReportPrefillClassification {
  purpose?: string;
  propertyType?: string;
  serviceType?: string;
  subjectType?: string;
}

const LEGACY_SERVICE_IDS = new Set([
  'mortgage_loan',
  'banking_services',
  'sarfaesi_recovery',
  'land_valuation',
  'building_valuation',
  'project_construction',
  'corporate_assets',
  'ibc_insolvency',
  'development_investment',
  'government_statutory',
  'specialized_property',
  'market_research',
  'customized_valuation',
]);

const LEGACY_CLASSIFICATION_STUBS = new Set([
  'valuation report builder',
  'mortgage_and_loan_security_valuation',
  'home_loan_valuation',
  'desktop / post disbursal valuation',
  'land & building / hl-lap-sme',
  'bungalow / individual house / resale',
  'agri-commerce & land',
  'flat & apartment',
  'land & building',
  'standard valuation / npa / retail & commercial housing',
  'housing loan / loan against property (lap)',
  'affordable housing / msme finance',
  'technical valuation with schedule i construction details',
  'sme / business loan group valuation',
  'self construction / hel / hil valuation',
  'immovable property valuation',
]);

const isStubOrEmpty = (val?: string | null): boolean => {
  const s = (val || '').trim();
  if (!s) return true;
  const low = s.toLowerCase();
  return LEGACY_SERVICE_IDS.has(low) || LEGACY_CLASSIFICATION_STUBS.has(low);
};

/**
 * Resolves the report header "Service" badge uniformly to match ManualCaseForm's
 * "Services Offered" (prefill.purpose, e.g. "Home Loan Valuation").
 */
export function resolveReportService(
  prefill?: ReportPrefillClassification | null,
  initialFields?: Record<string, any> | null
): string {
  const preService = (prefill?.purpose || '').trim();
  const preCategory = (prefill?.propertyType || '').trim();
  const savedService = typeof initialFields?.serviceType === 'string' ? initialFields.serviceType.trim() : '';

  const isLegacySwapped =
    Boolean(preService) &&
    Boolean(savedService) &&
    savedService.toLowerCase() !== preService.toLowerCase() &&
    (LEGACY_SERVICE_IDS.has(savedService.toLowerCase()) ||
      (Boolean(preCategory) && savedService.toLowerCase() === preCategory.toLowerCase()));

  if (savedService && !isStubOrEmpty(savedService) && !isLegacySwapped) {
    return savedService;
  }
  if (preService) return preService;
  const preLegacy = (prefill?.serviceType || '').trim();
  if (preLegacy && !isStubOrEmpty(preLegacy)) return preLegacy;
  return savedService && !isStubOrEmpty(savedService) ? savedService : '';
}

/**
 * Resolves the report header "Subject" badge uniformly to match ManualCaseForm's
 * "Service Category" (prefill.propertyType, e.g. "Mortgage & Loan Security Valuation").
 */
export function resolveReportSubject(
  prefill?: ReportPrefillClassification | null,
  initialFields?: Record<string, any> | null
): string {
  const preService = (prefill?.purpose || '').trim();
  const preCategory = (prefill?.propertyType || '').trim();
  const savedSubject = typeof initialFields?.subjectType === 'string' ? initialFields.subjectType.trim() : '';

  const isLegacySwapped =
    Boolean(preCategory) &&
    Boolean(savedSubject) &&
    savedSubject.toLowerCase() !== preCategory.toLowerCase() &&
    Boolean(preService) &&
    savedSubject.toLowerCase() === preService.toLowerCase();

  if (savedSubject && !isStubOrEmpty(savedSubject) && !isLegacySwapped) {
    return savedSubject;
  }
  if (preCategory) return preCategory;
  const preLegacy = (prefill?.subjectType || '').trim();
  if (preLegacy && !isStubOrEmpty(preLegacy)) return preLegacy;
  return savedSubject && !isStubOrEmpty(savedSubject) ? savedSubject : '';
}

/**
 * Derives an initial Purpose field value verbatim from the project's Subject,
 * preserving saved values (including intentional empty strings) on existing drafts.
 */
export function resolveInitialPurposeValue(
  savedValue: unknown,
  prefill?: ReportPrefillClassification | null,
  initialFields?: Record<string, any> | null
): string {
  if (savedValue !== undefined && savedValue !== null) {
    return String(savedValue);
  }
  return resolveReportSubject(prefill, initialFields);
}

/**
 * Normalizes a map image field that might be stored as a single string (legacy) or an array of strings (multi-photo).
 * Always returns a clean array of non-empty URLs.
 */
export function normalizeMapImages(val: string | string[] | undefined | null): string[] {
  if (!val) return [];
  if (Array.isArray(val)) {
    return val.filter(item => typeof item === 'string' && item.trim().length > 0);
  }
  if (typeof val === 'string' && val.trim().length > 0) {
    return [val.trim()];
  }
  return [];
}

