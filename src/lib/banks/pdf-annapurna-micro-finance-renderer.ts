/**
 * pdf-annapurna-micro-finance-renderer.ts — Dedicated PDF renderer for Annapurna Micro Finance Ltd.
 *
 * Strictly adheres to standard Bank Report typography, font shapes, styles, and sizes from PDFBankRenderer:
 * - Font Shape: Times-Roman, Times-Bold, Times-Italic (StandardFonts.TimesRoman family)
 * - Font Sizes:
 *   • Titles & Main Headers: FONT_SIZE_TITLE (14pt Bold)
 *   • Section Headers: FONT_SIZE_HEADER (14pt Bold Uppercase)
 *   • Tables & Key-Value Body: FONT_SIZE (12pt Bold labels / Regular values)
 *   • Dense Data Grids: FONT_SIZE_SMALL (10.5-12pt)
 *   • Captions & Notes: FONT_SIZE_CAPTION (10pt Italic)
 * - Styling & Color Definitions:
 *   • Section Header Banners: #DDE9F6 at 50% opacity with BORDER_W (0.5pt) solid black border
 *   • Table & Field Labels: #DBE6F0 at 50% opacity with BORDER_W (0.5pt) solid black border
 *   • Highlighted Values & Totals: #FEF9E7 at 50% opacity with BORDER_W (0.5pt) solid black border
 *   • Cell Padding: CELL_PAD_X (4pt), CELL_PAD_Y (3pt)
 *   • Margins: MARGIN_T = 108pt (clearing letterhead header), MARGIN_B = 80pt, CONTENT_W = 487.28pt
 */

import { rgb } from 'pdf-lib';
import {
  PDFBankRenderer,
  PAGE_W,
  PAGE_H,
  MARGIN_T,
  MARGIN_B,
  MARGIN_L,
  MARGIN_R,
  CONTENT_W,
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
  FONT_SIZE_SMALL,
  FONT_SIZE_CAPTION,
  LINE_HEIGHT,
  BORDER_W,
  LBL_BG,
  OPT_BG,
  VAL_BG,
  BG_OPACITY,
  hexToRgb,
  formatReportDate,
} from '../pdf-bank-renderer';
import { formatAssignedEngineers } from '@/app/portal/reports/[projectId]/banks/BaseBankReportComponents';
import {
  formatYearsValue,
  formatRupeesValue,
  formatAreaValue,
  formatRatePerUnitValue,
} from '../bank-input-constraints';

export interface AnnapurnaMicroFinanceReportFields {
  // Application Details
  refNo?: string;
  reportDate?: string;
  fileNo?: string;
  dateOfVisit?: string;
  applicantName?: string;
  contactPerson?: string;
  loanType?: string;
  personMetOnSite?: string;
  propertyOwner?: string;
  ownerName?: string;
  documentsProvided?: string;

  // Location Details
  addressAsPerSite?: string;
  propertyAddressSite?: string;
  locality?: string;
  landmarkNearBy?: string;
  landmark?: string;
  distanceFromBranch?: string;
  latitude?: string;
  longitude?: string;
  latLong?: string;
  addressAsPerLegal?: string;
  propertyAddressLegal?: string;
  floorNo?: string;
  propertyState?: string;
  propertyCity?: string;
  propertyPincode?: string;
  pincode?: string;
  addressMatching?: string;
  jurisdiction?: string;
  holdingType?: string;
  marketability?: string;
  propertyOccupiedBy?: string;
  occupiedBy?: string;
  propertyTypeCategory?: string;
  propertyType?: string;
  occupancyStatus?: string;

  // Schedule of Property (4-side comparison)
  northLegal?: string;
  northSite?: string;
  northSketch?: string;
  eastLegal?: string;
  eastSite?: string;
  eastSketch?: string;
  westLegal?: string;
  westSite?: string;
  westSketch?: string;
  southLegal?: string;
  southSite?: string;
  southSketch?: string;
  boundariesMatching?: string;
  propertyIdentified?: string;
  approachRoadSize?: string;

  // NDMA Parameters
  natureOfBuilding?: string;
  planAspectRatio?: string;
  structureType?: string;
  projectedParts?: string;
  masonryType?: string;
  expansionJoints?: string;
  roofType?: string;
  steelGrade?: string;
  mortarType?: string;
  concreteGrade?: string;
  environmentExposure?: string;
  footingType?: string;
  seismicZone?: string;
  soilLiquefiable?: string;
  coastalRegulatoryZone?: string;
  soilSlopeVulnerable?: string;
  floodProneArea?: string;
  groundSlopeMoreThan20?: string;

  // Approved Plan Details
  fireExit?: string;
  sanctionedPlanProvided?: string;
  layoutPlanNo?: string;
  constructionPlanNo?: string;
  dateOfSanction?: string;
  planValidity?: string;
  approvingAuthority?: string;
  approvedUsages?: string;
  numberOfFloorsInBuilding?: string;

  // Technical Details
  currentOccupant?: string;
  separateAccess?: string;
  accommodationDetails?: string;

  // Plot Area Details
  eastDocs?: string;
  eastSiteMeas?: string;
  eastPlan?: string;
  westDocs?: string;
  westSiteMeas?: string;
  westPlan?: string;
  northDocs?: string;
  northSiteMeas?: string;
  northPlan?: string;
  southDocs?: string;
  southSiteMeas?: string;
  southPlan?: string;
  landAreaDocs?: string;
  landAreaSite?: string;
  landAreaPlan?: string;

  // BAU Area Details
  bauFloors?: {
    floor: string;
    rooms: string;
    kitchens: string;
    bathrooms: string;
    sanctionedUsage: string;
    actualUsage: string;
  }[];

  // FSI & Demolition Details
  permissibleAreaPlan?: string;
  landComponent?: string;
  permissibleFsi?: string;
  permissibleConstructionFsi?: string;
  actualConstructionBua?: string;
  considerConstructionBua?: string;
  riskOfDemolition?: string;
  propertyStatus?: string;
  isCompleted?: string;
  completedPct?: string;
  recommendedPct?: string;
  currentAge?: string;
  residualAge?: string;

  // Valuation Details
  landAreaSqft?: string;
  landRateSqft?: string;
  landTotalValue?: string;
  buaAreaSqft?: string;
  buaRateSqft?: string;
  buaTotalValue?: string;
  marketValue?: string;
  distressedPct?: string;
  distressedValue?: string;
  govtRate?: string;
  inDemolitionList?: string;
  inNegativeArea?: string;
  remarks?: string;

  // Additional Checks
  approachRoadType?: string;
  developmentSurroundingArea?: string;
  distanceFromCityCentre?: string;
  distanceFromCorporationLimits?: string;
  electricity?: string;
  electricityDistributor?: string;
  waterSupply?: string;
  waterDistributor?: string;
  sewerProvision?: string;
  sewerLineConnected?: string;
  demolitionThreat?: string;

  // Declaration
  declarationSiteEngineer?: string;
  declarationInspectionDate?: string;
  declarationDate?: string;
  place?: string;
  assignedEngineers?: { name: string; designation?: string; role?: string }[];

  // Photos, Documents & Maps
  propertyImages?: string[];
  propertyImageNames?: string[];
  documentImages?: string[];
  documentImageNames?: string[];
  locationMapImage?: string;
  locationMapImages?: string[];
  mouzaMapImage?: string;
  mouzaMapImages?: string[];
  sketchMapImages?: string[];
  cadastralMapImage?: string;
  cadastralMapImages?: string[];

