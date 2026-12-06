import type { MatchRegionKind, VisualRegion } from '../../types/index.js';
import { captionKind } from '../visualRegions/captions/text.js';
import { unionBoxes } from './boxes.js';
import type { Box } from './types.js';

/** A captioned visual region a located box belongs to, as a crop-ready box. */
export interface CaptionedRegion extends Box {
  kind: MatchRegionKind;
}

/**
 * How far a caption may sit from its region's top or bottom edge. A
 * caption names the object directly above or below it, so a region that
 * runs well past the caption on both sides has merged in neighbouring
 * prose or another figure, and its box is not the captioned object's.
 */
const CAPTION_EDGE_GAP_PT = 24;

function sitsAtEdge(caption: Box, region: Box): boolean {
  const topGap = caption.y - region.y;
  const bottomGap = region.y + region.height - (caption.y + caption.height);
  return topGap <= CAPTION_EDGE_GAP_PT || bottomGap <= CAPTION_EDGE_GAP_PT;
}

/**
 * Whether the captioned object is a table or a figure. The caption's own
 * word ("Table 2", "Fig. 3", "表1") decides first, since the region's kind
 * only says how it was detected — a ruled table can be found as vector art.
 * A form or annotation region is never reported, whatever its caption
 * says, and neither is a region nothing calls a table or figure.
 */
function regionKind(caption: string, region: VisualRegion): MatchRegionKind | undefined {
  if (region.kind === 'form' || region.kind === 'annotation') return undefined;
  // captionKind wants a word boundary after the keyword; "Table1:" is still a caption.
  const named = captionKind(caption.replace(/^(\s*(?:table|fig(?:ure)?\.?|plate))(?=\p{N})/iu, '$1 '));
  if (named === 'table') return 'table';
  if (named === 'figure' || named === 'plate') return 'figure';
  if (region.kind === 'table') return 'table';
  if (region.kind === 'raster' || region.kind === 'vector' || region.kind === 'mixed') return 'figure';
  return undefined;
}

function containsPoint(box: Box, x: number, y: number): boolean {
  return x >= box.x && x <= box.x + box.width && y >= box.y && y <= box.y + box.height;
}

/**
 * The captioned table or figure whose caption a located box sits in.
 *
 * A hit on "Table 2: … BLEU scores …" grows to the caption line, which
 * crops to the caption and none of the table it names. The visual-region
 * pass already pairs a caption with the region it labels, so the pairing is
 * reported rather than re-derived: the returned box is that region joined
 * with its caption, and it passes unchanged to `--render-region`.
 *
 * Only a hit inside the caption counts. A region's padded box also takes in
 * prose set beside the figure ("… as in Fig. 3 for ResNet-…"), so being
 * inside the region says nothing about belonging to it. Only `caption`
 * associations count — a form label or a table lead-in names a region less
 * reliably than a caption does. Nothing is returned rather than a guess when
 * the box sits in more than one region's caption, when the region carries
 * more than one caption, or when the caption is not at the region's top or
 * bottom — each means the region spans more than the one object.
 */
export function captionedRegionForBox(
  box: Box,
  regions: readonly VisualRegion[] | undefined,
): CaptionedRegion | undefined {
  if (!regions || regions.length === 0) return undefined;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;

  const holders = regions.flatMap((region) => {
    const captions = (region.associatedText ?? []).filter((text) => text.relation === 'caption');
    return captions.some((caption) => containsPoint(caption, cx, cy)) ? [{ region, captions }] : [];
  });
  if (holders.length !== 1) return undefined;

  const [{ region, captions }] = holders as [(typeof holders)[number]];
  // One caption, set at the top or bottom of its region: anything else means
  // the region spans more than the one table or figure the caption names.
  const [caption] = captions;
  if (captions.length !== 1 || !caption || !sitsAtEdge(caption, region)) return undefined;
  const kind = regionKind(caption.text, region);
  return kind ? { kind, ...unionBoxes([region, caption]) } : undefined;
}
