/**
 * pdf-sbi-flat-and-apartment-renderer.ts — Dedicated PDF Renderer for State Bank of India Flat & Apartment
 *
 * Supports dual modes via `propertyValuationType`:
 * 1. 'FLAT':
 *    - Title: VALUATION REPORT (IN RESPECT OF FLAT)
 *    - I. GENERAL (1-21 with Deed vs Actual Dimensions / Not Applicable)
 *    - II. APARTMENT BUILDING (1-11 with facilities)
 *    - III. FLAT (1-15 with construction specs, taxes, SBA, carpet, UDS)
 *    - IV. MARKETABILITY (1-3)
 *    - V. RATE (1-4)
 *    - VI. COMPOSITE RATE ADOPTED AFTER DEPRECIATION (Straight-line method)
 *    - Details of Valuation (10-Item Flat & LS amenities table)
 *    - TOTAL ABSTRACT FOR THE ENTIRE PROPERTY (TOTAL FLAT COST)
 * 2. 'LAND_AND_BUILDING':
 *    - Title: VALUATION REPORT (IN RESPECT OF LAND / SITE AND BUILDING)
 *    - I. GENERAL (1-17 with dimensions Deed vs Actual)
 *    - II. CHARACTERISTICS OF THE SITE (1-19: flooding, civic amenities, topography, shape, road, advantages, CRZ)
 *    - Part - A (Valuation of Land: size, extent, prevailing rate, guideline rate, adopted rate, estimated value)
 *    - Part - B (Valuation of Building: technical details, plinth area approval vs actual, condition, age, life)
 *    - Specifications of Construction (Floor-wise: Foundation, Superstructure, Joinery, RCC, Plastering, Flooring, etc.)
 *    - Parts C, D, E (Compound wall, electrical, plumbing, amenities, miscellaneous)
 *    - Details of Valuation (Plinth area floor-wise replacement & depreciation table)
 *    - TOTAL ABSTRACT FOR THE ENTIRE PROPERTY (LAND, BUILDING, EXTRA, AMENITIES, MISC, SERVICES)
 *
 * Both modes conclude with:
 * - Method of Valuation (Dual column container)
 * - REMARKS & FMV / RSV / DSV Opinion summary
 * - Valuer Sign-off & Branch Manager Joint Counter-Inspection Block
 * - DECLARATION FROM VALUERS (Clauses a to z)
 * - PARTICULARS / VALUERS COMMENT (11 Matrix items)
 * - MODEL CODE OF CONDUCT FOR VALUERS (Clauses 1 to 30)
 * - Valuer Association Membership & Declaration
 * - Justification Letter to Branch Head / AGM
 * - Enclosures: Photographs, Maps, Documents
 */

import { rgb } from 'pdf-lib';
import {
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
} from '@/lib/bank-input-constraints';
import {
  PDFBankRenderer,
  CONTENT_W,
  MARGIN_L,
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
  FONT_SIZE_SMALL,
  FONT_SIZE_CAPTION,
  LBL_BG,
  OPT_BG,
  LINE_HEIGHT,
  fetchBytes,
  formatEmptyAsDash,
} from '../pdf-bank-renderer';

export interface SBIFlatReportFields {
  // Mode toggle
  propertyValuationType?: 'FLAT' | 'LAND_AND_BUILDING';

  // Address to Bank
  toAuthority?: string;
  bankName?: string;
  rboOffice?: string;
  branchAddress?: string;
  districtState?: string;

  // Metadata
  refNo?: string;
  reportDate?: string;
  borrowerName?: string;

  // I. GENERAL
  purposeOfValuation?: string;
  inspectionDate?: string;
  valuationDate?: string;
  documentsProduced?: string[];
  ownerNameAndAddress?: string;
  propertyDescription?: string;

  // Location of property
  plotNo?: string;
  doorNo?: string;
  tsNoVillage?: string;
  wardTaluka?: string;
  mandalDistrict?: string;
  postalAddress?: string;

  // Area classification
  cityTown?: string;
  residentialArea?: string;
  commercialArea?: string;
  industrialArea?: string;
  classificationHighMiddlePoor?: string;
  classificationUrbanRural?: string;
  localBodyLimit?: string;
  govtEnactmentsCovered?: string;
  agriculturalConversion?: string;

  // Boundaries (Point 13)
  boundaryEastVerification?: string;
  boundaryEastDocument?: string;
  boundaryWestVerification?: string;
  boundaryWestDocument?: string;
  boundaryNorthVerification?: string;
  boundaryNorthDocument?: string;
  boundarySouthVerification?: string;
  boundarySouthDocument?: string;

  // Dimensions (Point 14.1 & 14.2)
  dimensionEastDeed?: string;
  dimensionEastActual?: string;
  dimensionWestDeed?: string;
  dimensionWestActual?: string;
  dimensionNorthDeed?: string;
  dimensionNorthActual?: string;
  dimensionSouthDeed?: string;
  dimensionSouthActual?: string;
  coordinatesText?: string;
  latitude?: string;
  longitude?: string;

  extentOfProjectSite?: string;
  extentConsideredValuation?: string;
  occupancyStatusOwnerTenant?: string;
  approvedPlanValidity?: string;
  approvedPlanAuthority?: string;
  approvedPlanAuthenticity?: string;
  valuerCommentsOnPlan?: string;

  // ── FLAT SPECIFIC FIELDS ──
  natureOfApartment?: string;
  aptLocationTsNo?: string;
  aptLocationBlockNo?: string;
  aptLocationWardNo?: string;
  aptLocationVillageCorp?: string;
  aptLocationDoorRoadPin?: string;
  localityDescription?: string;
  yearOfConstruction?: string;
  formatYearOfConstructionAsYears?: boolean;
  numberOfFloors?: string;
  typeOfStructure?: string;
  dwellingUnitsCount?: string;
  qualityOfConstruction?: string;
  appearanceOfBuilding?: string;
  maintenanceOfBuilding?: string;

  facilityLift?: string;
  facilityWaterSupply?: string;
  facilitySewerage?: string;
  facilityCarParking?: string;
  facilityCompoundWall?: string;
  facilityPavement?: string;

  flatFloorNumber?: string;
  flatDoorNumber?: string;
  specRoof?: string;
  specFlooring?: string;
  specDoors?: string;
  specWindows?: string;
  specFittings?: string;
  specFinishing?: string;

  assessmentNumber?: string;
  taxPaidName?: string;
  taxAmount?: string;
  electricityConnectionNo?: string;
  meterCardName?: string;
  flatMaintenanceCondition?: string;
  saleDeedExecutedName?: string;
  undividedLandArea?: string;
  superBuiltUpArea?: string;
  floorSpaceIndex?: string;
  carpetArea?: string;
  poshClassMediumOrdinary?: string;
  usageResidentialCommercial?: string;
  flatOccupancyOwnerTenant?: string;
  monthlyRentIfRented?: string;

  marketabilityRating?: string;
  factorsFavoringPotentialValue?: string;
  negativeFactorsObserved?: string;
  sbiFlatMarketabilityRating?: string;
  sbiFlatFactorsFavoringPotentialValue?: string;
  sbiFlatNegativeFactorsObserved?: string;

  comparableSaleInstancesRate?: string;
  adoptedBasicCompositeRate?: string;
  rateBreakupBuildingServices?: string;
  rateBreakupLandOthers?: string;
  guidelineRateLandText?: string;
  guidelineTotalUdsLandValue?: string;
  sbiFlatComparableSaleInstancesRate?: string;
  sbiFlatAdoptedBasicCompositeRate?: string;
  sbiFlatRateBreakupBuildingServices?: string;
  sbiFlatRateBreakupLandOthers?: string;
  sbiFlatGuidelineRateLandText?: string;

  depreciatedBuildingRateAnnualFormula?: string;
  replacementCostOfFlat?: string;
  buildingAge?: string;
  buildingLife?: string;
  depreciationSalvagePercentage?: string;
  depreciationRatio?: string;

  totalCompositeRateArrived?: string;
  finalDepreciatedBuildingRate?: string;
  finalRateLandOther?: string;
  finalTotalCompositeRate?: string;
  sbiFlatDepreciatedBuildingRate?: string;
  sbiFlatReplacementCostOfFlat?: string;
  sbiFlatBuildingAge?: string;
  sbiFlatBuildingLife?: string;
  sbiFlatSalvagePct?: string;
  salvagePct?: string;
  sbiFlatDepreciationSalvagePercentage?: string;
  sbiFlatDepreciationRatio?: string;
  sbiFlatTotalCompositeRateArrived?: string;
  sbiFlatFinalDepreciatedBuildingRate?: string;
  sbiFlatFinalRateLandOther?: string;
  sbiFlatFinalTotalCompositeRate?: string;

  // Details of valuation (Flat LS items)
  valFlatPresentValue?: string;
  valCarParking?: string;
  valWardrobes?: string;
  valModularKitchen?: string;
  valCupboard?: string;
  valInteriorDecorations?: string;
  valElectricityDeposits?: string;
  valExtraGrillCollapsible?: string;
  valPotentialValue?: string;
  valOthers?: string;
  valTotalEstimated?: string;

  // ── LAND & BUILDING SPECIFIC FIELDS ──
  // Characteristics of the Site (19 Pts)
  siteClassificationLocality?: string;
  siteDevelopmentSurrounding?: string;
  siteFloodingPossibility?: string;
  siteCivicAmenities?: string;
  siteTopographicalLevel?: string;
  siteShapeOfLand?: string;
  siteTypePutUse?: string;
  siteUsageRestriction?: string;
  siteTownPlanningApproved?: string;
  siteCornerOrIntermittent?: string;
  siteRoadFacilities?: string;
  siteRoadTypeAvailable?: string;
  siteRoadWidth?: string;
  siteLandLocked?: string;
  siteWaterPotentiality?: string;
  siteUndergroundSewerage?: string;
  sitePowerSupply?: string;
  siteAdvantage?: string;
  siteSpecialRemarksCRZ?: string;

  // Part A (Valuation of Land)
  landSizeNorthSouth?: string;
  landSizeEastWest?: string;
  landTotalExtent?: string;
  landPrevailingMarketRate?: string;
  landGuidelineRate?: string;
  landGuidelineValue?: string;
  landAdoptedRate?: string;
  landEstimatedMarketValue?: string;

  // Part B (Valuation of Building)
  bldgType?: string;
  bldgTypeConstruction?: string;
  bldgYearConstruction?: string;
  bldgNumberFloorsHeight?: string;
  bldgPlinthApprovalText?: string;
  bldgPlinthActualText?: string;
  bldgConditionExterior?: string;
  bldgConditionInterior?: string;
  bldgApprovedPlanDateValidity?: string;
  bldgApprovedPlanAuthority?: string;
  bldgApprovedPlanGenuineness?: string;
  bldgValuerCommentsPlan?: string;
  bldgAge?: string;
  bldgResidualLife?: string;

  // Floor-wise specifications
  specFoundationGF?: string;
  specFoundationFF?: string;
  specBasementGF?: string;
  specSuperstructureGF?: string;
  specSuperstructureFF?: string;
  specJoineryGF?: string;
  specJoineryFF?: string;
  specRccWorksGF?: string;
  specRccWorksFF?: string;
  specPlasteringGF?: string;
  specPlasteringFF?: string;
  specFlooringGF?: string;
  specFlooringFF?: string;
  specSpecialFinishGF?: string;
  specSpecialFinishFF?: string;
  specRoofingGF?: string;
  specRoofingFF?: string;
  specDrainageGF?: string;

  // Parts C-E (Installations & Amenities)
  compoundWallExist?: string;
  compoundWallHeight?: string;
  compoundWallLength?: string;
  compoundWallType?: string;
  elecWiringType?: string;
  elecClassFittings?: string;
  elecLightPoints?: string;
  elecFanPoints?: string;
  elecPlugPoints?: string;
  plumbingWaterClosets?: string;
  plumbingWashBasins?: string;
  plumbingUrinals?: string;
  plumbingBathTubs?: string;
  plumbingWaterMeterTaps?: string;

  valItems?: Array<{
    particulars: string;
    plinthArea: string;
    roofHeight: string;
    age: string;
    rate: string;
    cost: string;
    depreciation: string;
    netValue: string;
  }>;
  valTotalNetValue?: string;

