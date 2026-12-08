'use client';

import { parseSafeFloat } from '@/lib/bank-input-constraints';
import { sanitizeFilenameCode } from '@/lib/utils';

import { useState, useEffect, useMemo } from 'react';
import { saveReportDraft } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import {
  SignatureStampControl,
  getEarliestFieldVisit,
  BankReportHeader,
  ReportActionBar,
  Section,
  Field,
  inputCls,
  selectCls,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotographsSection,
  FloatingNavigator,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  UnitInput,
  resolveReportService,
  resolveReportSubject,
} from '../BaseBankReportComponents';
import { formatIndianCurrency } from '@/lib/numberToWords';

export const LIC_PVR1_CONFIG: BankConfig = {
  bankId: 'LIC HOUSING FINANCE LTD',
  subTemplateId: 'PVR-1(SELF CONSTRUCTION-L & B)',
  displayName: 'LIC Housing Finance Ltd — PVR-1 (House Construction - Land & Building)',
  defaultValues: {
    valuationLayout: 'land_building',
  },
  getPDFRenderer: (data, projectCode) => {
    const { PDFLICPVR1Renderer } = require('@/lib/banks/pdf-lic-pvr1-renderer');
    return new PDFLICPVR1Renderer(data, projectCode);
  },
};

export interface LICPVR1Props extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
}

