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

export const LIC_PVR2_CONFIG: BankConfig = {
  bankId: 'LIC HOUSING FINANCE LTD',
  subTemplateId: 'PVR-2(FLAT-UNDERCONSTRUCTION)',
  displayName: 'LIC Housing Finance Ltd — PVR-2 (Flat Under Construction)',
  defaultValues: {
    valuationLayout: 'apartment',
  },
  getPDFRenderer: (data, projectCode) => {
    const { PDFLICPVR2Renderer } = require('@/lib/banks/pdf-lic-pvr2-renderer');
    return new PDFLICPVR2Renderer(data, projectCode);
  },
};

export interface LICPVR2Props extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
}

export default function LICPVR2({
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
}: LICPVR2Props) {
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
      builderDeveloperName: saved.builderDeveloperName || '',
      documentsProduced: saved.documentsProduced || '',
      apartmentName: saved.apartmentName || '',
      flatNoFloorNo: saved.flatNoFloorNo || '',
      plotNoKhataNo: saved.plotNoKhataNo || '',
      villageTalukWard: saved.villageTalukWard || '',
      districtPin: saved.districtPin || '',
      locationSketchVerified: saved.locationSketchVerified || '',
      surroundingDevelopmentClass: saved.surroundingDevelopmentClass || '',
      basicAmenitiesAvailable: saved.basicAmenitiesAvailable || '',
      negativesToLocality: saved.negativesToLocality || '',
      favourableConsiderations: saved.favourableConsiderations || '',
      otherFeaturesNotice: saved.otherFeaturesNotice || '',

      // Section B: Entire Project
      totalExtentLandSqft: saved.totalExtentLandSqft || '',
      boundaryNorth: saved.boundaryNorth || '',
      boundarySouth: saved.boundarySouth || '',
      boundaryEast: saved.boundaryEast || '',
      boundaryWest: saved.boundaryWest || '',
      landDimensionsTallyPlan: saved.landDimensionsTallyPlan || '',
      landDimensionsTallyDeed: saved.landDimensionsTallyDeed || '',
      naPermissionObtained: saved.naPermissionObtained || '',
      environmentClearanceObtained: saved.environmentClearanceObtained || '',

      // Section C: Drawing Approval
      planningPermitNoDate: saved.planningPermitNoDate || '',
      validityUpto: saved.validityUpto || '',
      validityExpiredRenewed: saved.validityExpiredRenewed || '',
      isPlanForResidential: saved.isPlanForResidential || '',
      approvalAuthority: saved.approvalAuthority || '',

      // Section D: Inspection
      noOfBlocksApproved: saved.noOfBlocksApproved || '',
      noOfBlocksActual: saved.noOfBlocksActual || '',
      noOfFloorsApproved: saved.noOfFloorsApproved || '',
      noOfFloorsActual: saved.noOfFloorsActual || '',
      totalBuiltUpAreaApproved: saved.totalBuiltUpAreaApproved || '',
      totalBuiltUpAreaActual: saved.totalBuiltUpAreaActual || '',
      totalCarpetAreaApproved: saved.totalCarpetAreaApproved || '',
      totalCarpetAreaActual: saved.totalCarpetAreaActual || '',
      noOfDwellingUnitsApproved: saved.noOfDwellingUnitsApproved || '',
      noOfDwellingUnitsActual: saved.noOfDwellingUnitsActual || '',
      plotCoverageApproved: saved.plotCoverageApproved || '',
      plotCoverageActual: saved.plotCoverageActual || '',
      fsiApproved: saved.fsiApproved || '',
      fsiActual: saved.fsiActual || '',
      tdrApproved: saved.tdrApproved || '',
      tdrActual: saved.tdrActual || '',

      qualityOfConstruction: saved.qualityOfConstruction || '',
      costOfLandUnitRate: saved.costOfLandUnitRate || '',
      costOfLandMarketValue: saved.costOfLandMarketValue || '',
      costOfLandGuidelineRate: saved.costOfLandGuidelineRate || '',
      costOfLandGuidelineValue: saved.costOfLandGuidelineValue || '',
      costOfLandTdrPurchaseCost: saved.costOfLandTdrPurchaseCost || '',
      constructionCostOfProject: saved.constructionCostOfProject || '',
      totalCostOfProject: saved.totalCostOfProject || '',

      unitRateForFlatMarket: saved.unitRateForFlatMarket || '',
      marketValueOfFlat: saved.marketValueOfFlat || '',
      guidelineRateForFlat: saved.guidelineRateForFlat || '',
      guidelineValueOfFlat: saved.guidelineValueOfFlat || '',
      sourceForArrivingAtMarketValue: saved.sourceForArrivingAtMarketValue || '',
      ratePerSqftForConstruction: saved.ratePerSqftForConstruction || '',
      waterResources: saved.waterResources || '',
      sewerageSystem: saved.sewerageSystem || '',
      electricityConnection: saved.electricityConnection || '',
      noOfLifts: saved.noOfLifts || '',
      dateOfCommencement: saved.dateOfCommencement || '',
      proposedDateOfCompletion: saved.proposedDateOfCompletion || '',
      isConstructionAsPerApprovedPlan: saved.isConstructionAsPerApprovedPlan || '',
      deviationBetweenDrawingAndActual: saved.deviationBetweenDrawingAndActual || '',
      deviationMinorMajorNature: saved.deviationMinorMajorNature || '',
      deviationRevisedApprovalReqd: saved.deviationRevisedApprovalReqd || '',
      progressEntireProject: saved.progressEntireProject || '',
      progressBlockFloorWise: saved.progressBlockFloorWise || '',
      nbcAndNdmaAdhered: saved.nbcAndNdmaAdhered || '',
      highTensionLinePassing: saved.highTensionLinePassing || '',

      // Section E: Flat Under Construction
      udsAsPerSaleDeed: saved.udsAsPerSaleDeed || '',
      valueOfUds: saved.valueOfUds || '',
      isUdsInProportionToBuiltUp: saved.isUdsInProportionToBuiltUp || '',
      correctUdsIfNotProportion: saved.correctUdsIfNotProportion || '',
      specRoof: saved.specRoof || '',
      specFlooring: saved.specFlooring || '',
      superBuiltUpAreaFlat: saved.superBuiltUpAreaFlat || '',
      carpetAreaFlat: saved.carpetAreaFlat || '',
      costOfFlatAgreement: saved.costOfFlatAgreement || '',
      totalCostOfFlatTotal: saved.totalCostOfFlatTotal || '',
      compositeRatePerSqft: saved.compositeRatePerSqft || '',
      isRateGenuine: saved.isRateGenuine || '',
      genuineRateIfNot: saved.genuineRateIfNot || '',
      marketabilityOfProperty: saved.marketabilityOfProperty || '',

      // Section F: Valuation
      valStageWorksPct: saved.valStageWorksPct || '',
      valStageWorksValue: saved.valStageWorksValue || '',
      valUdsAsPerSaleDeed: saved.valUdsAsPerSaleDeed || '',
      valTotalStageValueOfFlat: saved.valTotalStageValueOfFlat || '',
      valUsageOfBuilding: saved.valUsageOfBuilding || '',

      // Section G: Recommendation
      recSno: saved.recSno || '',
      recStageOfConstruction: saved.recStageOfConstruction || '',
      recProgressPct: saved.recProgressPct || '75%',

      // Section H: Narratives
      narrativeBackground: saved.narrativeBackground || '',
      narrativeSources: saved.narrativeSources || '',
      narrativeProcedures: saved.narrativeProcedures || '',
      narrativeMethodology: saved.narrativeMethodology || '',
      narrativeFactors: saved.narrativeFactors || '',

      // Section 9: Certificate
      certificateDate: saved.certificateDate || pf.inspectionDate || '',
      certificatePlace: saved.certificatePlace || 'Bhubaneswar',
      valuerSignatureName: saved.valuerSignatureName || 'Er. Satyajit Mohanty',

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

  const parsePct = (val: any, fallback = 100): number => {
    if (val === undefined || val === null || String(val).trim() === '') return fallback;
    const n = parseFloat(String(val).replace(/[^0-9.]/g, ''));
    return isNaN(n) ? fallback : Math.min(100, Math.max(0, n));
  };

  // Calculations for Flat Rates & Stage Valuation
  useEffect(() => {
    const sbua = parseNum(fields.superBuiltUpAreaFlat);
    const mktFlat = parseNum(fields.marketValueOfFlat);

    // Composite rate per sqft = Market Value / SBUA
    if (sbua > 0 && mktFlat > 0) {
      const compRate = Math.round(mktFlat / sbua);
      handleChange('compositeRatePerSqft', `Rs.${formatIndianCurrency(compRate)}/-`);
    }

    // Stage value = Total Cost / Market Value * Stage %
    const totalCost = parseNum(fields.totalCostOfFlatTotal) || mktFlat;
    const stagePct = parsePct(fields.valStageWorksPct, 75);
    if (totalCost > 0) {
      const stageVal = Math.round((totalCost * stagePct) / 100);
      setFields((prev: any) => ({
        ...prev,
        valStageWorksValue: `Rs.${formatIndianCurrency(stageVal)}/-`,
        valTotalStageValueOfFlat: `Rs.${formatIndianCurrency(stageVal)}/-`,
      }));
    }
  }, [
    fields.superBuiltUpAreaFlat,
    fields.marketValueOfFlat,
    fields.totalCostOfFlatTotal,
    fields.valStageWorksPct,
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
      const { PDFLICPVR2Renderer } = require('@/lib/banks/pdf-lic-pvr2-renderer');
      const renderer = new PDFLICPVR2Renderer(fields, projectCode);
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`LIC_PVR2_FlatUnderConstruction_${projectCode || projectId}`)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Error generating LIC PVR-2 PDF:', e);
    }
  };

  const navSections = [
    { id: 'sec-meta', title: 'Header & Metadata' },
    { id: 'sec-a', title: 'A. General' },
    { id: 'sec-b', title: 'B. Entire Project' },
    { id: 'sec-c', title: 'C. Drawing Approval' },
    { id: 'sec-d', title: 'D. Inspection Details' },
    { id: 'sec-e', title: 'E. Flat Details' },
    { id: 'sec-f-g', title: 'F & G. Valuation' },
    { id: 'sec-narratives', title: 'Narratives & Certificate' },
    { id: 'section-documents', title: 'Documents' },
    { id: 'section-maps', title: 'Maps' },
    { id: 'section-photographs', title: 'Photographs' },
  ];

  return (
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* Universal Standardized Bank Report Header */}
          <BankReportHeader
            bankName={fields.organisationTemplate || 'LIC HOUSING FINANCE LTD'}
            subclass="PVR-2 (Flat - Underconstruction)"
            serviceType={resolveReportService(prefill, fields)}
            subjectType={resolveReportSubject(prefill, fields)}
            prefill={prefill}
            clientType="organisation"
            category="Bank & FIS"
            onResetWizard={onResetWizard}
            title="Valuation Report Builder"
            description="Valuation Report for Under-Construction Flats with Stage Verification."
            earliestVisit={getEarliestFieldVisit(bucketImages, prefill)}
            projectCode={projectCode}
            status={status}
          />

      {/* ── Header Metadata ── */}
      <Section id="sec-meta" title="Header & File Metadata" number={1} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="File No."><input className={inputCls} value={fields.fileNo} onChange={(e) => handleChange('fileNo', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Code No."><input className={inputCls} value={fields.codeNo} onChange={(e) => handleChange('codeNo', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Appointing Authority"><input className={inputCls} value={fields.appointingAuthority} onChange={(e) => handleChange('appointingAuthority', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Name of the Valuer"><input className={inputCls} value={fields.nameOfValuer} onChange={(e) => handleChange('nameOfValuer', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Date of Valuation"><input className={inputCls} value={fields.dateOfValuation} onChange={(e) => handleChange('dateOfValuation', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="RERA No."><input className={inputCls} value={fields.reraNo} onChange={(e) => handleChange('reraNo', e.target.value)} disabled={isReadOnly} /></Field>
        </div>
      </Section>

      {/* ── Section A: General ── */}
      <Section id="sec-a" title="A. GENERAL (Points 1 to 11)" number={2} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="1. Name of the Applicant"><input className={inputCls} value={fields.applicantName} onChange={(e) => handleChange('applicantName', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="2. Name of Builder / Developer"><input className={inputCls} value={fields.builderDeveloperName} onChange={(e) => handleChange('builderDeveloperName', e.target.value)} disabled={isReadOnly} /></Field>
          <div className="md:col-span-2">
            <Field label="4. Documents produced for perusal"><input className={inputCls} value={fields.documentsProduced} onChange={(e) => handleChange('documentsProduced', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
          <Field label="5. Apartment / Project Name"><input className={inputCls} value={fields.apartmentName} onChange={(e) => handleChange('apartmentName', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Flat No & Floor No"><input className={inputCls} value={fields.flatNoFloorNo} onChange={(e) => handleChange('flatNoFloorNo', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Plot No & Khata No"><input className={inputCls} value={fields.plotNoKhataNo} onChange={(e) => handleChange('plotNoKhataNo', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Village / Mouza / PS"><input className={inputCls} value={fields.villageTalukWard} onChange={(e) => handleChange('villageTalukWard', e.target.value)} disabled={isReadOnly} /></Field>
          <div className="md:col-span-2">
            <Field label="District, State, PIN"><input className={inputCls} value={fields.districtPin} onChange={(e) => handleChange('districtPin', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
          <Field label="6. Location Sketch Verified"><input className={inputCls} value={fields.locationSketchVerified} onChange={(e) => handleChange('locationSketchVerified', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="7. Surrounding development class"><input className={inputCls} value={fields.surroundingDevelopmentClass} onChange={(e) => handleChange('surroundingDevelopmentClass', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="8. Basic amenities available"><input className={inputCls} value={fields.basicAmenitiesAvailable} onChange={(e) => handleChange('basicAmenitiesAvailable', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="9. Negatives to locality"><input className={inputCls} value={fields.negativesToLocality} onChange={(e) => handleChange('negativesToLocality', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="10. Favourable considerations for value"><input className={inputCls} value={fields.favourableConsiderations} onChange={(e) => handleChange('favourableConsiderations', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="11. Other features like notice/court/mortgage"><input className={inputCls} value={fields.otherFeaturesNotice} onChange={(e) => handleChange('otherFeaturesNotice', e.target.value)} disabled={isReadOnly} /></Field>
        </div>
      </Section>

      {/* ── Section B: Entire Project ── */}
      <Section id="sec-b" title="B. ENTIRE PROJECT (Land & Boundaries)" number={3} defaultOpen={true}>
        <div className="border border-slate-200 rounded-xl overflow-x-auto mb-4">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3 w-1/3">Direction</th>
                <th className="p-3 w-2/3">Boundaries</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-3 font-semibold text-slate-700">North / Front</td>
                <td className="p-3"><input className={inputCls} value={fields.boundaryNorth} onChange={(e) => handleChange('boundaryNorth', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">South / Rear</td>
                <td className="p-3"><input className={inputCls} value={fields.boundarySouth} onChange={(e) => handleChange('boundarySouth', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">East / Left (Side 1)</td>
                <td className="p-3"><input className={inputCls} value={fields.boundaryEast} onChange={(e) => handleChange('boundaryEast', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">West / Right (Side 2)</td>
                <td className="p-3"><input className={inputCls} value={fields.boundaryWest} onChange={(e) => handleChange('boundaryWest', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="1. Total extent of land as per actual"><UnitInput className={inputCls} value={fields.totalExtentLandSqft} onChange={(val) => handleChange('totalExtentLandSqft', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
          <Field label="3. Land dimensions tally with approved plan?"><input className={inputCls} value={fields.landDimensionsTallyPlan} onChange={(e) => handleChange('landDimensionsTallyPlan', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="3. Land dimensions tally with sale deed?"><input className={inputCls} value={fields.landDimensionsTallyDeed} onChange={(e) => handleChange('landDimensionsTallyDeed', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="4. Whether N.A. Permission obtained"><input className={inputCls} value={fields.naPermissionObtained} onChange={(e) => handleChange('naPermissionObtained', e.target.value)} disabled={isReadOnly} /></Field>
          <div className="md:col-span-2">
            <Field label="5. Environment Clearance Required & Obtained"><input className={inputCls} value={fields.environmentClearanceObtained} onChange={(e) => handleChange('environmentClearanceObtained', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
        </div>
      </Section>

      {/* ── Section C: Drawing Approval ── */}
      <Section id="sec-c" title="C. DRAWING APPROVAL" number={4} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <Field label="1. Planning permit / Building permission No & Date">
              <input className={inputCls} value={fields.planningPermitNoDate} onChange={(e) => handleChange('planningPermitNoDate', e.target.value)} disabled={isReadOnly} />
            </Field>
          </div>
          <Field label="2. Validity is up to"><input className={inputCls} value={fields.validityUpto} onChange={(e) => handleChange('validityUpto', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="3. Plinth certificate / CC / OC status"><input className={inputCls} value={fields.validityExpiredRenewed} onChange={(e) => handleChange('validityExpiredRenewed', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="4. Plan for residential purpose?"><input className={inputCls} value={fields.isPlanForResidential} onChange={(e) => handleChange('isPlanForResidential', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="5. Approval Authority"><input className={inputCls} value={fields.approvalAuthority} onChange={(e) => handleChange('approvalAuthority', e.target.value)} disabled={isReadOnly} /></Field>
        </div>
      </Section>

      {/* ── Section D: Inspection ── */}
      <Section id="sec-d" title="D. INSPECTION & PROJECT DETAILS" number={5} defaultOpen={true}>
        <div className="border border-slate-200 rounded-xl overflow-x-auto mb-4">
          <table className="w-full text-xs text-left">
            <thead className="bg-slate-100 font-bold border-b border-slate-200">
              <tr>
                <th className="p-3 w-1/2">Particulars</th>
                <th className="p-3 text-center">As per approved plan / rules</th>
                <th className="p-3 text-center">As at site at inspection</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              <tr>
                <td className="p-3 font-semibold text-slate-700">i) No. of Blocks / Building</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.noOfBlocksApproved} onChange={(e) => handleChange('noOfBlocksApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.noOfBlocksActual} onChange={(e) => handleChange('noOfBlocksActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">ii) No. of storey / Floors</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.noOfFloorsApproved} onChange={(e) => handleChange('noOfFloorsApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.noOfFloorsActual} onChange={(e) => handleChange('noOfFloorsActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">iii) Total built up area (Sq.ft.)</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.totalBuiltUpAreaApproved} onChange={(e) => handleChange('totalBuiltUpAreaApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.totalBuiltUpAreaActual} onChange={(e) => handleChange('totalBuiltUpAreaActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">iv) Total Carpet area (approx.)</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.totalCarpetAreaApproved} onChange={(e) => handleChange('totalCarpetAreaApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.totalCarpetAreaActual} onChange={(e) => handleChange('totalCarpetAreaActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">v) No. of dwelling units</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.noOfDwellingUnitsApproved} onChange={(e) => handleChange('noOfDwellingUnitsApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.noOfDwellingUnitsActual} onChange={(e) => handleChange('noOfDwellingUnitsActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">vi) Plot coverage</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.plotCoverageApproved} onChange={(e) => handleChange('plotCoverageApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.plotCoverageActual} onChange={(e) => handleChange('plotCoverageActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">vii) Floor Space Index (FSI)</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.fsiApproved} onChange={(e) => handleChange('fsiApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.fsiActual} onChange={(e) => handleChange('fsiActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
              <tr>
                <td className="p-3 font-semibold text-slate-700">viii) TDR</td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.tdrApproved} onChange={(e) => handleChange('tdrApproved', e.target.value)} disabled={isReadOnly} /></td>
                <td className="p-3"><input className={`${inputCls} text-center`} value={fields.tdrActual} onChange={(e) => handleChange('tdrActual', e.target.value)} disabled={isReadOnly} /></td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="2. Overall Quality of Construction"><input className={inputCls} value={fields.qualityOfConstruction} onChange={(e) => handleChange('qualityOfConstruction', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="5. Construction Cost of Project"><UnitInput className={inputCls} value={fields.constructionCostOfProject} onChange={(val) => handleChange('constructionCostOfProject', val)} naToggle disabled={isReadOnly} prefix="Rs." /></Field>
          <Field label="6(i). Unit Rate for Flat (Market)"><UnitInput className={inputCls} value={fields.unitRateForFlatMarket} onChange={(val) => handleChange('unitRateForFlatMarket', val)} naToggle disabled={isReadOnly} prefix="Rs." suffix="/Sq.ft." /></Field>
          <Field label="6(ii). Market Value of Flat"><UnitInput className={`${inputCls} font-bold`} value={fields.marketValueOfFlat} onChange={(val) => handleChange('marketValueOfFlat', val)} naToggle disabled={isReadOnly} prefix="Rs." /></Field>
          <Field label="6(iii). Guideline Rate of Flat"><UnitInput className={inputCls} value={fields.guidelineRateForFlat} onChange={(val) => handleChange('guidelineRateForFlat', val)} naToggle disabled={isReadOnly} prefix="Rs." suffix="/Sq.ft." /></Field>
          <Field label="6(iv). Guideline Value of Flat"><UnitInput className={`${inputCls} font-bold`} value={fields.guidelineValueOfFlat} onChange={(val) => handleChange('guidelineValueOfFlat', val)} naToggle disabled={isReadOnly} prefix="Rs." /></Field>
          <Field label="8. Rate per Sq.ft. for Construction"><UnitInput className={inputCls} value={fields.ratePerSqftForConstruction} onChange={(val) => handleChange('ratePerSqftForConstruction', val)} naToggle disabled={isReadOnly} prefix="Rs." suffix="/Sq.ft." /></Field>
          <Field label="12. No. of Lifts"><input className={inputCls} value={fields.noOfLifts} onChange={(e) => handleChange('noOfLifts', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="13. Date of Commencement"><input className={inputCls} value={fields.dateOfCommencement} onChange={(e) => handleChange('dateOfCommencement', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="14. Proposed Date of Completion"><input className={inputCls} value={fields.proposedDateOfCompletion} onChange={(e) => handleChange('proposedDateOfCompletion', e.target.value)} disabled={isReadOnly} /></Field>
          <div className="md:col-span-2">
            <Field label="17. Progress of Work (Entire Project)"><textarea className={`${inputCls} text-justify h-16`} value={fields.progressEntireProject} onChange={(e) => handleChange('progressEntireProject', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
        </div>
      </Section>

      {/* ── Section E: Flat Under Construction ── */}
      <Section id="sec-e" title="E. FLAT UNDER CONSTRUCTION (Agreement & Specifications)" number={6} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <Field label="Specification: Roof"><input className={inputCls} value={fields.specRoof} onChange={(e) => handleChange('specRoof', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Specification: Flooring"><input className={inputCls} value={fields.specFlooring} onChange={(e) => handleChange('specFlooring', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Super Built-up Area of Flat"><UnitInput className={inputCls} value={fields.superBuiltUpAreaFlat} onChange={(val) => handleChange('superBuiltUpAreaFlat', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
          <Field label="Carpet Area of Flat"><UnitInput className={inputCls} value={fields.carpetAreaFlat} onChange={(val) => handleChange('carpetAreaFlat', val)} naToggle disabled={isReadOnly} suffix="Sq.ft." /></Field>
          <Field label="Cost of Flat as per Agreement"><UnitInput className={inputCls} value={fields.costOfFlatAgreement} onChange={(val) => handleChange('costOfFlatAgreement', val)} naToggle disabled={isReadOnly} prefix="Rs." /></Field>
          <Field label="Total Cost of Flat Total"><UnitInput className={`${inputCls} font-bold`} value={fields.totalCostOfFlatTotal} onChange={(val) => handleChange('totalCostOfFlatTotal', val)} naToggle disabled={isReadOnly} prefix="Rs." /></Field>
          <Field label="Composite Rate per Sq.ft."><UnitInput className={`${inputCls} font-bold`} value={fields.compositeRatePerSqft} onChange={(val) => handleChange('compositeRatePerSqft', val)} naToggle disabled={isReadOnly} prefix="Rs." suffix="/Sq.ft." /></Field>
          <Field label="Marketability of Property"><input className={inputCls} value={fields.marketabilityOfProperty} onChange={(e) => handleChange('marketabilityOfProperty', e.target.value)} disabled={isReadOnly} /></Field>
        </div>
      </Section>

      {/* ── Section F & G: Valuation & Recommendation ── */}
      <Section id="sec-f-g" title="F & G. VALUATION & RECOMMENDATION" number={7} defaultOpen={true}>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <Field label="Stage of Works Completed"><UnitInput className={inputCls} value={fields.valStageWorksPct} onChange={(val) => handleChange('valStageWorksPct', val)} disabled={isReadOnly} suffix="%" /></Field>
          <Field label="Stage Works Value"><UnitInput className={`${inputCls} font-bold`} value={fields.valStageWorksValue} onChange={(val) => handleChange('valStageWorksValue', val)} naToggle disabled={isReadOnly} prefix="Rs." /></Field>
          <Field label="Total Stage Value as on Date"><UnitInput className={`${inputCls} font-bold text-emerald-900 bg-emerald-50/50`} value={fields.valTotalStageValueOfFlat} onChange={(val) => handleChange('valTotalStageValueOfFlat', val)} naToggle disabled={isReadOnly} prefix="Rs." /></Field>
          <div className="md:col-span-2">
            <Field label="Recommendation: Stage of Construction"><input className={inputCls} value={fields.recStageOfConstruction} onChange={(e) => handleChange('recStageOfConstruction', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
          <Field label="Progress"><UnitInput className={inputCls} value={fields.recProgressPct} onChange={(val) => handleChange('recProgressPct', val)} disabled={isReadOnly} suffix="%" /></Field>
        </div>
      </Section>

      {/* ── Section H & 9: Narratives & Certificate ── */}
      <Section id="sec-narratives" title="H. Narratives & 9. Certificate" number={8} defaultOpen={true}>
        <div className="space-y-4">
          <Field label="Background Information of Asset"><textarea className={`${inputCls} text-justify h-16`} value={fields.narrativeBackground} onChange={(e) => handleChange('narrativeBackground', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Sources of Information"><input className={inputCls} value={fields.narrativeSources} onChange={(e) => handleChange('narrativeSources', e.target.value)} disabled={isReadOnly} /></Field>
          <Field label="Procedures Adopted"><input className={inputCls} value={fields.narrativeProcedures} onChange={(e) => handleChange('narrativeProcedures', e.target.value)} disabled={isReadOnly} /></Field>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Valuation Methodology"><input className={inputCls} value={fields.narrativeMethodology} onChange={(e) => handleChange('narrativeMethodology', e.target.value)} disabled={isReadOnly} /></Field>
            <Field label="Inspection Date (Certificate)"><input className={inputCls} value={fields.certificateDate} onChange={(e) => handleChange('certificateDate', e.target.value)} disabled={isReadOnly} /></Field>
          </div>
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
  );
}
