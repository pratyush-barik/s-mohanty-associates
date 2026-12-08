import {
  PDFBankRenderer,
  CONTENT_W,
  MARGIN_L,
  FONT_SIZE,
  formatReportDate,
} from '../pdf-bank-renderer';
import { formatIndianCurrency, rupeesInWords } from '../numberToWords';
import {
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
  parseSafeFloat,
} from '../bank-input-constraints';

const DEFAULT_PREPARED_BY = `S MOHANTY ASSOCIATES
Er. Satyajit Mohanty (Approved Valuer & Chartered Engineer)
Plot No: 858 (P) & 859 (P), Near Astha Binodini Apartment, Siba Nagar, Rajarani, Tankapani Road, Bhubaneswar-751018`;

const DEFAULT_TO = `TO,
THE BRANCH MANAGER,
GIC HOUSING FINANCE LTD,
BHUBANESWAR BRANCH`;

const DEFAULT_PANEL_VALUER = 'Er. Satyajit Mohanty';
const DEFAULT_VALUER_CODE = 'SMA/GIC/01';

const DEFAULT_GIC_REMARKS =
  'The property is easily accessible and located in a well-developed / developing residential locality. All basic civic amenities like water supply, electricity, and approach roads are available. The property has clear and marketable title.';

const DEFAULT_GIC_NOTE =
  '1. The valuation is carried out based on the documents produced by the applicant / client.\n2. Measurements and boundaries have been verified at site as per available records.\n3. The estimated value reflects prevailing local market conditions.';

interface GICHouseValuationRow {
  id?: string;
  description?: string;
  areaSqft?: string;
  unitRate?: string;
  estimatedMarketValue?: string;
  estimatedMarketValueEditOn?: boolean;
  guidelineUnitRate?: string;
  guidelineValue?: string;
  guidelineValueEditOn?: boolean;
}

interface GICWorkProgressRow {
  id?: string;
  slNo?: string;
  slNoEditOn?: boolean;
  description?: string;
  descriptionNA?: boolean;
  amountIncurred?: string;
  valuersOpinion?: string;
}

const DEFAULT_HOUSE_ROWS: GICHouseValuationRow[] = [
  { id: 'row-land', description: 'Land' },
  { id: 'row-building', description: 'Building' },
  { id: 'row-amenities', description: 'Amenities' },
];

const DEFAULT_WORK_PROGRESS_ROWS: GICWorkProgressRow[] = [
  { id: 'row-prog-1', slNo: '1' },
];

