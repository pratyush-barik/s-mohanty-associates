'use client';

import { useState, useMemo, useCallback, useEffect } from 'react';
import { saveReportDraft } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import { SignatureStampControl,
  BankReportHeader,
  Section,
  Field,
  UnitInput,
  SelectWithCustom,
  STANDARD_STRUCTURE_OPTIONS,
  STANDARD_ROOF_OPTIONS,
  BaseDateInput,
  inputCls,
  selectCls,
  textareaCls,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotographsSection,
  ReportActionBar,
  FloatingNavigator,
  NavItem,
  formatReportDate,
  getEarliestFieldVisit,
  BasePhotoBucketModal,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  DocumentsProvidedCheckboxGroup,
  resolveReportService,
  resolveReportSubject,
  resolveInitialPurposeValue,
} from '../BaseBankReportComponents';
import { sanitizePositiveFloatWithNA, extractDecimalFromLegacy, parseSafeFloat } from '@/lib/bank-input-constraints';
import { formatIndianCurrency, rupeesInWords } from '@/lib/numberToWords';
import {
  PDFAyeFinanceRenderer,
  AyeFinanceFields,
  AyeBoundaryRow,
  AyeAreaRow,
} from '@/lib/banks/pdf-aye-finance-renderer';
import {
  Plus,
  Trash2,
  Coins,
} from 'lucide-react';

export const AYE_FINANCE_CONFIG: BankConfig = {
  bankId: 'AYE FINANCE LTD',
  subTemplateId: '',
  displayName: 'Aye Finance Ltd',
  defaultValues: {},
  getPDFRenderer: (fields: any, projectCode?: string) =>
    new PDFAyeFinanceRenderer({ ...fields, projectCode }),
};

export interface AyeFinanceProps extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
  onResetWizard?: () => void;
}

const NAV_SECTIONS: NavItem[] = [
  { id: 'section-header', title: 'Header & Reference' },
  { id: 'section-1', title: 'General Details' },
  { id: 'section-2', title: 'Structure & Specifications' },
  { id: 'section-3', title: 'Property Under Reference' },
  { id: 'section-4', title: 'Valuation Analysis' },
  { id: 'section-5', title: 'Marketability' },
  { id: 'section-6', title: 'Documents Submitted' },
  { id: 'section-7', title: 'Remarks & Observations' },
  { id: 'section-8', title: 'Declaration' },
  { id: 'sec-documents', title: 'Property Documents' },
  { id: 'sec-maps', title: 'Location Maps' },
  { id: 'sec-photos', title: 'Site Photographs' },
];

