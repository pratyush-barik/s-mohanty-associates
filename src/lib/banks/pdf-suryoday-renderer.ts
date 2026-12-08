import {
  PDFBankRenderer,
  CONTENT_W,
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
  BORDER_W,
} from '../pdf-bank-renderer';
import { rgb } from 'pdf-lib';
import { formatIndianCurrency, rupeesInWords } from '../numberToWords';
import {
  parseSafeFloat,
  multiplyExactDecimals,
  sumDecimals,
  calculatePercentageValue,
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
} from '../bank-input-constraints';

export class PDFSuryodayRenderer extends PDFBankRenderer {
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

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    return await this.save();
  }

  private drawSuryodaySectionHeader(code: string, title: string) {
    this.checkPageBreak(26);
    this.drawKeyValueRow([
      {
        label: `${code})`,
        value: title.toUpperCase(),
        labelWidth: 32,
        valueWidth: CONTENT_W - 32,
        labelBold: true,
        valueBold: true,
        highlight: true,
      },
    ]);
  }

  private drawSuryodayRow(num: string | number, label: string, val: string, labelW: number = 240) {
    this.checkPageBreak(20);
    const labelText = num ? `${num}  ${label}` : label;
    this.drawKeyValueRow([
      {
        label: labelText,
        value: val || '-',
        labelWidth: labelW,
        valueWidth: CONTENT_W - labelW,
      },
    ]);
  }

  async drawContent(): Promise<void> {
    // ═══════════════════════════════════════════════
    // HEADER BANNER & FIRM CREDENTIALS
    // ═══════════════════════════════════════════════
    this.drawCenteredTitle('Suryoday Small Finance Bank Limited', 14, true);
    this.drawCenteredTitle('Name of Organization & Register No.', 9, false);
    this.advanceCursor(4);

    this.drawCenteredTitle('S MOHANTY ASSOCIATES', 12, true);
    this.drawCenteredTitle('EMPANELLED VALUER & CHARTERED ENGINEER', 10, true);
    this.drawCenteredTitle(
      'Plot No-3183/3678(P),PP-56,Road no-3,Pandav Nagar, Tankapani Road,Bhubaneswar-751018 Regd No.1787/2016/BMC',
      8,
      false
    );
    this.advanceCursor(4);

    this.drawCenteredTitle('VALUATION REPORT', 13, true);
    this.advanceCursor(4);

    // Meta Row: Application No | Date of Inspection | Date of Report
    const appNo = this.getF('applicationNo', this.getF('refNo', this.projectCode || ''));
    const inspDate = this.getF('dateOfInspection', this.getF('inspectionDate', ''));
    const repDate = this.getF('dateOfReport', this.getF('reportDate', ''));

    this.drawKeyValueRow([
      { label: 'Application. No. :', value: String(appNo), labelWidth: 100, valueWidth: 140, labelBold: true },
      { label: 'Date of inspection', value: String(inspDate), labelWidth: 100, valueWidth: 70 },
      { label: 'Date of Report', value: String(repDate), labelWidth: 90, valueWidth: CONTENT_W - 100 - 140 - 100 - 70 - 90 },
    ]);

    // ═══════════════════════════════════════════════
    // A) GENERAL DETAILS
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('A', 'General details');
    this.drawSuryodayRow('1', 'Name of the customer', this.getF('customerName', ''));
    this.drawSuryodayRow('2', 'Name of current owner', this.getF('currentOwner', ''));
    this.drawSuryodayRow('3', 'Name of Proposed owner', this.getF('proposedOwner', ''));
    this.drawSuryodayRow('4', 'Property address (as per docs)', this.getF('propertyAddressDocs', ''));
    this.drawSuryodayRow('5', 'Property address (on inspection) with Pin code', this.getF('propertyAddressInspection', ''));
    this.drawSuryodayRow('6', 'Landmark', this.getF('landmark', ''));
    this.drawSuryodayRow('7', 'Latitude & Longitude', this.getF('latLong', ''));
    this.drawSuryodayRow('8', 'Property identified through Along with Contact no & Relationship with the customer.', this.getF('propertyIdentifiedThrough', ''));
    this.drawSuryodayRow('9', 'Property currently occupied by (owner/self/tenant/vacant)', this.getF('occupiedBy', ''));
    this.drawSuryodayRow('10', 'If occupied, then since when', this.getF('occupiedSince', ''));

    // ═══════════════════════════════════════════════
    // B) SURROUNDING LOCALITY DETAILS
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('B', 'Surrounding locality details');
    this.drawSuryodayRow('1', 'With in the Limitation of', this.getF('withinLimitationOf'));
    this.drawSuryodayRow('2', 'Habitation & Vicinity ( Surrounding Area )', this.getF('habitationVicinity'));
    this.drawSuryodayRow('3', 'Classification of locality.', this.getF('classificationLocality'));
    this.drawSuryodayRow('4', 'Condition of approach road along with road width', this.getF('approachRoadCondition', ''));
    this.drawSuryodayRow('5', 'Availability of Amenities such as Drinking water, Drainage Line, electricity, etc. and from.', this.getF('amenitiesAvailability'));

    // ═══════════════════════════════════════════════
    // C) PROPERTY DETAILS & BOUNDARIES
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('C', 'Property details');
    this.drawSuryodayRow('1', 'Description of property', this.getF('propertyDescription'));
    this.drawSuryodayRow('2', 'Type of property', this.getF('propertyType', 'Residential'));
    this.drawSuryodayRow('3', 'Type of usage of entire property', this.getF('propertyUsage', 'Residential'));

    // Boundaries Table (Header row: Direction | As Per Site | As per Sale deed)
    this.checkPageBreak(80);
    this.drawKeyValueRow([
      { label: '4  Boundaries', value: '', labelWidth: 140, valueWidth: 0, labelBold: true },
      { label: 'As Per Site', value: '', labelWidth: (CONTENT_W - 140) / 2, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'As per Sale deed', value: '', labelWidth: (CONTENT_W - 140) / 2, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    const boundDirections = [
      { key: 'East', label: 'East', site: this.getF('boundaryEastSite'), deed: this.getF('boundaryEastDeed') },
      { key: 'West', label: 'West', site: this.getF('boundaryWestSite'), deed: this.getF('boundaryWestDeed') },
      { key: 'North', label: 'North', site: this.getF('boundaryNorthSite'), deed: this.getF('boundaryNorthDeed') },
      { key: 'South', label: 'South', site: this.getF('boundarySouthSite'), deed: this.getF('boundarySouthDeed') },
    ];

    boundDirections.forEach(b => {
      this.drawKeyValueRow([
        { label: b.label, value: '', labelWidth: 140, valueWidth: 0, labelBold: true },
        { label: b.site, value: '', labelWidth: (CONTENT_W - 140) / 2, valueWidth: 0 },
        { label: b.deed, value: '', labelWidth: (CONTENT_W - 140) / 2, valueWidth: 0 },
      ]);
    });

    this.drawKeyValueRow([
      { label: 'Any Remark on Boundaries', value: this.getF('boundaryRemark'), labelWidth: 240, valueWidth: CONTENT_W - 240 },
    ]);

    this.drawKeyValueRow([
      { label: '5  Plot demarcated at site', value: `Yes / No : ${this.getF('plotDemarcated', 'No')}`, labelWidth: 240, valueWidth: CONTENT_W - 240 },
    ]);

    // ═══════════════════════════════════════════════
    // D) STRUCTURAL DETAILS
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('D', 'Structural details');
    this.drawSuryodayRow('1', 'Type of structure', this.getF('typeOfStructure', 'RCC framed structure'));
    this.drawSuryodayRow('2', 'No. of floors as per site and as per Plan', this.getF('noOfFloorsSiteAndPlan'));
    this.drawSuryodayRow('3', 'No. of wings', this.getF('noOfWings', '-'));
    this.drawSuryodayRow('4', 'No. of flats on each floor & Position of Unit', this.getF('noOfFlatsPerFloor', '-'));
    this.drawSuryodayRow('5', 'No. of lifts in Building', this.getF('noOfLifts', '-'));

    // Stage of Construction (Progress % and Recommend %)
    const progressPct = this.getF('constructionProgress');
    const recommendPct = this.getF('constructionRecommend');
    this.checkPageBreak(24);
    this.drawKeyValueRow([
      { label: '6  Stage of Construction\n(For Details Please refer Schedule I )', value: '', labelWidth: 240, valueWidth: 0, labelBold: true },
      { label: 'Progress', value: String(progressPct), labelWidth: 60, valueWidth: 60, labelBold: true },
      { label: 'Recommend', value: String(recommendPct), labelWidth: 80, valueWidth: CONTENT_W - 240 - 120 - 80, labelBold: true },
    ]);

    this.drawSuryodayRow('7', 'Age of the property', formatYearsValue(this.getF('ageOfProperty')));
    this.drawSuryodayRow('8', 'Future life of the property', formatYearsValue(this.getF('futureLife') || this.getF('residualAge')));
    this.drawSuryodayRow('9', 'Quality of construction', this.getF('qualityOfConstruction', 'Good'));

    // ═══════════════════════════════════════════════
    // E) DOCUMENTS DETAILS
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('E', 'Documents details (Complete Details is to be mentioned)');
    this.drawSuryodayRow('1', 'Sale Deed or Agreement for Sale or any other, Etc.\n( Input the details such as Agreement between, Dated,\nRegd. No., Sro No., Agreement Amount )', this.getF('saleDeedDetails'));
    this.drawSuryodayRow('2', 'Construction Permission\n(with Authority name & Sanction No.)', this.getF('constructionPermission'));
    this.drawSuryodayRow('3', 'Completion Certificate (with Authority name & Sanction No.)', this.getF('completionCertificate', '-'));
    this.drawSuryodayRow('4', 'Approved Building Plan ( with Sanction No & Date )', this.getF('approvedBuildingPlan') || this.getF('approvedPlanStatus'));
    this.drawSuryodayRow('5', 'Land freehold or leasehold', this.getF('landTenure') || this.getF('natureOfLand', 'Freehold'));
    this.drawSuryodayRow('6', 'Other Documents if any', this.getF('otherDocuments') || this.getF('documentsProduced', '-'));

    // RERA row with sub-box
    const reraApp = this.getF('reraApplicable');
    const reraReg = this.getF('reraRegNo');
    this.checkPageBreak(22);
    this.drawKeyValueRow([
      { label: '7  RERA', value: '', labelWidth: 240, valueWidth: 0, labelBold: true },
      { label: 'Applicable /Not applicable', value: String(reraApp), labelWidth: 90, valueWidth: 60 },
      { label: 'REG No:', value: String(reraReg), labelWidth: 60, valueWidth: CONTENT_W - 240 - 150 - 60 },
    ]);

    // ═══════════════════════════════════════════════
    // F) VALUATION
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('F', 'Valuation');
    this.drawSuryodayRow('1', 'Ready Reckoner Rate', this.getF('readyReckonerRate') || this.getF('guidelineRateLand'));
    this.drawSuryodayRow('2', 'Market rates (Range) of properties in the vicinity and surrounding area', this.getF('marketRateVicinity') || this.getF('marketRateLand'));
    this.drawSuryodayRow('3', 'Inquiries made from', this.getF('inquiriesFrom'));

    this.advanceCursor(4);
    this.checkPageBreak(20);
    this.drawKeyValueRow([
      { label: 'The valuation of the property is as Follow ( Based on details available & provided ) :-', value: '', labelWidth: CONTENT_W, valueWidth: 0, labelBold: true },
    ]);

    // ═══════════════════════════════════════════════
    // G) AREA DETAILS FOR LAND & BUILDING
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('G', 'Area details for Land & Building (Min. Area to be consider for Valuation )');
    this.drawSuryodayRow('1', 'Land Area & BUA as per Approved Plan (Sq.ft.)', this.getF('areaApprovedPlan'));
    this.drawSuryodayRow('2', 'Land Area & BUA as per Document. (Sq.ft.)', this.getF('areaDocument') || this.getF('deedArea'));
    this.drawSuryodayRow('3', 'Land Area & BUA as per Site Measurement (Sq.ft.)', this.getF('areaSiteMeasurement') || this.getF('actualArea'));
    this.drawSuryodayRow('4', 'Area Considered for Valuation (Sq.ft.)as per FAR=1.5', this.getF('areaConsideredFar') || this.getF('consideredArea'));
    this.drawSuryodayRow('5', 'Deviation from sanction plan/building byelaws (if any)', this.getF('deviationSanctionPlan') || this.getF('areaDeviation', '-'));
    this.drawSuryodayRow('6', 'Risk of demolition (valuers views) (Nil, Low/High/Medium)', this.getF('riskOfDemolition', 'Low'));

    // ═══════════════════════════════════════════════
    // H) VALUATION - BY LAND & BUILDING METHOD
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('H', 'Valuation - By Land & Building Method :');

    const isNAVal = (v: any) => /^n\/?a$/i.test(String(v ?? '').trim());
    const rawLandArea = this.getF('landArea', 0);
    const rawLandRate = this.getF('landRate', 0);
    const isLandNA = isNAVal(rawLandArea) || isNAVal(rawLandRate);
    const landArea = isLandNA ? 0 : parseSafeFloat(rawLandArea);
    const landRate = isLandNA ? 0 : parseSafeFloat(rawLandRate);
    const landValue = isLandNA ? 0 : multiplyExactDecimals(landArea, landRate);
    const landRemark = this.getF('landRemark', '');

    // Land Row Table Header
    this.checkPageBreak(50);
    this.drawKeyValueRow([
      { label: '1', value: 'Land area (Sq.ft.)', labelWidth: 24, valueWidth: 120, labelBold: true, highlight: true },
      { label: 'Rate adopted (/Sq.ft.)', value: 'Land value', labelWidth: 120, valueWidth: 110, labelBold: true, highlight: true },
      { label: 'Remark (If any)', value: '', labelWidth: CONTENT_W - 24 - 120 - 120 - 110, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    this.drawKeyValueRow([
      { label: '', value: isNAVal(rawLandArea) ? 'NA' : `${landArea}`, labelWidth: 24, valueWidth: 120 },
      { label: isNAVal(rawLandRate) ? 'NA' : (formatRatePerUnitValue(landRate, 'Sq.ft.') || `Rs. ${landRate}`), value: isLandNA ? 'NA' : `Rs. ${formatIndianCurrency(landValue)}`, labelWidth: 120, valueWidth: 110, valueBold: true },
      { label: landRemark, value: '', labelWidth: CONTENT_W - 24 - 120 - 120 - 110, valueWidth: 0 },
    ]);

    // Building Rows (RCC Roofing Only)
    this.checkPageBreak(70);
    this.drawKeyValueRow([
      { label: '2', value: 'Built up area (Sq.ft.) RCC roofing Only', labelWidth: 24, valueWidth: 140, labelBold: true, highlight: true },
      { label: 'Rate adopted (/Sq.ft.)', value: 'Stage of Construction', labelWidth: 120, valueWidth: 110, labelBold: true, highlight: true },
      { label: 'Building value', value: '', labelWidth: CONTENT_W - 24 - 140 - 120 - 110, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    const bRows = Array.isArray(this.fields.buildingRows) ? this.fields.buildingRows : [];

    let totalBuildingValue = 0;
    let totalCompletedBuildingValue = 0;
    let anyActiveBldgRow = false;

    bRows.forEach((row: any) => {
      const rowNA = isNAVal(row.area) || isNAVal(row.rate);
      const a = rowNA ? 0 : parseSafeFloat(row.area);
      const r = rowNA ? 0 : parseSafeFloat(row.rate);
      const s = isNAVal(row.stage) ? 100 : parseSafeFloat(row.stage || 100);
      const fullVal = rowNA ? 0 : multiplyExactDecimals(a, r);
      const currVal = rowNA ? 0 : calculatePercentageValue(fullVal, s);
      if (!rowNA) {
        anyActiveBldgRow = true;
        totalBuildingValue = sumDecimals([totalBuildingValue, currVal]);
        totalCompletedBuildingValue = sumDecimals([totalCompletedBuildingValue, fullVal]);
      }

      this.drawKeyValueRow([
        { label: row.floor || 'Floor', value: isNAVal(row.area) ? 'NA' : `${a}`, labelWidth: 50, valueWidth: 114 },
        { label: isNAVal(row.rate) ? 'NA' : (formatRatePerUnitValue(r, 'Sq.ft.') || `Rs. ${r}`), value: isNAVal(row.stage) ? 'NA' : `${s}%`, labelWidth: 120, valueWidth: 110 },
        { label: rowNA ? 'NA' : formatIndianCurrency(currVal), value: '', labelWidth: CONTENT_W - 50 - 114 - 120 - 110, valueWidth: 0, labelBold: true },
      ]);
    });

    const isBldgNA = bRows.length > 0 && !anyActiveBldgRow;
    const isAllLBNA = isLandNA && isBldgNA;

    // Total Building Value row
    this.drawKeyValueRow([
      { label: 'Total :', value: '', labelWidth: 284, valueWidth: 0, labelBold: true },
      { label: isBldgNA ? 'NA' : formatIndianCurrency(totalBuildingValue), value: '', labelWidth: CONTENT_W - 284, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    // Fair Market Value Present Stage (1+2)
    const presentFMV = sumDecimals([landValue, totalBuildingValue]);
    const completedFMV = sumDecimals([landValue, totalCompletedBuildingValue]);
    const dPctRaw = String(this.getF('distressPct', '80') || '80').trim();
    const dPctNum = parseFloat(dPctRaw);
    const effectiveDPct = !isNaN(dPctNum) ? dPctNum : 80;
    const distressValue = calculatePercentageValue(presentFMV, effectiveDPct);

    this.drawKeyValueRow([
      { label: '3  Fair Market Value of the Property as on Present Stage of Construction (1+2)', value: isAllLBNA ? 'NA' : formatIndianCurrency(presentFMV), labelWidth: 340, valueWidth: CONTENT_W - 340, valueBold: true, highlight: true },
    ]);

    this.drawKeyValueRow([
      { label: '4  Total value of Building after 100% Completed.', value: isBldgNA ? 'NA' : formatIndianCurrency(totalCompletedBuildingValue), labelWidth: 340, valueWidth: CONTENT_W - 340 },
    ]);

    this.drawKeyValueRow([
      { label: '5  Fair Market Value of the Property after 100% Completed (1+4)', value: isAllLBNA ? 'NA' : formatIndianCurrency(completedFMV), labelWidth: 340, valueWidth: CONTENT_W - 340, valueBold: true },
    ]);

    this.drawKeyValueRow([
      { label: `6  Forced/Distress sale value (${dPctRaw}%) on Present Fair Market Value.`, value: isAllLBNA ? 'NA' : formatIndianCurrency(distressValue), labelWidth: 340, valueWidth: CONTENT_W - 340, valueBold: true, highlight: true },
    ]);

    this.drawKeyValueRow([
      { label: '7  Replacement value for insurance purposes', value: isBldgNA ? 'NA' : `Rs. ${formatIndianCurrency(totalCompletedBuildingValue)}`, labelWidth: 340, valueWidth: CONTENT_W - 340 },
    ]);

    this.drawKeyValueRow([
      { label: 'I)  Construction estimate given by the customer', value: this.getF('constructionEstimateCustomer', '-'), labelWidth: 340, valueWidth: CONTENT_W - 340 },
    ]);

    this.drawKeyValueRow([
      { label: 'II) Justified Value of the Building', value: isBldgNA ? 'NA' : `Rs. ${formatIndianCurrency(totalCompletedBuildingValue)}`, labelWidth: 340, valueWidth: CONTENT_W - 340, valueBold: true },
    ]);

    // ═══════════════════════════════════════════════
    // I) AREA DETAILS FOR FLAT / SHOP / OFFICE / FLOOR
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('I', 'Area details for flat/shop/office/floor (Min. Area to be consider for Valuation )');
    this.drawSuryodayRow('1', 'Area as per Approved Plan (Carpet) (Sq.ft.)', formatAreaValue(this.getF('flatAreaApprovedPlan'), 'Sq.ft.'));
    this.drawSuryodayRow('2', 'Area as per Site Measurement (Carpet) (Sq.ft.)', formatAreaValue(this.getF('flatAreaSiteMeasurement', '-'), 'Sq.ft.'));
    this.drawSuryodayRow('3', 'Area as per Document (Capert/BUA/SBUA) (Sq.ft.)', formatAreaValue(this.getF('flatAreaDocument', '-'), 'Sq.ft.'));
    this.drawSuryodayRow('4', 'Super Built up Area (Sq.ft.) based on ---- (Derive the calculation)', formatAreaValue(this.getF('flatSuperBuiltUpArea', '-'), 'Sq.ft.'));
    this.drawSuryodayRow('5', 'Deviation from sanction plan/building byelaws (if any)', this.getF('flatDeviation', '-'));
    this.drawSuryodayRow('6', 'Risk of demolition (valuers views) (Nil, Low/High/Medium)', this.getF('flatRiskDemolition', 'No'));

    // ═══════════════════════════════════════════════
    // J) VALUATION - BY SALES COMPARISON APPROACH
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('J', 'Valuation - By Sales Comparison Approach');

    const rawSalesSbua = this.getF('salesSbua', 0);
    const rawSalesRate = this.getF('salesRate', 0);
    const rawSalesAmenities = this.getF('salesAmenities', 0);
    const isSalesNA = isNAVal(rawSalesSbua) || isNAVal(rawSalesRate);
    const salesSbua = isSalesNA ? 0 : parseSafeFloat(rawSalesSbua);
    const salesRate = isSalesNA ? 0 : parseSafeFloat(rawSalesRate);
    const salesAmenities = isNAVal(rawSalesAmenities) ? 0 : parseSafeFloat(rawSalesAmenities);
    const salesMktVal = isSalesNA ? 0 : sumDecimals([multiplyExactDecimals(salesSbua, salesRate), salesAmenities]);

    this.checkPageBreak(50);
    this.drawKeyValueRow([
      { label: 'Super Built-Up Area (Sq.ft.)', value: 'Rate adopted', labelWidth: 140, valueWidth: 110, labelBold: true, highlight: true },
      { label: 'Other Amenities', value: 'Present Market value', labelWidth: 120, valueWidth: CONTENT_W - 140 - 110 - 120, labelBold: true, highlight: true },
    ]);

    this.drawKeyValueRow([
      { label: isNAVal(rawSalesSbua) ? 'NA' : (formatAreaValue(salesSbua, 'Sq.ft.') || `${salesSbua}`), value: isNAVal(rawSalesRate) ? 'NA' : (formatRatePerUnitValue(salesRate, 'Sq.ft.') || `Rs. ${salesRate}`), labelWidth: 140, valueWidth: 110 },
      { label: isNAVal(rawSalesAmenities) ? 'NA' : (salesAmenities ? formatRupeesValue(salesAmenities) : 'Rs. -'), value: isSalesNA ? 'NA' : (salesMktVal ? `Rs. ${formatIndianCurrency(salesMktVal)}` : 'Rs. -'), labelWidth: 120, valueWidth: CONTENT_W - 140 - 110 - 120, valueBold: true },
    ]);

    const sFmvComp = this.getF('salesFmvCompleted');
    const sFmvPres = this.getF('salesFmvPresent');
    const sDistress = this.getF('salesDistressVal');
    const sInsur = this.getF('salesInsuranceVal');
    this.drawSuryodayRow('1', 'Fair Market Value of the property after 100% Completed', sFmvComp ? formatRupeesValue(sFmvComp) : (isSalesNA ? 'NA' : (salesMktVal ? `Rs. ${formatIndianCurrency(salesMktVal)}` : '')));
    this.drawSuryodayRow('2', 'Stage of Construction', this.getF('salesStage', ''));
    this.drawSuryodayRow('3', 'Fair Market Value of the Property as on Present Stage of Construction.', sFmvPres ? formatRupeesValue(sFmvPres) : (isSalesNA ? 'NA' : (salesMktVal ? `Rs. ${formatIndianCurrency(salesMktVal)}` : '')));
    this.drawSuryodayRow('4', `Forced/distress sale value (${dPctRaw}%) on Present Fair Market Value.`, sDistress ? formatRupeesValue(sDistress) : (isSalesNA ? 'NA' : (salesMktVal ? `Rs. ${formatIndianCurrency(calculatePercentageValue(salesMktVal, effectiveDPct))}` : '')));
    this.drawSuryodayRow('5', 'Replacement value for insurance purposes', sInsur ? formatRupeesValue(sInsur) : (isSalesNA ? 'NA' : ''));

    // ═══════════════════════════════════════════════
    // K) OBSERVATION & L) REMARKS
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('K', 'Observation (if any)');
    const obs = this.getF('observations');
    this.drawKeyValueRow([
      { label: obs, value: '', labelWidth: CONTENT_W, valueWidth: 0 },
    ]);

    this.drawSuryodaySectionHeader('L', 'Remarks (if any)');
    const remarks = this.getF('remarks', '');
    this.drawKeyValueRow([
      { label: remarks, value: '', labelWidth: CONTENT_W, valueWidth: 0 },
    ]);

    // ═══════════════════════════════════════════════
    // M) MARKETABILITY
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('M', 'MARKETABILITY :');
    this.drawSuryodayRow('1', 'For sale (Mention the period)', this.getF('marketabilityForSale'));
    this.drawSuryodayRow('2', 'For lease – estimated rental Income', this.getF('marketabilityForLease'));

    // ═══════════════════════════════════════════════
    // N) DECLARATION
    // ═══════════════════════════════════════════════
    this.drawSuryodaySectionHeader('N', 'Declaration');

    const engineerName = this.getF('inspectingEngineer', '');
    const inspDateDec = this.getF('inspectionDate', '');

    const declarations = [
      `1  Property was Inspected by our Engineer ${engineerName ? `Mr. ${engineerName} ` : ''}who has personally inspected the property on dated-${inspDateDec}`,
      '2  I have no direct or indirect interest in the property valued.',
      '3  Information furnished in the report is true and correct to the best of my knowledge and belief.',
      '4  Documents to be verified at your end to ascertain the right title & areas.',
      '5  Fair market value indicated in the report is an opinion of the value prevailing on the date of the said report and is based on market feedback on values of similar properties. Client is free to obtain other independent opinions on the same. Fair, market value of such properties/localities may increase or decrease, depending on the future market conditions & scenarios. This report does not certify or confirm any ownership or title of the property that has been valued.',
      '6  Validity of this report is for 45 days from date.',
      '7  Area considered for valuation are as per Norms & ByLaws.',
    ];

    declarations.forEach(d => {
      this.checkPageBreak(20);
      this.drawKeyValueRow([
        { label: d, value: '', labelWidth: CONTENT_W, valueWidth: 0 },
      ]);
    });

    // Sign-off row
    this.checkPageBreak(50);
    this.advanceCursor(4);
    const rPlace = this.getF('reportPlace', 'Bhubaneswar');
    const rDateDec = this.getF('reportDate', '');

    this.drawKeyValueRow([
      { label: `Place : ${rPlace}\nDate : ${rDateDec}`, value: `Name of Valuer & Stamp\n\n\nS MOHANTY ASSOCIATES\nEmpanelled Valuer & Chartered Engineer`, labelWidth: 200, valueWidth: CONTENT_W - 200, labelBold: true, valueBold: true },
    ]);

    // ═══════════════════════════════════════════════
    // SCHEDULE I — STAGE OF CONSTRUCTION
    // ═══════════════════════════════════════════════
    this.addPage();
    this.drawCenteredTitle('SCHEDULE I — STAGE OF CONSTRUCTION', 12, true);
    this.drawCenteredTitle('Construction stage is considered based on Building activity / work / Progress, not as per individual Floor / Flat', 8, false);
    this.advanceCursor(6);

    const defaultScheduleRows = [
      { activity: 'Plinth', proposed: '20%', completed: '', progress: '', recommend: '' },
      { activity: 'RCC', proposed: '40%', completed: '', progress: '', recommend: '' },
      { activity: 'B/W', proposed: '10%', completed: '', progress: '', recommend: '' },
      { activity: 'Plaster Internal', proposed: '5%', completed: '', progress: '', recommend: '' },
      { activity: 'Plaster External', proposed: '5%', completed: '', progress: '', recommend: '' },
      { activity: 'Flooring', proposed: '5%', completed: '', progress: '', recommend: '' },
      { activity: 'Electrification', proposed: '5%', completed: '', progress: '', recommend: '' },
      { activity: 'Plumbing', proposed: '5%', completed: '', progress: '', recommend: '' },
      { activity: 'Woodwork', proposed: '3%', completed: '', progress: '', recommend: '' },
      { activity: 'Painting Internal', proposed: '1%', completed: '', progress: '', recommend: '' },
      { activity: 'Painting External', proposed: '1%', completed: '', progress: '', recommend: '' },
    ];

    const schedRows = this.fields.scheduleIRows || defaultScheduleRows;
    const workDesc = this.getF('scheduleWorkDescription', '');

    // Table Header
    this.drawKeyValueRow([
      { label: 'Activity / Work', value: 'Proposed work', labelWidth: 130, valueWidth: 70, labelBold: true, highlight: true },
      { label: 'Completed work on site', value: 'Progress', labelWidth: 95, valueWidth: 55, labelBold: true, highlight: true },
      { label: 'Recommend', value: 'Discription of the work', labelWidth: 65, valueWidth: CONTENT_W - 130 - 70 - 95 - 55 - 65, labelBold: true, highlight: true },
    ]);

    schedRows.forEach((sr: any, idx: number) => {
      this.drawKeyValueRow([
        { label: sr.activity, value: sr.proposed, labelWidth: 130, valueWidth: 70 },
        { label: sr.completed, value: sr.progress, labelWidth: 95, valueWidth: 55 },
        { label: sr.recommend, value: idx === 0 ? workDesc : '', labelWidth: 65, valueWidth: CONTENT_W - 130 - 70 - 95 - 55 - 65 },
      ]);
    });

    // Schedule Total Row
    this.drawKeyValueRow([
      { label: 'Total', value: '100%', labelWidth: 130, valueWidth: 70, labelBold: true, highlight: true },
      { label: '', value: String(progressPct), labelWidth: 95, valueWidth: 55, labelBold: true, highlight: true },
      { label: String(recommendPct), value: '', labelWidth: 65, valueWidth: CONTENT_W - 130 - 70 - 95 - 55 - 65, labelBold: true, highlight: true },
    ]);

    // ═══════════════════════════════════════════════
    // ANNEXURES: DOCUMENTS, MAPS, PHOTOGRAPHS
    // ═══════════════════════════════════════════════
    // Documents Gallery
    const hasDocs = Boolean(this.fields.documentImages && this.fields.documentImages.length > 0);
    if (hasDocs) {
      await this.drawDocumentsGallery(this.fields.documentImages, undefined, 240, true);
    }

    // Maps Gallery
    await this.drawCategorizedMaps(this.fields, { forceNewPageFirst: !hasDocs });

    // Photo Cover Header & Grid
    if (this.fields.propertyImages && this.fields.propertyImages.length > 0) {
      this.addPage();
      this.drawCenteredTitle('PROPERTY PHOTOS', 13, true);
      this.advanceCursor(4);

      const photoList = this.getF('photoListNames');
      const custPhoto = this.getF('customerName', '');
      const addrPhoto = this.getF('propertyAddressDocs', '');

      this.drawKeyValueRow([
        { label: 'List of Photographs', value: photoList, labelWidth: 130, valueWidth: CONTENT_W - 130, labelBold: true },
      ]);
      this.drawKeyValueRow([
        { label: 'Name of customer', value: custPhoto, labelWidth: 130, valueWidth: CONTENT_W - 130, labelBold: true },
      ]);
      this.drawKeyValueRow([
        { label: 'Address of property', value: addrPhoto, labelWidth: 130, valueWidth: CONTENT_W - 130, labelBold: true },
      ]);
      this.advanceCursor(8);

      await this.drawPhotoGrid(this.fields.propertyImages, 'Property Photos', 180, false);
    }
  }
}

export default PDFSuryodayRenderer;
