import type { LayoutLine } from '../../types/index.js';
import type { BBox } from './geometry.js';

const BAR_MIN_HEIGHT_PT = 3;
const BAR_MAX_HEIGHT_PT = 24;
const BAR_MIN_ASPECT = 1.5;
const BAR_MAX_PAGE_WIDTH_RATIO = 0.6;
const BAR_MAX_TEXT_OVERLAP = 0.1;
const MIN_BAR_ROWS = 4;
const POSITION_BIN_PT = 4;
const MIN_DISTINCT_VALUES = 3;
const BAR_CHART_MIN_DISTINCT_WIDTHS = 4;
const BAR_CHART_SHARED_START_RATIO = 0.75;
const SAME_HEIGHT_TOLERANCE_PT = 1.5;
const RUN_MAX_GAP_HEIGHTS = 6;
const RUN_MAX_GAP_PT = 60;
const EDGE_SLACK_PT = 12;
const MAX_CANDIDATES = 1_000;

export interface RowBar<T extends BBox = BBox> {
  bar: T;
  /** The text line on the bar's row nearest its left end. */
  label: LayoutLine;
}

/**
 * Coloured bars that encode a value by where they start and how long they
 * are — a Gantt chart's task bars, a horizontal bar chart. The evidence is
 * deliberately narrow so ordinary pages stay quiet: filled (not stroked)
 * boxes in a visible colour, too thick to be rules or underlines, with no
 * text inside them, each on the row of a text label to its left, on at
 * least four rows, and varying in start and length (a timeline) or in
 * length from a shared start (a bar chart). Zebra striping and shaded table
 * cells hold text or repeat one width; empty form boxes are stroked, not
 * filled. Returns the bars, top to bottom, or nothing.
 *
 * `fills` are the page's filled paths in a visible colour, one box per
 * path; `lines` its text lines with joined rows split back into cells.
 */
export function findRowBarRun<T extends BBox>(
  fills: readonly T[],
  lines: readonly LayoutLine[],
  pageWidth: number,
): RowBar<T>[] | undefined {
  if (fills.length < MIN_BAR_ROWS) return undefined;
  const texts = lines.filter((line) => line.text.trim().length > 0);
  if (texts.length === 0) return undefined;
  const textRight = Math.max(...texts.map((line) => line.x + line.width));
  const candidates: RowBar<T>[] = [];
  for (const bar of fills) {
    if (!isBarShape(bar, pageWidth)) continue;
    // Bars past all text or bleeding off the page edge are decoration, not a chart.
    if (bar.x + bar.width > Math.min(textRight + EDGE_SLACK_PT, pageWidth - EDGE_SLACK_PT)) continue;
    if (texts.some((line) => clippedArea(line, bar) > BAR_MAX_TEXT_OVERLAP * bar.width * bar.height)) continue;
    const label = rowLabel(bar, texts);
    if (label) candidates.push({ bar, label });
  }
  if (candidates.length > MAX_CANDIDATES) return undefined;
  return bestBarRun(candidates);
}

/** A text line on the bar's row that ends before the bar starts. */
export function isRowLabel(line: LayoutLine, bar: BBox): boolean {
  return line.x + line.width <= bar.x + 2 && Math.abs(centerY(line) - centerY(bar)) <= Math.max(4, bar.height * 0.6);
}

/**
 * The largest set of same-height bars stacked row after row (a chart or a
 * schedule), one per row, that varies like encoded values. Bars of mixed
 * heights scattered down a page — arrow shafts in a flowchart, shading
 * pieces of a table — do not form one.
 */
function bestBarRun<T extends BBox>(candidates: readonly RowBar<T>[]): RowBar<T>[] | undefined {
  let best: RowBar<T>[] | undefined;
  for (const seed of candidates) {
    const sameHeight = candidates
      .filter((item) => Math.abs(item.bar.height - seed.bar.height) <= SAME_HEIGHT_TOLERANCE_PT)
      .sort((a, b) => centerY(a.bar) - centerY(b.bar));
    const maxGap = Math.max(seed.bar.height * RUN_MAX_GAP_HEIGHTS, RUN_MAX_GAP_PT);
    let run: RowBar<T>[] = [];
    const consider = (): void => {
      if (
        run.length >= MIN_BAR_ROWS &&
        (!best || run.length > best.length || (run.length === best.length && run[0].bar.height > best[0].bar.height)) &&
        variesLikeEncodedValues(run.map((row) => row.bar))
      ) {
        best = run;
      }
    };
    for (const item of sameHeight) {
      const previous = run.at(-1);
      // A progress bar drawn inside its task bar is the same row.
      if (previous && Math.abs(centerY(previous.bar) - centerY(item.bar)) < BAR_MIN_HEIGHT_PT) continue;
      if (previous && centerY(item.bar) - centerY(previous.bar) > maxGap) {
        consider();
        run = [];
      }
      run.push(item);
    }
    consider();
  }
  return best;
}

function isBarShape(box: BBox, pageWidth: number): boolean {
  return (
    box.height >= BAR_MIN_HEIGHT_PT &&
    box.height <= BAR_MAX_HEIGHT_PT &&
    box.width >= box.height * BAR_MIN_ASPECT &&
    box.width <= pageWidth * BAR_MAX_PAGE_WIDTH_RATIO
  );
}

function rowLabel(bar: BBox, lines: readonly LayoutLine[]): LayoutLine | undefined {
  let best: LayoutLine | undefined;
  for (const line of lines) {
    if (!isRowLabel(line, bar)) continue;
    if (!best || line.x + line.width > best.x + best.width) best = line;
  }
  return best;
}

function variesLikeEncodedValues(bars: readonly BBox[]): boolean {
  const bin = (value: number) => Math.round(value / POSITION_BIN_PT);
  const starts = new Map<number, number>();
  for (const bar of bars) starts.set(bin(bar.x), (starts.get(bin(bar.x)) ?? 0) + 1);
  const widths = new Set(bars.map((bar) => bin(bar.width)));
  if (starts.size >= MIN_DISTINCT_VALUES && widths.size >= MIN_DISTINCT_VALUES) return true;
  const sharedStart = Math.max(...starts.values()) / bars.length;
  return sharedStart >= BAR_CHART_SHARED_START_RATIO && widths.size >= BAR_CHART_MIN_DISTINCT_WIDTHS;
}

function clippedArea(a: BBox, b: BBox): number {
  const left = Math.max(a.x, b.x);
  const top = Math.max(a.y, b.y);
  const right = Math.min(a.x + a.width, b.x + b.width);
  const bottom = Math.min(a.y + a.height, b.y + b.height);
  return Math.max(0, right - left) * Math.max(0, bottom - top);
}

function centerY(box: BBox): number {
  return box.y + box.height / 2;
}