export class PDFGICHousingRenderer extends PDFBankRenderer {
  private fields: any;
  private projectCode?: string;

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
    this.projectCode = opts.projectCode;
  }

  private getF(key: string, defaultVal: any = ''): any {
    const val = this.fields[key];
    if (val === undefined || val === null || val === '') return defaultVal;
    return val;
  }

  private getStr(key: string, defaultVal = '-'): string {
    const val = this.fields[key];
    if (val === undefined || val === null) return defaultVal;
    const str = String(val).trim();
    return str.length > 0 ? str : defaultVal;
  }

  private getNAField(key: string, naKey: string, defaultVal = 'NA'): string {
    if (this.fields[naKey]) return 'NA';
    return this.getStr(key, defaultVal);
  }

  private getCustomField(baseKey: string, customKey: string, defaultVal = '-'): string {
    const val = this.getStr(baseKey, '');
    if (!val) return defaultVal;
    if (val.toLowerCase() === 'custom') {
      return this.getStr(customKey, defaultVal);
    }
    return val;
  }

  private parseNum(val: any): number {
    if (val === undefined || val === null || val === '') return 0;
    const cleaned = String(val).replace(/[^0-9.]/g, '');
    const n = parseSafeFloat(cleaned, NaN);
    return isNaN(n) || !isFinite(n) ? 0 : n;
  }

  override async embedSignatureStampImages(
    fields: any,
    opts?: {
      valuerSigKey?: string;
      valuerStampKey?: string;
      valuerIncludeKey?: string;
      managerSigKey?: string;
      managerStampKey?: string;
      managerIncludeKey?: string;
    }
  ): Promise<void> {
    await super.embedSignatureStampImages(fields, {
      ...opts,
      valuerSigKey: opts?.valuerSigKey || 'gicValuerSignature',
    });
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    await this.drawStandardAttachments(this.fields);
    return await this.save();
  }

  async drawContent(): Promise<void> {
    const f = this.fields;
    const todayStr = new Date().toISOString().split('T')[0];
    const halfW = CONTENT_W / 2;

    // ─── Precompute Section 6 Values (needed for Cover Page, Section 6, 8, 9) ───
    const houseRows: GICHouseValuationRow[] =
      Array.isArray(f.gicHouseValuationRows) && f.gicHouseValuationRows.length > 0
        ? f.gicHouseValuationRows
        : DEFAULT_HOUSE_ROWS;

    const computedHouseRows = houseRows.map((r) => {
      const area = this.parseNum(r.areaSqft);
      const rate = this.parseNum(r.unitRate);
      const glRate = this.parseNum(r.guidelineUnitRate);
      const calcMkt = area > 0 && rate > 0 ? Math.round(area * rate) : 0;
      const calcGl = area > 0 && glRate > 0 ? Math.round(area * glRate) : 0;

      const effMkt = r.estimatedMarketValueEditOn
        ? String(r.estimatedMarketValue ?? '')
        : (calcMkt > 0 ? String(calcMkt) : String(r.estimatedMarketValue ?? ''));
      const effGl = r.guidelineValueEditOn
        ? String(r.guidelineValue ?? '')
        : (calcGl > 0 ? String(calcGl) : String(r.guidelineValue ?? ''));

      return {
        ...r,
        effMkt,
        effGl,
        numMkt: r.estimatedMarketValueEditOn
          ? this.parseNum(r.estimatedMarketValue)
          : (area * rate || this.parseNum(r.estimatedMarketValue)),
      };
    });

    const totalSumHouseMarketValue = computedHouseRows.reduce((s, r) => s + r.numMkt, 0);
    const effectiveTotalBeforeRenovation = f.gicTotalValueBeforeRenovationEditOn
      ? String(f.gicTotalValueBeforeRenovation ?? '')
      : (totalSumHouseMarketValue > 0
          ? String(Math.round(totalSumHouseMarketValue))
          : String(f.gicTotalValueBeforeRenovation || ''));

    // Flat calculations
    const flatArea = this.parseNum(f.gicFlatBua) || this.parseNum(f.gicFlatCarpetArea);
    const flatAdoptedRate = this.parseNum(f.gicFlatAdoptedRate);
    const flatGuidelineRate = this.parseNum(f.gicFlatGuidelineRate);

    const autoFlatMarketVal = flatArea > 0 && flatAdoptedRate > 0 ? Math.round(flatArea * flatAdoptedRate) : 0;
    const effectiveFlatMarketVal = f.gicFlatMarketValueEditOn
      ? String(f.gicFlatMarketValue ?? '')
      : (autoFlatMarketVal > 0 ? String(autoFlatMarketVal) : String(f.gicFlatMarketValue || ''));

    const autoFlatGuidelineVal = flatArea > 0 && flatGuidelineRate > 0 ? Math.round(flatArea * flatGuidelineRate) : 0;
    const effectiveFlatGuidelineVal = f.gicFlatGuidelineValueEditOn
      ? String(f.gicFlatGuidelineValue ?? '')
      : (autoFlatGuidelineVal > 0 ? String(autoFlatGuidelineVal) : String(f.gicFlatGuidelineValue || ''));

    // ─── SECTION 1: REPORT OF VALUATION OF IMMOVABLE PROPERTY (Cover / Header) ───
    this.drawMainHeader('REPORT OF VALUATION OF IMMOVABLE PROPERTY');

    const ownerValue = this.getStr('gicOwnerOfTheProperty', this.getStr('ownerName', '-'));
    const autoCalculatedValue =
      f.gicTotalValueBeforeRenovation ||
      (!f.gicValuationHouseNA ? effectiveTotalBeforeRenovation : '') ||
      f.gicFlatMarketValue ||
      (!f.gicValuationFlatNA ? effectiveFlatMarketVal : '') ||
      f.gicTotalValuation ||
      f.presentMarketValue ||
      f.netValue ||
      f.totalValuation ||
      f.gicValueOfProperty ||
      '';

    const effectivePropertyValue = f.gicValueOfPropertyEditOn
      ? String(f.gicValueOfProperty ?? '')
      : String(autoCalculatedValue);

    const numericPropValue = this.parseNum(effectivePropertyValue);
    const effectivePropertyValueWords =
      numericPropValue > 0
        ? rupeesInWords(numericPropValue)
        : this.getStr('gicValueOfPropertyWords', 'Zero Rupees Only');

    const effectivePreparedBy = f.gicPreparedByEditOn
      ? this.getStr('gicPreparedBy', '-')
      : (f.gicPreparedBy ? String(f.gicPreparedBy) : DEFAULT_PREPARED_BY);

    const effectiveRefNo = f.gicRefNoNA
      ? 'NA'
      : (f.gicRefNo ? String(f.gicRefNo).trim() : (this.projectCode || 'NA'));

    const rawReportDate = f.gicDateEditOn
      ? (f.gicDate ?? '')
      : (f.gicDate || todayStr);
    const effectiveDate = rawReportDate ? formatReportDate(rawReportDate, '-') : 'NA';

    const effectiveTo = f.gicTo !== undefined && f.gicTo !== null && String(f.gicTo).trim() !== ''
      ? String(f.gicTo)
      : DEFAULT_TO;

    const subjectApplicant = (f.gicOwnerOfTheProperty || f.ownerName || f.applicantName || '').trim();
    const subjectProperty = (f.gicPropertyAddress || f.propertyAddress || '').trim();
    let autoSubject = 'Valuation report of immovable property.';
    if (subjectApplicant && subjectProperty) {
      autoSubject = `Valuation report of immovable property belonging to ${subjectApplicant} situated at ${subjectProperty}.`;
    } else if (subjectApplicant) {
      autoSubject = `Valuation report of immovable property belonging to ${subjectApplicant}.`;
    } else if (subjectProperty) {
      autoSubject = `Valuation report of immovable property situated at ${subjectProperty}.`;
    }

    const effectiveSubject = f.gicSubjectEditOn
      ? this.getStr('gicSubject', '-')
      : (f.gicSubject ? String(f.gicSubject) : autoSubject);

    this.drawKeyValueRow([
      { label: 'REF NO', value: effectiveRefNo, labelWidth: 90, valueWidth: halfW - 90, labelBold: true },
      { label: 'DATE', value: effectiveDate, labelWidth: 90, valueWidth: halfW - 90, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'TO,', value: effectiveTo, labelWidth: 90, valueWidth: CONTENT_W - 90, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'OWNER OF THE PROPERTY', value: ownerValue, labelWidth: 160, valueWidth: CONTENT_W - 160, labelBold: true, valueBold: true },
    ]);
    this.drawKeyValueRow([
      {
        label: 'VALUE OF THE PROPERTY',
        value: effectivePropertyValue
          ? `${formatRupeesValue(effectivePropertyValue, '-')} (${effectivePropertyValueWords})`
          : 'NA',
        labelWidth: 160,
        valueWidth: CONTENT_W - 160,
        labelBold: true,
        highlight: true,
        valueBold: true,
      },
    ]);
    this.drawKeyValueRow([
      { label: 'PREPARED BY', value: effectivePreparedBy, labelWidth: 160, valueWidth: CONTENT_W - 160, labelBold: true },
    ]);
    this.drawRemarksBox('SUBJECT', effectiveSubject, false);

    // ─── SECTION 2: VALUATION REPORT (Basic Valuation Details) ──────────────────
    this.drawSectionHeader('2. VALUATION REPORT');

    const effectiveFileNo = f.gicFileNoNA
      ? 'NA'
      : (f.gicFileNo ? String(f.gicFileNo).trim() : (this.projectCode || 'NA'));

    const effectivePanelValuer = f.gicNameOfPanelValuerEditOn
      ? this.getStr('gicNameOfPanelValuer', '-')
      : (f.gicNameOfPanelValuer ? String(f.gicNameOfPanelValuer) : DEFAULT_PANEL_VALUER);

    const effectiveCodeNo = f.gicCodeNoEditOn
      ? this.getStr('gicCodeNo', '-')
      : (f.gicCodeNo ? String(f.gicCodeNo) : DEFAULT_VALUER_CODE);

    const effectiveDateOfInspection = f.gicDateOfInspection
      ? formatReportDate(f.gicDateOfInspection, '-')
      : 'NA';

    this.drawKeyValueRow([
      { label: 'FILE NO', value: effectiveFileNo, labelWidth: 120, valueWidth: halfW - 120 },
      { label: 'DATE OF INSPECTION', value: effectiveDateOfInspection, labelWidth: 120, valueWidth: halfW - 120 },
    ]);
    this.drawKeyValueRow([
      { label: 'NAME OF PANEL VALUER', value: effectivePanelValuer, labelWidth: 120, valueWidth: halfW - 120 },
      { label: 'CODE NO', value: effectiveCodeNo, labelWidth: 120, valueWidth: halfW - 120 },
    ]);

    // ─── SECTION 3: PROPERTY DETAILS ────────────────────────────────────────────
    this.drawSectionHeader('3. PROPERTY DETAILS');

    const applicantName = this.getStr('gicApplicantName', this.getStr('ownerName', '-'));
    const docsVerified = Array.isArray(f.gicDocsVerified) && f.gicDocsVerified.length > 0
      ? f.gicDocsVerified.join(', ')
      : 'NA';

    this.drawKeyValueRow([
      { label: 'NAME OF APPLICANT / CO-APPLICANT', value: applicantName, labelWidth: 170, valueWidth: CONTENT_W - 170, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'DOCUMENT PERUSED & VERIFIED', value: docsVerified, labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);

    this.drawKeyValueRow([
      { label: 'ADDRESS OF PROPERTY', value: '', labelWidth: CONTENT_W, valueWidth: 0, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'SURVEY NO', value: this.getStr('gicSurveyNo'), labelWidth: 100, valueWidth: halfW - 100 },
      { label: 'MOUZA', value: this.getStr('gicMouza'), labelWidth: 100, valueWidth: halfW - 100 },
    ]);
    this.drawKeyValueRow([
      { label: 'WARD NO / TALUK', value: this.getStr('gicWardNoTaluk'), labelWidth: 100, valueWidth: halfW - 100 },
      { label: 'DISTRICT', value: this.getStr('gicDistrict'), labelWidth: 100, valueWidth: halfW - 100 },
    ]);

    // Boundaries
    this.drawKeyValueRow([
      {
        label: 'LOCATION SALE DEED VERIFIED',
        value: this.getCustomField('gicLocationSaleDeedVerified', 'gicLocationSaleDeedVerifiedCustom'),
        labelWidth: 170,
        valueWidth: CONTENT_W - 170,
      },
    ]);

    const bColW = (CONTENT_W - 130) / 4;
    this.drawTable(
      ['BOUNDARIES', 'NORTH', 'SOUTH', 'EAST', 'WEST'],
      [
        [
          'As per Sale Deed',
          this.getNAField('gicBoundarySaleDeedNorth', 'gicBoundarySaleDeedNorthNA'),
          this.getNAField('gicBoundarySaleDeedSouth', 'gicBoundarySaleDeedSouthNA'),
          this.getNAField('gicBoundarySaleDeedEast', 'gicBoundarySaleDeedEastNA'),
          this.getNAField('gicBoundarySaleDeedWest', 'gicBoundarySaleDeedWestNA'),
        ],
        [
          'Actual at Site',
          this.getStr('gicBoundaryActualNorth'),
          this.getStr('gicBoundaryActualSouth'),
          this.getStr('gicBoundaryActualEast'),
          this.getStr('gicBoundaryActualWest'),
        ],
      ],
      [130, bColW, bColW, bColW, CONTENT_W - 130 - 3 * bColW],
      [],
      [0]
    );

    this.drawKeyValueRow([
      { label: 'BOUNDARIES & DIMENSIONS', value: this.getStr('gicBoundariesAndDimensions'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);

    // Surroundings & Usage
    this.drawKeyValueRow([
      { label: 'F. TYPE OF PROPERTY', value: this.getCustomField('gicTypeOfProperty', 'gicTypeOfPropertyCustom'), labelWidth: 140, valueWidth: halfW - 140 },
      { label: 'G. OCCUPANT', value: this.getStr('gicOccupant'), labelWidth: 100, valueWidth: halfW - 100 },
    ]);
    this.drawKeyValueRow([
      { label: 'IF OCCUPIED NAME OF THE OCCUPANT', value: this.getNAField('gicOccupantName', 'gicOccupantNameNA'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);
    this.drawKeyValueRow([
      { label: 'IF RENTED LIST OF OCCUPANT', value: this.getNAField('gicRentedListOfOccupants', 'gicRentedListOfOccupantsNA'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);
    this.drawKeyValueRow([
      { label: 'H. USAGE OF THE BUILDING', value: this.getCustomField('gicUsageOfBuilding', 'gicUsageOfBuildingCustom'), labelWidth: 140, valueWidth: halfW - 140 },
      { label: 'I. NEARBY PROMINENT LANDMARK', value: this.getNAField('gicNearbyLandmark', 'gicNearbyLandmarkNA'), labelWidth: 130, valueWidth: halfW - 130 },
    ]);
    this.drawKeyValueRow([
      { label: 'J. DEVELOPMENT OF SURROUNDING AREA', value: this.getCustomField('gicSurroundingDevelopment', 'gicSurroundingDevelopmentCustom'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);
    this.drawKeyValueRow([
      {
        label: 'K. WHETHER BASIC AMENITIES (WATER, ELECTRICITY, ROADS, SEWERAGE) AVAILABLE?',
        value: this.getStr('gicBasicAmenitiesAvailable'),
        labelWidth: 320,
        valueWidth: CONTENT_W - 320,
      },
    ]);
    this.drawKeyValueRow([
      { label: 'DISTANCE OF NEARBY RAILWAY STATION', value: this.getNAField('gicDistanceRailwayStation', 'gicDistanceRailwayStationNA'), labelWidth: 160, valueWidth: halfW - 160 },
      { label: 'BUS STAND', value: this.getNAField('gicDistanceBusStand', 'gicDistanceBusStandNA'), labelWidth: 100, valueWidth: halfW - 100 },
    ]);
    this.drawKeyValueRow([
      { label: 'L. ANY FAVORABLE CONSIDERATION', value: this.getNAField('gicFavorableConsideration', 'gicFavorableConsiderationNA'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);
    this.drawKeyValueRow([
      { label: 'M. ANY NEGATIVE TO THE LOCALITY', value: this.getNAField('gicNegativeToLocality', 'gicNegativeToLocalityNA'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);
    this.drawKeyValueRow([
      { label: 'N. ANY OTHER FEATURE', value: this.getNAField('gicAnyOtherFeature', 'gicAnyOtherFeatureNA'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);

    // ─── SECTION 4: PLANNING APPROVALS ──────────────────────────────────────────
    this.drawSectionHeader('4. PLANNING APPROVALS');

    this.drawKeyValueRow([
      { label: 'APPROVAL DETAILS (Authority)', value: this.getNAField('gicApprovalAuthorityDetails', 'gicApprovalAuthorityDetailsNA'), labelWidth: 180, valueWidth: CONTENT_W - 180 },
    ]);
    this.drawKeyValueRow([
      { label: 'APPROVAL NO. & DATE', value: this.getNAField('gicApprovalNoAndDate', 'gicApprovalNoAndDateNA'), labelWidth: 180, valueWidth: CONTENT_W - 180 },
    ]);
    this.drawKeyValueRow([
      {
        label: 'C. DEVIATION BETWEEN APPROVAL DRAWING & ACTUAL',
        value: this.getNAField('gicDeviationDrawingActual', 'gicDeviationDrawingActualNA'),
        labelWidth: 180,
        valueWidth: CONTENT_W - 180,
      },
    ]);
    this.drawKeyValueRow([
      {
        label: 'WHETHER DEVIATIONS ARE MINOR / MAJOR IN NATURE',
        value: this.getNAField('gicDeviationsNature', 'gicDeviationsNatureNA'),
        labelWidth: 220,
        valueWidth: CONTENT_W - 220,
      },
    ]);

    // ─── SECTION 5: BUILDING DETAILS ────────────────────────────────────────────
    this.drawSectionHeader('5. BUILDING DETAILS');

    const rawAge = f.gicAgeOfBuilding ?? f.ageOfProperty;
    const rawResidual = f.gicFutureResidualLife ?? f.estimatedFutureLife;

    this.drawKeyValueRow([
      { label: 'MARKETABILITY OF THE PROPERTY', value: this.getCustomField('gicMarketability', 'gicMarketabilityCustom'), labelWidth: 140, valueWidth: halfW - 140 },
      { label: 'QUALITY OF CONSTRUCTION', value: this.getCustomField('gicQualityOfConstruction', 'gicQualityOfConstructionCustom'), labelWidth: 130, valueWidth: halfW - 130 },
    ]);
    this.drawKeyValueRow([
      { label: 'AGE OF THE BUILDING', value: formatYearsValue(rawAge, '-'), labelWidth: 140, valueWidth: halfW - 140 },
      { label: 'FUTURE RESIDUAL LIFE EXPECTED', value: formatYearsValue(rawResidual, '-'), labelWidth: 140, valueWidth: halfW - 140 },
    ]);
    this.drawKeyValueRow([
      { label: 'FLOOR SPACE INDEX', value: this.getNAField('gicFloorSpaceIndex', 'gicFloorSpaceIndexNA'), labelWidth: 140, valueWidth: halfW - 140 },
      { label: 'OCCUPATION CERTIFICATE OBTAINED', value: this.getNAField('gicOccupationCertificate', 'gicOccupationCertificateNA'), labelWidth: 140, valueWidth: halfW - 140 },
    ]);
    this.drawKeyValueRow([
      { label: 'IF FLAT, LIFT FACILITY AVAILABLE?', value: this.getNAField('gicLiftFacilityAvailable', 'gicLiftFacilityAvailableNA', 'N.A.'), labelWidth: 160, valueWidth: halfW - 160 },
      { label: 'SPECIFICATION CLASS', value: this.getCustomField('gicSpecificationClass', 'gicSpecificationClassCustom'), labelWidth: 130, valueWidth: halfW - 130 },
    ]);
    this.drawKeyValueRow([
      { label: '5. SPECIFICATION DETAILS', value: this.getNAField('gicSpecificationDetails', 'gicSpecificationDetailsNA'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);
    this.drawKeyValueRow([
      { label: 'DETAILS OF DIMENSIONS OF EACH ROOM', value: this.getNAField('gicRoomDimensionsDetails', 'gicRoomDimensionsDetailsNA'), labelWidth: 170, valueWidth: CONTENT_W - 170 },
    ]);

    // ─── SECTION 6: VALUATION DETAILS ───────────────────────────────────────────
    this.drawSectionHeader('6. VALUATION DETAILS');

    // Table A: House Valuation
    this.drawKeyValueRow([
      { label: 'A. VALUATION OF PROPERTY (IF IT IS A HOUSE)', value: f.gicValuationHouseNA ? 'Not Applicable (NA)' : '', labelWidth: f.gicValuationHouseNA ? 260 : CONTENT_W, valueWidth: f.gicValuationHouseNA ? CONTENT_W - 260 : 0, labelBold: true },
    ]);

    if (!f.gicValuationHouseNA) {
      const houseTableRows = computedHouseRows.map((r, idx) => [
        String(idx + 1),
        r.description || '-',
        formatAreaValue(r.areaSqft, 'Sq.ft.', '-'),
        formatRatePerUnitValue(r.unitRate, 'Sq.ft.', '-'),
        formatRupeesValue(r.effMkt, '-'),
        formatRatePerUnitValue(r.guidelineUnitRate, 'Sq.ft.', '-'),
        formatRupeesValue(r.effGl, '-'),
      ]);

      this.drawTable(
        [
          '#',
          'DESCRIPTION',
          'AREA',
          'UNIT RATE',
          'ESTIMATED MARKET VALUE',
          'GUIDELINE UNIT RATE',
          'GUIDELINE VALUE',
        ],
        houseTableRows,
        [24, 78, 56, 75, 89, 76, CONTENT_W - 398],
        [4],
        [0, 1],
        [],
        [],
        [],
        ['center', 'left', 'right', 'right', 'right', 'right', 'right'],
        ['center', 'left', 'right', 'right', 'right', 'right', 'right']
      );

      this.drawKeyValueRow([
        {
          label: 'TOTAL VALUE BEFORE RENOVATION',
          value: formatRupeesValue(effectiveTotalBeforeRenovation, '-'),
          labelWidth: 220,
          valueWidth: CONTENT_W - 220,
          labelBold: true,
          highlight: true,
          valueBold: true,
        },
      ]);
      this.drawKeyValueRow([
        {
          label: 'STATE THE SOURCE FOR ARRIVING AT THE MARKET VALUE',
          value: this.getCustomField('gicSourceMarketValueHouse', 'gicSourceMarketValueHouseCustom', 'Market Survey'),
          labelWidth: 260,
          valueWidth: CONTENT_W - 260,
        },
      ]);
    }

    // Table B: Flat Valuation
    this.drawKeyValueRow([
      { label: 'B. VALUATION OF PROPERTY (IF IT IS A FLAT)', value: f.gicValuationFlatNA ? 'Not Applicable (NA)' : '', labelWidth: f.gicValuationFlatNA ? 260 : CONTENT_W, valueWidth: f.gicValuationFlatNA ? CONTENT_W - 260 : 0, labelBold: true },
    ]);

    if (!f.gicValuationFlatNA) {
      this.drawKeyValueRow([
        { label: 'FLAT NO', value: this.getNAField('gicFlatNo', 'gicFlatNoNA'), labelWidth: 140, valueWidth: halfW - 140 },
        { label: 'CARPET AREA', value: formatAreaValue(f.gicFlatCarpetArea, 'Sq.ft.', '-'), labelWidth: 120, valueWidth: halfW - 120 },
      ]);
      this.drawKeyValueRow([
        { label: '1. UNDIVIDED SHARE OF LAND (UDS)', value: formatAreaValue(f.gicFlatUdsArea, 'Sq.ft.', '-'), labelWidth: 160, valueWidth: halfW - 160 },
        { label: '2. BUILT UP AREA OF THE FLAT', value: formatAreaValue(f.gicFlatBua, 'Sq.ft.', '-'), labelWidth: 150, valueWidth: halfW - 150 },
      ]);
      this.drawKeyValueRow([
        { label: '3. ADOPTED UNIT COMPOSITE RATE', value: formatRatePerUnitValue(f.gicFlatAdoptedRate, 'Sq.ft.', '-'), labelWidth: 180, valueWidth: halfW - 180 },
        { label: '4. ESTIMATED / MARKET VALUE', value: formatRupeesValue(effectiveFlatMarketVal, '-'), labelWidth: 150, valueWidth: halfW - 150, highlight: true, valueBold: true },
      ]);
      this.drawKeyValueRow([
        { label: 'GUIDELINE UNIT RATE', value: formatRatePerUnitValue(f.gicFlatGuidelineRate, 'Sq.ft.', '-'), labelWidth: 180, valueWidth: halfW - 180 },
        { label: 'GUIDELINE VALUE', value: formatRupeesValue(effectiveFlatGuidelineVal, '-'), labelWidth: 150, valueWidth: halfW - 150, valueBold: true },
      ]);
      this.drawKeyValueRow([
        {
          label: '5. STATE THE SOURCE FOR ARRIVING AT THE MARKET VALUE',
          value: this.getCustomField('gicSourceMarketValueFlat', 'gicSourceMarketValueFlatCustom', 'Market Survey'),
          labelWidth: 260,
          valueWidth: CONTENT_W - 260,
        },
      ]);
    }

    // 6. Add for Extra Amenities
    this.drawKeyValueRow([
      {
        label: '6. ADD FOR EXTRA AMENITIES IF ANY',
        value: this.getNAField('gicDetailsExtraAmenities', 'gicDetailsExtraAmenitiesNA'),
        labelWidth: 200,
        valueWidth: CONTENT_W - 200,
        labelBold: true,
      },
    ]);

    // ─── SECTION 7: ESTIMATE FOR REPAIR & RENOVATION ────────────────────────────
    this.drawSectionHeader('7. ESTIMATE FOR REPAIR & RENOVATION');

    this.drawKeyValueRow([
      {
        label: "1. DESCRIPTION OF REPAIR WORKS AS PER APPLICANT'S ESTIMATE",
        value: this.getNAField('gicRepairWorksDescription', 'gicRepairWorksDescriptionNA'),
        labelWidth: 220,
        valueWidth: CONTENT_W - 220,
      },
    ]);
    this.drawKeyValueRow([
      {
        label: '2. AMOUNT ESTIMATED BY THE APPLICANT',
        value: f.gicRepairEstimateApplicantNA ? 'NA' : formatRupeesValue(f.gicRepairEstimateApplicant, '-'),
        labelWidth: 220,
        valueWidth: CONTENT_W - 220,
      },
    ]);
    this.drawKeyValueRow([
      {
        label: '3. WHETHER THE ESTIMATE SUBMITTED BY THE APPLICANT IS REASONABLE',
        value: this.getNAField('gicIsEstimateReasonable', 'gicIsEstimateReasonableNA'),
        labelWidth: 320,
        valueWidth: CONTENT_W - 320,
      },
    ]);
    this.drawKeyValueRow([
      {
        label: 'IF NOT, WHAT WOULD BE THE REASONABLE ESTIMATE',
        value: f.gicReasonableEstimateAmountNA ? 'NA' : formatRupeesValue(f.gicReasonableEstimateAmount, '-'),
        labelWidth: 260,
        valueWidth: CONTENT_W - 260,
      },
    ]);

    // ─── SECTION 8: PROGRESS OF WORK ────────────────────────────────────────────
    this.drawSectionHeader('8. PROGRESS OF WORK');

    this.drawKeyValueRow([
      {
        label: '1. VALUE OF REPAIR WORK COMPLETED',
        value: f.gicValueOfRepairWorkCompletedNA ? 'NA' : formatRupeesValue(f.gicValueOfRepairWorkCompleted, '-'),
        labelWidth: 220,
        valueWidth: CONTENT_W - 220,
      },
    ]);

    const workProgressRows: GICWorkProgressRow[] =
      Array.isArray(f.gicWorkProgressRows) && f.gicWorkProgressRows.length > 0
        ? f.gicWorkProgressRows
        : DEFAULT_WORK_PROGRESS_ROWS;

    const sumAmountIncurred = workProgressRows.reduce(
      (acc, r) => acc + this.parseNum(r.amountIncurred),
      0
    );

    const wpTableRows = workProgressRows.map((r, idx) => [
      r.slNoEditOn ? (r.slNo || String(idx + 1)) : String(idx + 1),
      r.descriptionNA ? 'NA' : (r.description || 'NA'),
      formatRupeesValue(r.amountIncurred, '-'),
      r.valuersOpinion || '-',
    ]);

    this.drawTable(
      ['SL NO', 'DESCRIPTION OF WORK', "AMOUNT INCURRED AS PER APPLICANT'S ESTIMATE", "VALUER'S OPINION"],
      wpTableRows,
      [42, 180, 125, CONTENT_W - 347],
      [],
      [0],
      [],
      [],
      [],
      ['center', 'left', 'right', 'left'],
      ['center', 'left', 'right', 'left']
    );

    if (sumAmountIncurred > 0) {
      this.drawKeyValueRow([
        {
          label: 'TOTAL INCURRED AMOUNT',
          value: formatRupeesValue(sumAmountIncurred, '-'),
          labelWidth: 220,
          valueWidth: CONTENT_W - 220,
          labelBold: true,
          valueBold: true,
        },
      ]);
    }

    const basePropertyValue =
      this.parseNum(effectiveTotalBeforeRenovation) ||
      this.parseNum(effectiveFlatMarketVal) ||
      this.parseNum(effectivePropertyValue);

    const completedRepairValue =
      (f.gicValueOfRepairWorkCompletedNA ? 0 : this.parseNum(f.gicValueOfRepairWorkCompleted)) ||
      sumAmountIncurred;

    const autoPropertyValueAsOnDate = basePropertyValue + completedRepairValue;
    const effectivePropertyValueAsOnDate = f.gicPropertyValueAsOnDateEditOn
      ? String(f.gicPropertyValueAsOnDate ?? '')
      : (autoPropertyValueAsOnDate > 0
          ? String(Math.round(autoPropertyValueAsOnDate))
          : String(f.gicPropertyValueAsOnDate || ''));

    this.drawKeyValueRow([
      {
        label: 'PROPERTY VALUE AS ON DATE',
        value: formatRupeesValue(effectivePropertyValueAsOnDate, '-'),
        labelWidth: 220,
        valueWidth: CONTENT_W - 220,
        labelBold: true,
        highlight: true,
        valueBold: true,
      },
    ]);

    // ─── SECTION 9: ESTIMATED VALUE OF THE PROPERTY AFTER ABOVE RENOVATION ──────
    this.drawSectionHeader('9. ESTIMATED VALUE OF THE PROPERTY AFTER ABOVE RENOVATION');

    const findHouseRow = (idPart: string, fallbackIdx: number) =>
      computedHouseRows.find(
        (r) => r.id === `row-${idPart}` || (r.description || '').toLowerCase().includes(idPart)
      ) || computedHouseRows[fallbackIdx];

    const landVal = findHouseRow('land', 0)?.numMkt || 0;
    const bldgVal = findHouseRow('building', 1)?.numMkt || 0;
    const amenitiesVal = findHouseRow('amenities', 2)?.numMkt || 0;

    const renovVal =
      (f.gicReasonableEstimateAmountNA ? 0 : this.parseNum(f.gicReasonableEstimateAmount)) ||
      (f.gicRepairEstimateApplicantNA ? 0 : this.parseNum(f.gicRepairEstimateApplicant)) ||
      (f.gicValueOfRepairWorkCompletedNA ? 0 : this.parseNum(f.gicValueOfRepairWorkCompleted));

    const basePropVal =
      this.parseNum(effectiveTotalBeforeRenovation) ||
      (landVal + bldgVal + amenitiesVal) ||
      this.parseNum(effectiveFlatMarketVal) ||
      this.parseNum(effectivePropertyValue);

    const totalAfterRenov = basePropVal + renovVal;

    let autoEquationString = '';
    if (landVal > 0 || bldgVal > 0) {
      const parts: string[] = [];
      if (landVal > 0) parts.push(`Land: Rs. ${formatIndianCurrency(landVal)}`);
      if (bldgVal > 0) parts.push(`Building: Rs. ${formatIndianCurrency(bldgVal)}`);
      if (amenitiesVal > 0) parts.push(`Amenities: Rs. ${formatIndianCurrency(amenitiesVal)}`);
      if (renovVal > 0) parts.push(`Renovation: Rs. ${formatIndianCurrency(renovVal)}`);
      if (parts.length > 0) {
        autoEquationString = `${parts.join(' + ')} = Rs. ${formatIndianCurrency(totalAfterRenov)}`;
      }
    } else if (basePropVal > 0) {
      autoEquationString = renovVal > 0
        ? `Property: Rs. ${formatIndianCurrency(basePropVal)} + Renovation: Rs. ${formatIndianCurrency(renovVal)} = Rs. ${formatIndianCurrency(totalAfterRenov)}`
        : `Rs. ${formatIndianCurrency(basePropVal)}`;
    }

    const effectiveEquationString = f.gicTotalValueLandBuildingEditOn
      ? this.getStr('gicTotalValueLandBuilding', '-')
      : (autoEquationString || this.getStr('gicTotalValueLandBuilding', '-'));

    const numericTotalForFactors =
      totalAfterRenov > 0 ? totalAfterRenov : this.parseNum(f.gicTotalValueLandBuilding);

    const realisablePctRaw = String(f.gicRealisablePct ?? '90').trim() || '90';
    const realisablePctNum = parseFloat(realisablePctRaw);
    const effectiveRealisablePct = !isNaN(realisablePctNum) ? realisablePctNum : 90;

    const distressPctRaw = String(f.gicDistressPct ?? '80').trim() || '80';
    const distressPctNum = parseFloat(distressPctRaw);
    const effectiveDistressPct = !isNaN(distressPctNum) ? distressPctNum : 80;

    const autoRealisableVal = numericTotalForFactors > 0 ? Math.round(numericTotalForFactors * (effectiveRealisablePct / 100)) : 0;
    const effectiveRealisableVal = f.gicRealisableValue90EditOn
      ? String(f.gicRealisableValue90 ?? '')
      : (autoRealisableVal > 0 ? String(autoRealisableVal) : String(f.gicRealisableValue90 || ''));

    const autoDistressVal = numericTotalForFactors > 0 ? Math.round(numericTotalForFactors * (effectiveDistressPct / 100)) : 0;
    const effectiveDistressVal = f.gicDistressValue80EditOn
      ? String(f.gicDistressValue80 ?? '')
      : (autoDistressVal > 0 ? String(autoDistressVal) : String(f.gicDistressValue80 || ''));

    this.drawKeyValueRow([
      {
        label: 'TOTAL VALUE (LAND + BUILDING)',
        value: effectiveEquationString,
        labelWidth: 180,
        valueWidth: CONTENT_W - 180,
        labelBold: true,
        highlight: true,
        valueBold: true,
      },
    ]);
    this.drawKeyValueRow([
      {
        label: `REALISABLE VALUE (${realisablePctRaw}%)`,
        value: formatRupeesValue(effectiveRealisableVal, '-'),
        labelWidth: 160,
        valueWidth: halfW - 160,
        labelBold: true,
        highlight: true,
        valueBold: true,
      },
      {
        label: `DISTRESS VALUE (${distressPctRaw}%)`,
        value: formatRupeesValue(effectiveDistressVal, '-'),
        labelWidth: 150,
        valueWidth: halfW - 150,
        labelBold: true,
        highlight: true,
        valueBold: true,
      },
    ]);

    // ─── SECTION 10: REMARKS & CERTIFICATE ──────────────────────────────────────
    this.drawSectionHeader('10. REMARKS & CERTIFICATE');

    const effectiveRemarks =
      f.gicRemarks !== undefined && f.gicRemarks !== null && String(f.gicRemarks).trim() !== ''
        ? String(f.gicRemarks)
        : DEFAULT_GIC_REMARKS;

    const effectiveNote =
      f.gicNote !== undefined && f.gicNote !== null && String(f.gicNote).trim() !== ''
        ? String(f.gicNote)
        : DEFAULT_GIC_NOTE;

    this.drawRemarksBox('8. REMARKS', effectiveRemarks, false);
    this.drawRemarksBox('NOTE-', effectiveNote, true);

    this.advanceCursor(8);
    this.drawTextBlock(
      'I/We hereby certify that the property described above has been physically inspected and the valuation given in this report represents the fair market value as on the date of inspection based on the documents produced and prevailing local market conditions.',
      { align: 'justify', fontSize: FONT_SIZE }
    );

    const place = this.getStr('gicPlace', 'Bhubaneswar');
    const rawCertDate = f.gicCertificateDateEditOn
      ? (f.gicCertificateDate ?? '')
      : (f.gicCertificateDate || todayStr);
    const certDate = rawCertDate ? formatReportDate(rawCertDate, '-') : 'NA';

    const sigBlockW = 190;
    const sigBlockX = MARGIN_L + CONTENT_W - sigBlockW;
    const totalSigBlockH = 140;
    this.checkPageBreak(totalSigBlockH);

    const blockStartY = this.cursorY + 8;
    this.drawTextAt(`PLACE : ${place}`, MARGIN_L + 4, blockStartY + 34, {
      bold: true,
      fontSize: FONT_SIZE,
    });
    this.drawTextAt(`DATE  : ${certDate}`, MARGIN_L + 4, blockStartY + 52, {
      bold: true,
      fontSize: FONT_SIZE,
    });

    const sigTextTopY = blockStartY + 34;
    this.drawTextAt('SIGNATURE OF THE VALUER', sigBlockX, sigTextTopY, {
      bold: true,
      fontSize: FONT_SIZE,
      align: 'center',
      maxWidth: sigBlockW,
    });
    const stampTopY = sigTextTopY + 16;
    this.drawTextAt(effectivePanelValuer, sigBlockX, stampTopY, {
      bold: true,
      fontSize: FONT_SIZE,
      align: 'center',
      maxWidth: sigBlockW,
    });

    this.drawSignatureAndStamp(sigBlockX, sigBlockW, sigTextTopY, stampTopY, 100, 29, 60, 60, false);
    this.cursorY = stampTopY + 18 + 62;
  }
}

export default PDFGICHousingRenderer;
