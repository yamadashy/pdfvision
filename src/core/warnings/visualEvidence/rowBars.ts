import type { LayoutLine, PageResult, PageWarning, VectorBox } from '../../../types/index.js';
import { findRowBarRun, isRowLabel } from '../../layout/rowBars.js';
import { cellLines } from '../../layout/rows/index.js';
import { shortTextSample } from '../textSamples.js';
import type { BoxLike } from './types.js';

const SCALE_MAX_DISTANCE_PT = 60;
const REGION_PADDING_PT = 4;

/**
 * Coloured bars that encode a value by where they start and how long they
 * are — a Gantt chart's task bars, a horizontal bar chart — read as nothing
 * but their row labels. The evidence is deliberately narrow so ordinary
 * pages stay quiet: filled (not stroked) boxes in a visible colour, too
 * thick to be rules or underlines, with no text inside them, each on the
 * row of a text label to its left, on at least four rows, and varying in
 * start and length (a timeline) or in length from a shared start (a bar
 * chart); see {@link findRowBarRun}. Where the layout read the same bars
 * (`layout.rowBars`), the message points at that list.
 */
export function detectTextRowVectorBars(
  page: PageResult,
  context: { colouredFills?: VectorBox[] },
  out: PageWarning[],
): void {
  const fills = context.colouredFills;
  if (!fills) return;
  if (out.some((warning) => warning.code === 'dense_vector_graphics')) return;
  const lines = cellLines(page.layout?.blocks ?? []).filter((line) => line.text.trim().length > 0);
  const rows = findRowBarRun(fills, lines, page.width);
  if (!rows) return;

  // The whole rows — a bar only reads against every label column to its left (task, owner,
  // dates) — plus the scale or legend text just above and below the bars.
  const bars = rows.map((row) => row.bar);
  const region = renderRegion(
    [
      ...rows.flatMap((row) => [row.bar, ...lines.filter((line) => isRowLabel(line, row.bar))]),
      ...lines.filter((line) => isScaleOrLegendLine(line, bars)),
    ],
    page,
  );
  const examples = rows
    .slice(0, 2)
    .map((row) => `"${shortTextSample(row.label.text)}"`)
    .join(', ');
  const read = page.layout?.rowBars?.[0];
  const listed = read && read.bars.length === rows.length;
  const dated = listed && read.bars.every((bar) => bar.start !== undefined);
  const message = !listed
    ? `${rows.length} filled bars sit in text rows (beside ${examples}) with no text inside them — the native text has the row labels and any printed values, but not what the bars' start, length or colour shows (dates, durations, status); render that region (--render-region ${region}) when the answer depends on them`
    : dated
      ? `${rows.length} filled bars sit in text rows (beside ${examples}) with no text inside them — "Bars in rows" lists each one's row, the axis labels at its ends, its colour and the legend name for it; render that region (--render-region ${region}) for a day within a column or anything else drawn there`
      : `${rows.length} filled bars sit in text rows (beside ${examples}) with no text inside them — "Bars in rows" lists each one's row, colour and legend name, but no axis could be read for their start and length; render that region (--render-region ${region}) when the answer depends on them`;
  out.push({ code: 'text_row_vector_bars', severity: 'warning', message });
}

function isScaleOrLegendLine(line: LayoutLine, bars: readonly VectorBox[]): boolean {
  const left = Math.min(...bars.map((bar) => bar.x));
  const right = Math.max(...bars.map((bar) => bar.x + bar.width));
  const top = Math.min(...bars.map((bar) => bar.y));
  const bottom = Math.max(...bars.map((bar) => bar.y + bar.height));
  if (Math.min(right, line.x + line.width) - Math.max(left, line.x) <= 0) return false;
  const above = top - (line.y + line.height);
  const below = line.y - bottom;
  return (above >= 0 && above <= SCALE_MAX_DISTANCE_PT) || (below >= 0 && below <= SCALE_MAX_DISTANCE_PT);
}

function renderRegion(boxes: readonly BoxLike[], page: Pick<PageResult, 'width' | 'height' | 'userUnit'>): string {
  const x = Math.max(0, Math.min(...boxes.map((box) => box.x)) - REGION_PADDING_PT);
  const y = Math.max(0, Math.min(...boxes.map((box) => box.y)) - REGION_PADDING_PT);
  const right = Math.min(page.width, Math.max(...boxes.map((box) => box.x + box.width)) + REGION_PADDING_PT);
  const bottom = Math.min(page.height, Math.max(...boxes.map((box) => box.y + box.height)) + REGION_PADDING_PT);
  // Detectors see physical points; --render-region takes raw page units.
  const toRaw = 1 / (page.userUnit ?? 1);
  return [x, y, right - x, bottom - y].map((n) => Math.round(n * toRaw * 100) / 100).join(',');
}
