import { PDFBankRenderer, formatReportDate } from '../pdf-bank-renderer';
import { rgb } from 'pdf-lib';
import {
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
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
import { formatIndianCurrency, rupeesInWords } from '../numberToWords';
import { formatYearsValue, formatRupeesValue, formatRatePerUnitValue } from '../bank-input-constraints';

export class PDFIndusIndHLLAPRenderer extends PDFBankRenderer {
  private fields: any;
  private projectCode?: string;

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
    this.projectCode = opts.projectCode;
  }

  private getF(key: string, defaultVal: any = ''): any {
    return this.fields[key] ?? defaultVal;
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    return await this.save();
  }

  /**
   * Helper to draw a plain white table row (no container/label tint) with standard black borders.
   */
  private drawIndusPlainRow(
    cells: { text: string; width: number; bold?: boolean; align?: 'left' | 'center' | 'justify' }[]
  ) {
    const fontSize = FONT_SIZE;
    const pad = 3;
    const totalW = cells.reduce((sum, c) => sum + c.width, 0);
    const scale = totalW > 0 && Math.abs(totalW - CONTENT_W) > 0.01 ? CONTENT_W / totalW : 1;

    const scaled = cells.map((c) => {
      const width = c.width * scale;
      const lines = this.wrapText(
        c.text || '',
        Math.max(4, width - pad * 2),
        fontSize,
        Boolean(c.bold)
      );
      return { ...c, width, lines };
    });

    const maxLines = Math.max(1, ...scaled.map((c) => c.lines.length));
    const rowH = Math.max(18, maxLines * fontSize * LINE_HEIGHT + pad * 2);

    if (this.availableHeight < rowH) {
      this.addPage();
    } else {
      this.checkPageBreak(rowH);
    }

    const y = this.pdfY(this.cursorY);
    let curX = MARGIN_L;

    for (const c of scaled) {
      // Plain white fill (zero draft tint) + crisp black border
      this.page.drawRectangle({
        x: curX,
        y: y - rowH,
        width: c.width,
        height: rowH,
        color: rgb(1, 1, 1),
        borderColor: rgb(0, 0, 0),
        borderWidth: BORDER_W,
      });

      const textStartY = this.cursorY + pad + (rowH - pad * 2 - c.lines.length * fontSize * LINE_HEIGHT) / 2;
      for (let li = 0; li < c.lines.length; li++) {
        const lineY = this.pdfY(textStartY + li * fontSize * LINE_HEIGHT + fontSize * 0.85);
        const font = c.bold ? this.fontBold : this.fontRegular;
        const safeLine = this.sanitizeText(c.lines[li]);
        if (!safeLine) continue;
        let tx = curX + pad;
        if (c.align === 'center') {
          const tw = font.widthOfTextAtSize(safeLine, fontSize);
          tx = curX + Math.max(pad, (c.width - tw) / 2);
        }
        this.page.drawText(safeLine, {
          x: tx,
          y: lineY,
          size: fontSize,
          font,
          color: rgb(0, 0, 0),
        });
      }

      curX += c.width;
    }

    this.cursorY += rowH;
  }

  /**
   * Helper to draw a plain white outer-bordered row with left label and right value
   * and NO internal vertical divider (matches Declaration row R116).
   */
  private drawIndusPlainSplitRow(
    leftText: string,
    rightText: string,
    options?: { leftBold?: boolean; rightBold?: boolean; rightSize?: number }
  ) {
    const leftSize = FONT_SIZE;
    const rightSize = options?.rightSize ?? FONT_SIZE;
    const pad = 4;
    const rowH = Math.max(20, Math.max(leftSize, rightSize) * LINE_HEIGHT + pad * 2);

    if (this.availableHeight < rowH) {
      this.addPage();
    } else {
      this.checkPageBreak(rowH);
    }

    const y = this.pdfY(this.cursorY);
    this.page.drawRectangle({
      x: MARGIN_L,
      y: y - rowH,
      width: CONTENT_W,
      height: rowH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    const leftFont = options?.leftBold ? this.fontBold : this.fontRegular;
    const rightFont = options?.rightBold ? this.fontBold : this.fontRegular;
    const safeLeft = this.sanitizeText(leftText);
    const safeRight = this.sanitizeText(rightText);

    if (safeLeft) {
      this.page.drawText(safeLeft, {
        x: MARGIN_L + pad,
        y: this.pdfY(this.cursorY + rowH / 2 + leftSize * 0.35),
        size: leftSize,
        font: leftFont,
        color: rgb(0, 0, 0),
      });
    }
    if (safeRight) {
      const rw = rightFont.widthOfTextAtSize(safeRight, rightSize);
      this.page.drawText(safeRight, {
        x: MARGIN_L + CONTENT_W - pad - rw,
        y: this.pdfY(this.cursorY + rowH / 2 + rightSize * 0.35),
        size: rightSize,
        font: rightFont,
        color: rgb(0, 0, 0),
      });
    }

    this.cursorY += rowH;
  }

  /**
   * Helper to draw a plain white section header row with crisp black borders (e.g. "1", "GENERAL DETAILS")
   */
  private drawIndusSectionHeaderPlain(num: string, title: string) {
    const numW = 28;
    const titleW = CONTENT_W - numW;
    this.drawIndusPlainRow([
      { text: num, width: numW, bold: true, align: 'center' },
      { text: title, width: titleW, bold: true },
    ]);
  }

  /**
   * Helper to draw a plain white labeled row with sub-bullet letter (A..F) and optional bold emphasis
   */
  private drawIndusPlainItemRow(
    letter: string,
    label: string,
    value: string,
    valCol2?: string,
    valCol2Width?: number,
    options?: { labelBold?: boolean; valueBold?: boolean }
  ) {
    const numW = 28;
    const labelW = 210;
    const val2W = valCol2Width ?? (valCol2 !== undefined ? 110 : 0);
    const val1W = CONTENT_W - numW - labelW - val2W;
    const cols: { text: string; width: number; bold?: boolean; align?: 'left' | 'center' | 'justify' }[] = [
      { text: letter, width: numW, bold: true, align: 'center' },
      { text: label, width: labelW, bold: Boolean(options?.labelBold) },
      { text: value || '-', width: val1W, bold: Boolean(options?.valueBold) },
    ];
    if (valCol2 !== undefined) {
      cols.push({ text: valCol2 || '-', width: val2W, bold: Boolean(options?.valueBold) });
    }
    this.drawIndusPlainRow(cols);
  }

  /**
   * Helper to draw a section row with numbering (e.g. "1", "GENERAL DETAILS")
   */
  private drawIndusSectionHeader(num: string, title: string) {
    const numW = 28;
    const titleW = CONTENT_W - numW;

    this.drawKeyValueRow([
      {
        label: num,
        value: '',
        labelWidth: numW,
        valueWidth: 0,
        labelBold: true,
        highlight: true,
        hideBottom: false,
      },
      {
        label: title,
        value: '',
        labelWidth: titleW,
        valueWidth: 0,
        labelBold: true,
        highlight: true,
        hideBottom: false,
      },
    ]);
  }

  /**
   * Helper to draw a labeled row under a section with sub-bullet letter (A, B, C...)
   */
  private drawIndusRow(letter: string, label: string, value: string, valCol2?: string, valCol2Width?: number) {
    const numW = 28;
    const val2W = valCol2Width ?? (valCol2 !== undefined ? 110 : 0);
    const labelW = 210;
    const val1W = CONTENT_W - numW - labelW - val2W;

    const cols: any[] = [
      {
        label: letter,
        value: '',
        labelWidth: numW,
        valueWidth: 0,
        labelBold: true,
      },
      {
        label: label,
        value: '',
        labelWidth: labelW,
        valueWidth: 0,
        labelBold: false,
      },
      {
        label: '',
        value: value || '-',
        labelWidth: 0,
        valueWidth: val1W,
        valueBold: false,
      },
    ];

    if (valCol2 !== undefined) {
      cols.push({
        label: '',
        value: valCol2 || '-',
        labelWidth: 0,
        valueWidth: val2W,
        valueBold: false,
      });
    }

    this.drawKeyValueRow(cols);
  }

  async drawContent(): Promise<void> {
    // NOTE: init() already adds page 1. Do NOT call this.addPage() here.

    // C01 Main Title Banner (plain white, black text — zero draft container tint)
    const reportTitle =
      String(this.getF('indusReportTitle', 'Valuation Report for LAP – INDUSIND BANK LTD.')).trim() ||
      'Valuation Report for LAP – INDUSIND BANK LTD.';
    this.drawCenteredTitle(reportTitle, 14, true);
    this.advanceCursor(6);

    // ─────────────────────────────────────────────────────────────
    // C02: 1. GENERAL DETAILS (plain white, black borders)
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeaderPlain('1', 'GENERAL DETAILS');
    const reportDateRaw = String(this.getF('indusDateOfReport', '')).trim();
    const visitDateRaw = String(this.getF('indusDateOfVisit', '')).trim();
    const reportDateDisplay = reportDateRaw ? formatReportDate(reportDateRaw) : '-';
    const visitDateDisplay = visitDateRaw ? formatReportDate(visitDateRaw) : '-';

    this.drawIndusPlainItemRow(
      'A',
      'Valuation request given by',
      String(this.getF('indusValuationRequestedBy', '')).trim() || '-'
    );
    this.drawIndusPlainItemRow(
      'B',
      'The property is occupied by',
      String(this.getF('indusPropertyOccupiedBy', '')).trim() || '-'
    );
    this.drawIndusPlainItemRow(
      'C',
      'Purpose of valuation',
      String(this.getF('indusPurposeOfValuation', '')).trim() || '-'
    );
    this.drawIndusPlainItemRow('D', 'Date of Valuation report', reportDateDisplay);
    this.drawIndusPlainItemRow(
      'E',
      'Valuation done by (Name of field engineer) & date of visit',
      String(this.getF('indusFieldEngineerName', '')).trim() || '-',
      visitDateDisplay,
      110
    );
    this.drawIndusPlainItemRow(
      'F',
      'Name of the person who has done assessment of FMV & vetted field investigation report & signed the report',
      String(this.getF('indusVettedByName', '')).trim() || '-'
    );

    // ─────────────────────────────────────────────────────────────
    // C03: 2. CUSTOMER DETAILS (plain white, black borders; bold parity with Sheet1 (2))
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeaderPlain('2', 'CUSTOMER DETAILS');
    const appNoDisplay = this.getF('indusApplicationNumberNA', false)
      ? 'N.A.'
      : String(this.getF('indusApplicationNumber', '')).trim() || '-';

    this.drawIndusPlainItemRow(
      'A',
      'Name of Customer/Applicant',
      String(this.getF('indusCustomerName', '')).trim() || '-',
      undefined,
      undefined,
      { labelBold: true, valueBold: true }
    );
    this.drawIndusPlainItemRow(
      'B',
      'Application Number (of file)',
      appNoDisplay,
      undefined,
      undefined,
      { labelBold: false, valueBold: true }
    );
    this.drawIndusPlainItemRow(
      'C',
      'Property Owner Name (as reported)',
      String(this.getF('indusPropertyOwnerName', '')).trim() || '-'
    );
    this.drawIndusPlainItemRow(
      'D',
      'Name of the person met (With phone no)',
      String(this.getF('indusPersonMetAtSite', '')).trim() || '-'
    );

    // ─────────────────────────────────────────────────────────────
    // C04: 3. PROPERTY DETAILS (plain white, black borders; uniform font size)
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeaderPlain('3', 'PROPERTY DETAILS');
    const legalAddrDisplay = this.getF('indusPropertyAddressLegalNA', false)
      ? 'N.A.'
      : String(this.getF('indusPropertyAddressLegal', '')).trim() || '-';
    const landmarkDisplay = this.getF('indusNearbyLandmarkNA', false)
      ? 'N.A.'
      : String(this.getF('indusNearbyLandmark', '')).trim() || '-';

    this.drawIndusPlainItemRow(
      'A',
      'Address of Property (at site) i.e. Postal address with Pin-code & Phone no of customer',
      String(this.getF('indusPropertyAddressSite', '')).trim() || '-'
    );
    this.drawIndusPlainItemRow(
      'B',
      'Address as per Legal document (Sur.no/ Kh. no / Plot no)',
      legalAddrDisplay
    );
    this.drawIndusPlainItemRow('C', 'Nearby landmark', landmarkDisplay);

    // ─────────────────────────────────────────────────────────────
    // C05 & C06: 4. DOCUMENT DETAILS (plain white, black borders)
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeaderPlain('4', 'DOCUMENT DETAILS');

    const numW = 28;
    const labelW = 132;
    const ynW = 44;
    const authW = 134;
    const dateNumW = CONTENT_W - numW - labelW - ynW - authW;

    const cleanYN = (v: unknown) => {
      const s = String(v ?? '').trim();
      return s === 'Yes' || s === 'No' ? s : '-';
    };

    const drawDocRowPlain = (
      letter: string,
      docTitle: string,
      providedRaw: unknown,
      authRaw: unknown,
      authNA: boolean,
      dateNumRaw: unknown,
      dateNumNA: boolean
    ) => {
      const yn = cleanYN(providedRaw);
      const authText = yn === 'No' || authNA ? 'N.A.' : String(authRaw ?? '').trim() || '-';
      const dateText = yn === 'No' || dateNumNA ? 'N.A.' : String(dateNumRaw ?? '').trim() || '-';
      this.drawIndusPlainRow([
        { text: letter, width: numW, bold: true, align: 'center' },
        { text: docTitle, width: labelW, bold: false },
        { text: yn, width: ynW, bold: true, align: 'center' },
        { text: `Approving Authority: ${authText}`, width: authW, bold: false },
        { text: `Approval date & Number: ${dateText}`, width: dateNumW, bold: false },
      ]);
    };

    drawDocRowPlain(
      'A',
      'Layout Plan Provided',
      this.getF('indusLayoutPlanProvided', ''),
      this.getF('indusLayoutAuthority', ''),
      Boolean(this.getF('indusLayoutAuthorityNA', false)),
      this.getF('indusLayoutDateNumber', ''),
      Boolean(this.getF('indusLayoutDateNumberNA', false))
    );
    drawDocRowPlain(
      'B',
      'Building Plan Provided',
      this.getF('indusBuildingPlanProvided', ''),
      this.getF('indusBuildingAuthority', ''),
      Boolean(this.getF('indusBuildingAuthorityNA', false)),
      this.getF('indusBuildingDateNumber', ''),
      Boolean(this.getF('indusBuildingDateNumberNA', false))
    );
    drawDocRowPlain(
      'C',
      'Construction permission',
      this.getF('indusConstPermissionProvided', ''),
      this.getF('indusConstAuthority', ''),
      Boolean(this.getF('indusConstAuthorityNA', false)),
      this.getF('indusConstDateNumber', ''),
      Boolean(this.getF('indusConstDateNumberNA', false))
    );

    const approvedUsageDisplay = this.getF('indusApprovedUsageNA', false)
      ? 'N.A.'
      : String(this.getF('indusApprovedUsage', '')).trim() || '-';
    const usageSiteDisplay = this.getF('indusUsageAtSiteNA', false)
      ? 'N.A.'
      : String(this.getF('indusUsageAtSite', '')).trim() || '-';
    const docListDisplay = this.getF('indusDocListPerusalNA', false)
      ? 'N.A.'
      : String(this.getF('indusDocListPerusal', '')).trim() || '-';

    this.drawIndusPlainItemRow('D', 'Type of approved usage as per plan', approvedUsageDisplay);
    this.drawIndusPlainItemRow('E', 'Type of Usage at site', usageSiteDisplay);
    this.drawIndusPlainItemRow(
      'F',
      'List of property document produced for perusal',
      docListDisplay
    );

    // ─────────────────────────────────────────────────────────────
    // C07–C11: 5. PHYSICAL DETAILS (plain white, black borders)
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeaderPlain('5', 'PHYSICAL DETAILS');

    const cleanVal = (v: unknown, isNA = false) => {
      if (isNA) return 'N.A.';
      const s = String(v ?? '').trim();
      return s || '-';
    };
    const fmtYears = (v: unknown, isNA = false) => {
      if (isNA) return 'N.A.';
      const s = String(v ?? '').trim();
      if (!s) return '-';
      if (/^n\/?\.?a\.?$/i.test(s)) return 'N.A.';
      const m = s.match(/\d+/);
      return m ? `${m[0]}-Years` : s;
    };

    // C07: 5.A Boundaries on Site
    const bNumW = 28;
    const bTitleW = 100;
    const bDirW = 60;
    const bDocW = 150;
    const bSiteW = CONTENT_W - bNumW - bTitleW - bDirW - bDocW;

    this.drawIndusPlainRow([
      { text: 'A', width: bNumW, bold: true, align: 'center' },
      { text: 'Boundaries on Site', width: bTitleW, bold: true },
      { text: 'Directions', width: bDirW, bold: true },
      { text: 'As per documents', width: bDocW, bold: true },
      { text: 'Actual at site', width: bSiteW, bold: true },
    ]);

    for (const dir of ['East', 'West', 'North', 'South']) {
      const docNA = Boolean(this.getF(`indusBoundary${dir}DocNA`, false));
      const docText = docNA ? 'N.A.' : String(this.getF(`indusBoundary${dir}Doc`, '')).trim() || '-';
      const siteText = String(this.getF(`indusBoundary${dir}Site`, '')).trim() || '-';
      this.drawIndusPlainRow([
        { text: '', width: bNumW },
        { text: '', width: bTitleW },
        { text: dir, width: bDirW },
        { text: docText, width: bDocW },
        { text: siteText, width: bSiteW },
      ]);
    }

    // C08: 5.B Boundaries Matching & Remarks
    const bMatchW = 70;
    const bRemLabelW = 60;
    const bRemValW = CONTENT_W - numW - 140 - bMatchW - bRemLabelW;
    this.drawIndusPlainRow([
      { text: 'B', width: numW, bold: true, align: 'center' },
      { text: 'Boundaries Matching', width: 140 },
      {
        text: cleanVal(this.getF('indusBoundariesMatching', ''), Boolean(this.getF('indusBoundariesMatchingNA', false))),
        width: bMatchW,
        bold: true,
        align: 'center',
      },
      { text: 'Remarks', width: bRemLabelW, bold: true },
      {
        text: cleanVal(this.getF('indusBoundariesRemarks', ''), Boolean(this.getF('indusBoundariesRemarksNA', false))),
        width: bRemValW,
      },
    ]);

    // C09: 5.C–5.L Plot, Locality & Property Info
    this.drawIndusPlainItemRow(
      'C',
      'Plot details as per document',
      cleanVal(this.getF('indusPlotDetailsDoc', ''), Boolean(this.getF('indusPlotDetailsDocNA', false)))
    );
    this.drawIndusPlainItemRow('D', 'Flat / Plot demarcated at site', cleanVal(this.getF('indusPlotDemarcated', '')));
    this.drawIndusPlainItemRow(
      'E',
      'Approved Land/Building Use.',
      cleanVal(this.getF('indusApprovedLandUse', ''), Boolean(this.getF('indusApprovedLandUseNA', false)))
    );
    this.drawIndusPlainItemRow('F', 'Infrastructure of the surrounding area', cleanVal(this.getF('indusSurroundingInfrastructure', '')));
    this.drawIndusPlainItemRow('G', 'Nature of Locality', cleanVal(this.getF('indusNatureOfLocality', '')));
    this.drawIndusPlainItemRow('H', 'Class of Locality', cleanVal(this.getF('indusClassOfLocality', '')));
    this.drawIndusPlainItemRow('I', 'Property Location', cleanVal(this.getF('indusPropertyLocationLimit', '')));
    this.drawIndusPlainItemRow('J', 'Distance from Indusind office (Km)', cleanVal(this.getF('indusDistanceFromOffice', '')));
    this.drawIndusPlainItemRow(
      'K',
      'Electricity service connection',
      cleanVal(this.getF('indusElectricityConnection', ''), Boolean(this.getF('indusElectricityConnectionNA', false)))
    );
    this.drawIndusPlainItemRow('L', 'Type of Property', cleanVal(this.getF('indusTypeOfProperty', '')));

    // C10: 5.M Property description (Floor-wise) Table
    const fTitleW = 112;
    const fCntW = 58;
    const fUsageW = CONTENT_W - numW - fTitleW - fCntW * 4;

    this.drawIndusPlainRow([
      { text: 'M', width: numW, bold: true, align: 'center' },
      { text: 'Property description (Floor-wise)', width: fTitleW, bold: true },
      { text: 'No. of Rooms', width: fCntW, bold: true, align: 'center' },
      { text: 'No. of Kitchens', width: fCntW, bold: true, align: 'center' },
      { text: 'No. of Bathrooms', width: fCntW, bold: true, align: 'center' },
      { text: 'No. of Hall', width: fCntW, bold: true, align: 'center' },
      { text: 'Usage & Remarks if any', width: fUsageW, bold: true },
    ]);

    const floorItems: any[] = this.getF('indusFloorDescriptionItems', []);
    for (const item of floorItems) {
      const inc = item.included !== false;
      const cleanCnt = (v: unknown) => {
        if (!inc) return '';
        const s = String(v ?? '').trim();
        return !s || s === '`' ? '-' : s;
      };
      this.drawIndusPlainRow([
        { text: '', width: numW },
        { text: String(item.floor || ''), width: fTitleW },
        { text: cleanCnt(item.rooms), width: fCntW, align: 'center' },
        { text: cleanCnt(item.kitchens), width: fCntW, align: 'center' },
        { text: cleanCnt(item.bathrooms), width: fCntW, align: 'center' },
        { text: cleanCnt(item.halls), width: fCntW, align: 'center' },
        { text: inc ? (item.usageNA ? 'N.A.' : String(item.usage || '').trim() || '-') : '', width: fUsageW },
      ]);
    }

    // C11: 5.N–5.R Structure, Finishing, Age & Amenities
    this.drawIndusPlainItemRow(
      'N',
      'Type of Structure',
      cleanVal(this.getF('indusTypeOfStructure', ''), Boolean(this.getF('indusTypeOfStructureNA', false)))
    );

    const intLabelW = 100;
    const intValW = 115;
    const extLabelW = 70;
    const extValW = CONTENT_W - numW - intLabelW - intValW - extLabelW;
    this.drawIndusPlainRow([
      { text: 'O', width: numW, bold: true, align: 'center' },
      { text: 'Interiors finishing', width: intLabelW },
      {
        text: cleanVal(this.getF('indusInteriorsFinishing', ''), Boolean(this.getF('indusInteriorsFinishingNA', false))),
        width: intValW,
        bold: true,
      },
      { text: 'Exteriors', width: extLabelW },
      {
        text: cleanVal(this.getF('indusExteriorsFinishing', ''), Boolean(this.getF('indusExteriorsFinishingNA', false))),
        width: extValW,
        bold: true,
      },
    ]);

    this.drawIndusPlainItemRow(
      'P',
      'Maintenance level',
      cleanVal(this.getF('indusMaintenanceLevel', ''), Boolean(this.getF('indusMaintenanceLevelNA', false)))
    );

    const ageLabelW = 100;
    const ageValW = 115;
    const resLabelW = 120;
    const resValW = CONTENT_W - numW - ageLabelW - ageValW - resLabelW;
    this.drawIndusPlainRow([
      { text: 'Q', width: numW, bold: true, align: 'center' },
      { text: 'Age of Property', width: ageLabelW },
      {
        text: fmtYears(this.getF('indusAgeOfProperty', ''), Boolean(this.getF('indusAgeOfPropertyNA', false))),
        width: ageValW,
      },
      { text: 'Residual age (in years):', width: resLabelW },
      {
        text: fmtYears(this.getF('indusResidualAge', ''), Boolean(this.getF('indusResidualAgeNA', false))),
        width: resValW,
      },
    ]);

    this.drawIndusPlainItemRow(
      'R',
      'Amenities',
      cleanVal(this.getF('indusAmenities', ''), Boolean(this.getF('indusAmenitiesNA', false)))
    );

    // ─────────────────────────────────────────────────────────────
    // C12: 6. OCCUPANCY DETAILS (plain white, black borders, centered values, no C0 letter prefixes)
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeaderPlain('6', 'OCCUPANCY DETAILS');

    const occCol1W = 165;
    const occVal1W = 90;
    const occCol2W = 90;
    const occVal2W = CONTENT_W - occCol1W - occVal1W - occCol2W;

    const rentNA = Boolean(this.getF('indusRentalValueNA', false));
    const rentRaw = String(this.getF('indusRentalValue', '')).replace(/[^0-9.]/g, '');
    const rentDisplay = rentNA
      ? 'N.A.'
      : rentRaw
        ? `Rs. ${formatIndianCurrency(Math.round(parseFloat(rentRaw)))}/-`
        : String(this.getF('indusRentalValue', '')).trim() || '-';

    const compDisplay = this.getF('indusCompletionStatusNA', false)
      ? 'N.A.'
      : String(this.getF('indusCompletionStatus', '')).trim() || '-';

    this.drawIndusPlainRow([
      { text: 'Status of Occupancy (Mention floor wise)', width: occCol1W },
      { text: String(this.getF('indusOccupancyStatus', '')).trim() || '-', width: occVal1W, align: 'center' },
      { text: 'Occupied by', width: occCol2W },
      {
        text: this.getF('indusOccupiedByNA', false)
          ? 'N.A.'
          : String(this.getF('indusOccupiedBy', '')).trim() || '-',
        width: occVal2W,
        align: 'center',
      },
    ]);

    this.drawIndusPlainRow([
      { text: 'Relationship of Occupant with customer', width: occCol1W },
      {
        text: this.getF('indusRelationshipOccupantNA', false)
          ? 'NA'
          : String(this.getF('indusRelationshipOccupant', '')).trim() || '-',
        width: occVal1W,
        align: 'center',
      },
      { text: 'Since', width: occCol2W },
      {
        text: this.getF('indusOccupantSinceNA', false)
          ? 'N.A.'
          : String(this.getF('indusOccupantSince', '')).trim() || '-',
        width: occVal2W,
        align: 'center',
      },
    ]);

    this.drawIndusPlainRow([
      { text: 'Completion Status of building / property', width: occCol1W },
      { text: compDisplay, width: occVal1W, align: 'center' },
      { text: 'Rental value', width: occCol2W },
      { text: rentDisplay, width: occVal2W, align: 'center' },
    ]);

    // ─────────────────────────────────────────────────────────────
    // C13: 7. Specific comments on property :- (inline single-row, plain white, black borders)
    // ─────────────────────────────────────────────────────────────
    const commentDisplay = this.getF('indusSpecificCommentsNA', false)
      ? 'N.A.'
      : String(this.getF('indusSpecificComments', '')).trim() || '-';
    this.drawIndusPlainItemRow(
      '7',
      'Specific comments on property :-',
      commentDisplay,
      undefined,
      undefined,
      { labelBold: false, valueBold: false }
    );

    // ─────────────────────────────────────────────────────────────
    // C14–C20: 8. VALUATION (plain white, black borders; clean suffixes & N.A. parity)
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeaderPlain('8', 'VALUATION');

    const sec8aNA = Boolean(this.getF('indus8aNA', this.getF('indusValuationMode', 'land_building') === 'flat'));
    const sec8bNA = Boolean(this.getF('indus8bNA', this.getF('indusValuationMode', 'land_building') !== 'flat'));

    const fmtSqft = (v: unknown, na = false) => {
      if (na || sec8aNA) return 'N.A.';
      const s = String(v ?? '').trim();
      if (!s || /^n\/?\.?a\.?$/i.test(s)) return 'N.A.';
      const n = parseFloat(s.replace(/[^0-9.\-]/g, ''));
      return Number.isFinite(n) ? `${n.toFixed(2)} sqft` : s;
    };
    const fmtRateSqft = (v: unknown, na = false) => {
      if (na) return 'N.A.';
      const s = String(v ?? '').trim();
      if (!s || /^n\/?\.?a\.?$/i.test(s)) return 'N.A.';
      const n = parseFloat(s.replace(/[^0-9.\-]/g, ''));
      return Number.isFinite(n) ? `@ Rs.${formatIndianCurrency(Math.round(n))}/- Per Sqft` : s;
    };

    // 8.a Row House / Bungalow / Kothi (Land & Building)
    this.drawIndusPlainRow([
      { text: 'a', width: 28, bold: true, align: 'center' },
      { text: 'Area details & deviations ( Row house / Bungalow / Kothi )', width: CONTENT_W - 28, bold: true },
    ]);

    const vCol1W = 160;
    const vCol2W = (CONTENT_W - vCol1W) / 2;

    this.drawIndusPlainRow([
      { text: 'Description', width: vCol1W, bold: true },
      { text: 'Approved Area (As per Bylaws/Plan)', width: vCol2W, bold: true, align: 'center' },
      { text: 'Actual area (as per measured)', width: vCol2W, bold: true, align: 'center' },
    ]);

    this.drawIndusPlainRow([
      { text: 'Land area', width: vCol1W },
      { text: fmtSqft(this.getF('indusValuationLandAreaApp', '')), width: vCol2W, align: 'center' },
      { text: fmtSqft(this.getF('indusValuationLandAreaAct', '')), width: vCol2W, align: 'center' },
    ]);

    const bldgRows8: any[] = Array.isArray(this.fields.indusBldgValueRows) ? this.fields.indusBldgValueRows : [];
    for (const r of bldgRows8) {
      this.drawIndusPlainRow([
        { text: String(r?.desc || ''), width: vCol1W },
        { text: fmtSqft(r?.appArea, Boolean(r?.appNA)), width: vCol2W, align: 'center' },
        { text: fmtSqft(r?.actArea, Boolean(r?.actNA)), width: vCol2W, align: 'center' },
      ]);
    }

    this.drawIndusPlainRow([
      { text: 'Total Built-up Area', width: vCol1W, bold: true },
      { text: fmtSqft(this.getF('indusTotalAppBUA', '')), width: vCol2W, bold: true, align: 'center' },
      { text: fmtSqft(this.getF('indusTotalActBUA', '')), width: vCol2W, bold: true, align: 'center' },
    ]);

    // C15: Land rates
    const lrLabelW = 240;
    const lrValW = CONTENT_W - lrLabelW;
    const unit8a = String(this.getF('indusLandRateUnit', 'Per Sq.ft'));
    const adopted8aStr = sec8aNA
      ? 'N.A.'
      : this.getF('indusLandRateAdopted', '')
        ? `Rs.${formatIndianCurrency(Math.round(parseFloat(String(this.getF('indusLandRateAdopted', '0')).replace(/[^0-9.]/g, '')) || 0))}/- ${unit8a}`
        : '-';

    this.drawIndusPlainRow([
      { text: 'Prevailing Market Range/ Rate of Land in the locality', width: lrLabelW },
      { text: sec8aNA ? 'N.A.' : String(this.getF('indusPrevailingLandRange', '')).trim() || '-', width: lrValW },
    ]);
    this.drawIndusPlainRow([
      { text: `Land Rate adopted in Rs. (${unit8a})`, width: lrLabelW },
      { text: adopted8aStr, width: lrValW },
    ]);
    this.drawIndusPlainRow([
      { text: 'Total Land value:', width: lrLabelW, bold: true },
      { text: sec8aNA ? 'N.A.' : String(this.getF('indusTotalLandValue', '')).trim() || '-', width: lrValW, bold: true },
    ]);

    // C16: Building value rows
    const bvLabelW = 165;
    const bvAreaW = 85;
    const bvRateW = 125;
    const bvTotW = CONTENT_W - bvLabelW - bvAreaW - bvRateW;

    this.drawIndusPlainRow([
      { text: 'Building value (as per approved area)', width: bvLabelW, bold: true },
      { text: 'Area', width: bvAreaW, bold: true, align: 'center' },
      { text: 'Rate (Per sqft)', width: bvRateW, bold: true, align: 'center' },
      { text: 'Total', width: bvTotW, bold: true, align: 'center' },
    ]);

    for (const b of bldgRows8) {
      const na = sec8aNA || Boolean(b?.areaNA);
      const tRaw = String(b?.total ?? '').replace(/[^0-9.]/g, '');
      const tStr = na ? 'N.A.' : tRaw ? `Rs.${formatIndianCurrency(Math.round(parseFloat(tRaw)))}/-` : '-';
      this.drawIndusPlainRow([
        { text: String(b?.desc || ''), width: bvLabelW },
        { text: fmtSqft(b?.area, na), width: bvAreaW, align: 'center' },
        { text: fmtRateSqft(b?.rate, na), width: bvRateW, align: 'center' },
        { text: tStr, width: bvTotW, align: 'center' },
      ]);
    }

    // C17: Summary
    this.drawIndusPlainRow([
      { text: 'Total Construction:', width: CONTENT_W - bvTotW, bold: true },
      { text: sec8aNA ? 'N.A.' : String(this.getF('indusTotalConstructionVal', '')).trim() || '-', width: bvTotW, bold: true, align: 'center' },
    ]);

    const depLabelW = 240;
    const depPctW = 135;
    const depTotW = CONTENT_W - depLabelW - depPctW;
    this.drawIndusPlainRow([
      { text: 'Depreciation considered (on building value)', width: depLabelW },
      { text: sec8aNA ? 'N.A.' : String(this.getF('indusDepreciationPctText', '')).trim() || '-', width: depPctW, align: 'center' },
      { text: sec8aNA ? 'N.A.' : String(this.getF('indusDepreciatedConstVal', '')).trim() || '-', width: depTotW, align: 'center' },
    ]);
    this.drawIndusPlainRow([
      { text: 'Total value of construction (after depreciated)', width: depLabelW + depPctW, bold: true },
      { text: sec8aNA ? 'N.A.' : String(this.getF('indusFinalConstVal', '')).trim() || '-', width: depTotW, bold: true, align: 'center' },
    ]);
    this.drawIndusPlainRow([
      { text: 'Fair market value of the property (Land & Building):', width: depLabelW + depPctW, bold: true },
      { text: sec8aNA ? 'N.A.' : String(this.getF('indusTotalFMV8a', '')).trim() || '-', width: depTotW, bold: true, align: 'center' },
    ]);

    // C18 & C19: 8.b Flat / Shop (clean — no stray 'Sqft' on rupee rows or duplicate '/-')
    this.drawIndusPlainRow([
      { text: 'b', width: 28, bold: true, align: 'center' },
      { text: 'Area details & deviations (Flat /Shop)', width: CONTENT_W - 28, bold: true },
    ]);

    const f8Col1W = 195;
    const f8Col2W = (CONTENT_W - f8Col1W) / 2;
    this.drawIndusPlainRow([
      { text: '', width: f8Col1W },
      { text: 'As per approved Plan', width: f8Col2W, bold: true, align: 'center' },
      { text: 'Actual area (as observed/measured)', width: f8Col2W, bold: true, align: 'center' },
    ]);

    const flatValCell = (v: unknown, na: boolean, unit = '') => {
      if (sec8bNA || na) return 'N.A.';
      const s = String(v ?? '').trim();
      if (!s || /^n\/?\.?a\.?$/i.test(s)) return 'N.A.';
      if (unit === 'Rs.') {
        const n = parseFloat(s.replace(/[^0-9.]/g, ''));
        return Number.isFinite(n) ? `Rs.${formatIndianCurrency(Math.round(n))}/-` : s;
      }
      if (unit === 'sqft') return `${s} sqft`;
      if (unit === '%') return `${s}%`;
      return s;
    };

    const flatTableRows = [
      ['Land Area/UDS (wherever possible)', flatValCell(this.getF('indusFlatApp_UDS'), Boolean(this.getF('indusFlatApp_UDSNA')), 'sqft'), flatValCell(this.getF('indusFlatAct_UDS'), Boolean(this.getF('indusFlatAct_UDSNA')), 'sqft')],
      ['Built up area (mandatory as per actual measurement)', flatValCell(this.getF('indusFlatApp_BUA'), Boolean(this.getF('indusFlatApp_BUANA')), 'sqft'), flatValCell(this.getF('indusFlatAct_BUA'), false, 'sqft')],
      ['Terrace Area', flatValCell(this.getF('indusFlatApp_Terrace'), Boolean(this.getF('indusFlatApp_TerraceNA')), 'sqft'), flatValCell(this.getF('indusFlatAct_Terrace'), Boolean(this.getF('indusFlatAct_TerraceNA')), 'sqft')],
      ['Super Built up/Saleable area', flatValCell(this.getF('indusFlatApp_SBUA'), Boolean(this.getF('indusFlatApp_SBUANA')), 'sqft'), flatValCell(this.getF('indusFlatAct_SBUA'), Boolean(this.getF('indusFlatAct_SBUANA')), 'sqft')],
      ['Prevailing Market rate', flatValCell(this.getF('indusFlatRateApp'), Boolean(this.getF('indusFlatRateAppNA')), 'Rs.'), flatValCell(this.getF('indusFlatRateAct'), Boolean(this.getF('indusFlatRateActNA')), 'Rs.')],
      ['Flat/Shop/ value (as per approved area)', flatValCell(this.getF('indusFlatValApp'), Boolean(this.getF('indusFlatValAppNA')), 'Rs.'), flatValCell(this.getF('indusFlatValAct'), Boolean(this.getF('indusFlatValActNA')), 'Rs.')],
      ['Terrace', flatValCell(this.getF('indusFlatTerrValApp'), Boolean(this.getF('indusFlatApp_TerraceNA')), 'Rs.'), flatValCell(this.getF('indusFlatTerrValAct'), Boolean(this.getF('indusFlatAct_TerraceNA')), 'Rs.')],
      ['Amenities cost', flatValCell(this.getF('indusFlatAmenitiesApp'), Boolean(this.getF('indusFlatAmenitiesAppNA')), 'Rs.'), flatValCell(this.getF('indusFlatAmenitiesAct'), Boolean(this.getF('indusFlatAmenitiesActNA')), 'Rs.')],
      ['Depreciation considered (on building value)', flatValCell(this.getF('indusFlatDepPct'), Boolean(this.getF('indusFlatDepNA')), '%'), flatValCell(this.getF('indusFlatDepAmt'), Boolean(this.getF('indusFlatDepNA')), 'Rs.')],
    ];

    for (const [label, appT, actT] of flatTableRows) {
      this.drawIndusPlainRow([
        { text: label, width: f8Col1W },
        { text: appT, width: f8Col2W, align: 'center' },
        { text: actT, width: f8Col2W, align: 'center' },
      ]);
    }

    this.drawIndusPlainRow([
      { text: 'Fair market value of the Flat Rs.', width: f8Col1W, bold: true },
      { text: sec8bNA ? 'NA' : String(this.getF('indusFlatFMV', 'NA')), width: CONTENT_W - f8Col1W, bold: true, align: 'center' },
    ]);
    this.drawIndusPlainRow([
      { text: 'Fair market value of the Terrace Rs.', width: f8Col1W },
      { text: this.getF('indusTerraceFMVNA', sec8bNA) ? 'NA' : String(this.getF('indusTerraceFMV', 'NA')), width: CONTENT_W - f8Col1W, align: 'center' },
    ]);
    this.drawIndusPlainRow([
      { text: 'Fair market value of the property Rs.', width: f8Col1W, bold: true },
      { text: sec8bNA ? 'NA' : String(this.getF('indusPropertyFMVFlat', 'NA')), width: CONTENT_W - f8Col1W, bold: true, align: 'center' },
    ]);

    // C20: 8.c Remarks (no stray '/-')
    this.drawIndusPlainRow([
      { text: 'c', width: 28, bold: true, align: 'center' },
      { text: 'Remarks', width: 130, bold: true },
      {
        text: this.getF('indusValuationRemarksNA', false)
          ? 'NA'
          : String(this.getF('indusValuationRemarks', '')).trim() || '-',
        width: CONTENT_W - 158,
      },
    ]);

    // ─────────────────────────────────────────────────────────────
    // C21 & C22: SPECIFIC DETAILS OF DEVIATION AT SITE (plain white, black borders)
    // ─────────────────────────────────────────────────────────────
    this.drawCenteredTitle('SPECIFIC DETAILS OF DEVIATION AT SITE', 12, true);

    const devCol1W = 140;
    const devCol2W = 75;
    const devCol3W = 75;
    const devCol4W = 92;
    const devCol5W = CONTENT_W - devCol1W - devCol2W - devCol3W - devCol4W;

    this.drawIndusPlainRow([
      { text: 'Detail', width: devCol1W, bold: true, align: 'center' },
      { text: 'As Per Approved', width: devCol2W, bold: true, align: 'center' },
      { text: 'As per Site', width: devCol3W, bold: true, align: 'center' },
      { text: 'Deviation in Sqft', width: devCol4W, bold: true, align: 'center' },
      { text: 'Percentage of deviation', width: devCol5W, bold: true, align: 'center' },
    ]);

    const deviationRows: any[] = Array.isArray(this.fields.indusDeviationRows)
      ? this.fields.indusDeviationRows
      : [];

    for (const dr of deviationRows) {
      const rNA = Boolean(dr?.rowNA);
      this.drawIndusPlainRow([
        { text: String(dr?.detail || ''), width: devCol1W },
        { text: rNA ? 'N.A.' : String(dr?.app ?? '-'), width: devCol2W, align: 'center' },
        { text: rNA ? 'N.A.' : String(dr?.site ?? '-'), width: devCol3W, align: 'center' },
        { text: rNA ? 'N.A.' : String(dr?.dev ?? '-'), width: devCol4W, align: 'center' },
        { text: rNA ? 'N.A.' : dr?.pctNA ? 'NA' : String(dr?.pct ?? '-'), width: devCol5W, align: 'center' },
      ]);
    }

    // Setbacks sub-header & rows
    const sbAllNA = Boolean(this.getF('indusSetbacksNA', true));
    this.drawIndusPlainRow([
      { text: 'Setbacks:', width: devCol1W, bold: true },
      { text: String(this.getF('indusSetbackPlanNote', sbAllNA ? 'Plan details not provided' : '')), width: CONTENT_W - devCol1W },
    ]);

    const setbackRows: any[] = Array.isArray(this.fields.indusSetbackRows)
      ? this.fields.indusSetbackRows
      : [
          { side: 'Front', rowNA: true },
          { side: 'Rear', rowNA: true },
          { side: 'Left', rowNA: true },
          { side: 'Right', rowNA: true },
        ];

    for (const sb of setbackRows) {
      const na = sbAllNA || Boolean(sb?.rowNA);
      this.drawIndusPlainRow([
        { text: String(sb?.side || ''), width: devCol1W },
        { text: na ? 'N.A.' : String(sb?.app ?? '-'), width: devCol2W, align: 'center' },
        { text: na ? 'N.A.' : String(sb?.site ?? '-'), width: devCol3W, align: 'center' },
        { text: na ? 'N.A.' : String(sb?.dev ?? '-'), width: devCol4W, align: 'center' },
        { text: na ? 'N.A.' : sb?.pctNA ? 'NA' : String(sb?.pct ?? '-'), width: devCol5W, align: 'center' },
      ]);
    }

    // C22: Remarks : Block (single full-width justified cell, plain white)
    const remarksNarrative = String(this.getF('indusSynthesizedRemarks', '')).trim();
    this.drawIndusPlainRow([
      {
        text: `Remarks : ${remarksNarrative || '-'}`,
        width: CONTENT_W,
        bold: true,
        align: 'justify',
      },
    ]);

    // ─────────────────────────────────────────────────────────────
    // C23: DECLARATION (plain white, outer box borders, keep grouped together)
    // ─────────────────────────────────────────────────────────────
    if (this.availableHeight < 135) {
      this.addPage();
    }
    this.drawIndusPlainRow([
      { text: 'Declaration :', width: CONTENT_W, bold: true },
    ]);
    this.drawIndusPlainRow([
      { text: 'I/We hereby declare that :', width: CONTENT_W },
    ]);
    this.drawIndusPlainRow([
      { text: '(1) The property was inspected by me/us', width: CONTENT_W },
    ]);
    this.drawIndusPlainRow([
      { text: '(2) I/We have no direct or Indirect Interest in the property valued', width: CONTENT_W },
    ]);
    this.drawIndusPlainRow([
      { text: '(3) The information furnished above is true and correct to my/our knowledge', width: CONTENT_W },
    ]);

    const rawDeclNum = this.fields.indusDeclFMVNum;
    const declNum =
      rawDeclNum !== undefined && rawDeclNum !== null && !Number.isNaN(Number(rawDeclNum))
        ? Math.round(Number(rawDeclNum))
        : 0;
    const fallbackFmvStr = String(this.getF('indusTotalFMVLandBldg', '')).trim();
    const fmvVal =
      declNum > 0
        ? `Rs.${formatIndianCurrency(declNum).replace(/\.00$/, '')}/-`
        : fallbackFmvStr && fallbackFmvStr.toUpperCase() !== 'NA'
        ? fallbackFmvStr
        : 'Rs.0/-';
    const fmvWords = String(this.getF('indusFMVWords', '')).trim();

    this.drawIndusPlainSplitRow(
      '(4) Total Fair Market Value of the property is',
      fmvVal,
      { leftBold: false, rightBold: true, rightSize: FONT_SIZE + 1 }
    );
    if (fmvWords) {
      this.drawIndusPlainRow([
        { text: fmvWords, width: CONTENT_W, bold: true, align: 'left' },
      ]);
    }

    // ─────────────────────────────────────────────────────────────
    // C24: PROPERTY LOCATION MAP (R118 heading + R119 270pt landscape frame, plain white)
    // ─────────────────────────────────────────────────────────────
    const rawLat = String(this.getF('latitude', '') ?? '').trim();
    const rawLon = String(this.getF('longitude', '') ?? '').trim();
    const parsePdfCoord = (val: string, axis: 'lat' | 'lon'): string => {
      if (!val) return '-';
      const neg = (axis === 'lat' && /[sS]/.test(val)) || (axis === 'lon' && /[wW]/.test(val));
      const n = Number(val.replace(/[°°,NSEWnsew\s]/g, ''));
      if (!Number.isFinite(n)) return '-';
      const signed = neg && n > 0 ? -n : n;
      return signed.toFixed(6);
    };
    const latDisp = parsePdfCoord(rawLat, 'lat');
    const lonDisp = parsePdfCoord(rawLon, 'lon');
    const mapHeading = `PROPERTY LOCATION MAP (Latitude-${latDisp}, Longitude-${lonDisp})`;

    const mapBoxH = 270;
    const mapHeadH = 20;
    if (this.availableHeight < mapHeadH + mapBoxH + 8) {
      this.addPage();
    }

    // R118: Heading row (bold, 10 pt, centered H & V, white fill, thin black outer border)
    const mhY = this.pdfY(this.cursorY);
    this.page.drawRectangle({
      x: MARGIN_L,
      y: mhY - mapHeadH,
      width: CONTENT_W,
      height: mapHeadH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });
    const safeMapHeading = this.sanitizeText(mapHeading);
    const mhFontSize = 10;
    const mhW = this.fontBold.widthOfTextAtSize(safeMapHeading, mhFontSize);
    this.page.drawText(safeMapHeading, {
      x: MARGIN_L + Math.max(4, (CONTENT_W - mhW) / 2),
      y: this.pdfY(this.cursorY + mapHeadH / 2 + mhFontSize * 0.35),
      size: mhFontSize,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });
    this.cursorY += mapHeadH;

    // R119: Large landscape frame (270pt tall, white fill, thin black outer border)
    const mbY = this.pdfY(this.cursorY);
    this.page.drawRectangle({
      x: MARGIN_L,
      y: mbY - mapBoxH,
      width: CONTENT_W,
      height: mapBoxH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    const locMapBytesInput: Uint8Array | null =
      this.fields.indusLocationMapImageBytes instanceof Uint8Array
        ? this.fields.indusLocationMapImageBytes
        : Array.isArray(this.fields.locationMapImages) && this.fields.locationMapImages[0] instanceof Uint8Array
        ? this.fields.locationMapImages[0]
        : null;

    if (locMapBytesInput && locMapBytesInput.length > 0) {
      const embeddedMap = await this.embedImgSafe(locMapBytesInput);
      if (embeddedMap) {
        const innerPad = 5;
        const maxW = CONTENT_W - innerPad * 2;
        const maxH = mapBoxH - innerPad * 2;
        const scale = Math.min(maxW / embeddedMap.width, maxH / embeddedMap.height);
        const drawW = embeddedMap.width * scale;
        const drawH = embeddedMap.height * scale;
        const drawX = MARGIN_L + (CONTENT_W - drawW) / 2;
        const drawTopY = this.cursorY + (mapBoxH - drawH) / 2;
        this.page.drawImage(embeddedMap, {
          x: drawX,
          y: this.pdfY(drawTopY + drawH),
          width: drawW,
          height: drawH,
        });
      }
    }
    this.cursorY += mapBoxH;

    // ─────────────────────────────────────────────────────────────
    // C25: PHOTOGRAPHS (R120 heading + R121-R122 clean outer-bordered grid, plain white)
    // ─────────────────────────────────────────────────────────────
    const c25Photos: { bytes?: Uint8Array; label?: string }[] = Array.isArray(this.fields.indusSection12Photos)
      ? this.fields.indusSection12Photos
      : [];
    const showCaptions = this.fields.indusShowPhotoCaptions !== false;
    const gridCols = this.fields.indusPhotoGridCols === 3 ? 3 : 2;
    const perPage = 6;
    const photoHeadH = 22;
    const photoBodyH = 504; // Combined R121 (326.25pt) + R122 (178.5pt), skipping R123 spacer quirk

    if (c25Photos.length > 0) {
      for (let pageStart = 0; pageStart < c25Photos.length; pageStart += perPage) {
        const chunk = c25Photos.slice(pageStart, pageStart + perPage);
        // Start cleanly on a new page (break-before: page) so heading + photos never split
        if (this.cursorY > 120 || this.availableHeight < photoHeadH + photoBodyH) {
          this.addPage();
        }
        const headingText = pageStart === 0 ? 'PHOTOGRAPHS' : 'PHOTOGRAPHS (Continued)';
        const phY = this.pdfY(this.cursorY);
        this.page.drawRectangle({
          x: MARGIN_L,
          y: phY - photoHeadH,
          width: CONTENT_W,
          height: photoHeadH,
          color: rgb(1, 1, 1),
          borderColor: rgb(0, 0, 0),
          borderWidth: BORDER_W,
        });
        const safePh = this.sanitizeText(headingText);
        const phSize = 10;
        const phW = this.fontBold.widthOfTextAtSize(safePh, phSize);
        this.page.drawText(safePh, {
          x: MARGIN_L + Math.max(4, (CONTENT_W - phW) / 2),
          y: this.pdfY(this.cursorY + photoHeadH / 2 + phSize * 0.35),
          size: phSize,
          font: this.fontBold,
          color: rgb(0, 0, 0),
        });
        this.cursorY += photoHeadH;

        const gridRows = Math.max(1, Math.ceil(chunk.length / gridCols));
        const actualBodyH = Math.min(photoBodyH, Math.max(180, gridRows * (gridCols === 3 ? 210 : 168)));
        const pbY = this.pdfY(this.cursorY);
        // Single clean outer border rectangle (no spacer internal vertical dividers)
        this.page.drawRectangle({
          x: MARGIN_L,
          y: pbY - actualBodyH,
          width: CONTENT_W,
          height: actualBodyH,
          color: rgb(1, 1, 1),
          borderColor: rgb(0, 0, 0),
          borderWidth: BORDER_W,
        });

        const cellW = CONTENT_W / gridCols;
        const cellH = actualBodyH / gridRows;
        const innerPad = 7;

        for (let ci = 0; ci < chunk.length; ci++) {
          const item = chunk[ci];
          const rIdx = Math.floor(ci / gridCols);
          const cIdx = ci % gridCols;
          const slotX = MARGIN_L + cIdx * cellW;
          const slotTopY = this.cursorY + rIdx * cellH;
          const captionText = showCaptions ? String(item?.label || '').trim() : '';
          const captionReserve = captionText ? 14 : 0;

          if (item?.bytes && item.bytes.length > 0) {
            const img = await this.embedImgSafe(item.bytes);
            if (img) {
              const maxW = Math.max(20, cellW - innerPad * 2);
              const maxH = Math.max(20, cellH - innerPad * 2 - captionReserve);
              const scale = Math.min(maxW / img.width, maxH / img.height);
              const drawW = img.width * scale;
              const drawH = img.height * scale;
              const drawX = slotX + (cellW - drawW) / 2;
              const drawTopY = slotTopY + innerPad + (maxH - drawH) / 2;
              this.page.drawImage(img, {
                x: drawX,
                y: this.pdfY(drawTopY + drawH),
                width: drawW,
                height: drawH,
              });
            }
          }

          if (captionText) {
            const safeCap = this.sanitizeText(captionText);
            const capSize = 8;
            const capW = this.fontRegular.widthOfTextAtSize(safeCap, capSize);
            this.page.drawText(safeCap, {
              x: slotX + Math.max(innerPad, (cellW - capW) / 2),
              y: this.pdfY(slotTopY + cellH - innerPad),
              size: capSize,
              font: this.fontRegular,
              color: rgb(0, 0, 0),
            });
          }
        }

        this.cursorY += actualBodyH;
      }
    }

    // ─────────────────────────────────────────────────────────────
    // C26: SIGN-OFF FOOTER (R124-R126, plain white, thin black borders, break-inside: avoid)
    // ─────────────────────────────────────────────────────────────
    const attachSigSeal = this.fields.indusFooterAttachSigSeal !== false;
    const footerH = attachSigSeal ? 100 : 64;
    const r124H = 24;
    const r125H = 24;
    const r126H = footerH - r124H - r125H;

    if (this.availableHeight < footerH + 6) {
      this.addPage();
    }

    const leftW = Math.round(CONTENT_W * 0.51); // C0-C4 (~348px)
    const metaLabelW = 60; // C5
    const metaValW = CONTENT_W - leftW - metaLabelW; // C6-C8
    const footTopY = this.cursorY;
    const footY = this.pdfY(footTopY);

    // Left merged box (R124-R126, C0-C4): white fill, thin black outer border
    this.page.drawRectangle({
      x: MARGIN_L,
      y: footY - footerH,
      width: leftW,
      height: footerH,
      color: rgb(1, 1, 1),
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    const firmName = String(this.getF('indusFooterFirmName', 'S MOHANTY ASSOCIATES')).trim() || 'S MOHANTY ASSOCIATES';
    const sigTitleText = this.sanitizeText(`Signature & Seal of Valuer (${firmName})`);
    this.page.drawText(sigTitleText, {
      x: MARGIN_L + 6,
      y: this.pdfY(footTopY + 13),
      size: 10,
      font: this.fontRegular,
      color: rgb(0, 0, 0),
    });

    if (attachSigSeal) {
      const customSigBytes: Uint8Array | null =
        this.fields.indusFooterSigImageBytes instanceof Uint8Array
          ? this.fields.indusFooterSigImageBytes
          : null;
      if (customSigBytes && customSigBytes.length > 0) {
        const sigImg = await this.embedImgSafe(customSigBytes);
        if (sigImg) {
          const maxW = leftW - 16;
          const maxH = footerH - 26;
          const scale = Math.min(maxW / sigImg.width, maxH / sigImg.height);
          const drawW = sigImg.width * scale;
          const drawH = sigImg.height * scale;
          this.page.drawImage(sigImg, {
            x: MARGIN_L + (leftW - drawW) / 2,
            y: this.pdfY(footTopY + 20 + maxH - (maxH - drawH) / 2),
            width: drawW,
            height: drawH,
          });
        }
      } else {
        this.drawSignatureAndStamp(
          MARGIN_L,
          leftW,
          footTopY + 52,
          footTopY + 24,
          96,
          28,
          56,
          56,
          false
        );
      }
    }

    // Right metadata block (R124 Date:, R125 Place:, R126 blank spacer)
    const footerDateRaw = String(
      this.getF('indusFooterDate', this.getF('indusDateOfReport', ''))
    ).trim();
    const footerDateDisplay = footerDateRaw ? formatReportDate(footerDateRaw) : '-';
    const footerPlace = String(this.getF('indusValuationPlace', '')).trim() || '-';

    const drawMetaRow = (yTop: number, h: number, label: string, val: string) => {
      const ry = this.pdfY(yTop);
      this.page.drawRectangle({
        x: MARGIN_L + leftW,
        y: ry - h,
        width: metaLabelW,
        height: h,
        color: rgb(1, 1, 1),
        borderColor: rgb(0, 0, 0),
        borderWidth: BORDER_W,
      });
      this.page.drawRectangle({
        x: MARGIN_L + leftW + metaLabelW,
        y: ry - h,
        width: metaValW,
        height: h,
        color: rgb(1, 1, 1),
        borderColor: rgb(0, 0, 0),
        borderWidth: BORDER_W,
      });
      if (label) {
        const sLbl = this.sanitizeText(label);
        const lw = this.fontRegular.widthOfTextAtSize(sLbl, 10);
        this.page.drawText(sLbl, {
          x: MARGIN_L + leftW + metaLabelW - 5 - lw,
          y: this.pdfY(yTop + h - 6),
          size: 10,
          font: this.fontRegular,
          color: rgb(0, 0, 0),
        });
      }
      if (val) {
        const sVal = this.sanitizeText(val);
        this.page.drawText(sVal, {
          x: MARGIN_L + leftW + metaLabelW + 5,
          y: this.pdfY(yTop + h - 6),
          size: 10,
          font: this.fontRegular,
          color: rgb(0, 0, 0),
        });
      }
    };

    drawMetaRow(footTopY, r124H, 'Date:', footerDateDisplay);
    drawMetaRow(footTopY + r124H, r125H, 'Place:', footerPlace);
    drawMetaRow(footTopY + r124H + r125H, r126H, '', '');

    this.cursorY += footerH;

    // ─────────────────────────────────────────────────────────────
    // INHERITED ATTACHMENTS (DOCUMENTS, MAPS, PHOTOGRAPHS)
    // ─────────────────────────────────────────────────────────────
    if (this.fields.documents?.length > 0) {
      await this.drawDocumentsGallery(this.fields.documents);
    }
    await this.drawCategorizedMaps(
      locMapBytesInput ? { ...this.fields, locationMapImages: [] } : this.fields
    );
    if (this.fields.photos?.length > 0) {
      await this.drawPhotoGrid(this.fields.photos);
    }
  }
}
