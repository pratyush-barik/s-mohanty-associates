'use client';

import { parseSafeFloat } from '@/lib/bank-input-constraints';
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
  inputCls,
  selectCls,
  BaseDocumentsSection,
  BaseMapsSection,
  BasePhotographsSection,
  ReportActionBar,
  FloatingNavigator,
  NavItem,
  formatReportDate,
  BasePhotoBucketModal,
  UnitInput,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  resolveReportService,
  resolveReportSubject,
} from '../BaseBankReportComponents';
import { formatIndianCurrency, rupeesInWords } from '@/lib/numberToWords';
import { PDFLICPVR5Renderer } from '@/lib/banks/pdf-lic-pvr5-renderer';

export const LIC_PVR5_CONFIG: BankConfig = {
  bankId: 'LIC HOUSING FINANCE LTD',
  subTemplateId: 'PVR-5 (SUBSEQUENT VALUATION REPORT)',
  displayName: 'LIC Housing Finance Ltd — PVR-5 (Subsequent Valuation Report)',
  defaultValues: {
  },
};

export interface LICPVR5Props extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
  onResetWizard?: () => void;
}

export default function LICPVR5({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  onResetWizard,
}: LICPVR5Props) {
  const router = useRouter();
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';

  const navSections: NavItem[] = [
    { id: 'pvr5-header', title: '1. Header & Case' },
    { id: 'pvr5-general', title: '2. General Details' },
    { id: 'pvr5-inspection', title: '3. Inspection Details' },
    { id: 'pvr5-value', title: '4. Total Value' },
    { id: 'pvr5-docs', title: 'Documents' },
    { id: 'pvr5-maps', title: 'Maps' },
    { id: 'pvr5-photos', title: 'Photographs' },
  ];

  const earliestVisit = useMemo(() => {
    return getEarliestFieldVisit(bucketImages, prefill);
  }, [bucketImages, prefill]);

  const [formData, setFormData] = useState<Record<string, any>>(() => {
    const raw = rawInitialFields || {};
    return {
      refNo: raw.refNo || projectCode || '',
      fileNo: raw.fileNo || (prefill as any)?.loanAccountNo || (prefill as any)?.projectCode || '',
      nameOfValuer: raw.nameOfValuer || 'Er. Satyajit Mohanty',
      codeNo: raw.codeNo || 'BH-AOV0078',
      dateOfValuation: raw.dateOfValuation || formatReportDate(new Date().toISOString()),
      areaOffice: raw.areaOffice || 'Bhubaneswar',

      // A. General
      previousReportDateRef: raw.previousReportDateRef || '',
      applicantName: raw.applicantName || (prefill as any)?.applicantName || (prefill as any)?.contactName || '',
      dateOfInspection: raw.dateOfInspection || earliestVisit?.date || '',
      propertyLocation: raw.propertyLocation || (prefill as any)?.property?.propertyAddress || '',
      plotSurveyNo: raw.plotSurveyNo || (prefill as any)?.property?.plotNo || '',
      villageTalukWard: raw.villageTalukWard || (prefill as any)?.property?.mouza || '',
      districtMunicipality: raw.districtMunicipality || (prefill as any)?.property?.district || '',

      // B. Inspection
      plinthApproved: raw.plinthApproved || '',
      plinthActual: raw.plinthActual || '',
      fsiApproved: raw.fsiApproved || '',
      fsiActual: raw.fsiActual || '',
      unitsApproved: raw.unitsApproved || '1',
      unitsActual: raw.unitsActual || '1',

      constructionAsPerPlan: raw.constructionAsPerPlan || 'Yes',
      deviationApprovedActual: raw.deviationApprovedActual || 'NA',
      deviationMinorMajor: raw.deviationMinorMajor || 'NA',
      deviationRevisedApproval: raw.deviationRevisedApproval || 'No',
      safetySpecsComplied: raw.safetySpecsComplied || '',
      highTensionLines: raw.highTensionLines || '',

      // C. Total Value
      landMarketValue: raw.landMarketValue || ((prefill as any)?.property?.plotArea && (prefill as any)?.property?.marketRate ? String(Math.round((prefill as any).property.plotArea * (prefill as any).property.marketRate)) : '0'),
      landAsPerApp: raw.landAsPerApp || 'NA',
      landGuidelineVal: raw.landGuidelineVal || 'NA',
      stageOfConstructionPct: raw.stageOfConstructionPct || '100',
      stageConstMarketValue: raw.stageConstMarketValue || '0',
      stageGuidelineVal: raw.stageGuidelineVal || 'NA',
      bldg100CompletionValue: raw.bldg100CompletionValue || '0',

      // Certificate
      inspectionDate: raw.inspectionDate || earliestVisit?.date || '',
      valuationStation: raw.valuationStation || 'Bhubaneswar',

      // Attachments
      propertyImages: raw.propertyImages || [],
      propertyImageNames: raw.propertyImageNames || [],
      locationMapImages: raw.locationMapImages || [],
      mouzaMapImages: raw.mouzaMapImages || [],
      sketchMapImages: raw.sketchMapImages || [],
      cadastralMapImages: raw.cadastralMapImages || [],
      bdaMapImages: raw.bdaMapImages || [],
      documentImages: raw.documentImages || [],
      documentImageNames: raw.documentImageNames || [],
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
    const lVal = parseSafeFloat(formData.landMarketValue) || 0;
    const stageVal = parseSafeFloat(formData.stageConstMarketValue) || 0;
    const totalPresent = lVal + stageVal;
    const bldg100 = parseSafeFloat(formData.bldg100CompletionValue) || 0;

    return {
      lVal,
      stageVal,
      totalPresent,
      bldg100,
      wordsPresent: rupeesInWords(totalPresent),
      words100: rupeesInWords(bldg100),
    };
  }, [formData.landMarketValue, formData.stageConstMarketValue, formData.bldg100CompletionValue]);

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
    if (!confirm('Are you sure you want to submit this PVR-5 subsequent valuation report?')) return;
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
      const renderer = new PDFLICPVR5Renderer({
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
      const renderer = new PDFLICPVR5Renderer({
        ...formData,
        projectCode,
        calculatedValuation: valuationMath,
      });
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`LIC_PVR5_${projectCode || 'Report'}`)}.pdf`;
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
    <div className="relative bg-slate-950 text-slate-100 pb-28 rounded-2xl p-3 sm:p-4">
      {/* Universal Standardized Bank Report Header */}
      <div className="w-full">
        <BankReportHeader
          bankName="LIC HOUSING FINANCE LTD"
          subclass="PVR-5 (Subsequent Valuation Report)"
          serviceType={resolveReportService(prefill, formData)}
          subjectType={resolveReportSubject(prefill, formData)}
          prefill={prefill}
          clientType="organisation"
          category="Bank & FIS"
          onResetWizard={onResetWizard}
          title="Valuation Report Builder"
          description="Subsequent Progress & Stage Disbursement Inspection Valuation Report."
          earliestVisit={earliestVisit}
          projectCode={projectCode}
          status={status}
          message={message}
          onDismissMessage={() => setMessage(null)}
        />
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        <div className="flex-1 min-w-0 space-y-6 w-full">

        {/* 1. Header & Case */}
        <div id="pvr5-header" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">1. Header & Case Reference</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="File No">
              <input type="text" className={inputCls} value={formData.fileNo} onChange={(e) => handleChange('fileNo', e.target.value)} />
            </Field>
            <Field label="Previous Report Date & Ref">
              <input type="text" className={inputCls} value={formData.previousReportDateRef} onChange={(e) => handleChange('previousReportDateRef', e.target.value)} />
            </Field>
            <Field label="Date of Valuation">
              <input type="text" className={inputCls} value={formData.dateOfValuation} onChange={(e) => handleChange('dateOfValuation', e.target.value)} />
            </Field>
            <Field label="Valuer Name">
              <input type="text" className={inputCls} value={formData.nameOfValuer} onChange={(e) => handleChange('nameOfValuer', e.target.value)} />
            </Field>
            <Field label="Code No">
              <input type="text" className={inputCls} value={formData.codeNo} onChange={(e) => handleChange('codeNo', e.target.value)} />
            </Field>
            <Field label="Area Office">
              <input type="text" className={inputCls} value={formData.areaOffice} onChange={(e) => handleChange('areaOffice', e.target.value)} />
            </Field>
          </div>
        </div>

        {/* 2. General Details */}
        <div id="pvr5-general" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">2. General Details (A. GENERAL)</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Field label="Applicant Name">
              <input type="text" className={inputCls} value={formData.applicantName} onChange={(e) => handleChange('applicantName', e.target.value)} />
            </Field>
            <Field label="Date of Inspection">
              <input type="text" className={inputCls} value={formData.dateOfInspection} onChange={(e) => handleChange('dateOfInspection', e.target.value)} />
            </Field>
            <div className="md:col-span-2">
              <Field label="Location of Property">
                <input type="text" className={inputCls} value={formData.propertyLocation} onChange={(e) => handleChange('propertyLocation', e.target.value)} />
              </Field>
            </div>
            <div className="md:col-span-2">
              <Field label="Plot No. / Survey No. / Villa Name">
                <input type="text" className={inputCls} value={formData.plotSurveyNo} onChange={(e) => handleChange('plotSurveyNo', e.target.value)} />
              </Field>
            </div>
            <Field label="Village / Taluk / Ward">
              <input type="text" className={inputCls} value={formData.villageTalukWard} onChange={(e) => handleChange('villageTalukWard', e.target.value)} />
            </Field>
            <Field label="District / Corporation / Municipality">
              <input type="text" className={inputCls} value={formData.districtMunicipality} onChange={(e) => handleChange('districtMunicipality', e.target.value)} />
            </Field>
          </div>
        </div>

        {/* 3. Inspection Details */}
        <div id="pvr5-inspection" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2">
            <h2 className="text-base font-semibold text-slate-200">3. Construction Details & Deviations (B. INSPECTION)</h2>
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <Field label="Plinth Area (Plan / Actual)">
              <div className="flex gap-2">
                <UnitInput className={inputCls} value={formData.plinthApproved} onChange={(val) => handleChange('plinthApproved', val)} disabled={isReadOnly} suffix="Sq.ft." />
                <UnitInput className={inputCls} value={formData.plinthActual} onChange={(val) => handleChange('plinthActual', val)} disabled={isReadOnly} suffix="Sq.ft." />
              </div>
            </Field>
            <Field label="F.S.I. (Plan / Actual)">
              <div className="flex gap-2">
                <input type="text" className={inputCls} value={formData.fsiApproved} onChange={(e) => handleChange('fsiApproved', e.target.value)} />
                <input type="text" className={inputCls} value={formData.fsiActual} onChange={(e) => handleChange('fsiActual', e.target.value)} />
              </div>
            </Field>
            <Field label="No. of Dwelling Units (Plan / Actual)">
              <div className="flex gap-2">
                <input type="text" className={inputCls} value={formData.unitsApproved} onChange={(e) => handleChange('unitsApproved', e.target.value)} />
                <input type="text" className={inputCls} value={formData.unitsActual} onChange={(e) => handleChange('unitsActual', e.target.value)} />
              </div>
            </Field>

            <Field label="Construction as per approved plan?">
              <select className={selectCls} value={formData.constructionAsPerPlan} onChange={(e) => handleChange('constructionAsPerPlan', e.target.value)}>
                <option value="Yes">Yes</option>
                <option value="No">No</option>
              </select>
            </Field>
            <Field label="Deviations between approved & actual?">
              <input type="text" className={inputCls} value={formData.deviationApprovedActual} onChange={(e) => handleChange('deviationApprovedActual', e.target.value)} />
            </Field>
            <Field label="Revised approval necessary?">
              <select className={selectCls} value={formData.deviationRevisedApproval} onChange={(e) => handleChange('deviationRevisedApproval', e.target.value)}>
                <option value="No">No</option>
                <option value="Yes">Yes</option>
              </select>
            </Field>
          </div>
        </div>

        {/* 4. Total Value */}
        <div id="pvr5-value" className={softCardCls}>
          <div className="border-b border-slate-800 pb-2 flex justify-between items-center">
            <h2 className="text-base font-semibold text-slate-200">4. Valuation Computation (C. TOTAL VALUE)</h2>
            <span className="text-xs bg-emerald-500/10 text-emerald-400 px-2.5 py-1 rounded-full border border-emerald-500/20 font-mono">
              Auto-Calculated
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <Field label="1. Value of Land (Market)">
              <UnitInput className={inputCls} value={formData.landMarketValue} onChange={(val) => handleChange('landMarketValue', val)} disabled={isReadOnly} prefix="Rs." />
            </Field>
            <Field label="1a. Land Value (As per App)">
              <input type="text" className={inputCls} value={formData.landAsPerApp} onChange={(e) => handleChange('landAsPerApp', e.target.value)} disabled={isReadOnly} />
            </Field>
            <Field label="1b. Land Guideline Value">
              <input type="text" className={inputCls} value={formData.landGuidelineVal} onChange={(e) => handleChange('landGuidelineVal', e.target.value)} disabled={isReadOnly} />
            </Field>
            <Field label="Present Stage">
              <UnitInput className={inputCls} value={formData.stageOfConstructionPct} onChange={(val) => handleChange('stageOfConstructionPct', val)} disabled={isReadOnly} suffix="%" allowDecimal={false} />
            </Field>
            <Field label="2. Present Stage Const Value">
              <UnitInput className={inputCls} value={formData.stageConstMarketValue} onChange={(val) => handleChange('stageConstMarketValue', val)} disabled={isReadOnly} prefix="Rs." />
            </Field>
            <Field label="2a. Stage Guideline Value">
              <input type="text" className={inputCls} value={formData.stageGuidelineVal} onChange={(e) => handleChange('stageGuidelineVal', e.target.value)} disabled={isReadOnly} />
            </Field>
            <Field label="4. Building Value on 100%">
              <UnitInput className={inputCls} value={formData.bldg100CompletionValue} onChange={(val) => handleChange('bldg100CompletionValue', val)} disabled={isReadOnly} prefix="Rs." />
            </Field>
          </div>

          <div className="bg-slate-900 border border-slate-800 rounded-xl p-4 grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
            <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
              <span className="text-xs text-slate-400">3. Total Present Value of Existing Building (1+2):</span>
              <p className="text-xl font-bold text-emerald-400 mt-1">₹{formatIndianCurrency(valuationMath.totalPresent)}/-</p>
              <p className="text-[11px] text-slate-400 mt-0.5">{valuationMath.wordsPresent}</p>
            </div>
            <div className="bg-slate-950/60 p-3 rounded-lg border border-slate-800/80">
              <span className="text-xs text-slate-400">4. Value of Building on 100% Completion:</span>
              <p className="text-xl font-bold text-amber-400 mt-1">₹{formatIndianCurrency(valuationMath.bldg100)}/-</p>
              <p className="text-[11px] text-slate-400 mt-0.5">{valuationMath.words100}</p>
            </div>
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

        {/* Attachments: Documents, Maps, Photographs */}
        <div id="pvr5-docs">
          <BaseDocumentsSection
            title="Documents"
            sectionId="pvr5-docs"
            isReadOnly={isReadOnly}
            {...getDocumentSectionProps(formData)}
          />
        </div>

        <div id="pvr5-maps">
          <BaseMapsSection
            title="Maps"
            sectionId="pvr5-maps"
            isReadOnly={isReadOnly}
            {...getMapSectionProps(formData)}
          />
        </div>

        <div id="pvr5-photos">
          <BasePhotographsSection
            title="Photographs"
            sectionId="pvr5-photos"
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
