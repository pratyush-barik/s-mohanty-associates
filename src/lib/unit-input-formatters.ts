import { formatIndianCurrency } from './numberToWords';

/**
 * unit-input-formatters.ts — Report-agnostic decimal input normalization and
 * unit-formatting helpers ('Years', 'Rs. .../-', 'Sq.ft.') shared independently
 * across standalone builders, renderers, and components.
 */

const UNIT_TOKEN_RX = /(?:rs|inr|rupees|sq\.?\s*ft|sqft|sft|sq\.?\s*m|sqm|sq\.?\s*yd|sqyd|rft|yrs|yr|years|year|months|acres|acre|ac|decimals|decimal|dec|guntha|hectares|hectare|per|p\.?\s*a)\.?(?=\s|$|[0-9/,-])/gi;

const stripToPositiveFloat = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  if (str.toUpperCase() === 'NA') return '';
  let cleaned = str.replace(/[^0-9.]/g, '');
  const parts = cleaned.split('.');
  if (parts.length > 2) {
    cleaned = parts[0] + '.' + parts.slice(1).join('');
  }
  return cleaned;
};

const stripToPositiveInt = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  if (str.toUpperCase() === 'NA') return '';
  return str.replace(/[^0-9]/g, '');
};

/**
 * Extracts a clean unsigned decimal string from legacy unit-suffixed/prefixed values
 * such as "Rs. 528/-", "Rs. 1,25,000.50/-", "4 Years", "420 sqft", "0-Years", etc.
 */
export const extractDecimalFromLegacy = (val: string | number | undefined | null): string => {
  if (val === undefined || val === null) return '';
  let str = String(val).trim();
  if (!str || /^n\/?a$/i.test(str) || str === '-' || str === '--') return '';
  str = str
    .replace(/₹|\/-/g, '')
    .replace(UNIT_TOKEN_RX, ' ')
    .replace(/,/g, '')
    .trim();
  const match = str.match(/\d+(?:\.\d*)?|\.\d+/);
  return match ? match[0] : '';
};

/**
 * Normalizes a value strictly to a clean unsigned decimal (or integer) string.
 * Fast-paths already-numeric typing states like "." or "0." so decimal entry stays smooth.
 */
export const toDecimalString = (
  val: string | number | undefined | null,
  allowDecimal: boolean = true
): string => {
  if (val === undefined || val === null) return '';
  const str = String(val).trim();
  if (!str || /^n\/?a$/i.test(str) || str === '-' || str === '--') return '';
  if (allowDecimal) {
    if (/^[0-9]*\.?[0-9]*$/.test(str)) return str;
    return stripToPositiveFloat(extractDecimalFromLegacy(str));
  }
  if (/^[0-9]+$/.test(str)) return str;
  return stripToPositiveInt(extractDecimalFromLegacy(str));
};

const STANDALONE_YEARS_RX = /^\s*[0-9]+(?:\.[0-9]+)?(?:\s*-?\s*(?:years?|yrs?\.?))?\s*$/i;
const STANDALONE_RUPEES_RX = /^\s*(?:(?:rs\.?|inr|₹)\s*)?[0-9,]+(?:\.[0-9]+)?(?:\s*\/-|\s*rupees?)?\s*$/i;
const STANDALONE_RATE_RX = /^\s*(?:(?:rs\.?|inr|₹)\s*)?[0-9,]+(?:\.[0-9]+)?(?:\s*\/-)?(?:\s*(?:per|\/)\s*(?:sq\.?\s*ft\.?|sqft|sft|sq\.?\s*m\.?|sqm|sq\.?\s*yd\.?|sqyd|acre|rft|unit))?\s*$/i;
const STANDALONE_AREA_RX = /^\s*[0-9,]+(?:\.[0-9]+)?(?:\s*(?:sq\.?\s*ft\.?|sqft|sft|sq\.?\s*m\.?|sqm|sq\.?\s*yd\.?|sqyd|rft|acres?|ac\.?|dec\.?|decimals?|guntha))?\s*$/i;

