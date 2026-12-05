import {
  PDFBankRenderer,
  CONTENT_W,
  MARGIN_L,
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
  LINE_HEIGHT,
} from '../pdf-bank-renderer';
import { rgb } from 'pdf-lib';

export interface AyeBoundaryRow {
  direction: string;
  asPerSaleDeed: string;
  asPerSketchMap: string;
  asPerActualSite: string;
}

export interface AyeAreaRow {
  floor: string;
  measuredCarpetArea: string;
  buaAsPerDocuments: string;
  carpetAreaAsPerPlan: string;
}

export interface AyeFinanceFields {
  // Top Reference & Header
  refNo?: string;
  dateOfSiteVisit?: string;
  dateOfReport?: string;
  purposeOfValuation?: string;
  ascCode?: string;
  valuerName?: string;

  // I. General Details
  applicationNo?: string;
  valuationRequestedByBranch?: string;
  typeOfLoan?: string;
  nameOfCustomer?: string;
  propertyAddressFiring?: string;
  propertyAddressLegal?: string;
  propertyAddressSite?: string;
  nameAsPerBoardPlate?: string;
  nameOfPropertyOwner?: string;
  approvalAuthorityDetails?: string;
  contactPersonDetails?: string;
  briefDescriptionOfProperty?: string;
  nearbyLandmark?: string;
  classificationOfLocality?: string;
  natureOfLocality?: string;
  anyNegativeToLocality?: string;

  proximityCivicAmenities?: string;
  nearestRailwayStation?: string;
  nearestBusStop?: string;
  nearestHospital?: string;
  distanceFromCityCenter?: string;
  modeOfTransportAccessibility?: string;
  landTenure?: string;
  approvedPlanDetails?: string;

  // Boundaries
  boundaries?: AyeBoundaryRow[];
  boundariesMatching?: string;
  propertyFallsInMcdList?: string;
  propertyEasilyIdentifiable?: string;
  identifiedOnOurOwn?: string;
  propertyDemarcated?: string;
  hasElectricWaterDrainage?: string;
  accessRoadWidth?: string;

  // II. Details of Structure and Specifications
  typeOfConstruction?: string;
  yearOfConstruction?: string;
  ageOfProperty?: string;
  estimatedFutureLife?: string;
  presentConditionOfBuilding?: string;
  noOfFloors?: string;
  permittedUseOfProperty?: string;
  onSiteActualUse?: string;
  stageOfConstruction?: string;
  noOfUnitsPerFloor?: string;
  accommodationDetails?: string;

  // Setback details
  setbackFrontByeLaws?: string;
  setbackLhsByeLaws?: string;
  setbackRhsByeLaws?: string;
  setbackRearByeLaws?: string;
  setbackFrontActual?: string;
  setbackLhsActual?: string;
  setbackRhsActual?: string;
  setbackRearActual?: string;

  // III. Details of Property Under Reference
  unitConfiguration?: string;
  typeOfRoofing?: string;
  typeOfFlooring?: string;
  doorsWindows?: string;
  kitchenPlatformSink?: string;
  plumbingType?: string;
  electricalInstallation?: string;
  anyOtherAmenities?: string;

  areaRows?: AyeAreaRow[];
  finalCarpetAreaConsidered?: string;
  consideredBuaSbua?: string;
  structureConfirmingToByeLaws?: string;

  deviationFromByeLaws?: string;
  deviationCriticalNonCritical?: string;
  riskOfDemolition?: string;
  mixedUseDetails?: string;
  propertyCurrentlyOccupiedBy?: string;
  occupiedSinceWhen?: string;
  structureConcernsEarthquake?: string;
  estimateGivenByCustomer?: string;
  estimateValidOrNot?: string;

  // IV. Valuation of the Property
  // A. Land + Building
  landAreaSqft?: string;
  landRatePerSqft?: string;
  landValueTotal?: string;
  consideredBuaGf?: string;
  rateConstructionBuilding?: string;
  depreciationRatePastAge?: string;
  lessImmediateRepairs?: string;
  constructionValueBuilding?: string;
  presentMarketValueCombined?: string;
  marketValue100Percent?: string;

