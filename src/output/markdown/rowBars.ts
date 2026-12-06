import type { LayoutRowBars } from '../../types/index.js';
import { escapeTableCell, formatBox } from './helpers.js';

/**
 * Filled bars in text rows, one table row per bar. Start and End appear
 * only when an axis was read; Legend only when some colour has a name.
 */
export function appendRowBars(lines: string[], groups: readonly LayoutRowBars[]): void {
  if (groups.length === 0) return;
  lines.push('');
  lines.push('### Bars in rows');
  lines.push('');
  lines.push(
    "_Raw readings of filled bars set in text rows: the row's text to the left of each bar; Start and End, the axis label over the bar's first and last stretch; the fill colour and the legend name keyed to it._",
  );
  for (const group of groups) {
    lines.push('');
    lines.push(`#### ${group.bars.length} bars at ${formatBox(group)}`);
    lines.push('');
    const dated = group.bars.some((bar) => bar.start !== undefined);
    const named = group.bars.some((bar) => bar.legend !== undefined);
    const header = ['Row', ...(dated ? ['Start', 'End'] : []), 'Colour', ...(named ? ['Legend'] : [])];
    lines.push(`| ${header.join(' | ')} |`);
    lines.push(`| ${header.map(() => '---').join(' | ')} |`);
    for (const bar of group.bars) {
      const cells = [
        bar.row,
        ...(dated ? [bar.start ?? '', bar.end ?? ''] : []),
        bar.colour,
        ...(named ? [bar.legend ?? ''] : []),
      ];
      lines.push(`| ${cells.map(escapeTableCell).join(' | ')} |`);
    }
  }
}
