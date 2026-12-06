import { createRequire } from 'node:module';
import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';
import { processDocument } from '../../src/core/processor.js';
import { isBoldFontName } from '../../src/core/text/fontWeight.js';
import { formatMarkdown } from '../../src/output/markdown.js';
import { formatXml } from '../../src/output/xml.js';

const NOTO_SANS_JP = createRequire(import.meta.url).resolve(
  '@expo-google-fonts/noto-sans-jp/400Regular/NotoSansJP_400Regular.ttf',
);

interface Sheet {
  legend?: string;
  /** Rows of [label, ...values]; a value ending in `*` is set in bold (the star is not printed). */
  rows: string[][];
  boldHeader?: boolean;
  boldStub?: boolean;
}

async function sheetPdf({ legend, rows, boldHeader = true, boldStub = false }: Sheet): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  const doc = new PDFDocument({ size: [612, 792], margin: 0 });
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolveDone) => doc.on('end', resolveDone));
  doc.font('Helvetica-Bold').fontSize(16).text('Price list', 72, 60, { lineBreak: false });
  const header = ['Item', 'Q1', 'Q2', 'Q3', 'Q4'];
  header.forEach((text, c) => {
    doc
      .font(boldHeader ? 'Helvetica-Bold' : 'Helvetica')
      .fontSize(10)
      .text(text, 72 + c * 90, 100, { lineBreak: false });
  });
  rows.forEach((row, r) => {
    row.forEach((value, c) => {
      const bold = c === 0 ? boldStub : value.endsWith('*');
      doc
        .font(bold ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(10)
        .text(value.replace(/\*$/, ''), 72 + c * 90, 120 + r * 18, { lineBreak: false });
    });
  });
  if (legend)
    doc
      .font(/\p{Script=Han}/u.test(legend) ? NOTO_SANS_JP : 'Helvetica')
      .fontSize(9)
      .text(legend, 72, 140 + rows.length * 18, { lineBreak: false });
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

const ROWS = [
  ['Apples', '12.40', '13.10*', '11.80', '14.20*'],
  ['Pears', '9.60*', '10.20', '10.90', '9.90'],
  ['Plums', '7.30', '7.10', '8.40*', '8.80'],
  ['Cherries', '21.50', '22.00*', '19.70', '20.40'],
];

async function read(sheet: Sheet) {
  const sourceData = await sheetPdf(sheet);
  return processDocument('bold-sheet.pdf', { sourceData, noCache: true, layout: true });
}

const boldTexts = (result: Awaited<ReturnType<typeof read>>) =>
  (result.pages[0].layout?.tables ?? []).flatMap((table) =>
    table.rows.flatMap((row) => row.cells.filter((cell) => cell.bold).map((cell) => cell.text)),
  );

describe('bold table cells', () => {
  it('marks the bold values when the page says what bold means', async () => {
    const result = await read({ legend: 'Prices in bold are estimates.', rows: ROWS });
    expect(boldTexts(result)).toEqual(['13.10', '14.20', '9.60', '8.40', '22.00']);

    const markdown = formatMarkdown(result, { layout: true });
    expect(markdown).toContain('**bold** = set in bold');
    expect(markdown).toContain('| Apples | 12.40 | **13.10** | 11.80 | **14.20** |');
    // The all-bold header row is a heading, not the coded meaning.
    expect(markdown).toContain('| Item | Q1 | Q2 | Q3 | Q4 |');
    expect(formatXml(result)).toContain('bold="true">13.10</cell>');
  });

  it('reads a Japanese 太字 legend the same way', async () => {
    const result = await read({ legend: '太字は見込み値', rows: ROWS });
    expect(boldTexts(result)).toHaveLength(5);
  });

  it('marks nothing without a legend', async () => {
    const result = await read({ rows: ROWS });
    expect(result.pages[0].layout?.tables?.length).toBeGreaterThan(0);
    expect(boldTexts(result)).toEqual([]);
    expect(formatMarkdown(result, { layout: true })).not.toContain('set in bold');
  });

  it('marks nothing when bold only sets the stub column apart from the values', async () => {
    const plain = ROWS.map((row) => row.map((value) => value.replace(/\*$/, '')));
    const result = await read({ legend: 'Totals are shown in bold.', rows: plain, boldStub: true });
    expect(boldTexts(result)).toEqual([]);
  });

  it('marks nothing when whole rows are bold', async () => {
    const rows = ROWS.map((row, r) =>
      r === 3 ? row.map((value) => `${value.replace(/\*$/, '')}*`) : row.map((value) => value.replace(/\*$/, '')),
    );
    const result = await read({ legend: 'Totals are shown in bold.', rows, boldStub: false });
    // The last row's label is regular, its values all bold: label vs values differ in kind, so nothing splits.
    expect(boldTexts(result)).toEqual([]);
  });
});

describe('isBoldFontName', () => {
  it.each([
    'Helvetica-Bold',
    'ABCDEF+TimesNewRomanPS-BoldMT',
    'NotoSansJP-Black',
    'Futura-Demi',
    'HiraKakuProN-W6',
    'Arial-BoldItalicMT',
    'Roboto-SemiBold',
    'CWKEHD+NimbusRomNo9L-Medi',
    'NimbusRomNo9L-MediItal',
    'CMBX10',
    'SFBX1200',
  ])('%s is bold', (name) => {
    expect(isBoldFontName(name)).toBe(true);
  });

  it.each([
    undefined,
    'Helvetica',
    'F1',
    'ABCDEF+NotoSansJP-Regular',
    'HiraMinProN-W3',
    'Avenir-DemiLight',
    'BBOLDA+Helvetica',
    'Roboto-Medium',
    'CMR10',
    'CMSY10',
  ])('%s is not bold', (name) => {
    expect(isBoldFontName(name)).toBe(false);
  });
});
