'use client';

import {
  parseSafeFloat,
  sanitizePositiveFloat,
  extractDecimalFromLegacy,
  sumDecimals,
  multiplyExactDecimals,
  calculatePercentageValue,
} from '@/lib/bank-input-constraints';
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

const SMFG_SANCTION_SUBFIELDS = [
  { key: 'sanctionPlanNo', naKey: 'sanctionPlanNoNA', label: 'Plan no.', placeholder: 'e.g. Plan / Approval No.' },
  { key: 'sanctionPlanStructure', naKey: 'sanctionPlanStructureNA', label: 'Structure :', placeholder: 'e.g. RCC / GF' },
  { key: 'sanctionPlanAuthority', naKey: 'sanctionPlanAuthorityNA', label: 'Authority:', placeholder: 'e.g. BDA / BMC / GP' },
  { key: 'sanctionPlanArea', naKey: 'sanctionPlanAreaNA', label: 'Area:', placeholder: 'e.g. 1200 Sq.ft.' },
] as const;

const SMFG_PROPERTY_DOCS_OPTIONS = [
  'Copy of Sale Deed',
  'ROR',
  'Sketch map',
  'Sanctioned Plan',
  'EC',
  'Tax Receipt',
] as const;

const SMFG_CONSTRUCTION_COMPLIANCE_OPTIONS = [
  'Approved Building Plan',
  'Bye Laws',
  'Deviated',
] as const;

const SMFG_PERMISSIBLE_USAGE_OPTIONS = [
  'Residential',
  'Commercial',
  'Industrial',
  'Mixed',
  'Master Plan not Publish',
] as const;

const SMFG_BOUNDARY_DIRECTIONS = [
  { id: 'east', label: 'EAST' },
  { id: 'west', label: 'WEST' },
  { id: 'north', label: 'NORTH' },
  { id: 'south', label: 'SOUTH' },
] as const;

const SMFG_BOUNDARY_ROWS = [
  {
    id: 'doc',
    label: 'As per Documents',
    rowNaKey: 'boundaryDocRowNA',
    cells: {
      east: 'boundaryEastDoc',
      west: 'boundaryWestDoc',
      north: 'boundaryNorthDoc',
      south: 'boundarySouthDoc',
    },
  },
  {
    id: 'sketch',
    label: 'As per Sketch map',
    rowNaKey: 'boundarySketchRowNA',
    cells: {
      east: 'boundaryEastSketch',
      west: 'boundaryWestSketch',
      north: 'boundaryNorthSketch',
      south: 'boundarySouthSketch',
    },
  },
  {
    id: 'site',
    label: 'At site',
    rowNaKey: 'boundarySiteRowNA',
    cells: {
      east: 'boundaryEastSite',
      west: 'boundaryWestSite',
      north: 'boundaryNorthSite',
      south: 'boundarySouthSite',
    },
  },
] as const;

const SMFG_OCCUPANT_RELATION_OPTIONS = [
  'Customer',
  'Self',
  'Tenant',
  'Family Member',
] as const;

const SMFG_STRUCTURE_TYPE_OPTIONS = ['RCC', 'Load Bearing', 'MIS'] as const;

const SMFG_PLOT_AREA_UNITS = ['sqft', 'sqyds', 'Decs', 'Acre'] as const;

const SMFG_NO_OF_FLOORS_OPTIONS = ['GF', 'G+1', 'G+2', 'G+3', 'G+4'] as const;

const SMFG_FLOOR_VALUED_OPTIONS = [
  'GF',
  '1st Floor',
  '2nd Floor',
  'Entire Building',
] as const;

const SMFG_LOCALITY_TYPE_OPTIONS = [
  'Residential',
  'Commercial',
  'Industrial',
  'Mixed',
] as const;

const SMFG_LOCALITY_CLASS_OPTIONS = [
  'High class',
  'Upper Middle class',
  'Middle class',
  'Low class',
] as const;

const SMFG_BASIC_AMENITIES_OPTIONS = [
  'Water',
  'Sewer',
  'Electrical',
  'Road',
] as const;

const SMFG_FLOOR_AREA_COLS = [
  { id: 'Base', label: 'Base.' },
  { id: 'Stilt', label: 'Stilt' },
  { id: 'Ground', label: 'Ground' },
  { id: 'First', label: 'First' },
  { id: 'Second', label: 'Second' },
  { id: 'Third', label: 'Third/above' },
] as const;

const SMFG_FLOOR_AREA_ROWS = [
  { id: 'actual', label: 'Actual BUA', prefix: 'actualBua' },
  { id: 'permissible', label: 'Permissible', prefix: 'permissibleBua' },
  { id: 'extra', label: 'Extra Coverage (in %)', prefix: 'extraCoverage' },
] as const;

const SMFG_AMENITY_FIELDS = [
  { key: 'amenityCarParking', naKey: 'amenityCarParkingNA', label: 'Car Parking' },
  { key: 'amenityPlc', naKey: 'amenityPlcNA', label: 'PLC' },
  { key: 'amenityIdc', naKey: 'amenityIdcNA', label: 'IDC' },
  { key: 'amenityEdc', naKey: 'amenityEdcNA', label: 'EDC' },
  { key: 'amenityPowerBackup', naKey: 'amenityPowerBackupNA', label: 'Power Backup' },
  { key: 'amenityClub', naKey: 'amenityClubNA', label: 'Club Membership' },
  { key: 'amenityOther', naKey: 'amenityOtherNA', label: 'Other' },
] as const;

const SMFG_SEISMIC_ZONES = ['I', 'II', 'III', 'IV', 'V'] as const;

const SMFG_FOOTING_TYPE_OPTIONS = [
  'Independent Footing',
  'Raft footing',
  'Pile footing',
] as const;

const SMFG_ROOF_TYPE_OPTIONS = [
  'RCC',
  'RCC slab',
  'AC roofing',
  'T-Iron Stone Slab',
  'Tin shed',
  'Wooden grinder',
] as const;

const SMFG_MASONRY_TYPE_OPTIONS = ['Brick', 'Stone', 'Concrete'] as const;

const SMFG_SOIL_TYPE_OPTIONS = [
  'BC',
  'Granullar',
  'Hard rock',
  'Red soil',
] as const;

const SMFG_FLOOR_USAGE_OPTIONS = [
  'Residential',
  'Commercial',
  'Industrial',
  'Mixed',
  'Vacant',
] as const;

const SMFG_FLOORWISE_ROW_LABELS = [
  'Basement',
  'Ground',
  'First',
  'Second',
  'Third',
  '4th/above',
] as const;

interface SMFGFloorwiseUsageRow {
  floor: string;
  rowNA?: boolean;
  usage: string;
  usageNA?: boolean;
  units: string;
  unitsNA?: boolean;
  tenantedYear: string;
  tenantedYearNA?: boolean;
  rentalAssessment: string;
  rentalAssessmentNA?: boolean;
}

const DEFAULT_SMFG_FLOORWISE_ROWS: SMFGFloorwiseUsageRow[] = [
  { floor: 'Basement', usage: 'NA', units: '', tenantedYear: '', rentalAssessment: '' },
  { floor: 'Ground', usage: 'Residential', units: '', tenantedYear: 'Self', rentalAssessment: 'NA' },
  { floor: 'First', usage: 'NA', units: '', tenantedYear: 'NA', rentalAssessment: 'NA' },
  { floor: 'Second', usage: 'NA', units: '', tenantedYear: 'NA', rentalAssessment: 'NA' },
  { floor: 'Third', usage: 'NA', units: '', tenantedYear: '', rentalAssessment: '' },
  { floor: '4th/above', usage: 'NA', units: '', tenantedYear: '', rentalAssessment: '' },
];

const normalizeSMFGFloorwiseUsageRows = (rawRows: unknown): SMFGFloorwiseUsageRow[] => {
  const srcList = Array.isArray(rawRows) ? rawRows : [];
  return SMFG_FLOORWISE_ROW_LABELS.map((label, idx) => {
    const found =
      (srcList.find(
        (r): r is Partial<SMFGFloorwiseUsageRow> =>
          Boolean(
            r &&
              typeof r === 'object' &&
              String((r as Partial<SMFGFloorwiseUsageRow>).floor ?? '').trim().toLowerCase() ===
                label.toLowerCase()
          )
      ) ??
        (srcList[idx] && typeof srcList[idx] === 'object'
          ? (srcList[idx] as Partial<SMFGFloorwiseUsageRow>)
          : undefined) ??
        DEFAULT_SMFG_FLOORWISE_ROWS[idx]);

    const usageNA =
      found.usageNA !== undefined
        ? Boolean(found.usageNA)
        : /^n\/?a$/i.test(String(found.usage ?? '').trim());
    const unitsNA =
      found.unitsNA !== undefined
        ? Boolean(found.unitsNA)
        : /^n\/?a$/i.test(String(found.units ?? '').trim());
    const tenantedYearNA =
      found.tenantedYearNA !== undefined
        ? Boolean(found.tenantedYearNA)
        : /^n\/?a$/i.test(String(found.tenantedYear ?? '').trim());
    const rentalAssessmentNA =
      found.rentalAssessmentNA !== undefined
        ? Boolean(found.rentalAssessmentNA)
        : /^n\/?a$/i.test(String(found.rentalAssessment ?? '').trim());

    const rowNA =
      found.rowNA !== undefined
        ? Boolean(found.rowNA)
        : usageNA && unitsNA && tenantedYearNA && rentalAssessmentNA;

    return {
      floor: label,
      rowNA,
      usageNA: rowNA || usageNA,
      usage: rowNA || usageNA ? 'NA' : String(found.usage ?? ''),
      unitsNA: rowNA || unitsNA,
      units: rowNA || unitsNA ? 'NA' : String(found.units ?? ''),
      tenantedYearNA: rowNA || tenantedYearNA,
      tenantedYear: rowNA || tenantedYearNA ? 'NA' : String(found.tenantedYear ?? ''),
      rentalAssessmentNA: rowNA || rentalAssessmentNA,
      rentalAssessment:
        rowNA || rentalAssessmentNA ? 'NA' : String(found.rentalAssessment ?? ''),
    };
  });
};

