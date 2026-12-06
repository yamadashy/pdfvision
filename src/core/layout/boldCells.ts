import type { LayoutTable, LayoutTableCell, PageLayout, TextSpan } from '../../types/index.js';

/**
 * A line that tells the reader bold carries meaning: `Times in bold are
 * p.m.`, `太字は午後`. Without one, bold in a table is taken as emphasis
 * (headings, totals) and not reported.
 */
const BOLD_LEGEND = /\bbold(?:face|faced)?\b|太字|太文字|粗体|粗體/i;
const WORD = /[\p{L}\p{N}]/u;
// Glyph centres can sit a hair outside the cell box the row was cut to.
const SLACK = 1;

type Weight = 'bold' | 'regular' | 'mixed';

/**
 * Mark table cells set in bold when the page says what bold means and the
 * table sets cells of one kind both ways — the p.m. times of a timetable among
 * its a.m. ones. Rows set wholly in bold (header rows, totals) are emphasis,
 * not the coded meaning, and are left unmarked. Only the font's own name
 * decides weight; overprinted or stroked "fake bold" is not read.
 */
export function markBoldCells(
  layout: PageLayout,
  spans: readonly TextSpan[],
  boldFonts: ReadonlySet<string> | undefined,
): PageLayout {
  if (!boldFonts || boldFonts.size === 0 || !layout.tables) return layout;
  if (!layout.blocks.some((block) => BOLD_LEGEND.test(block.text))) return layout;
  const weighed = spans.filter((span) => WORD.test(span.text));
  if (!weighed.some((span) => span.fontName !== undefined && boldFonts.has(span.fontName))) return layout;
  let changed = false;
  const tables = layout.tables.map((table) => {
    const marked = markTable(table, weighed, boldFonts);
    if (marked !== table) changed = true;
    return marked;
  });
  return changed ? { ...layout, tables } : layout;
}

function markTable(table: LayoutTable, spans: readonly TextSpan[], boldFonts: ReadonlySet<string>): LayoutTable {
  const inTable = spans.filter((span) => overlaps(span, table));
  if (inTable.length === 0) return table;
  const weights = table.rows.map((row) => row.cells.map((cell) => cellWeight(cell, inTable, boldFonts)));
  // Rows set wholly in bold are headings or totals.
  const coded = weights.map(
    (row) => row.some((weight) => weight === 'regular') && row.some((weight) => weight === 'bold'),
  );
  const kinds = new Map<string, { bold: number; regular: number }>();
  table.rows.forEach((row, r) => {
    if (!coded[r]) return;
    row.cells.forEach((cell, c) => {
      const weight = weights[r][c];
      if (weight !== 'bold' && weight !== 'regular') return;
      const kind = cellKind(cell.text);
      const count = kinds.get(kind) ?? { bold: 0, regular: 0 };
      count[weight]++;
      kinds.set(kind, count);
    });
  });
  // Bold must split cells of one kind (times among times), not set the stub column apart from the values.
  const splitKinds = new Set([...kinds].filter(([, count]) => count.bold > 0 && count.regular > 0).map(([k]) => k));
  if (splitKinds.size === 0) return table;
  return {
    ...table,
    rows: table.rows.map((row, r) =>
      coded[r]
        ? {
            ...row,
            cells: row.cells.map((cell, c) =>
              weights[r][c] === 'bold' && splitKinds.has(cellKind(cell.text)) ? { ...cell, bold: true } : cell,
            ),
          }
        : row,
    ),
  };
}

function cellWeight(
  cell: LayoutTableCell,
  spans: readonly TextSpan[],
  boldFonts: ReadonlySet<string>,
): Weight | undefined {
  let bold = 0;
  let regular = 0;
  for (const span of spans) {
    const cx = span.x + span.width / 2;
    const cy = span.y + span.height / 2;
    if (cx < cell.x - SLACK || cx > cell.x + cell.width + SLACK) continue;
    if (cy < cell.y - SLACK || cy > cell.y + cell.height + SLACK) continue;
    if (span.fontName !== undefined && boldFonts.has(span.fontName)) bold++;
    else regular++;
  }
  if (bold === 0 && regular === 0) return undefined;
  if (bold === 0) return 'regular';
  return regular === 0 ? 'bold' : 'mixed';
}

/** Numbers (times, amounts, codes) and words are different kinds of cell. */
function cellKind(text: string): string {
  return /\p{N}/u.test(text) && !/\p{L}{2}/u.test(text) ? 'number' : 'text';
}

function overlaps(span: TextSpan, box: { x: number; y: number; width: number; height: number }): boolean {
  return (
    span.x < box.x + box.width + SLACK &&
    span.x + span.width > box.x - SLACK &&
    span.y < box.y + box.height + SLACK &&
    span.y + span.height > box.y - SLACK
  );
}
