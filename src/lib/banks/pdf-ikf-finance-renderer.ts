import {
  PDFBankRenderer,
  CONTENT_W,
  MARGIN_L,
  FONT_SIZE,
  FONT_SIZE_CAPTION,
  LINE_HEIGHT,
  fetchBytes,
  formatReportDate,
} from '../pdf-bank-renderer';
import { rupeesInWords } from '../numberToWords';
import {
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
  parseSafeFloat,
} from '../bank-input-constraints';

export interface IKFValuationDetailRow {
  id?: string;
  item?: string;
  area?: string | number;
  rate?: string | number;
  completion?: string | number;
  amount?: string | number;
  amountEditOn?: boolean;
}

export interface IKFAdherenceRow {
  id?: string;
  floor?: string;
  permissible?: string;
  permissibleNA?: boolean;
  actual?: string;
  actualNA?: boolean;
  remarks?: string;
  remarksNA?: boolean;
}

export interface IKFRentalRow {
  id?: string;
  byelaws?: string;
  byelawsNA?: boolean;
  units?: string;
  unitsNA?: boolean;
  typeOfUnit?: string;
  typeOfUnitNA?: boolean;
  rentPm?: string;
  rentPmNA?: boolean;
  occupiedBy?: string;
  occupiedByNA?: boolean;
}

const IKF_DECLARATIONS = [
  {
    key: 'ikfDeclTrueAndCorrect',
    label: 'Statements of fact are true and correct',
    description:
      'The statements of fact contained in this report are true and correct to the best of our knowledge and belief.',
  },
  {
    key: 'ikfDeclLimitingConditions',
    label: 'Limiting conditions have been disclosed',
    description:
      'The reported analyses, opinions, and conclusions are limited only by the reported assumptions and limiting conditions.',
  },
  {
    key: 'ikfDeclNoInterest',
    label: 'We have no interest (present or future) in the transaction or property',
    description:
      'We have no present or prospective interest in the property that is the subject of this report, and no personal interest with respect to the parties involved.',
  },
  {
    key: 'ikfDeclCompensationNotContingent',
    label: 'Compensation is not contingent upon rendering a specified value',
    description:
      'Our engagement in this assignment was not contingent upon developing or reporting predetermined results or minimum values.',
  },
  {
    key: 'ikfDeclCompliedAppraisalRequirements',
    label: 'We have complied with all of the real estate appraisal program requirements',
    description:
      'Our analyses, opinions, and conclusions were developed in conformity with the relevant standards of the real estate appraisal program.',
  },
  {
    key: 'ikfDeclInspectionPerformed',
    label: 'An inspection of the property was performed',
    description: 'A personal site inspection of the subject property was performed by us.',
  },
  {
    key: 'ikfDeclNoAssistanceReceived',
    label: 'Assistance was not received in the preparation of the appraisal',
    description:
      'No person other than those named provided professional assistance in the preparation of this appraisal report.',
  },
] as const;

