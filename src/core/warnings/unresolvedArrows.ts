import type { PageResult, PageWarning } from '../../types/index.js';
import type { BBox } from '../layout/geometry.js';

const MIN_PADDING_PT = 24;
/** Margins grow with the page: a 1920-wide slide sets its arrows and boxes larger. */
const PADDING_PAGE_SHARE = 0.04;

/**
 * Arrows drawn on the page that the connection pass could not tie to two
 * boxes of text: a dependency arrow between Gantt bars, a block arrow
 * joining two columns, a line whose tail starts on another line. What they
 * link exists only in the drawing, and pdfvision does not guess their
 * endpoints, so the warning counts them and names the region to render.
 */
export function detectUnresolvedArrows(
  page: Pick<PageResult, 'width' | 'height'>,
  arrows: readonly BBox[] | undefined,
  out: PageWarning[],
): void {
  if (!arrows || arrows.length === 0) return;
  // Each arrow with room around it for what its ends meet.
  const pad = Math.max(MIN_PADDING_PT, Math.max(page.width, page.height) * PADDING_PAGE_SHARE);
  const padded = arrows.map((box) => ({
    x: box.x - pad,
    y: box.y - pad,
    right: box.x + box.width + pad,
    bottom: box.y + box.height + pad,
  }));
  const x = Math.max(0, Math.min(...padded.map((box) => box.x)));
  const y = Math.max(0, Math.min(...padded.map((box) => box.y)));
  const right = Math.min(page.width, Math.max(...padded.map((box) => box.right)));
  const bottom = Math.min(page.height, Math.max(...padded.map((box) => box.bottom)));
  const region = [x, y, right - x, bottom - y].map((n) => Math.round(n)).join(',');
  const count = arrows.length === 1 ? '1 arrow is' : `${arrows.length} arrows are`;
  out.push({
    code: 'vector_connectors_unresolved',
    severity: 'warning',
    message: `${count} drawn that could not be tied to two boxes of text (a block arrow, or a line whose ends meet no text), so the connections list leaves them out — what they link exists only in the drawing; render the region (--render-region ${region}) before saying what leads to what`,
  });
}
