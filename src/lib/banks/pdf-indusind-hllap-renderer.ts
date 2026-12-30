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
    // 8 VALUATION
    // ─────────────────────────────────────────────────────────────
    this.drawIndusSectionHeader('8', 'VALUATION');

    // 8.a Row House / Bungalow / Kothi (Land & Building)
    this.drawKeyValueRow([
      {
        label: 'a',
        value: '',
        labelWidth: 20,
        valueWidth: 0,
        labelBold: true,
      },
      {
        label: 'Area details & deviations ( Row house / Bungalow / Kothi )',
        value: '',
        labelWidth: CONTENT_W - 20,
        valueWidth: 0,
        labelBold: true,
        highlight: true,
      },
    ]);

    const vCol1W = 160;
    const vCol2W = (CONTENT_W - vCol1W) / 2;

    this.drawKeyValueRow([
      { label: 'Description', value: '', labelWidth: vCol1W, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Approved Area (As per Bylaws/Plan)', value: '', labelWidth: vCol2W, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Actual area (as per measured)', value: '', labelWidth: vCol2W, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    const rawAreaRows = this.getF('indusValuationAreaRows');
    const derivedAreaRows = Array.isArray(this.fields.indusBldgValueRows)
      ? [
          {
            desc: 'Land area',
            app: this.getF('indusValuationLandAreaApp', ''),
            act: this.getF('indusValuationLandAreaAct', ''),
          },
          ...this.fields.indusBldgValueRows.map((r: any) => ({
            desc: r?.desc || '',
            app: r?.appArea || '',
            act: r?.actArea || '',
          })),
        ]
      : [
          { desc: 'Land area', app: this.getF('indusValuationLandAreaApp', ''), act: this.getF('indusValuationLandAreaAct', '') },
          { desc: 'Ground Floor', app: '', act: '' },
        ];
    const valuationAreaRows = Array.isArray(rawAreaRows) && rawAreaRows.length > 0 ? rawAreaRows : derivedAreaRows;

    for (const r of valuationAreaRows) {
      this.drawKeyValueRow([
        { label: r.desc, value: '', labelWidth: vCol1W, valueWidth: 0 },
        { label: '', value: r.app || '-', labelWidth: 0, valueWidth: vCol2W },
        { label: '', value: r.act || '-', labelWidth: 0, valueWidth: vCol2W },
      ]);
    }

    // Total Built-up Area
    this.drawKeyValueRow([
      { label: 'Total Built-up Area', value: '', labelWidth: vCol1W, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('indusTotalAppBUA', ''), labelWidth: 0, valueWidth: vCol2W, valueBold: true },
      { label: '', value: this.getF('indusTotalActBUA', ''), labelWidth: 0, valueWidth: vCol2W, valueBold: true },
    ]);

    // Land rates
    const lrLabelW = 230;
    const lrValW = CONTENT_W - lrLabelW;
    this.drawKeyValueRow([
      { label: 'Prevailing Market Range/ Rate of Land in the locality', value: '', labelWidth: lrLabelW, valueWidth: 0 },
      { label: '', value: this.getF('indusPrevailingLandRange', ''), labelWidth: 0, valueWidth: lrValW },
    ]);
    this.drawKeyValueRow([
      { label: 'Land Rate adopted in Rs. (In Per Sqyds)', value: '', labelWidth: lrLabelW, valueWidth: 0 },
      { label: '', value: formatRupeesValue(this.getF('indusLandRateAdopted', '')), labelWidth: 0, valueWidth: lrValW },
    ]);
    this.drawKeyValueRow([
      { label: 'Total Land value:', value: '', labelWidth: lrLabelW, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('indusTotalLandValue', ''), labelWidth: 0, valueWidth: lrValW, valueBold: true },
    ]);

    // Building value rows
    const bvLabelW = 180;
    const bvAreaW = 80;
    const bvRateW = 120;
    const bvTotW = CONTENT_W - bvLabelW - bvAreaW - bvRateW;

    this.drawKeyValueRow([
      { label: 'Building value (as per approved area)', value: '', labelWidth: bvLabelW, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Area', value: '', labelWidth: bvAreaW, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Rate (Per Sq.ft.)', value: '', labelWidth: bvRateW, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Total', value: '', labelWidth: bvTotW, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    const bldgRows = this.getF('indusBldgValueRows', [
      { desc: 'Ground Floor', area: '', rate: '', total: '' },
    ]);

    for (const b of bldgRows) {
      this.drawKeyValueRow([
        { label: b.desc, value: '', labelWidth: bvLabelW, valueWidth: 0 },
        { label: '', value: b.area || '', labelWidth: 0, valueWidth: bvAreaW },
        { label: '', value: b.rate || '', labelWidth: 0, valueWidth: bvRateW },
        { label: '', value: b.total || '', labelWidth: 0, valueWidth: bvTotW },
      ]);
    }

    // Total Construction & Depreciated value
    this.drawKeyValueRow([
      { label: 'Total Construction:', value: '', labelWidth: CONTENT_W - bvTotW, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('indusTotalConstructionVal', ''), labelWidth: 0, valueWidth: bvTotW, valueBold: true },
    ]);

    const depLabelW = 230;
    const depPctW = 120;
    const depTotW = CONTENT_W - depLabelW - depPctW;
    this.drawKeyValueRow([
      { label: 'Depreciation considered (on building value)', value: '', labelWidth: depLabelW, valueWidth: 0 },
      { label: '', value: this.getF('indusDepreciationPctText', ''), labelWidth: 0, valueWidth: depPctW },
      { label: '', value: this.getF('indusDepreciatedConstVal', ''), labelWidth: 0, valueWidth: depTotW },
    ]);

    this.drawKeyValueRow([
      { label: 'Total value of construction (after depreciated)', value: '', labelWidth: depLabelW + depPctW, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('indusDepreciatedConstVal', ''), labelWidth: 0, valueWidth: depTotW, valueBold: true },
    ]);

    this.drawKeyValueRow([
      { label: 'Fair market value of the property (Land & Building):', value: '', labelWidth: depLabelW + depPctW, valueWidth: 0, labelBold: true, highlight: true },
      { label: '', value: this.getF('indusTotalFMVLandBldg', ''), labelWidth: 0, valueWidth: depTotW, valueBold: true, highlight: true },
    ]);

    // 8.b Flat / Shop
    this.drawKeyValueRow([
      { label: 'b', value: '', labelWidth: 20, valueWidth: 0, labelBold: true },
      { label: 'Area details & deviations (Flat /Shop)', value: '', labelWidth: CONTENT_W - 20, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    const f8Col1W = 170;
    const f8Col2W = (CONTENT_W - f8Col1W) / 2;

    this.drawKeyValueRow([
      { label: '', value: '', labelWidth: f8Col1W, valueWidth: 0 },
      { label: 'As per approved Plan', value: '', labelWidth: f8Col2W, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Actual area (as observed/measured)', value: '', labelWidth: f8Col2W, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    const flatRows = [
      { label: 'Land Area/UDS (wherever possible)', app: 'N.A.', act: 'N.A.' },
      { label: 'Built up area (mandatory as per actual measurement)', app: 'N.A.', act: 'N.A.' },
      { label: 'Terrace Area', app: 'N.A.', act: 'N.A.' },
      { label: 'Super Built up/Saleable area', app: 'NA', act: 'NA' },
      { label: 'Prevailing Market rate', app: 'NA', act: 'N.A.' },
      { label: 'Flat/Shop/ value (as per approved area)', app: 'N.A.', act: 'N.A.' },
      { label: 'Terrace', app: 'N.A.', act: 'N.A.' },
      { label: 'Amenities cost', app: 'N.A.', act: 'N.A.' },
      { label: 'Depreciation considered (on building value)', app: 'N.A.', act: 'N.A.' },
    ];

    for (const fr of flatRows) {
      this.drawKeyValueRow([
        { label: fr.label, value: '', labelWidth: f8Col1W, valueWidth: 0 },
        { label: '', value: this.getF(`indusFlatApp_${fr.label}`, fr.app), labelWidth: 0, valueWidth: f8Col2W },
        { label: '', value: this.getF(`indusFlatAct_${fr.label}`, fr.act), labelWidth: 0, valueWidth: f8Col2W },
      ]);
    }

    this.drawKeyValueRow([
      { label: 'Fair market value of the Flat Rs.', value: '', labelWidth: f8Col1W, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('indusFlatFMV', '-'), labelWidth: 0, valueWidth: f8Col2W, valueBold: true },
      { label: '', value: '', labelWidth: 0, valueWidth: f8Col2W },
    ]);
    this.drawKeyValueRow([
      { label: 'Fair market value of the Terrace Rs.', value: '', labelWidth: f8Col1W, valueWidth: 0 },
      { label: '', value: this.getF('indusTerraceFMV', '-'), labelWidth: 0, valueWidth: f8Col2W },
      { label: '', value: '', labelWidth: 0, valueWidth: f8Col2W },
    ]);
    this.drawKeyValueRow([
      { label: 'Fair market value of the property Rs.', value: '', labelWidth: f8Col1W, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('indusPropertyFMVFlat', '-'), labelWidth: 0, valueWidth: f8Col2W, valueBold: true },
      { label: '', value: '', labelWidth: 0, valueWidth: f8Col2W },
    ]);

    // 8.c Remarks
    this.drawKeyValueRow([
      { label: 'c', value: '', labelWidth: 20, valueWidth: 0, labelBold: true },
      { label: 'Remarks', value: '', labelWidth: 150, valueWidth: 0, labelBold: true },
      { label: '', value: this.getF('indusValuationRemarks', '-'), labelWidth: 0, valueWidth: CONTENT_W - 170 },
    ]);

    // ─────────────────────────────────────────────────────────────
    // SPECIFIC DETAILS OF DEVIATION AT SITE
    // ─────────────────────────────────────────────────────────────
    this.drawCenteredTitle('SPECIFIC DETAILS OF DEVIATION AT SITE', 12, true);

    const devCol1W = 130;
    const devCol2W = 75;
    const devCol3W = 75;
    const devCol4W = 90;
    const devCol5W = CONTENT_W - devCol1W - devCol2W - devCol3W - devCol4W;

    this.drawKeyValueRow([
      { label: 'Detail', value: '', labelWidth: devCol1W, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'As Per Approved', value: '', labelWidth: devCol2W, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'As per Site', value: '', labelWidth: devCol3W, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Deviation in Sq.ft.', value: '', labelWidth: devCol4W, valueWidth: 0, labelBold: true, highlight: true },
      { label: 'Percentage of deviation', value: '', labelWidth: devCol5W, valueWidth: 0, labelBold: true, highlight: true },
    ]);

    const deviationRows = this.getF('indusDeviationRows', [
      { detail: 'Total Plot area (Sq.ft.)', app: '', site: '', dev: '', pct: 'NA' },
      { detail: 'No. of Floors', app: '', site: '', dev: '-', pct: 'NA' },
      { detail: 'Total Built-up area (Sq.ft.)', app: '', site: '', dev: '', pct: 'NA' },
      { detail: 'Ground Floor', app: '', site: '', dev: '', pct: 'NA' },
      { detail: 'First Floor', app: '', site: '', dev: '', pct: 'NA' },
    ]);

    for (const dr of deviationRows) {
      this.drawKeyValueRow([
        { label: dr.detail, value: '', labelWidth: devCol1W, valueWidth: 0 },
        { label: '', value: dr.app || '-', labelWidth: 0, valueWidth: devCol2W },
        { label: '', value: dr.site || '-', labelWidth: 0, valueWidth: devCol3W },
        { label: '', value: dr.dev || '-', labelWidth: 0, valueWidth: devCol4W },
        { label: '', value: dr.pct || '-', labelWidth: 0, valueWidth: devCol5W },
      ]);
    }

    // Setbacks sub-header & rows
    this.drawKeyValueRow([
      { label: 'Setbacks:', value: '', labelWidth: devCol1W, valueWidth: 0, labelBold: true },
      { label: this.getF('indusSetbackPlanNote'), value: '', labelWidth: CONTENT_W - devCol1W, valueWidth: 0 },
    ]);

    const setbackRows = [
      { side: 'Front', app: 'N.A.', site: '', dev: 'N.A.', pct: 'N.A.' },
      { side: 'Rear', app: 'N.A.', site: '', dev: 'N.A.', pct: 'N.A.' },
      { side: 'Left', app: 'N.A.', site: '', dev: 'N.A.', pct: 'N.A.' },
      { side: 'Right', app: 'N.A.', site: '', dev: 'N.A.', pct: 'N.A.' },
    ];

    for (const sb of setbackRows) {
      this.drawKeyValueRow([
        { label: sb.side, value: '', labelWidth: devCol1W, valueWidth: 0 },
        { label: '', value: this.getF(`indusSetbackApp_${sb.side}`, sb.app), labelWidth: 0, valueWidth: devCol2W },
        { label: '', value: this.getF(`indusSetbackSite_${sb.side}`, sb.site), labelWidth: 0, valueWidth: devCol3W },
        { label: '', value: this.getF(`indusSetbackDev_${sb.side}`, sb.dev), labelWidth: 0, valueWidth: devCol4W },
        { label: '', value: this.getF(`indusSetbackPct_${sb.side}`, sb.pct), labelWidth: 0, valueWidth: devCol5W },
      ]);
    }

    // ─────────────────────────────────────────────────────────────
    // SYNTHESIZED REMARKS
    // ─────────────────────────────────────────────────────────────
    this.drawKeyValueRow([
      {
        label: 'Remarks : ',
        value: this.getF('indusSynthesizedRemarks', ''),
        labelWidth: 80,
        valueWidth: CONTENT_W - 80,
        labelBold: true,
      },
    ]);

    // ─────────────────────────────────────────────────────────────
    // DECLARATION
    // ─────────────────────────────────────────────────────────────
    this.drawSectionHeader('Declaration :');
    this.drawKeyValueRow([
      { label: 'I/We hereby declare that :', value: '', labelWidth: CONTENT_W, valueWidth: 0, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: '(1) The property was inspected by me/us', value: '', labelWidth: CONTENT_W, valueWidth: 0 },
    ]);
    this.drawKeyValueRow([
      { label: '(2) I/We have no direct or Indirect Interest in the property valued', value: '', labelWidth: CONTENT_W, valueWidth: 0 },
    ]);
    this.drawKeyValueRow([
      { label: '(3) The information furnished above is true and correct to my/our knowledge', value: '', labelWidth: CONTENT_W, valueWidth: 0 },
    ]);

    const fmvVal = this.getF('indusTotalFMVLandBldg', '');
    const fmvWords = this.getF('indusFMVWords', '');

    this.drawKeyValueRow([
      { label: '(4) Total Fair Market Value of the property is', value: '', labelWidth: 230, valueWidth: 0, labelBold: true },
      { label: '', value: fmvVal, labelWidth: 0, valueWidth: CONTENT_W - 230, valueBold: true },
    ]);
    if (fmvWords) {
      this.drawKeyValueRow([
        { label: '', value: fmvWords, labelWidth: 0, valueWidth: CONTENT_W, valueBold: true },
      ]);
    }

    // ─────────────────────────────────────────────────────────────
    // SIGNATURE & SEAL BLOCK
    // ─────────────────────────────────────────────────────────────
    const sigLabelW = 240;
    const dateLabelW = 60;
    const dateValW = CONTENT_W - sigLabelW - dateLabelW;

    this.drawKeyValueRow([
      { label: 'Signature & Seal of Valuer(S MOHANTY ASSOCIATES)', value: '', labelWidth: sigLabelW, valueWidth: 0, labelBold: true },
      { label: 'Date:', value: '', labelWidth: dateLabelW, valueWidth: 0 },
      { label: this.getF('indusDateOfReport', '') ? formatReportDate(String(this.getF('indusDateOfReport', ''))) : '-', value: '', labelWidth: dateValW, valueWidth: 0 },
    ]);
    this.drawKeyValueRow([
      { label: '', value: '', labelWidth: sigLabelW, valueWidth: 0 },
      { label: 'Place:', value: '', labelWidth: dateLabelW, valueWidth: 0 },
      { label: this.getF('indusValuationPlace'), value: '', labelWidth: dateValW, valueWidth: 0 },
    ]);

    // ─────────────────────────────────────────────────────────────
    // INHERITED ATTACHMENTS (DOCUMENTS, MAPS, PHOTOGRAPHS)
    // ─────────────────────────────────────────────────────────────
    if (this.fields.documents?.length > 0) {
      await this.drawDocumentsGallery(this.fields.documents);
    }
    await this.drawCategorizedMaps(this.fields);
    if (this.fields.photos?.length > 0) {
      await this.drawPhotoGrid(this.fields.photos);
    }
  }
}