  // Land & Bldg Abstract Matrix
  abstractGovtLand?: string;
  abstractMarketLand?: string;
  abstractRealizableLand?: string;
  abstractDistressLand?: string;
  abstractGovtBldg?: string;
  abstractMarketBldg?: string;
  abstractRealizableBldg?: string;
  abstractDistressBldg?: string;
  abstractGovtExtra?: string;
  abstractMarketExtra?: string;
  abstractRealizableExtra?: string;
  abstractDistressExtra?: string;
  abstractGovtAmenities?: string;
  abstractMarketAmenities?: string;
  abstractRealizableAmenities?: string;
  abstractDistressAmenities?: string;
  abstractGovtMisc?: string;
  abstractMarketMisc?: string;
  abstractRealizableMisc?: string;
  abstractDistressMisc?: string;
  abstractGovtServices?: string;
  abstractMarketServices?: string;
  abstractRealizableServices?: string;
  abstractDistressServices?: string;
  abstractGovtTotal?: string;
  abstractMarketTotal?: string;
  abstractRealizableTotal?: string;
  abstractDistressTotal?: string;
  abstractGovtOrSay?: string;
  abstractMarketOrSay?: string;
  abstractRealizableOrSay?: string;
  abstractDistressOrSay?: string;

  // Shared Total Abstract (Flat)
  abstractGovtValueLand?: string;
  abstractMarketValue?: string;
  abstractRealizablePct?: string;
  abstractRealizableValue?: string;
  abstractDistressPct?: string;
  abstractDistressValue?: string;
  abstractOrSayGovtLand?: string;
  abstractOrSayMarket?: string;
  abstractOrSayRealizable?: string;
  abstractOrSayDistress?: string;

  // Method of Valuation (Dual container)
  methodOfValuationProcedure?: string;
  methodOfValuationText?: string;

  // Remarks & Opinions
  remarksText?: string;
  sbiFlatRemarks?: string;
  finalAppraisalText?: string;
  sbiFlatFinalAppraisalText?: string;
  opinionMarketValueWords?: string;
  opinionRealizableValueWords?: string;
  opinionGovtLandValueWords?: string;
  opinionDistressValueWords?: string;

  // Valuer & Branch Manager
  valuerName?: string;
  valuerFatherName?: string;
  valuerPan?: string;
  valuerAddress?: string;
  valuerAssociationName?: string;
  valuerMembershipNumber?: string;
  valuerPhone?: string;
  valuerMobile?: string;
  valuerEmail?: string;
  signaturePlace?: string;
  signatureDate?: string;

  sbiFlatBmRemarks?: string;
  sbiFlatBmFinalAppraisalText?: string;
  sbiFlatValuerSignPlace?: string;
  sbiFlatValuerSignDate?: string;
  sbiFlatBmVerificationStatement?: string;
  bmVerificationStatement?: string;
  sbiFlatBmSignDate?: string;
  sbiValuerDeclarations?: Record<string, boolean>;
  sbiDeclarationSignDate?: string;
  sbiDeclarationSignPlace?: string;

  bmInspectionDate?: string;
  bmSatisfiedValue?: string;
  bmSatisfiedWords?: string;
  bmSignatureDate?: string;

  particularsItems?: string[];
  justificationLetterSubject?: string;
  justificationLetterBody?: string;

  sbiParticularsPurposeAppointing?: string;
  sbiCodeOfConductChecks?: Record<number, boolean>;
  sbiConductSignDate?: string;
  sbiConductSignPlace?: string;
  sbiJustificationBankAddress?: string;
  sbiJustificationSubject?: string;
  sbiJustificationPropertyDesc?: string;
  sbiJustificationStatement?: string;
  sbiJustificationSignDate?: string;
  sbiJustificationSignPlace?: string;

  // Enclosures
  documentImages?: string[];
  documentImageNames?: string[];
  locationMapImages?: string[];
  mouzaMapImages?: string[];
  sketchMapImages?: string[];
  cadastralMapImages?: string[];
  bdaMapImages?: string[];
  propertyImages?: string[];
  propertyImageNames?: string[];

  [key: string]: any;
}

export class PDFSBIFlatAndApartmentRenderer extends PDFBankRenderer {
  private reportFields: SBIFlatReportFields;
  private projectCode?: string;