const SMFG_SIMPLE_NA_FIELD_PAIRS = [
  ['structureType', 'structureTypeNA'],
  ['noOfFloors', 'noOfFloorsNA'],
  ['floorValued', 'floorValuedNA'],
  ['unitsPerFloor', 'unitsPerFloorNA'],
  ['liftsCount', 'liftsCountNA'],
  ['unitRooms', 'unitRoomsNA'],
  ['sbuaPermissible', 'sbuaPermissibleNA'],
  ['carpetArea', 'carpetAreaNA'],
  ['viewRemarks', 'viewRemarksNA'],
  ['constructionQuality', 'constructionQualityNA'],
  ['interiorsExteriors', 'interiorsExteriorsNA'],
  ['propertyAge', 'propertyAgeNA'],
  ['electricityMeterNo', 'electricityMeterNoNA'],
  ['saleableArea', 'saleableAreaNA'],
  ['compositeExtraCoverage', 'compositeExtraCoverageNA'],
  ['constRate', 'constRateNA'],
  ['stageOfConstruction', 'stageOfConstructionNA'],
  ['recommendedPercent', 'recommendedPercentNA'],
  ['circleRate', 'circleRateNA'],
  ['approxRentals', 'approxRentalsNA'],
  ['footingType', 'footingTypeNA'],
  ['roofType', 'roofTypeNA'],
  ['masonryType', 'masonryTypeNA'],
  ['soilType', 'soilTypeNA'],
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

const computeSMFGNumericSum = (
  entries: Array<{ value: unknown; isNA?: unknown }>
): string => {
  const nums = entries
    .filter(item => !item.isNA && !/^n\/?a$/i.test(String(item.value ?? '').trim()))
    .map(item => extractDecimalFromLegacy(String(item.value ?? '')))
    .filter(Boolean);
  if (nums.length === 0) return '';
  return String(sumDecimals(nums));
};

const computeSMFGProductAmount = (
  a: unknown,
  b: unknown,
  aNA?: unknown,
  bNA?: unknown
): string => {
  if (aNA || bNA) return '';
  const sa = extractDecimalFromLegacy(String(a ?? ''));
  const sb = extractDecimalFromLegacy(String(b ?? ''));
  if (!sa || !sb) return '';
  return String(Math.round(multiplyExactDecimals(sa, sb)));
};

const computeSMFGBuildingTotal = (
  constAmount: unknown,
  recPercent: unknown,
  recPercentNA?: unknown
): string => {
  const amtStr = extractDecimalFromLegacy(String(constAmount ?? ''));
  if (!amtStr) return '';
  if (recPercentNA || /^n\/?a$/i.test(String(recPercent ?? '').trim())) {
    return String(Math.round(parseSafeFloat(amtStr)));
  }
  const pctStr = extractDecimalFromLegacy(String(recPercent ?? ''));
  if (!pctStr) return '';
  return String(calculatePercentageValue(amtStr, pctStr));
};

const computeSMFGMarketValueTotal = (
  landAmount: unknown,
  totalBuildingValue: unknown,
  totalAmenitiesCharges: unknown
): string => {
  const parts = [landAmount, totalBuildingValue, totalAmenitiesCharges]
    .map(v => extractDecimalFromLegacy(String(v ?? '')))
    .filter(Boolean);
  if (parts.length === 0) return '';
  const total =
    parseSafeFloat(landAmount) +
    parseSafeFloat(totalBuildingValue) +
    parseSafeFloat(totalAmenitiesCharges);
  return String(Math.round(total));
};

const computeSMFGForcedSaleValue = (marketValue: unknown): string => {
  const mvStr = extractDecimalFromLegacy(String(marketValue ?? ''));
  if (!mvStr) return '';
  return String(calculatePercentageValue(mvStr, 80));
};

const formatSMFGDocumentsVerified = (
  selected: unknown,
  otherText: unknown
): string => {
  const list = Array.isArray(selected)
    ? selected.map(s => String(s ?? '').trim()).filter(Boolean)
    : [];
  const other = String(otherText ?? '').trim();
  const items = list
    .map(item => (item === 'Other' ? other : item))
    .filter(Boolean);
  return items.join(', ');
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

  // Section 3: Item 5 Sanctioned Plans
  for (const sf of SMFG_SANCTION_SUBFIELDS) {
    if (next[sf.naKey]) next[sf.key] = 'NA';
  }
  next.sanctionPlanDetails = `Plan no. ${next.sanctionPlanNo || 'NA'}, Structure: ${
    next.sanctionPlanStructure || 'NA'
  }, Authority: ${next.sanctionPlanAuthority || 'NA'}, Area: ${
    next.sanctionPlanArea || 'NA'
  }`;

  // Section 3: Item 6-10 Regulatory & Documents
  next.documentsVerified = formatSMFGDocumentsVerified(
    next.documentsVerifiedSelected,
    next.documentsVerifiedOther
  );
  if (next.constructionComplianceNA) next.constructionCompliance = 'NA';
  if (next.permissibleUsageNA) next.permissibleUsage = 'NA';
  const demChoice = String(next.demolitionListChoice ?? 'Not observed');
  const demDetails = String(next.demolitionListDetails ?? '').trim();
  next.demolitionList =
    demChoice === 'Yes' && demDetails ? `Yes - ${demDetails}` : demChoice;

  // Section 3: Item 11 Boundaries
  for (const row of SMFG_BOUNDARY_ROWS) {
    for (const dir of SMFG_BOUNDARY_DIRECTIONS) {
      const cellKey = row.cells[dir.id];
      if (next[`${cellKey}NA`]) {
        next[cellKey] = 'NA';
      }
    }
  }
  const matchChoice = String(next.boundariesMatchingChoice ?? 'Yes');
  const matchRemarks = String(next.boundariesMatchingRemarks ?? '').trim();
  next.boundariesMatching = matchRemarks
    ? `${matchChoice} (${matchRemarks})`
    : matchChoice;

  // Section 3: Item 12 Occupant
  if (next.occupantNameNA) next.occupantName = 'NA';
  if (next.occupiedFromNA) next.occupiedFrom = 'NA';
  if (next.occupantRelationNA) next.occupantRelation = 'NA';

  // Section 3: Item 13-20 Simple NA toggles
  for (const [valKey, naKey] of SMFG_SIMPLE_NA_FIELD_PAIRS) {
    if (next[naKey]) next[valKey] = 'NA';
  }
  if (!next.identifiedThroughEditOn) {
    next.identifiedThrough = String(next.contactPerson ?? '');
  }

  // Item 18 Municipal Limits -> Name of Municipal Corporation
  const munChoice = String(next.municipalLimitsChoice ?? 'Yes');
  const munDetails = String(next.municipalLimitsDetails ?? '').trim();
  next.municipalLimits = munDetails
    ? `${munChoice} (${munDetails})`
    : munChoice;
  if (next.municipalityNameNA) {
    next.municipalityName = 'NA';
  } else if (!next.municipalityNameEditOn) {
    next.municipalityName = munDetails || munChoice;
  }

  // Item 19 Basic amenities summary
  const amenChoice = String(next.basicAmenitiesChoice ?? 'Yes');
  const amenList = Array.isArray(next.basicAmenitiesSelected)
    ? next.basicAmenitiesSelected.map(s => String(s ?? '').trim()).filter(Boolean)
    : [];
  next.basicAmenitiesAvailable =
    amenChoice === 'Yes' && amenList.length > 0
      ? `Yes (${amenList.join(', ')})`
      : amenChoice;

  // Section 3: Item 21 Floor Wise Area
  for (const row of SMFG_FLOOR_AREA_ROWS) {
    for (const col of SMFG_FLOOR_AREA_COLS) {
      const cellKey = `${row.prefix}${col.id}`;
      if (next[`${cellKey}NA`]) next[cellKey] = 'NA';
    }
  }
  if (!next.totalActualBuaEditOn) {
    next.totalActualBua = computeSMFGNumericSum(
      SMFG_FLOOR_AREA_COLS.map(col => ({
        value: next[`actualBua${col.id}`],
        isNA: next[`actualBua${col.id}NA`],
      }))
    );
  }
  if (next.totalPermissibleBuaNA) {
    next.totalPermissibleBua = 'NA';
  } else if (!next.totalPermissibleBuaEditOn) {
    next.totalPermissibleBua = computeSMFGNumericSum(
      SMFG_FLOOR_AREA_COLS.map(col => ({
        value: next[`permissibleBua${col.id}`],
        isNA: next[`permissibleBua${col.id}NA`],
      }))
    );
  }

  // Section 3: Item 22(A) Land & Construction Valuation
  if (!next.landAreaEditOn) {
    next.landArea = String(next.plotArea ?? '');
  }
  if (!next.landValueEditOn) {
    next.landValue = computeSMFGProductAmount(next.landArea, next.landRate);
  }
  if (next.constAreaNA) {
    next.constArea = 'NA';
  } else if (!next.constAreaEditOn) {
    next.constArea = String(next.totalActualBua ?? '');
  }
  if (!next.constAmountEditOn) {
    next.constAmount = computeSMFGProductAmount(
      next.constArea,
      next.constRate,
      next.constAreaNA,
      next.constRateNA
    );
  }
  if (next.stagePercentNA) {
    next.stagePercent = 'NA';
  } else if (!next.stagePercentEditOn) {
    next.stagePercent = String(next.stageOfConstruction ?? '');
  }
  if (!next.buildingValueEditOn) {
    next.buildingValue = computeSMFGBuildingTotal(
      next.constAmount,
      next.recommendedPercent,
      next.recommendedPercentNA
    );
  }

  // Section 3: Item 22(B) Extra Amenities & Valuation Totals
  for (const af of SMFG_AMENITY_FIELDS) {
    if (next[af.naKey]) next[af.key] = 'NA';
  }
  if (!next.totalAmenitiesChargesEditOn) {
    next.totalAmenitiesCharges = computeSMFGNumericSum(
      SMFG_AMENITY_FIELDS.map(af => ({
        value: next[af.key],
        isNA: next[af.naKey],
      }))
    );
  }
  if (!next.marketValueEditOn) {
    next.marketValue = computeSMFGMarketValueTotal(
      next.landValue,
      next.buildingValue,
      next.totalAmenitiesCharges
    );
  }
  if (!next.distressValueEditOn) {
    next.distressValue = computeSMFGForcedSaleValue(next.marketValue);
  }

  // Section 3: Structural & Soil Details
  if (next.structuralStructureTypeNA) {
    next.structuralStructureType = 'NA';
  } else if (!next.structuralStructureTypeEditOn) {
    next.structuralStructureType = String(next.structureType ?? '');
  }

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
  isSelect = false,
  children,
}: {
  locked: boolean;
  tooltip: string;
  isTextarea?: boolean;
  isSelect?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div
      className={`relative ${locked ? 'cursor-help' : ''}`}
      title={locked ? tooltip : undefined}
    >
      {locked && isSelect ? <div className="pointer-events-none">{children}</div> : children}
      {locked && (
        <div
          className={`absolute ${
            isTextarea
              ? 'top-2.5 right-3'
              : isSelect
                ? 'inset-y-0 right-8 flex items-center'
                : 'inset-y-0 right-3 flex items-center'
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
  isLocked = false,
  title,
}: {
  value: string;
  options: readonly string[];
  onChange: (val: string) => void;
  disabled?: boolean;
  placeholder?: string;
  customPlaceholder?: string;
  isNA?: boolean;
  isLocked?: boolean;
  title?: string;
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

  const selectEl = (
    <select
      className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all ${
        isLocked ? 'pr-14' : ''
      }`.trim()}
      value={selectValue}
      title={title}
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
      disabled={disabled || isNA || isLocked}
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
  );

  return (
    <div className="space-y-2">
      {isLocked && title ? (
        <SMFGLockInputWrapper locked={true} tooltip={title} isSelect={true}>
          {selectEl}
        </SMFGLockInputWrapper>
      ) : (
        selectEl
      )}
      {isCustomMode && (() => {
        const customInput = (
          <input
            type="text"
            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all ${
              isLocked ? 'pr-9 cursor-not-allowed' : ''
            }`.trim()}
            value={isCustomValue ? value : ''}
            onChange={e => {
              if (!e.target.value) {
                setManualCustom({ active: true, snapshotDisabled: disabled });
              }
              onChange(e.target.value);
            }}
            disabled={disabled}
            readOnly={isLocked}
            title={title}
            placeholder={customPlaceholder}
          />
        );
        return isLocked && title ? (
          <SMFGLockInputWrapper locked={true} tooltip={title}>
            {customInput}
          </SMFGLockInputWrapper>
        ) : (
          customInput
        );
      })()}
    </div>
  );
}

/** Shared horizontal radio button group */
function SMFGRadioGroup({
  name,
  options,
  value,
  onChange,
  disabled = false,
}: {
  name: string;
  options: readonly string[];
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex flex-wrap items-center gap-5 pt-1">
      {options.map(opt => (
        <label
          key={opt}
          className={`flex items-center gap-2 select-none ${
            disabled ? 'opacity-60 cursor-not-allowed' : 'cursor-pointer'
          }`}
        >
          <input
            type="radio"
            name={name}
            value={opt}
            checked={value === opt}
            onChange={() => onChange(opt)}
            disabled={disabled}
            className="w-4 h-4 text-emerald-600 border-gray-300 focus:ring-emerald-500"
          />
          <span className="text-sm font-medium text-[#1F2937]">{opt}</span>
        </label>
      ))}
    </div>
  );
}

/** Fixed-Size single-line input with optional Rs. prefix or Years/% suffix */
function SMFGAffixInput({
  value,
  onChange,
  disabled = false,
  readOnly = false,
  locked = false,
  tooltip,
  placeholder = '',
  prefix,
  suffix,
  inputMode = 'text',
  className = '',
}: {
  value: string;
  onChange: (val: string) => void;
  disabled?: boolean;
  readOnly?: boolean;
  locked?: boolean;
  tooltip?: string;
  placeholder?: string;
  prefix?: string;
  suffix?: string;
  inputMode?: 'text' | 'numeric' | 'decimal';
  className?: string;
}) {
  const inputControl = (
    <div
      className={`flex items-center w-full rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus-within:ring-2 focus-within:ring-emerald-500/30 transition-all ${
        disabled || readOnly ? 'cursor-not-allowed' : ''
      }`}
    >
      {prefix && (
        <span className="pl-3 pr-1.5 text-xs font-semibold text-gray-500 select-none shrink-0">
          {prefix}
        </span>
      )}
      <input
        type="text"
        inputMode={inputMode}
        className={`w-full py-2.5 bg-transparent !text-[#1F2937] focus:outline-none disabled:text-gray-500 disabled:cursor-not-allowed ${
          prefix ? 'pl-1' : 'pl-3'
        } ${suffix ? 'pr-1' : locked ? 'pr-9' : 'pr-3'} ${className}`.trim()}
        value={value}
        onChange={e => onChange(e.target.value)}
        disabled={disabled}
        readOnly={readOnly}
        title={locked ? tooltip : undefined}
        placeholder={placeholder}
      />
      {suffix && (
        <span
          className={`text-xs font-semibold text-gray-500 select-none shrink-0 ${
            locked ? 'pr-9 pl-1.5' : 'pr-3 pl-1.5'
          }`}
        >
          {suffix}
        </span>
      )}
    </div>
  );

  if (locked) {
    return (
      <SMFGLockInputWrapper locked={true} tooltip={tooltip || ''}>
        {inputControl}
      </SMFGLockInputWrapper>
    );
  }
  return inputControl;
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
    { id: 'sec-sanction', title: 'SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS' },
    { id: 'sec-floorwise-usage', title: 'FLOORWISE DETAILS OF USAGE OF PROPERTY' },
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

    // Section 3: Item 5 Sanctioned plans verified with approval no
    if (d.sanctionPlanNo === undefined && typeof d.sanctionPlanDetails === 'string') {
      const sp = d.sanctionPlanDetails;
      const mPlan = sp.match(/Plan no\.?\s*([^,]+)/i);
      const mStruct = sp.match(/Structure\s*:\s*([^,]+)/i);
      const mAuth = sp.match(/Authority\s*:\s*([^,]+)/i);
      const mArea = sp.match(/Area\s*:\s*(.+)$/i);
      if (mPlan) d.sanctionPlanNo = mPlan[1].trim();
      if (mStruct) d.sanctionPlanStructure = mStruct[1].trim();
      if (mAuth) d.sanctionPlanAuthority = mAuth[1].trim();
      if (mArea) d.sanctionPlanArea = mArea[1].trim();
    }
    for (const sf of SMFG_SANCTION_SUBFIELDS) {
      if (d[sf.naKey] === undefined) {
        d[sf.naKey] = /^n\/?a$/i.test(String(d[sf.key] ?? '').trim());
      }
      if (d[sf.naKey]) d[sf.key] = 'NA';
      else if (d[sf.key] === undefined) d[sf.key] = '';
    }
    if (d.sanctionPlanAllNA === undefined) {
      d.sanctionPlanAllNA = SMFG_SANCTION_SUBFIELDS.every(sf => !!d[sf.naKey]);
    }

    // Section 3: Items 6-10 Regulatory & Documents Details
    if (d.documentsVerifiedSelected === undefined) {
      const rawDocs =
        d.documentsVerified ?? 'Copy of Sale Deed, ROR & Sketch map';
      const parts = String(rawDocs)
        .split(/[,&]+/)
        .map(s => s.trim())
        .filter(Boolean);
      const picked: string[] = [];
      const customParts: string[] = [];
      for (const part of parts) {
        const matched = SMFG_PROPERTY_DOCS_OPTIONS.find(
          opt => opt.toLowerCase() === part.toLowerCase()
        );
        if (matched) {
          if (!picked.includes(matched)) picked.push(matched);
        } else {
          customParts.push(part);
        }
      }
      if (customParts.length > 0) {
        picked.push('Other');
        if (d.documentsVerifiedOther === undefined) {
          d.documentsVerifiedOther = customParts.join(', ');
        }
      }
      d.documentsVerifiedSelected = picked;
    }
    if (d.documentsVerifiedOther === undefined) d.documentsVerifiedOther = '';
    if (!d.ownershipType) d.ownershipType = 'Freehold';
    if (d.constructionComplianceNA === undefined) {
      d.constructionComplianceNA = /^n\/?a$/i.test(
        String(d.constructionCompliance ?? '').trim()
      );
    }
    if (!d.constructionComplianceNA && d.constructionCompliance === undefined) {
      d.constructionCompliance = 'Bye Laws';
    }
    if (d.permissibleUsageNA === undefined) {
      d.permissibleUsageNA = /^n\/?a$/i.test(String(d.permissibleUsage ?? '').trim());
    }
    if (!d.permissibleUsageNA && d.permissibleUsage === undefined) {
      d.permissibleUsage = 'Master Plan not Publish';
    }
    if (d.demolitionListChoice === undefined) {
      const dl = String(d.demolitionList ?? '').trim();
      if (/^yes/i.test(dl)) {
        d.demolitionListChoice = 'Yes';
        const rest = dl.replace(/^yes\s*[-:–]?\s*/i, '').trim();
        if (rest && d.demolitionListDetails === undefined) {
          d.demolitionListDetails = rest;
        }
      } else if (/^no$/i.test(dl)) {
        d.demolitionListChoice = 'No';
      } else {
        d.demolitionListChoice = 'Not observed';
      }
    }
    if (d.demolitionListDetails === undefined) d.demolitionListDetails = '';

    // Section 3: Item 11 Boundaries
    if (!d.boundaryEastDoc) d.boundaryEastDoc = p.boundaryEast || '';
    if (!d.boundaryWestDoc) d.boundaryWestDoc = p.boundaryWest || '';
    if (!d.boundaryNorthDoc) d.boundaryNorthDoc = p.boundaryNorth || '';
    if (!d.boundarySouthDoc) d.boundarySouthDoc = p.boundarySouth || '';
    if (!d.boundaryEastSite) d.boundaryEastSite = p.boundaryEast || '';
    if (!d.boundaryWestSite) d.boundaryWestSite = p.boundaryWest || '';
    if (!d.boundaryNorthSite) d.boundaryNorthSite = p.boundaryNorth || '';
    if (!d.boundarySouthSite) d.boundarySouthSite = p.boundarySouth || '';
    for (const row of SMFG_BOUNDARY_ROWS) {
      for (const dir of SMFG_BOUNDARY_DIRECTIONS) {
        const ck = row.cells[dir.id];
        if (d[ck] === undefined) d[ck] = '';
        if (d[`${ck}NA`] === undefined) {
          d[`${ck}NA`] = /^n\/?a$/i.test(String(d[ck] ?? '').trim());
        }
        if (d[`${ck}NA`]) d[ck] = 'NA';
      }
      if (d[row.rowNaKey] === undefined) {
        d[row.rowNaKey] = SMFG_BOUNDARY_DIRECTIONS.every(
          dir => !!d[`${row.cells[dir.id]}NA`]
        );
      }
    }
    if (d.boundariesMatchingChoice === undefined) {
      const bm = String(d.boundariesMatching ?? 'Yes').trim();
      d.boundariesMatchingChoice = /^no/i.test(bm) ? 'No' : 'Yes';
      if (d.boundariesMatchingRemarks === undefined) {
        const paren = bm.match(/\(([^)]+)\)/);
        d.boundariesMatchingRemarks = paren
          ? paren[1].trim()
          : d.boundariesMatchingChoice === 'Yes'
            ? 'Boundary is matching as per documents'
            : '';
      }
    }

    // Section 3: Item 12 Occupant
    if (!d.occupancyStatus || d.occupancyStatus === 'Self occupied') {
      d.occupancyStatus = 'Occupied';
    }
    if (d.occupantNameNA === undefined) {
      d.occupantNameNA = /^n\/?a$/i.test(String(d.occupantName ?? '').trim());
    }
    if (d.occupantNameSelfOccupied === undefined) {
      d.occupantNameSelfOccupied = /^self\s*occupied$/i.test(
        String(d.occupantName ?? '').trim()
      );
    }
    if (d.occupiedFromNA === undefined) {
      d.occupiedFromNA = /^n\/?a$/i.test(String(d.occupiedFrom ?? '').trim());
    }
    if (d.occupiedFromSelfOccupied === undefined) {
      d.occupiedFromSelfOccupied = /^self\s*occupied$/i.test(
        String(d.occupiedFrom ?? '').trim()
      );
    }
    if (d.occupantRelationNA === undefined) {
      d.occupantRelationNA = /^n\/?a$/i.test(String(d.occupantRelation ?? '').trim());
    }
    if (d.occupantName === undefined) d.occupantName = '';
    if (d.occupiedFrom === undefined) d.occupiedFrom = '';
    if (d.occupantRelation === undefined) d.occupantRelation = '';

    // Section 3: Items 13-20
    if (!d.propertyDemarcation) d.propertyDemarcation = 'Yes';
    if (d.identifiedThroughEditOn === undefined) {
      d.identifiedThroughEditOn = Boolean(
        d.identifiedThrough &&
          String(d.identifiedThrough).trim() !== String(d.contactPerson ?? '').trim()
      );
    }
    if (d.structureType === undefined) d.structureType = 'RCC';
    if (!d.plotArea) d.plotArea = p.plotArea || '';
    if (d.plotAreaUnit === undefined) d.plotAreaUnit = 'sqft';
    if (d.noOfFloors === undefined) d.noOfFloors = '';
    if (d.floorValued === undefined) d.floorValued = '';
    if (d.unitsPerFloor === undefined) d.unitsPerFloor = '';
    if (d.liftsCount === undefined) d.liftsCount = '';
    if (d.unitRooms === undefined) d.unitRooms = '';
    if (d.sbuaPermissible === undefined) d.sbuaPermissible = '';
    if (d.carpetArea === undefined) d.carpetArea = '';
    if (d.viewRemarks === undefined) d.viewRemarks = '';
    if (!d.constructionQuality) d.constructionQuality = 'Good';
    if (!d.interiorsExteriors) d.interiorsExteriors = 'Good';
    if (d.propertyAge === undefined) d.propertyAge = '';
    if (!d.localityType) d.localityType = 'Residential';
    if (!d.localityClass) d.localityClass = 'Middle class';
    if (!d.siteDevStatus) d.siteDevStatus = 'Developing';
    if (d.proximityAmenities === undefined) d.proximityAmenities = '';
    if (!d.landmark) d.landmark = p.nearestLandmark || '';

    if (d.municipalLimitsChoice === undefined) {
      const ml = String(d.municipalLimits ?? '').trim();
      if (/^no/i.test(ml)) {
        d.municipalLimitsChoice = 'No';
        if (d.municipalLimitsDetails === undefined) {
          d.municipalLimitsDetails = ml.replace(/^no\s*\(?|\)?$/gi, '').trim();
        }
      } else {
        d.municipalLimitsChoice = 'Yes';
        if (d.municipalLimitsDetails === undefined) {
          d.municipalLimitsDetails = ml.replace(/^yes\s*\(?|\)?$/gi, '').trim();
        }
      }
    }
    if (d.municipalLimitsDetails === undefined) d.municipalLimitsDetails = '';
    if (d.municipalityNameNA === undefined) {
      d.municipalityNameNA = /^n\/?a$/i.test(String(d.municipalityName ?? '').trim());
    }
    const baseMunName =
      String(d.municipalLimitsDetails ?? '').trim() ||
      String(d.municipalLimitsChoice ?? '');
    if (d.municipalityNameEditOn === undefined) {
      d.municipalityNameEditOn = Boolean(
        !d.municipalityNameNA &&
          d.municipalityName &&
          String(d.municipalityName).trim() !== baseMunName.trim()
      );
    }

    if (d.siteAccessRoad === undefined) d.siteAccessRoad = '';
    if (d.basicAmenitiesChoice === undefined) {
      d.basicAmenitiesChoice = /^no$/i.test(String(d.basicAmenitiesAvailable ?? '').trim())
        ? 'No'
        : 'Yes';
    }
    if (d.basicAmenitiesSelected === undefined) {
      const ba = String(d.basicAmenitiesAvailable ?? '');
      const matchedBa = SMFG_BASIC_AMENITIES_OPTIONS.filter(opt =>
        ba.toLowerCase().includes(opt.toLowerCase())
      );
      d.basicAmenitiesSelected =
        matchedBa.length > 0
          ? matchedBa
          : d.basicAmenitiesChoice === 'Yes'
            ? [...SMFG_BASIC_AMENITIES_OPTIONS]
            : [];
    }
    if (!d.marketability) d.marketability = 'Good';
    if (d.electricityMeterNo === undefined) d.electricityMeterNo = '';
    if (d.electricityMeterNotSeen === undefined) {
      d.electricityMeterNotSeen = /^not\s*seen$/i.test(
        String(d.electricityMeterNo ?? '').trim()
      );
    }

    // Section 3: Item 21 Floor Wise Area
    for (const row of SMFG_FLOOR_AREA_ROWS) {
      for (const col of SMFG_FLOOR_AREA_COLS) {
        const ck = `${row.prefix}${col.id}`;
        if (d[ck] === undefined) d[ck] = '';
        if (d[`${ck}NA`] === undefined) {
          d[`${ck}NA`] = /^n\/?a$/i.test(String(d[ck] ?? '').trim());
        }
        if (d[`${ck}NA`]) d[ck] = 'NA';
      }
    }
    const baseTotalActual = computeSMFGNumericSum(
      SMFG_FLOOR_AREA_COLS.map(col => ({
        value: d[`actualBua${col.id}`],
        isNA: d[`actualBua${col.id}NA`],
      }))
    );
    if (d.totalActualBuaEditOn === undefined) {
      d.totalActualBuaEditOn = Boolean(
        d.totalActualBua && String(d.totalActualBua).trim() !== baseTotalActual
      );
    }
    if (d.totalPermissibleBuaNA === undefined) {
      d.totalPermissibleBuaNA = /^n\/?a$/i.test(
        String(d.totalPermissibleBua ?? '').trim()
      );
    }
    const baseTotalPerm = computeSMFGNumericSum(
      SMFG_FLOOR_AREA_COLS.map(col => ({
        value: d[`permissibleBua${col.id}`],
        isNA: d[`permissibleBua${col.id}NA`],
      }))
    );
    if (d.totalPermissibleBuaEditOn === undefined) {
      d.totalPermissibleBuaEditOn = Boolean(
        !d.totalPermissibleBuaNA &&
          d.totalPermissibleBua &&
          String(d.totalPermissibleBua).trim() !== baseTotalPerm
      );
    }
    if (d.saleableArea === undefined) d.saleableArea = '';
    if (d.compositeExtraCoverage === undefined) d.compositeExtraCoverage = '';

    // Section 3: Item 22(A) Valuation & Rates
    if (d.landAreaEditOn === undefined) {
      d.landAreaEditOn = Boolean(
        d.landArea && String(d.landArea).trim() !== String(d.plotArea ?? '').trim()
      );
    }
    if (!d.landAreaEditOn) d.landArea = String(d.plotArea ?? '');
    if (d.landRate === undefined) d.landRate = '';
    const baseLandVal = computeSMFGProductAmount(d.landArea, d.landRate);
    if (d.landValueEditOn === undefined) {
      d.landValueEditOn = Boolean(
        d.landValue && String(d.landValue).trim() !== baseLandVal
      );
    }

    if (d.constAreaNA === undefined) {
      d.constAreaNA = /^n\/?a$/i.test(String(d.constArea ?? '').trim());
    }
    const effectiveTotalActual = d.totalActualBuaEditOn
      ? String(d.totalActualBua ?? '')
      : baseTotalActual;
    if (d.constAreaEditOn === undefined) {
      d.constAreaEditOn = Boolean(
        !d.constAreaNA &&
          d.constArea &&
          String(d.constArea).trim() !== effectiveTotalActual.trim()
      );
    }
    if (d.constRate === undefined) d.constRate = '';
    const effectiveConstArea = d.constAreaNA
      ? 'NA'
      : d.constAreaEditOn
        ? d.constArea
        : effectiveTotalActual;
    const baseConstAmt = computeSMFGProductAmount(
      effectiveConstArea,
      d.constRate,
      d.constAreaNA,
      d.constRateNA
    );
    if (d.constAmountEditOn === undefined) {
      d.constAmountEditOn = Boolean(
        d.constAmount && String(d.constAmount).trim() !== baseConstAmt
      );
    }

    if (d.stageOfConstruction === undefined) d.stageOfConstruction = '100%';
    if (d.stagePercentNA === undefined) {
      d.stagePercentNA = /^n\/?a$/i.test(String(d.stagePercent ?? '').trim());
    }
    if (d.stagePercentEditOn === undefined) {
      d.stagePercentEditOn = Boolean(
        !d.stagePercentNA &&
          d.stagePercent &&
          String(d.stagePercent).trim() !== String(d.stageOfConstruction).trim()
      );
    }
    if (d.recommendedPercent === undefined) d.recommendedPercent = '100%';
    const effectiveConstAmt = d.constAmountEditOn ? d.constAmount : baseConstAmt;
    const baseBldgVal = computeSMFGBuildingTotal(
      effectiveConstAmt,
      d.recommendedPercent,
      d.recommendedPercentNA
    );
    if (d.buildingValueEditOn === undefined) {
      d.buildingValueEditOn = Boolean(
        d.buildingValue && String(d.buildingValue).trim() !== baseBldgVal
      );
    }

    // Section 3: Item 22(B) Extra Amenities & Valuation Totals
    for (const af of SMFG_AMENITY_FIELDS) {
      if (d[af.key] === undefined) d[af.key] = '';
      if (d[af.naKey] === undefined) {
        d[af.naKey] = /^n\/?a$/i.test(String(d[af.key] ?? '').trim());
      }
      if (d[af.naKey]) d[af.key] = 'NA';
    }
    const baseAmenSum = computeSMFGNumericSum(
      SMFG_AMENITY_FIELDS.map(af => ({
        value: d[af.key],
        isNA: d[af.naKey],
      }))
    );
    if (d.totalAmenitiesChargesEditOn === undefined) {
      const rawTot = String(d.totalAmenitiesCharges ?? '').trim();
      d.totalAmenitiesChargesEditOn = Boolean(
        rawTot && !/^nil$/i.test(rawTot) && rawTot !== baseAmenSum
      );
    }
    const effectiveLandVal = d.landValueEditOn ? d.landValue : baseLandVal;
    const effectiveBldgVal = d.buildingValueEditOn ? d.buildingValue : baseBldgVal;
    const effectiveAmenSum = d.totalAmenitiesChargesEditOn
      ? d.totalAmenitiesCharges
      : baseAmenSum;
    const baseMarketVal = computeSMFGMarketValueTotal(
      effectiveLandVal,
      effectiveBldgVal,
      effectiveAmenSum
    );
    if (d.marketValueEditOn === undefined) {
      d.marketValueEditOn = Boolean(
        d.marketValue && String(d.marketValue).trim() !== baseMarketVal
      );
    }
    const effectiveMarketVal = d.marketValueEditOn ? d.marketValue : baseMarketVal;
    const baseForcedVal = computeSMFGForcedSaleValue(effectiveMarketVal);
    if (d.distressValueEditOn === undefined) {
      d.distressValueEditOn = Boolean(
        d.distressValue && String(d.distressValue).trim() !== baseForcedVal
      );
    }
    if (d.distressPct === undefined) d.distressPct = '80';
    if (d.circleRate === undefined) d.circleRate = '';
    if (d.approxRentals === undefined || d.approxRentals === '-') {
      d.approxRentals = '';
    }

    // Section 3: Structural & Soil Details
    if (!d.seismicZone) d.seismicZone = 'III';
    if (d.structuralStructureTypeNA === undefined) {
      d.structuralStructureTypeNA = /^n\/?a$/i.test(
        String(d.structuralStructureType ?? '').trim()
      );
    }
    if (d.structuralStructureTypeEditOn === undefined) {
      d.structuralStructureTypeEditOn = Boolean(
        !d.structuralStructureTypeNA &&
          d.structuralStructureType &&
          String(d.structuralStructureType).trim() !== String(d.structureType ?? '').trim()
      );
    }
    if (d.footingType === undefined) d.footingType = 'Independent Footing';
    if (d.roofType === undefined) d.roofType = 'RCC slab';
    if (d.masonryType === undefined) d.masonryType = 'Brick';
    if (d.soilType === undefined) d.soilType = 'Red soil';

    // Initialize simple NA flags across Section 3
    for (const [valKey, naKey] of SMFG_SIMPLE_NA_FIELD_PAIRS) {
      if (d[naKey] === undefined) {
        d[naKey] = /^n\/?a$/i.test(String(d[valKey] ?? '').trim());
      }
      if (d[naKey]) d[valKey] = 'NA';
    }

    // Section 4: Floorwise Details of Usage of Property
    d.floorwiseUsageRows = normalizeSMFGFloorwiseUsageRows(
      d.floorwiseUsageRows ?? DEFAULT_SMFG_FLOORWISE_ROWS
    );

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

      // Section 3: Item 5 Sanctioned Plans Mark All NA & Individual NA
      if (key === 'sanctionPlanAllNA') {
        for (const sf of SMFG_SANCTION_SUBFIELDS) {
          next[sf.naKey] = !!value;
          next[sf.key] = value ? 'NA' : '';
        }
      }
      for (const sf of SMFG_SANCTION_SUBFIELDS) {
        if (key === sf.naKey) {
          next[sf.key] = value ? 'NA' : '';
          next.sanctionPlanAllNA = SMFG_SANCTION_SUBFIELDS.every(item => !!next[item.naKey]);
        }
      }

      // Section 3: Items 8-10 Regulatory NA & Radio resets
      if (key === 'constructionComplianceNA') {
        next.constructionCompliance = value ? 'NA' : '';
      }
      if (key === 'permissibleUsageNA') {
        next.permissibleUsage = value ? 'NA' : '';
      }
      if (key === 'demolitionListChoice' && value !== 'Yes') {
        next.demolitionListDetails = '';
      }

      // Section 3: Item 11 Boundaries Row-level NA & Cell NA
      for (const row of SMFG_BOUNDARY_ROWS) {
        if (key === row.rowNaKey) {
          for (const dir of SMFG_BOUNDARY_DIRECTIONS) {
            const ck = row.cells[dir.id];
            next[`${ck}NA`] = !!value;
            next[ck] = value ? 'NA' : '';
          }
        }
        for (const dir of SMFG_BOUNDARY_DIRECTIONS) {
          const ck = row.cells[dir.id];
          if (key === `${ck}NA`) {
            next[ck] = value ? 'NA' : '';
            next[row.rowNaKey] = SMFG_BOUNDARY_DIRECTIONS.every(
              d2 => !!next[`${row.cells[d2.id]}NA`]
            );
          }
        }
      }

      // Section 3: Item 12 Occupant Helpers & NA
      if (key === 'occupantNameNA') {
        if (value) {
          next.occupantName = 'NA';
          next.occupantNameSelfOccupied = false;
        } else {
          next.occupantName = '';
        }
      }
      if (key === 'occupantNameSelfOccupied') {
        if (value) {
          next.occupantNameNA = false;
          next.occupantName = 'Self occupied';
        } else {
          next.occupantName = '';
        }
      }
      if (
        key === 'occupantName' &&
        !/^self\s*occupied$/i.test(String(value ?? '').trim())
      ) {
        next.occupantNameSelfOccupied = false;
      }

      if (key === 'occupiedFromNA') {
        if (value) {
          next.occupiedFrom = 'NA';
          next.occupiedFromSelfOccupied = false;
        } else {
          next.occupiedFrom = '';
        }
      }
      if (key === 'occupiedFromSelfOccupied') {
        if (value) {
          next.occupiedFromNA = false;
          next.occupiedFrom = 'Self occupied';
        } else {
          next.occupiedFrom = '';
        }
      }
      if (
        key === 'occupiedFrom' &&
        !/^self\s*occupied$/i.test(String(value ?? '').trim())
      ) {
        next.occupiedFromSelfOccupied = false;
      }
      if (key === 'occupantRelationNA') {
        next.occupantRelation = value ? 'NA' : '';
      }

      // Section 3: Simple NA toggles
      for (const [valKey, naKey] of SMFG_SIMPLE_NA_FIELD_PAIRS) {
        if (key === naKey) {
          next[valKey] = value ? 'NA' : '';
        }
      }

      // Section 3: Electricity Meter Not seen & NA
      if (key === 'electricityMeterNoNA' && value) {
        next.electricityMeterNotSeen = false;
      }
      if (key === 'electricityMeterNotSeen') {
        if (value) {
          next.electricityMeterNoNA = false;
          next.electricityMeterNo = 'Not seen';
        } else {
          next.electricityMeterNo = '';
        }
      }
      if (
        key === 'electricityMeterNo' &&
        !/^not\s*seen$/i.test(String(value ?? '').trim())
      ) {
        next.electricityMeterNotSeen = false;
      }

      // Section 3: Item 18 Municipality NA
      if (key === 'municipalityNameNA') {
        if (value) {
          next.municipalityName = 'NA';
          next.municipalityNameEditOn = false;
        } else {
          next.municipalityName = '';
        }
      }

      // Section 3: Item 21 Floor Wise Area Cell NA
      for (const row of SMFG_FLOOR_AREA_ROWS) {
        for (const col of SMFG_FLOOR_AREA_COLS) {
          const ck = `${row.prefix}${col.id}`;
          if (key === `${ck}NA`) {
            next[ck] = value ? 'NA' : '';
          }
        }
      }
      if (key === 'totalPermissibleBuaNA') {
        if (value) {
          next.totalPermissibleBua = 'NA';
          next.totalPermissibleBuaEditOn = false;
        } else {
          next.totalPermissibleBua = '';
        }
      }

      // Section 3: Item 22(A) & Structural Prefill NA resets
      if (key === 'constAreaNA') {
        if (value) {
          next.constArea = 'NA';
          next.constAreaEditOn = false;
        } else {
          next.constArea = '';
        }
      }
      if (key === 'stagePercentNA') {
        if (value) {
          next.stagePercent = 'NA';
          next.stagePercentEditOn = false;
        } else {
          next.stagePercent = '';
        }
      }
      for (const af of SMFG_AMENITY_FIELDS) {
        if (key === af.naKey) {
          next[af.key] = value ? 'NA' : '';
        }
      }
      if (key === 'structuralStructureTypeNA') {
        if (value) {
          next.structuralStructureType = 'NA';
          next.structuralStructureTypeEditOn = false;
        } else {
          next.structuralStructureType = '';
        }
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

  const handleFloorwiseUsagePatch = useCallback(
    (index: number, patch: Partial<SMFGFloorwiseUsageRow>) => {
      setFields(prev => {
        const currentRows = normalizeSMFGFloorwiseUsageRows(prev.floorwiseUsageRows);
        const existing = currentRows[index] || DEFAULT_SMFG_FLOORWISE_ROWS[index];
        const updated: SMFGFloorwiseUsageRow = { ...existing, ...patch };

        if (patch.rowNA !== undefined) {
          const isAllNA = Boolean(patch.rowNA);
          updated.rowNA = isAllNA;
          updated.usageNA = isAllNA;
          updated.usage = isAllNA ? 'NA' : '';
          updated.unitsNA = isAllNA;
          updated.units = isAllNA ? 'NA' : '';
          updated.tenantedYearNA = isAllNA;
          updated.tenantedYear = isAllNA ? 'NA' : '';
          updated.rentalAssessmentNA = isAllNA;
          updated.rentalAssessment = isAllNA ? 'NA' : '';
        } else {
          if (patch.usageNA !== undefined) updated.usage = patch.usageNA ? 'NA' : '';
          if (patch.unitsNA !== undefined) updated.units = patch.unitsNA ? 'NA' : '';
          if (patch.tenantedYearNA !== undefined) {
            updated.tenantedYear = patch.tenantedYearNA ? 'NA' : '';
          }
          if (patch.rentalAssessmentNA !== undefined) {
            updated.rentalAssessment = patch.rentalAssessmentNA ? 'NA' : '';
          }
          updated.rowNA = Boolean(
            updated.usageNA &&
              updated.unitsNA &&
              updated.tenantedYearNA &&
              updated.rentalAssessmentNA
          );
        }

        currentRows[index] = updated;
        return { ...prev, floorwiseUsageRows: currentRows };
      });
    },
    []
  );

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
            SECTION 3: SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS:
        ═══════════════════════════════════════════════════════════════ */}
        <Section
          title="SANCTION PLAN APPROVAL & OTHER DOCUMENTS DETAILS:"
          number={3}
          id="sec-sanction"
        >
          <div className="space-y-4">
            {/* Container: 5. Sanctioned plans verified with approval no (Light Indigo #E8EAF6) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#E8EAF6', borderColor: '#C5CAE9' }}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-[#1F2937]">
                  5. Sanctioned plans verified with approval no
                </h3>
                <SMFGInlineCheckbox
                  label="Mark All NA"
                  checked={!!fields.sanctionPlanAllNA}
                  onChange={checked => handleChange('sanctionPlanAllNA', checked)}
                  disabled={isReadOnly}
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                {SMFG_SANCTION_SUBFIELDS.map(sf => {
                  const isNA = !!fields[sf.naKey];
                  return (
                    <Field
                      key={sf.key}
                      label={
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">{sf.label}</span>
                          <SMFGNaCheckbox
                            checked={isNA}
                            onChange={checked => handleChange(sf.naKey, checked)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <input
                        type="text"
                        className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                        value={isNA ? 'NA' : (fields[sf.key] || '')}
                        onChange={e => handleChange(sf.key, e.target.value)}
                        disabled={isReadOnly || isNA}
                        placeholder={sf.placeholder}
                      />
                    </Field>
                  );
                })}
              </div>
            </div>

            {/* Container: Document & Regulatory Details (No Heading - Light Cyan #E0F7FA) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#E0F7FA', borderColor: '#B2EBF2' }}
            >
              <Field
                label={
                  <span className="text-[#1F2937]">6. Property Documents verified</span>
                }
              >
                {(() => {
                  const selectedDocs: string[] = Array.isArray(
                    fields.documentsVerifiedSelected
                  )
                    ? fields.documentsVerifiedSelected
                    : [];
                  const toggleDoc = (opt: string, checked: boolean) => {
                    const next = checked
                      ? Array.from(new Set([...selectedDocs, opt]))
                      : selectedDocs.filter(x => x !== opt);
                    handleChange('documentsVerifiedSelected', next);
                  };
                  const hasOther = selectedDocs.includes('Other');

                  return (
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center gap-x-5 gap-y-2.5 p-3 rounded-lg border border-gray-300 bg-white">
                        {[...SMFG_PROPERTY_DOCS_OPTIONS, 'Other'].map(opt => (
                          <SMFGInlineCheckbox
                            key={opt}
                            label={opt}
                            checked={selectedDocs.includes(opt)}
                            onChange={checked => toggleDoc(opt, checked)}
                            disabled={isReadOnly}
                          />
                        ))}
                      </div>
                      {hasOther && (
                        <input
                          type="text"
                          className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                          value={fields.documentsVerifiedOther || ''}
                          onChange={e =>
                            handleChange('documentsVerifiedOther', e.target.value)
                          }
                          disabled={isReadOnly}
                          placeholder="Specify other verified property documents..."
                        />
                      )}
                    </div>
                  );
                })()}
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <Field label={<span className="text-[#1F2937]">7. Ownership type</span>}>
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgOwnershipType"
                      options={['Freehold', 'Leasehold']}
                      value={fields.ownershipType || 'Freehold'}
                      onChange={val => handleChange('ownershipType', val)}
                      disabled={isReadOnly}
                    />
                  </div>
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        8. Construction as per approved Building plan/Bye Laws
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.constructionComplianceNA}
                        onChange={checked =>
                          handleChange('constructionComplianceNA', checked)
                        }
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.constructionCompliance || ''}
                    options={SMFG_CONSTRUCTION_COMPLIANCE_OPTIONS}
                    onChange={val => handleChange('constructionCompliance', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.constructionComplianceNA}
                    placeholder="-- Select Compliance --"
                    customPlaceholder="Enter custom construction compliance..."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        9. Permissible usage allows as per master plan
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.permissibleUsageNA}
                        onChange={checked => handleChange('permissibleUsageNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.permissibleUsage || ''}
                    options={SMFG_PERMISSIBLE_USAGE_OPTIONS}
                    onChange={val => handleChange('permissibleUsage', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.permissibleUsageNA}
                    placeholder="-- Select Permissible Usage --"
                    customPlaceholder="Enter custom permissible usage..."
                  />
                </Field>
              </div>

              <Field
                label={
                  <span className="text-[#1F2937]">
                    10. Is the property in demolition list, if yes Details
                  </span>
                }
              >
                <div className="space-y-3">
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgDemolitionListChoice"
                      options={['Not observed', 'No', 'Yes']}
                      value={fields.demolitionListChoice || 'Not observed'}
                      onChange={val => handleChange('demolitionListChoice', val)}
                      disabled={isReadOnly}
                    />
                  </div>
                  {fields.demolitionListChoice === 'Yes' && (
                    <SMFGAutoTextarea
                      value={fields.demolitionListDetails || ''}
                      onChange={val => handleChange('demolitionListDetails', val)}
                      disabled={isReadOnly}
                      placeholder="Enter demolition list details..."
                    />
                  )}
                </div>
              </Field>
            </div>

            {/* Table: 11. Boundaries as Per Documents & Site: (Light Lime #F9FBE7) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#F9FBE7', borderColor: '#E6EE9C' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937]">
                11. Boundaries as Per Documents &amp; Site:
              </h3>

              <div className="overflow-x-auto rounded-lg border border-gray-300 bg-white">
                <table className="w-full text-xs text-left border-collapse min-w-[720px]">
                  <thead className="bg-lime-100/70 font-bold text-[#1F2937]">
                    <tr>
                      <th className="border-b border-r border-gray-300 p-2.5 w-48">
                        Schedule
                      </th>
                      {SMFG_BOUNDARY_DIRECTIONS.map(dir => (
                        <th
                          key={dir.id}
                          className="border-b border-r last:border-r-0 border-gray-300 p-2.5"
                        >
                          {dir.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {SMFG_BOUNDARY_ROWS.map(row => (
                      <tr key={row.id}>
                        <td className="border-r border-gray-300 p-2.5 font-semibold align-top">
                          <div className="space-y-1.5">
                            <div>{row.label}</div>
                            <SMFGNaCheckbox
                              checked={!!fields[row.rowNaKey]}
                              onChange={checked => handleChange(row.rowNaKey, checked)}
                              disabled={isReadOnly}
                            />
                          </div>
                        </td>
                        {SMFG_BOUNDARY_DIRECTIONS.map(dir => {
                          const cellKey = row.cells[dir.id];
                          const naKey = `${cellKey}NA`;
                          const isCellNA = !!fields[naKey];
                          return (
                            <td
                              key={cellKey}
                              className="border-r last:border-r-0 border-gray-300 p-2 align-top"
                            >
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  className="w-full px-2.5 py-1.5 rounded-md border border-gray-300 !bg-white !text-[#1F2937] text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                                  value={isCellNA ? 'NA' : (fields[cellKey] || '')}
                                  onChange={e => handleChange(cellKey, e.target.value)}
                                  disabled={isReadOnly || isCellNA}
                                  placeholder={dir.label}
                                />
                                <SMFGNaCheckbox
                                  checked={isCellNA}
                                  onChange={checked => handleChange(naKey, checked)}
                                  disabled={isReadOnly}
                                />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <Field label={<span className="text-[#1F2937]">Boundaries Matching</span>}>
                <div className="grid grid-cols-1 md:grid-cols-[200px_minmax(0,1fr)] gap-3 items-center">
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgBoundariesMatchingChoice"
                      options={['Yes', 'No']}
                      value={fields.boundariesMatchingChoice || 'Yes'}
                      onChange={val => handleChange('boundariesMatchingChoice', val)}
                      disabled={isReadOnly}
                    />
                  </div>
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.boundariesMatchingRemarks || ''}
                    onChange={e =>
                      handleChange('boundariesMatchingRemarks', e.target.value)
                    }
                    disabled={isReadOnly}
                    placeholder="e.g. Boundary is matching as per documents"
                  />
                </div>
              </Field>
            </div>

            {/* Container: 12. Occupant (Light Amber #FFF8E1) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#FFF8E1', borderColor: '#FFE082' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937]">12. Occupant</h3>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <Field
                  label={
                    <span className="text-[#1F2937]">Vacant/Occupied/Tenant</span>
                  }
                >
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgOccupancyStatus"
                      options={['Vacant', 'Occupied', 'Tenant']}
                      value={fields.occupancyStatus || 'Occupied'}
                      onChange={val => handleChange('occupancyStatus', val)}
                      disabled={isReadOnly}
                    />
                  </div>
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Name of Occupant</span>
                      <div className="flex items-center gap-3">
                        <SMFGInlineCheckbox
                          label="Self occupied"
                          checked={!!fields.occupantNameSelfOccupied}
                          onChange={checked =>
                            handleChange('occupantNameSelfOccupied', checked)
                          }
                          disabled={isReadOnly}
                        />
                        <SMFGNaCheckbox
                          checked={!!fields.occupantNameNA}
                          onChange={checked => handleChange('occupantNameNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    </div>
                  }
                >
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.occupantNameNA ? 'NA' : (fields.occupantName || '')}
                    onChange={e => handleChange('occupantName', e.target.value)}
                    disabled={isReadOnly || !!fields.occupantNameNA}
                    placeholder="Enter Name of Occupant"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Occupied from</span>
                      <div className="flex items-center gap-3">
                        <SMFGInlineCheckbox
                          label="Self occupied"
                          checked={!!fields.occupiedFromSelfOccupied}
                          onChange={checked =>
                            handleChange('occupiedFromSelfOccupied', checked)
                          }
                          disabled={isReadOnly}
                        />
                        <SMFGNaCheckbox
                          checked={!!fields.occupiedFromNA}
                          onChange={checked => handleChange('occupiedFromNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    </div>
                  }
                >
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.occupiedFromNA ? 'NA' : (fields.occupiedFrom || '')}
                    onChange={e => handleChange('occupiedFrom', e.target.value)}
                    disabled={isReadOnly || !!fields.occupiedFromNA}
                    placeholder="e.g. Since 2020 or Self occupied"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Relation with applicant</span>
                      <SMFGNaCheckbox
                        checked={!!fields.occupantRelationNA}
                        onChange={checked => handleChange('occupantRelationNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.occupantRelation || ''}
                    options={SMFG_OCCUPANT_RELATION_OPTIONS}
                    onChange={val => handleChange('occupantRelation', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.occupantRelationNA}
                    placeholder="-- Select Relation --"
                    customPlaceholder="Enter custom relation..."
                  />
                </Field>
              </div>
            </div>

            {/* Container: 13. Building details (Light Deep Purple #EDE7F6) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#EDE7F6', borderColor: '#D1C4E9' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937]">13. Building details</h3>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <Field
                  label={<span className="text-[#1F2937]">Property Demarcation</span>}
                >
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgPropertyDemarcation"
                      options={['Yes', 'No']}
                      value={fields.propertyDemarcation || 'Yes'}
                      onChange={val => handleChange('propertyDemarcation', val)}
                      disabled={isReadOnly}
                    />
                  </div>
                </Field>

                <div className="md:col-span-2">
                  {(() => {
                    const isIdentLocked = !fields.identifiedThroughEditOn;
                    const identTooltip =
                      'Prefill from section 2, "Contacted Person at site (ID proof details)"';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">
                              Property Identified through
                            </span>
                            <SMFGEditSwitch
                              checked={!!fields.identifiedThroughEditOn}
                              onToggle={next =>
                                handleChange('identifiedThroughEditOn', next)
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SMFGLockInputWrapper
                          locked={isIdentLocked}
                          tooltip={identTooltip}
                          isTextarea={true}
                        >
                          <SMFGAutoTextarea
                            value={fields.identifiedThrough || ''}
                            onChange={val => handleChange('identifiedThrough', val)}
                            disabled={isReadOnly}
                            readOnly={isIdentLocked}
                            title={isIdentLocked ? identTooltip : undefined}
                            className={isIdentLocked ? 'pr-9' : ''}
                            placeholder="Identified through contact person / owner..."
                          />
                        </SMFGLockInputWrapper>
                      </Field>
                    );
                  })()}
                </div>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Type of structure</span>
                      <SMFGNaCheckbox
                        checked={!!fields.structureTypeNA}
                        onChange={checked => handleChange('structureTypeNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.structureType || ''}
                    options={SMFG_STRUCTURE_TYPE_OPTIONS}
                    onChange={val => handleChange('structureType', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.structureTypeNA}
                    placeholder="-- Select Structure Type --"
                    customPlaceholder="Enter custom structure type..."
                  />
                </Field>

                <Field label={<span className="text-[#1F2937]">Plot Area</span>}>
                  <div className="grid grid-cols-[minmax(0,1fr)_105px] gap-2">
                    <input
                      type="text"
                      inputMode="decimal"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                      value={fields.plotArea || ''}
                      onChange={e =>
                        handleChange('plotArea', sanitizePositiveFloat(e.target.value))
                      }
                      disabled={isReadOnly}
                      placeholder="Numeric area"
                    />
                    <select
                      className="w-full px-2.5 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                      value={fields.plotAreaUnit || 'sqft'}
                      onChange={e => handleChange('plotAreaUnit', e.target.value)}
                      disabled={isReadOnly}
                    >
                      {SMFG_PLOT_AREA_UNITS.map(u => (
                        <option key={u} value={u}>
                          {u}
                        </option>
                      ))}
                    </select>
                  </div>
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">No. of Floors</span>
                      <SMFGNaCheckbox
                        checked={!!fields.noOfFloorsNA}
                        onChange={checked => handleChange('noOfFloorsNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.noOfFloors || ''}
                    options={SMFG_NO_OF_FLOORS_OPTIONS}
                    onChange={val => handleChange('noOfFloors', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.noOfFloorsNA}
                    placeholder="-- Select Floors --"
                    customPlaceholder="Enter custom no. of floors..."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Floor Valued</span>
                      <SMFGNaCheckbox
                        checked={!!fields.floorValuedNA}
                        onChange={checked => handleChange('floorValuedNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.floorValued || ''}
                    options={SMFG_FLOOR_VALUED_OPTIONS}
                    onChange={val => handleChange('floorValued', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.floorValuedNA}
                    placeholder="-- Select Floor Valued --"
                    customPlaceholder="Enter custom floor valued..."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">No of unit per floor</span>
                      <SMFGNaCheckbox
                        checked={!!fields.unitsPerFloorNA}
                        onChange={checked => handleChange('unitsPerFloorNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.unitsPerFloorNA ? 'NA' : (fields.unitsPerFloor || '')}
                    onChange={e =>
                      handleChange(
                        'unitsPerFloor',
                        sanitizePositiveFloat(e.target.value)
                      )
                    }
                    disabled={isReadOnly || !!fields.unitsPerFloorNA}
                    placeholder="e.g. 1"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">No. of lifts</span>
                      <SMFGNaCheckbox
                        checked={!!fields.liftsCountNA}
                        onChange={checked => handleChange('liftsCountNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <input
                    type="text"
                    inputMode="numeric"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.liftsCountNA ? 'NA' : (fields.liftsCount || '')}
                    onChange={e =>
                      handleChange(
                        'liftsCount',
                        sanitizePositiveFloat(e.target.value)
                      )
                    }
                    disabled={isReadOnly || !!fields.liftsCountNA}
                    placeholder="e.g. 0 or NA"
                  />
                </Field>
              </div>
            </div>

            {/* Container: 14. Unit details (Light Sky Blue #E1F5FE) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#E1F5FE', borderColor: '#B3E5FC' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937]">14. Unit details</h3>

              <Field
                label={
                  <div className="flex items-center justify-between gap-2 w-full">
                    <span className="text-[#1F2937]">No. of rooms</span>
                    <SMFGNaCheckbox
                      checked={!!fields.unitRoomsNA}
                      onChange={checked => handleChange('unitRoomsNA', checked)}
                      disabled={isReadOnly}
                    />
                  </div>
                }
              >
                <SMFGAutoTextarea
                  value={fields.unitRoomsNA ? 'NA' : (fields.unitRooms || '')}
                  onChange={val => handleChange('unitRooms', val)}
                  disabled={isReadOnly || !!fields.unitRoomsNA}
                  className={fields.unitRoomsNA ? 'text-gray-500' : ''}
                  placeholder="e.g. GF:- 3-Room, 1-Toilets, 1-Hall, 1-Kitchen"
                />
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Super Built up area (Permissible Area)
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.sbuaPermissibleNA}
                        onChange={checked => handleChange('sbuaPermissibleNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <input
                    type="text"
                    inputMode="decimal"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={
                      fields.sbuaPermissibleNA ? 'NA' : (fields.sbuaPermissible || '')
                    }
                    onChange={e =>
                      handleChange(
                        'sbuaPermissible',
                        sanitizePositiveFloat(e.target.value)
                      )
                    }
                    disabled={isReadOnly || !!fields.sbuaPermissibleNA}
                    placeholder="Numeric SBUA"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Carpet area (Of Actual Area)
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.carpetAreaNA}
                        onChange={checked => handleChange('carpetAreaNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.carpetAreaNA ? 'NA' : (fields.carpetArea || '')}
                    onChange={e => handleChange('carpetArea', e.target.value)}
                    disabled={isReadOnly || !!fields.carpetAreaNA}
                    placeholder="e.g. 950 Sq.ft."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Remarks on view from property
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.viewRemarksNA}
                        onChange={checked => handleChange('viewRemarksNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.viewRemarksNA ? 'NA' : (fields.viewRemarks || '')}
                    onChange={e => handleChange('viewRemarks', e.target.value)}
                    disabled={isReadOnly || !!fields.viewRemarksNA}
                    placeholder="e.g. Normal / Open Road View"
                  />
                </Field>
              </div>
            </div>

            {/* Container: Quality, Age & Location (No Heading - Light Mint Green #E0F2E9) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#E0F2E9', borderColor: '#B7E4C7' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        15. Quality of construction
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.constructionQualityNA}
                        onChange={checked =>
                          handleChange('constructionQualityNA', checked)
                        }
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgConstructionQuality"
                      options={['Good', 'Average', 'Poor']}
                      value={
                        fields.constructionQualityNA
                          ? ''
                          : fields.constructionQuality || 'Good'
                      }
                      onChange={val => handleChange('constructionQuality', val)}
                      disabled={isReadOnly || !!fields.constructionQualityNA}
                    />
                  </div>
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">15. Interiors/Exteriors</span>
                      <SMFGNaCheckbox
                        checked={!!fields.interiorsExteriorsNA}
                        onChange={checked =>
                          handleChange('interiorsExteriorsNA', checked)
                        }
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgInteriorsExteriors"
                      options={['Good', 'Average', 'Poor']}
                      value={
                        fields.interiorsExteriorsNA
                          ? ''
                          : fields.interiorsExteriors || 'Good'
                      }
                      onChange={val => handleChange('interiorsExteriors', val)}
                      disabled={isReadOnly || !!fields.interiorsExteriorsNA}
                    />
                  </div>
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">16. Age of the property</span>
                      <SMFGNaCheckbox
                        checked={!!fields.propertyAgeNA}
                        onChange={checked => handleChange('propertyAgeNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGAffixInput
                    value={fields.propertyAgeNA ? 'NA' : (fields.propertyAge || '')}
                    onChange={val =>
                      handleChange('propertyAge', sanitizePositiveFloat(val))
                    }
                    disabled={isReadOnly || !!fields.propertyAgeNA}
                    inputMode="decimal"
                    suffix={fields.propertyAgeNA ? undefined : 'Years'}
                    placeholder="Age"
                  />
                </Field>

                <Field
                  label={
                    <span className="text-[#1F2937]">
                      Location — Type (Comm., Res, Ind, Mix)
                    </span>
                  }
                >
                  <select
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.localityType || 'Residential'}
                    onChange={e => handleChange('localityType', e.target.value)}
                    disabled={isReadOnly}
                  >
                    {SMFG_LOCALITY_TYPE_OPTIONS.map(opt => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </Field>

                <Field
                  label={
                    <span className="text-[#1F2937]">
                      Location — Class of Locality
                    </span>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.localityClass || ''}
                    options={SMFG_LOCALITY_CLASS_OPTIONS}
                    onChange={val => handleChange('localityClass', val)}
                    disabled={isReadOnly}
                    placeholder="-- Select Class of Locality --"
                    customPlaceholder="Enter custom class of locality..."
                  />
                </Field>

                <Field
                  label={
                    <span className="text-[#1F2937]">
                      Location — Site is (Dev, Under Dev)
                    </span>
                  }
                >
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgSiteDevStatus"
                      options={['Developed', 'Developing', 'Under Dev']}
                      value={fields.siteDevStatus || 'Developing'}
                      onChange={val => handleChange('siteDevStatus', val)}
                      disabled={isReadOnly}
                    />
                  </div>
                </Field>
              </div>

              <Field
                label={
                  <span className="text-[#1F2937]">
                    Location — Proximity to civic amenities/public transport
                  </span>
                }
              >
                <SMFGAutoTextarea
                  value={fields.proximityAmenities || ''}
                  onChange={val => handleChange('proximityAmenities', val)}
                  disabled={isReadOnly}
                  placeholder="Enter distance/proximity to schools, hospitals, market, public transport..."
                />
              </Field>
            </div>

            {/* Container: Vicinity, Municipal Limits, Access & Marketability (No Heading - Light Peach #FBE9E7) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#FBE9E7', borderColor: '#FFCCBC' }}
            >
              <Field
                label={
                  <span className="text-[#1F2937]">17. Close Vicinity/Landmark</span>
                }
              >
                <SMFGAutoTextarea
                  value={fields.landmark || ''}
                  onChange={val => handleChange('landmark', val)}
                  disabled={isReadOnly}
                  placeholder="Enter close vicinity / landmark..."
                />
              </Field>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-start">
                <Field
                  label={
                    <span className="text-[#1F2937]">
                      18. Property within municipal Limits
                    </span>
                  }
                >
                  <div className="grid grid-cols-1 sm:grid-cols-[160px_minmax(0,1fr)] gap-2.5 items-center">
                    <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                      <SMFGRadioGroup
                        name="smfgMunicipalLimitsChoice"
                        options={['Yes', 'No']}
                        value={fields.municipalLimitsChoice || 'Yes'}
                        onChange={val => handleChange('municipalLimitsChoice', val)}
                        disabled={isReadOnly}
                      />
                    </div>
                    <input
                      type="text"
                      className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                      value={fields.municipalLimitsDetails || ''}
                      onChange={e =>
                        handleChange('municipalLimitsDetails', e.target.value)
                      }
                      disabled={isReadOnly}
                      placeholder="GP / Limit details (e.g. BMC / BDA Limit)"
                    />
                  </div>
                </Field>

                {(() => {
                  const isMunNA = !!fields.municipalityNameNA;
                  const isMunLocked = !isMunNA && !fields.municipalityNameEditOn;
                  const munTooltip =
                    'Prefill from section 3, "18. Property within municipal Limits"';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            18. Name of Municipal Corporation
                          </span>
                          <div className="flex items-center gap-2.5">
                            <SMFGEditSwitch
                              checked={!!fields.municipalityNameEditOn}
                              onToggle={next =>
                                handleChange('municipalityNameEditOn', next)
                              }
                              disabled={isReadOnly || isMunNA}
                            />
                            <SMFGNaCheckbox
                              checked={isMunNA}
                              onChange={checked =>
                                handleChange('municipalityNameNA', checked)
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SMFGLockInputWrapper locked={isMunLocked} tooltip={munTooltip}>
                        <input
                          type="text"
                          className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 transition-all ${
                            isMunLocked ? 'pr-9 cursor-not-allowed' : ''
                          } ${isReadOnly || isMunNA ? 'cursor-not-allowed' : ''}`}
                          value={isMunNA ? 'NA' : (fields.municipalityName || '')}
                          onChange={e => handleChange('municipalityName', e.target.value)}
                          disabled={isReadOnly || isMunNA}
                          readOnly={isMunLocked}
                          title={isMunLocked ? munTooltip : undefined}
                          placeholder="Name of Municipal Corporation / GP"
                        />
                      </SMFGLockInputWrapper>
                    </Field>
                  );
                })()}

                <Field label={<span className="text-[#1F2937]">19. Site Access</span>}>
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.siteAccessRoad || ''}
                    onChange={e => handleChange('siteAccessRoad', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. 20- Feet Wide Road"
                  />
                </Field>

                <Field
                  label={
                    <span className="text-[#1F2937]">
                      19. Availability of basic amenities (Water, Sewer, Electrical, Road)
                    </span>
                  }
                >
                  <div className="space-y-2">
                    <div className="p-2.5 rounded-lg border border-gray-300 bg-white flex flex-wrap items-center justify-between gap-3">
                      <SMFGRadioGroup
                        name="smfgBasicAmenitiesChoice"
                        options={['Yes', 'No']}
                        value={fields.basicAmenitiesChoice || 'Yes'}
                        onChange={val => handleChange('basicAmenitiesChoice', val)}
                        disabled={isReadOnly}
                      />
                      <div className="flex flex-wrap items-center gap-3">
                        {SMFG_BASIC_AMENITIES_OPTIONS.map(opt => {
                          const selectedAmen: string[] = Array.isArray(
                            fields.basicAmenitiesSelected
                          )
                            ? fields.basicAmenitiesSelected
                            : [];
                          return (
                            <SMFGInlineCheckbox
                              key={opt}
                              label={opt}
                              checked={selectedAmen.includes(opt)}
                              onChange={checked => {
                                const next = checked
                                  ? Array.from(new Set([...selectedAmen, opt]))
                                  : selectedAmen.filter(x => x !== opt);
                                handleChange('basicAmenitiesSelected', next);
                              }}
                              disabled={isReadOnly}
                            />
                          );
                        })}
                      </div>
                    </div>
                  </div>
                </Field>

                <Field
                  label={<span className="text-[#1F2937]">20. Marketability</span>}
                >
                  <div className="p-2.5 rounded-lg border border-gray-300 bg-white">
                    <SMFGRadioGroup
                      name="smfgMarketability"
                      options={['Good', 'Average', 'Poor']}
                      value={fields.marketability || 'Good'}
                      onChange={val => handleChange('marketability', val)}
                      disabled={isReadOnly}
                    />
                  </div>
                </Field>

                <Field
                  label={
                    <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        20. Electricity Meter No.
                      </span>
                      <div className="flex items-center gap-3">
                        <SMFGInlineCheckbox
                          label="Not seen"
                          checked={!!fields.electricityMeterNotSeen}
                          onChange={checked =>
                            handleChange('electricityMeterNotSeen', checked)
                          }
                          disabled={isReadOnly}
                        />
                        <SMFGNaCheckbox
                          checked={!!fields.electricityMeterNoNA}
                          onChange={checked =>
                            handleChange('electricityMeterNoNA', checked)
                          }
                          disabled={isReadOnly}
                        />
                      </div>
                    </div>
                  }
                >
                  <input
                    type="text"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={
                      fields.electricityMeterNoNA ? 'NA' : (fields.electricityMeterNo || '')
                    }
                    onChange={e => handleChange('electricityMeterNo', e.target.value)}
                    disabled={isReadOnly || !!fields.electricityMeterNoNA}
                    placeholder="Enter Electricity Meter No."
                  />
                </Field>
              </div>
            </div>

            {/* Table: 21. Floor Wise Area (In Sqft.) (Light Lavender #F1E6FF) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#F1E6FF', borderColor: '#D8B4FE' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937]">
                21. Floor Wise Area (In Sqft.)
              </h3>

              <div className="overflow-x-auto rounded-lg border border-gray-300 bg-white">
                <table className="w-full text-xs text-left border-collapse min-w-[780px]">
                  <thead className="bg-purple-100/70 font-bold text-[#1F2937]">
                    <tr>
                      <th className="border-b border-r border-gray-300 p-2.5 w-44">
                        Area&apos;s
                      </th>
                      {SMFG_FLOOR_AREA_COLS.map(col => (
                        <th
                          key={col.id}
                          className="border-b border-r last:border-r-0 border-gray-300 p-2.5"
                        >
                          {col.label}
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-gray-200">
                    {SMFG_FLOOR_AREA_ROWS.map(row => (
                      <tr key={row.id}>
                        <td className="border-r border-gray-300 p-2.5 font-semibold align-middle">
                          {row.label}
                        </td>
                        {SMFG_FLOOR_AREA_COLS.map(col => {
                          const cellKey = `${row.prefix}${col.id}`;
                          const naKey = `${cellKey}NA`;
                          const isCellNA = !!fields[naKey];
                          return (
                            <td
                              key={cellKey}
                              className="border-r last:border-r-0 border-gray-300 p-2 align-top"
                            >
                              <div className="space-y-1.5">
                                <input
                                  type="text"
                                  inputMode="decimal"
                                  className="w-full px-2.5 py-1.5 rounded-md border border-gray-300 !bg-white !text-[#1F2937] text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                                  value={isCellNA ? 'NA' : (fields[cellKey] || '')}
                                  onChange={e =>
                                    handleChange(
                                      cellKey,
                                      sanitizePositiveFloat(e.target.value)
                                    )
                                  }
                                  disabled={isReadOnly || isCellNA}
                                  placeholder="0"
                                />
                                <SMFGNaCheckbox
                                  checked={isCellNA}
                                  onChange={checked => handleChange(naKey, checked)}
                                  disabled={isReadOnly}
                                />
                              </div>
                            </td>
                          );
                        })}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                {(() => {
                  const isLocked = !fields.totalActualBuaEditOn;
                  const tooltip =
                    'Auto calculating from Base. (Actual BUA) + Stilt (Actual BUA) + Ground (Actual BUA) + First (Actual BUA) + Second (Actual BUA) + Third/above (Actual BUA)';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            Total Actual (In Sqft) (GF)
                          </span>
                          <SMFGEditSwitch
                            checked={!!fields.totalActualBuaEditOn}
                            onToggle={next =>
                              handleChange('totalActualBuaEditOn', next)
                            }
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGLockInputWrapper locked={isLocked} tooltip={tooltip}>
                        <input
                          type="text"
                          inputMode="decimal"
                          className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-bold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                            isLocked ? 'pr-9 cursor-not-allowed' : ''
                          } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                          value={fields.totalActualBua || ''}
                          onChange={e =>
                            handleChange(
                              'totalActualBua',
                              sanitizePositiveFloat(e.target.value)
                            )
                          }
                          disabled={isReadOnly}
                          readOnly={isLocked}
                          title={isLocked ? tooltip : undefined}
                          placeholder="Auto total"
                        />
                      </SMFGLockInputWrapper>
                    </Field>
                  );
                })()}

                {(() => {
                  const isNA = !!fields.totalPermissibleBuaNA;
                  const isLocked = !isNA && !fields.totalPermissibleBuaEditOn;
                  const tooltip =
                    'Auto calculating from Base. (Permissible) + Stilt (Permissible) + Ground (Permissible) + First (Permissible) + Second (Permissible) + Third/above (Permissible)';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            Total Permissible (In Sqft)
                          </span>
                          <div className="flex items-center gap-2">
                            <SMFGEditSwitch
                              checked={!!fields.totalPermissibleBuaEditOn}
                              onToggle={next =>
                                handleChange('totalPermissibleBuaEditOn', next)
                              }
                              disabled={isReadOnly || isNA}
                            />
                            <SMFGNaCheckbox
                              checked={isNA}
                              onChange={checked =>
                                handleChange('totalPermissibleBuaNA', checked)
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SMFGLockInputWrapper locked={isLocked} tooltip={tooltip}>
                        <input
                          type="text"
                          inputMode="decimal"
                          className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 transition-all ${
                            isLocked ? 'pr-9 cursor-not-allowed' : ''
                          } ${isReadOnly || isNA ? 'cursor-not-allowed' : ''}`}
                          value={isNA ? 'NA' : (fields.totalPermissibleBua || '')}
                          onChange={e =>
                            handleChange(
                              'totalPermissibleBua',
                              sanitizePositiveFloat(e.target.value)
                            )
                          }
                          disabled={isReadOnly || isNA}
                          readOnly={isLocked}
                          title={isLocked ? tooltip : undefined}
                          placeholder="Auto total"
                        />
                      </SMFGLockInputWrapper>
                    </Field>
                  );
                })()}

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Saleable (In Sqft)</span>
                      <SMFGNaCheckbox
                        checked={!!fields.saleableAreaNA}
                        onChange={checked => handleChange('saleableAreaNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <input
                    type="text"
                    inputMode="decimal"
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                    value={fields.saleableAreaNA ? 'NA' : (fields.saleableArea || '')}
                    onChange={e =>
                      handleChange(
                        'saleableArea',
                        sanitizePositiveFloat(e.target.value)
                      )
                    }
                    disabled={isReadOnly || !!fields.saleableAreaNA}
                    placeholder="Numeric area"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Composite Extra Coverage&apos;s
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.compositeExtraCoverageNA}
                        onChange={checked =>
                          handleChange('compositeExtraCoverageNA', checked)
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
                      fields.compositeExtraCoverageNA
                        ? 'NA'
                        : (fields.compositeExtraCoverage || '')
                    }
                    onChange={e =>
                      handleChange('compositeExtraCoverage', e.target.value)
                    }
                    disabled={isReadOnly || !!fields.compositeExtraCoverageNA}
                    placeholder="e.g. 0%"
                  />
                </Field>
              </div>
            </div>

            {/* Table: 22. (A)Description of Constructed Area and Rates (Light Coral #FFE8E5) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#FFE8E5', borderColor: '#FECDD3' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937]">
                22. (A)Description of Constructed Area and Rates
              </h3>

              {/* Row 1: Land */}
              <div className="rounded-lg border border-rose-200 bg-white/80 p-4 space-y-3">
                <p className="text-xs font-bold text-[#1F2937]">
                  Land (sqyds.).....(i)(As per Sale deed)
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {(() => {
                    const isLocked = !fields.landAreaEditOn;
                    const tooltip = 'Prefill from section 3, "Plot Area"';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">Area</span>
                            <SMFGEditSwitch
                              checked={!!fields.landAreaEditOn}
                              onToggle={next => handleChange('landAreaEditOn', next)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SMFGLockInputWrapper locked={isLocked} tooltip={tooltip}>
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 transition-all ${
                              isLocked ? 'pr-9 cursor-not-allowed' : ''
                            } ${isReadOnly ? 'cursor-not-allowed' : ''}`}
                            value={fields.landArea || ''}
                            onChange={e =>
                              handleChange(
                                'landArea',
                                sanitizePositiveFloat(e.target.value)
                              )
                            }
                            disabled={isReadOnly}
                            readOnly={isLocked}
                            title={isLocked ? tooltip : undefined}
                            placeholder="Land Area"
                          />
                        </SMFGLockInputWrapper>
                      </Field>
                    );
                  })()}

                  <Field label={<span className="text-[#1F2937]">Rate (in Rs.)</span>}>
                    <SMFGAffixInput
                      value={fields.landRate || ''}
                      onChange={val =>
                        handleChange('landRate', sanitizePositiveFloat(val))
                      }
                      disabled={isReadOnly}
                      prefix="Rs."
                      inputMode="decimal"
                      placeholder="Land Rate"
                    />
                  </Field>

                  {(() => {
                    const isLocked = !fields.landValueEditOn;
                    const tooltip =
                      'Auto calculating from Land Area * Land Rate (in Rs.)';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">Amount (in Rs.)</span>
                            <SMFGEditSwitch
                              checked={!!fields.landValueEditOn}
                              onToggle={next => handleChange('landValueEditOn', next)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SMFGAffixInput
                          value={fields.landValue || ''}
                          onChange={val =>
                            handleChange('landValue', sanitizePositiveFloat(val))
                          }
                          disabled={isReadOnly}
                          readOnly={isLocked}
                          locked={isLocked}
                          tooltip={tooltip}
                          prefix="Rs."
                          inputMode="decimal"
                          className="font-bold"
                          placeholder="Auto calculated"
                        />
                      </Field>
                    );
                  })()}
                </div>
              </div>

              {/* Row 2: Construction */}
              <div className="rounded-lg border border-rose-200 bg-white/80 p-4 space-y-3">
                <p className="text-xs font-bold text-[#1F2937]">
                  Construction /Composite Rate (sqft) Measured BUA ......(A) (RCC GF)
                </p>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-end">
                  {(() => {
                    const isNA = !!fields.constAreaNA;
                    const isLocked = !isNA && !fields.constAreaEditOn;
                    const tooltip =
                      'Prefill from section 3, "Total Actual (In Sqft) (GF)"';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">Area</span>
                            <div className="flex items-center gap-2">
                              <SMFGEditSwitch
                                checked={!!fields.constAreaEditOn}
                                onToggle={next => handleChange('constAreaEditOn', next)}
                                disabled={isReadOnly || isNA}
                              />
                              <SMFGNaCheckbox
                                checked={isNA}
                                onChange={checked => handleChange('constAreaNA', checked)}
                                disabled={isReadOnly}
                              />
                            </div>
                          </div>
                        }
                      >
                        <SMFGLockInputWrapper locked={isLocked} tooltip={tooltip}>
                          <input
                            type="text"
                            inputMode="decimal"
                            className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm font-semibold focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 transition-all ${
                              isLocked ? 'pr-9 cursor-not-allowed' : ''
                            } ${isReadOnly || isNA ? 'cursor-not-allowed' : ''}`}
                            value={isNA ? 'NA' : (fields.constArea || '')}
                            onChange={e =>
                              handleChange(
                                'constArea',
                                sanitizePositiveFloat(e.target.value)
                              )
                            }
                            disabled={isReadOnly || isNA}
                            readOnly={isLocked}
                            title={isLocked ? tooltip : undefined}
                            placeholder="Construction Area"
                          />
                        </SMFGLockInputWrapper>
                      </Field>
                    );
                  })()}

                  <Field
                    label={
                      <div className="flex items-center justify-between gap-2 w-full">
                        <span className="text-[#1F2937]">Rate (in Rs.)</span>
                        <SMFGNaCheckbox
                          checked={!!fields.constRateNA}
                          onChange={checked => handleChange('constRateNA', checked)}
                          disabled={isReadOnly}
                        />
                      </div>
                    }
                  >
                    <SMFGAffixInput
                      value={fields.constRateNA ? 'NA' : (fields.constRate || '')}
                      onChange={val =>
                        handleChange('constRate', sanitizePositiveFloat(val))
                      }
                      disabled={isReadOnly || !!fields.constRateNA}
                      prefix={fields.constRateNA ? undefined : 'Rs.'}
                      inputMode="decimal"
                      placeholder="Construction Rate"
                    />
                  </Field>

                  {(() => {
                    const isLocked = !fields.constAmountEditOn;
                    const tooltip =
                      'Auto calculating from Construction Area * Construction Rate (in Rs.)';
                    return (
                      <Field
                        label={
                          <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                            <span className="text-[#1F2937]">Amount (in Rs.)</span>
                            <SMFGEditSwitch
                              checked={!!fields.constAmountEditOn}
                              onToggle={next => handleChange('constAmountEditOn', next)}
                              disabled={isReadOnly}
                            />
                          </div>
                        }
                      >
                        <SMFGAffixInput
                          value={fields.constAmount || ''}
                          onChange={val =>
                            handleChange('constAmount', sanitizePositiveFloat(val))
                          }
                          disabled={isReadOnly}
                          readOnly={isLocked}
                          locked={isLocked}
                          tooltip={tooltip}
                          prefix="Rs."
                          inputMode="decimal"
                          className="font-bold"
                          placeholder="Auto calculated"
                        />
                      </Field>
                    );
                  })()}
                </div>
              </div>

              {/* Additional Fields */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Stage of construction</span>
                      <SMFGNaCheckbox
                        checked={!!fields.stageOfConstructionNA}
                        onChange={checked =>
                          handleChange('stageOfConstructionNA', checked)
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
                      fields.stageOfConstructionNA
                        ? 'NA'
                        : (fields.stageOfConstruction || '')
                    }
                    onChange={e =>
                      handleChange('stageOfConstruction', e.target.value)
                    }
                    disabled={isReadOnly || !!fields.stageOfConstructionNA}
                    placeholder="e.g. 100%"
                  />
                </Field>

                {(() => {
                  const isNA = !!fields.stagePercentNA;
                  const isLocked = !isNA && !fields.stagePercentEditOn;
                  const tooltip = 'Prefill from section 3, "Stage of construction"';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">Stage %</span>
                          <div className="flex items-center gap-2">
                            <SMFGEditSwitch
                              checked={!!fields.stagePercentEditOn}
                              onToggle={next =>
                                handleChange('stagePercentEditOn', next)
                              }
                              disabled={isReadOnly || isNA}
                            />
                            <SMFGNaCheckbox
                              checked={isNA}
                              onChange={checked =>
                                handleChange('stagePercentNA', checked)
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SMFGLockInputWrapper locked={isLocked} tooltip={tooltip}>
                        <input
                          type="text"
                          className={`w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 transition-all ${
                            isLocked ? 'pr-9 cursor-not-allowed' : ''
                          } ${isReadOnly || isNA ? 'cursor-not-allowed' : ''}`}
                          value={isNA ? 'NA' : (fields.stagePercent || '')}
                          onChange={e => handleChange('stagePercent', e.target.value)}
                          disabled={isReadOnly || isNA}
                          readOnly={isLocked}
                          title={isLocked ? tooltip : undefined}
                          placeholder="e.g. 100%"
                        />
                      </SMFGLockInputWrapper>
                    </Field>
                  );
                })()}

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Recommended %</span>
                      <SMFGNaCheckbox
                        checked={!!fields.recommendedPercentNA}
                        onChange={checked =>
                          handleChange('recommendedPercentNA', checked)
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
                      fields.recommendedPercentNA
                        ? 'NA'
                        : (fields.recommendedPercent || '')
                    }
                    onChange={e => handleChange('recommendedPercent', e.target.value)}
                    disabled={isReadOnly || !!fields.recommendedPercentNA}
                    placeholder="e.g. 100%"
                  />
                </Field>

                {(() => {
                  const isLocked = !fields.buildingValueEditOn;
                  const tooltip =
                    'Auto calculating from Construction Amount (in Rs.) * (Recommended % / 100)';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">Total Building Value</span>
                          <SMFGEditSwitch
                            checked={!!fields.buildingValueEditOn}
                            onToggle={next =>
                              handleChange('buildingValueEditOn', next)
                            }
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGAffixInput
                        value={fields.buildingValue || ''}
                        onChange={val =>
                          handleChange('buildingValue', sanitizePositiveFloat(val))
                        }
                        disabled={isReadOnly}
                        readOnly={isLocked}
                        locked={isLocked}
                        tooltip={tooltip}
                        prefix="Rs."
                        inputMode="decimal"
                        className="font-bold"
                        placeholder="Auto calculated"
                      />
                    </Field>
                  );
                })()}
              </div>
            </div>

            {/* Table: 22. (B)Value of Extra Amenities (Light Seafoam #E6FAF5) */}
            <div
              className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
              style={{ backgroundColor: '#E6FAF5', borderColor: '#A7F3D0' }}
            >
              <h3 className="text-sm font-bold text-[#1F2937]">
                22. (B)Value of Extra Amenities
              </h3>

              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                {SMFG_AMENITY_FIELDS.map(af => {
                  const isNA = !!fields[af.naKey];
                  return (
                    <Field
                      key={af.key}
                      label={
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">{af.label}</span>
                          <SMFGNaCheckbox
                            checked={isNA}
                            onChange={checked => handleChange(af.naKey, checked)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGAffixInput
                        value={isNA ? 'NA' : (fields[af.key] || '')}
                        onChange={val =>
                          handleChange(af.key, sanitizePositiveFloat(val))
                        }
                        disabled={isReadOnly || isNA}
                        prefix={isNA ? undefined : 'Rs.'}
                        inputMode="decimal"
                        placeholder="0"
                      />
                    </Field>
                  );
                })}

                {(() => {
                  const isLocked = !fields.totalAmenitiesChargesEditOn;
                  const tooltip =
                    'Auto calculating from Car Parking + PLC + IDC + EDC + Power Backup + Club Membership + Other';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            Total Amenities charges (in Rs.)
                          </span>
                          <SMFGEditSwitch
                            checked={!!fields.totalAmenitiesChargesEditOn}
                            onToggle={next =>
                              handleChange('totalAmenitiesChargesEditOn', next)
                            }
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGAffixInput
                        value={fields.totalAmenitiesCharges || ''}
                        onChange={val =>
                          handleChange(
                            'totalAmenitiesCharges',
                            sanitizePositiveFloat(val)
                          )
                        }
                        disabled={isReadOnly}
                        readOnly={isLocked}
                        locked={isLocked}
                        tooltip={tooltip}
                        prefix="Rs."
                        inputMode="decimal"
                        className="font-bold"
                        placeholder="Auto sum"
                      />
                    </Field>
                  );
                })()}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-end">
                {(() => {
                  const isLocked = !fields.marketValueEditOn;
                  const tooltip =
                    'Auto calculating from Land Amount (in Rs.) + Total Building Value + Total Amenities charges (in Rs.)';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            Market Value of Property as on date of Valuation (in Rs.) (i+ii)
                          </span>
                          <SMFGEditSwitch
                            checked={!!fields.marketValueEditOn}
                            onToggle={next => handleChange('marketValueEditOn', next)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGAffixInput
                        value={fields.marketValue || ''}
                        onChange={val =>
                          handleChange('marketValue', sanitizePositiveFloat(val))
                        }
                        disabled={isReadOnly}
                        readOnly={isLocked}
                        locked={isLocked}
                        tooltip={tooltip}
                        prefix="Rs."
                        inputMode="decimal"
                        className="font-bold"
                        placeholder="Auto calculated"
                      />
                    </Field>
                  );
                })()}

                {(() => {
                  const isLocked = !fields.distressValueEditOn;
                  const tooltip =
                    'Auto calculating from Market Value of Property as on date of Valuation (in Rs.) (i+ii) * 0.80';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            Forced Sale Value (80%)
                          </span>
                          <SMFGEditSwitch
                            checked={!!fields.distressValueEditOn}
                            onToggle={next => handleChange('distressValueEditOn', next)}
                            disabled={isReadOnly}
                          />
                        </div>
                      }
                    >
                      <SMFGAffixInput
                        value={fields.distressValue || ''}
                        onChange={val =>
                          handleChange('distressValue', sanitizePositiveFloat(val))
                        }
                        disabled={isReadOnly}
                        readOnly={isLocked}
                        locked={isLocked}
                        tooltip={tooltip}
                        prefix="Rs."
                        inputMode="decimal"
                        className="font-bold"
                        placeholder="Auto calculated"
                      />
                    </Field>
                  );
                })()}

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">Circle Rate (in Rs.)</span>
                      <SMFGNaCheckbox
                        checked={!!fields.circleRateNA}
                        onChange={checked => handleChange('circleRateNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGAffixInput
                    value={fields.circleRateNA ? 'NA' : (fields.circleRate || '')}
                    onChange={val =>
                      handleChange('circleRate', sanitizePositiveFloat(val))
                    }
                    disabled={isReadOnly || !!fields.circleRateNA}
                    prefix={fields.circleRateNA ? undefined : 'Rs.'}
                    inputMode="decimal"
                    placeholder="Circle Rate"
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Approx. Rentals in case of 100% complete property (in Rs.)
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.approxRentalsNA}
                        onChange={checked => handleChange('approxRentalsNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGAffixInput
                    value={fields.approxRentalsNA ? 'NA' : (fields.approxRentals || '')}
                    onChange={val =>
                      handleChange('approxRentals', sanitizePositiveFloat(val))
                    }
                    disabled={isReadOnly || !!fields.approxRentalsNA}
                    prefix={fields.approxRentalsNA ? undefined : 'Rs.'}
                    inputMode="decimal"
                    placeholder="Approx. Rentals"
                  />
                </Field>
              </div>
            </div>

            {/* Table: Structural & Soil Details (No Heading - Light Buttercream #FEF9E7) */}
            <div
              className="rounded-xl border p-5 text-[#1F2937]"
              style={{ backgroundColor: '#FEF9E7', borderColor: '#FDE68A' }}
            >
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4 items-start">
                <Field
                  label={
                    <span className="text-[#1F2937]">
                      Seismic zone (I/II/III/IV/V)
                    </span>
                  }
                >
                  <select
                    className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:cursor-not-allowed transition-all"
                    value={fields.seismicZone || 'III'}
                    onChange={e => handleChange('seismicZone', e.target.value)}
                    disabled={isReadOnly}
                  >
                    {SMFG_SEISMIC_ZONES.map(z => (
                      <option key={z} value={z}>
                        {z}
                      </option>
                    ))}
                  </select>
                </Field>

                {(() => {
                  const isNA = !!fields.structuralStructureTypeNA;
                  const isLocked = !isNA && !fields.structuralStructureTypeEditOn;
                  const tooltip = 'Prefill from section 3, "Type of structure"';
                  return (
                    <Field
                      label={
                        <div className="flex flex-wrap items-center justify-between gap-2 w-full">
                          <span className="text-[#1F2937]">
                            Structure type (RCC/Load Bearing/MIS)
                          </span>
                          <div className="flex items-center gap-2">
                            <SMFGEditSwitch
                              checked={!!fields.structuralStructureTypeEditOn}
                              onToggle={next =>
                                handleChange('structuralStructureTypeEditOn', next)
                              }
                              disabled={isReadOnly || isNA}
                            />
                            <SMFGNaCheckbox
                              checked={isNA}
                              onChange={checked =>
                                handleChange('structuralStructureTypeNA', checked)
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        </div>
                      }
                    >
                      <SMFGDropdownWithCustom
                        value={
                          isNA ? 'NA' : (fields.structuralStructureType || '')
                        }
                        options={SMFG_STRUCTURE_TYPE_OPTIONS}
                        onChange={val => handleChange('structuralStructureType', val)}
                        disabled={isReadOnly}
                        isNA={isNA}
                        isLocked={isLocked}
                        title={isLocked ? tooltip : undefined}
                        placeholder="-- Select Structure type --"
                        customPlaceholder="Enter custom structure type..."
                      />
                    </Field>
                  );
                })()}

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Footing type (Independent type/Raft footing/Pile footing)
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.footingTypeNA}
                        onChange={checked => handleChange('footingTypeNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.footingType || ''}
                    options={SMFG_FOOTING_TYPE_OPTIONS}
                    onChange={val => handleChange('footingType', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.footingTypeNA}
                    placeholder="-- Select Footing type --"
                    customPlaceholder="Enter custom footing type..."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Roof type (RCC slab/AC roofing/T-Iron Stone Slab/Tin shed/Wooden grinder)
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.roofTypeNA}
                        onChange={checked => handleChange('roofTypeNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.roofType || ''}
                    options={SMFG_ROOF_TYPE_OPTIONS}
                    onChange={val => handleChange('roofType', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.roofTypeNA}
                    placeholder="-- Select Roof type --"
                    customPlaceholder="Enter custom roof type..."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Type of masonry (Brick/Stone / Concrete)
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.masonryTypeNA}
                        onChange={checked => handleChange('masonryTypeNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.masonryType || ''}
                    options={SMFG_MASONRY_TYPE_OPTIONS}
                    onChange={val => handleChange('masonryType', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.masonryTypeNA}
                    placeholder="-- Select Type of masonry --"
                    customPlaceholder="Enter custom masonry type..."
                  />
                </Field>

                <Field
                  label={
                    <div className="flex items-center justify-between gap-2 w-full">
                      <span className="text-[#1F2937]">
                        Type of soil (BC/Granullar/ Hard rock)
                      </span>
                      <SMFGNaCheckbox
                        checked={!!fields.soilTypeNA}
                        onChange={checked => handleChange('soilTypeNA', checked)}
                        disabled={isReadOnly}
                      />
                    </div>
                  }
                >
                  <SMFGDropdownWithCustom
                    value={fields.soilType || ''}
                    options={SMFG_SOIL_TYPE_OPTIONS}
                    onChange={val => handleChange('soilType', val)}
                    disabled={isReadOnly}
                    isNA={!!fields.soilTypeNA}
                    placeholder="-- Select Type of soil --"
                    customPlaceholder="Enter custom soil type..."
                  />
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* ═══════════════════════════════════════════════════════════════
            SECTION 4: FLOORWISE DETAILS OF USAGE OF PROPERTY:
        ═══════════════════════════════════════════════════════════════ */}
        <Section
          title="FLOORWISE DETAILS OF USAGE OF PROPERTY:"
          number={4}
          id="sec-floorwise-usage"
        >
          {/* Table: FLOORWISE DETAILS OF USAGE OF PROPERTY: (Light Periwinkle #EBF0FF) */}
          <div
            className="rounded-xl border p-5 space-y-4 text-[#1F2937]"
            style={{ backgroundColor: '#EBF0FF', borderColor: '#C7D6FF' }}
          >
            <h3 className="text-sm font-bold text-[#1F2937] uppercase tracking-wide">
              FLOORWISE DETAILS OF USAGE OF PROPERTY:
            </h3>

            <div className="overflow-x-auto rounded-lg border border-gray-300 bg-white">
              <table className="w-full text-xs text-left border-collapse min-w-[920px]">
                <thead className="bg-indigo-100/70 font-bold text-[#1F2937]">
                  <tr>
                    <th className="border-b border-r border-gray-300 p-3 w-40">
                      FLOOR
                    </th>
                    <th className="border-b border-r border-gray-300 p-3 min-w-[190px]">
                      USAGE
                    </th>
                    <th className="border-b border-r border-gray-300 p-3 min-w-[140px]">
                      UNITS
                    </th>
                    <th className="border-b border-r border-gray-300 p-3 min-w-[200px]">
                      IF TENANTED, YR OF CURRENT TENANCY
                    </th>
                    <th className="border-b border-gray-300 p-3 min-w-[180px]">
                      RENTAL ASSESSEMENT
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-200">
                  {normalizeSMFGFloorwiseUsageRows(fields.floorwiseUsageRows).map(
                    (row, idx) => (
                      <tr key={row.floor}>
                        <td className="border-r border-gray-300 p-3 font-bold text-[#1F2937] align-top">
                          <div className="space-y-2">
                            <div className="text-sm font-semibold">{row.floor}</div>
                            <SMFGNaCheckbox
                              checked={!!row.rowNA}
                              onChange={checked =>
                                handleFloorwiseUsagePatch(idx, { rowNA: checked })
                              }
                              disabled={isReadOnly}
                            />
                          </div>
                        </td>

                        <td className="border-r border-gray-300 p-2.5 align-top">
                          <div className="space-y-1.5">
                            <div className="flex justify-end">
                              <SMFGNaCheckbox
                                checked={!!row.usageNA}
                                onChange={checked =>
                                  handleFloorwiseUsagePatch(idx, { usageNA: checked })
                                }
                                disabled={isReadOnly}
                              />
                            </div>
                            <SMFGDropdownWithCustom
                              value={row.usage}
                              options={SMFG_FLOOR_USAGE_OPTIONS}
                              onChange={val =>
                                handleFloorwiseUsagePatch(idx, { usage: val })
                              }
                              disabled={isReadOnly}
                              isNA={!!row.usageNA}
                              placeholder="-- Select Usage --"
                              customPlaceholder="Enter custom usage..."
                            />
                          </div>
                        </td>

                        <td className="border-r border-gray-300 p-2.5 align-top">
                          <div className="space-y-1.5">
                            <div className="flex justify-end">
                              <SMFGNaCheckbox
                                checked={!!row.unitsNA}
                                onChange={checked =>
                                  handleFloorwiseUsagePatch(idx, { unitsNA: checked })
                                }
                                disabled={isReadOnly}
                              />
                            </div>
                            <input
                              type="text"
                              inputMode="numeric"
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                              value={row.unitsNA ? 'NA' : row.units}
                              onChange={e =>
                                handleFloorwiseUsagePatch(idx, {
                                  units: sanitizePositiveFloat(e.target.value),
                                })
                              }
                              disabled={isReadOnly || !!row.unitsNA}
                              placeholder="No. of units"
                            />
                          </div>
                        </td>

                        <td className="border-r border-gray-300 p-2.5 align-top">
                          <div className="space-y-1.5">
                            <div className="flex justify-end">
                              <SMFGNaCheckbox
                                checked={!!row.tenantedYearNA}
                                onChange={checked =>
                                  handleFloorwiseUsagePatch(idx, {
                                    tenantedYearNA: checked,
                                  })
                                }
                                disabled={isReadOnly}
                              />
                            </div>
                            <input
                              type="text"
                              className="w-full px-3 py-2.5 rounded-lg border border-gray-300 !bg-white !text-[#1F2937] text-sm focus:outline-none focus:ring-2 focus:ring-emerald-500/30 disabled:text-gray-500 disabled:cursor-not-allowed transition-all"
                              value={row.tenantedYearNA ? 'NA' : row.tenantedYear}
                              onChange={e =>
                                handleFloorwiseUsagePatch(idx, {
                                  tenantedYear: e.target.value,
                                })
                              }
                              disabled={isReadOnly || !!row.tenantedYearNA}
                              placeholder="e.g. Self or years"
                            />
                          </div>
                        </td>

                        <td className="p-2.5 align-top">
                          <div className="space-y-1.5">
                            <div className="flex justify-end">
                              <SMFGNaCheckbox
                                checked={!!row.rentalAssessmentNA}
                                onChange={checked =>
                                  handleFloorwiseUsagePatch(idx, {
                                    rentalAssessmentNA: checked,
                                  })
                                }
                                disabled={isReadOnly}
                              />
                            </div>
                            <SMFGAffixInput
                              value={
                                row.rentalAssessmentNA ? 'NA' : row.rentalAssessment
                              }
                              onChange={val =>
                                handleFloorwiseUsagePatch(idx, {
                                  rentalAssessment: sanitizePositiveFloat(val),
                                })
                              }
                              disabled={isReadOnly || !!row.rentalAssessmentNA}
                              prefix={row.rentalAssessmentNA ? undefined : 'Rs.'}
                              inputMode="decimal"
                              placeholder="Rental amount"
                            />
                          </div>
                        </td>
                      </tr>
                    )
                  )}
                </tbody>
              </table>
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
