import type { LayoutLine, LayoutRowBar, LayoutRowBars, TextSpan } from '../../types/index.js';
import type { Swatch } from '../graphics/chartMarks.js';
import { isVisibleNonWhiteColor } from '../graphics/paintColor.js';
import type { VectorShape, VectorShapeSet } from '../graphics/vectorShapes.js';
import { type LegendEntry, legendEntries, legendNameOf, sameColour } from './chartValues.js';
import { type BBox, round2 } from './geometry.js';
import { findRowBarRun, isRowLabel } from './rowBars.js';

/** A printed value such as `20`, `1,250` or `45%`: a value axis, whose ticks mark points rather than spans. */
const NUMERIC = /^[-+−–]?\d[\d.,]*\s*[%‰]?$/u;
const MIN_AXIS_LABELS = 3;
/** A legend name starts within this many ems right of its key. */
const LEGEND_GAP_EM = 1.2;
/** A legend key is no larger than this either way. */
const SWATCH_MAX_PT = 30;
/** Consecutive label centres this close to one pitch are evenly spaced. */
const PITCH_TOLERANCE = 0.12;
/** A label row this far above or below the bars at most is their axis. */
const AXIS_MAX_DISTANCE_PT = 60;
/** A bar edge is read this share of a pitch inside the bar, so an edge drawn on a cell boundary reads its own cell. */
const EDGE_INSET_PITCH = 0.08;

interface AxisLabel {
  text: string;
  centre: number;
}

interface Axis {
  labels: AxisLabel[];
  pitch: number;
}

/**
 * The bars `text_row_vector_bars` finds, each read as raw values: the text
 * on its row to its left, its fill colour and the legend name keyed to
 * that colour, and — where a row of evenly spaced, non-numeric labels
 * (week starts, months, quarters) runs along the bars — the label over
 * its first and its last stretch. A value axis (numbers at tick marks)
 * and labels at uneven steps are not read: the bars then keep only their
 * row and colour, never an invented date.
 */
export function readRowBars(
  lines: readonly LayoutLine[],
  spans: readonly TextSpan[],
  shapes: VectorShapeSet | undefined,
  pageWidth: number,
): LayoutRowBars[] {
  // A page past the shape budget may have lost bars; read none rather than some.
  if (!shapes || shapes.truncated) return [];
  const fills = shapes.shapes.filter((shape) => isVisibleNonWhiteColor(shape.fill));
  const run = findRowBarRun(fills, lines, pageWidth);
  if (!run) return [];
  const boxes = run.map((row) => row.bar);
  const axis = readAxis(spans, boxes, keyMarks(shapes.shapes, boxes));
  const legends = barLegend(spans, shapes.shapes, boxes);
  const bars: LayoutRowBar[] = run.map(({ bar }) => {
    const colour = bar.fill ?? '';
    const legend = legendNameOf(colour, legends);
    const ends = axis ? barEnds(bar, axis) : {};
    return {
      row: lines
        .filter((line) => isRowLabel(line, bar) && line.text.trim().length > 0)
        .sort((a, b) => a.x - b.x)
        .map((line) => line.text.trim())
        .join(' · '),
      ...ends,
      colour,
      ...(legend !== undefined && { legend }),
      ...roundBox(bar),
    };
  });
  return [{ ...roundBox(unionOf(boxes)), bars }];
}

/**
 * The legend keying the bars' colours: a small fill in a bar's colour,
 * not itself one of the bars, with a name right after it. Legend keys for
 * bars are often bar-shaped (22×8) rather than the square swatches a chart
 * legend uses, so they are looked for here, among the bars' colours only.
 */
function barLegend(
  spans: readonly TextSpan[],
  shapes: readonly VectorShape[],
  bars: readonly VectorShape[],
): LegendEntry[] {
  const colours = [...new Set(bars.map((bar) => bar.fill))];
  const swatches: Swatch[] = shapes
    .filter(
      (shape) =>
        shape.fill !== undefined &&
        shape.subpaths.length === 1 &&
        !bars.includes(shape) &&
        shape.width >= 3 &&
        shape.height >= 3 &&
        shape.width <= SWATCH_MAX_PT &&
        shape.height <= SWATCH_MAX_PT &&
        colours.some((colour) => sameColour(colour, shape.fill)),
    )
    .map((shape) => ({
      colour: shape.fill ?? '',
      kind: 'fill',
      x: shape.x,
      y: shape.y,
      width: shape.width,
      height: shape.height,
    }));
  return legendEntries(spans, swatches);
}

/**
 * The label row nearest the bars, above or below them, whose labels step
 * evenly across every bar's span. Each label names the cell centred on it.
 */