  constructor(fields?: any, projectCode?: string) {
    super();
    this.reportFields = fields || {};
    this.projectCode = projectCode;
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.embedSignatureStampImages(this.reportFields, {
      valuerSigKey: 'sbiFlatSignatureImage',
      valuerStampKey: 'sbiFlatStampImage',
      valuerIncludeKey: 'sbiFlatIncludeSignatureStamp',
      managerSigKey: 'sbiFlatManagerSignatureImage',
      managerStampKey: 'sbiFlatManagerStampImage',
      managerIncludeKey: 'sbiFlatIncludeManagerSignatureStamp',
    });

    const isLandAndBldg = this.reportFields.propertyValuationType === 'LAND_AND_BUILDING';

    // 1. Main Cover & Questionnaire
    if (isLandAndBldg) {
      this.drawLandAndBuildingQuestionnaire();
    } else {
      this.drawFlatQuestionnaire();
    }

    // 2. Method of Valuation Box
    this.drawMethodOfValuation();

    // 3. Valuer Declaration (Clauses a to z)
    this.drawValuerDeclaration();

    // 4. Particulars / Valuers Comment (11-point matrix)
    this.drawParticularsMatrix();

    // 5. Model Code of Conduct for Valuers (Points 1 to 30)
    this.drawCodeOfConduct();

    // 6. Justification Letter to AGM / Branch Head
    this.drawJustificationLetter();

    // 7. Inherited Attachments: Photographs, Maps, Documents
    await this.drawEnclosures();

    return await this.save();
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 1A. FLAT QUESTIONNAIRE
  // ──────────────────────────────────────────────────────────────────────────
  private drawFlatQuestionnaire(): void {
    const d = this.reportFields;

    this.cursorY = 20;
    const toLines = [
      'TO,',
      d.toAuthority || 'THE ASST. GENERAL MANAGER,',
      d.bankName || 'STATE BANK OF INDIA,',
      d.rboOffice || '',
    ];

    for (const line of toLines) {
      this.drawTextAt(line, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL + 1 });
      this.cursorY += 13;
    }
    this.cursorY += 8;

    this.drawCenteredTitle('(VALUATION REPORT IN RESPECT OF FLAT)', FONT_SIZE_TITLE);
    this.cursorY += 8;

    const refNo = d.refNo || d.reportRefNo || this.projectCode || 'SMA/08/2026/01';
    const repDate = d.reportDate || d.dateOfValuation || '';
    this.drawTextAt(`REF. NO: ${refNo}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    const dtW = this.fontBold.widthOfTextAtSize(`DATE: ${repDate}`, FONT_SIZE);
    this.drawTextAt(`DATE: ${repDate}`, MARGIN_L + CONTENT_W - dtW, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    this.cursorY += 18;

    // ── SECTION I. GENERAL ──
    this.drawSectionHeaderRow('I.', 'GENERAL');
    this.draw2ColRow('1.', 'Purpose for which the valuation is made', d.sbiFlatPurposeOfValuation ?? d.purposeOfValuation ?? d.purpose ?? '');

    this.drawSubTableRow('2.', [
      { label: 'a) Date of inspection', value: d.sbiFlatInspectionDate || d.inspectionDate || '' },
      { label: 'b) Date on which the valuation is made', value: d.sbiFlatValuationDate || d.valuationDate || d.reportDate || '' },
    ]);

    const docs = (d.sbiFlatDocumentsProduced && d.sbiFlatDocumentsProduced.length > 0)
      ? d.sbiFlatDocumentsProduced
      : ((d.documentsProduced && d.documentsProduced.length > 0) ? d.documentsProduced : ['Sale Deed', '', '']);
    this.drawSubTableRow('3.', [
      { label: 'i)', value: docs[0] || 'Sale Deed' },
      { label: 'ii)', value: docs[1] || '' },
      { label: 'iii)', value: docs[2] || '' },
    ], 'List of documents produced for perusal');

    this.draw2ColRow('4.', 'Name of the Owner and his / their address (es) with Phone no. (details of share of each owner incase of joint ownership)', formatEmptyAsDash(d.sbiFlatOwnerNameAndAddress || d.ownerNameAndAddress));
    this.draw2ColRow('5.', 'Brief description of the property (Including leasehold / freehold etc)', formatEmptyAsDash(d.sbiFlatPropertyDescription || d.propertyDescription));

    this.drawSubTableRow('6.', [
      { label: 'a) Plot No. / Survey No.', value: formatEmptyAsDash(d.sbiFlatPlotNo || d.plotNo) },
      { label: 'b) Door No.', value: formatEmptyAsDash(d.sbiFlatDoorNo || d.doorNo) },
      { label: 'c) T. S. No. / Village', value: formatEmptyAsDash(d.sbiFlatTsNo || d.tsNoVillage) },
      { label: 'd) Ward / Taluka', value: formatEmptyAsDash(d.sbiFlatWard || d.wardTaluka) },
      { label: 'e) Mandal / District', value: formatEmptyAsDash(d.sbiFlatDistrict || d.mandalDistrict) },
    ], 'Location of property');

    this.draw2ColRow('7.', 'Postal address of the property', formatEmptyAsDash(d.sbiFlatPostalAddress || d.postalAddress));

    this.drawSubTableRow('8.', [
      { label: 'City', value: d.cityTown || '' },
      { label: 'Residential Area', value: d.sbiFlatCityTownType || d.residentialArea || '' },
      { label: 'Commercial Area', value: d.commercialArea || '' },
      { label: 'Industrial Area', value: d.industrialArea || '' },
    ], 'City / Town');

    this.drawSubTableRow('9.', [
      { label: 'i) High / Middle / Poor', value: d.sbiFlatClassOfLocality || d.classificationHighMiddlePoor || 'Middle Class' },
      { label: 'ii) Urban / Semi Urban / Rural', value: d.sbiFlatUrbanRural || d.classificationUrbanRural || 'Urban Area' },
    ], 'Classification of the area');

    this.draw2ColRow('10', 'Coming under Corporation limit/ Village Panchayat / Municipality', d.sbiFlatLocalBodyLimit || d.localBodyLimit || '');
    const govtEnactText = d.sbiFlatGovtEnactmentsCovered !== undefined
      ? (d.sbiFlatGovtEnactmentsCovered ? `Yes${d.sbiFlatGovtEnactmentsDetails ? ` (${d.sbiFlatGovtEnactmentsDetails})` : ''}` : 'No')
      : (d.govtEnactmentsCovered || '');
    this.draw2ColRow('11', 'Whether covered under any State / Central Govt. enactments (e.g. Urban Land Ceiling Act) or notified under agency area / scheduled area / cantonment area', govtEnactText);
    this.draw2ColRow('12', 'In case it is an agricultural land, any conversion to house site plots is contemplated', d.sbiFlatAgriculturalConversion || d.agriculturalConversion || '');

    this.drawBoundariesTable(d);
    this.drawDimensionsTable(d, true);

    const coordsStr = d.sbiFlatCoordinates || d.coordinatesText || ((d.sbiFlatLatitude || d.latitude) && (d.sbiFlatLongitude || d.longitude) ? `Latitude: ${d.sbiFlatLatitude || d.latitude}, Longitude: ${d.sbiFlatLongitude || d.longitude}` : '-');
    this.draw2ColRow('14.2', 'Latitude, Longitude and Coordinates of the site', formatEmptyAsDash(coordsStr));

    this.draw2ColRow('15', 'Extent of the site of the Project', formatEmptyAsDash(d.sbiFlatExtentOfSiteProject || d.extentOfProjectSite));
    this.draw2ColRow('16', 'Extent of the site considered for valuation (least of 14 A & 14 B)', d.sbiFlatExtentOfSiteValuation || d.extentConsideredValuation || '');
    this.draw2ColRow('17', 'Whether occupied by the owner / tenant? If occupied by tenant, since how long? Rent Received per month.', d.sbiFlatOccupancyStatus || d.occupancyStatusOwnerTenant || 'The Flat is occupied by Owner');
    this.draw2ColRow('18', 'Date of issue and validity of layout of approved map / plan', d.sbiFlatApprovedPlanDateValidity || d.approvedPlanValidity || '');
    this.draw2ColRow('19', 'Approved map / plan issuing authority', d.sbiFlatApprovedPlanAuthority || d.approvedPlanAuthority || '');
    const planAuthVerified = d.sbiFlatPlanAuthenticityVerified !== undefined
      ? (d.sbiFlatPlanAuthenticityVerified ? 'Yes, Verified from the authenticated authority' : 'No')
      : (d.approvedPlanAuthenticity || 'Yes, Verified from the authenticated authority');
    this.draw2ColRow('20', 'Whether genuineness or authenticity of approved map / plan is verified', planAuthVerified);
    this.draw2ColRow('21', 'Any other comments by our empanelled valuers on authentic of approved plan', d.sbiFlatValuerCommentsOnPlan || d.valuerCommentsOnPlan || 'Yes, The approval plan is authenticated', { valueAlign: 'justify' });

    // ── SECTION II. APARTMENT BUILDING ──
    this.drawSectionHeaderRow('II.', 'APARTMENT BUILDING');
    this.draw2ColRow('1.', 'Nature of the Apartment', d.sbiFlatNatureOfApartment || d.natureOfApartment || '');

    this.drawSubTableRow('2.', [
      { label: 'T.S. No', value: formatEmptyAsDash(d.sbiFlatAptLocationTsNo || d.aptLocationTsNo) },
      { label: 'Block No', value: formatEmptyAsDash(d.sbiFlatAptLocationBlockNo || d.aptLocationBlockNo) },
      { label: 'Ward No', value: formatEmptyAsDash(d.sbiFlatAptLocationWardNo || d.aptLocationWardNo) },
      { label: 'Village/Municipality/Corporation', value: formatEmptyAsDash(d.sbiFlatAptLocationVillageCorp || d.aptLocationVillageCorp) },
      { label: 'Door No., Street or Road (Pin Code)', value: formatEmptyAsDash(d.sbiFlatAptLocationDoorRoadPin || d.aptLocationDoorRoadPin) },
    ], 'Location');

    this.draw2ColRow('3.', 'Description of the locality Residential / Commercial / Mixed', d.sbiFlatLocalityDescription || d.localityDescription || 'Residential');
    const rawYoc = d.sbiFlatYearOfConstruction || d.yearOfConstruction || '';
    const displayYoc = d.formatYearOfConstructionAsYears ? formatYearsValue(rawYoc, '') : rawYoc;
    this.draw2ColRow('4.', 'Year of Construction', displayYoc);
    this.draw2ColRow('5.', 'Number of Floors', d.sbiFlatNumberOfFloors || d.numberOfFloors || '');
    this.draw2ColRow('6.', 'Type of Structure', d.sbiFlatTypeOfStructure || d.typeOfStructure || 'RCC Frame Structure');
    this.draw2ColRow('7.', 'Number of Dwelling units in the building', d.sbiFlatDwellingUnitsCount || d.dwellingUnitsCount || '');
    this.draw2ColRow('8.', 'Quality of Construction', d.sbiFlatQualityOfConstruction || d.qualityOfConstruction || 'Good');
    this.draw2ColRow('9.', 'Appearance of the Building', d.sbiFlatAppearanceOfBuilding || d.appearanceOfBuilding || 'Good');
    this.draw2ColRow('10.', 'Maintenance of the Building', d.sbiFlatMaintenanceOfBuilding || d.maintenanceOfBuilding || 'Good');

    this.drawSubTableRow('11.', [
      { label: 'Lift', value: d.facilityLift || (d.hasLift ? 'Yes' : 'No') },
      { label: 'Protected Water Supply', value: d.facilityWaterSupply || (d.hasWaterSupply ? 'Yes' : 'No') },
      { label: 'Under Ground Sewerage', value: d.facilitySewerage || (d.hasSewerage ? 'Yes' : 'No') },
      { label: 'Car Parking-Open/Covered', value: d.facilityCarParking || (d.hasCarParking ? 'Covered parking' : 'No') },
      { label: 'Does compound wall exist?', value: d.facilityCompoundWall || (d.hasCompoundWall ? 'Yes' : 'No') },
      { label: 'Is pavement laid around the building?', value: d.facilityPavement || (d.hasPavement ? 'Yes' : 'No') },
    ], 'Facilities Available');

    // ── SECTION III. FLAT ──
    this.drawSectionHeaderRow('III.', 'FLAT');
    this.draw2ColRow('1', 'The floor on which the flat is situated', d.sbiFlatFloorNumber || d.flatFloorNumber || '');
    this.draw2ColRow('2', 'Door No of the Flat', d.sbiFlatDoorNumber || d.flatDoorNumber || '');

    this.drawSubTableRow('3', [
      { label: 'Roof', value: d.sbiFlatSpecRoof || d.specRoof || '' },
      { label: 'Flooring', value: d.sbiFlatSpecFlooring || d.specFlooring || '' },
      { label: 'Doors', value: d.sbiFlatSpecDoors || d.specDoors || '' },
      { label: 'Windows', value: d.sbiFlatSpecWindows || d.specWindows || '' },
      { label: 'Fittings', value: d.sbiFlatSpecFittings || d.specFittings || '' },
      { label: 'Finishing', value: d.sbiFlatSpecFinishing || d.specFinishing || '' },
    ], 'Specifications of the flat');

    this.drawSubTableRow('4', [
      { label: 'Assessment No', value: d.sbiFlatAssessmentNumber || d.assessmentNumber || '' },
      { label: 'Tax paid in name of', value: d.sbiFlatTaxPaidName || d.taxPaidName || '' },
      { label: 'Tax Amount', value: d.sbiFlatTaxAmount || d.taxAmount || '' },
    ]);

    this.drawSubTableRow('5', [
      { label: 'Electricity Service Connection No', value: d.sbiFlatElectricityConnectionNo || d.electricityConnectionNo || '' },
      { label: 'Meter Card in name of', value: d.sbiFlatMeterCardName || d.meterCardName || '' },
    ]);

    this.draw2ColRow('6', 'How is the maintenance of the flat?', d.sbiFlatMaintenanceCondition || d.flatMaintenanceCondition || 'Good');
    this.draw2ColRow('7', 'Sale Deed executed in the name of', formatEmptyAsDash(d.sbiFlatSaleDeedExecutedName || d.saleDeedExecutedName));
    this.draw2ColRow('8', 'What is the undivided area of land as per Sale Deed?', (d.sbiFlatUndividedLandArea || d.undividedLandArea) ? formatAreaValue(d.sbiFlatUndividedLandArea || d.undividedLandArea, 'Sq.ft.', '-') : '-');
    this.draw2ColRow('9', 'What is the Super Built up Area of the flat?', (d.sbiFlatSuperBuiltUpArea || d.superBuiltUpArea) ? formatAreaValue(d.sbiFlatSuperBuiltUpArea || d.superBuiltUpArea, 'Sq.ft.', '-') : '-');
    this.draw2ColRow('10', 'What is the floor space index (app.)', formatEmptyAsDash(d.sbiFlatFloorSpaceIndex || d.floorSpaceIndex));
    this.draw2ColRow('11', 'What is the Carpet Area of the flat?', (d.sbiFlatCarpetArea || d.carpetArea) ? formatAreaValue(d.sbiFlatCarpetArea || d.carpetArea, 'Sq.ft.', '-') : '-');
    this.draw2ColRow('12', 'Is it Posh/ I class / Medium / Ordinary?', d.sbiFlatPoshClassMediumOrdinary || d.poshClassMediumOrdinary || 'I Class');
    this.draw2ColRow('13', 'Is it being used for Residential or Commercial purpose?', d.sbiFlatUsageResidentialCommercial || d.usageResidentialCommercial || 'Residential Purpose');
    this.draw2ColRow('14', 'Is it Owner-occupied or let out?', d.sbiFlatOccupancyOwnerTenant || d.flatOccupancyOwnerTenant || 'The Flat is occupied by Owner');
    this.draw2ColRow('15', 'If rented, what is the monthly rent?', (d.sbiFlatMonthlyRentIfRented || d.monthlyRentIfRented) ? formatRatePerUnitValue(d.sbiFlatMonthlyRentIfRented || d.monthlyRentIfRented, 'Month', '') : '');

    // ── SECTION IV. MARKETABILITY ──
    this.drawSectionHeaderRow('IV.', 'MARKETABILITY');
    this.draw2ColRow('1', 'How is the marketability?', d.sbiFlatMarketabilityRating || d.marketabilityRating || 'Good');
    this.draw2ColRow('2', 'What are the factors favoring for an extra Potential Value?', d.sbiFlatFactorsFavoringPotentialValue || d.factorsFavoringPotentialValue || '');
    this.draw2ColRow('3', 'Any negative factors are observed which affect the market value in general?', d.sbiFlatNegativeFactorsObserved || d.negativeFactorsObserved || '', { valueAlign: 'justify' });

    // ── SECTION V. RATE ──
    this.drawSectionHeaderRow('V.', 'RATE');
    this.draw2ColRow('1', 'After analyzing the comparable sale instances, what is the composite rate for a similar flat with same specifications in the adjoining locality?', d.sbiFlatComparableSaleInstancesRate || d.comparableSaleInstancesRate || '');
    this.draw2ColRow('2', 'Assuming it is a new construction, what is the adopted basic composite rate of the flat under valuation after comparing with specifications and other factors', d.sbiFlatAdoptedBasicCompositeRate || d.adoptedBasicCompositeRate || '');

    this.drawSubTableRow('3.', [
      { label: 'i Building + Services', value: (d.sbiFlatRateBreakupBuildingServices || d.rateBreakupBuildingServices) ? formatRatePerUnitValue(d.sbiFlatRateBreakupBuildingServices || d.rateBreakupBuildingServices, 'Sq.ft.', '-') : '-' },
      { label: 'ii Land + Others', value: (d.sbiFlatRateBreakupLandOthers || d.rateBreakupLandOthers) ? formatRatePerUnitValue(d.sbiFlatRateBreakupLandOthers || d.rateBreakupLandOthers, 'Sq.ft.', '-') : '-' },
    ], 'Break - up for the rate');

    this.draw2ColRow('4.', "Guideline rate obtained from the Registrar's office (an evidence thereof to be enclosed)", formatEmptyAsDash(d.sbiFlatGuidelineRateLandText || d.guidelineRateLandText));

    // ── SECTION VI. COMPOSITE RATE ADOPTED AFTER DEPRECIATION ──
    this.drawSectionHeaderRow('VI', 'COMPOSITE RATE ADOPTED AFTER DEPRECIATION');
    const salvagePctRaw = d.sbiFlatSalvagePct !== undefined ? String(d.sbiFlatSalvagePct).trim() : (d.salvagePct !== undefined ? String(d.salvagePct).trim() : '10');
    const salvagePctLabel = salvagePctRaw === '' ? '0' : salvagePctRaw;
    this.drawSubTableRow('1', [
      { label: 'a) Depreciated building rate', value: d.sbiFlatDepreciatedBuildingRate ? formatRatePerUnitValue(d.sbiFlatDepreciatedBuildingRate, 'Sq.ft.', '-') : formatEmptyAsDash(d.depreciatedBuildingRateAnnualFormula) },
      { label: 'b) Replacement cost of flat with Services', value: d.sbiFlatReplacementCostOfFlat ? formatRatePerUnitValue(d.sbiFlatReplacementCostOfFlat, 'Sq.ft.', '-') : formatEmptyAsDash(d.replacementCostOfFlat) },
      { label: 'c) Age of the building', value: formatYearsValue(d.sbiFlatBuildingAge || d.buildingAge || '10', '10 Years') },
      { label: 'd) Life of the building estimated', value: formatYearsValue(d.sbiFlatBuildingLife || d.buildingLife || '60', '60 Years') },
      { label: `e) Depreciation percentage assuming salvage value as ${salvagePctLabel}%`, value: d.sbiFlatDepreciationSalvagePercentage || d.depreciationSalvagePercentage || `Age: 10 Yrs, Useful Life: 60 Yrs. Salvage Value: ${salvagePctLabel}%. Considering straight-line method of depreciation.` },
      { label: 'f) Depreciated Ratio of the building', value: formatEmptyAsDash(d.sbiFlatDepreciationRatio || d.depreciationRatio) },
    ]);

    this.drawSubTableRow('2', [
      { label: 'a) Total composite rate arrived for valuation', value: d.sbiFlatTotalCompositeRateArrived ? formatRatePerUnitValue(d.sbiFlatTotalCompositeRateArrived, 'Sq.ft.', '-') : (d.totalCompositeRateArrived ? formatRatePerUnitValue(d.totalCompositeRateArrived, 'Sq.ft.', '-') : (d.finalTotalCompositeRate ? formatRatePerUnitValue(d.finalTotalCompositeRate, 'Sq.ft.', '-') : 'Rs.9625/- Per Sq.ft.')) },
      { label: 'b) Depreciated building rate', value: d.sbiFlatFinalDepreciatedBuildingRate ? formatRatePerUnitValue(d.sbiFlatFinalDepreciatedBuildingRate, 'Sq.ft.', '-') : (d.finalDepreciatedBuildingRate ? formatRatePerUnitValue(d.finalDepreciatedBuildingRate, 'Sq.ft.', '-') : 'Rs.2125/- Per Sq.ft.') },
      { label: 'c) Rate for Land & other', value: d.sbiFlatFinalRateLandOther ? formatRatePerUnitValue(d.sbiFlatFinalRateLandOther, 'Sq.ft.', '-') : (d.finalRateLandOther ? formatRatePerUnitValue(d.finalRateLandOther, 'Sq.ft.', '-') : 'Rs.7500/- Per Sq.ft.') },
      { label: 'd) Total Composite Rate', value: d.sbiFlatFinalTotalCompositeRate ? formatRatePerUnitValue(d.sbiFlatFinalTotalCompositeRate, 'Sq.ft.', '-') : (d.finalTotalCompositeRate ? formatRatePerUnitValue(d.finalTotalCompositeRate, 'Sq.ft.', '-') : 'Rs.9625/- Per Sq.ft.') },
    ]);

    // Details of Valuation Table (Flat)
    this.drawFlatValuationTable(d);

    // Total Abstract Table (Flat)
    this.drawFlatTotalAbstractTable(d);

    // Remarks & Signatures
    this.drawRemarksAndSignatures(d, true);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 1B. LAND & BUILDING QUESTIONNAIRE
  // ──────────────────────────────────────────────────────────────────────────
  private drawLandAndBuildingQuestionnaire(): void {
    const d = this.reportFields;

    this.cursorY = 20;
    const toLines = [
      'TO,',
      d.toAuthority || 'THE BRANCH HEAD,',
      d.bankName || 'IDBI BANK, JHARSUGUDA BRANCH,',
      d.branchAddress || '',
    ];

    for (const line of toLines) {
      this.drawTextAt(line, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL + 1 });
      this.cursorY += 13;
    }
    this.cursorY += 8;

    this.drawCenteredTitle('VALUATION REPORT (IN RESPECT OF LAND / SITE AND BUILDING)', FONT_SIZE_TITLE);
    this.cursorY += 8;

    const refNo = d.refNo || d.reportRefNo || this.projectCode || 'SMA/06/2026/06';
    const repDate = d.reportDate || d.dateOfValuation || '';
    this.drawTextAt(`REF. NO: ${refNo}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    const dtW = this.fontBold.widthOfTextAtSize(`DATE: ${repDate}`, FONT_SIZE);
    this.drawTextAt(`DATE: ${repDate}`, MARGIN_L + CONTENT_W - dtW, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    this.cursorY += 18;

    // ── SECTION I. GENERAL ──
    this.drawSectionHeaderRow('I.', 'GENERAL');
    this.draw2ColRow('1.', 'Purpose for which the valuation is made', d.purposeOfValuation ?? d.sbiFlatPurposeOfValuation ?? '');

    this.drawSubTableRow('2.', [
      { label: 'a) Date of inspection', value: d.inspectionDate || '' },
      { label: 'b) Date on which the valuation is made', value: d.valuationDate || d.reportDate || '' },
    ]);

    const docs = d.documentsProduced && d.documentsProduced.length > 0 ? d.documentsProduced : ['ROR, Sale Deed', 'Previous Valuation Report, Approval Letter', 'Sketch Map, Conversion Fees Deposit Receipt'];
    this.drawSubTableRow('3.', [
      { label: 'i)', value: docs[0] || 'ROR, Sale Deed' },
      { label: 'ii)', value: docs[1] || 'Previous Valuation Report, Approval Letter' },
      { label: 'iii)', value: docs[2] || 'Sketch Map, Conversion Fees Deposit Receipt' },
    ], 'List of documents produced for perusal');

    this.draw2ColRow('4.', 'Name of the owner(s) and his / their address (es) with Phone no.', formatEmptyAsDash(d.ownerNameAndAddress));
    this.draw2ColRow('5.', 'Brief description of the property (Including leasehold / freehold etc)', formatEmptyAsDash(d.propertyDescription));

    this.drawSubTableRow('6.', [
      { label: 'a) Plot No. / Survey No.', value: formatEmptyAsDash(d.plotNo) },
      { label: 'b) Door No.', value: formatEmptyAsDash(d.doorNo) },
      { label: 'c) T. S. No. / Village', value: formatEmptyAsDash(d.tsNoVillage) },
      { label: 'd) Ward / Taluka', value: formatEmptyAsDash(d.wardTaluka) },
      { label: 'e) Mandal / District', value: formatEmptyAsDash(d.mandalDistrict) },
    ], 'Location of property');

    this.draw2ColRow('7.', 'Postal address of the property', formatEmptyAsDash(d.postalAddress));

    this.drawSubTableRow('8.', [
      { label: 'Town', value: d.cityTown || '' },
      { label: 'Residential Area', value: d.residentialArea || '' },
      { label: 'Commercial Area', value: d.commercialArea || '' },
      { label: 'Industrial Area', value: d.industrialArea || '' },
    ], 'City / Town');

    this.drawSubTableRow('9.', [
      { label: 'i) High / Middle / Poor', value: d.classificationHighMiddlePoor || 'Middle Class' },
      { label: 'ii) Urban / Semi Urban / Rural', value: d.classificationUrbanRural || 'Urban Area' },
    ], 'Classification of the area');

    this.draw2ColRow('10', 'Coming under Corporation limit/ Village Panchayat / Municipality', d.localBodyLimit || '');
    this.draw2ColRow('11', 'Whether covered under any State / Central Govt. enactments or notified under agency area / scheduled area / cantonment area', d.govtEnactmentsCovered || '');
    this.draw2ColRow('12', 'In case it is an agricultural land, any conversion to house site plots is contemplated', d.agriculturalConversion || '');

    this.drawBoundariesTable(d);
    this.drawDimensionsTable(d, false);

    const coordsStr = d.coordinatesText || (d.latitude && d.longitude ? `Latitude: ${d.latitude}, Longitude: ${d.longitude}` : '-');
    this.draw2ColRow('14.2', 'Latitude, Longitude and Coordinates of the site', formatEmptyAsDash(coordsStr));

    this.draw2ColRow('15', 'Extent of the site', d.extentOfProjectSite || '');
    this.draw2ColRow('16', 'Extent of the site considered for valuation (least of 14 A & 14 B)', d.extentConsideredValuation || '');
    this.draw2ColRow('17', 'Whether occupied by the owner / tenant? Ifoccupied by tenant, since how long? Rent Received per month.', d.occupancyStatusOwnerTenant || 'The Building is occupied by Owner');

    // ── SECTION II. CHARACTERISTICS OF THE SITE (19 Pts) ──
    this.drawSectionHeaderRow('II.', 'CHARACTERISTICS OF THE SITE');
    this.draw2ColRow('1.', 'Classification of locality', d.siteClassificationLocality || '');
    this.draw2ColRow('2.', 'Development of surrounding areas', d.siteDevelopmentSurrounding || '');
    this.draw2ColRow('3.', 'Possibility of frequent flooding / sub-merging', d.siteFloodingPossibility || '');
    this.draw2ColRow('4.', 'Feasibility to the Civic amenities like school, hospital, bus stop, market etc.', d.siteCivicAmenities || '');
    this.draw2ColRow('5.', 'Level of land with topographical Conditions', d.siteTopographicalLevel || '');
    this.draw2ColRow('6.', 'Shape of land', d.siteShapeOfLand || '');
    this.draw2ColRow('7.', 'Type of use to which it can be put', d.siteTypePutUse || '');
    this.draw2ColRow('8.', 'Any usage restriction', d.siteUsageRestriction || '');
    this.draw2ColRow('9.', 'Is plot in town planning approved layout?', d.siteTownPlanningApproved || '');
    this.draw2ColRow('10.', 'Corner plot or intermittent plot?', d.siteCornerOrIntermittent || '');
    this.draw2ColRow('11.', 'Road facilities', d.siteRoadFacilities || '');
    this.draw2ColRow('12.', 'Type of road available at present', d.siteRoadTypeAvailable || '');
    this.draw2ColRow('13.', 'Width of road – is it below 20 ft. or more than 20 ft.', d.siteRoadWidth || '');
    this.draw2ColRow('14.', 'Is it a land – locked land?', d.siteLandLocked || '');
    this.draw2ColRow('15.', 'Water potentiality', d.siteWaterPotentiality || '');
    this.draw2ColRow('16.', 'Underground sewerage system', d.siteUndergroundSewerage || '');
    this.draw2ColRow('17.', 'Is power supply available at the site?', d.sitePowerSupply || '');
    this.draw2ColRow('18.', 'Advantage of the site', d.siteAdvantage || '');
    this.draw2ColRow('19.', 'Special remarks, if any, like threat of acquisition of land for public service purposes, road widening etc.', d.siteSpecialRemarksCRZ || '', { titleAlign: 'justify', valueAlign: 'justify' });

    // ── Part – A (Valuation of land) ──
    this.drawSectionHeaderRow('Part – A', 'Valuation of land');
    this.drawSubTableRow('1.', [
      { label: 'North & South', value: d.landSizeNorthSouth || "" },
      { label: 'East & West', value: d.landSizeEastWest || "" },
    ], 'Size of plot');
    this.draw2ColRow('2.', 'Total extent of the plot', d.landTotalExtent || '');
    this.draw2ColRow('3.', 'Prevailing market rate', d.landPrevailingMarketRate || '');
    this.draw2ColRow('4.', "Guideline rate obtained from Registrar's Office", d.landGuidelineRate || '');
    this.draw2ColRow('5.', 'Assessed / adopted rate of valuation', d.landAdoptedRate || '');
    this.draw2ColRow('6.', 'Estimated value of land', d.landEstimatedMarketValue || '');

    // ── Part – B (Valuation of Building) ──
    this.drawSectionHeaderRow('Part – B', 'Valuation of Building');
    this.drawSubTableRow('1.', [
      { label: 'a) Type of Building (Residential / Commercial/ Industrial)', value: d.bldgType || '' },
      { label: 'b) Type of construction (Load bearing / RCC/ Steel Framed)', value: d.bldgTypeConstruction || '' },
      { label: 'c) Year of construction', value: d.bldgYearConstruction || '' },
      { label: 'd) Number of floors and height of each floor', value: d.bldgNumberFloorsHeight || "" },
      { label: 'e) Plinth area floor-wise', value: d.bldgPlinthActualText || '' },
      { label: 'f) Condition of the building', value: `Exterior: ${d.bldgConditionExterior || 'Good'}\nInterior: ${d.bldgConditionInterior || 'Good'}` },
      { label: 'g) Date of issue and validity of approved plan', value: d.bldgApprovedPlanDateValidity || '' },
      { label: 'h) Approved map / plan issuing authority', value: d.bldgApprovedPlanAuthority || '' },
      { label: 'i) Genuineness of approved plan verified', value: d.bldgApprovedPlanGenuineness || '' },
      { label: 'j) Empanelled valuers comment on plan', value: d.bldgValuerCommentsPlan || 'Not Applicable' },
      { label: 'k) Age of the Building', value: d.bldgAge ? formatYearsValue(d.bldgAge, '') : '' },
      { label: 'l) Residual life of the building', value: d.bldgResidualLife ? formatYearsValue(d.bldgResidualLife, '') : '' },
    ], 'Technical details of the building');

    // Floor-wise construction specifications table
    this.drawFloorWiseSpecsTable(d);

    // Parts C-E (Installations & Amenities)
    this.drawPartsCDE(d);

    // Details of Valuation Table (Floor-wise building plinth area)
    this.drawBuildingValuationTable(d);

    // Total Abstract Table (Land, Building, Extra, Amenities, Misc, Services)
    this.drawLandAndBldgTotalAbstractTable(d);

    // Remarks & Signatures
    this.drawRemarksAndSignatures(d, false);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Sub-table: Boundaries
  // ──────────────────────────────────────────────────────────────────────────
  private drawBoundariesTable(d: SBIFlatReportFields): void {
    const rowH = 18;
    this.checkPageBreak(rowH * 5 + 10);

    const wSl = 24;
    const wTitle = 171;
    const wVerif = 135;
    const wDoc = CONTENT_W - wSl - wTitle - wVerif;

    this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, '3.', { bold: true, align: 'center', fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, 'Boundaries of the property', { bold: true, fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wVerif, rowH, 'As per Document', { bold: true, align: 'center', fillColor: OPT_BG });
    this.drawCell(MARGIN_L + wSl + wTitle + wVerif, this.cursorY, wDoc, rowH, 'As per Verification', { bold: true, align: 'center', fillColor: OPT_BG });
    this.cursorY += rowH;

    const rows = [
      { dir: 'East', doc: d.sbiFlatBoundaryEastDoc || d.boundaryEastDocument || '', verif: d.sbiFlatBoundaryEastVerif || d.boundaryEastVerification || '' },
      { dir: 'West', doc: d.sbiFlatBoundaryWestDoc || d.boundaryWestDocument || '', verif: d.sbiFlatBoundaryWestVerif || d.boundaryWestVerification || '' },
      { dir: 'North', doc: d.sbiFlatBoundaryNorthDoc || d.boundaryNorthDocument || '', verif: d.sbiFlatBoundaryNorthVerif || d.boundaryNorthVerification || '' },
      { dir: 'South', doc: d.sbiFlatBoundarySouthDoc || d.boundarySouthDocument || '', verif: d.sbiFlatBoundarySouthVerif || d.boundarySouthVerification || '' },
    ];

    for (const r of rows) {
      this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, '', { fillColor: LBL_BG });
      this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, r.dir, { bold: false });
      this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wVerif, rowH, r.doc, { align: 'left' });
      this.drawCell(MARGIN_L + wSl + wTitle + wVerif, this.cursorY, wDoc, rowH, r.verif, { align: 'left' });
      this.cursorY += rowH;
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Sub-table: Dimensions
  // ──────────────────────────────────────────────────────────────────────────
  private drawDimensionsTable(d: SBIFlatReportFields, isFlat: boolean): void {
    const rowH = 18;
    this.checkPageBreak(rowH * 6 + 10);

    const wSl = 24;
    const wTitle = 171;
    const wDeed = 135;
    const wAct = CONTENT_W - wSl - wTitle - wDeed;

    this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, '14.1', { bold: true, align: 'center', fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, 'Dimensions of the site', { bold: true, fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wDeed, rowH, 'A', { bold: true, align: 'center', fillColor: OPT_BG });
    this.drawCell(MARGIN_L + wSl + wTitle + wDeed, this.cursorY, wAct, rowH, 'B', { bold: true, align: 'center', fillColor: OPT_BG });
    this.cursorY += rowH;

    this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, '', { fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, '', { fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wDeed, rowH, 'As per the Deed', { bold: true, align: 'center', fillColor: OPT_BG });
    this.drawCell(MARGIN_L + wSl + wTitle + wDeed, this.cursorY, wAct, rowH, 'Actual', { bold: true, align: 'center', fillColor: OPT_BG });
    this.cursorY += rowH;

    if (isFlat) {
      const rows = [
        { dir: 'East', deed: d.sbiFlatDimEastDeed || d.dimensionEastDeed || '', act: d.sbiFlatDimEastActual || d.dimensionEastActual || '' },
        { dir: 'West', deed: d.sbiFlatDimWestDeed || d.dimensionWestDeed || '', act: d.sbiFlatDimWestActual || d.dimensionWestActual || '' },
        { dir: 'North', deed: d.sbiFlatDimNorthDeed || d.dimensionNorthDeed || '', act: d.sbiFlatDimNorthActual || d.dimensionNorthActual || '' },
        { dir: 'South', deed: d.sbiFlatDimSouthDeed || d.dimensionSouthDeed || '', act: d.sbiFlatDimSouthActual || d.dimensionSouthActual || '' },
      ];
      for (const r of rows) {
        this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, '', { fillColor: LBL_BG });
        this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, r.dir, { bold: false });
        this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wDeed, rowH, r.deed, { align: 'left' });
        this.drawCell(MARGIN_L + wSl + wTitle + wDeed, this.cursorY, wAct, rowH, r.act, { align: 'left' });
        this.cursorY += rowH;
      }
    } else {
      const rows = [
        { dir: 'East', deed: d.dimensionEastDeed || "", act: d.dimensionEastActual || '' },
        { dir: 'West', deed: d.dimensionWestDeed || "", act: d.dimensionWestActual || '' },
        { dir: 'North', deed: d.dimensionNorthDeed || "", act: d.dimensionNorthActual || '' },
        { dir: 'South', deed: d.dimensionSouthDeed || "", act: d.dimensionSouthActual || '' },
      ];
      for (const r of rows) {
        this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, '', { fillColor: LBL_BG });
        this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, r.dir, { bold: false });
        this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wDeed, rowH, r.deed, { align: 'left' });
        this.drawCell(MARGIN_L + wSl + wTitle + wDeed, this.cursorY, wAct, rowH, r.act, { align: 'left' });
        this.cursorY += rowH;
      }
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Floor-Wise Construction Specifications Table
  // ──────────────────────────────────────────────────────────────────────────
  private drawFloorWiseSpecsTable(d: SBIFlatReportFields): void {
    this.checkPageBreak(180);
    this.drawTextAt('Specifications of construction (floor-wise) in respect of', MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 14;

    const headers = ['SL. No.', 'Description', 'Ground floor', 'First floors'];
    const colW = [40, 215, 120, 126.28];
    const rows = [
      ['1.', 'Foundation', d.specFoundationGF || '', d.specFoundationFF || ''],
      ['2.', 'Basement', d.specBasementGF || '', ''],
      ['3.', 'Superstructure', d.specSuperstructureGF || '', d.specSuperstructureFF || ''],
      ['4.', 'Joinery / Doors & Windows', d.specJoineryGF || '', d.specJoineryFF || ''],
      ['5.', 'RCC works', d.specRccWorksGF || '', d.specRccWorksFF || ''],
      ['6.', 'Plastering', d.specPlasteringGF || '', d.specPlasteringFF || ''],
      ['7.', 'Flooring, Skirting, dadoing', d.specFlooringGF || '', d.specFlooringFF || ''],
      ['8.', 'Special finish as marble, granite etc.', d.specSpecialFinishGF || '', d.specSpecialFinishFF || ''],
      ['9.', 'Roofing including weather proof course', d.specRoofingGF || '', d.specRoofingFF || ''],
      ['10.', 'Drainage', d.specDrainageGF || '', ''],
    ];

    this.drawTable(headers, rows, colW, [0], [0, 1], [], [], [], ['center', 'left', 'left', 'left'], ['center', 'center', 'center', 'center']);
    this.cursorY += 12;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Parts C, D, E (Installations & Amenities)
  // ──────────────────────────────────────────────────────────────────────────
  private drawPartsCDE(d: SBIFlatReportFields): void {
    this.checkPageBreak(180);

    // Part C - Electrical & Plumbing
    const headersC = ['SL.', 'PARTICULARS', 'STATUS / DETAILS'];
    const colWC = [35, 230, CONTENT_W - 35 - 230];
    const rowsC = [
      ['1', 'Compound wall exist?', d.compoundWallExist || ''],
      ['2', 'Electrical installation wiring type', d.elecWiringType || ''],
      ['3', 'Class of electrical fittings', d.elecClassFittings || ''],
      ['4', 'Plumbing installation', 'Yes'],
    ];
    this.drawTable(headersC, rowsC, colWC, [0], [0, 1], [], [], [], ['center', 'left', 'left'], ['center', 'center', 'center']);
    this.cursorY += 14;

    // Part D - Amenities
    this.drawTextAt('Part D- (Amenities)', MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 12;
    const headersD = ['SL NO.', 'PARTICULARS OF ITEM', 'AMOUNT'];
    const colWD = [45, 320, CONTENT_W - 45 - 320];
    const rowsD = [
      ['1', 'Wardrobes & Cupboard', '-'],
      ['2', 'Modular Kitchen', '-'],
      ['3', 'Extra sinks and bath tub', '-'],
      ['4', 'Marble / Ceramic tiles flooring', '-'],
      ['5', 'Interior decorations', '-'],
      ['6', 'Architectural elevation works', '-'],
      ['7', 'Panelling works', '-'],
      ['8', 'Aluminium works', '-'],
      ['9', 'Aluminium hand rails', '-'],
      ['10', 'False ceiling', '-'],
      ['', 'TOTAL :', '-'],
    ];
    this.drawTable(headersD, rowsD, colWD, [0, 10], [0, 1], [], [], [], ['center', 'left', 'right'], ['center', 'center', 'center']);
    this.cursorY += 14;

    // Part E - Miscellaneous
    this.drawTextAt('Part E- (Miscellaneous)', MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 12;
    const headersE = ['SL NO.', 'PARTICULARS OF ITEM', 'AMOUNT'];
    const colWE = [45, 320, CONTENT_W - 45 - 320];
    const rowsE = [
      ['1', 'Separate toilet room', '-'],
      ['2', 'Separate lumber room', '-'],
      ['3', 'Separate water tank/ sump', '-'],
      ['4', 'Trees, gardening', '-'],
      ['', 'TOTAL :', '-'],
    ];
    this.drawTable(headersE, rowsE, colWE, [0, 4], [0, 1], [], [], [], ['center', 'left', 'right'], ['center', 'center', 'center']);
    this.cursorY += 14;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Flat Valuation Table (10 items)
  // ──────────────────────────────────────────────────────────────────────────
  private drawFlatValuationTable(d: SBIFlatReportFields): void {
    this.checkPageBreak(150);
    this.drawTextAt('Details of valuation', MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE + 1 });
    this.cursorY += 14;

    const headers = ['Sl. No', 'Description', 'Area', 'Rate per unit in Rs.', 'Estimated Value in Rs'];
    const colW = [36, 180, 75, 95, 101.28];
    const rows = [
      ['1', 'Present value of the flat', d.superBuiltUpArea || '', d.finalTotalCompositeRate || '', d.valFlatPresentValue || ''],
      ['2', 'Car Parking Space in LS', '', '', d.valCarParking || ''],
      ['3', 'Wardrobes in LS', '', '', d.valWardrobes || ''],
      ['4', 'Modular Kitchen Arrangements in LS', '', '', d.valModularKitchen || ''],
      ['5', 'Cupboard in LS', '', '', d.valCupboard || ''],
      ['6', 'Interior Decorations in LS', '', '', d.valInteriorDecorations || ''],
      ['7', 'Electricity deposits / electrical fittings, etc.,', '', '', d.valElectricityDeposits || ''],
      ['8', 'Extra collapsible gates / grill works etc.', '', '', d.valExtraGrillCollapsible || ''],
      ['9', 'Potential value, if any', '', '', d.valPotentialValue || ''],
      ['10', 'Others', '', '', d.valOthers || ''],
    ];

    this.drawTable(headers, rows, colW, [0], [0, 1], [], [], [], ['center', 'left', 'right', 'right', 'right'], ['center', 'left', 'center', 'center', 'center']);

    const rowH = 18;
    const totalW = colW[0] + colW[1] + colW[2] + colW[3];
    this.drawCell(MARGIN_L, this.cursorY, totalW, rowH, 'Total', { bold: true, align: 'right', fillColor: LBL_BG });
    this.drawCell(MARGIN_L + totalW, this.cursorY, colW[4], rowH, d.valTotalEstimated || '', { bold: true, align: 'right', fillColor: OPT_BG });
    this.cursorY += rowH + 12;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Building Plinth Area Valuation Table (Land & Bldg)
  // ──────────────────────────────────────────────────────────────────────────
  private drawBuildingValuationTable(d: SBIFlatReportFields): void {
    this.checkPageBreak(160);
    this.drawCenteredTitle('Details of valuation', FONT_SIZE_HEADER);
    this.cursorY += 10;

    const headers = [
      'PARTICULARS OF ITEMS',
      'PLINTH AREA IN Sq.ft.',
      'ROOF HEIGHT',
      'AGE OF THE BUILDING IN YEARS',
      'REPLACEMENT RATE OF CONSTRUCTION',
      'ESTIMATED REPLACEMENT COST OF CONSTRUCTION',
      'DEPRECIATION AMOUNT IN RS. (1% per Anm)',
      'NET VALUE AFTER DEPRECIATION',
    ];
    const colW = [75, 45, 40, 45, 65, 75, 65, 77.28];

    const rows = d.valItems && d.valItems.length > 0
      ? d.valItems.map(it => [it.particulars, it.plinthArea, it.roofHeight, it.age, it.rate, it.cost, it.depreciation, it.netValue])
      : [['-', '-', '-', '-', '-', '-', '-', '-']];

    this.drawTable(headers, rows, colW, [0], [0, 1], [], [], [], ['left', 'right', 'center', 'center', 'right', 'right', 'right', 'right'], ['center', 'center', 'center', 'center', 'center', 'center', 'center', 'center']);

    const rowH = 18;
    const totW = colW[0] + colW[1] + colW[2] + colW[3] + colW[4];
    this.drawCell(MARGIN_L, this.cursorY, totW, rowH, 'TOTAL :', { bold: true, align: 'right', fillColor: LBL_BG });
    this.drawCell(MARGIN_L + totW, this.cursorY, colW[5] + colW[6] + colW[7], rowH, d.valTotalNetValue || '-', { bold: true, align: 'right', fillColor: OPT_BG });
    this.cursorY += rowH + 16;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Flat Total Abstract Table
  // ──────────────────────────────────────────────────────────────────────────
  private drawFlatTotalAbstractTable(d: SBIFlatReportFields): void {
    this.checkPageBreak(100);
    this.drawCenteredTitle('TOTAL ABSTRACT FOR THE ENTIRE PROPERTY', FONT_SIZE_HEADER);
    this.cursorY += 8;

    const rPct = d.abstractRealizablePct === '' ? '0' : (d.abstractRealizablePct || '95');
    const dPct = d.abstractDistressPct === '' ? '0' : (d.abstractDistressPct || '85');

    const headers = [
      'PARTICULARS',
      'GOVT. VALUE IN RS OF LAND',
      'MARKET VALUE IN RS.',
      `REALIZABLE VALUE (${rPct}%)`,
      `DISTRESS VALUE (${dPct}%)`,
    ];
    const colW = [105, 96, 96, 95.28, 95];

    const rows = [
      [
        'TOTAL FLAT COST',
        d.abstractGovtValueLand || '-',
        d.abstractMarketValue || '-',
        d.abstractRealizableValue || '-',
        d.abstractDistressValue || '-',
      ],
      [
        'OR SAY',
        d.abstractOrSayGovtLand || '-',
        d.abstractOrSayMarket || '-',
        d.abstractOrSayRealizable || '-',
        d.abstractOrSayDistress || '-',
      ],
    ];

    this.drawTable(headers, rows, colW, [0, 1], [0, 1], [], [], [], ['left', 'right', 'right', 'right', 'right'], ['center', 'center', 'center', 'center', 'center']);
    this.cursorY += 14;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Land & Bldg Total Abstract Table
  // ──────────────────────────────────────────────────────────────────────────
  private drawLandAndBldgTotalAbstractTable(d: SBIFlatReportFields): void {
    this.checkPageBreak(120);
    this.drawCenteredTitle('TOTAL ABSTRACT FOR THE ENTIRE PROPERTY', FONT_SIZE_HEADER);
    this.cursorY += 8;

    const rPct = d.abstractRealizablePct === '' ? '0' : (d.abstractRealizablePct || '95');
    const dPct = d.abstractDistressPct === '' ? '0' : (d.abstractDistressPct || '85');

    const headers = [
      'PARTICULARS',
      'GOVT. VALUE IN RS.',
      'MARKET VALUE IN RS.',
      `REALIZABLE VALUE (${rPct}%)`,
      `DISTRESS VALUE (${dPct}%)`,
    ];
    const colW = [105, 96, 96, 95.28, 95];

    const rows = [
      ['LAND', d.abstractGovtLand || '-', d.abstractMarketLand || '-', d.abstractRealizableLand || '-', d.abstractDistressLand || '-'],
      ['BUILDING', d.abstractGovtBldg || '-', d.abstractMarketBldg || '-', d.abstractRealizableBldg || '-', d.abstractDistressBldg || '-'],
      ['EXTRA ITEMS', d.abstractGovtExtra || '-', d.abstractMarketExtra || '-', d.abstractRealizableExtra || '-', d.abstractDistressExtra || '-'],
      ['AMENITIES', d.abstractGovtAmenities || '-', d.abstractMarketAmenities || '-', d.abstractRealizableAmenities || '-', d.abstractDistressAmenities || '-'],
      ['MISCELLANEOUS', d.abstractGovtMisc || '-', d.abstractMarketMisc || '-', d.abstractRealizableMisc || '-', d.abstractDistressMisc || '-'],
      ['SERVICES', d.abstractGovtServices || '-', d.abstractMarketServices || '-', d.abstractRealizableServices || '-', d.abstractDistressServices || '-'],
      ['TOTAL', d.abstractGovtTotal || '-', d.abstractMarketTotal || '-', d.abstractRealizableTotal || '-', d.abstractDistressTotal || '-'],
      ['OR SAY', d.abstractGovtOrSay || '-', d.abstractMarketOrSay || '-', d.abstractRealizableOrSay || '-', d.abstractDistressOrSay || '-'],
    ];

    this.drawTable(headers, rows, colW, [0, 6, 7], [0, 1], [], [], [], ['left', 'right', 'right', 'right', 'right'], ['center', 'center', 'center', 'center', 'center']);
    this.cursorY += 14;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 2. Method of Valuation (Dual Column Container)
  // ──────────────────────────────────────────────────────────────────────────
  private drawMethodOfValuation(): void {
    const d = this.reportFields;
    this.checkPageBreak(120);

    this.drawTextAt('Method of Valuation:', MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    this.cursorY += 12;

    const colW = (CONTENT_W - 10) / 2;
    const procText = d.methodOfValuationProcedure || '-';
    const valText = d.methodOfValuationText || '-';

    const linesL = this.wrapText(procText, colW - 12, FONT_SIZE_CAPTION);
    const linesR = this.wrapText(valText, colW - 12, FONT_SIZE_CAPTION);
    const maxL = Math.max(linesL.length, linesR.length);
    const boxH = Math.max(90, maxL * FONT_SIZE_CAPTION * LINE_HEIGHT + 14);

    this.checkPageBreak(boxH + 10);
    this.drawCell(MARGIN_L, this.cursorY, colW, boxH, procText, { fontSize: FONT_SIZE_CAPTION, fillColor: LBL_BG, align: 'justify' });
    this.drawCell(MARGIN_L + colW, this.cursorY, colW, boxH, valText, { fontSize: FONT_SIZE_CAPTION, fillColor: OPT_BG, align: 'justify' });
    this.cursorY += boxH + 16;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Remarks & Signatures
  // ──────────────────────────────────────────────────────────────────────────
  private drawRemarksAndSignatures(d: SBIFlatReportFields, isFlat: boolean): void {
    this.checkPageBreak(240);

    this.drawTextAt('REMARKS', MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL + 1 });
    this.cursorY += 12;

    const remarks = d.sbiFlatBmRemarks || d.sbiFlatRemarks || d.remarksText || '-';
    this.cursorY += this.drawJustifiedLines(remarks, MARGIN_L, this.cursorY, CONTENT_W, FONT_SIZE_SMALL, 11);
    this.cursorY += 8;

    // Bullets summary
    const fmv = d.abstractOrSayMarket || d.abstractMarketValue || d.abstractMarketTotal || '-';
    const rsv = d.abstractOrSayRealizable || d.abstractRealizableValue || d.abstractRealizableTotal || '-';
    const dsv = d.abstractOrSayDistress || d.abstractDistressValue || d.abstractDistressTotal || '-';
    const bookLand = d.abstractOrSayGovtLand || d.abstractGovtValueLand || d.abstractGovtTotal || '-';

    const customAppraisal = d.sbiFlatBmFinalAppraisalText || d.sbiFlatFinalAppraisalText || d.finalAppraisalText;
    const appraisalBullet = customAppraisal
      ? `• ${customAppraisal.replace(/^•\s*/, '')}`
      : (fmv !== '-' ? `• As a result of my appraisal and analysis, it is my considered opinion that the present Fair Market Value of the above property in the prevailing condition with aforesaid specifications is ${fmv}${d.opinionMarketValueWords ? ` (${d.opinionMarketValueWords})` : ''}. The Realizable Value is ${rsv}${d.opinionRealizableValueWords ? ` (${d.opinionRealizableValueWords})` : ''}. The book value as of Land is ${bookLand}${d.opinionGovtLandValueWords ? ` (${d.opinionGovtLandValueWords})` : ''} and the distress value is ${dsv}${d.opinionDistressValueWords ? ` (${d.opinionDistressValueWords})` : ''}.` : '');

    const bullets = [
      `• The Fair Market value of the Property (FMV): ${fmv}`,
      `• The Realizable Sale Value of the Property (RSV): ${rsv}`,
      `• The Distress Sale value of the Property (DSV): ${dsv}`,
      ...(appraisalBullet ? [appraisalBullet] : []),
    ];

    for (const b of bullets) {
      this.cursorY += this.drawJustifiedLines(b, MARGIN_L, this.cursorY, CONTENT_W, FONT_SIZE_SMALL, 11);
      this.cursorY += 3;
    }
    this.cursorY += 20;

    // Approved Valuer Signature
    const valuerSig = '(Name and Official seal of the Approved Valuer)';
    const sigW = this.fontBold.widthOfTextAtSize(valuerSig, FONT_SIZE_SMALL);
    this.drawTextAt(`Place: ${d.sbiFlatValuerSignPlace || d.signaturePlace || 'Bhubaneswar'}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt('Signature', MARGIN_L + CONTENT_W - sigW, this.cursorY - 14, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt(valuerSig, MARGIN_L + CONTENT_W - sigW, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    // Draw valuer signature and stamp
    if (this.valuerSigImg) this.cursorY += 22;
    const _sbiFlatVSigTop = this.cursorY - 14;
    const _sbiFlatVNameTop = this.cursorY;
    this.drawSignatureAndStamp(MARGIN_L + CONTENT_W - sigW, sigW, _sbiFlatVSigTop, _sbiFlatVNameTop, 95, 27, 55, 55, false);
    this.cursorY += 12;
    this.drawTextAt(`Date: ${d.sbiFlatValuerSignDate || d.signatureDate || d.reportDate || ''}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 35;

    // Branch Manager Counter-Inspection Box
    const defaultBmP = `The undersigned has inspected the property detailed in the Valuation Report on dated ${d.bmInspectionDate || d.inspectionDate || ''}. We are satisfied that the fair and reasonable market value of the property is Rs.${d.bmSatisfiedValue || d.abstractOrSayMarket || ''}${d.bmSatisfiedWords ? ` (Rupees ${d.bmSatisfiedWords})` : ''}.`;
    const bmP = d.sbiFlatBmVerificationStatement || d.bmVerificationStatement || defaultBmP;
    this.cursorY += this.drawJustifiedLines(bmP, MARGIN_L, this.cursorY, CONTENT_W, FONT_SIZE_SMALL, 11);
    this.cursorY += 16;

    const bmSig = '(Name of the Branch Manager with Official seal)';
    const bmSigW = this.fontBold.widthOfTextAtSize(bmSig, FONT_SIZE_SMALL);
    this.drawTextAt(`Date: ${d.sbiFlatBmSignDate || d.bmSignatureDate || ''}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt('Signature', MARGIN_L + CONTENT_W - bmSigW, this.cursorY - 14, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt(bmSig, MARGIN_L + CONTENT_W - bmSigW, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    // Draw manager signature and stamp
    if (this.managerSigImg) this.cursorY += 22;
    const _sbiFlatMSigTop = this.cursorY - 14;
    const _sbiFlatMNameTop = this.cursorY;
    this.drawSignatureAndStamp(MARGIN_L + CONTENT_W - bmSigW, bmSigW, _sbiFlatMSigTop, _sbiFlatMNameTop, 95, 27, 55, 55, true);
    this.cursorY += 24;
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 3. Declaration From Valuers (Clauses a to z)
  // ──────────────────────────────────────────────────────────────────────────
  private drawValuerDeclaration(): void {
    const d = this.reportFields;
    this.addPage();
    this.cursorY = 20;

    this.drawCenteredTitle('DECLARATION FROM VALUERS', FONT_SIZE_HEADER);
    this.cursorY += 12;

    const vName = d.valuerName || 'Er. Satyajit Mohanty';
    const vFather = d.valuerFatherName || 'Mr. Nityananda Mohanty';
    this.drawTextAt(`I ${vName}, S/o: ${vFather} do hereby solemnly affirm and state that:`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 16;

    const panNo = d.valuerPan || 'AONPM6997B';

    const col1Sections = [
      { id: 'a.', text: 'I am citizen of India.' },
      { id: 'b.', text: 'I will not undertake valuation of any assets in which I have a direct or indirect interest or become so interested at any time during a period of three years prior to my appointments as valuer or three years after the valuation of assets was conducted by me.' },
      { id: 'c.', text: `The information furnished in my valuation report dated ${d.reportDate || ''} is true & correct to the best of my knowledge & belief & I have made an impartial & true valuation of the property.` },
      { id: 'd.', text: `I have personally inspected the property ${d.inspectionDate || ''} & I have valued the property which is identified by customer. The work is not sub-contracted to any other valuer & carried out by myself.` },
      { id: 'e.', text: 'Valuation report is submitted in the format as prescribed by the bank.' },
      { id: 'f.', text: 'I have not been depanelled by any other bank and in case any such depanelment by other banks during my empanelment with you, I will inform you within three days of such depanelment.' },
      { id: 'g.', text: 'I have not been removed from service earlier.' },
      { id: 'h.', text: 'I have not been convicted of any offence & sentenced to a term of imprisonment.' },
      { id: 'i.', text: 'I have not been declared to be unsound mind.' },
      { id: 'j.', text: 'I have not been found guilty of misconduct in my professional capacity.' },
      { id: 'k.', text: 'I am not an undischarged bankrupt, or have not applied to be adjudicated as a bankrupt.' },
      { id: 'l.', text: 'I have not undischarged insolvent.' },
      { id: 'm.', text: 'I have not been levied a penalty under section 271J of Income-Tax Act, 1961 (43 of 1961) and time limit for filing appeal before commissioner of Income Tax (Appeals) or Income-Tax Appellate Tribunal, as the case may be has expired, or such penalty has been confirmed by Income-Tax Appellate Tribunal, and five years have not elapsed after levy of such penalty.' },
    ];

    const col2Sections = [
      { id: 'n.', text: 'I have not been convicted of an offence connected with any proceeding under the Income-Tax Act 1961, wealth Tax Act 1957 or Gift Tax Act 1958.' },
      { id: 'o.', text: `My PAN Card number as applicable is ${panNo}.` },
      { id: 'p.', text: 'I undertake to keep you informed of any events or happenings which would make me ineligible for empanelment as a valuer.' },
      { id: 'q.', text: 'I have not concealed or suppressed any material information, facts and records and I have made a complete and full disclosure.' },
      { id: 'r.', text: 'I have read the hand book on policy, standards & procedure for real Estate valuation, 2011 of the IBA & this report is in conformity to the "Standards" enshrined for valuation in the part -B of the above handbook to the best of my knowledge.' },
      { id: 's.', text: 'I have read the International Valuation Standards (IVS) & the report submitted to the Bank for the respective asset class is in conformity to the "Standards" enshrined for valuation in the IVS in "General Standards" & "Asset Standards" as applicable.' },
      { id: 't.', text: 'I abide by the Model Code of Conduct for empanelment of valuer in the Bank.' },
      { id: 'u.', text: 'I am registered under Section 34 AB of the Wealth Tax Act, 1957.' },
      { id: 'v.', text: 'I am valuer registered with Insolvency & Bankruptcy Board of India (IBBI)' },
      { id: 'w.', text: "My CIBIL Score and credit worthiness is as per Bank's guidelines." },
      { id: 'x.', text: 'I am the authorized official of the firm who is competent to sign this valuation report' },
      { id: 'y.', text: 'I will undertake the valuation work on receipt of letter of Engagement generated from the System. (i.e. LLMS/LOS) only' },
      { id: 'z.', text: 'Further, I hereby provide the following information.' },
    ];

    const colW = (CONTENT_W - 20) / 2;
    const startY = this.cursorY;

    let y1 = startY;
    for (const c of col1Sections) {
      this.drawTextAt(c.id, MARGIN_L, y1, { bold: true, fontSize: FONT_SIZE_CAPTION });
      y1 += this.drawJustifiedLines(c.text, MARGIN_L + 14, y1, colW - 14, FONT_SIZE_CAPTION, 9.5);
      y1 += 4;
    }

    let y2 = startY;
    const col2X = MARGIN_L + colW + 20;
    for (const c of col2Sections) {
      this.drawTextAt(c.id, col2X, y2, { bold: true, fontSize: FONT_SIZE_CAPTION });
      y2 += this.drawJustifiedLines(c.text, col2X + 14, y2, colW - 14, FONT_SIZE_CAPTION, 9.5);
      y2 += 4;
    }

    this.cursorY = Math.max(y1, y2) + 16;

    // Bottom Valuer Sign-off with membership details
    const valuerSig = '(Name and Official seal of the Approved Valuer)';
    const sigW = this.fontBold.widthOfTextAtSize(valuerSig, FONT_SIZE_SMALL);
    this.drawTextAt(`Date: ${d.sbiDeclarationSignDate || d.signatureDate || d.reportDate || ''}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt('Signature', MARGIN_L + CONTENT_W - sigW, this.cursorY - 14, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt(valuerSig, MARGIN_L + CONTENT_W - sigW, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 12;
    this.drawTextAt(`Place: ${d.sbiDeclarationSignPlace || d.signaturePlace || 'Bhubaneswar'}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 18;

    // Valuer Association credentials
    this.drawTextAt(`Name and address of the Valuer: ${d.valuerAddress || 'Er. Satyajit Mohanty, (S MOHANTY ASSOCIATES)\nPlot No: 858 (P) & 859 (P), Near Astha Binodini Apartment, Siba Nagar, Rajarani, Tankapani Road, Bhubaneswar-751018'}`, MARGIN_L, this.cursorY, { fontSize: FONT_SIZE_CAPTION });
    this.cursorY += 24;
    this.drawTextAt(`Name of Valuer Association: ${d.valuerAssociationName || 'Approved Valuer from Institution of Valuers (New Delhi), Membership Number: F-26377'}`, MARGIN_L, this.cursorY, { fontSize: FONT_SIZE_CAPTION });
    this.cursorY += 14;
    this.drawTextAt(`Tel. No: ${d.valuerPhone || '0674-3598459'}, Mobile: ${d.valuerMobile || '99370-23855'}, Email: ${d.valuerEmail || 'Smohantyassociates@gmail.com'}`, MARGIN_L, this.cursorY, { fontSize: FONT_SIZE_CAPTION });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 4. Particulars / Valuers Comment (11-point matrix)
  // ──────────────────────────────────────────────────────────────────────────
  private drawParticularsMatrix(): void {
    const d = this.reportFields;
    this.addPage();
    this.cursorY = 20;

    const headers = ['Sl No', 'Particulars', 'Valuers comment'];
    const colW = [30, 225, CONTENT_W - 30 - 225];

    const dynPurpose = (d.sbiFlatPurposeOfValuation ?? d.purposeOfValuation ?? '').trim();
    const defaultComments = [
      d.propertyDescription || '-',
      dynPurpose ? `${dynPurpose}. The Manager of above said bank is the Appointing authority.` : '-',
      `As it is a land & building valuation (We are authorized Valuers for L& B). So, there is no need to appoint an expert for this valuation.`,
      `No such interest is involved`,
      `Date of Appointment: ${d.inspectionDate || '-'}\nValuation Date: ${d.inspectionDate || '-'}\nDate of Report: ${d.reportDate || '-'}`,
      `We Identify the property by customer`,
      `Market transaction values are collected from nearby Builder, Brokers, Local People regarding land value & cost of construction of the building has been derived on basis of CPWD/OPWD rate & Contractors information.`,
      `Land & Building Method. Land value arrived by comparing similar land parcels in that locality while building value arrived by cost incurred to construct a similar house as on date`,
      `No such restrictions founds`,
      `The identification of the property, topography, surrounding development, road development etc`,
      `No such Caveats and limitation.`,
    ];

    const particularsTitles = [
      'Background information of the asset being valued;',
      'Purpose of valuation and appointing authority',
      'Identity of the Valuers and any other experts involved in the valuation;',
      'Disclosure of Valuers interest or conflict, if any;',
      'Date of appointment, valuation date and date of report;',
      'Inspections and/or investigations undertaken;',
      'Nature and sources of the information used or relied upon;',
      'Procedures adopted in carrying out the valuation and valuation standards followed;',
      'Restrictions on use of the report, if any;',
      'Major factors that were taken into account during the valuation;',
      'Caveats, limitations and disclaimers to the extent they explain or elucidate the limitations faced by valuers, which shall not be for the purpose of limiting his responsibility for the valuation report.',
    ];

    const rows = particularsTitles.map((title, i) => [
      String(i + 1),
      title,
      d.particularsItems && d.particularsItems[i] ? d.particularsItems[i] : defaultComments[i],
    ]);

    this.drawTable(headers, rows, colW, [0], [0, 1], [], [], [], ['center', 'justify', 'justify'], ['center', 'center', 'center']);
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 5. Model Code of Conduct (30 clauses)
  // ──────────────────────────────────────────────────────────────────────────
  private drawCodeOfConduct(): void {
    const d = this.reportFields;
    this.addPage();
    this.cursorY = 20;

    this.drawCenteredTitle('MODEL CODE OF CONDUCT FOR VALUERS', FONT_SIZE_HEADER);
    this.cursorY += 4;
    this.drawCenteredTitle('{Adopted in line with Companies (Registered Valuers and Valuation Rules, 2017)}', FONT_SIZE_CAPTION);
    this.cursorY += 10;

    this.drawTextAt('All Valuers empanelled with bank shall strictly adhere to the following code of conduct:', MARGIN_L, this.cursorY, { fontSize: FONT_SIZE_CAPTION });
    this.cursorY += 12;

    const colW = (CONTENT_W - 20) / 2;

    const col1Sections = [
      {
        header: 'Integrity and Fairness',
        items: [
          '1. A Valuer shall, in the conduct of his/its business, follow high standards of integrity and fairness in all his/its dealings with his/its clients and other Valuers.',
          '2. A Valuer shall maintain integrity by being honest, straightforward, and forthright in all professional relationships.',
          '3. A Valuer shall endeavor to ensure that he/it provides true and adequate information and shall not misrepresent any facts or situations.',
          '4. A Valuer shall refrain from being involved in any action that would bring disrepute to the profession.',
          '5. A Valuer shall keep public interest foremost while delivering his services.',
        ],
      },
      {
        header: 'Professional Competence and Due Care',
        items: [
          '6. A Valuer shall render at all times high standards of service, exercise due diligence, ensure proper care and exercise independent professional judgment.',
          '7. A Valuer shall carry out professional services in accordance with the relevant technical and professional standards that may be specified from time to time',
          '8. A Valuer shall continuously maintain professional knowledge and skill to provide competent professional service based on up-to-date developments in practice, prevailing regulations/guidelines and techniques.',
          '9. In the preparation of a valuation report, the Valuer shall not disclaim liability for his/its expertise or deny his/its duty of care, except to the extent that the assumptions are based on statements of fact provided by the company or its auditors or consultants or information available in public domain and not generated by the Valuer.',
          '10. A Valuer shall not carry out any instruction of the client insofar as they are incompatible with the requirements of integrity, objectivity and independence.',
          '11. A Valuer shall clearly state to his client the services that he would be competent to provide and the services for which he would be relying on other Valuers or professionals or for which the client can have a separate arrangement with other Valuers.',
        ],
      },
      {
        header: 'Independence and Disclosure of Interest',
        items: [
          '12. A Valuer shall act with objectivity in his/its professional dealings by ensuring that his/its decisions are made without the presence of any bias, conflict of interest, coercion, or undue influence of any party, whether directly connected to the valuation assignment or not.',
          '13. A Valuer shall not take up an assignment if he/it or any of his/its relatives or associates is not independent in terms of association to the company.',
          '14. A Valuer shall maintain complete independence in his/its professional relationships and shall conduct the valuation independent of external influences.',
        ],
      },
    ];

    const col2Sections = [
      {
        header: '',
        items: [
          '15. A Valuer shall wherever necessary disclose to the clients, possible sources of conflicts of duties and interests, while providing unbiased services.',
          '16. A Valuer shall not deal in securities of any subject company after any time when he/it first becomes aware of the possibility of his/its association with the valuation, and in accordance with the Securities and Exchange Board of India (Prohibition of Insider Trading) Regulations, 2015 or till the time the valuation report becomes public, whichever is earlier.',
          '17. A Valuer shall not indulge in "mandate snatching" or offering "convenience valuations" in order to cater to a company or client\'s needs.',
          '18. As an independent Valuer, the Valuer shall not charge success fee (Success fees may be defined as a compensation / incentive paid to any third party for successful closure of transaction. In this case, approval of credit proposals).',
          '19. In any fairness opinion or independent expert opinion submitted by a Valuer, if there has been a prior engagement in an unconnected transaction, the Valuer shall declare the association with the company during the last five years.',
        ],
      },
      {
        header: 'Confidentiality',
        items: [
          '20. A Valuer shall not use or divulge to other clients or any other party any confidential information about the subject company, which has come to his/its knowledge without proper and specific authority or unless there is a legal or professional right or duty to disclose.',
          '21. A Valuer shall ensure that he/ it maintains written contemporaneous records for any decision taken, the reasons for taking the decision, and the information and evidence in support of such decision. This shall be maintained so as to sufficiently enable a reasonable person to take a view on the appropriateness of his/its decisions and actions.',
          '22. A Valuer shall appear, co-operate and be available for inspections and investigations carried out by the authority, any person authorized by the authority, the registered values\' organization with which he/it is registered or any other statutory regulatory body.',
          '23. A Valuer shall provide all information and records as may be required by the authority, the Tribunal, Appellate Tribunal, the registered valuers organization with which he/it is registered, or any other statutory regulatory body.',
          '24. A Valuer while respecting the confidentiality of information acquired during the course of performing professional services, shall maintain proper working papers for a period of three years or such longer period as required in its contract for a specific valuation, for production before a regulatory authority or for a peer review. In the event of a pending case before the Tribunal or Appellate Tribunal, the record shall be maintained till the disposal of the case.',
        ],
      },
      {
        header: 'Gifts and hospitality:',
        items: [
          '25. A Valuer or his/its relative shall not accept gifts or hospitality which undermines or affects his independence as a Valuer.\nExplanation — For the purposes of this code the term "relative" shall have the same meaning as Defined in clause (77) of Section 2 of the Companies Act, 2013 (18 of 2013).',
          '26. A Valuer shall not offer gifts or hospitality or a financial or any other advantage to a public servant or any other person with a view to obtain or retain work for himself/ itself, or to obtain or retain an advantage in the conduct of profession for himself/ itself.',
        ],
      },
      {
        header: 'Remuneration and Costs.',
        items: [
          '27. A Valuer shall provide services for remuneration which is charged in a transparent manner, is a reasonable reflection of the work necessarily and properly undertaken, and is not inconsistent with the applicable rules.',
          '28. A Valuer shall not accept any fees or charges other than those which are disclosed in a written contract with the person to whom he would be rendering service.',
        ],
      },
      {
        header: 'Occupation, employability and restrictions.',
        items: [
          '29. A Valuer shall refrain from accepting too many assignments, if he/it is unlikely to be able to devote adequate time to each of his/ its assignments.',
          '30. A Valuer shall not conduct business which in the opinion of the authority or the registered Valuer organization discredits the profession.',
        ],
      },
    ];

    const startY = this.cursorY;
    let y1 = startY;
    for (const sec of col1Sections) {
      if (sec.header) {
        this.drawTextAt(sec.header, MARGIN_L, y1, { bold: true, fontSize: FONT_SIZE_CAPTION + 0.5 });
        y1 += 12;
      }
      for (const it of sec.items) {
        y1 += this.drawJustifiedLines(it, MARGIN_L, y1, colW, FONT_SIZE_CAPTION, 9.5);
        y1 += 4;
      }
      y1 += 4;
    }

    let y2 = startY;
    const col2X = MARGIN_L + colW + 20;
    for (const sec of col2Sections) {
      if (sec.header) {
        this.drawTextAt(sec.header, col2X, y2, { bold: true, fontSize: FONT_SIZE_CAPTION + 0.5 });
        y2 += 12;
      }
      for (const it of sec.items) {
        y2 += this.drawJustifiedLines(it, col2X, y2, colW, FONT_SIZE_CAPTION, 9.5);
        y2 += 4;
      }
      y2 += 4;
    }

    this.cursorY = Math.max(y1, y2) + 20;

    const valuerSig = 'Signature of the Approved Valuer and Seal';
    const sigW = this.fontBold.widthOfTextAtSize(valuerSig, FONT_SIZE_SMALL);
    this.drawTextAt(`Date: ${d.sbiConductSignDate || d.signatureDate || d.reportDate || ''}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt('Signature', MARGIN_L + CONTENT_W - sigW, this.cursorY - 14, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.drawTextAt(valuerSig, MARGIN_L + CONTENT_W - sigW, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 12;
    this.drawTextAt(`Place: ${d.sbiConductSignPlace || d.signaturePlace || 'Bhubaneswar'}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 6. Justification Letter
  // ──────────────────────────────────────────────────────────────────────────
  private drawJustificationLetter(): void {
    const d = this.reportFields;
    this.addPage();
    this.cursorY = 25;

    const isLandAndBldg = d.propertyValuationType === 'LAND_AND_BUILDING';

    const customBankAddr = d.sbiJustificationBankAddress;
    const toLines = customBankAddr
      ? customBankAddr.split('\n').map(l => l.trim()).filter(Boolean)
      : (isLandAndBldg
        ? [
            'TO,',
            d.toAuthority || 'THE BRANCH HEAD,',
            d.bankName || 'IDBI BANK, JHARSUGUDA BRANCH,',
            d.branchAddress || '',
          ]
        : [
            'TO,',
            d.toAuthority || 'THE ASST. GENERAL MANAGER,',
            d.bankName || 'STATE BANK OF INDIA,',
            d.rboOffice || '',
          ]);

    for (const line of toLines) {
      this.drawTextAt(line, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL + 1 });
      this.cursorY += 13;
    }
    this.cursorY += 14;

    const sub = d.sbiJustificationSubject || d.justificationLetterSubject || (d.borrowerName ? `Sub: - Justification of valuation Report of ${d.borrowerName}.` : 'Sub: - Justification of valuation Report.');
    this.drawTextAt(sub, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE_SMALL });
    this.cursorY += 20;

    this.drawTextAt('Dear Sir,', MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    this.cursorY += 16;

    const combinedCustomBody = (d.sbiJustificationPropertyDesc || d.sbiJustificationStatement)
      ? `${d.sbiJustificationPropertyDesc || ''}\n\n${d.sbiJustificationStatement || ''}`.trim()
      : null;

    const defaultBody = combinedCustomBody || d.justificationLetterBody || '';

    const bodyParagraphs = defaultBody.split('\n\n');
    for (const para of bodyParagraphs) {
      const h = this.drawWrappedTextAt(para, MARGIN_L, this.cursorY, CONTENT_W, { fontSize: FONT_SIZE_SMALL, align: 'justify' });
      this.cursorY += h + 10;
    }

    this.cursorY += 30;

    const valuerSig = 'Er. Satyajit Mohanty';
    const sigW = this.fontBold.widthOfTextAtSize(valuerSig, FONT_SIZE);
    this.drawTextAt(`Date: ${d.sbiJustificationSignDate || d.signatureDate || d.reportDate || ''}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    this.drawTextAt('Valuer', MARGIN_L + CONTENT_W - sigW, this.cursorY - 18, { bold: true, fontSize: FONT_SIZE });
    this.drawTextAt(valuerSig, MARGIN_L + CONTENT_W - sigW, this.cursorY, { bold: true, fontSize: FONT_SIZE });
    this.cursorY += 14;
    this.drawTextAt(`Place: ${d.sbiJustificationSignPlace || d.signaturePlace || 'Bhubaneswar'}`, MARGIN_L, this.cursorY, { bold: true, fontSize: FONT_SIZE });
  }

  // ──────────────────────────────────────────────────────────────────────────
  // 7. Inherited Enclosures: Documents, Maps, Photographs
  // ──────────────────────────────────────────────────────────────────────────
  private async drawEnclosures(): Promise<void> {
    const d = this.reportFields;

    // 1. Documents Attachment
    if (d.documentImages && d.documentImages.length > 0) {
      for (let i = 0; i < d.documentImages.length; i++) {
        const url = d.documentImages[i];
        const label = (d.documentImageNames && d.documentImageNames[i]) || 'DOCUMENT ATTACHMENT';
        if (url) {
          this.addPage();
          this.cursorY = 20;
          this.drawCenteredTitle(label, FONT_SIZE_HEADER);
          this.cursorY += 16;
          await this.drawImageSafely(url, MARGIN_L, this.cursorY, CONTENT_W, 600);
          this.cursorY += 610;
        }
      }
    }

    // 2. Maps Gallery
    const mapList = [
      { title: 'LAYOUT / LOCATION MAP', imgs: d.locationMapImages },
      { title: 'MOUZA MAP', imgs: d.mouzaMapImages },
      { title: 'SKETCH MAP', imgs: d.sketchMapImages },
      { title: 'CADASTRAL / BHU NAKSHA MAP', imgs: d.cadastralMapImages },
      { title: 'APPROVED BUILDING PLAN', imgs: d.bdaMapImages },
    ];

    for (const m of mapList) {
      if (m.imgs && m.imgs.length > 0) {
        this.addPage();
        this.cursorY = 20;
        this.drawCenteredTitle(m.title, FONT_SIZE_HEADER);
        this.cursorY += 16;
        for (const imgUrl of m.imgs) {
          this.checkPageBreak(320);
          await this.drawImageSafely(imgUrl, MARGIN_L, this.cursorY, CONTENT_W, 300);
          this.cursorY += 315;
        }
      }
    }

    // 3. Property Photographs (Fresh Page)
    if (d.propertyImages && d.propertyImages.length > 0) {
      this.addPage();
      this.cursorY = 20;
      this.drawCenteredTitle('PROPERTY PHOTOGRAPHS', FONT_SIZE_HEADER);
      this.cursorY += 16;

      const imgs = d.propertyImages;
      const names = d.propertyImageNames || [];
      const imgW = (CONTENT_W - 20) / 2;
      const imgH = 160;

      for (let i = 0; i < imgs.length; i += 2) {
        this.checkPageBreak(imgH + 30);
        await this.drawImageSafely(imgs[i], MARGIN_L, this.cursorY, imgW, imgH);
        this.drawTextAt(names[i] || `Photo ${i + 1}`, MARGIN_L, this.cursorY + imgH + 10, { fontSize: FONT_SIZE_CAPTION });

        if (i + 1 < imgs.length) {
          await this.drawImageSafely(imgs[i + 1], MARGIN_L + imgW + 20, this.cursorY, imgW, imgH);
          this.drawTextAt(names[i + 1] || `Photo ${i + 2}`, MARGIN_L + imgW + 20, this.cursorY + imgH + 10, { fontSize: FONT_SIZE_CAPTION });
        }
        this.cursorY += imgH + 25;
      }
    }
  }

  // ──────────────────────────────────────────────────────────────────────────
  // Helper Table & Cell Drawing
  // ──────────────────────────────────────────────────────────────────────────
  private drawSectionHeaderRow(secNum: string, title: string): void {
    const rowH = 18;
    this.checkPageBreak(rowH + 10);
    const wNum = 24;
    const wTitle = CONTENT_W - wNum;
    this.drawCell(MARGIN_L, this.cursorY, wNum, rowH, secNum, { bold: true, align: 'center', fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wNum, this.cursorY, wTitle, rowH, title, { bold: true, fillColor: LBL_BG });
    this.cursorY += rowH;
  }

  private drawJustifiedLines(
    text: string,
    x: number,
    topY: number,
    maxWidth: number,
    fontSize: number,
    lineStep: number
  ): number {
    const items = this.wrapTextWithParagraphs(String(text || ''), maxWidth, fontSize);
    for (let i = 0; i < items.length; i++) {
      const { line, isParaEnd } = items[i];
      const lineY = topY + i * lineStep;
      if (!isParaEnd) {
        this.drawJustifiedTextLine(line, x, lineY, maxWidth, { fontSize });
      } else {
        this.drawTextAt(line, x, lineY, { fontSize, align: 'left', maxWidth });
      }
    }
    return items.length * lineStep;
  }

  private draw2ColRow(
    slNo: string,
    title: string,
    value: string,
    opts?: { titleAlign?: 'left' | 'justify'; valueAlign?: 'left' | 'justify' }
  ): void {
    const wSl = 24;
    const wTitle = 171;
    const wVal = CONTENT_W - wSl - wTitle;

    const safeVal = formatEmptyAsDash(value, true);
    const titleLines = this.wrapText(title, wTitle - 8, FONT_SIZE_CAPTION);
    const valLines = this.wrapText(safeVal, wVal - 8, FONT_SIZE_CAPTION);
    const maxL = Math.max(titleLines.length, valLines.length);
    const rowH = Math.max(18, maxL * FONT_SIZE_CAPTION * LINE_HEIGHT + 6);

    this.checkPageBreak(rowH);
    this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, slNo, { align: 'center', fillColor: LBL_BG });
    this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, title, opts?.titleAlign ? { align: opts.titleAlign } : undefined);
    this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wVal, rowH, safeVal, opts?.valueAlign ? { align: opts.valueAlign } : undefined);
    this.cursorY += rowH;
  }

  private drawSubTableRow(slNo: string, items: Array<{ label: string; value: string }>, groupTitle?: string): void {
    const wSl = 24;
    const wTitle = 171;
    const wVal = CONTENT_W - wSl - wTitle;

    if (groupTitle) {
      const gLines = this.wrapText(groupTitle, wTitle - 8, FONT_SIZE_CAPTION);
      const rowH = Math.max(18, gLines.length * FONT_SIZE_CAPTION * LINE_HEIGHT + 6);
      this.checkPageBreak(rowH);
      this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, slNo, { align: 'center', fillColor: LBL_BG });
      this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle + wVal, rowH, groupTitle, { bold: true, fillColor: LBL_BG });
      this.cursorY += rowH;
      slNo = '';
    }

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const safeItVal = formatEmptyAsDash(it.value, true);
      const lblLines = this.wrapText(it.label, wTitle - 8, FONT_SIZE_CAPTION);
      const valLines = this.wrapText(safeItVal, wVal - 8, FONT_SIZE_CAPTION);
      const maxL = Math.max(lblLines.length, valLines.length);
      const rowH = Math.max(18, maxL * FONT_SIZE_CAPTION * LINE_HEIGHT + 6);

      this.checkPageBreak(rowH);
      this.drawCell(MARGIN_L, this.cursorY, wSl, rowH, i === 0 && !groupTitle ? slNo : '', { align: 'center', fillColor: LBL_BG });
      this.drawCell(MARGIN_L + wSl, this.cursorY, wTitle, rowH, it.label);
      this.drawCell(MARGIN_L + wSl + wTitle, this.cursorY, wVal, rowH, safeItVal);
      this.cursorY += rowH;
    }
  }

  private async drawImageSafely(url: string, x: number, y: number, w: number, h: number): Promise<void> {
    try {
      if (!url) return;
      const bytes = await fetchBytes(url);
      if (!bytes || bytes.length === 0) return;
      const img = await this.embedImgSafe(bytes);
      if (img) {
        this.page.drawImage(img, {
          x,
          y: this.pdfY(y) - h,
          width: w,
          height: h,
        });
      }
    } catch (e) {
      console.warn('Could not embed image:', url, e);
    }
  }
}

// Backwards compatibility alias
export { PDFSBIFlatAndApartmentRenderer as PDFSBIRenderer };
