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
  useMapUploadHandlers,
  useDocumentUploadHandlers,
  usePhotoUploadHandlers,
  UnitInput,
  SelectWithCustom,
  STANDARD_STRUCTURE_OPTIONS,
  BaseDateInput,
  resolveReportService,
  resolveReportSubject,
  resolveInitialPurposeValue,
} from '../BaseBankReportComponents';
import { formatIndianCurrency, rupeesInWords } from '@/lib/numberToWords';
import { formatReportDate } from '@/lib/pdf-bank-renderer';

export const IDBI_ABOVE_5CR_CONFIG: BankConfig = {
  bankId: 'IDBI BANK',
  subTemplateId: 'ABOVE 5CR',
  displayName: 'IDBI Bank — ABOVE 5CR',
  defaultValues: {},
  getPDFRenderer: (data, projectCode) => {
    const { PDFSBIFlatAndApartmentRenderer } = require('@/lib/banks/pdf-sbi-flat-and-apartment-renderer');
    return new PDFSBIFlatAndApartmentRenderer({
      bankName: 'IDBI BANK',
      ...data,
      formatYearOfConstructionAsYears: true,
    }, projectCode);
  },
};

export interface IDBIAbove5CRProps extends BankReportBuilderProps {
  initialData?: any;
  isReadOnly?: boolean;
}

