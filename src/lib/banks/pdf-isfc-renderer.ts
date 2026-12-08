import {
  PDFBankRenderer,
  CONTENT_W,
  FONT_SIZE,
  formatReportDate,
} from '../pdf-bank-renderer';
import { formatIndianCurrency, rupeesInWords, numberToWords } from '../numberToWords';
import {
  extractDecimalFromLegacy,
  formatYearsValue,
  formatRupeesValue,
  formatRatePerUnitValue,
  formatAreaValue,
  parseSafeFloat,
} from '../bank-input-constraints';

interface ISFCFloorDef {
  key: string;
  label: string;
}

const ISFC_FLOOR_ROWS: ISFCFloorDef[] = [
  { key: 'basement', label: 'Basement Floor' },
  { key: 'ground', label: 'Ground Floor' },
  { key: 'first', label: 'First Floor' },
  { key: 'second', label: 'Second Floor' },
  { key: 'third', label: 'Third Floor' },
  { key: 'fourth', label: 'Fourth Floor' },
];

export class PDFISFCRenderer extends PDFBankRenderer {
  private fields: any;
  private projectCode?: string;

  constructor(opts: any = {}) {
    super();
    this.fields = opts || {};
    this.projectCode = opts.projectCode;
  }

  private cleanStr(val: any, fallback: string = ''): string {
    if (val === undefined || val === null) return fallback;
    const s = String(val).trim();
    return s.length > 0 ? s : fallback;
  }

  private parseNum(val: any): number {
    if (val === undefined || val === null || val === '') return 0;
    if (typeof val === 'number') return isNaN(val) || !isFinite(val) ? 0 : Math.max(0, val);
    const cleaned = String(val).replace(/[^0-9.]/g, '');
    if (!cleaned) return 0;
    const n = parseSafeFloat(cleaned, NaN);
    return isNaN(n) || !isFinite(n) ? 0 : Math.max(0, n);
  }

  private resolveCustom(val: any, customVal: any, fallback: string = ''): string {
    const raw = this.cleanStr(val);
    if (raw.toLowerCase() === 'custom') {
      return this.cleanStr(customVal, fallback);
    }
    return raw || fallback;
  }

  private resolveNA(isNA: any, val: any, fallback: string = 'NA'): string {
    if (Boolean(isNA)) return 'NA';
    return this.cleanStr(val, fallback);
  }

  private formatRupeesWithWords(val: any, fallback: string = 'NA'): string {
    const s = this.cleanStr(val);
    if (!s) return fallback;
    if (/^n\/?a$/i.test(s)) return 'NA';
    const num = this.parseNum(s);
    const formatted = formatRupeesValue(s, fallback);
    if (num > 0 && formatted !== fallback && !formatted.includes('(')) {
      return `${formatted} (${rupeesInWords(num)})`;
    }
    return formatted;
  }

