import {
  PDFBankRenderer,
  CONTENT_W,
  MARGIN_L,
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
  LINE_HEIGHT,
  BORDER_W,
} from '../pdf-bank-renderer';
import { rgb } from 'pdf-lib';
import {
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
} from '../bank-input-constraints';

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
  landTenureDetails?: string;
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
  depreciationRatePerAnnum?: string;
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
  forcedSalePct?: string;
  forcedSaleValue?: string;
  conservativePct?: string;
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
    if (val === undefined || val === null) return fallback;
    const str = String(val).trim();
    if (!str || /^-{2,}$/.test(str) || /^-\s*-$/.test(str)) return fallback;
    return str;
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

  private static readonly SL_W = 34;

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

  private drawSectionWithBox(
    sl: string,
    title: string,
    entries: { text: string; bold?: boolean; align?: 'left' | 'justify' }[],
    itemGap: number = 3
  ) {
    const padX = 5;
    const padY = 5;
    const innerW = CONTENT_W - padX * 2;
    const lineH = FONT_SIZE * LINE_HEIGHT;
    const safeEntries = entries.length > 0 ? entries : [{ text: '-', align: 'left' as const }];

    const prepared = safeEntries.map((e) => ({
      ...e,
      lines: this.wrapText(String(e.text || '-'), innerW, FONT_SIZE, !!e.bold),
    }));
    const contentH =
      prepared.reduce((sum, item) => sum + item.lines.length * lineH, 0) +
      Math.max(0, prepared.length - 1) * itemGap;
    const boxH = Math.max(20, contentH + padY * 2);

    const headerH = 20;
    if (headerH + boxH <= 480) {
      this.checkPageBreak(headerH + boxH);
    } else {
      this.checkPageBreak(60);
    }

    this.drawSlSection(sl, title);

    if (boxH <= this.availableHeight || boxH <= 480) {
      this.checkPageBreak(boxH);
      const yTop = this.pdfY(this.cursorY);
      this.page.drawRectangle({
        x: MARGIN_L,
        y: yTop - boxH,
        width: CONTENT_W,
        height: boxH,
        borderColor: rgb(0, 0, 0),
        borderWidth: BORDER_W,
      });
      let textY = this.cursorY + padY;
      for (const item of prepared) {
        const h = this.drawWrappedTextAt(item.text, MARGIN_L + padX, textY, innerW, {
          bold: !!item.bold,
          align: item.align ?? 'left',
        });
        textY += h + itemGap;
      }
      this.advanceCursor(boxH);
    } else {
      for (const item of prepared) {
        const entryH = item.lines.length * lineH + padY * 2;
        if (entryH > this.availableHeight) {
          this.addPage();
        }
        const yTop = this.pdfY(this.cursorY);
        this.page.drawRectangle({
          x: MARGIN_L,
          y: yTop - entryH,
          width: CONTENT_W,
          height: entryH,
          borderColor: rgb(0, 0, 0),
          borderWidth: BORDER_W,
        });
        this.drawWrappedTextAt(item.text, MARGIN_L + padX, this.cursorY + padY, innerW, {
          bold: !!item.bold,
          align: item.align ?? 'left',
        });
        this.advanceCursor(entryH);
      }
    }
  }

  async render(): Promise<Uint8Array> {
    await this.init();

    // ══════════════════════════════════════════════════════════════
    // PAGE 1: HEADER & SECTION I (GENERAL DETAILS)
    // ══════════════════════════════════════════════════════════════

    // Top Title & Subtitle Banner
    this.drawSectionHeader('TECHNICAL REPORT', false);
    this.drawSectionHeader('AYE FINANCE PVT. LTD.', false);

    // ASC & Valuer Info Rows (Independent Lines, aligned to 208pt spine = SL_W + 180)
    const spineW = PDFAyeFinanceRenderer.SL_W + 180;
    const valuer = this.getF('valuerName', 'S MOHANTY ASSOCIATES');
    const asc = this.getF('ascCode');
    this.draw2Col('Valuer Name', valuer, true, spineW);
    this.draw2Col('ASC Code', asc, false, spineW);

    // Ref No, Site Visit Date, Report Date
    const refNo = this.getF('refNo');
    const visitDate = this.getF('dateOfSiteVisit');
    const repDate = this.getF('dateOfReport');

    const remW = CONTENT_W - spineW;
    const halfRem = remW / 2;
    this.drawKeyValueRow([
      { label: 'Ref. No.', value: refNo, labelWidth: 60, valueWidth: spineW - 60, labelBold: true, bold: true },
      { label: 'Date of Visit', value: visitDate, labelWidth: 72, valueWidth: halfRem - 72, labelBold: true },
      { label: 'Date of Report', value: repDate, labelWidth: 76, valueWidth: halfRem - 76, labelBold: true },
    ]);

    // Purpose of Valuation
    this.draw2Col(
      'Purpose of Valuation',
      this.getF('purposeOfValuation', ''),
      true,
      spineW
    );

    // SECTION I: GENERAL DETAILS
    this.advanceCursor(10);
    this.checkPageBreak(80);
    this.drawSlSection('I', 'General Details :');
    this.drawSlRow('1', 'Application No.', this.getF('applicationNo'), true, 180);
    this.drawSlRow('2', 'Valuation Requested by Branch', this.getF('valuationRequestedByBranch'), false, 180);
    this.drawSlRow('3', 'Type of Loan', this.getF('typeOfLoan'), false, 180);
    this.drawSlRow('4', 'Name of the Customer / Applicant', this.getF('nameOfCustomer'), true, 180);

    // Property Address Variants
    this.drawSlRow('5', 'Property / Project Address', 'As Mention Below', true, 180);
    this.drawSlRow('A', 'Property address as per initiation / firing', this.getF('propertyAddressFiring'), false, 180);
    this.drawSlRow('B', 'Property address as per Legal Documents', this.getF('propertyAddressLegal'), false, 180);
    this.drawSlRow('C', 'Property address as per Site Visit', this.getF('propertyAddressSite'), false, 180);

    this.drawSlRow('6', 'Name as per Society Board & Name Plate', this.getF('nameAsPerBoardPlate'), false, 180);
    this.drawSlRow('7', 'Name of Property Owner / Holder (As per Title Documents)', this.getF('nameOfPropertyOwner'), true, 180);
    this.drawSlRow('8', 'Approval Authority Details (GP/ZP/TP/Municipal Corporation/Council/other)', this.getF('approvalAuthorityDetails'), false, 180);
    this.drawSlRow('9', 'Contact Person Details', this.getF('contactPersonDetails'), false, 180);
    this.drawSlRow('10', 'Brief Description of Property', this.getF('briefDescriptionOfProperty'), false, 180);
    this.drawSlRow('11', 'Nearby Landmark', this.getF('nearbyLandmark'), false, 180);
    this.drawSlRow('12', 'Classification of locality (Lower Class/ Middle Class / Upper Middle)', this.getF('classificationOfLocality', 'Middle Class'), false, 180);
    this.drawSlRow('13', 'Nature of Locality / Total development in Area/Locality (%)', this.getF('natureOfLocality'), false, 180);
    this.drawSlRow(
      '14',
      'Any Negative to the Locality (Crematoriums, Slums, Riot prone, Gases & Chemical hazards, Mining site, Waste dump sites, High Tension line, community dominant, etc.)',
      this.getF('anyNegativeToLocality'),
      false,
      180
    );

    this.drawSlRow('15', 'Proximity to Civic Amenities (Yes / No)', this.getF('proximityCivicAmenities', 'Yes'), true, 180);
    this.drawSlRow('A', 'Nearest Railway Station', this.getF('nearestRailwayStation'), false, 180);
    this.drawSlRow('B', 'Nearest Bus Stop', this.getF('nearestBusStop'), false, 180);
    this.drawSlRow('C', 'Nearest Hospital', this.getF('nearestHospital'), false, 180);
    this.drawSlRow('16', 'Distance from City Center', this.getF('distanceFromCityCenter'), false, 180);
    this.drawSlRow('17', 'Mode of transport / Accessibility to the property', this.getF('modeOfTransportAccessibility'), false, 180);
    const tenure = this.getF('landTenure', 'Freehold');
    const tenureDetails = this.getF('landTenureDetails', '');
    const tenureValue =
      tenure.toLowerCase() === 'leasehold' && tenureDetails && tenureDetails !== '-'
        ? `Leasehold, ${tenureDetails}`
        : tenure;
    this.drawSlRow(
      '18',
      'Land Tenure: freehold or leasehold (if Leasehold, term of lease, period expired, balance and lease rent)',
      tenureValue,
      false,
      180
    );
    this.drawSlRow(
      '19',
      'Details of Approved plan and Construction Permission and OC (Order No. with approving Authority and level of approvals and validity period)',
      this.getF('approvedPlanDetails'),
      false,
      180
    );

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
    const bDirW = 64;
    const bValW = (bRightW - bDirW) / 3;

    this.checkPageBreak(140);
    // Nested Header Row
    this.drawKeyValueRow([
      { label: '20', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true, hideBottom: true },
      { label: 'Boundaries Details', value: '', labelWidth: bLblW, valueWidth: 0, labelBold: true, hideBottom: true },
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
        value: matchVal === '-' ? 'Are boundaries Matching (Yes/ No): -' : `Are boundaries Matching (Yes/ No) - ${matchVal}`,
        labelWidth: 0,
        valueWidth: bRightW,
        bold: true,
      },
    ]);

    this.drawSlRow('21', 'Whether property falls in the list published by MCD for unauthorized properties', this.getF('propertyFallsInMcdList'), false, 180);
    this.drawSlRow('22', 'Property is easily identifiable', this.getF('propertyEasilyIdentifiable'), false, 180);
    this.drawSlRow('23', 'Whether property was identified on our own', this.getF('identifiedOnOurOwn'), false, 180);
    this.drawSlRow('24', 'Property is demarcated (Yes/ No)', this.getF('propertyDemarcated', 'No'), false, 180);
    this.drawSlRow('25', 'Does Property have Electric / Water / Drainage Connection', this.getF('hasElectricWaterDrainage', 'Yes'), false, 180);
    this.drawSlRow('26', 'Access Road Width', this.getF('accessRoadWidth'), false, 180);

    // ══════════════════════════════════════════════════════════════
    // SECTION II: DETAILS OF STRUCTURE AND SPECIFICATIONS
    // ══════════════════════════════════════════════════════════════
    this.advanceCursor(10);
    this.checkPageBreak(320);
    this.drawSlSection('II', 'Details of Structure and Specifications :');
    this.drawSlRow('1', 'Type of Construction', this.getF('typeOfConstruction', 'RCC Frame'), false, 180);
    this.drawSlRow('2', 'Year of Construction', formatYearsValue(this.f.yearOfConstruction, '-'), false, 180);
    this.drawSlRow('3', 'Age of the Property', formatYearsValue(this.f.ageOfProperty, '-'), false, 180);
    this.drawSlRow('4', 'Estimated Future Life', formatYearsValue(this.f.estimatedFutureLife, '-'), false, 180);
    this.drawSlRow('5', 'Present Condition of Building', this.getF('presentConditionOfBuilding', 'Good'), false, 180);
    this.drawSlRow('6', 'No. of Floors', this.getF('noOfFloors'), false, 180);
    this.drawSlRow('7', 'Permitted Use as per Plan', this.getF('permittedUseOfProperty'), false, 180);
    this.drawSlRow('8', 'On Site Actual Use', this.getF('onSiteActualUse'), false, 180);
    this.drawSlRow('9', 'Stage of Construction (%)', this.getF('stageOfConstruction', '100%'), false, 180);
    this.drawSlRow('10', 'No. of Units per Floor', this.getF('noOfUnitsPerFloor'), false, 180);
    this.drawSlRow('11', 'Accommodation Details (Floor-wise)', this.getF('accommodationDetails'), false, 180);

    // 12. Setback Details Table
    const sbRightW = CONTENT_W - PDFAyeFinanceRenderer.SL_W;
    const sbHalfW = sbRightW / 2;
    const sbColW = sbRightW / 8;
    this.checkPageBreak(90);
    this.drawKeyValueRow([
      { label: '12', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
      { label: 'Setback details (in Ft.)', value: '', labelWidth: sbRightW, valueWidth: 0, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: '', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
      { label: 'As per Building Bye Laws', value: '', labelWidth: sbHalfW, valueWidth: 0, labelBold: true },
      { label: 'On Site/ Actual', value: '', labelWidth: sbHalfW, valueWidth: 0, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: '', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
      { label: 'Front', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
      { label: 'LHS', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
      { label: 'RHS', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
      { label: 'Rear', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
      { label: 'Front', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
      { label: 'LHS', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
      { label: 'RHS', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
      { label: 'Rear', value: '', labelWidth: sbColW, valueWidth: 0, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: '', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('setbackFrontByeLaws'), labelWidth: 0, valueWidth: sbColW },
      { label: '', value: this.getF('setbackLhsByeLaws'), labelWidth: 0, valueWidth: sbColW },
      { label: '', value: this.getF('setbackRhsByeLaws'), labelWidth: 0, valueWidth: sbColW },
      { label: '', value: this.getF('setbackRearByeLaws'), labelWidth: 0, valueWidth: sbColW },
      { label: '', value: this.getF('setbackFrontActual'), labelWidth: 0, valueWidth: sbColW },
      { label: '', value: this.getF('setbackLhsActual'), labelWidth: 0, valueWidth: sbColW },
      { label: '', value: this.getF('setbackRhsActual'), labelWidth: 0, valueWidth: sbColW },
      { label: '', value: this.getF('setbackRearActual'), labelWidth: 0, valueWidth: sbColW },
    ]);

    // SECTION III: DETAILS OF PROPERTY UNDER REFERENCE
    this.advanceCursor(10);
    this.checkPageBreak(120);
    this.drawSlSection('III', 'Details of the property under reference :');
    this.drawSlRow('1', 'Unit configuration (1RK,1BHK,2BHK,3BHK)', this.getF('unitConfiguration'), false, 180);
    this.drawSlRow('2', 'Type of Roofing (RCC Slab / Manglore / GI Sheet / AC Sheet, etc)', this.getF('typeOfRoofing'), false, 180);
    this.drawSlRow('3', 'Type of Flooring', this.getF('typeOfFlooring'), false, 180);
    this.drawSlRow('4', 'Doors & Windows', this.getF('doorsWindows'), false, 180);
    this.drawSlRow('5', 'Kitchen Platform type and sink', this.getF('kitchenPlatformSink'), false, 180);
    this.drawSlRow('6', 'Plumbing (Open/ Concealed)', this.getF('plumbingType', 'Concealed'), false, 180);
    this.drawSlRow('7', 'Electrical Installation (Open/ Concealed) and Electric meter Number', this.getF('electricalInstallation'), false, 180);
    this.drawSlRow('8', 'Any other Amenities', this.getF('anyOtherAmenities'), false, 180);

    // 9. Area of Property Table (SL No + Label spanning nested 4-col table)
    const defaultAreaRows: AyeAreaRow[] = [
      { floor: 'Ground', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
      { floor: 'First', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
      { floor: 'Second', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
      { floor: 'Total', measuredCarpetArea: '', buaAsPerDocuments: '', carpetAreaAsPerPlan: '' },
    ];
    const aData = this.f.areaRows && this.f.areaRows.length > 0 ? this.f.areaRows : defaultAreaRows;
    const aLblW = 180;
    const aRightW = CONTENT_W - PDFAyeFinanceRenderer.SL_W - aLblW;
    const aFloorW = 46;
    const aCol1W = 74;
    const aCol2W = 74;
    const aCol3W = aRightW - aFloorW - aCol1W - aCol2W;

    this.checkPageBreak(150);
    // Nested Header Row
    this.drawKeyValueRow([
      { label: '9', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true, hideBottom: true },
      { label: 'Area of Property (Permitted as per approved plan / building byelaws)', value: '', labelWidth: aLblW, valueWidth: 0, labelBold: true, hideBottom: true },
      { label: 'Floor', value: '', labelWidth: aFloorW, valueWidth: 0, labelBold: true },
      { label: 'Measured Carpet Area (Sq.ft.)', value: '', labelWidth: aCol1W, valueWidth: 0, labelBold: true },
      { label: 'Built up Area as per Documents (Sq.ft.)', value: '', labelWidth: aCol2W, valueWidth: 0, labelBold: true },
      { label: 'Carpet Area as per Building Plan / Permissible Bye Laws (Sq.ft.)', value: '', labelWidth: aCol3W, valueWidth: 0, labelBold: true },
    ]);
    // Nested Area Rows
    aData.forEach((r, idx) => {
      const isLast = idx === aData.length - 1;
      const isTotal = String(r.floor || '').trim().toLowerCase() === 'total';
      this.drawKeyValueRow([
        { label: '', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, hideTop: true, hideBottom: !isLast },
        { label: '', value: '', labelWidth: aLblW, valueWidth: 0, hideTop: true, hideBottom: !isLast },
        { label: '', value: r.floor || '-', labelWidth: 0, valueWidth: aFloorW, bold: isTotal },
        { label: '', value: r.measuredCarpetArea || '-', labelWidth: 0, valueWidth: aCol1W, bold: isTotal },
        { label: '', value: r.buaAsPerDocuments || '-', labelWidth: 0, valueWidth: aCol2W, bold: isTotal },
        { label: '', value: r.carpetAreaAsPerPlan || '-', labelWidth: 0, valueWidth: aCol3W, bold: isTotal },
      ]);
    });

    this.drawSlRow('10 A', 'Final Carpet Area considered for valuation (Lower of above Point No.9)', formatAreaValue(this.f.finalCarpetAreaConsidered, 'Sq.ft.'), true, 180);
    this.drawSlRow('10 B', 'Considered BUA / SBUA (Sq.ft.)', formatAreaValue(this.f.consideredBuaSbua, 'Sq.ft.'), true, 180);
    this.drawSlRow('11', 'If plans not available then is the structure confirming to the local bye laws', this.getF('structureConfirmingToByeLaws'), false, 180);

    this.drawSlRow('12', 'Deviation from building byelaws ( if any )', this.getF('deviationFromByeLaws'), false, 180);
    this.drawSlRow('13', 'Deviation are Critical / Non-critical', this.getF('deviationCriticalNonCritical'), false, 180);
    this.drawSlRow('14', 'Risk of demolition ( Low, Medium, High )', this.getF('riskOfDemolition', 'Low'), true, 180);
    this.drawSlRow('15', 'In case the property has mixed use, define the area being used for purpose', this.getF('mixedUseDetails'), true, 180);
    this.drawSlRow('16', 'Property currently occupied by (Self/ tenant/ Vacant /Under Construction)', this.getF('propertyCurrentlyOccupiedBy', 'Self'), false, 180);
    this.drawSlRow('17', 'If self-occupied, then since when and if Tenanted, Name of Tenant and since when occupied.', this.getF('occupiedSinceWhen'), false, 180);
    this.drawSlRow('18', 'As per visual inspections & maintenance levels- Does the Structure raise any concern in event of earthquake, cyclones etc.', this.getF('structureConcernsEarthquake'), false, 180);
    this.drawSlRow('19', 'Estimate given by the customer', this.getF('estimateGivenByCustomer'), false, 180);
    this.drawSlRow('20', 'Is the estimate given by the customer valid or not', this.getF('estimateValidOrNot'), false, 180);

    // SECTION IV: VALUATION OF THE PROPERTY
    this.advanceCursor(10);
    this.checkPageBreak(140);
    this.drawSlSection('IV', 'Valuation of the Property : In view of the data available and basis for valuation, the valuation of the property under reference will as under');
    this.drawSlSection('A', 'For Land + Building (Row Houses/ Bungalow/ Villa) :');

    this.drawSlRow('1', 'Land Area / Plot Area (Sq.ft.)', formatAreaValue(this.f.landAreaSqft, 'Sq.ft.'), false, 180);
    this.drawSlRow('2', 'Land Rate adopted for Valuation (Per Sq.ft.)', formatRatePerUnitValue(this.f.landRatePerSqft, 'Sq.ft.'), false, 180);
    this.drawSlRow('3', 'Land Value (1*2)', this.getF('landValueTotal'), true, 180);
    this.drawSlRow('4', 'Considered BUA (Sq.ft.)(GF)', formatAreaValue(this.f.consideredBuaGf, 'Sq.ft.'), false, 180);
    this.drawSlRow('5', 'Rate for Construction of Building (Per Sq.ft.)', formatRatePerUnitValue(this.f.rateConstructionBuilding, 'Sq.ft.'), false, 180);
    const rawDepRate = this.f.depreciationRatePerAnnum;
    const isDepRateNA = /^n\/?a$/i.test(String(rawDepRate ?? '').trim());
    const depRateDisplay =
      rawDepRate !== undefined && String(rawDepRate).trim() !== ''
        ? String(rawDepRate).trim()
        : rawDepRate === ''
          ? '0'
          : '1.0';
    const depRateNum = isDepRateNA ? 0 : parseFloat(depRateDisplay.replace(/[^0-9.]/g, '')) || 0;
    const ageNum = parseFloat(String(this.f.ageOfProperty || '').replace(/[^0-9.]/g, '')) || 0;
    const depPctVal = isDepRateNA ? 0 : Math.min(Number((ageNum * depRateNum).toFixed(2)), 80);
    const depRateCleanVal = this.getF('depreciationRatePastAge').replace(/\s*\(Depreciated[^)]*\)/gi, '').trim() || '-';
    this.drawSlRow(
      '6',
      isDepRateNA
        ? 'Less: depreciation for past age of the building'
        : `Less: depreciation for past age of the building @ ${depRateDisplay}% P.A (${depPctVal}%)`,
      depRateCleanVal,
      false,
      180
    );
    this.drawSlRow('7', 'Less: for immediate repairs / Painting / structural repairs for the flat and building', formatRupeesValue(this.f.lessImmediateRepairs, '-'), false, 180);
    this.drawSlRow('8', 'Construction Value of building', this.getF('constructionValueBuilding'), true, 180);
    this.drawSlRow('9', 'Present Market Value of Building/ House (3+8) as on date stage', this.getF('presentMarketValueCombined'), true, 180);
    this.drawSlRow('10', 'Market Value of Property after 100% Completion', this.getF('marketValue100Percent'), true, 180);

    // B. For Apartment / Flat
    this.checkPageBreak(100);
    this.drawSlSection('B', 'For Apartment/ Flat/ Ready properties :');
    this.drawSlRow('1', 'Considered Area (Carpet /BUA/ Salable Area) (Sq.ft.)', formatAreaValue(this.f.apartmentConsideredArea, 'Sq.ft.', '-'), false, 180);
    this.drawSlRow('2', 'Market Rate including depreciation factor (Per Sq.ft.)', formatRatePerUnitValue(this.f.apartmentMarketRate, 'Sq.ft.', '-'), false, 180);
    this.drawSlRow('3', 'Fair Market Value of property (1*2)', this.getF('apartmentFairMarketValue', '-'), false, 180);
    this.drawSlRow('4', 'Present Value of Property w.r.t. current work stage (In under Construction property)', formatRupeesValue(this.f.apartmentPresentWorkStageValue, '-'), false, 180);

    // C. Related Values
    this.checkPageBreak(110);
    this.drawSlSection('C', 'Related Values :');
    this.drawSlRow('1', 'Government Value / Circle Value', formatRupeesValue(this.f.governmentCircleValue, '-'), true, 180);
    this.drawSlRow('2', 'Insurance Value', formatRupeesValue(this.f.insuranceValue, '-'), false, 180);
    const forcedPctStr = String(this.f.forcedSalePct ?? '').trim() || '80';
    const conservativePctStr = String(this.f.conservativePct ?? '').trim() || '90';
    this.drawSlRow('3', `Forced Sale Value (${forcedPctStr}% of FMV)`, this.getF('forcedSaleValue'), true, 180);
    this.drawSlRow('4', `Conservative Value (${conservativePctStr}% of FMV)`, this.getF('conservativeValue'), true, 180);

    // SECTION V: MARKETABILITY
    this.advanceCursor(10);
    this.checkPageBreak(110);
    this.drawSlSection('V', 'Marketability :');
    const mRightW = CONTENT_W - PDFAyeFinanceRenderer.SL_W;
    const mParamW = mRightW * 0.46;
    const mRateW = mRightW * 0.22;
    const mMinW = mRightW * 0.16;
    const mMaxW = mRightW - mParamW - mRateW - mMinW;
    this.drawKeyValueRow([
      { label: '', value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
      { label: 'Parameter', value: '', labelWidth: mParamW, valueWidth: 0, labelBold: true },
      { label: 'Rating', value: '', labelWidth: mRateW, valueWidth: 0, labelBold: true },
      { label: 'Min', value: '', labelWidth: mMinW, valueWidth: 0, labelBold: true },
      { label: 'Max', value: '', labelWidth: mMaxW, valueWidth: 0, labelBold: true },
    ]);
    const mItems: [string, string, string][] = [
      ['1', 'For Sale', this.getF('marketabilitySale', 'Average')],
      ['2', 'For Lease - Estimated Rental Income', this.getF('marketabilityLease', 'Average')],
      ['3', 'Volatility of Property Prices', this.getF('marketabilityVolatility', 'Medium')],
    ];
    for (const [sl, param, rating] of mItems) {
      this.drawKeyValueRow([
        { label: sl, value: '', labelWidth: PDFAyeFinanceRenderer.SL_W, valueWidth: 0, labelBold: true },
        { label: param, value: rating, labelWidth: mParamW, valueWidth: mRateW, labelBold: true },
        { label: '', value: '-', labelWidth: 0, valueWidth: mMinW },
        { label: '', value: '-', labelWidth: 0, valueWidth: mMaxW },
      ]);
    }

    // SECTION VI: DOCUMENTS SUBMITTED
    const rawDocsList = Array.isArray(this.f.documentsSubmitted)
      ? this.f.documentsSubmitted.filter(Boolean)
      : typeof this.f.documentsSubmitted === 'string' && String(this.f.documentsSubmitted).trim()
        ? String(this.f.documentsSubmitted).split(',').map((s: string) => s.trim()).filter(Boolean)
        : [];
    const docsList = rawDocsList.length > 0
      ? rawDocsList.map((d: string, idx: number) => (/^\d+\./.test(d.trim()) ? d.trim() : `${idx + 1}. ${d.trim()}`))
      : ['-'];
    this.advanceCursor(10);
    this.drawSectionWithBox(
      'VI',
      'Property Documents Submitted in Details :',
      docsList.map((d: string) => ({ text: d, align: 'left' as const }))
    );

    // SECTION VII: REMARKS
    this.advanceCursor(10);
    const remText = this.getF('remarks', '-');
    const noteText = this.getF('valuationNote', '');
    const remarkEntries: { text: string; bold?: boolean; align?: 'left' | 'justify' }[] = [
      { text: remText, align: 'justify' },
    ];
    if (noteText && noteText !== '-') {
      remarkEntries.push({ text: noteText, bold: true, align: 'justify' });
    }
    this.drawSectionWithBox('VII', 'Remarks & Observations :', remarkEntries, 5);

    // SECTION VIII: DECLARATION
    this.advanceCursor(10);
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
    this.drawSectionWithBox(
      'VIII',
      'Declaration :',
      declarationPoints.map((pt) => ({ text: pt, align: 'justify' as const }))
    );

    this.advanceCursor(8);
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
    // ATTACHMENTS: DOCUMENTS, MAPS, PHOTOGRAPHS
    // ══════════════════════════════════════════════════════════════
    const fAny = this.f as any;
    const docs = this.f.propertyDocuments?.length ? this.f.propertyDocuments : (fAny.documentImages || []);
    const photos = this.f.propertyPhotos?.length ? this.f.propertyPhotos : (fAny.propertyImages || []);
    const hasMaps = [
      ...(this.f.locationMaps || []),
      ...(fAny.locationMapImages || []),
      ...(fAny.mouzaMapImages || []),
      ...(fAny.sketchMapImages || []),
      ...(fAny.cadastralMapImages || []),
      ...(fAny.bdaMapImages || []),
    ].length > 0;

    if (docs.length > 0 || hasMaps || photos.length > 0) {
      this.addNewPage();
    }

    if (docs && docs.length > 0) {
      await this.drawDocumentsGallery(docs);
    }

    await this.drawCategorizedMaps(fAny);

    if (photos && photos.length > 0) {
      await this.drawPhotoGrid(photos, 'PROPERTY SITE PHOTOGRAPHS');
    }

    return await this.save();
  }
}
