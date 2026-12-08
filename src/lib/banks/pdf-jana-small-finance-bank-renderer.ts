import { rgb } from 'pdf-lib';
import {
  PDFBankRenderer,
  CONTENT_W,
  MARGIN_L,
  FONT_SIZE,
  BORDER_W,
  LBL_BG,
  BG_OPACITY,
  hexToRgb,
  formatReportDate,
  fetchBytes,
  formatEmptyAsDash,
} from '../pdf-bank-renderer';
import { rupeesInWords } from '../numberToWords';
import {
  parseSafeFloat,
  parseSafeInt,
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
} from '../bank-input-constraints';

export class PDFJanaSmallFinanceBankRenderer extends PDFBankRenderer {
  private fields: any;
  private projectCode?: string;
  private janaCustomSigSealImg: any = null;

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
    this.projectCode = opts.projectCode;
  }

  override async embedSignatureStampImages(fields: any, opts?: any): Promise<void> {
    await super.embedSignatureStampImages(fields, opts);
    const f = fields || this.fields || {};
    if (
      f.janaSignatureWithSeal &&
      typeof f.janaSignatureWithSeal === 'string' &&
      f.janaSignatureWithSeal.trim()
    ) {
      try {
        const bytes = await fetchBytes(f.janaSignatureWithSeal);
        if (bytes) {
          this.janaCustomSigSealImg = await this.embedImgSafe(bytes);
        }
      } catch (e) {
        console.warn('Failed to embed Jana signature with seal:', e);
      }
    }
  }

  async render(): Promise<Uint8Array> {
    await this.init();
    await this.drawContent();
    await this.drawStandardAttachments(this.fields);
    return await this.save();
  }

  // ─── Field Resolution Helpers ──────────────────────────────────────────────

  private firstVal(keys: string[], defaultVal: string = ''): string {
    for (const k of keys) {
      const v = this.fields?.[k];
      if (v !== undefined && v !== null && String(v).trim() !== '') {
        const cleaned = formatEmptyAsDash(v, true);
        if (cleaned !== '-') return cleaned;
      }
    }
    return defaultVal;
  }

  private getNaText(
    key: string,
    naKey: string,
    fallbackKeys: string[] = [],
    defaultVal: string = ''
  ): string {
    if (this.fields?.[naKey]) return 'NA';
    return this.firstVal([key, ...fallbackKeys], defaultVal);
  }

  private getCustomSelectVal(
    key: string,
    customKey: string,
    defaultVal: string = ''
  ): string {
    const val = this.firstVal([key], defaultVal);
    if (!val) return '-';
    if (val.toLowerCase() === 'custom') {
      return this.firstVal([customKey], 'Custom');
    }
    return val;
  }

  private drawNumRow(
    num: string,
    label: string,
    value: string,
    opts?: { boldVal?: boolean; highlight?: boolean; labelWidth?: number }
  ): void {
    const numW = 34;
    const labelW = opts?.labelWidth ?? 210;
    const valW = CONTENT_W - numW - labelW;
    this.drawKeyValueRow([
      { label: num, value: '', labelWidth: numW, valueWidth: 0, labelBold: true },
      {
        label,
        value: formatEmptyAsDash(value, true),
        labelWidth: labelW,
        valueWidth: valW,
        labelBold: false,
        bold: opts?.boldVal,
        highlight: opts?.highlight,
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

  // ─── Main Content ──────────────────────────────────────────────────────────

  async drawContent(): Promise<void> {
    // Do NOT call this.addPage() at the start of drawContent() — init() creates page 1.
    const f = this.fields || {};

    this.drawMainHeader('JANA SMALL FINANCE BANK — VALUATION REPORT');
    this.advanceCursor(6);

    // =========================================================================
    // SECTION 1: CUSTOMER DETAILS
    // =========================================================================
    this.drawSectionHeader('1. CUSTOMER DETAILS', false);

    const appNo = this.firstVal(['janaApplicationNumber', 'applicationNo'], '-');
    const custName = this.firstVal(['janaCustomerName', 'applicantName'], '-');
    const rawInspDate = this.firstVal(['janaDateOfInspection', 'dateOfInspection'], '');
    const inspDate = rawInspDate ? formatReportDate(rawInspDate, '-') : '-';
    const caseType = this.getCustomSelectVal('janaCaseType', 'janaCaseTypeCustom', 'Home Loan');
    const contactMet = this.getNaText('janaContactNumberMetAtSite', 'janaContactNumberMetAtSiteNA', [], '-');
    const refNumber = this.getNaText(
      'janaReferenceNumber',
      'janaReferenceNumberNA',
      ['refNo'],
      this.projectCode || '-'
    );
    const ownerName = this.firstVal(
      ['janaPropertyOwnerName', 'propertyOwner', 'ownerName'],
      '-'
    );
    const visitDoneBy = this.firstVal(
      ['janaVisitDoneBy', 'engineerName', 'valuerName'],
      'Er. Satyajit Mohanty'
    );
    const personMet = this.getNaText('janaPersonMetAtSite', 'janaPersonMetAtSiteNA', [], '-');
    const relWithCustomer = this.getCustomSelectVal(
      'janaRelationWithCustomer',
      'janaRelationWithCustomerCustom',
      'Self'
    );

    this.drawNumRow('1.1', 'Application Number', appNo, { boldVal: true });
    this.drawNumRow('1.2', 'Customer Name', custName, { boldVal: true });
    this.drawNumRow('1.3', 'Date of Inspection', inspDate);
    this.drawNumRow('1.4', 'Case Type', caseType);
    this.drawNumRow('1.5', 'Contact Number of person met at site', contactMet);
    this.drawNumRow('1.6', 'Reference Number', refNumber);
    this.drawNumRow('1.7', 'Property owner name as per Ownership document', ownerName, {
      boldVal: true,
    });
    this.drawNumRow('1.8', 'Visit Done By', visitDoneBy);
    this.drawNumRow('1.9', 'Person met at site', personMet);
    this.drawNumRow('1.10', 'Relation with Customer', relWithCustomer);

    // =========================================================================
    // SECTION 2: PROPERTY DETAILS
    // =========================================================================
    this.drawSectionHeader('2. PROPERTY DETAILS');

    const siteAddress = this.firstVal(
      ['janaAddressOfProperty', 'propertyAddress', 'address'],
      '-'
    );
    const pinCode = this.firstVal(['janaPinCode', 'pincode', 'pinCode'], '-');
    const latLongFallback =
      f.latitude && f.longitude ? `${f.latitude}, ${f.longitude}` : '';
    const latLong = this.getNaText(
      'janaLatitudeLongitude',
      'janaLatitudeLongitudeNA',
      ['coordinates'],
      latLongFallback || '-'
    );
    const legalAddress = this.firstVal(
      ['janaLegalAddressOfProperty', 'legalAddress', 'propertyAddress'],
      '-'
    );
    const nearbyLandmark = this.getNaText(
      'janaNearbyLandmark',
      'janaNearbyLandmarkNA',
      ['nearestLandmark', 'landmark'],
      '-'
    );
    const seismicZone = this.firstVal(['janaSeismicZone'], 'Zone III');

    this.drawNumRow('2.1', 'Address of Property (as per site visit)', siteAddress);
    this.drawNumRow('2.2', 'Pin Code', pinCode);
    this.drawNumRow('2.3', 'Latitude & Longitude', latLong);
    this.drawNumRow('2.4', 'Legal Address of the Property (as per site visit)', legalAddress);
    this.drawNumRow('2.5', 'Nearby Landmark', nearbyLandmark);
    this.drawNumRow('2.6', 'Seismic Zone', seismicZone);

    // =========================================================================
    // SECTION 3: DOCUMENT DETAILS
    // =========================================================================
    this.drawSectionHeader('3. DOCUMENT DETAILS');

    const layoutProvided = this.firstVal(['janaLayoutPlanProvided'], 'No');
    const layoutAuth = this.getNaText('janaLayoutPlanApprovingAuth', 'janaLayoutPlanApprovingAuthNA', [], '-');
    const layoutNoDate = this.getNaText('janaLayoutPlanApprovalNoDate', 'janaLayoutPlanApprovalNoDateNA', [], '-');

    const bldgProvided = this.firstVal(['janaBuildingPlanProvided'], 'Yes');
    const bldgAuth = this.getNaText(
      'janaBuildingPlanApprovingAuth',
      'janaBuildingPlanApprovingAuthNA',
      ['approvingAuthority'],
      '-'
    );
    const bldgNoDate = this.getNaText(
      'janaBuildingPlanApprovalNoDate',
      'janaBuildingPlanApprovalNoDateNA',
      ['sanctionPlanNo'],
      '-'
    );

    const constPermProvided = this.firstVal(['janaConstructionPermissionProvided'], 'Yes');
    const constPermAuth = this.getNaText('janaConstPermApprovingAuth', 'janaConstPermApprovingAuthNA', [], '-');
    const constPermNoDate = this.getNaText('janaConstPermApprovalNoDate', 'janaConstPermApprovalNoDateNA', [], '-');

    let otherDocsDisplay = 'NA';
    if (!f.janaOtherLegalDocNA) {
      const selectedOtherDocs: string[] = Array.isArray(f.janaOtherLegalDocsSelected)
        ? f.janaOtherLegalDocsSelected
        : typeof f.janaOtherLegalDocsSelected === 'string' && f.janaOtherLegalDocsSelected.trim()
        ? f.janaOtherLegalDocsSelected.split(',').map((s: string) => s.trim()).filter(Boolean)
        : ['Sale Deed'];
      const customOtherDoc =
        f.janaOtherLegalDocsCustom && String(f.janaOtherLegalDocsCustom).trim() !== 'NA'
          ? String(f.janaOtherLegalDocsCustom).trim()
          : '';
      const combined = [...selectedOtherDocs];
      if (customOtherDoc) combined.push(customOtherDoc);
      otherDocsDisplay = combined.length > 0 ? combined.join(', ') : '-';
    }
    const otherDocAuth = this.getNaText('janaOtherDocApprovingAuth', 'janaOtherDocApprovingAuthNA', [], '-');
    const otherDocNoDate = this.getNaText('janaOtherDocApprovalNoDate', 'janaOtherDocApprovalNoDateNA', [], '-');

    const docColW = [190, 145, CONTENT_W - 335];
    this.drawTable(
      ['Document Name & Status', 'Approving Authority', 'Approval No. & Date'],
      [
        [`3.1 Layout Plan Provided (Y/N): ${layoutProvided}`, layoutAuth, layoutNoDate],
        [`3.2 Building Plan Provided (Y/N): ${bldgProvided}`, bldgAuth, bldgNoDate],
        [`3.3 Construction Permission (Y/N): ${constPermProvided}`, constPermAuth, constPermNoDate],
        [`3.4 Other Legal Document Provided:\n${otherDocsDisplay}`, otherDocAuth, otherDocNoDate],
      ],
      docColW,
      [],
      [0]
    );

    // =========================================================================
    // SECTION 4: PHYSICAL DETAILS
    // =========================================================================
    this.drawSectionHeader('4. PHYSICAL DETAILS');

    // 4.1 - 4.4 Four Boundaries of Property
    this.drawSubBanner('Four Boundaries of Property');
    const bDirW = 115;
    const bSideW = (CONTENT_W - bDirW) / 4;
    this.drawTable(
      ['Directions', 'East', 'West', 'North', 'South'],
      [
        [
          '4.1 As per Sale Deed',
          this.getNaText('janaBoundariesDeedEast', 'janaBoundariesDeedEastNA', [], '-'),
          this.getNaText('janaBoundariesDeedWest', 'janaBoundariesDeedWestNA', [], '-'),
          this.getNaText('janaBoundariesDeedNorth', 'janaBoundariesDeedNorthNA', [], '-'),
          this.getNaText('janaBoundariesDeedSouth', 'janaBoundariesDeedSouthNA', [], '-'),
        ],
        [
          '4.2 As per Sketch Map',
          this.getNaText('janaBoundariesMapEast', 'janaBoundariesMapEastNA', [], '-'),
          this.getNaText('janaBoundariesMapWest', 'janaBoundariesMapWestNA', [], '-'),
          this.getNaText('janaBoundariesMapNorth', 'janaBoundariesMapNorthNA', [], '-'),
          this.getNaText('janaBoundariesMapSouth', 'janaBoundariesMapSouthNA', [], '-'),
        ],
        [
          '4.3 Actual at Site',
          this.getNaText('janaBoundariesSiteEast', 'janaBoundariesSiteEastNA', ['boundaryEast'], '-'),
          this.getNaText('janaBoundariesSiteWest', 'janaBoundariesSiteWestNA', ['boundaryWest'], '-'),
          this.getNaText('janaBoundariesSiteNorth', 'janaBoundariesSiteNorthNA', ['boundaryNorth'], '-'),
          this.getNaText('janaBoundariesSiteSouth', 'janaBoundariesSiteSouthNA', ['boundarySouth'], '-'),
        ],
      ],
      [bDirW, bSideW, bSideW, bSideW, bSideW],
      [],
      [0]
    );

    const boundariesMatching = this.firstVal(['janaBoundariesMatching'], 'Yes');
    const boundariesRemarks = this.getNaText('janaBoundariesRemarks', 'janaBoundariesRemarksNA', [], '-');
    this.drawNumRow('4.4', 'Boundaries Matching (Y/N)', boundariesMatching);
    this.drawNumRow('', 'If Not, Remarks', boundariesRemarks);

    // 4.5 - 4.16 Plot & Locality Attributes
    this.advanceCursor(4);
    this.drawSubBanner('Plot & Locality Attributes');

    const plotAreaRaw = this.firstVal(['janaPlotArea', 'plotArea', 'landArea'], '');
    const rawPlotUnit = this.firstVal(['janaPlotAreaUnit'], 'Sq.ft.');
    const plotAreaUnit = rawPlotUnit === 'Sq. Ft.' ? 'Sq.ft.' : rawPlotUnit;
    const plotAreaDisplay = plotAreaRaw ? formatAreaValue(plotAreaRaw, plotAreaUnit, '-') : '-';

    const plotDemarcated = this.getCustomSelectVal('janaPlotDemarcated', 'janaPlotDemarcatedCustom', 'Permanent');
    const landUse = this.getNaText('janaLandUse', 'janaLandUseNA', [], '-');

    const selectedVicinity: string[] = Array.isArray(f.janaVicinityAmenities)
      ? f.janaVicinityAmenities
      : typeof f.janaVicinityAmenities === 'string' && f.janaVicinityAmenities.trim()
      ? f.janaVicinityAmenities.split(',').map((s: string) => s.trim()).filter(Boolean)
      : ['Electricity', 'Water', 'Drainage'];
    const vicinityDisplay =
      selectedVicinity.length === 3
        ? 'All Present (Electricity, Water, Drainage)'
        : selectedVicinity.length > 0
        ? selectedVicinity.join(', ')
        : 'None Present (No)';

    const localityType = this.getCustomSelectVal('janaTypeOfLocality', 'janaTypeOfLocalityCustom', 'Residential');
    const localityClass = this.getCustomSelectVal('janaClassOfLocality', 'janaClassOfLocalityCustom', 'Middle');
    const commDominated = this.firstVal(['janaCommunityDominated'], 'No');
    const commPercent = this.getNaText('janaCommunityDominatedPercent', 'janaCommunityDominatedPercentNA', [], '');
    const commDisplay = commPercent ? `${commDominated} (${commPercent})` : commDominated;

    const roadWidth = this.getNaText('janaRoadWidth', 'janaRoadWidthNA', [], '-');
    const easilyLocated = this.firstVal(['janaEasilyLocated'], 'Yes');
    const notLocatedReasons = this.getNaText('janaNotLocatedReasons', 'janaNotLocatedReasonsNA', [], '-');
    const propLocation = this.getCustomSelectVal(
      'janaPropertyLocation',
      'janaPropertyLocationCustom',
      'Municipal Corporation (MC)'
    );
    const distCityCenter = this.getNaText(
      'janaDistanceFromCityCenter',
      'janaDistanceFromCityCenterNA',
      [],
      '-'
    );
    const propType = this.getCustomSelectVal(
      'janaTypeOfProperty',
      'janaTypeOfPropertyCustom',
      'Residential Building'
    );

    this.drawNumRow('4.5', 'Plot Details (Plot Area)', plotAreaDisplay, { boldVal: true });
    this.drawNumRow('4.6', 'Plot demarcated at site', plotDemarcated);
    this.drawNumRow('4.7', 'Land Use (As per master plan)', landUse);
    this.drawNumRow('4.8', 'Electricity, Water, Drainage in Vicinity', vicinityDisplay);
    this.drawNumRow('4.9', 'Type of Locality', localityType);
    this.drawNumRow('4.10', 'Class of Locality', localityClass);
    this.drawNumRow('4.11', 'Community Dominated Area (Y/N & %)', commDisplay);
    this.drawNumRow('4.12', 'Width of Public Road (ft)', roadWidth);
    this.drawNumRow('4.13', 'Easily Located & Identified (Y/N)', easilyLocated);
    this.drawNumRow('', 'If No, mention reasons', notLocatedReasons);
    this.drawNumRow('4.14', 'Property Location', propLocation);
    this.drawNumRow('4.15', 'Distance from City Center (Km)', distCityCenter);
    this.drawNumRow('4.16', 'Type of Property', propType);

    // 4.17 Unit Details Table
    this.advanceCursor(4);
    this.drawSubBanner('4.17 Unit Details');

    const gfRooms = parseSafeInt(f.janaUnitDetails_GF_rooms);
    const ffRooms = parseSafeInt(f.janaUnitDetails_FF_rooms);
    const sfRooms = parseSafeInt(f.janaUnitDetails_SF_rooms);
    const tfRooms = parseSafeInt(f.janaUnitDetails_TF_rooms);
    const autoTotalRooms = gfRooms + ffRooms + sfRooms + tfRooms;

    const gfKitchen = parseSafeInt(f.janaUnitDetails_GF_kitchen);
    const ffKitchen = parseSafeInt(f.janaUnitDetails_FF_kitchen);
    const sfKitchen = parseSafeInt(f.janaUnitDetails_SF_kitchen);
    const tfKitchen = parseSafeInt(f.janaUnitDetails_TF_kitchen);
    const autoTotalKitchen = gfKitchen + ffKitchen + sfKitchen + tfKitchen;

    const gfBath = parseSafeInt(f.janaUnitDetails_GF_bath);
    const ffBath = parseSafeInt(f.janaUnitDetails_FF_bath);
    const sfBath = parseSafeInt(f.janaUnitDetails_SF_bath);
    const tfBath = parseSafeInt(f.janaUnitDetails_TF_bath);
    const autoTotalBath = gfBath + ffBath + sfBath + tfBath;

    const gfOthers = parseSafeInt(f.janaUnitDetails_GF_others);
    const ffOthers = parseSafeInt(f.janaUnitDetails_FF_others);
    const sfOthers = parseSafeInt(f.janaUnitDetails_SF_others);
    const tfOthers = parseSafeInt(f.janaUnitDetails_TF_others);
    const autoTotalOthers = gfOthers + ffOthers + sfOthers + tfOthers;

    const totRooms = f.janaUnitDetailsTotalEdit
      ? parseSafeInt(f.janaUnitDetails_Total_rooms ?? autoTotalRooms)
      : autoTotalRooms;
    const totKitchen = f.janaUnitDetailsTotalEdit
      ? parseSafeInt(f.janaUnitDetails_Total_kitchen ?? autoTotalKitchen)
      : autoTotalKitchen;
    const totBath = f.janaUnitDetailsTotalEdit
      ? parseSafeInt(f.janaUnitDetails_Total_bath ?? autoTotalBath)
      : autoTotalBath;
    const totOthers = f.janaUnitDetailsTotalEdit
      ? parseSafeInt(f.janaUnitDetails_Total_others ?? autoTotalOthers)
      : autoTotalOthers;

    const unitColW = [115, 90, 90, 90, CONTENT_W - 385];
    this.drawTable(
      ['Detail', 'No. of Rooms', 'No. of Kitchen', 'No. of Bathrooms', 'Others (Hall/Puja Room)'],
      [
        ['Ground Floor', String(gfRooms), String(gfKitchen), String(gfBath), String(gfOthers)],
        ['First Floor', String(ffRooms), String(ffKitchen), String(ffBath), String(ffOthers)],
        ['Second Floor', String(sfRooms), String(sfKitchen), String(sfBath), String(sfOthers)],
        ['Third Floor', String(tfRooms), String(tfKitchen), String(tfBath), String(tfOthers)],
        ['Total', String(totRooms), String(totKitchen), String(totBath), String(totOthers)],
      ],
      unitColW,
      [],
      [0],
      [],
      [
        { r: 4, c: 1 },
        { r: 4, c: 2 },
        { r: 4, c: 3 },
        { r: 4, c: 4 },
      ],
      [
        { r: 4, c: 0 },
        { r: 4, c: 1 },
        { r: 4, c: 2 },
        { r: 4, c: 3 },
        { r: 4, c: 4 },
      ],
      ['left', 'center', 'center', 'center', 'center']
    );

    // 4.18 - 4.23 Structure Attributes
    this.advanceCursor(4);
    this.drawSubBanner('Structure Attributes');

    const structure = this.getCustomSelectVal('janaStructure', 'janaStructureCustom', 'RCC');
    const interiorQuality = this.firstVal(['janaInteriorQuality'], 'Average');
    const exteriorQuality = this.firstVal(['janaExteriorQuality'], 'Average');
    const maintenanceLevel = this.firstVal(['janaMaintenanceLevel'], 'Good');

    const ageRaw = this.getNaText('janaAgeOfProperty', 'janaAgeOfPropertyNA', [], '');
    const ageDisplay = ageRaw === 'NA' ? 'NA' : formatYearsValue(ageRaw, '-');

    const propAgeInt = f.janaAgeOfProperty ? parseSafeInt(f.janaAgeOfProperty) : 0;
    const autoResidualAge = f.janaAgeOfPropertyNA
      ? 'NA'
      : f.janaAgeOfProperty !== undefined && f.janaAgeOfProperty !== ''
      ? String(Math.max(0, 60 - propAgeInt))
      : '60';
    const residualDisplay = f.janaResidualAgeNA
      ? 'NA'
      : f.janaResidualAgeEdit
      ? formatYearsValue(f.janaResidualAgeManual ?? autoResidualAge, '-')
      : formatYearsValue(autoResidualAge, '60 Years');

    this.drawNumRow('4.18', 'Structure', structure);
    this.drawNumRow('4.19', 'Interior Quality', interiorQuality);
    this.drawNumRow('4.20', 'Exterior Quality', exteriorQuality);
    this.drawNumRow('4.21', 'Maintenance Level', maintenanceLevel);
    this.drawNumRow('4.22', 'Age of Property (Years)', ageDisplay);
    this.drawNumRow('4.23', 'Residual Age of Property (Years)', residualDisplay);

    // =========================================================================
    // SECTION 5: OCCUPANCY DETAILS
    // =========================================================================
    this.drawSectionHeader('5. OCCUPANCY DETAILS');

    const occupancyStatus = this.getCustomSelectVal(
      'janaOccupancyStatus',
      'janaOccupancyStatusCustom',
      'Self Occupied'
    );
    const occupantRel = this.getCustomSelectVal(
      'janaOccupantRelationship',
      'janaOccupantRelationshipCustom',
      'Self'
    );
    const occupiedBy = this.getNaText('janaOccupiedBy', 'janaOccupiedByNA', ['occupiedBy'], '-');
    const occupiedSince = this.getNaText('janaOccupiedSince', 'janaOccupiedSinceNA', [], '-');

    this.drawNumRow('5.1', 'Status of Occupancy', occupancyStatus);
    this.drawNumRow('5.2', 'Relationship with Customer', occupantRel);
    this.drawNumRow('5.3', 'Occupied By', occupiedBy);
    this.drawNumRow('5.4', 'Occupied Since', occupiedSince);

    // =========================================================================
    // SECTION 6: VIOLATIONS OBSERVED IF ANY
    // =========================================================================
    this.drawSectionHeader('6. VIOLATIONS OBSERVED IF ANY');

    const landEncroachment = this.firstVal(['janaLandEncroachment'], 'No');
    const encroachmentArea = this.getNaText('janaEncroachmentArea', 'janaEncroachmentAreaNA', [], '-');
    const structureDeviation = this.getNaText('janaStructureDeviation', 'janaStructureDeviationNA', [], 'No');
    const demolitionRisk = this.firstVal(['janaDemolitionRisk'], 'No');
    const htLineNear = this.firstVal(['janaHtLineNear'], 'No');
    const htLineDistVolt = this.getNaText(
      'janaHtLineDistanceVoltage',
      'janaHtLineDistanceVoltageNA',
      [],
      '-'
    );
    const bufferZone = this.firstVal(['janaBufferZone'], 'No');
    const bufferZoneDetails = this.getNaText('janaBufferZoneDetails', 'janaBufferZoneDetailsNA', [], '-');
    const litigationNotice = this.firstVal(['janaLitigationNotice'], 'No');
    const noticeByFiDetails = this.getNaText('janaNoticeByFiDetails', 'janaNoticeByFiDetailsNA', [], '-');
    const graveyardNear = this.firstVal(['janaGraveyardNear'], 'No');
    const habitationPct = this.getNaText('janaHabitationPercent', 'janaHabitationPercentNA', [], '-');
    const violationsRemarks = this.firstVal(['janaViolationsOtherRemarks'], '-');

    this.drawNumRow('6.1', 'Is there Encroachment of Land (Y/N)', landEncroachment);
    this.drawNumRow('6.2', 'Area of Encroachment', encroachmentArea);
    this.drawNumRow('6.3', 'Any Deviation in Structure', structureDeviation);
    this.drawNumRow('6.4', 'Risk of Demolition / Sealing', demolitionRisk);
    this.drawNumRow('6.5', 'Is there HT Line near to the property?', htLineNear);
    this.drawNumRow('6.6', 'Distance of HT Line & Voltage (kV)', htLineDistVolt);
    this.drawNumRow('6.7', 'Buffer Zone / No Construction Zone?', bufferZone);
    this.drawNumRow('6.8', 'Details of Buffer Zone', bufferZoneDetails);
    this.drawNumRow('6.9', 'Litigation Notice from any FI?', litigationNotice);
    this.drawNumRow('6.10', 'Details of Any Notice by FI', noticeByFiDetails);
    this.drawNumRow('6.11', 'Near Graveyard / Crematorium?', graveyardNear);
    this.drawNumRow('6.12', 'Habitation (%)', habitationPct);
    this.drawNumRow('6.14', 'Any Other Remarks', violationsRemarks);

    // =========================================================================
    // SECTION 7: VALUATION
    // =========================================================================
    this.drawSectionHeader('7. VALUATION');

    // 7A. Land Value
    this.drawSubBanner('Land Value (A)');
    const rawLandUnit = f.janaLandUnitEdit
      ? f.janaLandUnitManual || f.janaPlotAreaUnit || 'Sq.ft.'
      : f.janaPlotAreaUnit || 'Sq.ft.';
    const effectiveLandUnit = rawLandUnit === 'Sq. Ft.' ? 'Sq.ft.' : rawLandUnit;
    const prefillLandArea =
      f.janaPlotArea !== undefined && f.janaPlotArea !== ''
        ? f.janaPlotArea
        : f.plotArea !== undefined && f.plotArea !== ''
        ? f.plotArea
        : f.landArea ?? '';
    const effectiveLandArea = f.janaLandAreaEdit
      ? parseSafeFloat(f.janaLandAreaManual)
      : parseSafeFloat(prefillLandArea);
    const effectiveLandRate = parseSafeFloat(f.janaLandRate);
    const autoLandValue = Math.round(effectiveLandArea * effectiveLandRate);
    const effectiveLandValue = f.janaLandValueEdit
      ? parseSafeFloat(f.janaLandValueManual)
      : autoLandValue;

    const landAreaDisplay = f.janaLandAreaEdit
      ? formatAreaValue(f.janaLandAreaManual, effectiveLandUnit, '0')
      : formatAreaValue(prefillLandArea, effectiveLandUnit, '0');
    const landRateDisplay =
      String(f.janaLandRate || '').trim().toUpperCase() === 'NA'
        ? 'NA'
        : effectiveLandRate > 0
        ? formatRatePerUnitValue(effectiveLandRate, effectiveLandUnit, 'Rs. 0/-')
        : `Rs. 0/- per ${effectiveLandUnit}`;
    const permissibleFsi = this.getNaText('janaPermissibleFsi', 'janaPermissibleFsiNA', [], '-');
    const fsiConsidered = this.getNaText('janaFsiConsidered', 'janaFsiConsideredNA', [], '-');

    this.drawNumRow('7.1', 'Land Measurement Unit', effectiveLandUnit);
    this.drawNumRow('7.2', 'Land Rate', landRateDisplay);
    this.drawNumRow('7.3', 'Permissible FSI', permissibleFsi);
    this.drawNumRow('7.23', `Land Area (${effectiveLandUnit})`, landAreaDisplay);
    this.drawNumRow('7.24', 'Land Value (A) (Rs.)', formatRupeesValue(effectiveLandValue, 'Rs. 0/-'), {
      boldVal: true,
      highlight: true,
    });
    this.drawNumRow('7.24', 'FSI Considered for Valuation', fsiConsidered);

    // 7B. Existing Construction Value (B)
    this.advanceCursor(4);
    this.drawSubBanner('Existing Construction Value (B)');

    const existingAreaType = this.getCustomSelectVal(
      'janaExistingAreaType',
      'janaExistingAreaTypeCustom',
      'Built Up Area'
    );
    this.drawNumRow('7.4', 'Existing Construction Value | Type of Area', existingAreaType);

    const existingRows = [
      { id: 'as_measured_gf', label: 'As per measured GF' },
      { id: 'gf_rcc', label: '7.5 GF RCC' },
      { id: 'ff_acc', label: '7.6 FF ACC' },
      { id: 'sf_uc', label: '7.7 SF UC' },
      { id: 'sf', label: '7.8 SF' },
      { id: 'tf', label: 'TF' },
    ];

    let autoTotalExisting = 0;
    const existingTableRows: (string | number)[][] = existingRows.map((r) => {
      const area = parseSafeFloat(f['janaConstArea_' + r.id]);
      const rate = parseSafeFloat(f['janaConstRate_' + r.id]);
      const autoAmt = Math.round(area * rate);
      const isEdit = Boolean(f['janaConstAmountEdit_' + r.id]);
      const amt = isEdit ? parseSafeFloat(f['janaConstAmount_' + r.id]) : autoAmt;
      autoTotalExisting += amt;

      return [
        r.label,
        area > 0 ? String(area) : '0',
        rate > 0 ? formatRupeesValue(rate, 'Rs. 0/-') : 'Rs. 0/-',
        formatRupeesValue(amt, 'Rs. 0/-'),
      ];
    });

    const effectiveExistingTotal = f.janaExistingTotalEdit
      ? parseSafeFloat(f.janaExistingTotalManual)
      : autoTotalExisting;
    const autoTotalExistingPropertyValue = effectiveLandValue + effectiveExistingTotal;
    const effectiveTotalExistingPropertyValue = f.janaTotalExistingPropertyValueEdit
      ? parseSafeFloat(f.janaTotalExistingPropertyValueManual)
      : autoTotalExistingPropertyValue;

    existingTableRows.push([
      '7.9 Total (Rs) (B)',
      '',
      '',
      formatRupeesValue(effectiveExistingTotal, 'Rs. 0/-'),
    ]);
    existingTableRows.push([
      '7.10 Total Existing Value of Property (A+B) (Rs)',
      '',
      '',
      formatRupeesValue(effectiveTotalExistingPropertyValue, 'Rs. 0/-'),
    ]);

    const valTblColW = [175, 90, 100, CONTENT_W - 365];
    const exTotalIdx = existingTableRows.length - 2;
    const exPropTotalIdx = existingTableRows.length - 1;

    this.drawTable(
      ['Floor', 'Area (Sq.ft.)', 'Rate (per Sq.ft.)', 'Amount (Rs.)'],
      existingTableRows,
      valTblColW,
      [],
      [0],
      [],
      [
        { r: exTotalIdx, c: 3 },
        { r: exPropTotalIdx, c: 0 },
        { r: exPropTotalIdx, c: 1 },
        { r: exPropTotalIdx, c: 2 },
        { r: exPropTotalIdx, c: 3 },
      ],
      [
        { r: exTotalIdx, c: 0 },
        { r: exTotalIdx, c: 3 },
        { r: exPropTotalIdx, c: 0 },
        { r: exPropTotalIdx, c: 3 },
      ],
      ['left', 'center', 'center', 'right']
    );

    // 7C. Proposed Construction Details (C)
    this.advanceCursor(4);
    this.drawSubBanner('7.11 Proposed Construction Details (C)');

    const proposedRows = [
      { id: 'gf', label: '7.12 GF' },
      { id: 'ff', label: '7.13 FF' },
      { id: 'sf', label: '7.14 SF' },
    ];

    let autoProposedTotal = 0;
    const proposedTableRows: (string | number)[][] = proposedRows.map((p) => {
      const area = parseSafeFloat(f['janaProposedArea_' + p.id]);
      const rate = parseSafeFloat(f['janaProposedRate_' + p.id]);
      const autoAmt = Math.round(area * rate);
      const isEdit = Boolean(f['janaProposedAmountEdit_' + p.id]);
      const amt = isEdit ? parseSafeFloat(f['janaProposedAmount_' + p.id]) : autoAmt;
      autoProposedTotal += amt;

      return [
        p.label,
        area > 0 ? String(area) : '0',
        rate > 0 ? formatRupeesValue(rate, 'Rs. 0/-') : 'Rs. 0/-',
        formatRupeesValue(amt, 'Rs. 0/-'),
      ];
    });

    const effectiveProposedTotal = f.janaProposedTotalEdit
      ? parseSafeFloat(f.janaProposedTotalManual)
      : autoProposedTotal;

    proposedTableRows.push([
      '7.15 Total (Rs.) (C)',
      '',
      '',
      formatRupeesValue(effectiveProposedTotal, 'Rs. 0/-'),
    ]);

    const propTotIdx = proposedTableRows.length - 1;
    this.drawTable(
      ['Floor', 'Area (Sq.ft.)', 'Rate (per Sq.ft.)', 'Amount (Rs.)'],
      proposedTableRows,
      valTblColW,
      [],
      [0],
      [],
      [{ r: propTotIdx, c: 3 }],
      [
        { r: propTotIdx, c: 0 },
        { r: propTotIdx, c: 3 },
      ],
      ['left', 'center', 'center', 'right']
    );

    const costEstimateCust = f.janaCostEstimateCustomerNA
      ? 'NA'
      : formatRupeesValue(f.janaCostEstimateCustomer, '-');
    const rateEstimateCust = f.janaRateEstimateCustomerNA
      ? 'NA'
      : formatRatePerUnitValue(f.janaRateEstimateCustomer, 'Sq.ft.', '-');

    this.drawNumRow('7.16', 'Cost as per Estimate of Customer (Rs.)', costEstimateCust);
    this.drawNumRow('7.17', 'Rate / Sq.ft. as per Estimate of Customer (Rs.)', rateEstimateCust);

    // 7D. Description of Proposed Construction / Improvement
    this.advanceCursor(4);
    this.drawSubBanner('7.18 Description of Proposed Construction / Improvement');

    const materialAtSite = this.firstVal(['janaMaterialAtSite'], 'Yes');
    this.drawNumRow('7.18', 'Material at Site (Yes / No)', materialAtSite);

    const improvementRowCount = Math.max(1, parseSafeInt(f.janaImprovementRowsCount, 3));
    const improvementTableRows: (string | number)[][] = [];
    for (let i = 0; i < improvementRowCount; i++) {
      const desc = this.firstVal([`janaImprovementDesc_${i}`], '-');
      const rate = parseSafeFloat(f[`janaImprovementRate_${i}`]);
      const qty = parseSafeFloat(f[`janaImprovementQty_${i}`]);
      const autoVal = Math.round(rate * qty);
      const isEdit = Boolean(f[`janaImprovementValEdit_${i}`]);
      const val = isEdit ? parseSafeFloat(f[`janaImprovementVal_${i}`]) : autoVal;

      improvementTableRows.push([
        desc,
        rate > 0 ? formatRupeesValue(rate, 'Rs. 0/-') : 'Rs. 0/-',
        qty > 0 ? String(qty) : '0',
        formatRupeesValue(val, 'Rs. 0/-'),
      ]);
    }

    const impColW = [200, 95, 70, CONTENT_W - 365];
    this.drawTable(
      ['7.19 Description', 'Rs./Sq.ft.', 'Qty.', 'Total Value (Rs.)'],
      improvementTableRows,
      impColW,
      [],
      [],
      [3],
      [],
      [],
      ['left', 'center', 'center', 'right']
    );

    const effectiveExtraAmenities = f.janaValueExtraAmenitiesNA
      ? 0
      : parseSafeFloat(f.janaValueExtraAmenities);
    const extraAmenitiesDisplay = f.janaValueExtraAmenitiesNA
      ? 'NA'
      : formatRupeesValue(effectiveExtraAmenities, 'Rs. 0/-');
    this.drawNumRow('7.20', 'Value of Extra Amenities (Rs.)', extraAmenitiesDisplay);

    // 7E. Final Valuation
    this.advanceCursor(4);
    this.drawSubBanner('Final Valuation');

    const autoFuturePropertyValue =
      effectiveTotalExistingPropertyValue + effectiveProposedTotal + effectiveExtraAmenities;
    const effectiveFuturePropertyValue = f.janaFuturePropertyValueEdit
      ? parseSafeFloat(f.janaFuturePropertyValueManual)
      : autoFuturePropertyValue;

    const govtRate = parseSafeFloat(f.janaGovtGuidelineRate);
    const autoGovtLandValue = Math.round(effectiveLandArea * govtRate);
    const effectiveGovtLandValue = f.janaGovtLandValueEdit
      ? parseSafeFloat(f.janaGovtLandValueManual)
      : autoGovtLandValue;

    const distressedPct =
      f.janaDistressedPercent !== undefined && String(f.janaDistressedPercent).trim() !== ''
        ? parseSafeFloat(f.janaDistressedPercent, 75)
        : 75;
    const autoDistressedValue = Math.round(effectiveFuturePropertyValue * (distressedPct / 100));
    const effectiveDistressedValue = f.janaDistressedValueEdit
      ? parseSafeFloat(f.janaDistressedValueManual)
      : autoDistressedValue;

    const futureValStr = `${formatRupeesValue(effectiveFuturePropertyValue, 'Rs. 0/-')}\n(${rupeesInWords(effectiveFuturePropertyValue)})`;
    const distressedValStr = `${formatRupeesValue(effectiveDistressedValue, 'Rs. 0/-')}\n(${rupeesInWords(effectiveDistressedValue)})`;

    this.drawNumRow('7.21', 'Total Future Value of Property (A+B+C) (Rs.)', futureValStr, {
      boldVal: true,
      highlight: true,
    });
    const govtRateDisplay =
      String(f.janaGovtGuidelineRate || '').trim().toUpperCase() === 'NA'
        ? 'NA'
        : govtRate > 0
        ? formatRatePerUnitValue(govtRate, 'Sq.ft.', '-')
        : '-';
    this.drawNumRow('7.22', 'Govt. Guideline Rate', govtRateDisplay);
    this.drawNumRow(
      '7.25',
      'Land Value as per Govt. Guideline Rate (Rs.)',
      formatRupeesValue(effectiveGovtLandValue, 'Rs. 0/-'),
      { boldVal: true }
    );
    this.drawNumRow(
      '7.22',
      `Distressed Value of Property (${distressedPct}% of Market Value) (Rs.)`,
      distressedValStr,
      { boldVal: true, highlight: true }
    );

    // =========================================================================
    // SECTION 8: STAGE OF CONSTRUCTION
    // =========================================================================
    this.drawSectionHeader('8. STAGE OF CONSTRUCTION');

    this.drawKeyValueRow([
      {
        label: '8.1 Description of Stage',
        value:
          'Based on standard cost of construction & description of stage (Initial / Intermediate / Final)',
        labelWidth: 160,
        valueWidth: CONTENT_W - 160,
      },
    ]);

    const stageRowCount = Math.max(1, parseSafeInt(f.janaStageRowsCount, 2));
    const stageTableRows: (string | number)[][] = [];
    for (let i = 0; i < stageRowCount; i++) {
      const structVal = this.getCustomSelectVal(
        `janaStageStructure_${i}`,
        `janaStageStructureCustom_${i}`,
        'RCC'
      );
      const defaultStageDesc =
        i === 0 ? 'Completed (100%)' : 'Intermediate (Plastering / Flooring)';
      const descVal = this.getCustomSelectVal(
        `janaStageDesc_${i}`,
        `janaStageDescCustom_${i}`,
        defaultStageDesc
      );
      const compRaw = this.firstVal([`janaStageCompletedPercent_${i}`], '');
      const recRaw = this.firstVal([`janaStageRecommendedPercent_${i}`], '');
      const compStr = compRaw ? (compRaw.endsWith('%') ? compRaw : `${compRaw}%`) : '-';
      const recStr = recRaw ? (recRaw.endsWith('%') ? recRaw : `${recRaw}%`) : '-';

      stageTableRows.push([structVal, descVal, compStr, recStr]);
    }

    const stageColW = [140, CONTENT_W - 310, 85, 85];
    this.drawTable(
      [
        'Description of Structure (RCC/ Load Bearing /Mix)',
        'Description of Stage',
        '% Completed',
        '% Recommended',
      ],
      stageTableRows,
      stageColW,
      [],
      [],
      [],
      [],
      [],
      ['left', 'left', 'center', 'center']
    );

    // =========================================================================
    // SECTION 9: REFERENCE DETAIL
    // =========================================================================
    this.drawSectionHeader('9. REFERENCE DETAIL');

    const refType = this.getCustomSelectVal('janaRefType', 'janaRefTypeCustom', 'Neighbor');
    const refContact = this.getNaText('janaRefContactNumber', 'janaRefContactNumberNA', [], '-');
    const refName = this.getNaText('janaRefName', 'janaRefNameNA', [], '-');
    const refRemarks = this.firstVal(['janaRefRemarks'], '-');

    this.drawNumRow('9.1', 'Reference Type', refType);
    this.drawNumRow('9.2', 'Reference Contact Number', refContact);
    this.drawNumRow('9.3', 'Reference Name', refName);
    this.drawNumRow('9.4', 'Remarks, if any', refRemarks);

    // =========================================================================
    // SECTION 10: EXCEPTIONS (INTERNAL QA)
    // =========================================================================
    this.drawSectionHeader('10. EXCEPTIONS (NOT TO BE FILLED) (FOR JSFB INTERNAL USE ONLY)');

    const exResidualAgePrefill = f.janaResidualAgeEdit
      ? f.janaResidualAgeManual || ''
      : f.janaAgeOfPropertyNA
      ? 'NA'
      : f.janaAgeOfProperty !== undefined && f.janaAgeOfProperty !== ''
      ? String(Math.max(0, 60 - (parseInt(f.janaAgeOfProperty, 10) || 0)))
      : '60';

    const resolveException = (editKey: string, manualKey: string, prefill: string): string => {
      if (f[editKey]) {
        const m = f[manualKey];
        if (m !== undefined && m !== null && String(m).trim() !== '') {
          return String(m).trim();
        }
      }
      return prefill || '-';
    };

    const exceptionRows: (string | number)[][] = [
      ['10.1', 'Seismic Zone', resolveException('janaExSeismicZoneEdit', 'janaExSeismicZoneManual', seismicZone)],
      ['10.2', 'Layout Plan Provided (Y/N)', resolveException('janaExLayoutPlanProvidedEdit', 'janaExLayoutPlanProvidedManual', layoutProvided)],
      ['10.3', 'Construction Permission (Y/N)', resolveException('janaExConstructionPermissionEdit', 'janaExConstructionPermissionManual', constPermProvided)],
      ['10.4', 'Boundaries Matching', resolveException('janaExBoundariesMatchingEdit', 'janaExBoundariesMatchingManual', boundariesMatching)],
      ['10.5', 'Plot demarcated at site', resolveException('janaExPlotDemarcatedEdit', 'janaExPlotDemarcatedManual', plotDemarcated)],
      ['10.6', 'Class of Locality (Posh/ High/ Middle/ Low/ Slum)', resolveException('janaExClassOfLocalityEdit', 'janaExClassOfLocalityManual', localityClass)],
      ['10.7', 'Is community dominated area (Yes/ No)', resolveException('janaExCommunityDominatedEdit', 'janaExCommunityDominatedManual', commDominated)],
      ['10.8', 'Width of public road (ft)', resolveException('janaExRoadWidthEdit', 'janaExRoadWidthManual', f.janaRoadWidthNA ? 'NA' : this.firstVal(['janaRoadWidth'], '-'))],
      ['10.9', 'Is property easily located and identified (Yes/ No)', resolveException('janaExEasilyLocatedEdit', 'janaExEasilyLocatedManual', easilyLocated)],
      ['10.10', 'Distance from City Center (Km)', resolveException('janaExDistanceFromCityCenterEdit', 'janaExDistanceFromCityCenterManual', f.janaDistanceFromCityCenterNA ? 'NA' : this.firstVal(['janaDistanceFromCityCenter'], '-'))],
      ['10.11', 'Property Location (MC/ GP/ Panchayat under Development Authority)', resolveException('janaExPropertyLocationEdit', 'janaExPropertyLocationManual', propLocation)],
      ['10.12', 'Maintenance level (Good/ Average/ Poor)', resolveException('janaExMaintenanceLevelEdit', 'janaExMaintenanceLevelManual', maintenanceLevel)],
      ['10.13', 'Residual Age of property (Years)', formatYearsValue(resolveException('janaExResidualAgeEdit', 'janaExResidualAgeManual', exResidualAgePrefill), '-')],
      ['10.14', 'Risk of Demolition/ Sealing', resolveException('janaExDemolitionRiskEdit', 'janaExDemolitionRiskManual', demolitionRisk)],
      ['10.15', 'Is there encroachment of land (Y/N)', resolveException('janaExLandEncroachmentEdit', 'janaExLandEncroachmentManual', landEncroachment)],
      ['10.16', 'Is there HT line near to the property?', resolveException('janaExHtLineNearEdit', 'janaExHtLineNearManual', htLineNear)],
      ['10.17', 'Is property in buffer zone/no construction zone as per local guidelines', resolveException('janaExBufferZoneEdit', 'janaExBufferZoneManual', bufferZone)],
      ['10.18', 'Is there any litigation notice on the property from any FI', resolveException('janaExLitigationNoticeEdit', 'janaExLitigationNoticeManual', litigationNotice)],
      ['10.19', 'Is property near to graveyard/ crematorium or burning ghats', resolveException('janaExGraveyardNearEdit', 'janaExGraveyardNearManual', graveyardNear)],
    ];

    this.drawTable(
      ['S.No.', 'Exception Parameter', 'Observation'],
      exceptionRows,
      [42, 315, CONTENT_W - 357],
      [],
      [0]
    );

    // =========================================================================
    // SECTION 11: FINAL DECLARATIONS & SIGN-OFF
    // =========================================================================
    this.drawSectionHeader('11. REMARKS, IF ANY & FINAL DECLARATIONS');

    const finalRemarks = this.getNaText('janaFinalRemarks', 'janaFinalRemarksNA', [], '-');
    this.drawKeyValueRow([
      {
        label: 'Remarks',
        value: finalRemarks,
        labelWidth: 130,
        valueWidth: CONTENT_W - 130,
      },
    ]);

    const declarationAgreed =
      f.janaDeclarationAgreed !== undefined ? Boolean(f.janaDeclarationAgreed) : true;
    const declMark = declarationAgreed ? '[X]' : '[ ]';
    const declText =
      `${declMark} I/We hereby declare that:\n` +
      '1. The property was inspected by our representative.\n' +
      '2. I/We have no direct or Indirect Interest in the property valued.\n' +
      '3. The information furnished above is true and correct to my/our knowledge.';

    this.drawKeyValueRow([
      {
        label: 'Declaration',
        value: declText,
        labelWidth: 130,
        valueWidth: CONTENT_W - 130,
      },
    ]);

    const declValuerName = this.firstVal(['janaValuerName'], 'S MOHANTY ASSOCIATES');
    const declRepName = f.janaValuerRepNameEdit
      ? this.firstVal(['janaValuerRepNameManual'], visitDoneBy)
      : visitDoneBy;
    const declDateRaw = f.janaDeclarationDateEdit
      ? this.firstVal(['janaDeclarationDateManual'], rawInspDate)
      : rawInspDate;
    const declDate = declDateRaw ? formatReportDate(declDateRaw, '-') : '-';
    const declPlace = this.firstVal(['janaDeclarationPlace'], 'Bhubaneswar');
    const declCustName = f.janaDeclarationCustomerNameEdit
      ? this.firstVal(['janaDeclarationCustomerNameManual'], custName)
      : custName;
    const declAppNo = f.janaDeclarationAppNoEdit
      ? this.firstVal(['janaDeclarationAppNoManual'], appNo)
      : appNo;
    const declPropAddress = f.janaDeclarationPropAddressEdit
      ? this.firstVal(['janaDeclarationPropAddressManual'], siteAddress)
      : siteAddress;

    const halfW = CONTENT_W / 2;
    this.drawKeyValueRow([
      {
        label: 'Valuer Name',
        value: declValuerName,
        labelWidth: 110,
        valueWidth: halfW - 110,
        bold: true,
      },
      {
        label: 'Valuer Representative Name',
        value: declRepName,
        labelWidth: 140,
        valueWidth: halfW - 140,
      },
    ]);
    this.drawKeyValueRow([
      { label: 'Date', value: declDate, labelWidth: 110, valueWidth: halfW - 110 },
      { label: 'Place', value: declPlace, labelWidth: 140, valueWidth: halfW - 140 },
    ]);
    this.drawKeyValueRow([
      { label: 'Customer Name', value: declCustName, labelWidth: 110, valueWidth: halfW - 110 },
      { label: 'Application Number', value: declAppNo, labelWidth: 140, valueWidth: halfW - 140 },
    ]);
    this.drawKeyValueRow([
      {
        label: 'Address of Property',
        value: declPropAddress,
        labelWidth: 110,
        valueWidth: CONTENT_W - 110,
      },
    ]);

    // Signature & Seal Sign-off Block
    this.advanceCursor(10);
    this.checkPageBreak(140);

    const sigBoxX = MARGIN_L + CONTENT_W - 210;
    const sigBoxW = 210;
    const sigAreaH = 120;
    const topY = this.pdfY(this.cursorY);

    // Draw clean bordered Sign-off Box on the right and metadata summary on the left
    const leftBoxW = CONTENT_W - sigBoxW;
    this.page.drawRectangle({
      x: MARGIN_L,
      y: topY - sigAreaH,
      width: leftBoxW,
      height: sigAreaH,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });
    this.page.drawRectangle({
      x: sigBoxX,
      y: topY - sigAreaH,
      width: sigBoxW,
      height: sigAreaH,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    // Left cell header strip
    this.page.drawRectangle({
      x: MARGIN_L,
      y: topY - 18,
      width: leftBoxW,
      height: 18,
      color: hexToRgb(LBL_BG),
      opacity: BG_OPACITY,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });
    this.page.drawText('VALUATION SIGN-OFF DETAILS', {
      x: MARGIN_L + 6,
      y: topY - 13,
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    const leftLines = [
      `Firm: ${this.sanitizeText(declValuerName)}`,
      `Representative: ${this.sanitizeText(declRepName)}`,
      `Place: ${this.sanitizeText(declPlace)}`,
      `Date: ${this.sanitizeText(declDate)}`,
    ];
    let leftY = topY - 36;
    for (const ln of leftLines) {
      this.page.drawText(ln, {
        x: MARGIN_L + 6,
        y: leftY,
        size: FONT_SIZE,
        font: this.fontRegular,
        color: rgb(0, 0, 0),
      });
      leftY -= 17;
    }

    // Right cell header strip
    this.page.drawRectangle({
      x: sigBoxX,
      y: topY - 18,
      width: sigBoxW,
      height: 18,
      color: hexToRgb(LBL_BG),
      opacity: BG_OPACITY,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });
    const rightHdr = 'SIGNATURE WITH SEAL';
    const rightHdrW = this.fontBold.widthOfTextAtSize(rightHdr, FONT_SIZE);
    this.page.drawText(rightHdr, {
      x: sigBoxX + (sigBoxW - rightHdrW) / 2,
      y: topY - 13,
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    if (this.janaCustomSigSealImg) {
      const maxImgW = sigBoxW - 24;
      const maxImgH = 74;
      const scale = Math.min(
        maxImgW / this.janaCustomSigSealImg.width,
        maxImgH / this.janaCustomSigSealImg.height,
        1
      );
      const drawW = this.janaCustomSigSealImg.width * scale;
      const drawH = this.janaCustomSigSealImg.height * scale;
      this.page.drawImage(this.janaCustomSigSealImg, {
        x: sigBoxX + (sigBoxW - drawW) / 2,
        y: topY - 18 - 6 - drawH,
        width: drawW,
        height: drawH,
      });
    } else {
      // Position standard valuer signature & stamp cleanly inside the sign-off box
      const sigTextTopY = this.cursorY + 46;
      const stampTopY = this.cursorY + 30;
      this.drawSignatureAndStamp(
        sigBoxX,
        sigBoxW,
        sigTextTopY,
        stampTopY,
        90,
        24,
        48,
        48,
        false
      );
    }

    const authLabel = 'Authorized Signatory & Seal';
    const authW = this.fontBold.widthOfTextAtSize(authLabel, FONT_SIZE);
    this.page.drawText(authLabel, {
      x: sigBoxX + (sigBoxW - authW) / 2,
      y: topY - sigAreaH + 8,
      size: FONT_SIZE,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    this.cursorY += sigAreaH + 6;
  }
}

export default PDFJanaSmallFinanceBankRenderer;
