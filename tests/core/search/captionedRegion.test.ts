import { describe, expect, it } from 'vitest';
import { processFile } from '../../../src/core/processor.js';
import { captionedRegionForBox } from '../../../src/core/search/captionedRegion.js';
import { matchRegionForBox } from '../../../src/core/search/matchRegion.js';
import type { VisualRegion } from '../../../src/types/index.js';
import { buildCaptionedTablePdf } from '../../helpers/captionedTablePdf.js';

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
      kind: 'figure',
      x: 90,
      y: 100,
      width: 320,
      height: 200,
    });
  });

  it("names the kind from the caption's own word before the region's detection kind", () => {
    const ruledTable = region({ ...TABLE_2, kind: 'vector' });
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [ruledTable])).toMatchObject({
      kind: 'table',
    });
  });

  it('reads a caption keyword set flush against its number', () => {
    const ruledTable = region({ ...TABLE_2, kind: 'vector', associatedText: [{ ...CAPTION, text: 'Table1: BLEU' }] });
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [ruledTable])).toMatchObject({
      kind: 'table',
    });
  });

  it('returns nothing for a form or annotation region, whatever its caption says', () => {
    for (const kind of ['form', 'annotation'] as const) {
      const notAnObject = region({ ...TABLE_2, kind });
      expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [notAnObject])).toBeUndefined();
    }
  });

  it('returns nothing when two regions share the caption holding the hit', () => {
    const other = region({ kind: 'raster', x: 80, y: 70, width: 340, height: 200, associatedText: [CAPTION] });
    expect(captionedRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, [TABLE_2, other])).toBeUndefined();
  });
});

describe('matchRegionForBox', () => {
  const page = { width: 612, height: 792, visualRegions: [TABLE_2] };

  it('makes a caption hit crop the captioned table', () => {
    expect(matchRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, page)).toEqual({
      region: { x: 90, y: 60, width: 320, height: 170 },
      regionKind: 'table',
    });
  });

  it('keeps a match box that reaches above the caption inside the crop', () => {
    const result = matchRegionForBox({ x: 200, y: 50, width: 20, height: 22 }, page);
    expect(result.region).toEqual({ x: 90, y: 50, width: 320, height: 180 });
  });

  it('clamps a caption line that runs past the page edge', () => {
    const wide = region({ ...TABLE_2, associatedText: [{ ...CAPTION, width: 600 }] });
    const result = matchRegionForBox({ x: 200, y: 61, width: 20, height: 10 }, { ...page, visualRegions: [wide] });
    expect(result.region.x + result.region.width).toBeLessThanOrEqual(612);
    expect(result.regionKind).toBe('table');
  });

  it('keeps the line crop, with no kind, for a hit outside the caption', () => {
    const result = matchRegionForBox({ x: 200, y: 150, width: 20, height: 10 }, page);
    expect(result).not.toHaveProperty('regionKind');
    expect(result.region.height).toBeLessThan(40);
  });

  it('keeps the line crop when the pairing is uncertain', () => {
    const twoCaptions = region({
      ...TABLE_2,
      associatedText: [CAPTION, { ...CAPTION, text: 'Table 3: more', y: 220 }],
    });
    const result = matchRegionForBox(
      { x: 200, y: 61, width: 20, height: 10 },
      { ...page, visualRegions: [twoCaptions] },
    );
    expect(result).not.toHaveProperty('regionKind');
    expect(result.region.height).toBeLessThan(40);
  });
});

describe('processFile matchesOnly region', () => {
  async function search() {
    const out = await processFile('memory://captioned-table.pdf', {
      sourceData: await buildCaptionedTablePdf({ bleuHeader: true }),
      format: 'json',
      noCache: true,
      search: 'BLEU',
      matchesOnly: true,
    });
    return JSON.parse(out).matches as {
      bbox: { x: number; y: number; width: number; height: number };
      region: { x: number; y: number; width: number; height: number };
      regionKind?: string;
    }[];
  }

  it('reports the captioned table as the region of a caption hit', async () => {
    const matches = await search();
    const caption = matches.find((m) => m.bbox.y < 90);
    if (!caption) throw new Error('no caption hit');
    expect(caption.regionKind).toBe('table');
    expect(Object.keys(caption)).not.toContain('captionedRegion');
    // bbox stays on the matched glyphs; the region reaches from the caption
    // down past the last table row and stops before the prose below.
    expect(caption.bbox.height).toBeLessThan(15);
    expect(caption.region.y).toBeLessThanOrEqual(caption.bbox.y);
    expect(caption.region.y + caption.region.height).toBeGreaterThanOrEqual(100 + 5 * 18 + 10);
    expect(caption.region.y + caption.region.height).toBeLessThan(320);
  });

  it('keeps the row region for a hit inside the table and the line for prose', async () => {
    const matches = await search();
    const header = matches.find((m) => m.bbox.y > 95 && m.bbox.y < 115);
    const prose = matches.find((m) => m.bbox.y > 300);
    if (!header || !prose) throw new Error('missing header or prose hit');
    expect(header).not.toHaveProperty('regionKind');
    expect(header.region.height).toBeLessThan(40);
    expect(header.region.width).toBeGreaterThan(300);
    expect(prose).not.toHaveProperty('regionKind');
    expect(prose.region.height).toBeLessThan(40);
  });
});
