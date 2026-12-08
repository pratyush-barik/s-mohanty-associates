'use client';

import { sanitizeFilenameCode } from '@/lib/utils';

import { useState, useMemo, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import { saveReportDraft } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import {
  SignatureStampControl,
  getEarliestFieldVisit,
  BankReportHeader,
  Field,
  UnitInput,
  SelectWithCustom,
  STANDARD_STRUCTURE_OPTIONS,
  inputCls,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotographsSection,
  ReportActionBar,
  FloatingNavigator,
  NavItem,
  formatReportDate,
  BasePhotoBucketModal,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  resolveReportService,
  resolveReportSubject,
} from '../BaseBankReportComponents';
import { formatIndianCurrency, rupeesInWords } from '@/lib/numberToWords';
import { PDFLTFinancialServicesRenderer } from '@/lib/banks/pdf-lt-financial-services-renderer';
import { parseSafeFloat } from '@/lib/bank-input-constraints';

export const LT_FINANCIAL_CONFIG: BankConfig = {
  bankId: 'L&T FINANCIAL SERVICES',
  subTemplateId: 'LAP - TOPUP',
  displayName: 'L&T Financial Services (LAP - TOPUP)',
  defaultValues: {
  },
};

export interface LTFinancialProps extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
  onResetWizard?: () => void;
}

