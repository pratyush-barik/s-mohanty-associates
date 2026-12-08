/**
 * pdf-bank-renderer.ts — Base PDF renderer for all Bank/FIS valuation reports.
 *
 * Extends PDFGeneralRenderer to inherit:
 * - Form XObject letterhead background watermark
 * - Standard typography (Times-Roman: 14pt Titles/Headers, 12pt Tables/Body, 10pt Captions)
 * - Standard margins (MARGIN_T = 108, MARGIN_B = 80, MARGIN_L = 54, MARGIN_R = 54)
 * - Transparent color palette (#DBE6F0 soft blue, #DDE9F6 ice blue, #FEF9E7 soft golden-yellow at 50% opacity)
 *
 * Subclasses (e.g. PDFAdityaBirlaMLAPRenderer, SBI, HDFC) can inherit or override
 * individual sections, tables, or custom bank formats.
 */

import { rgb } from 'pdf-lib';
import { formatEmptyAsDash } from './unit-input-formatters';
import { DEFAULT_VALUER_SIGNATURE, DEFAULT_VALUER_STAMP } from '@/lib/valuer-defaults';
import {
  PDFGeneralRenderer,
  PAGE_W,
  PAGE_H,
  MARGIN_T,
  MARGIN_B,
  MARGIN_L,
  MARGIN_R,
  CONTENT_W,
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
  FONT_SIZE_SMALL,
  FONT_SIZE_CAPTION,
  FONT_SIZE_TABLE,
  FONT_SIZE_TABLE_COMPACT,
  LINE_HEIGHT,
  BORDER_W,
  CELL_PAD_X,
  CELL_PAD_Y,
  LBL_BG,
  OPT_BG,
  VAL_BG,
  BG_OPACITY,
  hexToRgb,
  DrawTextOptions,
  convertToJpgBytes,
  fetchBytes,
  formatReportDate,
} from './pdf-general-renderer';

export const FONT_SIZE_TABLE_BANK = FONT_SIZE_TABLE;
export const FONT_SIZE_TABLE_BANK_COMPACT = FONT_SIZE_TABLE_COMPACT;

export const DEFAULT_LETTERHEAD_PATH = PDFGeneralRenderer.DEFAULT_LETTERHEAD_PATH;
export const fetchDefaultLetterhead = PDFGeneralRenderer.fetchDefaultLetterhead;

export {
  convertToJpgBytes,
  fetchBytes,
  formatReportDate,
  PAGE_W,
  PAGE_H,
  MARGIN_T,
  MARGIN_B,
  MARGIN_L,
  MARGIN_R,
  CONTENT_W,
  FONT_SIZE,
  FONT_SIZE_HEADER,
  FONT_SIZE_TITLE,
  FONT_SIZE_SMALL,
  FONT_SIZE_CAPTION,
  FONT_SIZE_TABLE,
  FONT_SIZE_TABLE_COMPACT,
  LINE_HEIGHT,
  BORDER_W,
  CELL_PAD_X,
  CELL_PAD_Y,
  LBL_BG,
  OPT_BG,
  VAL_BG,
  BG_OPACITY,
  hexToRgb,
  PDFGeneralRenderer,
};

/**
 * Standard field resolver for bank renderers.
 * Performs direct field lookup without alias chains, honoring strict 1-to-1
 * derivation where the dedicated Bank UI is the sole translator of prefill data.
 */
export function resolveField(fields: any, key: string, defaultVal: any = ''): any {
  if (!fields) return defaultVal === '-' ? '-' : defaultVal;
  const val = fields[key];
  if (val !== undefined && val !== null) {
    const str = String(val).trim();
    if (str.length > 0) {
      // Prevent accidental double dashes when user or saved data already contains '-' / '--'
      if (/^-{2,}$/.test(str) || /^-\s*-$/.test(str)) return '-';
      return val;
    }
  }
  return defaultVal;
}

export { formatEmptyAsDash };

export class PDFBankRenderer extends PDFGeneralRenderer {
  protected override readonly defaultImageTrailingSpace: number = 0;
  public lastRowHadHiddenBottom: boolean = false;

  // ── Signature & Stamp images (shared across all bank renderers) ──
  protected valuerSigImg: any = null;
  protected valuerStampImg: any = null;
  protected managerSigImg: any = null;
  protected managerStampImg: any = null;

  override async init(letterheadBytes?: Uint8Array | null): Promise<void> {
    await super.init(letterheadBytes);
    const f = (this as any).fields || (this as any).reportFields || {};
    await this.embedSignatureStampImages(f);
  }

