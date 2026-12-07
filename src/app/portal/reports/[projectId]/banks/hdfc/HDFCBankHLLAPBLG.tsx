'use client';

import React, { useState, useMemo, useCallback } from 'react';
import { saveReportDraft } from '@/app/actions/project';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import { supabaseBrowser, STORAGE_BUCKETS } from '@/lib/supabase-client';
import * as XLSX from 'xlsx';
import {
  BankReportHeader,
  FloatingNavigator,
  NavItem,
  ReportActionBar,
  BasePhotographsSection,
  BaseDocumentsSection,
  BaseMapsSection,
  BaseAnnexureSection,
  BasePhotoBucketModal,
  getEarliestFieldVisit,
  useDocumentUploadHandlers,
  useMapUploadHandlers,
  usePhotoUploadHandlers,
  resolveReportService,
  resolveReportSubject,
} from '../BaseBankReportComponents';
import {
  HDFCReportFields,
  HDFCAnnexureItem,
  getHDFCInitialFields,
} from './HDFCTypes';
import {
  HDFCGeneralSection,
  HDFCSurroundingsSection,
  HDFCPropertySection,
  HDFCSubjectPropertySection,
  HDFCStructuralDetailsSection,
  HDFCPlanApprovalsSection,
  HDFCValuationSection,
  HDFCAbstractSection,
  HDFCRemarksDeclarationSection,
} from './HDFCSections';
import { PDFHDFCBankRenderer } from '@/lib/banks/pdf-hdfc-bank-renderer';

const NAV_SECTIONS: NavItem[] = [
  { id: 'sec-general', title: '1. General Details' },
  { id: 'sec-surroundings', title: '2. Surrounding Locality Details' },
  { id: 'sec-property', title: '3. Property Details' },
  { id: 'sec-subject-property', title: '4. Subject Property & Boundaries' },
  { id: 'sec-structural', title: '5. Structural Details' },
  { id: 'sec-plan-approvals', title: '6. Plan Approvals' },
  { id: 'sec-valuation', title: '7. Land & Building Valuation' },
  { id: 'sec-abstract', title: '8. Abstract of Valuation' },
  { id: 'sec-remarks', title: '9. Remarks & Declaration' },
  { id: 'sec-documents', title: 'Enclosure 1: Documents' },
  { id: 'sec-maps', title: 'Enclosure 2: Maps' },
  { id: 'sec-photos', title: 'Enclosure 3: Photographs' },
  { id: 'sec-annexures', title: 'Enclosure 4: Annexures' },
];

