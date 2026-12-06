import type { LayoutBlock, LayoutLine, PageLayout, TextSpan } from '../../types/index.js';
import { markBoldCells } from './boldCells.js';
import { findPanels, splitTablesAtChartPanels } from './chartPanels.js';
import { dropLegendRows, readChartValues } from './chartValues.js';
import { choiceMarks } from './choiceMarks.js';
import { extractCodeBlocks } from './codeBlocks.js';
import { isProseColumnTable } from './columnGutters.js';
import { isStandaloneNumericLineAfterProse } from './columns.js';
import { detectConnections } from './connectors.js';
import { unionBox } from './geometry.js';
import { classifyHeadings } from './headings.js';
import { indentNestedLines } from './indentation.js';
import { buildLayoutLinesWithGutters } from './lines.js';
import { extractMarginLineNumbers, type MarginNumberColumn, numberLines } from './marginLineNumbers.js';
import { assembleDisplayMath } from './math/index.js';
import { orderLayoutBlocks } from './regionOrder.js';
import { detectLayoutRegions, type LayoutGraphics, type LayoutRegion } from './regions.js';
import { readRowBars } from './rowBarValues.js';
import { alignedRowRegions, cellLines, readAlignedRows } from './rows/index.js';
import { sideLineMarks } from './sideLines.js';
import { tableRules } from './tableRules.js';
import { detectLayoutTables } from './tables.js';
import { extractTitleGrids } from './titleGrid.js';
import { findTurnedRegions, readTurnedRegion, type TurnedRegion } from './turnedRegions.js';
import { isVerticalPage, orderVerticalPage } from './vertical/pageOrder.js';
import { compareLayoutBlocks, extractVerticalCjkBlocks } from './verticalText.js';
import { findWovenContinuation } from './wovenLines.js';

export { markPageEdgeChromeBlocks } from './pageEdgeChrome.js';
export type { LayoutGraphics } from './regions.js';
export { markRepeatedBlocks } from './repeatedChrome.js';

const SHORT_LARGER_LINE_MAX_CHARS = 100;

/**
 * Group `spans` into lines (by y proximity) and lines into blocks (by
 * vertical-gap and font-size similarity), then classify headings and
 * reorder for multi-column layouts. Pure function — no side effects
 * beyond the returned structure.
 *
 * Heuristics, tuned against the colopl / golf / repomix-OSS fixtures:
 *
 *   - Same line: |y_a - y_b| < 0.5 × span height
 *   - New block: gap > 1.0 × prev line height OR fontSize ratio > 1.3
 *
 * `pageWidth` is needed for column detection; pass 0 to skip the multi-
 * column pass (e.g. when the caller already knows the page is single-
 * column or when blocks come from a non-page source). `pageHeight`
 * enables bottom-note detection inside column runs; 0 keeps the legacy
 * column sort for synthetic callers that do not know page bounds.
 * `graphics` (the page's vector and image boxes) lets frames, rule bands
 * and figures keep their text together in the reading order. Text drawn
 * turned on the page is laid out in its own upright frame first — see
 * {@link findTurnedRegions}.
 */
export function buildLayout(
  spans: TextSpan[],
  pageWidth = 0,
  pageHeight = 0,
  graphics?: LayoutGraphics,
  monospaceFonts?: ReadonlySet<string>,
  boldFonts?: ReadonlySet<string>,
): PageLayout {
  const turned = findTurnedRegions(spans, pageWidth, pageHeight);
  if (!turned)
    return markBoldCells(buildUprightLayout(spans, pageWidth, pageHeight, graphics, monospaceFonts), spans, boldFonts);
  let layout = buildUprightLayout(turned.upright, pageWidth, pageHeight, graphics, monospaceFonts);
  for (const region of turned.regions) {
    const read = readTurnedRegion(region, pageWidth, pageHeight, graphics, (local, width, height, localGraphics) =>
      buildUprightLayout(local, width, height, localGraphics, monospaceFonts),
    );
    layout = withTurnedRegion(layout, region, read);
  }
  return markBoldCells(layout, spans, boldFonts);
}

/**
 * Place a turned region's blocks and tables among the page's, before the
 * first that starts below the region's top.
 */
function withTurnedRegion(layout: PageLayout, region: TurnedRegion, read: PageLayout): PageLayout {
  const blocks = [...layout.blocks];
  const blockAt = blocks.findIndex((block) => block.y > region.y);
  blocks.splice(blockAt < 0 ? blocks.length : blockAt, 0, ...read.blocks);
  const tables = [...(layout.tables ?? [])];
  if (read.tables) {
    const tableAt = tables.findIndex((table) => table.y > region.y);
    tables.splice(tableAt < 0 ? tables.length : tableAt, 0, ...read.tables);
  }
  return { ...layout, blocks, ...(tables.length > 0 && { tables }) };
}