export default function LICPVR1({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  initialData,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  config: _config,
  onResetWizard,
}: LICPVR1Props) {
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const initialFields = useMemo(() => {
    const saved = rawInitialFields || initialData?.reportData || {};
    const pf = (prefill || {}) as any;

    return {
      // Header Metadata
      fileNo: saved.fileNo || pf.loanAccountNo || '',
      nameOfValuer: saved.nameOfValuer || 'Er. Satyajit Mohanty',
      codeNo: saved.codeNo || '',
      appointingAuthority: saved.appointingAuthority || '',
      dateOfValuation: saved.dateOfValuation || pf.reportDate || '',
      reraNo: saved.reraNo || '',

      // Section A: General
      applicantName: saved.applicantName || pf.applicantName || pf.customerName || '',
      ownerName: saved.ownerName || pf.ownerName || '',
      documentsProduced: saved.documentsProduced || '',
      locationPlotNo: saved.locationPlotNo || '',
      locationVillage: saved.locationVillage || '',
      locationDistrict: saved.locationDistrict || '',
      addressTallies: saved.addressTallies || 'Yes',
      locationSketchVerified: saved.locationSketchVerified || '',
      surroundingDevelopmentClass: saved.surroundingDevelopmentClass || '',
      basicAmenitiesAvailable: saved.basicAmenitiesAvailable || '',
      negativesToLocality: saved.negativesToLocality || '',
      favourableConsiderations: saved.favourableConsiderations || '',
      nearbyLandmark: saved.nearbyLandmark || '',
      otherFeaturesNotice: saved.otherFeaturesNotice || '',

      // Section B: Land
      boundaryNorth: saved.boundaryNorth || '',
      boundaryNorthDim: saved.boundaryNorthDim || '',
      boundarySouth: saved.boundarySouth || '',
      boundarySouthDim: saved.boundarySouthDim || '',
      boundaryEast: saved.boundaryEast || '',
      boundaryEastDim: saved.boundaryEastDim || '',
      boundaryWest: saved.boundaryWest || '',
      boundaryWestDim: saved.boundaryWestDim || '',
      totalExtentLandDecimal: saved.totalExtentLandDecimal || '',
      totalExtentLandSqft: saved.totalExtentLandSqft || '',
      boundariesTallyWithApprovedDrawing: saved.boundariesTallyWithApprovedDrawing || '',
      natureOfLandUse: saved.natureOfLandUse || '',
      landUseExistingBua: saved.landUseExistingBua || '',
      landUseProposedBua: saved.landUseProposedBua || '',
      naPermissionRequiredAndObtained: saved.naPermissionRequiredAndObtained || '',

      // Section C: Buildings
      buildingPlanApprovalNoDate: saved.buildingPlanApprovalNoDate || '',
      buildingPlanValidity: saved.buildingPlanValidity || '',
      buildingPlanRenewal: saved.buildingPlanRenewal || '',
      buildingPlanApprovalAuthority: saved.buildingPlanApprovalAuthority || '',

      // Plinth Approved
      plinthApprovedGf: saved.plinthApprovedGf || '',
      plinthApprovedFf: saved.plinthApprovedFf || '',
      plinthApprovedSf: saved.plinthApprovedSf || '',
      plinthApprovedTotal: saved.plinthApprovedTotal || '',

      // Plinth Actual
      plinthActualGf: saved.plinthActualGf || '',
      plinthActualFf: saved.plinthActualFf || '',
      plinthActualSf: saved.plinthActualSf || '',
      plinthActualTotal: saved.plinthActualTotal || '',

      estimateCostApplicant: saved.estimateCostApplicant || '',
      estimateCostPerSqft: saved.estimateCostPerSqft || '',
      isEstimateReasonable: saved.isEstimateReasonable || '',
      marketabilityOfProperty: saved.marketabilityOfProperty || 'Good',

      // Section D: Inspection
      inspectionBuaApproved: saved.inspectionBuaApproved || '',
      inspectionBuaActual: saved.inspectionBuaActual || '',
      inspectionFsiApproved: saved.inspectionFsiApproved || '',
      inspectionFsiActual: saved.inspectionFsiActual || '',
      inspectionDwellingUnitsApproved: saved.inspectionDwellingUnitsApproved || '',
      inspectionDwellingUnitsActual: saved.inspectionDwellingUnitsActual || '',
      isConstructionAsPerApprovedPlan: saved.isConstructionAsPerApprovedPlan || 'Yes',
      deviationBetweenDrawingAndActual: saved.deviationBetweenDrawingAndActual || '',
      deviationMinorMajorNature: saved.deviationMinorMajorNature || '',
      deviationRevisedApprovalNecessary: saved.deviationRevisedApprovalNecessary || '',
      totalWorksCompletedPct: saved.totalWorksCompletedPct || '',
      totalWorksCompletedValue: saved.totalWorksCompletedValue || '',
      nbcAndNdmaComplied: saved.nbcAndNdmaComplied || '',
      highTensionLinePassing: saved.highTensionLinePassing || '',

      // Section E: Total Value
      valLandApplication: saved.valLandApplication || '',
      valLandGuideline: saved.valLandGuideline || '',
      valLandMarket: saved.valLandMarket || '',

      valBldgStageApplication: saved.valBldgStageApplication || '',
      valBldgStageGuideline: saved.valBldgStageGuideline || '',
      valBldgStageMarket: saved.valBldgStageMarket || '',

      valTotalExistingApplication: saved.valTotalExistingApplication || '',
      valTotalExistingGuideline: saved.valTotalExistingGuideline || '',
      valTotalExistingMarket: saved.valTotalExistingMarket || '',

      valBldgCompletionApplication: saved.valBldgCompletionApplication || '',
      valBldgCompletionGuideline: saved.valBldgCompletionGuideline || '',
      valBldgCompletionMarket: saved.valBldgCompletionMarket || '',

      sourceForArrivingAtMarketValue: saved.sourceForArrivingAtMarketValue || '',
      usageOfBuilding: saved.usageOfBuilding || '',

      // Narratives
      backgroundInformation: saved.backgroundInformation || '',
      sourcesOfInformation: saved.sourcesOfInformation || '',
      proceduresAdopted: saved.proceduresAdopted || '',
      valuationMethodology: saved.valuationMethodology || '',
      majorFactorsInfluenced: saved.majorFactorsInfluenced || '',

      // Section F: Recommendation
      recommendationStageNo: saved.recommendationStageNo || '',
      recommendationStageOfConstruction: saved.recommendationStageOfConstruction || '',
      recommendationProgressPct: saved.recommendationProgressPct || '',

      // Section G: Certificate
      certificateDate: saved.certificateDate || pf.inspectionDate || '',
      certificatePlace: saved.certificatePlace || 'Bhubaneswar',
      valuerSignatureName: saved.valuerSignatureName || 'Er. Satyajit Mohanty',

      // Annexure
      annexureLandArea: saved.annexureLandArea || '',
      annexureLandMarketRate: saved.annexureLandMarketRate || '',
      annexureLandMarketValue: saved.annexureLandMarketValue || '',
      annexureLandGuidelineRate: saved.annexureLandGuidelineRate || '',
      annexureLandGuidelineValue: saved.annexureLandGuidelineValue || '',

      annexureBldgArea: saved.annexureBldgArea || '',
      annexureBldgMarketRate: saved.annexureBldgMarketRate || '',
      annexureBldgMarketValue: saved.annexureBldgMarketValue || '',
      annexureBldgGuidelineRate: saved.annexureBldgGuidelineRate || '',
      annexureBldgGuidelineValue: saved.annexureBldgGuidelineValue || '',

      annexureAmenitiesMarketValue: saved.annexureAmenitiesMarketValue || '',
      annexureAmenitiesGuidelineValue: saved.annexureAmenitiesGuidelineValue || '---',

      annexureTotalMarketValue: saved.annexureTotalMarketValue || '',
      annexureTotalGuidelineValue: saved.annexureTotalGuidelineValue || '',

      annexureYearOfConstruction: saved.annexureYearOfConstruction || '',
      annexureAgeAndFutureLife: saved.annexureAgeAndFutureLife || '',

      // Attachments
      documentImages: saved.documentImages || [],
      documentImageNames: saved.documentImageNames || [],
      locationMapImages: saved.locationMapImages || [],
      mouzaMapImages: saved.mouzaMapImages || [],
      sketchMapImages: saved.sketchMapImages || [],
      cadastralMapImages: saved.cadastralMapImages || [],
      bdaMapImages: saved.bdaMapImages || [],
      propertyImages: saved.propertyImages || [],
      propertyImageNames: saved.propertyImageNames || [],
    };
  }, [rawInitialFields, initialData, projectCode, projectId, prefill]);

  const [fields, setFields] = useState<any>(() => initialFields);

  const { getMapSectionProps } = useMapUploadHandlers({
    projectId,
    locationField: 'locationMapImages',
    setFields,
  });

  const { getDocumentSectionProps } = useDocumentUploadHandlers({
    projectId,
    setFields,
  });

  const { getPhotoSectionProps } = usePhotoUploadHandlers({
    projectId,
    setFields,
  });

  const handleChange = (key: string, value: any) => {
    setFields((prev: any) => ({ ...prev, [key]: value }));
  };

  const parseNum = (val: any): number => {
    if (val === undefined || val === null || val === '') return 0;
    const str = String(val).replace(/,/g, '').replace(/[^0-9.-]/g, '');
    const n = parseSafeFloat(str, NaN);
    return isNaN(n) ? 0 : n;
  };

  // Calculations for Annexure Land & Building Values
  useEffect(() => {
    const lArea = parseNum(fields.annexureLandArea);
    const lMktRate = parseNum(fields.annexureLandMarketRate);
    const lGuideRate = parseNum(fields.annexureLandGuidelineRate);

    const lMktTot = lArea > 0 && lMktRate > 0 ? Math.round(lArea * lMktRate) : parseNum(fields.annexureLandMarketValue);
    const lGuideTot = lArea > 0 && lGuideRate > 0 ? Math.round(lArea * lGuideRate) : parseNum(fields.annexureLandGuidelineValue);

    const bArea = parseNum(fields.annexureBldgArea);
    const bMktRate = parseNum(fields.annexureBldgMarketRate);
    const bGuideRate = parseNum(fields.annexureBldgGuidelineRate);

    const bMktTot = bArea > 0 && bMktRate > 0 ? Math.round(bArea * bMktRate) : parseNum(fields.annexureBldgMarketValue);
    const bGuideTot = bArea > 0 && bGuideRate > 0 ? Math.round(bArea * bGuideRate) : parseNum(fields.annexureBldgGuidelineValue);

    const totMkt = lMktTot + bMktTot;
    const totGuide = lGuideTot + bGuideTot;

    setFields((prev: any) => ({
      ...prev,
      annexureLandMarketValue: lMktTot > 0 ? `Rs.${formatIndianCurrency(lMktTot)}/-` : prev.annexureLandMarketValue,
      annexureLandGuidelineValue: lGuideTot > 0 ? `Rs.${formatIndianCurrency(lGuideTot)}/-` : prev.annexureLandGuidelineValue,
      annexureBldgMarketValue: bMktTot > 0 ? `Rs.${formatIndianCurrency(bMktTot)}/-` : prev.annexureBldgMarketValue,
      annexureBldgGuidelineValue: bGuideTot > 0 ? `Rs.${formatIndianCurrency(bGuideTot)}/-` : prev.annexureBldgGuidelineValue,
      annexureTotalMarketValue: totMkt > 0 ? `Rs.${formatIndianCurrency(totMkt)}/-` : prev.annexureTotalMarketValue,
      annexureTotalGuidelineValue: totGuide > 0 ? `Rs.${formatIndianCurrency(totGuide)}/-` : prev.annexureTotalGuidelineValue,

      // Also mirror to Section E Value Table
      valLandMarket: lMktTot > 0 ? `Rs.${formatIndianCurrency(lMktTot)}/-` : prev.valLandMarket,
      valLandGuideline: lGuideTot > 0 ? `Rs.${formatIndianCurrency(lGuideTot)}/-` : prev.valLandGuideline,
      valBldgCompletionMarket: totMkt > 0 ? `Rs.${formatIndianCurrency(totMkt)}/-` : prev.valBldgCompletionMarket,
      valBldgCompletionGuideline: totGuide > 0 ? `Rs.${formatIndianCurrency(totGuide)}/-` : prev.valBldgCompletionGuideline,
    }));
  }, [
    fields.annexureLandArea,
    fields.annexureLandMarketRate,
    fields.annexureLandGuidelineRate,
    fields.annexureBldgArea,
    fields.annexureBldgMarketRate,
    fields.annexureBldgGuidelineRate,
  ]);

  const handleSaveInternal = async () => {
    if (!projectId || isReadOnly) return;
    setSaving(true);
    try {
      await saveReportDraft(projectId, {
        reportData: fields,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (e) {
      console.error('Failed to save report draft', e);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdf = async () => {
    try {
      const { PDFLICPVR1Renderer } = require('@/lib/banks/pdf-lic-pvr1-renderer');
      const renderer = new PDFLICPVR1Renderer(fields, projectCode);
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`LIC_PVR1_HouseConstruction_${projectCode || projectId}`)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Error generating LIC PVR-1 PDF:', e);
    }
  };

  const navSections = [
    { id: 'sec-meta', title: 'Header & Metadata' },
    { id: 'sec-a', title: 'A. General' },
    { id: 'sec-b', title: 'B. Land' },
    { id: 'sec-c', title: 'C. Buildings' },
    { id: 'sec-d', title: 'D. Inspection' },
    { id: 'sec-e', title: 'E. Total Value' },
    { id: 'sec-annexure', title: 'Annexure' },
    { id: 'sec-rec-cert', title: 'Certificate' },
    { id: 'section-documents', title: 'Documents' },
    { id: 'section-maps', title: 'Maps' },
    { id: 'section-photographs', title: 'Photographs' },
  ];

  return (
    <div className="space-y-6 pb-28 w-full">
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* Universal Standardized Bank Report Header */}
          <BankReportHeader
            bankName={fields.organisationTemplate || 'LIC HOUSING FINANCE LTD'}
            subclass="PVR-1 (Self Construction - Land & Building)"
            serviceType={resolveReportService(prefill, fields)}
            subjectType={resolveReportSubject(prefill, fields)}
            prefill={prefill}
            clientType="organisation"
            category="Bank & FIS"
            onResetWizard={onResetWizard}
            title="Valuation Report Builder"
            description="Valuation Report by Panel Valuer for Home Loan (House Construction)"
            earliestVisit={getEarliestFieldVisit(bucketImages, prefill)}
            projectCode={projectCode}
            status={status}
          />

      {/* ── Section Header Metadata ── */}
      <Section id="sec-meta" title="Header & File Metadata" number={1} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="File No.">
            <input className={inputCls} value={fields.fileNo} onChange={(e) => handleChange('fileNo', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Code No.">
            <input className={inputCls} value={fields.codeNo} onChange={(e) => handleChange('codeNo', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Appointing Authority">
            <input className={inputCls} value={fields.appointingAuthority} onChange={(e) => handleChange('appointingAuthority', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Name of the Valuer">
            <input className={inputCls} value={fields.nameOfValuer} onChange={(e) => handleChange('nameOfValuer', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Date of Valuation">
            <input className={inputCls} value={fields.dateOfValuation} onChange={(e) => handleChange('dateOfValuation', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="RERA No.">
            <input className={inputCls} value={fields.reraNo} onChange={(e) => handleChange('reraNo', e.target.value)} disabled={isReadOnly} />
          </Field>
        </div>
      </Section>

      {/* ── Section A: General ── */}
      <Section id="sec-a" title="A. GENERAL (Points 1 to 13)" number={2} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="1. Name of the Applicant">
            <input className={inputCls} value={fields.applicantName} onChange={(e) => handleChange('applicantName', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="2. Name of the Owner">
            <input className={inputCls} value={fields.ownerName} onChange={(e) => handleChange('ownerName', e.target.value)} disabled={isReadOnly} />
          </Field>
          <div className="md:col-span-2">
            <Field label="4. Documents produced for perusal">
              <input className={inputCls} value={fields.documentsProduced} onChange={(e) => handleChange('documentsProduced', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
          <Field label="5. Plot No. / Khata No.">
            <input className={inputCls} value={fields.locationPlotNo} onChange={(e) => handleChange('locationPlotNo', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="5. Village / Mouza / PS">
            <input className={inputCls} value={fields.locationVillage} onChange={(e) => handleChange('locationVillage', e.target.value)} disabled={isReadOnly} />
          </Field>
          <div className="md:col-span-2">
            <Field label="5. District, State, PIN">
              <input className={inputCls} value={fields.locationDistrict} onChange={(e) => handleChange('locationDistrict', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
          <Field label="6. Address at site tallies with point 5?">
            <select className={selectCls} value={fields.addressTallies} onChange={(e) => handleChange('addressTallies', e.target.value)} disabled={isReadOnly}>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </Field>
          <Field label="7. Location Sketch Verified">
            <input className={inputCls} value={fields.locationSketchVerified} onChange={(e) => handleChange('locationSketchVerified', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="8. Surrounding development population class">
            <select className={selectCls} value={fields.surroundingDevelopmentClass} onChange={(e) => handleChange('surroundingDevelopmentClass', e.target.value)} disabled={isReadOnly}>
              <option value="Lower class">Lower class</option>
              <option value="Middle">Middle</option>
              <option value="Upper Middle">Upper Middle</option>
              <option value="Posh">Posh</option>
            </select>
          </Field>
          <Field label="9. Basic amenities available">
            <input className={inputCls} value={fields.basicAmenitiesAvailable} onChange={(e) => handleChange('basicAmenitiesAvailable', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="10. Negatives to locality/property">
            <input className={inputCls} value={fields.negativesToLocality} onChange={(e) => handleChange('negativesToLocality', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="11. Favourable considerations for value">
            <input className={inputCls} value={fields.favourableConsiderations} onChange={(e) => handleChange('favourableConsiderations', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="12. Nearby Landmark">
            <input className={inputCls} value={fields.nearbyLandmark} onChange={(e) => handleChange('nearbyLandmark', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="13. Other features like notice/court/mortgage board">
            <input className={inputCls} value={fields.otherFeaturesNotice} onChange={(e) => handleChange('otherFeaturesNotice', e.target.value)} disabled={isReadOnly} />
          </Field>
        </div>
      </Section>

      {/* ── Section B: Land ── */}
      <Section id="sec-b" title="B. LAND (Boundaries, Dimensions & Land Use)" number={3} defaultOpen={true}>
        <div className="border border-slate-200 rounded-xl overflow-x-auto mb-4">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3 w-1/4">Direction</th>
                <th className="p-3 w-1/2">Boundaries</th>
                <th className="p-3 w-1/4 text-center">Dimensions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-3 font-semibold text-slate-700">North / Front</td>
                <td className="p-3"><input className={inputCls} value={fields.boundaryNorth} onChange={(e) => handleChange('boundaryNorth', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.boundaryNorthDim} onChange={(e) => handleChange('boundaryNorthDim', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">South / Rear</td>
                <td className="p-3"><input className={inputCls} value={fields.boundarySouth} onChange={(e) => handleChange('boundarySouth', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.boundarySouthDim} onChange={(e) => handleChange('boundarySouthDim', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">East / Left (Side 1)</td>
                <td className="p-3"><input className={inputCls} value={fields.boundaryEast} onChange={(e) => handleChange('boundaryEast', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.boundaryEastDim} onChange={(e) => handleChange('boundaryEastDim', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">West / Right (Side 2)</td>
                <td className="p-3"><input className={inputCls} value={fields.boundaryWest} onChange={(e) => handleChange('boundaryWest', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.boundaryWestDim} onChange={(e) => handleChange('boundaryWestDim', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Total Extent of Land (Acres / Decimals)">
            <input className={inputCls} value={fields.totalExtentLandDecimal} onChange={(e) => handleChange('totalExtentLandDecimal', e.target.value)} disabled={isReadOnly}/>
          </Field>
          <Field label="Total Extent of Land">
            <UnitInput className={inputCls} value={fields.totalExtentLandSqft} onChange={(val) => handleChange('totalExtentLandSqft', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." />
          </Field>
          <Field label="Boundaries tally with approved drawing?">
            <input className={inputCls} value={fields.boundariesTallyWithApprovedDrawing} onChange={(e) => handleChange('boundariesTallyWithApprovedDrawing', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Nature of Land Use">
            <input className={inputCls} value={fields.natureOfLandUse} onChange={(e) => handleChange('natureOfLandUse', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Existing BUA">
            <input className={inputCls} value={fields.landUseExistingBua} onChange={(e) => handleChange('landUseExistingBua', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Proposed BUA">
            <input className={inputCls} value={fields.landUseProposedBua} onChange={(e) => handleChange('landUseProposedBua', e.target.value)} disabled={isReadOnly} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Whether N.A. Permission Required & Obtained">
              <input className={inputCls} value={fields.naPermissionRequiredAndObtained} onChange={(e) => handleChange('naPermissionRequiredAndObtained', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
        </div>
      </Section>

      {/* ── Section C: Buildings ── */}
      <Section id="sec-c" title="C. BUILDINGS (Approvals, Plinth BUA & Estimate)" number={4} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <Field label="1. Building Plan Approval No & Date">
              <input className={inputCls} value={fields.buildingPlanApprovalNoDate} onChange={(e) => handleChange('buildingPlanApprovalNoDate', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
          <Field label="Validity Period">
            <input className={inputCls} value={fields.buildingPlanValidity} onChange={(e) => handleChange('buildingPlanValidity', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Approval Authority">
            <input className={inputCls} value={fields.buildingPlanApprovalAuthority} onChange={(e) => handleChange('buildingPlanApprovalAuthority', e.target.value)} disabled={isReadOnly} />
          </Field>
        </div>

        {/* Plinth Area Breakdown */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700">Plinth BUA (Approved Drawing)</h4>
            <div className="grid grid-cols-3 gap-2">
              <Field label="G.F."><UnitInput className={inputCls} value={fields.plinthApprovedGf} onChange={(val) => handleChange('plinthApprovedGf', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
              <Field label="F.F."><UnitInput className={inputCls} value={fields.plinthApprovedFf} onChange={(val) => handleChange('plinthApprovedFf', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
              <Field label="S.F."><UnitInput className={inputCls} value={fields.plinthApprovedSf} onChange={(val) => handleChange('plinthApprovedSf', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
            </div>
            <Field label="Total Approved"><UnitInput className={`${inputCls} font-bold`} value={fields.plinthApprovedTotal} onChange={(val) => handleChange('plinthApprovedTotal', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
          </div>

          <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 space-y-2">
            <h4 className="font-bold text-xs uppercase tracking-wider text-slate-700">Plinth BUA (Actual at Site)</h4>
            <div className="grid grid-cols-3 gap-2">
              <Field label="G.F."><UnitInput className={inputCls} value={fields.plinthActualGf} onChange={(val) => handleChange('plinthActualGf', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
              <Field label="F.F."><UnitInput className={inputCls} value={fields.plinthActualFf} onChange={(val) => handleChange('plinthActualFf', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
              <Field label="S.F."><UnitInput className={inputCls} value={fields.plinthActualSf} onChange={(val) => handleChange('plinthActualSf', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
            </div>
            <Field label="Total Actual"><UnitInput className={`${inputCls} font-bold`} value={fields.plinthActualTotal} onChange={(val) => handleChange('plinthActualTotal', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-4">
          <Field label="3. Cost as per Applicant Estimate">
            <UnitInput className={inputCls} value={fields.estimateCostApplicant} onChange={(val) => handleChange('estimateCostApplicant', val)} naToggle disabled={isReadOnly} prefix="Rs." />
          </Field>
          <Field label="Cost per Sq.ft. as per Estimate">
            <UnitInput className={inputCls} value={fields.estimateCostPerSqft} onChange={(val) => handleChange('estimateCostPerSqft', val)} naToggle disabled={isReadOnly} prefix="Rs." suffix="/Sq.ft." />
          </Field>
          <Field label="Is Estimate Reasonable?">
            <input className={inputCls} value={fields.isEstimateReasonable} onChange={(e) => handleChange('isEstimateReasonable', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="4. Marketability of Property">
            <select className={selectCls} value={fields.marketabilityOfProperty} onChange={(e) => handleChange('marketabilityOfProperty', e.target.value)} disabled={isReadOnly}>
              <option value="Excellent">Excellent</option>
              <option value="Good">Good</option>
              <option value="Average">Average</option>
              <option value="Poor">Poor</option>
            </select>
          </Field>
        </div>
      </Section>

      {/* ── Section D: Inspection ── */}
      <Section id="sec-d" title="D. INSPECTION & DEVIATIONS" number={5} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Plinth BUA (Approved vs Actual)">
            <input className={inputCls} value={fields.inspectionBuaApproved} onChange={(e) => handleChange('inspectionBuaApproved', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="F.S.I. (Approved vs Actual)">
            <div className="flex gap-2">
              <input className={`${inputCls} flex-1`} value={fields.inspectionFsiApproved} onChange={(e) => handleChange('inspectionFsiApproved', e.target.value)} disabled={isReadOnly} placeholder="Approved" />
              <input className={`${inputCls} flex-1`} value={fields.inspectionFsiActual} onChange={(e) => handleChange('inspectionFsiActual', e.target.value)} disabled={isReadOnly} placeholder="Actual" />
            </div>
          </Field>
          <Field label="Construction as per approved plan?">
            <select className={selectCls} value={fields.isConstructionAsPerApprovedPlan} onChange={(e) => handleChange('isConstructionAsPerApprovedPlan', e.target.value)} disabled={isReadOnly}>
              <option value="Yes">Yes</option>
              <option value="No">No</option>
            </select>
          </Field>
          <Field label="Deviations between approved drawing & actual">
            <input className={inputCls} value={fields.deviationBetweenDrawingAndActual} onChange={(e) => handleChange('deviationBetweenDrawingAndActual', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Total works completed">
            <div className="flex gap-2">
              <div className="w-28 shrink-0">
                <UnitInput className={inputCls} value={fields.totalWorksCompletedPct} onChange={(val) => handleChange('totalWorksCompletedPct', val)} disabled={isReadOnly} suffix="%" />
              </div>
              <UnitInput className={`${inputCls} flex-1`} value={fields.totalWorksCompletedValue} onChange={(val) => handleChange('totalWorksCompletedValue', val)} naToggle disabled={isReadOnly} prefix="Rs." />
            </div>
          </Field>
          <Field label="NBC 2005 & NDMA Safety adherence">
            <input className={inputCls} value={fields.nbcAndNdmaComplied} onChange={(e) => handleChange('nbcAndNdmaComplied', e.target.value)} disabled={isReadOnly} />
          </Field>
          <div className="md:col-span-2">
            <Field label="High Tension wire passing through property?">
              <input className={inputCls} value={fields.highTensionLinePassing} onChange={(e) => handleChange('highTensionLinePassing', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
        </div>
      </Section>

      {/* ── Section E: Total Value Table ── */}
      <Section id="sec-e" title="E. TOTAL VALUE COMPARISON TABLE" number={6} defaultOpen={true}>
        <div className="border border-slate-200 rounded-xl overflow-x-auto mb-4">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3 w-1/2">Description</th>
                <th className="p-3 text-center">As per Application</th>
                <th className="p-3 text-center">Guideline Value</th>
                <th className="p-3 text-right">Market Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-3 font-semibold text-slate-700">1. Value of Land ({fields.totalExtentLandDecimal})</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.valLandApplication} onChange={(e) => handleChange('valLandApplication', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center font-semibold`} value={fields.valLandGuideline} onChange={(e) => handleChange('valLandGuideline', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold`} value={fields.valLandMarket} onChange={(e) => handleChange('valLandMarket', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">2. Stage value of building ({fields.totalWorksCompletedPct})</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.valBldgStageApplication} onChange={(e) => handleChange('valBldgStageApplication', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center font-semibold`} value={fields.valBldgStageGuideline} onChange={(e) => handleChange('valBldgStageGuideline', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold`} value={fields.valBldgStageMarket} onChange={(e) => handleChange('valBldgStageMarket', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td className="p-3 text-slate-900">3. Total value of existing building (1 + 2)</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.valTotalExistingApplication} onChange={(e) => handleChange('valTotalExistingApplication', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center font-bold`} value={fields.valTotalExistingGuideline} onChange={(e) => handleChange('valTotalExistingGuideline', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold`} value={fields.valTotalExistingMarket} onChange={(e) => handleChange('valTotalExistingMarket', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr className="bg-blue-50/50 font-bold">
                <td className="p-3 text-blue-900">4. Value of building on completion</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.valBldgCompletionApplication} onChange={(e) => handleChange('valBldgCompletionApplication', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center font-bold text-blue-900`} value={fields.valBldgCompletionGuideline} onChange={(e) => handleChange('valBldgCompletionGuideline', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold text-blue-900`} value={fields.valBldgCompletionMarket} onChange={(e) => handleChange('valBldgCompletionMarket', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="5. Source for arriving at Market Value">
            <textarea className={`${inputCls} text-justify h-16`} value={fields.sourceForArrivingAtMarketValue} onChange={(e) => handleChange('sourceForArrivingAtMarketValue', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="6. Usage of Building">
            <input className={inputCls} value={fields.usageOfBuilding} onChange={(e) => handleChange('usageOfBuilding', e.target.value)} disabled={isReadOnly} />
          </Field>
        </div>
      </Section>

      {/* ── Section Annexure: Valuation of Construction Building ── */}
      <Section id="sec-annexure" title="PVR-1 ANNEXURE: Valuation of Construction Building" number={7} defaultOpen={true}>
        <div className="border border-slate-200 rounded-xl overflow-x-auto mb-4">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3">Description</th>
                <th className="p-3 text-center">Area</th>
                <th className="p-3 text-center">Market Rate</th>
                <th className="p-3 text-right">Market Value</th>
                <th className="p-3 text-center">Guideline Rate</th>
                <th className="p-3 text-right">Guideline Value</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-3 font-semibold text-slate-700">Land</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.annexureLandArea} onChange={(e) => handleChange('annexureLandArea', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.annexureLandMarketRate} onChange={(e) => handleChange('annexureLandMarketRate', e.target.value)} disabled={isReadOnly}/></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold`} value={fields.annexureLandMarketValue} onChange={(e) => handleChange('annexureLandMarketValue', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.annexureLandGuidelineRate} onChange={(e) => handleChange('annexureLandGuidelineRate', e.target.value)} disabled={isReadOnly}/></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold`} value={fields.annexureLandGuidelineValue} onChange={(e) => handleChange('annexureLandGuidelineValue', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">Building GF</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.annexureBldgArea} onChange={(e) => handleChange('annexureBldgArea', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.annexureBldgMarketRate} onChange={(e) => handleChange('annexureBldgMarketRate', e.target.value)} disabled={isReadOnly}/></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold`} value={fields.annexureBldgMarketValue} onChange={(e) => handleChange('annexureBldgMarketValue', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.annexureBldgGuidelineRate} onChange={(e) => handleChange('annexureBldgGuidelineRate', e.target.value)} disabled={isReadOnly}/></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold`} value={fields.annexureBldgGuidelineValue} onChange={(e) => handleChange('annexureBldgGuidelineValue', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr className="bg-slate-50 font-bold">
                <td className="p-3" colSpan={3}>Total Value</td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold text-slate-900`} value={fields.annexureTotalMarketValue} onChange={(e) => handleChange('annexureTotalMarketValue', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"></td>
                <td className="p-3 text-right"><input className={`${inputCls} text-right font-bold text-slate-900`} value={fields.annexureTotalGuidelineValue} onChange={(e) => handleChange('annexureTotalGuidelineValue', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="1. Year of Construction">
            <UnitInput
              className={inputCls}
              value={fields.annexureYearOfConstruction || ''}
              onChange={(val) => handleChange('annexureYearOfConstruction', val)}
              suffix="Years"
              naToggle
                  disabled={isReadOnly}
            />
          </Field>
          <Field label="2. Age of Building and Future Life">
            <input className={inputCls} value={fields.annexureAgeAndFutureLife} onChange={(e) => handleChange('annexureAgeAndFutureLife', e.target.value)} disabled={isReadOnly} />
          </Field>
        </div>
      </Section>

      {/* ── Section F & G: Recommendation & Certificate ── */}
      <Section id="sec-rec-cert" title="Recommendation & Certificate" number={8} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="S.No.">
            <input className={inputCls} value={fields.recommendationStageNo} onChange={(e) => handleChange('recommendationStageNo', e.target.value)} disabled={isReadOnly} />
          </Field>
          <div className="md:col-span-2">
            <Field label="Stage of Construction Description">
              <input className={inputCls} value={fields.recommendationStageOfConstruction} onChange={(e) => handleChange('recommendationStageOfConstruction', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
          <Field label="Progress">
            <UnitInput className={inputCls} value={fields.recommendationProgressPct} onChange={(val) => handleChange('recommendationProgressPct', val)} disabled={isReadOnly} suffix="%" />
          </Field>
          <Field label="Inspection Date (Certificate)">
            <input className={inputCls} value={fields.certificateDate} onChange={(e) => handleChange('certificateDate', e.target.value)} disabled={isReadOnly} />
          </Field>
          <Field label="Station">
            <input className={inputCls} value={fields.certificatePlace} onChange={(e) => handleChange('certificatePlace', e.target.value)} disabled={isReadOnly} />
          </Field>
        </div>
      
            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
            />
          </Section>

      {/* ── Section: Inherited Documents ── */}
      <BaseDocumentsSection
        title="Documents"
        {...getDocumentSectionProps(fields)}
        isReadOnly={isReadOnly}
        sectionNumber={9}
        sectionId="section-documents"
      />

      {/* ── Section: Inherited Maps ── */}
      <BaseMapsSection
        title="Maps"
        {...getMapSectionProps(fields)}
        latitude={fields.latitude}
        longitude={fields.longitude}
        technicalAddress={fields.propertyAddress || ''}
        propertyAddress={fields.propertyAddress || ''}
        isReadOnly={isReadOnly}
        sectionNumber={10}
        sectionId="section-maps"
      />

      {/* ── Section: Inherited Photographs ── */}
      <BasePhotographsSection
        title="Photographs"
        {...getPhotoSectionProps(fields)}
        isReadOnly={isReadOnly}
        sectionNumber={11}
        sectionId="section-photographs"
      />

      <ReportActionBar
        isReadOnly={isReadOnly}
        userRole={userRole}
        autoSaveStatus={saving ? 'saving' : saveSuccess ? 'saved' : 'idle'}
        loading={saving}
        onSaveDraft={handleSaveInternal}
        onPreviewPDF={handleDownloadPdf}
        onDownloadPDF={handleDownloadPdf}
      />
        </div>
        <FloatingNavigator sections={navSections} />
      </div>
    </div>
  );
}
