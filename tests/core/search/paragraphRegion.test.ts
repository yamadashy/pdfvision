import { describe, expect, it } from 'vitest';
import { processFile } from '../../../src/core/processor.js';
import { matchRegionForBox } from '../../../src/core/search/matchRegion.js';
import { paragraphForBox } from '../../../src/core/search/paragraphRegion.js';
import type { LayoutBlock, LayoutLine, PageLayout, VisualRegion } from '../../../src/types/index.js';
import { buildProsePdf } from '../../helpers/prosePdf.js';

function line(y: number, width = 396, overrides: Partial<LayoutLine> = {}): LayoutLine {
  return { text: 'words words words', x: 108, y, width, height: 9.96, fontSize: 10, ...overrides };
}

function block(lines: LayoutLine[], overrides: Partial<LayoutBlock> = {}): LayoutBlock {
  const x = Math.min(...lines.map((l) => l.x));
  const y = Math.min(...lines.map((l) => l.y));
  const right = Math.max(...lines.map((l) => l.x + l.width));
  const bottom = Math.max(...lines.map((l) => l.y + l.height));
  return { text: lines.map((l) => l.text).join('\n'), x, y, width: right - x, height: bottom - y, lines, ...overrides };
}

// Two paragraphs in one block, as the Attention paper's Results section sets
// them: a short closing line, then a wider gap before the next paragraph.
const RESULTS = block([
  line(415.82),
  line(426.73),
  line(437.64),
  line(448.55, 95, { text: 'the competitive models.' }),
  line(464.94),
  line(475.85),
  line(486.76, 161, { text: 'instead of 0.3.' }),
]);

function page(blocks: LayoutBlock[], extra: Partial<PageLayout> = {}, visualRegions?: VisualRegion[]) {
  return { width: 612, height: 792, layout: { blocks, ...extra } as PageLayout, visualRegions };
}

const HIT_IN_SECOND = { x: 400, y: 476, width: 20, height: 9.96 };