export class PDFIKFFinanceRenderer extends PDFBankRenderer {
  private fields: any;
  private projectCode?: string;
  private ikfCustomSigStampImg: any = null;

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
    this.projectCode = opts?.projectCode;
  }

  override async init(letterheadBytes?: Uint8Array | null): Promise<void> {
    await super.init(letterheadBytes);
    const customSigSrc = this.fields?.ikfValuerSignatureAndStamp;
    if (typeof customSigSrc === 'string' && customSigSrc.trim().length > 0) {
      try {
        const bytes = await fetchBytes(customSigSrc);
        if (bytes) {
          this.ikfCustomSigStampImg = await this.embedImgSafe(bytes);
        }
      } catch (e) {
        console.warn('Failed to embed IKF custom signature & stamp:', e);
      }
    }
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    await this.drawStandardAttachments(this.fields);
    return await this.save();
  }

  private getVal(key: string, fallback: string = 'NA'): string {
    const v = this.fields?.[key];
    if (v === undefined || v === null) return fallback;
    const s = String(v).trim();
    return s.length > 0 ? s : fallback;
  }

  private getWithNA(key: string, naKey: string, fallback: string = 'NA'): string {
    if (this.fields?.[naKey]) return 'NA';
    return this.getVal(key, fallback);
  }

  private getCustomSelect(key: string, customKey: string, defaultVal: string = '-'): string {
    const raw = this.fields?.[key];
    const selected = raw !== undefined && raw !== null && String(raw).trim() !== '' ? String(raw).trim() : defaultVal;
    if (/^custom$/i.test(selected)) {
      const customVal = this.fields?.[customKey];
      return customVal && String(customVal).trim() ? String(customVal).trim() : 'Custom';
    }
    return selected;
  }

  private parseStringList(raw: any): string[] {
    if (Array.isArray(raw)) {
      return raw.map((item) => String(item ?? '').trim()).filter(Boolean);
    }
    if (typeof raw === 'string' && raw.trim()) {
      const trimmed = raw.trim();
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed.map((item) => String(item ?? '').trim()).filter(Boolean);
        }
      } catch {
        // Fallback to comma-separated list
      }
      return trimmed.split(',').map((s) => s.trim()).filter(Boolean);
    }
    return [];
  }

  private drawRow2(label: string, value: string, opts?: { bold?: boolean; highlight?: boolean; labelWidth?: number }) {
    const labelWidth = opts?.labelWidth ?? 210;
    this.drawKeyValueRow([
      {
        label,
        value: value || '-',
        labelWidth,
        valueWidth: CONTENT_W - labelWidth,
        labelBold: true,
        bold: opts?.bold,
        highlight: opts?.highlight,
      },
    ]);
  }

  private drawRow4(
    l1: string,
    v1: string,
    l2: string,
    v2: string,
    opts?: { labelWidth?: number; bold1?: boolean; bold2?: boolean; highlight1?: boolean; highlight2?: boolean }
  ) {
    const halfW = CONTENT_W / 2;
    const lw = opts?.labelWidth ?? 115;
    const vw = halfW - lw;
    this.drawKeyValueRow([
      {
        label: l1,
        value: v1 || '-',
        labelWidth: lw,
        valueWidth: vw,
        labelBold: true,
        bold: opts?.bold1,
        highlight: opts?.highlight1,
      },
      {
        label: l2,
        value: v2 || '-',
        labelWidth: lw,
        valueWidth: vw,
        labelBold: true,
        bold: opts?.bold2,
        highlight: opts?.highlight2,
      },
    ]);
  }

  private formatRupeesWithWords(raw: any, fallback: string = 'NA'): string {
    const formatted = formatRupeesValue(raw, '');
    if (!formatted) return fallback;
    if (formatted === 'NA') return 'NA';
    const num = parseSafeFloat(raw, 0);
    if (num > 0) {
      return `${formatted} (${rupeesInWords(num)})`;
    }
    return formatted;
  }

  private computeRowAutoAmount(row: IKFValuationDetailRow): number {
    const area = parseSafeFloat(row.area, 0);
    const rate = parseSafeFloat(row.rate, 0);
    const hasComp = row.completion !== undefined && row.completion !== null && String(row.completion).trim() !== '';
    const compVal = hasComp ? parseSafeFloat(row.completion, 100) : 100;
    const compRatio = compVal > 1 ? compVal / 100 : compVal >= 0 ? compVal : 1;
    return Math.round(area * rate * compRatio);
  }

  private computeRowEffectiveAmount(row: IKFValuationDetailRow): number {
    if (row.amountEditOn) {
      return Math.round(parseSafeFloat(row.amount, 0));
    }
    return this.computeRowAutoAmount(row);
  }

  async drawContent(): Promise<void> {
    const f = this.fields || {};
    const todayIso = new Date().toISOString().split('T')[0];

    // ══════════════════════════════════════════════════════════════
    // TOP HEADER BANNER
    // ══════════════════════════════════════════════════════════════
    this.drawMainHeader('VALUATION REPORT — IKF FINANCE');
    this.advanceCursor(4);

    // ══════════════════════════════════════════════════════════════
    // SECTION 1: VALUATION REPORT (BASIC DETAILS, ADDRESS, DOCS, LOCALITY, LAND)
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('1. VALUATION REPORT — BASIC DETAILS', false);

    const refNo = this.getVal('refNo', '') !== ''
      ? f.refNo
      : (f.ikfRefNo || this.projectCode || 'NA');
    const leadNo = f.ikfLeadNo !== undefined && f.ikfLeadNo !== null && String(f.ikfLeadNo).trim() !== ''
      ? String(f.ikfLeadNo).trim()
      : (f.loanApplicationNumber ? String(f.loanApplicationNumber).trim() : 'NA');
    const branch = this.getCustomSelect('ikfBranch', 'ikfBranchCustom', 'Bhubaneswar');

    const initiationDate = formatReportDate(f.ikfValuationInitiationDate, '-');
    const inspectionDate = formatReportDate(f.ikfValuationInspectionDate ?? f.dateOfInspection, '-');
    const effectiveReportDateRaw = f.ikfReportDateEditOn
      ? (f.ikfReportDate ?? '')
      : (f.ikfReportDate || todayIso);
    const reportDate = formatReportDate(effectiveReportDateRaw, '-');

    const purpose = (f.ikfPurposeOfValuation ?? f.purpose ?? '') || 'NA';
    const applicantName = (f.ikfApplicantName ?? (f.customerName || f.applicantName || '')) || 'NA';
    const ownerName = (f.ikfOwnerName ?? (f.ownerName || f.customerName || '')) || 'NA';
    const personMet = this.getWithNA('ikfPersonMetAndContact', 'ikfPersonMetAndContactNA', 'NA');
    const customerPresent = this.getVal('ikfCustomerPresent', 'YES');

    this.drawRow4('Ref. No', String(refNo || '-'), 'IKFFL Lead No', leadNo, { bold1: true, bold2: true });
    this.drawRow4('IKFFL Branch', branch, 'Valuation Initiation Date', initiationDate);
    this.drawRow4('Valuation Inspection Date', inspectionDate, 'Report Date', reportDate);
    this.drawRow2('Purpose of valuation', String(purpose));
    this.drawRow4('Name of the Applicants', String(applicantName), 'Name of the owners', String(ownerName), { bold1: true, bold2: true });
    this.drawRow4('Person met / Nos & Contact No', personMet, 'Whether customer was present or not', customerPresent);

    // Property Address Details
    this.drawSectionHeader('PROPERTY ADDRESS DETAILS');
    const addrInitiation = (f.ikfAddressInitiation ?? (f.propertyAddress || '')) || 'NA';
    const addrDocsRaw = f.ikfAddressDocuments ?? (f.propertyAddress || f.legalAddress || '');
    const addrDocs = addrDocsRaw ? String(addrDocsRaw).trim() : 'NA';
    const addrSiteVisitRaw = f.ikfAddressSiteVisitEditOn
      ? (f.ikfAddressSiteVisit ?? '')
      : (f.ikfAddressSiteVisit || addrDocsRaw);
    const addrSiteVisit = addrSiteVisitRaw ? String(addrSiteVisitRaw).trim() : 'NA';

    this.drawRow2('Property Address as per initiation', String(addrInitiation));
    this.drawRow2('Property Address as per documents', addrDocs);
    this.drawRow2('Property Address as per site visit', addrSiteVisit);

    // Documentation & Area Parameters
    this.drawSectionHeader('DOCUMENTATION & AREA PARAMETERS');
    const checkedDocs = this.parseStringList(f.ikfDocsReceivedChecked);
    const docsNotes = this.getVal('ikfDocsReceivedNotes', '');
    let docsSummary = checkedDocs.length > 0 ? checkedDocs.join(', ') : '';
    if (docsNotes && docsNotes !== 'NA') {
      docsSummary = docsSummary ? `${docsSummary} | Notes: ${docsNotes}` : docsNotes;
    }
    this.drawRow2('List of Documents received / verified', docsSummary || '-');

    const drawingApprovals = this.getVal('ikfDrawingApprovalsAndDetails', '-');
    this.drawRow2(
      'Approvals for drawings from Mun. authorities / OC / ULC clearance / F.S.I. / T.D.R. & Details',
      drawingApprovals
    );

    const areaPermitted = f.ikfAreaPermittedByPlanNA
      ? 'NA'
      : formatAreaValue(f.ikfAreaPermittedByPlan, 'Sq.ft.', '-');
    const areaAsPerDeed = formatAreaValue(f.ikfAreaAsPerDeed, 'Sq.ft.', '-');
    this.drawRow4(
      'Area permitted as per approved plan / byelaws',
      areaPermitted,
      'Area as per sale agreement / Deeds',
      areaAsPerDeed,
      { labelWidth: 135 }
    );

    // Locality & Surroundings
    this.drawSectionHeader('LOCALITY & SURROUNDINGS');
    const propDesc = this.getCustomSelect('ikfPropertyDescription', 'ikfPropertyDescriptionCustom', 'Independent House');
    const locClass = this.getCustomSelect('ikfLocalityClassification', 'ikfLocalityClassificationCustom', 'Residential');
    const locNature = this.getCustomSelect('ikfLocalityNature', 'ikfLocalityNatureCustom', 'Developing');
    const marketability = this.getVal('ikfMarketability', 'Good');
    const railwayStation = this.getWithNA('ikfRailwayStation', 'ikfRailwayStationNA', 'NA');
    const busStand = this.getWithNA('ikfBusStand', 'ikfBusStandNA', 'NA');
    const hospital = this.getWithNA('ikfHospital', 'ikfHospitalNA', 'NA');
    const distFromBranch = this.getVal('ikfDistanceFromBranch', 'NA');
    const transportModes = this.getVal('ikfModesOfTransport', 'NA');
    const civicAmenities = this.getVal('ikfCivicAmenitiesProximity', 'NA');

    this.drawRow4('Brief description of the property', propDesc, 'Classification of locality', locClass);
    this.drawRow4('Nature of locality', locNature, 'Marketability of the Property', marketability);
    this.drawRow4('Railway Station', railwayStation, 'Bus Stand', busStand);
    this.drawRow4('Hospital', hospital, 'Property Distance from IKFFL Branch', distFromBranch);
    this.drawRow2('Modes of transport to the property', transportModes);
    this.drawRow2('Proximity to civic amenities', civicAmenities);

    // Land Details
    this.drawSectionHeader('LAND DETAILS');
    this.drawRow2(
      'Land freehold or leasehold, term of lease, period expired, balance and lease rent',
      this.getVal('ikfLandTenureDetails', 'NA')
    );
    this.drawRow4(
      'Falls in Prohibited / unauthorized list',
      this.getVal('ikfPropertyProhibitedOrUnauthorized', 'No'),
      'Property is demarcated',
      this.getVal('ikfPropertyDemarcated', 'YES')
    );
    this.drawRow2('Property is easily identifiable', this.getVal('ikfPropertyIdentifiable', 'YES'));

    // Table 1: Land Measurements
    this.advanceCursor(4);
    this.drawSectionHeader('LAND MEASUREMENTS', false);
    this.drawTable(
      ['Parameter', 'As Per Document', 'Actual at Site', 'Remarks'],
      [
        [
          'Land Measurement / Area',
          formatAreaValue(f.ikfLandMeasurementDoc, 'Sq.ft.', '-'),
          formatAreaValue(f.ikfLandMeasurementActual, 'Sq.ft.', '-'),
          this.getVal('ikfLandMeasurementRemarks', 'NA'),
        ],
      ],
      [CONTENT_W * 0.25, CONTENT_W * 0.23, CONTENT_W * 0.23, CONTENT_W * 0.29],
      [],
      [0],
      [],
      [],
      [],
      ['left', 'left', 'left', 'justify'],
      ['left', 'left', 'left', 'left']
    );

    // Table 2: Boundaries of the Land / Boundaries of the Flat
    this.advanceCursor(4);
    this.drawSectionHeader('BOUNDARIES OF THE LAND / BOUNDARIES OF THE FLAT', false);
    const directions = ['East', 'West', 'North', 'South'] as const;
    const boundaryRows = directions.map((dir) => [
      dir,
      this.getWithNA(`ikfBound${dir}Doc`, `ikfBound${dir}DocNA`, 'NA'),
      this.getWithNA(`ikfBound${dir}Actual`, `ikfBound${dir}ActualNA`, 'NA'),
      this.getWithNA(`ikfBound${dir}Meas`, `ikfBound${dir}MeasNA`, 'NA'),
    ]);
    this.drawTable(
      ['Direction', 'As Per Document', 'Actual at Site', 'Measurement'],
      boundaryRows,
      [CONTENT_W * 0.14, CONTENT_W * 0.31, CONTENT_W * 0.31, CONTENT_W * 0.24],
      [],
      [0]
    );

    // ══════════════════════════════════════════════════════════════
    // SECTION 2: II) DETAILS OF STRUCTURE AND SPECIFICATIONS
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('II) DETAILS OF STRUCTURE AND SPECIFICATIONS');

    const yocStr = this.getWithNA('ikfYearOfConstruction', 'ikfYearOfConstructionNA', 'NA');
    const currentYear = new Date().getFullYear();
    const yocInt = parseInt(String(f.ikfYearOfConstruction || ''), 10);
    const calcAgeStr =
      !f.ikfYearOfConstructionNA && !isNaN(yocInt) && yocInt > 1800 && yocInt <= currentYear
        ? `${currentYear - yocInt} Years (Anticipated Future Life: ${Math.max(0, 60 - (currentYear - yocInt))} Years)`
        : '';

    let ageAndLifeStr: string;
    if (f.ikfAgeAndLifeOfBuildingNA) {
      ageAndLifeStr = 'NA';
    } else if (f.ikfAgeAndLifeOfBuildingEditOn) {
      ageAndLifeStr = formatYearsValue(f.ikfAgeAndLifeOfBuilding, '-');
    } else {
      const rawAge = f.ikfAgeAndLifeOfBuilding || calcAgeStr || 'Age: 0 Years (Future Life: 60 Years)';
      ageAndLifeStr = formatYearsValue(rawAge, '-');
    }

    const presentCondition = this.getCustomSelect('ikfPresentCondition', 'ikfPresentConditionCustom', 'Good');
    const typeOfConstruction = this.getCustomSelect('ikfTypeOfConstruction', 'ikfTypeOfConstructionCustom', 'RCC');
    const permittedUse = (f.ikfPermittedUse ?? (f.propertyType || 'Residential')) || 'NA';
    const actualUse = (f.ikfActualUse ?? (f.propertyType || 'Residential (Self-Occupied)')) || 'NA';

    this.drawRow4('Year of construction of the building', yocStr, 'Age & anticipated future life', ageAndLifeStr);
    this.drawRow4('Present condition of flat / building', presentCondition, 'Type of construction', typeOfConstruction);
    this.drawRow4('Permitted use of the property', String(permittedUse), 'Actual use of the Property', String(actualUse));
    this.drawRow4(
      'No. of floors & additional structures',
      this.getWithNA('ikfNoOfFloors', 'ikfNoOfFloorsNA', 'NA'),
      'No. of lifts with capacity and type',
      this.getWithNA('ikfNoOfLifts', 'ikfNoOfLiftsNA', 'NA')
    );
    this.drawRow4(
      'Underground / overhead tanks & pumps',
      this.getWithNA('ikfTanksAndPumps', 'ikfTanksAndPumpsNA', 'NA'),
      'Flooring in open spaces, stilts & staircase',
      this.getWithNA('ikfFlooringOpenStiltsStairs', 'ikfFlooringOpenStiltsStairsNA', 'NA')
    );
    this.drawRow4(
      'Compound wall and gates & security',
      this.getWithNA('ikfCompoundWallAndGate', 'ikfCompoundWallAndGateNA', 'NA'),
      'Building elevation',
      this.getWithNA('ikfBuildingElevation', 'ikfBuildingElevationNA', 'NA')
    );

    let criticalObsDisplay = 'NA';
    if (!f.ikfCriticalObservationsNA) {
      const obsList = this.parseStringList(f.ikfCriticalObservations);
      const obsOther = this.getVal('ikfCriticalObservationsOther', '');
      const parts: string[] = [];
      if (obsList.length > 0) parts.push(obsList.join(', '));
      if (obsOther && obsOther !== 'NA') parts.push(`Other: ${obsOther}`);
      criticalObsDisplay = parts.length > 0 ? parts.join(' | ') : 'NA';
    }
    this.drawRow2('Critical Observations at the Property / Boundary', criticalObsDisplay);
    this.drawRow2(
      'Other amenities and special amenities and features',
      this.getWithNA('ikfOtherAmenitiesFeatures', 'ikfOtherAmenitiesFeaturesNA', 'NA')
    );
    this.drawRow2(
      'General comments on specifications',
      this.getWithNA('ikfGeneralCommentsSpecifications', 'ikfGeneralCommentsSpecificationsNA', 'NA')
    );

    // ══════════════════════════════════════════════════════════════
    // SECTION 3: III) DETAILS FOR THE PROPERTY UNDER REFERENCE
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('III) DETAILS FOR THE PROPERTY UNDER REFERENCE');

    const defaultAreaDeed = f.ikfAreaAsPerDeed || '';
    const areaConsideredRaw = f.ikfAreaConsideredForValuationEditOn
      ? (f.ikfAreaConsideredForValuation ?? '')
      : (f.ikfAreaConsideredForValuation || defaultAreaDeed);

    this.drawRow4(
      'No. of floors and flats on each floor',
      this.getWithNA('ikfFloorsAndFlatsOnEach', 'ikfFloorsAndFlatsOnEachNA', 'NA'),
      'No. of rooms / portions for the building',
      this.getWithNA('ikfRoomsPortionsBuilding', 'ikfRoomsPortionsBuildingNA', 'NA')
    );
    this.drawRow4(
      'Balconies to rooms separate or merged',
      this.getWithNA('ikfBalconiesSeparateOrMerged', 'ikfBalconiesSeparateOrMergedNA', 'NA'),
      'Walls, plaster and painting',
      this.getWithNA('ikfWallsPlasterPainting', 'ikfWallsPlasterPaintingNA', 'NA')
    );
    this.drawRow4(
      'Doors and windows',
      this.getWithNA('ikfDoorsAndWindows', 'ikfDoorsAndWindowsNA', 'NA'),
      'Flooring in rooms, skirting / cladding',
      this.getWithNA('ikfFlooringRoomsSkirting', 'ikfFlooringRoomsSkirtingNA', 'NA')
    );
    this.drawRow2(
      'Deviation from sanction Plan / building byelaws (if any)',
      this.getWithNA('ikfDeviationSanctionPlan', 'ikfDeviationSanctionPlanNA', 'NA')
    );
    this.drawRow4(
      'Risk of Demolition (valuers views)',
      this.getVal('ikfRiskOfDemolition', 'Low'),
      'Area considered for valuation',
      formatAreaValue(areaConsideredRaw, 'Sq.ft.', '-')
    );
    this.drawRow4(
      'Market rates in vicinity & surrounding area',
      formatRatePerUnitValue(f.ikfMarketRateVicinity, 'Sq.ft.', '-'),
      'Govt. Guideline Value (Land & Building)',
      f.ikfGovtGuidelineValueNA ? 'NA' : formatRupeesValue(f.ikfGovtGuidelineValue, '-')
    );

    // Table 14: Adherence to Sanction Plan / Building Byelaws
    this.advanceCursor(4);
    this.drawSectionHeader('14. ADHERENCE TO SANCTION PLAN / BUILDING BYELAWS', false);
    const adherenceRows: IKFAdherenceRow[] =
      Array.isArray(f.ikfAdherenceFloorRows) && f.ikfAdherenceFloorRows.length > 0
        ? f.ikfAdherenceFloorRows
        : [
            { floor: 'Ground Floor', permissible: '', actual: '', remarks: '' },
            { floor: 'First Floor', permissible: '', actual: '', remarks: '' },
            { floor: 'Second Floor', permissible: '', actual: '', remarks: '' },
          ];
    const adherenceTableRows = adherenceRows.map((row) => [
      row.floor || '-',
      row.permissibleNA ? 'NA' : formatAreaValue(row.permissible, 'Sq.ft.', '-'),
      row.actualNA ? 'NA' : formatAreaValue(row.actual, 'Sq.ft.', '-'),
      row.remarks ? String(row.remarks).trim() : '-',
    ]);
    this.drawTable(
      ['Floor / Level', 'Permissible Area (Sq.ft.)', 'Actual Constructed (Sq.ft.)', 'Deviation / Adherence Remarks'],
      adherenceTableRows,
      [CONTENT_W * 0.22, CONTENT_W * 0.23, CONTENT_W * 0.23, CONTENT_W * 0.32],
      [],
      [0],
      [],
      [],
      [],
      ['left', 'left', 'left', 'justify'],
      ['left', 'left', 'left', 'left']
    );

    // Table 17: Property Currently Occupied by & Future / Present Rental Value
    this.advanceCursor(4);
    this.drawSectionHeader('17. PROPERTY CURRENTLY OCCUPIED BY & FUTURE / PRESENT RENTAL VALUE', false);
    const rentalRows: IKFRentalRow[] =
      Array.isArray(f.ikfRentalValueRows) && f.ikfRentalValueRows.length > 0 ? f.ikfRentalValueRows : [];
    const rentalTableRows =
      rentalRows.length > 0
        ? rentalRows.map((row) => [
            row.byelawsNA ? 'NA' : (row.byelaws ? String(row.byelaws).trim() : '-'),
            row.unitsNA ? 'NA' : (row.units ? String(row.units).trim() : '-'),
            row.typeOfUnitNA ? 'NA' : (row.typeOfUnit ? String(row.typeOfUnit).trim() : '-'),
            row.rentPmNA ? 'NA' : formatRupeesValue(row.rentPm, '-'),
            row.occupiedByNA ? 'NA' : (row.occupiedBy ? String(row.occupiedBy).trim() : '-'),
          ])
        : [['-', '-', '-', '-', '-']];
    this.drawTable(
      ['Byelaws / Floor', 'No. of Units', 'Type of Unit', 'Rent P.M. (Rs.)', 'Occupied by'],
      rentalTableRows,
      [CONTENT_W * 0.24, CONTENT_W * 0.13, CONTENT_W * 0.21, CONTENT_W * 0.20, CONTENT_W * 0.22],
      [],
      [0],
      [],
      [],
      [],
      ['left', 'center', 'left', 'right', 'left']
    );

    // ══════════════════════════════════════════════════════════════
    // SECTION 4: NATIONAL DISASTER MANAGEMENT AUTHORITY (NDMA) PARAMETERS
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('NATIONAL DISASTER MANAGEMENT AUTHORITY (NDMA) PARAMETERS');

    const structureTypeNdma = f.ikfStructureTypeNA
      ? 'NA'
      : f.ikfStructureTypeEditOn
      ? this.getVal('ikfStructureType', 'NA')
      : this.getVal('ikfStructureType', typeOfConstruction !== 'NA' ? typeOfConstruction : 'RCC Framed Structure');

    this.drawRow4(
      'Seismic Zone Details',
      this.getWithNA('ikfSeismicZoneDetails', 'ikfSeismicZoneDetailsNA', 'Zone III'),
      'Structure Type',
      structureTypeNdma
    );
    this.drawRow4(
      'Footing Type',
      this.getWithNA('ikfFootingType', 'ikfFootingTypeNA', 'NA'),
      'Roof Type',
      this.getWithNA('ikfRoofType', 'ikfRoofTypeNA', 'NA')
    );
    this.drawRow4(
      'Type of Masonry',
      this.getWithNA('ikfTypeOfMasonry', 'ikfTypeOfMasonryNA', 'NA'),
      'Soil Type',
      this.getWithNA('ikfSoilType', 'ikfSoilTypeNA', 'NA')
    );

    // ══════════════════════════════════════════════════════════════
    // SECTION 5: ESG MONITORING PARAMETERS
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('ESG MONITORING PARAMETERS');

    const disasterSelect = f.ikfVulnerableNaturalDisastersSelect;
    const disasterList = this.parseStringList(f.ikfVulnerableNaturalDisastersList);
    let disasterDisplay: string;
    if (
      disasterSelect === 'Custom' ||
      f.ikfVulnerableNaturalDisasters === 'Custom' ||
      disasterList.includes('Custom')
    ) {
      disasterDisplay =
        this.getVal('ikfVulnerableNaturalDisastersCustom', '') ||
        this.getVal('ikfVulnerableNaturalDisasters', 'Custom');
    } else if (disasterList.length > 0) {
      disasterDisplay = disasterList.join(', ');
    } else {
      disasterDisplay = this.getVal('ikfVulnerableNaturalDisasters', disasterSelect || '-');
    }

    const physicalCondition = this.getCustomSelect('ikfPhysicalCondition', 'ikfPhysicalConditionCustom', 'No visual cracks');
    const easementRights = this.getCustomSelect('ikfEasementRights', 'ikfEasementRightsCustom', 'NA');

    this.drawRow2('Property location in areas vulnerable to natural disasters', disasterDisplay);
    this.drawRow4('Physical condition of property', physicalCondition, 'Easement rights (access / water etc.)', easementRights);

    // ══════════════════════════════════════════════════════════════
    // SECTION 6: CONCLUSION AND VALUATION OF THE PROPERTY
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('CONCLUSION AND VALUATION OF THE PROPERTY');

    // Table: Built Up Areas
    const buaTableRows = [
      ['Super Built up Area', f.ikfSuperBuiltUpAreaNA ? 'NA' : formatAreaValue(f.ikfSuperBuiltUpArea, 'Sq.ft.', '-')],
      ['Built up Area', f.ikfBuiltUpAreaNA ? 'NA' : formatAreaValue(f.ikfBuiltUpArea, 'Sq.ft.', '-')],
      ['Carpet Area', f.ikfCarpetAreaNA ? 'NA' : formatAreaValue(f.ikfCarpetArea, 'Sq.ft.', '-')],
    ];
    this.drawTable(
      ['Area Parameter', 'Area (in Sq.ft.)'],
      buaTableRows,
      [CONTENT_W * 0.45, CONTENT_W * 0.55],
      [],
      [0]
    );

    // Table: Valuation Details Calculation
    this.advanceCursor(4);
    this.drawSectionHeader('VALUATION DETAILS CALCULATION', false);
    const valRows: IKFValuationDetailRow[] =
      Array.isArray(f.ikfValuationDetailRows) && f.ikfValuationDetailRows.length > 0 ? f.ikfValuationDetailRows : [];

    let sumValuationAmount = 0;
    const valTableRows: string[][] = valRows.map((r) => {
      const effAmt = this.computeRowEffectiveAmount(r);
      sumValuationAmount += effAmt;
      const compStr =
        r.completion !== undefined && r.completion !== null && String(r.completion).trim() !== ''
          ? `${String(r.completion).replace(/%/g, '').trim()}%`
          : '100%';
      return [
        r.item ? String(r.item).trim() : '-',
        formatAreaValue(r.area, 'Sq.ft.', '-'),
        formatRatePerUnitValue(r.rate, 'Sq.ft.', '-'),
        compStr,
        formatRupeesValue(effAmt, '-'),
      ];
    });

    if (valTableRows.length === 0) {
      valTableRows.push(['-', '-', '-', '-', '-']);
    } else {
      valTableRows.push([
        'Total Valuation Details Amount',
        '',
        '',
        '',
        formatRupeesValue(sumValuationAmount, 'Rs. 0/-'),
      ]);
    }

    const totalRowIdx = valRows.length > 0 ? valTableRows.length - 1 : -1;
    this.drawTable(
      ['Item / Description', 'Area (Sq.ft.)', 'Rate (Rs./Sq.ft.)', 'Completion %', 'Amount (Rs.)'],
      valTableRows,
      [CONTENT_W * 0.31, CONTENT_W * 0.16, CONTENT_W * 0.19, CONTENT_W * 0.13, CONTENT_W * 0.21],
      [],
      [0],
      totalRowIdx >= 0 ? [] : [],
      totalRowIdx >= 0 ? [{ r: totalRowIdx, c: 4 }] : [],
      totalRowIdx >= 0 ? [{ r: totalRowIdx, c: 0 }, { r: totalRowIdx, c: 4 }] : [],
      ['left', 'right', 'right', 'center', 'right']
    );

    // Derived Fair Market Value, Depreciation, Total Market Value, Value as on Date
    const effectiveFairMarketRaw = f.ikfFairMarketValueEditOn
      ? (f.ikfFairMarketValue ?? '')
      : sumValuationAmount > 0
      ? String(sumValuationAmount)
      : (f.ikfFairMarketValue ?? '');
    const fmvNum = parseSafeFloat(effectiveFairMarketRaw, 0);
    const depNum = f.ikfDepreciationOfBuildingNA ? 0 : parseSafeFloat(f.ikfDepreciationOfBuilding, 0);
    const autoTotalMarketVal = fmvNum > 0 ? Math.max(0, fmvNum - depNum) : 0;
    const effectiveTotalMarketRaw = f.ikfTotalMarketValueAfterDepreciationEditOn
      ? (f.ikfTotalMarketValueAfterDepreciation ?? '')
      : autoTotalMarketVal > 0
      ? String(autoTotalMarketVal)
      : (f.ikfTotalMarketValueAfterDepreciation || (fmvNum > 0 ? String(fmvNum) : ''));

    const effectiveValueAsOnDateRaw = f.ikfValueOfPropertyAsOnDateEditOn
      ? (f.ikfValueOfPropertyAsOnDate ?? '')
      : (f.ikfValueOfPropertyAsOnDate || effectiveTotalMarketRaw);

    const stageStr = f.ikfOverallStageOfConstructionNA
      ? 'NA'
      : f.ikfOverallStageOfConstruction !== undefined &&
        f.ikfOverallStageOfConstruction !== null &&
        String(f.ikfOverallStageOfConstruction).trim() !== ''
      ? `${String(f.ikfOverallStageOfConstruction).replace(/%/g, '').trim()}%`
      : 'NA';

    const estCompletionDate = f.ikfEstimatedDateOfCompletionNA
      ? 'NA'
      : formatReportDate(f.ikfEstimatedDateOfCompletion, '-');

    const customerEstimate = f.ikfCustomerConstructionEstimateNA
      ? 'NA'
      : formatRupeesValue(f.ikfCustomerConstructionEstimate, '-');

    const depDisplay = f.ikfDepreciationOfBuildingNA
      ? 'NA'
      : formatRupeesValue(f.ikfDepreciationOfBuilding, '-');

    const insuranceDisplay = f.ikfInsuranceValuesNA
      ? 'NA'
      : formatRupeesValue(f.ikfInsuranceValues, '-');

    const reconstructionDisplay = f.ikfReconstructionValueNA
      ? 'NA'
      : formatRupeesValue(f.ikfReconstructionValue, '-');

    const realizableDisplay = f.ikfRealizableValueOfPropertyNA
      ? 'NA'
      : this.formatRupeesWithWords(f.ikfRealizableValueOfProperty, 'NA');

    const distressDisplay = f.ikfDistressForcedSaleValueNA
      ? 'NA'
      : this.formatRupeesWithWords(f.ikfDistressForcedSaleValue, 'NA');

    const geoTagDisplay = f.ikfGeoTagDetailsEditOn
      ? this.getVal('ikfGeoTagDetails', 'NA')
      : this.getVal(
          'ikfGeoTagDetails',
          f.latitude && f.longitude ? `${f.latitude}, ${f.longitude}` : 'NA'
        );

    this.advanceCursor(4);
    this.drawSectionHeader('FINAL VALUATION OUTCOMES', false);
    this.drawRow2(
      'Fair Market Value of property',
      this.formatRupeesWithWords(effectiveFairMarketRaw, 'NA'),
      { bold: true, highlight: true }
    );
    this.drawRow4('Depreciation of the Building', depDisplay, 'Overall Stage of Construction', stageStr);
    this.drawRow2(
      'Total Market Value of the Property (After Depreciation)',
      this.formatRupeesWithWords(effectiveTotalMarketRaw, 'NA'),
      { bold: true, highlight: true }
    );
    this.drawRow4('Estimated Date of Completion', estCompletionDate, 'Customer Construction Estimate', customerEstimate);
    this.drawRow2(
      'Value of the property as on date',
      this.formatRupeesWithWords(effectiveValueAsOnDateRaw, 'NA'),
      { bold: true, highlight: true }
    );
    this.drawRow4('Insurance Values', insuranceDisplay, 'Re construction value', reconstructionDisplay);
    this.drawRow2('Realizable Value of the Property', realizableDisplay, { bold: true });
    this.drawRow2('Distress / Forced Sale Value', distressDisplay, { bold: true });
    this.drawRow2('Geo tag details (Longitude & Latitude)', geoTagDisplay);

    if (f.valuationResult && String(f.valuationResult).trim() !== '') {
      this.drawRow2('Valuation Result', String(f.valuationResult).trim(), { bold: true });
    }

    // ══════════════════════════════════════════════════════════════
    // SECTION 7: OTHER CRITICAL CHECK - POINTS
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('OTHER CRITICAL CHECK - POINTS');

    this.drawRow2('How the property was identified', this.getVal('ikfHowPropertyIdentified', 'NA'));
    this.drawRow4(
      'Water Connection Status',
      this.getCustomSelect('ikfWaterConnectionStatus', 'ikfWaterConnectionStatusCustom', 'Active'),
      'Electricity Connection Status',
      this.getCustomSelect('ikfElectricityConnectionStatus', 'ikfElectricityConnectionStatusCustom', 'Active')
    );
    this.drawRow2(
      'Electricity Connection No & Owner Name',
      this.getWithNA('ikfElectricityConnectionNoAndOwner', 'ikfElectricityConnectionNoAndOwnerNA', 'NA')
    );
    this.drawRow4(
      'Latest Electricity Bill collected & enclosed',
      this.getVal('ikfLatestElectricityBillCollected', 'Yes'),
      'Electricity Bill Online verification & screenshot',
      this.getVal('ikfElectricityBillOnlineVerified', 'Yes')
    );
    this.drawRow4(
      'Name of the Apartment / Building',
      this.getWithNA('ikfNameOfApartmentOrBuilding', 'ikfNameOfApartmentOrBuildingNA', 'NA'),
      'Occupancy status of Entire Building / Flat',
      this.getCustomSelect('ikfOccupancyStatus', 'ikfOccupancyStatusCustom', 'Self')
    );
    const periodUnoccNA = f.ikfPeriodOfUnoccupancyNA ?? true;
    this.drawRow2(
      'Period of Un-occupancy Entire Building / Flat',
      periodUnoccNA ? 'NA' : this.getVal('ikfPeriodOfUnoccupancy', 'NA')
    );

    // ══════════════════════════════════════════════════════════════
    // SECTION 8: NOTE & DECLARATION, CERTIFICATE & SIGNATORY
    // ══════════════════════════════════════════════════════════════
    this.drawSectionHeader('NOTE & DECLARATION');

    const finalRemarks = this.getVal('ikfFinalRemarks', '') !== ''
      ? String(f.ikfFinalRemarks).trim()
      : this.getVal('remarks', 'NA');
    this.drawRemarksBox('Final Remarks', finalRemarks, false);

    // Declarations Checklist
    this.advanceCursor(6);
    this.drawSectionHeader('DECLARATIONS CHECKLIST', false);
    const declRows = IKF_DECLARATIONS.map((decl) => {
      const checked = f[decl.key] === undefined ? true : Boolean(f[decl.key]);
      return [
        checked ? '[X]' : '[ ]',
        `${decl.label}: ${decl.description}`,
      ];
    });
    this.drawTable(
      ['Status', 'Mandatory Appraiser Undertaking'],
      declRows,
      [CONTENT_W * 0.12, CONTENT_W * 0.88],
      [],
      [],
      [],
      [],
      [],
      ['center', 'justify'],
      ['center', 'left']
    );

    // Valuation Certificate Box
    this.advanceCursor(8);
    this.checkPageBreak(150);
    this.drawCenteredTitle('VALUATION CERTIFICATE', 12, true);
    this.advanceCursor(4);

    const certAddr = addrSiteVisit !== 'NA' ? addrSiteVisit : addrDocs;
    const certFmvText = this.formatRupeesWithWords(effectiveFairMarketRaw, 'NA');
    const certTmvText = this.formatRupeesWithWords(effectiveTotalMarketRaw, 'NA');
    const certRealizableText = realizableDisplay;
    const certDistressText = distressDisplay;

    this.drawCertificateBox([
      {
        segments: [
          { text: 'This is to certify that the undersigned has inspected the property belonging to ' },
          { text: String(ownerName || '-'), bold: true },
          { text: ' situated at ' },
          { text: certAddr, bold: true },
          { text: ' on ' },
          { text: inspectionDate, bold: true },
          { text: ' and after careful examination of the available documents and market parameters, the property value is assessed as under:' },
        ],
      },
      { segments: [{ text: `Fair Market Value: ${certFmvText}`, bold: true }] },
      { segments: [{ text: `Total Market Value (After Depreciation): ${certTmvText}`, bold: true }] },
      { segments: [{ text: `Realizable Value: ${certRealizableText}`, bold: true }] },
      { segments: [{ text: `Distress / Forced Sale Value: ${certDistressText}`, bold: true }] },
    ]);

    // Footer Date & Valuer Signature & Stamp
    this.advanceCursor(12);
    const valuationDateStr = formatReportDate(f.ikfValuationDate, reportDate);
    this.drawSignatureAndFooter(valuationDateStr);
  }

  private drawSignatureAndFooter(valuationDateStr: string): void {
    const f = this.fields || {};
    const includeSig = f.includeSignatureStamp !== false;
    const blockH = 145;
    this.checkPageBreak(blockH);

    const startTopY = this.cursorY;
    const dateLine = `Date: ${valuationDateStr}`;
    const placeLine = `Place: ${this.getCustomSelect('ikfBranch', 'ikfBranchCustom', 'Bhubaneswar')}`;

    this.drawTextAt(dateLine, MARGIN_L, startTopY + 8, { bold: true, fontSize: FONT_SIZE });
    this.drawTextAt(placeLine, MARGIN_L, startTopY + 8 + FONT_SIZE * LINE_HEIGHT, {
      bold: true,
      fontSize: FONT_SIZE,
    });

    const sigBlockW = 190;
    const sigBlockX = MARGIN_L + CONTENT_W - sigBlockW;

    if (includeSig && this.ikfCustomSigStampImg) {
      const img = this.ikfCustomSigStampImg;
      const maxW = 140;
      const maxH = 54;
      const scale = Math.min(maxW / img.width, maxH / img.height, 1);
      const w = img.width * scale;
      const h = img.height * scale;
      const imgX = sigBlockX + (sigBlockW - w) / 2;
      const pY = this.pdfY(startTopY + h);
      this.page.drawImage(img, { x: imgX, y: pY, width: w, height: h });

      const textStartY = startTopY + h + 6;
      const lines = [
        { text: 'Er. Satyajit Mohanty', bold: true },
        { text: 'For S MOHANTY ASSOCIATES', bold: true },
        { text: 'Authorized Signatory / Empanelled Valuer', fontSize: FONT_SIZE_CAPTION },
      ];
      let y = textStartY;
      for (const line of lines) {
        const fs = line.fontSize || FONT_SIZE;
        this.drawTextAt(line.text, sigBlockX, y, {
          bold: line.bold,
          fontSize: fs,
          align: 'center',
          maxWidth: sigBlockW,
        });
        y += fs * LINE_HEIGHT;
      }
      this.cursorY = y + 8;
      return;
    }

    // Use standard signature & stamp positioning
    const sigTextTopY = startTopY + 34;
    if (includeSig && (this.valuerSigImg || this.valuerStampImg)) {
      this.drawSignatureAndStamp(sigBlockX, sigBlockW, sigTextTopY, sigTextTopY + 26, 100, 29, 58, 58, false);
    }

    const lines = [
      { text: '_______________________________', bold: false },
      { text: 'Er. Satyajit Mohanty', bold: true },
      { text: 'For S MOHANTY ASSOCIATES', bold: true },
      { text: 'Authorized Signatory / Empanelled Valuer', italic: true, fontSize: FONT_SIZE_CAPTION },
    ];
    let y = sigTextTopY;
    for (const line of lines) {
      const fs = line.fontSize || FONT_SIZE;
      this.drawTextAt(line.text, sigBlockX, y, {
        bold: line.bold,
        italic: line.italic,
        fontSize: fs,
        align: 'center',
        maxWidth: sigBlockW,
      });
      y += fs * LINE_HEIGHT;
    }
    this.cursorY = Math.max(y + 12, startTopY + 142);
  }
}

export default PDFIKFFinanceRenderer;