function readAxis(spans: readonly TextSpan[], bars: readonly BBox[], keys: readonly BBox[]): Axis | undefined {
  const box = unionOf(bars);
  const rows = labelRows(
    spans.filter((span) => {
      if (span.text.trim().length === 0) return false;
      const above = box.y - (span.y + span.height);
      const below = span.y - (box.y + box.height);
      return (above >= 0 && above <= AXIS_MAX_DISTANCE_PT) || (below >= 0 && below <= AXIS_MAX_DISTANCE_PT);
    }),
  );
  const distance = (row: TextSpan[]) => {
    const top = Math.min(...row.map((span) => span.y));
    return top >= box.y ? top - (box.y + box.height) : box.y - Math.max(...row.map((span) => span.y + span.height));
  };
  rows.sort((a, b) => distance(a) - distance(b));
  for (const row of rows) {
    // A legend's names can step as evenly as a scale; a name with a key right before it is not an axis label.
    if (row.some((span) => keys.some((key) => keysLabel(key, span)))) continue;
    const axis = evenRun(row, bars);
    if (axis) return axis;
  }
  return undefined;
}

/** Small filled marks other than the bars: legend keys, whatever their colour. */
function keyMarks(shapes: readonly VectorShape[], bars: readonly VectorShape[]): BBox[] {
  return shapes.filter(
    (shape) =>
      isVisibleNonWhiteColor(shape.fill) &&
      !bars.includes(shape) &&
      shape.width >= 3 &&
      shape.height >= 3 &&
      shape.width <= SWATCH_MAX_PT &&
      shape.height <= SWATCH_MAX_PT,
  );
}

/** A key ending just before the label, on its centre line. */
function keysLabel(key: BBox, span: TextSpan): boolean {
  const em = span.fontSize || span.height;
  const gap = span.x - (key.x + key.width);
  const dy = Math.abs(key.y + key.height / 2 - (span.y + span.height / 2));
  return gap >= -0.5 && gap <= em * LEGEND_GAP_EM && dy <= Math.max(key.height, span.height) / 2;
}

/** Spans grouped by shared centre line, each row left to right. */
function labelRows(spans: readonly TextSpan[]): TextSpan[][] {
  const rows: TextSpan[][] = [];
  for (const span of [...spans].sort((a, b) => a.y + a.height / 2 - (b.y + b.height / 2))) {
    const cy = span.y + span.height / 2;
    const row = rows.at(-1);
    const first = row?.[0];
    if (row && first && Math.abs(first.y + first.height / 2 - cy) <= Math.min(first.height, span.height) * 0.4) {
      row.push(span);
    } else {
      rows.push([span]);
    }
  }
  return rows.map((row) => row.sort((a, b) => a.x - b.x));
}

/**
 * The longest run of labels in `row` set at one pitch whose cells hold
 * every bar end. A row with a value label among them (a value axis) is not
 * a scale of spans.
 */
function evenRun(row: readonly TextSpan[], bars: readonly BBox[]): Axis | undefined {
  const labels = row.map((span) => ({ text: span.text.trim(), centre: span.x + span.width / 2, width: span.width }));
  let best: Axis | undefined;
  for (let i = 0; i + MIN_AXIS_LABELS <= labels.length; i++) {
    const pitch = labels[i + 1].centre - labels[i].centre;
    if (pitch <= 0) continue;
    let j = i + 1;
    while (
      j + 1 < labels.length &&
      Math.abs(labels[j + 1].centre - labels[j].centre - pitch) <= pitch * PITCH_TOLERANCE
    ) {
      j++;
    }
    const run = labels.slice(i, j + 1);
    if (run.length < MIN_AXIS_LABELS || (best && run.length <= best.labels.length)) continue;
    // Labels wider than their step overlap: not one label per cell.
    if (run.some((label) => label.width > pitch)) continue;
    if (run.some((label) => NUMERIC.test(label.text))) continue;
    const axis = { labels: run.map(({ text, centre }) => ({ text, centre })), pitch };
    if (bars.every((bar) => cellAt(axis, bar.x) !== undefined && cellAt(axis, bar.x + bar.width) !== undefined)) {
      best = axis;
    }
  }
  return best;
}

function barEnds(bar: BBox, axis: Axis): Pick<LayoutRowBar, 'start' | 'end'> {
  const inset = Math.min(axis.pitch * EDGE_INSET_PITCH, bar.width / 4);
  const start = cellAt(axis, bar.x + inset);
  const end = cellAt(axis, bar.x + bar.width - inset);
  return start !== undefined && end !== undefined ? { start, end } : {};
}

/** The label of the cell (one pitch wide, centred on its label) holding `x`. */
function cellAt(axis: Axis, x: number): string | undefined {
  const index = Math.round((x - axis.labels[0].centre) / axis.pitch);
  // Allow a hair past the outer cells' edges: a bar drawn to the boundary of the last cell.
  const offset = (x - axis.labels[0].centre) / axis.pitch;
  if (offset < -0.5 - PITCH_TOLERANCE || offset > axis.labels.length - 0.5 + PITCH_TOLERANCE) return undefined;
  return axis.labels[Math.min(axis.labels.length - 1, Math.max(0, index))].text;
}

function roundBox(box: BBox): BBox {
  return { x: round2(box.x), y: round2(box.y), width: round2(box.width), height: round2(box.height) };
}

function unionOf(boxes: readonly BBox[]): BBox {
  const x = Math.min(...boxes.map((b) => b.x));
  const y = Math.min(...boxes.map((b) => b.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((b) => b.x + b.width)) - x,
    height: Math.max(...boxes.map((b) => b.y + b.height)) - y,
  };
}
