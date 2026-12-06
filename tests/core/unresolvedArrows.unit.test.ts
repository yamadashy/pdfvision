import { describe, expect, it } from 'vitest';
import { findChartMarks } from '../../src/core/graphics/chartMarks.js';
import type { VectorShape } from '../../src/core/graphics/vectorShapes.js';
import { blockArrowAxis, unresolvedArrows } from '../../src/core/layout/arrows.js';
import { buildLayout } from '../../src/core/layout/index.js';
import { detectUnresolvedArrows } from '../../src/core/warnings/unresolvedArrows.js';
import type { PageWarning, TextSpan } from '../../src/types/index.js';
import { shape, shapeSet, stroked } from '../helpers/vectorShapes.js';

function span(text: string, x: number, y: number, size = 9): TextSpan {
  return { text, x, y, width: text.length * size * 0.55, height: size, fontSize: size };
}

const box = (x: number, y: number, w: number, h: number) =>
  shape(
    [
      [
        [x, y],
        [x + w, y],
        [x + w, y + h],
        [x, y + h],
      ],
    ],
    { fill: '#ffffff', stroke: '#333333' },
  );

const head = (x: number, y: number, dx: number, dy: number) =>
  shape(
    [
      [
        [x, y],
        [x - 7 * dx - 3 * dy, y - 7 * dy - 3 * dx],
        [x - 7 * dx + 3 * dy, y - 7 * dy + 3 * dx],
      ],
    ],
    { fill: '#333333' },
  );

/** A right-pointing block arrow: shaft from x to x + shaft, head to x + length. */
const blockArrow = (x: number, cy: number, shaft: number, length: number, half: number, headHalf: number) =>
  shape(
    [
      [
        [x, cy - half],
        [x + shaft, cy - half],
        [x + shaft, cy - headHalf],
        [x + length, cy],
        [x + shaft, cy + headHalf],
        [x + shaft, cy + half],
        [x, cy + half],
      ],
    ],
    { fill: '#c9d6e6' },
  );

function arrowsOn(spans: TextSpan[], shapes: VectorShape[], truncated = false) {
  const set = shapeSet(shapes, truncated);
  const layout = buildLayout(spans, 612, 792, {
    vectorBoxes: shapes.map(({ x, y, width, height }) => ({ x, y, width, height })),
    imageBoxes: [],
    vectorShapes: set,
    chartMarks: findChartMarks(set),
  });
  return { layout, arrows: unresolvedArrows(set, layout.connections) };
}

describe('unresolved arrows (#322)', () => {
  const spans = [span('Receipt attached?', 200, 228), span('Email the customer', 420, 228)];
  const resolved = [
    box(190, 220, 110, 26),
    box(410, 220, 110, 26),
    stroked([
      [300, 233],
      [410, 233],
    ]),
    head(410, 233, 1, 0),
  ];

  it('leaves out an arrow the connections list reads', () => {
    const { layout, arrows } = arrowsOn(spans, resolved);
    expect(layout.connections).toHaveLength(1);
    expect(arrows).toEqual([]);
  });

  it('counts a line arrow whose tail meets no text, head included in its box', () => {
    const between = [
      ...resolved,
      // A dependency arrow between two text-free bars.
      stroked([
        [100, 400],
        [140, 400],
        [140, 430],
      ]),
      head(140, 437, 0, 1),
    ];
    const { layout, arrows } = arrowsOn(spans, between);
    expect(layout.connections).toHaveLength(1);
    expect(arrows).toHaveLength(1);
    expect(arrows[0].x).toBe(100);
    expect(arrows[0].y).toBe(400);
    expect(arrows[0].y + arrows[0].height).toBeCloseTo(437);
  });

  it('counts a block arrow and reaches along its axis to what it joins', () => {
    const arrow = blockArrow(300, 400, 12, 24, 60, 80);
    expect(blockArrowAxis(arrow)).toEqual({ x: 1, y: 0 });
    const { arrows } = arrowsOn(spans, [arrow]);
    expect(arrows).toHaveLength(1);
    expect(arrows[0].x).toBeLessThan(300);
    expect(arrows[0].x + arrows[0].width).toBeGreaterThan(324);
    expect(arrows[0].y).toBe(arrow.y);
    expect(arrows[0].height).toBe(arrow.height);
  });

  it('does not take a chevron, a pentagon tag, a lone triangle, a plain line or a dimension line for an arrow', () => {
    const chevron = shape(
      [
        [
          [100, 100],
          [120, 100],
          [130, 110],
          [120, 120],
          [100, 120],
          [110, 110],
        ],
      ],
      { fill: '#336699' },
    );
    const tag = shape(
      [
        [
          [100, 200],
          [150, 200],
          [165, 215],
          [150, 230],
          [100, 230],
        ],
      ],
      { fill: '#336699' },
    );
    // A shaft as wide as the head: a seven-point outline without shoulders.
    const noShoulders = blockArrow(300, 400, 12, 24, 60, 60);
    for (const item of [chevron, tag, noShoulders]) expect(blockArrowAxis(item)).toBeUndefined();
    const lone = head(400, 600, 1, 0);
    // A dimension line: headed at both ends, measuring a drawing.
    const dimension = [
      stroked([
        [100, 650],
        [200, 650],
      ]),
      head(200, 650, 1, 0),
      head(100, 650, -1, 0),
    ];
    const plain = stroked([
      [100, 700],
      [200, 700],
    ]);
    expect(arrowsOn(spans, [chevron, tag, noShoulders, lone, plain, ...dimension]).arrows).toEqual([]);
  });

  it('says nothing when the page ran out of shapes', () => {
    const arrow = blockArrow(300, 400, 12, 24, 60, 80);
    expect(arrowsOn(spans, [arrow], true).arrows).toEqual([]);
  });
});

describe('vector_connectors_unresolved warning', () => {
  it('counts the arrows and names a padded region inside the page', () => {
    const out: PageWarning[] = [];
    detectUnresolvedArrows(
      { width: 612, height: 792 },
      [
        { x: 10, y: 100, width: 40, height: 30 },
        { x: 300, y: 400, width: 20, height: 10 },
      ],
      out,
    );
    expect(out).toHaveLength(1);
    expect(out[0].code).toBe('vector_connectors_unresolved');
    expect(out[0].message).toMatch(/^2 arrows are drawn/);
    expect(out[0].message).toContain('--render-region 0,68,352,373');
  });

  it('is silent with no arrows', () => {
    const out: PageWarning[] = [];
    detectUnresolvedArrows({ width: 612, height: 792 }, [], out);
    detectUnresolvedArrows({ width: 612, height: 792 }, undefined, out);
    expect(out).toEqual([]);
  });
});