export default function HDFCBankHLLAPBLG({
  projectId,
  projectCode,
  initialFields,
  status,
  userRole = 'REPORT_EMPLOYEE',
  bucketImages = [],
  prefill,
  onResetWizard,
}: BankReportBuilderProps) {

  const [fields, setFields] = useState<HDFCReportFields>(() =>
    getHDFCInitialFields(initialFields, prefill, bucketImages, projectCode)
  );

  const [isPhotoModalOpen, setIsPhotoModalOpen] = useState(false);
  const [uploading, setUploading] = useState<string | boolean>(false);
  const [isSaving, setIsSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  const isReadOnly = status === 'COMPLETED' || (status === 'MANAGER_REVIEW' && userRole === 'REPORT_EMPLOYEE');

  const earliestVisit = useMemo(
    () => getEarliestFieldVisit(bucketImages, prefill),
    [bucketImages, prefill]
  );

  const handleChange = useCallback((key: keyof HDFCReportFields, value: any) => {
    setFields((prev) => ({ ...prev, [key]: value }));
  }, []);

  const { docUploading, getDocumentSectionProps } = useDocumentUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setSaveError(msg),
  });
  const { uploading: mapUploading, getMapSectionProps } = useMapUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setSaveError(msg),
  });
  const { photoUploading, getPhotoSectionProps } = usePhotoUploadHandlers({
    projectId,
    fields,
    setFields,
    onError: (msg) => setSaveError(msg),
  });

  // ── Annexure Handlers ─────────────────────────────────────────────────────
  const handleAddAnnexure = () => {
    const current = fields.annexures || [];
    const nextLabel = String.fromCharCode(65 + current.length);
    const newAnn: HDFCAnnexureItem = {
      id: String(Date.now()),
      label: nextLabel,
      title: `Schedule ${nextLabel}`,
      excelFileUrl: '',
      excelFileName: '',
    };
    handleChange('annexures', [...current, newAnn]);
  };

  const handleRemoveAnnexure = (id: string) => {
    const updated = (fields.annexures || [])
      .filter((a) => a.id !== id)
      .map((a, i) => ({ ...a, label: String.fromCharCode(65 + i) }));
    handleChange('annexures', updated);
  };

  const handleUpdateAnnexureTitle = (id: string, title: string) => {
    const updated = (fields.annexures || []).map((a) => (a.id === id ? { ...a, title } : a));
    handleChange('annexures', updated);
  };

  const handleRemoveAnnexureFile = (id: string) => {
    const updated = (fields.annexures || []).map((a) =>
      a.id === id ? { ...a, excelFileUrl: '', excelFileName: '', parsedData: undefined } : a
    );
    handleChange('annexures', updated);
  };

  const handleUploadExcel = async (id: string, e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    try {
      const ext = file.name.split('.').pop() || 'xlsx';
      const fileName = `annexure_${Date.now()}.${ext}`;
      const filePath = `${projectId}/${fileName}`;
      const { error: uploadError } = await supabaseBrowser.storage
        .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
        .upload(filePath, file);
      if (uploadError) throw uploadError;

      const { data: urlData } = supabaseBrowser.storage
        .from(STORAGE_BUCKETS.VALUATION_DOCUMENTS)
        .getPublicUrl(filePath);

      // Parse spreadsheet for preview
      const arrayBuffer = await file.arrayBuffer();
      const workbook = XLSX.read(arrayBuffer, { type: 'array' });
      const ws = workbook.Sheets[workbook.SheetNames[0]];
      const ref = ws['!ref'];
      let parsedData: HDFCAnnexureItem['parsedData'] | undefined;
      if (ref) {
        const range = XLSX.utils.decode_range(ref);
        const rows: string[][] = [];
        for (let r = range.s.r; r <= range.e.r; r++) {
          const row: string[] = [];
          for (let c = range.s.c; c <= range.e.c; c++) {
            const cell = ws[XLSX.utils.encode_cell({ r, c })];
            row.push(cell ? String(XLSX.utils.format_cell(cell)) : '');
          }
          rows.push(row);
        }
        if (rows.length > 0) {
          parsedData = {
            headers: rows[0] || [],
            rows: rows.slice(1),
            allRows: rows,
          };
        }
      }

      const updated = (fields.annexures || []).map((a) =>
        a.id === id
          ? {
              ...a,
              excelFileUrl: urlData.publicUrl,
              excelFileName: file.name,
              parsedData,
            }
          : a
      );
      handleChange('annexures', updated);
    } catch (err: any) {
      setSaveSuccess(false);
      setSaveError(`Excel upload error: ${err.message}`);
    } finally {
      setUploading(false);
    }
  };

  // ── Save / Export Handlers ─────────────────────────────────────────────────
  const handleSaveDraft = async () => {
    try {
      setIsSaving(true);
      setSaveError(null);
      await saveReportDraft(projectId, fields);
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err: any) {
      setSaveError(err?.message || 'Failed to save draft');
      setTimeout(() => setSaveError(null), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleDownloadPDF = async () => {
    try {
      const renderer = new PDFHDFCBankRenderer(fields, projectCode);
      const bytes = await renderer.render();
      const blob = new Blob([bytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `HDFC_Bank_HL_LAP_BLG_${projectCode || 'report'}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    } catch (err: any) {
      console.error('PDF download error:', err);
      setSaveSuccess(false);
      setSaveError('Failed to generate PDF: ' + (err?.message || String(err)));
    }
  };

  const handlePreviewPDF = async () => {
    try {
      const renderer = new PDFHDFCBankRenderer(fields, projectCode);
      const bytes = await renderer.render();
      const blob = new Blob([bytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err: any) {
      console.error('PDF preview error:', err);
      setSaveSuccess(false);
      setSaveError('Failed to preview PDF: ' + (err?.message || String(err)));
    }
  };

  return (
    <div className="space-y-6 pb-28 w-full">
      {/* Bank Report Header */}
      <BankReportHeader
        bankName="HDFC BANK"
        subclass="HL-LAP-BLG"
        formatName="Home Loan / LAP / Business Loan Group"
        serviceType={resolveReportService(prefill, fields)}
        subjectType={resolveReportSubject(prefill, fields)}
        prefill={prefill}
        title="HDFC Bank — HL-LAP-BLG Valuation Report"
        description="Standardized institutional technical and financial valuation format for HDFC Bank Home Loans and Loan Against Property."
        projectCode={projectCode}
        earliestVisit={earliestVisit}
        onResetWizard={onResetWizard}
        message={saveSuccess ? { text: 'Report draft saved successfully', type: 'success' } : saveError ? { text: saveError, type: 'error' } : null}
        onDismissMessage={() => setSaveError(null)}
      />

      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        {/* Main Valuation Form */}
        <div className="flex-1 space-y-6 min-w-0 w-full">
          <div id="sec-general">
            <HDFCGeneralSection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-surroundings">
            <HDFCSurroundingsSection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-property">
            <HDFCPropertySection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-subject-property">
            <HDFCSubjectPropertySection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-structural">
            <HDFCStructuralDetailsSection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-plan-approvals">
            <HDFCPlanApprovalsSection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-valuation">
            <HDFCValuationSection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-abstract">
            <HDFCAbstractSection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          <div id="sec-remarks">
            <HDFCRemarksDeclarationSection fields={fields} handleChange={handleChange} isReadOnly={isReadOnly} />
          </div>

          {/* Universal Enclosures */}
          <div id="sec-documents">
            <BaseDocumentsSection
              title="Verified Document Copies"
              sectionNumber="Enclosure 1"
              sectionId="sec-documents"
              isReadOnly={isReadOnly}
              {...getDocumentSectionProps(fields)}
            />
          </div>

          <div id="sec-maps">
            <BaseMapsSection
              title="Maps &amp; Layout Plans"
              sectionNumber="Enclosure 2"
              sectionId="sec-maps"
              latitude={fields.latitude}
              longitude={fields.longitude}
              propertyAddress={[fields.ownerAddress, fields.city, fields.state, fields.pincode].filter(Boolean).join(', ')}
              isReadOnly={isReadOnly}
              {...getMapSectionProps(fields)}
            />
          </div>

          <div id="sec-photos">
            <BasePhotographsSection
              title="Photographs of Subject Property"
              sectionNumber="Enclosure 3"
              sectionId="sec-photos"
              isReadOnly={isReadOnly}
              bucketCount={bucketImages.length}
              onOpenBucketPicker={() => setIsPhotoModalOpen(true)}
              {...getPhotoSectionProps(fields)}
            />
          </div>

          <div id="sec-annexures">
            <BaseAnnexureSection
              title="Annexures &amp; Schedules"
              sectionNumber="Enclosure 4"
              sectionId="sec-annexures"
              annexures={fields.annexures || []}
              isReadOnly={isReadOnly}
              uploading={uploading || docUploading || !!mapUploading || photoUploading}
              onAddAnnexure={handleAddAnnexure}
              onRemoveAnnexure={handleRemoveAnnexure}
              onUpdateTitle={handleUpdateAnnexureTitle}
              onUploadExcel={handleUploadExcel}
              onRemoveFile={handleRemoveAnnexureFile}
            />
          </div>

          {/* Floating Action Bar */}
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
            loading={isSaving}
            onSaveDraft={handleSaveDraft}
            onPreviewPDF={handlePreviewPDF}
            onDownloadPDF={handleDownloadPDF}
          />
        </div>

        {/* Right Contextual Section Sidebar */}
        <FloatingNavigator sections={NAV_SECTIONS} />
      </div>

      {/* Photo Bucket Modal */}
      {isPhotoModalOpen && (
        <BasePhotoBucketModal
          isOpen={isPhotoModalOpen}
          bucketImages={bucketImages}
          mode="propertyImages"
          onClose={() => setIsPhotoModalOpen(false)}
          onConfirm={(selectedUrls: string[]) => {
            handleChange('propertyImages', [...(fields.propertyImages || []), ...selectedUrls]);
            handleChange('propertyImageNames', [
              ...(fields.propertyImageNames || []),
              ...selectedUrls.map((_, i) => `Photograph ${(fields.propertyImages?.length || 0) + i + 1}`),
            ]);
            setIsPhotoModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
