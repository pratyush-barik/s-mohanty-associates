import {
  PDFBankRenderer,
  CONTENT_W,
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

const DEFAULT_VALUER_PROFILE =
  'Er. Satyajit Mohanty (S MOHANTY ASSOCIATES) | Mob: +91 9937023855 / 9437166164 | Email: smohantyassociates@gmail.com | Valuer Code: HDB/VAL/01';

const BOUNDARY_MATCH_LABELS: Record<string, string> = {
  '4': '4 - All Boundaries Matching',
  '3': '3 - Three Boundaries Matching',
  '2': '2 - Two Boundaries Matching',
  '1': '1 - One Boundary Matching',
  '0': '0 - None Matching',
};

export class PDFHDBFinancialRenderer extends PDFBankRenderer {
  private fields: any;
  private projectCode?: string;

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
    this.projectCode = opts.projectCode;
  }

  private getF(key: string, defaultVal: any = ''): any {
    const val = this.fields?.[key];
    if (val === undefined || val === null || String(val).trim() === '') {
      return defaultVal;
    }
    return val;
  }

  private getTextOrNA(key: string, naKey?: string, defaultVal: string = '-'): string {
    if (naKey && this.fields?.[naKey]) {
      return 'NA';
    }
    const raw = this.fields?.[key];
    if (raw === undefined || raw === null) return defaultVal;
    const str = String(raw).trim();
    if (!str) return defaultVal;
    if (/^n\/?a$/i.test(str)) return 'NA';
    return str;
  }

  private getCustomSelect(
    key: string,
    customKey: string,
    defaultVal: string = '-',
    naKey?: string
  ): string {
    if (naKey && this.fields?.[naKey]) {
      return 'NA';
    }
    const val = String(this.fields?.[key] ?? '').trim();
    if (!val) return defaultVal;
    if (/^n\/?a$/i.test(val)) return 'NA';
    if (val.toLowerCase() === 'custom') {
      const customVal = String(this.fields?.[customKey] ?? '').trim();
      return customVal || defaultVal;
    }
    return val;
  }

  private formatRateOrRange(val: any, unit: string = 'Sq.ft.', fallback: string = '-'): string {
    if (val === undefined || val === null) return fallback;
    const str = String(val).trim();
    if (!str) return fallback;
    if (/^n\/?a$/i.test(str)) return 'NA';
    if (/^[0-9,.]+\s*-\s*[0-9,.]+$/.test(str)) {
      return `Rs. ${str}/- per ${unit}`;
    }
    return formatRatePerUnitValue(str, unit, fallback);
  }

  private drawFullRow(label: string, value: string, highlight: boolean = false, boldVal: boolean = false) {
    this.drawKeyValueRow([
      {
        label,
        value: value || '-',
        labelWidth: 195,
        valueWidth: CONTENT_W - 195,
        labelBold: true,
        highlight,
        bold: boldVal,
      },
    ]);
  }

  private drawPairRow(
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    opts?: { h1?: boolean; h2?: boolean; b1?: boolean; b2?: boolean; labelW1?: number; labelW2?: number }
  ) {
    const halfW = CONTENT_W / 2;
    const lw1 = opts?.labelW1 ?? 125;
    const lw2 = opts?.labelW2 ?? 125;
    this.drawKeyValueRow([
      {
        label: l1,
        value: v1 || '-',
        labelWidth: lw1,
        valueWidth: halfW - lw1,
        labelBold: true,
        highlight: opts?.h1,
        bold: opts?.b1,
      },
      {
        label: l2,
        value: v2 || '-',
        labelWidth: lw2,
        valueWidth: halfW - lw2,
        labelBold: true,
        highlight: opts?.h2,
        bold: opts?.b2,
      },
    ]);
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    await this.drawStandardAttachments(this.fields);
    return await this.save();
  }

  async drawContent(): Promise<void> {
    const f = this.fields || {};

    // ── Report Title Banner ──────────────────────────────────────────────────
    this.drawMainHeader('HDB FINANCIAL SERVICES LTD. — TECHNICAL VALUATION REPORT');
    this.advanceCursor(4);

    // ══════════════════════════════════════════════════════════════════════════
    // SECTION 1: HEADER DETAILS
    // ══════════════════════════════════════════════════════════════════════════
    this.drawSectionHeader('1. HEADER DETAILS', false);

    const losNo = this.getTextOrNA('hdbLosNo', undefined, this.projectCode || '-');
    const branchOrDsa = this.getCustomSelect('hdbBranchOrDsaName', 'hdbBranchOrDsaNameCustom', 'Bhubaneswar');
    const valuerProfile = f.hdbValuerProfileDetailsEditOn
      ? (String(f.hdbValuerProfileDetails ?? '').trim() || '-')
      : (String(f.hdbValuerProfileDetails ?? '').trim() || DEFAULT_VALUER_PROFILE);

    this.drawPairRow('LOS NO.', losNo, 'BRANCH NAME OR DSA NAME', branchOrDsa, {
      b1: true,
      labelW1: 105,
      labelW2: 140,
    });
    this.drawFullRow('VALUER NAME, CONTACT DETAILS, EMAIL ID & CODE', valuerProfile);

    // ══════════════════════════════════════════════════════════════════════════
    // SECTION 2: GENERAL DETAILS
    // ══════════════════════════════════════════════════════════════════════════
    this.drawSectionHeader('2. GENERAL DETAILS — 1 TO 4 BASIC INFO');

    const purpose = this.getCustomSelect(
      'hdbPurposeOfValuation',
      'hdbPurposeOfValuationCustom',
      '-'
    );
    const valDateRaw = f.hdbDateOfValuation || f.dateOfValuation || '';
    const valDateFormatted = formatReportDate(valDateRaw, '-');
    const applicantName = this.getTextOrNA('hdbApplicantOwnerName', undefined, '-');
    const personMet = this.getTextOrNA('hdbPersonMetDuringVisit', 'hdbPersonMetDuringVisitNA', '-');

    this.drawPairRow('1. PURPOSE OF VALUATION', purpose, '2. DATE OF VALUATION', valDateFormatted, {
      labelW1: 125,
      labelW2: 125,
    });
    this.drawFullRow('3. NAME OF THE APPLICANT / PROPERTY OWNER', applicantName, false, true);
    this.drawFullRow('4. PERSON NAME & CONTACT NO. AVAILABLE DURING VISIT', personMet);

    // ── Container 2: 5 Particulars ───────────────────────────────────────────
    this.drawSectionHeader('5. PARTICULARS OF PROPERTY');

    this.drawFullRow(
      '5.a PROPERTY ADDRESS DESCRIPTION',
      this.getTextOrNA('hdbPropertyAddressDescription', undefined, '-')
    );
    this.drawPairRow(
      '5.b PLOT NO. & SUB PLOT NO.',
      this.getTextOrNA('hdbPlotNoSubPlotNo', 'hdbPlotNoSubPlotNoNA', '-'),
      '5.c CTS / S.NOS / GAT / HISSA / KHASRA NOS',
      this.getTextOrNA('hdbKhasraGatPlotNos', 'hdbKhasraGatPlotNosNA', '-'),
      { labelW1: 125, labelW2: 135 }
    );
    this.drawPairRow(
      '5.d VILLAGE / TOWN / LOCATION',
      this.getTextOrNA('hdbVillageTownLocation', undefined, '-'),
      '5.e TALUKA / TEHSIL',
      this.getTextOrNA('hdbTaluka', 'hdbTalukaNA', '-'),
      { labelW1: 125, labelW2: 125 }
    );
    this.drawPairRow(
      '5.f DISTRICT',
      this.getCustomSelect('hdbDistrict', 'hdbDistrictCustom', 'Khordha'),
      '5.g STATE',
      this.getCustomSelect('hdbState', 'hdbStateCustom', 'Odisha'),
      { labelW1: 125, labelW2: 125 }
    );
    this.drawPairRow(
      '5.h PIN CODE',
      this.getTextOrNA('hdbPinCode', undefined, '-'),
      '5.I GPS COORDINATES',
      this.getTextOrNA('hdbGpsCoordinates', 'hdbGpsCoordinatesNA', '-'),
      { labelW1: 125, labelW2: 125 }
    );
    this.drawFullRow(
      '5.i COMPLETE PROPERTY ADDRESS AS PER SYSTEM',
      this.getTextOrNA('hdbSystemPropertyAddress', undefined, '-')
    );
    this.drawFullRow(
      '5.J NEAREST LANDMARK',
      this.getTextOrNA('hdbNearestLandmark', 'hdbNearestLandmarkNA', '-')
    );
    this.drawPairRow(
      '5.K NAME ON SOCIETY NAME BOARD',
      this.getTextOrNA('hdbSocietyNameBoard', 'hdbSocietyNameBoardNA', '-'),
      '5.L NAME ON DOOR / ENTRANCE',
      this.getTextOrNA('hdbDoorEntranceName', 'hdbDoorEntranceNameNA', '-'),
      { labelW1: 130, labelW2: 130 }
    );
    this.drawFullRow(
      '5.M NEIGHBOR / SOCIETY OFFICIAL CONFIRMATION DETAILS',
      this.getTextOrNA('hdbNeighborConfirmationDetails', 'hdbNeighborConfirmationDetailsNA', '-')
    );
    this.drawPairRow(
      '5.N ADDRESS MATCHES SITE & DOCS',
      this.getF('hdbAddressMatchesSiteDocs', 'Yes'),
      '5.O NEGATIVE AUTHORITY / AREA',
      this.getF('hdbNegativeAreaAction', 'No'),
      { labelW1: 145, labelW2: 145 }
    );

    // ── Container 3: 6 Particulars ───────────────────────────────────────────
    this.drawSectionHeader('6. PROXIMITY & MUNICIPAL PARTICULARS');

    this.drawPairRow(
      '6.a NEAREST GOVT OFFICES',
      this.getTextOrNA('hdbNearestGovtOffices', 'hdbNearestGovtOfficesNA', '-'),
      '6.b NEAREST RAILWAY STATION',
      this.getTextOrNA('hdbNearestRailwayStation', 'hdbNearestRailwayStationNA', '-'),
      { labelW1: 130, labelW2: 130 }
    );
    this.drawPairRow(
      '6.c NEAREST BUS STATION',
      this.getTextOrNA('hdbNearestBusStation', 'hdbNearestBusStationNA', '-'),
      '6.d NEAREST AIRPORT STATION',
      this.getTextOrNA('hdbNearestAirport', 'hdbNearestAirportNA', '-'),
      { labelW1: 130, labelW2: 130 }
    );
    this.drawPairRow(
      '6.e NEAREST NATIONAL HIGHWAY',
      this.getTextOrNA('hdbNearestNationalHighway', 'hdbNearestNationalHighwayNA', '-'),
      '6.h WITHIN MUNICIPAL LIMITS',
      this.getF('hdbWithinMunicipalLimits', 'Yes'),
      { labelW1: 135, labelW2: 135 }
    );
    this.drawFullRow(
      '6.f COMMUNITY CENTERS APPROX. DISTANCE',
      this.getTextOrNA('hdbCommunityCentersDistance', 'hdbCommunityCentersDistanceNA', '-')
    );
    this.drawFullRow(
      '6.g SCHOOL, COLLEGE, HOSPITAL, MARKET APPROX. DISTANCE',
      this.getTextOrNA('hdbSchoolCollegeHospitalDistance', 'hdbSchoolCollegeHospitalDistanceNA', '-')
    );
    this.drawFullRow(
      '6.i DETAILS OF LOCAL AUTHORITY',
      this.getTextOrNA('hdbDetailsOfLocalAuthority', 'hdbDetailsOfLocalAuthorityNA', '-')
    );

    // ══════════════════════════════════════════════════════════════════════════
    // SECTION 3: DOCUMENT DETAILS (7 PARTICULARS)
    // ══════════════════════════════════════════════════════════════════════════
    this.drawSectionHeader('7. DOCUMENT DETAILS (PARTICULARS)');

    const docChecklist: {
      sr: string;
      label: string;
      checkedKey: string;
      naKey?: string;
      fileNameKey: string;
      defaultChecked?: boolean;
      defaultNa?: boolean;
    }[] = [
      {
        sr: '7.a',
        label: 'Ownership Documents - Sale deed, ROR, and sketch map',
        checkedKey: 'hdbDocOwnershipChecked',
        fileNameKey: 'hdbDocOwnershipFileName',
        defaultChecked: true,
      },
      {
        sr: '7.b',
        label: 'Non Agriculture Order / Diversion Order',
        checkedKey: 'hdbDocNaOrderChecked',
        naKey: 'hdbDocNaOrderNA',
        fileNameKey: 'hdbDocNaOrderFileName',
      },
      {
        sr: '7.c',
        label: 'Commencement Certificate / Construction Permission / Building Permission',
        checkedKey: 'hdbDocCommencementCertChecked',
        naKey: 'hdbDocCommencementCertNA',
        fileNameKey: 'hdbDocCommencementCertFileName',
      },
      {
        sr: '7.d',
        label: 'SANCTIONED PLANS',
        checkedKey: 'hdbDocSanctionedPlansChecked',
        naKey: 'hdbDocSanctionedPlansNA',
        fileNameKey: 'hdbDocSanctionedPlansFileName',
      },
      {
        sr: '7.e',
        label: 'Occupancy Certificate / Completion Certificate',
        checkedKey: 'hdbDocOccupancyCertChecked',
        naKey: 'hdbDocOccupancyCertNA',
        fileNameKey: 'hdbDocOccupancyCertFileName',
      },
      {
        sr: '7.f',
        label: 'Regularisation Certificate / Order',
        checkedKey: 'hdbDocRegularisationOrderChecked',
        naKey: 'hdbDocRegularisationOrderNA',
        fileNameKey: 'hdbDocRegularisationOrderFileName',
        defaultNa: true,
      },
      {
        sr: '7.g',
        label: 'Share Certificate',
        checkedKey: 'hdbDocShareCertChecked',
        naKey: 'hdbDocShareCertNA',
        fileNameKey: 'hdbDocShareCertFileName',
        defaultNa: true,
      },
      {
        sr: '7.h',
        label: 'Latest Property Tax Paid Bill',
        checkedKey: 'hdbDocTaxReceiptChecked',
        naKey: 'hdbDocTaxReceiptNA',
        fileNameKey: 'hdbDocTaxReceiptFileName',
        defaultChecked: true,
      },
    ];

    const docRows = docChecklist.map((item) => {
      const isNa = item.naKey
        ? (f[item.naKey] !== undefined ? Boolean(f[item.naKey]) : Boolean(item.defaultNa))
        : false;
      const isChecked = !isNa && (f[item.checkedKey] !== undefined ? Boolean(f[item.checkedKey]) : Boolean(item.defaultChecked));
      const statusText = isNa ? 'NA' : isChecked ? '[X] Available' : '[ ] Not Available';
      const fileRef = isNa ? 'NA' : (String(f[item.fileNameKey] || '').trim() || '-');
      return [item.sr, item.label, statusText, fileRef];
    });

    this.drawTable(
      ['Sr.', 'Document Particulars', 'Status', 'Attached File / Reference'],
      docRows,
      [34, 240, 88, CONTENT_W - 362],
      [],
      [0],
      [2],
      [],
      [],
      ['center', 'left', 'left', 'left']
    );

    // ══════════════════════════════════════════════════════════════════════════
    // SECTION 4: BOUNDARIES (8 DIRECTION)
    // ══════════════════════════════════════════════════════════════════════════
    this.drawSectionHeader('8. BOUNDARIES (DIRECTION)');

    const bEast = this.getTextOrNA('hdbBoundaryEast', undefined, '-');
    const bWest = this.getTextOrNA('hdbBoundaryWest', undefined, '-');
    const bNorth = this.getTextOrNA('hdbBoundaryNorth', undefined, '-');
    const bSouth = this.getTextOrNA('hdbBoundarySouth', undefined, '-');

    const filledBoundariesCount = [
      f.hdbBoundaryEast,
      f.hdbBoundaryWest,
      f.hdbBoundaryNorth,
      f.hdbBoundarySouth,
    ].filter((b) => b && String(b).trim() && String(b).trim().toUpperCase() !== 'NA').length;
    const autoMatchingCount = filledBoundariesCount > 0 ? String(filledBoundariesCount) : '4';
    const effectiveMatchingCount = f.hdbBoundariesMatchingEditOn
      ? String(f.hdbBoundariesMatchingCount ?? '4')
      : String(f.hdbBoundariesMatchingCount || autoMatchingCount);
    const matchingDisplay = BOUNDARY_MATCH_LABELS[effectiveMatchingCount] || effectiveMatchingCount;

    this.drawTable(
      ['Sr.', 'Direction', 'Boundary Details'],
      [
        ['8.a', 'EAST', bEast],
        ['8.b', 'WEST', bWest],
        ['8.c', 'NORTH', bNorth],
        ['8.d', 'SOUTH', bSouth],
      ],
      [36, 95, CONTENT_W - 131],
      [],
      [0, 1],
      [1],
      [],
      [],
      ['center', 'left', 'left']
    );

    this.drawFullRow('8.e NUMBER OF BOUNDARIES MATCHING', matchingDisplay, false, true);

    // ══════════════════════════════════════════════════════════════════════════
    // SECTION 5: TECHNICAL DETAILS
    // ══════════════════════════════════════════════════════════════════════════
    this.drawSectionHeader('9. BASIC TECHNICAL INFO');

    this.drawPairRow(
      '9. PROPERTY TYPE',
      this.getCustomSelect('hdbPropertyType', 'hdbPropertyTypeCustom', 'Residential Independent House'),
      'VALUATION METHODOLOGY',
      this.getCustomSelect('hdbValuationMethodology', 'hdbValuationMethodologyCustom', 'Land & Building Method / Cost Approach'),
      { labelW1: 120, labelW2: 135 }
    );
    this.drawPairRow(
      'PRESENT OCCUPANCY',
      this.getCustomSelect('hdbPresentOccupancy', 'hdbPresentOccupancyCustom', 'Self Occupied'),
      'IF NOT OCCUPIED BY OWNER',
      this.getTextOrNA('hdbIfNotOccupiedByOwner', undefined, '-'),
      { labelW1: 120, labelW2: 135 }
    );
    this.drawFullRow('1 (OCCUPANT INFO 1)', this.getTextOrNA('hdbOccupantInfo1', 'hdbOccupantInfo1NA', '-'));
    this.drawPairRow(
      '2 (OCCUPANT INFO 2)',
      this.getTextOrNA('hdbOccupantInfo2', 'hdbOccupantInfo2NA', '-'),
      '3 (OCCUPANT INFO 3)',
      this.getTextOrNA('hdbOccupantInfo3', 'hdbOccupantInfo3NA', '-'),
      { labelW1: 120, labelW2: 120 }
    );

    // ── 9.a LAND / PLOT ─────────────────────────────────────────────────────
    this.drawSectionHeader('9.a LAND / PLOT (APPLICABLE IN PLOT + CONSTRUCTION CASES)');

    const autoRateAdoptedLand = f.hdbMarketRateLand || f.hdbGovtGuidelineRateLand || '';
    const effectiveRateAdoptedLand = f.hdbRateAdoptedLandEditOn
      ? (f.hdbRateAdoptedLand ?? '')
      : (f.hdbRateAdoptedLand || autoRateAdoptedLand);

    const sec5LandAreaNum = parseSafeFloat(f.hdbLandAreaConsidered || f.hdbLandPlotArea, 0);
    const sec5LandRateNum = parseSafeFloat(effectiveRateAdoptedLand, 0);
    const autoFmvLand =
      sec5LandAreaNum > 0 && sec5LandRateNum > 0
        ? String(Math.round(sec5LandAreaNum * sec5LandRateNum))
        : '';
    const effectiveFmvLand = f.hdbFairMarketValueLandEditOn
      ? (f.hdbFairMarketValueLand ?? '')
      : (f.hdbFairMarketValueLand || autoFmvLand);

    this.drawPairRow(
      '9.a.1 AREA OF LAND / PLOT',
      formatAreaValue(f.hdbLandPlotArea, 'Sq.ft.', '-'),
      '9.a.2 PLOT USAGE',
      this.getCustomSelect('hdbPlotUsage', 'hdbPlotUsageCustom', 'Residential'),
      { labelW1: 130, labelW2: 120 }
    );
    this.drawPairRow(
      '9.a.3 PROPERTY ACCESSIBILITY',
      this.getCustomSelect('hdbPropertyAccessibility', 'hdbPropertyAccessibilityCustom', 'Good'),
      '9.a.5 MARGIN AREA / SET BACKS',
      this.getTextOrNA('hdbMarginAreaSetBacks', 'hdbMarginAreaSetBacksNA', '-'),
      { labelW1: 130, labelW2: 135 }
    );
    this.drawFullRow('9.a.4 DETAILS OF ACCESS', this.getTextOrNA('hdbDetailsOfAccess', undefined, '-'));
    this.drawPairRow(
      '9.a.6 PROPERTY DEMARCATED',
      this.getF('hdbPropertyDemarcated', 'Yes'),
      '9.a.7 OWNERSHIP',
      this.getCustomSelect('hdbOwnershipType', 'hdbOwnershipTypeCustom', 'Freehold'),
      { labelW1: 135, labelW2: 120 }
    );
    this.drawPairRow(
      '9.a.8 LAND AREA CONSIDERED',
      formatAreaValue(f.hdbLandAreaConsidered || f.hdbLandPlotArea, 'Sq.ft.', '-'),
      'AGREEMENT VALUE (RS.)',
      f.hdbAgreementValueNA ? 'NA' : formatRupeesValue(f.hdbAgreementValue, '-'),
      { labelW1: 135, labelW2: 130 }
    );
    this.drawPairRow(
      '9.a.9 GOVT GUIDELINE RATE',
      this.formatRateOrRange(f.hdbGovtGuidelineRateLand, 'Sq.ft.', '-'),
      '9.a.10 MARKET RATE RANGE',
      this.formatRateOrRange(f.hdbMarketRateLand, 'Sq.ft.', '-'),
      { labelW1: 135, labelW2: 130 }
    );
    this.drawFullRow(
      '9.a.11 MARKET REFERENCE FOR LAND RATES',
      this.getTextOrNA('hdbMarketReferenceLand', undefined, '-')
    );
    this.drawPairRow(
      '9.a.12 RATE ADOPTED (VALUATION)',
      this.formatRateOrRange(effectiveRateAdoptedLand, 'Sq.ft.', '-'),
      '9.a.13 FAIR MARKET VALUE (LAND)',
      formatRupeesValue(effectiveFmvLand, '-'),
      { labelW1: 140, labelW2: 145, h2: true, b2: true }
    );

    // ── 9.b CONSTRUCTION / APARTMENTS ────────────────────────────────────────
    this.drawSectionHeader('9.b CONSTRUCTION / APARTMENTS');

    // Compute Construction derived values matching UI
    let autoResidualAge = '50 Years';
    if (f.hdbCompletionDate) {
      const compYear = new Date(f.hdbCompletionDate).getFullYear();
      if (!isNaN(compYear)) {
        const currYear = new Date().getFullYear();
        const age = Math.max(0, currYear - compYear);
        const residual = Math.max(0, 60 - age);
        autoResidualAge = `${residual} Years`;
      }
    }
    const effectiveResidualAge = f.hdbResidualAgeNA
      ? 'NA'
      : f.hdbResidualAgeEditOn
      ? (f.hdbResidualAge ?? '')
      : (f.hdbResidualAge || autoResidualAge);

    const autoFinalBuildingArea =
      f.hdbBuiltUpAreaMeasured || f.hdbCarpetAreaTotal || f.hdbCarpetAreaG1 || '';
    const effectiveFinalBuildingArea = f.hdbFinalBuildingAreaConsideredEditOn
      ? (f.hdbFinalBuildingAreaConsidered ?? '')
      : (f.hdbFinalBuildingAreaConsidered || autoFinalBuildingArea);

    const autoRateAdoptedBuilding =
      f.hdbMarketRateBuilding || f.hdbGovtGuidelineRateBuilding || '';
    const effectiveRateAdoptedBuilding = f.hdbRateAdoptedBuildingEditOn
      ? (f.hdbRateAdoptedBuilding ?? '')
      : (f.hdbRateAdoptedBuilding || autoRateAdoptedBuilding);

    const bldgAreaNum = parseSafeFloat(effectiveFinalBuildingArea, 0);
    const bldgRateNum = parseSafeFloat(effectiveRateAdoptedBuilding, 0);
    const depPctNum = f.hdbDepreciationPctNA
      ? 0
      : parseSafeFloat(f.hdbDepreciationPct ?? '10', 0);

    const autoFmvBuilding =
      bldgAreaNum > 0 && bldgRateNum > 0
        ? String(Math.round(bldgAreaNum * bldgRateNum * (1 - depPctNum / 100)))
        : '';
    const effectiveFmvBuilding = f.hdbFairMarketValueBuildingEditOn
      ? (f.hdbFairMarketValueBuilding ?? '')
      : (f.hdbFairMarketValueBuilding || autoFmvBuilding);

    const fmvBldgNum = parseSafeFloat(effectiveFmvBuilding, 0);
    const dPctBldgRaw = String(f.hdbDistressValueBuildingPct ?? '85').trim() || '85';
    const dPctBldgNum = parseFloat(dPctBldgRaw);
    const effectiveDPctBldg = !isNaN(dPctBldgNum) ? dPctBldgNum : 85;
    const autoDistressBuilding = fmvBldgNum > 0 ? String(Math.round(fmvBldgNum * (effectiveDPctBldg / 100))) : '';
    const effectiveDistressBuilding = f.hdbDistressValueBuildingNA
      ? 'NA'
      : f.hdbDistressValueBuildingEditOn
      ? (f.hdbDistressValueBuilding ?? '')
      : (f.hdbDistressValueBuilding || autoDistressBuilding);

    const autoInsurableValue =
      bldgAreaNum > 0 && bldgRateNum > 0 ? String(Math.round(bldgAreaNum * bldgRateNum * 0.9)) : '';
    const effectiveInsurableValue = f.hdbInsurableValueNA
      ? 'NA'
      : f.hdbInsurableValueEditOn
      ? (f.hdbInsurableValue ?? '')
      : (f.hdbInsurableValue || autoInsurableValue);

    const completionDateDisplay = f.hdbCompletionDateNA
      ? 'NA'
      : formatReportDate(f.hdbCompletionDate, '-');

    const depDisplay = f.hdbDepreciationPctNA
      ? 'NA (0%)'
      : `${String(f.hdbDepreciationPct ?? '10').replace(/%/g, '').trim() || '0'}%`;

    let violationDisplay = 'No';
    if (f.hdbViolationObservedNA) {
      violationDisplay = 'NA';
    } else if (f.hdbViolationObserved === 'Yes') {
      const details = String(f.hdbViolationDetails || '').trim();
      violationDisplay = details ? `Yes — ${details}` : 'Yes';
    } else {
      violationDisplay = f.hdbViolationObserved || 'No';
    }

    this.drawFullRow(
      '9.b.1 PARTICULARS',
      this.getTextOrNA('hdbConstructionParticulars', 'hdbConstructionParticularsNA', '-')
    );
    this.drawPairRow(
      '9.b.2 USAGE',
      this.getCustomSelect('hdbBuildingUsage', 'hdbBuildingUsageCustom', 'Residential'),
      '9.b.3 STRUCTURE',
      this.getCustomSelect('hdbBuildingStructure', 'hdbBuildingStructureCustom', 'RCC Framed Structure'),
      { labelW1: 120, labelW2: 120 }
    );
    this.drawPairRow(
      '9.b.4 NO. OF STOREY',
      this.getTextOrNA('hdbNoOfStorey', undefined, '-'),
      '9.b.5 PROPERTY TYPE',
      this.getCustomSelect('hdbBuildingPropertyType', 'hdbBuildingPropertyTypeCustom', 'Individual Residential House'),
      { labelW1: 120, labelW2: 120 }
    );
    this.drawPairRow(
      '9.b.6 COMPLETION / OCCUPANCY DATE',
      completionDateDisplay,
      '9.b.7 RESIDUAL AGE',
      f.hdbResidualAgeNA ? 'NA' : formatYearsValue(effectiveResidualAge, '-'),
      { labelW1: 145, labelW2: 120 }
    );
    this.drawPairRow(
      '9.b.8 CARPET AREA (G+1)',
      f.hdbCarpetAreaG1NA ? 'NA' : formatAreaValue(f.hdbCarpetAreaG1, 'Sq.ft.', '-'),
      '9.b.9 CARPET AREA',
      f.hdbCarpetAreaTotalNA ? 'NA' : formatAreaValue(f.hdbCarpetAreaTotal, 'Sq.ft.', '-'),
      { labelW1: 135, labelW2: 125 }
    );
    this.drawPairRow(
      '9.b.10 BUILT UP AREA MEASURED',
      f.hdbBuiltUpAreaMeasuredNA ? 'NA' : formatAreaValue(f.hdbBuiltUpAreaMeasured, 'Sq.ft.', '-'),
      '9.b.11 SUPER BUILTUP / SALEABLE',
      f.hdbSuperBuiltUpAreaNA ? 'NA' : formatAreaValue(f.hdbSuperBuiltUpArea, 'Sq.ft.', '-'),
      { labelW1: 140, labelW2: 140 }
    );
    this.drawPairRow(
      '9.b.12 STRUCTURAL CONDITION',
      this.getCustomSelect('hdbStructuralCondition', 'hdbStructuralConditionCustom', 'Good'),
      '9.b.13 GOVT GUIDELINE RATE',
      this.formatRateOrRange(f.hdbGovtGuidelineRateBuilding, 'Sq.ft.', '-'),
      { labelW1: 135, labelW2: 135 }
    );
    this.drawPairRow(
      '9.b.14 FINAL AREA CONSIDERED',
      formatAreaValue(effectiveFinalBuildingArea, 'Sq.ft.', '-'),
      '9.b.15 MARKET RATE RANGE',
      this.formatRateOrRange(f.hdbMarketRateBuilding, 'Sq.ft.', '-'),
      { labelW1: 135, labelW2: 135 }
    );
    this.drawFullRow(
      '9.b.16 MARKET REFERENCE FOR PROPERTY RATES',
      this.getTextOrNA('hdbMarketReferenceBuilding', undefined, '-')
    );
    this.drawPairRow(
      '9.b.17 RATE ADOPTED (VALUATION)',
      this.formatRateOrRange(effectiveRateAdoptedBuilding, 'Sq.ft.', '-'),
      '9.b.18 DEPRECIATION (%)',
      depDisplay,
      { labelW1: 140, labelW2: 130 }
    );
    this.drawPairRow(
      '9.b.19 FAIR MARKET VALUE (BLDG)',
      formatRupeesValue(effectiveFmvBuilding, '-'),
      `9.b.20 DISTRESS VALUE (${dPctBldgRaw}% RS.)`,
      f.hdbDistressValueBuildingNA ? 'NA' : formatRupeesValue(effectiveDistressBuilding, '-'),
      { labelW1: 145, labelW2: 135, h1: true, b1: true }
    );
    this.drawPairRow(
      '9.b.21 UNAPPROVED CONST. AREA',
      f.hdbUnapprovedConstructionAreaNA ? 'NA' : formatAreaValue(f.hdbUnapprovedConstructionArea, 'Sq.ft.', '-'),
      '9.b.24 DEMOLITION / SEALING RISK',
      this.getCustomSelect('hdbDemolitionSealingRisk', 'hdbDemolitionSealingRiskCustom', 'Low / Negligible', 'hdbDemolitionSealingRiskNA'),
      { labelW1: 145, labelW2: 145 }
    );
    this.drawFullRow(
      '9.b.22 INTERNAL AND EXTERNAL AMENITIES',
      this.getTextOrNA('hdbAmenitiesInternalExternal', 'hdbAmenitiesInternalExternalNA', '-')
    );
    this.drawFullRow('9.b.23 VIOLATION OBSERVED', violationDisplay);
    this.drawFullRow(
      '9.b.25 REMARKS ON LAST 3 YEARS AVERAGE PRICE OF PROPERTY',
      this.getTextOrNA('hdbRemarksLast3YearsPrice', undefined, '-')
    );
    this.drawFullRow(
      '9.b.26 INSURABLE VALUE OF PROPERTY (RS.)',
      f.hdbInsurableValueNA ? 'NA' : formatRupeesValue(effectiveInsurableValue, '-')
    );

    // ══════════════════════════════════════════════════════════════════════════
    // SECTION 6: 10 SUMMARY
    // ══════════════════════════════════════════════════════════════════════════
    this.drawSectionHeader('10. SUMMARY — FINAL CALCULATION & STATUS');

    const autoSummaryLandValue = effectiveFmvLand;
    const effectiveSummaryLandValue = f.hdbSummaryLandValueEditOn
      ? (f.hdbSummaryLandValue ?? '')
      : (f.hdbSummaryLandValue || autoSummaryLandValue);

    const summaryLandNum = parseSafeFloat(effectiveSummaryLandValue, 0);
    const summaryBldgNum = parseSafeFloat(effectiveFmvBuilding, 0);
    const autoFinalRecommendedValue =
      summaryLandNum + summaryBldgNum > 0
        ? String(Math.round(summaryLandNum + summaryBldgNum))
        : '';

    const effectiveFinalRecommendedValue = f.hdbSummaryFinalRecommendedValueEditOn
      ? (f.hdbSummaryFinalRecommendedValue ?? '')
      : (f.hdbSummaryFinalRecommendedValue || autoFinalRecommendedValue);
    const finalValueNumeric = parseSafeFloat(effectiveFinalRecommendedValue, 0);

    const finalStatus = this.getCustomSelect('hdbFinalStatus', 'hdbFinalStatusCustom', 'Positive');

    this.drawPairRow(
      '10.a LAND VALUE (RS.)',
      formatRupeesValue(effectiveSummaryLandValue, '-'),
      '10.b BUILDING VALUE (RS.)',
      formatRupeesValue(effectiveFmvBuilding, '-'),
      { labelW1: 130, labelW2: 135, b1: true, b2: true }
    );
    this.drawFullRow(
      '11. THUS THE FINAL RECOMMENDED VALUE FOR THE PROPERTY IS (RS.)',
      formatRupeesValue(effectiveFinalRecommendedValue, '-'),
      true,
      true
    );
    this.drawFullRow(
      'AMOUNT IN WORDS',
      finalValueNumeric > 0 ? rupeesInWords(finalValueNumeric).toUpperCase() : '-',
      false,
      true
    );
    this.drawFullRow('12. FINAL STATUS', finalStatus, false, true);

    // ── 13. Mandatory Requirements ───────────────────────────────────────────
    this.drawSectionHeader('13. MANDATORY REQUIREMENTS');

    let setbackText = 'Compliant';
    if (f.hdbSetbackDeviationNA) {
      setbackText = 'NA';
    } else {
      const status = f.hdbSetbackDeviation === 'Deviated' ? 'Deviated' : 'Compliant';
      const det = String(f.hdbSetbackDeviationDetails || '').trim();
      setbackText = det ? `${status} — ${det}` : status;
    }

    let fsiText = 'Within Permissible FSI';
    if (f.hdbFsiViolationNA) {
      fsiText = 'NA';
    } else {
      const status = f.hdbFsiViolationChecked ? 'Violation Observed' : 'Within Permissible FSI';
      const det = String(f.hdbFsiViolationDetails || '').trim();
      fsiText = det ? `${status} — ${det}` : status;
    }

    let negAuthText = 'No (Clear)';
    if (f.hdbNegativeAuthorityActionNA) {
      negAuthText = 'NA';
    } else {
      const status = f.hdbNegativeAuthorityActionChecked ? 'Yes (Enlisted)' : 'No (Clear)';
      const det = String(f.hdbNegativeAuthorityActionDetails || '').trim();
      negAuthText = det ? `${status} — ${det}` : status;
    }

    this.drawFullRow('A. SETBACK DEVIATION', setbackText);
    this.drawFullRow('B. FSI VIOLATION', fsiText);
    this.drawFullRow(
      'C. LOCALITY DETAILS',
      this.getTextOrNA('hdbLocalityDetails', 'hdbLocalityDetailsNA', '-')
    );
    this.drawFullRow(
      'D. DEMOLITION RISK',
      this.getCustomSelect('hdbDemolitionRisk', 'hdbDemolitionRiskCustom', 'Low / Negligible', 'hdbDemolitionRiskNA')
    );
    this.drawFullRow('E. PROPERTY ENLISTED FOR ANY NEGATIVE AUTHORITY ACTION', negAuthText);

    // ── 14. Remarks ──────────────────────────────────────────────────────────
    this.drawSectionHeader('14. REMARKS');
    const remarksText = this.getTextOrNA('hdbRemarksIfAny', 'hdbRemarksIfAnyNA', 'Nil');
    this.drawRemarksBox('14. REMARKS IF ANY', remarksText, false);

    // ══════════════════════════════════════════════════════════════════════════
    // DECLARATION, VALUATION CERTIFICATE & SIGNATURE
    // ══════════════════════════════════════════════════════════════════════════
    this.drawSectionHeader('DECLARATION & VALUATION CERTIFICATE');

    const addrDesc = this.getTextOrNA('hdbPropertyAddressDescription', undefined, '');
    const sysAddr = this.getTextOrNA('hdbSystemPropertyAddress', undefined, '');
    const certAddress = (addrDesc && addrDesc !== 'NA') ? addrDesc : (sysAddr || addrDesc || '-');

    this.drawDeclarationBox([
      {
        segments: [
          {
            text: `1. I hereby declare that the subject property belonging to ${applicantName !== '-' ? applicantName : 'the applicant/owner'} situated at ${certAddress} has been physically inspected on ${valDateFormatted !== '-' ? valDateFormatted : 'the date of visit'}.`,
          },
        ],
      },
      {
        segments: [
          {
            text: '2. I have no direct or indirect interest in the property valued, and the information furnished in this report is true and correct to the best of my knowledge and belief.',
          },
        ],
      },
      {
        segments: [
          {
            text: `3. Recommended Fair Market Value: ${finalValueNumeric > 0 ? `Rs. ${formatIndianCurrency(finalValueNumeric)}/- (${rupeesInWords(finalValueNumeric)})` : 'As stated in Summary above'} | Final Status: ${finalStatus}.`,
            bold: true,
          },
        ],
      },
    ]);

    this.checkPageBreak(150);
    this.drawSignatureBlock([
      { text: '_______________________________' },
      { text: 'Er. Satyajit Mohanty', bold: true, fontSize: 13 },
      { text: 'B.E.(Civil), M.Tech (Structural)', italic: true },
      { text: 'Registered Valuer — IBBI/RV/02/2019/10594', italic: true },
      { text: 'S MOHANTY ASSOCIATES, Bhubaneswar', italic: true },
    ]);
    this.advanceCursor(30);
  }
}

export default PDFHDBFinancialRenderer;
