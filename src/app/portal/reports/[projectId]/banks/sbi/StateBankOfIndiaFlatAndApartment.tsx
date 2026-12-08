'use client';

import { parseSafeFloat } from '@/lib/bank-input-constraints';
import { sanitizeFilenameCode } from '@/lib/utils';

import React, { useState, useEffect, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { saveReportDraft, submitReportForVerification } from '@/app/actions/project';
import { BankConfig } from '@/lib/bank-fields';
import { BankReportBuilderProps } from '../../BankReportBuilder';
import {
  getEarliestFieldVisit,
  BankReportHeader,
  Section,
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
  SignatureStampControl,
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  DocumentsProvidedCheckboxGroup,
  UnitInput,
  SelectWithCustom,
  YearInput,
  BaseDateInput,
  resolveReportService,
  resolveReportSubject,
  resolveInitialPurposeValue,
} from '../BaseBankReportComponents';
import { formatIndianCurrency, rupeesInWords } from '@/lib/numberToWords';
import { Lock } from 'lucide-react';
import { PDFSBIRenderer } from '@/lib/banks/pdf-sbi-flat-and-apartment-renderer';

// ─── PrefillField component with Edit Toggle & Hover Tooltip ────────────────
const PrefillField = ({
  label,
  value,
  onChange,
  tooltip,
  isReadOnly,
  type = 'text',
  fallbackValue,
  options,
  customInputProps: _customInputProps,
  hideEditToggle = false,
  rows = 3
}: any) => {
  const [isEdit, setIsEdit] = useState(false);

  React.useEffect(() => {
    if (!isEdit && fallbackValue !== undefined && value !== fallbackValue) {
      onChange(fallbackValue);
    }
  }, [isEdit, fallbackValue, value, onChange]);

  const handleToggle = () => setIsEdit(!isEdit);
  const displayValue = isEdit ? (value || '') : (fallbackValue !== undefined ? (fallbackValue || '') : (value || ''));

  const labelWithToggle = (
    <div className="flex justify-between items-center w-full">
      <div className="flex-1 flex items-center pr-4 font-semibold text-xs text-slate-700">{label}</div>
      {!hideEditToggle && (
        <div className="flex items-center gap-2">
          <span className={`text-[10px] font-bold uppercase ${isEdit ? 'text-emerald-700' : 'text-gray-400'}`}>
            {isEdit ? 'Edit On' : 'Edit Off'}
          </span>
          <button
            type="button"
            onClick={handleToggle}
            disabled={isReadOnly}
            className={`relative inline-flex h-4 w-8 items-center rounded-full transition-colors duration-200 focus:outline-none ${isEdit ? 'bg-emerald-500' : 'bg-gray-300'} ${isReadOnly ? 'opacity-50 cursor-not-allowed' : ''}`}
          >
            <span className={`inline-block h-3 w-3 transform rounded-full bg-white transition-transform duration-200 shadow ${isEdit ? 'translate-x-4' : 'translate-x-1'}`} />
          </button>
        </div>
      )}
    </div>
  );

  return (
    <Field label={labelWithToggle}>
      <div className="relative mt-1">
        {type === 'textarea' ? (
          <textarea
            className={`${inputCls} text-justify pr-8 ${!isEdit ? 'bg-gray-100 cursor-not-allowed text-gray-700' : 'bg-white'}`}
            value={displayValue}
            onChange={e => onChange(e.target.value)}
            disabled={isReadOnly || !isEdit}
            rows={rows}
          />
        ) : type === 'select' ? (
          <select
            className={`${inputCls} pr-8 ${!isEdit ? 'bg-gray-100 cursor-not-allowed text-gray-700' : 'bg-white'}`}
            value={displayValue}
            onChange={e => onChange(e.target.value)}
            disabled={isReadOnly || !isEdit}
          >
            {options?.map((opt: any, i: number) => <option key={i} value={opt.value}>{opt.label}</option>)}
          </select>
        ) : type === 'date' ? (
          <BaseDateInput
            className={!isEdit ? 'bg-gray-100 cursor-not-allowed text-gray-700' : 'bg-white'}
            value={displayValue}
            onChange={onChange}
            disabled={isReadOnly || !isEdit}
          />
        ) : (
          <input
            type={type === 'number' ? 'number' : 'text'}
            className={`${inputCls} pr-8 ${!isEdit ? 'bg-gray-100 cursor-not-allowed text-gray-700' : 'bg-white'}`}
            value={displayValue}
            onChange={e => onChange(e.target.value)}
            disabled={isReadOnly || !isEdit}
          />
        )}
        {!isEdit && (
          <div className="absolute inset-y-0 right-0 flex items-center pr-3 group cursor-help" title={tooltip}>
            <Lock className="w-4 h-4 text-gray-400 group-hover:text-gray-600" />
          </div>
        )}
      </div>
    </Field>
  );
};

export const SBI_CONFIG: BankConfig = {
  bankId: 'STATE BANK OF INDIA-SBI',
  subTemplateId: 'Flat & Apartment',
  displayName: 'State Bank of India (SBI) — Flat & Apartment',
  defaultValues: {},
  getPDFRenderer: (data: any, projectCode?: string) => {
    return new PDFSBIRenderer(data, projectCode);
  },
};

export interface SBIProps extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
}