function buildUprightLayout(
  spans: TextSpan[],
  pageWidth: number,
  pageHeight: number,
  graphics: LayoutGraphics | undefined,
  monospaceFonts: ReadonlySet<string> | undefined,
): PageLayout {
  if (spans.length === 0) return { blocks: [] };

  const mathBoxes =
    graphics?.maskRules && graphics.maskRules.length > 0
      ? [...(graphics.vectorBoxes ?? []), ...graphics.maskRules]
      : graphics?.vectorBoxes;
  const math = assembleDisplayMath(spans, mathBoxes, pageWidth);
  const vertical = extractVerticalCjkBlocks(math.spans);
  const code = extractCodeBlocks(vertical.remainingSpans, monospaceFonts);
  const margin = extractMarginLineNumbers(code.remainingSpans, pageHeight);
  const grid = extractTitleGrids(margin.remainingSpans);

  const rules = tableRules(graphics?.vectorBoxes);
  const { lines, columnGutters } = buildLayoutLinesWithGutters(grid.remainingSpans, pageWidth, rules.vertical);
  // A "table" whose every column boundary is a detected prose gutter is the
  // page's text columns read across (#242), not a table.
  const readTables = (tableLines: LayoutLine[], gutters: typeof columnGutters) =>
    detectLayoutTables(tableLines, rules, graphics?.vectorBoxes)?.filter(
      (table) => !isProseColumnTable(table, gutters),
    );
  // A chart's legend row is not a table header; its values pair with their series by colour instead.
  const chartReading = readChartValues(spans, graphics?.chartMarks, graphics?.vectorShapes, graphics?.textColours);
  // Labels of charts set side by side in their own panels are not one table's rows.
  const panels = findPanels(
    graphics?.vectorShapes,
    graphics?.chartMarks,
    chartReading.charts,
    chartReading.legends.map((entry) => unionBox([entry.box, entry.swatch])),
  );
  const detectedTables = splitTablesAtChartPanels(
    readTables(lines, columnGutters),
    panels,
    grid.remainingSpans,
    (panelSpans) => {
      const panelLines = buildLayoutLinesWithGutters(panelSpans, pageWidth, rules.vertical);
      return readTables(panelLines.lines, panelLines.columnGutters);
    },
  );
  const keptTables = dropLegendRows(detectedTables, chartReading.legends, graphics?.vectorShapes);
  const tables = keptTables && keptTables.length > 0 ? keptTables : undefined;
  const charts = chartReading.charts.length > 0 ? chartReading.charts : undefined;
  numberLines(lines, margin.columns);
  numberLines(
    grid.blocks.flatMap((block) => block.lines),
    margin.columns,
  );

  // Cluster lines into blocks. Splits when:
  //   - vertical gap > 1× prev line height (paragraph break / section break)
  //   - fontSize ratio > 1.3 (heading vs body)
  //   - lines are side-by-side rather than stacked (x-disjoint and y-
  //     overlapping). Two column lines at the same y get y-clustered into
  //     adjacent layout lines but must not share a block, otherwise the
  //     left and right columns merge into one nonsense block.
  const blockGroups: LayoutLine[][] = [];
  for (const line of lines) {
    const last = blockGroups[blockGroups.length - 1];
    if (last) {
      const prev = last[last.length - 1];
      const gap = line.y - (prev.y + prev.height);
      const sizeRatio =
        Math.max(line.fontSize, prev.fontSize) / Math.max(Math.min(line.fontSize, prev.fontSize), 0.001);
      const xDisjoint = line.x + line.width <= prev.x || prev.x + prev.width <= line.x;
      const sideBySide = gap < 0 && xDisjoint;
      // Multi-column pages often emit the right-column line for row N,
      // then the left-column line for row N+1. They do not vertically
      // overlap, so `sideBySide` misses them and the old clustering glued
      // different columns into one block. If two close lines have no
      // horizontal overlap at all, keep them as separate visual blocks.
      const closeButDifferentColumn = xDisjoint && Math.abs(gap) <= prev.height * 1.5;
      // Narrow heading-glue split: when the previous line is short and
      // at a noticeably larger fontSize than the incoming line, treat
      // the run that ends at `prev` as a (sub)heading that mustn't merge
      // with the body below. The general 1.3× ratio rule above would miss
      // arxiv subsections (10.96 over 9.96 ≈ 1.10×); this rule fires only
      // at 1.05× and only with the heading-shaped guards, so it doesn't
      // over-split emphasis runs inside paragraphs. We deliberately do
      // not gate on `last.length === 1` — level 2 structural headings can
      // legitimately span two lines (see the LEVEL_2_MAX_LINES path), so
      // a 2-line heading whose second line is short + larger than the
      // body still needs to break here.
      const prevWasShortLarger =
        prev.fontSize > line.fontSize * 1.05 && prev.text.replace(/\s/g, '').length <= SHORT_LARGER_LINE_MAX_CHARS;
      const standaloneNumericAfterProse = isStandaloneNumericLineAfterProse(prev, line, pageWidth);
      if (
        gap > prev.height * 1.0 ||
        sizeRatio > 1.3 ||
        sideBySide ||
        closeButDifferentColumn ||
        prevWasShortLarger ||
        standaloneNumericAfterProse
      ) {
        const woven = findWovenContinuation(blockGroups, line);
        if (woven) woven.push(line);
        else blockGroups.push([line]);
      } else {
        last.push(line);
      }
    } else {
      blockGroups.push([line]);
    }
  }

  // A title grid's cells are read as a grid (see `extractTitleGrids`), never joined into rows.
  const rows = readAlignedRows(
    [
      ...blockGroups.map((group) => ({
        text: group.map((l) => l.text).join('\n'),
        ...unionBox(group),
        lines: group,
      })),
      ...vertical.blocks,
      ...code.blocks,
      ...grid.blocks,
    ],
    {
      gutters: columnGutters,
      verticalRules: rules.vertical,
      regions: (pending) => detectLayoutRegions(pending, graphics, pageWidth, pageHeight, { bars: false }),
      exclude: new Set(grid.blocks),
    },
  );
  const blocks: LayoutBlock[] = rows.blocks.sort(compareLayoutBlocks);

  if (isVerticalPage(blocks)) {
    const ordered = orderVerticalPage(blocks);
    classifyHeadings(ordered, pageWidth, pageHeight);
    return withMarks(
      { blocks: ordered, ...(tables !== undefined && { tables }), ...(charts !== undefined && { charts }) },
      math.spans,
      graphics,
      pageWidth,
      pageHeight,
    );
  }

  classifyHeadings(blocks, pageWidth, pageHeight);
  const ordered =
    pageWidth > 0
      ? orderLayoutBlocks(
          blocks,
          [
            ...(rows.regions ?? detectLayoutRegions(blocks, graphics, pageWidth, pageHeight)),
            ...gridRegions(grid.gridBlocks),
            ...alignedRowRegions(rows.runs),
          ],
          pageWidth,
          pageHeight,
        )
      : blocks;
  indentNestedLines(ordered, rows.sources);
  return withMarks(
    {
      blocks: ordered,
      ...(tables !== undefined && { tables }),
      ...(charts !== undefined && { charts }),
      ...lineNumberRange(margin.columns),
    },
    math.spans,
    graphics,
    pageWidth,
    pageHeight,
  );
}