  // Annexures
  annexures?: any[];

  [key: string]: any;
}
export type AnnapurnaMicroReportFields = AnnapurnaMicroFinanceReportFields;

export class PDFAnnapurnaMicroFinanceRenderer extends PDFBankRenderer {
  /**
   * Draw a styled rectangular cell adhering to base bank definitions:
   * - Times-Bold for labels/headers, Times-Roman for regular values, Times-Italic for captions
   * - 50% opacity #DBE6F0 for labels, #DDE9F6 for table headers, #FEF9E7 for highlighted totals
   * - Standard 0.5pt black border, standard 4pt horizontal / 3pt vertical padding
   */
  drawCleanCell(
    x: number,
    y: number,
    w: number,
    h: number,
    text: string,
    options: {
      bold?: boolean;
      italic?: boolean;
      fontSize?: number;
      align?: 'left' | 'center' | 'right' | 'justify';
      vAlign?: 'top' | 'middle';
      bg?: string;
      opacity?: number;
      highlight?: boolean;
      isHeader?: boolean;
      isLabel?: boolean;
    } = {}
  ): void {
    const fontSize = options.fontSize || FONT_SIZE;
    const font = options.italic
      ? this.fontItalic
      : (options.bold || options.isHeader || options.isLabel || options.highlight)
      ? this.fontBold
      : this.fontRegular;
    const vAlign = options.vAlign || 'middle';
    const align = options.align || 'left';

    let bgColor: string | null = options.bg || null;
    if (!bgColor) {
      if (options.isHeader) bgColor = OPT_BG;
      else if (options.isLabel) bgColor = LBL_BG;
      else if (options.highlight) bgColor = VAL_BG;
    }

    const rectOpts: any = {
      x,
      y: y - h,
      width: w,
      height: h,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    };

    if (bgColor) {
      rectOpts.color = hexToRgb(bgColor);
      rectOpts.opacity = options.opacity !== undefined ? options.opacity : BG_OPACITY;
    }

    this.page.drawRectangle(rectOpts);

    const cleanText = this.sanitizeText(text);
    if (!cleanText) return;

    const padX = 4;
    const padY = 3;
    const maxTextW = Math.max(10, w - padX * 2);
    const isBoldText = !!(options.bold || options.isHeader || options.isLabel || options.highlight);
    const items = this.wrapTextWithParagraphs(cleanText, maxTextW, fontSize, isBoldText, !!options.italic);
    const lineH = fontSize * LINE_HEIGHT;
    const totalTextH = items.length * lineH;

    let startY: number;
    if (vAlign === 'middle' && h >= totalTextH + padY * 2) {
      startY = (y - h / 2) + (totalTextH / 2) - (fontSize * 0.82);
    } else {
      startY = y - padY - (fontSize * 0.82);
    }

    for (const { line, isParaEnd } of items) {
      if (align === 'justify' && !isParaEnd) {
        const lineTopY = PAGE_H - MARGIN_T - startY - fontSize * 0.8;
        this.drawJustifiedTextLine(line, x + padX, lineTopY, maxTextW, {
          fontSize,
          bold: isBoldText,
          italic: !!options.italic,
        });
        startY -= lineH;
        continue;
      }

      let lineX = x + padX;
      if (align === 'center') {
        const tw = font.widthOfTextAtSize(line, fontSize);
        lineX = x + (w - tw) / 2;
      } else if (align === 'right') {
        const tw = font.widthOfTextAtSize(line, fontSize);
        lineX = x + w - padX - tw;
      }

      this.page.drawText(line, {
        x: Math.max(x + 1, lineX),
        y: startY,
        size: fontSize,
        font,
        color: rgb(0, 0, 0),
      });

      startY -= lineH;
    }
  }

  /**
   * Draw a row of cells whose height dynamically accommodates the maximum wrapped line height,
   * automatically checking page breaks to prevent overflowing bottom margin.
   */
  drawCleanRow(
    cols: {
      text: string;
      width: number;
      bold?: boolean;
      italic?: boolean;
      fontSize?: number;
      align?: 'left' | 'center' | 'right' | 'justify';
      vAlign?: 'top' | 'middle';
      bg?: string;
      highlight?: boolean;
      isHeader?: boolean;
      isLabel?: boolean;
    }[],
    minH: number = 20,
    rowPad: number = 6
  ): number {
    let maxLines = 1;
    for (const col of cols) {
      const fs = col.fontSize || FONT_SIZE;
      const isBold = !!(col.bold || col.isHeader || col.isLabel || col.highlight);
      const lines = this.wrapText(this.sanitizeText(col.text), Math.max(10, col.width - 8), fs, isBold);
      if (lines.length > maxLines) {
        maxLines = lines.length;
      }
    }

    const maxFs = Math.max(...cols.map(c => c.fontSize || FONT_SIZE));
    const rowH = Math.max(minH, maxLines * maxFs * LINE_HEIGHT + rowPad);
    this.checkPageBreak(rowH);

    const y = this.pdfY(this.cursorY);
    let curX = MARGIN_L;

    for (const col of cols) {
      this.drawCleanCell(curX, y, col.width, rowH, col.text, col);
      curX += col.width;
    }

    this.cursorY += rowH;
    return rowH;
  }

  /**
   * Introduce a line break before a section or table to prevent joining sections directly,
   * while dynamically checking if the section fits to eliminate wasted page space.
   */
  startSection(neededHeight: number = 50, gap: number = 12): void {
    this.checkPageBreak(neededHeight + gap);
    if (this.cursorY > 0) {
      this.cursorY += gap;
    }
  }

