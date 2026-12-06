import type { PageResult, PageWarning } from '../../types/index.js';
import type { PageWarningContext } from './index.js';

/** At most this many groups are named on one page; the rest are counted. */
const MAX_NAMED_GROUPS = 3;
/** Room round a group for the frames' borders. */
const PADDING_PT = 6;

/**
 * Symbols drawn as vector frames round a small drawing, with no text in or
 * on them: hazard pictograms, warning signs, icons. Which symbols are
 * printed is in the render only, so the message names where they are.
 */
export function detectTextFreeSymbols(page: PageResult, context: PageWarningContext, out: PageWarning[]): void {
  const groups = context.vectorFigures?.symbols;
  if (!groups || groups.length === 0 || page.charCount === 0 || context.rasterBackedTextLayer) return;
  const sorted = [...groups].sort((a, b) => b.count - a.count || b.width * b.height - a.width * a.height);
  const named = sorted.slice(0, MAX_NAMED_GROUPS).map((group) => {
    const x = Math.max(0, group.x - PADDING_PT);
    const y = Math.max(0, group.y - PADDING_PT);
    const right = Math.min(page.width, group.x + group.width + PADDING_PT);
    const bottom = Math.min(page.height, group.y + group.height + PADDING_PT);
    return { box: [x, y, right - x, bottom - y].map((n) => Math.round(n)).join(','), count: group.count };
  });
  const total = groups.reduce((sum, group) => sum + group.count, 0);
  const [first, ...rest] = named;
  const more = sorted.length - named.length;
  const others =
    rest.length > 0
      ? ` (more at ${rest.map((item) => item.box).join(' and ')}${more > 0 ? `, and ${more} more group${more === 1 ? '' : 's'}` : ''})`
      : '';
  const [count, them, show] =
    total === 1 ? ['1 symbol is', 'it', 'it shows'] : [`${total} symbols are`, 'them', 'they show'];
  out.push({
    code: 'vector_symbols_no_text',
    severity: 'warning',
    message: `${count} drawn with no text in or on ${them} (a diamond, triangle, circle or square frame round a small drawing: a hazard pictogram, a sign, an icon), so what ${show} is not in the text; render the region (--render-region ${first.box})${others} before saying which symbols are printed`,
  });
}
