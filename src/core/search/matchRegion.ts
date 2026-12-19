import type { MatchRegionKind, PageResult } from '../../types/index.js';
import { padAndClamp } from '../visualRegions/geometry.js';
import { cropRegionForBox, cropRegionForStructure, unionBoxes } from './boxes.js';
import { captionedRegionForBox } from './captionedRegion.js';
import { paragraphForBox } from './paragraphRegion.js';
import type { Box } from './types.js';

/** The crop-ready box a search match reports, and what it stands for. */
export interface MatchRegion {
  region: Box;
  /** Set only when `region` is the captioned table or figure, or the body paragraph, not the hit's row or line. */
  regionKind?: MatchRegionKind;
}

/**
 * The box `--render-region` (and `render_pdf`) should crop for a match.
 *
 * A hit in a table or figure caption ("Table 2: … BLEU scores …") stands for
 * the object the caption names; its row/line crop would show the caption and
 * none of the table. So when the caption ↔ region pairing is known, the
 * region is that object joined with its caption. A hit in running prose
 * grows to its paragraph when the layout shows one unambiguously, so the
 * sentence around the hit is in the crop rather than a line that starts or
 * ends mid-sentence. Every other hit — including one inside the table body,
 * such as a header cell — keeps the row or line it sits in, and so does a
 * caption hit whenever the pairing is uncertain.
 */
export function matchRegionForBox(
  box: Box,
  page: Pick<PageResult, 'width' | 'height' | 'layout' | 'visualRegions'>,
): MatchRegion {
  const captioned = captionedRegionForBox(box, page.visualRegions);
  if (captioned) {
    const { kind, ...object } = captioned;
    // The match box joins in for a hit whose bbox also spans a stacked label
    // above the caption; the clamp covers a caption line that runs past the
    // page edge, which the visual-region pass leaves unclamped.
    const region = padAndClamp(unionBoxes([object, box]), page.width, page.height, 0);
    return { region, regionKind: kind };
  }
  const paragraph = paragraphForBox(box, page);
  if (paragraph) return { region: cropRegionForStructure(box, paragraph, page), regionKind: 'paragraph' };
  return { region: cropRegionForBox(box, page) };
}