export const formatEmptyAsDash = (val: any, allowNA: boolean = false): string => {
  if (val === undefined || val === null) return '-';
  const str = String(val).trim();
  if (!str || /^-{2,}$/.test(str) || /^-\s*-$/.test(str)) return '-';
  if (/^n\/?a$/i.test(str)) return allowNA ? 'NA' : '-';
  return str;
};

/**
 * Formats an age/life numeric field into "<N> Year" / "<N> Years".
 * Prevents "4 Years Years" on legacy saved records and passes descriptive text through untouched.
 */
export const formatYearsValue = (val: any, fallback: string = '-'): string => {
  if (val === undefined || val === null) return fallback;
  const str = String(val).trim();
  if (!str || str === '-' || str === '--') return fallback;
  if (/^n\/?a$/i.test(str)) return 'NA';
  if (!STANDALONE_YEARS_RX.test(str)) return str;
  const numStr = extractDecimalFromLegacy(str);
  if (!numStr) return fallback;
  const num = parseFloat(numStr);
  if (isNaN(num)) return fallback;
  const cleanNumStr = numStr.endsWith('.') ? numStr.slice(0, -1) : numStr;
  return `${cleanNumStr} ${num === 1 ? 'Year' : 'Years'}`;
};

/**
 * Formats a currency numeric field into "Rs. <IndianFormatted>/-".
 * Prevents "Rs. Rs. ..." on legacy saved values and leaves multi-part formulas untouched.
 */
export const formatRupeesValue = (
  val: any,
  fallback: string = '-',
  suffix: string = '/-'
): string => {
  if (val === undefined || val === null) return fallback;
  const str = String(val).trim();
  if (!str || str === '-' || str === '--') return fallback;
  if (/^n\/?a$/i.test(str)) return 'NA';
  if (!STANDALONE_RUPEES_RX.test(str)) return str;
  const numStr = extractDecimalFromLegacy(str);
  if (!numStr) return fallback;
  const num = parseFloat(numStr);
  if (isNaN(num)) return fallback;
  return `Rs. ${formatIndianCurrency(num)}${suffix}`;
};

/**
 * Formats a rate-per-unit numeric field into "Rs. <IndianFormatted>/- per <unit>".
 */
export const formatRatePerUnitValue = (
  val: any,
  unit: string = 'Sq.ft.',
  fallback: string = '-'
): string => {
  if (val === undefined || val === null) return fallback;
  const str = String(val).trim();
  if (!str || str === '-' || str === '--') return fallback;
  if (/^n\/?a$/i.test(str)) return 'NA';
  if (!STANDALONE_RATE_RX.test(str)) return str;
  const numStr = extractDecimalFromLegacy(str);
  if (!numStr) return fallback;
  const num = parseFloat(numStr);
  if (isNaN(num)) return fallback;
  const cleanUnit = /^sqft$|^sft$/i.test(unit.trim()) ? 'Sq.ft.' : unit;
  return cleanUnit ? `Rs. ${formatIndianCurrency(num)}/- per ${cleanUnit}` : `Rs. ${formatIndianCurrency(num)}/-`;
};

/**
 * Formats an area numeric field into "<N> <unit>".
 * Prevents duplicate "420 sqft Sq.ft." on legacy saved records.
 */
export const formatAreaValue = (
  val: any,
  unit: string = 'Sq.ft.',
  fallback: string = '-'
): string => {
  if (val === undefined || val === null) return fallback;
  const str = String(val).trim();
  if (!str || str === '-' || str === '--') return fallback;
  if (/^n\/?a$/i.test(str)) return 'NA';
  if (!STANDALONE_AREA_RX.test(str)) return str;
  const numStr = extractDecimalFromLegacy(str);
  if (!numStr) return fallback;
  const cleanNumStr = numStr.endsWith('.') ? numStr.slice(0, -1) : numStr;
  const cleanUnit = /^sqft$|^sft$/i.test(unit.trim()) ? 'Sq.ft.' : unit;
  return cleanUnit ? `${cleanNumStr} ${cleanUnit}` : cleanNumStr;
};
