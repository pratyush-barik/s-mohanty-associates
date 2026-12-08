import { PDFBankRenderer, formatEmptyAsDash } from '../pdf-bank-renderer';
import { formatYearsValue, formatRatePerUnitValue, parseSafeFloat } from '../bank-input-constraints';
import { rgb } from 'pdf-lib';
import {
  FONT_SIZE,
  FONT_SIZE_HEADER,
  LINE_HEIGHT,
  BORDER_W,
  LBL_BG,
  OPT_BG,
  VAL_BG,
  BG_OPACITY,
  hexToRgb,
  MARGIN_L,
  CONTENT_W,
} from '../pdf-bank-renderer';

export class PDFKotakBbgRenderer extends PDFBankRenderer {
  private fields: any;
  private currentSection: string = '';

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
  }

  private getF(key: string, defaultVal: any = ''): any {
    return this.fields[key] ?? defaultVal;
  }


  override drawSectionHeader(title: string, addSpaceBefore = true, preserveCase = false): void {
    if (addSpaceBefore && this.cursorY > 10) this.cursorY += 10;
    const match = title.match(/^([0-9]+)\.\s*([\s\S]*)/);
    let index = '';
    let text = title;
    if (match) { 
      index = match[1]; 
      text = match[2]; 
      this.currentSection = index;
    }
    if (!preserveCase) text = text.toUpperCase();

    const w1 = index ? 30 : 0;
    const w2 = CONTENT_W - w1;
    const pad = 3;
    const fontSize = FONT_SIZE_HEADER;

    const iLines = index ? this.wrapText(index, w1 - pad * 2, fontSize, true) : [];
    const tLines = this.wrapText(text, w2 - pad * 2, fontSize, true);
    
    const maxLines = Math.max(iLines.length, tLines.length, 1);
    const rowH = Math.max(20 + (maxLines - 1) * 14, maxLines * fontSize * LINE_HEIGHT + pad * 2);
    
    this.checkPageBreak(rowH + 30);
    const y = this.pdfY(this.cursorY);
    
    this.page.drawRectangle({ x: MARGIN_L, y: y - rowH, width: CONTENT_W, height: rowH, color: hexToRgb(OPT_BG), opacity: BG_OPACITY });
    
    if (w1 > 0) {
      this.page.drawRectangle({ x: MARGIN_L, y: y - rowH, width: w1, height: rowH, borderColor: rgb(0,0,0), borderWidth: BORDER_W });
      let lineY = y - pad - fontSize * 0.85;
      for (const line of iLines) {
        this.page.drawText(line, { x: MARGIN_L + pad, y: lineY, size: fontSize, font: this.fontBold, color: rgb(0,0,0) });
        lineY -= fontSize * LINE_HEIGHT;
      }
    }
    
    this.page.drawRectangle({ x: MARGIN_L + w1, y: y - rowH, width: w2, height: rowH, borderColor: rgb(0,0,0), borderWidth: BORDER_W });
    let lineY2 = y - pad - fontSize * 0.85;
    for (const line of tLines) {
      const tw = this.fontBold.widthOfTextAtSize(line, fontSize);
      this.page.drawText(line, { x: MARGIN_L + w1 + (w2 - tw) / 2, y: lineY2, size: fontSize, font: this.fontBold, color: rgb(0,0,0) });
      lineY2 -= fontSize * LINE_HEIGHT;
    }
    
    this.cursorY += rowH;
  }

  override drawKeyValueRow(cols: { label: string; value: string; labelWidth?: number; valueWidth?: number; highlight?: boolean; bold?: boolean; labelBold?: boolean; valueBold?: boolean; labelAlign?: 'left' | 'justify'; valueAlign?: 'left' | 'justify'; hideTop?: boolean; hideBottom?: boolean }[]): void {
    const pad = 3;
    const fontSize = FONT_SIZE;
    
    for (const c of cols) {
      if (c.valueWidth === 0) {
        const match = c.label.match(/^([a-z0-9]+)\.\s*([\s\S]*)/i);
        let index = '';
        let text = c.label;
        if (match) { index = match[1]; text = match[2]; }
        
        const w1 = index ? 30 : 0;
        const w2 = CONTENT_W - w1;
        
        const iLines = index ? this.wrapText(index, w1 - pad * 2, fontSize, true) : [];
        const tLines = this.wrapText(text, w2 - pad * 2, fontSize, c.labelBold !== false);
        const maxLines = Math.max(iLines.length, tLines.length, 1);
        const rowH = Math.max(18, maxLines * fontSize * LINE_HEIGHT + pad * 2);
        
        this.checkPageBreak(rowH);
        const y = this.pdfY(this.cursorY);
        
        if (w1 > 0) {
          this.page.drawRectangle({ x: MARGIN_L, y: y - rowH, width: w1, height: rowH, borderColor: rgb(0,0,0), borderWidth: BORDER_W, color: hexToRgb(LBL_BG) });
          let lineY = y - pad - fontSize * 0.85;
          for (const line of iLines) {
            this.page.drawText(line, { x: MARGIN_L + pad, y: lineY, size: fontSize, font: this.fontBold, color: rgb(0,0,0) });
            lineY -= fontSize * LINE_HEIGHT;
          }
        }
        
        const w2Color = this.currentSection === '3' ? undefined : hexToRgb(LBL_BG);
        this.page.drawRectangle({ x: MARGIN_L + w1, y: y - rowH, width: w2, height: rowH, borderColor: rgb(0,0,0), borderWidth: BORDER_W, color: w2Color });
        const lBold = c.labelBold !== false;
        const shouldJustifyLabel = c.labelAlign === 'justify' && tLines.length > 1;
        if (shouldJustifyLabel) {
          this.drawWrappedTextAt(text, MARGIN_L + w1 + pad, this.cursorY + pad, w2 - pad * 2, {
            fontSize,
            bold: lBold,
            align: 'justify',
          });
        } else {
          let lineY2 = y - pad - fontSize * 0.85;
          for (const line of tLines) {
            this.page.drawText(line, { x: MARGIN_L + w1 + pad, y: lineY2, size: fontSize, font: lBold ? this.fontBold : this.fontRegular, color: rgb(0,0,0) });
            lineY2 -= fontSize * LINE_HEIGHT;
          }
        }
        this.cursorY += rowH;
        continue;
      }
      
      let index = '';
      let text = c.label;
      const match = c.label.match(/^([a-z0-9]+)\.\s*([\s\S]*)/i);
      if (match) {
        index = match[1];
        text = match[2];
      }
      
      const w1 = 30;
      const w2 = c.labelWidth ? (c.labelWidth > 30 ? c.labelWidth - 30 : c.labelWidth) : 180;
      const w3 = CONTENT_W - w1 - w2;

      const iLines = this.wrapText(index, w1 - pad * 2, fontSize, true);
      const lLines = this.wrapText(text, w2 - pad * 2, fontSize, c.labelBold !== false);
      const vLines = this.wrapText(c.value, w3 - pad * 2, fontSize, c.valueBold || c.bold);
      
      const maxLines = Math.max(iLines.length, lLines.length, vLines.length, 1);
      const rowH = Math.max(18, maxLines * fontSize * LINE_HEIGHT + pad * 2);
      
      this.checkPageBreak(rowH);
      const y = this.pdfY(this.cursorY);
      
      this.page.drawRectangle({ x: MARGIN_L, y: y - rowH, width: w1, height: rowH, borderColor: rgb(0,0,0), borderWidth: BORDER_W, color: hexToRgb(LBL_BG) });
      let lineY = y - pad - fontSize * 0.85;
      for (const line of iLines) {
        this.page.drawText(line, { x: MARGIN_L + pad, y: lineY, size: fontSize, font: this.fontBold, color: rgb(0,0,0) });
        lineY -= fontSize * LINE_HEIGHT;
      }
      
      const w2Color = this.currentSection === '3' ? undefined : hexToRgb(LBL_BG);
      this.page.drawRectangle({ x: MARGIN_L + w1, y: y - rowH, width: w2, height: rowH, borderColor: rgb(0,0,0), borderWidth: BORDER_W, color: w2Color });
      lineY = y - pad - fontSize * 0.85;
      for (const line of lLines) {
        this.page.drawText(line, { x: MARGIN_L + w1 + pad, y: lineY, size: fontSize, font: c.labelBold !== false ? this.fontBold : this.fontRegular, color: rgb(0,0,0) });
        lineY -= fontSize * LINE_HEIGHT;
      }
      
      if (c.highlight) {
        this.page.drawRectangle({ x: MARGIN_L + w1 + w2, y: y - rowH, width: w3, height: rowH, color: hexToRgb(VAL_BG), opacity: BG_OPACITY });
      }
      this.page.drawRectangle({ x: MARGIN_L + w1 + w2, y: y - rowH, width: w3, height: rowH, borderColor: rgb(0,0,0), borderWidth: BORDER_W });
      const vBold = Boolean(c.valueBold || c.bold);
      const shouldJustifyValue = c.valueAlign === 'justify' && vLines.length > 1;
      if (shouldJustifyValue) {
        this.drawWrappedTextAt(c.value, MARGIN_L + w1 + w2 + pad, this.cursorY + pad, w3 - pad * 2, {
          fontSize,
          bold: vBold,
          align: 'justify',
        });
      } else {
        lineY = y - pad - fontSize * 0.85;
        for (const line of vLines) {
          this.page.drawText(line, { x: MARGIN_L + w1 + w2 + pad, y: lineY, size: fontSize, font: vBold ? this.fontBold : this.fontRegular, color: rgb(0,0,0) });
          lineY -= fontSize * LINE_HEIGHT;
        }
      }
      
      this.cursorY += rowH;
    }
  }

  override drawTable(
    headers: string[],
    rows: (string | number)[][],
    colWidths: number[],
    highlightedCols: number[] = [],
    labelCols: number[] = [],
    boldCols: number[] = [],
    highlightedCells: { r: number, c: number }[] = [],
    boldCells: { r: number, c: number }[] = [],
    colAligns: ('left' | 'center' | 'right' | 'justify')[] = [],
    headerAligns: ('left' | 'center' | 'right')[] = [],
    customFontSize?: number
  ): void {
    const newHeaders = headers.length > 0 ? ['', ...headers] : [];
    const newRows = rows.map(r => ['', ...r]);
    const tableW = CONTENT_W - 30;
    const oldTotalW = colWidths.reduce((a, b) => a + b, 0);
    const scaledColWidths = colWidths.map(w => (w / oldTotalW) * tableW);
    const newColWidths = [30, ...scaledColWidths];

    const newHighlightedCols = highlightedCols.map(c => c + 1);
    const newLabelCols = labelCols.map(c => c + 1);
    const newBoldCols = boldCols.map(c => c + 1);
    const newHighlightedCells = highlightedCells.map(c => ({ r: c.r, c: c.c + 1 }));
    const newBoldCells = boldCells.map(c => ({ r: c.r, c: c.c + 1 }));
    const newColAligns = colAligns.length > 0 ? (['left', ...colAligns] as ('left' | 'center' | 'right' | 'justify')[]) : [];
    const newHeaderAligns = headerAligns.length > 0 ? (['left', ...headerAligns] as ('left' | 'center' | 'right')[]) : [];
    
    super.drawTable(
      newHeaders,
      newRows,
      newColWidths,
      newHighlightedCols,
      newLabelCols,
      newBoldCols,
      newHighlightedCells,
      newBoldCells,
      newColAligns,
      newHeaderAligns,
      customFontSize
    );
  }

  async drawContent(): Promise<void> {
    const bankNameField = this.getF('kotakBbgBankName');
    const oldBankName = 'Kotak Mahindra Bank';
    const newBankName = 'Kotak Mahindra Bank Limited (KMBL)';
    const bankNameVal = (!bankNameField || bankNameField === oldBankName) ? newBankName : bankNameField;

    const fmtDate = (d: string): string => {
      if (!d) return '';
      const t = d.trim();
      if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
        const [y,m,dd] = t.split('-');
        return `${dd}/${m}/${y}`;
      }
      return t;
    };

    // Draw Reference and Date on top left/right
    const refLabel = 'Reference No :';
    const refValue = this.getF('projectCode') || '';
    const dateLabel = 'Date of valuation report:';
    const dateValue = fmtDate(this.getF('kotakBbgDateOfValuation'));

    const font = this.fontBold;
    
    // Draw top left (Ref)
    this.page.drawText(refLabel, {
      x: MARGIN_L,
      y: this.pdfY(this.cursorY) - 5,
      size: FONT_SIZE,
      font,
      color: rgb(0, 0, 0),
    });
    this.page.drawText(refValue, {
      x: MARGIN_L,
      y: this.pdfY(this.cursorY) - 5 - 14,
      size: FONT_SIZE,
      font,
      color: rgb(0, 0, 0),
    });

    // Draw top right (Date)
    const tl1 = font.widthOfTextAtSize(dateLabel, FONT_SIZE);
    this.page.drawText(dateLabel, {
      x: MARGIN_L + CONTENT_W - tl1,
      y: this.pdfY(this.cursorY) - 5,
      size: FONT_SIZE,
      font,
      color: rgb(0, 0, 0),
    });
    
    const tl2 = font.widthOfTextAtSize(dateValue, FONT_SIZE);
    this.page.drawText(dateValue, {
      x: MARGIN_L + CONTENT_W - tl2,
      y: this.pdfY(this.cursorY) - 5 - 14,
      size: FONT_SIZE,
      font,
      color: rgb(0, 0, 0),
    });

    // Extra vertical space before VALUATION REPORT
    this.cursorY += 15 + 14 + 15;

    this.drawMainHeader(`VALUATION REPORT FOR ${bankNameVal.toUpperCase()}`);

    this.drawSectionHeader('1. GENERAL DETAILS');
    
    const purposeVal = this.getF('kotakBbgPurpose') || '';

    this.drawKeyValueRow([
      { label: 'a. Purpose of Valuation', value: formatEmptyAsDash(purposeVal), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);
    const rawSiteEng = this.getF('kotakBbgSiteEngineer') || this.getF('nameOfEngineerVisitingProperty');
    const siteEng = this.getF('kotakBbgSiteEngineerNA') ? 'NA' : formatEmptyAsDash(rawSiteEng === 'Custom' ? this.getF('kotakBbgSiteEngineerCustom') : rawSiteEng);
    this.drawKeyValueRow([
      { label: 'b. Date of valuation', value: formatEmptyAsDash(fmtDate(this.getF('kotakBbgDateOfValuation'))) },
      { label: 'c. Name of the Valuer', value: this.getF('kotakBbgValuerName') || 'Er. Satyajit Mohanty' },
    ]);
    this.drawKeyValueRow([
      { label: 'd. Name of the qualified/ experienced Site engineer inspecting the property', value: siteEng, labelWidth: 250, valueWidth: CONTENT_W - 250 },
    ]);
    this.drawKeyValueRow([
      { label: 'e. Name of the customer', value: formatEmptyAsDash(this.getF('kotakBbgBorrowerName')), labelWidth: 250, valueWidth: CONTENT_W - 250 },
    ]);
    
    let personMetStr = this.getF('kotakBbgPersonMet') || '';
    if (personMetStr) {
       const rel = this.getF('kotakBbgPersonMetRelation') === 'Custom' ? this.getF('kotakBbgPersonMetRelationCustom') : this.getF('kotakBbgPersonMetRelation');
       if (rel) personMetStr += ` (${rel})`;
       const phone = this.getF('kotakBbgPersonMetContactNA') ? 'NA' : this.getF('kotakBbgPersonMetContact');
       if (phone && phone !== 'NA') personMetStr += ` - Ph: ${phone}`;
    }
    
    const ownerName = this.getF('kotakBbgOwnerSameAsBorrower')
      ? this.getF('kotakBbgBorrowerName')
      : (this.getF('kotakBbgOwnerName') || this.getF('kotakBbgBorrowerName'));
    this.drawKeyValueRow([
      { label: 'f. Name of the property owner/owners as per legal docs', value: formatEmptyAsDash(ownerName), labelWidth: 250, valueWidth: CONTENT_W - 250 },
    ]);
    this.drawKeyValueRow([
      { label: 'g. Date of Technical Visit', value: formatEmptyAsDash(fmtDate(this.getF('kotakBbgDateOfSiteVisit'))), labelWidth: 250, valueWidth: CONTENT_W - 250 },
    ]);
    this.drawKeyValueRow([
      { label: 'h. Person met at the time of site visit', value: formatEmptyAsDash(personMetStr), labelWidth: 250, valueWidth: CONTENT_W - 250 },
    ]);
    
    this.drawSectionHeader('2. DETAILS OF THE PROPERTY BEING APPRAISED');
    
    const techAddress = formatEmptyAsDash(this.getF('kotakBbgTechnicalAddress'));
    
    this.drawKeyValueRow([
      { label: 'a. Technical Address of the Property (Please be descriptive mentioning landmark, road, post code etc)', value: techAddress, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    let legalAddress = this.getF('kotakBbgLegalAddress');
    if (legalAddress === undefined || legalAddress === null || legalAddress === '') {
        legalAddress = this.getF('kotakBbgTechnicalAddress');
    }

    this.drawKeyValueRow([
      { label: 'b. Legal Address of the Property', value: formatEmptyAsDash(legalAddress), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);
    
    const lat = this.getF('latitude');
    const lng = this.getF('longitude');
    const coords = (lat && lng) ? `Latitude : ${lat},Longitude: ${lng}` : '-';

    const nature = this.getF('kotakBbgNatureOfProperty') === 'Custom' ? this.getF('kotakBbgNatureOfPropertyCustom') : this.getF('kotakBbgNatureOfProperty');
    
    this.drawKeyValueRow([
      { label: 'c. Google Coordinates', value: coords },
      { label: 'd. Nature of the property', value: formatEmptyAsDash(nature) },
    ]);
    
    const tenureType = this.getF('kotakBbgTenure') === 'Custom' ? this.getF('kotakBbgTenureCustom') : this.getF('kotakBbgTenure');
    const isFreehold = tenureType === 'Freehold';
    
    this.drawKeyValueRow([
      { label: 'e. Tenure of the property (Freehold/leasehold)', value: formatEmptyAsDash(tenureType) },
      { label: 'f. If leasehold please stipulate important lease terms', value: isFreehold ? 'NA' : (this.getF('kotakBbgLeaseTermsNA') ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgLeaseTerms'))) },
    ]);

    this.drawKeyValueRow([
      { label: 'g. Are the leasehold rights transferable?', value: isFreehold ? 'NA' : (this.getF('kotakBbgLeaseTransferableNA') ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgLeaseTransferable') === 'Custom' ? this.getF('kotakBbgLeaseTransferableCustom') : this.getF('kotakBbgLeaseTransferable'))), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    const occupancy = formatEmptyAsDash(this.getF('kotakBbgOccupancy') === 'Custom' ? this.getF('kotakBbgOccupancyCustom') : this.getF('kotakBbgOccupancy'));
    this.drawKeyValueRow([
      { label: 'h. Occupancy details (Details if rented)', value: occupancy, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);
    
    this.drawSectionHeader('3. SITE & SURROUNDING DETAILS');
    
    const boundaryHalfW = (CONTENT_W - 30) / 2;
    const boundaryLabelW = boundaryHalfW + 30;
    
    this.drawKeyValueRow([
      { label: 'a. Boundaries as per legal /Sale Deed', value: 'Boundaries As Per Site', labelWidth: boundaryLabelW, bold: true, labelBold: true }
    ]);
    const bDoc = this.getF('kotakBbgBoundariesDoc') || {};
    const bSite = this.getF('kotakBbgBoundariesSiteSameAsDoc') ? bDoc : (this.getF('kotakBbgBoundariesSite') || {});
    this.drawKeyValueRow([
      { label: `North : ${bDoc.north || ''}`, value: `North : ${bSite.north || ''}`, labelWidth: boundaryLabelW },
      { label: `South : ${bDoc.south || ''}`, value: `South : ${bSite.south || ''}`, labelWidth: boundaryLabelW },
      { label: `East : ${bDoc.east || ''}`, value: `East : ${bSite.east || ''}`, labelWidth: boundaryLabelW },
      { label: `West : ${bDoc.west || ''}`, value: `West : ${bSite.west || ''}`, labelWidth: boundaryLabelW },
    ]);

    const matchingVal = this.getF('kotakBbgBoundariesMatching');
    const isDiscrepancyNA = matchingVal === 'Yes' || this.getF('kotakBbgBoundariesDiscrepancyNA');

    this.drawKeyValueRow([
      { label: 'b. Whether Boundaries matching (actual site verification with Legal docs)', value: formatEmptyAsDash(matchingVal) },
      { label: 'c. Discrepancy found in Boundaries, if any, pl specify/ elaborate', value: isDiscrepancyNA ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgBoundariesDiscrepancy')) },
    ]);

    this.drawKeyValueRow([
      { label: 'd. Documents basis which property is identified', value: formatEmptyAsDash(this.getF('kotakBbgDocumentsIdentified')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    this.drawKeyValueRow([
      { label: 'e. Confirmation from the valuer that the correct property is identified', value: formatEmptyAsDash(this.getF('kotakBbgValuerConfirmation')) },
      { label: 'f. Plot/ Property Demarcated at Site', value: formatEmptyAsDash(this.getF('kotakBbgDemarcated')) },
    ]);

    let localityStr = this.getF('kotakBbgLocalityClassification');

    this.drawKeyValueRow([
      { label: 'g. Type, Condition, Classification of the Locality', value: formatEmptyAsDash(localityStr), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    let surrDev = this.getF('kotakBbgSurroundingDev') === 'Custom' ? this.getF('kotakBbgSurroundingDevCustom') : this.getF('kotakBbgSurroundingDev');
    this.drawKeyValueRow([
      { label: 'h. Development of surrounding areas', value: formatEmptyAsDash(surrDev), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    let accessStr = this.getF('kotakBbgAccessType');
    
    let approachName = this.getF('kotakBbgApproachRoadName');
    let approachCond = this.getF('kotakBbgApproachRoadCondition') === 'Custom' ? this.getF('kotakBbgApproachRoadConditionCustom') : this.getF('kotakBbgApproachRoadCondition');
    let approachStr = [approachName, approachCond].filter(Boolean).join(' - ');

    this.drawKeyValueRow([
      { label: 'i. Access to property', value: formatEmptyAsDash(accessStr) },
      { label: 'j. Name and condition of Approach Road', value: formatEmptyAsDash(approachStr) },
    ]);

    this.drawKeyValueRow([
      { label: 'k. Proximity to civic amenities like schools, hospitals, offices, markets, cinemas, etc.', value: formatEmptyAsDash(this.getF('kotakBbgCivicAmenities')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    this.drawSectionHeader('4. DETAILS OF APPROVALS VERIFIED');
    
    // a. Land Non Agricultural/ conversion permission
    let landConv = formatEmptyAsDash(this.getF('kotakBbgLandConversion') === 'Custom' ? this.getF('kotakBbgLandConversionCustom') : this.getF('kotakBbgLandConversion'));
    
    // b. Land Zoning/ Restrictions
    let landZoning = formatEmptyAsDash(this.getF('kotakBbgLandZoning') === 'Custom' ? this.getF('kotakBbgLandZoningCustom') : this.getF('kotakBbgLandZoning'));

    this.drawKeyValueRow([
      { label: 'a. Land Non Agricultural/ conversion permission', value: landConv, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);
    this.drawKeyValueRow([
      { label: 'b. Land Zoning/ Restrictions (if any)', value: landZoning, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // c. Approved plans Details
    let planStatus = this.getF('kotakBbgApprovedPlanStatus');
    let planNotAvail = planStatus === 'Approved Plan not available';
    let planDetails = planNotAvail ? 'NA' : this.getF('kotakBbgApprovedPlanDetails');
    let planStr = [planStatus, planDetails].filter(Boolean).join(' - ');
    this.drawKeyValueRow([
      { label: 'c. Approved plans Details', value: formatEmptyAsDash(planStr), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // d. Name of the Authority granting approvals
    let auth = formatEmptyAsDash(this.getF('kotakBbgAuthorityApprovals') === 'Custom' ? this.getF('kotakBbgAuthorityApprovalsCustom') : this.getF('kotakBbgAuthorityApprovals'));
    
    // e. Are the plans approved from competent authority?
    let plansApproved = (planNotAvail || this.getF('kotakBbgPlansApprovedNA')) ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgPlansApproved'));

    this.drawKeyValueRow([
      { label: 'd. Name of the Authority granting approvals', value: auth },
      { label: 'e. Are the plans approved from competent authority?', value: plansApproved },
    ]);

    // f. Commencement Certificate
    let commencementStatus = this.getF('kotakBbgCommencementStatus');
    let commencementStr = commencementStatus === 'Provided' ? `No: ${this.getF('kotakBbgCommencementNo') || '-'}, Date: ${fmtDate(this.getF('kotakBbgCommencementDate')) || '-'}` : formatEmptyAsDash(commencementStatus);

    // g. Occupation Certificate
    let occupationStatus = this.getF('kotakBbgOccupationStatus');
    let occupationStr = occupationStatus === 'Provided' ? `No: ${this.getF('kotakBbgOccupationNo') || '-'}, Date: ${fmtDate(this.getF('kotakBbgOccupationDate')) || '-'}` : formatEmptyAsDash(occupationStatus);

    this.drawKeyValueRow([
      { label: 'f. Commencement Certificate / Building Permit Details.', value: commencementStr },
      { label: 'g. Occupation/Completion certificate details.', value: occupationStr },
    ]);

    // h. Sale/lease deed details
    let deedType = this.getF('kotakBbgDeedTypeNA') ? 'NA' : (this.getF('kotakBbgDeedType') === 'Custom' ? this.getF('kotakBbgDeedTypeCustom') : this.getF('kotakBbgDeedType'));
    let deedNo = this.getF('kotakBbgDeedNoNA') ? 'NA' : this.getF('kotakBbgDeedNo');
    let deedDate = this.getF('kotakBbgDeedDateNA') ? 'NA' : fmtDate(this.getF('kotakBbgDeedDate'));
    let deedSale = this.getF('kotakBbgDeedSaleConsiderationNA') ? 'NA' : this.getF('kotakBbgDeedSaleConsideration');
    
    let deedParts = [];
    if (deedType) deedParts.push(deedType);
    if (deedNo) deedParts.push(deedNo === 'NA' ? 'No: NA' : `No: ${deedNo}`);
    if (deedDate) deedParts.push(deedDate === 'NA' ? 'Date: NA' : `Date: ${deedDate}`);
    if (deedSale) deedParts.push(deedSale === 'NA' ? 'Sale Consideration: NA' : `INR ${deedSale}`);
    let deedStr = deedParts.length > 0 ? deedParts.join(', ') : '';

    this.drawKeyValueRow([
      { label: 'h. Sale/lease deed details (Date, Reg No., Sale consideration etc)', value: formatEmptyAsDash(deedStr), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // i. Details of other documents perused
    let otherDocs = this.getF('kotakBbgOtherDocsNA') ? 'NA' : formatEmptyAsDash([
      ...(this.getF('kotakBbgOtherDocsList') || []),
      this.getF('kotakBbgOtherDocsCustomChecked') ? this.getF('kotakBbgOtherDocsCustom') : null
    ].filter(Boolean).join(', '));

    this.drawKeyValueRow([
      { label: 'i. Details of other documents perused (pl list)', value: otherDocs, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    this.drawSectionHeader('5. BUILDING/ FLAT/ OFFICE/ SHOP DETAILS');
    if (this.getF('kotakBbgNatureOfProperty') === 'Vacant Land' && !this.getF('kotakBbgSection5Override')) {
      this.drawKeyValueRow([{ label: 'This section is auto-disabled because Nature of Property is "Vacant Land".', value: '', labelWidth: CONTENT_W, valueWidth: 0 }]);
    } else {
      // a. Type of Construction/ Roofing/ Special architectural features
      let consType = this.getF('kotakBbgConstructionTypeNA') ? 'NA' : (this.getF('kotakBbgConstructionType') === 'Custom' ? this.getF('kotakBbgConstructionTypeCustom') : this.getF('kotakBbgConstructionType'));
      let roofSystem = this.getF('kotakBbgRoofingSystemNA') ? 'NA' : (this.getF('kotakBbgRoofingSystem') === 'Custom' ? this.getF('kotakBbgRoofingSystemCustom') : this.getF('kotakBbgRoofingSystem'));
      let specialFeatures = formatEmptyAsDash(this.getF('kotakBbgSpecialFeatures'));
      
      let constrParts = [];
      if (consType) constrParts.push(consType);
      if (roofSystem) constrParts.push(roofSystem === 'NA' ? 'Roof: NA' : `Roof: ${roofSystem}`);
      if (specialFeatures) constrParts.push(specialFeatures === 'NA' ? 'Features: NA' : `Features: ${specialFeatures}`);
      let constrStr = constrParts.length > 0 ? constrParts.join(', ') : '';

      this.drawKeyValueRow([
        { label: 'a. Type of Construction/ Roofing/ Special architectural features', value: formatEmptyAsDash(constrStr, true), labelWidth: 200, valueWidth: CONTENT_W - 200 },
      ]);

      // b. Year of construction
      let yearConst = this.getF('kotakBbgYearOfConstructionNA') ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgYearOfConstruction'));

      // c. Stage of construction in %
      let stage = this.getF('kotakBbgStageOfConstructionNA') ? 'NA' : `${this.getF('kotakBbgStageOfConstruction') || '100'}%`;

      this.drawKeyValueRow([
        { label: 'b. Year of construction', value: yearConst },
        { label: 'c. Stage of construction in % (if applicable)', value: stage },
      ]);

      // d. Residual age of the Property
      let residual = this.getF('kotakBbgResidualStructuralAge');

      // e. No of Floors
      let floorsStr = this.getF('kotakBbgNumberOfFloors');

      this.drawKeyValueRow([
        { label: 'd. Residual age of the Property', value: formatYearsValue(residual, '-') },
        { label: 'e. No of Floors', value: formatEmptyAsDash(floorsStr) },
      ]);

      // f. Quality of The Construction
      let quality = this.getF('kotakBbgQualityOfConstructionNA') ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgQualityOfConstruction') === 'Custom' ? this.getF('kotakBbgQualityOfConstructionCustom') : this.getF('kotakBbgQualityOfConstruction'));

      // g. Technical details (Finishing, interiors)
      let interiorStr = this.getF('kotakBbgTechnicalDetails');

      this.drawKeyValueRow([
        { label: 'f. Quality of The Construction', value: quality },
        { label: 'g. Technical details (Finishing, interiors)', value: formatEmptyAsDash(interiorStr) },
      ]);

      // h. Amenities provided in building/ Complex
      let amenitiesList = formatEmptyAsDash([
        ...(Array.isArray(this.getF('kotakBbgAmenities')) ? this.getF('kotakBbgAmenities') : []),
        this.getF('kotakBbgAmenitiesCustomChecked') ? this.getF('kotakBbgAmenitiesCustom') : null
      ].filter(Boolean).join(', '));

      // i. Usage of the property
      let usage = this.getF('kotakBbgUsageOfProperty') === 'Custom' ? this.getF('kotakBbgUsageOfPropertyCustom') : this.getF('kotakBbgUsageOfProperty');

      this.drawKeyValueRow([
        { label: 'h. Amenities provided in building/ Complex (lifts, parking etc)', value: amenitiesList },
        { label: 'i. Usage of the property', value: formatEmptyAsDash(usage) },
      ]);
    }

    this.drawSectionHeader('6. DETAILS OF MEASUREMENTS');
    
    // a. Area of land
    const landDetailsNA = this.getF('kotakBbgLandAreaDescriptiveDetailsNA');
    const landDetails = landDetailsNA ? 'NA' : this.getF('kotakBbgLandAreaDescriptiveDetails');
    
    let autoAcres = '';
    if (landDetails && !landDetailsNA) {
      const match = landDetails.match(/[\d,]+(\.\d+)?/);
      if (match) {
        const numStr = match[0].replace(/,/g, '');
        const acres = parseSafeFloat(numStr, NaN) / 43560;
        autoAcres = isNaN(acres) ? '' : acres.toFixed(3);
      }
    }
    
    let combinedLandValue = landDetailsNA ? 'NA' : formatEmptyAsDash(landDetails);
    if (autoAcres && autoAcres !== 'NA' && combinedLandValue !== 'NA' && combinedLandValue !== '-') {
      const acresText = `- AC.${autoAcres}Decs`;
      if (combinedLandValue.trim().endsWith(')')) {
        combinedLandValue = combinedLandValue.trim().slice(0, -1) + acresText + ')';
      } else {
        combinedLandValue += ` ${acresText}`;
      }
    }

    this.drawKeyValueRow([
      { label: 'a. Area of land (if applicable) supported by documentary proof, shape, dimensions and physical features FSI permissible, utilized, balance', value: combinedLandValue, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // b. Building/ flat/ office/ shop/ unit/ showroom area
    const isVacantLand6 = this.getF('kotakBbgNatureOfProperty') === 'Vacant Land';
    const buildingDetails = this.getF('kotakBbgBuildingAreaDetailsNA') || isVacantLand6 ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgBuildingAreaDetails'));
    this.drawKeyValueRow([
      { label: 'b. Building/ flat/ office/ shop/ unit/ showroom area (please specify the measurement unit, Area - Carpet, Built up, Super built up and basis of building area)', value: buildingDetails, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);
    
    // c. Deviations/ violations
    const devs = formatEmptyAsDash(this.getF('kotakBbgDeviations') === 'Custom' ? this.getF('kotakBbgDeviationsCustom') : this.getF('kotakBbgDeviations'));
    this.drawKeyValueRow([
      { label: 'c. Deviations/ violations (if any, please elaborate)', value: devs, labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    this.drawSectionHeader('7. VALUATION');
    
    // a. Details of Valuation methodology
    this.drawKeyValueRow([
      { label: 'a. Details of Valuation methodology and reason for the same', value: formatEmptyAsDash(this.getF('kotakBbgValuationMethodology')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // b. Comparables relied upon
    this.drawKeyValueRow([
      { label: 'b. Comparables relied upon (Minimum three)', value: formatEmptyAsDash(this.getF('kotakBbgComparablesRelied')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // c. Analysis of comparables
    this.drawKeyValueRow([
      { label: 'c. Analysis of comparables and basis for adopting a particular rate (Please exhaustively elaborate)', value: formatEmptyAsDash(this.getF('kotakBbgAnalysisComparables')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // d. Land Rate Adopted
    this.drawKeyValueRow([
      { label: 'd. Land Rate Adopted (if applicable) (INR per Sq.ft.)', value: this.getF('kotakBbgAdoptedLandRateNA') ? 'NA' : formatRatePerUnitValue(this.getF('kotakBbgAdoptedLandRate'), 'Sq.ft.', '-'), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // e. Building rate
    const isVacantLand7 = this.getF('kotakBbgNatureOfProperty') === 'Vacant Land';
    this.drawKeyValueRow([
      { label: 'e. Building/ flat/ office/ shop/ unit/ showroom rate (depreciated/ composite) adopted and reason for the same (Please exhaustively elaborate)', value: (this.getF('kotakBbgAdoptedBuildingRateNA') || isVacantLand7) ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgAdoptedBuildingRateDetails')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // f. Valuation calculations
    this.drawKeyValueRow([
      { label: 'f. Valuation calculations', value: formatEmptyAsDash(this.getF('kotakBbgValuationCalcSummary')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // g. Guideline rate
    this.drawKeyValueRow([
      { label: 'g. Guideline/ Circle/ Ready Reckoner Rate (INR per Sq.ft.)', value: this.getF('kotakBbgGuidelineRateNA') ? 'NA' : formatRatePerUnitValue(this.getF('kotakBbgGuidelineRate'), 'Sq.ft.', '-'), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // h. Guideline valuation
    this.drawKeyValueRow([
      { label: 'h. Guideline/ Circle/ Ready Reckoner Valuation (please elaborate)', value: formatEmptyAsDash(this.getF('kotakBbgGuidelineSummary')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    this.drawSectionHeader('8. SUMMARY');
    
    // a. Fair Market Value
    this.drawKeyValueRow([
      { label: 'a. Fair Market Value (To be rounded to the nearest Cr/Lakh)', value: formatEmptyAsDash(this.getF('kotakBbgFmvSummary')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    // b & c. Realizable & Distress Values
    this.drawKeyValueRow([
      { label: 'b. Realizable Value (To be rounded to the nearest Cr/Lakh)', value: formatEmptyAsDash(this.getF('kotakBbgRvSummary')) },
      { label: 'c. Distress Value (To be rounded to the nearest Cr/Lakh)', value: formatEmptyAsDash(this.getF('kotakBbgDvSummary')) },
    ]);

    // d. Insurable Value
    const isVacantLand8 = this.getF('kotakBbgNatureOfProperty') === 'Vacant Land';
    const isIvNA = this.getF('kotakBbgIvNA') !== undefined ? this.getF('kotakBbgIvNA') : isVacantLand8;
    this.drawKeyValueRow([
      { label: 'd. Insurable Value (To be rounded to the nearest Cr/Lakh)', value: isIvNA ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgIvSummary')), labelWidth: 200, valueWidth: CONTENT_W - 200 },
    ]);

    this.drawSectionHeader('9. REMARKS / OBSERVATIONS');
    this.drawKeyValueRow([
      { label: 'Executive Summary', value: formatEmptyAsDash(this.getF('kotakBbgExecSummary')), labelWidth: 200, valueWidth: CONTENT_W - 200, valueAlign: 'justify' },
    ]);
    
    this.drawKeyValueRow([
      { label: 'Important Notes', value: this.getF('kotakBbgSpecificRiskFactorsNA') ? 'NA' : formatEmptyAsDash(this.getF('kotakBbgSpecificRiskFactors')), labelWidth: 200, valueWidth: CONTENT_W - 200, valueAlign: 'justify' },
    ]);

    this.drawSectionHeader('10. DECLARATION');

    const isDeclared = this.getF('kotakBbgDeclarationConfirmed') === false || this.getF('kotakBbgDeclarationConfirmed') === 'false' ? false : true;
    if (isDeclared) {
      const siteVisitDate = fmtDate(this.getF('kotakBbgDateOfValuation')) || '';
      const clausesText = `I hereby declare that -\n(a) the Valuation Report prepared and the information contained herein is true and correct to the best of my knowledge and belief :\n(b) I have no direct or indirect interest in the property valued;\n(c) I have personally inspected the property on / I have deputed my employed qualified/ experienced site engineer for inspecting the property${siteVisitDate ? ` on ${siteVisitDate}` : ''}`;
      
      this.drawKeyValueRow([
        { label: 'a. ' + clausesText, value: '', labelWidth: CONTENT_W - 30, valueWidth: 0, labelAlign: 'justify' }
      ]);
    }
    
    const issueDate = fmtDate(this.getF('kotakBbgReportIssueDate')) || fmtDate(new Date().toISOString().split('T')[0]);
    const issuePlace = this.getF('kotakBbgReportIssuePlace') === 'Custom' ? this.getF('kotakBbgReportIssuePlaceCustom') : (this.getF('kotakBbgReportIssuePlace') || 'Bhubaneswar');
    const datePlaceText = `Date : ${issueDate}\nPlace : ${issuePlace}`;
    
    this.drawKeyValueRow([
      { label: datePlaceText, value: 'Signature / Stamp of empanelled valuer', labelWidth: (CONTENT_W - 30) / 2 }
    ]);

    await this.drawStandardAttachments(this.fields);
  }
}