const EMPTY_BOUNDARIES: AyeBoundaryRow[] = [
  { direction: 'East', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
  { direction: 'West', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
  { direction: 'North', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
  { direction: 'South', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
];

const EMPTY_AREA_ROWS: AyeAreaRow[] = [
  { floor: 'Ground', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
  { floor: 'First', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
  { floor: 'Second', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
  { floor: 'Total', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
];

export default function AyeFinance({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  onResetWizard,
}: AyeFinanceProps) {
  const isReadOnly = isReadOnlyProp || userRole === 'viewer' || status === 'completed';

  // ── State Initialization ──────────────────────────────────────────
  const [fields, setFields] = useState<Record<string, any>>(() => {
    const raw = rawInitialFields || {};
    const earliestVisit = getEarliestFieldVisit(bucketImages, prefill);
    const visitDate = raw.dateOfSiteVisit || raw.inspectionDate || earliestVisit?.date || '';
    const repDate = raw.dateOfReport || formatReportDate(new Date());

    return {
      ...raw,
      // Top Reference & Header
      refNo: raw.refNo || projectCode || '',
      dateOfSiteVisit: visitDate,
      dateOfReport: repDate,
      purposeOfValuation: resolveInitialPurposeValue(raw.purposeOfValuation, prefill, raw),
      ascCode: raw.ascCode || '',
      valuerName: raw.valuerName || 'S MOHANTY ASSOCIATES',

      // I. General Details
      applicationNo: raw.applicationNo ?? projectCode ?? '',
      valuationRequestedByBranch: raw.valuationRequestedByBranch ?? '',
      typeOfLoan: raw.typeOfLoan ?? '',
      nameOfCustomer: raw.nameOfCustomer ?? prefill?.contactName ?? '',
      propertyAddressFiring: raw.propertyAddressFiring ?? prefill?.propertyAddress ?? '',
      propertyAddressLegal: raw.propertyAddressLegal ?? prefill?.propertyAddress ?? '',
      propertyAddressSite: raw.propertyAddressSite ?? prefill?.propertyAddress ?? '',
      nameAsPerBoardPlate: raw.nameAsPerBoardPlate ?? '',
      nameOfPropertyOwner: raw.nameOfPropertyOwner ?? prefill?.ownerName ?? '',
      approvalAuthorityDetails: raw.approvalAuthorityDetails ?? '',
      contactPersonDetails: raw.contactPersonDetails ?? '',
      briefDescriptionOfProperty: raw.briefDescriptionOfProperty ?? '',
      nearbyLandmark: raw.nearbyLandmark ?? (prefill as any)?.landmark ?? '',
      classificationOfLocality: raw.classificationOfLocality ?? 'Middle Class',
      natureOfLocality: raw.natureOfLocality ?? '',
      anyNegativeToLocality: raw.anyNegativeToLocality ?? '',

      proximityCivicAmenities: raw.proximityCivicAmenities ?? 'Yes',
      nearestRailwayStation: raw.nearestRailwayStation ?? '',
      nearestBusStop: raw.nearestBusStop ?? '',
      nearestHospital: raw.nearestHospital ?? '',
      distanceFromCityCenter: raw.distanceFromCityCenter ?? '',
      modeOfTransportAccessibility: raw.modeOfTransportAccessibility ?? '',
      landTenure: raw.landTenure ?? 'Freehold',
      landTenureDetails: raw.landTenureDetails ?? '',
      approvedPlanDetails: raw.approvedPlanDetails ?? '',

      // Boundaries
      boundaries: raw.boundaries || EMPTY_BOUNDARIES,
      boundariesMatching: raw.boundariesMatching ?? '',
      propertyFallsInMcdList: raw.propertyFallsInMcdList ?? '',
      propertyEasilyIdentifiable: raw.propertyEasilyIdentifiable ?? '',
      identifiedOnOurOwn: raw.identifiedOnOurOwn ?? '',
      propertyDemarcated: raw.propertyDemarcated ?? 'No',
      hasElectricWaterDrainage: raw.hasElectricWaterDrainage ?? 'Yes',
      accessRoadWidth: raw.accessRoadWidth ?? '',

      // II. Structure & Specifications
      typeOfConstruction: raw.typeOfConstruction ?? '',
      yearOfConstruction: raw.yearOfConstruction ?? '',
      ageOfProperty: raw.ageOfProperty ?? '',
      estimatedFutureLife: raw.estimatedFutureLife ?? '',
      presentConditionOfBuilding: raw.presentConditionOfBuilding ?? 'Good',
      noOfFloors: raw.noOfFloors ?? '',
      permittedUseOfProperty: raw.permittedUseOfProperty ?? '',
      onSiteActualUse: raw.onSiteActualUse ?? '',
      stageOfConstruction: raw.stageOfConstruction ?? '',
      noOfUnitsPerFloor: raw.noOfUnitsPerFloor ?? '',
      accommodationDetails: raw.accommodationDetails ?? '',

      // Setbacks
      setbackFrontByeLaws: raw.setbackFrontByeLaws ?? '',
      setbackLhsByeLaws: raw.setbackLhsByeLaws ?? '',
      setbackRhsByeLaws: raw.setbackRhsByeLaws ?? '',
      setbackRearByeLaws: raw.setbackRearByeLaws ?? '',
      setbackFrontActual: raw.setbackFrontActual ?? '',
      setbackLhsActual: raw.setbackLhsActual ?? '',
      setbackRhsActual: raw.setbackRhsActual ?? '',
      setbackRearActual: raw.setbackRearActual ?? '',

      // III. Property Under Reference
      unitConfiguration: raw.unitConfiguration ?? '',
      typeOfRoofing: raw.typeOfRoofing ?? '',
      typeOfFlooring: raw.typeOfFlooring ?? '',
      doorsWindows: raw.doorsWindows ?? '',
      kitchenPlatformSink: raw.kitchenPlatformSink ?? '',
      plumbingType: raw.plumbingType ?? 'Concealed',
      electricalInstallation: raw.electricalInstallation ?? '',
      anyOtherAmenities: raw.anyOtherAmenities ?? '',

      areaRows: raw.areaRows || EMPTY_AREA_ROWS,
      finalCarpetAreaConsidered: raw.finalCarpetAreaConsidered ?? '',
      consideredBuaSbua: raw.consideredBuaSbua ?? '',
      structureConfirmingToByeLaws: raw.structureConfirmingToByeLaws ?? '',

      deviationFromByeLaws: raw.deviationFromByeLaws ?? '',
      deviationCriticalNonCritical: raw.deviationCriticalNonCritical ?? '',
      riskOfDemolition: raw.riskOfDemolition ?? 'Low',
      mixedUseDetails: raw.mixedUseDetails ?? '',
      propertyCurrentlyOccupiedBy: raw.propertyCurrentlyOccupiedBy ?? 'Self',
      occupiedSinceWhen: raw.occupiedSinceWhen ?? '',
      structureConcernsEarthquake: raw.structureConcernsEarthquake ?? '',
      estimateGivenByCustomer: raw.estimateGivenByCustomer ?? '',
      estimateValidOrNot: raw.estimateValidOrNot ?? '',

      // IV. Valuation
      landAreaSqft: raw.landAreaSqft ?? '',
      landRatePerSqft: raw.landRatePerSqft ?? '',
      landValueTotal: raw.landValueTotal ?? '',
      consideredBuaGf: raw.consideredBuaGf ?? '',
      rateConstructionBuilding: raw.rateConstructionBuilding ?? '',
      depreciationRatePerAnnum: raw.depreciationRatePerAnnum ?? '1.0',
      depreciationRatePastAge: raw.depreciationRatePastAge ?? '',
      lessImmediateRepairs: raw.lessImmediateRepairs ?? 'NA',
      constructionValueBuilding: raw.constructionValueBuilding ?? '',
      presentMarketValueCombined: raw.presentMarketValueCombined ?? '',
      marketValue100Percent: raw.marketValue100Percent ?? '',

      apartmentConsideredArea: raw.apartmentConsideredArea ?? 'NA',
      apartmentMarketRate: raw.apartmentMarketRate ?? 'NA',
      apartmentFairMarketValue: raw.apartmentFairMarketValue ?? 'NA',
      apartmentPresentWorkStageValue: raw.apartmentPresentWorkStageValue ?? 'NA',

      governmentCircleValue: raw.governmentCircleValue ?? '',
      insuranceValue: raw.insuranceValue ?? 'NA',
      forcedSalePct: raw.forcedSalePct ?? '80',
      forcedSaleValue: raw.forcedSaleValue ?? '',
      conservativePct: raw.conservativePct ?? '90',
      conservativeValue: raw.conservativeValue ?? '',

      // V. Marketability
      marketabilitySale: raw.marketabilitySale ?? 'Average',
      marketabilityLease: raw.marketabilityLease ?? 'Average',
      marketabilityVolatility: raw.marketabilityVolatility ?? 'Medium',

      // VI. Documents Submitted
      documentsSubmitted: raw.documentsSubmitted || [],

      // VII. Remarks
      remarks: raw.remarks ?? '',
      valuationNote: raw.valuationNote ?? '',

      // VIII. Declaration
      inspectingEngineerName: raw.inspectingEngineerName ?? '',
      inspectionDateDeclaration: raw.inspectionDateDeclaration || visitDate,
      declarationDate: raw.declarationDate || repDate,
      declarationPlace: raw.declarationPlace ?? 'Bhubaneswar',

      // Attachments & Geo
      latitude: raw.latitude ?? (prefill as any)?.propertyLatitude ?? '',
      longitude: raw.longitude ?? (prefill as any)?.propertyLongitude ?? '',
      locationMaps: raw.locationMaps || [],
      propertyDocuments: raw.propertyDocuments || [],
      propertyDocumentNames: raw.propertyDocumentNames || [],
      propertyPhotos: raw.propertyPhotos || [],
      propertyPhotoNames: raw.propertyPhotoNames || [],
    };
  });

  const [isSaving, setIsSaving] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);

  const { getMapSectionProps } = useMapUploadHandlers({
    projectId,
    locationField: 'locationMaps',
    setFields,
  });

  const { getDocumentSectionProps } = useDocumentUploadHandlers({
    projectId,
    docField: 'propertyDocuments',
    nameField: 'propertyDocumentNames',
    setFields,
  });

  const { getPhotoSectionProps } = usePhotoUploadHandlers({
    projectId,
    photoField: 'propertyPhotos',
    nameField: 'propertyPhotoNames',
    setFields,
  });

  const handleChange = useCallback((name: string, value: any) => {
    setFields((prev) => ({ ...prev, [name]: value }));
  }, []);

  // ── Auto Calculations (Always Live) ───────────────────────────────
  const isNAVal = (v: any) => /^n\/?a$/i.test(String(v ?? '').trim());

  const autoCalculations = useMemo(() => {
    const parseSafe = (v: any) => {
      if (!v) return 0;
      const cleaned = extractDecimalFromLegacy(v);
      const n = parseFloat(cleaned || String(v).replace(/,/g, '').replace(/[^0-9.-]/g, '').trim());
      return isNaN(n) ? 0 : n;
    };

    const landIsNA = isNAVal(fields.landAreaSqft) || isNAVal(fields.landRatePerSqft);
    const lArea = parseSafe(fields.landAreaSqft);
    const lRate = parseSafe(fields.landRatePerSqft);
    const lVal = landIsNA ? 0 : Math.round(lArea * lRate);

    const bldgIsNA = isNAVal(fields.consideredBuaGf) || isNAVal(fields.rateConstructionBuilding);
    const depIsNA = isNAVal(fields.depreciationRatePerAnnum) || isNAVal(fields.rateConstructionBuilding);
    const bArea = parseSafe(fields.consideredBuaGf);
    const bRate = parseSafe(fields.rateConstructionBuilding);
    const repairsVal = Math.max(0, parseSafe(fields.lessImmediateRepairs));
    const age = parseFloat(String(fields.ageOfProperty || '').replace(/[^0-9.]/g, '')) || 0;
    const rawDepRate = isNAVal(fields.depreciationRatePerAnnum)
      ? '0'
      : String(fields.depreciationRatePerAnnum ?? '1.0').replace(/[^0-9.]/g, '').trim();
    const annualDepRate = rawDepRate === '' ? 0 : Math.max(0, parseSafeFloat(rawDepRate) || 0);
    const depPct = isNAVal(fields.depreciationRatePerAnnum) ? 0 : Math.min(Number((age * annualDepRate).toFixed(2)), 80);
    const depAmountPerSqft = Math.round(bRate * (depPct / 100));
    const netRate = Math.max(0, bRate - depAmountPerSqft);
    const bVal = bldgIsNA ? 0 : Math.max(0, Math.round(bArea * netRate) - repairsVal);

    const totalFMV = lVal + bVal;
    const bothLBNA = landIsNA && bldgIsNA;

    const aptIsNA = isNAVal(fields.apartmentConsideredArea) || isNAVal(fields.apartmentMarketRate);
    const aptArea = parseSafe(fields.apartmentConsideredArea);
    const aptRate = parseSafe(fields.apartmentMarketRate);
    const aptFMV = !aptIsNA && aptArea > 0 && aptRate > 0 ? Math.round(aptArea * aptRate) : 0;

    const effectiveFMV = totalFMV > 0 ? totalFMV : aptFMV;
    const allValNA = bothLBNA && (aptIsNA || aptFMV === 0);
    const rawForcedPct = String(fields.forcedSalePct ?? '80').replace(/[^0-9.]/g, '').trim();
    const rawConsPct = String(fields.conservativePct ?? '90').replace(/[^0-9.]/g, '').trim();
    const forcedPct = rawForcedPct === '' ? 80 : Math.max(0, Math.min(100, parseSafeFloat(rawForcedPct) || 0));
    const consPct = rawConsPct === '' ? 90 : Math.max(0, Math.min(100, parseSafeFloat(rawConsPct) || 0));
    const fsv = Math.round(effectiveFMV * (forcedPct / 100));
    const consv = Math.round(effectiveFMV * (consPct / 100));
    const words = effectiveFMV > 0 ? rupeesInWords(effectiveFMV) : 'Zero Rupees';

    return {
      landIsNA,
      bldgIsNA,
      depIsNA,
      bothLBNA,
      allValNA,
      lArea,
      lRate,
      lVal,
      bArea,
      bRate,
      repairsVal,
      age,
      annualDepRate,
      depPct,
      netRate,
      bVal,
      totalFMV,
      aptFMV,
      effectiveFMV,
      forcedPct,
      consPct,
      fsv,
      consv,
      words,
    };
  }, [
    fields.landAreaSqft,
    fields.landRatePerSqft,
    fields.consideredBuaGf,
    fields.rateConstructionBuilding,
    fields.lessImmediateRepairs,
    fields.ageOfProperty,
    fields.depreciationRatePerAnnum,
    fields.apartmentConsideredArea,
    fields.apartmentMarketRate,
    fields.forcedSalePct,
    fields.conservativePct,
  ]);

  useEffect(() => {
    const calc = autoCalculations;
    const nextLandValue = calc.landIsNA ? 'NA' : `Rs. ${formatIndianCurrency(calc.lVal)}/-`;
    const nextDepRate = calc.depIsNA ? 'NA' : `Rs. ${formatIndianCurrency(calc.netRate)}/-`;
    const nextConstValue = calc.bldgIsNA ? 'NA' : `Rs. ${formatIndianCurrency(calc.bVal)}/-`;
    const nextPresentMarket = calc.bothLBNA
      ? 'NA'
      : `Rs. ${formatIndianCurrency(calc.lVal)}/- + Rs. ${formatIndianCurrency(
          calc.bVal
        )}/- = Rs. ${formatIndianCurrency(calc.totalFMV)}/-`;
    const nextMarket100 = calc.bothLBNA ? 'NA' : `Rs. ${formatIndianCurrency(calc.totalFMV)}/-`;
    const nextAptFMV = calc.aptFMV > 0 ? `Rs. ${formatIndianCurrency(calc.aptFMV)}/-` : 'NA';
    const nextFsv = calc.allValNA ? 'NA' : `Rs. ${formatIndianCurrency(calc.fsv)}/-`;
    const nextConsv = calc.allValNA ? 'NA' : `Rs. ${formatIndianCurrency(calc.consv)}/-`;

    setFields((prev) => {
      if (
        prev.landValueTotal === nextLandValue &&
        prev.depreciationRatePastAge === nextDepRate &&
        prev.constructionValueBuilding === nextConstValue &&
        prev.presentMarketValueCombined === nextPresentMarket &&
        prev.marketValue100Percent === nextMarket100 &&
        prev.apartmentFairMarketValue === nextAptFMV &&
        prev.forcedSaleValue === nextFsv &&
        prev.conservativeValue === nextConsv
      ) {
        return prev;
      }
      return {
        ...prev,
        landValueTotal: nextLandValue,
        depreciationRatePastAge: nextDepRate,
        constructionValueBuilding: nextConstValue,
        presentMarketValueCombined: nextPresentMarket,
        marketValue100Percent: nextMarket100,
        apartmentFairMarketValue: nextAptFMV,
        forcedSaleValue: nextFsv,
        conservativeValue: nextConsv,
      };
    });
  }, [autoCalculations]);

  // Boundaries Table Handlers
  const handleUpdateBoundary = (idx: number, key: keyof AyeBoundaryRow, val: string) => {
    setFields((prev) => {
      const arr = [...(prev.boundaries || [])];
      arr[idx] = { ...arr[idx], [key]: val };
      return { ...prev, boundaries: arr };
    });
  };

  // Area Table Handlers
  const handleUpdateAreaRow = (idx: number, key: keyof AyeAreaRow, val: string) => {
    setFields((prev) => {
      const arr = [...(prev.areaRows || [])];
      arr[idx] = { ...arr[idx], [key]: val };
      return { ...prev, areaRows: arr };
    });
  };

  const handleAddAreaRow = () => {
    setFields((prev) => ({
      ...prev,
      areaRows: [
        ...(prev.areaRows || []),
        { floor: 'Additional Floor', measuredCarpetArea: 'NA', buaAsPerDocuments: 'NA', carpetAreaAsPerPlan: 'NA' },
      ],
    }));
  };

  const handleRemoveAreaRow = (idx: number) => {
    setFields((prev) => ({
      ...prev,
      areaRows: (prev.areaRows || []).filter((_: any, i: number) => i !== idx),
    }));
  };

  // Sync inspection date from bucket
  const handleSyncInspectionDate = useCallback(() => {
    const earliest = getEarliestFieldVisit(bucketImages, prefill);
    if (earliest?.date) {
      handleChange('dateOfSiteVisit', earliest.date);
      handleChange('inspectionDateDeclaration', earliest.date);
    }
  }, [bucketImages, prefill, handleChange]);

  // Save Draft
  const handleSaveDraft = async () => {
    setIsSaving(true);
    setSaveError(null);
    setSaveSuccess(false);

    try {
      const payload: AyeFinanceFields = {
        ...fields,
        projectCode,
      };

      const res = await saveReportDraft(projectId, payload);
      if (res.success) {
        setSaveSuccess(true);
        setTimeout(() => setSaveSuccess(false), 3000);
      } else {
        setSaveError(res.error || 'Failed to save draft');
      }
    } catch (err: any) {
      setSaveError(err.message || 'An error occurred while saving draft');
    } finally {
      setIsSaving(false);
    }
  };

  // Preview PDF in new tab
  const handlePreviewPDF = async () => {
    try {
      setPreviewing(true);
      const payload: AyeFinanceFields = {
        ...fields,
        projectCode,
      };
      const renderer = new PDFAyeFinanceRenderer(payload);
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err: any) {
      setSaveSuccess(false);
      setSaveError(`PDF Preview failed: ${err.message}`);
    } finally {
      setPreviewing(false);
    }
  };

  // Download PDF
  const handleDownloadPDF = async () => {
    try {
      setPreviewing(true);
      const payload: AyeFinanceFields = {
        ...fields,
        projectCode,
      };
      const renderer = new PDFAyeFinanceRenderer(payload);
      await renderer.generateAndDownload(
        `Valuation_Report_Aye_${projectCode || fields.applicationNo || 'Report'}.pdf`
      );
    } catch (err: any) {
      setSaveSuccess(false);
      setSaveError(`PDF Generation failed: ${err.message}`);
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="space-y-6 pb-28 w-full">
      {/* Standardized Universal Bank Report Header */}
      <BankReportHeader
        clientType={fields.clientType || 'organisation'}
        category={fields.institutionCategory || 'Bank & FIS'}
        bankName={fields.organisationTemplate || fields.bankName || 'AYE FINANCE LTD'}
        subclass={fields.organisationSubTemplate || undefined}
        formatName="Technical Valuation Report Format"
        serviceType={resolveReportService(prefill, fields)}
        subjectType={resolveReportSubject(prefill, fields)}
        prefill={prefill}
        onResetWizard={onResetWizard}
        title="Valuation Report Builder"
        description="Annexure 1.1 Technical Report — Comprehensive 5-Page Standard Layout."
        earliestVisit={getEarliestFieldVisit(bucketImages, prefill)}
        onSyncInspectionDate={handleSyncInspectionDate}
        projectCode={projectCode}
        reworkNotes={fields.reworkNotes}
        status={status}
        message={
          saveSuccess
            ? { text: 'Report draft saved successfully', type: 'success' }
            : saveError
            ? { text: saveError, type: 'error' }
            : null
        }
        onDismissMessage={() => {
          setSaveSuccess(false);
          setSaveError(null);
        }}
      />

      {/* Main Layout: Form (Left) & Floating Navigator (Right) */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* SECTION HEADER & REFERENCE */}
          <Section id="section-header" title="Header & Reference Information" number="H">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Ref. No.">
              <input
                type="text"
                className={inputCls}
                value={fields.refNo || projectCode || ''}
                placeholder="SMA-YYYY/MM-NNNN"
                disabled={true}
                readOnly={true}
              />
            </Field>
            <Field label="Date of Site Visit">
              <BaseDateInput
                value={fields.dateOfSiteVisit || ''}
                onChange={(val) => handleChange('dateOfSiteVisit', val)}
                disabled={isReadOnly}
              />
            </Field>
            <Field label="Date of Report">
              <BaseDateInput
                value={fields.dateOfReport || ''}
                onChange={(val) => handleChange('dateOfReport', val)}
                disabled={isReadOnly}
              />
            </Field>
            <Field label="ASC Code">
              <input
                type="text"
                className={inputCls}
                value={fields.ascCode || ''}
                onChange={(e) => handleChange('ascCode', e.target.value)}
                disabled={isReadOnly}
                placeholder="ASC -"
              />
            </Field>
            <Field label="Valuer Name">
              <input
                type="text"
                className={inputCls}
                value={fields.valuerName || ''}
                onChange={(e) => handleChange('valuerName', e.target.value)}
                disabled={isReadOnly}
                placeholder="S MOHANTY ASSOCIATES"
              />
            </Field>
            <Field label="Purpose of Valuation">
              <input
                type="text"
                className={inputCls}
                value={fields.purposeOfValuation ?? ''}
                onChange={(e) => handleChange('purposeOfValuation', e.target.value)}
                disabled={isReadOnly}
              />
            </Field>
          </div>
        </Section>

        {/* SECTION I: GENERAL DETAILS */}
        <Section id="section-1" title="General Details (Applicant & Property Identification)" number="I">
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="1. Application No.">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.applicationNo || ''}
                  onChange={(e) => handleChange('applicationNo', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. AYE-000003491226-LOS"
                />
              </Field>
              <Field label="2. Valuation Requested by Branch">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.valuationRequestedByBranch || ''}
                  onChange={(e) => handleChange('valuationRequestedByBranch', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="3. Type of Loan">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.typeOfLoan || ''}
                  onChange={(e) => handleChange('typeOfLoan', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. ML GOLD PLUS FRESH"
                />
              </Field>
              <Field label="4. Name of Customer / Applicant">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.nameOfCustomer || ''}
                  onChange={(e) => handleChange('nameOfCustomer', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. BHUBANESWAR KANTA"
                />
              </Field>
            </div>

            {/* 5. Property / Project Address */}
            <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="text-xs font-bold uppercase tracking-wider text-[#0f2038] border-b border-slate-200 pb-2">
                5. Property / Project Address
              </div>
              <Field label="a. Property Address as per Initiation / Firing">
                <textarea
                  rows={2}
                  className={textareaCls}
                  value={fields.propertyAddressFiring || ''}
                  onChange={(e) => handleChange('propertyAddressFiring', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="b. Property Address as per Legal Documents">
                <textarea
                  rows={2}
                  className={textareaCls}
                  value={fields.propertyAddressLegal || ''}
                  onChange={(e) => handleChange('propertyAddressLegal', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="c. Property Address as per Site Visit">
                <textarea
                  rows={2}
                  className={textareaCls}
                  value={fields.propertyAddressSite || ''}
                  onChange={(e) => handleChange('propertyAddressSite', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="6. Name as per Society Board & Name Plate">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.nameAsPerBoardPlate || ''}
                  onChange={(e) => handleChange('nameAsPerBoardPlate', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="7. Name of Property Owner / Holder (as per Title)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.nameOfPropertyOwner || ''}
                  onChange={(e) => handleChange('nameOfPropertyOwner', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Bhubaneswar Kanta, S/O- Rama Chandra Kanta"
                />
              </Field>
              <Field label="8. Approval Authority Details (GP/ZP/TP/Municipal Corporation/Council/other)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.approvalAuthorityDetails || ''}
                  onChange={(e) => handleChange('approvalAuthorityDetails', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Within Sambalpur Municipality Limit"
                />
              </Field>
              <Field label="9. Contact Person Details">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.contactPersonDetails || ''}
                  onChange={(e) => handleChange('contactPersonDetails', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. BHUBANESWAR KANTA, Mob No- 9337838276"
                />
              </Field>
              <Field label="10. Brief Description of the Property">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.briefDescriptionOfProperty || ''}
                  onChange={(e) => handleChange('briefDescriptionOfProperty', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="11. Nearby Landmark">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.nearbyLandmark || ''}
                  onChange={(e) => handleChange('nearbyLandmark', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Near Gopalji Temple, Naksapali"
                />
              </Field>
              <Field label="12. Classification of Locality">
                <select
                  className={selectCls}
                  value={fields.classificationOfLocality || 'Middle Class'}
                  onChange={(e) => handleChange('classificationOfLocality', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Lower Class">Lower Class</option>
                  <option value="Middle Class">Middle Class</option>
                  <option value="Upper Middle">Upper Middle</option>
                  <option value="High Class">High Class</option>
                </select>
              </Field>
              <Field label="13. Nature of Locality / Development (%)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.natureOfLocality || ''}
                  onChange={(e) => handleChange('natureOfLocality', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. ...50% Developing Locality"
                />
              </Field>
              <div className="md:col-span-2">
                <Field label="14. Any Negative to the Locality (Slums, Hazards, HT Line, etc.)">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.anyNegativeToLocality || ''}
                    onChange={(e) => handleChange('anyNegativeToLocality', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="-"
                  />
                </Field>
              </div>
            </div>

            {/* 15. Proximity to Civic Amenities (with a, b, c) */}
            <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="text-xs font-bold uppercase tracking-wider text-[#0f2038] border-b border-slate-200 pb-2">
                15. Proximity to Civic Amenities (Yes / No)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <Field label="Proximity to Amenities">
                  <select
                    className={selectCls}
                    value={fields.proximityCivicAmenities || 'Yes'}
                    onChange={(e) => handleChange('proximityCivicAmenities', e.target.value)}
                    disabled={isReadOnly}
                  >
                    <option value="Yes">Yes</option>
                    <option value="No">No</option>
                  </select>
                </Field>
                <Field label="a. Nearest Railway Station">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.nearestRailwayStation || ''}
                    onChange={(e) => handleChange('nearestRailwayStation', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. 4-Kms from Maneswar"
                  />
                </Field>
                <Field label="b. Nearest Bus Stop">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.nearestBusStop || ''}
                    onChange={(e) => handleChange('nearestBusStop', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. 500-Mtrs from Naksapali"
                  />
                </Field>
                <Field label="c. Nearest Hospital">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.nearestHospital || ''}
                    onChange={(e) => handleChange('nearestHospital', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="e.g. 3-Kms from Dhanupali"
                  />
                </Field>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="16. Distance from City Center">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.distanceFromCityCenter || ''}
                  onChange={(e) => handleChange('distanceFromCityCenter', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. 8-Kms from Sambalpur"
                />
              </Field>
              <Field label="17. Mode of transport / Accessibility to the property">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.modeOfTransportAccessibility || ''}
                  onChange={(e) => handleChange('modeOfTransportAccessibility', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. 1-2 Kms"
                />
              </Field>
              <Field label="18. Land Tenure: freehold or leasehold (if Leasehold, term of lease, period expired, balance and lease rent)">
                <div className="space-y-2">
                  <select
                    className={selectCls}
                    value={fields.landTenure || 'Freehold'}
                    onChange={(e) => handleChange('landTenure', e.target.value)}
                    disabled={isReadOnly}
                  >
                    <option value="Freehold">Freehold</option>
                    <option value="Leasehold">Leasehold</option>
                  </select>
                  {fields.landTenure === 'Leasehold' && (
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.landTenureDetails || ''}
                      onChange={(e) => handleChange('landTenureDetails', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Term of lease, period expired, balance and lease rent..."
                    />
                  )}
                </div>
              </Field>
              <Field label="19. Details of Approved plan and Construction Permission and OC (Order No. with approving Authority and level of approvals and validity period)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.approvedPlanDetails || ''}
                  onChange={(e) => handleChange('approvedPlanDetails', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Plan not provided"
                />
              </Field>
            </div>

            {/* 20. Boundaries Details Table */}
            <div className="space-y-2">
              <label className="text-xs font-bold text-slate-700 block">
                20. Boundaries Details (Direction-wise Cross Verification)
              </label>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="p-3 w-28">DIRECTION</th>
                      <th className="p-3">AS PER SALE DEED</th>
                      <th className="p-3">AS PER SKETCH MAP</th>
                      <th className="p-3">AS PER ACTUAL SITE</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(fields.boundaries || []).map((b: AyeBoundaryRow, idx: number) => (
                      <tr key={idx} className="hover:bg-slate-50/50">
                        <td className="p-3 font-semibold text-slate-700 bg-slate-50">{b.direction}</td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={b.asPerSaleDeed || ''}
                            onChange={(e) => handleUpdateBoundary(idx, 'asPerSaleDeed', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={b.asPerSketchMap || ''}
                            onChange={(e) => handleUpdateBoundary(idx, 'asPerSketchMap', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={b.asPerActualSite || ''}
                            onChange={(e) => handleUpdateBoundary(idx, 'asPerActualSite', e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            <Field label="Are Boundaries Matching (Yes / No)">
              <input
                type="text"
                className={inputCls}
                value={fields.boundariesMatching || ''}
                onChange={(e) => handleChange('boundariesMatching', e.target.value)}
                disabled={isReadOnly}
                placeholder="Yes (Boundary is matching as per sketch map)"
              />
            </Field>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <Field label="21. MCD Unauthorized List">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.propertyFallsInMcdList || ''}
                  onChange={(e) => handleChange('propertyFallsInMcdList', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="22. Easily Identifiable">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.propertyEasilyIdentifiable || ''}
                  onChange={(e) => handleChange('propertyEasilyIdentifiable', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="23. Identified On Our Own">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.identifiedOnOurOwn || ''}
                  onChange={(e) => handleChange('identifiedOnOurOwn', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="24. Property Demarcated (Yes/No)">
                <select
                  className={selectCls}
                  value={fields.propertyDemarcated || 'No'}
                  onChange={(e) => handleChange('propertyDemarcated', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </Field>
              <Field label="25. Electric / Water / Drainage">
                <select
                  className={selectCls}
                  value={fields.hasElectricWaterDrainage || 'Yes'}
                  onChange={(e) => handleChange('hasElectricWaterDrainage', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Yes">Yes</option>
                  <option value="No">No</option>
                </select>
              </Field>
              <Field label="26. Access Road Width">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.accessRoadWidth || ''}
                  onChange={(e) => handleChange('accessRoadWidth', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. 20-feet wide Road"
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* SECTION II: DETAILS OF STRUCTURE AND SPECIFICATIONS */}
        <Section id="section-2" title="Details of Structure and Specifications" number="II">
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <Field label="1. Type of Construction">
                <SelectWithCustom
                  multiple
                  options={STANDARD_STRUCTURE_OPTIONS}
                  includeNA
                  value={fields.typeOfConstruction || ''}
                  onChange={(val) => handleChange('typeOfConstruction', val)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="2. Year of Construction">
                <UnitInput
                  value={fields.yearOfConstruction || ''}
                  onChange={(val) => handleChange('yearOfConstruction', val)}
                  suffix="Years"
                  allowDecimal={false}
                  naToggle
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="3. Age of the Property">
                <UnitInput
                  value={fields.ageOfProperty}
                  onChange={(v) => handleChange('ageOfProperty', v)}
                  suffix="Years"
                  naToggle
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="4. Estimated Future Life">
                <UnitInput
                  value={fields.estimatedFutureLife}
                  onChange={(v) => handleChange('estimatedFutureLife', v)}
                  suffix="Years"
                  naToggle
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="5. Present Condition">
                <select
                  className={selectCls}
                  value={fields.presentConditionOfBuilding || 'Good'}
                  onChange={(e) => handleChange('presentConditionOfBuilding', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Good">Good</option>
                  <option value="Average">Average</option>
                  <option value="Poor">Poor</option>
                </select>
              </Field>
              <Field label="6. No. of Floors">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.noOfFloors || ''}
                  onChange={(e) => handleChange('noOfFloors', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. 1(GF)"
                />
              </Field>
              <Field label="7. Permitted Use as per Plan">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.permittedUseOfProperty || ''}
                  onChange={(e) => handleChange('permittedUseOfProperty', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Plan not provided"
                />
              </Field>
              <Field label="8. On Site Actual Use">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.onSiteActualUse || ''}
                  onChange={(e) => handleChange('onSiteActualUse', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Residential"
                />
              </Field>
              <Field label="9. Stage of Construction (%)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.stageOfConstruction || ''}
                  onChange={(e) => handleChange('stageOfConstruction', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="100%"
                />
              </Field>
              <Field label="10. No. of Units per Floor">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.noOfUnitsPerFloor || ''}
                  onChange={(e) => handleChange('noOfUnitsPerFloor', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="-"
                />
              </Field>
              <div className="sm:col-span-2">
                <Field label="11. Accommodation Details (Floor-wise)">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.accommodationDetails || ''}
                    onChange={(e) => handleChange('accommodationDetails', e.target.value)}
                    disabled={isReadOnly}
                    placeholder="-"
                  />
                </Field>
              </div>
            </div>

            {/* 12. Setback Details Table */}
            <div className="space-y-2 pt-2">
              <label className="text-xs font-bold text-slate-700 block">
                12. Setback Details (in Ft.)
              </label>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="p-3 w-40">SETBACK PARTICULARS</th>
                      <th className="p-3">FRONT</th>
                      <th className="p-3">LHS</th>
                      <th className="p-3">RHS</th>
                      <th className="p-3">REAR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50">AS PER BYE LAWS</td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackFrontByeLaws || ''}
                          onChange={(e) => handleChange('setbackFrontByeLaws', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackLhsByeLaws || ''}
                          onChange={(e) => handleChange('setbackLhsByeLaws', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackRhsByeLaws || ''}
                          onChange={(e) => handleChange('setbackRhsByeLaws', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackRearByeLaws || ''}
                          onChange={(e) => handleChange('setbackRearByeLaws', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                    </tr>
                    <tr>
                      <td className="p-3 font-semibold text-slate-700 bg-slate-50">ON SITE / ACTUAL</td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackFrontActual || ''}
                          onChange={(e) => handleChange('setbackFrontActual', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackLhsActual || ''}
                          onChange={(e) => handleChange('setbackLhsActual', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackRhsActual || ''}
                          onChange={(e) => handleChange('setbackRhsActual', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                      <td className="p-2">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields.setbackRearActual || ''}
                          onChange={(e) => handleChange('setbackRearActual', e.target.value)}
                          disabled={isReadOnly}
                          placeholder="-"
                        />
                      </td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        </Section>

        {/* SECTION III: DETAILS OF PROPERTY UNDER REFERENCE */}
        <Section id="section-3" title="Details of the property under reference :" number="III">
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
              <Field label="1. Unit configuration (1RK,1BHK,2BHK,3BHK)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.unitConfiguration || ''}
                  onChange={(e) => handleChange('unitConfiguration', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. 1RK, 1BHK, 2BHK"
                />
              </Field>
              <Field label="2. Type of Roofing">
                <SelectWithCustom
                  options={STANDARD_ROOF_OPTIONS}
                  includeNA
                  value={fields.typeOfRoofing || ''}
                  onChange={(val) => handleChange('typeOfRoofing', val)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="3. Type of Flooring">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.typeOfFlooring || ''}
                  onChange={(e) => handleChange('typeOfFlooring', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. As Flooring / Tiles"
                />
              </Field>
              <Field label="4. Doors & Windows">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.doorsWindows || ''}
                  onChange={(e) => handleChange('doorsWindows', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Hard wood door"
                />
              </Field>
              <Field label="5. Kitchen Platform type and sink">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.kitchenPlatformSink || ''}
                  onChange={(e) => handleChange('kitchenPlatformSink', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. AS Platform & Stile sink"
                />
              </Field>
              <Field label="6. Plumbing (Open/ Concealed)">
                <select
                  className={selectCls}
                  value={fields.plumbingType || 'Concealed'}
                  onChange={(e) => handleChange('plumbingType', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Concealed">Concealed</option>
                  <option value="Open">Open</option>
                </select>
              </Field>
              <Field label="7. Electrical Installation (Open/ Concealed) and Electric meter Number">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.electricalInstallation || ''}
                  onChange={(e) => handleChange('electricalInstallation', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Concealed"
                />
              </Field>
              <Field label="8. Any other Amenities">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.anyOtherAmenities || ''}
                  onChange={(e) => handleChange('anyOtherAmenities', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="-"
                />
              </Field>
            </div>

            {/* 9. Area of Property Table */}
            <div className="space-y-2 pt-2">
              <label className="text-xs font-bold text-slate-700 block">
                9. Area of Property (Permitted as per approved plan / building byelaws)
              </label>
              <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm">
                <table className="w-full text-left text-xs border-collapse">
                  <thead>
                    <tr className="bg-slate-100 border-b border-slate-200 text-slate-700 font-semibold">
                      <th className="p-3 w-28">FLOOR</th>
                      <th className="p-3">MEASURED CARPET AREA (SQ.FT.)</th>
                      <th className="p-3">BUA AS PER DOCUMENTS (SQ.FT.)</th>
                      <th className="p-3">CARPET AREA AS PER BYELAWS</th>
                      {!isReadOnly && <th className="p-3 w-14 text-center">ACTION</th>}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {(fields.areaRows || []).map((row: AyeAreaRow, idx: number) => {
                      const isTotal = row.floor.toLowerCase().includes('total');
                      return (
                        <tr key={idx} className={isTotal ? 'bg-amber-50 font-bold' : 'hover:bg-slate-50/50'}>
                          <td className="p-2">
                            <input
                              type="text"
                              className={`${inputCls} ${isTotal ? 'font-bold' : ''}`}
                              value={row.floor || ''}
                              onChange={(e) => handleUpdateAreaRow(idx, 'floor', e.target.value)}
                              disabled={isReadOnly}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              className={inputCls}
                              value={row.measuredCarpetArea || ''}
                              onChange={(e) => handleUpdateAreaRow(idx, 'measuredCarpetArea', sanitizePositiveFloatWithNA(e.target.value))}
                              disabled={isReadOnly}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              className={inputCls}
                              value={row.buaAsPerDocuments || ''}
                              onChange={(e) => handleUpdateAreaRow(idx, 'buaAsPerDocuments', sanitizePositiveFloatWithNA(e.target.value))}
                              disabled={isReadOnly}
                            />
                          </td>
                          <td className="p-2">
                            <input
                              type="text"
                              inputMode="decimal"
                              className={inputCls}
                              value={row.carpetAreaAsPerPlan || ''}
                              onChange={(e) => handleUpdateAreaRow(idx, 'carpetAreaAsPerPlan', sanitizePositiveFloatWithNA(e.target.value))}
                              disabled={isReadOnly}
                            />
                          </td>
                          {!isReadOnly && (
                            <td className="p-2 text-center">
                              <button
                                type="button"
                                onClick={() => handleRemoveAreaRow(idx)}
                                className="p-1 text-slate-400 hover:text-rose-600 rounded"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {!isReadOnly && (
                <button
                  type="button"
                  onClick={handleAddAreaRow}
                  className="px-3 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-300 transition-colors flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add Floor Row
                </button>
              )}
            </div>

            {/* 10. Area Considered for Valuation (10 A & 10 B) */}
            <div className="space-y-3 bg-slate-50 p-4 rounded-xl border border-slate-200">
              <div className="text-xs font-bold uppercase tracking-wider text-[#0f2038] border-b border-slate-200 pb-2">
                10. Area Considered for Valuation
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="10 A. Final Carpet Area considered for valuation (Lower of above Point No.9)">
                  <UnitInput
                    value={fields.finalCarpetAreaConsidered}
                    onChange={(v) => handleChange('finalCarpetAreaConsidered', v)}
                    suffix="Sq.ft."
                    naToggle
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="10 B. Considered BUA / SBUA (Sq.ft.)">
                  <UnitInput
                    value={fields.consideredBuaSbua}
                    onChange={(v) => handleChange('consideredBuaSbua', v)}
                    suffix="Sq.ft."
                    naToggle
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-2">
              <Field label="11. If plans not available then is the structure confirming to the local bye laws">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.structureConfirmingToByeLaws || ''}
                  onChange={(e) => handleChange('structureConfirmingToByeLaws', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="local bye laws"
                />
              </Field>
              <Field label="12. Deviation from building byelaws ( if any )">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.deviationFromByeLaws || ''}
                  onChange={(e) => handleChange('deviationFromByeLaws', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="-"
                />
              </Field>
              <Field label="13. Deviation are Critical / Non-critical">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.deviationCriticalNonCritical || ''}
                  onChange={(e) => handleChange('deviationCriticalNonCritical', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="-"
                />
              </Field>
              <Field label="14. Risk of demolition ( Low, Medium, High )">
                <select
                  className={selectCls}
                  value={fields.riskOfDemolition || 'Low'}
                  onChange={(e) => handleChange('riskOfDemolition', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Low">Low</option>
                  <option value="Medium">Medium</option>
                  <option value="High">High</option>
                </select>
              </Field>
              <Field label="15. In case the property has mixed use, define the area being used for purpose">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.mixedUseDetails || ''}
                  onChange={(e) => handleChange('mixedUseDetails', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Residential"
                />
              </Field>
              <Field label="16. Property currently occupied by (Self/ tenant/ Vacant /Under Construction)">
                <select
                  className={selectCls}
                  value={fields.propertyCurrentlyOccupiedBy || 'Self'}
                  onChange={(e) => handleChange('propertyCurrentlyOccupiedBy', e.target.value)}
                  disabled={isReadOnly}
                >
                  <option value="Self">Self</option>
                  <option value="Tenant">Tenant</option>
                  <option value="Vacant">Vacant</option>
                  <option value="Under Construction">Under Construction</option>
                </select>
              </Field>
              <Field label="17. If self-occupied, then since when and if Tenanted, Name of Tenant and since when occupied.">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.occupiedSinceWhen || ''}
                  onChange={(e) => handleChange('occupiedSinceWhen', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Yes / Years"
                />
              </Field>
              <Field label="18. As per visual inspections & maintenance levels- Does the Structure raise any concern in event of earthquake, cyclones etc.">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.structureConcernsEarthquake || ''}
                  onChange={(e) => handleChange('structureConcernsEarthquake', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="-"
                />
              </Field>
              <Field label="19. Estimate given by the customer">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.estimateGivenByCustomer || ''}
                  onChange={(e) => handleChange('estimateGivenByCustomer', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="-"
                />
              </Field>
              <Field label="20. Is the estimate given by the customer valid or not">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.estimateValidOrNot || ''}
                  onChange={(e) => handleChange('estimateValidOrNot', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="-"
                />
              </Field>
            </div>
          </div>
        </Section>

        {/* SECTION IV: VALUATION OF THE PROPERTY */}
        <Section id="section-4" title="Valuation of the Property : In view of the data available and basis for valuation, the valuation of the property under reference will as under" number="IV">
          <div className="space-y-6">
            {/* A. For Land + Building */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-2.5">
                <div className="flex items-center gap-2">
                  <Coins className="w-4 h-4 text-teal-600 shrink-0" />
                  <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                    A. For Land + Building (Row Houses/ Bungalow/ Villa) :
                  </h4>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
                <Field label="1. Land Area / Plot Area (Sq.ft.)">
                  <UnitInput
                    value={fields.landAreaSqft}
                    onChange={(v) => handleChange('landAreaSqft', v)}
                    suffix="Sq.ft."
                    naToggle
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="2. Land Rate adopted for Valuation (Per Sq.ft.)">
                  <UnitInput
                    prefix="Rs."
                    suffix="/Sq.ft."
                    naToggle
                    value={fields.landRatePerSqft}
                    onChange={(v) => handleChange('landRatePerSqft', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="3. Land Value (1*2)">
                  <input
                    type="text"
                    className={`${inputCls} bg-[#f1f3f5] text-[#495057] font-bold cursor-not-allowed`}
                    value={fields.landValueTotal || ''}
                    readOnly
                    disabled
                  />
                  <p className="text-[11px] text-slate-500 mt-1 italic">
                    Derived from: Land Area (1) &times; Land Rate adopted (2)
                  </p>
                </Field>
                <Field label="4. Considered BUA (Sq.ft.)(GF)">
                  <UnitInput
                    value={fields.consideredBuaGf}
                    onChange={(v) => handleChange('consideredBuaGf', v)}
                    suffix="Sq.ft."
                    naToggle
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="5. Rate for Construction of Building (Per Sq.ft.)">
                  <UnitInput
                    prefix="Rs."
                    suffix="/Sq.ft."
                    naToggle
                    value={fields.rateConstructionBuilding}
                    onChange={(v) => handleChange('rateConstructionBuilding', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <div className="sm:col-span-2">
                  <Field
                    label={
                      isNAVal(fields.depreciationRatePerAnnum)
                        ? '6. Less: depreciation for past age of the building (NA)'
                        : `6. Less: depreciation for past age of the building @ ${
                            String(fields.depreciationRatePerAnnum ?? '1.0').trim() || '0'
                          }% P.A (${autoCalculations.depPct}%)`
                    }
                  >
                    <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                      <UnitInput
                        prefix="@"
                        suffix="% P.A"
                        naToggle
                        value={fields.depreciationRatePerAnnum ?? '1.0'}
                        onChange={(v) => handleChange('depreciationRatePerAnnum', v)}
                        disabled={isReadOnly}
                        className="!w-52 shrink-0"
                        inputClassName="text-center font-semibold !px-1.5"
                        title="Annual depreciation rate (% P.A)"
                      />
                      <input
                        type="text"
                        className={`${inputCls} flex-1 min-w-[140px] bg-[#f1f3f5] text-[#495057] font-semibold cursor-not-allowed`}
                        value={String(fields.depreciationRatePastAge || '').replace(/\s*\(Depreciated[^)]*\)/gi, '')}
                        readOnly
                        disabled
                      />
                    </div>
                    <p className="text-[11px] text-slate-500 mt-1 italic">
                      {autoCalculations.depIsNA
                        ? 'Marked as NA'
                        : `Derived from: Construction Rate (5) & Age of Property (Sec II.3: ${autoCalculations.age} yrs × ${
                            String(fields.depreciationRatePerAnnum ?? '1.0').trim() || '0'
                          }% P.A = ${autoCalculations.depPct}%)`}
                    </p>
                  </Field>
                </div>
                <Field label="7. Less: for immediate repairs / Painting / structural repairs for the flat and building">
                  <UnitInput
                    prefix="Rs."
                    naToggle
                    value={fields.lessImmediateRepairs}
                    onChange={(v) => handleChange('lessImmediateRepairs', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="8. Construction Value of building">
                  <input
                    type="text"
                    className={`${inputCls} bg-[#f1f3f5] text-[#495057] font-bold cursor-not-allowed`}
                    value={fields.constructionValueBuilding || ''}
                    readOnly
                    disabled
                  />
                  <p className="text-[11px] text-slate-500 mt-1 italic">
                    Derived from: Considered BUA GF (4) &times; Depreciated Rate (6) &minus; Repairs (7)
                  </p>
                </Field>
                <Field label="9. Present Market Value of Building/ House (3+8) as on date stage">
                  <input
                    type="text"
                    className={`${inputCls} bg-[#f1f3f5] text-teal-900 font-bold cursor-not-allowed`}
                    value={fields.presentMarketValueCombined || ''}
                    readOnly
                    disabled
                  />
                  <p className="text-[11px] text-slate-500 mt-1 italic">
                    Derived from: Land Value (3) + Construction Value of Building (8)
                  </p>
                </Field>
                <div className="sm:col-span-2 md:col-span-3">
                  <Field label="10. Market Value of Property after 100% Completion">
                    <input
                      type="text"
                      className={`${inputCls} bg-[#f1f3f5] text-teal-900 font-bold text-sm cursor-not-allowed`}
                      value={fields.marketValue100Percent || ''}
                      readOnly
                      disabled
                    />
                    <p className="text-[11px] text-slate-500 mt-1 italic">
                      Derived from: Total Fair Market Value (Land Value 3 + Construction Value 8)
                    </p>
                  </Field>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-3 px-3 py-2 rounded-lg bg-teal-50/70 border border-teal-200/80 text-xs text-slate-700">
                <span>Land Value: <strong>Rs. {formatIndianCurrency(autoCalculations.lVal)}</strong></span>
                <span>&bull;</span>
                <span>Building Value: <strong>Rs. {formatIndianCurrency(autoCalculations.bVal)}</strong></span>
                <span>&bull;</span>
                <span>Total FMV: <strong className="text-teal-700 font-bold">Rs. {formatIndianCurrency(autoCalculations.totalFMV)}</strong></span>
                <span>&bull;</span>
                <span>FSV ({autoCalculations.forcedPct}%): <strong>Rs. {formatIndianCurrency(autoCalculations.fsv)}</strong></span>
              </div>
            </div>

            {/* B. For Apartment / Flat */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide border-b border-slate-100 pb-2">
                B. For Apartment/ Flat/ Ready properties :
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <Field label="1. Considered Area (Carpet /BUA/ Salable Area) (Sq.ft.)">
                  <UnitInput
                    value={fields.apartmentConsideredArea}
                    onChange={(v) => handleChange('apartmentConsideredArea', v)}
                    suffix="Sq.ft."
                    naToggle
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="2. Market Rate including depreciation factor (Per Sq.ft.)">
                  <UnitInput
                    prefix="Rs."
                    suffix="/Sq.ft."
                    naToggle
                    value={fields.apartmentMarketRate}
                    onChange={(v) => handleChange('apartmentMarketRate', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="3. Fair Market Value of property (1*2)">
                  <input
                    type="text"
                    className={`${inputCls} bg-[#f1f3f5] text-[#495057] font-bold cursor-not-allowed`}
                    value={fields.apartmentFairMarketValue || ''}
                    readOnly
                    disabled
                    placeholder="-"
                  />
                  <p className="text-[11px] text-slate-500 mt-1 italic">
                    Derived from: Considered Area (B.1) &times; Market Rate (B.2)
                  </p>
                </Field>
                <Field label="4. Present Value of Property w.r.t. current work stage (In under Construction property)">
                  <UnitInput
                    prefix="Rs."
                    naToggle
                    value={fields.apartmentPresentWorkStageValue}
                    onChange={(v) => handleChange('apartmentPresentWorkStageValue', v)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            {/* C. Related Values */}
            <div className="bg-white rounded-xl border border-slate-200 p-4 space-y-3">
              <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide border-b border-slate-100 pb-2">
                C. Related Values :
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
                <Field label="1. Government Value / Circle Value">
                  <UnitInput
                    prefix="Rs."
                    naToggle
                    value={fields.governmentCircleValue}
                    onChange={(v) => handleChange('governmentCircleValue', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="2. Insurance Value">
                  <UnitInput
                    prefix="Rs."
                    naToggle
                    value={fields.insuranceValue}
                    onChange={(v) => handleChange('insuranceValue', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label={`3. Forced Sale Value (${autoCalculations.forcedPct}% of FMV)`}>
                  <div className="space-y-1.5">
                    <UnitInput
                      value={fields.forcedSalePct ?? '80'}
                      onChange={(v) => handleChange('forcedSalePct', v)}
                      suffix="% of FMV"
                      disabled={isReadOnly}
                      placeholder="80"
                    />
                    <input
                      type="text"
                      className={`${inputCls} bg-[#f1f3f5] text-rose-800 font-bold cursor-not-allowed`}
                      value={fields.forcedSaleValue || ''}
                      readOnly
                      disabled
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 italic">
                    Derived from: {autoCalculations.forcedPct}% of Total FMV (A.9 / B.3)
                  </p>
                </Field>
                <Field label={`4. Conservative Value (${autoCalculations.consPct}% of FMV)`}>
                  <div className="space-y-1.5">
                    <UnitInput
                      value={fields.conservativePct ?? '90'}
                      onChange={(v) => handleChange('conservativePct', v)}
                      suffix="% of FMV"
                      disabled={isReadOnly}
                      placeholder="90"
                    />
                    <input
                      type="text"
                      className={`${inputCls} bg-[#f1f3f5] text-amber-800 font-bold cursor-not-allowed`}
                      value={fields.conservativeValue || ''}
                      readOnly
                      disabled
                    />
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1 italic">
                    Derived from: {autoCalculations.consPct}% of Total FMV (A.9 / B.3)
                  </p>
                </Field>
              </div>
            </div>
          </div>
        </Section>

        {/* SECTION V: MARKETABILITY */}
        <Section id="section-5" title="Marketability Analysis" number="V">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="1. For Sale">
              <select
                className={selectCls}
                value={fields.marketabilitySale || 'Average'}
                onChange={(e) => handleChange('marketabilitySale', e.target.value)}
                disabled={isReadOnly}
              >
                <option value="Good">Good</option>
                <option value="Average">Average</option>
                <option value="Poor">Poor</option>
              </select>
            </Field>
            <Field label="2. For Lease – Estimated Rental Income">
              <select
                className={selectCls}
                value={fields.marketabilityLease || 'Average'}
                onChange={(e) => handleChange('marketabilityLease', e.target.value)}
                disabled={isReadOnly}
              >
                <option value="Good">Good</option>
                <option value="Average">Average</option>
                <option value="Poor">Poor</option>
              </select>
            </Field>
            <Field label="3. Volatility of Property Prices">
              <select
                className={selectCls}
                value={fields.marketabilityVolatility || 'Medium'}
                onChange={(e) => handleChange('marketabilityVolatility', e.target.value)}
                disabled={isReadOnly}
              >
                <option value="Low">Low</option>
                <option value="Medium">Medium</option>
                <option value="High">High</option>
              </select>
            </Field>
          </div>
        </Section>

        {/* SECTION VI: PROPERTY DOCUMENTS SUBMITTED */}
        <Section id="section-6" title="Property Documents Submitted in Detail" number="VI">
          <div className="space-y-3">
            <p className="text-xs text-slate-500">
              Select all documents submitted by the customer or specify any additional documents below.
            </p>
            <DocumentsProvidedCheckboxGroup
              value={fields.documentsSubmitted}
              onChange={(val) => handleChange('documentsSubmitted', val)}
              valueType="array"
              isReadOnly={isReadOnly}
            />
          </div>
        </Section>

        {/* SECTION VII: REMARKS & OBSERVATIONS */}
        <Section id="section-7" title="Remarks & Specific Valuation Notes" number="VII">
          <div className="space-y-4">
            <Field label="Technical Remarks">
              <textarea
                rows={4}
                className={textareaCls}
                value={fields.remarks || ''}
                onChange={(e) => handleChange('remarks', e.target.value)}
                disabled={isReadOnly}
              />
            </Field>
            <Field label="Specific Policy Note (Road / Agri Land / Internal Policy)">
              <textarea
                rows={3}
                className={`${textareaCls} font-medium`}
                value={fields.valuationNote || ''}
                onChange={(e) => handleChange('valuationNote', e.target.value)}
                disabled={isReadOnly}
              />
            </Field>
          </div>
        </Section>

        {/* SECTION VIII: DECLARATION */}
        <Section id="section-8" title="Declaration & Valuer Undertaking" number="VIII">
          <div className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Inspecting Engineer Name">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.inspectingEngineerName || ''}
                  onChange={(e) => handleChange('inspectingEngineerName', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Mr. Subhransu Sekhar Sa"
                />
              </Field>
              <Field label="Inspection Date (Declaration)">
                <BaseDateInput
                  value={fields.inspectionDateDeclaration || ''}
                  onChange={(val) => handleChange('inspectionDateDeclaration', val)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Declaration Date">
                <BaseDateInput
                  value={fields.declarationDate || ''}
                  onChange={(val) => handleChange('declarationDate', val)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Declaration Place">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.declarationPlace || ''}
                  onChange={(e) => handleChange('declarationPlace', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Bhubaneswar"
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

        {/* SECTION IX: PROPERTY DOCUMENTS GALLERY */}
        <BaseDocumentsSection
          title="Property Documents"
          sectionId="sec-documents"
          sectionNumber={9}
          {...getDocumentSectionProps(fields)}
          isReadOnly={isReadOnly}
        />

        {/* SECTION X: LOCATION MAPS */}
        <BaseMapsSection
          title="Location Maps"
          sectionId="sec-maps"
          sectionNumber={10}
          {...getMapSectionProps(fields)}
          latitude={fields.latitude || ''}
          longitude={fields.longitude || ''}
          onLatitudeChange={(val) => handleChange('latitude', val)}
          onLongitudeChange={(val) => handleChange('longitude', val)}
          propertyAddress={fields.propertyAddressSite || fields.propertyAddressLegal || fields.propertyAddressFiring || ''}
          fields={fields}
          isReadOnly={isReadOnly}
        />

        {/* SECTION XI: PHOTOGRAPHS GALLERY */}
        <BasePhotographsSection
          title="Property Site Photographs"
          sectionId="sec-photos"
          sectionNumber={11}
          {...getPhotoSectionProps(fields)}
          isReadOnly={isReadOnly}
          bucketCount={bucketImages?.length || 0}
          onOpenBucketPicker={() => setIsPhotoModalOpen(true)}
        />

          {/* Action Bar (Save Draft, Print/Download PDF) */}
          <ReportActionBar
            isReadOnly={isReadOnly}
            userRole={userRole}
            autoSaveStatus={isSaving ? 'saving' : saveSuccess ? 'saved' : saveError ? 'error' : 'idle'}
            message={
              saveSuccess
                ? { text: 'Report draft saved successfully', type: 'success' }
                : saveError
                ? { text: saveError, type: 'error' }
                : null
            }
            loading={isSaving || previewing}
            onSaveDraft={handleSaveDraft}
            onPreviewPDF={handlePreviewPDF}
            onDownloadPDF={handleDownloadPDF}
          />
        </div>

        {/* Floating Navigator (Right Sidebar) */}
        <FloatingNavigator sections={NAV_SECTIONS} />
      </div>

      {/* Photo Bucket Selection Modal (Strictly Site Photos) */}
      {isPhotoModalOpen && (
        <BasePhotoBucketModal
          isOpen={isPhotoModalOpen}
          bucketImages={bucketImages}
          mode="propertyImages"
          onClose={() => setIsPhotoModalOpen(false)}
          onConfirm={(selectedUrls: string[]) => {
            handleChange('propertyPhotos', [...(fields.propertyPhotos || []), ...selectedUrls]);
            handleChange('propertyPhotoNames', [
              ...(fields.propertyPhotoNames || []),
              ...selectedUrls.map((_, i) => `Photograph ${(fields.propertyPhotos?.length || 0) + i + 1}`),
            ]);
            setIsPhotoModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