  /**
   * Main PDF Generation orchestration for Annapurna Micro Finance Ltd
   */
  async generateAnnapurnaReport(
    fields: AnnapurnaMicroReportFields,
    images: {
      documents?: { bytes: Uint8Array; caption?: string }[];
      photos: { bytes: Uint8Array; label?: string }[];
      locationMaps: Uint8Array[];
      mouzaMaps: Uint8Array[];
      sketchMaps: Uint8Array[];
      cadastralMaps: Uint8Array[];
      bdaMaps?: Uint8Array[];
    }
  ): Promise<Uint8Array> {
    const landAreaDisplay = fields.landAreaSqft || fields.landAreaSite || fields.landAreaDocs || '';

    // ══════════════════════════════════════════════════════════════════════
    // PAGE 1: Header + Application Details + Location Details (Part 1)
    // ══════════════════════════════════════════════════════════════════════

    // 1. Ref No & Date (Times-Bold, 12pt)
    const yHead = this.pdfY(this.cursorY);
    const fontB = this.fontBold;
    const refText = `Ref No: ${this.sanitizeText(fields.refNo || '')}`;
    this.page.drawText(refText, {
      x: MARGIN_L,
      y: yHead - FONT_SIZE,
      size: FONT_SIZE,
      font: fontB,
      color: rgb(0, 0, 0),
    });

    const dateVal = formatReportDate(fields.reportDate || fields.dateOfVisit, '');
    const dateText = dateVal ? `Date: ${this.sanitizeText(dateVal)}` : '';
    const dateW = fontB.widthOfTextAtSize(dateText, FONT_SIZE);
    this.page.drawText(dateText, {
      x: MARGIN_L + CONTENT_W - dateW,
      y: yHead - FONT_SIZE,
      size: FONT_SIZE,
      font: fontB,
      color: rgb(0, 0, 0),
    });
    this.cursorY += FONT_SIZE + 10;

    // 2. Main Title Banner (Standard 14pt Bold Banner in #DBE6F0)
    this.drawMainHeader('VALUATION REPORT');

    // 3. Application Details Section (14pt Bold Banner in #DDE9F6)
    this.drawSectionHeader('Application Details');

    // 4. Application Details Table (width = CONTENT_W = 487.28pt, 12pt typography)
    const appCol1 = 125;
    const appCol2 = 120;
    const appCol3 = 120;
    const appCol4 = CONTENT_W - (appCol1 + appCol2 + appCol3);

    this.drawCleanRow([
      { text: 'File No. / LAN No. / Lead No.', width: appCol1, isLabel: true },
      { text: fields.fileNo || '-', width: appCol2 },
      { text: 'Date of Visit', width: appCol3, isLabel: true },
      { text: formatReportDate(fields.dateOfVisit, '-'), width: appCol4 },
    ]);
    this.drawCleanRow([
      { text: 'Name of Applicant & No.', width: appCol1, isLabel: true },
      { text: fields.applicantName || '-', width: appCol2 },
      { text: 'Contact Person Name & No.', width: appCol3, isLabel: true },
      { text: fields.contactPerson || '-', width: appCol4 },
    ]);
    this.drawCleanRow([
      { text: 'Loan Type (HL/LAP/BT)', width: appCol1, isLabel: true },
      { text: fields.loanType || 'LAP', width: appCol2 },
      { text: 'Person Met on Site & Contact number', width: appCol3, isLabel: true },
      { text: fields.personMetOnSite || fields.contactPerson || '-', width: appCol4 },
    ]);
    this.drawCleanRow([
      { text: 'Name of Property Owner as per Legal Document & No.', width: appCol1 + appCol2, isLabel: true },
      { text: fields.ownerName || fields.propertyOwner || '-', width: appCol3 + appCol4 },
    ]);
    this.drawCleanRow([
      { text: 'Documents Provided', width: appCol1, isLabel: true },
      { text: fields.documentsProvided || 'COPY OF Sale deed, ROR & Sketch map', width: appCol2 + appCol3 + appCol4 },
    ]);

    // 5. Location Details Section (Exactly matches reference layout with dynamic height)
    this.startSection(100);
    this.drawSectionHeader('Location Details', false);

    const locSideW = 135;
    const locSubW = CONTENT_W - locSideW;
    const subCol1 = 110;
    const subCol2 = 65;
    const subCol3 = 95;
    const subCol4 = locSubW - (subCol1 + subCol2 + subCol3); // 82.28
    const subColFull = locSubW - subCol1; // 242.28

    const calcSubH = (items: { text: string; width: number; isLabel?: boolean }[], minH = 22): number => {
      let maxLines = 1;
      for (const it of items) {
        const lines = this.wrapText(this.sanitizeText(it.text), Math.max(10, it.width - 8), FONT_SIZE, !!it.isLabel);
        if (lines.length > maxLines) maxLines = lines.length;
      }
      return Math.max(minH, maxLines * FONT_SIZE * LINE_HEIGHT + 8);
    };

    // Block 1: Address as per Site
    const addrText = fields.propertyAddressSite || fields.addressAsPerSite || '-';
    const latLongVal = fields.latLong
      ? fields.latLong
      : (fields.latitude && fields.longitude)
      ? `Lat:- ${fields.latitude} Long:- ${fields.longitude}`
      : (fields.latitude || fields.longitude || 'NA');

    // In Block 1, "Address as per Site:" has NO outer sidebar cell on the left.
    // Row 1: Address as per Site (width = 135) and addrText (width = CONTENT_W - 135)
    // Row 2 & Row 3: 4 columns across CONTENT_W matching template
    const b1W1 = locSideW; // 135 pt
    const b1W2 = subCol1; // 110 pt (aligns with lower Block 2 Address of Property column)
    const b1W3 = 115;
    const b1W4 = CONTENT_W - (b1W1 + b1W2 + b1W3); // 127.28 pt

    // Row 1: Address as per Site
    this.drawCleanRow([
      { text: 'Address as per Site:', width: b1W1, isLabel: true },
      { text: addrText, width: CONTENT_W - b1W1 },
    ], 22, 6);

    // Row 2: Locality & Landmark
    this.drawCleanRow([
      { text: 'Locality (Urban, semi Urban, Rural)', width: b1W1, isLabel: true },
      { text: fields.locality || 'RURAL', width: b1W2, align: 'center' },
      { text: 'Landmark Near By', width: b1W3, isLabel: true },
      { text: fields.landmark || fields.landmarkNearBy || '-', width: b1W4 },
    ], 22, 6);

    // Row 3: Distance from branch & Lat/Long
    this.drawCleanRow([
      { text: 'Distance from Branch in km', width: b1W1, isLabel: true },
      { text: fields.distanceFromBranch || '-', width: b1W2, align: 'center' },
      { text: 'LAT/LONG', width: b1W3, isLabel: true },
      { text: latLongVal, width: b1W4 },
    ], 22, 6);

    // Block 2: Legal Address of the Property (unbroken single cell spanning all 5 sub-rows)
    const legalAddrText = fields.propertyAddressLegal || fields.addressAsPerLegal || addrText;
    const subLegalH1 = calcSubH([
      { text: 'Address of Property as per Legal', width: subCol1, isLabel: true },
      { text: legalAddrText, width: subColFull },
    ]);
    const subLegalH2 = calcSubH([
      { text: 'Floor No. of Property', width: subCol1, isLabel: true },
      { text: fields.floorNo || '-', width: subColFull },
    ]);
    const subLegalH3 = calcSubH([
      { text: 'Property State', width: subCol1, isLabel: true },
      { text: fields.propertyState || '', width: subColFull },
    ]);
    const subLegalH4 = calcSubH([
      { text: 'Property City', width: subCol1, isLabel: true },
      { text: fields.propertyCity || '-', width: subColFull },
    ]);
    const subLegalH5 = calcSubH([
      { text: 'Property Pincode', width: subCol1, isLabel: true },
      { text: fields.propertyPincode || fields.pincode || '-', width: subColFull },
    ]);
    const totalBlock2H = subLegalH1 + subLegalH2 + subLegalH3 + subLegalH4 + subLegalH5;

    this.checkPageBreak(totalBlock2H);
    let curY = this.pdfY(this.cursorY);

    this.drawCleanCell(MARGIN_L, curY, locSideW, totalBlock2H, 'Legal Address of the Property:\n(As per Title Deed)', { isLabel: true, align: 'center', vAlign: 'middle' });

    // Sub-row 1: Address as per Legal
    this.drawCleanCell(MARGIN_L + locSideW, curY, subCol1, subLegalH1, 'Address of Property as per Legal', { isLabel: true });
    this.drawCleanCell(MARGIN_L + locSideW + subCol1, curY, subColFull, subLegalH1, legalAddrText);

    // Sub-row 2: Floor No.
    const topL2 = curY - subLegalH1;
    this.drawCleanCell(MARGIN_L + locSideW, topL2, subCol1, subLegalH2, 'Floor No. of Property', { isLabel: true });
    this.drawCleanCell(MARGIN_L + locSideW + subCol1, topL2, subColFull, subLegalH2, fields.floorNo || '-');

    // Sub-row 3: Property State
    const topL3 = curY - subLegalH1 - subLegalH2;
    this.drawCleanCell(MARGIN_L + locSideW, topL3, subCol1, subLegalH3, 'Property State', { isLabel: true });
    this.drawCleanCell(MARGIN_L + locSideW + subCol1, topL3, subColFull, subLegalH3, fields.propertyState || '');

    // Sub-row 4: Property City
    const topL4 = curY - subLegalH1 - subLegalH2 - subLegalH3;
    this.drawCleanCell(MARGIN_L + locSideW, topL4, subCol1, subLegalH4, 'Property City', { isLabel: true });
    this.drawCleanCell(MARGIN_L + locSideW + subCol1, topL4, subColFull, subLegalH4, fields.propertyCity || '-');

    // Sub-row 5: Property Pincode
    const topL5 = curY - subLegalH1 - subLegalH2 - subLegalH3 - subLegalH4;
    this.drawCleanCell(MARGIN_L + locSideW, topL5, subCol1, subLegalH5, 'Property Pincode', { isLabel: true });
    this.drawCleanCell(MARGIN_L + locSideW + subCol1, topL5, subColFull, subLegalH5, fields.propertyPincode || fields.pincode || '-');

    this.cursorY += totalBlock2H;

    // ══════════════════════════════════════════════════════════════════════
    // PAGE 2: Location Details Continued + Schedule Table + NDMA Parameters
    // ══════════════════════════════════════════════════════════════════════
    this.checkPageBreak(120);

    // Row 9: Address Matching & Jurisdiction (aligned with Rows 10-13)
    const locGridL = 175;
    const locGridV = 65;
    const locLeftW = locGridL + locGridV; // 240
    const locRightW = CONTENT_W - locLeftW; // 247.28
    const locJurL = 160;
    const locJurV = locRightW - locJurL; // 87.28

    this.drawCleanRow([
      { text: 'Address Matching (Yes/No)', width: locGridL, isLabel: true },
      { text: fields.addressMatching || 'YES', width: locGridV, align: 'center', bold: true },
      { text: 'Jurisdiction/Local Municipal Body/Development Authority', width: locJurL, isLabel: true },
      { text: fields.jurisdiction || '-', width: locJurV, bold: true },
    ], 18, 3);

    // Row 10: Property Holding Type & Marketability
    this.drawCleanRow([
      { text: 'Property Holding Type (Freehold/Leasehold)', width: locGridL, isLabel: true },
      { text: fields.holdingType || 'FREE HOLD', width: locGridV, align: 'center', bold: true },
      { text: 'Marketability (POOR/FAIR/GOOD)', width: locJurL, isLabel: true },
      { text: (fields.marketability || 'FAIR').toUpperCase(), width: locJurV, align: 'center', bold: true },
    ], 18, 3);

    // Row 11: Property Occupied By (left half width matches Rows 9 & 10)
    this.drawCleanRow([
      { text: 'Property Occupied by (Self/Tenant/Vacant/Under Construction)', width: locLeftW, isLabel: true },
      { text: fields.occupiedBy || fields.propertyOccupiedBy || '', width: locRightW },
    ], 18, 3);

    // Row 12: Type of the Property (full label from template)
    this.drawCleanRow([
      { text: 'Type of the Property (Flat/Independent House/Commercial Building/Commercial Unit/Industrial/Vacant Plot/Agricultural/Homestead)', width: locLeftW, isLabel: true },
      { text: fields.propertyType || fields.propertyTypeCategory || '', width: locRightW },
    ], 18, 3);

    // Row 13: Occupancy Status
    this.drawCleanRow([
      { text: 'Occupancy Status (SORP/SOCP/Rented/Vacant)\n(Please mention only one)', width: locLeftW, isLabel: true },
      { text: fields.occupancyStatus || 'SORP', width: locRightW },
    ], 18, 3);

    // Schedule of Property (continuous table within Location Details)
    this.checkPageBreak(135);
    const schW1 = 120;
    const schW2 = 120;
    const schW3 = 123.64;
    const schW4 = CONTENT_W - (schW1 + schW2 + schW3); // 123.64

    this.drawCleanRow([
      { text: 'Schedule of the Property', width: schW1, isHeader: true, align: 'center' },
      { text: 'As per legal documents', width: schW2, isHeader: true, align: 'center' },
      { text: 'As per site visit', width: schW3, isHeader: true, align: 'center' },
      { text: 'As Per Sketch Map', width: schW4, isHeader: true, align: 'center' },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'North', width: schW1, isLabel: true },
      { text: fields.northLegal || '', width: schW2 },
      { text: fields.northSite || '-', width: schW3 },
      { text: fields.northSketch || '-', width: schW4 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'East', width: schW1, isLabel: true },
      { text: fields.eastLegal || '', width: schW2 },
      { text: fields.eastSite || '-', width: schW3 },
      { text: fields.eastSketch || '-', width: schW4 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'West', width: schW1, isLabel: true },
      { text: fields.westLegal || '', width: schW2 },
      { text: fields.westSite || '-', width: schW3 },
      { text: fields.westSketch || '-', width: schW4 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'South', width: schW1, isLabel: true },
      { text: fields.southLegal || '', width: schW2 },
      { text: fields.southSite || '-', width: schW3 },
      { text: fields.southSketch || '-', width: schW4 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'Boundaries Matching (Yes/No)', width: schW1, isLabel: true },
      { text: fields.boundariesMatching || 'Boundary is matching', width: schW2 },
      { text: 'Property Identified (Yes/No)', width: schW3, isLabel: true },
      { text: fields.propertyIdentified || 'Yes', width: schW4 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'Approach Road Size (<5ft/5-10ft/10-15ft/>15ft)', width: schW1 + schW2, isLabel: true },
      { text: fields.approachRoadSize || '', width: schW3 + schW4 },
    ], 18, 3);

