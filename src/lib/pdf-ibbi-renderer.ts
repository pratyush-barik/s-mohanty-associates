/**
 * PDFIBBIRenderer — Custom pdf-lib renderer for S Mohanty Associates IBBI valuation reports.
 * Uses A4 Portrait size.
 */

import { PDFDocument, PDFPage, PDFFont, PDFImage, PDFEmbeddedPage, StandardFonts, rgb } from 'pdf-lib';
import { hexToRgb } from './pdf-general-renderer';
import { formatEmptyAsDash } from './unit-input-formatters';

// ─── Constants ──────────────────────────────────────────────────────
const PAGE_W = 595.28;   // A4 width in points
const PAGE_H = 841.89;   // A4 height in points
const MARGIN_T = 102;  // Top margin (matches letterhead header — same as IT renderer)
const MARGIN_B = 85;  // Bottom margin (matches letterhead footer — same as IT renderer)
const MARGIN_L = 54;  // Left margin
const MARGIN_R = 54;  // Right margin
const CONTENT_W = PAGE_W - MARGIN_L - MARGIN_R; // Usable width

// 3-column widths (28% / 35% / 37%)
const COL_W = [
  Math.round(CONTENT_W * 0.28), // label column
  Math.round(CONTENT_W * 0.35), // options column
  CONTENT_W - Math.round(CONTENT_W * 0.28) - Math.round(CONTENT_W * 0.35), // value column
];

// Styling
const CELL_PAD_X = 4;
const CELL_PAD_Y = 3;
export const FONT_SIZE = 12;
export const FONT_SIZE_HEADER = 14;
export const FONT_SIZE_CAPTION = 10;
export const FONT_SIZE_TABLE = 12;
export const FONT_SIZE_TABLE_COMPACT = 10;
export const FONT_SIZE_SMALL = 12;
export const FONT_SIZE_TABLE_IBBI = FONT_SIZE_TABLE;
export const FONT_SIZE_TABLE_IBBI_COMPACT = FONT_SIZE_TABLE_COMPACT;
const LINE_HEIGHT = 1.25; // multiplier on font size
const BORDER_W = 0.75;
export const LBL_BG = '#DBE6F0';
export const OPT_BG = LBL_BG;
export const BG_OPACITY = 0.5;

export interface TextSegment {
  text: string;
  bold?: boolean;
  italic?: boolean;
}

interface DrawTextOptions {
  bold?: boolean;
  italic?: boolean;
  fontSize?: number;
  align?: 'left' | 'center' | 'right' | 'justify';
  maxWidth?: number;
  underline?: boolean;
  indent?: number;
  textColor?: string;
}

export class PDFIBBIRenderer {
  private doc!: PDFDocument;
  private page!: PDFPage;
  private fontRegular!: PDFFont;
  private fontBold!: PDFFont;
  private fontItalic!: PDFFont;
  private fontBoldItalic!: PDFFont;
  // Form XObject (embedded PDF page) for the letterhead background.
  // Using embedPdf+drawPage produces /Subtype/Form instead of /Subtype/Image,
  // which PDF-to-Word converters (e.g. ilovepdf) recognise as a template/background
  // layer rather than an inline image, giving consistent letterhead in exported DOCX.
  private letterheadForm: PDFEmbeddedPage | null = null;
  private cursorY = 0; // distance from top of content area (top-down)
  private initialized = false;

  public static readonly DEFAULT_LETTERHEAD_PATH = '/templates/letterhead.png';

  /**
   * Helper to fetch the predefined letterhead bytes in browser environments.
   */
  public static async fetchDefaultLetterhead(): Promise<Uint8Array | null> {
    if (typeof window === 'undefined') return null;
    try {
      const res = await fetch(PDFIBBIRenderer.DEFAULT_LETTERHEAD_PATH);
      if (!res.ok) return null;
      const buf = await res.arrayBuffer();
      return new Uint8Array(buf);
    } catch {
      return null;
    }
  }

  /**
   * Initialize the renderer. Must be called before any drawing.
   * If letterheadBytes is omitted or null, automatically defaults to predefined letterhead.
   */
  async init(letterheadBytes?: Uint8Array | null): Promise<void> {
    this.doc = await PDFDocument.create();
    this.fontRegular = await this.doc.embedFont(StandardFonts.TimesRoman);
    this.fontBold = await this.doc.embedFont(StandardFonts.TimesRomanBold);
    this.fontItalic = await this.doc.embedFont(StandardFonts.TimesRomanItalic);
    this.fontBoldItalic = await this.doc.embedFont(StandardFonts.TimesRomanBoldItalic);

    let bytesToUse = letterheadBytes;
    if (!bytesToUse && typeof window !== 'undefined') {
      bytesToUse = await PDFIBBIRenderer.fetchDefaultLetterhead();
    }

    if (bytesToUse && bytesToUse.length > 0) {
      try {
        // Build a single-page temp PDF containing only the letterhead image,
        // then embed it into the main document as a Form XObject.
        const tmpDoc = await PDFDocument.create();
        let tmpImg = null;
        try { tmpImg = await tmpDoc.embedPng(bytesToUse); } catch { /* try jpg */ }
        if (!tmpImg) {
          try { tmpImg = await tmpDoc.embedJpg(bytesToUse); } catch { /* ignore */ }
        }
        if (tmpImg) {
          const tmpPage = tmpDoc.addPage([PAGE_W, PAGE_H]);
          tmpPage.drawImage(tmpImg, { x: 0, y: 0, width: PAGE_W, height: PAGE_H });
          const tmpBytes = await tmpDoc.save();
          [this.letterheadForm] = await this.doc.embedPdf(tmpBytes, [0]);
        }
      } catch {
        this.letterheadForm = null;
      }
    }

    this.addPage();
    this.initialized = true;
  }

  // ─── Page Management ────────────────────────────────────────────

  private addPage(): void {
    this.page = this.doc.addPage([PAGE_W, PAGE_H]);
    this.cursorY = 0;

    // Draw letterhead as a Form XObject so PDF-to-Word converters treat it
    // as a background/template layer, not an inline content image.
    if (this.letterheadForm) {
      this.page.drawPage(this.letterheadForm, {
        x: 0, y: 0, width: PAGE_W, height: PAGE_H,
      });
    }
  }

  /** Available height remaining on current page */
  private get availableHeight(): number {
    return PAGE_H - MARGIN_T - MARGIN_B - this.cursorY;
  }

  /** Convert top-down cursorY to pdf-lib bottom-up Y */
  private pdfY(topDown: number): number {
    return PAGE_H - MARGIN_T - topDown;
  }

  /** Check if neededHeight fits; if not, add a new page. */
  checkPageBreak(neededHeight: number): void {
    if (this.availableHeight < neededHeight) {
      this.addPage();
    }
  }

  /** Force a page break */
  newPage(): void {
    this.addPage();
  }

  /** Alias for newPage / addPage */
  addNewPage(): void {
    this.addPage();
  }

  /** Add vertical spacing */
  advanceCursor(pts: number): void {
    this.cursorY += pts;
  }

  // ─── Font Selection ─────────────────────────────────────────────

  private getFont(bold?: boolean, italic?: boolean): PDFFont {
    if (bold && italic) return this.fontBoldItalic;
    if (bold) return this.fontBold;
    if (italic) return this.fontItalic;
    return this.fontRegular;
  }

