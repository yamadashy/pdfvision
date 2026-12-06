import { describe, expect, it } from 'vitest';
import { findTextFreeSymbols } from '../../src/core/graphics/textFreeSymbols.js';
import type { VectorShape } from '../../src/core/graphics/vectorShapes.js';
import { detectPageWarnings } from '../../src/core/warnings/index.js';
import type { TextSpan } from '../../src/types/index.js';
import { circle, filledRect, rectOutline, shape, shapeSet } from '../helpers/vectorShapes.js';
import { block, line, page } from './warnings/helpers.js';

const PAGE = { width: 612, height: 792 };
const body: TextSpan[] = [{ text: 'Label elements', x: 400, y: 700, width: 70, height: 9, fontSize: 9 }];

function span(text: string, x: number, y: number): TextSpan {
  return { text, x, y, width: text.length * 5, height: 9, fontSize: 9 };
}

/** A diamond frame on its corner, white inside and bordered red. */
function diamond(cx: number, cy: number, r = 30): VectorShape {
  return shape(
    [
      [
        [cx, cy - r],
        [cx + r, cy],
        [cx, cy + r],
        [cx - r, cy],
      ],
    ],
    { fill: '#ffffff', stroke: '#d50000', lineWidth: 4 },
  );
}

/** An exclamation mark: a tapered bar over a dot. */
function exclamation(cx: number, cy: number): VectorShape[] {
  return [
    shape(
      [
        [
          [cx - 4, cy - 18],
          [cx + 4, cy - 18],
          [cx + 2, cy + 6],
          [cx - 2, cy + 6],
        ],
      ],
      { fill: '#000000' },
    ),
    circle(cx, cy + 13, 3.5, { fill: '#000000' }),
  ];
}

function find(shapes: VectorShape[], spans: TextSpan[] = body) {
  return findTextFreeSymbols(shapeSet(shapes), spans, PAGE);
}