    // NDMA Parameters Section (Standard FONT_SIZE = 12 typography, 6 columns matching template)
    this.startSection(160);
    this.drawSectionHeader('NDMA Parameters', false);

    const ndmaL1 = 98;
    const ndmaV1 = 58;
    const ndmaL2 = 98;
    const ndmaV2 = 58;
    const ndmaL3 = 110;
    const ndmaV3 = CONTENT_W - (ndmaL1 + ndmaV1 + ndmaL2 + ndmaV2 + ndmaL3); // 65.28

    this.drawCleanRow([
      { text: 'Nature of Building/Wing', width: ndmaL1, isLabel: true },
      { text: fields.natureOfBuilding || '-', width: ndmaV1 },
      { text: 'Plan Aspect Ratio', width: ndmaL2, isLabel: true },
      { text: fields.planAspectRatio || '-', width: ndmaV2 },
      { text: 'Structure Type', width: ndmaL3, isLabel: true },
      { text: fields.structureType || '-', width: ndmaV3 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'Projected Parts Available', width: ndmaL1, isLabel: true },
      { text: fields.projectedParts || '-', width: ndmaV1 },
      { text: 'Type of Masonry', width: ndmaL2, isLabel: true },
      { text: fields.masonryType || '-', width: ndmaV2 },
      { text: 'Expansion Joints Available', width: ndmaL3, isLabel: true },
      { text: fields.expansionJoints || '-', width: ndmaV3 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'Roof Type', width: ndmaL1, isLabel: true },
      { text: fields.roofType || '-', width: ndmaV1 },
      { text: 'Steel Grade', width: ndmaL2, isLabel: true },
      { text: fields.steelGrade || '-', width: ndmaV2 },
      { text: 'Mortar Type', width: ndmaL3, isLabel: true },
      { text: fields.mortarType || '-', width: ndmaV3 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'Concrete Grade', width: ndmaL1, isLabel: true },
      { text: fields.concreteGrade || '-', width: ndmaV1 },
      { text: 'Environment Exposure Condition', width: ndmaL2, isLabel: true },
      { text: fields.environmentExposure || '-', width: ndmaV2 },
      { text: 'Footing Type', width: ndmaL3, isLabel: true },
      { text: fields.footingType || '-', width: ndmaV3 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'Seismic Zone', width: ndmaL1, isLabel: true },
      { text: fields.seismicZone || '-', width: ndmaV1 },
      { text: 'Soil Liquefiable', width: ndmaL2, isLabel: true },
      { text: fields.soilLiquefiable || '-', width: ndmaV2 },
      { text: 'Coastal Regulatory Zone (Yes/No)', width: ndmaL3, isLabel: true },
      { text: fields.coastalRegulatoryZone || '-', width: ndmaV3 },
    ], 18, 3);
    this.drawCleanRow([
      { text: 'Soil Slope Vulnerable to Landslide', width: ndmaL1, isLabel: true },
      { text: fields.soilSlopeVulnerable || '-', width: ndmaV1 },
      { text: 'Flood Prone Area', width: ndmaL2, isLabel: true },
      { text: fields.floodProneArea || '-', width: ndmaV2 },
      { text: 'Ground Slope More than 20%', width: ndmaL3, isLabel: true },
      { text: fields.groundSlopeMoreThan20 || '-', width: ndmaV3 },
    ], 18, 3);