export default function LTFinancialServices({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  onResetWizard,
}: LTFinancialProps) {
  const router = useRouter();
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';

  const navSections: NavItem[] = [
    { id: 'lt-sec-1', title: 'I. Header & Customer' },
    { id: 'lt-sec-2', title: 'II. Property & Boundaries' },
    { id: 'lt-sec-3', title: 'III. Documents Received' },
    { id: 'lt-sec-4', title: 'IV. Location' },
    { id: 'lt-sec-5', title: 'V. Property & Configuration' },
    { id: 'lt-sec-6', title: 'VI. Due Diligence' },
    { id: 'lt-sec-7', title: 'VII. Valuation Engine' },
    { id: 'lt-sec-8', title: 'VIII. Progress & Remarks' },
    { id: 'lt-sec-9', title: 'IX. Requirement Details' },
    { id: 'lt-sec-docs', title: 'Documents' },
    { id: 'lt-sec-maps', title: 'Maps' },
    { id: 'lt-sec-photos', title: 'Photographs' },
  ];

  const earliestVisit = useMemo(() => {
    return getEarliestFieldVisit(bucketImages, prefill);
  }, [bucketImages, prefill]);

  const [formData, setFormData] = useState<Record<string, any>>(() => {
    const raw = rawInitialFields || {};
    return {
      refNo: raw.refNo || projectCode || '',
      // Section I
      customerName: raw.customerName || (prefill as any)?.applicantName || (prefill as any)?.contactName || '',
      lanNo: raw.lanNo || (prefill as any)?.loanAccountNo || (prefill as any)?.projectCode || '',
      productType: raw.productType || '',
      initiatedBy: raw.initiatedBy || '',

      // Section II
      propertyShortAddress: raw.propertyShortAddress || (prefill as any)?.property?.propertyAddress || '',
      legalAddress: raw.legalAddress || (prefill as any)?.property?.propertyAddress || '',
      city: raw.city || (prefill as any)?.property?.city || 'Bhubaneswar',
      state: raw.state || (prefill as any)?.property?.state || 'Odisha',
      pincode: raw.pincode || (prefill as any)?.property?.pincode || '',
      landmark: raw.landmark || (prefill as any)?.property?.landmark || '',
      projectName: raw.projectName || '',

      boundaryNorthDoc: raw.boundaryNorthDoc || (prefill as any)?.property?.boundaries?.north?.asPerDeed || (prefill as any)?.property?.northBoundary || '',
      boundaryNorthSite: raw.boundaryNorthSite || (prefill as any)?.property?.boundaries?.north?.asPerSite || (prefill as any)?.property?.northBoundary || '',
      boundarySouthDoc: raw.boundarySouthDoc || (prefill as any)?.property?.boundaries?.south?.asPerDeed || (prefill as any)?.property?.southBoundary || '',
      boundarySouthSite: raw.boundarySouthSite || (prefill as any)?.property?.boundaries?.south?.asPerSite || (prefill as any)?.property?.southBoundary || '',
      boundaryEastDoc: raw.boundaryEastDoc || (prefill as any)?.property?.boundaries?.east?.asPerDeed || (prefill as any)?.property?.eastBoundary || '',
      boundaryEastSite: raw.boundaryEastSite || (prefill as any)?.property?.boundaries?.east?.asPerSite || (prefill as any)?.property?.eastBoundary || '',
      boundaryWestDoc: raw.boundaryWestDoc || (prefill as any)?.property?.boundaries?.west?.asPerDeed || (prefill as any)?.property?.westBoundary || '',
      boundaryWestSite: raw.boundaryWestSite || (prefill as any)?.property?.boundaries?.west?.asPerSite || (prefill as any)?.property?.westBoundary || '',
      boundariesMatching: raw.boundariesMatching || '',

      // Section III
      docDeedAuth: raw.docDeedAuth || '',
      docDeedDate: raw.docDeedDate || '',
      docDeedRef: raw.docDeedRef || '',
      docPlanAuth: raw.docPlanAuth || '',
      docPlanDate: raw.docPlanDate || '',
      docPlanRef: raw.docPlanRef || '',
      docOccAuth: raw.docOccAuth || '',
      docOccDate: raw.docOccDate || '',
      docOccRef: raw.docOccRef || '',
      ownershipAsPerDoc: raw.ownershipAsPerDoc || (prefill as any)?.ownerName || (prefill as any)?.applicantName || '',

      // Section IV
      natureOfLocality: raw.natureOfLocality || '',
      vicinity: raw.vicinity || '',
      classOfLocality: raw.classOfLocality || '',
      qualityInfrastructure: raw.qualityInfrastructure || '',
      publicTransport: raw.publicTransport || '',
      proximityCivicAmenities: raw.proximityCivicAmenities || '',

      // Section V
      approvedUse: raw.approvedUse || '',
      propertyType: raw.propertyType || '',
      structureType: raw.structureType || '',
      noOfFloors: raw.noOfFloors || '',
      propertyHolding: raw.propertyHolding || '',
      residualAge: raw.residualAge || '',
      propertyAge: raw.propertyAge || '',
      floorNo: raw.floorNo || '',
      buildingStructure: raw.buildingStructure || '',
      noOfLifts: raw.noOfLifts || '',
      noOfWings: raw.noOfWings || '',
      externalAppearance: raw.externalAppearance || '',
      maintenance: raw.maintenance || '',

      cfgGfBed: raw.cfgGfBed || '',
      cfgGfKit: raw.cfgGfKit || '',
      cfgGfHall: raw.cfgGfHall || '',
      cfgGfBath: raw.cfgGfBath || '',
      cfgGfRem: raw.cfgGfRem || '',

      cfgFfBed: raw.cfgFfBed || '',
      cfgFfKit: raw.cfgFfKit || '',
      cfgFfHall: raw.cfgFfHall || '',
      cfgFfBath: raw.cfgFfBath || '',
      cfgFfRem: raw.cfgFfRem || '',

      cfgSfBed: raw.cfgSfBed || '',
      cfgSfKit: raw.cfgSfKit || '',
      cfgSfHall: raw.cfgSfHall || '',
      cfgSfBath: raw.cfgSfBath || '',
      cfgSfRem: raw.cfgSfRem || '',

      // Section VI
      fprName: raw.fprName || '',
      fprRelation: raw.fprRelation || '',
      fprContact: raw.fprContact || '',
      fprKyc: raw.fprKyc || '',
      societyBoardVerified: raw.societyBoardVerified || '',
      ownerNameMatching: raw.ownerNameMatching || '',
      discrepancies: raw.discrepancies || '',
      occupancyStatus: raw.occupancyStatus || '',
      occupiedBy: raw.occupiedBy || '',
      residingSince: raw.residingSince || '',

      // Section VII
      plotAreaSqft: raw.plotAreaSqft || ((prefill as any)?.property?.plotArea ? String((prefill as any).property.plotArea) : '0'),
      plotRateSft: raw.plotRateSft || ((prefill as any)?.property?.marketRate ? String((prefill as any).property.marketRate) : '0'),
      carpetAreaSqft: raw.carpetAreaSqft || '0',
      measuredBuaDesc: raw.measuredBuaDesc || '',
      measuredBuaSqft: raw.measuredBuaSqft || '0',
      planBuaDesc: raw.planBuaDesc || '',
      planBuaSqft: raw.planBuaSqft || '0',
      bldgRateSft: raw.bldgRateSft || '0',
      amenitiesValue: raw.amenitiesValue || '0',
      distressRatioPct: raw.distressRatioPct || '80',

      // Section VIII & IX
      stageProperty: raw.stageProperty || '',
      progressProperty: raw.progressProperty || '',
      recoProperty: raw.recoProperty || '',
      deviations: raw.deviations || '',
      remarks: raw.remarks || '',

      // Section X & XI
      latitude: raw.latitude || ((prefill as any)?.property?.latitude ? String((prefill as any).property.latitude) : ''),
      longitude: raw.longitude || ((prefill as any)?.property?.longitude ? String((prefill as any).property.longitude) : ''),
      dateOfVisit: raw.dateOfVisit || earliestVisit?.date || '',
      visitedBy: raw.visitedBy || 'Er. Satyajit Mohanty',
      dateOfReport: raw.dateOfReport || formatReportDate(new Date().toISOString()),
      approvedBy: raw.approvedBy || '',

      // Requirements
      reqSetbacks: raw.reqSetbacks || '',
      reqSetbackDeviation: raw.reqSetbackDeviation || '',
      reqFloorBua: raw.reqFloorBua || '',
      reqExtraCoverage: raw.reqExtraCoverage || '',
      reqAddressCheck: raw.reqAddressCheck || '',
      reqBoundariesMismatch: raw.reqBoundariesMismatch || '',

      // Attachments
      documentImages: raw.documentImages || [],
      documentImageNames: raw.documentImageNames || [],
      locationMapImages: raw.locationMapImages || [],
      mouzaMapImages: raw.mouzaMapImages || [],
      sketchMapImages: raw.sketchMapImages || [],
      cadastralMapImages: raw.cadastralMapImages || [],
      bdaMapImages: raw.bdaMapImages || [],
      propertyImages: raw.propertyImages || [],
      propertyImageNames: raw.propertyImageNames || [],
    };
  });

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [showBucketModal, setShowBucketModal] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const softCardCls = 'bg-slate-900/50 border border-slate-800 rounded-xl p-5 shadow-sm space-y-4';

  const handleChange = useCallback((field: string, val: any) => {
    setFormData((prev) => ({ ...prev, [field]: val }));
  }, []);

  const valuationMath = useMemo(() => {
    const pArea = parseSafeFloat(formData.plotAreaSqft) || 0;
    const pRate = parseSafeFloat(formData.plotRateSft) || 0;
    const plotVal = Math.round(pArea * pRate);

    const bArea = parseSafeFloat(formData.planBuaSqft) || 0;
    const bRate = parseSafeFloat(formData.bldgRateSft) || 0;
    const bldgVal = Math.round(bArea * bRate);

    const amenVal = parseSafeFloat(formData.amenitiesValue) || 0;
    const grandTotal = plotVal + bldgVal + amenVal;

    const distressRatio = (parseSafeFloat(formData.distressRatioPct) || 80) / 100;
    const distressVal = Math.round(grandTotal * distressRatio);

    return {
      pArea,
      pRate,
      plotVal,
      bArea,
      bRate,
      bldgVal,
      amenVal,
      grandTotal,
      distressVal,
      wordsGrand: rupeesInWords(grandTotal),
      wordsDistress: rupeesInWords(distressVal),
    };
  }, [formData.plotAreaSqft, formData.plotRateSft, formData.planBuaSqft, formData.bldgRateSft, formData.amenitiesValue, formData.distressRatioPct]);

  const { docUploading, getDocumentSectionProps } = useDocumentUploadHandlers({
    projectId,
    fields: formData,
    setFields: setFormData,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { uploading: mapUploading, getMapSectionProps } = useMapUploadHandlers({
    projectId,
    fields: formData,
    setFields: setFormData,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { photoUploading, getPhotoSectionProps } = usePhotoUploadHandlers({
    projectId,
    fields: formData,
    setFields: setFormData,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const uploading = docUploading || !!mapUploading || photoUploading;
  const handleSaveDraft = async () => {
    try {
      setSaving(true);
      setAutoSaveStatus('saving');
      await saveReportDraft(projectId, {
        ...formData,
        calculatedValuation: valuationMath,
        updated_at: new Date().toISOString(),
      });
      setAutoSaveStatus('saved');
      setMessage({ text: 'Draft saved successfully!', type: 'success' });
      setTimeout(() => setMessage(null), 3000);
    } catch (err: any) {
      setAutoSaveStatus('error');
      setMessage({ text: 'Error saving draft: ' + err.message, type: 'error' });
    } finally {
      setSaving(false);
    }
  };

  const handleSubmit = async () => {
    if (!confirm('Are you sure you want to submit this L&T Finance report?')) return;
    try {
      setSubmitting(true);
      await saveReportDraft(projectId, {
        ...formData,
        calculatedValuation: valuationMath,
        updated_at: new Date().toISOString(),
      });
      setMessage({ text: 'Report submitted for verification!', type: 'success' });
      router.refresh();
    } catch (err: any) {
      setMessage({ text: 'Error submitting report: ' + err.message, type: 'error' });
    } finally {
      setSubmitting(false);
    }
  };

  const handlePreviewPDF = async () => {
    try {
      setPreviewing(true);
      const renderer = new PDFLTFinancialServicesRenderer({
        ...formData,
        projectCode,
        calculatedValuation: valuationMath,
      });
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err: any) {
      setMessage({ text: 'Error generating preview: ' + err.message, type: 'error' });
    } finally {
      setPreviewing(false);
    }
  };

  const handleDownloadPDF = async () => {
    try {
      setPreviewing(true);
      const renderer = new PDFLTFinancialServicesRenderer({
        ...formData,
        projectCode,
        calculatedValuation: valuationMath,
      });
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`LT_Finance_${projectCode || 'Report'}`)}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      setMessage({ text: 'Error generating PDF: ' + err.message, type: 'error' });
    } finally {
      setPreviewing(false);
    }
  };

  return (
    <div className="relative bg-slate-950 text-slate-100 pb-28 rounded-2xl p-3 sm:p-4 space-y-6">
      {/* Universal Standardized Bank Report Header */}
      <BankReportHeader
        bankName="L&T FINANCIAL SERVICES"
        subclass="LAP - TOPUP"
        serviceType={resolveReportService(prefill, formData)}
        subjectType={resolveReportSubject(prefill, formData)}
        prefill={prefill}
        clientType="organisation"
        category="Bank & FIS"
        onResetWizard={onResetWizard}
        title="Valuation Report Builder"
        description="Standard 11-Section L&T Format with Configuration Matrix & Requirement Checklist."
        earliestVisit={earliestVisit}
        projectCode={projectCode}
        status={status}
        message={message}
        onDismissMessage={() => setMessage(null)}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        <div className="flex-1 min-w-0 space-y-6 w-full">

        {/* Section I */}
        <div id="lt-sec-1" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">I. Header & Customer Information</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Field label="Customer Name">
              <input type="text" className={inputCls} value={formData.customerName} onChange={(e) => handleChange('customerName', e.target.value)} />
            </Field>
            <Field label="LAN No.">
              <input type="text" className={inputCls} value={formData.lanNo} onChange={(e) => handleChange('lanNo', e.target.value)} />
            </Field>
            <Field label="Product">
              <input type="text" className={inputCls} value={formData.productType} onChange={(e) => handleChange('productType', e.target.value)} />
            </Field>
            <Field label="Initiated by">
              <input type="text" className={inputCls} value={formData.initiatedBy} onChange={(e) => handleChange('initiatedBy', e.target.value)} />
            </Field>
          </div>
        </div>

        {/* Section II */}
        <div id="lt-sec-2" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">II. Property & Legal Address</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="md:col-span-2">
              <Field label="Property Banner Address">
                <input type="text" className={inputCls} value={formData.propertyShortAddress} onChange={(e) => handleChange('propertyShortAddress', e.target.value)} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Legal Address (Complete)">
                <textarea rows={2} className={`${inputCls} text-justify`} value={formData.legalAddress} onChange={(e) => handleChange('legalAddress', e.target.value)} />
              </Field>
            </div>
            <Field label="City">
              <input type="text" className={inputCls} value={formData.city} onChange={(e) => handleChange('city', e.target.value)} />
            </Field>
            <Field label="State">
              <input type="text" className={inputCls} value={formData.state} onChange={(e) => handleChange('state', e.target.value)} />
            </Field>
            <Field label="Pincode">
              <input type="text" className={inputCls} value={formData.pincode} onChange={(e) => handleChange('pincode', e.target.value)} />
            </Field>
            <Field label="Landmark">
              <input type="text" className={inputCls} value={formData.landmark} onChange={(e) => handleChange('landmark', e.target.value)} />
            </Field>

            {/* Boundary Schedule */}
            <div className="md:col-span-2 pt-2">
              <h3 className="text-xs font-semibold uppercase text-slate-400 mb-2">Boundary Schedule</h3>
              <div className="overflow-x-auto rounded-lg border border-slate-800">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-800 text-slate-200 uppercase font-semibold">
                    <tr>
                      <th className="p-2.5">Boundary</th>
                      <th className="p-2.5">As per Document</th>
                      <th className="p-2.5">As per Site</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-800 bg-slate-900/40">
                    <tr>
                      <td className="p-2.5 font-medium">North</td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundaryNorthDoc} onChange={(e) => handleChange('boundaryNorthDoc', e.target.value)} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundaryNorthSite} onChange={(e) => handleChange('boundaryNorthSite', e.target.value)} /></td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-medium">South</td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundarySouthDoc} onChange={(e) => handleChange('boundarySouthDoc', e.target.value)} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundarySouthSite} onChange={(e) => handleChange('boundarySouthSite', e.target.value)} /></td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-medium">East</td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundaryEastDoc} onChange={(e) => handleChange('boundaryEastDoc', e.target.value)} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundaryEastSite} onChange={(e) => handleChange('boundaryEastSite', e.target.value)} /></td>
                    </tr>
                    <tr>
                      <td className="p-2.5 font-medium">West</td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundaryWestDoc} onChange={(e) => handleChange('boundaryWestDoc', e.target.value)} /></td>
                      <td className="p-2"><input type="text" className={inputCls} value={formData.boundaryWestSite} onChange={(e) => handleChange('boundaryWestSite', e.target.value)} /></td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div className="md:col-span-2">
              <Field label="Plot Boundaries Matching (Y/N)">
                <input type="text" className={inputCls} value={formData.boundariesMatching} onChange={(e) => handleChange('boundariesMatching', e.target.value)} />
              </Field>
            </div>
          </div>
        </div>

        {/* Section III */}
        <div id="lt-sec-3" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">III. Documents Received</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Sale Deed Auth / Date">
              <div className="flex gap-2">
                <input type="text" className={inputCls} placeholder="Registering officer" value={formData.docDeedAuth} onChange={(e) => handleChange('docDeedAuth', e.target.value)} />
                <input type="text" className={inputCls} placeholder="21-Jan-02" value={formData.docDeedDate} onChange={(e) => handleChange('docDeedDate', e.target.value)} />
              </div>
            </Field>
            <Field label="Approved Plan Auth / Date / Ref">
              <div className="flex gap-2">
                <input type="text" className={inputCls} placeholder="BDA" value={formData.docPlanAuth} onChange={(e) => handleChange('docPlanAuth', e.target.value)} />
                <input type="text" className={inputCls} placeholder="Ref: 2282" value={formData.docPlanRef} onChange={(e) => handleChange('docPlanRef', e.target.value)} />
              </div>
            </Field>
            <Field label="Ownership as per document">
              <input type="text" className={inputCls} value={formData.ownershipAsPerDoc} onChange={(e) => handleChange('ownershipAsPerDoc', e.target.value)} />
            </Field>
          </div>
        </div>

        {/* Section IV */}
        <div id="lt-sec-4" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">IV. Location Details</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Nature of Locality">
              <input type="text" className={inputCls} value={formData.natureOfLocality} onChange={(e) => handleChange('natureOfLocality', e.target.value)} />
            </Field>
            <Field label="Class of Locality">
              <input type="text" className={inputCls} value={formData.classOfLocality} onChange={(e) => handleChange('classOfLocality', e.target.value)} />
            </Field>
          </div>
        </div>

        {/* Section V */}
        <div id="lt-sec-5" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">V. Property Specifications & Configuration</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Field label="Property Type">
              <input type="text" className={inputCls} value={formData.propertyType} onChange={(e) => handleChange('propertyType', e.target.value)} />
            </Field>
            <Field label="Structure Type">
              <SelectWithCustom
                multiple
                className={inputCls}
                value={formData.structureType}
                onChange={(val) => handleChange('structureType', val)}
                options={STANDARD_STRUCTURE_OPTIONS}
                includeNA
              />
            </Field>
            <Field label="No. of Floors">
              <input type="text" className={inputCls} value={formData.noOfFloors} onChange={(e) => handleChange('noOfFloors', e.target.value)} />
            </Field>
            <Field label="Property Holding">
              <input type="text" className={inputCls} value={formData.propertyHolding} onChange={(e) => handleChange('propertyHolding', e.target.value)} />
            </Field>
            <Field label="Property Age / Residual">
              <div className="flex gap-2">
                <UnitInput className={inputCls} value={formData.propertyAge} onChange={(val) => handleChange('propertyAge', val)} suffix="Years" naToggle />
                <UnitInput className={inputCls} value={formData.residualAge} onChange={(val) => handleChange('residualAge', val)} suffix="Years" naToggle />
              </div>
            </Field>
            <Field label="Maintenance">
              <input type="text" className={inputCls} value={formData.maintenance} onChange={(e) => handleChange('maintenance', e.target.value)} />
            </Field>
          </div>

          <h3 className="text-xs font-semibold uppercase text-slate-400 pt-2">Configuration Schedule</h3>
          <div className="overflow-x-auto rounded-lg border border-slate-800">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-800 text-slate-200 uppercase font-semibold">
                <tr>
                  <th className="p-2.5">Floor</th>
                  <th className="p-2.5">Bedroom</th>
                  <th className="p-2.5">Kitchen</th>
                  <th className="p-2.5">Hall</th>
                  <th className="p-2.5">Bathroom</th>
                  <th className="p-2.5">Usage Remarks</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800 bg-slate-900/40">
                <tr>
                  <td className="p-2.5 font-medium">GF</td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgGfBed} onChange={(e) => handleChange('cfgGfBed', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgGfKit} onChange={(e) => handleChange('cfgGfKit', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgGfHall} onChange={(e) => handleChange('cfgGfHall', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgGfBath} onChange={(e) => handleChange('cfgGfBath', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgGfRem} onChange={(e) => handleChange('cfgGfRem', e.target.value)} /></td>
                </tr>
                <tr>
                  <td className="p-2.5 font-medium">FF</td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgFfBed} onChange={(e) => handleChange('cfgFfBed', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgFfKit} onChange={(e) => handleChange('cfgFfKit', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgFfHall} onChange={(e) => handleChange('cfgFfHall', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgFfBath} onChange={(e) => handleChange('cfgFfBath', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgFfRem} onChange={(e) => handleChange('cfgFfRem', e.target.value)} /></td>
                </tr>
                <tr>
                  <td className="p-2.5 font-medium">SF</td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgSfBed} onChange={(e) => handleChange('cfgSfBed', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgSfKit} onChange={(e) => handleChange('cfgSfKit', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgSfHall} onChange={(e) => handleChange('cfgSfHall', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgSfBath} onChange={(e) => handleChange('cfgSfBath', e.target.value)} /></td>
                  <td className="p-2"><input type="text" className={inputCls} value={formData.cfgSfRem} onChange={(e) => handleChange('cfgSfRem', e.target.value)} /></td>
                </tr>
              </tbody>
            </table>
          </div>
        </div>

        {/* Section VI */}
        <div id="lt-sec-6" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">VI. Additional Due Diligence & Occupancy</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Field label="Name of FPR met at site">
              <input type="text" className={inputCls} value={formData.fprName} onChange={(e) => handleChange('fprName', e.target.value)} />
            </Field>
            <Field label="Relationship with Applicant">
              <input type="text" className={inputCls} value={formData.fprRelation} onChange={(e) => handleChange('fprRelation', e.target.value)} />
            </Field>
            <Field label="Contact Number">
              <input type="text" className={inputCls} value={formData.fprContact} onChange={(e) => handleChange('fprContact', e.target.value)} />
            </Field>
            <Field label="KYC Reference">
              <input type="text" className={inputCls} value={formData.fprKyc} onChange={(e) => handleChange('fprKyc', e.target.value)} />
            </Field>
            <Field label="Occupancy Status">
              <input type="text" className={inputCls} value={formData.occupancyStatus} onChange={(e) => handleChange('occupancyStatus', e.target.value)} />
            </Field>
            <Field label="Occupied by">
              <input type="text" className={inputCls} value={formData.occupiedBy} onChange={(e) => handleChange('occupiedBy', e.target.value)} />
            </Field>
            <Field label="Residing Since (Years)">
              <UnitInput className={inputCls} value={formData.residingSince} onChange={(val) => handleChange('residingSince', val)} suffix="Years" naToggle />
            </Field>
            <Field label="Discrepancies if any">
              <input type="text" className={inputCls} value={formData.discrepancies} onChange={(e) => handleChange('discrepancies', e.target.value)} />
            </Field>
          </div>
        </div>

        {/* Section VII: Valuation */}
        <div id="lt-sec-7" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2 flex justify-between items-center">
            <h2 className="text-base font-semibold text-slate-200">VII. Valuation Engine</h2>
            <span className="text-xs bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded-full border border-emerald-500/20 font-mono">
              Auto-Calculated
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Field label="Plot Area (Sq.ft.)">
              <UnitInput className={inputCls} value={formData.plotAreaSqft} onChange={(val) => handleChange('plotAreaSqft', val)} suffix="Sq.ft." naToggle />
            </Field>
            <Field label="Plot Rate (Rs./Sq.ft.)">
              <UnitInput className={inputCls} value={formData.plotRateSft} onChange={(val) => handleChange('plotRateSft', val)} prefix="Rs." suffix="/Sq.ft." naToggle />
            </Field>
            <Field label="Plan BUA (Sq.ft.)">
              <UnitInput className={inputCls} value={formData.planBuaSqft} onChange={(val) => handleChange('planBuaSqft', val)} suffix="Sq.ft." naToggle />
            </Field>
            <Field label="Building Rate (Rs./Sq.ft.)">
              <UnitInput className={inputCls} value={formData.bldgRateSft} onChange={(val) => handleChange('bldgRateSft', val)} prefix="Rs." suffix="/Sq.ft." naToggle />
            </Field>
            <Field label="Amenities Value (₹)">
              <UnitInput className={inputCls} value={formData.amenitiesValue} onChange={(val) => handleChange('amenitiesValue', val)} prefix="Rs." naToggle />
            </Field>
            <Field label="Distress Value Ratio (%)">
              <UnitInput className={inputCls} value={formData.distressRatioPct} onChange={(val) => handleChange('distressRatioPct', val)} suffix="%" allowDecimal={false} />
            </Field>
            <div className="md:col-span-2">
              <Field label="Measured BUA Description">
                <input type="text" className={inputCls} value={formData.measuredBuaDesc} onChange={(e) => handleChange('measuredBuaDesc', e.target.value)} />
              </Field>
            </div>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
            <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
              <span className="text-xs text-slate-400">Grand Total Market Value:</span>
              <p className="text-xl font-bold text-emerald-400 mt-1">₹{formatIndianCurrency(valuationMath.grandTotal)}/-</p>
              <p className="text-[11px] text-slate-400 mt-0.5">{valuationMath.wordsGrand}</p>
            </div>
            <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
              <span className="text-xs text-slate-400">Distress Value ({formData.distressRatioPct}%):</span>
              <p className="text-xl font-bold text-amber-400 mt-1">₹{formatIndianCurrency(valuationMath.distressVal)}/-</p>
              <p className="text-[11px] text-slate-400 mt-0.5">{valuationMath.wordsDistress}</p>
            </div>
          </div>
        </div>

        {/* Section VIII & IX */}
        <div id="lt-sec-8" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">VIII. Progress Assessment & Remarks</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Property Stage / Progress / Reco">
              <div className="flex gap-2">
                <input type="text" className={inputCls} placeholder="100%" value={formData.stageProperty} onChange={(e) => handleChange('stageProperty', e.target.value)} />
                <input type="text" className={inputCls} placeholder="100%" value={formData.progressProperty} onChange={(e) => handleChange('progressProperty', e.target.value)} />
                <input type="text" className={inputCls} placeholder="100%" value={formData.recoProperty} onChange={(e) => handleChange('recoProperty', e.target.value)} />
              </div>
            </Field>
            <Field label="Deviations if any">
              <input type="text" className={inputCls} value={formData.deviations} onChange={(e) => handleChange('deviations', e.target.value)} />
            </Field>
            <Field label="Coordinates (Lat / Long)">
              <div className="flex gap-2">
                <input type="text" className={inputCls} placeholder="Lat" value={formData.latitude} onChange={(e) => handleChange('latitude', e.target.value)} />
                <input type="text" className={inputCls} placeholder="Long" value={formData.longitude} onChange={(e) => handleChange('longitude', e.target.value)} />
              </div>
            </Field>
            <div className="md:col-span-3">
              <Field label="Valuer Detailed Remarks">
                <textarea rows={3} className={`${inputCls} text-justify`} value={formData.remarks} onChange={(e) => handleChange('remarks', e.target.value)} />
              </Field>
            </div>
          </div>
        </div>

        {/* Requirement Details */}
        <div id="lt-sec-9" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">Requirement Details in Report Format</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="1. Setback as per measured / Bye Laws / Plan">
              <input type="text" className={inputCls} value={formData.reqSetbacks} onChange={(e) => handleChange('reqSetbacks', e.target.value)} />
            </Field>
            <Field label="2. Setback Deviation">
              <input type="text" className={inputCls} value={formData.reqSetbackDeviation} onChange={(e) => handleChange('reqSetbackDeviation', e.target.value)} />
            </Field>
            <Field label="3. Floor BUA as per Measured / Plan">
              <input type="text" className={inputCls} value={formData.reqFloorBua} onChange={(e) => handleChange('reqFloorBua', e.target.value)} />
            </Field>
            <Field label="4. Extra Coverage Area on each Floor">
              <input type="text" className={inputCls} value={formData.reqExtraCoverage} onChange={(e) => handleChange('reqExtraCoverage', e.target.value)} />
            </Field>
            <Field label="5. Property Address as per Site / Docs">
              <input type="text" className={inputCls} value={formData.reqAddressCheck} onChange={(e) => handleChange('reqAddressCheck', e.target.value)} />
            </Field>
            <Field label="6. Property Boundaries Mismatch">
              <input type="text" className={inputCls} value={formData.reqBoundariesMismatch} onChange={(e) => handleChange('reqBoundariesMismatch', e.target.value)} />
            </Field>
          </div>
        
          <div className="pt-3">
            <SignatureStampControl
              fields={formData}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
            />
          </div>
        </div>

        {/* Attachments */}
        <div id="lt-sec-docs">
          <BaseDocumentsSection
            title="Documents" sectionNumber={10}
            sectionId="lt-sec-docs"
            isReadOnly={isReadOnly}
            {...getDocumentSectionProps(formData)}
          />
        </div>

        <div id="lt-sec-maps">
          <BaseMapsSection
            title="Maps" sectionNumber={11}
            sectionId="lt-sec-maps"
            latitude={formData.latitude}
            longitude={formData.longitude}
            fields={formData}
            hasExternalCoordinatesField={true}
            isReadOnly={isReadOnly}
            {...getMapSectionProps(formData)}
          />
        </div>

        <div id="lt-sec-photos">
          <BasePhotographsSection
            title="Photographs" sectionNumber={12}
            sectionId="lt-sec-photos"
            isReadOnly={isReadOnly}
            bucketCount={bucketImages?.length || 0}
            onOpenBucketPicker={() => setShowBucketModal(true)}
            {...getPhotoSectionProps(formData)}
          />
        </div>
        <ReportActionBar
          isReadOnly={isReadOnly}
          userRole={userRole}
          autoSaveStatus={autoSaveStatus}
          message={message}
          loading={saving || submitting || previewing || !!uploading}
          onSaveDraft={handleSaveDraft}
          onSubmit={handleSubmit}
          onPreviewPDF={handlePreviewPDF}
          onDownloadPDF={handleDownloadPDF}
        />
      </div>

      {/* ── Right Sections Nav Panel ── */}
      <FloatingNavigator sections={navSections} />
    </div>


      {showBucketModal && (
        <BasePhotoBucketModal
          isOpen={showBucketModal}
          bucketImages={bucketImages}
          mode="propertyImages"
          onClose={() => setShowBucketModal(false)}
          onConfirm={(selectedUrls: string[]) => {
            setFormData((prev) => ({
              ...prev,
              propertyImages: [...(prev.propertyImages || []), ...selectedUrls],
              propertyImageNames: [
                ...(prev.propertyImageNames || []),
                ...selectedUrls.map((_, i) => `Photograph ${(prev.propertyImages?.length || 0) + i + 1}`),
              ],
            }));
            setShowBucketModal(false);
          }}
        />
      )}
    </div>
  );
}