function lineNumberRange(columns: readonly MarginNumberColumn[]): Pick<PageLayout, 'lineNumbers'> {
  const values = columns.flatMap((column) => column.numbers.map((number) => number.value));
  return values.length > 0 ? { lineNumbers: { first: Math.min(...values), last: Math.max(...values) } } : {};
}

/** A title grid reads as one unit, row by row (see `extractTitleGrids`). */
function gridRegions(grids: readonly LayoutBlock[][]): LayoutRegion[] {
  return grids.map((cells) => ({
    kind: 'figure',
    blocks: [...cells],
    ...unionBox(cells),
    graphicCount: 0,
    marks: 0,
    verticalMarks: false,
    bars: false,
  }));
}

/** Meaning carried only by vector marks beside the text: side lines, drawn answers, arrows between boxes, bars in rows. */
function withMarks(
  layout: PageLayout,
  spans: readonly TextSpan[],
  graphics: LayoutGraphics | undefined,
  pageWidth: number,
  pageHeight: number,
): PageLayout {
  const markedText = [
    ...(layout.blocks.some((block) => block.writingMode === 'vertical')
      ? sideLineMarks(layout.blocks, spans, graphics?.vectorBoxes)
      : []),
    ...choiceMarks(spans, graphics?.vectorShapes),
  ];
  const connections = detectConnections(layout.blocks, graphics?.vectorShapes, pageWidth, pageHeight);
  const rowBars = readRowBars(cellLines(layout.blocks), spans, graphics?.vectorShapes, pageWidth);
  return {
    ...layout,
    ...(markedText.length > 0 && { markedText }),
    ...(connections.length > 0 && { connections }),
    ...(rowBars.length > 0 && { rowBars }),
  };
}