describe('findTextFreeSymbols', () => {
  it('finds a diamond pictogram with a drawing and no text', () => {
    const groups = find([diamond(210, 200), ...exclamation(210, 200)]);
    expect(groups).toEqual([{ x: 180, y: 170, width: 60, height: 60, count: 1 }]);
  });

  it('groups pictograms set side by side into one region', () => {
    const groups = find([diamond(210, 200), ...exclamation(210, 200), diamond(290, 200), ...exclamation(290, 200)]);
    expect(groups).toEqual([{ x: 180, y: 170, width: 140, height: 60, count: 2 }]);
  });

  it('reads a ring border with cut tips, painted after its drawing over a white ground', () => {
    const cx = 300;
    const cy = 300;
    const ground = shape(
      [
        [
          [cx, cy - 23],
          [cx + 23, cy],
          [cx, cy + 23],
          [cx - 23, cy],
        ],
      ],
      { fill: '#ffffff' },
    );
    const drawing = exclamation(cx, cy + 2);
    // Outer outline with its tips cut off, then the inner outline: a red ring.
    const ring = shape(
      [
        [
          [cx - 1, cy - 25],
          [cx + 1, cy - 25],
          [cx + 25, cy - 1],
          [cx + 25, cy + 1],
          [cx + 1, cy + 25],
          [cx - 1, cy + 25],
          [cx - 25, cy + 1],
          [cx - 25, cy - 1],
        ],
        [
          [cx, cy - 22],
          [cx + 22, cy],
          [cx, cy + 22],
          [cx - 22, cy],
        ],
      ],
      { fill: '#da251d' },
    );
    expect(find([ground, ...drawing, ring])).toHaveLength(1);
  });

  it('leaves a frame with text in it to the text', () => {
    expect(find([diamond(210, 200), ...exclamation(210, 200)], [...body, span('GHS07', 195, 215)])).toEqual([]);
  });

  it('leaves a page with no text to vector_graphics_no_native_text', () => {
    expect(find([diamond(210, 200), ...exclamation(210, 200)], [])).toEqual([]);
  });

  it('does not take a table cell holding a drawing for a frame', () => {
    const cell = rectOutline(300, 300, 60, 60);
    const neighbour = rectOutline(360, 300, 120, 60);
    expect(find([cell, neighbour, ...exclamation(330, 330)])).toEqual([]);
    expect(find([cell, ...exclamation(330, 330)])).toHaveLength(1);
  });

  it('does not count a frame divided by a line or fill reaching its border', () => {
    const frame = rectOutline(100, 100, 60, 60);
    const rule = shape(
      [
        [
          [100, 130],
          [160, 130],
        ],
      ],
      { stroke: '#000000', closed: false },
    );
    expect(find([frame, rule, ...exclamation(130, 130)])).toEqual([]);
    expect(find([frame, filledRect(100, 100, 30, 60, '#cccccc'), circle(140, 130, 8, { fill: '#2d54a4' })])).toEqual(
      [],
    );
  });

  it('does not count a single mark (a chevron, a numeral) as a drawing', () => {
    const chevron = shape(
      [
        [
          [125, 115],
          [140, 130],
          [125, 145],
        ],
      ],
      { stroke: '#3a9a2a', lineWidth: 1.5, closed: false },
    );
    expect(find([circle(130, 130, 30, { stroke: '#3a9a2a' }), chevron])).toEqual([]);
  });

  it('does not count letters drawn as outlines', () => {
    const letter = (x: number) =>
      shape(
        [
          [
            [x, 135],
            [x + 2, 129],
            [x + 4, 135],
            [x + 3, 135],
            [x + 2, 132],
            [x + 1, 135],
          ],
        ],
        { fill: '#ffffff' },
      );
    const badge = circle(130, 132, 12, { fill: '#1e7065' });
    expect(find([badge, letter(124), letter(128.6), letter(133.2)])).toEqual([]);
  });

  it('does not count nested squares (a QR finder) or checkbox-sized boxes', () => {
    const finder = [
      filledRect(100, 100, 28, 28, '#000000'),
      filledRect(104, 104, 20, 20, '#ffffff'),
      filledRect(108, 108, 12, 12, '#000000'),
    ];
    expect(find(finder)).toEqual([]);
    const tick = shape(
      [
        [
          [102, 106],
          [105, 110],
          [111, 101],
        ],
      ],
      { stroke: '#000000', closed: false },
    );
    expect(find([rectOutline(100, 100, 12, 12), tick])).toEqual([]);
  });
});

describe('vector_symbols_no_text', () => {
  const textBody = [
    block(40, 100, 300, 10, { text: 'Label elements', lines: [line('Label elements', 40, 100, 300, 10)] }),
  ];

  it('names the region of the largest group to render', () => {
    const result = { ...page(textBody), charCount: 400 };
    const out = detectPageWarnings(result, {
      vectorFigures: {
        seriesLines: [],
        pies: [],
        outlinedText: [],
        symbols: [
          { x: 180, y: 170, width: 140, height: 60, count: 2 },
          { x: 400, y: 600, width: 40, height: 40, count: 1 },
        ],
      },
    });
    const warning = out.find((w) => w.code === 'vector_symbols_no_text');
    expect(warning?.message).toContain('3 symbols are drawn with no text in or on them');
    expect(warning?.message).toContain('--render-region 174,164,152,72');
    expect(warning?.message).toContain('more at 394,594,52,52');
  });

  it('is not raised on a page with no text', () => {
    const out = detectPageWarnings(page(textBody), {
      vectorFigures: {
        seriesLines: [],
        pies: [],
        outlinedText: [],
        symbols: [{ x: 180, y: 170, width: 60, height: 60, count: 1 }],
      },
    });
    expect(out.some((w) => w.code === 'vector_symbols_no_text')).toBe(false);
  });
});