  /**
   * Embed valuer & manager signature+stamp images from report fields.
   * Call this in each sub-renderer's init() after super.init().
   * Uses generic field keys; sub-renderers can pass bank-specific keys.
   */
  async embedSignatureStampImages(
    fields: any,
    opts?: {
      valuerSigKey?: string;
      valuerStampKey?: string;
      valuerIncludeKey?: string;
      managerSigKey?: string;
      managerStampKey?: string;
      managerIncludeKey?: string;
    }
  ): Promise<void> {
    const f = fields || {};
    const o = opts || {};
    const valuerSigKey = o.valuerSigKey || 'valuerSignatureImage';
    const valuerStampKey = o.valuerStampKey || 'valuerStampImage';
    const valuerIncludeKey = o.valuerIncludeKey || 'includeSignatureStamp';
    const managerSigKey = o.managerSigKey || 'managerSignatureImage';
    const managerStampKey = o.managerStampKey || 'managerStampImage';
    const managerIncludeKey = o.managerIncludeKey || 'includeManagerSignatureStamp';

    if (f[valuerIncludeKey] !== false && f.includeSignatureStamp !== false) {
      try {
        const sigSrc = f[valuerSigKey]
          || f.signatureImage
          || f.valuerSignatureImage
          || f.signoffSignature
          || DEFAULT_VALUER_SIGNATURE;
        const sigBytes = await fetchBytes(sigSrc);
        if (sigBytes) this.valuerSigImg = await this.embedImgSafe(sigBytes);
      } catch (e) { console.warn('Failed to embed valuer signature:', e); }

      try {
        const stampSrc = f[valuerStampKey]
          || f.stampImage
          || f.valuerStampImage
          || f.officialSeal
          || DEFAULT_VALUER_STAMP;
        const stampBytes = await fetchBytes(stampSrc);
        if (stampBytes) this.valuerStampImg = await this.embedImgSafe(stampBytes);
      } catch (e) { console.warn('Failed to embed valuer stamp:', e); }
    }

    if (f[managerIncludeKey] !== false && f.includeManagerSignatureStamp !== false) {
      try {
        const mgrSigSrc = f[managerSigKey]
          || f.managerSignatureImage
          || f.bankManagerSignature
          || f[valuerSigKey]
          || f.signatureImage
          || DEFAULT_VALUER_SIGNATURE;
        const mgrSigBytes = await fetchBytes(mgrSigSrc);
        if (mgrSigBytes) this.managerSigImg = await this.embedImgSafe(mgrSigBytes);
      } catch (e) { console.warn('Failed to embed manager signature:', e); }

      try {
        const mgrStampSrc = f[managerStampKey]
          || f.managerStampImage
          || f.bankManagerStamp
          || f[valuerStampKey]
          || f.stampImage
          || DEFAULT_VALUER_STAMP;
        const mgrStampBytes = await fetchBytes(mgrStampSrc);
        if (mgrStampBytes) this.managerStampImg = await this.embedImgSafe(mgrStampBytes);
      } catch (e) { console.warn('Failed to embed manager stamp:', e); }
    }
  }

  override drawSignatureBlock(lines: { text: string; bold?: boolean; italic?: boolean; fontSize?: number }[]): void {
    const sigBlockW = 160;
    const sigBlockX = MARGIN_L + CONTENT_W - sigBlockW;
    const sigTopY = this.cursorY + 20;

    super.drawSignatureBlock(lines);

    if (this.valuerSigImg || this.valuerStampImg) {
      this.drawSignatureAndStamp(sigBlockX, sigBlockW, sigTopY, sigTopY + 28, 100, 29, 60, 60, false);
    }
  }

  /**
   * Draw valuer signature (above "Signature" text) and stamp (below the name/seal text).
   * Reusable across all bank renderers for sign-off blocks.
   *
   * @param sigBlockX - Left x of the signature block
   * @param sigBlockW - Width of the signature block
   * @param sigTextTopY - Top Y of the "Signature" text (signature drawn above it)
   * @param stampTopY - Top Y of the name/seal text (stamp drawn 18pt below it)
   * @param sigW - Signature image width
   * @param sigH - Signature image height
   * @param stampW - Stamp image width
   * @param stampH - Stamp image height
   * @param useManager - If true, use manager images instead of valuer images
   */
  drawSignatureAndStamp(
    sigBlockX: number,
    sigBlockW: number,
    sigTextTopY: number,
    stampTopY: number,
    sigW = 100,
    sigH = 29,
    stampW = 60,
    stampH = 60,
    useManager = false
  ): void {
    const sigImg = useManager ? this.managerSigImg : this.valuerSigImg;
    const stampImg = useManager ? this.managerStampImg : this.valuerStampImg;

    if (sigImg) {
      const sigX = sigBlockX + (sigBlockW - sigW) / 2;
      const pY = this.pdfY(sigTextTopY) + 2;
      this.page.drawImage(sigImg, { x: sigX, y: pY, width: sigW, height: sigH });
    }

    if (stampImg) {
      const stampX = sigBlockX + (sigBlockW - stampW) / 2;
      const pY = this.pdfY(stampTopY + 18) - stampH;
      this.page.drawImage(stampImg, { x: stampX, y: pY, width: stampW, height: stampH });
    }
  }

  /**
   * Helper method on renderer instances for clean, direct field retrieval.
   */
  public resolveField(fields: any, key: string, defaultVal: any = ''): any {
    return resolveField(fields, key, defaultVal);
  }

  /**
   * Universal continuous text drawer with justified alignment for multi-line paragraphs,
   * narrative remarks, declarations, methodology statements, and notes.
   */
  override drawWrappedTextAt(
    text: string,
    x: number,
    topY: number,
    maxWidth: number,
    opts?: DrawTextOptions & { textColor?: string }
  ): number {
    const effectiveOpts: DrawTextOptions & { textColor?: string } = {
      ...opts,
      align: opts?.align ?? 'justify',
    };
    return super.drawWrappedTextAt(text, x, topY, maxWidth, effectiveOpts);
  }