  /** Strip/replace characters that WinAnsi (Helvetica) cannot encode */
  private sanitizeText(text: string): string {
    let clean = String(text ?? '');
    
    // Decode HTML entities
    clean = clean
      .replace(/&amp;/g, '&')
      .replace(/&amp/g, '&')
      .replace(/&lt;/g, '<')
      .replace(/&lt/g, '<')
      .replace(/&gt;/g, '>')
      .replace(/&gt/g, '>')
      .replace(/&quot;/g, '"')
      .replace(/&quot/g, '"')
      .replace(/&#039;/g, "'")
      .replace(/&#39;/g, "'");

    return clean
      .replace(/[\r\t]/g, ' ')             // carriage returns/tabs -> space (preserve \n for wrapText)
      .replace(/[\u2018\u2019]/g, "'")     // smart single quotes
      .replace(/[\u201C\u201D]/g, '"')     // smart double quotes
      .replace(/\u2013/g, '-')             // en-dash
      .replace(/\u2014/g, '--')            // em-dash
      .replace(/\u2026/g, '...')           // ellipsis
      .replace(/\u20B9/g, 'Rs.')           // rupee sign
      .replace(/[^\x20-\x7E\n\u2022]/g, '');    // allow ASCII + newline + bullet •
  }

  // ─── Text Measurement ──────────────────────────────────────────

  /** Measure the width of a string at a given font size */
  private textWidth(text: string, fontSize: number, bold?: boolean, italic?: boolean): number {
    const font = this.getFont(bold, italic);
    return font.widthOfTextAtSize(this.sanitizeText(text), fontSize);
  }

  /** Break text into lines that fit within maxWidth. Respects explicit \n newlines. */
  private wrapText(text: string, maxWidth: number, fontSize: number, bold?: boolean, italic?: boolean): string[] {
    const strText = this.sanitizeText(text);
    if (!strText) return [''];
    const font = this.getFont(bold, italic);

    // Split on explicit newlines first, then wrap each paragraph
    const paragraphs = strText.split('\n');
    const lines: string[] = [];

    for (const para of paragraphs) {
      const words = para.split(/\s+/);
      let currentLine = '';

      for (let word of words) {
        if (!word) continue;

        // Force break long words to prevent horizontal spillage across cell boundaries
        if (font.widthOfTextAtSize(word, fontSize) > maxWidth) {
          if (currentLine) {
            lines.push(currentLine);
            currentLine = '';
          }
          while (font.widthOfTextAtSize(word, fontSize) > maxWidth && word.length > 1) {
            let fitLen = 1;
            while (fitLen < word.length && font.widthOfTextAtSize(word.substring(0, fitLen + 1), fontSize) <= maxWidth) {
              fitLen++;
            }
            lines.push(word.substring(0, fitLen));
            word = word.substring(fitLen);
          }
        }

        const testLine = currentLine ? `${currentLine} ${word}` : word;
        const w = font.widthOfTextAtSize(testLine, fontSize);
        if (w > maxWidth && currentLine) {
          lines.push(currentLine);
          currentLine = word;
        } else {
          currentLine = testLine;
        }
      }
      if (currentLine) lines.push(currentLine);
      else if (para.trim() === '') lines.push('');
    }

    if (lines.length === 0) lines.push('');
    return lines;
  }

  /** Measure how tall wrapped text will be */
  measureTextHeight(text: string, maxWidth: number, fontSize: number, bold?: boolean): number {
    const lines = this.wrapText(text, maxWidth, fontSize, bold);
    return lines.length * fontSize * LINE_HEIGHT;
  }

  /** Measure height for a RichText (mixed bold/regular segments) */
  private measureRichTextHeight(segments: TextSegment[], maxWidth: number, fontSize: number): number {
    const wordList: { word: string; bold?: boolean; italic?: boolean }[] = [];
    for (const seg of segments) {
      const words = this.sanitizeText(seg.text).split(/(\s+)/);
      for (const w of words) {
        if (w) wordList.push({ word: w, bold: seg.bold, italic: seg.italic });
      }
    }
    const lines: { word: string; bold?: boolean; italic?: boolean }[][] = [];
    let currentLine: typeof wordList = [];
    let currentWidth = 0;
    for (const item of wordList) {
      const font = this.getFont(item.bold, item.italic);
      const safeWord = this.sanitizeText(item.word);
      const ww = font.widthOfTextAtSize(safeWord, fontSize);
      if (currentWidth + ww > maxWidth && currentLine.length > 0 && !/^\s+$/.test(safeWord)) {
        lines.push(currentLine);
        currentLine = [];
        currentWidth = 0;
      }
      currentLine.push(item);
      currentWidth += ww;
    }
    if (currentLine.length > 0) lines.push(currentLine);
    if (lines.length === 0) lines.push([]);
    return lines.length * fontSize * LINE_HEIGHT;
  }

  // ─── Drawing Primitives ────────────────────────────────────────

  /** Draw a filled rectangle */
  private drawRect(x: number, topY: number, w: number, h: number, fillColor?: string, borderColor?: string, borderWidth?: number, opacity?: number): void {
    const pY = this.pdfY(topY) - h;
    if (fillColor) {
      this.page.drawRectangle({ x, y: pY, width: w, height: h, color: hexToRgb(fillColor), opacity: opacity ?? 1 });
    }
    if (borderColor) {
      this.page.drawRectangle({
        x, y: pY, width: w, height: h,
        borderColor: hexToRgb(borderColor),
        borderWidth: borderWidth || BORDER_W,
      });
    }
  }

  /** Draw a horizontal line */
  private drawHLine(x1: number, x2: number, topY: number, color?: string, width?: number): void {
    const pY = this.pdfY(topY);
    this.page.drawLine({
      start: { x: x1, y: pY },
      end: { x: x2, y: pY },
      thickness: width || 0.5,
      color: color ? hexToRgb(color) : rgb(0, 0, 0),
    });
  }

  /** Draw a single line of text at absolute coordinates */
  private drawTextAt(text: string, x: number, topY: number, opts?: DrawTextOptions & { textColor?: string }): void {
    const strText = this.sanitizeText(text);
    const fontSize = opts?.fontSize || FONT_SIZE;
    const font = this.getFont(opts?.bold, opts?.italic);
    // Baseline is roughly 0.8 * fontSize below the top of the text
    const baselineOffset = fontSize * 0.8;
    const pY = this.pdfY(topY) - baselineOffset;

    let drawX = x;
    if (opts?.align === 'center' && opts.maxWidth) {
      const tw = font.widthOfTextAtSize(strText, fontSize);
      drawX = x + (opts.maxWidth - tw) / 2;
    } else if (opts?.align === 'right' && opts.maxWidth) {
      const tw = font.widthOfTextAtSize(strText, fontSize);
      drawX = x + opts.maxWidth - tw;
    }

    this.page.drawText(strText, {
      x: drawX,
      y: pY,
      size: fontSize,
      font,
      color: opts?.textColor ? hexToRgb(opts.textColor) : rgb(0, 0, 0),
    });

    if (opts?.underline) {
      const tw = font.widthOfTextAtSize(strText, fontSize);
      this.drawHLine(drawX, drawX + tw, topY + fontSize, opts?.textColor, 1);
    }
  }

  /** Split text on newlines and track paragraph ends so intermediate paragraphs justify cleanly. */
  private wrapTextWithParagraphs(
    text: string,
    maxWidth: number,
    fontSize: number,
    bold?: boolean,
    italic?: boolean
  ): { line: string; isParaEnd: boolean }[] {
    const paragraphs = String(text || '').split(/\r?\n/);
    const out: { line: string; isParaEnd: boolean }[] = [];
    for (const para of paragraphs) {
      const pLines = this.wrapText(para, maxWidth, fontSize, bold, italic);
      for (let i = 0; i < pLines.length; i++) {
        out.push({ line: pLines[i], isParaEnd: i === pLines.length - 1 });
      }
    }
    if (out.length === 0) out.push({ line: '', isParaEnd: true });
    return out;
  }

  /** Draw wrapped text at absolute coordinates, returns total height consumed */
  private drawWrappedTextAt(text: string, x: number, topY: number, maxWidth: number, opts?: DrawTextOptions): number {
    const fontSize = opts?.fontSize || FONT_SIZE;
    const lineH = fontSize * LINE_HEIGHT;
    const items = this.wrapTextWithParagraphs(String(text || ''), maxWidth, fontSize, opts?.bold, opts?.italic);

    for (let i = 0; i < items.length; i++) {
      const { line, isParaEnd } = items[i];
      if (opts?.align === 'justify' && !isParaEnd) {
        const font = this.getFont(opts?.bold, opts?.italic);
        const baselineOffset = fontSize * 0.8;
        const pY = this.pdfY(topY + i * lineH) - baselineOffset;
        const words = this.sanitizeText(line).trim().split(/\s+/);
        if (words.length > 1) {
          let wordsW = 0;
          for (const word of words) {
            wordsW += font.widthOfTextAtSize(word, fontSize);
          }
          const availableSpace = maxWidth - wordsW;
          const spaceW = availableSpace / (words.length - 1);
          if (spaceW >= 0 && spaceW <= 16) {
            let curWordX = x;
            for (const word of words) {
              this.page.drawText(word, {
                x: curWordX,
                y: pY,
                size: fontSize,
                font,
                color: opts?.textColor ? hexToRgb(opts.textColor) : rgb(0, 0, 0),
              });
              curWordX += font.widthOfTextAtSize(word, fontSize) + spaceW;
            }
            continue;
          }
        }
      }
      this.drawTextAt(line, x, topY + i * lineH, { ...opts, align: opts?.align === 'justify' ? 'left' : opts?.align, maxWidth });
    }
    return items.length * lineH;
  }

  /** Draw rich text segments (mixed bold/regular) on a single conceptual line, with wrapping & justification */
  private drawRichTextAt(segments: TextSegment[], x: number, topY: number, maxWidth: number, fontSize: number, justify: boolean = true): number {
    const lineH = fontSize * LINE_HEIGHT;

    // Build a flat list of {word, bold, italic}
    const wordList: { word: string; bold?: boolean; italic?: boolean }[] = [];
    for (const seg of segments) {
      const words = this.sanitizeText(seg.text).split(/(\s+)/); // preserve whitespace
      for (const w of words) {
        if (w) wordList.push({ word: w, bold: seg.bold, italic: seg.italic });
      }
    }

    // Wrap into lines
    const lines: { word: string; bold?: boolean; italic?: boolean }[][] = [];
    let currentLine: typeof wordList = [];
    let currentWidth = 0;

    for (const item of wordList) {
      const font = this.getFont(item.bold, item.italic);
      const safeWord = this.sanitizeText(item.word);
      const ww = font.widthOfTextAtSize(safeWord, fontSize);
      if (currentWidth + ww > maxWidth && currentLine.length > 0 && !/^\s+$/.test(safeWord)) {
        lines.push(currentLine);
        currentLine = [];
        currentWidth = 0;
      }
      currentLine.push(item);
      currentWidth += ww;
    }
    if (currentLine.length > 0) lines.push(currentLine);
    if (lines.length === 0) lines.push([]);

    // Draw each line
    for (let li = 0; li < lines.length; li++) {
      const lineItems = lines[li];
      const isLastLine = li === lines.length - 1;
      const baselineOffset = fontSize * 0.8;
      const pY = this.pdfY(topY + li * lineH) - baselineOffset;

      const tokens = lineItems.filter(item => !/^\s+$/.test(item.word));

      if (justify && !isLastLine && tokens.length > 1) {
        let totalTokenW = 0;
        for (const tok of tokens) {
          const font = this.getFont(tok.bold, tok.italic);
          totalTokenW += font.widthOfTextAtSize(this.sanitizeText(tok.word), fontSize);
        }
        const spaceCount = tokens.length - 1;
        const availableSpace = maxWidth - totalTokenW;
        const spaceW = availableSpace / spaceCount;

        if (spaceW >= 0 && spaceW <= 16) {
          let cx = x;
          for (let ti = 0; ti < tokens.length; ti++) {
            const tok = tokens[ti];
            const font = this.getFont(tok.bold, tok.italic);
            const safeWord = this.sanitizeText(tok.word);
            this.page.drawText(safeWord, {
              x: cx, y: pY, size: fontSize, font, color: rgb(0, 0, 0),
            });
            cx += font.widthOfTextAtSize(safeWord, fontSize) + (ti < tokens.length - 1 ? spaceW : 0);
          }
          continue;
        }
      }

      let cx = x;
      for (const item of lineItems) {
        const font = this.getFont(item.bold, item.italic);
        const safeWord = this.sanitizeText(item.word);
        this.page.drawText(safeWord, {
          x: cx, y: pY, size: fontSize, font, color: rgb(0, 0, 0),
        });
        cx += font.widthOfTextAtSize(safeWord, fontSize);
      }
    }

    return lines.length * lineH;
  }

  // ─── Cell Primitive ────────────────────────────────────────────

  /**
   * Draw a bordered table cell with wrapped text.
   * Returns the height of the cell.
   */
  drawCell(
    x: number, topY: number, w: number, h: number,
    text: string,
    opts?: {
      bold?: boolean; italic?: boolean; fontSize?: number;
      align?: 'left' | 'center' | 'right' | 'justify';
      fillColor?: string; bgOpacity?: number; borderColor?: string;
      textColor?: string;
      vAlign?: 'top' | 'middle';
    }
  ): void {
    const fontSize = opts?.fontSize || FONT_SIZE;

    // Fill
    if (opts?.fillColor) {
      this.drawRect(x, topY, w, h, opts.fillColor, undefined, undefined, opts?.bgOpacity ?? BG_OPACITY);
    }

    // Border
    this.drawRect(x, topY, w, h, undefined, opts?.borderColor || '#000000', BORDER_W);

    // Text
    const textW = w - CELL_PAD_X * 2;
    const items = this.wrapTextWithParagraphs(text, textW, fontSize, opts?.bold, opts?.italic);
    const textH = items.length * fontSize * LINE_HEIGHT;

    let textTopY = topY + CELL_PAD_Y;
    if (opts?.vAlign === 'middle') {
      textTopY = topY + (h - textH) / 2;
      if (textTopY < topY + CELL_PAD_Y) textTopY = topY + CELL_PAD_Y;
    }

    for (let i = 0; i < items.length; i++) {
      const { line, isParaEnd } = items[i];
      if (opts?.align === 'justify' && !isParaEnd) {
        const font = this.getFont(opts?.bold, opts?.italic);
        const baselineOffset = fontSize * 0.8;
        const pY = this.pdfY(textTopY + i * fontSize * LINE_HEIGHT) - baselineOffset;
        const words = this.sanitizeText(line).trim().split(/\s+/);
        if (words.length > 1) {
          let wordsW = 0;
          for (const word of words) {
            wordsW += font.widthOfTextAtSize(word, fontSize);
          }
          const availableSpace = textW - wordsW;
          const spaceW = availableSpace / (words.length - 1);
          if (spaceW >= 0 && spaceW <= 16) {
            let curWordX = x + CELL_PAD_X;
            for (const word of words) {
              this.page.drawText(word, {
                x: curWordX,
                y: pY,
                size: fontSize,
                font,
                color: opts?.textColor ? hexToRgb(opts.textColor) : rgb(0, 0, 0),
              });
              curWordX += font.widthOfTextAtSize(word, fontSize) + spaceW;
            }
            continue;
          }
        }
      }

      this.drawTextAt(line, x + CELL_PAD_X, textTopY + i * fontSize * LINE_HEIGHT, {
        bold: opts?.bold, italic: opts?.italic, fontSize, align: opts?.align === 'justify' ? 'left' : opts?.align, maxWidth: textW, textColor: opts?.textColor
      });
    }
  }

  /** Calculate the height a cell would need for the given text */
  cellHeight(text: string, w: number, opts?: { bold?: boolean; fontSize?: number }): number {
    const fontSize = opts?.fontSize || FONT_SIZE;
    const textW = w - CELL_PAD_X * 2;
    const lines = this.wrapText(text, textW, fontSize, opts?.bold);
    return Math.max(lines.length * fontSize * LINE_HEIGHT + CELL_PAD_Y * 2, fontSize * LINE_HEIGHT + CELL_PAD_Y * 2);
  }

  // ─── Table Row Primitives ──────────────────────────────────────

  /**
   * Draw a section header: full-width bold cell with background.
   * Advances cursor.
   */
  drawSectionHeader(title: string): void {
    const uppercaseTitle = (title || '').toUpperCase();
    const h = this.cellHeight(uppercaseTitle, CONTENT_W, { bold: true, fontSize: FONT_SIZE_HEADER });
    // Require an extra 150pt of space to prevent orphaned headings or single rows
    this.checkPageBreak(h + 150);
    this.drawCell(MARGIN_L, this.cursorY, CONTENT_W, h, uppercaseTitle, {
      bold: true, fontSize: FONT_SIZE_HEADER, fillColor: LBL_BG,
    });
    this.cursorY += h;
  }

  /**
   * Draw a two-column row: label on left (with background), bold value on right.
   * Matches the sample IBBI report table layout.
   * Advances cursor.
   */
  drawCustomSplitRow(
    col1: string, col2: string, 
    col1Pct: number = 0.8, 
    opts?: { col1Bold?: boolean, col2Bold?: boolean, col1Align?: 'left'|'center'|'right'|'justify', col2Align?: 'left'|'center'|'right'|'justify' }
  ): void {
    const col1W = Math.round(CONTENT_W * col1Pct);
    const col2W = CONTENT_W - col1W;

    const h1 = this.cellHeight(col1, col1W, { bold: opts?.col1Bold });
    const h2 = this.cellHeight(col2, col2W, { bold: opts?.col2Bold });
    const h = Math.max(h1, h2);

    this.checkPageBreak(h);

    this.drawCell(MARGIN_L, this.cursorY, col1W, h, col1, {
      bold: opts?.col1Bold, vAlign: 'middle', align: opts?.col1Align as any || 'left'
    });

    this.drawCell(MARGIN_L + col1W, this.cursorY, col2W, h, col2, {
      bold: opts?.col2Bold, vAlign: 'middle', align: opts?.col2Align as any || 'left'
    });

    this.cursorY += h;
  }

  drawFullWidthRow(text: string, opts?: { bold?: boolean, align?: 'left' | 'center' | 'right' }): void {
    const h = this.cellHeight(text, CONTENT_W, { bold: opts?.bold });
    this.checkPageBreak(h);
    this.drawCell(MARGIN_L, this.cursorY, CONTENT_W, h, text, {
      bold: opts?.bold, align: opts?.align || 'left', vAlign: 'middle',
    });
    this.cursorY += h;
  }

  // Specialized method for 4.3 (multi-subrow without a col2 spanning)
  drawSection4MultiSubRow(col1: string, subRows: {label: string, value: string}[]) {
    const w1 = Math.round(CONTENT_W * 0.08);
    const w2 = Math.round(CONTENT_W * 0.22);
    const w3 = CONTENT_W - w1 - w2;

    const rowHeights = subRows.map(sr => {
      const valDisplay = formatEmptyAsDash(sr.value, true);
      const hL = this.cellHeight(sr.label, w2, { bold: true });
      const hV = this.cellHeight(valDisplay, w3, { bold: false });
      return Math.max(hL, hV);
    });
    const totalH = rowHeights.reduce((sum, h) => sum + h, 0);

    this.checkPageBreak(totalH);

    // Draw col1 spanning totalH
    this.drawCell(MARGIN_L, this.cursorY, w1, totalH, col1, { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });

    let currentY = this.cursorY;
    for (let i = 0; i < subRows.length; i++) {
      const sr = subRows[i];
      const h = rowHeights[i];
      const valDisplay = formatEmptyAsDash(sr.value, true);
      this.drawCell(MARGIN_L + w1, currentY, w2, h, sr.label, { fillColor: LBL_BG, bgOpacity: 0.5, bold: true, vAlign: 'middle' });
      this.drawCell(MARGIN_L + w1 + w2, currentY, w3, h, valDisplay, { bold: false, vAlign: 'middle', align: valDisplay.length > 60 ? 'justify' : 'left' });
      currentY += h;
    }

    this.cursorY += totalH;
  }

  // Specialized method for 4.8 and 4.14 (col2 spans vertically, col3 and col4 are sub-rows)
  drawSection4ComplexRow(col1: string, col2: string, subRows: {label: string, value: string}[]) {
    const w1 = Math.round(CONTENT_W * 0.08);
    const w2 = Math.round(CONTENT_W * 0.22);
    const w3 = Math.round(CONTENT_W * 0.20);
    const w4 = CONTENT_W - w1 - w2 - w3;

    // We must handle pagination if totalH is too large. 
    // 4.8 is very long, it might cross a page break!
    // Instead of one big block, we can just draw cells individually so page breaks work naturally?
    // Wait, if col2 spans multiple subrows, a page break will cut it.
    // Let's just do it row by row, and for col1 and col2, we either draw them as blanks on subsequent pages or just draw them once.
    // Actually, drawing them row-by-row but passing empty strings for col1/col2 on row > 0 works visually EXCEPT there will be horizontal lines between them.
    // To avoid horizontal lines between col1/col2, we MUST use a unified block, OR custom draw.
    // For simplicity and perfect rendering, let's just draw it as a block. 4.8 fits on a page usually.
    
    const rowHeights = subRows.map(sr => {
      const valDisplay = formatEmptyAsDash(sr.value, true);
      const hL = this.cellHeight(sr.label, w3, { bold: false });
      const hV = this.cellHeight(valDisplay, w4, { bold: false });
      return Math.max(hL, hV);
    });
    
    // To ensure col2 text fits, we check its minimum height against the sum
    const col2MinH = this.cellHeight(col2, w2, { bold: true });
    let totalH = rowHeights.reduce((sum, h) => sum + h, 0);
    
    if (col2MinH > totalH) {
      // expand the last row to fit col2
      rowHeights[rowHeights.length - 1] += (col2MinH - totalH);
      totalH = col2MinH;
    }

    // Since this can be larger than a page, let's check if it fits. If not, it will just draw and overflow. 
    // Ideally 4.8 fits on one page.
    this.checkPageBreak(totalH);

    this.drawCell(MARGIN_L, this.cursorY, w1, totalH, col1, { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1, this.cursorY, w2, totalH, col2, { fillColor: LBL_BG, bgOpacity: 0.5, bold: true, vAlign: 'middle' });

    let currentY = this.cursorY;
    for (let i = 0; i < subRows.length; i++) {
      const sr = subRows[i];
      const h = rowHeights[i];
      const valDisplay = formatEmptyAsDash(sr.value, true);
      this.drawCell(MARGIN_L + w1 + w2, currentY, w3, h, sr.label, { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
      this.drawCell(MARGIN_L + w1 + w2 + w3, currentY, w4, h, valDisplay, { bold: false, vAlign: 'middle', align: valDisplay.length > 60 ? 'justify' : 'left' });
      currentY += h;
    }

    this.cursorY += totalH;
  }

  // Specialized method for 4.9
  drawSection4PostalAddressRow(cityVal: string, areaVal: string) {
    const w1 = Math.round(CONTENT_W * 0.08);
    const w2 = Math.round(CONTENT_W * 0.22);
    const w3 = Math.round(CONTENT_W * 0.20);
    const w4 = CONTENT_W - w1 - w2 - w3;

    const row1H = Math.max(
      this.cellHeight("Postal address of property", w2, {bold:true}),
      this.cellHeight("City/Town", w3, {bold:false}),
      this.cellHeight(cityVal || 'N/A', w4, {bold:false})
    );

    const hLabel = this.cellHeight("Residential area", w3, {bold:false});
    const valH = this.cellHeight(areaVal || 'N/A', w4, {bold:true});
    // The stacked area has 3 rows of labels
    const stackH = Math.max(hLabel * 3, valH);
    const row234H = stackH / 3;

    const totalH = row1H + stackH;
    this.checkPageBreak(totalH);

    // Col 1 spans everything
    this.drawCell(MARGIN_L, this.cursorY, w1, totalH, "4.9", { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
    
    // Row 1
    this.drawCell(MARGIN_L + w1, this.cursorY, w2, row1H, "Postal address of property", { fillColor: LBL_BG, bgOpacity: 0.5, bold: true, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1 + w2, this.cursorY, w3, row1H, "City/Town", { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1 + w2 + w3, this.cursorY, w4, row1H, cityVal || 'N/A', { bold: false, vAlign: 'middle' });
    
    let currentY = this.cursorY + row1H;
    // Rows 2, 3, 4
    this.drawCell(MARGIN_L + w1, currentY, w2, stackH, "", { fillColor: LBL_BG, bgOpacity: 0.5 }); // Blank cell under postal address
    
    this.drawCell(MARGIN_L + w1 + w2, currentY, w3, row234H, "Residential area", { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1 + w2, currentY + row234H, w3, row234H, "Commercial area", { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1 + w2, currentY + row234H * 2, w3, row234H, "Industrial area", { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });

    // Value spanning 3 rows
    this.drawCell(MARGIN_L + w1 + w2 + w3, currentY, w4, stackH, areaVal ? areaVal.toUpperCase() : 'N/A', { bold: true, vAlign: 'middle', fillColor: LBL_BG, bgOpacity: 0.5 });

    this.cursorY += totalH;
  }

  // Specialized single row (like drawSimpleRow but 3 columns: index, label, value)
  drawSection4SingleRow(col1: string, label: string, value: string, boldValue = false) {
    const w1 = Math.round(CONTENT_W * 0.08);
    const w2 = Math.round(CONTENT_W * 0.45);
    const w3 = CONTENT_W - w1 - w2;

    const valDisplay = formatEmptyAsDash(value, true);
    const hL = this.cellHeight(label, w2, { bold: true });
    const hV = this.cellHeight(valDisplay, w3, { bold: boldValue });
    const h = Math.max(hL, hV, this.cellHeight(col1, w1, {bold:false}));

    this.checkPageBreak(h);

    this.drawCell(MARGIN_L, this.cursorY, w1, h, col1, { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1, this.cursorY, w2, h, label, { fillColor: LBL_BG, bgOpacity: 0.5, bold: true, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1 + w2, this.cursorY, w3, h, valDisplay, { bold: boldValue, vAlign: 'middle', align: valDisplay.length > 60 ? 'justify' : 'left' });

    this.cursorY += h;
  }

  draw5ColRow(col1: string, col2: string, col3: string, col4: string, col5: string): void {
    const w1 = Math.round(CONTENT_W * 0.08);
    const w2 = Math.round(CONTENT_W * 0.22);
    const w3 = Math.round(CONTENT_W * 0.32);
    const w4 = Math.round(CONTENT_W * 0.15);
    const w5 = CONTENT_W - w1 - w2 - w3 - w4;

    const c3Display = formatEmptyAsDash(col3, true);
    const c5Display = formatEmptyAsDash(col5, true);
    const h1 = this.cellHeight(col1, w1, { bold: false });
    const h2 = this.cellHeight(col2, w2, { bold: true });
    const h3 = this.cellHeight(c3Display, w3, { bold: true });
    const h4 = this.cellHeight(col4, w4, { bold: true });
    const h5 = this.cellHeight(c5Display, w5, { bold: true });
    const h = Math.max(h1, h2, h3, h4, h5);

    this.checkPageBreak(h);

    this.drawCell(MARGIN_L, this.cursorY, w1, h, col1, { fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1, this.cursorY, w2, h, col2, { fillColor: LBL_BG, bgOpacity: 0.5, bold: true, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1 + w2, this.cursorY, w3, h, c3Display, { bold: true, vAlign: 'middle', align: c3Display.length > 60 ? 'justify' : 'left' });
    this.drawCell(MARGIN_L + w1 + w2 + w3, this.cursorY, w4, h, col4, { fillColor: LBL_BG, bgOpacity: 0.5, bold: true, vAlign: 'middle' });
    this.drawCell(MARGIN_L + w1 + w2 + w3 + w4, this.cursorY, w5, h, c5Display, { bold: true, vAlign: 'middle', align: c5Display.length > 60 ? 'justify' : 'left' });

    this.cursorY += h;
  }

  drawSimpleRow(label: string, value: string): void {    const labelW = Math.round(CONTENT_W * 0.40);  // 40% for label
    const valueW = CONTENT_W - labelW;             // 60% for value
    const valDisplay = formatEmptyAsDash(value, true);

    // Measure both sides to get max height
    const labelH = this.cellHeight(label, labelW, { bold: false });
    const valueH = this.cellHeight(valDisplay, valueW, { bold: true });
    const h = Math.max(labelH, valueH);

    this.checkPageBreak(h);

    // Left cell: label with background
    this.drawCell(MARGIN_L, this.cursorY, labelW, h, label, {
      fillColor: LBL_BG, bgOpacity: 0.5, bold: false, vAlign: 'middle',
    });

    // Right cell: bold value on white (auto-justify narrative values > 60 chars)
    this.drawCell(MARGIN_L + labelW, this.cursorY, valueW, h, valDisplay, {
      bold: true, vAlign: 'middle', align: valDisplay.length > 60 ? 'justify' : 'left',
    });

    this.cursorY += h;
  }

  /**
   * Draw a 3-column option row:
   *   Col 1: Bold label with LBL_BG
   *   Col 2: Stacked option sub-cells with OPT_BG (selected one bolded)
   *   Col 3: Selected value, centered, bold, OPT_BG
   *   Text wraps within cells to prevent overflow.
   * Advances cursor.
   */
  drawOptionRow(label: string, rawOptions: string[], selectedValue: string): void {
    const col1X = MARGIN_L;
    const col2X = MARGIN_L + COL_W[0];
    const col3X = MARGIN_L + COL_W[0] + COL_W[1];

    // Multi-select or custom Other support
    const rawItems = selectedValue ? selectedValue.split(',').map(s => s.trim()).filter(Boolean) : [];
    const selectedList = rawItems.map(s => s.toLowerCase());
    
    // If rawOptions contains 'Other', replace/extend with custom items if needed
    let options = [...rawOptions];
    const otherIdx = options.findIndex(o => o.toLowerCase() === 'other');
    const unrecognizedItems = rawItems.filter(
      (item) =>
        item.toLowerCase() !== 'other' &&
        item !== 'N/A' &&
        !options.some(o => o.toLowerCase() !== 'other' && o.toLowerCase() === item.toLowerCase())
    );
    if (otherIdx !== -1) {
      if (unrecognizedItems.length > 0) {
        options.splice(otherIdx, 1, ...unrecognizedItems);
      } else {
        options.splice(otherIdx, 1);
      }
    } else if (unrecognizedItems.length > 0) {
      options.push(...unrecognizedItems);
    }

    const optionTextW = COL_W[1] - CELL_PAD_X * 2;
    const labelH = this.cellHeight(label, COL_W[0], { bold: true, fontSize: FONT_SIZE });
    const optionLineH = FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2;

    // Calculate actual heights per option (with per-item padding)
    let totalOptionsH = 0;
    const optionHeights: number[] = [];
    for (const opt of options) {
      const lines = this.wrapText(opt, optionTextW, FONT_SIZE);
      const h = Math.max(lines.length * FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2, optionLineH);
      optionHeights.push(h);
      totalOptionsH += h;
    }

    // Format Col 3 display: if comma-separated multiple values, display line by line, comma separated, center aligned
    const selectedItems = selectedValue ? selectedValue.split(',').map(s => s.trim()).filter(Boolean) : [];
    let col3Display = selectedValue || 'N/A';
    if (selectedItems.length > 1) {
      const sortedSelected = [...selectedItems].sort((a, b) => {
        const idxA = options.findIndex(o => o.toLowerCase() === a.toLowerCase());
        const idxB = options.findIndex(o => o.toLowerCase() === b.toLowerCase());
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        return 0;
      });
      col3Display = sortedSelected.map((it, idx) => idx < sortedSelected.length - 1 ? `${it},` : it).join('\n');
    }

    const valueH = this.cellHeight(col3Display, COL_W[2], { bold: true, fontSize: FONT_SIZE });
    const rowH = Math.max(labelH, totalOptionsH, valueH);

    this.checkPageBreak(rowH);

    // Col 1: Label
    this.drawCell(col1X, this.cursorY, COL_W[0], rowH, label, {
      bold: true, fontSize: FONT_SIZE, fillColor: LBL_BG, bgOpacity: 0.5, vAlign: 'middle',
    });

    // Col 2: Stacked options with internal dividers (wrapped text)
    this.drawRect(col2X, this.cursorY, COL_W[1], rowH, OPT_BG, '#000000', BORDER_W, 0.5);
    let optY = this.cursorY + CELL_PAD_Y;
    for (let i = 0; i < options.length; i++) {
      const optLines = this.wrapText(options[i], optionTextW, FONT_SIZE);
      const isBold = Boolean(selectedValue) && (options[i].toLowerCase() === selectedValue.toLowerCase() || selectedList.includes(options[i].toLowerCase()));
      const textH = optLines.length * FONT_SIZE * LINE_HEIGHT;
      const textY = optY + (optionHeights[i] - textH) / 2;
      for (let j = 0; j < optLines.length; j++) {
        this.drawTextAt(optLines[j], col2X + CELL_PAD_X, textY + j * FONT_SIZE * LINE_HEIGHT, {
          bold: isBold, fontSize: FONT_SIZE,
        });
      }
      optY += optionHeights[i];
      if (i < options.length - 1) {
        this.drawHLine(col2X, col2X + COL_W[1], optY, '#000000', 0.5);
      }
    }

    // Col 3: Selected value (with wrapping, one by one, comma separated, center aligned)
    this.drawCell(col3X, this.cursorY, COL_W[2], rowH, col3Display, {
      bold: true, fontSize: FONT_SIZE, fillColor: OPT_BG, bgOpacity: 0.5, align: 'center', vAlign: 'middle',
    });

    this.cursorY += rowH;
  }

  /**
   * Draw a 3-column proximity/landmark row:
   *   Col 1: Bold label with LBL_BG
   *   Col 2: Stacked sub-labels (text wraps)
   *   Col 3: Stacked values with OPT_BG (text wraps)
   * Advances cursor.
   */
  drawProximityRow(label: string, subLabels: string[], values: string[]): void {
    const col1X = MARGIN_L;
    const col2X = MARGIN_L + COL_W[0];
    const col3X = MARGIN_L + COL_W[0] + COL_W[1];

    const subTextW = COL_W[1] - CELL_PAD_X * 2;
    const valTextW = COL_W[2] - CELL_PAD_X * 2;
    const count = Math.max(subLabels.length, values.length);

    // Calculate actual per-row heights (with per-item padding)
    let totalProximityH = 0;
    const rowHeights: number[] = [];
    for (let i = 0; i < count; i++) {
      const subLines = i < subLabels.length ? this.wrapText(subLabels[i], subTextW, FONT_SIZE) : [];
      const valLines = i < values.length ? this.wrapText(values[i], valTextW, FONT_SIZE) : [];
      const subH = subLines.length * FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2;
      const valH = valLines.length * FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2;
      const h = Math.max(subH, valH, FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2);
      rowHeights.push(h);
      totalProximityH += h;
    }

    const labelH = this.cellHeight(label, COL_W[0], { bold: true, fontSize: FONT_SIZE });
    const rowH = Math.max(labelH, totalProximityH);

    this.checkPageBreak(rowH);

    // Col 1: Label
    this.drawCell(col1X, this.cursorY, COL_W[0], rowH, label, {
      bold: true, fontSize: FONT_SIZE, fillColor: LBL_BG, bgOpacity: 0.5, vAlign: 'middle',
    });

    // Col 2: Sub-labels with wrapping
    this.drawRect(col2X, this.cursorY, COL_W[1], rowH, OPT_BG, '#000000', BORDER_W, 0.5);
    let subY = this.cursorY + CELL_PAD_Y;
    for (let i = 0; i < subLabels.length; i++) {
      const lines = this.wrapText(subLabels[i], subTextW, FONT_SIZE);
      const textH = lines.length * FONT_SIZE * LINE_HEIGHT;
      const textY = subY + (rowHeights[i] - textH) / 2;
      for (let j = 0; j < lines.length; j++) {
        this.drawTextAt(lines[j], col2X + CELL_PAD_X, textY + j * FONT_SIZE * LINE_HEIGHT, { fontSize: FONT_SIZE });
      }
      subY += rowHeights[i];
      if (i < subLabels.length - 1) {
        this.drawHLine(col2X, col2X + COL_W[1], subY, '#000000', 0.5);
      }
    }

    // Col 3: Values with wrapping
    this.drawRect(col3X, this.cursorY, COL_W[2], rowH, OPT_BG, '#000000', BORDER_W, 0.5);
    let valY = this.cursorY + CELL_PAD_Y;
    for (let i = 0; i < values.length; i++) {
      const lines = this.wrapText(values[i], valTextW, FONT_SIZE);
      const textH = lines.length * FONT_SIZE * LINE_HEIGHT;
      const textY = valY + (rowHeights[i] - textH) / 2;
      for (let j = 0; j < lines.length; j++) {
        this.drawTextAt(lines[j], col3X + CELL_PAD_X, textY + j * FONT_SIZE * LINE_HEIGHT, { fontSize: FONT_SIZE });
      }
      valY += rowHeights[i];
      if (i < values.length - 1) {
        this.drawHLine(col3X, col3X + COL_W[2], valY, '#000000', 0.5);
      }
    }

    this.cursorY += rowH;
  }

  /**
   * Draw the age option row: like optionRow but the selected *option* in col2 is bolded,
   * and col3 shows a separate actual value.
   * Text wraps within cells to prevent overflow.
   */
  drawAgeOptionRow(label: string, options: string[], selectedRange: string, actualValue: string): void {
    const col1X = MARGIN_L;
    const col2X = MARGIN_L + COL_W[0];
    const col3X = MARGIN_L + COL_W[0] + COL_W[1];

    const labelH = this.cellHeight(label, COL_W[0], { bold: true, fontSize: FONT_SIZE });
    const optionTextW = COL_W[1] - CELL_PAD_X * 2;
    const optionLineH = FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2;

    // Calculate actual heights per option (with per-item padding)
    let totalOptionsH = 0;
    const optionHeights: number[] = [];
    for (const opt of options) {
      const lines = this.wrapText(opt, optionTextW, FONT_SIZE);
      const h = Math.max(lines.length * FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2, optionLineH);
      optionHeights.push(h);
      totalOptionsH += h;
    }

    const valueH = actualValue ? this.cellHeight(actualValue, COL_W[2], { bold: true, fontSize: FONT_SIZE }) : (FONT_SIZE * LINE_HEIGHT + CELL_PAD_Y * 2);
    const rowH = Math.max(labelH, totalOptionsH, valueH);

    this.checkPageBreak(rowH);

    // Col 1: Label
    this.drawCell(col1X, this.cursorY, COL_W[0], rowH, label, {
      bold: true, fontSize: FONT_SIZE, fillColor: LBL_BG, bgOpacity: 0.5, vAlign: 'middle',
    });

    // Col 2: Options with selectedRange bolded (wrapped, per-item heights)
    this.drawRect(col2X, this.cursorY, COL_W[1], rowH, OPT_BG, '#000000', BORDER_W, 0.5);
    let optY = this.cursorY + CELL_PAD_Y;
    for (let i = 0; i < options.length; i++) {
      const optLines = this.wrapText(options[i], optionTextW, FONT_SIZE);
      const isBold = Boolean(selectedRange && options[i].toLowerCase() === selectedRange.toLowerCase());
      const textH = optLines.length * FONT_SIZE * LINE_HEIGHT;
      const textY = optY + (optionHeights[i] - textH) / 2;
      for (let j = 0; j < optLines.length; j++) {
        this.drawTextAt(optLines[j], col2X + CELL_PAD_X, textY + j * FONT_SIZE * LINE_HEIGHT, {
          bold: isBold, fontSize: FONT_SIZE,
        });
      }
      optY += optionHeights[i];
      if (i < options.length - 1) {
        this.drawHLine(col2X, col2X + COL_W[1], optY, '#000000', 0.5);
      }
    }

    // Col 3: Actual value (with wrapping) — empty string if no value
    this.drawCell(col3X, this.cursorY, COL_W[2], rowH, actualValue || '', {
      bold: true, fontSize: FONT_SIZE, fillColor: OPT_BG, bgOpacity: 0.5, align: 'center', vAlign: 'middle',
    });

    this.cursorY += rowH;
  }

  /**
   * Draw the 8-column floor valuation table.
   * Advances cursor.
   */
  drawFloorTable(
    headers: string[],
    rows: { name: string; area: string; rate: string; estimated: string; life: string; age: string; dep: string; netValue: string }[],
    totalLabel: string,
    totalValue: string,
  ): void {
    const numCols = 8;
    const colWidths = [
      Math.round(CONTENT_W * 0.12), // Floor
      Math.round(CONTENT_W * 0.12), // Area
      Math.round(CONTENT_W * 0.15), // Rate
      Math.round(CONTENT_W * 0.15), // Estimated
      Math.round(CONTENT_W * 0.08), // Life
      Math.round(CONTENT_W * 0.08), // Age
      Math.round(CONTENT_W * 0.09), // Dep%
      0, // Net Value (remainder)
    ];
    colWidths[7] = CONTENT_W - colWidths.slice(0, 7).reduce((a, b) => a + b, 0);

    // Calculate header height using text wrapping to prevent word clipping
    const headerLines = headers.map((h, c) => this.wrapText(h || '', colWidths[c] - CELL_PAD_X * 2, FONT_SIZE_TABLE_IBBI_COMPACT, true));
    const maxHdrLines = Math.max(2, ...headerLines.map(l => l.length));
    const headerRowH = maxHdrLines * FONT_SIZE_TABLE_IBBI_COMPACT * LINE_HEIGHT + CELL_PAD_Y * 2 + 2;

    this.checkPageBreak(headerRowH + 50);

    // Header row (LBL_BG bg @ 50% opacity, black text, wrapped in cells)
    let cx = MARGIN_L;
    for (let c = 0; c < numCols; c++) {
      this.drawCell(cx, this.cursorY, colWidths[c], headerRowH, headers[c], {
        bold: true,
        fontSize: FONT_SIZE_TABLE_IBBI_COMPACT,
        align: 'center',
        vAlign: 'middle',
        fillColor: LBL_BG,
        bgOpacity: BG_OPACITY,
      });
      cx += colWidths[c];
    }
    this.cursorY += headerRowH;

    // Data rows
    const aligns: ('left' | 'right' | 'center')[] = ['left', 'right', 'right', 'right', 'center', 'center', 'center', 'right'];
    for (let r = 0; r < rows.length; r++) {
      const row = rows[r];
      const vals = [row.name, row.area, row.rate, row.estimated, row.life, row.age, row.dep, row.netValue];

      // Calculate dynamic row height to allow multi-line wrapped text
      const cellLines = vals.map((v, c) => this.wrapText(v || '', colWidths[c] - CELL_PAD_X * 2, FONT_SIZE_TABLE_IBBI_COMPACT));
      const maxLines = Math.max(1, ...cellLines.map(l => l.length));
      const dynamicRowH = maxLines * FONT_SIZE_TABLE_IBBI_COMPACT * LINE_HEIGHT + CELL_PAD_Y * 2 + 2;

      this.checkPageBreak(dynamicRowH);

      cx = MARGIN_L;
      for (let c = 0; c < numCols; c++) {
        this.drawCell(cx, this.cursorY, colWidths[c], dynamicRowH, vals[c], {
          fontSize: FONT_SIZE_TABLE_IBBI_COMPACT,
          align: aligns[c],
          vAlign: 'middle',
        });
        cx += colWidths[c];
      }
      this.cursorY += dynamicRowH;
    }

    // Total row
    const totalRowH = FONT_SIZE_TABLE_IBBI_COMPACT * LINE_HEIGHT + CELL_PAD_Y * 2 + 2;
    this.checkPageBreak(totalRowH);
    const totalLabelW = colWidths.slice(0, 7).reduce((a, b) => a + b, 0);
    this.drawCell(MARGIN_L, this.cursorY, totalLabelW, totalRowH, totalLabel, {
      bold: true, fontSize: FONT_SIZE_TABLE_IBBI_COMPACT, fillColor: LBL_BG, bgOpacity: 0.5, vAlign: 'middle',
    });
    this.drawCell(MARGIN_L + totalLabelW, this.cursorY, colWidths[7], totalRowH, totalValue, {
      bold: true, fontSize: FONT_SIZE_TABLE_IBBI_COMPACT, fillColor: OPT_BG, bgOpacity: 0.5, align: 'right', vAlign: 'middle',
    });
    this.cursorY += totalRowH;
  }

  // ─── High-Level Content Methods ────────────────────────────────

  /**
   * Draw a plain text block (like "To", date, ref, paragraphs).
   * Automatically uses justified alignment for multi-line paragraphs.
   * Advances cursor.
   */
  drawTextBlock(text: string, opts?: DrawTextOptions): void {
    const fontSize = opts?.fontSize || FONT_SIZE;
    const indent = opts?.indent || 0;
    const maxWidth = (opts?.maxWidth || CONTENT_W) - indent;
    const lineH = fontSize * LINE_HEIGHT;
    const lines = this.wrapText(text, maxWidth, fontSize, opts?.bold, opts?.italic);
    const totalH = lines.length * lineH;

    this.checkPageBreak(totalH);

    const align = opts?.align ?? (lines.length > 1 ? 'justify' : 'left');
    this.drawWrappedTextAt(text, MARGIN_L + indent, this.cursorY, maxWidth, {
      ...opts, align, maxWidth,
    });

    this.cursorY += totalH;
  }

  /**
   * Draw a bullet point with a hanging indent.
   * The label (e.g. "a.", "b.") is drawn on the left, and the text wraps
   * at a consistent indent so continuation lines align with the first line of text.
   * Advances cursor.
   */

  /**
   * Draw a letter bullet with rich text segments.
   * Advances cursor.
   */
  drawRichLetterBullet(label: string, segments: TextSegment[], opts?: { labelIndent?: number; textIndent?: number; fontSize?: number }): void {
    const fontSize = opts?.fontSize || FONT_SIZE;
    const labelIndent = opts?.labelIndent ?? 0;
    const textIndent = opts?.textIndent ?? 25;
    const maxWidth = (CONTENT_W) - textIndent;
    
    const h = this.measureRichTextHeight(segments, maxWidth, fontSize);
    this.checkPageBreak(h);

    this.drawTextAt(label, MARGIN_L + labelIndent, this.cursorY, { fontSize, bold: false });
    const consumed = this.drawRichTextAt(segments, MARGIN_L + textIndent, this.cursorY, maxWidth, fontSize, true);
    
    this.cursorY += consumed;
  }

  drawLetterBullet(label: string, text: string, opts?: DrawTextOptions & { labelIndent?: number; textIndent?: number }): void {
    const fontSize = opts?.fontSize || FONT_SIZE;
    const lineH = fontSize * LINE_HEIGHT;
    const labelIndent = opts?.labelIndent ?? 0;
    const textIndent = opts?.textIndent ?? 25;
    const maxTextWidth = (opts?.maxWidth || CONTENT_W) - textIndent;
    const lines = this.wrapText(text, maxTextWidth, fontSize, opts?.bold, opts?.italic);
    const totalH = lines.length * lineH;

    this.checkPageBreak(totalH);

    // Draw the label (e.g. "a.") on the left
    this.drawTextAt(label, MARGIN_L + labelIndent, this.cursorY, {
      fontSize, bold: false,
    });

    // Draw all text lines with justified alignment
    const align = opts?.align ?? (lines.length > 1 ? 'justify' : 'left');
    this.drawWrappedTextAt(text, MARGIN_L + textIndent, this.cursorY, maxTextWidth, {
      ...opts, align, maxWidth: maxTextWidth,
    });

    this.cursorY += totalH;
  }

  /**
   * Draw a rich text block with mixed bold/regular segments.
   * Advances cursor.
   */
  drawRichTextBlock(segments: TextSegment[], opts?: { fontSize?: number }): void {
    const fontSize = opts?.fontSize || FONT_SIZE;
    const maxWidth = CONTENT_W - CELL_PAD_X;
    const h = this.measureRichTextHeight(segments, maxWidth, fontSize);

    this.checkPageBreak(h);

    const consumed = this.drawRichTextAt(segments, MARGIN_L, this.cursorY, maxWidth, fontSize);
    this.cursorY += consumed;
  }

  /**
   * Draw a centered title.
   * Advances cursor.
   */
  drawCenteredTitle(text: string, fontSize?: number): void {
    const fs = fontSize || FONT_SIZE_HEADER;
    const lineH = fs * LINE_HEIGHT;
    // Require an extra 60pt of space to prevent orphaned headings
    this.checkPageBreak(lineH + 60);
    this.drawTextAt(text, MARGIN_L, this.cursorY, {
      bold: true, fontSize: fs, align: 'center', maxWidth: CONTENT_W,
    });
    this.cursorY += lineH;
  }

  /**
   * Draw a bordered certificate box with rich text content.
   * Advances cursor.
   */
  drawCertificateBox(lines: { segments: TextSegment[]; bold?: boolean }[]): void {
    const boxPad = 8;
    const fs = FONT_SIZE;
    const lineH = fs * LINE_HEIGHT;
    const innerW = CONTENT_W - boxPad * 2;

    // Measure total height
    let totalTextH = 0;
    for (const line of lines) {
      if (line.segments.length > 0) {
        totalTextH += this.measureRichTextHeight(line.segments, innerW, fs);
      }
      totalTextH += 2; // spacing between lines
    }
    const boxH = totalTextH + boxPad * 2;

    this.checkPageBreak(boxH);

    // Draw box border
    this.drawRect(MARGIN_L, this.cursorY, CONTENT_W, boxH, undefined, '#000000', 1.5);

    // Draw content
    let yOff = this.cursorY + boxPad;
    for (const line of lines) {
      if (line.segments.length > 0) {
        const consumed = this.drawRichTextAt(line.segments, MARGIN_L + boxPad, yOff, innerW, fs);
        yOff += consumed;
      }
      yOff += 2;
    }

    this.cursorY += boxH;
  }

  /**
   * Draw a right-aligned signature block.
   * Advances cursor.
   */
  drawSignatureBlock(lines: { text: string; bold?: boolean; italic?: boolean; fontSize?: number }[]): void {
    const lineH = FONT_SIZE * LINE_HEIGHT;
    const totalH = lines.length * lineH + 20; // extra spacing at top

    this.checkPageBreak(totalH);
    this.cursorY += 20; // gap before signature

    for (const line of lines) {
      const fs = line.fontSize || FONT_SIZE;
      this.drawTextAt(line.text, MARGIN_L, this.cursorY, {
        bold: line.bold, italic: line.italic, fontSize: fs, align: 'right', maxWidth: CONTENT_W,
      });
      this.cursorY += fs * LINE_HEIGHT;
    }
  }

  /**
   * Draw a split signature block: left items on the left, right items on the right.
   * Matches IBBI sample layout: Place on left, Signature + Name on right.
   */
  drawSplitSignatureBlock(
    leftLines: { text: string; bold?: boolean; italic?: boolean; fontSize?: number }[],
    rightLines: { text: string; bold?: boolean; italic?: boolean; fontSize?: number }[]
  ): void {
    const lineH = FONT_SIZE * LINE_HEIGHT;
    const maxLines = Math.max(leftLines.length, rightLines.length);
    const totalH = maxLines * lineH + 20;

    this.checkPageBreak(totalH);
    this.cursorY += 20; // gap before signature

    const halfW = CONTENT_W / 2;

    // Draw right lines first (they start from the top of the block)
    let rightY = this.cursorY;
    for (const line of rightLines) {
      const fs = line.fontSize || FONT_SIZE;
      this.drawTextAt(line.text, MARGIN_L + halfW, rightY, {
        bold: line.bold, italic: line.italic, fontSize: fs, align: 'right', maxWidth: halfW,
      });
      rightY += fs * LINE_HEIGHT;
    }

    // Draw left lines (aligned to bottom of block, matching right side)
    const leftStartY = this.cursorY + (maxLines - leftLines.length) * lineH;
    let leftY = leftStartY;
    for (const line of leftLines) {
      const fs = line.fontSize || FONT_SIZE;
      this.drawTextAt(line.text, MARGIN_L, leftY, {
        bold: line.bold, italic: line.italic, fontSize: fs,
      });
      leftY += fs * LINE_HEIGHT;
    }

    this.cursorY += maxLines * lineH;
  }

  /**
   * Draw two text items on the same line: one left-aligned, one right-aligned.
   * Advances cursor by one line.
   */
  drawSplitLine(
    leftText: string,
    rightText: string,
    opts?: { bold?: boolean; italic?: boolean; fontSize?: number }
  ): void {
    const fs = opts?.fontSize || FONT_SIZE;
    const lineH = fs * LINE_HEIGHT;
    this.checkPageBreak(lineH);

    // Left text
    this.drawTextAt(leftText, MARGIN_L, this.cursorY, {
      bold: opts?.bold, italic: opts?.italic, fontSize: fs,
    });

    // Right text
    this.drawTextAt(rightText, MARGIN_L, this.cursorY, {
      bold: opts?.bold, italic: opts?.italic, fontSize: fs, align: 'right', maxWidth: CONTENT_W,
    });

    this.cursorY += lineH;
  }

  // ─── Image Support ─────────────────────────────────────────────

  /**
   * Embed an image (PNG or JPEG bytes) and draw it.
   * Returns the embedded image for reuse, or null on failure.
   */
  /**
   * Draw a title + image as a single atomic block.
   * Both heading and image are guaranteed to be on the same page.
   * If they don't fit together, a page break occurs BEFORE the title.
   */
  async drawTitledImageBlock(
    title: string,
    imageBytes: Uint8Array,
    titleOpts?: DrawTextOptions,
    imageOpts?: {
      maxWidth?: number;
      maxHeight?: number;
      centered?: boolean;
    }
  ): Promise<void> {
    if (!imageBytes || imageBytes.length === 0) return;

    // 1. Embed image to get actual dimensions
    let img: PDFImage;
    try {
      try {
        img = await this.doc.embedPng(imageBytes);
      } catch {
        img = await this.doc.embedJpg(imageBytes);
      }
    } catch {
      return;
    }

    // 2. Calculate scaled image dimensions
    const maxW = imageOpts?.maxWidth || CONTENT_W * 0.85;
    const maxH = imageOpts?.maxHeight || 400;
    let w = img.width;
    let h = img.height;
    if (w > maxW) { h = h * (maxW / w); w = maxW; }
    if (h > maxH) { w = w * (maxH / h); h = maxH; }

    // 3. Calculate title height
    const fontSize = titleOpts?.fontSize || FONT_SIZE;
    const indent = titleOpts?.indent || 0;
    const titleMaxW = (titleOpts?.maxWidth || CONTENT_W) - indent;
    const lineH = fontSize * LINE_HEIGHT;
    const titleLines = this.wrapText(title, titleMaxW, fontSize, titleOpts?.bold, titleOpts?.italic);
    const titleH = titleLines.length * lineH;

    // 4. Combined height: title + spacing + image + padding
    const totalH = titleH + 4 + h + 8;

    // 5. Single page break check for the entire block
    this.checkPageBreak(totalH);

    // 6. Draw the title
    for (let i = 0; i < titleLines.length; i++) {
      this.drawTextAt(titleLines[i], MARGIN_L + indent, this.cursorY + i * lineH, {
        ...titleOpts, maxWidth: titleMaxW,
      });
    }
    this.cursorY += titleH + 4;

    // 7. Draw the image
    const x = imageOpts?.centered ? MARGIN_L + (CONTENT_W - w) / 2 : MARGIN_L;
    const pY = this.pdfY(this.cursorY) - h;
    this.page.drawImage(img, { x, y: pY, width: w, height: h });
    this.cursorY += h + 4;
  }

  async drawImageBlock(
    imageBytes: Uint8Array,
    opts?: {
      maxWidth?: number;
      maxHeight?: number;
      caption?: string;
      centered?: boolean;
      borderColor?: string;
      borderWidth?: number;
    }
  ): Promise<void> {
    if (!imageBytes || imageBytes.length === 0) return;

    let img: PDFImage;
    try {
      try {
        img = await this.doc.embedPng(imageBytes);
      } catch {
        img = await this.doc.embedJpg(imageBytes);
      }
    } catch {
      return; // unsupported format
    }

    const maxW = opts?.maxWidth || CONTENT_W * 0.85;
    const maxH = opts?.maxHeight || 400;

    // Scale to fit
    let w = img.width;
    let h = img.height;
    if (w > maxW) { h = h * (maxW / w); w = maxW; }
    if (h > maxH) { w = w * (maxH / h); h = maxH; }

    const captionH = opts?.caption ? FONT_SIZE_CAPTION * LINE_HEIGHT + 4 : 0;
    const totalH = h + captionH + 8;

    this.checkPageBreak(totalH);

    const x = opts?.centered ? MARGIN_L + (CONTENT_W - w) / 2 : MARGIN_L;
    const pY = this.pdfY(this.cursorY) - h;

    this.page.drawImage(img, { x, y: pY, width: w, height: h });
    if (opts?.borderColor) {
      this.page.drawRectangle({
        x, y: pY, width: w, height: h,
        borderColor: hexToRgb(opts.borderColor),
        borderWidth: opts.borderWidth || 2,
      });
    }
    this.cursorY += h + 4;

    if (opts?.caption) {
      this.drawTextAt(opts.caption, MARGIN_L, this.cursorY, {
        italic: true, fontSize: FONT_SIZE_CAPTION, align: 'center', maxWidth: CONTENT_W,
      });
      this.cursorY += FONT_SIZE_CAPTION * LINE_HEIGHT + 4;
    }
  }

  /**
   * Draw two images side by side with captions.
   * Dynamically sizes images based on actual aspect ratio to reduce whitespace.
   */
  async drawImagePair(
    img1Bytes: Uint8Array, caption1: string,
    img2Bytes: Uint8Array | null, caption2: string,
  ): Promise<void> {
    const gap = 8;
    const imgW = (CONTENT_W - gap) / 2; // half width minus gap
    const maxImgH = 220; // max height cap
    const captionH = FONT_SIZE_CAPTION * LINE_HEIGHT + 2;

    // Embed images first to get actual dimensions
    let img1: PDFImage | null = null;
    let img2: PDFImage | null = null;

    if (img1Bytes && img1Bytes.length > 0) {
      try { img1 = await this.doc.embedPng(img1Bytes); } catch {
        try { img1 = await this.doc.embedJpg(img1Bytes); } catch { /* skip */ }
      }
    }
    if (img2Bytes && img2Bytes.length > 0) {
      try { img2 = await this.doc.embedPng(img2Bytes); } catch {
        try { img2 = await this.doc.embedJpg(img2Bytes); } catch { /* skip */ }
      }
    }

    // Calculate actual draw sizes
    const calcSize = (img: PDFImage) => {
      let w = img.width, h = img.height;
      if (w > imgW) { h = h * (imgW / w); w = imgW; }
      if (h > maxImgH) { w = w * (maxImgH / h); h = maxImgH; }
      return { w, h };
    };

    const s1 = img1 ? calcSize(img1) : { w: 0, h: 0 };
    const s2 = img2 ? calcSize(img2) : { w: 0, h: 0 };
    const rowImgH = Math.max(s1.h, s2.h); // tallest image determines row height
    const pairH = rowImgH + captionH + 6;

    this.checkPageBreak(pairH);

    // Draw Image 1
    if (img1) {
      const x1 = MARGIN_L;
      const cx = x1 + (imgW - s1.w) / 2;
      const pY = this.pdfY(this.cursorY + (rowImgH - s1.h)) - s1.h; // bottom-align
      this.page.drawImage(img1, { x: cx, y: pY, width: s1.w, height: s1.h });

      // Caption 1 (non-bold, Times-Italic, 10pt)
      if (caption1 && caption1.trim().length > 0) {
        this.drawTextAt(caption1.trim(), x1, this.cursorY + rowImgH + 2, {
          italic: true, fontSize: FONT_SIZE_CAPTION, align: 'center', maxWidth: imgW,
        });
      }
    }

    // Draw Image 2
    if (img2) {
      const x2 = MARGIN_L + imgW + gap;
      const cx = x2 + (imgW - s2.w) / 2;
      const pY = this.pdfY(this.cursorY + (rowImgH - s2.h)) - s2.h; // bottom-align
      this.page.drawImage(img2, { x: cx, y: pY, width: s2.w, height: s2.h });

      // Caption 2 (non-bold, Times-Italic, 10pt)
      if (caption2 && caption2.trim().length > 0) {
        this.drawTextAt(caption2.trim(), x2, this.cursorY + rowImgH + 2, {
          italic: true, fontSize: FONT_SIZE_CAPTION, align: 'center', maxWidth: imgW,
        });
      }
    }

    this.cursorY += pairH;
  }

  // ─── Data Table (for Annexure Excel data) ───────────────────────

  /**
   * Draw a generic data table from a 2D string array (headers + rows).
   * Auto-fits column widths proportionally. Handles page breaks.
   */
  drawDataTable(headers: string[], rows: string[][], customFontSize?: number): void {
    if (headers.length === 0) return;

    const numCols = headers.length;
    const isFullWidth = (arr: string[]) => arr.length > 0 && arr[0].trim() !== '' && arr.slice(1).every(c => !c || c.trim() === '');

    // Calculate column widths proportional to content
    const maxColChars = Array(numCols).fill(3);
    
    // Increase minimum chars slightly to prevent tight wrapping on headers
    if (!isFullWidth(headers)) {
      headers.forEach((h, i) => { if (h && h.length + 2 > maxColChars[i]) maxColChars[i] = h.length + 2; });
    }
    
    for (const row of rows) {
      if (isFullWidth(row)) continue;
      let i = 0;
      while (i < numCols) {
        let cellText = row[i] || '';
        let colspan = 1;
        if (cellText.startsWith('!!SPAN:')) {
          const match = cellText.match(/^!!SPAN:(\d+)!!(.*)/);
          if (match) {
            colspan = parseInt(match[1]);
            cellText = match[2];
          }
        }
        
        cellText = cellText.replace(/^(!!RIGHT!!|!!CENTER!!|!!BOLD!!)+/g, '');
        cellText = cellText.replace(/^!!FONTSIZE:\d+!!/g, '');
        
        if (colspan === 1 && cellText.length + 1 > maxColChars[i]) {
          maxColChars[i] = cellText.length + 1;
        }
        i += colspan;
      }
    }

    // Explicitly boost Mouza column to prevent wrapping due to long texts in other columns
    if (headers[0] === 'Mouza') {
      maxColChars[0] = Math.max(maxColChars[0], 12);
    }

    const totalChars = maxColChars.reduce((a, b) => a + b, 0);
    // Increased absolute minimum width slightly from 30 to 35 to prevent single-word crushing
    const colWidths = maxColChars.map(c => Math.max((c / totalChars) * CONTENT_W, 35));

    // Normalize widths to exactly fill CONTENT_W
    const widthSum = colWidths.reduce((a, b) => a + b, 0);
    const scale = CONTENT_W / widthSum;
    const finalWidths = colWidths.map(w => w * scale);

    // Smart table font size: Font 12 for standard (<=3 cols), Font 10 for compact (>=4 cols or wide content)
    const fontSize = customFontSize || (numCols >= 4 || finalWidths.some(w => w < 85) ? FONT_SIZE_TABLE_IBBI_COMPACT : FONT_SIZE_TABLE_IBBI);
    
    

    // Draw header row
    let headerH = 0;
    const headerIsFull = isFullWidth(headers);
    if (headerIsFull) {
      const lines = this.wrapText(headers[0], CONTENT_W - CELL_PAD_X * 2, fontSize, true);
      headerH = lines.length * fontSize * LINE_HEIGHT + CELL_PAD_Y * 2;
    } else {
      headerH = Math.max(...headers.map((h, i) => {
        const lines = this.wrapText(h, finalWidths[i] - CELL_PAD_X * 2, fontSize, true);
        return lines.length * fontSize * LINE_HEIGHT + CELL_PAD_Y * 2;
      }));
    }

    // Pre-calculate all row heights to determine if entire table fits on current page
    let totalTableHeight = headerH;
    const rowHeights: number[] = [];
    for (const row of rows) {
      const rowIsFull = isFullWidth(row);
      let rowH = 0;
      
      if (rowIsFull) {
        let isBold = row[0].includes('!!BOLD!!');
        let txt = row[0].replace(/^(!!RIGHT!!|!!CENTER!!|!!BOLD!!)+/g, '');
        let cellFs = fontSize;
        const fsMatch = txt.match(/^!!FONTSIZE:(\d+)!!/);
        if (fsMatch) { cellFs = parseInt(fsMatch[1]); txt = txt.substring(fsMatch[0].length); }
        const lines = this.wrapText(txt, CONTENT_W - CELL_PAD_X * 2, cellFs, isBold);
        rowH = lines.length * cellFs * LINE_HEIGHT + CELL_PAD_Y * 2;
      } else {
        const cellHeights: number[] = [];
        for (let c = 0; c < numCols; c++) {
          let cellText = row[c] || '';
          let colspan = 1;
          let isBold = false;
          if (cellText.startsWith('!!SPAN:')) {
            const match = cellText.match(/^!!SPAN:(\d+)!!(.*)/);
            if (match) {
              colspan = parseInt(match[1]);
              cellText = match[2];
            }
          }
          if (cellText.includes('!!BOLD!!')) {
            isBold = true;
          }
          cellText = cellText.replace(/^(!!RIGHT!!|!!CENTER!!|!!BOLD!!)+/g, '');
          let cellFs = fontSize;
          const fsMatch = cellText.match(/^!!FONTSIZE:(\d+)!!/);
          if (fsMatch) { cellFs = parseInt(fsMatch[1]); cellText = cellText.substring(fsMatch[0].length); }
          
          let cellW = 0;
          for (let i = 0; i < colspan && c + i < numCols; i++) {
            cellW += finalWidths[c + i];
          }
          const lines = this.wrapText(cellText, cellW - CELL_PAD_X * 2, cellFs, isBold);
          cellHeights.push(lines.length * cellFs * LINE_HEIGHT + CELL_PAD_Y * 2);
          c += (colspan - 1);
        }
        rowH = Math.max(...cellHeights, fontSize * LINE_HEIGHT + CELL_PAD_Y * 2);
      }
      rowHeights.push(rowH);
      totalTableHeight += rowH;
    }

    const availableSpace = PAGE_H - MARGIN_B - this.cursorY;
    const maxPageSpace = PAGE_H - MARGIN_T - MARGIN_B;

    if (totalTableHeight > availableSpace && totalTableHeight <= maxPageSpace) {
      this.addPage();
    } else if (totalTableHeight > maxPageSpace) {
      this.checkPageBreak(headerH + 40);
    }

    let x = MARGIN_L;
    if (headerIsFull) {
      this.drawCell(x, this.cursorY, CONTENT_W, headerH, headers[0], {
        bold: true, fontSize, fillColor: LBL_BG, bgOpacity: 0.6,
      });
    } else {
      for (let c = 0; c < numCols; c++) {
        this.drawCell(x, this.cursorY, finalWidths[c], headerH, headers[c], {
          bold: true, fontSize, fillColor: LBL_BG, bgOpacity: 0.6,
        });
        x += finalWidths[c];
      }
    }
    this.cursorY += headerH;

    // Draw data rows
    let rowIndex = 0;
    for (const row of rows) {
      const rowIsFull = isFullWidth(row);
      const rowH = rowHeights[rowIndex++];

      this.checkPageBreak(rowH);

      x = MARGIN_L;
      if (rowIsFull) {
        let txt = row[0];
        let bold = false;
        let align: 'left' | 'center' | 'right' = 'left';
        let cellFs = fontSize;
        
        while (txt.startsWith('!!')) {
          if (txt.startsWith('!!RIGHT!!')) { align = 'right'; txt = txt.substring(9); }
          else if (txt.startsWith('!!CENTER!!')) { align = 'center'; txt = txt.substring(10); }
          else if (txt.startsWith('!!BOLD!!')) { bold = true; txt = txt.substring(8); }
          else break;
        }
        const fsMatch2 = txt.match(/^!!FONTSIZE:(\d+)!!/);
        if (fsMatch2) { cellFs = parseInt(fsMatch2[1]); txt = txt.substring(fsMatch2[0].length); }
        
        this.drawCell(x, this.cursorY, CONTENT_W, rowH, txt, { fontSize: cellFs, bold, align });
      } else {
        for (let c = 0; c < numCols; c++) {
          let cellText = row[c] || '';
          let colspan = 1;
          let bold = false;
          let align: 'left' | 'center' | 'right' | 'justify' = 'left';

          if (cellText.startsWith('!!SPAN:')) {
            const match = cellText.match(/^!!SPAN:(\d+)!!(.*)/);
            if (match) {
              colspan = parseInt(match[1]);
              cellText = match[2];
            }
          }
          
          while (cellText.startsWith('!!')) {
            if (cellText.startsWith('!!RIGHT!!')) { align = 'right'; cellText = cellText.substring(9); }
            else if (cellText.startsWith('!!CENTER!!')) { align = 'center'; cellText = cellText.substring(10); }
            else if (cellText.startsWith('!!JUSTIFY!!')) { align = 'justify'; cellText = cellText.substring(11); }
            else if (cellText.startsWith('!!BOLD!!')) { bold = true; cellText = cellText.substring(8); }
            else break;
          }
          let cellFs2 = fontSize;
          const fsMatch3 = cellText.match(/^!!FONTSIZE:(\d+)!!/);
          if (fsMatch3) { cellFs2 = parseInt(fsMatch3[1]); cellText = cellText.substring(fsMatch3[0].length); }
          
          let cellW = 0;
          for (let i = 0; i < colspan && c + i < numCols; i++) {
            cellW += finalWidths[c + i];
          }
          if (align === 'left' && cellW >= 150 && cellText.length > 60 && !/^[0-9.,Rs\s/-]+$/i.test(cellText)) {
            align = 'justify';
          }
          
          this.drawCell(x, this.cursorY, cellW, rowH, cellText, { fontSize: cellFs2, bold, align });
          x += cellW;
          c += (colspan - 1);
        }
      }
      this.cursorY += rowH;
    }
  }

  // ─── TOC and Page Number Support ─────────────────────────────────

  private tocPlaceholders: { pageIndex: number; x: number; y: number; id: string }[] = [];

  getPageCount(): number {
    return this.doc.getPages().length;
  }

  drawTOCRow(title: string, id: string): void {
    const isSub = title.startsWith('    ');
    const fontSize = 12; // Force all to size 12 as requested
    const font = this.fontBold; // Force all to bold as requested
    
    // Calculate widths
    const trimmedTitle = title.trim();
    const indent = isSub ? 20 : 0;
    const titleW = font.widthOfTextAtSize(trimmedTitle, fontSize);
    const dotW = font.widthOfTextAtSize('.', fontSize);
    
    const startX = MARGIN_L + indent;
    const pY = this.pdfY(this.cursorY);
    
    // Draw the title
    this.page.drawText(trimmedTitle, {
      x: startX,
      y: pY,
      size: fontSize,
      font: font,
    });
    
    // Draw dot leaders
    const dotStartX = startX + titleW + 5;
    const dotEndX = MARGIN_L + CONTENT_W - 30; // Leave space for page number
    const spaceForDots = dotEndX - dotStartX;
    if (spaceForDots > dotW) {
      const numDots = Math.floor(spaceForDots / dotW);
      this.page.drawText('.'.repeat(numDots), {
        x: dotStartX,
        y: pY,
        size: fontSize,
        font: font,
      });
    }

    // Save placeholder for page number
    this.tocPlaceholders.push({
      pageIndex: this.doc.getPages().indexOf(this.page),
      x: dotEndX + 5,
      y: pY,
      id: id,
    });
    
    this.advanceCursor(fontSize * LINE_HEIGHT);
  }

  fillTOCPageNumbers(pageMap: Record<string, number>): void {
    const pages = this.doc.getPages();
    for (const p of this.tocPlaceholders) {
      const pageNum = pageMap[p.id];
      if (pageNum !== undefined) {
        const page = pages[p.pageIndex];
        const text = String(pageNum);
        page.drawText(text, {
          x: p.x,
          y: p.y,
          size: 12,
          font: this.fontBold, // all TOC text is bold
        });
      }
    }
  }

  private drawPageNumbers(): void {
    const pages = this.doc.getPages();
    // Start drawing from page 2 (index 1) to skip cover, or draw on all? Image 1 has page number on TOC.
    // Let's draw on all pages except the cover page (index 0).
    for (let i = 1; i < pages.length; i++) {
      const page = pages[i];
      const text = String(i + 1);
      const textW = this.fontRegular.widthOfTextAtSize(text, 10);
      page.drawText(text, {
        x: MARGIN_L + CONTENT_W - textW, // Aligned to the right
        y: MARGIN_B / 2, // Bottom margin
        size: 10,
        font: this.fontRegular,
      });
    }
  }

  // ─── Output ────────────────────────────────────────────────────

  /** Generate the PDF as a Blob */
  async toBlob(): Promise<Blob> {
    this.drawPageNumbers();
    const bytes = await this.doc.save();
    return new Blob([bytes] as any, { type: 'application/pdf' });
  }
}