  private drawNumberedRow(num: string, label: string, value: string, boldVal: boolean = false, highlightVal: boolean = false): void {
    const numW = 28;
    const labelW = 195;
    const valW = CONTENT_W - numW - labelW;

    this.drawKeyValueRow([
      { label: num, value: '', labelWidth: numW, valueWidth: 0, labelBold: true },
      {
        label,
        value: this.cleanStr(value, '-'),
        labelWidth: labelW,
        valueWidth: valW,
        labelBold: true,
        bold: boldVal,
        highlight: highlightVal,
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

    // ─── Cross-Section Derived Computations (Honoring *NA, *Custom & *EditOn) ───

    // Section 1 base identities (needed by Sec 2 & Sec 6)
    const propertyOwner = this.cleanStr(f.isfcPropertyOwner ?? f.propertyOwner ?? f.customerName, '');
    const propertyAddress = this.cleanStr(f.isfcPropertyAddress ?? f.propertyAddress ?? f.legalAddress, '');
    const purposeOfValuation = this.resolveCustom(
      f.isfcPurposeOfValuation ?? '',
      f.isfcPurposeOfValuationCustom,
      this.cleanStr(f.purpose, '')
    );
    const defaultFirm = this.cleanStr(f.valuerFirm, 'S MOHANTY ASSOCIATES');
    const preparedBy = Boolean(f.isfcPreparedByEditOn)
      ? this.cleanStr(f.isfcPreparedBy, defaultFirm)
      : this.cleanStr(f.isfcPreparedBy, defaultFirm);

    const defaultValuer = this.cleanStr(f.engineerName ?? f.valuerName, 'Er. Satyajit Mohanty');
    const valuerName = Boolean(f.isfcValuerNameEditOn)
      ? this.cleanStr(f.isfcValuerName, defaultValuer)
      : this.cleanStr(f.isfcValuerName, defaultValuer);

    const isRefNA = Boolean(f.isfcRefNoNA);
    const refNo = isRefNA
      ? 'NA'
      : this.cleanStr(f.refNo ?? f.isfcRefNo ?? this.projectCode, '-');

    const rawDate = Boolean(f.isfcDateEditOn)
      ? this.cleanStr(f.isfcDate, '')
      : this.cleanStr(f.isfcDate || f.date, new Date().toISOString().split('T')[0]);
    const formattedDate = formatReportDate(rawDate, '________');

    // Section 2 base values (needed by Sec 3)
    const applicantName = this.cleanStr(f.isfcApplicantName ?? f.customerName ?? f.applicantName, '');
    const sec2SanctionedAreaNA = Boolean(f.isfcSanctionedAreaNA);
    const sec2SanctionedAreaRaw = sec2SanctionedAreaNA
      ? ''
      : this.cleanStr(f.isfcSanctionedArea ?? f.sanctionedArea, '');
    const sec2ConstructedAreaRaw = this.cleanStr(f.isfcConstructedArea ?? f.constructedArea ?? f.builtUpArea, '');
    const sec2ConstructedFloorsRaw = this.cleanStr(f.isfcConstructedFloors ?? f.actualFloors ?? f.numberOfFloors, '');

    // Section 3 floor-wise area sum & area derivations (needed by Sec 5)
    let totalFloorConstructed = 0;
    const floorTableRows: (string | number)[][] = [];
    for (const floor of ISFC_FLOOR_ROWS) {
      const isNA = Boolean(f[`isfcFloor_${floor.key}_na`]);
      const constrRaw = f[`isfcFloor_${floor.key}_constructed`];
      const permRaw = f[`isfcFloor_${floor.key}_permissible`];
      if (isNA) {
        floorTableRows.push([floor.label, 'NA', 'NA']);
      } else {
        const constrNum = this.parseNum(constrRaw);
        totalFloorConstructed += constrNum;
        const constrDisp = this.cleanStr(constrRaw)
          ? formatAreaValue(constrRaw, 'Sq.ft.', '-')
          : '-';
        const permDisp = this.cleanStr(permRaw)
          ? formatAreaValue(permRaw, 'Sq.ft.', '-')
          : '-';
        floorTableRows.push([floor.label, constrDisp, permDisp]);
      }
    }

    const autoConstructedStr =
      totalFloorConstructed > 0
        ? String(Math.round(totalFloorConstructed * 100) / 100)
        : '';

    const effectiveTotalConstructed = Boolean(f.isfcTotalConstructedAreaEditOn)
      ? this.cleanStr(f.isfcTotalConstructedArea, '')
      : (autoConstructedStr || this.cleanStr(f.isfcTotalConstructedArea, ''));

    const effectivePermissibleArea = Boolean(f.isfcTotalPermissibleAreaEditOn)
      ? this.cleanStr(f.isfcTotalPermissibleArea, '')
      : (sec2SanctionedAreaRaw || this.cleanStr(f.isfcTotalPermissibleArea, ''));

    const landAreaRaw = this.cleanStr(f.isfcLandArea ?? f.plotArea ?? f.landArea, '');

    // Section 5 Valuation calculations (needed by Sec 1 & Sec 6)
    const sec3LandAreaNumStr = landAreaRaw ? extractDecimalFromLegacy(landAreaRaw) : '';
    const effectiveValLandArea = Boolean(f.isfcValuationLandAreaEditOn)
      ? this.cleanStr(f.isfcValuationLandArea, '')
      : (sec3LandAreaNumStr || this.cleanStr(f.isfcValuationLandArea, ''));

    const effectiveValBuildingArea = Boolean(f.isfcValuationBuildingAreaEditOn)
      ? this.cleanStr(f.isfcValuationBuildingArea, '')
      : (this.cleanStr(f.isfcTotalConstructedArea) || effectiveTotalConstructed || this.cleanStr(f.isfcValuationBuildingArea, ''));

    const landRateRaw = this.cleanStr(f.isfcValuationLandRate, '');
    const buildingRateRaw = this.cleanStr(f.isfcValuationBuildingRate, '');

    const landAreaParsed = this.parseNum(effectiveValLandArea);
    const landRateParsed = this.parseNum(landRateRaw);
    const autoLandAmountNum =
      landAreaParsed > 0 && landRateParsed > 0 ? Math.round(landAreaParsed * landRateParsed) : 0;
    const autoLandAmountStr = autoLandAmountNum > 0 ? String(autoLandAmountNum) : '';

    const effectiveLandAmount = Boolean(f.isfcValuationLandAmountEditOn)
      ? this.cleanStr(f.isfcValuationLandAmount, '')
      : (autoLandAmountStr || this.cleanStr(f.isfcValuationLandAmount, ''));

    const buildingAreaParsed = this.parseNum(effectiveValBuildingArea);
    const buildingRateParsed = this.parseNum(buildingRateRaw);
    const autoBuildingAmountNum =
      buildingAreaParsed > 0 && buildingRateParsed > 0
        ? Math.round(buildingAreaParsed * buildingRateParsed)
        : 0;
    const autoBuildingAmountStr = autoBuildingAmountNum > 0 ? String(autoBuildingAmountNum) : '';

    const effectiveBuildingAmount = Boolean(f.isfcValuationBuildingAmountEditOn)
      ? this.cleanStr(f.isfcValuationBuildingAmount, '')
      : (autoBuildingAmountStr || this.cleanStr(f.isfcValuationBuildingAmount, ''));

    const amenitiesNA = Boolean(f.isfcAdditionalAmenitiesNA);
    const amenitiesVal = amenitiesNA ? 0 : this.parseNum(f.isfcAdditionalAmenitiesVal);
    const carParkingNA = Boolean(f.isfcCarParkingNA);
    const carParkingVal = carParkingNA ? 0 : this.parseNum(f.isfcCarParkingVal);
    const depreciationNA = Boolean(f.isfcDepreciationBuildingNA);
    const depreciationVal = depreciationNA ? 0 : this.parseNum(f.isfcDepreciationBuildingVal);

    const effectiveBuildingAmountNum = this.parseNum(effectiveBuildingAmount);
    const bldGrossSum = effectiveBuildingAmountNum + amenitiesVal + carParkingVal;
    const autoPresentValNum =
      bldGrossSum > 0 || depreciationVal > 0
        ? Math.max(0, Math.round(bldGrossSum - depreciationVal))
        : 0;
    const autoPresentValStr = autoPresentValNum > 0 ? String(autoPresentValNum) : '';

    const effectivePresentValAfterDep = Boolean(f.isfcPresentValueAfterDepreciationEditOn)
      ? this.cleanStr(f.isfcPresentValueAfterDepreciation, '')
      : (autoPresentValStr || this.cleanStr(f.isfcPresentValueAfterDepreciation, ''));

    const effectivePresentValNum = this.parseNum(effectivePresentValAfterDep);
    const effectiveLandAmountNum = this.parseNum(effectiveLandAmount);
    const autoTotalValNum =
      effectivePresentValNum + effectiveLandAmountNum > 0
        ? Math.round(effectivePresentValNum + effectiveLandAmountNum)
        : 0;
    const autoTotalValStr = autoTotalValNum > 0 ? String(autoTotalValNum) : '';

    const effectiveSection5TotalValue = Boolean(f.isfcTotalValueEditOn)
      ? this.cleanStr(f.isfcSection5TotalValue ?? f.isfcTotalValue, '')
      : (autoTotalValStr || this.cleanStr(f.isfcSection5TotalValue ?? f.isfcTotalValue, ''));

    const effectiveTotalValNum = this.parseNum(effectiveSection5TotalValue);
    const fPctRaw = String(this.cleanStr(f.isfcForcedMarketPct, '75') || '75').trim();
    const fPctNum = parseFloat(fPctRaw);
    const effectiveFPct = !isNaN(fPctNum) ? fPctNum : 75;
    const autoForcedValNum = effectiveTotalValNum > 0 ? Math.round(effectiveTotalValNum * (effectiveFPct / 100)) : 0;
    const autoForcedValStr = autoForcedValNum > 0 ? String(autoForcedValNum) : '';

    const effectiveForcedMarketValue = Boolean(f.isfcForcedMarketValueEditOn)
      ? this.cleanStr(f.isfcForcedMarketValue, '')
      : (autoForcedValStr || this.cleanStr(f.isfcForcedMarketValue, ''));

    // Section 1 PMV & Distress Sale Value (derived from Section 5 Total Value)
    const sec5FallbackNum = this.parseNum(
      effectiveSection5TotalValue || f.totalMarketValue || f.fairMarketValue || f.totalValuation
    );
    const autoPmvStr =
      sec5FallbackNum > 0
        ? String(sec5FallbackNum)
        : this.cleanStr(f.isfcPresentMarketValue || f.presentMarketValue, '');
    const effectivePmv = Boolean(f.isfcPresentMarketValueEditOn)
      ? this.cleanStr(f.isfcPresentMarketValue, '')
      : autoPmvStr;

    const pmvNum = this.parseNum(effectivePmv);
    const dPctRaw = String(this.cleanStr(f.isfcDistressPct, '75') || '75').trim();
    const dPctNum = parseFloat(dPctRaw);
    const effectiveDPct = !isNaN(dPctNum) ? dPctNum : 75;
    const autoDistressStr = pmvNum > 0 ? String(Math.round(pmvNum * (effectiveDPct / 100))) : '';
    const effectiveDistress = Boolean(f.isfcDistressSaleValueEditOn)
      ? this.cleanStr(f.isfcDistressSaleValue, '')
      : (autoDistressStr || this.cleanStr(f.isfcDistressSaleValue || f.distressSaleValue, ''));

    // ─── TOP TITLE BANNER ────────────────────────────────────────────────────────
    this.drawMainHeader('INDIAN SCHOOL FINANCE COMPANY (ISFC) - VALUATION REPORT');
    this.advanceCursor(4);

    // ─── SECTION 1: VALUATION OF IMMOVABLE PROPERTY ──────────────────────────────
    this.drawSectionHeader('1. VALUATION OF IMMOVABLE PROPERTY', false);

    const halfW = CONTENT_W / 2;
    this.drawKeyValueRow([
      { label: 'Ref :-', value: refNo, labelWidth: 65, valueWidth: halfW - 65, bold: true },
      { label: 'Date :-', value: formattedDate, labelWidth: 65, valueWidth: halfW - 65, bold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'PROPERTY OWNER', value: propertyOwner || '-', labelWidth: 165, valueWidth: CONTENT_W - 165, bold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'ADDRESS OF THE PROPERTY', value: propertyAddress || '-', labelWidth: 165, valueWidth: CONTENT_W - 165 },
    ]);
    this.drawKeyValueRow([
      {
        label: 'PRESENT MARKET VALUE',
        value: this.formatRupeesWithWords(effectivePmv, 'NA'),
        labelWidth: 165,
        valueWidth: CONTENT_W - 165,
        highlight: true,
        bold: true,
      },
    ]);
    this.drawKeyValueRow([
      {
        label: 'DISTRESS SALE VALUE',
        value: this.formatRupeesWithWords(effectiveDistress, 'NA'),
        labelWidth: 165,
        valueWidth: CONTENT_W - 165,
        highlight: true,
        bold: true,
      },
    ]);
    this.drawKeyValueRow([
      { label: 'PURPOSE OF VALUATION', value: purposeOfValuation, labelWidth: 165, valueWidth: CONTENT_W - 165 },
    ]);
    this.drawKeyValueRow([
      { label: 'PREPARED BY', value: preparedBy, labelWidth: 100, valueWidth: halfW - 100, bold: true },
      { label: "Valuer's Name", value: valuerName, labelWidth: 100, valueWidth: halfW - 100, bold: true },
    ]);

    // ─── SECTION 2: APPLICATION DETAILS ──────────────────────────────────────────
    this.drawSectionHeader('2. APPLICATION DETAILS');

    // Container 1: Application & Applicant Details
    const prospectNo = this.resolveNA(f.isfcProspectNoNA, f.isfcProspectNo ?? f.loanApplicationNumber);
    const loanType = this.resolveCustom(f.isfcLoanType || 'Educational', f.isfcLoanTypeCustom);
    const contactNos = this.resolveNA(f.isfcContactPersonNosNA, f.isfcContactPersonNos ?? f.contactNumber);
    const ownerSec2 = Boolean(f.isfcPropertyOwnerNameSec2EditOn)
      ? this.cleanStr(f.isfcPropertyOwnerNameSec2, '-')
      : (propertyOwner || this.cleanStr(f.isfcPropertyOwnerNameSec2, '-'));
    const holdingType = this.resolveCustom(f.isfcHoldingType || 'Freehold', f.isfcHoldingTypeCustom);
    const propertyUsageActual = this.resolveCustom(
      f.isfcPropertyUsageActual || 'Institutional',
      f.isfcPropertyUsageActualCustom
    );
    const saleDeedSanctionProvided = this.cleanStr(f.isfcSaleDeedSanctionPlanProvided, 'Yes');
    const municipalLimits = this.cleanStr(f.isfcMunicipalLimits, 'Within Municipal Limits');
    const propertyDescription = this.cleanStr(f.isfcPropertyDescription ?? f.propertyDescription, '-');
    const documentsDetails = this.resolveNA(f.isfcDocumentsDetailsNA, f.isfcDocumentsDetails);

    this.drawNumberedRow('2.1', 'Prospect no.', prospectNo, true);
    this.drawNumberedRow('2.2', 'Loan type', loanType);
    this.drawNumberedRow('2.3', 'Name of the applicant', applicantName || '-', true);
    this.drawNumberedRow('2.4', "Contact person's nos", contactNos);
    this.drawNumberedRow('2.5', "Property owner's name", ownerSec2, true);
    this.drawNumberedRow('2.6', 'Holding type', holdingType);
    this.drawNumberedRow('2.7', 'Property usage actual', propertyUsageActual);
    this.drawNumberedRow('2.8', 'Are sale deed & sanction plan provided', saleDeedSanctionProvided);
    this.drawNumberedRow('2.9', 'Within municipal limits/outskirts', municipalLimits);
    this.drawNumberedRow('2.10', 'Property description', propertyDescription);
    this.drawNumberedRow('2.11', 'Documents details', documentsDetails);

    // Container 2: Property Address & Location Parameters
    const addressDocs = Boolean(f.isfcAddressDocumentsEditOn)
      ? this.cleanStr(f.isfcAddressDocuments, '-')
      : (propertyAddress || this.cleanStr(f.isfcAddressDocuments, '-'));

    const addressSite = Boolean(f.isfcAddressSiteSameAsDoc)
      ? (Boolean(f.isfcAddressSiteEditOn)
          ? this.cleanStr(f.isfcAddressSite, '-')
          : (addressDocs !== '-' ? addressDocs : this.cleanStr(f.isfcAddressSite, '-')))
      : this.cleanStr(f.isfcAddressSite, '-');

    const landmark = this.resolveNA(f.isfcLandmarkNA, f.isfcLandmark ?? f.landmark);
    const locality = this.cleanStr(f.isfcLocality ?? f.locality ?? f.localityType, '-');
    const natureOfLocation = this.resolveCustom(
      f.isfcNatureOfLocation || 'Commercial',
      f.isfcNatureOfLocationCustom
    );
    const roadWidthUnit = this.cleanStr(f.isfcRoadWidthUnit, 'ft');
    const roadWidthVal = f.isfcRoadWidthNA
      ? 'NA'
      : (() => {
          const rw = this.cleanStr(f.isfcRoadWidth ?? f.roadWidth);
          if (!rw) return 'NA';
          if (/\b(ft|m|feet|meter|meters)\b/i.test(rw)) return rw;
          return `${rw} ${roadWidthUnit}`;
        })();
    const accessibility = this.resolveCustom(
      f.isfcAccessibility || 'Independent access',
      f.isfcAccessibilityCustom
    );

    this.drawNumberedRow('2.12', 'Address of property documents', addressDocs);
    this.drawNumberedRow('2.13', 'As per site', addressSite);
    this.drawNumberedRow('2.14', 'Landmark', landmark);
    this.drawNumberedRow('2.15', 'Locality', locality);
    this.drawNumberedRow('2.16', 'Nature of the location', natureOfLocation);
    this.drawNumberedRow('2.17', 'Road width', roadWidthVal);
    this.drawNumberedRow('2.18', 'Accessibility', accessibility);

    // Container 3: Proximity to Civic Amenities
    const proxBusStop = this.resolveNA(f.isfcProximityBusStopNA, f.isfcProximityBusStop ?? f.distanceBusStop);
    const proxHospital = this.resolveNA(f.isfcProximityHospitalNA, f.isfcProximityHospital ?? f.distanceHospital);
    const proxRailway = this.resolveNA(f.isfcProximityRailwayStationNA, f.isfcProximityRailwayStation ?? f.distanceRailway);
    const proxOther = this.resolveNA(f.isfcProximityOtherAmenitiesNA, f.isfcProximityOtherAmenities ?? f.civicAmenitiesOther);

    this.drawNumberedRow('2.19', 'Proximity to Bus Stop', proxBusStop);
    this.drawNumberedRow('2.20', 'Proximity to Hospital', proxHospital);
    this.drawNumberedRow('2.21', 'Proximity to Railway Station', proxRailway);
    this.drawNumberedRow('2.22', 'Proximity to Other amenities', proxOther);

    // Container 4: Site Boundaries Table (Document vs Site Comparison)
    const docNorth = this.cleanStr(f.isfcBoundaryNorthDoc ?? f.boundaryNorth, '-');
    const docSouth = this.cleanStr(f.isfcBoundarySouthDoc ?? f.boundarySouth, '-');
    const docEast = this.cleanStr(f.isfcBoundaryEastDoc ?? f.boundaryEast, '-');
    const docWest = this.cleanStr(f.isfcBoundaryWestDoc ?? f.boundaryWest, '-');

    const isBndSame = Boolean(f.isfcBoundariesSiteSameAsDoc);
    const isBndEdit = Boolean(f.isfcBoundariesSiteEditOn);
    const resolveSiteBnd = (siteKey: string, legacySiteKey: string, docVal: string): string => {
      if (isBndSame && !isBndEdit) {
        return docVal !== 'NA' ? docVal : this.cleanStr(f[siteKey], '-');
      }
      return this.cleanStr(f[siteKey] ?? f[legacySiteKey], '-');
    };

    const siteEast = resolveSiteBnd('isfcBoundaryEastSite', 'buildingBoundaryEast', docEast);
    const siteWest = resolveSiteBnd('isfcBoundaryWestSite', 'buildingBoundaryWest', docWest);
    const siteNorth = resolveSiteBnd('isfcBoundaryNorthSite', 'buildingBoundaryNorth', docNorth);
    const siteSouth = resolveSiteBnd('isfcBoundarySouthSite', 'buildingBoundarySouth', docSouth);

    this.advanceCursor(4);
    this.drawTable(
      ['Direction', 'Site boundaries - As per document', 'Site boundaries - As per site'],
      [
        ['East', docEast, siteEast],
        ['West', docWest, siteWest],
        ['North', docNorth, siteNorth],
        ['South', docSouth, siteSouth],
      ],
      [90, (CONTENT_W - 90) / 2, (CONTENT_W - 90) / 2],
      [],
      [0]
    );
    this.advanceCursor(4);

    // Container 5: Building Sanction, Construction & Deviations
    const sanctionPlanAvail = this.cleanStr(f.isfcSanctionPlanAvailability, 'Available');
    const propertyIdentification = this.resolveNA(
      f.isfcPropertyIdentificationNA,
      f.isfcPropertyIdentification ?? f.propertyIdentification ?? 'Easy to identify'
    );
    const sanctionedFloors = this.resolveNA(
      f.isfcSanctionedFloorsNA,
      f.isfcSanctionedFloors ?? f.sanctionedFloors
    );
    const constructedFloors = sec2ConstructedFloorsRaw || '-';
    const sanctionedAreaDisp = sec2SanctionedAreaNA
      ? 'NA'
      : (sec2SanctionedAreaRaw ? formatAreaValue(sec2SanctionedAreaRaw, 'Sq.ft.', '-') : 'NA');
    const constructedAreaDisp = sec2ConstructedAreaRaw
      ? formatAreaValue(sec2ConstructedAreaRaw, 'Sq.ft.', '-')
      : 'NA';

    const sanctionedAreaVal = sec2SanctionedAreaNA ? 0 : this.parseNum(sec2SanctionedAreaRaw);
    const constructedAreaVal = this.parseNum(sec2ConstructedAreaRaw);
    const autoFarStr =
      sanctionedAreaVal > 0 && constructedAreaVal > 0
        ? `${Math.round(((constructedAreaVal / sanctionedAreaVal) * 100 + Number.EPSILON) * 100) / 100}%`
        : '';
    const farDeviation = Boolean(f.isfcFarDeviationEditOn)
      ? this.cleanStr(f.isfcFarDeviation, '-')
      : (autoFarStr || this.cleanStr(f.isfcFarDeviation, '-'));

    const unitsSanctioned = this.resolveNA(
      f.isfcUnitsSanctionedNA,
      f.isfcUnitsSanctioned ?? f.sanctionedUnits
    );
    const unitsConstructed = this.resolveNA(
      f.isfcUnitsConstructedNA,
      f.isfcUnitsConstructed ?? f.actualUnits
    );
    const setbackComments = this.cleanStr(
      f.isfcSetbackDeviationComments ?? f.setbackDeviationComments,
      '-'
    );
    const deviationReg = this.cleanStr(f.isfcDeviationRegularized, 'No');
    const deviationRegHow = this.cleanStr(f.isfcDeviationRegularizedHow, '');
    const deviationRegDisplay =
      deviationReg.toLowerCase() === 'yes' && deviationRegHow
        ? `${deviationReg} (${deviationRegHow})`
        : deviationReg;

    this.drawNumberedRow('2.23', 'Sanction plan availability', sanctionPlanAvail);
    this.drawNumberedRow('2.24', 'Property identification', propertyIdentification);
    this.drawNumberedRow('2.25', 'Sanctioned for floors', sanctionedFloors);
    this.drawNumberedRow('2.26', 'Constructed upto floors', constructedFloors);
    this.drawNumberedRow('2.27', 'Sanctioned area (Sq.ft.)', sanctionedAreaDisp);
    this.drawNumberedRow('2.28', 'Constructed area at site', constructedAreaDisp);
    this.drawNumberedRow('2.29', 'FAR deviation %', farDeviation);
    this.drawNumberedRow('2.30', 'No. of units sanctioned', unitsSanctioned);
    this.drawNumberedRow('2.31', 'No. of units constructed', unitsConstructed);
    this.drawNumberedRow('2.32', 'Setback deviation comments, if any', setbackComments);
    this.drawNumberedRow('2.33', 'Can the deviation be regularized ? If yes, how ?', deviationRegDisplay);

    // ─── SECTION 3: TECHNICAL DETAILS ────────────────────────────────────────────
    this.drawSectionHeader('3. TECHNICAL DETAILS');

    const typeOfProperty = this.resolveCustom(
      f.isfcTypeOfProperty || 'School Building',
      f.isfcTypeOfPropertyCustom
    );
    const noOfStories = Boolean(f.isfcNoOfStoriesEditOn)
      ? this.cleanStr(f.isfcNoOfStories, '-')
      : (sec2ConstructedFloorsRaw || this.cleanStr(f.isfcNoOfStories, '-'));
    const tenementPosition = this.resolveCustom(
      f.isfcTenementPosition || 'Self occupied',
      f.isfcTenementPositionCustom
    );
    const constructionType = this.resolveCustom(
      f.isfcConstructionType || 'RCC framed structure',
      f.isfcConstructionTypeCustom
    );
    const noOfLifts = this.resolveNA(f.isfcNoOfLiftsNA, f.isfcNoOfLifts);
    const occupantStatus = this.resolveCustom(
      f.isfcOccupantStatus || 'Self occupied',
      f.isfcOccupantStatusCustom
    );
    const isSelfOccupied = occupantStatus.toLowerCase() === 'self occupied';
    const occupant = isSelfOccupied
      ? (Boolean(f.isfcOccupantEditOn)
          ? this.cleanStr(f.isfcOccupant, '-')
          : (applicantName || this.cleanStr(f.isfcOccupant, '-')))
      : this.cleanStr(f.isfcOccupant, '-');
    const accommodation = this.cleanStr(f.isfcAccommodation ?? f.accommodation, '-');
    const commercialUsageDetails = this.resolveNA(
      f.isfcCommercialUsageDetailsNA,
      f.isfcCommercialUsageDetails
    );

    this.drawNumberedRow('3.1', 'Type of property', typeOfProperty);
    this.drawNumberedRow('3.2', 'No. of stories', noOfStories);
    this.drawNumberedRow('3.3', 'Tenement position', tenementPosition);
    this.drawNumberedRow('3.4', 'Construction type', constructionType);
    this.drawNumberedRow('3.5', 'No. of lifts, if any', noOfLifts);
    this.drawNumberedRow('3.6', 'Occupant status', occupantStatus);
    this.drawNumberedRow('3.7', 'Occupant', occupant);
    this.drawNumberedRow('3.8', 'Accommodation', accommodation);
    this.drawNumberedRow('3.9', 'Details of commercial usage, if any', commercialUsageDetails);

    // Container 2: Structural Finishes & Quality
    const finishExterior = this.resolveCustom(
      f.isfcExteriorCondition || 'Good',
      f.isfcExteriorConditionCustom
    );
    const finishWall = this.resolveCustom(
      f.isfcWallFinish || 'Cement mortar plastering',
      f.isfcWallFinishCustom
    );
    const finishFlooring = this.resolveCustom(
      f.isfcFlooring || 'Tile flooring',
      f.isfcFlooringCustom
    );
    const finishDoorWindow = this.resolveCustom(
      f.isfcDoorWindow || 'Hard wood door window frames & shutters',
      f.isfcDoorWindowCustom
    );
    const finishFittings = this.resolveCustom(f.isfcFittings || 'Good', f.isfcFittingsCustom);

    this.drawNumberedRow('3.10', 'Exterior', finishExterior);
    this.drawNumberedRow('3.11', 'Wall finish', finishWall);
    this.drawNumberedRow('3.12', 'Flooring', finishFlooring);
    this.drawNumberedRow('3.13', 'Door/Window', finishDoorWindow);
    this.drawNumberedRow('3.14', 'Fittings', finishFittings);

    // Container 3: Area Details & Floor-Wise Area Measurements
    const permissibleAreaDisp = effectivePermissibleArea
      ? formatAreaValue(effectivePermissibleArea, 'Sq.ft.', '-')
      : 'NA';
    const constructedAreaTotalDisp = effectiveTotalConstructed
      ? formatAreaValue(effectiveTotalConstructed, 'Sq.ft.', '-')
      : 'NA';
    const landAreaDisp = landAreaRaw ? formatAreaValue(landAreaRaw, 'Sq.ft.', '-') : 'NA';

    this.drawNumberedRow('3.15', 'Total permissible area (Sq.ft.)', permissibleAreaDisp, true);
    this.drawNumberedRow('3.16', 'Total constructed area (Sq.ft.)', constructedAreaTotalDisp, true);
    this.drawNumberedRow('3.17', 'Land area', landAreaDisp, true);

    this.advanceCursor(4);
    const totalFloorDisp =
      totalFloorConstructed > 0 ? formatAreaValue(totalFloorConstructed, 'Sq.ft.') : '-';
    const floorRowsWithTotal: (string | number)[][] = [
      ...floorTableRows,
      ['Total Floor Area Calculated', totalFloorDisp, '-'],
    ];
    this.drawTable(
      ['Floor Level', 'Constructed area (Sq.ft.)', 'Permissible area (Sq.ft.)'],
      floorRowsWithTotal,
      [170, (CONTENT_W - 170) / 2, (CONTENT_W - 170) / 2],
      [],
      [0],
      [],
      [],
      [
        { r: floorRowsWithTotal.length - 1, c: 0 },
        { r: floorRowsWithTotal.length - 1, c: 1 },
      ],
      ['left', 'right', 'right'],
      ['left', 'right', 'right']
    );

    // ─── SECTION 4: COMPLETION STATUS ────────────────────────────────────────────
    this.drawSectionHeader('4. COMPLETION STATUS');

    const stageOfConstruction = this.resolveCustom(
      f.isfcStageOfConstruction || '100%',
      f.isfcStageOfConstructionCustom
    );
    const ageRaw = this.cleanStr(f.isfcAgeOfProperty ?? f.ageOfBuilding ?? f.propertyAge, '');
    const ageFormatted = ageRaw ? formatYearsValue(ageRaw, '-') : 'NA';

    const ageNumeric = ageRaw ? parseFloat(String(ageRaw).replace(/[^0-9.]/g, '')) : NaN;
    const autoResidualStr =
      !isNaN(ageNumeric) && isFinite(ageNumeric)
        ? String(Math.max(0, 60 - ageNumeric))
        : '';
    const effectiveResidualRaw = Boolean(f.isfcResidualAgeEditOn)
      ? this.cleanStr(f.isfcResidualAge, '')
      : (autoResidualStr || this.cleanStr(f.isfcResidualAge ?? f.residualAge ?? f.residualLife, ''));
    const residualFormatted = effectiveResidualRaw ? formatYearsValue(effectiveResidualRaw, '-') : 'NA';

    this.drawNumberedRow('4.1', 'Stage of construction', stageOfConstruction);
    this.drawNumberedRow('4.2', 'Age of the property', ageFormatted);
    this.drawNumberedRow('4.3', 'Residual age', residualFormatted);

    // ─── SECTION 5: VALUATION ────────────────────────────────────────────────────
    this.drawSectionHeader('5. VALUATION');

    // Container 1: Land & Building Valuation Breakdown Table
    const valTableRows: (string | number)[][] = [
      [
        'Land',
        effectiveValLandArea ? formatAreaValue(effectiveValLandArea, 'Sq.ft.', '-') : '-',
        landRateRaw ? formatRatePerUnitValue(landRateRaw, 'Sq.ft.', '-') : '-',
        effectiveLandAmount ? formatRupeesValue(effectiveLandAmount, '-') : '-',
      ],
      [
        'Building',
        effectiveValBuildingArea ? formatAreaValue(effectiveValBuildingArea, 'Sq.ft.', '-') : '-',
        buildingRateRaw ? formatRatePerUnitValue(buildingRateRaw, 'Sq.ft.', '-') : '-',
        effectiveBuildingAmount ? formatRupeesValue(effectiveBuildingAmount, '-') : '-',
      ],
    ];

    this.drawTable(
      ['Item', 'Area (Sq.ft.)', 'Rate (Rs. / Sq.ft.)', 'Total amount (Rs.)'],
      valTableRows,
      [95, 120, 130, CONTENT_W - 345],
      [3],
      [0],
      [3],
      [],
      [],
      ['left', 'right', 'right', 'right'],
      ['left', 'right', 'right', 'right']
    );

    const amenitiesDisp = amenitiesNA
      ? 'NA'
      : (this.cleanStr(f.isfcAdditionalAmenitiesVal) ? formatRupeesValue(f.isfcAdditionalAmenitiesVal, '-') : 'NA');
    const carParkingDisp = carParkingNA
      ? 'NA'
      : (this.cleanStr(f.isfcCarParkingVal) ? formatRupeesValue(f.isfcCarParkingVal, '-') : 'NA');
    const depreciationDisp = depreciationNA
      ? 'NA'
      : (this.cleanStr(f.isfcDepreciationBuildingVal) ? formatRupeesValue(f.isfcDepreciationBuildingVal, '-') : 'NA');

    this.drawNumberedRow('5.1', 'Additional amenities', amenitiesDisp);
    this.drawNumberedRow('5.2', 'Car parking', carParkingDisp);
    this.drawNumberedRow('5.3', 'Depreciation of the building', depreciationDisp);

    // Container 2: Valuation Outcomes & Benchmarks
    const presentValDisp = effectivePresentValAfterDep
      ? formatRupeesValue(effectivePresentValAfterDep, '-')
      : 'NA';
    const totalValDisp = this.formatRupeesWithWords(effectiveSection5TotalValue, 'NA');
    const govtRateDisp = f.isfcGovtRateValueNA
      ? 'NA'
      : (this.cleanStr(f.isfcGovtRateValue) ? formatRupeesValue(f.isfcGovtRateValue, '-') : 'NA');
    const forcedValDisp = this.formatRupeesWithWords(effectiveForcedMarketValue, 'NA');

    this.drawNumberedRow('5.4', 'Present value after depreciation value', presentValDisp, true);
    this.drawNumberedRow('5.5', 'Total value', totalValDisp, true, true);
    this.drawNumberedRow('5.6', 'Value as per Government rates', govtRateDisp);
    this.drawNumberedRow('5.7', `Forced market value (${fPctRaw}% of Total value)`, forcedValDisp, true, true);

    // Container 3: Risk Assessment & Marketability Remarks
    const earlierValued = this.cleanStr(f.isfcEarlierValued, 'No');
    const demolitionRisk = this.cleanStr(f.isfcDemolitionRisk, 'No');
    const salebilityComments = this.resolveCustom(
      f.isfcSalebilityComments || 'Attracts standard marketability',
      f.isfcSalebilityCommentsCustom
    );
    const adverseRemarks = f.isfcAdverseRemarksNA
      ? 'No adverse remarks.'
      : this.cleanStr(f.isfcAdverseRemarks, '-');

    this.drawNumberedRow('5.8', 'Is this property earlier valued by you?', earlierValued);
    this.drawNumberedRow('5.9', 'Is the property under any demolition risk', demolitionRisk);
    this.drawNumberedRow('5.10', 'Comments on salebility', salebilityComments);
    this.drawNumberedRow('5.11', 'Any other adverse remarks', adverseRemarks);

    // ─── SECTION 6: NET MORTGAGABLE VALUATION ────────────────────────────────────
    this.drawSectionHeader('6. NET MORTGAGABLE VALUATION');

    const netMortgagableText = this.buildNetMortgagableValuationText({
      propertyType: typeOfProperty,
      owner: propertyOwner,
      applicant: applicantName,
      address: propertyAddress,
      landArea: effectiveValLandArea || landAreaRaw,
      builtUpArea: effectiveValBuildingArea || effectiveTotalConstructed,
      constructionType,
      ageRaw,
      residualRaw: effectiveResidualRaw,
      stage: stageOfConstruction,
      totalValueNum: effectiveTotalValNum,
      forcedValueNum: this.parseNum(effectiveForcedMarketValue) || Math.round(effectiveTotalValNum * (effectiveFPct / 100)),
      forcedPctRaw: fPctRaw,
      landAmtNum: effectiveLandAmountNum,
      buildingAmtNum: effectivePresentValNum,
    });

    const finalNetMortgagableText = Boolean(f.isfcNetMortgagableValuationEditOn)
      ? this.cleanStr(f.isfcNetMortgagableValuation, netMortgagableText)
      : (netMortgagableText || this.cleanStr(f.isfcNetMortgagableValuation, '-'));

    this.drawRemarksBox('NET MORTGAGABLE VALUATION SUMMARY', finalNetMortgagableText, false);

    // ─── SECTION 7: DECLARATION & SIGN-OFF ───────────────────────────────────────
    this.drawSectionHeader('7. DECLARATION');

    const isDeclarationVerified =
      f.isfcDeclarationVerified !== undefined
        ? Boolean(f.isfcDeclarationVerified)
        : (f.isfcDeclarationTerms !== undefined ? Boolean(f.isfcDeclarationTerms) : true);

    this.drawKeyValueRow([
      {
        label: 'DECLARATION',
        value: isDeclarationVerified
          ? '[X] I verify physical inspection and agree to declaration terms.'
          : '[ ] Declaration verification pending.',
        labelWidth: 165,
        valueWidth: CONTENT_W - 165,
        bold: isDeclarationVerified,
      },
    ]);

    // Standard BankReportBuilder abstract / remarks fields (visible in ISFC UI)
    const userRemarks = this.cleanStr(f.remarks, '');
    const demarcation = this.cleanStr(f.demarcation, '');
    const possession = this.cleanStr(f.possession, '');
    const marketability = this.cleanStr(f.marketability, '');
    const valuationResult = this.cleanStr(f.valuationResult, '');

    if (marketability || valuationResult) {
      this.drawKeyValueRow([
        { label: 'Marketability', value: marketability || '-', labelWidth: 110, valueWidth: halfW - 110 },
        { label: 'Valuation Result', value: valuationResult || '-', labelWidth: 110, valueWidth: halfW - 110 },
      ]);
    }
    if (demarcation || possession) {
      this.drawKeyValueRow([
        { label: 'Demarcation', value: demarcation || '-', labelWidth: 110, valueWidth: halfW - 110 },
        { label: 'Possession', value: possession || '-', labelWidth: 110, valueWidth: halfW - 110 },
      ]);
    }
    if (userRemarks) {
      this.drawKeyValueRow([
        { label: 'Remarks / Observations', value: userRemarks, labelWidth: 165, valueWidth: CONTENT_W - 165 },
      ]);
    }

    const place = this.cleanStr(f.isfcPlace ?? f.place, 'Bhubaneswar');
    const authorizedSignatory = Boolean(f.isfcAuthorizedSignatoryEditOn)
      ? this.cleanStr(f.isfcAuthorizedSignatory, valuerName)
      : this.cleanStr(f.isfcAuthorizedSignatory || valuerName, 'Er. Satyajit Mohanty');

    this.drawKeyValueRow([
      { label: 'Place:', value: place, labelWidth: 80, valueWidth: halfW - 80, bold: true },
      { label: 'Date:', value: formattedDate, labelWidth: 80, valueWidth: halfW - 80, bold: true },
    ]);

    this.advanceCursor(14);
    this.checkPageBreak(130);
    this.drawSignatureBlock([
      { text: `For ${preparedBy}`, bold: true },
      { text: `Authorized Signatory: ${authorizedSignatory}`, bold: true },
      { text: 'Approved Panel Valuer / Chartered Engineer', italic: true, fontSize: FONT_SIZE - 1 },
    ]);
    this.advanceCursor(40);
  }

  private buildNetMortgagableValuationText(params: {
    propertyType: string;
    owner: string;
    applicant: string;
    address: string;
    landArea: string;
    builtUpArea: string;
    constructionType: string;
    ageRaw: string;
    residualRaw: string;
    stage: string;
    totalValueNum: number;
    forcedValueNum: number;
    forcedPctRaw?: string;
    landAmtNum: number;
    buildingAmtNum: number;
  }): string {
    const {
      propertyType,
      owner,
      applicant,
      address,
      landArea,
      builtUpArea,
      constructionType,
      ageRaw,
      residualRaw,
      stage,
      totalValueNum,
      forcedValueNum,
      forcedPctRaw,
      landAmtNum,
      buildingAmtNum,
    } = params;

    const totalValueFormatted =
      totalValueNum > 0 ? `Rs. ${formatIndianCurrency(totalValueNum)}/-` : 'Rs. 0/-';
    const forcedValueFormatted =
      forcedValueNum > 0 ? `Rs. ${formatIndianCurrency(forcedValueNum)}/-` : 'Rs. 0/-';

    let wordsText = '';
    if (totalValueNum > 0) {
      try {
        wordsText = ` (Rupees ${numberToWords(totalValueNum)})`;
      } catch {
        wordsText = '';
      }
    }

    const parts: string[] = [];

    let intro = `The subject property is an immovable asset comprising a ${propertyType || 'School Building'}`;
    if (owner) intro += ` owned by ${owner}`;
    if (applicant && applicant !== owner) intro += ` (Applicant: ${applicant})`;
    if (address) intro += `, located at ${address}`;
    intro += '.';
    parts.push(intro);

    const landAreaDisp = landArea ? formatAreaValue(landArea, 'Sq.ft.', '') : '';
    const builtUpAreaDisp = builtUpArea ? formatAreaValue(builtUpArea, 'Sq.ft.', '') : '';

    if (landAreaDisp && builtUpAreaDisp) {
      parts.push(
        `The property comprises a total land area of ${landAreaDisp} and a total constructed area of ${builtUpAreaDisp}, built with a ${constructionType}.`
      );
    } else if (landAreaDisp) {
      parts.push(
        `The property comprises a total land area of ${landAreaDisp}, built with a ${constructionType}.`
      );
    } else if (builtUpAreaDisp) {
      parts.push(
        `The property comprises a total constructed area of ${builtUpAreaDisp}, built with a ${constructionType}.`
      );
    } else {
      parts.push(`The structure is developed as a ${constructionType}.`);
    }

    const ageStr = ageRaw ? formatYearsValue(ageRaw, '-') : 'N/A';
    const residualStr = residualRaw ? formatYearsValue(residualRaw, '') : '';
    let ageDetails = `The building has an estimated age of ${ageStr}`;
    if (residualStr && residualStr !== 'NA') {
      ageDetails += ` with an estimated residual life of ${residualStr}`;
    }
    ageDetails += ` and is currently at ${stage || '100%'} completion stage.`;
    parts.push(ageDetails);

    let valDetails = `Based on technical verification, physical site inspection, and prevailing localized market conditions, the Net Mortgagable Fair Market Value of the property is assessed at ${totalValueFormatted}${wordsText}`;
    if (landAmtNum > 0 || buildingAmtNum > 0) {
      valDetails += ` [comprising Land Valuation: Rs. ${formatIndianCurrency(landAmtNum)}/- and Net Present Value of Building after depreciation: Rs. ${formatIndianCurrency(buildingAmtNum)}/-]`;
    }
    valDetails += '.';
    parts.push(valDetails);

    parts.push(
      `The Forced / Distress Sale Value is estimated at ${forcedValueFormatted} (calculated at ${forcedPctRaw || '75'}% of fair market value). The property is deemed acceptable security for mortgage financing as per institutional norms.`
    );

    return parts.join(' ');
  }
}

export default PDFISFCRenderer;