export default function StateBankOfIndiaFlatAndApartment({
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
}: SBIProps) {
  const router = useRouter();
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';
  const earliestVisit = useMemo(() => getEarliestFieldVisit(bucketImages, prefill), [bucketImages, prefill]);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);

  // ── Initial State with Pure Project Prefill & Dual Mode Support ──
  const initialFields = useMemo(() => {
    const saved = rawInitialFields || initialData?.reportData || {};
    const pf = (prefill || {}) as any;
    const derivedSubjectPurpose = resolveInitialPurposeValue(
      saved.sbiFlatPurposeOfValuation !== undefined ? saved.sbiFlatPurposeOfValuation : saved.purposeOfValuation,
      pf,
      saved
    );

    return {
      // Mode: Strictly FLAT for Flat & Apartment builder
      propertyValuationType: 'FLAT',
      clientType: saved.clientType || 'organisation',
      organisationTemplate: saved.organisationTemplate || 'STATE BANK OF INDIA-SBI',
      organisationSubTemplate: saved.organisationSubTemplate || 'Flat & Apartment',
      institutionCategory: saved.institutionCategory || 'Bank & FIS',
      serviceType: resolveReportService(pf, saved),
      subjectType: resolveReportSubject(pf, saved),

      // Header Address
      toAuthority: saved.toAuthority !== undefined ? saved.toAuthority : 'THE ASST. GENERAL MANAGER,',
      bankName: saved.bankName !== undefined ? saved.bankName : (pf.bankName || 'STATE BANK OF INDIA,'),
      rboOffice: saved.rboOffice !== undefined ? saved.rboOffice : '',
      branchAddress: saved.branchAddress !== undefined ? saved.branchAddress : '',
      districtState: saved.districtState !== undefined ? saved.districtState : '',

      // Metadata
      refNo: saved.refNo || projectCode || '',
      reportDate: saved.reportDate || pf.reportDate || (earliestVisit ? formatReportDate(earliestVisit.date) : ''),
      borrowerName: saved.borrowerName || pf.customerName || pf.applicantName || '',

      // ── SECTION I. GENERAL DEFAULTS ──
      // 1. Purpose for which the valuation is made
      sbiFlatPurposeOfValuation: derivedSubjectPurpose,
      purposeOfValuation: saved.purposeOfValuation !== undefined ? saved.purposeOfValuation : derivedSubjectPurpose,

      // 2. a) Date of inspection & 2. b) Date on which the valuation is made
      sbiFlatInspectionDate: saved.sbiFlatInspectionDate !== undefined ? saved.sbiFlatInspectionDate : (saved.inspectionDate || pf.inspectionDate || (earliestVisit ? formatReportDate(earliestVisit.date) : '')),
      inspectionDate: saved.inspectionDate || saved.sbiFlatInspectionDate || pf.inspectionDate || (earliestVisit ? formatReportDate(earliestVisit.date) : ''),
      sbiFlatValuationDate: saved.sbiFlatValuationDate !== undefined ? saved.sbiFlatValuationDate : (saved.valuationDate || saved.reportDate || pf.reportDate || (earliestVisit ? formatReportDate(earliestVisit.date) : '')),
      valuationDate: saved.valuationDate || saved.sbiFlatValuationDate || pf.reportDate || (earliestVisit ? formatReportDate(earliestVisit.date) : ''),

      // 3. List of documents produced for perusal [i), ii), iii)]
      sbiFlatDocumentsProduced: Array.isArray(saved.sbiFlatDocumentsProduced) && saved.sbiFlatDocumentsProduced.length > 0
        ? saved.sbiFlatDocumentsProduced
        : (Array.isArray(saved.documentsProduced) && saved.documentsProduced.length > 0 ? saved.documentsProduced : ['Sale Deed', 'Approved Building Plan', 'Record of Rights (Patta)']),
      documentsProduced: Array.isArray(saved.documentsProduced) && saved.documentsProduced.length > 0
        ? saved.documentsProduced
        : (Array.isArray(saved.sbiFlatDocumentsProduced) && saved.sbiFlatDocumentsProduced.length > 0 ? saved.sbiFlatDocumentsProduced : ['Sale Deed', 'Approved Building Plan', 'Record of Rights (Patta)']),

      // 4. Name of the Owner and his / their address (es) with Phone no.
      sbiFlatOwnerNameAndAddress: saved.sbiFlatOwnerNameAndAddress !== undefined ? saved.sbiFlatOwnerNameAndAddress : (saved.ownerNameAndAddress || (pf.propertyOwner ? `${pf.propertyOwner}, At: ${pf.propertyAddress || ''}${pf.customerPhone ? `, Ph: ${pf.customerPhone}` : ''}` : '')),
      ownerNameAndAddress: saved.ownerNameAndAddress !== undefined ? saved.ownerNameAndAddress : (saved.sbiFlatOwnerNameAndAddress || (pf.propertyOwner ? `${pf.propertyOwner}, At: ${pf.propertyAddress || ''}${pf.customerPhone ? `, Ph: ${pf.customerPhone}` : ''}` : '')),

      // 5. Brief description of the property
      sbiFlatPropertyDescription: saved.sbiFlatPropertyDescription !== undefined ? saved.sbiFlatPropertyDescription : (saved.propertyDescription || pf.propertyAddress || ''),
      propertyDescription: saved.propertyDescription !== undefined ? saved.propertyDescription : (saved.sbiFlatPropertyDescription || pf.propertyAddress || ''),

      // 6. Location of property (Plot No., Door No., T.S. No., Ward, District)
      sbiFlatPlotNo: saved.sbiFlatPlotNo !== undefined ? saved.sbiFlatPlotNo : (saved.plotNo || pf.plotNo || ''),
      plotNo: saved.plotNo !== undefined ? saved.plotNo : (saved.sbiFlatPlotNo || pf.plotNo || ''),
      sbiFlatDoorNo: saved.sbiFlatDoorNo !== undefined ? saved.sbiFlatDoorNo : (saved.doorNo || ''),
      doorNo: saved.doorNo !== undefined ? saved.doorNo : (saved.sbiFlatDoorNo || ''),
      sbiFlatTsNo: saved.sbiFlatTsNo !== undefined ? saved.sbiFlatTsNo : (saved.tsNoVillage || pf.mouza || ''),
      tsNoVillage: saved.tsNoVillage !== undefined ? saved.tsNoVillage : (saved.sbiFlatTsNo || pf.mouza || ''),
      sbiFlatWard: saved.sbiFlatWard !== undefined ? saved.sbiFlatWard : (saved.wardTaluka || ''),
      wardTaluka: saved.wardTaluka !== undefined ? saved.wardTaluka : (saved.sbiFlatWard || ''),
      sbiFlatDistrict: saved.sbiFlatDistrict !== undefined ? saved.sbiFlatDistrict : (saved.mandalDistrict || pf.district || ''),
      mandalDistrict: saved.mandalDistrict !== undefined ? saved.mandalDistrict : (saved.sbiFlatDistrict || pf.district || ''),

      // 7. Postal address of the property
      sbiFlatPostalAddress: saved.sbiFlatPostalAddress !== undefined ? saved.sbiFlatPostalAddress : (saved.postalAddress || pf.propertyAddress || ''),
      postalAddress: saved.postalAddress !== undefined ? saved.postalAddress : (saved.sbiFlatPostalAddress || pf.propertyAddress || ''),

      // 8. City / Town (Residential/Commercial/Industrial Area)
      sbiFlatCityTownType: saved.sbiFlatCityTownType !== undefined ? saved.sbiFlatCityTownType : (saved.residentialArea || 'Residential Area'),
      cityTown: saved.cityTown !== undefined ? saved.cityTown : '',
      residentialArea: saved.residentialArea !== undefined ? saved.residentialArea : '',
      commercialArea: saved.commercialArea !== undefined ? saved.commercialArea : '',
      industrialArea: saved.industrialArea !== undefined ? saved.industrialArea : '',

      // 9. Classification of the area (High/Middle/Poor, Urban/Semi Urban/Rural)
      sbiFlatClassOfLocality: saved.sbiFlatClassOfLocality !== undefined ? saved.sbiFlatClassOfLocality : (saved.classificationHighMiddlePoor || 'Middle Class'),
      classificationHighMiddlePoor: saved.classificationHighMiddlePoor !== undefined ? saved.classificationHighMiddlePoor : 'Middle Class',
      sbiFlatUrbanRural: saved.sbiFlatUrbanRural !== undefined ? saved.sbiFlatUrbanRural : (saved.classificationUrbanRural || 'Urban Area'),
      classificationUrbanRural: saved.classificationUrbanRural !== undefined ? saved.classificationUrbanRural : 'Urban Area',

      // 10 Coming under Corporation limit/ Village Panchayat / Municipality
      sbiFlatLocalBodyLimit: saved.sbiFlatLocalBodyLimit !== undefined ? saved.sbiFlatLocalBodyLimit : (saved.localBodyLimit || ''),
      localBodyLimit: saved.localBodyLimit !== undefined ? saved.localBodyLimit : (saved.sbiFlatLocalBodyLimit || ''),

      // 11 Whether covered under any State / Central Govt. enactments
      sbiFlatGovtEnactmentsCovered: saved.sbiFlatGovtEnactmentsCovered !== undefined ? saved.sbiFlatGovtEnactmentsCovered : (saved.govtEnactmentsCovered === 'Yes' || saved.govtEnactmentsCovered === true),
      sbiFlatGovtEnactmentsDetails: saved.sbiFlatGovtEnactmentsDetails || '',
      govtEnactmentsCovered: saved.govtEnactmentsCovered !== undefined ? saved.govtEnactmentsCovered : '',

      // 12 In case it is an agricultural land, any conversion to house site plots is contemplated
      sbiFlatAgriculturalConversion: saved.sbiFlatAgriculturalConversion !== undefined ? saved.sbiFlatAgriculturalConversion : (saved.agriculturalConversion || ''),
      agriculturalConversion: saved.agriculturalConversion !== undefined ? saved.agriculturalConversion : (saved.sbiFlatAgriculturalConversion || ''),

      // 13. Boundaries of the property (East, West, North, South)
      sbiFlatBoundaryEastDoc: saved.sbiFlatBoundaryEastDoc !== undefined ? saved.sbiFlatBoundaryEastDoc : (saved.boundaryEastDocument || pf.boundaryEast || ''),
      sbiFlatBoundaryEastVerif: saved.sbiFlatBoundaryEastVerif !== undefined ? saved.sbiFlatBoundaryEastVerif : (saved.boundaryEastVerification || pf.boundaryEast || ''),
      boundaryEastDocument: saved.boundaryEastDocument !== undefined ? saved.boundaryEastDocument : (pf.boundaryEast || ''),
      boundaryEastVerification: saved.boundaryEastVerification !== undefined ? saved.boundaryEastVerification : (pf.boundaryEast || ''),

      sbiFlatBoundaryWestDoc: saved.sbiFlatBoundaryWestDoc !== undefined ? saved.sbiFlatBoundaryWestDoc : (saved.boundaryWestDocument || pf.boundaryWest || ''),
      sbiFlatBoundaryWestVerif: saved.sbiFlatBoundaryWestVerif !== undefined ? saved.sbiFlatBoundaryWestVerif : (saved.boundaryWestVerification || pf.boundaryWest || ''),
      boundaryWestDocument: saved.boundaryWestDocument !== undefined ? saved.boundaryWestDocument : (pf.boundaryWest || ''),
      boundaryWestVerification: saved.boundaryWestVerification !== undefined ? saved.boundaryWestVerification : (pf.boundaryWest || ''),

      sbiFlatBoundaryNorthDoc: saved.sbiFlatBoundaryNorthDoc !== undefined ? saved.sbiFlatBoundaryNorthDoc : (saved.boundaryNorthDocument || pf.boundaryNorth || ''),
      sbiFlatBoundaryNorthVerif: saved.sbiFlatBoundaryNorthVerif !== undefined ? saved.sbiFlatBoundaryNorthVerif : (saved.boundaryNorthVerification || pf.boundaryNorth || ''),
      boundaryNorthDocument: saved.boundaryNorthDocument !== undefined ? saved.boundaryNorthDocument : (pf.boundaryNorth || ''),
      boundaryNorthVerification: saved.boundaryNorthVerification !== undefined ? saved.boundaryNorthVerification : (pf.boundaryNorth || ''),

      sbiFlatBoundarySouthDoc: saved.sbiFlatBoundarySouthDoc !== undefined ? saved.sbiFlatBoundarySouthDoc : (saved.boundarySouthDocument || pf.boundarySouth || ''),
      sbiFlatBoundarySouthVerif: saved.sbiFlatBoundarySouthVerif !== undefined ? saved.sbiFlatBoundarySouthVerif : (saved.boundarySouthVerification || pf.boundarySouth || ''),
      boundarySouthDocument: saved.boundarySouthDocument !== undefined ? saved.boundarySouthDocument : (pf.boundarySouth || ''),
      boundarySouthVerification: saved.boundarySouthVerification !== undefined ? saved.boundarySouthVerification : (pf.boundarySouth || ''),

      // 14.1 Dimensions of the site (East, West, North, South)
      sbiFlatDimEastDeed: saved.sbiFlatDimEastDeed !== undefined ? saved.sbiFlatDimEastDeed : (saved.dimensionEastDeed || ''),
      sbiFlatDimEastActual: saved.sbiFlatDimEastActual !== undefined ? saved.sbiFlatDimEastActual : (saved.dimensionEastActual || ''),
      dimensionEastDeed: saved.dimensionEastDeed !== undefined ? saved.dimensionEastDeed : '',
      dimensionEastActual: saved.dimensionEastActual !== undefined ? saved.dimensionEastActual : '',

      sbiFlatDimWestDeed: saved.sbiFlatDimWestDeed !== undefined ? saved.sbiFlatDimWestDeed : (saved.dimensionWestDeed || ''),
      sbiFlatDimWestActual: saved.sbiFlatDimWestActual !== undefined ? saved.sbiFlatDimWestActual : (saved.dimensionWestActual || ''),
      dimensionWestDeed: saved.dimensionWestDeed !== undefined ? saved.dimensionWestDeed : '',
      dimensionWestActual: saved.dimensionWestActual !== undefined ? saved.dimensionWestActual : '',

      sbiFlatDimNorthDeed: saved.sbiFlatDimNorthDeed !== undefined ? saved.sbiFlatDimNorthDeed : (saved.dimensionNorthDeed || ''),
      sbiFlatDimNorthActual: saved.sbiFlatDimNorthActual !== undefined ? saved.sbiFlatDimNorthActual : (saved.dimensionNorthActual || ''),
      dimensionNorthDeed: saved.dimensionNorthDeed !== undefined ? saved.dimensionNorthDeed : '',
      dimensionNorthActual: saved.dimensionNorthActual !== undefined ? saved.dimensionNorthActual : '',

      sbiFlatDimSouthDeed: saved.sbiFlatDimSouthDeed !== undefined ? saved.sbiFlatDimSouthDeed : (saved.dimensionSouthDeed || ''),
      sbiFlatDimSouthActual: saved.sbiFlatDimSouthActual !== undefined ? saved.sbiFlatDimSouthActual : (saved.dimensionSouthActual || ''),
      dimensionSouthDeed: saved.dimensionSouthDeed !== undefined ? saved.dimensionSouthDeed : '',
      dimensionSouthActual: saved.dimensionSouthActual !== undefined ? saved.dimensionSouthActual : '',

      // 14.2 Latitude, Longitude and Coordinates of the site
      sbiFlatLatitude: saved.sbiFlatLatitude !== undefined ? saved.sbiFlatLatitude : (saved.latitude || pf.latitude || ''),
      latitude: saved.latitude !== undefined ? saved.latitude : (pf.latitude || ''),
      sbiFlatLongitude: saved.sbiFlatLongitude !== undefined ? saved.sbiFlatLongitude : (saved.longitude || pf.longitude || ''),
      longitude: saved.longitude !== undefined ? saved.longitude : (pf.longitude || ''),
      sbiFlatCoordinates: saved.sbiFlatCoordinates !== undefined ? saved.sbiFlatCoordinates : (saved.coordinatesText || ''),
      coordinatesText: saved.coordinatesText !== undefined ? saved.coordinatesText : '',

      // 15 Extent of the site of the Project
      sbiFlatExtentOfSiteProject: saved.sbiFlatExtentOfSiteProject !== undefined ? saved.sbiFlatExtentOfSiteProject : (saved.extentOfProjectSite || ''),
      extentOfProjectSite: saved.extentOfProjectSite !== undefined ? saved.extentOfProjectSite : '',

      // 16 Extent of the site considered for valuation
      sbiFlatExtentOfSiteValuation: saved.sbiFlatExtentOfSiteValuation !== undefined ? saved.sbiFlatExtentOfSiteValuation : (saved.extentConsideredValuation || ''),
      extentConsideredValuation: saved.extentConsideredValuation !== undefined ? saved.extentConsideredValuation : '',

      // 17 Whether occupied by the owner / tenant?
      sbiFlatOccupancyStatus: saved.sbiFlatOccupancyStatus !== undefined ? saved.sbiFlatOccupancyStatus : (saved.occupancyStatusOwnerTenant || 'Self Occupied by Owner'),
      occupancyStatusOwnerTenant: saved.occupancyStatusOwnerTenant !== undefined ? saved.occupancyStatusOwnerTenant : 'Self Occupied by Owner',

      // 18 Date of issue and validity of layout of approved map / plan
      sbiFlatApprovedPlanDateValidity: saved.sbiFlatApprovedPlanDateValidity !== undefined ? saved.sbiFlatApprovedPlanDateValidity : (saved.approvedPlanValidity || ''),
      approvedPlanValidity: saved.approvedPlanValidity !== undefined ? saved.approvedPlanValidity : '',

      // 19 Approved map / plan issuing authority
      sbiFlatApprovedPlanAuthority: saved.sbiFlatApprovedPlanAuthority !== undefined ? saved.sbiFlatApprovedPlanAuthority : (saved.approvedPlanAuthority || ''),
      approvedPlanAuthority: saved.approvedPlanAuthority !== undefined ? saved.approvedPlanAuthority : '',

      // 20 Whether genuineness or authenticity of approved map / plan is verified
      sbiFlatPlanAuthenticityVerified: saved.sbiFlatPlanAuthenticityVerified !== undefined ? saved.sbiFlatPlanAuthenticityVerified : true,
      approvedPlanAuthenticity: saved.approvedPlanAuthenticity !== undefined ? saved.approvedPlanAuthenticity : 'Yes, Verified from the authenticated authority',

      // 21 Any other comments by our empanelled valuers on authentic of approved plan
      sbiFlatValuerCommentsOnPlan: saved.sbiFlatValuerCommentsOnPlan !== undefined ? saved.sbiFlatValuerCommentsOnPlan : (saved.valuerCommentsOnPlan || ''),
      valuerCommentsOnPlan: saved.valuerCommentsOnPlan !== undefined ? saved.valuerCommentsOnPlan : '',

      // ── FLAT SPECIFIC DEFAULTS & SECTION II. APARTMENT BUILDING ──
      natureOfApartment: saved.natureOfApartment !== undefined ? saved.natureOfApartment : '',
      aptLocationTsNo: saved.aptLocationTsNo !== undefined ? saved.aptLocationTsNo : '',
      aptLocationBlockNo: saved.aptLocationBlockNo !== undefined ? saved.aptLocationBlockNo : '',
      aptLocationWardNo: saved.aptLocationWardNo !== undefined ? saved.aptLocationWardNo : '',
      aptLocationVillageCorp: saved.aptLocationVillageCorp !== undefined ? saved.aptLocationVillageCorp : '',
      aptLocationDoorRoadPin: saved.aptLocationDoorRoadPin !== undefined ? saved.aptLocationDoorRoadPin : '',
      localityDescription: saved.localityDescription !== undefined ? saved.localityDescription : 'Residential',
      yearOfConstruction: saved.yearOfConstruction !== undefined ? saved.yearOfConstruction : '',
      numberOfFloors: saved.numberOfFloors !== undefined ? saved.numberOfFloors : '',
      typeOfStructure: saved.typeOfStructure !== undefined ? saved.typeOfStructure : 'RCC Frame Structure',
      dwellingUnitsCount: saved.dwellingUnitsCount !== undefined ? saved.dwellingUnitsCount : '',
      qualityOfConstruction: saved.qualityOfConstruction !== undefined ? saved.qualityOfConstruction : 'Good',
      appearanceOfBuilding: saved.appearanceOfBuilding !== undefined ? saved.appearanceOfBuilding : 'Good',
      maintenanceOfBuilding: saved.maintenanceOfBuilding !== undefined ? saved.maintenanceOfBuilding : 'Good',
      facilityLift: saved.facilityLift !== undefined ? saved.facilityLift : 'Yes',
      facilityWaterSupply: saved.facilityWaterSupply !== undefined ? saved.facilityWaterSupply : 'Yes',
      facilitySewerage: saved.facilitySewerage !== undefined ? saved.facilitySewerage : 'Yes',
      facilityCarParking: saved.facilityCarParking !== undefined ? saved.facilityCarParking : 'Covered parking',
      facilityCompoundWall: saved.facilityCompoundWall !== undefined ? saved.facilityCompoundWall : 'Yes',
      facilityPavement: saved.facilityPavement !== undefined ? saved.facilityPavement : 'Yes',
      hasLift: saved.hasLift !== undefined ? saved.hasLift : true,
      hasWaterSupply: saved.hasWaterSupply !== undefined ? saved.hasWaterSupply : true,
      hasSewerage: saved.hasSewerage !== undefined ? saved.hasSewerage : true,
      hasCarParking: saved.hasCarParking !== undefined ? saved.hasCarParking : true,
      hasCompoundWall: saved.hasCompoundWall !== undefined ? saved.hasCompoundWall : true,
      hasPavement: saved.hasPavement !== undefined ? saved.hasPavement : true,

      sbiFlatNatureOfApartment: saved.sbiFlatNatureOfApartment !== undefined ? saved.sbiFlatNatureOfApartment : (saved.natureOfApartment || ''),
      sbiFlatLocalityDescription: saved.sbiFlatLocalityDescription !== undefined ? saved.sbiFlatLocalityDescription : (saved.localityDescription || 'Residential'),
      sbiFlatYearOfConstruction: saved.sbiFlatYearOfConstruction !== undefined ? saved.sbiFlatYearOfConstruction : (saved.yearOfConstruction || ''),
      sbiFlatNumberOfFloors: saved.sbiFlatNumberOfFloors !== undefined ? saved.sbiFlatNumberOfFloors : (saved.numberOfFloors || ''),
      sbiFlatTypeOfStructure: saved.sbiFlatTypeOfStructure !== undefined ? saved.sbiFlatTypeOfStructure : (saved.typeOfStructure || 'RCC Frame Structure'),
      sbiFlatDwellingUnitsCount: saved.sbiFlatDwellingUnitsCount !== undefined ? saved.sbiFlatDwellingUnitsCount : (saved.dwellingUnitsCount || ''),
      sbiFlatQualityOfConstruction: saved.sbiFlatQualityOfConstruction !== undefined ? saved.sbiFlatQualityOfConstruction : (saved.qualityOfConstruction || 'Good'),
      sbiFlatAppearanceOfBuilding: saved.sbiFlatAppearanceOfBuilding !== undefined ? saved.sbiFlatAppearanceOfBuilding : (saved.appearanceOfBuilding || 'Good'),
      sbiFlatMaintenanceOfBuilding: saved.sbiFlatMaintenanceOfBuilding !== undefined ? saved.sbiFlatMaintenanceOfBuilding : (saved.maintenanceOfBuilding || 'Good'),

      flatFloorNumber: saved.flatFloorNumber !== undefined ? saved.flatFloorNumber : '',
      flatDoorNumber: saved.flatDoorNumber !== undefined ? saved.flatDoorNumber : '',
      specRoof: saved.specRoof !== undefined ? saved.specRoof : '',
      specFlooring: saved.specFlooring !== undefined ? saved.specFlooring : '',
      specDoors: saved.specDoors !== undefined ? saved.specDoors : '',
      specWindows: saved.specWindows !== undefined ? saved.specWindows : '',
      specFittings: saved.specFittings !== undefined ? saved.specFittings : '',
      specFinishing: saved.specFinishing !== undefined ? saved.specFinishing : '',

      assessmentNumber: saved.assessmentNumber !== undefined ? saved.assessmentNumber : '',
      taxPaidName: saved.taxPaidName !== undefined ? saved.taxPaidName : '',
      taxAmount: saved.taxAmount !== undefined ? saved.taxAmount : '',
      electricityConnectionNo: saved.electricityConnectionNo !== undefined ? saved.electricityConnectionNo : '',
      meterCardName: saved.meterCardName !== undefined ? saved.meterCardName : '',
      flatMaintenanceCondition: saved.flatMaintenanceCondition !== undefined ? saved.flatMaintenanceCondition : 'Good',
      saleDeedExecutedName: saved.saleDeedExecutedName !== undefined ? saved.saleDeedExecutedName : '',
      undividedLandArea: saved.undividedLandArea !== undefined ? saved.undividedLandArea : '',
      superBuiltUpArea: saved.superBuiltUpArea !== undefined ? saved.superBuiltUpArea : '',
      floorSpaceIndex: saved.floorSpaceIndex !== undefined ? saved.floorSpaceIndex : '',
      carpetArea: saved.carpetArea !== undefined ? saved.carpetArea : '',
      poshClassMediumOrdinary: saved.poshClassMediumOrdinary !== undefined ? saved.poshClassMediumOrdinary : 'I Class',
      usageResidentialCommercial: saved.usageResidentialCommercial !== undefined ? saved.usageResidentialCommercial : 'Residential Purpose',
      flatOccupancyOwnerTenant: saved.flatOccupancyOwnerTenant !== undefined ? saved.flatOccupancyOwnerTenant : 'The Flat is occupied by Owner',
      monthlyRentIfRented: saved.monthlyRentIfRented !== undefined ? saved.monthlyRentIfRented : '',

      // Section 3 (III. FLAT) keys
      sbiFlatFloorNumber: saved.sbiFlatFloorNumber !== undefined ? saved.sbiFlatFloorNumber : (saved.flatFloorNumber || ''),
      sbiFlatDoorNumber: saved.sbiFlatDoorNumber !== undefined ? saved.sbiFlatDoorNumber : (saved.flatDoorNumber || ''),
      sbiFlatMaintenanceCondition: saved.sbiFlatMaintenanceCondition !== undefined ? saved.sbiFlatMaintenanceCondition : (saved.flatMaintenanceCondition || 'Good'),
      sbiFlatSaleDeedExecutedName: saved.sbiFlatSaleDeedExecutedName !== undefined ? saved.sbiFlatSaleDeedExecutedName : (saved.saleDeedExecutedName || ''),
      sbiFlatUndividedLandArea: saved.sbiFlatUndividedLandArea !== undefined ? saved.sbiFlatUndividedLandArea : (saved.undividedLandArea || ''),
      sbiFlatSuperBuiltUpArea: saved.sbiFlatSuperBuiltUpArea !== undefined ? saved.sbiFlatSuperBuiltUpArea : (saved.superBuiltUpArea || ''),
      sbiFlatFloorSpaceIndex: saved.sbiFlatFloorSpaceIndex !== undefined ? saved.sbiFlatFloorSpaceIndex : (saved.floorSpaceIndex || ''),
      sbiFlatCarpetArea: saved.sbiFlatCarpetArea !== undefined ? saved.sbiFlatCarpetArea : (saved.carpetArea || ''),
      sbiFlatPoshClassMediumOrdinary: saved.sbiFlatPoshClassMediumOrdinary !== undefined ? saved.sbiFlatPoshClassMediumOrdinary : (saved.poshClassMediumOrdinary || 'I Class'),
      sbiFlatUsageResidentialCommercial: saved.sbiFlatUsageResidentialCommercial !== undefined ? saved.sbiFlatUsageResidentialCommercial : (saved.usageResidentialCommercial || 'Residential Purpose'),
      sbiFlatOccupancyOwnerTenant: saved.sbiFlatOccupancyOwnerTenant !== undefined ? saved.sbiFlatOccupancyOwnerTenant : (saved.flatOccupancyOwnerTenant || 'The Flat is occupied by Owner'),
      sbiFlatMonthlyRentIfRented: saved.sbiFlatMonthlyRentIfRented !== undefined ? saved.sbiFlatMonthlyRentIfRented : (saved.monthlyRentIfRented || ''),

      marketabilityRating: saved.marketabilityRating !== undefined ? saved.marketabilityRating : 'Good',
      factorsFavoringPotentialValue: saved.factorsFavoringPotentialValue !== undefined ? saved.factorsFavoringPotentialValue : '',
      negativeFactorsObserved: saved.negativeFactorsObserved !== undefined ? saved.negativeFactorsObserved : '',
      sbiFlatMarketabilityRating: saved.sbiFlatMarketabilityRating !== undefined ? saved.sbiFlatMarketabilityRating : (saved.marketabilityRating || 'Good'),
      sbiFlatFactorsFavoringPotentialValue: saved.sbiFlatFactorsFavoringPotentialValue !== undefined ? saved.sbiFlatFactorsFavoringPotentialValue : (saved.factorsFavoringPotentialValue || ''),
      sbiFlatNegativeFactorsObserved: saved.sbiFlatNegativeFactorsObserved !== undefined ? saved.sbiFlatNegativeFactorsObserved : (saved.negativeFactorsObserved || ''),

      comparableSaleInstancesRate: saved.comparableSaleInstancesRate !== undefined ? saved.comparableSaleInstancesRate : '',
      adoptedBasicCompositeRate: saved.adoptedBasicCompositeRate !== undefined ? saved.adoptedBasicCompositeRate : '',
      rateBreakupBuildingServices: saved.rateBreakupBuildingServices !== undefined ? saved.rateBreakupBuildingServices : '',
      rateBreakupLandOthers: saved.rateBreakupLandOthers !== undefined ? saved.rateBreakupLandOthers : '',
      guidelineRateLandText: saved.guidelineRateLandText !== undefined ? saved.guidelineRateLandText : '',
      sbiFlatComparableSaleInstancesRate: saved.sbiFlatComparableSaleInstancesRate !== undefined ? saved.sbiFlatComparableSaleInstancesRate : (saved.comparableSaleInstancesRate || ''),
      sbiFlatAdoptedBasicCompositeRate: saved.sbiFlatAdoptedBasicCompositeRate !== undefined ? saved.sbiFlatAdoptedBasicCompositeRate : (saved.adoptedBasicCompositeRate || ''),
      sbiFlatRateBreakupBuildingServices: saved.sbiFlatRateBreakupBuildingServices !== undefined ? saved.sbiFlatRateBreakupBuildingServices : (saved.rateBreakupBuildingServices || ''),
      sbiFlatRateBreakupLandOthers: saved.sbiFlatRateBreakupLandOthers !== undefined ? saved.sbiFlatRateBreakupLandOthers : (saved.rateBreakupLandOthers || ''),
      sbiFlatGuidelineRateLandText: saved.sbiFlatGuidelineRateLandText !== undefined ? saved.sbiFlatGuidelineRateLandText : (saved.guidelineRateLandText || ''),

      depreciatedBuildingRateAnnualFormula: saved.depreciatedBuildingRateAnnualFormula !== undefined ? saved.depreciatedBuildingRateAnnualFormula : '',
      replacementCostOfFlat: saved.replacementCostOfFlat !== undefined ? saved.replacementCostOfFlat : '',
      buildingAge: saved.buildingAge !== undefined ? saved.buildingAge : '',
      buildingLife: saved.buildingLife !== undefined ? saved.buildingLife : '',
      depreciationSalvagePercentage: saved.depreciationSalvagePercentage !== undefined ? saved.depreciationSalvagePercentage : '',
      depreciationRatio: saved.depreciationRatio !== undefined ? saved.depreciationRatio : '',

      finalDepreciatedBuildingRate: saved.finalDepreciatedBuildingRate !== undefined ? saved.finalDepreciatedBuildingRate : '',
      finalRateLandOther: saved.finalRateLandOther !== undefined ? saved.finalRateLandOther : '',
      finalTotalCompositeRate: saved.finalTotalCompositeRate !== undefined ? saved.finalTotalCompositeRate : '',
      sbiFlatDepreciatedBuildingRate: saved.sbiFlatDepreciatedBuildingRate !== undefined ? saved.sbiFlatDepreciatedBuildingRate : (saved.depreciatedBuildingRate || saved.finalDepreciatedBuildingRate || ''),
      sbiFlatReplacementCostOfFlat: saved.sbiFlatReplacementCostOfFlat !== undefined ? saved.sbiFlatReplacementCostOfFlat : (saved.replacementCostOfFlat || ''),
      sbiFlatBuildingAge: saved.sbiFlatBuildingAge !== undefined ? saved.sbiFlatBuildingAge : (saved.buildingAge || ''),
      sbiFlatBuildingLife: saved.sbiFlatBuildingLife !== undefined ? saved.sbiFlatBuildingLife : (saved.buildingLife || ''),
      sbiFlatSalvagePct: saved.sbiFlatSalvagePct !== undefined ? saved.sbiFlatSalvagePct : (saved.salvagePct !== undefined ? saved.salvagePct : '10'),
      salvagePct: saved.salvagePct !== undefined ? saved.salvagePct : (saved.sbiFlatSalvagePct !== undefined ? saved.sbiFlatSalvagePct : '10'),
      sbiFlatDepreciationSalvagePercentage: saved.sbiFlatDepreciationSalvagePercentage !== undefined ? saved.sbiFlatDepreciationSalvagePercentage : (saved.depreciationSalvagePercentage || ''),
      sbiFlatDepreciationRatio: saved.sbiFlatDepreciationRatio !== undefined ? saved.sbiFlatDepreciationRatio : (saved.depreciationRatio || ''),
      sbiFlatTotalCompositeRateArrived: saved.sbiFlatTotalCompositeRateArrived !== undefined ? saved.sbiFlatTotalCompositeRateArrived : (saved.totalCompositeRateArrived || ''),
      sbiFlatFinalDepreciatedBuildingRate: saved.sbiFlatFinalDepreciatedBuildingRate !== undefined ? saved.sbiFlatFinalDepreciatedBuildingRate : (saved.finalDepreciatedBuildingRate || ''),
      sbiFlatFinalRateLandOther: saved.sbiFlatFinalRateLandOther !== undefined ? saved.sbiFlatFinalRateLandOther : (saved.finalRateLandOther || ''),
      sbiFlatFinalTotalCompositeRate: saved.sbiFlatFinalTotalCompositeRate !== undefined ? saved.sbiFlatFinalTotalCompositeRate : (saved.finalTotalCompositeRate || ''),
      sbiFlatRemarks: saved.sbiFlatRemarks !== undefined ? saved.sbiFlatRemarks : (saved.remarksText || ''),
      sbiFlatFinalAppraisalText: saved.sbiFlatFinalAppraisalText !== undefined ? saved.sbiFlatFinalAppraisalText : (saved.finalAppraisalText || ''),
      particularsItems: saved.particularsItems || [],

      // Section 8: TOTAL ABSTRACT & BRANCH MANAGER VERIFICATION & DECLARATION FROM VALUERS
      sbiFlatBmRemarks: saved.sbiFlatBmRemarks !== undefined ? saved.sbiFlatBmRemarks : (saved.sbiFlatRemarks || saved.remarksText || ''),
      sbiFlatBmFinalAppraisalText: saved.sbiFlatBmFinalAppraisalText !== undefined ? saved.sbiFlatBmFinalAppraisalText : (saved.sbiFlatFinalAppraisalText || saved.finalAppraisalText || ''),
      sbiFlatValuerSignPlace: saved.sbiFlatValuerSignPlace !== undefined ? saved.sbiFlatValuerSignPlace : (saved.signaturePlace || 'Bhubaneswar'),
      sbiFlatValuerSignDate: saved.sbiFlatValuerSignDate !== undefined ? saved.sbiFlatValuerSignDate : (saved.signatureDate || pf.reportDate || ''),
      sbiFlatBmVerificationStatement: saved.sbiFlatBmVerificationStatement !== undefined ? saved.sbiFlatBmVerificationStatement : (saved.bmVerificationStatement || ''),
      sbiFlatBmSignDate: saved.sbiFlatBmSignDate !== undefined ? saved.sbiFlatBmSignDate : (saved.bmSignatureDate || ''),
      sbiValuerDeclarations: saved.sbiValuerDeclarations || {},
      sbiDeclarationSignDate: saved.sbiDeclarationSignDate !== undefined ? saved.sbiDeclarationSignDate : (saved.signatureDate || pf.reportDate || ''),
      sbiDeclarationSignPlace: saved.sbiDeclarationSignPlace !== undefined ? saved.sbiDeclarationSignPlace : (saved.signaturePlace || 'Bhubaneswar'),

      // Section 9: VALUATION PARTICULARS, CODE OF CONDUCT & JUSTIFICATION
      sbiParticularsPurposeAppointing: saved.sbiParticularsPurposeAppointing !== undefined ? saved.sbiParticularsPurposeAppointing : (derivedSubjectPurpose ? `${derivedSubjectPurpose}. The Manager of above said bank is the Appointing authority.` : ''),
      sbiCodeOfConductChecks: saved.sbiCodeOfConductChecks || {},
      sbiConductSignDate: saved.sbiConductSignDate !== undefined ? saved.sbiConductSignDate : (saved.signatureDate || pf.reportDate || ''),
      sbiConductSignPlace: saved.sbiConductSignPlace !== undefined ? saved.sbiConductSignPlace : (saved.signaturePlace || 'Bhubaneswar'),
      sbiJustificationBankAddress: saved.sbiJustificationBankAddress !== undefined ? saved.sbiJustificationBankAddress : '',
      sbiJustificationSubject: saved.sbiJustificationSubject !== undefined ? saved.sbiJustificationSubject : (saved.justificationLetterSubject || ''),
      sbiJustificationPropertyDesc: saved.sbiJustificationPropertyDesc !== undefined ? saved.sbiJustificationPropertyDesc : '',
      sbiJustificationStatement: saved.sbiJustificationStatement !== undefined ? saved.sbiJustificationStatement : (saved.justificationLetterBody || ''),
      sbiJustificationSignDate: saved.sbiJustificationSignDate !== undefined ? saved.sbiJustificationSignDate : (saved.signatureDate || pf.reportDate || ''),
      sbiJustificationSignPlace: saved.sbiJustificationSignPlace !== undefined ? saved.sbiJustificationSignPlace : (saved.signaturePlace || 'Bhubaneswar'),

      // Flat breakdown
      valFlatPresentValue: saved.valFlatPresentValue !== undefined ? saved.valFlatPresentValue : '',
      valCarParking: saved.valCarParking !== undefined ? saved.valCarParking : '',
      valWardrobes: saved.valWardrobes !== undefined ? saved.valWardrobes : '',
      valModularKitchen: saved.valModularKitchen !== undefined ? saved.valModularKitchen : '',
      valCupboard: saved.valCupboard !== undefined ? saved.valCupboard : '',
      valInteriorDecorations: saved.valInteriorDecorations !== undefined ? saved.valInteriorDecorations : '',
      valElectricityDeposits: saved.valElectricityDeposits !== undefined ? saved.valElectricityDeposits : '',
      valExtraGrillCollapsible: saved.valExtraGrillCollapsible !== undefined ? saved.valExtraGrillCollapsible : '',
      valPotentialValue: saved.valPotentialValue !== undefined ? saved.valPotentialValue : '',
      valOthers: saved.valOthers !== undefined ? saved.valOthers : '',
      valTotalEstimated: saved.valTotalEstimated !== undefined ? saved.valTotalEstimated : '',

      // ── LAND & BUILDING SPECIFIC FIELDS ──
      siteClassificationLocality: saved.siteClassificationLocality || '',
      siteDevelopmentSurrounding: saved.siteDevelopmentSurrounding || '',
      siteFloodingPossibility: saved.siteFloodingPossibility || '',
      siteCivicAmenities: saved.siteCivicAmenities || '',
      siteTopographicalLevel: saved.siteTopographicalLevel || '',
      siteShapeOfLand: saved.siteShapeOfLand || '',
      siteTypePutUse: saved.siteTypePutUse || '',
      siteUsageRestriction: saved.siteUsageRestriction || '',
      siteTownPlanningApproved: saved.siteTownPlanningApproved || '',
      siteCornerOrIntermittent: saved.siteCornerOrIntermittent || '',
      siteRoadFacilities: saved.siteRoadFacilities || '',
      siteRoadTypeAvailable: saved.siteRoadTypeAvailable || '',
      siteRoadWidth: saved.siteRoadWidth || '',
      siteLandLocked: saved.siteLandLocked || '',
      siteWaterPotentiality: saved.siteWaterPotentiality || '',
      siteUndergroundSewerage: saved.siteUndergroundSewerage || '',
      sitePowerSupply: saved.sitePowerSupply || '',
      siteAdvantage: saved.siteAdvantage || '',
      siteSpecialRemarksCRZ: saved.siteSpecialRemarksCRZ || '',

      landSizeNorthSouth: saved.landSizeNorthSouth || '',
      landSizeEastWest: saved.landSizeEastWest || '',
      landTotalExtent: saved.landTotalExtent || '',
      landPrevailingMarketRate: saved.landPrevailingMarketRate || '',
      landGuidelineRate: saved.landGuidelineRate || '',
      landAdoptedRate: saved.landAdoptedRate || '',
      landEstimatedMarketValue: saved.landEstimatedMarketValue || '',

      bldgType: saved.bldgType || '',
      bldgTypeConstruction: saved.bldgTypeConstruction || '',
      bldgYearConstruction: saved.bldgYearConstruction || '',
      bldgNumberFloorsHeight: saved.bldgNumberFloorsHeight || '',
      bldgPlinthActualText: saved.bldgPlinthActualText || '',
      bldgConditionExterior: saved.bldgConditionExterior || '',
      bldgConditionInterior: saved.bldgConditionInterior || '',
      bldgApprovedPlanDateValidity: saved.bldgApprovedPlanDateValidity || '',
      bldgApprovedPlanAuthority: saved.bldgApprovedPlanAuthority || '',
      bldgApprovedPlanGenuineness: saved.bldgApprovedPlanGenuineness || '',
      bldgValuerCommentsPlan: saved.bldgValuerCommentsPlan || '',
      bldgAge: saved.bldgAge || '',
      bldgResidualLife: saved.bldgResidualLife || '',

      // Land & Bldg Abstract Matrix
      abstractGovtLand: saved.abstractGovtLand || '',
      abstractMarketLand: saved.abstractMarketLand || '',
      abstractRealizableLand: saved.abstractRealizableLand || '',
      abstractDistressLand: saved.abstractDistressLand || '',
      abstractGovtBldg: saved.abstractGovtBldg || '',
      abstractMarketBldg: saved.abstractMarketBldg || '',
      abstractRealizableBldg: saved.abstractRealizableBldg || '',
      abstractDistressBldg: saved.abstractDistressBldg || '',
      abstractGovtTotal: saved.abstractGovtTotal || '',
      abstractMarketTotal: saved.abstractMarketTotal || '',
      abstractRealizableTotal: saved.abstractRealizableTotal || '',
      abstractDistressTotal: saved.abstractDistressTotal || '',

      // Shared Total Abstract
      abstractGovtValueLand: saved.abstractGovtValueLand !== undefined ? saved.abstractGovtValueLand : '',
      abstractMarketValue: saved.abstractMarketValue !== undefined ? saved.abstractMarketValue : '',
      abstractRealizablePct: saved.abstractRealizablePct !== undefined ? saved.abstractRealizablePct : '95',
      abstractRealizableValue: saved.abstractRealizableValue !== undefined ? saved.abstractRealizableValue : '',
      abstractDistressPct: saved.abstractDistressPct !== undefined ? saved.abstractDistressPct : '85',
      abstractDistressValue: saved.abstractDistressValue !== undefined ? saved.abstractDistressValue : '',
      abstractOrSayGovtLand: saved.abstractOrSayGovtLand !== undefined ? saved.abstractOrSayGovtLand : '',
      abstractOrSayMarket: saved.abstractOrSayMarket !== undefined ? saved.abstractOrSayMarket : '',
      abstractOrSayRealizable: saved.abstractOrSayRealizable !== undefined ? saved.abstractOrSayRealizable : '',
      abstractOrSayDistress: saved.abstractOrSayDistress !== undefined ? saved.abstractOrSayDistress : '',

      // Method of Valuation (Dual container)
      methodOfValuationProcedure: saved.methodOfValuationProcedure || '',
      methodOfValuationText: saved.methodOfValuationText || '',

      // Remarks & Opinions
      remarksText: saved.remarksText !== undefined ? saved.remarksText : '',
      opinionMarketValueWords: saved.opinionMarketValueWords !== undefined ? saved.opinionMarketValueWords : '',
      opinionRealizableValueWords: saved.opinionRealizableValueWords !== undefined ? saved.opinionRealizableValueWords : '',
      opinionGovtLandValueWords: saved.opinionGovtLandValueWords !== undefined ? saved.opinionGovtLandValueWords : '',
      opinionDistressValueWords: saved.opinionDistressValueWords !== undefined ? saved.opinionDistressValueWords : '',

      valuerName: saved.valuerName !== undefined ? saved.valuerName : 'Er. Satyajit Mohanty',
      valuerFatherName: saved.valuerFatherName !== undefined ? saved.valuerFatherName : 'Mr. Nityananda Mohanty',
      valuerPan: saved.valuerPan !== undefined ? saved.valuerPan : 'AONPM6997B',
      signaturePlace: saved.signaturePlace !== undefined ? saved.signaturePlace : 'Bhubaneswar',
      signatureDate: saved.signatureDate !== undefined ? saved.signatureDate : (pf.reportDate || (earliestVisit ? formatReportDate(earliestVisit.date) : '')),

      // Enclosures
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

  // ── Auto-Calculate Rates & Valuation Totals ──
  useEffect(() => {
    if (fields.propertyValuationType === 'LAND_AND_BUILDING') {
      const landMkt = parseNum(fields.abstractMarketLand);
      const bldgMkt = parseNum(fields.abstractMarketBldg);
      const totalMkt = landMkt + bldgMkt;

      const rPct = parsePct(fields.abstractRealizablePct, 100);
      const dPct = parsePct(fields.abstractDistressPct, 100);

      const realTotal = Math.round((totalMkt * rPct) / 100);
      const distTotal = Math.round((totalMkt * dPct) / 100);

      setFields((prev: any) => ({
        ...prev,
        abstractMarketTotal: totalMkt > 0 ? `Rs. ${formatIndianCurrency(totalMkt)}` : prev.abstractMarketTotal,
        abstractRealizableTotal: realTotal > 0 ? `Rs. ${formatIndianCurrency(realTotal)}` : prev.abstractRealizableTotal,
        abstractDistressTotal: distTotal > 0 ? `Rs. ${formatIndianCurrency(distTotal)}` : prev.abstractDistressTotal,
        opinionMarketValueWords: totalMkt > 0 ? rupeesInWords(totalMkt) : prev.opinionMarketValueWords,
        opinionRealizableValueWords: realTotal > 0 ? rupeesInWords(realTotal) : prev.opinionRealizableValueWords,
        opinionDistressValueWords: distTotal > 0 ? rupeesInWords(distTotal) : prev.opinionDistressValueWords,
      }));
    } else {
      const sba = parseNum(fields.superBuiltUpArea);
      const bldgRate = parseNum(fields.finalDepreciatedBuildingRate);
      const landRate = parseNum(fields.finalRateLandOther);
      const compRate = Math.round((bldgRate + landRate) * 100) / 100;
      const flatVal = Math.round(sba * (compRate > 0 ? compRate : parseNum(fields.finalTotalCompositeRate)));

      const extraTotal =
        parseNum(fields.valCarParking) +
        parseNum(fields.valWardrobes) +
        parseNum(fields.valModularKitchen) +
        parseNum(fields.valCupboard) +
        parseNum(fields.valInteriorDecorations) +
        parseNum(fields.valElectricityDeposits) +
        parseNum(fields.valExtraGrillCollapsible) +
        parseNum(fields.valPotentialValue) +
        parseNum(fields.valOthers);

      const totalEst = flatVal + extraTotal;
      const rPct = fields.abstractRealizablePct === '' ? 0 : parsePct(fields.abstractRealizablePct, 95);
      const dPct = fields.abstractDistressPct === '' ? 0 : parsePct(fields.abstractDistressPct, 85);

      const realVal = Math.round((totalEst * rPct) / 100);
      const distVal = Math.round((totalEst * dPct) / 100);

      setFields((prev: any) => ({
        ...prev,
        finalTotalCompositeRate: prev.finalTotalCompositeRate || (compRate > 0 ? `Rs. ${compRate}` : ''),
        valFlatPresentValue: prev.valFlatPresentValue || (flatVal > 0 ? `Rs. ${formatIndianCurrency(flatVal)}` : ''),
        valTotalEstimated: prev.valTotalEstimated || (totalEst > 0 ? `Rs. ${formatIndianCurrency(totalEst)}` : ''),
        abstractMarketValue: prev.abstractMarketValue || (totalEst > 0 ? `Rs. ${formatIndianCurrency(totalEst)}` : ''),
        abstractRealizableValue: realVal > 0 ? `Rs. ${formatIndianCurrency(realVal)}` : '',
        abstractDistressValue: distVal > 0 ? `Rs. ${formatIndianCurrency(distVal)}` : '',
        opinionMarketValueWords: prev.opinionMarketValueWords || (totalEst > 0 ? rupeesInWords(totalEst) : ''),
        opinionRealizableValueWords: realVal > 0 ? rupeesInWords(realVal) : '',
        opinionDistressValueWords: distVal > 0 ? rupeesInWords(distVal) : '',
      }));
    }
  }, [
    fields.propertyValuationType,
    fields.superBuiltUpArea,
    fields.finalDepreciatedBuildingRate,
    fields.finalRateLandOther,
    fields.abstractMarketLand,
    fields.abstractMarketBldg,
    fields.abstractRealizablePct,
    fields.abstractDistressPct,
  ]);

  const handleSaveInternal = async () => {
    if (!projectId || isReadOnly) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveReportDraft(projectId, {
        ...fields,
        clientType: 'organisation',
        organisationTemplate: 'STATE BANK OF INDIA-SBI',
        organisationSubTemplate: 'Flat & Apartment',
        institutionCategory: 'Bank & FIS',
        propertyValuationType: 'FLAT',
        reportData: fields,
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (e: any) {
      console.error('Failed to save report draft', e);
      setSaveError(e?.message || 'Failed to save report draft.');
    } finally {
      setSaving(false);
    }
  };

  const handlePreviewPdfInternal = async () => {
    setSaveError(null);
    try {
      const renderer = new PDFSBIRenderer(fields, projectCode);
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      window.open(url, '_blank');
    } catch (e) {
      console.error('Error generating SBI PDF Preview:', e);
      setSaveError('Error generating PDF preview.');
    }
  };

  const handleDownloadPdfInternal = async () => {
    try {
      const renderer = new PDFSBIRenderer(fields, projectCode);
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`SBI_Flat_And_Apartment_${projectCode || projectId}`)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Error generating SBI PDF:', e);
    }
  };

  const handleSubmitInternal = async () => {
    if (!projectId || isReadOnly) return;
    if (!confirm('Are you sure you want to submit this report for manager verification?')) return;
    setSaving(true);
    setSaveError(null);
    try {
      await saveReportDraft(projectId, {
        ...fields,
        clientType: 'organisation',
        organisationTemplate: 'STATE BANK OF INDIA-SBI',
        organisationSubTemplate: 'Flat & Apartment',
        institutionCategory: 'Bank & FIS',
        propertyValuationType: 'FLAT',
        reportData: fields,
      });
      const res = await submitReportForVerification(projectId);
      if (res && 'error' in res && res.error) {
        setSaveError(`Failed to submit report: ${res.error}`);
      } else {
        setSaveSuccess(true);
        router.refresh();
      }
    } catch (e: any) {
      console.error('Failed to submit report', e);
      setSaveError(`Error submitting report: ${e?.message || e}`);
    } finally {
      setSaving(false);
    }
  };

  const pf = (prefill || {}) as any;

  const NAV_SECTIONS: NavItem[] = [
    { id: 'sbi-flat-general', title: 'General Details' },
    { id: 'sbi-flat-building', title: 'Apartment Building' },
    { id: 'sbi-flat-flat', title: 'Flat Specifications' },
    { id: 'sbi-flat-marketability', title: 'Marketability' },
    { id: 'sbi-flat-rate', title: 'Valuation & Rates' },
    { id: 'sbi-flat-composite-depreciation', title: 'Composite Depreciation' },
    { id: 'sbi-flat-abstract-declaration', title: 'Total Abstract & Declaration' },
    { id: 'sbi-flat-abstract-bm-verification', title: 'Total Abstract & Branch Manager Verification' },
    { id: 'sbi-flat-particulars-conduct-justification', title: 'Valuation Particulars & Conduct' },
    { id: 'section-documents', title: 'Documents' },
    { id: 'section-maps', title: 'Maps' },
    { id: 'section-photographs', title: 'Photographs' },
  ];

  // ── Auto-calculations for Section VI. COMPOSITE RATE ADOPTED AFTER DEPRECIATION ──
  const bldgServicesRate = parseNum(fields.sbiFlatRateBreakupBuildingServices || fields.rateBreakupBuildingServices || 2500);
  const landOthersRate = parseNum(fields.sbiFlatRateBreakupLandOthers || fields.rateBreakupLandOthers || 7500);
  const currentYear = new Date().getFullYear();
  const yearOfConst = parseNum(fields.sbiFlatYearOfConstruction || fields.yearOfConstruction || 0);
  const calcAge = yearOfConst > 0 && currentYear >= yearOfConst ? (currentYear - yearOfConst) : (parseNum(fields.sbiFlatBuildingAge || fields.buildingAge) || 10);
  const calcAgeStr = String(calcAge);
  const calcLife = parseNum(fields.sbiFlatBuildingLife || fields.buildingLife || 60);
  const salvagePctRaw = fields.sbiFlatSalvagePct !== undefined ? String(fields.sbiFlatSalvagePct).trim() : (fields.salvagePct !== undefined ? String(fields.salvagePct).trim() : '10');
  const salvagePctVal = salvagePctRaw === '' ? 0 : Math.min(100, Math.max(0, parseNum(salvagePctRaw)));
  const depreciableFactor = Math.max(0, (100 - salvagePctVal) / 100);
  const depPctFraction = calcLife > 0 ? (calcAge / calcLife) * depreciableFactor : 0.15;
  const depPctNumber = +(depPctFraction * 100).toFixed(2);
  const depPctStr = `${depPctNumber}%`;
  const depRatioVal = calcAge > 0 ? +(depPctNumber / calcAge).toFixed(2) : 1.5;
  const depRatioStr = `${depRatioVal}% Per Annum`;
  const replCostVal = Math.round(bldgServicesRate * depPctFraction);
  const replCostStr = String(replCostVal);
  const depBldgRateVal = Math.round(bldgServicesRate - replCostVal);
  const depBldgRateStr = String(depBldgRateVal);
  const totalCompositeVal = Math.round(depBldgRateVal + landOthersRate);
  const totalCompositeStr = String(totalCompositeVal);

  // ── Auto Appraisal Text & Compliance Grid for Section 7: TOTAL ABSTRACT & DECLARATION ──
  const specParts = [
    fields.sbiFlatDoorNo || fields.doorNo ? `Door / Flat No: ${fields.sbiFlatDoorNo || fields.doorNo}` : '',
    fields.sbiFlatFloorNumber || fields.flatFloorNumber ? `Floor: ${fields.sbiFlatFloorNumber || fields.flatFloorNumber}` : '',
    fields.sbiFlatApartmentName || fields.apartmentBuildingName ? `in ${fields.sbiFlatApartmentName || fields.apartmentBuildingName}` : '',
    fields.sbiFlatSuperBuiltUpArea || fields.superBuiltUpArea ? `having Super Built-up Area of ${fields.sbiFlatSuperBuiltUpArea || fields.superBuiltUpArea}` : '',
  ].filter(Boolean).join(', ');

  const marketValStr = fields.abstractOrSayMarket || fields.abstractMarketValue || '';
  const realizableValStr = fields.abstractOrSayRealizable || fields.abstractRealizableValue || '';
  const forcedSaleValStr = fields.abstractOrSayDistress || fields.abstractDistressValue || '';

  const autoAppraisalText = marketValStr
    ? `As a result of physical inspection, appraisal and analysis of ${specParts || 'the subject property'}, it is our considered opinion that the PRESENT MARKET VALUE of the property is ${marketValStr}.${realizableValStr ? ` The REALIZABLE VALUE is ${realizableValStr}` : ''}${forcedSaleValStr ? `${realizableValStr ? ' and' : ' The'} FORCED SALE VALUE is ${forcedSaleValStr}` : ''}.`
    : '';

  const activeSbiPurpose = (fields.sbiFlatPurposeOfValuation ?? fields.purposeOfValuation ?? '').trim();

  const COMPLIANCE_ITEMS = [
    {
      num: 1,
      title: '1. Background information of the asset being valued;',
      defaultComment: fields.propertyDescription || '',
    },
    {
      num: 2,
      title: '2. Purpose of valuation and appointing authority',
      defaultComment: activeSbiPurpose ? `${activeSbiPurpose}. The Manager of above said bank is the Appointing authority.` : '',
    },
    {
      num: 3,
      title: '3. Identity of the Valuers and any other experts involved in the valuation;',
      defaultComment: 'As it is a land & building valuation (We are authorized Valuers for L& B). So, there is no need to appoint an expert for this valuation.',
    },
    {
      num: 4,
      title: '4. Disclosure of Valuers interest or conflict, if any;',
      defaultComment: 'No such interest is involved',
    },
    {
      num: 5,
      title: '5. Date of appointment, valuation date and date of report;',
      defaultComment: `Date of Appointment: ${fields.inspectionDate || ''}\nValuation Date: ${fields.inspectionDate || ''}\nDate of Report: ${fields.reportDate || ''}`,
    },
    {
      num: 6,
      title: '6. Inspections and/or investigations undertaken;',
      defaultComment: 'We Identify the property by customer',
    },
    {
      num: 7,
      title: '7. Nature and sources of the information used or relied upon;',
      defaultComment: 'Market transaction values are collected from nearby Builder, Brokers, Local People regarding land value & cost of construction of the building has been derived on basis of CPWD/OPWD rate & Contractors information.',
    },
    {
      num: 8,
      title: '8. Procedures adopted in carrying out the valuation and valuation standards followed;',
      defaultComment: 'Land & Building Method. Land value arrived by comparing similar land parcels in that locality while building value arrived by cost incurred to construct a similar house as on date',
    },
    {
      num: 9,
      title: '9. Restrictions on use of the report, if any;',
      defaultComment: 'No such restrictions founds',
    },
    {
      num: 10,
      title: '10. Major factors that were taken into account during the valuation;',
      defaultComment: 'The identification of the property, topography, surrounding development, road development etc',
    },
    {
      num: 11,
      title: '11. Caveats, limitations and disclaimers to the extent they explain or elucidate the limitations faced by valuers, which shall not be for the purpose of limiting his responsibility for the valuation report.',
      defaultComment: 'No such Caveats and limitation.',
    },
  ];

  const handleParticularsChange = (index: number, val: string) => {
    const current = Array.isArray(fields.particularsItems) ? [...fields.particularsItems] : [];
    current[index] = val;
    handleChange('particularsItems', current);
  };

  const getParticularsVal = (index: number, fallback: string) => {
    if (fields.particularsItems && fields.particularsItems[index] !== undefined && fields.particularsItems[index] !== '') {
      return fields.particularsItems[index];
    }
    return fallback;
  };

  // ── Section 8: TOTAL ABSTRACT & BRANCH MANAGER VERIFICATION & DECLARATIONS ──
  const bmInspDate = fields.bmInspectionDate || fields.sbiFlatInspectionDate || fields.inspectionDate || '';
  const autoBmVerificationStatement = bmInspDate && marketValStr
    ? `The undersigned has inspected the property detailed in the Valuation Report on dated ${bmInspDate}. We are satisfied that the fair and reasonable market value of the property is ${marketValStr}.`
    : '';

  const DECLARATION_STATEMENTS: { id: string; text: string }[] = [
    { id: 'a', text: 'I am citizen of India.' },
    { id: 'b', text: 'I will not undertake valuation of any assets in which I have a direct or indirect interest or become so interested at any time during a period of three years prior to my appointments as valuer or three years after the valuation of assets was conducted by me.' },
    { id: 'c', text: `The information furnished in my valuation report${fields.reportDate ? ` dated ${fields.reportDate}` : ''} is true & correct to the best of my knowledge & belief & I have made an impartial & true valuation of the property.` },
    { id: 'd', text: `I have personally inspected the property${fields.inspectionDate ? ` on ${fields.inspectionDate}` : ''} & I have valued the property which is identified by customer. The work is not sub-contracted to any other valuer & carried out by myself.` },
    { id: 'e', text: 'Valuation report is submitted in the format as prescribed by the bank.' },
    { id: 'f', text: 'I have not been depanelled by any other bank and in case any such depanelment by other banks during my empanelment with you, I will inform you within three days of such depanelment.' },
    { id: 'g', text: 'I have not been removed from service earlier.' },
    { id: 'h', text: 'I have not been convicted of any offence & sentenced to a term of imprisonment.' },
    { id: 'i', text: 'I have not been declared to be unsound mind.' },
    { id: 'j', text: 'I have not been found guilty of misconduct in my professional capacity.' },
    { id: 'k', text: 'I am not an undischarged bankrupt, or have not applied to be adjudicated as a bankrupt.' },
    { id: 'l', text: 'I have not undischarged insolvent.' },
    { id: 'm', text: 'I have not been levied a penalty under section 271J of Income-Tax Act, 1961 (43 of 1961) and time limit for filing appeal before commissioner of Income Tax (Appeals) or Income-Tax Appellate Tribunal, as the case may be has expired, or such penalty has been confirmed by Income-Tax Appellate Tribunal, and five years have not elapsed after levy of such penalty.' },
    { id: 'n', text: 'I have not been convicted of an offence connected with any proceeding under the Income-Tax Act 1961, wealth Tax Act 1957 or Gift Tax Act 1958.' },
    { id: 'o', text: `My PAN Card number as applicable is ${fields.valuerPan || 'AONPM6997B'}.` },
    { id: 'p', text: 'I undertake to keep you informed of any events or happenings which would make me ineligible for empanelment as a valuer.' },
    { id: 'q', text: 'I have not concealed or suppressed any material information, facts and records and I have made a complete and full disclosure.' },
    { id: 'r', text: 'I have read the hand book on policy, standards & procedure for real Estate valuation, 2011 of the IBA & this report is in conformity to the "Standards" enshrined for valuation in the part -B of the above handbook to the best of my knowledge.' },
    { id: 's', text: 'I have read the International Valuation Standards (IVS) & the report submitted to the Bank for the respective asset class is in conformity to the "Standards" enshrined for valuation in the IVS in "General Standards" & "Asset Standards" as applicable.' },
    { id: 't', text: 'I abide by the Model Code of Conduct for empanelment of valuer in the Bank.' },
    { id: 'u', text: 'I am registered under Section 34 AB of the Wealth Tax Act, 1957.' },
    { id: 'v', text: 'I am valuer registered with Insolvency & Bankruptcy Board of India (IBBI)' },
    { id: 'w', text: "My CIBIL Score and credit worthiness is as per Bank's guidelines." },
    { id: 'x', text: 'I am the authorized official of the firm who is competent to sign this valuation report' },
    { id: 'y', text: 'I will undertake the valuation work on receipt of letter of Engagement generated from the System. (i.e. LLMS/LOS) only' },
    { id: 'z', text: 'Further, I hereby provide the following information.' },
  ];

  const valuerDeclarationsMap = fields.sbiValuerDeclarations || {};
  const isStatementChecked = (id: string) => valuerDeclarationsMap[id] !== false;
  const allDeclarationsChecked = DECLARATION_STATEMENTS.every(s => isStatementChecked(s.id));

  const handleToggleAllDeclarations = () => {
    const nextVal = !allDeclarationsChecked;
    const nextMap: Record<string, boolean> = {};
    DECLARATION_STATEMENTS.forEach(s => {
      nextMap[s.id] = nextVal;
    });
    handleChange('sbiValuerDeclarations', nextMap);
  };

  const handleToggleStatement = (id: string, checked: boolean) => {
    handleChange('sbiValuerDeclarations', { ...valuerDeclarationsMap, [id]: checked });
  };

  const autoDatesParticulars = `Date of Appointment: ${fields.sbiFlatInspectionDate || fields.inspectionDate || ''}\nValuation Date: ${fields.sbiFlatInspectionDate || fields.inspectionDate || ''}\nDate of Report: ${fields.reportDate || fields.valuationDate || ''}`;

  const CODE_OF_CONDUCT_POINTS = [
    { num: 1, text: 'A Valuer shall, in the conduct of his/its business, follow high standards of integrity and fairness in all his/its dealings with his/its clients and other Valuers.' },
    { num: 2, text: 'A Valuer shall maintain integrity by being honest, straightforward, and forthright in all professional relationships.' },
    { num: 3, text: 'A Valuer shall endeavor to ensure that he/it provides true and adequate information and shall not misrepresent any facts or situations.' },
    { num: 4, text: 'A Valuer shall refrain from being involved in any action that would bring disrepute to the profession.' },
    { num: 5, text: 'A Valuer shall keep public interest foremost while delivering his services.' },
    { num: 6, text: 'A Valuer shall render at all times high standards of service, exercise due diligence, ensure proper care and exercise independent professional judgment.' },
    { num: 7, text: 'A Valuer shall carry out professional services in accordance with the relevant technical and professional standards that may be specified from time to time.' },
    { num: 8, text: 'A Valuer shall continuously maintain professional knowledge and skill to provide competent professional service based on up-to-date developments in practice, prevailing regulations/guidelines and techniques.' },
    { num: 9, text: 'In the preparation of a valuation report, the Valuer shall not disclaim liability for his/its expertise or deny his/its duty of care, except to the extent that the assumptions are based on statements of fact provided by the company or its auditors or consultants or information available in public domain and not generated by the Valuer.' },
    { num: 10, text: 'A Valuer shall not carry out any instruction of the client insofar as they are incompatible with the requirements of integrity, objectivity and independence.' },
    { num: 11, text: 'A Valuer shall clearly state to his client the services that he would be competent to provide and the services for which he would be relying on other Valuers or professionals or for which the client can have a separate arrangement with other Valuers.' },
    { num: 12, text: 'A Valuer shall act with objectivity in his/its professional dealings by ensuring that his/its decisions are made without the presence of any bias, conflict of interest, coercion, or undue influence of any party, whether directly connected to the valuation assignment or not.' },
    { num: 13, text: 'A Valuer shall not take up an assignment if he/it or any of his/its relatives or associates is not independent in terms of association to the company.' },
    { num: 14, text: 'A Valuer shall maintain complete independence in his/its professional relationships and shall conduct the valuation independent of external influences.' },
    { num: 15, text: 'A Valuer shall wherever necessary disclose to the clients, possible sources of conflicts of duties and interests, while providing unbiased services.' },
    { num: 16, text: 'A Valuer shall not deal in securities of any subject company after any time when he/it first becomes aware of the possibility of his/its association with the valuation, and in accordance with the Securities and Exchange Board of India (Prohibition of Insider Trading) Regulations, 2015 or till the time the valuation report becomes public, whichever is earlier.' },
    { num: 17, text: 'A Valuer shall not indulge in "mandate snatching" or offering "convenience valuations" in order to cater to a company or client\'s needs.' },
    { num: 18, text: 'As an independent Valuer, the Valuer shall not charge success fee (Success fees may be defined as a compensation / incentive paid to any third party for successful closure of transaction. In this case, approval of credit proposals).' },
    { num: 19, text: 'In any fairness opinion or independent expert opinion submitted by a Valuer, if there has been a prior engagement in an unconnected transaction, the Valuer shall declare the association with the company during the last five years.' },
    { num: 20, text: 'A Valuer shall not use or divulge to other clients or any other party any confidential information about the subject company, which has come to his/its knowledge without proper and specific authority or unless there is a legal or professional right or duty to disclose.' },
    { num: 21, text: 'A Valuer shall ensure that he/it maintains written contemporaneous records for any decision taken, the reasons for taking the decision, and the information and evidence in support of such decision. This shall be maintained so as to sufficiently enable a reasonable person to take a view on the appropriateness of his/its decisions and actions.' },
    { num: 22, text: 'A Valuer shall appear, co-operate and be available for inspections and investigations carried out by the authority, any person authorized by the authority, the registered values\' organization with which he/it is registered or any other statutory regulatory body.' },
    { num: 23, text: 'A Valuer shall provide all information and records as may be required by the authority, the Tribunal, Appellate Tribunal, the registered valuers organization with which he/it is registered, or any other statutory regulatory body.' },
    { num: 24, text: 'A Valuer while respecting the confidentiality of information acquired during the course of performing professional services, shall maintain proper working papers for a period of three years or such longer period as required in its contract for a specific valuation, for production before a regulatory authority or for a peer review. In the event of a pending case before the Tribunal or Appellate Tribunal, the record shall be maintained till the disposal of the case.' },
    { num: 25, text: 'A Valuer or his/its relative shall not accept gifts or hospitality which undermines or affects his independence as a Valuer. Explanation — For the purposes of this code the term "relative" shall have the same meaning as Defined in clause (77) of Section 2 of the Companies Act, 2013 (18 of 2013).' },
    { num: 26, text: 'A Valuer shall not offer gifts or hospitality or a financial or any other advantage to a public servant or any other person with a view to obtain or retain work for himself/ itself, or to obtain or retain an advantage in the conduct of profession for himself/ itself.' },
    { num: 27, text: 'A Valuer shall provide services for remuneration which is charged in a transparent manner, is a reasonable reflection of the work necessarily and properly undertaken, and is not inconsistent with the applicable rules.' },
    { num: 28, text: 'A Valuer shall not accept any fees or charges other than those which are disclosed in a written contract with the person to whom he would be rendering service.' },
    { num: 29, text: 'A Valuer shall refrain from accepting too many assignments, if he/it is unlikely to be able to devote adequate time to each of his/its assignments.' },
    { num: 30, text: 'A Valuer shall not conduct business which in the opinion of the authority or the registered Valuer organization discredits the profession.' },
  ];

  const conductChecksMap = fields.sbiCodeOfConductChecks || {};
  const isConductChecked = (num: number) => conductChecksMap[num] !== false;
  const allConductChecked = CODE_OF_CONDUCT_POINTS.every(p => isConductChecked(p.num));

  const handleToggleAllConduct = () => {
    const nextVal = !allConductChecked;
    const nextMap: Record<number, boolean> = {};
    CODE_OF_CONDUCT_POINTS.forEach(p => {
      nextMap[p.num] = nextVal;
    });
    handleChange('sbiCodeOfConductChecks', nextMap);
  };

  const handleToggleConduct = (num: number, checked: boolean) => {
    handleChange('sbiCodeOfConductChecks', { ...conductChecksMap, [num]: checked });
  };

  const fallbackBankAddressBlock = `TO,\nTHE ASST. GENERAL MANAGER,\n${fields.bankName || 'STATE BANK OF INDIA,'}${fields.rboOffice || fields.branchAddress ? `\n${fields.rboOffice || fields.branchAddress}` : ''}`;
  const ownerNameStr = fields.saleDeedExecutedName || fields.borrowerName || fields.sbiFlatSaleDeedExecutedName || '';
  const autoJustificationSub = ownerNameStr ? `Sub: - Justification of valuation Report of ${ownerNameStr}.` : 'Sub: - Justification of valuation Report.';
  const autoPropertyDescBlock = `The subject property bearing Khata No:${fields.khataNo || fields.sbiFlatKhataNo || ''}, Flat No: ${fields.flatDoorNumber || fields.sbiFlatDoorNumber || ''} in name & style Apartment "${fields.apartmentBuildingName || fields.sbiFlatApartmentName || ''}" having Super Built up Area: ${fields.superBuiltUpArea || fields.sbiFlatSuperBuiltUpArea || ''} Sq.ft. in Mouza: ${fields.mouza || fields.sbiFlatMouza || ''}, Ps- ${fields.policeStation || fields.sbiFlatPoliceStation || ''}, Ts: ${fields.tahasil || fields.sbiFlatTahasil || ''}, Dist-${fields.district || fields.sbiFlatDistrict || ''}, Odisha.`;

  return (
    <div className="space-y-6 pb-24 w-full">
      {/* ── Main Layout: Form (Left) & Floating Navigator (Right) ── */}
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_clamp(180px,15vw,220px)] gap-[clamp(0.75rem,1.5vw,1.25rem)] items-start w-full">
        {/* ── Left Form Column ── */}
        <div className="flex-1 min-w-0 space-y-6 w-full">
          {/* Universal Bank Report Header */}
          <BankReportHeader
            bankName="State Bank of India (SBI)"
            subclass={fields.organisationSubTemplate === 'ABOVE 5CR' ? 'Above 5CR' : undefined}
            serviceType={resolveReportService(prefill, fields)}
            subjectType={resolveReportSubject(prefill, fields)}
            layoutLabel="Flat / Apartment"
            prefill={prefill}
            clientType="organisation"
            category={fields.institutionCategory || 'Bank & FIS'}
            onResetWizard={onResetWizard}
            earliestVisit={earliestVisit}
            projectCode={projectCode}
            message={saveError ? { text: saveError, type: 'error' } : saveSuccess ? { text: 'Report saved / submitted successfully!', type: 'success' } : null}
            onDismissMessage={() => setSaveError(null)}
          />

{/* ── Section 1: General Details ── */}
      <Section id="sbi-flat-general" title="General Details" number={1} defaultOpen={true}>
        <div style={{ backgroundColor: '#e3f2fd', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-blue-200">
          {/* Header Title inside light blue box */}
          <div className="border-b border-blue-300 pb-2 flex justify-between items-center">
            <h3 className="font-bold text-blue-900 text-sm uppercase tracking-wider">
              I. GENERAL PARTICULARS
            </h3>
            <span className="text-[11px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full border border-blue-200">
              Statutory Questionnaire
            </span>
          </div>

          {/* 1. Purpose for which the valuation is made */}
          <Field label="1. Purpose for which the valuation is made">
            <textarea
              className={`${inputCls} text-justify`}
              rows={2}
              value={fields.sbiFlatPurposeOfValuation ?? fields.purposeOfValuation ?? ''}
              onChange={(e) => {
                handleChange('sbiFlatPurposeOfValuation', e.target.value);
                handleChange('purposeOfValuation', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="Enter purpose of valuation..."
            />
          </Field>

          {/* 2. a) Date of inspection & 2. b) Date on which the valuation is made */}
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="2. a) Date of inspection">
              <BaseDateInput
                value={fields.sbiFlatInspectionDate || ''}
                onChange={(val) => {
                  handleChange('sbiFlatInspectionDate', val);
                  handleChange('inspectionDate', val);
                }}
                disabled={isReadOnly}
              />
            </Field>

            <PrefillField
              label="2. b) Date on which the valuation is made"
              type="date"
              value={fields.sbiFlatValuationDate}
              onChange={(val: string) => {
                handleChange('sbiFlatValuationDate', val);
                handleChange('valuationDate', val);
                handleChange('reportDate', val);
              }}
              isReadOnly={isReadOnly}
              tooltip='>>Prefill from section COVER PAGE, "DATE:"<<'
              fallbackValue={fields.valuationDate || fields.reportDate || pf.reportDate || ''}
            />
          </div>

          {/* 3. List of documents produced for perusal [i), ii), iii)] */}
          <Field label="3. List of documents produced for perusal [i), ii), iii)]" span={2}>
            <DocumentsProvidedCheckboxGroup
              value={fields.sbiFlatDocumentsProduced}
              onChange={(val) => {
                handleChange('sbiFlatDocumentsProduced', val);
                handleChange('documentsProduced', val);
              }}
              valueType="array"
              isReadOnly={isReadOnly}
            />
          </Field>

          {/* 4. Name of the Owner and his / their address (es) with Phone no. */}
          <PrefillField
            type="textarea"
            rows={2}
            label="4. Name of the Owner and his / their address (es) with Phone no."
            value={fields.sbiFlatOwnerNameAndAddress}
            onChange={(val: string) => {
              handleChange('sbiFlatOwnerNameAndAddress', val);
              handleChange('ownerNameAndAddress', val);
            }}
            isReadOnly={isReadOnly}
            tooltip='>>Prefill from section COVER PAGE, "NAME OF THE OWNER"<<'
            fallbackValue={fields.ownerNameAndAddress || (pf.propertyOwner ? `${pf.propertyOwner}, At: ${pf.propertyAddress || ''}${pf.customerPhone ? `, Ph: ${pf.customerPhone}` : ''}` : '')}
          />

          {/* 5. Brief description of the property */}
          <Field label="5. Brief description of the property">
            <textarea
              className={`${inputCls} text-justify`}
              rows={2}
              value={fields.sbiFlatPropertyDescription || ''}
              onChange={e => {
                handleChange('sbiFlatPropertyDescription', e.target.value);
                handleChange('propertyDescription', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="Brief description including leasehold / freehold status, unit location, etc."
            />
          </Field>

          {/* 6. Location of property (Plot No., Door No., T.S. No., Ward, District) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              6. Location of property (Plot No., Door No., T.S. No., Ward, District)
            </label>
            <div className="grid grid-cols-2 md:grid-cols-5 gap-3 bg-white/70 p-3 rounded-xl border border-blue-200">
              <Field label="Plot No. / Survey No.">
                <input
                  className={inputCls}
                  value={fields.sbiFlatPlotNo || ''}
                  onChange={e => {
                    handleChange('sbiFlatPlotNo', e.target.value);
                    handleChange('plotNo', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="Plot No."
                />
              </Field>
              <Field label="Door No.">
                <input
                  className={inputCls}
                  value={fields.sbiFlatDoorNo || ''}
                  onChange={e => {
                    handleChange('sbiFlatDoorNo', e.target.value);
                    handleChange('doorNo', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="Door No."
                />
              </Field>
              <Field label="T.S. No. / Village">
                <input
                  className={inputCls}
                  value={fields.sbiFlatTsNo || ''}
                  onChange={e => {
                    handleChange('sbiFlatTsNo', e.target.value);
                    handleChange('tsNoVillage', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="T.S. / Mouza"
                />
              </Field>
              <Field label="Ward / Taluka">
                <input
                  className={inputCls}
                  value={fields.sbiFlatWard || ''}
                  onChange={e => {
                    handleChange('sbiFlatWard', e.target.value);
                    handleChange('wardTaluka', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="Ward No."
                />
              </Field>
              <Field label="District">
                <input
                  className={inputCls}
                  value={fields.sbiFlatDistrict || ''}
                  onChange={e => {
                    handleChange('sbiFlatDistrict', e.target.value);
                    handleChange('mandalDistrict', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="District"
                />
              </Field>
            </div>
          </div>

          {/* 7. Postal address of the property */}
          <Field label="7. Postal address of the property">
            <textarea
              className={`${inputCls} text-justify`}
              rows={2}
              value={fields.sbiFlatPostalAddress || ''}
              onChange={e => {
                handleChange('sbiFlatPostalAddress', e.target.value);
                handleChange('postalAddress', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="Full postal address with PIN code..."
            />
          </Field>

          {/* 8. City / Town (Residential/Commercial/Industrial Area) */}
          <Field label="8. City / Town (Residential/Commercial/Industrial Area)">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 bg-white/70 p-3 rounded-xl border border-blue-200">
              {['Residential Area', 'Commercial Area', 'Industrial Area', 'Residential / Commercial Mix'].map((opt) => (
                <label key={opt} className="flex items-center gap-2 cursor-pointer text-xs font-medium text-slate-800">
                  <input
                    type="radio"
                    name="sbiFlatCityTownType"
                    value={opt}
                    checked={(fields.sbiFlatCityTownType || 'Residential Area') === opt}
                    onChange={e => {
                      handleChange('sbiFlatCityTownType', e.target.value);
                      handleChange('residentialArea', e.target.value === 'Residential Area' ? 'Residential Area' : 'Not Applicable');
                      handleChange('commercialArea', e.target.value === 'Commercial Area' ? 'Commercial Area' : 'Not Applicable');
                      handleChange('industrialArea', e.target.value === 'Industrial Area' ? 'Industrial Area' : 'Not Applicable');
                    }}
                    disabled={isReadOnly}
                    className="text-blue-600 focus:ring-blue-500 h-4 w-4"
                  />
                  <span>{opt}</span>
                </label>
              ))}
            </div>
          </Field>

          {/* 9. Classification of the area (High/Middle/Poor, Urban/Semi Urban/Rural) */}
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="9. i) Classification of Area (Income Class)">
              <select
                className={selectCls}
                value={fields.sbiFlatClassOfLocality || 'Middle Class'}
                onChange={e => {
                  handleChange('sbiFlatClassOfLocality', e.target.value);
                  handleChange('classificationHighMiddlePoor', e.target.value);
                }}
                disabled={isReadOnly}
              >
                <option value="High Class">High Class</option>
                <option value="Middle Class">Middle Class</option>
                <option value="Poor">Poor / Low Income</option>
              </select>
            </Field>

            <Field label="9. ii) Classification of Area (Urban / Rural)">
              <select
                className={selectCls}
                value={fields.sbiFlatUrbanRural || 'Urban Area'}
                onChange={e => {
                  handleChange('sbiFlatUrbanRural', e.target.value);
                  handleChange('classificationUrbanRural', e.target.value);
                }}
                disabled={isReadOnly}
              >
                <option value="Urban Area">Urban Area</option>
                <option value="Semi Urban Area">Semi Urban Area</option>
                <option value="Rural Area">Rural Area</option>
              </select>
            </Field>
          </div>

          {/* 10 Coming under Corporation limit/ Village Panchayat / Municipality */}
          <Field label="10 Coming under Corporation limit/ Village Panchayat / Municipality">
            <input
              type="text"
              className={inputCls}
              value={fields.sbiFlatLocalBodyLimit || ''}
              onChange={e => {
                handleChange('sbiFlatLocalBodyLimit', e.target.value);
                handleChange('localBodyLimit', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. Bhubaneswar Municipal Corporation limit"
            />
          </Field>

          {/* 11 Whether covered under any State / Central Govt. enactments */}
          <Field label="11 Whether covered under any State / Central Govt. enactments (e.g. Urban Land Ceiling Act, CRZ, etc.)">
            <div className="space-y-2 bg-white/70 p-3 rounded-xl border border-blue-200">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!fields.sbiFlatGovtEnactmentsCovered}
                  onChange={e => {
                    handleChange('sbiFlatGovtEnactmentsCovered', e.target.checked);
                    handleChange('govtEnactmentsCovered', e.target.checked ? 'Yes' : 'No');
                  }}
                  disabled={isReadOnly}
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                <span className="text-xs font-semibold text-slate-800">
                  Yes, covered under State / Central Govt. enactments
                </span>
              </label>
              {fields.sbiFlatGovtEnactmentsCovered && (
                <textarea
                  className={inputCls + ' text-justify mt-2'}
                  rows={2}
                  value={fields.sbiFlatGovtEnactmentsDetails || ''}
                  onChange={e => {
                    handleChange('sbiFlatGovtEnactmentsDetails', e.target.value);
                    handleChange('govtEnactmentsCovered', `Yes, ${e.target.value}`);
                  }}
                  disabled={isReadOnly}
                  placeholder="Provide specific enactment details (e.g. Urban Land Ceiling Act, CRZ, etc.)..."
                />
              )}
            </div>
          </Field>

          {/* 12 In case it is an agricultural land, any conversion to house site plots is contemplated */}
          <Field label="12 In case it is an agricultural land, any conversion to house site plots is contemplated">
            <input
              type="text"
              className={inputCls}
              value={fields.sbiFlatAgriculturalConversion || ''}
              onChange={e => {
                handleChange('sbiFlatAgriculturalConversion', e.target.value);
                handleChange('agriculturalConversion', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. Converted to Homestead (Gharabari) / Not Applicable"
            />
          </Field>

          {/* 13. Boundaries of the property (East, West, North, South) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              13. Boundaries of the property (East, West, North, South)
            </label>
            <div className="bg-white/70 p-3 rounded-xl border border-blue-200 space-y-3">
              <div className="grid grid-cols-12 gap-2 text-xs font-bold text-slate-700 pb-1 border-b border-blue-200">
                <span className="col-span-2">Direction</span>
                <span className="col-span-5">As per Deed / Document</span>
                <span className="col-span-5">Actual at Site / Physical Verification</span>
              </div>
              {[
                { dir: 'East', docKey: 'sbiFlatBoundaryEastDoc', verifKey: 'sbiFlatBoundaryEastVerif', stdDoc: 'boundaryEastDocument', stdVerif: 'boundaryEastVerification' },
                { dir: 'West', docKey: 'sbiFlatBoundaryWestDoc', verifKey: 'sbiFlatBoundaryWestVerif', stdDoc: 'boundaryWestDocument', stdVerif: 'boundaryWestVerification' },
                { dir: 'North', docKey: 'sbiFlatBoundaryNorthDoc', verifKey: 'sbiFlatBoundaryNorthVerif', stdDoc: 'boundaryNorthDocument', stdVerif: 'boundaryNorthVerification' },
                { dir: 'South', docKey: 'sbiFlatBoundarySouthDoc', verifKey: 'sbiFlatBoundarySouthVerif', stdDoc: 'boundarySouthDocument', stdVerif: 'boundarySouthVerification' },
              ].map(({ dir, docKey, verifKey, stdDoc, stdVerif }) => (
                <div key={dir} className="grid grid-cols-12 gap-2 items-center">
                  <span className="col-span-2 text-xs font-bold text-blue-950">{dir}</span>
                  <div className="col-span-5">
                    <textarea
                      rows={2}
                      className={inputCls + ' text-xs text-justify'}
                      value={fields[docKey] || ''}
                      onChange={e => {
                        handleChange(docKey, e.target.value);
                        handleChange(stdDoc, e.target.value);
                      }}
                      disabled={isReadOnly}
                      placeholder={`As per deed (${dir})`}
                    />
                  </div>
                  <div className="col-span-5">
                    <textarea
                      rows={2}
                      className={inputCls + ' text-xs text-justify'}
                      value={fields[verifKey] || ''}
                      onChange={e => {
                        handleChange(verifKey, e.target.value);
                        handleChange(stdVerif, e.target.value);
                      }}
                      disabled={isReadOnly}
                      placeholder={`Actual at site (${dir})`}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 14.1 Dimensions of the site (East, West, North, South) */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              14.1 Dimensions of the site (East, West, North, South)
            </label>
            <div className="bg-white/70 p-3 rounded-xl border border-blue-200 space-y-2">
              <div className="grid grid-cols-12 gap-2 text-xs font-bold text-slate-700 pb-1 border-b border-blue-200">
                <span className="col-span-2">Direction</span>
                <span className="col-span-5">As per Deed</span>
                <span className="col-span-5">Actual at Site</span>
              </div>
              {[
                { dir: 'East', deedKey: 'sbiFlatDimEastDeed', actKey: 'sbiFlatDimEastActual', stdDeed: 'dimensionEastDeed', stdAct: 'dimensionEastActual' },
                { dir: 'West', deedKey: 'sbiFlatDimWestDeed', actKey: 'sbiFlatDimWestActual', stdDeed: 'dimensionWestDeed', stdAct: 'dimensionWestActual' },
                { dir: 'North', deedKey: 'sbiFlatDimNorthDeed', actKey: 'sbiFlatDimNorthActual', stdDeed: 'dimensionNorthDeed', stdAct: 'dimensionNorthActual' },
                { dir: 'South', deedKey: 'sbiFlatDimSouthDeed', actKey: 'sbiFlatDimSouthActual', stdDeed: 'dimensionSouthDeed', stdAct: 'dimensionSouthActual' },
              ].map(({ dir, deedKey, actKey, stdDeed, stdAct }) => (
                <div key={dir} className="grid grid-cols-12 gap-2 items-center">
                  <span className="col-span-2 text-xs font-bold text-blue-950">{dir}</span>
                  <div className="col-span-5">
                    <input
                      type="text"
                      className={inputCls + ' text-xs'}
                      value={fields[deedKey] || ''}
                      onChange={e => {
                        handleChange(deedKey, e.target.value);
                        handleChange(stdDeed, e.target.value);
                      }}
                      disabled={isReadOnly}
                      placeholder="Deed dimension"
                    />
                  </div>
                  <div className="col-span-5">
                    <input
                      type="text"
                      className={inputCls + ' text-xs'}
                      value={fields[actKey] || ''}
                      onChange={e => {
                        handleChange(actKey, e.target.value);
                        handleChange(stdAct, e.target.value);
                      }}
                      disabled={isReadOnly}
                      placeholder="Actual dimension"
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* 14.2 Latitude, Longitude and Coordinates of the site */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              14.2 Latitude, Longitude and Coordinates of the site
            </label>
            <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white/70 p-3 rounded-xl border border-blue-200">
              <Field label="Latitude">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.sbiFlatLatitude || ''}
                  onChange={e => {
                    handleChange('sbiFlatLatitude', e.target.value);
                    handleChange('latitude', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="e.g. 20.2961° N"
                />
              </Field>
              <Field label="Longitude">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.sbiFlatLongitude || ''}
                  onChange={e => {
                    handleChange('sbiFlatLongitude', e.target.value);
                    handleChange('longitude', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="e.g. 85.8245° E"
                />
              </Field>
              <Field label="GPS Coordinates Reference">
                <input
                  type="text"
                  className={inputCls}
                  value={fields.sbiFlatCoordinates || ''}
                  onChange={e => {
                    handleChange('sbiFlatCoordinates', e.target.value);
                    handleChange('coordinatesText', e.target.value);
                  }}
                  disabled={isReadOnly}
                  placeholder="e.g. 20.2961, 85.8245"
                />
              </Field>
            </div>
          </div>

          {/* 15 Extent of the site of the Project & 16 Extent of the site considered for valuation */}
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="15 Extent of the site of the Project">
              <input
                type="text"
                className={inputCls}
                value={fields.sbiFlatExtentOfSiteProject || ''}
                onChange={e => {
                  handleChange('sbiFlatExtentOfSiteProject', e.target.value);
                  handleChange('extentOfProjectSite', e.target.value);
                }}
                disabled={isReadOnly}
              />
            </Field>

            <Field label="16 Extent of the site considered for valuation">
              <input
                type="text"
                className={inputCls}
                value={fields.sbiFlatExtentOfSiteValuation || ''}
                onChange={e => {
                  handleChange('sbiFlatExtentOfSiteValuation', e.target.value);
                  handleChange('extentConsideredValuation', e.target.value);
                }}
                disabled={isReadOnly}
              />
            </Field>
          </div>

          {/* 17 Whether occupied by the owner / tenant? */}
          <Field label="17 Whether occupied by the owner / tenant?">
            <select
              className={selectCls}
              value={fields.sbiFlatOccupancyStatus || 'Self Occupied by Owner'}
              onChange={e => {
                handleChange('sbiFlatOccupancyStatus', e.target.value);
                handleChange('occupancyStatusOwnerTenant', e.target.value);
              }}
              disabled={isReadOnly}
            >
              <option value="Self Occupied by Owner">Self Occupied by Owner</option>
              <option value="Occupied by Tenant">Occupied by Tenant</option>
              <option value="Vacant">Vacant</option>
              <option value="Under Construction">Under Construction</option>
              <option value="Partially Occupied by Owner & Tenant">Partially Occupied by Owner & Tenant</option>
            </select>
          </Field>

          {/* 18 Date of issue and validity of layout of approved map / plan & 19 Approved map / plan issuing authority */}
          <div className="grid md:grid-cols-2 gap-4">
            <Field label="18 Date of issue and validity of layout of approved map / plan">
              <input
                type="text"
                className={inputCls}
                value={fields.sbiFlatApprovedPlanDateValidity || ''}
                onChange={e => {
                  handleChange('sbiFlatApprovedPlanDateValidity', e.target.value);
                  handleChange('approvedPlanValidity', e.target.value);
                }}
                disabled={isReadOnly}
                placeholder="e.g. Letter No: 1245/BDA dtd 14.03.2023, Valid for 3 years"
              />
            </Field>

            <Field label="19 Approved map / plan issuing authority">
              <input
                type="text"
                className={inputCls}
                value={fields.sbiFlatApprovedPlanAuthority || ''}
                onChange={e => {
                  handleChange('sbiFlatApprovedPlanAuthority', e.target.value);
                  handleChange('approvedPlanAuthority', e.target.value);
                }}
                disabled={isReadOnly}
                placeholder="e.g. Bhubaneswar Development Authority (BDA)"
              />
            </Field>
          </div>

          {/* 20 Whether genuineness or authenticity of approved map / plan is verified */}
          <Field label="20 Whether genuineness or authenticity of approved map / plan is verified">
            <div className="bg-white/70 p-3 rounded-xl border border-blue-200">
              <label className="flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={!!fields.sbiFlatPlanAuthenticityVerified}
                  onChange={e => {
                    handleChange('sbiFlatPlanAuthenticityVerified', e.target.checked);
                    handleChange('approvedPlanAuthenticity', e.target.checked ? 'Yes, Verified from the authenticated authority' : 'No');
                  }}
                  disabled={isReadOnly}
                  className="w-4 h-4 text-blue-600 rounded border-gray-300 focus:ring-blue-500"
                />
                <span className="text-xs font-semibold text-slate-800">
                  {fields.sbiFlatPlanAuthenticityVerified ? 'Yes, verified from authentic authority' : 'No / Not Verified'}
                </span>
              </label>
            </div>
          </Field>

          {/* 21 Any other comments by our empanelled valuers on authentic of approved plan */}
          <Field label="21 Any other comments by our empanelled valuers on authentic of approved plan">
            <textarea
              className={`${inputCls} text-justify`}
              rows={2}
              value={fields.sbiFlatValuerCommentsOnPlan || ''}
              onChange={e => {
                handleChange('sbiFlatValuerCommentsOnPlan', e.target.value);
                handleChange('valuerCommentsOnPlan', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. The building construction is in conformity with the approved plan and statutory setback norms."
            />
          </Field>
        </div>
      </Section>

      {/* ── Section 2: Apartment Building ── */}
      <Section id="sbi-flat-building" title="Apartment Building" number={2} defaultOpen={true}>
        <div style={{ backgroundColor: '#e8f5e9', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-emerald-200">
          {/* Header Title inside light green box */}
          <div className="border-b border-emerald-300 pb-2 flex justify-between items-center">
            <h3 className="font-bold text-emerald-900 text-sm uppercase tracking-wider">
              II. APARTMENT BUILDING
            </h3>
            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
              Building Particulars & Facilities
            </span>
          </div>

          {/* 1. Nature of the Apartment */}
          <Field label="1. Nature of the Apartment">
            <input
              type="text"
              className={inputCls}
              value={fields.sbiFlatNatureOfApartment || fields.natureOfApartment || ''}
              onChange={e => {
                handleChange('sbiFlatNatureOfApartment', e.target.value);
                handleChange('natureOfApartment', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. Residential Apartment"
            />
          </Field>

          {/* 2. Location (T.S. No, Block No, Ward No, Village, Door No.) */}
          <Field label="2. Location (T.S. No, Block No, Ward No, Village, Door No.)">
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 bg-white/70 p-3.5 rounded-xl border border-emerald-200">
              <div>
                <label className="block text-[11px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                  T.S. No
                </label>
                <input
                  type="text"
                  className={inputCls}
                  value={fields.aptLocationTsNo || ''}
                  onChange={e => handleChange('aptLocationTsNo', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="T.S. No"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                  Block No
                </label>
                <input
                  type="text"
                  className={inputCls}
                  value={fields.aptLocationBlockNo || ''}
                  onChange={e => handleChange('aptLocationBlockNo', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="e.g. Tower-A"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                  Ward No
                </label>
                <input
                  type="text"
                  className={inputCls}
                  value={fields.aptLocationWardNo || ''}
                  onChange={e => handleChange('aptLocationWardNo', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Ward No"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                  Village / Municipality
                </label>
                <input
                  type="text"
                  className={inputCls}
                  value={fields.aptLocationVillageCorp || ''}
                  onChange={e => handleChange('aptLocationVillageCorp', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Village / Municipality"
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-emerald-900 uppercase tracking-wider mb-1">
                  Door No / Road / Pin
                </label>
                <input
                  type="text"
                  className={inputCls}
                  value={fields.aptLocationDoorRoadPin || ''}
                  onChange={e => handleChange('aptLocationDoorRoadPin', e.target.value)}
                  disabled={isReadOnly}
                  placeholder="Door No / Street"
                />
              </div>
            </div>
          </Field>

          {/* 3. Description of the locality Residential / Commercial / Mixed */}
          <Field label="3. Description of the locality Residential / Commercial / Mixed">
            <select
              className={selectCls}
              value={fields.sbiFlatLocalityDescription || fields.localityDescription || 'Residential'}
              onChange={e => {
                handleChange('sbiFlatLocalityDescription', e.target.value);
                handleChange('localityDescription', e.target.value);
              }}
              disabled={isReadOnly}
            >
              <option value="Residential">Residential</option>
              <option value="Commercial">Commercial</option>
              <option value="Mixed">Mixed</option>
              <option value="Industrial">Industrial</option>
              <option value="Residential cum Commercial">Residential cum Commercial</option>
            </select>
          </Field>

          {/* 4. Year of Construction, 5. Number of Floors, 6. Type of Structure, 7. Dwelling units */}
          <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
            <Field label="4. Year of Construction">
              <YearInput
                className={inputCls}
                value={fields.sbiFlatYearOfConstruction || fields.yearOfConstruction || ''}
                onChange={val => {
                  handleChange('sbiFlatYearOfConstruction', val);
                  handleChange('yearOfConstruction', val);
                }}
                naToggle
                disabled={isReadOnly}
                placeholder="e.g. 2010"
              />
            </Field>

            <Field label="5. Number of Floors">
              <input
                type="number"
                className={inputCls}
                value={fields.sbiFlatNumberOfFloors || fields.numberOfFloors || ''}
                onChange={e => {
                  handleChange('sbiFlatNumberOfFloors', e.target.value);
                  handleChange('numberOfFloors', e.target.value);
                }}
                disabled={isReadOnly}
                placeholder="e.g. 16"
              />
            </Field>

            <Field label="6. Type of Structure">
              <SelectWithCustom
                multiple
                className={selectCls}
                value={fields.sbiFlatTypeOfStructure || fields.typeOfStructure || 'RCC Frame Structure'}
                onChange={val => {
                  handleChange('sbiFlatTypeOfStructure', val);
                  handleChange('typeOfStructure', val);
                }}
                options={['RCC Frame Structure', 'Load Bearing Structure', 'Steel Frame Structure', 'Composite Structure']}
                includeNA
                disabled={isReadOnly}
              />
            </Field>

            <Field label="7. Number of Dwelling units in the building">
              <input
                type="number"
                className={inputCls}
                value={fields.sbiFlatDwellingUnitsCount || fields.dwellingUnitsCount || ''}
                onChange={e => {
                  handleChange('sbiFlatDwellingUnitsCount', e.target.value);
                  handleChange('dwellingUnitsCount', e.target.value);
                }}
                disabled={isReadOnly}
                placeholder="e.g. 64"
              />
            </Field>
          </div>

          {/* 8. Quality of Construction, 9. Appearance, 10. Maintenance */}
          <div className="grid md:grid-cols-3 gap-4">
            <Field label="8. Quality of Construction">
              <select
                className={selectCls}
                value={fields.sbiFlatQualityOfConstruction || fields.qualityOfConstruction || 'Good'}
                onChange={e => {
                  handleChange('sbiFlatQualityOfConstruction', e.target.value);
                  handleChange('qualityOfConstruction', e.target.value);
                }}
                disabled={isReadOnly}
              >
                <option value="Good">Good</option>
                <option value="Average">Average</option>
                <option value="Poor">Poor</option>
                <option value="Superior">Superior</option>
                <option value="Very Good">Very Good</option>
              </select>
            </Field>

            <Field label="9. Appearance of the Building">
              <select
                className={selectCls}
                value={fields.sbiFlatAppearanceOfBuilding || fields.appearanceOfBuilding || 'Good'}
                onChange={e => {
                  handleChange('sbiFlatAppearanceOfBuilding', e.target.value);
                  handleChange('appearanceOfBuilding', e.target.value);
                }}
                disabled={isReadOnly}
              >
                <option value="Good">Good</option>
                <option value="Average">Average</option>
                <option value="Poor">Poor</option>
                <option value="Very Good">Very Good</option>
                <option value="Ordinary">Ordinary</option>
              </select>
            </Field>

            <Field label="10 Maintenance of the Building">
              <select
                className={selectCls}
                value={fields.sbiFlatMaintenanceOfBuilding || fields.maintenanceOfBuilding || 'Good'}
                onChange={e => {
                  handleChange('sbiFlatMaintenanceOfBuilding', e.target.value);
                  handleChange('maintenanceOfBuilding', e.target.value);
                }}
                disabled={isReadOnly}
              >
                <option value="Good">Good</option>
                <option value="Average">Average</option>
                <option value="Poor">Poor</option>
                <option value="Well Maintained">Well Maintained</option>
                <option value="Fair">Fair</option>
              </select>
            </Field>
          </div>

          {/* 11 Facilities Available (Lift, Water, Sewerage, Parking, Wall, Pavement) */}
          <Field label="11 Facilities Available (Lift, Water, Sewerage, Parking, Wall, Pavement)">
            <div className="bg-white/80 p-4 rounded-xl border border-emerald-200">
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {/* 1. Lift */}
                <label className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                  (fields.facilityLift === 'Yes' || fields.hasLift)
                    ? 'bg-emerald-50/80 border-emerald-300 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                    checked={fields.facilityLift === 'Yes' || !!fields.hasLift}
                    onChange={e => {
                      const checked = e.target.checked;
                      handleChange('hasLift', checked);
                      handleChange('facilityLift', checked ? 'Yes' : 'No');
                    }}
                    disabled={isReadOnly}
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Lift</span>
                    <span className="text-[11px] text-slate-500">Passenger / Service Elevator</span>
                  </div>
                </label>

                {/* 2. Water Supply */}
                <label className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                  (fields.facilityWaterSupply === 'Yes' || fields.hasWaterSupply)
                    ? 'bg-emerald-50/80 border-emerald-300 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                    checked={fields.facilityWaterSupply === 'Yes' || !!fields.hasWaterSupply}
                    onChange={e => {
                      const checked = e.target.checked;
                      handleChange('hasWaterSupply', checked);
                      handleChange('facilityWaterSupply', checked ? 'Yes' : 'No');
                    }}
                    disabled={isReadOnly}
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Water Supply</span>
                    <span className="text-[11px] text-slate-500">Protected Drinking Water</span>
                  </div>
                </label>

                {/* 3. Sewerage */}
                <label className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                  (fields.facilitySewerage === 'Yes' || fields.hasSewerage)
                    ? 'bg-emerald-50/80 border-emerald-300 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                    checked={fields.facilitySewerage === 'Yes' || !!fields.hasSewerage}
                    onChange={e => {
                      const checked = e.target.checked;
                      handleChange('hasSewerage', checked);
                      handleChange('facilitySewerage', checked ? 'Yes' : 'No');
                    }}
                    disabled={isReadOnly}
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Sewerage</span>
                    <span className="text-[11px] text-slate-500">Under Ground Sewerage</span>
                  </div>
                </label>

                {/* 4. Car Parking */}
                <div className={`p-3 rounded-lg border transition-all ${
                  (fields.facilityCarParking && fields.facilityCarParking !== 'No' && fields.facilityCarParking !== 'None')
                    ? 'bg-emerald-50/80 border-emerald-300 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}>
                  <label className="flex items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                      checked={!!(fields.facilityCarParking && fields.facilityCarParking !== 'No' && fields.facilityCarParking !== 'None')}
                      onChange={e => {
                        const checked = e.target.checked;
                        handleChange('hasCarParking', checked);
                        handleChange('facilityCarParking', checked ? 'Covered parking' : 'No');
                      }}
                      disabled={isReadOnly}
                    />
                    <div>
                      <span className="text-xs font-bold text-slate-800 block">Car Parking</span>
                      <span className="text-[11px] text-slate-500">Open / Covered Parking</span>
                    </div>
                  </label>
                  {!!(fields.facilityCarParking && fields.facilityCarParking !== 'No' && fields.facilityCarParking !== 'None') && (
                    <div className="mt-2 pl-7">
                      <select
                        className="text-xs py-1 px-2 border border-emerald-300 rounded bg-white text-emerald-900 w-full focus:outline-emerald-500"
                        value={fields.facilityCarParking}
                        onChange={e => handleChange('facilityCarParking', e.target.value)}
                        disabled={isReadOnly}
                      >
                        <option value="Covered parking">Covered parking</option>
                        <option value="Open parking">Open parking</option>
                        <option value="Stilt parking">Stilt parking</option>
                        <option value="Basement parking">Basement parking</option>
                      </select>
                    </div>
                  )}
                </div>

                {/* 5. Compound Wall */}
                <label className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                  (fields.facilityCompoundWall === 'Yes' || fields.hasCompoundWall)
                    ? 'bg-emerald-50/80 border-emerald-300 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                    checked={fields.facilityCompoundWall === 'Yes' || !!fields.hasCompoundWall}
                    onChange={e => {
                      const checked = e.target.checked;
                      handleChange('hasCompoundWall', checked);
                      handleChange('facilityCompoundWall', checked ? 'Yes' : 'No');
                    }}
                    disabled={isReadOnly}
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Compound Wall</span>
                    <span className="text-[11px] text-slate-500">Compound Wall with Gate</span>
                  </div>
                </label>

                {/* 6. Pavement */}
                <label className={`flex items-start gap-3 p-3 rounded-lg border transition-all cursor-pointer ${
                  (fields.facilityPavement === 'Yes' || fields.hasPavement)
                    ? 'bg-emerald-50/80 border-emerald-300 shadow-xs'
                    : 'bg-white border-slate-200 hover:border-slate-300'
                }`}>
                  <input
                    type="checkbox"
                    className="mt-0.5 w-4 h-4 text-emerald-600 rounded border-gray-300 focus:ring-emerald-500"
                    checked={fields.facilityPavement === 'Yes' || !!fields.hasPavement}
                    onChange={e => {
                      const checked = e.target.checked;
                      handleChange('hasPavement', checked);
                      handleChange('facilityPavement', checked ? 'Yes' : 'No');
                    }}
                    disabled={isReadOnly}
                  />
                  <div>
                    <span className="text-xs font-bold text-slate-800 block">Pavement</span>
                    <span className="text-[11px] text-slate-500">Paved Area Around Building</span>
                  </div>
                </label>
              </div>
            </div>
          </Field>
        </div>
      </Section>

      {/* ── Section 3: Flat Specifications ── */}
      <Section id="sbi-flat-flat" title="Flat Specifications" number={3} defaultOpen={true}>
            <div style={{ backgroundColor: '#fffde7', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-amber-200">
              {/* Header Title inside light yellow box */}
              <div className="border-b border-amber-300 pb-2 flex justify-between items-center">
                <h3 className="font-bold text-amber-900 text-sm uppercase tracking-wider">
                  III. FLAT
                </h3>
                <span className="text-[11px] font-semibold text-amber-800 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                  Flat Specifications & Tenancy
                </span>
              </div>

              {/* 1 The floor on which the flat is situated & 2 Door No of the Flat */}
              <div className="grid md:grid-cols-2 gap-4">
                <Field label="1 The floor on which the flat is situated">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.sbiFlatFloorNumber || fields.flatFloorNumber || ''}
                    onChange={e => {
                      handleChange('sbiFlatFloorNumber', e.target.value);
                      handleChange('flatFloorNumber', e.target.value);
                    }}
                    disabled={isReadOnly}
                    placeholder="e.g. 4th Floor"
                  />
                </Field>

                <Field label="2 Door No of the Flat">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.sbiFlatDoorNumber || fields.flatDoorNumber || ''}
                    onChange={e => {
                      handleChange('sbiFlatDoorNumber', e.target.value);
                      handleChange('flatDoorNumber', e.target.value);
                    }}
                    disabled={isReadOnly}
                    placeholder="e.g. Flat No: A-041, Tower-A"
                  />
                </Field>
              </div>

              {/* 3 Specifications of the flat (Roof, Flooring, Doors, Windows, Fittings, Finishing) */}
              <Field label="3 Specifications of the flat (Roof, Flooring, Doors, Windows, Fittings, Finishing)">
                <div className="bg-white/80 p-3.5 rounded-xl border border-amber-200 space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                        Roof
                      </label>
                      <input
                        type="text"
                        className={inputCls}
                        value={fields.specRoof || ''}
                        onChange={e => handleChange('specRoof', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="e.g. RCC Roof"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                        Flooring
                      </label>
                      <input
                        type="text"
                        className={inputCls}
                        value={fields.specFlooring || ''}
                        onChange={e => handleChange('specFlooring', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="e.g. VT Flooring / Vitrified Tiles"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                        Doors
                      </label>
                      <input
                        type="text"
                        className={inputCls}
                        value={fields.specDoors || ''}
                        onChange={e => handleChange('specDoors', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="e.g. Hard Ply wood doors"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                        Windows
                      </label>
                      <input
                        type="text"
                        className={inputCls}
                        value={fields.specWindows || ''}
                        onChange={e => handleChange('specWindows', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="e.g. Aluminum frame with glass fitting windows"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                        Fittings
                      </label>
                      <input
                        type="text"
                        className={inputCls}
                        value={fields.specFittings || ''}
                        onChange={e => handleChange('specFittings', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="e.g. Superior / Standard CP fittings"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                        Finishing
                      </label>
                      <input
                        type="text"
                        className={inputCls}
                        value={fields.specFinishing || ''}
                        onChange={e => handleChange('specFinishing', e.target.value)}
                        disabled={isReadOnly}
                        placeholder="e.g. Cement Plastering, Putty, Modular Kitchen"
                      />
                    </div>
                  </div>
                </div>
              </Field>

              {/* 4 Assessment No (Tax paid in name of, Tax Amount) */}
              <Field label="4 Assessment No (Tax paid in name of, Tax Amount)">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 bg-white/80 p-3.5 rounded-xl border border-amber-200">
                  <div>
                    <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                      Assessment No
                    </label>
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.assessmentNumber || ''}
                      onChange={e => handleChange('assessmentNumber', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Assessment No (or Not Verified)"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                      Tax paid in name of
                    </label>
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.taxPaidName || ''}
                      onChange={e => handleChange('taxPaidName', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Tax paid in name of"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                      Tax Amount
                    </label>
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.taxAmount || ''}
                      onChange={e => handleChange('taxAmount', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Tax Amount (or Not Verified)"
                    />
                  </div>
                </div>
              </Field>

              {/* 5 Electricity Service Connection No (Meter Card in name of) */}
              <Field label="5 Electricity Service Connection No (Meter Card in name of)">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 bg-white/80 p-3.5 rounded-xl border border-amber-200">
                  <div>
                    <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                      Electricity Service Connection No
                    </label>
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.electricityConnectionNo || ''}
                      onChange={e => handleChange('electricityConnectionNo', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Connection No (or Not Verified)"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-amber-900 uppercase tracking-wider mb-1">
                      Meter Card in name of
                    </label>
                    <input
                      type="text"
                      className={inputCls}
                      value={fields.meterCardName || ''}
                      onChange={e => handleChange('meterCardName', e.target.value)}
                      disabled={isReadOnly}
                      placeholder="Meter Card in name of"
                    />
                  </div>
                </div>
              </Field>

              {/* 6 How is the maintenance of the flat? */}
              <Field label="6 How is the maintenance of the flat?">
                <select
                  className={selectCls}
                  value={fields.sbiFlatMaintenanceCondition || fields.flatMaintenanceCondition || 'Good'}
                  onChange={e => {
                    handleChange('sbiFlatMaintenanceCondition', e.target.value);
                    handleChange('flatMaintenanceCondition', e.target.value);
                  }}
                  disabled={isReadOnly}
                >
                  <option value="Good">Good</option>
                  <option value="Average">Average</option>
                  <option value="Poor">Poor</option>
                  <option value="Well Maintained">Well Maintained</option>
                  <option value="Fair">Fair</option>
                </select>
              </Field>

              {/* 7 Sale Deed executed in the name of */}
              <PrefillField
                type="textarea"
                rows={2}
                label="7 Sale Deed executed in the name of"
                value={fields.sbiFlatSaleDeedExecutedName || fields.saleDeedExecutedName}
                onChange={(val: string) => {
                  handleChange('sbiFlatSaleDeedExecutedName', val);
                  handleChange('saleDeedExecutedName', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section I. GENERAL, "4. Name of the Owner and his / their address (es) with Phone no."<<'
                fallbackValue={fields.sbiFlatOwnerNameAndAddress || fields.ownerNameAndAddress || (pf.propertyOwner ? `${pf.propertyOwner}, At: ${pf.propertyAddress || ''}${pf.customerPhone ? `, Ph: ${pf.customerPhone}` : ''}` : '')}
              />

              {/* 8 Undivided area, 9 Super Built up Area, 10 Floor Space Index, 11 Carpet Area */}
              <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
                <Field label="8 What is the undivided area of land as per Sale Deed?">
                  <UnitInput
                    className={inputCls}
                    value={fields.sbiFlatUndividedLandArea || fields.undividedLandArea || ''}
                    onChange={val => {
                      handleChange('sbiFlatUndividedLandArea', val);
                      handleChange('undividedLandArea', val);
                    }}
                    disabled={isReadOnly}
                    suffix="Sq.ft."
                    naToggle
                  />
                </Field>

                <Field label="9 What is the Super Built up Area of the flat?">
                  <UnitInput
                    className={inputCls + ' font-bold text-blue-700'}
                    value={fields.sbiFlatSuperBuiltUpArea || fields.superBuiltUpArea || ''}
                    onChange={val => {
                      handleChange('sbiFlatSuperBuiltUpArea', val);
                      handleChange('superBuiltUpArea', val);
                    }}
                    disabled={isReadOnly}
                    suffix="Sq.ft."
                    naToggle
                  />
                </Field>

                <Field label="10 What is the floor space index (app.)">
                  <input
                    type="text"
                    className={inputCls}
                    value={fields.sbiFlatFloorSpaceIndex || fields.floorSpaceIndex || ''}
                    onChange={e => {
                      handleChange('sbiFlatFloorSpaceIndex', e.target.value);
                      handleChange('floorSpaceIndex', e.target.value);
                    }}
                    disabled={isReadOnly}
                    placeholder="As per approval plan"
                  />
                </Field>

                <Field label="11 What is the Carpet Area of the flat?">
                  <UnitInput
                    className={inputCls}
                    value={fields.sbiFlatCarpetArea || fields.carpetArea || ''}
                    onChange={val => {
                      handleChange('sbiFlatCarpetArea', val);
                      handleChange('carpetArea', val);
                    }}
                    disabled={isReadOnly}
                    suffix="Sq.ft."
                    naToggle
                  />
                </Field>
              </div>

              {/* 12 Is it Posh/ I class / Medium / Ordinary?, 13 Residential/Commercial, 14 Owner-occupied/let out */}
              <div className="grid md:grid-cols-3 gap-4">
                <Field label="12 Is it Posh/ I class / Medium / Ordinary?">
                  <select
                    className={selectCls}
                    value={fields.sbiFlatPoshClassMediumOrdinary || fields.poshClassMediumOrdinary || 'I Class'}
                    onChange={e => {
                      handleChange('sbiFlatPoshClassMediumOrdinary', e.target.value);
                      handleChange('poshClassMediumOrdinary', e.target.value);
                    }}
                    disabled={isReadOnly}
                  >
                    <option value="I Class">I Class</option>
                    <option value="Posh">Posh</option>
                    <option value="Medium">Medium</option>
                    <option value="Ordinary">Ordinary</option>
                  </select>
                </Field>

                <Field label="13 Is it being used for Residential or Commercial purpose?">
                  <select
                    className={selectCls}
                    value={fields.sbiFlatUsageResidentialCommercial || fields.usageResidentialCommercial || 'Residential Purpose'}
                    onChange={e => {
                      handleChange('sbiFlatUsageResidentialCommercial', e.target.value);
                      handleChange('usageResidentialCommercial', e.target.value);
                    }}
                    disabled={isReadOnly}
                  >
                    <option value="Residential Purpose">Residential Purpose</option>
                    <option value="Commercial Purpose">Commercial Purpose</option>
                    <option value="Mixed Purpose">Mixed Purpose</option>
                  </select>
                </Field>

                <Field label="14 Is it Owner-occupied or let out?">
                  <select
                    className={selectCls}
                    value={fields.sbiFlatOccupancyOwnerTenant || fields.flatOccupancyOwnerTenant || 'The Flat is occupied by Owner'}
                    onChange={e => {
                      handleChange('sbiFlatOccupancyOwnerTenant', e.target.value);
                      handleChange('flatOccupancyOwnerTenant', e.target.value);
                    }}
                    disabled={isReadOnly}
                  >
                    <option value="The Flat is occupied by Owner">The Flat is occupied by Owner</option>
                    <option value="Owner-occupied">Owner-occupied</option>
                    <option value="Let out / Rented">Let out / Rented</option>
                    <option value="Vacant">Vacant</option>
                  </select>
                </Field>
              </div>

              {/* 15 If rented, what is the monthly rent? */}
              <Field label="15 If rented, what is the monthly rent?">
                <UnitInput
                  className={inputCls}
                  value={fields.sbiFlatMonthlyRentIfRented || fields.monthlyRentIfRented || ''}
                  onChange={val => {
                    handleChange('sbiFlatMonthlyRentIfRented', val);
                    handleChange('monthlyRentIfRented', val);
                  }}
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix="/Month"
                  naToggle
                />
              </Field>
            </div>
          </Section>

      {/* ── Section 4: Marketability ── */}
      <Section id="sbi-flat-marketability" title="Marketability" number={4} defaultOpen={true}>
        <div style={{ backgroundColor: '#f3e5f5', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-purple-200">
          {/* Header Title inside light purple box */}
          <div className="border-b border-purple-300 pb-2 flex justify-between items-center">
            <h3 className="font-bold text-purple-900 text-sm uppercase tracking-wider">
              IV. MARKETABILITY
            </h3>
            <span className="text-[11px] font-semibold text-purple-800 bg-purple-100 px-2 py-0.5 rounded-full border border-purple-300">
              Marketability Assessment
            </span>
          </div>

          {/* 1 How is the marketability? */}
          <Field label="1 How is the marketability?">
            <select
              className={selectCls}
              value={fields.sbiFlatMarketabilityRating || fields.marketabilityRating || fields.marketability || 'Good'}
              onChange={e => {
                handleChange('sbiFlatMarketabilityRating', e.target.value);
                handleChange('marketabilityRating', e.target.value);
                handleChange('marketability', e.target.value);
              }}
              disabled={isReadOnly}
            >
              <option value="Good">Good</option>
              <option value="Very Good">Very Good</option>
              <option value="Excellent">Excellent</option>
              <option value="Fair">Fair</option>
              <option value="Average">Average</option>
              <option value="Poor">Poor</option>
            </select>
          </Field>

          {/* 2 What are the factors favoring for an extra Potential Value? */}
          <Field label="2 What are the factors favoring for an extra Potential Value?">
            <textarea
              className={inputCls + ' text-justify min-h-20'}
              value={fields.sbiFlatFactorsFavoringPotentialValue !== undefined ? fields.sbiFlatFactorsFavoringPotentialValue : (fields.factorsFavoringPotentialValue || '')}
              onChange={e => {
                handleChange('sbiFlatFactorsFavoringPotentialValue', e.target.value);
                handleChange('factorsFavoringPotentialValue', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. The subject property located in a developed Residential area. All civic amenities are located within 2-3 Km radius."
            />
          </Field>

          {/* 3 Any negative factors are observed which affect the market value in general? */}
          <Field label="3 Any negative factors are observed which affect the market value in general?">
            <textarea
              className={inputCls + ' text-justify min-h-20'}
              value={fields.sbiFlatNegativeFactorsObserved !== undefined ? fields.sbiFlatNegativeFactorsObserved : (fields.negativeFactorsObserved || '')}
              onChange={e => {
                handleChange('sbiFlatNegativeFactorsObserved', e.target.value);
                handleChange('negativeFactorsObserved', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. Nothing Observed"
            />
          </Field>
        </div>
      </Section>

      {/* ── Section 5: Valuation & Rates ── */}
      <Section id="sbi-flat-rate" title="Valuation & Rates" number={5} defaultOpen={true}>
        <div style={{ backgroundColor: '#e0f7fa', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-cyan-200">
          {/* Header Title inside light cyan box */}
          <div className="border-b border-cyan-300 pb-2 flex justify-between items-center">
            <h3 className="font-bold text-cyan-900 text-sm uppercase tracking-wider">
              V. RATE
            </h3>
            <span className="text-[11px] font-semibold text-cyan-800 bg-cyan-100 px-2 py-0.5 rounded-full border border-cyan-300">
              Composite Rate & Valuation Break-up
            </span>
          </div>

          {/* 1 After analyzing the comparable sale instances... */}
          <Field label="1 After analyzing the comparable sale instances, what is the composite rate for a similar flat with same specifications in the adjoining locality?">
            <textarea
              className={inputCls + ' text-justify min-h-20'}
              value={fields.sbiFlatComparableSaleInstancesRate !== undefined ? fields.sbiFlatComparableSaleInstancesRate : (fields.comparableSaleInstancesRate || '')}
              onChange={e => {
                handleChange('sbiFlatComparableSaleInstancesRate', e.target.value);
                handleChange('comparableSaleInstancesRate', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. Similar flats getting transacted in range of Rs.9800/- to Rs.10200/- Per Sq.ft. of SBA."
            />
          </Field>

          {/* 2 Assuming it is a new construction, what is the adopted basic composite rate... */}
          <Field label="2 Assuming it is a new construction, what is the adopted basic composite rate of the flat under valuation after comparing with specifications and other factors">
            <textarea
              className={inputCls + ' text-justify min-h-20'}
              value={fields.sbiFlatAdoptedBasicCompositeRate !== undefined ? fields.sbiFlatAdoptedBasicCompositeRate : (fields.adoptedBasicCompositeRate || '')}
              onChange={e => {
                handleChange('sbiFlatAdoptedBasicCompositeRate', e.target.value);
                handleChange('adoptedBasicCompositeRate', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. We have considered the market value as Rs.10000/- Per Sq.ft. of SBA."
            />
          </Field>

          {/* 3. Break - up for the rate (Building + Services, Land + Others) */}
          <div className="space-y-3">
            <div className="text-xs font-semibold text-[#495057] uppercase tracking-wider">
              3. Break - up for the rate (Building + Services, Land + Others)
            </div>
            <div className="grid md:grid-cols-2 gap-4 bg-white/70 p-4 rounded-xl border border-cyan-200">
              <Field label="i Building + Services">
                <UnitInput
                  className={inputCls}
                  value={fields.sbiFlatRateBreakupBuildingServices !== undefined ? fields.sbiFlatRateBreakupBuildingServices : (fields.rateBreakupBuildingServices || '')}
                  onChange={val => {
                    handleChange('sbiFlatRateBreakupBuildingServices', val);
                    handleChange('rateBreakupBuildingServices', val);
                  }}
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix="/Sq.ft."
                  naToggle
                />
              </Field>
              <Field label="ii Land + Others">
                <UnitInput
                  className={inputCls}
                  value={fields.sbiFlatRateBreakupLandOthers !== undefined ? fields.sbiFlatRateBreakupLandOthers : (fields.rateBreakupLandOthers || '')}
                  onChange={val => {
                    handleChange('sbiFlatRateBreakupLandOthers', val);
                    handleChange('rateBreakupLandOthers', val);
                  }}
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix="/Sq.ft."
                  naToggle
                />
              </Field>
            </div>
          </div>

          {/* 4. Guideline rate obtained from the Registrar's office */}
          <Field label="4. Guideline rate obtained from the Registrar's office (an evidence thereof to be enclosed)">
            <textarea
              className={inputCls + ' text-justify min-h-20'}
              value={fields.sbiFlatGuidelineRateLandText !== undefined ? fields.sbiFlatGuidelineRateLandText : (fields.guidelineRateLandText || '')}
              onChange={e => {
                handleChange('sbiFlatGuidelineRateLandText', e.target.value);
                handleChange('guidelineRateLandText', e.target.value);
              }}
              disabled={isReadOnly}
              placeholder="e.g. Rs.11,56,32,000/- Per Acre i.e. Rs.2655/- Per Sq.ft. | Total Value of UDS: 523.00 Sq.ft. X Rs.2655/- = Rs.13,88,565/-"
            />
          </Field>
        </div>
      </Section>

      {/* ── Section 6: Composite Depreciation ── */}
      <Section id="sbi-flat-composite-depreciation" title="Composite Depreciation" number={6} defaultOpen={true}>
        <div style={{ backgroundColor: '#fff3e0', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-orange-200">
          {/* Header Title inside light orange box */}
          <div className="border-b border-orange-300 pb-2 flex justify-between items-center">
            <h3 className="font-bold text-orange-900 text-sm uppercase tracking-wider">
              VI. COMPOSITE RATE ADOPTED AFTER DEPRECIATION
            </h3>
            <span className="text-[11px] font-semibold text-orange-800 bg-orange-100 px-2 py-0.5 rounded-full border border-orange-300">
              Depreciation & Composite Valuation
            </span>
          </div>

          {/* 1. Depreciation Details */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold text-orange-950 uppercase tracking-wider border-b border-orange-200/60 pb-1">
              1. Depreciation Details
            </h4>
            <div className="grid md:grid-cols-2 lg:grid-cols-3 gap-4">
              {/* 1 a) Depreciated building rate */}
              <PrefillField
                label="1 a) Depreciated building rate"
                value={fields.sbiFlatDepreciatedBuildingRate}
                onChange={(val: string) => {
                  handleChange('sbiFlatDepreciatedBuildingRate', val);
                  handleChange('finalDepreciatedBuildingRate', val);
                }}
                isReadOnly={isReadOnly}
                tooltip=">>Auto calculating from [Building + Services Rate - (Building + Services Rate * Depreciation Percentage)]<<"
                fallbackValue={depBldgRateStr}
              />

              {/* 1 b) Replacement cost of flat with Services */}
              <PrefillField
                label="1 b) Replacement cost of flat with Services"
                value={fields.sbiFlatReplacementCostOfFlat}
                onChange={(val: string) => {
                  handleChange('sbiFlatReplacementCostOfFlat', val);
                  handleChange('replacementCostOfFlat', val);
                }}
                isReadOnly={isReadOnly}
                tooltip=">>Auto calculating from [Building + Services Rate * Depreciation Percentage]<<"
                fallbackValue={replCostStr}
              />

              {/* 1 c) Age of the building */}
              <PrefillField
                label="1 c) Age of the building"
                value={fields.sbiFlatBuildingAge}
                onChange={(val: string) => {
                  handleChange('sbiFlatBuildingAge', val);
                  handleChange('buildingAge', val);
                }}
                isReadOnly={isReadOnly}
                tooltip=">>Auto calculating from [Current Year - Year of Construction]<<"
                fallbackValue={calcAgeStr}
              />

              {/* 1 d) Life of the building estimated */}
              <Field label="1 d) Life of the building estimated">
                <UnitInput
                  className={inputCls}
                  value={fields.sbiFlatBuildingLife !== undefined ? fields.sbiFlatBuildingLife : (fields.buildingLife || '')}
                  onChange={val => {
                    handleChange('sbiFlatBuildingLife', val);
                    handleChange('buildingLife', val);
                  }}
                  disabled={isReadOnly}
                  suffix="Years"
                  allowDecimal={false}
                  naToggle
                />
              </Field>

              {/* 1 e) Depreciation percentage assuming the salvage value */}
              <div className="space-y-1.5">
                <Field label={`Salvage Value % (for 1 e)`}>
                  <UnitInput
                    className={inputCls}
                    value={fields.sbiFlatSalvagePct !== undefined ? fields.sbiFlatSalvagePct : (fields.salvagePct !== undefined ? fields.salvagePct : '10')}
                    onChange={val => {
                      handleChange('sbiFlatSalvagePct', val);
                      handleChange('salvagePct', val);
                    }}
                    disabled={isReadOnly}
                    suffix="%"
                    placeholder="10"
                  />
                </Field>
                <PrefillField
                  label={`1 e) Depreciation percentage assuming the salvage value as ${salvagePctVal}%`}
                  value={fields.sbiFlatDepreciationSalvagePercentage}
                  onChange={(val: string) => {
                    handleChange('sbiFlatDepreciationSalvagePercentage', val);
                    handleChange('depreciationSalvagePercentage', val);
                  }}
                  isReadOnly={isReadOnly}
                  tooltip={`>>Auto calculating from [(Age of the building / Life of the building estimated) * ${depreciableFactor.toFixed(2)}]<<`}
                  fallbackValue={depPctStr}
                />
              </div>

              {/* 1 f) Depreciated Ratio of the building */}
              <PrefillField
                label="1 f) Depreciated Ratio of the building"
                value={fields.sbiFlatDepreciationRatio}
                onChange={(val: string) => {
                  handleChange('sbiFlatDepreciationRatio', val);
                  handleChange('depreciationRatio', val);
                }}
                isReadOnly={isReadOnly}
                tooltip=">>Auto calculating from [Depreciation percentage / Age of the building]<<"
                fallbackValue={depRatioStr}
              />
            </div>
          </div>

          {/* 2. Total Composite Rate Arrived for Valuation */}
          <div className="space-y-4">
            <h4 className="text-xs font-bold text-orange-950 uppercase tracking-wider border-b border-orange-200/60 pb-1">
              2. Total Composite Rate Arrived for Valuation
            </h4>
            <div className="grid md:grid-cols-2 lg:grid-cols-4 gap-4">
              {/* 2 a) Total composite rate arrived for valuation */}
              <PrefillField
                label="2 a) Total composite rate arrived for valuation"
                value={fields.sbiFlatTotalCompositeRateArrived}
                onChange={(val: string) => {
                  handleChange('sbiFlatTotalCompositeRateArrived', val);
                  handleChange('totalCompositeRateArrived', val);
                }}
                isReadOnly={isReadOnly}
                tooltip=">>Auto calculating from [Depreciated building rate + Rate for Land & other]<<"
                fallbackValue={totalCompositeStr}
              />

              {/* 2 b) Depreciated building rate */}
              <PrefillField
                label="2 b) Depreciated building rate"
                value={fields.sbiFlatFinalDepreciatedBuildingRate}
                onChange={(val: string) => {
                  handleChange('sbiFlatFinalDepreciatedBuildingRate', val);
                  handleChange('finalDepreciatedBuildingRate', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section VI, "1 a) Depreciated building rate"<<'
                fallbackValue={fields.sbiFlatDepreciatedBuildingRate || depBldgRateStr}
              />

              {/* 2 c) Rate for Land & other */}
              <PrefillField
                label="2 c) Rate for Land & other"
                value={fields.sbiFlatFinalRateLandOther}
                onChange={(val: string) => {
                  handleChange('sbiFlatFinalRateLandOther', val);
                  handleChange('finalRateLandOther', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section V. RATE, "3. Break - up for the rate (Land + Others)"<<'
                fallbackValue={fields.sbiFlatRateBreakupLandOthers || fields.rateBreakupLandOthers || ''}
              />

              {/* 2 d) Total Composite Rate */}
              <PrefillField
                label="2 d) Total Composite Rate"
                value={fields.sbiFlatFinalTotalCompositeRate}
                onChange={(val: string) => {
                  handleChange('sbiFlatFinalTotalCompositeRate', val);
                  handleChange('finalTotalCompositeRate', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section VI, "2 a) Total composite rate arrived for valuation"<<'
                fallbackValue={fields.sbiFlatTotalCompositeRateArrived || totalCompositeStr}
              />
            </div>
          </div>
        </div>
      </Section>

      {/* ── Section 7: Total Abstract & Declaration ── */}
      <Section id="sbi-flat-abstract-declaration" title="Total Abstract & Declaration" number={7} defaultOpen={true}>
        <div style={{ backgroundColor: '#f1f8e9', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-emerald-200">
          {/* Header Title inside mint green box */}
          <div className="border-b border-emerald-300 pb-2 flex justify-between items-center">
            <h3 className="font-bold text-emerald-900 text-sm uppercase tracking-wider">
              TOTAL ABSTRACT & DECLARATION
            </h3>
            <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
              Summary & Statutory Compliance
            </span>
          </div>

            {/* Valuation Abstract Percentages */}
            <div className="grid md:grid-cols-2 gap-4 bg-white/70 p-4 rounded-xl border border-emerald-200">
              <Field label={`Realizable Value Percentage (${fields.abstractRealizablePct === '' ? '0' : (fields.abstractRealizablePct ?? '95')}%)`}>
                <UnitInput
                  className={inputCls}
                  value={fields.abstractRealizablePct !== undefined ? fields.abstractRealizablePct : '95'}
                  onChange={val => handleChange('abstractRealizablePct', val)}
                  disabled={isReadOnly}
                  suffix="% of Market Value"
                  placeholder="95"
                />
              </Field>
              <Field label={`Distress Value Percentage (${fields.abstractDistressPct === '' ? '0' : (fields.abstractDistressPct ?? '85')}%)`}>
                <UnitInput
                  className={inputCls}
                  value={fields.abstractDistressPct !== undefined ? fields.abstractDistressPct : '85'}
                  onChange={val => handleChange('abstractDistressPct', val)}
                  disabled={isReadOnly}
                  suffix="% of Market Value"
                  placeholder="85"
                />
              </Field>
            </div>

            {/* REMARKS */}
          <Field label="REMARKS">
            <textarea
              className={inputCls + ' text-justify min-h-24'}
              value={fields.sbiFlatRemarks !== undefined ? fields.sbiFlatRemarks : (fields.remarksText || '')}
              onChange={e => {
                handleChange('sbiFlatRemarks', e.target.value);
                handleChange('remarksText', e.target.value);
              }}
              disabled={isReadOnly}
              rows={3}
              placeholder="e.g. SUBJECT PROPERTY IS A 2 BHK FLAT, HAVING SUPER BUILT UP AREA: 1375.00 Sq.ft. PROPERTY LOCATED IN A DEVELOPED RESIDENTIAL AREA. ALL CIVIC AMENITIES ARE PRESENT WITHIN 2-3 KMS FROM THE PROPERTY. VALUATION HAS BEEN DONE FOR FLAT ONLY."
            />
          </Field>

          {/* Final Appraisal Text / Fair Market Value Statement */}
          <PrefillField
            label="Final Appraisal Text / Fair Market Value Statement"
            value={fields.sbiFlatFinalAppraisalText}
            onChange={(val: string) => {
              handleChange('sbiFlatFinalAppraisalText', val);
              handleChange('finalAppraisalText', val);
            }}
            isReadOnly={isReadOnly}
            type="textarea"
            rows={3}
            tooltip=">>Auto calculating from [String concatenation of Property Spec variables, PRESENT MARKET VALUE, REALIZABLE VALUE, and FORCED SALE VALUE]<<"
            fallbackValue={autoAppraisalText}
          />

          {/* 1-11 Compliance grid */}
          <div className="space-y-4">
            <div className="border-b border-emerald-300/80 pb-2 flex justify-between items-center">
              <h4 className="text-xs font-bold text-emerald-950 uppercase tracking-wider">
                1-11 Compliance Grid
              </h4>
              <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100/70 px-2 py-0.5 rounded-full border border-emerald-200">
                11 Statutory Checkpoints
              </span>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {COMPLIANCE_ITEMS.map((item, idx) => (
                <div key={idx} className="bg-white/90 p-4 rounded-xl border border-emerald-200 space-y-2 shadow-xs">
                  <div className="text-xs font-bold text-emerald-900 leading-snug">
                    {item.title}
                  </div>
                  <textarea
                    className={inputCls + ' text-justify min-h-20 text-xs bg-slate-50/50 focus:bg-white'}
                    value={getParticularsVal(idx, item.defaultComment)}
                    onChange={e => handleParticularsChange(idx, e.target.value)}
                    disabled={isReadOnly}
                    rows={3}
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      </Section>

      {/* ── Section 8: Total Abstract & Branch Manager Verification ── */}
      <Section id="sbi-flat-abstract-bm-verification" title="Total Abstract & Branch Manager Verification" number={8} defaultOpen={true}>
        <div className="space-y-6">
          {/* Container 1: TOTAL ABSTRACT & BRANCH MANAGER VERIFICATION (Color: Mint Green #f1f8e9) */}
          <div style={{ backgroundColor: '#f1f8e9', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-emerald-200">
            {/* Header Title inside mint green box */}
            <div className="border-b border-emerald-300 pb-2 flex justify-between items-center">
              <h3 className="font-bold text-emerald-900 text-sm uppercase tracking-wider">
                TOTAL ABSTRACT & BRANCH MANAGER VERIFICATION
              </h3>
              <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-100 px-2 py-0.5 rounded-full border border-emerald-300">
                Valuer Appraisal & Branch Manager Verification
              </span>
            </div>

              {/* Valuation Abstract Percentages */}
            <div className="grid md:grid-cols-2 gap-4 bg-white/70 p-4 rounded-xl border border-emerald-200">
              <Field label={`Realizable Value Percentage (${fields.abstractRealizablePct === '' ? '0' : (fields.abstractRealizablePct ?? '95')}%)`}>
                <UnitInput
                  className={inputCls}
                  value={fields.abstractRealizablePct !== undefined ? fields.abstractRealizablePct : '95'}
                  onChange={val => handleChange('abstractRealizablePct', val)}
                  disabled={isReadOnly}
                  suffix="% of Market Value"
                  placeholder="95"
                />
              </Field>
              <Field label={`Distress Value Percentage (${fields.abstractDistressPct === '' ? '0' : (fields.abstractDistressPct ?? '85')}%)`}>
                <UnitInput
                  className={inputCls}
                  value={fields.abstractDistressPct !== undefined ? fields.abstractDistressPct : '85'}
                  onChange={val => handleChange('abstractDistressPct', val)}
                  disabled={isReadOnly}
                  suffix="% of Market Value"
                  placeholder="85"
                />
              </Field>
            </div>

            {/* REMARKS */}
            <Field label="REMARKS">
              <textarea
                className={inputCls + ' text-justify min-h-24'}
                value={fields.sbiFlatBmRemarks !== undefined ? fields.sbiFlatBmRemarks : (fields.sbiFlatRemarks || fields.remarksText || '')}
                onChange={e => {
                  handleChange('sbiFlatBmRemarks', e.target.value);
                  handleChange('sbiFlatRemarks', e.target.value);
                  handleChange('remarksText', e.target.value);
                }}
                disabled={isReadOnly}
                rows={3}
                placeholder="e.g. SUBJECT PROPERTY IS A 2 BHK FLAT, HAVING SUPER BUILT UP AREA: 1375.00 Sq.ft. PROPERTY LOCATED IN A DEVELOPED RESIDENTIAL AREA. ALL CIVIC AMENITIES ARE PRESENT WITHIN 2-3 KMS FROM THE PROPERTY. VALUATION HAS BEEN DONE FOR FLAT ONLY."
              />
            </Field>

            {/* Final Appraisal Text / Fair Market Value Statement */}
            <PrefillField
              label="Final Appraisal Text / Fair Market Value Statement"
              value={fields.sbiFlatBmFinalAppraisalText}
              onChange={(val: string) => {
                handleChange('sbiFlatBmFinalAppraisalText', val);
                handleChange('sbiFlatFinalAppraisalText', val);
                handleChange('finalAppraisalText', val);
              }}
              isReadOnly={isReadOnly}
              type="textarea"
              rows={3}
              tooltip=">>Auto calculating from [String concatenation of Property Spec variables, PRESENT MARKET VALUE, REALIZABLE VALUE, and FORCED SALE VALUE]<<"
              fallbackValue={autoAppraisalText}
            />

            {/* Place (Valuer Sign-off) & Date (Valuer Sign-off) */}
            <div className="grid md:grid-cols-2 gap-4">
              <PrefillField
                label="Place (Valuer Sign-off)"
                value={fields.sbiFlatValuerSignPlace}
                onChange={(val: string) => {
                  handleChange('sbiFlatValuerSignPlace', val);
                  handleChange('signaturePlace', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "Branch Address Details"<<'
                fallbackValue={fields.signaturePlace || fields.branchAddress || 'Bhubaneswar'}
              />

              <PrefillField
                label="Date (Valuer Sign-off)"
                type="date"
                value={fields.sbiFlatValuerSignDate}
                onChange={(val: string) => {
                  handleChange('sbiFlatValuerSignDate', val);
                  handleChange('signatureDate', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "DATE:"<<'
                fallbackValue={fields.signatureDate || fields.reportDate || pf.reportDate || ''}
              />
            </div>

            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
              sigKey="sbiFlatSignatureImage"
              sigClearedKey="sbiFlatSignatureImageCleared"
              stampKey="sbiFlatStampImage"
              stampClearedKey="sbiFlatStampImageCleared"
              includeKey="sbiFlatIncludeSignatureStamp"
            />

            {/* Branch Manager Verification Statement */}
            <PrefillField
              label="Branch Manager Verification Statement"
              value={fields.sbiFlatBmVerificationStatement}
              onChange={(val: string) => {
                handleChange('sbiFlatBmVerificationStatement', val);
                handleChange('bmVerificationStatement', val);
              }}
              isReadOnly={isReadOnly}
              type="textarea"
              rows={3}
              tooltip=">>Auto calculating from [String concatenation of Inspection Date and Fair Market Value]<<"
              fallbackValue={autoBmVerificationStatement}
            />

            {/* Date (Branch Manager Sign-off) */}
            <Field label="Date (Branch Manager Sign-off)">
              <BaseDateInput
                value={fields.sbiFlatBmSignDate || fields.bmSignatureDate || ''}
                onChange={(val) => {
                  handleChange('sbiFlatBmSignDate', val);
                  handleChange('bmSignatureDate', val);
                }}
                disabled={isReadOnly}
              />
            </Field>
          </div>

            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Branch Manager Signature & Official Seal"
              sigKey="sbiFlatManagerSignatureImage"
              sigClearedKey="sbiFlatManagerSignatureImageCleared"
              stampKey="sbiFlatManagerStampImage"
              stampClearedKey="sbiFlatManagerStampImageCleared"
              includeKey="sbiFlatIncludeManagerSignatureStamp"
              sigLabel='Manager Signature (above "Signature" text)'
              stampLabel='Manager Seal / Stamp (below Name & Seal)'
            />

          {/* Container 2: DECLARATION FROM VALUERS (Color: Light Red #ffebee) */}
          <div style={{ backgroundColor: '#ffebee', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-rose-200">
            {/* Header Title inside light red box */}
            <div className="border-b border-rose-300 pb-2 flex justify-between items-center">
              <h3 className="font-bold text-rose-900 text-sm uppercase tracking-wider">
                DECLARATION FROM VALUERS
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleAllDeclarations}
                  disabled={isReadOnly}
                  className="text-[11px] font-semibold text-rose-800 bg-rose-100 hover:bg-rose-200 px-2.5 py-1 rounded-md border border-rose-300 transition-colors cursor-pointer"
                >
                  {allDeclarationsChecked ? 'Deselect All' : 'Select All'}
                </button>
                <span className="text-[11px] font-semibold text-rose-800 bg-rose-100 px-2 py-0.5 rounded-full border border-rose-300">
                  Statements a to z
                </span>
              </div>
            </div>

            {/* Declarations (Statements a to z) Grid of Checkboxes */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-rose-950 uppercase tracking-wider">
                  Declarations (Statements a to z)
                </label>
                <span className="text-[11px] text-rose-700 italic">
                  26 Affirmation Statements
                </span>
              </div>
              <div className="grid md:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto p-2 border border-rose-200/70 rounded-xl bg-white/70">
                {DECLARATION_STATEMENTS.map(item => (
                  <label
                    key={item.id}
                    className="flex items-start gap-2.5 p-2.5 rounded-lg border border-rose-100 bg-white hover:bg-rose-50/50 cursor-pointer transition-colors shadow-2xs"
                  >
                    <input
                      type="checkbox"
                      checked={isStatementChecked(item.id)}
                      onChange={e => handleToggleStatement(item.id, e.target.checked)}
                      disabled={isReadOnly}
                      className="w-4 h-4 mt-0.5 rounded border-rose-300 text-rose-600 focus:ring-rose-500 shrink-0"
                    />
                    <div className="text-xs text-slate-800 leading-relaxed text-justify">
                      <span className="font-bold text-rose-900 mr-1">{item.id}.</span>
                      {item.text}
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Date (Declaration Sign-off) & Place (Declaration Sign-off) */}
            <div className="grid md:grid-cols-2 gap-4">
              <PrefillField
                label="Date (Declaration Sign-off)"
                type="date"
                value={fields.sbiDeclarationSignDate}
                onChange={(val: string) => {
                  handleChange('sbiDeclarationSignDate', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "DATE:"<<'
                fallbackValue={fields.signatureDate || fields.reportDate || pf.reportDate || ''}
              />

              <PrefillField
                label="Place (Declaration Sign-off)"
                value={fields.sbiDeclarationSignPlace}
                onChange={(val: string) => {
                  handleChange('sbiDeclarationSignPlace', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "Branch Address Details"<<'
                fallbackValue={fields.signaturePlace || fields.branchAddress || 'Bhubaneswar'}
              />
            </div>

            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
              sigKey="sbiFlatSignatureImage"
              sigClearedKey="sbiFlatSignatureImageCleared"
              stampKey="sbiFlatStampImage"
              stampClearedKey="sbiFlatStampImageCleared"
              includeKey="sbiFlatIncludeSignatureStamp"
            />
          </div>
        </div>
      </Section>

      {/* ── Section 9: Valuation Particulars & Conduct ── */}
      <Section id="sbi-flat-particulars-conduct-justification" title="Valuation Particulars & Conduct" number={9} defaultOpen={true}>
        <div className="space-y-6">
          {/* Container 1: VALUATION PARTICULARS (11-POINT GRID) (Color: Light Gray #f5f5f5) */}
          <div style={{ backgroundColor: '#f5f5f5', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-slate-300">
            {/* Header Title inside light gray box */}
            <div className="border-b border-slate-300 pb-2 flex justify-between items-center">
              <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wider">
                VALUATION PARTICULARS (11-POINT GRID)
              </h3>
              <span className="text-[11px] font-semibold text-slate-700 bg-slate-200 px-2 py-0.5 rounded-full border border-slate-300">
                Statutory 11-Point Grid
              </span>
            </div>

            <div className="grid md:grid-cols-2 gap-4">
              {/* 1 Background information of the asset being valued; */}
              <Field label="1 Background information of the asset being valued;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(0, fields.propertyDescription || '')}
                  onChange={e => handleParticularsChange(0, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 2 Purpose of valuation and appointing authority */}
              <Field label="2 Purpose of valuation and appointing authority">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={fields.particularsItems && fields.particularsItems[1] !== undefined ? fields.particularsItems[1] : (fields.sbiParticularsPurposeAppointing ?? '')}
                  onChange={e => {
                    handleParticularsChange(1, e.target.value);
                    handleChange('sbiParticularsPurposeAppointing', e.target.value);
                  }}
                  disabled={isReadOnly}
                  rows={3}
                  placeholder="Enter purpose of valuation and appointing authority..."
                />
              </Field>

              {/* 3 Identity of the Valuers and any other experts involved in the valuation; */}
              <Field label="3 Identity of the Valuers and any other experts involved in the valuation;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(2, 'As it is a land & building valuation (We are authorized Valuers for L& B). So, there is no need to appoint an expert for this valuation.')}
                  onChange={e => handleParticularsChange(2, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 4 Disclosure of Valuers interest or conflict, if any; */}
              <Field label="4 Disclosure of Valuers interest or conflict, if any;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(3, 'No such interest is involved')}
                  onChange={e => handleParticularsChange(3, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 5 Date of appointment, valuation date and date of report; */}
              <PrefillField
                label="5 Date of appointment, valuation date and date of report;"
                value={fields.particularsItems && fields.particularsItems[4] !== undefined ? fields.particularsItems[4] : ''}
                onChange={(val: string) => {
                  handleParticularsChange(4, val);
                }}
                isReadOnly={isReadOnly}
                type="textarea"
                rows={3}
                tooltip='>>Auto calculating from section I. GENERAL, "2. a) Date of inspection" and COVER PAGE "DATE:"<<'
                fallbackValue={autoDatesParticulars}
              />

              {/* 6 Inspections and/or investigations undertaken; */}
              <Field label="6 Inspections and/or investigations undertaken;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(5, 'We Identify the property by customer')}
                  onChange={e => handleParticularsChange(5, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 7 Nature and sources of the information used or relied upon; */}
              <Field label="7 Nature and sources of the information used or relied upon;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(6, 'Market transaction values are collected from nearby Builder, Brokers, Local People regarding land value & cost of construction of the building has been derived on basis of CPWD/OPWD rate & Contractors information.')}
                  onChange={e => handleParticularsChange(6, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 8 Procedures adopted in carrying out the valuation and valuation standards followed; */}
              <Field label="8 Procedures adopted in carrying out the valuation and valuation standards followed;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(7, 'Land & Building Method. Land value arrived by comparing similar land parcels in that locality while building value arrived by cost incurred to construct a similar house as on date')}
                  onChange={e => handleParticularsChange(7, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 9 Restrictions on use of the report, if any; */}
              <Field label="9 Restrictions on use of the report, if any;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(8, 'No such restrictions founds')}
                  onChange={e => handleParticularsChange(8, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 10 Major factors that were taken into account during the valuation; */}
              <Field label="10 Major factors that were taken into account during the valuation;">
                <textarea
                  className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                  value={getParticularsVal(9, 'The identification of the property, topography, surrounding development, road development etc')}
                  onChange={e => handleParticularsChange(9, e.target.value)}
                  disabled={isReadOnly}
                  rows={3}
                />
              </Field>

              {/* 11 Caveats, limitations and disclaimers to the extent they explain or elucidate the limitations faced by valuers... */}
              <div className="md:col-span-2">
                <Field label="11 Caveats, limitations and disclaimers to the extent they explain or elucidate the limitations faced by valuers...">
                  <textarea
                    className={inputCls + ' text-justify min-h-20 text-xs bg-white'}
                    value={getParticularsVal(10, 'No such Caveats and limitation.')}
                    onChange={e => handleParticularsChange(10, e.target.value)}
                    disabled={isReadOnly}
                    rows={3}
                  />
                </Field>
              </div>
            </div>
          </div>

          {/* Container 2: MODEL CODE OF CONDUCT FOR VALUERS (Color: Light Indigo #e8eaf6) */}
          <div style={{ backgroundColor: '#e8eaf6', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-indigo-200">
            {/* Header Title inside light indigo box */}
            <div className="border-b border-indigo-300 pb-2 flex justify-between items-center">
              <h3 className="font-bold text-indigo-900 text-sm uppercase tracking-wider">
                MODEL CODE OF CONDUCT FOR VALUERS
              </h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleAllConduct}
                  disabled={isReadOnly}
                  className="text-[11px] font-semibold text-indigo-800 bg-indigo-100 hover:bg-indigo-200 px-2.5 py-1 rounded-md border border-indigo-300 transition-colors cursor-pointer"
                >
                  {allConductChecked ? 'Deselect All' : 'Select All'}
                </button>
                <span className="text-[11px] font-semibold text-indigo-800 bg-indigo-100 px-2 py-0.5 rounded-full border border-indigo-300">
                  Points 1 to 30
                </span>
              </div>
            </div>

            {/* Code of Conduct Statements (Points 1 to 30) Grid of Checkboxes */}
            <div className="space-y-2">
              <div className="flex justify-between items-center">
                <label className="text-xs font-bold text-indigo-950 uppercase tracking-wider">
                  Code of Conduct Statements (Points 1 to 30)
                </label>
                <span className="text-[11px] text-indigo-700 italic">
                  30 Statutory Standards & Ethics
                </span>
              </div>
              <div className="grid md:grid-cols-2 gap-3 max-h-[500px] overflow-y-auto p-2 border border-indigo-200/70 rounded-xl bg-white/70">
                {CODE_OF_CONDUCT_POINTS.map(item => (
                  <label
                    key={item.num}
                    className="flex items-start gap-2.5 p-2.5 rounded-lg border border-indigo-100 bg-white hover:bg-indigo-50/50 cursor-pointer transition-colors shadow-2xs"
                  >
                    <input
                      type="checkbox"
                      checked={isConductChecked(item.num)}
                      onChange={e => handleToggleConduct(item.num, e.target.checked)}
                      disabled={isReadOnly}
                      className="w-4 h-4 mt-0.5 rounded border-indigo-300 text-indigo-600 focus:ring-indigo-500 shrink-0"
                    />
                    <div className="text-xs text-slate-800 leading-relaxed text-justify">
                      <span className="font-bold text-indigo-900 mr-1">{item.num}.</span>
                      {item.text}
                    </div>
                  </label>
                ))}
              </div>
            </div>

            {/* Date (Code of Conduct Sign-off) & Place (Code of Conduct Sign-off) */}
            <div className="grid md:grid-cols-2 gap-4">
              <PrefillField
                label="Date (Code of Conduct Sign-off)"
                type="date"
                value={fields.sbiConductSignDate}
                onChange={(val: string) => {
                  handleChange('sbiConductSignDate', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "DATE:"<<'
                fallbackValue={fields.signatureDate || fields.reportDate || pf.reportDate || ''}
              />

              <PrefillField
                label="Place (Code of Conduct Sign-off)"
                value={fields.sbiConductSignPlace}
                onChange={(val: string) => {
                  handleChange('sbiConductSignPlace', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "Branch Address Details"<<'
                fallbackValue={fields.signaturePlace || fields.branchAddress || 'Bhubaneswar'}
              />
            </div>

            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
              sigKey="sbiFlatSignatureImage"
              sigClearedKey="sbiFlatSignatureImageCleared"
              stampKey="sbiFlatStampImage"
              stampClearedKey="sbiFlatStampImageCleared"
              includeKey="sbiFlatIncludeSignatureStamp"
            />
          </div>

          {/* Container 3: JUSTIFICATION OF VALUATION REPORT (Color: Light Coral #ffe0b2) */}
          <div style={{ backgroundColor: '#ffe0b2', padding: '20px', borderRadius: '12px' }} className="space-y-6 border border-amber-300">
            {/* Header Title inside light coral box */}
            <div className="border-b border-amber-400/80 pb-2 flex justify-between items-center">
              <h3 className="font-bold text-amber-950 text-sm uppercase tracking-wider">
                JUSTIFICATION OF VALUATION REPORT
              </h3>
              <span className="text-[11px] font-semibold text-amber-900 bg-amber-100 px-2 py-0.5 rounded-full border border-amber-300">
                Govt. Benchmark vs Market Value Justification
              </span>
            </div>

            {/* Bank Address Block (TO, THE ASST. GENERAL MANAGER...) */}
            <PrefillField
              label="Bank Address Block (TO, THE ASST. GENERAL MANAGER...)"
              value={fields.sbiJustificationBankAddress}
              onChange={(val: string) => {
                handleChange('sbiJustificationBankAddress', val);
              }}
              isReadOnly={isReadOnly}
              type="textarea"
              rows={4}
              tooltip='>>Prefill from section COVER PAGE, "STATE BANK OF INDIA, RBO, [Branch Address Details]"<<'
              fallbackValue={fallbackBankAddressBlock}
            />

            {/* Sub: - Justification of valuation Report of */}
            <PrefillField
              label="Sub: - Justification of valuation Report of"
              value={fields.sbiJustificationSubject}
              onChange={(val: string) => {
                handleChange('sbiJustificationSubject', val);
                handleChange('justificationLetterSubject', val);
              }}
              isReadOnly={isReadOnly}
              tooltip='>>Auto calculating from ["Justification of valuation Report of " + NAME OF THE OWNER]<<'
              fallbackValue={autoJustificationSub}
            />

            {/* Property Description Block (The subject property bearing...) */}
            <PrefillField
              label="Property Description Block (The subject property bearing...)"
              value={fields.sbiJustificationPropertyDesc}
              onChange={(val: string) => {
                handleChange('sbiJustificationPropertyDesc', val);
              }}
              isReadOnly={isReadOnly}
              type="textarea"
              rows={3}
              tooltip=">>Auto calculating from [VALUATION OF FLAT BEARING KHATA NO:]<<"
              fallbackValue={autoPropertyDescBlock}
            />

            {/* Justification Statement (Govt. Value vs Market Value rationale) */}
            <Field label="Justification Statement (Govt. Value vs Market Value rationale)">
              <textarea
                className={inputCls + ' text-justify min-h-24 bg-white'}
                value={fields.sbiJustificationStatement !== undefined ? fields.sbiJustificationStatement : (fields.justificationLetterBody || '')}
                onChange={e => {
                  handleChange('sbiJustificationStatement', e.target.value);
                  handleChange('justificationLetterBody', e.target.value);
                }}
                disabled={isReadOnly}
                rows={4}
                placeholder="There is a very high difference between Govt. Value and market Value. Govt. Benchmark Value is not revised for that locality recently..."
              />
            </Field>

            {/* Date (Justification Sign-off) & Place (Justification Sign-off) */}
            <div className="grid md:grid-cols-2 gap-4">
              <PrefillField
                label="Date (Justification Sign-off)"
                type="date"
                value={fields.sbiJustificationSignDate}
                onChange={(val: string) => {
                  handleChange('sbiJustificationSignDate', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "DATE:"<<'
                fallbackValue={fields.signatureDate || fields.reportDate || pf.reportDate || ''}
              />

              <PrefillField
                label="Place (Justification Sign-off)"
                value={fields.sbiJustificationSignPlace}
                onChange={(val: string) => {
                  handleChange('sbiJustificationSignPlace', val);
                }}
                isReadOnly={isReadOnly}
                tooltip='>>Prefill from section COVER PAGE, "Branch Address Details"<<'
                fallbackValue={fields.signaturePlace || fields.branchAddress || 'Bhubaneswar'}
              />
            </div>

            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
              sigKey="sbiFlatSignatureImage"
              sigClearedKey="sbiFlatSignatureImageCleared"
              stampKey="sbiFlatStampImage"
              stampClearedKey="sbiFlatStampImageCleared"
              includeKey="sbiFlatIncludeSignatureStamp"
            />
          </div>
        </div>
      </Section>

      {/* ── Section: Base Documents ── */}
      <BaseDocumentsSection
        title="Documents" sectionNumber={10}
        {...getDocumentSectionProps(fields)}
        isReadOnly={isReadOnly}
        sectionId="section-documents"
      />

      {/* ── Section: Base Maps ── */}
      <BaseMapsSection
        title="Maps" sectionNumber={11}
        {...getMapSectionProps(fields)}
        latitude={fields.latitude}
        longitude={fields.longitude}
        hasExternalCoordinatesField={true}
        coordinatesSectionName="Location Details"
        technicalAddress={fields.postalAddress || ''}
        propertyAddress={fields.propertyDescription || ''}
        fields={fields}
        isReadOnly={isReadOnly}
        sectionId="section-maps"
      />

      {/* ── Section: Photographs ── */}
      <BasePhotographsSection
        title="Photographs" sectionNumber={12}
        {...getPhotoSectionProps(fields)}
        isReadOnly={isReadOnly}
        sectionId="section-photographs"
      />
          {/* ── Standard Sticky Bottom Action Bar with 4 Buttons ── */}
          <ReportActionBar
            isReadOnly={isReadOnly}
            userRole={userRole}
            autoSaveStatus={saving ? 'saving' : saveError ? 'error' : saveSuccess ? 'saved' : 'idle'}
            message={saveError ? { text: saveError, type: 'error' } : saveSuccess ? { text: 'Report saved / submitted successfully!', type: 'success' } : null}
            loading={saving}
            onSaveDraft={handleSaveInternal}
            onSubmit={handleSubmitInternal}
            onPreviewPDF={handlePreviewPdfInternal}
            onDownloadPDF={handleDownloadPdfInternal}
          />
        </div>

        {/* ── Right Sections Nav Panel ── */}
        <FloatingNavigator sections={NAV_SECTIONS} />
      </div>

    </div>
  );
}