  // B. For Apartment / Flat
  apartmentConsideredArea?: string;
  apartmentMarketRate?: string;
  apartmentFairMarketValue?: string;
  apartmentPresentWorkStageValue?: string;

  // C. Related Values
  governmentCircleValue?: string;
  insuranceValue?: string;
  forcedSaleValue?: string;
  conservativeValue?: string;

  // V. Marketability
  marketabilitySale?: string;
  marketabilityLease?: string;
  marketabilityVolatility?: string;

  // VI. Documents Submitted
  documentsSubmitted?: string[];

  // VII. Remarks & Observations
  remarks?: string;
  valuationNote?: string;

  // VIII. Declaration
  inspectingEngineerName?: string;
  inspectionDateDeclaration?: string;
  declarationDate?: string;
  declarationPlace?: string;

  // Attachments
  latitude?: string;
  longitude?: string;
  locationMaps?: any[];
  propertyDocuments?: any[];
  propertyPhotos?: any[];
  projectCode?: string;
}

export class PDFAyeFinanceRenderer extends PDFBankRenderer {
  private f: AyeFinanceFields;

  constructor(fields: AyeFinanceFields) {
    super();
    this.f = fields || {};
  }

  private getF(key: keyof AyeFinanceFields, fallback: string = '-'): string {
    const val = this.f[key];
    if (val === undefined || val === null || String(val).trim() === '') {
      return fallback;
    }
    return String(val).trim();
  }