describe('paragraphForBox', () => {
  it('returns the paragraph a prose hit sits in, not the whole block', () => {
    expect(paragraphForBox(HIT_IN_SECOND, page([RESULTS]))).toEqual({ x: 108, y: 464.94, width: 396, height: 31.78 });
  });

  it('splits at a first-line indent', () => {
    const indented = block([line(100), line(111, 396, { text: 'ends here.' }), line(122, 380, { x: 124 }), line(133)]);
    expect(paragraphForBox({ x: 300, y: 134, width: 20, height: 9.96 }, page([indented]))).toEqual({
      x: 108,
      y: 122,
      width: 396,
      height: 20.96,
    });
  });

  it('does not merge list items, and keeps the line for a hanging-indent item', () => {
    const list = block([
      line(185, 433, { text: '(a) the tasks that the model is intended to perform and can be' }),
      line(195.5, 39, { x: 122.5, text: 'integrated;' }),
      line(212.5, 157, { text: '(b) the acceptable use policies applicable;' }),
      line(229.5, 195, { text: '(c) the date of release;' }),
    ]);
    expect(paragraphForBox({ x: 130, y: 196, width: 20, height: 9.96 }, page([list]))).toBeUndefined();
    expect(paragraphForBox({ x: 200, y: 213, width: 20, height: 9.96 }, page([list]))).toBeUndefined();
  });

  it('does not cut a numbered paragraph with a hanging label after each sentence', () => {
    // EU AI Act recital (72): the label line sits left of the body, so the
    // body lines are not first-line indents.
    const recital = block([
      line(100, 460, { x: 67, text: '(72) To address concerns related to opacity and complexity' }),
      line(110.5, 434, { x: 93 }),
      line(121, 434, { x: 93, text: 'comprehend its strengths and limitations.' }),
      line(131.5, 434, { x: 93 }),
      line(142, 168, { x: 93, text: 'determined by the Member State concerned.' }),
    ]);
    // The whole recital is not one aligned paragraph (its label is outdented),
    // so the hit keeps its line rather than a slice cut mid-paragraph.
    expect(paragraphForBox({ x: 300, y: 132, width: 20, height: 9.96 }, page([recital]))).toBeUndefined();
  });

  it('splits bullets the layout classifier knows, with or without a space', () => {
    const bullets = block([
      line(100, 396, { text: '◆First item runs here' }),
      line(111, 396, { text: '・Second item runs here' }),
    ]);
    expect(paragraphForBox({ x: 300, y: 112, width: 20, height: 9.96 }, page([bullets]))).toBeUndefined();
  });

  it('keeps the line for a caption with no paired region', () => {
    const caption = block([
      line(200, 396, { text: 'Figure 1: comparison of the two methods on' }),
      line(211, 200, { text: 'every benchmark we ran.' }),
    ]);
    expect(paragraphForBox({ x: 300, y: 201, width: 20, height: 9.96 }, page([caption]))).toBeUndefined();
  });

  it('keeps the line in a table of contents', () => {
    const toc = block([
      line(100, 396, { text: '5.1 Request-Line ........................ 35' }),
      line(111, 396, { text: 'The Resource Identified by a Request .... 38' }),
    ]);
    expect(paragraphForBox({ x: 300, y: 101, width: 20, height: 9.96 }, page([toc]))).toBeUndefined();
  });

  it('does not cut a sentence where a tall formula widens the pitch', () => {
    const math = block([
      line(100, 396, { text: 'the curvatures satisfy an estimate of the' }),
      line(118, 396, { text: 'form R ≥ −φ(R)R, where φ behaves at infinity as 1/log. This' }),
      line(129, 330, { text: 'estimate allows us to apply the results.' }),
    ]);
    // Irregular pitch inside one sentence: not one confident paragraph, and
    // never the tail end of it alone.
    expect(paragraphForBox({ x: 300, y: 130, width: 20, height: 9.96 }, page([math]))).toBeUndefined();
  });

  it('keeps the line for a one-line paragraph', () => {
    const heading = block([line(100, 60, { text: '6 Results' })]);
    expect(paragraphForBox({ x: 120, y: 100, width: 20, height: 9.96 }, page([heading]))).toBeUndefined();
  });

  it('keeps the line in a heading or code block', () => {
    const code = block([line(100), line(111)], { role: 'code' });
    expect(paragraphForBox({ x: 300, y: 101, width: 20, height: 9.96 }, page([code]))).toBeUndefined();
  });

  it('keeps the line when the pitch or font is irregular', () => {
    const ragged = block([line(100), line(111), line(119), line(130)]);
    expect(paragraphForBox({ x: 300, y: 112, width: 20, height: 9.96 }, page([ragged]))).toBeUndefined();
    const mixed = block([line(100), line(111, 396, { fontSize: 14 })]);
    expect(paragraphForBox({ x: 300, y: 101, width: 20, height: 9.96 }, page([mixed]))).toBeUndefined();
  });

  it('keeps the row for a hit in a table row', () => {
    const table = {
      x: 108,
      y: 460,
      width: 396,
      height: 40,
      rows: [{ cells: [{ text: 'cell', x: 108, y: 474, width: 396, height: 10 }] }],
    };
    expect(paragraphForBox(HIT_IN_SECOND, page([RESULTS], { tables: [table] } as never))).toBeUndefined();
  });

  it('keeps the line inside a figure or table region', () => {
    const figure: VisualRegion = {
      kind: 'vector',
      x: 100,
      y: 460,
      width: 420,
      height: 60,
      areaRatio: 0.05,
      sourceCount: 1,
      sources: [],
      reason: 'test',
    };
    expect(paragraphForBox(HIT_IN_SECOND, page([RESULTS], {}, [figure]))).toBeUndefined();
  });

  it('refuses a paragraph taller than half the page', () => {
    const lines = Array.from({ length: 40 }, (_, i) => line(20 + i * 11));
    expect(paragraphForBox({ x: 300, y: 21, width: 20, height: 9.96 }, page([block(lines)]))).toBeUndefined();
  });
});

describe('matchRegionForBox paragraph', () => {
  it('pads the paragraph like a line region and marks the kind', () => {
    const result = matchRegionForBox(HIT_IN_SECOND, page([RESULTS]));
    expect(result.regionKind).toBe('paragraph');
    expect(result.region.y).toBeLessThan(464.94);
    expect(result.region.y + result.region.height).toBeGreaterThan(496.72);
  });
});

describe('processFile matchesOnly paragraph region', () => {
  it('reports the paragraph around a prose hit, with a tight bbox', async () => {
    const out = await processFile('memory://prose.pdf', {
      sourceData: await buildProsePdf(),
      format: 'json',
      noCache: true,
      search: 'BLEU',
      matchesOnly: true,
    });
    const [hit] = JSON.parse(out).matches;
    expect(hit.regionKind).toBe('paragraph');
    expect(hit.bbox.height).toBeLessThan(15);
    // The region spans the three lines of the second paragraph and stops
    // before the first one above it.
    expect(hit.region.y).toBeGreaterThan(100 + 2 * 11 + 10);
    expect(hit.region.y + hit.region.height).toBeGreaterThan(150 + 2 * 11 + 8);
  });
});
