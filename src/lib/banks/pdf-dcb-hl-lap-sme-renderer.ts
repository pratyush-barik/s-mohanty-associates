import {
  PDFBankRenderer,
  CONTENT_W,
  MARGIN_L,
  FONT_SIZE,
  FONT_SIZE_TITLE,
  fetchBytes,
} from '../pdf-bank-renderer';
import { formatIndianCurrency, rupeesInWords } from '../numberToWords';
import {
  formatYearsValue,
  formatAreaValue,
  parseSafeFloat,
  multiplyExactDecimals,
  sumDecimals,
} from '../bank-input-constraints';
import { rgb } from 'pdf-lib';

export interface DCBHLLAPSMEFields {
  // Page 1: General Particulars
  refNo?: string;
  reportDate?: string;
  inspectionDate?: string;
  purposeOfValuation?: string;
  valuationRequestedBy?: string;
  suburbName?: string;
  caseNo?: string;
  typeOfLoan?: string;
  projectName?: string;
  borrowerName?: string;
  coBorrowerName?: string;
  propertyAddress?: string;
  pincode?: string;
  propertyOwner?: string;
  documentsSubmitted?: string;
  briefDescription?: string;
  typeOfProperty?: string;
  nameOfAccessRoad?: string;

  // Page 2: Surrounding Locality & Site Identification
  plotNoCtsNo?: string;
  classificationOfLocality?: string;
  distRailwayStation?: string;
  distBusStand?: string;
  distHospital?: string;
  modeOfTransport?: string;
  landTenure?: string;
  jurisdictionAuthority?: string;
  approvalsDrawings?: string;
  coopSocietyName?: string;

  // Boundary Details (As per Sale Deed)
  boundaryNorthDoc?: string;
  boundaryEastDoc?: string;
  boundaryWestDoc?: string;
  boundarySouthDoc?: string;

  // Boundary Details (Actual at Site)
  boundaryNorthSite?: string;
  boundaryEastSite?: string;
  boundaryWestSite?: string;
  boundarySouthSite?: string;

  // Verification & Checks
  unauthorizedPropertyList?: string;
  propertyIdentifiable?: string;
  propertyIdentifiedOnOwn?: string;
  accompaniedBy?: string;
  propertyDemarcated?: string;
  latitude?: string;
  longitude?: string;

  // Part II: Details of Structure and Specifications
  yearOfConstruction?: string;
  ageOfProperty?: string;
  estimatedFutureLife?: string;
  presentCondition?: string;
  immediateRepairsRequired?: string;
  typeOfConstruction?: string;
  permittedUse?: string;
  actualUse?: string;
  noOfFloors?: string;
  noOfLifts?: string;
  tanksPumps?: string;
  openSpaceFlooring?: string;
  compoundWallGate?: string;
  buildingElevation?: string;
  otherAmenities?: string;
  generalComments?: string;
  noOfFlatsEachFloor?: string;
  accBasement?: string;
  accGroundFloor?: string;
  accFirstFloor?: string;
  accSecondFloor?: string;

  // Part III: Details for Property Under Reference
  balconies?: string;
  wallsPlasterPaint?: string;
  doorsWindows?: string;
  typeOfFlooring?: string;
  toiletFlooringDado?: string;
  kitchenPlatformSink?: string;
  toiletsPlumbingFittings?: string;
  electricalInstallation?: string;
  riskOfDemolition?: string;
  mixedUseArea?: string;
  mixedUsePermitted?: string;
  occupiedBy?: string;
  selfOccupiedSince?: string;

  // Part IV: Assumptions & Valuation Basis
  drawingsApprovalsBasis?: string;
  plotAreaBasis?: string;
  marketRateVicinity?: string;

  // Part V: Valuation of Property
  areaBasementActual?: string;
  areaBasementPermissible?: string;
  areaGroundActual?: string;
  areaGroundPermissible?: string;
  areaFirstActual?: string;
  areaFirstPermissible?: string;
  areaSecondActual?: string;
  areaSecondPermissible?: string;
  areaThirdActual?: string;
  areaThirdPermissible?: string;
  totalActualArea?: string;
  totalPermissibleArea?: string;
  builtUpAreaSummary?: string;
  carpetAreaSummary?: string;
  landAreaAgreement?: string;
  adherenceByelaws?: string;
  deviationByelaws?: string;

