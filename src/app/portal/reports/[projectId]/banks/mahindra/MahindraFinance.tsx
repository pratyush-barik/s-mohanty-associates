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
  Section,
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
  DocumentsProvidedCheckboxGroup,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  resolveReportService,
  resolveReportSubject,
} from '../BaseBankReportComponents';
import { formatIndianCurrency, rupeesInWords } from '@/lib/numberToWords';
import { PDFMahindraFinanceRenderer } from '@/lib/banks/pdf-mahindra-finance-renderer';

export const MAHINDRA_FINANCE_CONFIG: BankConfig = {
  bankId: 'MAHINDRA FINANCE LTD',
  subTemplateId: '',
  displayName: 'Mahindra & Mahindra Financial Services Ltd',
  defaultValues: {
  },
};

export interface MahindraFinanceProps extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
  onResetWizard?: () => void;
}

export default function MahindraFinance({
  projectId,
  projectCode,
  initialFields: rawInitialFields,
  status,
  userRole = 'field_engineer',
  isReadOnly: isReadOnlyProp = false,
  bucketImages = [],
  prefill = {},
  onResetWizard,
}: MahindraFinanceProps) {
  const router = useRouter();
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';

  const navSections: NavItem[] = [
    { id: 'mh-sec-header', title: 'Header & Branch' },
    { id: 'mh-sec-basic', title: 'Basic Details' },
    { id: 'mh-sec-locality', title: 'Locality & Surrounding' },
    { id: 'mh-sec-property', title: 'Property & Building' },
    { id: 'mh-sec-sanction', title: 'Sanction & Setbacks' },
    { id: 'mh-sec-valuation', title: 'Valuation & Rates' },
    { id: 'mh-sec-boundaries', title: 'Boundaries & Remarks' },
    { id: 'mh-sec-declaration', title: 'Declaration & Sign-off' },
    { id: 'mh-sec-docs', title: 'Documents' },
    { id: 'mh-sec-maps', title: 'Maps' },
    { id: 'mh-sec-photos', title: 'Photographs' },
  ];

  const earliestVisit = useMemo(() => {
    return getEarliestFieldVisit(bucketImages, prefill);
  }, [bucketImages, prefill]);

  // Initialize fields
  const [fields, setFields] = useState<Record<string, any>>(() => {
    const d = { ...(rawInitialFields || {}), refNo: rawInitialFields?.refNo || projectCode || '' };
    const p = (prefill || {}) as any;

    // Meta Header
    if (!d.branchName) d.branchName = p.branch || 'Bhubaneswar';
    if (!d.typeOfCase) d.typeOfCase = '';
    if (!d.valuerName) d.valuerName = 'Er. Satyajit Mohanty';
    if (!d.dateOfVisit) d.dateOfVisit = earliestVisit ? formatReportDate(earliestVisit.date) : formatReportDate(new Date().toISOString());
    if (!d.reportDate) d.reportDate = formatReportDate(new Date().toISOString());
    if (!d.contactPerson) {
      d.contactPerson = p.applicantName || p.contactName
        ? `${p.applicantName || p.contactName}${p.contactPhone ? `, Mob: ${p.contactPhone}` : ''}`
        : '';
    }

    // 1-4 Basic Details
    if (!d.applicantName) d.applicantName = p.applicantName || p.contactName || '';
    if (!d.propertyTypeDesc) d.propertyTypeDesc = p.propertyType || '';
    if (!d.currentUsage) d.currentUsage = p.currentUsage || '';
    if (!d.addressAtSite) d.addressAtSite = p.propertyAddress || '';
    if (!d.addressAsPerDoc) d.addressAsPerDoc = p.propertyAddress || '';
    if (!d.priorValuation) d.priorValuation = 'No';

    // 5-8 Locality Details
    if (!d.localityType) d.localityType = 'Residential';
    if (!d.localityClass) d.localityClass = 'Middle Class';
    if (!d.siteStatus) d.siteStatus = 'Developing';
    if (!d.proximityAmenities) d.proximityAmenities = 'Within 1-2 Kms';
    if (!d.railwayStation) d.railwayStation = '';
    if (!d.busStop) d.busStop = '';
    if (!d.landmark) d.landmark = p.landmark || '';
    if (!d.distanceCityCenter) d.distanceCityCenter = '';
    if (!d.approachRoad) d.approachRoad = '';

    // 9-13 Property Details
    if (!d.occupantStatus) d.occupantStatus = 'Owner';
    if (!d.occupantName) d.occupantName = p.applicantName || p.contactName || 'NA';
    if (!d.occupantRelation) d.occupantRelation = 'Self';

    if (!d.propertyDemarcation) d.propertyDemarcation = 'Yes';
    if (!d.propertyIdentifiedThrough) d.propertyIdentifiedThrough = p.applicantName || p.contactName || '';
    if (!d.structureType) d.structureType = 'RCC framed structure';
    if (!d.landPlotAreaDesc) d.landPlotAreaDesc = p.landArea ? `${p.landArea} Sq.ft.` : '';
    if (!d.noOfBlocks) d.noOfBlocks = '1';
    if (!d.noOfUnits) d.noOfUnits = '1';
    if (!d.noOfFloors) d.noOfFloors = 'GF';
    if (!d.noOfLifts) d.noOfLifts = '';

    if (!d.unitFloorNo) d.unitFloorNo = '';
    if (!d.unitRooms) d.unitRooms = '';
    if (!d.unitBuaMeasured) d.unitBuaMeasured = p.builtUpArea ? `${p.builtUpArea} Sq.ft.` : '';
    if (!d.unitCarpetArea) d.unitCarpetArea = '';
    if (!d.unitRemarksView) d.unitRemarksView = 'NA';

    if (!d.qualityExteriors) d.qualityExteriors = 'Average';
    if (!d.qualityInteriors) d.qualityInteriors = 'Average';
    if (!d.ageOfProperty) d.ageOfProperty = '';
    if (!d.residualLife) d.residualLife = '';

    // 14-20 Sanctions & Setbacks
    if (!d.sanctionApprovalNo) d.sanctionApprovalNo = 'Plan not provided';
    if (!d.ownershipType) d.ownershipType = 'Freehold';
    if (!d.documentsVerified) d.documentsVerified = 'Copy of Sale deed, ROR';
    if (!d.municipalLimits) d.municipalLimits = '';
    if (!d.permissibleUsageMasterPlan) d.permissibleUsageMasterPlan = '';

    // Setbacks
    if (!d.setbackFrontPlan) d.setbackFrontPlan = '';
    if (!d.setbackFrontSite) d.setbackFrontSite = '';
    if (!d.setbackFrontDev) d.setbackFrontDev = '';
    if (!d.setbackFrontRem) d.setbackFrontRem = '';

    if (!d.setbackSide1Plan) d.setbackSide1Plan = '';
    if (!d.setbackSide1Site) d.setbackSide1Site = '';
    if (!d.setbackSide1Dev) d.setbackSide1Dev = '';
    if (!d.setbackSide1Rem) d.setbackSide1Rem = '';

    if (!d.setbackSide2Plan) d.setbackSide2Plan = '';
    if (!d.setbackSide2Site) d.setbackSide2Site = '';
    if (!d.setbackSide2Dev) d.setbackSide2Dev = '';
    if (!d.setbackSide2Rem) d.setbackSide2Rem = '';

    if (!d.setbackRearPlan) d.setbackRearPlan = '';
    if (!d.setbackRearSite) d.setbackRearSite = '';
    if (!d.setbackRearDev) d.setbackRearDev = '';
    if (!d.setbackRearRem) d.setbackRearRem = '';

    // Floor Wise Area
    if (!d.permBasement) d.permBasement = '';
    if (!d.permStilt) d.permStilt = '';
    if (!d.permGround) d.permGround = '';
    if (!d.permFirst) d.permFirst = '';
    if (!d.permSecond) d.permSecond = '';
    if (!d.permThird) d.permThird = '';

    if (!d.constBasement) d.constBasement = '';
    if (!d.constStilt) d.constStilt = '';
    if (!d.constGround) d.constGround = '';
    if (!d.constFirst) d.constFirst = '';
    if (!d.constSecond) d.constSecond = '';
    if (!d.constThird) d.constThird = '';

    // 21 Valuation
    if (!d.landAreaSqft) d.landAreaSqft = p.landArea || 0;
    if (!d.landRateSqft) d.landRateSqft = 0;
    if (!d.landValuationVal) d.landValuationVal = 0;

    if (!d.constructionDesc) d.constructionDesc = p.builtUpArea ? `Construction (${p.builtUpArea} Sq.ft.)` : 'Construction';
    if (!d.constructionAreaSqft) d.constructionAreaSqft = p.builtUpArea || 0;
    if (!d.constructionRateSqft) d.constructionRateSqft = 0;
    if (!d.constructionValuationVal) d.constructionValuationVal = 0;
    if (!d.stageOfConstruction) d.stageOfConstruction = '100%';

    if (!d.amenityCarParking) d.amenityCarParking = '';
    if (!d.amenityPlc) d.amenityPlc = '';
    if (!d.amenityIdc) d.amenityIdc = '';
    if (!d.amenityEdc) d.amenityEdc = '';
    if (!d.amenityPowerBackup) d.amenityPowerBackup = '';
    if (!d.amenityOther) d.amenityOther = '';
    if (!d.totalAmenitiesCharges) d.totalAmenitiesCharges = 'Nil';

    if (!d.totalMarketValue) d.totalMarketValue = 0;
    if (!d.forcedSalePercent) d.forcedSalePercent = 80;
    if (!d.forcedSaleValue) d.forcedSaleValue = 0;
    if (!d.approxRentals) d.approxRentals = '';

    // 22 Boundaries & Remarks
    if (!d.boundaryEastDeed) d.boundaryEastDeed = p.boundaryEast || 'Not Mentioned';
    if (!d.boundaryWestDeed) d.boundaryWestDeed = p.boundaryWest || 'Not Mentioned';
    if (!d.boundaryNorthDeed) d.boundaryNorthDeed = p.boundaryNorth || 'Not Mentioned';
    if (!d.boundarySouthDeed) d.boundarySouthDeed = p.boundarySouth || 'Not Mentioned';

    if (!d.boundaryEastSite) d.boundaryEastSite = p.boundaryEast || '';
    if (!d.boundaryWestSite) d.boundaryWestSite = p.boundaryWest || '';
    if (!d.boundaryNorthSite) d.boundaryNorthSite = p.boundaryNorth || '';
    if (!d.boundarySouthSite) d.boundarySouthSite = p.boundarySouth || '';

    if (!d.boundaryEastSketch) d.boundaryEastSketch = '';
    if (!d.boundaryWestSketch) d.boundaryWestSketch = '';
    if (!d.boundaryNorthSketch) d.boundaryNorthSketch = '';
    if (!d.boundarySouthSketch) d.boundarySouthSketch = '';

    if (!d.boundariesMatching) d.boundariesMatching = 'Yes';
    if (!d.remarks) d.remarks = '';

    if (!d.engineerName) d.engineerName = 'Er. Satyajit Mohanty';

    // Attachments
    if (!d.documentImages) d.documentImages = [];
    if (!d.documentImageNames) d.documentImageNames = [];
    if (!d.locationMapImages) d.locationMapImages = [];
    if (!d.sketchMapImages) d.sketchMapImages = [];
    if (!d.mouzaMapImages) d.mouzaMapImages = [];
    if (!d.cadastralMapImages) d.cadastralMapImages = [];
    if (!d.bdaMapImages) d.bdaMapImages = [];
    if (!d.propertyImages) d.propertyImages = [];
    if (!d.propertyImageNames) d.propertyImageNames = [];

    return d;
  });

  const [saving, setSaving] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [previewing, setPreviewing] = useState(false);
  const [showBucketModal, setShowBucketModal] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [message, setMessage] = useState<{ text: string; type: 'success' | 'error' } | null>(null);

  const handleFieldChange = useCallback((field: string, val: any) => {
    setFields(prev => {
      const next = { ...prev, [field]: val };

      // Auto compute valuation
      if (['landAreaSqft', 'landRateSqft'].includes(field)) {
        const area = Number(field === 'landAreaSqft' ? val : next.landAreaSqft) || 0;
        const rate = Number(field === 'landRateSqft' ? val : next.landRateSqft) || 0;
        const landVal = Math.round(area * rate);
        next.landValuationVal = landVal;
        const cVal = Number(next.constructionValuationVal) || 0;
        const tot = landVal + cVal;
        next.totalMarketValue = tot;
        const fPct = Number(next.forcedSalePercent) || 80;
        next.forcedSaleValue = Math.round((tot * fPct) / 100);
      }

      if (['constructionAreaSqft', 'constructionRateSqft'].includes(field)) {
        const area = Number(field === 'constructionAreaSqft' ? val : next.constructionAreaSqft) || 0;
        const rate = Number(field === 'constructionRateSqft' ? val : next.constructionRateSqft) || 0;
        const cVal = Math.round(area * rate);
        next.constructionValuationVal = cVal;
        const lVal = Number(next.landValuationVal) || 0;
        const tot = lVal + cVal;
        next.totalMarketValue = tot;
        const fPct = Number(next.forcedSalePercent) || 80;
        next.forcedSaleValue = Math.round((tot * fPct) / 100);
      }

      if (field === 'forcedSalePercent') {
        const fPct = Number(val) || 80;
        const tot = Number(next.totalMarketValue) || 0;
        next.forcedSaleValue = Math.round((tot * fPct) / 100);
      }

      return next;
    });
  }, []);

  // Upload handlers
  const { docUploading, getDocumentSectionProps } = useDocumentUploadHandlers({
    projectId,
    fields: fields,
    setFields: setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { uploading: mapUploading, getMapSectionProps } = useMapUploadHandlers({
    projectId,
    fields: fields,
    setFields: setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const { photoUploading, getPhotoSectionProps } = usePhotoUploadHandlers({
    projectId,
    fields: fields,
    setFields: setFields,
    onError: (msg) => setMessage({ text: msg, type: 'error' }),
  });
  const uploading = docUploading || !!mapUploading || photoUploading;
  // Save handler
  const handleSaveDraft = async () => {
    try {
      setSaving(true);
      setAutoSaveStatus('saving');
      await saveReportDraft(projectId, {
        custom_fields: fields,
        valuation_amount: fields.totalMarketValue || 0,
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
    if (!confirm('Are you sure you want to submit this Mahindra Finance report?')) return;
    try {
      setSubmitting(true);
      await saveReportDraft(projectId, {
        custom_fields: fields,
        valuation_amount: fields.totalMarketValue || 0,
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

  // PDF Preview & Download
  const handlePreviewPDF = async () => {
    try {
      setPreviewing(true);
      const renderer = new PDFMahindraFinanceRenderer({
        ...fields,
        projectCode,
      });
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (err: any) {
      setMessage({ text: 'Error previewing PDF: ' + err.message, type: 'error' });
    } finally {
      setPreviewing(false);
    }
  };

  const handleDownloadPDF = async () => {
    try {
      setPreviewing(true);
      const renderer = new PDFMahindraFinanceRenderer({
        ...fields,
        projectCode,
      });
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`Mahindra_Finance_${projectCode || 'Report'}.pdf`)}.pdf`;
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
    <div className="space-y-6 pb-28 w-full">
      {/* Universal Standardized Bank Report Header */}
      <BankReportHeader
        bankName={fields.organisationTemplate || 'MAHINDRA RURAL HOUSING FINANCE LTD'}
        subclass={fields.organisationSubTemplate || 'Standard Format'}
        serviceType={resolveReportService(prefill, fields)}
        subjectType={resolveReportSubject(prefill, fields)}
        prefill={prefill}
        clientType="organisation"
        category="Bank & FIS"
        onResetWizard={onResetWizard}
        title="Valuation Report Builder"
        description="Comprehensive Valuation Report Format with Schedule I Construction Details."
        earliestVisit={earliestVisit}
        projectCode={projectCode}
        status={status}
        message={message}
        onDismissMessage={() => setMessage(null)}
      />

      {/* ── Main Layout: Form (Left) & Floating Navigator (Right) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        {/* ── Left Form Column ── */}
        <div className="flex-1 min-w-0 space-y-6 w-full">

        {/* 1. Header & Branch */}
        <div id="mh-sec-header">
          <Section title="Header & Branch Meta Details" number={1}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Branch Name">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.branchName || ''}
                  onChange={e => handleFieldChange('branchName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Type of Case">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.typeOfCase || ''}
                  onChange={e => handleFieldChange('typeOfCase', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Valuer Name">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.valuerName || ''}
                  onChange={e => handleFieldChange('valuerName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Date of Visit">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.dateOfVisit || ''}
                  onChange={e => handleFieldChange('dateOfVisit', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Case Ref. No">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.refNo || projectCode || ''} disabled={true} readOnly={true} placeholder="SMA-YYYY/MM-NNNN"
                />
              </Field>
              <Field label="Date of Report">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.reportDate || ''}
                  onChange={e => handleFieldChange('reportDate', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="Contacted Person for property inspection (Name/ Mobile)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.contactPerson || ''}
                  onChange={e => handleFieldChange('contactPerson', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </Section>
        </div>

        {/* 2. Basic Details (Points 1 - 4) */}
        <div id="mh-sec-basic">
          <Section title="Basic Details (Points 1 - 4)" number={2}>
            <div className="space-y-4">
              <Field label="1. Applicant/s Name/s">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.applicantName || ''}
                  onChange={e => handleFieldChange('applicantName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="2. Type of property">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.propertyTypeDesc || ''}
                    onChange={e => handleFieldChange('propertyTypeDesc', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Current Usage">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.currentUsage || ''}
                    onChange={e => handleFieldChange('currentUsage', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
              <Field label="3. Address at site">
                <textarea
                  rows={2}
                  className={`${inputCls} text-justify`}
                  value={fields.addressAtSite || ''}
                  onChange={e => handleFieldChange('addressAtSite', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Address as per document">
                <textarea
                  rows={2}
                  className={`${inputCls} text-justify`}
                  value={fields.addressAsPerDoc || ''}
                  onChange={e => handleFieldChange('addressAsPerDoc', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="4. Has the valuator done valuation of this property before this? If yes, when, for whom?">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.priorValuation || ''}
                  onChange={e => handleFieldChange('priorValuation', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </Section>
        </div>

        {/* 3. Locality & Surrounding (Points 5 - 8) */}
        <div id="mh-sec-locality">
          <Section title="Surrounding & Locality Details (Points 5 - 8)" number={3}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="5. Location - Type (Comm., Res, Ind, Mix)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.localityType || ''}
                  onChange={e => handleFieldChange('localityType', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Class of Locality">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.localityClass || ''}
                  onChange={e => handleFieldChange('localityClass', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Site is (Dev, Under Dev)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.siteStatus || ''}
                  onChange={e => handleFieldChange('siteStatus', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Proximity to civic amenities/public transport">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.proximityAmenities || ''}
                  onChange={e => handleFieldChange('proximityAmenities', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Railway Station">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.railwayStation || ''}
                  onChange={e => handleFieldChange('railwayStation', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Bus Stop">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.busStop || ''}
                  onChange={e => handleFieldChange('busStop', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="6. Close Vicinity / Landmark">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.landmark || ''}
                  onChange={e => handleFieldChange('landmark', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="7. Distance from City Center">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.distanceCityCenter || ''}
                  onChange={e => handleFieldChange('distanceCityCenter', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="8. Condition and width of approach road">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.approachRoad || ''}
                  onChange={e => handleFieldChange('approachRoad', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </Section>
        </div>

        {/* 4. Property & Building Details (Points 9 - 13) */}
        <div id="mh-sec-property">
          <Section title="Property & Building Details (Points 9 - 13)" number={4}>
            {/* 9. Occupant */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg mb-4 space-y-4">
              <h4 className="font-semibold text-slate-800 text-sm">9. Occupant</h4>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Field label="Vacant / Occupied">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.occupantStatus || ''}
                    onChange={e => handleFieldChange('occupantStatus', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Name of Occupant">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.occupantName || ''}
                    onChange={e => handleFieldChange('occupantName', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Relation with applicant">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.occupantRelation || ''}
                    onChange={e => handleFieldChange('occupantRelation', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            {/* 10. Building Details */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg mb-4 space-y-4">
              <h4 className="font-semibold text-slate-800 text-sm">10. Building Details</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Property Demarcation">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.propertyDemarcation || ''}
                    onChange={e => handleFieldChange('propertyDemarcation', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Property Identified through">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.propertyIdentifiedThrough || ''}
                    onChange={e => handleFieldChange('propertyIdentifiedThrough', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Type of structure">
                  <SelectWithCustom
                    multiple
                    className={inputCls}
                    value={fields.structureType || ''}
                    onChange={val => handleFieldChange('structureType', val)}
                    options={STANDARD_STRUCTURE_OPTIONS}
                    includeNA
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Land/Plot Area">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.landPlotAreaDesc || ''}
                    onChange={e => handleFieldChange('landPlotAreaDesc', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="No of Blocks">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.noOfBlocks || ''}
                    onChange={e => handleFieldChange('noOfBlocks', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="No of Units">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.noOfUnits || ''}
                    onChange={e => handleFieldChange('noOfUnits', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="No. of Floors">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.noOfFloors || ''}
                    onChange={e => handleFieldChange('noOfFloors', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="No. of Lifts">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.noOfLifts || ''}
                    onChange={e => handleFieldChange('noOfLifts', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
            </div>

            {/* 11. Unit Details */}
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg mb-4 space-y-4">
              <h4 className="font-semibold text-slate-800 text-sm">11. Unit Details</h4>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <Field label="Located on Floor No.">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.unitFloorNo || ''}
                    onChange={e => handleFieldChange('unitFloorNo', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="No. of rooms">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.unitRooms || ''}
                    onChange={e => handleFieldChange('unitRooms', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Built up area Measured">
                  <UnitInput
                    suffix="Sq.ft."
                    naToggle
                    value={fields.unitBuaMeasured}
                    onChange={v => handleFieldChange('unitBuaMeasured', v)}
                    disabled={isReadOnly}
                  />
                </Field>
                <Field label="Carpet area">
                  <UnitInput
                    suffix="Sq.ft."
                    naToggle
                    value={fields.unitCarpetArea}
                    onChange={v => handleFieldChange('unitCarpetArea', v)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>
              <Field label="Remarks on view from property">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.unitRemarksView || ''}
                  onChange={e => handleFieldChange('unitRemarksView', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>

            {/* 12-13. Quality & Age */}
            <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
              <Field label="12. Quality - Exteriors">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.qualityExteriors || ''}
                  onChange={e => handleFieldChange('qualityExteriors', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Quality - Interiors">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.qualityInteriors || ''}
                  onChange={e => handleFieldChange('qualityInteriors', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="13. Age of property">
                <UnitInput
                  suffix="Years"
                  naToggle
                  value={fields.ageOfProperty}
                  onChange={v => handleFieldChange('ageOfProperty', v)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Residual life">
                <UnitInput
                  suffix="Years"
                  naToggle
                  value={fields.residualLife}
                  onChange={v => handleFieldChange('residualLife', v)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </Section>
        </div>

        {/* 5. Sanction Plan Approval & Setbacks (Points 14 - 20) */}
        <div id="mh-sec-sanction">
          <Section title="Sanction Plan Approval & Other Documents Details (Points 14 - 20)" number={5}>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="14. Sanctioned plans verified with approval no">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.sanctionApprovalNo || ''}
                  onChange={e => handleFieldChange('sanctionApprovalNo', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="15. Ownership type (Leasehold/ Freehold)">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.ownershipType || ''}
                  onChange={e => handleFieldChange('ownershipType', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="16. Property documents verified" span={2}>
                <DocumentsProvidedCheckboxGroup
                  value={fields.documentsVerified}
                  onChange={(val) => handleFieldChange('documentsVerified', val)}
                  isReadOnly={isReadOnly}
                />
              </Field>
              <Field label="17. Is the property within Municipal Limits">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.municipalLimits || ''}
                  onChange={e => handleFieldChange('municipalLimits', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
            <div className="mt-4">
              <Field label="18. Permissible usage allow as per master plan">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.permissibleUsageMasterPlan || ''}
                  onChange={e => handleFieldChange('permissibleUsageMasterPlan', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>

            {/* 19. Setbacks Matrix */}
            <div className="mt-6">
              <h4 className="font-semibold text-slate-800 text-sm mb-3">19. Setbacks Table</h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b">
                    <tr>
                      <th className="p-2 border-r">Side</th>
                      <th className="p-2 border-r">As per plan / Bye laws</th>
                      <th className="p-2 border-r">Actual at site</th>
                      <th className="p-2 border-r">Deviation</th>
                      <th className="p-2">Remarks, if any</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    {[
                      { side: 'Front', key: 'Front' },
                      { side: 'Side1 (Left)', key: 'Side1' },
                      { side: 'Side2 (Right)', key: 'Side2' },
                      { side: 'Rear', key: 'Rear' },
                    ].map(row => (
                      <tr key={row.key}>
                        <td className="p-2 font-medium bg-slate-50 border-r">{row.side}</td>
                        <td className="p-2 border-r">
                          <input
                            type="text"
                            className={inputCls}
                            value={fields[`setback${row.key}Plan`] || ''}
                            onChange={e => handleFieldChange(`setback${row.key}Plan`, e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="p-2 border-r">
                          <input
                            type="text"
                            className={inputCls}
                            value={fields[`setback${row.key}Site`] || ''}
                            onChange={e => handleFieldChange(`setback${row.key}Site`, e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="p-2 border-r">
                          <input
                            type="text"
                            className={inputCls}
                            value={fields[`setback${row.key}Dev`] || ''}
                            onChange={e => handleFieldChange(`setback${row.key}Dev`, e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                        <td className="p-2">
                          <input
                            type="text"
                            className={inputCls}
                            value={fields[`setback${row.key}Rem`] || ''}
                            onChange={e => handleFieldChange(`setback${row.key}Rem`, e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>

            {/* 20. Floor Wise Area (In Sft.) */}
            <div className="mt-6">
              <h4 className="font-semibold text-slate-800 text-sm mb-3">20. Floor Wise Area (In Sq.ft.)</h4>
              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-sm text-left">
                  <thead className="bg-slate-100 text-slate-700 font-semibold border-b">
                    <tr>
                      <th className="p-2 border-r">Category</th>
                      <th className="p-2 border-r">Basement</th>
                      <th className="p-2 border-r">Stilt</th>
                      <th className="p-2 border-r">Ground</th>
                      <th className="p-2 border-r">First</th>
                      <th className="p-2 border-r">Second</th>
                      <th className="p-2">Third</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-200">
                    <tr>
                      <td className="p-2 font-medium bg-slate-50 border-r">Permissible area</td>
                      {['Basement', 'Stilt', 'Ground', 'First', 'Second', 'Third'].map(fl => (
                        <td key={fl} className="p-2 border-r last:border-r-0">
                          <input
                            type="text"
                            className={inputCls}
                            value={fields[`perm${fl}`] || ''}
                            onChange={e => handleFieldChange(`perm${fl}`, e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                      ))}
                    </tr>
                    <tr>
                      <td className="p-2 font-medium bg-slate-50 border-r">Total Constructed</td>
                      {['Basement', 'Stilt', 'Ground', 'First', 'Second', 'Third'].map(fl => (
                        <td key={fl} className="p-2 border-r last:border-r-0">
                          <input
                            type="text"
                            className={inputCls}
                            value={fields[`const${fl}`] || ''}
                            onChange={e => handleFieldChange(`const${fl}`, e.target.value)}
                            disabled={isReadOnly}
                          />
                        </td>
                      ))}
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
          </Section>
        </div>

        {/* 6. Valuation & Rates (Point 21) */}
        <div id="mh-sec-valuation">
          <Section title="Valuation (Description of Constructed Area, Amenities & Rates)" number={6}>
            <div className="space-y-6">
              {/* Land Component */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <h4 className="font-semibold text-slate-800 text-sm">Land Valuation (A)</h4>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Field label="Land Area (Sq.ft.)">
                    <UnitInput
                      suffix="Sq.ft."
                      value={fields.landAreaSqft}
                      onChange={v => handleFieldChange('landAreaSqft', v)}
                      naToggle
                  disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="Rate per Sq.ft. (Rs.)">
                    <UnitInput
                      prefix="Rs."
                      suffix="/Sq.ft."
                      value={fields.landRateSqft}
                      onChange={v => handleFieldChange('landRateSqft', v)}
                      naToggle
                  disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="Land Amount (Rs.)">
                    <input
                      type="text"
                      className={`${inputCls} font-bold text-emerald-700 bg-slate-100`}
                      value={`Rs. ${formatIndianCurrency(Number(fields.landValuationVal) || 0)}/-`}
                      readOnly
                    />
                  </Field>
                </div>
              </div>

              {/* Construction Component */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <h4 className="font-semibold text-slate-800 text-sm">Construction Valuation (B)</h4>
                <Field label="Construction Description">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.constructionDesc || ''}
                    onChange={e => handleFieldChange('constructionDesc', e.target.value)}
                    disabled={isReadOnly}
                  />
                </Field>
                <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
                  <Field label="BUA (Sq.ft.)">
                    <UnitInput
                      suffix="Sq.ft."
                      value={fields.constructionAreaSqft}
                      onChange={v => handleFieldChange('constructionAreaSqft', v)}
                      naToggle
                  disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="Rate per Sq.ft. (Rs.)">
                    <UnitInput
                      prefix="Rs."
                      suffix="/Sq.ft."
                      value={fields.constructionRateSqft}
                      onChange={v => handleFieldChange('constructionRateSqft', v)}
                      naToggle
                  disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="Stage of Construction">
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.stageOfConstruction || ''}
                      onChange={e => handleFieldChange('stageOfConstruction', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="Recommended Construction (Rs.)">
                    <input
                      type="text"
                      className={`${inputCls} font-bold text-emerald-700 bg-slate-100`}
                      value={`Rs. ${formatIndianCurrency(Number(fields.constructionValuationVal) || 0)}/-`}
                      readOnly
                    />
                  </Field>
                </div>
              </div>

              {/* Extra Amenities */}
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-3">
                <h4 className="font-semibold text-slate-800 text-sm">Value of Extra Amenities (if applicable)</h4>
                <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
                  <Field label="Car Parking">
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.amenityCarParking || ''}
                      onChange={e => handleFieldChange('amenityCarParking', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="PLC">
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.amenityPlc || ''}
                      onChange={e => handleFieldChange('amenityPlc', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="IDC">
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.amenityIdc || ''}
                      onChange={e => handleFieldChange('amenityIdc', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="EDC">
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.amenityEdc || ''}
                      onChange={e => handleFieldChange('amenityEdc', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="Power Backup">
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.amenityPowerBackup || ''}
                      onChange={e => handleFieldChange('amenityPowerBackup', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                  <Field label="Other">
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.amenityOther || ''}
                      onChange={e => handleFieldChange('amenityOther', e.target.value)}
                      disabled={isReadOnly}
                    />
                  </Field>
                </div>
                <Field label="Total Amenities charges">
                  <UnitInput
                    prefix="Rs."
                    naToggle
                    value={fields.totalAmenitiesCharges}
                    onChange={v => handleFieldChange('totalAmenitiesCharges', v)}
                    disabled={isReadOnly}
                  />
                </Field>
              </div>

              {/* Total Market Value & Forced Sale Summary */}
              <div className="p-5 bg-gradient-to-r from-emerald-50 to-teal-50 border border-emerald-200 rounded-xl space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <Field label="Total Market Value of Property (A+B)">
                    <div className="text-xl font-bold text-emerald-800">
                      Rs. {formatIndianCurrency(Number(fields.totalMarketValue) || 0)}/-
                    </div>
                    <p className="text-xs text-slate-500 mt-1">
                      {rupeesInWords(Number(fields.totalMarketValue) || 0)}
                    </p>
                  </Field>
                  <Field label="Forced Sale Value (%) & Amount">
                    <div className="flex items-center gap-2">
                      <input
                        type="number"
                        step="1"
                        min="0"
                        max="100"
                        className={`${inputCls} w-20`}
                        value={fields.forcedSalePercent ?? 80}
                        onChange={e => handleFieldChange('forcedSalePercent', e.target.value)}
                        disabled={isReadOnly}
                      />
                      <span className="font-semibold text-slate-700">% =</span>
                      <span className="font-bold text-slate-900">
                        Rs. {formatIndianCurrency(Number(fields.forcedSaleValue) || 0)}/-
                      </span>
                    </div>
                  </Field>
                  <Field label="Approx. Rentals in case of 100% complete property">
                    <UnitInput
                      prefix="Rs."
                      suffix="/Month"
                      naToggle
                      value={fields.approxRentals}
                      onChange={v => handleFieldChange('approxRentals', v)}
                      disabled={isReadOnly}
                    />
                  </Field>
                </div>
              </div>
            </div>
          </Section>
        </div>

        {/* 7. Boundaries & Remarks (Point 22) */}
        <div id="mh-sec-boundaries">
          <Section title="Boundaries & Remarks" number={7}>
            <div className="overflow-x-auto border border-slate-200 rounded-lg mb-4">
              <table className="w-full text-sm text-left">
                <thead className="bg-slate-100 text-slate-700 font-semibold border-b">
                  <tr>
                    <th className="p-2 border-r">Boundaries</th>
                    <th className="p-2 border-r">EAST</th>
                    <th className="p-2 border-r">WEST</th>
                    <th className="p-2 border-r">NORTH</th>
                    <th className="p-2">SOUTH</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  <tr>
                    <td className="p-2 font-medium bg-slate-50 border-r">As per deed/Sale deed</td>
                    {['East', 'West', 'North', 'South'].map(dir => (
                      <td key={dir} className="p-2 border-r last:border-r-0">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields[`boundary${dir}Deed`] || ''}
                          onChange={e => handleFieldChange(`boundary${dir}Deed`, e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-2 font-medium bg-slate-50 border-r">At site</td>
                    {['East', 'West', 'North', 'South'].map(dir => (
                      <td key={dir} className="p-2 border-r last:border-r-0">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields[`boundary${dir}Site`] || ''}
                          onChange={e => handleFieldChange(`boundary${dir}Site`, e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                    ))}
                  </tr>
                  <tr>
                    <td className="p-2 font-medium bg-slate-50 border-r">As per sketch map</td>
                    {['East', 'West', 'North', 'South'].map(dir => (
                      <td key={dir} className="p-2 border-r last:border-r-0">
                        <input
                          type="text"
                          className={inputCls}
                          value={fields[`boundary${dir}Sketch`] || ''}
                          onChange={e => handleFieldChange(`boundary${dir}Sketch`, e.target.value)}
                          disabled={isReadOnly}
                        />
                      </td>
                    ))}
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="space-y-4">
              <Field label="Boundaries Matching">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.boundariesMatching || ''}
                  onChange={e => handleFieldChange('boundariesMatching', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Remarks:- (Detailed Valuation & Amalgamation Narrative)">
                <textarea
                  rows={6}
                  className={`${inputCls} text-justify`}
                  value={fields.remarks || ''}
                  onChange={e => handleFieldChange('remarks', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </Section>
        </div>

        {/* 8. Declaration & Sign Off */}
        <div id="mh-sec-declaration">
          <Section title="Declaration & Sign-off" number={8}>
            <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs text-slate-700 leading-relaxed text-justify">
              <p><strong>1.</strong> I hereby declare that; I have no direct and indirect interest in the property valued and the information furnished in the report is true and correct to the best of my knowledge of belief.</p>
              <p><strong>2.</strong> Any additions or alterations after the date of inspection shall not fall under the scope of this report.</p>
              <p><strong>3.</strong> The legal aspects are not in the scope of evaluation of the property.</p>
              <p><strong>4.</strong> The Property is identified by the owner before the valuer. This valuation report is prepared without any prejudice and bias to any person or institution.</p>
              <p><strong>5.</strong> This report has been prepared on basis of verifications in the locality.</p>
              <p><strong>6.</strong> I am not required to given testimony or appear in court by any reason of this appraisal report, with reference to the property in question.</p>
            </div>
            <div className="mt-4 grid grid-cols-1 md:grid-cols-2 gap-4">
              <Field label="Name of Engineer who visited the property">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.engineerName || ''}
                  onChange={e => handleFieldChange('engineerName', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Signatory Authority">
                <input
                  type="text"
                  className={inputCls}
                  value="(Authorized Signatory)"
                  disabled
                />
              </Field>
            </div>
          
            <SignatureStampControl
              fields={fields}
              handleChange={handleFieldChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
            />
          </Section>
        </div>

        {/* 9. Attachments: Maps, Documents, Photographs */}
        <div id="mh-sec-attachments" className="space-y-6">
          <BaseDocumentsSection
            title="Documents"
            sectionNumber={9}
            sectionId="mh-sec-docs"
            isReadOnly={isReadOnly}
            {...getDocumentSectionProps(fields)}
          />

          <BaseMapsSection
            title="Maps"
            sectionNumber={10}
            sectionId="mh-sec-maps"
            isReadOnly={isReadOnly}
            {...getMapSectionProps(fields)}
          />

          <BasePhotographsSection
            title="Photographs"
            sectionNumber={11}
            sectionId="mh-sec-photos"
            isReadOnly={isReadOnly}
            bucketCount={bucketImages?.length || 0}
            onOpenBucketPicker={() => setShowBucketModal(true)}
            {...getPhotoSectionProps(fields)}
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
            setFields(prev => ({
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