    // Fire Exit row
    const ndmaBlankW = ndmaL1 + ndmaV1 + ndmaL2 + ndmaV2;
    this.drawCleanRow([
      { text: '', width: ndmaBlankW },
      { text: 'Fire Exit', width: ndmaL3, isLabel: true },
      { text: fields.fireExit || '-', width: ndmaV3 },
    ], 18, 3);

    const planSideW = 140;
    const planRightW = CONTENT_W - planSideW;
    const planLabelW = 210;
    const planValW = planRightW - planLabelW;

    const planItems = [
      { l: 'Sanctioned Plan Provided (Yes/No)', v: fields.sanctionedPlanProvided || 'NO' },
      { l: 'Layout Plan Details: Sanctioned No./Permit No.', v: fields.layoutPlanNo || '-' },
      { l: 'Construction Plan Details: Sanctioned No/Permit No.', v: fields.constructionPlanNo || '-' },
      { l: 'Date of Sanction', v: fields.dateOfSanction || '-' },
      { l: 'Plan Validity', v: fields.planValidity || '-' },
      { l: 'Approving Authority', v: fields.approvingAuthority || '-' },
    ];

    // Dynamically calculate row heights so wrapped titles never collide or overlap
    const planRowHeights = planItems.map(item => {
      const linesL = this.wrapText(this.sanitizeText(item.l), Math.max(10, planLabelW - 8), FONT_SIZE, true);
      const linesV = this.wrapText(this.sanitizeText(item.v), Math.max(10, planValW - 8), FONT_SIZE, false);
      const maxLines = Math.max(linesL.length, linesV.length);
      return Math.max(22, maxLines * FONT_SIZE * LINE_HEIGHT + 8);
    });
    const totalPlanH = planRowHeights.reduce((sum, h) => sum + h, 0);

    this.startSection(totalPlanH + 40);
    curY = this.pdfY(this.cursorY);

    this.drawCleanCell(MARGIN_L, curY, planSideW, totalPlanH, 'Approved Plan Details if self-construction case', {
      isLabel: true,
      align: 'center',
      vAlign: 'middle',
    });

    let currentPlanY = curY;
    for (let i = 0; i < planItems.length; i++) {
      const rH = planRowHeights[i];
      this.drawCleanCell(MARGIN_L + planSideW, currentPlanY, planLabelW, rH, planItems[i].l, { isLabel: true });
      this.drawCleanCell(MARGIN_L + planSideW + planLabelW, currentPlanY, planValW, rH, planItems[i].v);
      currentPlanY -= rH;
    }
    this.cursorY += totalPlanH;

    const fullPlanLabelW = planSideW + planLabelW;
    const fullPlanValW = CONTENT_W - fullPlanLabelW;
    this.drawCleanRow([
      { text: 'Approved Usages (Residential/Industrial/Commercial/Mixed Usages)', width: fullPlanLabelW, isLabel: true },
      { text: fields.approvedUsages || '-', width: fullPlanValW },
    ]);
    this.drawCleanRow([
      { text: 'Number of Floor in Building', width: fullPlanLabelW, isLabel: true },
      { text: fields.numberOfFloorsInBuilding || '-', width: fullPlanValW },
    ]);

    // Technical Details Section Header
    this.startSection(80);
    this.drawSectionHeader('Technical Details', false);

    this.drawCleanRow([
      { text: 'Current Occupant of Property (Owner/Tenant/Vacant)', width: 185, isLabel: true },
      { text: fields.currentOccupant || 'Owner', width: 75, bold: true },
      { text: 'Separate Independent Access (Yes/No)', width: 155, isLabel: true },
      { text: fields.separateAccess || '-', width: CONTENT_W - 415, bold: true },
    ]);
    this.drawCleanRow([
      { text: 'Accommodation details: Floor wise and Occupancy', width: 185, isLabel: true },
      { text: fields.accommodationDetails || '', width: CONTENT_W - 185 },
    ]);

    // Plot Area Details Table (continuous table within Technical Details)
    this.checkPageBreak(130);
    const plotW1 = 120;
    const plotW2 = 122;
    const plotW3 = 122;
    const plotW4 = CONTENT_W - 364;

    this.drawCleanRow([
      { text: 'Plot Area Details', width: plotW1, isHeader: true, align: 'center' },
      { text: 'As Per Documents', width: plotW2, isHeader: true, align: 'center' },
      { text: 'As Per Site Visit', width: plotW3, isHeader: true, align: 'center' },
      { text: 'As Per Plan/Sketch map', width: plotW4, isHeader: true, align: 'center' },
    ]);
    this.drawCleanRow([
      { text: 'East', width: plotW1, isLabel: true },
      { text: fields.eastDocs || '-', width: plotW2 },
      { text: fields.eastSiteMeas || '-', width: plotW3 },
      { text: fields.eastPlan || '-', width: plotW4 },
    ]);
    this.drawCleanRow([
      { text: 'West', width: plotW1, isLabel: true },
      { text: fields.westDocs || '-', width: plotW2 },
      { text: fields.westSiteMeas || '-', width: plotW3 },
      { text: fields.westPlan || '-', width: plotW4 },
    ]);
    this.drawCleanRow([
      { text: 'North', width: plotW1, isLabel: true },
      { text: fields.northDocs || '-', width: plotW2 },
      { text: fields.northSiteMeas || '-', width: plotW3 },
      { text: fields.northPlan || '-', width: plotW4 },
    ]);
    this.drawCleanRow([
      { text: 'South', width: plotW1, isLabel: true },
      { text: fields.southDocs || '-', width: plotW2 },
      { text: fields.southSiteMeas || '-', width: plotW3 },
      { text: fields.southPlan || '-', width: plotW4 },
    ]);
    this.drawCleanRow([
      { text: 'Land Area (In Sq.ft.)', width: plotW1, isLabel: true },
      { text: fields.landAreaDocs || (landAreaDisplay ? `${landAreaDisplay}Sq.ft.` : 'NA'), width: plotW2, align: 'center', bold: true },
      { text: fields.landAreaSite || (landAreaDisplay ? `${landAreaDisplay}Sq.ft.` : 'NA'), width: plotW3, align: 'center', bold: true },
      { text: fields.landAreaPlan || '-', width: plotW4, align: 'center', bold: true },
    ]);