export default function IDBIBankAbove5CR({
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
}: IDBIAbove5CRProps) {
  const isReadOnly = isReadOnlyProp || status === 'COMPLETED';
  const earliestVisit = useMemo(() => getEarliestFieldVisit(bucketImages, prefill), [bucketImages, prefill]);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // ── Initial State with Pure Project Prefill & Dual Mode Support ──
  const initialFields = useMemo(() => {
    const saved = rawInitialFields || initialData?.reportData || {};
    const pf = (prefill || {}) as any;

    return {
      // Mode Toggle: 'FLAT' | 'LAND_AND_BUILDING'
      propertyValuationType: saved.propertyValuationType || 'FLAT',

      // Header Address
      toAuthority: saved.toAuthority !== undefined ? saved.toAuthority : 'THE ASST. GENERAL MANAGER,',
      bankName: saved.bankName !== undefined ? saved.bankName : (pf.bankName || 'IDBI BANK,'),
      rboOffice: saved.rboOffice !== undefined ? saved.rboOffice : '',
      branchAddress: saved.branchAddress !== undefined ? saved.branchAddress : '',
      districtState: saved.districtState !== undefined ? saved.districtState : '',

      // Metadata
      refNo: saved.refNo || projectCode || '',
      reportDate: saved.reportDate || pf.reportDate || formatReportDate(new Date().toISOString()),
      borrowerName: saved.borrowerName || pf.customerName || pf.applicantName || '',

      // I. GENERAL
      purposeOfValuation: resolveInitialPurposeValue(saved.purposeOfValuation, pf, saved),
      inspectionDate: saved.inspectionDate || pf.inspectionDate || '',
      valuationDate: saved.valuationDate || pf.reportDate || formatReportDate(new Date().toISOString()),
      documentsProduced: saved.documentsProduced || ['Sale Deed', '', ''],
      ownerNameAndAddress: saved.ownerNameAndAddress !== undefined ? saved.ownerNameAndAddress : (pf.propertyOwner || pf.applicantName || ''),
      propertyDescription: saved.propertyDescription !== undefined ? saved.propertyDescription : (pf.propertyAddress || ''),

      // Location
      plotNo: saved.plotNo !== undefined ? saved.plotNo : (pf.plotNo || ''),
      doorNo: saved.doorNo !== undefined ? saved.doorNo : '',
      tsNoVillage: saved.tsNoVillage !== undefined ? saved.tsNoVillage : (pf.mouza || ''),
      wardTaluka: saved.wardTaluka !== undefined ? saved.wardTaluka : '',
      mandalDistrict: saved.mandalDistrict !== undefined ? saved.mandalDistrict : (pf.district ? `${pf.district}, Odisha` : 'Khurda, Odisha'),
      postalAddress: saved.postalAddress !== undefined ? saved.postalAddress : (pf.propertyAddress || ''),

      // Classification
      cityTown: saved.cityTown !== undefined ? saved.cityTown : '',
      residentialArea: saved.residentialArea !== undefined ? saved.residentialArea : '',
      commercialArea: saved.commercialArea !== undefined ? saved.commercialArea : '',
      industrialArea: saved.industrialArea !== undefined ? saved.industrialArea : '',
      classificationHighMiddlePoor: saved.classificationHighMiddlePoor !== undefined ? saved.classificationHighMiddlePoor : '',
      classificationUrbanRural: saved.classificationUrbanRural !== undefined ? saved.classificationUrbanRural : '',
      localBodyLimit: saved.localBodyLimit !== undefined ? saved.localBodyLimit : '',
      govtEnactmentsCovered: saved.govtEnactmentsCovered !== undefined ? saved.govtEnactmentsCovered : '',
      agriculturalConversion: saved.agriculturalConversion !== undefined ? saved.agriculturalConversion : '',

      // Boundaries (Point 13)
      boundaryEastVerification: saved.boundaryEastVerification !== undefined ? saved.boundaryEastVerification : '',
      boundaryEastDocument: saved.boundaryEastDocument !== undefined ? saved.boundaryEastDocument : (pf.boundaryEast || ''),
      boundaryWestVerification: saved.boundaryWestVerification !== undefined ? saved.boundaryWestVerification : '',
      boundaryWestDocument: saved.boundaryWestDocument !== undefined ? saved.boundaryWestDocument : (pf.boundaryWest || ''),
      boundaryNorthVerification: saved.boundaryNorthVerification !== undefined ? saved.boundaryNorthVerification : '',
      boundaryNorthDocument: saved.boundaryNorthDocument !== undefined ? saved.boundaryNorthDocument : (pf.boundaryNorth || ''),
      boundarySouthVerification: saved.boundarySouthVerification !== undefined ? saved.boundarySouthVerification : '',
      boundarySouthDocument: saved.boundarySouthDocument !== undefined ? saved.boundarySouthDocument : (pf.boundarySouth || ''),

      // Dimensions (Point 14.1 & 14.2)
      dimensionEastDeed: saved.dimensionEastDeed !== undefined ? saved.dimensionEastDeed : '',
      dimensionEastActual: saved.dimensionEastActual !== undefined ? saved.dimensionEastActual : '',
      dimensionWestDeed: saved.dimensionWestDeed !== undefined ? saved.dimensionWestDeed : '',
      dimensionWestActual: saved.dimensionWestActual !== undefined ? saved.dimensionWestActual : '',
      dimensionNorthDeed: saved.dimensionNorthDeed !== undefined ? saved.dimensionNorthDeed : '',
      dimensionNorthActual: saved.dimensionNorthActual !== undefined ? saved.dimensionNorthActual : '',
      dimensionSouthDeed: saved.dimensionSouthDeed !== undefined ? saved.dimensionSouthDeed : '',
      dimensionSouthActual: saved.dimensionSouthActual !== undefined ? saved.dimensionSouthActual : '',

      // Coordinates
      latitude: saved.latitude !== undefined ? saved.latitude : (pf.latitude || ''),
      longitude: saved.longitude !== undefined ? saved.longitude : (pf.longitude || ''),
      coordinatesText: saved.coordinatesText !== undefined ? saved.coordinatesText : '',

      extentOfProjectSite: saved.extentOfProjectSite !== undefined ? saved.extentOfProjectSite : '',
      extentConsideredValuation: saved.extentConsideredValuation !== undefined ? saved.extentConsideredValuation : '',
      occupancyStatusOwnerTenant: saved.occupancyStatusOwnerTenant !== undefined ? saved.occupancyStatusOwnerTenant : '',
      approvedPlanValidity: saved.approvedPlanValidity !== undefined ? saved.approvedPlanValidity : '',
      approvedPlanAuthority: saved.approvedPlanAuthority !== undefined ? saved.approvedPlanAuthority : '',
      approvedPlanAuthenticity: saved.approvedPlanAuthenticity !== undefined ? saved.approvedPlanAuthenticity : 'Yes, Verified from the authenticated authority',
      valuerCommentsOnPlan: saved.valuerCommentsOnPlan !== undefined ? saved.valuerCommentsOnPlan : 'Yes, The approval plan is authenticated',

      // ── FLAT SPECIFIC DEFAULTS ──
      natureOfApartment: saved.natureOfApartment !== undefined ? saved.natureOfApartment : '',
      aptLocationTsNo: saved.aptLocationTsNo !== undefined ? saved.aptLocationTsNo : '',
      aptLocationBlockNo: saved.aptLocationBlockNo !== undefined ? saved.aptLocationBlockNo : '',
      aptLocationWardNo: saved.aptLocationWardNo !== undefined ? saved.aptLocationWardNo : '',
      aptLocationVillageCorp: saved.aptLocationVillageCorp !== undefined ? saved.aptLocationVillageCorp : '',
      aptLocationDoorRoadPin: saved.aptLocationDoorRoadPin !== undefined ? saved.aptLocationDoorRoadPin : '',
      localityDescription: saved.localityDescription !== undefined ? saved.localityDescription : '',
      yearOfConstruction: saved.yearOfConstruction !== undefined ? saved.yearOfConstruction : '',
      numberOfFloors: saved.numberOfFloors !== undefined ? saved.numberOfFloors : '',
      typeOfStructure: saved.typeOfStructure !== undefined ? saved.typeOfStructure : '',
      dwellingUnitsCount: saved.dwellingUnitsCount !== undefined ? saved.dwellingUnitsCount : '',
      qualityOfConstruction: saved.qualityOfConstruction !== undefined ? saved.qualityOfConstruction : '',
      appearanceOfBuilding: saved.appearanceOfBuilding !== undefined ? saved.appearanceOfBuilding : '',
      maintenanceOfBuilding: saved.maintenanceOfBuilding !== undefined ? saved.maintenanceOfBuilding : '',
      facilityLift: saved.facilityLift !== undefined ? saved.facilityLift : '',
      facilityWaterSupply: saved.facilityWaterSupply !== undefined ? saved.facilityWaterSupply : '',
      facilitySewerage: saved.facilitySewerage !== undefined ? saved.facilitySewerage : '',
      facilityCarParking: saved.facilityCarParking !== undefined ? saved.facilityCarParking : '',
      facilityCompoundWall: saved.facilityCompoundWall !== undefined ? saved.facilityCompoundWall : '',
      facilityPavement: saved.facilityPavement !== undefined ? saved.facilityPavement : '',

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
      flatMaintenanceCondition: saved.flatMaintenanceCondition !== undefined ? saved.flatMaintenanceCondition : '',
      saleDeedExecutedName: saved.saleDeedExecutedName !== undefined ? saved.saleDeedExecutedName : (pf.propertyOwner || pf.applicantName || ''),
      undividedLandArea: saved.undividedLandArea !== undefined ? saved.undividedLandArea : '',
      superBuiltUpArea: saved.superBuiltUpArea !== undefined ? saved.superBuiltUpArea : '',
      floorSpaceIndex: saved.floorSpaceIndex !== undefined ? saved.floorSpaceIndex : '',
      carpetArea: saved.carpetArea !== undefined ? saved.carpetArea : '',
      poshClassMediumOrdinary: saved.poshClassMediumOrdinary !== undefined ? saved.poshClassMediumOrdinary : '',
      usageResidentialCommercial: saved.usageResidentialCommercial !== undefined ? saved.usageResidentialCommercial : '',
      flatOccupancyOwnerTenant: saved.flatOccupancyOwnerTenant !== undefined ? saved.flatOccupancyOwnerTenant : '',
      monthlyRentIfRented: saved.monthlyRentIfRented !== undefined ? saved.monthlyRentIfRented : '',

      marketabilityRating: saved.marketabilityRating !== undefined ? saved.marketabilityRating : '',
      factorsFavoringPotentialValue: saved.factorsFavoringPotentialValue !== undefined ? saved.factorsFavoringPotentialValue : '',
      negativeFactorsObserved: saved.negativeFactorsObserved !== undefined ? saved.negativeFactorsObserved : '',

      comparableSaleInstancesRate: saved.comparableSaleInstancesRate !== undefined ? saved.comparableSaleInstancesRate : '',
      adoptedBasicCompositeRate: saved.adoptedBasicCompositeRate !== undefined ? saved.adoptedBasicCompositeRate : '',
      rateBreakupBuildingServices: saved.rateBreakupBuildingServices !== undefined ? saved.rateBreakupBuildingServices : '',
      rateBreakupLandOthers: saved.rateBreakupLandOthers !== undefined ? saved.rateBreakupLandOthers : '',
      guidelineRateLandText: saved.guidelineRateLandText !== undefined ? saved.guidelineRateLandText : '',

      depreciatedBuildingRateAnnualFormula: saved.depreciatedBuildingRateAnnualFormula !== undefined ? saved.depreciatedBuildingRateAnnualFormula : '',
      replacementCostOfFlat: saved.replacementCostOfFlat !== undefined ? saved.replacementCostOfFlat : '',
      buildingAge: saved.buildingAge !== undefined ? saved.buildingAge : '',
      buildingLife: saved.buildingLife !== undefined ? saved.buildingLife : '',
      depreciationSalvagePercentage: saved.depreciationSalvagePercentage !== undefined ? saved.depreciationSalvagePercentage : 'Considering straight-line method of depreciation.',
      depreciationRatio: saved.depreciationRatio !== undefined ? saved.depreciationRatio : '',

      finalDepreciatedBuildingRate: saved.finalDepreciatedBuildingRate !== undefined ? saved.finalDepreciatedBuildingRate : '0',
      finalRateLandOther: saved.finalRateLandOther !== undefined ? saved.finalRateLandOther : '0',
      finalTotalCompositeRate: saved.finalTotalCompositeRate !== undefined ? saved.finalTotalCompositeRate : '0',

      // Flat 10-item breakdown
      valFlatPresentValue: saved.valFlatPresentValue !== undefined ? saved.valFlatPresentValue : '0',
      valCarParking: saved.valCarParking !== undefined ? saved.valCarParking : '0',
      valWardrobes: saved.valWardrobes !== undefined ? saved.valWardrobes : '0',
      valModularKitchen: saved.valModularKitchen !== undefined ? saved.valModularKitchen : '0',
      valCupboard: saved.valCupboard !== undefined ? saved.valCupboard : '0',
      valInteriorDecorations: saved.valInteriorDecorations !== undefined ? saved.valInteriorDecorations : '0',
      valElectricityDeposits: saved.valElectricityDeposits !== undefined ? saved.valElectricityDeposits : '0',
      valExtraGrillCollapsible: saved.valExtraGrillCollapsible !== undefined ? saved.valExtraGrillCollapsible : '0',
      valPotentialValue: saved.valPotentialValue !== undefined ? saved.valPotentialValue : '0',
      valOthers: saved.valOthers !== undefined ? saved.valOthers : '0',
      valTotalEstimated: saved.valTotalEstimated !== undefined ? saved.valTotalEstimated : '0',

      // ── LAND & BUILDING SPECIFIC DEFAULTS ──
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
      landTotalExtent: saved.landTotalExtent || ((pf.plotArea) ? `${pf.plotArea} Sq.ft.` : ''),
      landPrevailingMarketRate: saved.landPrevailingMarketRate || '',
      landGuidelineRate: saved.landGuidelineRate || '',
      landAdoptedRate: saved.landAdoptedRate || '',
      landEstimatedMarketValue: saved.landEstimatedMarketValue || '',

      bldgType: saved.bldgType || '',
      bldgTypeConstruction: saved.bldgTypeConstruction || '',
      bldgYearConstruction: saved.bldgYearConstruction || '',
      bldgNumberFloorsHeight: saved.bldgNumberFloorsHeight || "Height: 10'-0\"",
      bldgPlinthActualText: saved.bldgPlinthActualText || '',
      bldgConditionExterior: saved.bldgConditionExterior || '',
      bldgConditionInterior: saved.bldgConditionInterior || '',
      bldgApprovedPlanDateValidity: saved.bldgApprovedPlanDateValidity || '',
      bldgApprovedPlanAuthority: saved.bldgApprovedPlanAuthority || '',
      bldgApprovedPlanGenuineness: saved.bldgApprovedPlanGenuineness || '',
      bldgValuerCommentsPlan: saved.bldgValuerCommentsPlan || 'Not Applicable',
      bldgAge: saved.bldgAge || '',
      bldgResidualLife: saved.bldgResidualLife || '',

      // Land & Bldg Abstract Matrix
      abstractGovtLand: saved.abstractGovtLand || '0',
      abstractMarketLand: saved.abstractMarketLand || '0',
      abstractRealizableLand: saved.abstractRealizableLand || '0',
      abstractDistressLand: saved.abstractDistressLand || '0',
      abstractGovtBldg: saved.abstractGovtBldg || '0',
      abstractMarketBldg: saved.abstractMarketBldg || '0',
      abstractRealizableBldg: saved.abstractRealizableBldg || '0',
      abstractDistressBldg: saved.abstractDistressBldg || '0',
      abstractGovtTotal: saved.abstractGovtTotal || '0',
      abstractMarketTotal: saved.abstractMarketTotal || '0',
      abstractRealizableTotal: saved.abstractRealizableTotal || '0',
      abstractDistressTotal: saved.abstractDistressTotal || '0',

      // Shared Total Abstract
      abstractGovtValueLand: saved.abstractGovtValueLand !== undefined ? saved.abstractGovtValueLand : '0',
      abstractMarketValue: saved.abstractMarketValue !== undefined ? saved.abstractMarketValue : '0',
      abstractRealizablePct: saved.abstractRealizablePct !== undefined ? saved.abstractRealizablePct : '95',
      abstractRealizableValue: saved.abstractRealizableValue !== undefined ? saved.abstractRealizableValue : '0',
      abstractDistressPct: saved.abstractDistressPct !== undefined ? saved.abstractDistressPct : '85',
      abstractDistressValue: saved.abstractDistressValue !== undefined ? saved.abstractDistressValue : '0',
      abstractOrSayGovtLand: saved.abstractOrSayGovtLand !== undefined ? saved.abstractOrSayGovtLand : '0',
      abstractOrSayMarket: saved.abstractOrSayMarket !== undefined ? saved.abstractOrSayMarket : '0',
      abstractOrSayRealizable: saved.abstractOrSayRealizable !== undefined ? saved.abstractOrSayRealizable : '0',
      abstractOrSayDistress: saved.abstractOrSayDistress !== undefined ? saved.abstractOrSayDistress : '0',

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
      signatureDate: saved.signatureDate !== undefined ? saved.signatureDate : (pf.reportDate || ''),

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

  const [fields, setFields] = useState<any>(initialFields);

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

      const flatVal = Math.round(sba * compRate);
      const carPark = parseNum(fields.valCarParking);
      const totalEst = flatVal + carPark;

      const rPct = parsePct(fields.abstractRealizablePct, 100);
      const dPct = parsePct(fields.abstractDistressPct, 100);

      const realVal = Math.round((totalEst * rPct) / 100);
      const distVal = Math.round((totalEst * dPct) / 100);

      setFields((prev: any) => ({
        ...prev,
        finalTotalCompositeRate: compRate > 0 ? String(compRate) : prev.finalTotalCompositeRate,
        valFlatPresentValue: flatVal > 0 ? String(flatVal) : prev.valFlatPresentValue,
        valTotalEstimated: totalEst > 0 ? String(totalEst) : prev.valTotalEstimated,
        abstractMarketValue: totalEst > 0 ? String(totalEst) : prev.abstractMarketValue,
        abstractRealizableValue: realVal > 0 ? String(realVal) : prev.abstractRealizableValue,
        abstractDistressValue: distVal > 0 ? String(distVal) : prev.abstractDistressValue,
        abstractOrSayMarket: totalEst > 0 ? String(totalEst) : prev.abstractOrSayMarket,
        abstractOrSayRealizable: realVal > 0 ? String(realVal) : prev.abstractOrSayRealizable,
        abstractOrSayDistress: distVal > 0 ? String(distVal) : prev.abstractOrSayDistress,
        opinionMarketValueWords: prev.opinionMarketValueWords || (totalEst > 0 ? rupeesInWords(totalEst) : ''),
        opinionRealizableValueWords: prev.opinionRealizableValueWords || (realVal > 0 ? rupeesInWords(realVal) : ''),
        opinionDistressValueWords: prev.opinionDistressValueWords || (distVal > 0 ? rupeesInWords(distVal) : ''),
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
    try {
      await saveReportDraft(projectId, {
        reportData: fields,
        bankTemplate: 'IDBI BANK',
        subTemplate: 'ABOVE 5CR',
      });
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (e) {
      console.error('Failed to save IDBI report draft', e);
    } finally {
      setSaving(false);
    }
  };

  const handleDownloadPdfInternal = async () => {
    try {
      const { PDFSBIFlatAndApartmentRenderer } = require('@/lib/banks/pdf-sbi-flat-and-apartment-renderer');
      const renderer = new PDFSBIFlatAndApartmentRenderer({
        bankName: 'IDBI BANK',
        ...fields,
        formatYearOfConstructionAsYears: true,
      }, projectCode);
      const pdfBytes = await renderer.render();
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${sanitizeFilenameCode(`IDBI_Above_5CR_${fields.propertyValuationType}_${projectCode || projectId}`)}.pdf`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e) {
      console.error('Error generating IDBI PDF:', e);
    }
  };

  const isFlat = fields.propertyValuationType !== 'LAND_AND_BUILDING';

  return (
    <div className="space-y-6 pb-24">
      {/* ── Standardized Universal Bank Report Header ── */}
      <BankReportHeader
        bankName="IDBI Bank"
        subclass="ABOVE 5CR"
        serviceType={resolveReportService(prefill, fields)}
        subjectType={resolveReportSubject(prefill, fields)}
        layoutLabel={isFlat ? 'Flat / Apartment' : 'Land & Building'}
        prefill={prefill}
        clientType="organisation"
        category="Bank & FIS"
        onResetWizard={onResetWizard}
        title="Valuation Report Builder"
        description="Standard Statutory Bank Format addressing Asst. General Manager with full schedules."
        earliestVisit={earliestVisit}
        projectCode={projectCode}
        reworkNotes={(initialFields as any)?.reworkNotes}
        status={status}
      />

      {/* ── Section 1: Bank Authority & Customer Information ── */}
      <Section title="Bank Header, Reference & Ownership Details" number={1} defaultOpen={true}>
        <div className="grid md:grid-cols-3 gap-4">
          <Field label="Addressed To (Authority)">
            <input
              className={inputCls}
              value={fields.toAuthority}
              onChange={(e) => handleChange('toAuthority', e.target.value)}
              disabled={isReadOnly}
              placeholder="THE ASST. GENERAL MANAGER,"
            />
          </Field>
          <Field label="Bank Name">
            <input
              className={inputCls}
              value={fields.bankName}
              onChange={(e) => handleChange('bankName', e.target.value)}
              disabled={isReadOnly}
              placeholder="IDBI BANK,"
            />
          </Field>
          <Field label="RBO / Branch Office">
            <input
              className={inputCls}
              value={fields.rboOffice}
              onChange={(e) => handleChange('rboOffice', e.target.value)}
              disabled={isReadOnly}
              placeholder="JHARSUGUDA BRANCH, DIST: JHARSUGUDA, ODISHA"
            />
          </Field>
        </div>

        <div className="grid md:grid-cols-3 gap-4 mt-4">
          <Field label="Reference Number">
            <input
              className={inputCls}
              value={fields.refNo || projectCode || ''}
              placeholder="SMA-YYYY/MM-NNNN"
              disabled={true}
              readOnly={true}
            />
          </Field>
          <Field label="Valuation Report Date">
            <BaseDateInput
              value={fields.reportDate}
              onChange={(val) => handleChange('reportDate', val)}
              disabled={isReadOnly}
            />
          </Field>
          <Field label="Borrower / Owner Name">
            <input
              className={inputCls}
              value={fields.borrowerName}
              onChange={(e) => handleChange('borrowerName', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
        </div>

        <div className="mt-4">
          <Field label="1. Purpose for which the valuation is made">
            <textarea
              className={`${inputCls} text-justify`}
              rows={2}
              value={fields.purposeOfValuation ?? ''}
              onChange={(e) => handleChange('purposeOfValuation', e.target.value)}
              disabled={isReadOnly}
              placeholder="Enter purpose of valuation..."
            />
          </Field>
        </div>

        <div className="grid md:grid-cols-2 gap-4 mt-4">
          <Field label="Owner Details & Address (Point 4)">
            <textarea
              className={inputCls + ' min-h-[70px] text-justify'}
              value={fields.ownerNameAndAddress}
              onChange={(e) => handleChange('ownerNameAndAddress', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
          <Field label="Brief Description of Property (Point 5)">
            <textarea
              className={inputCls + ' min-h-[70px] text-justify'}
              value={fields.propertyDescription}
              onChange={(e) => handleChange('propertyDescription', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
        </div>
      </Section>

      {/* ── Section 2: General & Location Details (Points 6-21) ── */}
      <Section title="General, Location & Boundaries" number={2} defaultOpen={true}>
        <div className="grid md:grid-cols-4 gap-3">
          <Field label="Plot / Survey No.">
            <input
              className={inputCls}
              value={fields.plotNo}
              onChange={(e) => handleChange('plotNo', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
          <Field label="Door No.">
            <input
              className={inputCls}
              value={fields.doorNo}
              onChange={(e) => handleChange('doorNo', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
          <Field label="Mouza / Village / T.S. No">
            <input
              className={inputCls}
              value={fields.tsNoVillage}
              onChange={(e) => handleChange('tsNoVillage', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
          <Field label="District">
            <input
              className={inputCls}
              value={fields.mandalDistrict}
              onChange={(e) => handleChange('mandalDistrict', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
        </div>

        {/* Boundaries Dual Columns */}
        <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mt-4">3 / 13. Boundaries of the Property</h4>
        <div className="space-y-2 mt-2">
          {['East', 'West', 'North', 'South'].map((dir) => {
            const vKey = `boundary${dir}Verification`;
            const dKey = `boundary${dir}Document`;
            return (
              <div key={dir} className="grid grid-cols-3 gap-2 items-center">
                <span className="text-xs font-medium text-slate-700">{dir}</span>
                <input
                  className={inputCls + ' !py-1.5 text-xs'}
                  value={fields[dKey] || ''}
                  onChange={(e) => handleChange(dKey, e.target.value)}
                  disabled={isReadOnly}
                  placeholder="As per Document"
                />
                <input
                  className={inputCls + ' !py-1.5 text-xs'}
                  value={fields[vKey] || ''}
                  onChange={(e) => handleChange(vKey, e.target.value)}
                  disabled={isReadOnly}
                  placeholder="As per Verification"
                />
              </div>
            );
          })}
        </div>

        {/* Dimensions Dual Columns */}
        <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mt-4">14.1 Dimensions of the Site</h4>
        <div className="space-y-2 mt-2">
          {['East', 'West', 'North', 'South'].map((dir) => {
            const deedKey = `dimension${dir}Deed`;
            const actKey = `dimension${dir}Actual`;
            return (
              <div key={dir} className="grid grid-cols-3 gap-2 items-center">
                <span className="text-xs font-medium text-slate-700">{dir}</span>
                <input
                  className={inputCls + ' !py-1.5 text-xs'}
                  value={fields[deedKey] || ''}
                  onChange={(e) => handleChange(deedKey, e.target.value)}
                  disabled={isReadOnly}
                  placeholder="A - As per Deed"
                />
                <input
                  className={inputCls + ' !py-1.5 text-xs'}
                  value={fields[actKey] || ''}
                  onChange={(e) => handleChange(actKey, e.target.value)}
                  disabled={isReadOnly}
                  placeholder="B - Actual"
                />
              </div>
            );
          })}
        </div>

        <div className="grid md:grid-cols-3 gap-3 mt-4">
          <Field label="14.2 Coordinates Text">
            <input
              className={inputCls}
              value={fields.coordinatesText}
              onChange={(e) => handleChange('coordinatesText', e.target.value)}
              disabled={isReadOnly}
              placeholder="Latitude: 20.251088, Longitude: 85.787390"
            />
          </Field>
          <Field label="15. Extent of Site / Project">
            <input
              className={inputCls}
              value={fields.extentOfProjectSite}
              onChange={(e) => handleChange('extentOfProjectSite', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
          <Field label="16. Extent Considered for Valuation (least of 14 A & 14 B)">
            <input
              className={inputCls}
              value={fields.extentConsideredValuation}
              onChange={(e) => handleChange('extentConsideredValuation', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
        </div>
      </Section>

      {/* ── Mode A: Flat / Apartment Specific Sections ── */}
      {isFlat ? (
        <>
          <Section title="II. Apartment Building & Facilities" number={3} defaultOpen={false}>
            <div className="grid md:grid-cols-4 gap-3">
              <Field label="Nature of Apartment">
                <input
                  className={inputCls}
                  value={fields.natureOfApartment}
                  onChange={(e) => handleChange('natureOfApartment', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Year of Construction">
                <UnitInput
                  className={inputCls}
                  value={fields.yearOfConstruction || ''}
                  onChange={(val) => handleChange('yearOfConstruction', val)}
                  suffix="Years"
                  naToggle
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Number of Floors">
                <input
                  className={inputCls}
                  value={fields.numberOfFloors}
                  onChange={(e) => handleChange('numberOfFloors', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Type of Structure">
                <SelectWithCustom
                  multiple
                  options={STANDARD_STRUCTURE_OPTIONS}
                  includeNA
                  value={fields.typeOfStructure || ''}
                  onChange={(val) => handleChange('typeOfStructure', val)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </Section>

          <Section title="III. Flat Specifications & Area" number={4} defaultOpen={true}>
            <div className="grid md:grid-cols-4 gap-3">
              <Field label="Floor Number">
                <input
                  className={inputCls}
                  value={fields.flatFloorNumber}
                  onChange={(e) => handleChange('flatFloorNumber', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Door / Flat No.">
                <input
                  className={inputCls}
                  value={fields.flatDoorNumber}
                  onChange={(e) => handleChange('flatDoorNumber', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Super Built-up Area">
                <UnitInput
                  className={inputCls + ' font-bold text-blue-700'}
                  value={fields.superBuiltUpArea}
                  onChange={(val) => handleChange('superBuiltUpArea', val)}
                  naToggle
                  disabled={isReadOnly}
                  suffix="Sq.ft."
                />
              </Field>
              <Field label="Carpet Area">
                <UnitInput
                  className={inputCls}
                  value={fields.carpetArea}
                  onChange={(val) => handleChange('carpetArea', val)}
                  naToggle
                  disabled={isReadOnly}
                  suffix="Sq.ft."
                />
              </Field>
            </div>
          </Section>

          <Section title="VI. Rate, Composite Depreciation & Flat Valuation" number={5} defaultOpen={true}>
            <div className="grid md:grid-cols-3 gap-3">
              <Field label="Rate: Building + Services">
                <UnitInput
                  className={inputCls}
                  value={fields.finalDepreciatedBuildingRate}
                  onChange={(val) => handleChange('finalDepreciatedBuildingRate', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix="/Sq.ft."
                />
              </Field>
              <Field label="Rate: Land & Others">
                <UnitInput
                  className={inputCls}
                  value={fields.finalRateLandOther}
                  onChange={(val) => handleChange('finalRateLandOther', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix="/Sq.ft."
                />
              </Field>
              <Field label="Total Composite Rate">
                <UnitInput
                  className={inputCls + ' font-bold text-emerald-700'}
                  value={fields.finalTotalCompositeRate}
                  onChange={(val) => handleChange('finalTotalCompositeRate', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                  suffix="/Sq.ft."
                />
              </Field>
            </div>

            <h4 className="text-xs font-bold text-slate-700 uppercase tracking-wider mt-4">Details of Valuation (10 Items)</h4>
            <div className="grid md:grid-cols-3 gap-3">
              <Field label="1. Flat Present Value">
                <UnitInput
                  className={inputCls + ' font-bold'}
                  value={fields.valFlatPresentValue}
                  onChange={(val) => handleChange('valFlatPresentValue', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                />
              </Field>
              <Field label="2. Car Parking Space in LS">
                <UnitInput
                  className={inputCls}
                  value={fields.valCarParking}
                  onChange={(val) => handleChange('valCarParking', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                />
              </Field>
              <Field label="Total Estimated Flat Value">
                <UnitInput
                  className={inputCls + ' font-bold bg-slate-50 text-blue-700'}
                  value={fields.valTotalEstimated}
                  onChange={(val) => handleChange('valTotalEstimated', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                />
              </Field>
            </div>
          </Section>
        </>
      ) : (
        /* ── Mode B: Land & Building Specific Sections ── */
        <>
          <Section title="II. Characteristics of the Site (19 Parameters)" number={3} defaultOpen={false}>
            <div className="grid md:grid-cols-3 gap-3">
              <Field label="Classification of Locality">
                <input
                  className={inputCls}
                  value={fields.siteClassificationLocality}
                  onChange={(e) => handleChange('siteClassificationLocality', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Road Facilities Available">
                <input
                  className={inputCls}
                  value={fields.siteRoadFacilities}
                  onChange={(e) => handleChange('siteRoadFacilities', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
              <Field label="Width of Road">
                <input
                  className={inputCls}
                  value={fields.siteRoadWidth}
                  onChange={(e) => handleChange('siteRoadWidth', e.target.value)}
                  disabled={isReadOnly}
                />
              </Field>
            </div>
          </Section>

          <Section title="Part A & B: Land and Building Valuation" number={4} defaultOpen={true}>
            <div className="grid md:grid-cols-3 gap-3">
              <Field label="Land Market Value">
                <UnitInput
                  className={inputCls + ' font-bold text-slate-900'}
                  value={fields.abstractMarketLand}
                  onChange={(val) => handleChange('abstractMarketLand', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                />
              </Field>
              <Field label="Building Net Value">
                <UnitInput
                  className={inputCls + ' font-bold text-slate-900'}
                  value={fields.abstractMarketBldg}
                  onChange={(val) => handleChange('abstractMarketBldg', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                />
              </Field>
              <Field label="Total Market Value">
                <UnitInput
                  className={inputCls + ' font-bold text-emerald-700 bg-emerald-50'}
                  value={fields.abstractMarketTotal}
                  onChange={(val) => handleChange('abstractMarketTotal', val)}
                  naToggle
                  disabled={isReadOnly}
                  prefix="Rs."
                />
              </Field>
            </div>
          </Section>
        </>
      )}

      {/* ── Section: Method of Valuation Box ── */}
      <Section title="Method of Valuation Procedure" number={isFlat ? 6 : 5} defaultOpen={false}>
        <div className="grid md:grid-cols-2 gap-4">
          <Field label="Procedure Adopted Guidance (Left Box)">
            <textarea
              className={inputCls + ' min-h-[90px] text-xs bg-slate-50 text-justify'}
              value={fields.methodOfValuationProcedure}
              onChange={(e) => handleChange('methodOfValuationProcedure', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
          <Field label="Adopted Valuation Methodology (Right Box)">
            <textarea
              className={inputCls + ' min-h-[90px] text-xs text-justify'}
              value={fields.methodOfValuationText}
              onChange={(e) => handleChange('methodOfValuationText', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
        </div>
      </Section>

      {/* ── Section: Total Abstract Matrix ── */}
      <Section title="Total Abstract for the Entire Property" number={isFlat ? 7 : 6} defaultOpen={true}>
        <div className="grid md:grid-cols-4 gap-4 p-4 rounded-xl border border-slate-200 bg-slate-50">
          <Field label="Govt. Value of Land">
            <UnitInput
              className={inputCls}
              value={fields.abstractGovtValueLand}
              onChange={(val) => handleChange('abstractGovtValueLand', val)}
              naToggle
                  disabled={isReadOnly}
              prefix="Rs."
            />
          </Field>
          <Field label="Market Value">
            <UnitInput
              className={inputCls + ' font-bold text-slate-900'}
              value={fields.abstractMarketValue}
              onChange={(val) => handleChange('abstractMarketValue', val)}
              naToggle
                  disabled={isReadOnly}
              prefix="Rs."
            />
          </Field>
          <Field label="Realizable Value">
            <div className="space-y-1">
              <UnitInput
                className={inputCls}
                value={fields.abstractRealizablePct}
                onChange={(val) => handleChange('abstractRealizablePct', val)}
                disabled={isReadOnly}
                suffix="%"
                placeholder="100 (Default)"
              />
              <UnitInput
                className={inputCls}
                value={fields.abstractRealizableValue}
                onChange={(val) => handleChange('abstractRealizableValue', val)}
                naToggle
                  disabled={isReadOnly}
                prefix="Rs."
              />
            </div>
          </Field>
          <Field label="Distress Value">
            <div className="space-y-1">
              <UnitInput
                className={inputCls}
                value={fields.abstractDistressPct}
                onChange={(val) => handleChange('abstractDistressPct', val)}
                disabled={isReadOnly}
                suffix="%"
                placeholder="100 (Default)"
              />
              <UnitInput
                className={inputCls}
                value={fields.abstractDistressValue}
                onChange={(val) => handleChange('abstractDistressValue', val)}
                naToggle
                  disabled={isReadOnly}
                prefix="Rs."
              />
            </div>
          </Field>
        </div>

        <div className="mt-4">
          <Field label="Remarks & Observations">
            <textarea
              className={inputCls + ' min-h-[80px] text-justify'}
              value={fields.remarksText}
              onChange={(e) => handleChange('remarksText', e.target.value)}
              disabled={isReadOnly}
            />
          </Field>
        </div>
      
            <SignatureStampControl
              fields={fields}
              handleChange={handleChange}
              isReadOnly={isReadOnly}
              title="Valuer Signature & Official Seal"
            />
          </Section>

      {/* ── Section: Base Documents ── */}
      <BaseDocumentsSection
        title="Documents" sectionNumber={isFlat ? 8 : 7}
        {...getDocumentSectionProps(fields)}
        isReadOnly={isReadOnly}
        sectionId="section-documents"
      />

      {/* ── Section: Base Maps ── */}
      <BaseMapsSection
        title="Maps" sectionNumber={isFlat ? 9 : 8}
        {...getMapSectionProps(fields)}
        latitude={fields.latitude}
        longitude={fields.longitude}
        fields={fields}
        hasExternalCoordinatesField={true}
        technicalAddress={fields.postalAddress || ''}
        propertyAddress={fields.propertyDescription || ''}
        isReadOnly={isReadOnly}
        sectionId="section-maps"
      />

      {/* ── Section: Photographs ── */}
      <BasePhotographsSection
        title="Photographs" sectionNumber={isFlat ? 10 : 9}
        {...getPhotoSectionProps(fields)}
        isReadOnly={isReadOnly}
        sectionId="section-photographs"
      />

      <ReportActionBar
        isReadOnly={isReadOnly}
        userRole={userRole}
        autoSaveStatus={saving ? 'saving' : saveSuccess ? 'saved' : 'idle'}
        loading={saving}
        onSaveDraft={handleSaveInternal}
        onPreviewPDF={handleDownloadPdfInternal}
        onDownloadPDF={handleDownloadPdfInternal}
      />
    </div>
  );
}