  async generateAndDownload(fileName: string): Promise<void> {
    const pdfBytes = await this.render();
    if (typeof window !== 'undefined') {
      const blob = new Blob([pdfBytes as any], { type: 'application/pdf' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = fileName.endsWith('.pdf') ? fileName : `${fileName}.pdf`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }
  }

  private static readonly SL_W = 28;

  private draw2Col(label: string, value: string, boldVal: boolean = false, labelW = 180) {
    this.drawKeyValueRow([
      {
        label,
        value: value || '-',
        labelWidth: labelW,
        valueWidth: CONTENT_W - labelW,
        labelBold: true,
        bold: boldVal,
      },
    ]);
  }

  private drawSlSection(sl: string, title: string) {
    this.drawKeyValueRow([
      { label: sl, value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
      { label: title, value: '', labelWidth: CONTENT_W - PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
    ]);
  }

  private drawSlRow(sl: string, label: string, value: string, boldVal: boolean = false, labelW = 180) {
    this.drawKeyValueRow([
      { label: sl, value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
      {
        label,
        value: value || '-',
        labelWidth: labelW,
        valueWidth: CONTENT_W - PDFAyeFinanceRenderer.SL_W - labelW,
        labelBold: true,
        bold: boldVal,
      },
    ]);
  }

  private drawSl4Col(sl1: string, l1: string, v1: string, sl2: string, l2: string, v2: string, bold2: boolean = false, lw = 115) {
    const halfW = CONTENT_W / 2;
    const slW = PDFAyeFinanceRenderer.SL_W;
    const valW = halfW - slW - lw;
    this.drawKeyValueRow([
      { label: sl1, value: '', labelWidth: slW, valueWidth: 0, labelBold: true },
      { label: l1, value: v1 || '-', labelWidth: lw, valueWidth: valW, labelBold: true },
      { label: sl2, value: '', labelWidth: slW, valueWidth: 0, labelBold: true },
      { label: l2, value: v2 || '-', labelWidth: lw, valueWidth: valW, labelBold: true, bold: bold2 },
    ]);
  }

  async render(): Promise<Uint8Array> {
    await this.init();

    // ══════════════════════════════════════════════════════════════
    // PAGE 1: HEADER & SECTION I (GENERAL DETAILS)
    // ══════════════════════════════════════════════════════════════

    // Top Title & Subtitle Banner
    this.drawSectionHeader('TECHNICAL REPORT', false);
    this.drawSectionHeader('AYE FINANCE PVT. LTD.', false);

    // ASC & Valuer Info Rows (Independent Lines)
    const valuer = this.getF('valuerName', 'S MOHANTY ASSOCIATES');
    const asc = this.getF('ascCode');
    this.draw2Col('VALUER NAME', valuer, true, 160);
    this.draw2Col('ASC CODE', asc, false, 160);

    // Ref No, Site Visit Date, Report Date
    const refNo = this.getF('refNo');
    const visitDate = this.getF('dateOfSiteVisit');
    const repDate = this.getF('dateOfReport');

    const colW3 = CONTENT_W / 3;
    this.drawKeyValueRow([
      { label: 'REF. NO.', value: refNo, labelWidth: 70, valueWidth: colW3 - 70, labelBold: true, bold: true },
      { label: 'DATE OF VISIT', value: visitDate, labelWidth: 90, valueWidth: colW3 - 90, labelBold: true },
      { label: 'DATE OF REPORT', value: repDate, labelWidth: 95, valueWidth: colW3 - 95, labelBold: true },
    ]);

    // Purpose of Valuation
    this.draw2Col(
      'PURPOSE OF VALUATION',
      this.getF('purposeOfValuation', 'To Assess Fair Market Value for collateral security'),
      true,
      160
    );

    // SECTION I: GENERAL DETAILS
    this.drawSlSection('I', 'GENERAL DETAILS :');
    this.drawSlRow('1', 'APPLICATION NO.', this.getF('applicationNo'), true, 180);
    this.drawSlRow('2', 'VALUATION REQUESTED BY BRANCH', this.getF('valuationRequestedByBranch'), false, 180);
    this.drawSlRow('3', 'TYPE OF LOAN', this.getF('typeOfLoan'), false, 180);
    this.drawSlRow('4', 'NAME OF THE CUSTOMER / APPLICANT', this.getF('nameOfCustomer'), true, 180);

    // Property Address Variants
    this.drawSlRow('5', 'PROPERTY / PROJECT ADDRESS', 'As Mention Below', true, 180);
    this.drawSlRow('A', 'PROPERTY ADDRESS AS PER INITIATION / FIRING', this.getF('propertyAddressFiring'), false, 180);
    this.drawSlRow('B', 'PROPERTY ADDRESS AS PER LEGAL DOCUMENTS', this.getF('propertyAddressLegal'), false, 180);
    this.drawSlRow('C', 'PROPERTY ADDRESS AS PER SITE VISIT', this.getF('propertyAddressSite'), false, 180);

    this.drawSlRow('6', 'NAME AS PER SOCIETY BOARD & NAME PLATE', this.getF('nameAsPerBoardPlate', 'NA'), false, 180);
    this.drawSlRow('7', 'NAME OF PROPERTY OWNER / HOLDER (AS PER TITLE DOCUMENTS)', this.getF('nameOfPropertyOwner'), true, 180);
    this.drawSlRow('8', 'APPROVAL AUTHORITY DETAILS (GP/ZP/TP/Municipal Corporation/Council/other)', this.getF('approvalAuthorityDetails'), false, 180);
    this.drawSlRow('9', 'CONTACT PERSON DETAILS', this.getF('contactPersonDetails'), false, 180);
    this.drawSlRow('10', 'BRIEF DESCRIPTION OF PROPERTY', this.getF('briefDescriptionOfProperty', 'NA'), false, 180);
    this.drawSlRow('11', 'NEARBY LANDMARK', this.getF('nearbyLandmark'), false, 180);
    this.drawSlRow('12', 'CLASSIFICATION OF LOCALITY', this.getF('classificationOfLocality', 'Middle Class'), false, 180);
    this.drawSlRow('13', 'NATURE / DEVELOPMENT (%)', this.getF('natureOfLocality'), false, 180);
    this.drawSlRow('14', 'ANY NEGATIVE TO LOCALITY (Slums, Hazards, HT Line, etc.)', this.getF('anyNegativeToLocality', 'NA'), false, 180);

    this.drawSlRow('15', 'PROXIMITY TO CIVIC AMENITIES', this.getF('proximityCivicAmenities', 'Yes'), true, 180);
    this.drawSlRow('A', 'NEAREST RAILWAY STATION', this.getF('nearestRailwayStation'), false, 180);
    this.drawSlRow('B', 'NEAREST BUS STOP', this.getF('nearestBusStop'), false, 180);
    this.drawSlRow('C', 'NEAREST HOSPITAL', this.getF('nearestHospital'), false, 180);
    this.drawSlRow('16', 'DISTANCE FROM CITY CENTER', this.getF('distanceFromCityCenter'), false, 180);
    this.drawSlRow('17', 'MODE OF TRANSPORT', this.getF('modeOfTransportAccessibility'), false, 180);
    this.drawSlRow('18', 'LAND TENURE', this.getF('landTenure', 'Freehold'), false, 180);
    this.drawSlRow('19', 'APPROVED PLAN & OC DETAILS', this.getF('approvedPlanDetails'), false, 180);

    // 20. Boundaries Details (SL No + Label spanning nested 4-col table + matching row)
    const defaultBoundaries: AyeBoundaryRow[] = [
      { direction: 'East', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
      { direction: 'West', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
      { direction: 'North', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
      { direction: 'South', asPerSaleDeed: '', asPerSketchMap: '', asPerActualSite: '' },
    ];
    const bData = this.f.boundaries && this.f.boundaries.length > 0 ? this.f.boundaries : defaultBoundaries;
    const bLblW = 180;
    const bRightW = CONTENT_W - PDFAyeFinanceRenderer.SL_W - bLblW;
    const bDirW = bRightW * 0.19;
    const bValW = (bRightW - bDirW) / 3;

    this.checkPageBreak(140);
    // Nested Header Row
    this.drawKeyValueRow([
      { label: '20', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true, hideBottom: true },
      { label: 'BOUNDARIES DETAILS', value: '', labelWidth: bLblW, valueWidth: 0, labelBold: true, hideBottom: true },
      { label: 'Direction', value: '', labelWidth: bDirW, valueWidth: 0, labelBold: true },
      { label: 'As per Sale deed', value: '', labelWidth: bValW, valueWidth: 0, labelBold: true },
      { label: 'As per Sketch Map', value: '', labelWidth: bValW, valueWidth: 0, labelBold: true },
      { label: 'As per actual Site', value: '', labelWidth: bValW, valueWidth: 0, labelBold: true },
    ]);
    // Nested Direction Rows
    for (const b of bData) {
      this.drawKeyValueRow([
        { label: '', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, hideTop: true, hideBottom: true },
        { label: '', value: '', labelWidth: bLblW, valueWidth: 0, hideTop: true, hideBottom: true },
        { label: '', value: b.direction || '-', labelWidth: 0, valueWidth: bDirW, bold: true },
        { label: '', value: b.asPerSaleDeed || '-', labelWidth: 0, valueWidth: bValW },
        { label: '', value: b.asPerSketchMap || '-', labelWidth: 0, valueWidth: bValW },
        { label: '', value: b.asPerActualSite || '-', labelWidth: 0, valueWidth: bValW },
      ]);
    }
    // Nested Boundaries Matching Row
    const matchVal = this.getF('boundariesMatching');
    this.drawKeyValueRow([
      { label: '', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, hideTop: true },
      { label: '', value: '', labelWidth: bLblW, valueWidth: 0, hideTop: true },
      {
        label: '',
        value: `Are boundaries Matching (Yes/ No) - ${matchVal}`,
        labelWidth: 0,
        valueWidth: bRightW,
        bold: true,
      },
    ]);

    this.drawSl4Col('21', 'FALLS IN MCD UNAUTHORIZED LIST', this.getF('propertyFallsInMcdList', 'NA'), '22', 'EASILY IDENTIFIABLE', this.getF('propertyEasilyIdentifiable'), false, 125);
    this.drawSl4Col('23', 'IDENTIFIED ON OUR OWN', this.getF('identifiedOnOurOwn'), '24', 'PROPERTY IS DEMARCATED', this.getF('propertyDemarcated', 'No'), false, 125);
    this.drawSl4Col('25', 'ELECTRIC / WATER / DRAINAGE', this.getF('hasElectricWaterDrainage', 'Yes'), '26', 'ACCESS ROAD WIDTH', this.getF('accessRoadWidth'), false, 125);

    // SECTION II: DETAILS OF STRUCTURE AND SPECIFICATIONS (START)
    this.drawSlSection('II', 'DETAILS OF STRUCTURE AND SPECIFICATIONS :');
    this.drawSl4Col('1', 'TYPE OF CONSTRUCTION', this.getF('typeOfConstruction', 'RCC Frame'), '2', 'YEAR OF CONSTRUCTION', this.getF('yearOfConstruction'), false, 120);
    this.drawSl4Col('3', 'AGE OF THE PROPERTY', this.getF('ageOfProperty'), '4', 'ESTIMATED FUTURE LIFE', this.getF('estimatedFutureLife'), false, 120);

    // ══════════════════════════════════════════════════════════════
    // PAGE 3: STRUCTURE DETAILS (CONTD) & PROPERTY UNDER REFERENCE
    // ══════════════════════════════════════════════════════════════
    this.addNewPage();
    this.drawSlSection('II', 'DETAILS OF STRUCTURE AND SPECIFICATIONS (CONTD.)');

    this.drawSl4Col('5', 'PRESENT CONDITION OF BUILDING', this.getF('presentConditionOfBuilding', 'Good'), '6', 'NO. OF FLOORS', this.getF('noOfFloors'), false, 125);
    this.drawSl4Col('7', 'PERMITTED USE AS PER PLAN', this.getF('permittedUseOfProperty'), '8', 'ON SITE ACTUAL USE', this.getF('onSiteActualUse'), false, 125);
    this.drawSl4Col('9', 'STAGE OF CONSTRUCTION (%)', this.getF('stageOfConstruction', '100%'), '10', 'NO. OF UNITS PER FLOOR', this.getF('noOfUnitsPerFloor', 'NA'), false, 125);
    this.drawSlRow('11', 'ACCOMMODATION DETAILS (FLOOR-WISE)', this.getF('accommodationDetails', 'NA'), false, 180);

    // 12. Setback Details Table
    this.drawSlSection('12', 'SETBACK DETAILS (IN FT.)');
    const sbHeaders = ['DETAILS', 'FRONT', 'LHS', 'RHS', 'REAR'];
    const sbRows = [
      [
        'AS PER BYE LAWS',
        this.getF('setbackFrontByeLaws', 'NA'),
        this.getF('setbackLhsByeLaws', 'NA'),
        this.getF('setbackRhsByeLaws', 'NA'),
        this.getF('setbackRearByeLaws', 'NA'),
      ],
      [
        'ON SITE / ACTUAL',
        this.getF('setbackFrontActual', 'NA'),
        this.getF('setbackLhsActual', 'NA'),
        this.getF('setbackRhsActual', 'NA'),
        this.getF('setbackRearActual', 'NA'),
      ],
    ];
    const sbColW = [CONTENT_W * 0.32, CONTENT_W * 0.17, CONTENT_W * 0.17, CONTENT_W * 0.17, CONTENT_W * 0.17];
    this.drawTable(sbHeaders, sbRows, sbColW, [], [0]);

    // SECTION III: DETAILS OF PROPERTY UNDER REFERENCE
    this.drawSlSection('III', 'DETAILS OF THE PROPERTY UNDER REFERENCE :');
    this.drawSl4Col('1', 'UNIT CONFIGURATION', this.getF('unitConfiguration', 'NA'), '2', 'TYPE OF ROOFING', this.getF('typeOfRoofing'), false, 120);
    this.drawSl4Col('3', 'TYPE OF FLOORING', this.getF('typeOfFlooring'), '4', 'DOORS & WINDOWS', this.getF('doorsWindows'), false, 120);
    this.drawSl4Col('5', 'KITCHEN PLATFORM & SINK', this.getF('kitchenPlatformSink'), '6', 'PLUMBING', this.getF('plumbingType', 'Concealed'), false, 120);
    this.drawSl4Col('7', 'ELECTRICAL INSTALLATION', this.getF('electricalInstallation'), '8', 'ANY OTHER AMENITIES', this.getF('anyOtherAmenities', 'NA'), false, 120);

    // 9. Area of Property Table
    this.drawSlSection('9', 'AREA OF PROPERTY (PERMITTED AS PER APPROVED PLAN / BYELAWS)');
    const aHeaders = [
      'FLOOR',
      'MEASURED CARPET AREA (SQFT)',
      'BUA AS PER DOCUMENTS (SQFT)',
      'CARPET AREA AS PER PLAN / BYE LAWS',
    ];
    const defaultAreaRows: AyeAreaRow[] = [
      { floor: 'Ground', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
      { floor: 'First', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
      { floor: 'Second', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
      { floor: 'Total', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
    ];
    const aData = this.f.areaRows && this.f.areaRows.length > 0 ? this.f.areaRows : defaultAreaRows;
    const aRows = aData.map(r => [r.floor, r.measuredCarpetArea, r.buaAsPerDocuments, r.carpetAreaAsPerPlan]);
    const aColW = [CONTENT_W * 0.22, CONTENT_W * 0.26, CONTENT_W * 0.26, CONTENT_W * 0.26];
    this.drawTable(aHeaders, aRows, aColW, [aRows.length - 1], [0]);

    this.drawSl4Col('10', 'FINAL CARPET AREA FOR VALUATION', this.getF('finalCarpetAreaConsidered'), '10A', 'CONSIDERED BUA / SBUA', this.getF('consideredBuaSbua'), true, 125);
    this.drawSlRow('11', 'IF PLANS NOT AVAILABLE, CONFIRMING TO LOCAL BYELAWS', this.getF('structureConfirmingToByeLaws'), false, 220);

    // ══════════════════════════════════════════════════════════════
    // PAGE 4: PROPERTY DETAILS (CONTD) & SECTION IV (VALUATION)
    // ══════════════════════════════════════════════════════════════
    this.addNewPage();
    this.drawSlSection('III', 'PROPERTY DETAILS (CONTD.)');

    this.drawSl4Col('12', 'DEVIATION FROM BYELAWS', this.getF('deviationFromByeLaws', 'NA'), '13', 'DEVIATION CRITICAL / NON-CRITICAL', this.getF('deviationCriticalNonCritical', 'NA'), false, 120);
    this.drawSl4Col('14', 'RISK OF DEMOLITION', this.getF('riskOfDemolition', 'Low'), '15', 'MIXED USE DETAILS', this.getF('mixedUseDetails'), true, 120);
    this.drawSl4Col('16', 'OCCUPIED BY', this.getF('propertyCurrentlyOccupiedBy', 'Self'), '17', 'OCCUPIED SINCE WHEN', this.getF('occupiedSinceWhen'), false, 120);
    this.drawSl4Col('18', 'STRUCTURE CONCERNS (EARTHQUAKE)', this.getF('structureConcernsEarthquake', 'NA'), '19', 'ESTIMATE GIVEN BY CUSTOMER', this.getF('estimateGivenByCustomer', 'NA'), false, 120);
    this.drawSlRow('20', 'IS THE ESTIMATE GIVEN VALID OR NOT', this.getF('estimateValidOrNot', 'NA'), false, 180);

    // SECTION IV: VALUATION OF THE PROPERTY
    this.drawSlSection('IV', 'VALUATION OF THE PROPERTY :');
    this.drawSlSection('A', 'FOR LAND + BUILDING (ROW HOUSES / BUNGALOW / VILLA) :');

    this.drawSlRow('1', 'LAND AREA / PLOT AREA (SQ.FT.)', this.getF('landAreaSqft'), false, 220);
    this.drawSlRow('2', 'LAND RATE ADOPTED FOR VALUATION (PER SQ.FT.)', this.getF('landRatePerSqft'), false, 220);
    this.drawSlRow('3', 'LAND VALUE (1 * 2)', this.getF('landValueTotal'), true, 220);
    this.drawSlRow('4', 'CONSIDERED BUA (SQ.FT.) (GF)', this.getF('consideredBuaGf'), false, 220);
    this.drawSlRow('5', 'RATE FOR CONSTRUCTION OF BUILDING', this.getF('rateConstructionBuilding'), false, 220);
    this.drawSlRow('6', 'LESS: DEPRECIATION FOR PAST AGE @ 1.0% P.A (9%)', this.getF('depreciationRatePastAge'), false, 220);
    this.drawSlRow('7', 'LESS: IMMEDIATE REPAIRS / PAINTING / STRUCTURAL', this.getF('lessImmediateRepairs', 'NA'), false, 220);
    this.drawSlRow('8', 'CONSTRUCTION VALUE OF BUILDING', this.getF('constructionValueBuilding'), true, 220);
    this.drawSlRow('9', 'PRESENT MARKET VALUE OF BUILDING / HOUSE (3 + 8)', this.getF('presentMarketValueCombined'), true, 220);
    this.drawSlRow('10', 'MARKET VALUE OF PROPERTY AFTER 100% COMPLETION', this.getF('marketValue100Percent'), true, 220);

    // B. For Apartment / Flat
    this.drawSlSection('B', 'FOR APARTMENT / FLAT / READY PROPERTIES :');
    this.drawSl4Col('1', 'CONSIDERED AREA (CARPET/BUA/SBUA)', this.getF('apartmentConsideredArea', 'NA'), '2', 'MARKET RATE INCL. DEPRECIATION', this.getF('apartmentMarketRate', 'NA'), false, 120);
    this.drawSl4Col('3', 'FAIR MARKET VALUE (1 * 2)', this.getF('apartmentFairMarketValue', 'NA'), '4', 'PRESENT VALUE W.R.T STAGE', this.getF('apartmentPresentWorkStageValue', 'NA'), false, 120);

    // C. Related Values
    this.drawSlSection('C', 'RELATED VALUES :');
    this.drawSlRow('1', 'GOVERNMENT VALUE / CIRCLE VALUE', this.getF('governmentCircleValue'), true, 220);

    // ══════════════════════════════════════════════════════════════
    // PAGE 5: VALUES (CONTD), MARKETABILITY, DOCS, REMARKS, DECLARATION
    // ══════════════════════════════════════════════════════════════
    this.addNewPage();
    this.drawSlSection('IV', 'VALUATION SUMMARY & BENCHMARKS (CONTD.)');

    this.drawSlRow('2', 'INSURANCE VALUE', this.getF('insuranceValue', 'NA'), false, 220);
    this.drawSlRow('3', 'FORCED SALE VALUE (80% OF FMV)', this.getF('forcedSaleValue'), true, 220);
    this.drawSlRow('4', 'CONSERVATIVE VALUE (90% OF FMV)', this.getF('conservativeValue'), true, 220);

    // SECTION V: MARKETABILITY
    this.drawSlSection('V', 'MARKETABILITY :');
    const mHeaders = ['PARAMETER', 'RATING', 'MIN', 'MAX'];
    const mRows = [
      ['1. FOR SALE', this.getF('marketabilitySale', 'Average'), '---', '---'],
      ['2. FOR LEASE - ESTIMATED RENTAL INCOME', this.getF('marketabilityLease', 'Average'), '---', '---'],
      ['3. VOLATILITY OF PROPERTY PRICES', this.getF('marketabilityVolatility', 'Medium'), '---', '---'],
    ];
    const mColW = [CONTENT_W * 0.46, CONTENT_W * 0.20, CONTENT_W * 0.17, CONTENT_W * 0.17];
    this.drawTable(mHeaders, mRows, mColW, [], [0]);

    // SECTION VI: DOCUMENTS SUBMITTED
    this.drawSlSection('VI', 'PROPERTY DOCUMENTS SUBMITTED IN DETAILS :');
    const docsList = this.f.documentsSubmitted && this.f.documentsSubmitted.length > 0
      ? this.f.documentsSubmitted
      : ['-'];
    for (const d of docsList) {
      this.drawWrappedTextAt(d, MARGIN_L + 10, this.cursorY, CONTENT_W - 20);
      this.advanceCursor(14);
    }

    // SECTION VII: REMARKS
    this.drawSlSection('VII', 'REMARKS & OBSERVATIONS :');
    const remText = this.getF('remarks', '-');
    this.drawWrappedTextAt(remText, MARGIN_L, this.cursorY, CONTENT_W, { align: 'justify' });
    this.advanceCursor(20);

    const noteText = this.getF('valuationNote', '');
    if (noteText) {
      this.drawWrappedTextAt(noteText, MARGIN_L, this.cursorY, CONTENT_W, { align: 'justify', bold: true });
      this.advanceCursor(22);
    }

    // SECTION VIII: DECLARATION
    this.drawSlSection('VIII', 'DECLARATION :');
    const engName = this.getF('inspectingEngineerName');
    const inspDate = this.getF('inspectionDateDeclaration', visitDate);

    const declarationPoints = [
      `1. The property was inspected by ${engName} on dated ${inspDate}.`,
      '2. I/We have no direct/indirect interest in the property value.',
      '3. The information furnished above is true and correct to my/our knowledge.',
      '4. The fair market value indicated in the report is an opinion of the value prevailing on the date of the said report and is based on market feedback on values of similar properties. The client is free to obtain other independent opinions on the same.',
      '5. The fair market value of such properties / localities may increase or decrease, depending on the future market conditions and scenarios.',
      '6. This report does not certify or confirm any ownership or title of the property that has been valued.',
    ];
    for (const pt of declarationPoints) {
      this.drawWrappedTextAt(pt, MARGIN_L, this.cursorY, CONTENT_W, { align: 'justify' });
      this.advanceCursor(13);
    }

    this.advanceCursor(10);
    this.checkPageBreak(50);
    const decDate = this.getF('declarationDate', repDate);
    const decPlace = this.getF('declarationPlace', 'Bhubaneswar');

    this.drawKeyValueRow([
      {
        label: `DATE: ${decDate}\nPLACE: ${decPlace}`,
        value: `FOR ${valuer}\n\n(AUTHORISED SIGNATORY)`,
        labelWidth: 260,
        valueWidth: CONTENT_W - 260,
        labelBold: true,
        bold: true,
      },
    ]);

    // ══════════════════════════════════════════════════════════════
    // ATTACHMENTS: MAPS, DOCUMENTS, PHOTOGRAPHS
    // ══════════════════════════════════════════════════════════════
    const lat = this.getF('latitude');
    const lng = this.getF('longitude');
    const mapTitle = lat && lng ? `LOCATION MAP:- (LATITUDE- ${lat}, LONGITUDE- ${lng})` : 'LOCATION MAP';

    const maps = this.f.locationMaps || [];
    const docs = this.f.propertyDocuments || [];
    const photos = this.f.propertyPhotos || [];

    if (maps.length > 0 || docs.length > 0 || photos.length > 0) {
      this.addNewPage();
    }

    if (maps && maps.length > 0) {
      await this.drawMapGallery(maps, mapTitle);
    }

    if (docs && docs.length > 0) {
      await this.drawDocumentsGallery(docs);
    }

    if (photos && photos.length > 0) {
      await this.drawPhotoGrid(photos, 'PROPERTY SITE PHOTOGRAPHS');
    }

    return await this.save();
  }
}