    // BAU Area Details Table (Standard FONT_SIZE = 12 typography)
    const floorsData = fields.bauFloors && fields.bauFloors.length > 0 ? fields.bauFloors : [
      { floor: 'Basement/Stilt Floor', rooms: 'NA', kitchens: 'NA', bathrooms: 'NA', sanctionedUsage: 'NA', actualUsage: 'NA' },
      { floor: 'GROUND FLOOR', rooms: '2', kitchens: 'NA', bathrooms: 'NA', sanctionedUsage: 'NA', actualUsage: 'NA' },
      { floor: 'First Floor', rooms: 'NA', kitchens: 'NA', bathrooms: 'NA', sanctionedUsage: 'NA', actualUsage: 'NA' },
    ];
    const totalBauH = (floorsData.length + 1) * 22;

    this.checkPageBreak(totalBauH + 20);

    const bauW1 = 110;
    const bauW2 = 60;
    const bauW3 = 60;
    const bauW4 = 65;
    const bauW5 = 85;
    const bauW6 = CONTENT_W - (bauW1 + bauW2 + bauW3 + bauW4 + bauW5);

    this.drawCleanRow([
      { text: 'BAU Area Details', width: bauW1, isHeader: true, align: 'center' },
      { text: 'No. of Rooms', width: bauW2, isHeader: true, align: 'center' },
      { text: 'No. of Kitchens', width: bauW3, isHeader: true, align: 'center' },
      { text: 'No. of Bathrooms', width: bauW4, isHeader: true, align: 'center' },
      { text: 'Sanctioned Usages', width: bauW5, isHeader: true, align: 'center' },
      { text: 'Actual Usage (Residential/Commercial)', width: bauW6, isHeader: true, align: 'center' },
    ]);

    for (const fl of floorsData) {
      this.drawCleanRow([
        { text: fl.floor, width: bauW1, isLabel: true },
        { text: fl.rooms || '-', width: bauW2, align: 'center' },
        { text: fl.kitchens || '-', width: bauW3, align: 'center' },
        { text: fl.bathrooms || '-', width: bauW4, align: 'center' },
        { text: fl.sanctionedUsage || '-', width: bauW5, align: 'center' },
        { text: fl.actualUsage || '-', width: bauW6, align: 'center' },
      ]);
    }

    // ══════════════════════════════════════════════════════════════════════
    // PAGE 4: FSI Details + Valuation Table + Remarks Box
    // ══════════════════════════════════════════════════════════════════════
    // FSI & Building Details Table (Clean line break separation)

    // FSI & Building Details Table (No section banner, vertically merged Items cell)
    const fsiW1 = 55;
    const fsiW2 = 72;
    const fsiW3 = 72;
    const fsiW4 = 60;
    const fsiW5 = 76;
    const fsiW6 = 78;
    const fsiW7 = CONTENT_W - (fsiW1 + fsiW2 + fsiW3 + fsiW4 + fsiW5 + fsiW6); // 74.28

    const fsiHeaders = [
      { text: 'Permissible area as per plan (In Sq.ft.)', width: fsiW2 },
      { text: 'Land Component (in Sq.ft.)', width: fsiW3 },
      { text: 'Permissible FSI', width: fsiW4 },
      { text: 'Permissible construction as per FSI (In Sq.ft.)', width: fsiW5 },
      { text: 'Actual construction (BUA) (In Sq.ft.)', width: fsiW6 },
      { text: 'Consider construction (BUA) (In Sq.ft.)', width: fsiW7 },
    ];

    const fsiValues = [
      { text: fields.permissibleAreaPlan || '-', width: fsiW2 },
      { text: fields.landComponent || (landAreaDisplay ? `${landAreaDisplay}Sq.ft.` : 'NA'), width: fsiW3 },
      { text: fields.permissibleFsi || '-', width: fsiW4 },
      { text: fields.permissibleConstructionFsi || '-', width: fsiW5 },
      { text: fields.actualConstructionBua || '-', width: fsiW6 },
      { text: fields.considerConstructionBua || '-', width: fsiW7 },
    ];

    // Calculate dynamic heights for header row and values row
    const maxHdrLines = Math.max(
      ...fsiHeaders.map(h => this.wrapText(this.sanitizeText(h.text), h.width - 8, FONT_SIZE, true).length)
    );
    const hFsiHeader = Math.max(48, maxHdrLines * FONT_SIZE * LINE_HEIGHT + 8);

    const maxValLines = Math.max(
      ...fsiValues.map(v => this.wrapText(this.sanitizeText(v.text), v.width - 8, FONT_SIZE, false).length)
    );
    const hFsiValue = Math.max(28, maxValLines * FONT_SIZE * LINE_HEIGHT + 8);

    const totalFsiH = hFsiHeader + hFsiValue;
    this.checkPageBreak(totalFsiH);
    curY = this.pdfY(this.cursorY);

    // Left cell: Items vertically merged spanning both rows
    this.drawCleanCell(MARGIN_L, curY, fsiW1, totalFsiH, 'Items', {
      isHeader: true,
      align: 'center',
      vAlign: 'middle',
    });

    // Row 1: Header cells
    let fsiX = MARGIN_L + fsiW1;
    for (const h of fsiHeaders) {
      this.drawCleanCell(fsiX, curY, h.width, hFsiHeader, h.text, {
        isHeader: true,
        align: 'center',
        vAlign: 'middle',
      });
      fsiX += h.width;
    }

    // Row 2: Value cells
    const yFsiVal = curY - hFsiHeader;
    fsiX = MARGIN_L + fsiW1;
    for (const v of fsiValues) {
      this.drawCleanCell(fsiX, yFsiVal, v.width, hFsiValue, v.text, {
        align: 'center',
        vAlign: 'middle',
      });
      fsiX += v.width;
    }

    this.cursorY += totalFsiH;

    // Status, Risk of Demolition, Age (Flawless unified vertical line alignment across all 3 components)
    const statusW1 = 175;
    const statusW2 = 100;
    const statusW3 = 105;
    const statusW4 = CONTENT_W - (statusW1 + statusW2 + statusW3); // 107.28

    this.drawCleanRow([
      { text: 'Risk of Demolition (High/Medium/Low)', width: statusW1 + statusW2, isLabel: true },
      { text: fields.riskOfDemolition || 'LOW', width: statusW3 + statusW4 },
    ]);

    // Status of the Property: single left cell vertically merged spanning both rows
    const statusTextL = 'Status of the Property (Plot/Under Construction/ Completed/ Construction on Hold)';
    const statusLinesL = this.wrapText(this.sanitizeText(statusTextL), Math.max(10, statusW1 - 8), FONT_SIZE, true);
    const minLeftH = Math.max(50, statusLinesL.length * FONT_SIZE * LINE_HEIGHT + 10);

    const hRow1 = Math.max(26, Math.floor(minLeftH / 2));
    const hRow2 = Math.max(24, minLeftH - hRow1);
    const totalStatusH = hRow1 + hRow2;

    this.checkPageBreak(totalStatusH + 20);
    curY = this.pdfY(this.cursorY);

    // Left merged cell spanning both rows
    this.drawCleanCell(MARGIN_L, curY, statusW1, totalStatusH, statusTextL, {
      isLabel: true,
      align: 'left',
      vAlign: 'middle',
    });

