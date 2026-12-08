import {
  PDFBankRenderer,
  CONTENT_W,
  formatEmptyAsDash,
} from '../pdf-bank-renderer';
import { formatIndianCurrency, rupeesInWords } from '../numberToWords';
import {
  formatYearsValue,
  formatAreaValue,
  formatRatePerUnitValue,
  parseSafeFloat,
} from '../bank-input-constraints';

export class PDFSamunnatiFinanceRenderer extends PDFBankRenderer {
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

  private drawSammunatiHeader(title: string) {
    this.drawSectionHeader(title);
  }

  private drawSammunatiRow(num: string, label: string, value: string, boldVal: boolean = false) {
    const numW = 24;
    const labelW = 210;
    const valW = CONTENT_W - numW - labelW;

    this.drawKeyValueRow([
      {
        label: num,
        value: '',
        labelWidth: numW,
        valueWidth: 0,
        labelBold: true,
      },
      {
        label: label,
        value: formatEmptyAsDash(value, true),
        labelWidth: labelW,
        valueWidth: valW,
        labelBold: false,
        bold: boldVal,
      },
    ]);
  }

  async drawContent(): Promise<void> {
    // ══════════════════════════════════════════
    // TOP COVER / HEADER
    // ══════════════════════════════════════════
    this.drawCenteredTitle('ANNEXURE - II', 11, true);
    this.advanceCursor(2);
    this.drawCenteredTitle('VALUATION REPORT', 14, true);
    this.drawCenteredTitle('(SAMUNNATI FINANCIAL INTERMEDIATION & SERVICES PVT. LTD.)', 10, true);
    this.advanceCursor(4);

    const halfW = CONTENT_W / 2;
    this.drawKeyValueRow([
      { label: 'REF. NO.:', value: formatEmptyAsDash(this.getF('refNo', this.projectCode ? `SAM/${this.projectCode}` : '')), labelWidth: 80, valueWidth: halfW - 80, labelBold: true, bold: true },
      { label: 'DATE OF VALUATION:', value: formatEmptyAsDash(this.getF('valuationDate')), labelWidth: 140, valueWidth: halfW - 140, labelBold: true },
    ]);

    this.drawKeyValueRow([
      { label: 'NAME OF CUSTOMER:', value: formatEmptyAsDash(this.getF('customerName')), labelWidth: 140, valueWidth: halfW - 140, labelBold: true, bold: true },
      { label: 'DOCUMENT HOLDER:', value: formatEmptyAsDash(this.getF('docHolderName')), labelWidth: 140, valueWidth: halfW - 140, labelBold: true },
    ]);

    this.drawKeyValueRow([
      { label: 'PROPERTY ADDRESS:', value: formatEmptyAsDash(this.getF('propertyAddressDocs')), labelWidth: 140, valueWidth: CONTENT_W - 140, labelBold: true },
    ]);

    const landArea = parseSafeFloat(this.getF('landAreaVal', '0')) || 0;
    const landRate = parseSafeFloat(this.getF('landRateVal', '0')) || 0;
    const landVal = landArea * landRate;
    const bldArea = parseSafeFloat(this.getF('bldAreaVal', '0')) || 0;
    const bldRate = parseSafeFloat(this.getF('bldRateVal', '0')) || 0;
    const bldVal = bldArea * bldRate;
    const totalValNum = landVal + bldVal;
    const distressPctRaw = String(this.getF('distressPct', '80')).trim();
    const distressPctNum = distressPctRaw === '' ? 0 : (parseSafeFloat(distressPctRaw) || 0);
    const distressPctLabel = distressPctRaw || '0';
    const insurancePctRaw = String(this.getF('insurancePct', '85')).trim();
    const insurancePctNum = insurancePctRaw === '' ? 0 : (parseSafeFloat(insurancePctRaw) || 0);
    const insurancePctLabel = insurancePctRaw || '0';
    const distressValNum = Math.round(totalValNum * (distressPctNum / 100));
    const insuranceValNum = Math.round(totalValNum * (insurancePctNum / 100));

    const totalVal = this.getF('totalPropertyValue') || totalValNum;
    const distressVal = this.getF('forcedSaleValue') || distressValNum;
    this.drawKeyValueRow([
      { label: 'TOTAL MARKET VALUE:', value: `Rs. ${formatIndianCurrency(totalVal)}/-`, labelWidth: 150, valueWidth: halfW - 150, labelBold: true, bold: true },
      { label: 'DISTRESS SALE VALUE:', value: `Rs. ${formatIndianCurrency(distressVal)}/-`, labelWidth: 150, valueWidth: halfW - 150, labelBold: true, bold: true },
    ]);

    this.advanceCursor(5);

    // ══════════════════════════════════════════
    // SECTION 1: GENERAL DETAILS
    // ══════════════════════════════════════════
    this.drawSammunatiHeader('1. GENERAL DETAILS');
    this.drawSammunatiRow('1.1', 'Name of the customer', formatEmptyAsDash(this.getF('customerName')), true);
    this.drawSammunatiRow('1.2', 'Request received from', formatEmptyAsDash(this.getF('requestReceivedFrom', 'Sammunati Financial Intermediation & Services Pvt Ltd')));
    this.drawSammunatiRow('1.3', 'Name of document holder (as per sale deed)', formatEmptyAsDash(this.getF('docHolderName')), true);
    this.drawSammunatiRow('1.4', 'Property address (as per request)', formatEmptyAsDash(this.getF('propertyAddressRequest')));
    this.drawSammunatiRow('1.5', 'Property address (on inspection)', formatEmptyAsDash(this.getF('propertyAddressInspection')));
    this.drawSammunatiRow('1.6', 'Property address (as per docs)', formatEmptyAsDash(this.getF('propertyAddressDocs')));
    this.drawSammunatiRow('1.7', 'Landmark', formatEmptyAsDash(this.getF('landmark')));
    this.drawSammunatiRow('1.8', 'Date of inspection', formatEmptyAsDash(this.getF('inspectionDate')));
    this.drawSammunatiRow('1.9', 'Contact person / Representative met', formatEmptyAsDash(this.getF('contactPersonMet')));

    this.advanceCursor(4);

    // ══════════════════════════════════════════
    // SECTION 2: SURROUNDING LOCALITY & BOUNDARIES
    // ══════════════════════════════════════════
    this.drawSammunatiHeader('2. SURROUNDING LOCALITY & BOUNDARIES');
    this.drawSammunatiRow('2.1', 'Ward no. / Municipal / GP area', formatEmptyAsDash(this.getF('wardNo')));
    this.drawSammunatiRow('2.2', 'Vicinity / Area type', formatEmptyAsDash(this.getF('vicinity')));
    this.drawSammunatiRow('2.3', 'Classification of locality', formatEmptyAsDash(this.getF('classificationOfLocality')));
    this.drawSammunatiRow('2.4', 'Proximity to civic amenities', `Railway Station: ${formatEmptyAsDash(this.getF('proximityRailway'))} | Bus Stop: ${formatEmptyAsDash(this.getF('proximityBus'))} | Hospital: ${formatEmptyAsDash(this.getF('proximityHospital'))}`);
    this.drawSammunatiRow('2.5', 'Condition & width of approach road', formatEmptyAsDash(this.getF('approachRoadCondition')));
    this.drawSammunatiRow('2.6', 'Plot demarcated at site', formatEmptyAsDash(this.getF('plotDemarcated')));
    this.drawSammunatiRow('2.7', 'Property identified through', formatEmptyAsDash(this.getF('propertyIdentifiedThrough')));

    this.advanceCursor(2);
    this.drawSammunatiHeader('Boundaries Schedule');
    const bColW = CONTENT_W / 3;
    this.drawKeyValueRow([
      { label: 'Direction', value: '', labelWidth: bColW, valueWidth: 0, labelBold: true },
      { label: 'As per Sale Deed', value: '', labelWidth: bColW, valueWidth: 0, labelBold: true },
      { label: 'Actual at Site', value: '', labelWidth: bColW, valueWidth: 0, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'East by:', value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundaryEastDeed')), value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundaryEastActual')), value: '', labelWidth: bColW, valueWidth: 0 },
    ]);
    this.drawKeyValueRow([
      { label: 'West by:', value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundaryWestDeed')), value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundaryWestActual')), value: '', labelWidth: bColW, valueWidth: 0 },
    ]);
    this.drawKeyValueRow([
      { label: 'North by:', value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundaryNorthDeed')), value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundaryNorthActual')), value: '', labelWidth: bColW, valueWidth: 0 },
    ]);
    this.drawKeyValueRow([
      { label: 'South by:', value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundarySouthDeed')), value: '', labelWidth: bColW, valueWidth: 0 },
      { label: formatEmptyAsDash(this.getF('boundarySouthActual')), value: '', labelWidth: bColW, valueWidth: 0 },
    ]);

    this.advanceCursor(4);

    // ══════════════════════════════════════════
    // SECTION 3: PROPERTY DETAILS & USAGE
    // ══════════════════════════════════════════
    this.drawSammunatiHeader('3. PROPERTY DETAILS & USAGE');
    this.drawSammunatiRow('3.1', 'Description of property', formatEmptyAsDash(this.getF('propertyDescription')));
    this.drawSammunatiRow('3.2', 'Type of property', formatEmptyAsDash(this.getF('propertyType')));
    this.drawSammunatiRow('3.3', 'Type of usage of entire property', formatEmptyAsDash(this.getF('propertyUsage')));
    this.drawSammunatiRow('3.4', 'Accommodation details', formatEmptyAsDash(this.getF('accommodationDetails')));
    this.drawSammunatiRow('3.5', 'Additional amenities', formatEmptyAsDash(this.getF('additionalAmenities')));
    this.drawSammunatiRow('3.6', 'Area of property (Actual at site)', formatAreaValue(this.getF('actualArea'), 'Sq.ft.', '-'), true);
    this.drawSammunatiRow('3.7', 'Carpet area (approx)', formatAreaValue(this.getF('carpetArea'), 'Sq.ft.', '-'));
    this.drawSammunatiRow('3.8', 'Built up / Saleable area', formatAreaValue(this.getF('builtUpArea'), 'Sq.ft.', '-'));
    this.drawSammunatiRow('3.9', 'Permitted area as per byelaws', formatAreaValue(this.getF('permittedArea'), 'Sq.ft.', '-'));
    this.drawSammunatiRow('3.10', 'Area as per sale agreement / deed', formatAreaValue(this.getF('areaAsPerDeed'), 'Sq.ft.', '-'));
    this.drawSammunatiRow('3.11', 'Adherence to sanction plan', formatEmptyAsDash(this.getF('adherenceSanction')));
    this.drawSammunatiRow('3.12', 'Deviation from sanction plan / byelaws', formatEmptyAsDash(this.getF('deviationDetails')));
    this.drawSammunatiRow('3.13', 'Risk of demolition (Valuer’s view)', formatEmptyAsDash(this.getF('demolitionRisk')));
    this.drawSammunatiRow('3.14', 'Property occupied by', formatEmptyAsDash(this.getF('occupiedBy')));
    this.drawSammunatiRow('3.15', 'If self-occupied, then since when', formatEmptyAsDash(this.getF('occupiedSince')));

    this.advanceCursor(4);

    // ══════════════════════════════════════════
    // SECTION 4: TENURE, LEGAL & SOCIETY DETAILS
    // ══════════════════════════════════════════
    this.drawSammunatiHeader('4. TENURE, LEGAL & SOCIETY DETAILS');
    this.drawSammunatiRow('4.1', 'Land tenure (Freehold / Leasehold)', formatEmptyAsDash(this.getF('landTenure')), true);
    this.drawSammunatiRow('4.2', 'Approvals from Municipal / GP / OC / ULC', formatEmptyAsDash(this.getF('approvalDetails')));
    this.drawSammunatiRow('4.3', 'Name of Co-op Society / Company / FPO', formatEmptyAsDash(this.getF('societyName')));
    this.drawSammunatiRow('4.4', 'Registration No. / CIN of entity', formatEmptyAsDash(this.getF('societyRegNo')));
    this.drawSammunatiRow('4.5', 'No. of shares held & certificate details', formatEmptyAsDash(this.getF('sharesDetails')));
    this.drawSammunatiRow('4.6', 'Maintenance / Outgoes per month', formatEmptyAsDash(this.getF('monthlyOutgoes')));

    this.advanceCursor(4);

    // ══════════════════════════════════════════
    // SECTION 5: STRUCTURAL & SPECIFICATIONS
    // ══════════════════════════════════════════
    this.drawSammunatiHeader('5. STRUCTURAL & CONSTRUCTION DETAILS');
    this.drawSammunatiRow('5.1', 'Type of structure', formatEmptyAsDash(this.getF('structureType')));
    this.drawSammunatiRow('5.2', 'Number of floors / wings', formatEmptyAsDash(this.getF('floorsWings')));
    this.drawSammunatiRow('5.3', 'Flats / units on each floor', formatEmptyAsDash(this.getF('flatsPerFloor')));
    this.drawSammunatiRow('5.4', 'Age of the property / building', formatYearsValue(this.getF('buildingAge'), '-'));
    this.drawSammunatiRow('5.5', 'Estimated future economic life', formatYearsValue(this.getF('futureLife'), '-'));
    this.drawSammunatiRow('5.6', 'Quality of construction (Exterior / Interior)', formatEmptyAsDash(this.getF('constructionQuality')));
    this.drawSammunatiRow('5.7', 'Unit composition & fittings', formatEmptyAsDash(this.getF('unitDetails')));

    this.advanceCursor(4);

    // ══════════════════════════════════════════
    // SECTION 6: VALUATION, COSTING & DECLARATIONS
    // ══════════════════════════════════════════
    this.drawSammunatiHeader('6. VALUATION, COSTING & DECLARATIONS');
    this.drawSammunatiRow('6.1', 'Area considered for valuation', formatAreaValue(this.getF('areaConsidered'), 'Sq.ft.', '-'), true);
    this.drawSammunatiRow('6.2', 'Market prevailing rate in locality', formatEmptyAsDash(this.getF('prevailingMarketRate')));
    this.drawSammunatiRow('6.3', 'Inquiries made from', formatEmptyAsDash(this.getF('inquiriesSource')));

    this.advanceCursor(2);
    this.drawSammunatiHeader('Valuation Computation Breakdown');

    const vColW = CONTENT_W / 4;
    this.drawKeyValueRow([
      { label: 'Component', value: 'Area (Sq.ft.)', labelWidth: vColW, valueWidth: vColW, labelBold: true, bold: true },
      { label: 'Adopted Rate', value: 'Total Value (Rs.)', labelWidth: vColW, valueWidth: vColW, labelBold: true, bold: true },
    ]);

    this.drawKeyValueRow([
      { label: 'Land Component', value: `${landArea} Sq.ft.`, labelWidth: vColW, valueWidth: vColW, bold: true },
      { label: formatRatePerUnitValue(landRate, 'Sq.ft.') || `Rs. ${landRate}/- /Sq.ft.`, value: `Rs. ${formatIndianCurrency(landVal)}/-`, labelWidth: vColW, valueWidth: vColW, bold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'Building Component (after dep.)', value: `${bldArea} Sq.ft.`, labelWidth: vColW, valueWidth: vColW },
      { label: formatRatePerUnitValue(bldRate, 'Sq.ft.') || `Rs. ${bldRate}/- /Sq.ft.`, value: `Rs. ${formatIndianCurrency(bldVal)}/-`, labelWidth: vColW, valueWidth: vColW },
    ]);
    this.drawKeyValueRow([
      { label: 'TOTAL FAIR MARKET VALUE (A + B)', value: `${landArea + bldArea} Sq.ft.`, labelWidth: vColW, valueWidth: vColW, labelBold: true, bold: true },
      { label: '-', value: `Rs. ${formatIndianCurrency(totalValNum)}/-`, labelWidth: vColW, valueWidth: vColW, labelBold: true, bold: true },
    ]);

    this.advanceCursor(3);
    this.drawSammunatiRow('6.4', 'Fair Market Value (in words)', `Rupees ${rupeesInWords(totalValNum)} Only`, true);
    this.drawSammunatiRow('6.5', 'Realizable / Mortgage Value', `Rs. ${formatIndianCurrency(totalValNum)}/-`, true);
    this.drawSammunatiRow('6.6', `Forced / Distress Sale Value (${distressPctLabel}%)`, `Rs. ${formatIndianCurrency(distressValNum)}/- (Rupees ${rupeesInWords(distressValNum)} Only)`, true);
    this.drawSammunatiRow('6.7', `Replacement Value for Insurance (${insurancePctLabel}%)`, `Rs. ${formatIndianCurrency(insuranceValNum)}/-`);

    this.advanceCursor(3);
    this.drawSammunatiHeader('Marketability Assessment');
    this.drawSammunatiRow('6.8', 'Marketability for sale', formatEmptyAsDash(this.getF('marketabilitySale')));
    this.drawSammunatiRow('6.9', 'Marketability for lease / rental', formatEmptyAsDash(this.getF('marketabilityLease')));
    this.drawSammunatiRow('6.10', 'Volatility of property prices', formatEmptyAsDash(this.getF('priceVolatility')));

    this.advanceCursor(3);
    this.drawSammunatiHeader('Disclosure Statement & Valuer Declaration');
    const inspectionDateStr = this.getF('inspectionDate', '');
    const declarations = [
      '1. Statements of facts presented in this report are true and correct to the best of our knowledge.',
      '2. We (valuer) have no direct or indirect interest in the property or transaction.',
      '3. Valuation is independent and compensation is not contingent upon reporting a predetermined value.',
      `4. Site inspection was carried out personally by qualified site engineer${inspectionDateStr ? ` on ${inspectionDateStr}` : ''}.`,
      '5. Title and legal ownership papers must be verified by the lending institution’s legal advocate.',
      '6. Validity of this report is 45 days from the date of issue.',
    ];
    declarations.forEach(dec => {
      this.drawKeyValueRow([
        { label: dec, value: '', labelWidth: CONTENT_W, valueWidth: 0 },
      ]);
    });

    this.advanceCursor(4);
    this.drawKeyValueRow([
      { label: 'PLACE:', value: 'Bhubaneswar, Odisha', labelWidth: 60, valueWidth: halfW - 60, labelBold: true },
      { label: 'DATE:', value: formatEmptyAsDash(this.getF('inspectionDate')), labelWidth: 60, valueWidth: halfW - 60, labelBold: true },
    ]);
    this.drawKeyValueRow([
      { label: 'VALUER:', value: 'S MOHANTY ASSOCIATES (Approved Valuers & Chartered Engineers)', labelWidth: 60, valueWidth: CONTENT_W - 60, labelBold: true, bold: true },
    ]);

    // ══════════════════════════════════════════
    // ATTACHMENT SECTIONS (SECTIONS 7, 8, 9)
    // ══════════════════════════════════════════
    const docs = this.fields.documentImages || this.fields.documents || [];
    if (docs && docs.length > 0) {
      await this.drawDocumentsGallery(docs);
    }

    await this.drawCategorizedMaps(this.fields, { fallbackTitle: 'LOCATION MAP & SKETCH' });

    const photos = this.fields.propertyImages || this.fields.photographs || [];
    if (photos && photos.length > 0) {
      await this.drawPhotoGrid(photos, 'PHOTOGRAPHS');
    }
  }
}
