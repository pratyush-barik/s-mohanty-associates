/**
 * pdf-grihum-housing-renderer.ts — Dedicated PDF renderer for Grihum Housing Finance.
 * Extends PDFBankRenderer to inherit base margins, typography, transparent color palette,
 * Form XObject letterhead watermark, and key-value/table/attachment rendering primitives.
 */

import { rgb } from 'pdf-lib';
import {
  PDFBankRenderer,
  MARGIN_L,
  CONTENT_W,
  FONT_SIZE,
  LINE_HEIGHT,
  BORDER_W,
  OPT_BG,
  BG_OPACITY,
  hexToRgb,
  formatReportDate,
} from '../pdf-bank-renderer';
import { rupeesInWords } from '../numberToWords';
import {
  parseSafeFloat,
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
} from '../bank-input-constraints';

const DEFAULT_VALUATION_AGENCY = 'S MOHANTY ASSOCIATES';
const DEFAULT_SIGNATORY = 'S MOHANTY ASSOCIATES';

const BASIS_OF_VALUATION_SECTIONS = [
  {
    title: '1. Regulatory Framework & Valuation Standards (IBBI)',
    paragraphs: [
      'This valuation report is prepared in accordance with the professional valuation standards recognized by the Insolvency and Bankruptcy Board of India (IBBI), the Companies (Registered Valuers and Valuation) Rules, 2017, and accepted National & International Valuation Standards (IVS). The purpose dictates the basis of value applied (Fair Market Value, Realizable Value, and Distress / Forced Sale Value).',
    ],
  },
  {
    title: '2. Valuation Approach & Methodology Basis',
    paragraphs: [
      'The property has been valued using the Land and Building Method incorporating prevailing market parameters:',
      '• Market Approach (Comparable Sales & Local Enquiry): Adopted for the land valuation based on registered circle rates, recent market transactions, and independent local inquiries in the micro-market.',
      '• Cost Approach (Depreciated Replacement Cost - DRC): Adopted for the building/structures based on current construction costs, specification levels (as per PWD/CPWD standard schedules), less depreciation based on structural age and estimated residual life.',
    ],
  },
  {
    title: '3. Physical Inspection & Marketability Assessment',
    paragraphs: [
      'The valuation relies on physical site verification, visual inspection, verified identification of boundaries as per the legal deeds/plans supplied by the client/institution, and local inquiries. All assessments are carried out without any undisclosed conflict of interest.',
    ],
  },
];

const DEFAULT_SLAB_CONSTRUCTION_ROWS = [
  { id: '1', stage: 'Plinth Level / Foundation', allottedPct: '15', presentCompletionPct: '15' },
  { id: '2', stage: 'Ground Floor Slab', allottedPct: '20', presentCompletionPct: '20' },
  { id: '3', stage: 'First Floor Slab', allottedPct: '20', presentCompletionPct: '20' },
  { id: '4', stage: 'Brickwork & Internal Plaster', allottedPct: '15', presentCompletionPct: '15' },
  { id: '5', stage: 'Flooring, Plumbing & Electrical', allottedPct: '15', presentCompletionPct: '15' },
  { id: '6', stage: 'Finishing & Painting', allottedPct: '15', presentCompletionPct: '15' },
];