    // Row 1 (Headers)
    this.drawCleanCell(MARGIN_L + statusW1, curY, statusW2, hRow1, 'COMPLETED\n(Y/N)', { isHeader: true, align: 'center', vAlign: 'middle' });
    this.drawCleanCell(MARGIN_L + statusW1 + statusW2, curY, statusW3, hRow1, '100%\nCompleted', { isHeader: true, align: 'center', vAlign: 'middle' });
    this.drawCleanCell(MARGIN_L + statusW1 + statusW2 + statusW3, curY, statusW4, hRow1, '100%\nRecommended', { isHeader: true, align: 'center', vAlign: 'middle' });

    // Row 2 (Values)
    const yRow2 = curY - hRow1;
    this.drawCleanCell(MARGIN_L + statusW1, yRow2, statusW2, hRow2, fields.propertyStatus || '', { align: 'center', vAlign: 'middle' });
    this.drawCleanCell(MARGIN_L + statusW1 + statusW2, yRow2, statusW3, hRow2, fields.completedPct || '100%', { align: 'center', vAlign: 'middle' });
    this.drawCleanCell(MARGIN_L + statusW1 + statusW2 + statusW3, yRow2, statusW4, hRow2, fields.recommendedPct || '100%', { align: 'center', vAlign: 'middle' });

    this.cursorY += totalStatusH;

    this.drawCleanRow([
      { text: 'Current Age of Property', width: statusW1, isLabel: true },
      { text: formatYearsValue(fields.currentAge), width: statusW2, align: 'center' },
      { text: 'Residual Age', width: statusW3, isLabel: true },
      { text: formatYearsValue(fields.residualAge), width: statusW4, align: 'center' },
    ]);

    // Valuation Table (flows naturally, breaking to next page only if needed)
    this.startSection(220);

    // Valuation Table
    const valW1 = 160;
    const valW2 = 110;
    const valW3 = 100;
    const valW4 = CONTENT_W - (valW1 + valW2 + valW3);

    this.drawCleanRow([
      { text: 'Items', width: valW1, isHeader: true, align: 'center' },
      { text: 'Area Details in Sq.ft.', width: valW2, isHeader: true, align: 'center' },
      { text: 'Rate per Sq.ft.', width: valW3, isHeader: true, align: 'center' },
      { text: 'Total Values in Rupees', width: valW4, isHeader: true, align: 'center' },
    ]);
    this.drawCleanRow([
      { text: 'Land Value', width: valW1, isLabel: true },
      { text: formatAreaValue(landAreaDisplay, 'SQ.FT.') || '-', width: valW2, align: 'center' },
      { text: fields.landRateSqft ? formatRupeesValue(fields.landRateSqft) : 'NA', width: valW3, align: 'center' },
      { text: fields.landTotalValue ? formatRupeesValue(fields.landTotalValue) : 'NA', width: valW4, align: 'center', bold: true },
    ]);
    this.drawCleanRow([
      { text: 'BUA Value RCC GF', width: valW1, isLabel: true },
      { text: formatAreaValue(fields.buaAreaSqft, 'SQ.FT.') || '-', width: valW2, align: 'center' },
      { text: fields.buaRateSqft ? formatRupeesValue(fields.buaRateSqft) : 'Rs. 0/-', width: valW3, align: 'center' },
      { text: fields.buaTotalValue ? formatRupeesValue(fields.buaTotalValue) : 'Rs. 0/-', width: valW4, align: 'center', bold: true },
    ]);
    this.drawCleanRow([
      { text: 'Market Value After Completion (In Rs.)', width: valW1 + valW2 + valW3, isLabel: true },
      { text: fields.marketValue ? formatRupeesValue(fields.marketValue) : 'NA', width: valW4, align: 'center', highlight: true },
    ]);
    const distPct = fields.distressedPct !== undefined && fields.distressedPct !== '' ? fields.distressedPct : '0';
    const distVal = fields.distressedValue && Number(String(fields.distressedValue).replace(/[^0-9.]/g, '')) > 0
      ? formatRupeesValue(fields.distressedValue)
      : (fields.marketValue || fields.distressedValue === '0' ? 'Rs. 0/-' : 'NA');
    this.drawCleanRow([
      { text: `Distressed/Force Value (${distPct}%) (In Rs.)`, width: valW1 + valW2 + valW3, isLabel: true },
      { text: distVal, width: valW4, align: 'center', highlight: true },
    ]);
    this.drawCleanRow([
      { text: 'Government/Circle Rate Value', width: valW1 + valW2 + valW3, isLabel: true },
      { text: fields.govtRate ? formatRatePerUnitValue(fields.govtRate, 'SQ.FT.') : 'NA', width: valW4, align: 'center' },
    ]);
    this.drawCleanRow([
      { text: 'In Municipal/Development Authority Demolition list (Yes/No)', width: valW1 + valW2 + valW3, isLabel: true },
      { text: fields.inDemolitionList || 'NO', width: valW4, align: 'center' },
    ]);
    this.drawCleanRow([
      { text: 'Is Property in Negative Area (Yes/No)', width: valW1 + valW2 + valW3, isLabel: true },
      { text: fields.inNegativeArea || 'NO', width: valW4, align: 'center' },
    ]);

    // Remarks Box (Dynamically sized to eliminate wasted space and handle overflow)
    const remSideW = 120;
    const remContentW = CONTENT_W - remSideW;
    const remarksText = fields.remarks || '';
    const remLines = this.wrapTextWithParagraphs(remarksText, remContentW - 8, FONT_SIZE);
    const remH = Math.max(32, remLines.length * FONT_SIZE * LINE_HEIGHT + 14);

    this.startSection(remH);
    curY = this.pdfY(this.cursorY);
    this.drawCleanCell(MARGIN_L, curY, remSideW, remH, 'Remarks', { isLabel: true, align: 'center', vAlign: 'middle' });
    this.drawCleanCell(MARGIN_L + remSideW, curY, remContentW, remH, remarksText, { vAlign: 'top', align: 'justify' });
    this.cursorY += remH;

    // ══════════════════════════════════════════════════════════════════════
    // Additional Checks & Statutory Declaration (Intact, checks page break)
    // ══════════════════════════════════════════════════════════════════════
    this.startSection(280);
    this.drawSectionHeader('Additional checks of properties:', false, true);

    const chkCol1 = 210;
    const chkCol2 = CONTENT_W - chkCol1;