  // Land & Building Valuation
  landArea?: string;
  landRate?: string;
  landValue?: string;
  bua100Desc?: string;
  bua100Rate?: string;
  bua100Value?: string;
  buaActualDesc?: string;
  buaActualRate?: string;
  buaActualValue?: string;
  totalValueOfBuilding?: string;
  forcedDistressValue?: string;

  // Stage of Construction
  stageOfConstructionDetails?: string;
  percentageCompletion?: string;
  percentageRecommended?: string;

  remarks?: string;

  // Part VI: Marketability
  marketabilitySale?: string;
  marketabilityLease?: string;

  // Part VII: Declaration & Signatures
  representativeName?: string;
  place?: string;

  // Attachments
  documentImages?: string[];
  documentImageNames?: string[];
  locationMapImages?: string[];
  propertyImages?: string[];
  propertyImageNames?: string[];
  projectCode?: string;
  [key: string]: any;
}

export class PDFDcbHlLapSmeRenderer extends PDFBankRenderer {
  private dcb: DCBHLLAPSMEFields;

  constructor(fields?: any, projectCode?: string) {
    super();
    this.dcb = fields || {};
    if (projectCode && !this.dcb.projectCode) {
      this.dcb.projectCode = projectCode;
    }
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    return await this.save();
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

  private draw2Col(label: string, value: string, boldVal = false, highlight = false) {
    const labelW = 210;
    const valW = CONTENT_W - labelW;
    this.drawKeyValueRow([
      {
        label,
        value: value || '-',
        labelWidth: labelW,
        valueWidth: valW,
        labelBold: true,
        bold: boldVal,
        highlight,
      },
    ]);
  }

  private async drawContent(): Promise<void> {
    // ── Main Header ─────────────────────────────────────────────────────────
    this.drawCenteredTitle('Valuation report', 14, true);
    this.advanceCursor(4);

    const refNoStr = `Ref. No.: ${this.dcb.caseNo || this.dcb.refNo || ''}`;
    const dateStr = `Dated: ${this.dcb.reportDate || ''}`;
    const halfW = CONTENT_W / 2;
    this.drawKeyValueRow([
      { label: refNoStr, value: '', labelWidth: halfW, valueWidth: 0, labelBold: true },
      { label: dateStr, value: '', labelWidth: halfW, valueWidth: 0, labelBold: true },
    ]);
    this.advanceCursor(6);

    // ── I. General Particulars ───────────────────────────────────────────────
    this.drawSectionHeader('I. GENERAL PARTICULARS (VALUATION REPORT)');
    this.draw2Col('1. Purpose of valuation', this.dcb.purposeOfValuation ?? '');
    this.draw2Col('2. Date of inspection and valuation', this.dcb.inspectionDate || '');
    this.draw2Col('3. Valuation requested by', this.dcb.valuationRequestedBy || 'DCB Bank Limited');
    this.draw2Col('4. Suburb name', this.dcb.suburbName || '-');
    this.draw2Col('5. Case no.', this.dcb.caseNo || '');
    this.draw2Col('6. Type of loan', this.dcb.typeOfLoan || '');
    this.draw2Col('7. Project name (if any)', this.dcb.projectName || '-');
    this.draw2Col('8. Name of the Borrower / Applicant', this.dcb.borrowerName || '', true);
    this.draw2Col('9. Name of the Co-Borrowers / Co applicant', this.dcb.coBorrowerName || '-');
    this.draw2Col('10. Property address', this.dcb.propertyAddress || '');
    this.draw2Col('11. Property Pincode', this.dcb.pincode || '');
    this.draw2Col('12. Property owner (as per doc.)', this.dcb.propertyOwner || '', true);
    this.draw2Col('13. Documents submitted', this.dcb.documentsSubmitted || '');
    this.draw2Col('14. Brief description of the property', this.dcb.briefDescription || '');
    this.draw2Col('15. Type of the property', this.dcb.typeOfProperty || '');
    this.draw2Col('16. Name of access road', this.dcb.nameOfAccessRoad || '');
    this.advanceCursor(8);

    // ── II. Locality & Site Identification ───────────────────────────────────
    this.drawSectionHeader('II. SURROUNDING LOCALITY & SITE IDENTIFICATION');
    this.draw2Col('17. S. No. , Plot No. and C.T.S. No.', this.dcb.plotNoCtsNo || '');
    this.draw2Col('18. Classification of locality', this.dcb.classificationOfLocality || '');
    this.draw2Col(
      '19. Proximity to civic amenities',
      `Railway station: ${this.dcb.distRailwayStation || '-'} | Bus stand: ${this.dcb.distBusStand || '-'} | Hospital: ${this.dcb.distHospital || '-'}`
    );
    this.draw2Col('20. Mode of transport to the property', this.dcb.modeOfTransport || '');
    this.draw2Col('21. Land freehold or leasehold', this.dcb.landTenure || 'Freehold');
    this.draw2Col('22. Jurisdiction / Local Municipal Body', this.dcb.jurisdictionAuthority || '');
    this.draw2Col('23. Approvals for drawings from authorities', this.dcb.approvalsDrawings || '');
    this.draw2Col('24. Name of Co-op Housing Society', this.dcb.coopSocietyName || '-');

    // 25. Boundaries Comparison Table
    this.advanceCursor(6);
    this.drawSubTitle('25. Boundary Details Comparison');
    const bHeaders = ['Direction', 'As per Sale Deed', 'Actual at Site'];
    const bColW = [90, (CONTENT_W - 90) / 2, (CONTENT_W - 90) / 2];
    const bRows = [
      ['North', this.dcb.boundaryNorthDoc || '-', this.dcb.boundaryNorthSite || '-'],
      ['East', this.dcb.boundaryEastDoc || '-', this.dcb.boundaryEastSite || '-'],
      ['West', this.dcb.boundaryWestDoc || '-', this.dcb.boundaryWestSite || '-'],
      ['South', this.dcb.boundarySouthDoc || '-', this.dcb.boundarySouthSite || '-'],
    ];
    this.drawTable(bHeaders, bRows, bColW);
    this.advanceCursor(6);

    this.draw2Col('26. Whether property in unauthorized list', this.dcb.unauthorizedPropertyList || '-');
    this.draw2Col('27. Property is easily identifiable', this.dcb.propertyIdentifiable || '');
    this.draw2Col('28. Whether property identified on own', this.dcb.propertyIdentifiedOnOwn || '');
    this.draw2Col('29. Representative accompanied with', this.dcb.accompaniedBy || '');
    this.draw2Col('30. Property is demarcated', this.dcb.propertyDemarcated || '');
    this.draw2Col(
      '31. Geo positioning (Latitude & Longitude)',
      this.dcb.latitude || this.dcb.longitude
        ? `Latitude: ${this.dcb.latitude || 'NA'}, Longitude: ${this.dcb.longitude || 'NA'}`
        : 'NA'
    );
    this.advanceCursor(8);

    // ── III. Structure and Specifications ────────────────────────────────────
    this.drawSectionHeader('III. DETAILS OF STRUCTURE AND SPECIFICATIONS (PART II)');
    this.draw2Col('1. Year of construction of building', formatYearsValue(this.dcb.yearOfConstruction || ''));
    this.draw2Col('2. Age of the property', formatYearsValue(this.dcb.ageOfProperty || ''));
    this.draw2Col('3. Estimated future life', formatYearsValue(this.dcb.estimatedFutureLife || ''));
    this.draw2Col('4. Present condition of building', this.dcb.presentCondition || '');
    this.draw2Col('5. Any immediate repairs required', this.dcb.immediateRepairsRequired || '');
    this.draw2Col('6. Type of construction', this.dcb.typeOfConstruction || '');
    this.draw2Col('7. Permitted use of the property', this.dcb.permittedUse || '');
    this.draw2Col('8. Actual use of the property', this.dcb.actualUse || '');
    this.draw2Col('9. No. of floors for building', this.dcb.noOfFloors || '');
    this.draw2Col('10. No. of lifts with capacity and type', this.dcb.noOfLifts || '');
    this.draw2Col('11. Type of underground/overhead tanks', this.dcb.tanksPumps || '-');
    this.draw2Col('12. Flooring in open spaces / stilts', this.dcb.openSpaceFlooring || '-');
    this.draw2Col('13. Compound wall and gated', this.dcb.compoundWallGate || '-');
    this.draw2Col('14. Building elevation', this.dcb.buildingElevation || '');
    this.draw2Col('15. Other amenities and special features', this.dcb.otherAmenities || '-');
    this.draw2Col('16. General comments on specifications', this.dcb.generalComments || '-');
    this.draw2Col('17. No. of floors', this.dcb.noOfFloors || '');
    this.draw2Col('18. No. of flats on each floor', this.dcb.noOfFlatsEachFloor || '-');
    this.draw2Col('19. G. Floor Accommodation', this.dcb.accGroundFloor || '');
    this.draw2Col('19. F. Floor Accommodation', this.dcb.accFirstFloor || '');
    this.advanceCursor(8);

    // ── IV. Property Under Reference ─────────────────────────────────────────
    this.drawSectionHeader('IV. DETAILS FOR THE PROPERTY UNDER REFERENCE (PART III)');
    this.draw2Col('1. Balconies to rooms separate or merged', this.dcb.balconies || '-');
    this.draw2Col('2. Walls, plaster and painting', this.dcb.wallsPlasterPaint || '');
    this.draw2Col('3. Doors and windows', this.dcb.doorsWindows || '-');
    this.draw2Col('4. Type of flooring', this.dcb.typeOfFlooring || '');
    this.draw2Col('5. Flooring in toilets / W.C. / bath, dado', this.dcb.toiletFlooringDado || '');
    this.draw2Col('6. Kitchen platform type and sink', this.dcb.kitchenPlatformSink || '');
    this.draw2Col('7. Toilets plumbing lines and sanitary fittings', this.dcb.toiletsPlumbingFittings || '');
    this.draw2Col('8. Electrical installation & concealed wiring', this.dcb.electricalInstallation || '');
    this.draw2Col('9. Risk of demolition (Valuers views)', this.dcb.riskOfDemolition || 'Low');
    this.draw2Col('10. Mixed use area details (if any)', this.dcb.mixedUseArea || '-');
    this.draw2Col('11. Mixed use permitted or unauthorized', this.dcb.mixedUsePermitted || '-');
    this.draw2Col('12. Property currently occupied by', this.dcb.occupiedBy || '');
    this.draw2Col('13. If self-occupied, then since when', this.dcb.selfOccupiedSince || '-');
    this.advanceCursor(8);

    // ── V. Assumptions & Valuation Basis ─────────────────────────────────────
    this.drawSectionHeader('V. ASSUMPTIONS, DATA AVAILABLE AND BASIS (PART IV)');
    this.draw2Col('1. Drawings and approvals', this.dcb.drawingsApprovalsBasis || this.dcb.approvalsDrawings || '');
    this.draw2Col('2. Plot area', formatAreaValue(this.dcb.plotAreaBasis || this.dcb.landArea || '', 'Sq.ft.'));
    this.draw2Col('3. Age of the property', formatYearsValue(this.dcb.ageOfProperty || ''));
    this.draw2Col('4. Estimated future Life', formatYearsValue(this.dcb.estimatedFutureLife || ''));
    this.draw2Col('5. Present condition of property and structure', this.dcb.presentCondition || '');
    this.draw2Col('6. Comments on specifications and amenities', this.dcb.generalComments || '-');
    this.draw2Col('7. Market rates of land in vicinity', this.dcb.marketRateVicinity || '');
    this.advanceCursor(8);

    // ── VI. Valuation of Property ───────────────────────────────────────────
    this.drawSectionHeader('VI. VALUATION OF THE PROPERTY (PART V)');
    this.drawSubTitle('(a) Area of Property (Permitted as per FSI / Byelaws vs Actual)');

    const fHeaders = ['Floor', 'Actual Area (approx.)', 'Permissible Area (as per byelaws/plan)'];
    const fColW = [140, (CONTENT_W - 140) / 2, (CONTENT_W - 140) / 2];
    const fRows = [
      ['Ground Floor', formatAreaValue(this.dcb.areaGroundActual, 'Sq.ft.', '-'), formatAreaValue(this.dcb.areaGroundPermissible, 'Sq.ft.', '-')],
      ['First Floor', formatAreaValue(this.dcb.areaFirstActual, 'Sq.ft.', '-'), formatAreaValue(this.dcb.areaFirstPermissible, 'Sq.ft.', '-')],
      ['TOTAL', formatAreaValue(this.dcb.totalActualArea, 'Sq.ft.', '-'), formatAreaValue(this.dcb.totalPermissibleArea, 'Sq.ft.', '-')],
    ];
    this.drawTable(fHeaders, fRows, fColW);
    this.advanceCursor(6);

    this.draw2Col('Built up / Saleable area', formatAreaValue(this.dcb.builtUpAreaSummary || '', 'Sq.ft.'));
    this.draw2Col('Carpet area (approx.)', formatAreaValue(this.dcb.carpetAreaSummary || '', 'Sq.ft.'));
    this.draw2Col('Adherence to building byelaws / FSI', this.dcb.adherenceByelaws || '');
    this.draw2Col('Deviation from building byelaws (if any)', this.dcb.deviationByelaws || '');
    this.advanceCursor(8);

    // Land and Building Valuation Grid
    this.drawSubTitle('(i) For Land & Building (Valuation Computation)');
    const vHeaders = ['Item', 'Description / Extent', 'Rate Adopted', 'Value (INR)'];
    const vColW = [35, 175, 120, CONTENT_W - 330];

    const isNAVal = (v: any) => /^n\/?a$/i.test(String(v ?? '').trim());
    const rawLandArea = String(this.dcb.landArea ?? '').trim();
    const rawLandRate = String(this.dcb.landRate ?? '').trim();
    const rawBuaRate = String(this.dcb.bua100Rate ?? '').trim();
    const rawPctComp = String(this.dcb.percentageCompletion ?? '').trim();

    const isLandNA = isNAVal(rawLandArea) || isNAVal(rawLandRate);
    const isBuaNA = isNAVal(rawBuaRate) || isNAVal(rawPctComp);
    const isAllNA = isLandNA && isBuaNA;

    const landAreaNum = isLandNA ? 0 : parseSafeFloat(rawLandArea, 0);
    const landRateNum = isLandNA ? 0 : parseSafeFloat(rawLandRate, 0);
    const landValNum = isLandNA ? 0 : multiplyExactDecimals(landAreaNum, landRateNum);

    const bua100RateNum = isBuaNA ? 0 : parseSafeFloat(rawBuaRate, 0);
    const rawBuaPerm = String(this.dcb.totalPermissibleArea ?? this.dcb.builtUpAreaSummary ?? this.dcb.totalActualArea ?? '').trim();
    const buaPermNum = isBuaNA || isNAVal(rawBuaPerm) ? 0 : parseSafeFloat(rawBuaPerm, 0);
    const bua100ValNum = isBuaNA ? 0 : multiplyExactDecimals(buaPermNum, bua100RateNum);

    const completionPct = isBuaNA ? 0 : parseSafeFloat(rawPctComp, 0) / 100;
    const buaActualRateNum = isBuaNA ? 0 : bua100RateNum * completionPct;
    const buaActualValNum = isBuaNA ? 0 : Math.round(buaPermNum * buaActualRateNum);

    const totalValNum = sumDecimals([landValNum, buaActualValNum]);
    const distressPctStr = String((this.dcb as any).forcedDistressPct ?? '80').trim() || '80';
    const distressPctNum = Math.min(100, parseSafeFloat(distressPctStr, 80));
    const distressValNum = Math.round(totalValNum * (distressPctNum / 100));

    const vRows = [
      ['A', isLandNA ? `Land Area (${isNAVal(rawLandArea) ? 'NA' : `${formatIndianCurrency(landAreaNum)} Sq.ft.`})` : `Land Area (${formatIndianCurrency(landAreaNum)} Sq.ft.)`, isNAVal(rawLandRate) ? 'NA' : `Rs. ${formatIndianCurrency(landRateNum)}/-`, isLandNA ? 'NA' : `Rs. ${formatIndianCurrency(landValNum)}/-`],
      ['B', `BUA @ 100% completion (${buaPermNum > 0 ? `${formatIndianCurrency(buaPermNum)} Sq.ft.` : 'NA'})`, isNAVal(rawBuaRate) ? 'NA' : `Rs. ${formatIndianCurrency(bua100RateNum)}/-`, isBuaNA ? 'NA' : `Rs. ${formatIndianCurrency(bua100ValNum)}/-`],
      ['C', isBuaNA ? 'BUA as on date' : `BUA as on date (${(completionPct * 100).toFixed(0)}% completion)`, isBuaNA ? 'NA' : `Rs. ${formatIndianCurrency(buaActualRateNum)}/-`, isBuaNA ? 'NA' : `Rs. ${formatIndianCurrency(buaActualValNum)}/-`],
      ['D', 'Total Value of Building (A + C) As on Date', 'Composite Valuation', isAllNA ? 'NA' : `Rs. ${formatIndianCurrency(totalValNum)}/-`],
      ['-', `Forced / Distress Sale Value (${distressPctStr}%)`, 'Distress Benchmark', isAllNA ? 'NA' : `Rs. ${formatIndianCurrency(distressValNum)}/-`],
    ];
    this.drawTable(vHeaders, vRows, vColW, [3, 4]);
    this.advanceCursor(8);

    // Stage of Construction & Summary
    this.drawSubTitle('Stage of Construction & Final Valuation Summary');
    this.draw2Col('Details of Stage of Construction', this.dcb.stageOfConstructionDetails || '-');
    this.draw2Col('Percentage of completion (%)', isNAVal(rawPctComp) ? 'NA' : (this.dcb.percentageCompletion ? `${this.dcb.percentageCompletion}%` : '-'));
    this.draw2Col('Percentage Recommended', this.dcb.percentageRecommended ? `${this.dcb.percentageRecommended}%` : '-');
    this.draw2Col('Total Fair Market Value', isAllNA ? 'NA' : `Rs. ${formatIndianCurrency(totalValNum)}/- (${rupeesInWords(totalValNum)})`, true, true);
    this.draw2Col(`Forced / Distress Sale Value (${distressPctStr}%)`, isAllNA ? 'NA' : `Rs. ${formatIndianCurrency(distressValNum)}/- (${rupeesInWords(distressValNum)})`, true);
    this.advanceCursor(8);

    if (this.dcb.remarks) {
      this.drawRemarksBox('Remarks (If any)', this.dcb.remarks);
      this.advanceCursor(6);
    }

    // ── VII. Marketability & Declaration ─────────────────────────────────────
    this.drawSectionHeader('VII. MARKETABILITY & DECLARATION (PARTS VI & VII)');
    this.draw2Col('1. Marketability For Sale', this.dcb.marketabilitySale || 'Good');
    this.draw2Col('2. Marketability For Lease - Estimated Rental', this.dcb.marketabilityLease || 'Good');
    this.advanceCursor(8);

    this.drawSubTitle('Declaration');
    const declStatements = [
      '1. I have no direct or indirect interest in the property valued.',
      '2. Information furnished in the report is true and correct to the best of my knowledge and belief.',
      '3. Ownership papers / Sale deed may please be verified at your end to ascertain the right title & areas.',
      '4. Fair market value indicated in the report is an opinion of the value prevailing on the date of the said report and is based on market feedback on values of similar properties. Client is free to obtain other independent opinions on the same. Fair, market value of such properties / localities may increase or decrease, depending on the future market conditions & scenarios. Report does not certify or confirm any ownership or title of the property that has been valued.',
      '5. No structural survey was conducted by us.',
      '6. Validity of this report is for 90 days from date.',
      `7. I have deputed my representative ${this.dcb.representativeName ? `Mr. ${this.dcb.representativeName} ` : ''}to inspect the property${this.dcb.inspectionDate ? `, who has personally inspected the property on ${this.dcb.inspectionDate}` : ''}.`,
    ];

    for (const stmt of declStatements) {
      this.drawRemarksBox('', stmt, false);
      this.advanceCursor(2);
    }
    this.advanceCursor(10);

    // Signature Block
    this.checkPageBreak(50);
    const startY = this.pdfY(this.cursorY);
    const placeStr = `Place: ${this.dcb.place || 'Bhubaneswar'}`;
    const dateStr2 = `Date: ${this.dcb.reportDate || this.dcb.inspectionDate || ''}`;

    this.page.drawText(placeStr, {
      x: MARGIN_L,
      y: startY - FONT_SIZE,
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    this.page.drawText(dateStr2, {
      x: MARGIN_L,
      y: startY - (FONT_SIZE * 2.2),
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    const rightText1 = 'for S MOHANTY ASSOCIATES';
    const tw1 = this.fontBold.widthOfTextAtSize(rightText1, FONT_SIZE);
    this.page.drawText(rightText1, {
      x: MARGIN_L + CONTENT_W - tw1,
      y: startY - FONT_SIZE,
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    const rightText2 = '(AUTHORIZED SIGNATORY)';
    const tw2 = this.fontRegular.widthOfTextAtSize(rightText2, FONT_SIZE - 1);
    this.page.drawText(rightText2, {
      x: MARGIN_L + CONTENT_W - tw2,
      y: startY - (FONT_SIZE * 2.2),
      size: FONT_SIZE - 1,
      font: this.fontRegular,
      color: rgb(0.2, 0.2, 0.2),
    });

    this.advanceCursor(40);

    // ── Attachments: Documents, Maps, Photographs ────────────────────────────
    await this.drawAttachmentPages();
  }

  private drawSubTitle(title: string) {
    this.checkPageBreak(18);
    const y = this.pdfY(this.cursorY);
    this.page.drawText(title, {
      x: MARGIN_L,
      y: y - 10,
      size: 9.5,
      font: this.fontBold,
      color: rgb(0.12, 0.22, 0.4),
    });
    this.advanceCursor(16);
  }

  private async drawAttachmentPages(): Promise<void> {
    // 1. Documents
    const docs = this.dcb.documentImages || [];
    const docNames = this.dcb.documentImageNames || [];
    if (docs.length > 0) {
      this.addNewPage();
      this.drawSectionHeader('ANNEXURE: VERIFIED PROPERTY DOCUMENTS');
      for (let i = 0; i < docs.length; i++) {
        const bytes = await fetchBytes(docs[i]);
        if (bytes) {
          await this.drawImageSection(bytes, docNames[i] || `Document ${i + 1}`, 220);
        }
      }
    }

    // 2. Maps (per category)
    await this.drawCategorizedMaps(this.dcb, { forceNewPageFirst: true });

    // 3. Photographs
    const photos = this.dcb.propertyImages || [];
    const photoNames = this.dcb.propertyImageNames || [];
    if (photos.length > 0) {
      const photoObjects: { bytes: Uint8Array; label?: string }[] = [];
      for (let i = 0; i < photos.length; i++) {
        const bytes = await fetchBytes(photos[i]);
        if (bytes) {
          photoObjects.push({
            bytes,
            label: photoNames[i] || `Photo ${i + 1}`,
          });
        }
      }
      if (photoObjects.length > 0) {
        await this.drawPhotoGrid(photoObjects, 'ANNEXURE: PROPERTY PHOTOGRAPHS (ACTUAL SITE INSPECTION)', 180, true);
      }
    }
  }
}

export default PDFDcbHlLapSmeRenderer;