export class PDFGrihumHousingRenderer extends PDFBankRenderer {
  private fields: any;
  private projectCode?: string;

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
    this.projectCode = opts.projectCode;
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    await this.drawStandardAttachments(this.fields);
    return await this.save();
  }

  private isNaFlag(key: string): boolean {
    return Boolean(this.fields[`${key}Na`] || this.fields[`${key}NA`]);
  }

  private getVal(key: string, defaultVal: string = ''): string {
    if (this.isNaFlag(key)) return 'NA';
    const raw = this.fields[key];
    if (raw === undefined || raw === null || String(raw).trim() === '') {
      return defaultVal;
    }
    return String(raw).trim();
  }

  private getCustomSelectVal(key: string, defaultVal: string = ''): string {
    if (this.isNaFlag(key)) return 'NA';
    const raw = this.fields[key];
    const str = raw !== undefined && raw !== null ? String(raw).trim() : '';
    if (!str) return defaultVal;
    if (str.toLowerCase() === 'custom') {
      const customRaw = this.fields[`${key}Custom`];
      const customStr = customRaw !== undefined && customRaw !== null ? String(customRaw).trim() : '';
      return customStr || defaultVal || '-';
    }
    return str;
  }

  private getListVal(key: string, fallbackList: string[] = []): string {
    const raw = this.fields[key];
    if (Array.isArray(raw)) {
      const cleaned = raw.map((item) => String(item).trim()).filter(Boolean);
      return cleaned.length > 0 ? cleaned.join(', ') : (fallbackList.length > 0 ? fallbackList.join(', ') : 'NA');
    }
    if (typeof raw === 'string' && raw.trim()) {
      return raw.split(',').map((s) => s.trim()).filter(Boolean).join(', ');
    }
    return fallbackList.length > 0 ? fallbackList.join(', ') : 'NA';
  }

  private formatDistanceKm(rawVal: any, fallback: string = 'NA'): string {
    if (rawVal === undefined || rawVal === null) return fallback;
    const str = String(rawVal).trim();
    if (!str) return fallback;
    if (/^n\/?a$/i.test(str)) return 'NA';
    if (/\b(?:km|kms)\b/i.test(str)) return str;
    return `${str} Kms`;
  }

  private drawFullRow(label: string, value: string, highlight = false, bold = false): void {
    const labelW = 185;
    this.drawKeyValueRow([
      {
        label,
        value: value || '-',
        labelWidth: labelW,
        valueWidth: CONTENT_W - labelW,
        highlight,
        bold,
        labelBold: true,
        valueBold: bold || highlight,
      },
    ]);
  }

  private drawTwoColRow(
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    opts?: { h1?: boolean; h2?: boolean; b1?: boolean; b2?: boolean; lw?: number }
  ): void {
    const halfW = CONTENT_W / 2;
    const lw = opts?.lw ?? 118;
    this.drawKeyValueRow([
      {
        label: l1,
        value: v1 || '-',
        labelWidth: lw,
        valueWidth: halfW - lw,
        highlight: opts?.h1,
        bold: opts?.b1,
        labelBold: true,
        valueBold: opts?.b1 || opts?.h1,
      },
      {
        label: l2,
        value: v2 || '-',
        labelWidth: lw,
        valueWidth: halfW - lw,
        highlight: opts?.h2,
        bold: opts?.b2,
        labelBold: true,
        valueBold: opts?.b2 || opts?.h2,
      },
    ]);
  }

  private drawSubBanner(title: string): void {
    this.checkPageBreak(28);
    this.drawKeyValueRow([
      {
        label: title.toUpperCase(),
        value: '',
        labelWidth: CONTENT_W,
        valueWidth: 0,
        labelBold: true,
        highlight: true,
      },
    ]);
  }

  /**
   * Draw a bordered narrative box with justified multi-paragraph text.
   * Each paragraph's own last line stays left-aligned while intermediate wrapped lines justify cleanly.
   */
  private drawJustifiedNarrativeBox(title: string, paragraphs: string[]): void {
    const fontSize = FONT_SIZE;
    const lineH = fontSize * LINE_HEIGHT;
    const padX = 6;
    const padY = 5;
    const headerH = 18;
    const textW = CONTENT_W - padX * 2;

    const cleanParas = paragraphs.map((p) => p.trim()).filter(Boolean);
    if (cleanParas.length === 0) cleanParas.push('NA');

    let bodyH = 0;
    const paraHeights: number[] = [];
    for (const para of cleanParas) {
      const lines = this.wrapText(para, textW, fontSize, false);
      const h = lines.length * lineH;
      paraHeights.push(h);
      bodyH += h;
    }
    const paraGap = 4;
    if (cleanParas.length > 1) {
      bodyH += (cleanParas.length - 1) * paraGap;
    }

    const totalH = headerH + bodyH + padY * 2;
    this.checkPageBreak(totalH);

    const y = this.pdfY(this.cursorY);

    // Outer border
    this.page.drawRectangle({
      x: MARGIN_L,
      y: y - totalH,
      width: CONTENT_W,
      height: totalH,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    // Header fill
    this.page.drawRectangle({
      x: MARGIN_L,
      y: y - headerH,
      width: CONTENT_W,
      height: headerH,
      color: hexToRgb(OPT_BG),
      opacity: BG_OPACITY,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    this.page.drawText(this.sanitizeText(title), {
      x: MARGIN_L + padX,
      y: y - 4 - fontSize * 0.85,
      size: fontSize,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    let curTopY = this.cursorY + headerH + padY;
    for (let i = 0; i < cleanParas.length; i++) {
      this.drawWrappedTextAt(cleanParas[i], MARGIN_L + padX, curTopY, textW, {
        fontSize,
        align: 'justify',
      });
      curTopY += paraHeights[i] + paraGap;
    }

    this.cursorY += totalH;
  }

  async drawContent(): Promise<void> {
    const f = this.fields;
    const todayIso = new Date().toISOString().split('T')[0];

    this.drawMainHeader('GRIHUM HOUSING FINANCE - VALUATION REPORT');
    this.advanceCursor(6);

    // ─── Section 1: Objective ─────────────────────────────────────────────────
    this.drawSectionHeader('1. OBJECTIVE', false);

    const effectiveAgency = f.grihamValuationAgencyEditOn
      ? (f.grihamValuationAgency ?? '')
      : (f.grihamValuationAgency || DEFAULT_VALUATION_AGENCY);

    const effectiveValuationDateRaw = f.grihamDateOfValuationEditOn
      ? (f.grihamDateOfValuation ?? '')
      : (f.grihamDateOfValuation || todayIso);

    const proposalNo = String(f.refNo || f.grihamProposalNo || this.projectCode || '').trim() || '-';
    const sourcingBranch = this.getCustomSelectVal('grihamSourcingBranch', 'Bhubaneswar');
    const distFromBranch = this.formatDistanceKm(f.grihamDistanceSourcingBranch, 'NA');
    const caseType = this.getCustomSelectVal('grihamCaseType', 'LAP');

    this.drawTwoColRow(
      'Name of Valuation Agency',
      effectiveAgency || '-',
      'Date of Valuation',
      formatReportDate(effectiveValuationDateRaw, '-'),
      { b1: true }
    );
    this.drawTwoColRow(
      'Sourcing Branch',
      sourcingBranch,
      'Distance from Sourcing Branch',
      distFromBranch
    );
    this.drawTwoColRow(
      'Proposal No.',
      proposalNo,
      'Case Type',
      caseType,
      { b1: true }
    );

    // ─── Section 2: Scope of Enquiries and Investigation ──────────────────────
    this.drawSectionHeader('2. SCOPE OF ENQUIRIES AND INVESTIGATION');

    const dateOfInspection = formatReportDate(f.grihamDateOfInspection, '-');
    const personMetAtSite = this.getVal('grihamPersonMetAtSite', 'NA');
    const identifiedThrough = this.getCustomSelectVal('grihamIdentifiedThrough', 'Legal docs');

    const effectiveSubmissionDateRaw = f.grihamDateOfReportSubmissionEditOn
      ? (f.grihamDateOfReportSubmission ?? '')
      : (f.grihamDateOfReportSubmission || todayIso);

    const effectiveSignatory = f.grihamAuthorizedSignatoryEditOn
      ? (f.grihamAuthorizedSignatory ?? '')
      : (f.grihamAuthorizedSignatory || DEFAULT_SIGNATORY);

    const engineerVisited = this.getVal('grihamEngineerVisited', 'NA');

    this.drawTwoColRow(
      'Date of Inspection / Site Visit',
      dateOfInspection,
      'Person Met at Site & Contact No.',
      personMetAtSite
    );
    this.drawTwoColRow(
      'Identified Through',
      identifiedThrough,
      'Date of Report Submission',
      formatReportDate(effectiveSubmissionDateRaw, '-')
    );
    this.drawTwoColRow(
      'Authorized Signatory Name',
      effectiveSignatory || '-',
      'Name of Visiting Engineer',
      engineerVisited
    );

    // ─── Section 3: Basis of Valuation ────────────────────────────────────────
    this.drawSectionHeader('3. BASIS OF VALUATION');

    for (let i = 0; i < BASIS_OF_VALUATION_SECTIONS.length; i++) {
      const sec = BASIS_OF_VALUATION_SECTIONS[i];
      this.drawJustifiedNarrativeBox(sec.title, sec.paragraphs);
      if (i < BASIS_OF_VALUATION_SECTIONS.length - 1) {
        this.advanceCursor(4);
      }
    }

    // ─── Section 4: Brief Description of the Property ─────────────────────────
    this.drawSectionHeader('4. BRIEF DESCRIPTION OF THE PROPERTY');

    const customerName = String(f.grihamCustomerName ?? f.borrowerName ?? '').trim() || 'NA';
    const coApplicantName = this.getVal('grihamCoApplicantName', 'NA');
    const coApplicantDisplay = this.isNaFlag('grihamCoApplicant') ? 'NA' : coApplicantName;

    const effectiveTrfAddress = String(f.grihamAddressAsPerTrf ?? f.propertyAddress ?? '').trim();
    const effectiveActualAddress = f.grihamAddressActualSiteEditOn
      ? String(f.grihamAddressActualSite ?? '').trim()
      : (String(f.grihamAddressActualSite || '').trim() || effectiveTrfAddress);

    const propertyType = this.getCustomSelectVal('grihamPropertyType', 'Flat');
    const areaClassification = this.getVal('grihamAreaClassification', 'Urban');
    const locationZoning = this.getCustomSelectVal('grihamLocationZoning', 'Resi');
    const propertyUsage = this.getCustomSelectVal('grihamPropertyUsage', 'Resi');
    const occupationStatus = this.getCustomSelectVal('grihamOccupationStatus', 'Self');
    const noOfTenants = this.isNaFlag('grihamNoOfTenants')
      ? 'NA'
      : (f.grihamNoOfTenants !== undefined && f.grihamNoOfTenants !== null && String(f.grihamNoOfTenants).trim() !== ''
        ? String(f.grihamNoOfTenants).trim()
        : '0');

    this.drawTwoColRow(
      'Customer / Applicant & Contact',
      customerName,
      'Name of Co-Applicant',
      coApplicantDisplay,
      { b1: true }
    );
    this.drawFullRow('Address as per TRF', effectiveTrfAddress || '-');
    this.drawFullRow('Address as per Actual at Site', effectiveActualAddress || '-');
    this.drawTwoColRow(
      'Type of Property',
      propertyType,
      'Classification of Area',
      areaClassification
    );
    this.drawTwoColRow(
      'Location / Zoning',
      locationZoning,
      'Property Usage',
      propertyUsage
    );
    this.drawTwoColRow(
      'Occupation Status',
      occupationStatus,
      'No. of Tenants',
      noOfTenants
    );

    // ─── Section 5: Town Planning Parameters ──────────────────────────────────
    this.drawSectionHeader('5. TOWN PLANNING PARAMETERS');

    this.drawSubBanner('Boundaries');
    const directions = [
      { key: 'North', label: 'North' },
      { key: 'South', label: 'South' },
      { key: 'East', label: 'East' },
      { key: 'West', label: 'West' },
    ];
    const boundaryRows = directions.map((d) => {
      const docsVal = String(f[`grihamBoundary${d.key}Docs`] ?? f[`${d.key.toLowerCase()}Deed`] ?? '').trim();
      const actualVal = f.grihamBoundariesActualEditOn
        ? String(f[`grihamBoundary${d.key}Actual`] ?? '').trim()
        : (String(f[`grihamBoundary${d.key}Actual`] || '').trim() || docsVal);
      return [d.label, docsVal || '-', actualVal || '-'];
    });
    this.drawTable(
      ['Direction', 'As per Documents', 'As per Actual at Site'],
      boundaryRows,
      [85, (CONTENT_W - 85) / 2, (CONTENT_W - 85) / 2],
      [],
      [0]
    );

    const boundariesMatching = this.getVal('grihamBoundariesMatching', 'Yes');
    this.drawFullRow('Boundaries Matching', boundariesMatching);
    if (boundariesMatching === 'Partly matching' || boundariesMatching === 'No') {
      const mismatchReason = this.getVal('grihamBoundariesMismatchReason', 'NA');
      this.drawFullRow('Reason for Boundary Mismatch', mismatchReason);
    }

    this.advanceCursor(4);
    this.drawSubBanner('Setbacks / Margins (in Metres / Feet)');
    const setbacks = [
      { key: 'Front', label: 'Front' },
      { key: 'Rear', label: 'Rear' },
      { key: 'Left', label: 'Left Side' },
      { key: 'Right', label: 'Right Side' },
    ];
    const sanctionedSetbackRow: string[] = ['As per Sanctioned'];
    const actualSetbackRow: string[] = ['As per Actual'];
    for (const s of setbacks) {
      const sancVal = f.grihamSetbackSanctionedNa
        ? 'NA'
        : (String(f[`grihamSetback${s.key}Sanctioned`] ?? '').trim() || 'NA');
      const actVal = f.grihamSetbackActualEditOn
        ? (String(f[`grihamSetback${s.key}Actual`] ?? '').trim() || 'NA')
        : (String(f[`grihamSetback${s.key}Actual`] || '').trim() || sancVal);
      sanctionedSetbackRow.push(sancVal);
      actualSetbackRow.push(actVal);
    }
    this.drawTable(
      ['Setback Parameter', 'Front', 'Rear', 'Left Side', 'Right Side'],
      [sanctionedSetbackRow, actualSetbackRow],
      [127.28, 90, 90, 90, 90],
      [],
      [0],
      [],
      [],
      [],
      ['left', 'center', 'center', 'center', 'center']
    );

    const sanctionedStories = f.grihamStoriesSanctionedNa
      ? 'NA'
      : (String(f.grihamStoriesSanctioned ?? '').trim() || 'NA');
    const actualStories = f.grihamStoriesActualEditOn
      ? (String(f.grihamStoriesActual ?? '').trim() || 'NA')
      : (String(f.grihamStoriesActual || '').trim() || sanctionedStories);

    this.drawTwoColRow(
      'Height / Stories (Sanctioned)',
      sanctionedStories,
      'Height / Stories (Actual)',
      actualStories
    );

    // ─── Section 6: Document Details and Legal Aspects ────────────────────────
    this.drawSectionHeader('6. DOCUMENT DETAILS AND LEGAL ASPECTS OF THE PROPERTY');

    const currentOwnerSeller = String(f.grihamCurrentOwnerSeller ?? f.propertyOwner ?? '').trim() || 'NA';
    const effectiveDocAddress = f.grihamAddressAsPerDocumentEditOn
      ? String(f.grihamAddressAsPerDocument ?? '').trim()
      : (String(f.grihamAddressAsPerDocument || '').trim() || effectiveTrfAddress);

    const docsProvided = this.getListVal('grihamDocsProvided', [
      'Sale Deed',
      'ROR (Record of Rights / Patta)',
      'Tax Receipt',
    ]);
    const landHoldingStatus = this.getVal('grihamLandHoldingStatus', 'Freehold');
    const developedBy = this.getCustomSelectVal('grihamDevelopedBy', 'Self');
    const plotDemarcation = this.getVal('grihamPlotDemarcation', 'Yes');
    const constructionAsPerSanction = this.getVal('grihamConstructionAsPerSanction', 'Yes');
    const approvedPlanDetails = this.getVal('grihamApprovedPlanDetails', 'NA');
    const constructionPermissionDetails = this.getVal('grihamConstructionPermissionDetails', 'NA');
    const violationsObserved = this.getVal('grihamViolationsObserved', 'NA');
    const confirmingByelaws = this.getVal('grihamStructureConfirmingByelaws', 'Yes');
    const propertyIdentifiable = this.getVal('grihamPropertyIdentifiable', 'Yes');

    this.drawFullRow('Name of Current Owner / Seller', currentOwnerSeller, false, true);
    this.drawFullRow('Address as per Document', effectiveDocAddress || '-');
    this.drawFullRow('Documents Provided by GHFL', docsProvided);
    this.drawTwoColRow(
      'Status of Land Holding',
      landHoldingStatus,
      'Developed By',
      developedBy
    );
    this.drawTwoColRow(
      'Plot Demarcation',
      plotDemarcation,
      'Construction as per Approved Plans',
      constructionAsPerSanction
    );
    this.drawTwoColRow(
      'Approved Plan Details (No. & Date)',
      approvedPlanDetails,
      'Construction Permission (No. & Date)',
      constructionPermissionDetails
    );
    this.drawTwoColRow(
      'Confirming to Local Byelaws?',
      confirmingByelaws,
      'Property Identifiable',
      propertyIdentifiable
    );
    this.drawFullRow('Violations Observed if Any', violationsObserved);

    // ─── Section 7: Functional and Infrastructure Aspects ─────────────────────
    this.drawSectionHeader('7. FUNCTIONAL AND INFRASTRUCTURE ASPECTS OF THE PROPERTY');

    const nearestRailwayStation = String(f.grihamNearestRailwayStation ?? f.railwayStation ?? '').trim() || 'NA';
    const nearestBusStop = String(f.grihamNearestBusStop ?? f.busStop ?? '').trim() || 'NA';
    const distRailwayBus = this.formatDistanceKm(f.grihamDistanceRailwayBusKm, 'NA');
    const amenitiesAvailable = this.getListVal('grihamAmenitiesAvailable', []);

    this.drawTwoColRow(
      'Nearest Railway Station',
      nearestRailwayStation,
      'Nearest Bus Stop',
      nearestBusStop
    );
    this.drawTwoColRow(
      'Distance from Property (KM)',
      distRailwayBus,
      'Amenities Available',
      amenitiesAvailable
    );

    // ─── Section 8: Socio-Cultural Aspects ────────────────────────────────────
    this.drawSectionHeader('8. SOCIO-CULTURAL ASPECTS OF THE PROPERTY');

    const socioCulturalObs = this.getVal('grihamSocioCulturalObservations', 'NA');
    this.drawJustifiedNarrativeBox('Socio-Cultural Observations', socioCulturalObs.split(/\r?\n/));

    // ─── Section 9: Environmental Factors Affecting the Property ──────────────
    this.drawSectionHeader('9. ENVIRONMENTAL FACTORS AFFECTING THE PROPERTY');

    const environmentalObs = this.getVal('grihamEnvironmentalObservations', 'NA');
    this.drawJustifiedNarrativeBox('Environmental Observations', environmentalObs.split(/\r?\n/));

    // ─── Section 10: Marketability of the Property ────────────────────────────
    this.drawSectionHeader('10. MARKETABILITY OF THE PROPERTY');

    const localityClass = this.getCustomSelectVal('grihamLocalityClass', 'Middle class');
    const marketability = this.getCustomSelectVal('grihamMarketability', 'Standard');
    const neighbourFeedback = this.getVal('grihamNeighbourFeedback', 'NA');

    this.drawTwoColRow(
      'Locality Class',
      localityClass,
      'Marketability',
      marketability
    );
    this.advanceCursor(4);
    this.drawJustifiedNarrativeBox('Neighbour Feedback', neighbourFeedback.split(/\r?\n/));

    // ─── Section 11: Architectural Aspects of the Property ────────────────────
    this.drawSectionHeader('11. ARCHITECTURAL ASPECTS OF THE PROPERTY');

    const rawBuaRows: any[] =
      Array.isArray(f.grihamBuiltUpAreaRows) && f.grihamBuiltUpAreaRows.length > 0
        ? f.grihamBuiltUpAreaRows
        : [
            {
              id: '1',
              floor: 'Ground Floor',
              floorCustom: '',
              accommodation: '',
              carpetArea: '',
              actualBua: '',
              permissibleBua: '',
              adoptedBua: '',
              adoptedBuaEditOn: false,
            },
          ];

    let totalCarpet = 0;
    let totalActualBua = 0;
    let totalPermBua = 0;
    let totalAdoptedBua = 0;

    const buaTableRows: string[][] = rawBuaRows.map((row) => {
      const floorRaw = String(row.floor || 'Ground Floor').trim();
      const floorLabel = floorRaw.toLowerCase() === 'custom'
        ? (String(row.floorCustom || '').trim() || 'Custom')
        : floorRaw;

      const carpetVal = parseSafeFloat(row.carpetArea) || 0;
      const actualVal = parseSafeFloat(row.actualBua) || 0;
      const permVal = parseSafeFloat(row.permissibleBua) || 0;

      let autoAdopted = 0;
      if (actualVal > 0 && permVal > 0) autoAdopted = Math.min(actualVal, permVal);
      else if (actualVal > 0) autoAdopted = actualVal;
      else if (permVal > 0) autoAdopted = permVal;

      const effectiveAdoptedStr = row.adoptedBuaEditOn
        ? String(row.adoptedBua ?? '').trim()
        : (autoAdopted > 0 ? String(autoAdopted) : String(row.adoptedBua || '').trim());

      const adoptedNum = row.adoptedBuaEditOn
        ? (parseSafeFloat(row.adoptedBua) || 0)
        : (autoAdopted > 0 ? autoAdopted : (parseSafeFloat(row.adoptedBua) || 0));

      totalCarpet += carpetVal;
      totalActualBua += actualVal;
      totalPermBua += permVal;
      totalAdoptedBua += adoptedNum;

      return [
        floorLabel,
        String(row.accommodation || '').trim() || '-',
        String(row.carpetArea || '').trim() || '-',
        String(row.actualBua || '').trim() || '-',
        String(row.permissibleBua || '').trim() || '-',
        effectiveAdoptedStr || '-',
      ];
    });

    const buaTotalRowIdx = buaTableRows.length;
    buaTableRows.push([
      'Total Area',
      '-',
      totalCarpet > 0 ? totalCarpet.toFixed(2) : '-',
      totalActualBua > 0 ? totalActualBua.toFixed(2) : '-',
      totalPermBua > 0 ? totalPermBua.toFixed(2) : '-',
      totalAdoptedBua > 0 ? totalAdoptedBua.toFixed(2) : '-',
    ]);

    const buaHighlightCells = [0, 1, 2, 3, 4, 5].map((c) => ({ r: buaTotalRowIdx, c }));

    this.drawSubBanner('Built Up Area Details (in Sq.ft.)');
    this.drawTable(
      ['Floor', 'Accommodation', 'Actual Carpet Area', 'Actual BUA', 'Permissible BUA', 'Adopted BUA / SBUA'],
      buaTableRows,
      [78, 129.28, 70, 70, 70, 70],
      [],
      [0],
      [],
      buaHighlightCells,
      buaHighlightCells,
      ['left', 'left', 'right', 'right', 'right', 'right'],
      ['left', 'left', 'center', 'center', 'center', 'center']
    );

    const toiletLocation = this.getCustomSelectVal('grihamToiletLocation', 'Inside house');
    this.drawFullRow('Whether Toilet Built in House / Outside', toiletLocation);

    // ─── Section 12: Engineering Aspects of the Property ──────────────────────
    this.drawSectionHeader('12. ENGINEERING ASPECTS OF THE PROPERTY');

    const currentYear = new Date().getFullYear();
    const compYear = parseInt(f.grihamYearOfCompletion, 10);
    const autoAge = !isNaN(compYear) && compYear >= 1800 && compYear <= currentYear + 10
      ? Math.max(0, currentYear - compYear)
      : '';

    const effectiveAge = f.grihamPresentAgeEditOn
      ? (f.grihamPresentAge ?? '')
      : (autoAge !== '' ? String(autoAge) : (f.grihamPresentAge || ''));

    const ageNum = parseSafeFloat(effectiveAge, -1);
    const autoFutureLife = ageNum >= 0 ? Math.max(0, 60 - ageNum) : '';

    const effectiveFutureLife = f.grihamFuturePhysicalLifeEditOn
      ? (f.grihamFuturePhysicalLife ?? '')
      : (autoFutureLife !== '' ? String(autoFutureLife) : (f.grihamFuturePhysicalLife || ''));

    const noOfFloorsFlats = this.getVal('grihamNoOfFloorsFlats', 'NA');
    const yearOfCompletion = this.getVal('grihamYearOfCompletion', 'NA');
    const conditionOfProperty = this.getCustomSelectVal('grihamConditionOfProperty', 'Good');
    const typeOfStructure = this.getCustomSelectVal('grihamTypeOfStructure', 'RCC');

    this.drawTwoColRow(
      'No. of Floors / Total No. of Flats',
      noOfFloorsFlats,
      'Year of Completion of Property',
      yearOfCompletion
    );
    this.drawTwoColRow(
      'Present Age of Property',
      formatYearsValue(effectiveAge, '-'),
      'Future Physical Life',
      formatYearsValue(effectiveFutureLife, '-')
    );
    this.drawTwoColRow(
      'Condition of the Property',
      conditionOfProperty,
      'Type of Structure',
      typeOfStructure
    );

    this.advanceCursor(4);
    this.drawSubBanner('NDMA Parameters');

    this.drawTwoColRow(
      'Nature of Building',
      this.getCustomSelectVal('grihamNdmaNatureOfBuilding', 'Residential'),
      'Structure Type',
      this.getCustomSelectVal('grihamNdmaStructureType', 'RCC Framed')
    );
    this.drawTwoColRow(
      'Masonry',
      this.getCustomSelectVal('grihamNdmaMasonry', 'Brick Masonry'),
      'Roof',
      this.getCustomSelectVal('grihamNdmaRoof', 'RCC Slab')
    );
    this.drawTwoColRow(
      'Mortar',
      this.getCustomSelectVal('grihamNdmaMortar', 'Cement Mortar 1:6'),
      'Concrete Grade',
      this.getCustomSelectVal('grihamNdmaConcreteGrade', 'M20')
    );
    this.drawTwoColRow(
      'Footing',
      this.getCustomSelectVal('grihamNdmaFooting', 'Isolated Footing'),
      'Seismic Zone',
      this.getCustomSelectVal('grihamNdmaSeismicZone', 'Zone III')
    );

    const ndmaYn = (key: string, defaultVal: string): string => {
      const raw = f[key];
      if (raw === undefined) return defaultVal;
      const str = String(raw).trim();
      return str || '-';
    };

    this.drawTwoColRow(
      'Plan Aspect Ratio',
      this.getVal('grihamNdmaPlanAspectRatio', 'NA'),
      'Projected Parts',
      ndmaYn('grihamNdmaProjectedParts', 'No')
    );
    this.drawTwoColRow(
      'Expansion Joint',
      ndmaYn('grihamNdmaExpansionJoint', 'No'),
      'Soil Liquefiable',
      ndmaYn('grihamNdmaSoilLiquefiable', 'No')
    );
    this.drawTwoColRow(
      'CRZ (Coastal Reg. Zone)',
      ndmaYn('grihamNdmaCrz', 'No'),
      'Flood Prone',
      ndmaYn('grihamNdmaFloodProne', 'No')
    );
    this.drawFullRow('Fire Exit', ndmaYn('grihamNdmaFireExit', 'Yes'));

    // Slab wise Construction Status Table
    const slabRows: any[] =
      Array.isArray(f.grihamSlabConstructionRows) && f.grihamSlabConstructionRows.length > 0
        ? f.grihamSlabConstructionRows
        : DEFAULT_SLAB_CONSTRUCTION_ROWS;

    let totalAllottedPct = 0;
    let totalPresentPct = 0;

    const slabTableRows: string[][] = slabRows.map((r, idx) => {
      const allotted = parseSafeFloat(r.allottedPct) || 0;
      const present = parseSafeFloat(r.presentCompletionPct) || 0;
      totalAllottedPct += allotted;
      totalPresentPct += present;
      return [
        String(idx + 1),
        String(r.stage || '').trim() || `Stage / Slab ${idx + 1}`,
        `${allotted.toFixed(2)}%`,
        `${present.toFixed(2)}%`,
      ];
    });

    totalAllottedPct = Math.round(totalAllottedPct * 100) / 100;
    totalPresentPct = Math.round(totalPresentPct * 100) / 100;

    const effectiveTotalCompletionStr = f.grihamTotalPresentCompletionEditOn
      ? String(f.grihamTotalPresentCompletionPct ?? '').trim()
      : (totalPresentPct > 0 ? String(totalPresentPct) : String(f.grihamTotalPresentCompletionPct || '').trim());

    const effectiveTotalCompletionDisplay = effectiveTotalCompletionStr
      ? `${(parseSafeFloat(effectiveTotalCompletionStr) || 0).toFixed(2)}%`
      : '0.00%';

    const slabTotalRowIdx = slabTableRows.length;
    slabTableRows.push([
      '',
      'Total',
      `${totalAllottedPct.toFixed(2)}%`,
      effectiveTotalCompletionDisplay,
    ]);

    const slabHighlightCells = [0, 1, 2, 3].map((c) => ({ r: slabTotalRowIdx, c }));

    this.advanceCursor(4);
    this.drawSubBanner('Slab Wise Construction Status');
    this.drawTable(
      ['#', 'Stage / Slab Description', 'Allotted %', 'Present Completion %'],
      slabTableRows,
      [32, 275.28, 90, 90],
      [],
      [0],
      [],
      slabHighlightCells,
      slabHighlightCells,
      ['center', 'left', 'right', 'right'],
      ['center', 'left', 'right', 'right']
    );

    // ─── Section 13: Valuation Approaches & Methodology Adopted ───────────────
    this.drawSectionHeader('13. VALUATION APPROACHES & METHODOLOGY ADOPTED');

    // Adoptable Built-up Area auto-calculated from Section 11
    const autoAdoptableBua = Math.round(totalAdoptedBua * 100) / 100;
    const effectiveAdoptableBua = f.grihamValuationAdoptableBuaEditOn
      ? String(f.grihamValuationAdoptableBua ?? '').trim()
      : (autoAdoptableBua > 0 ? String(autoAdoptableBua) : String(f.grihamValuationAdoptableBua || '').trim());

    const landAreaDocs = String(f.grihamValuationLandAreaDocs ?? f.landAreaDocs ?? f.legalArea ?? '').trim() || 'NA';
    const landAreaSqftRaw = f.grihamValuationLandAreaSqft ?? f.landAreaSqft ?? '';
    const landSqftNum = parseSafeFloat(landAreaSqftRaw);
    const landRateNum = parseSafeFloat(f.grihamValuationRecommendedLandRate);
    const autoTotalLandValue = landSqftNum > 0 && landRateNum > 0
      ? Math.round(landSqftNum * landRateNum)
      : 0;

    const effectiveTotalLandValue = f.grihamValuationTotalLandValueEditOn
      ? String(f.grihamValuationTotalLandValue ?? '').trim()
      : (autoTotalLandValue > 0 ? String(autoTotalLandValue) : String(f.grihamValuationTotalLandValue || '').trim());

    const adoptableBuaNum = parseSafeFloat(effectiveAdoptableBua);
    const constCostNum = parseSafeFloat(f.grihamValuationConstructionCostPerSqft);
    const autoConst100 = adoptableBuaNum > 0 && constCostNum > 0
      ? Math.round(adoptableBuaNum * constCostNum)
      : 0;

    const effectiveConst100 = f.grihamValuationTotalConstructionValue100EditOn
      ? String(f.grihamValuationTotalConstructionValue100 ?? '').trim()
      : (autoConst100 > 0 ? String(autoConst100) : String(f.grihamValuationTotalConstructionValue100 || '').trim());

    let completionPct = 100;
    if (
      f.grihamTotalPresentCompletionEditOn
      && f.grihamTotalPresentCompletionPct !== undefined
      && String(f.grihamTotalPresentCompletionPct).trim() !== ''
      && !isNaN(parseSafeFloat(f.grihamTotalPresentCompletionPct, NaN))
    ) {
      completionPct = parseSafeFloat(f.grihamTotalPresentCompletionPct);
    } else if (Array.isArray(f.grihamSlabConstructionRows) && f.grihamSlabConstructionRows.length > 0) {
      completionPct = totalPresentPct;
    } else if (f.grihamTotalPresentCompletionPct && !isNaN(parseSafeFloat(f.grihamTotalPresentCompletionPct, NaN))) {
      completionPct = parseSafeFloat(f.grihamTotalPresentCompletionPct);
    }

    const const100Num = parseSafeFloat(effectiveConst100);
    const autoConstPresent = const100Num > 0
      ? Math.round((const100Num * completionPct) / 100)
      : 0;

    const effectiveConstPresent = f.grihamValuationTotalConstructionValuePresentEditOn
      ? String(f.grihamValuationTotalConstructionValuePresent ?? '').trim()
      : (autoConstPresent > 0 ? String(autoConstPresent) : String(f.grihamValuationTotalConstructionValuePresent || '').trim());

    const landValNum = parseSafeFloat(effectiveTotalLandValue);
    const constPresentNum = parseSafeFloat(effectiveConstPresent);
    const autoMvPresent = (landValNum > 0 || constPresentNum > 0)
      ? Math.round(landValNum + constPresentNum)
      : 0;

    const effectiveMvPresent = f.grihamValuationMarketValuePresentEditOn
      ? String(f.grihamValuationMarketValuePresent ?? '').trim()
      : (autoMvPresent > 0 ? String(autoMvPresent) : String(f.grihamValuationMarketValuePresent || '').trim());

    const mvNum = parseSafeFloat(effectiveMvPresent);
    const dPctRaw = String(f.grihamValuationDistressPct ?? '75').trim() || '75';
    const dPctNum = parseFloat(dPctRaw);
    const effectiveDPct = !isNaN(dPctNum) ? dPctNum : 75;
    const autoDistress = mvNum > 0 ? Math.round(mvNum * (effectiveDPct / 100)) : 0;

    const effectiveDistress = f.grihamValuationDistressValueEditOn
      ? String(f.grihamValuationDistressValue ?? '').trim()
      : (autoDistress > 0 ? String(autoDistress) : String(f.grihamValuationDistressValue || '').trim());

    const distressNum = parseSafeFloat(effectiveDistress);

    const govtLandRateNum = parseSafeFloat(f.grihamValuationGovtLandRatePerSqft);
    const autoGovtLandValue = landSqftNum > 0 && govtLandRateNum > 0
      ? Math.round(landSqftNum * govtLandRateNum)
      : 0;

    const effectiveGovtLandValue = f.grihamValuationTotalLandValueGovtEditOn
      ? String(f.grihamValuationTotalLandValueGovt ?? '').trim()
      : (autoGovtLandValue > 0 ? String(autoGovtLandValue) : String(f.grihamValuationTotalLandValueGovt || '').trim());

    const govtFlatRateNum = parseSafeFloat(f.grihamValuationGovtFlatRatePerSqft);
    const autoGovtFlatValue = adoptableBuaNum > 0 && govtFlatRateNum > 0
      ? Math.round(adoptableBuaNum * govtFlatRateNum)
      : 0;

    const effectiveGovtFlatValue = f.grihamValuationTotalFlatValueGovtEditOn
      ? String(f.grihamValuationTotalFlatValueGovt ?? '').trim()
      : (autoGovtFlatValue > 0 ? String(autoGovtFlatValue) : String(f.grihamValuationTotalFlatValueGovt || '').trim());

    this.drawSubBanner('Property Dimensions & Locality Rates');
    this.drawTwoColRow(
      'Land Area (As per Legal Docs)',
      landAreaDocs,
      'Land Area (In Sq.ft.)',
      formatAreaValue(landAreaSqftRaw, 'Sq.ft.', '-')
    );
    this.drawTwoColRow(
      'Adoptable Built-up Area',
      formatAreaValue(effectiveAdoptableBua, 'Sq.ft.', '-'),
      'Current Market Rate in Locality',
      this.getVal('grihamValuationMarketRateRange', 'NA')
    );
    this.drawTwoColRow(
      'Recommended Rate of Land',
      formatRatePerUnitValue(f.grihamValuationRecommendedLandRate, 'Sq.ft.', '-'),
      'Construction Cost',
      formatRatePerUnitValue(f.grihamValuationConstructionCostPerSqft, 'Sq.ft.', '-')
    );

    this.advanceCursor(4);
    this.drawSubBanner('Valuation & Costing Breakdown (Market & Cost Approach)');
    this.drawFullRow('Total Land Value', formatRupeesValue(effectiveTotalLandValue, '-'), false, true);
    this.drawFullRow('Total Construction Value (100% Complete)', formatRupeesValue(effectiveConst100, '-'));
    this.drawFullRow(
      `Total Construction Value (Present Stage @ ${completionPct}%)`,
      formatRupeesValue(effectiveConstPresent, '-')
    );
    this.drawFullRow(
      'Market Value (Present Completed Property)',
      formatRupeesValue(effectiveMvPresent, '-'),
      true,
      true
    );
    if (mvNum > 0) {
      this.drawFullRow('Market Value in Words', rupeesInWords(mvNum), false, true);
    }
    this.drawFullRow(
      `Distress Value (@ ${dPctRaw}% of Market Value)`,
      formatRupeesValue(effectiveDistress, '-'),
      true,
      true
    );
    if (distressNum > 0) {
      this.drawFullRow('Distress Value in Words', rupeesInWords(distressNum), false, true);
    }

    this.advanceCursor(4);
    this.drawSubBanner('Government Guideline Rates & Benchmark Valuation');
    this.drawTwoColRow(
      'Govt. Guideline for Land',
      formatRatePerUnitValue(f.grihamValuationGovtLandRatePerSqft, 'Sq.ft.', '-'),
      'Total Land Value (Govt. Rate)',
      formatRupeesValue(effectiveGovtLandValue, '-')
    );
    this.drawTwoColRow(
      'Govt. Guideline for Flats',
      formatRatePerUnitValue(f.grihamValuationGovtFlatRatePerSqft, 'Sq.ft.', '-'),
      'Total Flat Value (Govt. Rate)',
      formatRupeesValue(effectiveGovtFlatValue, '-')
    );

    // ─── Signatory / Signature & Stamp Block ──────────────────────────────────
    this.advanceCursor(16);
    this.checkPageBreak(140);
    const sigLines: { text: string; bold?: boolean; italic?: boolean; fontSize?: number }[] = [
      { text: `For ${effectiveSignatory || DEFAULT_SIGNATORY}`, bold: true },
      { text: '' },
      { text: '' },
      { text: 'Authorized Signatory', bold: true },
    ];
    if (engineerVisited && engineerVisited !== 'NA') {
      sigLines.push({ text: `Visited By: ${engineerVisited}`, fontSize: 10 });
    }
    const formattedSubDate = formatReportDate(effectiveSubmissionDateRaw, '');
    if (formattedSubDate) {
      sigLines.push({ text: `Date: ${formattedSubDate}`, fontSize: 10 });
    }
    this.drawSignatureBlock(sigLines);
    this.advanceCursor(55);
  }
}

export default PDFGrihumHousingRenderer;
