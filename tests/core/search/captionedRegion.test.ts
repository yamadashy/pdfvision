import PDFDocument from 'pdfkit';
import { describe, expect, it } from 'vitest';
import { processFile } from '../../../src/core/processor.js';
import { captionedRegionForBox } from '../../../src/core/search/captionedRegion.js';
import type { VisualRegion } from '../../../src/types/index.js';

function region(overrides: Partial<VisualRegion> & Pick<VisualRegion, 'x' | 'y' | 'width' | 'height'>): VisualRegion {
  return { kind: 'table', areaRatio: 0.1, sourceCount: 1, sources: [], reason: 'test', ...overrides };
}

const CAPTION = { text: 'Table 2: BLEU scores', relation: 'caption' as const, x: 100, y: 60, width: 300, height: 12 };
const TABLE_2 = region({ x: 90, y: 80, width: 320, height: 150, associatedText: [CAPTION] });

describe('captionedRegionForBox', () => {
  it('returns the region joined with its caption for a hit in the caption', () => {
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [TABLE_2])).toEqual({
      kind: 'table',
      x: 90,
      y: 60,
      width: 320,
      height: 170,
    });
  });

  it('returns nothing for a hit inside the region but outside its caption', () => {
    // Prose beside a figure falls inside the region's padded box too.
    expect(captionedRegionForBox({ x: 200, y: 150, width: 20, height: 10 }, [TABLE_2])).toBeUndefined();
  });

  it('returns nothing for a hit outside every captioned region', () => {
    expect(captionedRegionForBox({ x: 200, y: 400, width: 20, height: 10 }, [TABLE_2])).toBeUndefined();
  });

  it('ignores label associations and uncaptioned regions', () => {
    const labelled = region({
      x: 90,
      y: 80,
      width: 320,
      height: 150,
      associatedText: [{ ...CAPTION, relation: 'label' }],
    });
    const bare = region({ x: 90, y: 80, width: 320, height: 150 });
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [labelled, bare])).toBeUndefined();
  });

  it('returns nothing when the region carries a second caption', () => {
    const twoFigures = region({
      kind: 'mixed',
      x: 90,
      y: 50,
      width: 320,
      height: 400,
      associatedText: [CAPTION, { ...CAPTION, text: 'Figure 3: another figure', y: 380 }],
    });
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [twoFigures])).toBeUndefined();
  });

  it('returns nothing when the caption sits mid-region rather than at its top or bottom', () => {
    const runOn = region({ kind: 'mixed', x: 90, y: 0, width: 320, height: 400, associatedText: [CAPTION] });
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [runOn])).toBeUndefined();
  });

  it('accepts a caption below its figure', () => {
    const figure = region({
      kind: 'raster',
      x: 90,
      y: 100,
      width: 320,
      height: 200,
      associatedText: [{ ...CAPTION, text: 'Figure 1: architecture', y: 280 }],
    });
    expect(captionedRegionForBox({ x: 200, y: 281, width: 20, height: 10 }, [figure])).toEqual({
      kind: 'raster',
      x: 90,
      y: 100,
      width: 320,
      height: 200,
    });
  });

  it('returns nothing when two regions share the caption holding the hit', () => {
    const other = region({ kind: 'raster', x: 80, y: 70, width: 340, height: 200, associatedText: [CAPTION] });
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [TABLE_2, other])).toBeUndefined();
  });
});

async function buildCaptionedTablePdf(): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  const doc = new PDFDocument({ size: [612, 792], margin: 0 });
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolveDone) => doc.on('end', resolveDone));

  doc.font('Helvetica').fontSize(10);
  doc.text('Table 2: Translation quality in BLEU for each model on the newstest2014 sets.', 100, 72, {
    lineBreak: false,
  });
  const columns = [120, 300, 400];
  const rows = [
    ['Model', 'EN-DE', 'EN-FR'],
    ['ByteNet', '23.75', '39.06'],
    ['GNMT + RL', '24.60', '39.92'],
    ['ConvS2S', '25.16', '40.46'],
    ['Base model', '27.30', '38.10'],
    ['Big model', '28.40', '41.80'],
  ];
  const top = 100;
  doc
    .moveTo(110, top - 4)
    .lineTo(480, top - 4)
    .stroke();
  for (const [i, row] of rows.entries()) {
    const y = top + i * 18;
    for (const [c, cell] of row.entries()) doc.text(cell, columns[c] ?? 0, y, { lineBreak: false });
    if (i === 0) {
      doc
        .moveTo(110, y + 14)
        .lineTo(480, y + 14)
        .stroke();
    }
  }
  doc
    .moveTo(110, top + rows.length * 18)
    .lineTo(480, top + rows.length * 18)
    .stroke();
  doc.text('Our big model reaches 28.4 BLEU, ahead of every earlier ensemble.', 100, 320, { lineBreak: false });
  doc.end();

  await done;
  return new Uint8Array(Buffer.concat(chunks));
}

describe('processFile matchesOnly captioned region', () => {
  it('reports the table under a caption hit and nothing for a prose hit', async () => {
    const out = await processFile('memory://captioned-table.pdf', {
      sourceData: await buildCaptionedTablePdf(),
      format: 'json',
      noCache: true,
      search: 'BLEU',
      matchesOnly: true,
    });
    const parsed = JSON.parse(out);
    const caption = parsed.matches.find((m: { bbox: { y: number } }) => m.bbox.y < 90);
    const prose = parsed.matches.find((m: { bbox: { y: number } }) => m.bbox.y > 300);

    expect(caption.region.height).toBeLessThan(40);
    expect(caption.captionedRegion).toMatchObject({ kind: 'table' });
    const box = caption.captionedRegion;
    // The box reaches from the caption down past the last table row.
    expect(box.y).toBeLessThanOrEqual(caption.bbox.y);
    expect(box.y + box.height).toBeGreaterThanOrEqual(100 + 5 * 18 + 10);
    expect(box.y + box.height).toBeLessThan(320);
    expect(prose.captionedRegion).toBeUndefined();
  });
});