  /**
   * Draw the top Main Title Banner (e.g. "Aditya Birla Capital Ltd (MLAP)")
   */
  drawMainHeader(title: string): void {
    this.checkPageBreak(30);
    const h = 24;
    const y = this.pdfY(this.cursorY);

    this.page.drawRectangle({
      x: MARGIN_L,
      y: y - h,
      width: CONTENT_W,
      height: h,
      color: hexToRgb(LBL_BG),
      opacity: BG_OPACITY,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    const font = this.fontBold;
    const text = this.sanitizeText(title);
    const tw = font.widthOfTextAtSize(text, FONT_SIZE_TITLE);
    this.page.drawText(text, {
      x: MARGIN_L + (CONTENT_W - tw) / 2,
      y: y - h + 6.5,
      size: FONT_SIZE_TITLE,
      font,
      color: rgb(0, 0, 0),
    });

    this.cursorY += h;
  }

  /**
   * Draw a Section Header Banner (e.g. "BASIC DETAILS", "LOCATION DETAILS")
   * Includes automated section spacing and page-break lookahead protection.
   */
  drawSectionHeader(title: string, addSpaceBefore = true, preserveCase = false): void {
    if (addSpaceBefore && this.cursorY > 10) {
      this.cursorY += 10;
    }

    const rawLines = title.split('\n');
    const h = 20 + (rawLines.length - 1) * 14;

    // Require enough height for section header + at least 2 rows of content (prevents orphan headers)
    this.checkPageBreak(70 + (rawLines.length - 1) * 14);

    const y = this.pdfY(this.cursorY);

    this.page.drawRectangle({
      x: MARGIN_L,
      y: y - h,
      width: CONTENT_W,
      height: h,
      color: hexToRgb(OPT_BG),
      opacity: BG_OPACITY,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    const font = this.fontBold;
    for (let i = 0; i < rawLines.length; i++) {
      const text = preserveCase ? this.sanitizeText(rawLines[i]) : this.sanitizeText(rawLines[i]).toUpperCase();
      const tw = font.widthOfTextAtSize(text, FONT_SIZE_HEADER);
      const lineY = y - 14.5 - (i * 14);
      this.page.drawText(text, {
        x: MARGIN_L + (CONTENT_W - tw) / 2,
        y: lineY,
        size: FONT_SIZE_HEADER,
        font,
        color: rgb(0, 0, 0),
      });
    }

    this.cursorY += h;
  }  /**
   * Draw a multi-column key-value row (2-col, 4-col, or N-col)
   * Automatically normalizes column widths to strictly equal CONTENT_W.
   * Labels have 50% opacity soft blue (#DBE6F0), values are transparent (or golden-yellow if highlighted).
   */
  drawKeyValueRow(cols: { label: string; value: string; labelWidth?: number; valueWidth?: number; highlight?: boolean; bold?: boolean; labelBold?: boolean; valueBold?: boolean; labelAlign?: 'left' | 'justify'; valueAlign?: 'left' | 'justify'; hideTop?: boolean; hideBottom?: boolean }[]): void {
    const fontSize = FONT_SIZE;
    const pad = 3;

    // Auto-calculate or normalize widths to match CONTENT_W exactly
    let processedCols: { label: string; value: string; labelWidth: number; valueWidth: number; highlight?: boolean; bold?: boolean; labelBold?: boolean; valueBold?: boolean; labelAlign?: 'left' | 'justify'; valueAlign?: 'left' | 'justify'; hideTop?: boolean; hideBottom?: boolean }[] = [];
    const hasExplicitWidths = cols.every(c => c.labelWidth !== undefined && c.valueWidth !== undefined);

    if (!hasExplicitWidths) {
      if (cols.length === 1) {
        const lW = 140;
        processedCols = [{ ...cols[0], labelWidth: lW, valueWidth: CONTENT_W - lW }];
      } else if (cols.length === 2) {
        const lW = 110;
        const vW = (CONTENT_W - lW * 2) / 2;
        processedCols = [
          { ...cols[0], labelWidth: lW, valueWidth: vW },
          { ...cols[1], labelWidth: lW, valueWidth: vW },
        ];
      } else {
        const cellW = CONTENT_W / (cols.length * 2);
        processedCols = cols.map(c => ({ ...c, labelWidth: cellW, valueWidth: cellW }));
      }
    } else {
      const totalW = cols.reduce((s, c) => s + (c.labelWidth || 0) + (c.valueWidth || 0), 0);
      if (Math.abs(totalW - CONTENT_W) > 0.01 && totalW > 0) {
        const scale = CONTENT_W / totalW;
        processedCols = cols.map(c => ({
          ...c,
          labelWidth: (c.labelWidth || 0) * scale,
          valueWidth: (c.valueWidth || 0) * scale,
        }));
      } else {
        processedCols = cols as any;
      }
    }

    // Guard against double dashes when '-' is already entered or combined with fallback
    const cleanDash = (s: string) => {
      const t = String(s ?? '').trim();
      if (/^-{2,}$/.test(t) || /^(?:-\s+)+-$/.test(t)) return '-';
      return String(s ?? '').replace(/Rs\.\s*-{2,}/g, 'Rs. -');
    };
    processedCols = processedCols.map(c => ({
      ...c,
      label: c.label ? cleanDash(c.label) : c.label,
      value: c.value ? cleanDash(c.value) : c.value,
    }));

    // Measure max lines needed
    let maxLines = 1;
    const colWrapped: { labelLines: string[]; valueLines: string[] }[] = [];

    for (const c of processedCols) {
      const lLines = this.wrapText(c.label, c.labelWidth - pad * 2, fontSize, c.labelBold !== undefined ? c.labelBold : true);
      const vLines = this.wrapText(c.value, c.valueWidth - pad * 2, fontSize, c.valueBold !== undefined ? c.valueBold : !!(c.highlight || c.bold));
      maxLines = Math.max(maxLines, lLines.length, vLines.length);
      colWrapped.push({ labelLines: lLines, valueLines: vLines });
    }

    const rowH = Math.max(18, maxLines * fontSize * LINE_HEIGHT + pad * 2);
    
    // Handle page breaks specifically for table borders
    if (this.availableHeight < rowH) {
      if (this.lastRowHadHiddenBottom) {
        // Draw closing bottom line on current page
        const yBottom = this.pdfY(this.cursorY);
        this.page.drawLine({ start: { x: MARGIN_L, y: yBottom }, end: { x: MARGIN_L + CONTENT_W, y: yBottom }, thickness: BORDER_W, color: rgb(0, 0, 0) });
      }
      
      this.addPage();
      
      // Force top borders on the new page
      for (const c of processedCols) {
        c.hideTop = false;
      }
    } else {
      this.checkPageBreak(rowH);
    }

    const y = this.pdfY(this.cursorY);
    let curX = MARGIN_L;

    for (let i = 0; i < processedCols.length; i++) {
      const c = processedCols[i];
      const cw = colWrapped[i];

      // Draw Label Cell (with 50% opacity soft blue background)
      this.page.drawRectangle({
        x: curX,
        y: y - rowH,
        width: c.labelWidth,
        height: rowH,
        color: hexToRgb(LBL_BG),
        opacity: BG_OPACITY,
      });
      // Borders
      if (!c.hideTop) this.page.drawLine({ start: { x: curX, y: y }, end: { x: curX + c.labelWidth, y: y }, thickness: BORDER_W, color: rgb(0,0,0) });
      if (!c.hideBottom) this.page.drawLine({ start: { x: curX, y: y - rowH }, end: { x: curX + c.labelWidth, y: y - rowH }, thickness: BORDER_W, color: rgb(0,0,0) });
      this.page.drawLine({ start: { x: curX, y: y }, end: { x: curX, y: y - rowH }, thickness: BORDER_W, color: rgb(0,0,0) });
      this.page.drawLine({ start: { x: curX + c.labelWidth, y: y }, end: { x: curX + c.labelWidth, y: y - rowH }, thickness: BORDER_W, color: rgb(0,0,0) });

      const lBold = c.labelBold !== undefined ? c.labelBold : true;
      const shouldJustifyLabel = (c.labelAlign === 'justify' || (c.valueWidth === 0 && c.labelAlign !== 'left')) && cw.labelLines.length > 1;
      if (shouldJustifyLabel) {
        this.drawWrappedTextAt(c.label, curX + pad, this.cursorY + pad, c.labelWidth - pad * 2, {
          fontSize,
          bold: lBold,
          align: 'justify',
        });
      } else {
        let lineY = y - pad - fontSize * 0.85;
        for (const line of cw.labelLines) {
          this.page.drawText(line, {
            x: curX + pad,
            y: lineY,
            size: fontSize,
            font: this.fontBold,
            color: rgb(0, 0, 0),
          });
          lineY -= fontSize * LINE_HEIGHT;
        }
      }
      curX += c.labelWidth;

      // Draw Value Cell (with 50% opacity yellow highlight or transparent)
      if (c.valueWidth > 0) {
        if (c.highlight) {
          this.page.drawRectangle({
            x: curX,
            y: y - rowH,
            width: c.valueWidth,
            height: rowH,
            color: hexToRgb(VAL_BG),
            opacity: BG_OPACITY,
          });
        }
        if (!c.hideTop) this.page.drawLine({ start: { x: curX, y: y }, end: { x: curX + c.valueWidth, y: y }, thickness: BORDER_W, color: rgb(0,0,0) });
        if (!c.hideBottom) this.page.drawLine({ start: { x: curX, y: y - rowH }, end: { x: curX + c.valueWidth, y: y - rowH }, thickness: BORDER_W, color: rgb(0,0,0) });
        this.page.drawLine({ start: { x: curX, y: y }, end: { x: curX, y: y - rowH }, thickness: BORDER_W, color: rgb(0,0,0) });
        this.page.drawLine({ start: { x: curX + c.valueWidth, y: y }, end: { x: curX + c.valueWidth, y: y - rowH }, thickness: BORDER_W, color: rgb(0,0,0) });
      }

      const vBold = c.valueBold !== undefined ? c.valueBold : !!(c.highlight || c.bold);
      const isCheckboxValue = /^\s*\[(?:X|\s)\]/i.test(c.value || '');
      const shouldJustifyValue =
        c.valueWidth > 0 &&
        (c.valueAlign === 'justify' || (c.valueAlign !== 'left' && cw.valueLines.length > 1 && !isCheckboxValue));
      if (shouldJustifyValue) {
        this.drawWrappedTextAt(c.value, curX + pad, this.cursorY + pad, c.valueWidth - pad * 2, {
          fontSize,
          bold: vBold,
          align: 'justify',
        });
      } else {
        let lineY = y - pad - fontSize * 0.85;
        for (const line of cw.valueLines) {
          this.page.drawText(line, {
            x: curX + pad,
            y: lineY,
            size: fontSize,
            font: vBold ? this.fontBold : this.fontRegular,
            color: rgb(0, 0, 0),
          });
          lineY -= fontSize * LINE_HEIGHT;
        }
      }
      curX += c.valueWidth;
    }

    // Auto-draw signature & stamp if row contains an authorized signatory block
    if (this.valuerSigImg || this.valuerStampImg) {
      for (let i = 0; i < processedCols.length; i++) {
        const c = processedCols[i];
        const valMatch = /(authorized\s+signatory|name\s+of\s+valuer\s+&\s+stamp|for\s+seal\s+with\s+signature)/i.test(c.value || '');
        const lblMatch = /(authorized\s+signatory|name\s+of\s+valuer\s+&\s+stamp)/i.test(c.label || '');
        if (valMatch || lblMatch) {
          let blockX = MARGIN_L;
          for (let j = 0; j < i; j++) {
            blockX += processedCols[j].labelWidth + processedCols[j].valueWidth;
          }
          let blockW = c.valueWidth;
          if (valMatch) {
            blockX += c.labelWidth;
            blockW = c.valueWidth;
          } else {
            blockW = c.labelWidth;
          }
          if (blockW > 40) {
            this.drawSignatureAndStamp(blockX, blockW, this.cursorY, this.cursorY + rowH - 6, 95, 27, 55, 55, false);
          }
        }
      }
    }

    this.cursorY += rowH;
    this.lastRowHadHiddenBottom = processedCols.some(c => c.hideBottom);
  }

  /**
   * Draw a Generic Data Table with transparent background headers and highlighted/label columns/rows
   * Automatically normalizes colWidths so table width strictly matches CONTENT_W.
   */
  drawTable(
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
    // Smart table font size: Font 12 for standard (<=3 cols), Font 10 for compact (>=4 cols or narrow columns)
    const fontSize = customFontSize || (colWidths.length >= 4 || colWidths.some(w => w < 85) ? FONT_SIZE_TABLE_BANK_COMPACT : FONT_SIZE_TABLE_BANK);
    const pad = 3;

    // Normalize colWidths so sum strictly equals CONTENT_W
    const totalW = colWidths.reduce((a, b) => a + b, 0);
    const normalizedColWidths = (Math.abs(totalW - CONTENT_W) > 0.01 && totalW > 0)
      ? colWidths.map(w => (w / totalW) * CONTENT_W)
      : colWidths;

    let y = this.pdfY(this.cursorY);
    let curX = MARGIN_L;

    // 1. Draw Table Header (skip entirely when no headers provided)
    if (headers.length > 0) {
      let headerMaxLines = 1;
      const headerWrapped = headers.map((h, i) => {
        const lines = this.wrapText(h, normalizedColWidths[i] - pad * 2, fontSize, true);
        headerMaxLines = Math.max(headerMaxLines, lines.length);
        return lines;
      });
  
      const headerH = Math.max(18, headerMaxLines * fontSize * LINE_HEIGHT + pad * 2);
      // Lookahead: ensure space for table header + at least 2 rows of content
      this.checkPageBreak(headerH + (rows.length > 0 ? (rows.length >= 2 ? 45 : 22) : 0));
  
      y = this.pdfY(this.cursorY);
      curX = MARGIN_L;
  
      for (let i = 0; i < headers.length; i++) {
        this.page.drawRectangle({
          x: curX,
          y: y - headerH,
          width: normalizedColWidths[i],
          height: headerH,
          color: hexToRgb(OPT_BG),
          opacity: BG_OPACITY,
          borderColor: rgb(0, 0, 0),
          borderWidth: BORDER_W,
        });
  
        const align = headerAligns[i] || (colAligns[i] === 'justify' ? 'left' : colAligns[i]) || 'left';
        let lineY = y - pad - fontSize * 0.85;
        for (const line of headerWrapped[i]) {
          const lineW = this.fontBold.widthOfTextAtSize(line, fontSize);
          let lineX = curX + pad;
          if (align === 'center') {
            lineX = curX + (normalizedColWidths[i] - lineW) / 2;
          } else if (align === 'right') {
            lineX = curX + normalizedColWidths[i] - pad - lineW;
          }
          this.page.drawText(line, {
            x: lineX,
            y: lineY,
            size: fontSize,
            font: this.fontBold,
            color: rgb(0, 0, 0),
          });
          lineY -= fontSize * LINE_HEIGHT;
        }
        curX += normalizedColWidths[i];
      }
      this.cursorY += headerH;
    }

    // 2. Draw Data Rows
    for (let rIdx = 0; rIdx < rows.length; rIdx++) {
      const row = rows[rIdx];
      let rowMaxLines = 1;
      const rowWrapped = row.map((cell, i) => {
        const rawText = String(cell ?? '');
        const trimmedRaw = rawText.trim();
        const text = (/^-{2,}$/.test(trimmedRaw) || /^(?:-\s+)+-$/.test(trimmedRaw))
          ? '-'
          : rawText.replace(/Rs\.\s*-{2,}/g, 'Rs. -');
        const isCellBold = boldCells.some(c => c.r === rIdx && c.c === i);
        const isBold = isCellBold || highlightedCols.includes(i) || labelCols.includes(i) || boldCols.includes(i);
        const lines = this.wrapText(text, (normalizedColWidths[i] || 50) - pad * 2, fontSize, isBold);
        rowMaxLines = Math.max(rowMaxLines, lines.length);
        return lines;
      });

      const rowH = Math.max(16, rowMaxLines * fontSize * LINE_HEIGHT + pad * 2);
      this.checkPageBreak(rowH);

      y = this.pdfY(this.cursorY);
      curX = MARGIN_L;

      for (let i = 0; i < row.length; i++) {
        const isCellHighlight = highlightedCells.some(c => c.r === rIdx && c.c === i);
        const isCellBold = boldCells.some(c => c.r === rIdx && c.c === i);
        const isHighlight = isCellHighlight || highlightedCols.includes(i);
        const isLabel = labelCols.includes(i);
        const w = normalizedColWidths[i] || 50;
        if (isCellHighlight || isLabel) {
          this.page.drawRectangle({
            x: curX,
            y: y - rowH,
            width: w,
            height: rowH,
            color: hexToRgb(LBL_BG), // Uses default blue bg matching headers
            opacity: BG_OPACITY,
            borderColor: rgb(0, 0, 0),
            borderWidth: BORDER_W,
          });
        } else if (isHighlight) {
          this.page.drawRectangle({
            x: curX,
            y: y - rowH,
            width: w,
            height: rowH,
            color: hexToRgb(VAL_BG),
            opacity: BG_OPACITY,
            borderColor: rgb(0, 0, 0),
            borderWidth: BORDER_W,
          });
        } else {
          this.page.drawRectangle({
            x: curX,
            y: y - rowH,
            width: w,
            height: rowH,
            borderColor: rgb(0, 0, 0),
            borderWidth: BORDER_W,
          });
        }

        const align = colAligns[i] || 'left';
        const cellText = String(row[i] ?? '');
        const isCellBoldVal = isCellBold || isCellHighlight || isHighlight || isLabel || boldCols.includes(i);
        const baseCellFont = isCellBoldVal ? this.fontBold : this.fontRegular;
        const hasCheckboxMarkers = cellText.includes('[X] ') || cellText.includes('[ ] ');
        const shouldJustifyCell =
          !hasCheckboxMarkers &&
          (align === 'justify' || (align === 'left' && w >= 150 && rowWrapped[i].length > 1 && cellText.length > 65));

        if (shouldJustifyCell) {
          this.drawWrappedTextAt(cellText, curX + pad, this.cursorY + pad, w - pad * 2, {
            fontSize,
            bold: isCellBoldVal,
            align: 'justify',
          });
        } else {
          let lineY = y - pad - fontSize * 0.85;
          for (const line of rowWrapped[i]) {
            let currentCellFont = baseCellFont;
            // Check for checkbox markers to dynamically bold/unbold
            if (line.includes('[X] ')) {
              currentCellFont = this.fontBold;
            } else if (line.includes('[ ] ')) {
              currentCellFont = this.fontRegular;
            }

            const lineW = currentCellFont.widthOfTextAtSize(line, fontSize);
            let lineX = curX + pad;
            if (align === 'center') {
              lineX = curX + (w - lineW) / 2;
            } else if (align === 'right') {
              lineX = curX + w - pad - lineW;
            }
            this.page.drawText(line, {
              x: lineX,
              y: lineY,
              size: fontSize,
              font: currentCellFont,
              color: rgb(0, 0, 0),
            });
            lineY -= fontSize * LINE_HEIGHT;
          }
        }
        curX += w;
      }

      this.cursorY += rowH;
    }
  }

  /**
   * Draw a generic data table with compact/standard bank font size.
   */
  override drawDataTable(headers: string[], rows: string[][], customFontSize?: number): void {
    const fontSize = customFontSize || (headers.length >= 4 ? FONT_SIZE_TABLE_BANK_COMPACT : FONT_SIZE_TABLE_BANK);
    super.drawDataTable(headers, rows, fontSize);
  }

  /**
   * Draw a full-width Remarks / Narrative box
   */
  drawRemarksBox(label: string, text: string, addSpaceBefore = true): void {
    if (addSpaceBefore && this.cursorY > 10) {
      this.cursorY += 10;
    }

    const fontSize = FONT_SIZE;
    const pad = 4;
    const lines = this.wrapText(text || 'N/A', CONTENT_W - pad * 2, fontSize, false);
    const textH = lines.length * fontSize * LINE_HEIGHT;
    const totalH = textH + 20 + pad * 2;

    this.checkPageBreak(totalH);
    const y = this.pdfY(this.cursorY);

    this.page.drawRectangle({
      x: MARGIN_L,
      y: y - totalH,
      width: CONTENT_W,
      height: totalH,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    // Label banner (50% opacity soft blue)
    this.page.drawRectangle({
      x: MARGIN_L,
      y: y - 18,
      width: CONTENT_W,
      height: 18,
      color: hexToRgb(OPT_BG),
      opacity: BG_OPACITY,
      borderColor: rgb(0, 0, 0),
      borderWidth: BORDER_W,
    });

    this.page.drawText(label, {
      x: MARGIN_L + pad,
      y: y - pad - fontSize * 0.85,
      size: fontSize,
      font: this.fontBold,
      color: rgb(0, 0, 0),
    });

    // Remarks Body (with justified alignment)
    this.drawWrappedTextAt(text || 'N/A', MARGIN_L + pad, this.cursorY + 18 + pad, CONTENT_W - pad * 2, {
      fontSize, align: 'justify',
    });

    this.cursorY += totalH;
  }

  /**
   * Draw a 2-column Photograph Grid with dynamic user labels
   */
  async drawPhotoGrid(
    photos: (string | Uint8Array | { bytes?: Uint8Array; url?: string; label?: string; caption?: string; name?: string })[],
    title: string = 'PHOTOGRAPHS OF PROPERTY',
    maxCellH: number = 180,
    forceNewPage: boolean = true
  ): Promise<void> {
    if (!photos || photos.length === 0) return;

    const resolvedPhotos = await Promise.all(
      photos.map(async (p) => {
        const bytes = await this.resolveGalleryImageBytes(p);
        const label = typeof p === 'object' && p !== null
          ? ((p as any).label ?? (p as any).caption ?? (p as any).name ?? '')
          : '';
        return { bytes, label: String(label || '') };
      })
    );
    const normalizedPhotos = resolvedPhotos.filter(
      (p): p is { bytes: Uint8Array; label: string } => Boolean(p.bytes && p.bytes.length > 0)
    );

    if (normalizedPhotos.length === 0) return;

    if (forceNewPage) {
      this.addPage();
    } else {
      this.checkPageBreak(maxCellH + 40);
    }
    this.drawSectionHeader(title);
    this.advanceCursor(8);

    const cellW = (CONTENT_W - 10) / 2;
    const cellH = maxCellH;

    for (let i = 0; i < normalizedPhotos.length; i += 2) {
      this.checkPageBreak(cellH + 20);
      const rowPhotos = normalizedPhotos.slice(i, i + 2);
      const y = this.pdfY(this.cursorY);

      for (let j = 0; j < rowPhotos.length; j++) {
        const p = rowPhotos[j];
        const curX = MARGIN_L + j * (cellW + 10);

        try {
          const img = await this.embedImgSafe(p.bytes);
          if (img) {
            const scale = Math.min((cellW - 8) / img.width, (cellH - 24) / img.height, 1);
            const w = img.width * scale;
            const h = img.height * scale;
            const imgX = curX + (cellW - w) / 2;
            const imgY = y - cellH + 20 + (cellH - 20 - h) / 2;

            // Cell border
            this.page.drawRectangle({
              x: curX,
              y: y - cellH,
              width: cellW,
              height: cellH,
              color: rgb(1, 1, 1),
              borderColor: rgb(0, 0, 0),
              borderWidth: BORDER_W,
            });

            this.page.drawImage(img, { x: imgX, y: imgY, width: w, height: h });

            // Label (non-bold, Times-Italic, 10pt)
            if (p.label && p.label.trim().length > 0) {
              const text = this.sanitizeText(p.label.trim());
              const tw = this.fontItalic.widthOfTextAtSize(text, FONT_SIZE_CAPTION);
              this.page.drawText(text, {
                x: curX + (cellW - tw) / 2,
                y: y - cellH + 6,
                size: FONT_SIZE_CAPTION,
                font: this.fontItalic,
                color: rgb(0, 0, 0),
              });
            }
          }
        } catch { /* ignore */ }
      }
      this.cursorY += cellH + 10;
    }
  }

  /**
   * Render all populated Annexure spreadsheets at the end of the report.
   * Auto-formats multi-column tables with headers, cell wrapping, background shading, and page breaks.
   */
  renderAnnexures(annexures?: Array<{
    id: string;
    label: string;
    title?: string;
    parsedData?: {
      headers: string[];
      rows: string[][];
      allRows?: string[][];
      merges?: { sr: number; sc: number; er: number; ec: number }[];
      colWidths?: number[];
    };
  }>): void {
    if (!annexures || annexures.length === 0) return;

    const populated = annexures.filter(a => a.parsedData && ((a.parsedData.allRows && a.parsedData.allRows.length > 0) || (a.parsedData.headers && a.parsedData.headers.length > 0)));
    if (populated.length === 0) return;

    for (const ann of populated) {
      this.addPage();
      const annTitle = ann.title ? `ANNEXURE ${ann.label} \u2014 ${ann.title.toUpperCase()}` : `ANNEXURE ${ann.label}`;
      this.drawSectionHeader(annTitle, false);
      this.advanceCursor(8);

      const pd = ann.parsedData!;
      if (pd.allRows && pd.allRows.length > 0) {
        this.drawMergedTable(pd.allRows, pd.merges || [], pd.colWidths || []);
      } else if (pd.headers && pd.headers.length > 0) {
        this.drawDataTable(pd.headers, pd.rows || []);
      }
    }
  }

  /**
   * Draw each populated map category (Google Satellite Map, Mouza Map, Sketch Map,
   * Cadastral Map, BDA Map) under its own dedicated heading, falling back to
   * legacy uncategorized `maps`/`mapImages` only if any items exist outside the 5 buckets.
   */
  async drawCategorizedMaps(
    rawFields?: any,
    opts?: {
      fallbackTitle?: string;
      maxImageH?: number;
      forceNewPageFirst?: boolean;
    }
  ): Promise<boolean> {
    const f = rawFields || (this as any).fields || {};
    const toList = (val: any): any[] => {
      if (Array.isArray(val)) return val.filter(Boolean);
      if (typeof val === 'string' && val.trim()) return [val.trim()];
      return [];
    };

    const rawLoc = toList(
      f.locationMapImages?.length ? f.locationMapImages : (f.locationMaps?.length ? f.locationMaps : f.locationMapImage)
    );
    const rawMouza = toList(f.mouzaMapImages?.length ? f.mouzaMapImages : f.mouzaMapImage);
    const rawSketch = toList(f.sketchMapImages?.length ? f.sketchMapImages : f.sketchMapImage);
    const rawCadastral = toList(f.cadastralMapImages?.length ? f.cadastralMapImages : f.cadastralMapImage);
    const rawBda = toList(f.bdaMapImages?.length ? f.bdaMapImages : f.bdaMapImage);

    const categorizedKeys = new Set<string>();
    const getItemKey = (item: any) => (typeof item === 'string' ? item.trim() : String(item?.url || item?.data || '')).trim();
    for (const item of [...rawLoc, ...rawMouza, ...rawSketch, ...rawCadastral, ...rawBda]) {
      const k = getItemKey(item);
      if (k) categorizedKeys.add(k);
    }

    const legacyMaps = [...toList(f.maps), ...toList(f.mapImages)].filter((item) => {
      const k = getItemKey(item);
      return !k || !categorizedKeys.has(k);
    });

    const buckets: { title: string; images: any[] }[] = [
      { title: 'GOOGLE SATELLITE MAP', images: rawLoc },
      { title: 'MOUZA MAP', images: rawMouza },
      { title: 'SKETCH MAP', images: rawSketch },
      { title: 'CADASTRAL MAP', images: rawCadastral },
      { title: 'BDA MAP', images: rawBda },
    ];
    if (legacyMaps.length > 0) {
      buckets.push({ title: opts?.fallbackTitle || 'LOCATION / ROUTE MAP', images: legacyMaps });
    }

    let drewAny = false;
    const maxH = opts?.maxImageH ?? 230;
    for (const bucket of buckets) {
      if (bucket.images.length === 0) continue;
      const forceNew = !drewAny && Boolean(opts?.forceNewPageFirst);
      await this.drawMapGallery(bucket.images, bucket.title, maxH, forceNew);
      drewAny = true;
    }
    return drewAny;
  }

  /**
   * Draw all standard attachments in universal order:
   * Documents -> Maps (per-category) -> Property Photographs
   * using safe field resolution across standard and legacy keys.
   */
  async drawStandardAttachments(
    rawFields?: any,
    opts?: {
      mapTitle?: string;
      photoTitle?: string;
      order?: ('docs' | 'maps' | 'photos')[];
    }
  ): Promise<void> {
    const f = rawFields || (this as any).fields || {};
    const toList = (val: any): any[] => {
      if (Array.isArray(val)) return val.filter(Boolean);
      if (typeof val === 'string' && val.trim()) return [val.trim()];
      return [];
    };

    const rawDocs = toList(f.documentImages?.length ? f.documentImages : (f.propertyDocuments?.length ? f.propertyDocuments : f.documents));
    const docNames: string[] = Array.isArray(f.documentImageNames)
      ? f.documentImageNames
      : (Array.isArray(f.propertyDocumentNames) ? f.propertyDocumentNames : []);
    const docs = rawDocs.map((d: any, i: number) =>
      typeof d === 'string' ? { url: d, name: docNames[i] || '' } : d
    );

    const rawPhotos = toList(f.propertyImages?.length ? f.propertyImages : (f.propertyPhotos?.length ? f.propertyPhotos : (f.photographs?.length ? f.photographs : f.photos)));
    const photoNames: string[] = Array.isArray(f.propertyImageNames)
      ? f.propertyImageNames
      : (Array.isArray(f.propertyPhotoNames) ? f.propertyPhotoNames : []);
    const photos = rawPhotos.map((p: any, i: number) =>
      typeof p === 'string' ? { url: p, label: photoNames[i] || '' } : p
    );

    // Universal Enclosure Order Invariant: Documents -> Maps -> Photographs
    if (docs.length > 0) {
      await this.drawDocumentsGallery(docs);
    }

    await this.drawCategorizedMaps(f, { fallbackTitle: opts?.mapTitle });

    if (photos.length > 0) {
      await this.drawPhotoGrid(photos, opts?.photoTitle || 'PHOTOGRAPHS OF PROPERTY');
    }
  }
}

export default PDFBankRenderer;