    this.drawCleanRow([
      { text: 'Approach Road to the property (Single lane/Double lane/Four lane)', width: chkCol1, isLabel: true },
      { text: fields.approachRoadType || 'SINGLE LANE', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Development of surrounding areas to property', width: chkCol1, isLabel: true },
      { text: fields.surroundingAreaDevelopment || fields.developmentSurroundingArea || '-', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Distance from city centre in Kms', width: chkCol1, isLabel: true },
      { text: fields.distanceFromCityCentre || '', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Distance from corporation limits in Kms/Bus stop', width: chkCol1, isLabel: true },
      { text: fields.distanceFromCorpLimits || fields.distanceFromCorporationLimits || '', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Electricity (Available/Not available)', width: chkCol1, isLabel: true },
      { text: fields.electricity || '-', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Electricity Distributor (Govt./Semi-Govt./Private)', width: chkCol1, isLabel: true },
      { text: fields.electricityDistributor || '-', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Water supply (Available/Not Available)', width: chkCol1, isLabel: true },
      { text: fields.waterSupply || '-', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Water Distributor (Govt./Self/Boring water)', width: chkCol1, isLabel: true },
      { text: fields.waterDistributor || '-', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Sewer provision (Yes/No)', width: chkCol1, isLabel: true },
      { text: fields.sewerProvision || '-', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Sewer line connected to main sewer (Yes/No)', width: chkCol1, isLabel: true },
      { text: fields.sewerConnected || fields.sewerLineConnected || '-', width: chkCol2 },
    ]);
    this.drawCleanRow([
      { text: 'Any demolition threat in future development/expansion (Yes/No)', width: chkCol1, isLabel: true },
      { text: fields.futureDemolitionThreat || fields.demolitionThreat || '-', width: chkCol2 },
    ]);

    // Statutory Declaration Row
    const rawEngName = fields.visitingEngineer || fields.declarationSiteEngineer || (fields.assignedEngineers && formatAssignedEngineers(fields.assignedEngineers)) || fields.personMetOnSite || '';
    const isPlural = rawEngName.includes(' and ');
    const engPrefix = isPlural || rawEngName.startsWith('Mr.') ? '' : 'Mr. ';
    const engineerName = `${engPrefix}${rawEngName}`;
    const inspDate = formatReportDate(fields.declarationInspectionDate || fields.dateOfVisit || fields.reportDate, '________');
    const verb = isPlural ? 'have' : 'has';

    const declBullets = [
      'The final valuation has been concluded on the basis of Land & Building valuation approach and rates are cross-verified with the rates prevalent in the nearby localities.',
      'We have no direct/indirect interest in the property valued.',
      'The information furnished in the report is true and correct to the best of my knowledge.',
      `${engineerName} ${verb} visited the property on dated ${inspDate} & provided the data as collected during site inspection`,
      fields.declarationConviction || 'I have not been convicted of any offence and sentenced to a term of Imprisonment',
    ];

    const declPadX = 6;
    const declPadY = 4;
    const declBulletGap = 2;
    const declIndent = 14;
    const bulletTextW = chkCol2 - declPadX * 2 - declIndent;

    const bulletLinesArr = declBullets.map(b => this.wrapTextWithParagraphs(this.sanitizeText(b), bulletTextW, FONT_SIZE));
    const totalTextLines = bulletLinesArr.reduce((sum, l) => sum + l.length, 0);
    const totalTextH = totalTextLines * (FONT_SIZE * LINE_HEIGHT) + (declBullets.length - 1) * declBulletGap;
    const declH = Math.max(110, totalTextH + declPadY * 2);

    // Keep Declaration and Date/Place sign-off together so Date & Place are never orphaned on a new page
    const totalDeclAndFooterH = declH + 40;
    this.checkPageBreak(totalDeclAndFooterH);
    curY = this.pdfY(this.cursorY);

    // 1. Left cell: Declaration (I hereby declare that)
    this.drawCleanCell(MARGIN_L, curY, chkCol1, declH, 'Declaration (I hereby declare that)', {
      isLabel: true,
      align: 'center',
      vAlign: 'middle',
    });

    // 2. Right cell: Border & background
    this.page.drawRectangle({
      x: MARGIN_L + chkCol1,
      y: curY - declH,
      width: chkCol2,
      height: declH,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    // 3. Draw each bullet with bullet symbol '•', hanging indent & bullet gap
    let textY = curY - declPadY - (FONT_SIZE * 0.82);
    const lineH = FONT_SIZE * LINE_HEIGHT;
    const fontReg = this.fontRegular;

    for (let bIdx = 0; bIdx < bulletLinesArr.length; bIdx++) {
      const lines = bulletLinesArr[bIdx];

      // Draw bullet symbol '•' on the first line
      this.page.drawText('•', {
        x: MARGIN_L + chkCol1 + declPadX + 2,
        y: textY,
        size: FONT_SIZE,
        font: fontReg,
        color: rgb(0, 0, 0),
      });

      // Draw lines of bullet text indented (justified on non-last lines)
      for (const { line, isParaEnd } of lines) {
        const lineX = MARGIN_L + chkCol1 + declPadX + declIndent;
        if (!isParaEnd) {
          const lineTopY = PAGE_H - MARGIN_T - textY - FONT_SIZE * 0.8;
          this.drawJustifiedTextLine(line, lineX, lineTopY, bulletTextW, { fontSize: FONT_SIZE });
        } else {
          this.page.drawText(line, {
            x: lineX,
            y: textY,
            size: FONT_SIZE,
            font: fontReg,
            color: rgb(0, 0, 0),
          });
        }
        textY -= lineH;
      }

      // Spacing between bullets
      if (bIdx < bulletLinesArr.length - 1) {
        textY -= declBulletGap;
      }
    }

    this.cursorY += declH + 8;

    // Date & Place (rendered immediately below Declaration table on the same page)
    const yFooter = this.pdfY(this.cursorY) - FONT_SIZE;
    const dateFooter = formatReportDate(fields.declarationDate || fields.reportDate || fields.dateOfVisit, '');
    this.page.drawText(`Date: ${this.sanitizeText(dateFooter)}`, {
      x: MARGIN_L,
      y: yFooter,
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });
    this.page.drawText(`Place: ${this.sanitizeText(fields.place || 'Bhubaneswar')}`, {
      x: MARGIN_L,
      y: yFooter - 16,
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });
    this.cursorY += FONT_SIZE + 24;

    // ══════════════════════════════════════════════════════════════════════
    // ENCLOSURES: Documents -> Maps (line break) -> Photographs (fresh page) -> Annexures
    // Strictly in requested sequence:
    // 1. Documents
    // 2. Maps (Google Satellite, Mouza, Sketch, Cadastral)
    // 3. Photographs of the Property (Fresh Page)
    // 4. Annexures
    // ══════════════════════════════════════════════════════════════════════

    // 1. Documents Section (continues after report tables with line break, no page break)
    const validDocs = (images.documents || []).filter(d => d.bytes && d.bytes.length > 0);
    if (validDocs.length > 0) {
      await this.drawDocumentsGallery(validDocs, 'DOCUMENTS', 240, false);
    }

    // 2. Maps (Google Satellite, Mouza, Sketch, Cadastral) (continues with line break, no page break)
    const renderMap = async (mapImages: Uint8Array[] | undefined, title: string) => {
      if (mapImages && mapImages.length > 0) {
        await this.drawMapGallery(mapImages, title, 220, false);
      }
    };

    await renderMap(images.locationMaps, 'GOOGLE SATELLITE MAP');
    await renderMap(images.mouzaMaps, 'MOUZA MAP');
    await renderMap(images.sketchMaps, 'SKETCH MAP');
    await renderMap(images.cadastralMaps, 'CADASTRAL MAP');
    await renderMap(images.bdaMaps, 'BDA MAP');

    // 3. Photographs of the Property (strictly starts on a fresh page)
    if (images.photos && images.photos.length > 0) {
      await this.drawPhotoGrid(images.photos, 'PHOTOGRAPHS OF PROPERTY', 240, true);
    }

    // 4. Annexures
    if (fields.annexures && fields.annexures.length > 0) {
      this.renderAnnexures(fields.annexures);
    }

    // Base save() method stamps page numbers on every page via this.drawPageNumbers()
    return await this.save();
  }
}

export const PDFAnnapurnaMicroRenderer = PDFAnnapurnaMicroFinanceRenderer;
export default PDFAnnapurnaMicroFinanceRenderer;
