import type { LayoutBlock, LayoutLine, PageResult, VisualRegion } from '../../types/index.js';
import { startsWithListMarker } from '../layout/indentation.js';
import { isCaptionText } from '../visualRegions/captions/text.js';
import { isInTableRow, unionBoxes } from './boxes.js';
import type { Box } from './types.js';

/** A pitch this much above the paragraph's usual one is the space between paragraphs. */
const PARAGRAPH_GAP_RATIO = 1.3;
/** Lines inside one paragraph keep their pitch within this fraction of its median. */
const PITCH_TOLERANCE = 0.15;
/** Font sizes inside one paragraph stay within this fraction of its median. */
const FONT_TOLERANCE = 0.15;
/** A line ending this far short of the block's right edge can close a paragraph. */
const SHORT_LINE_RATIO = 0.15;
/** Left edges of a paragraph's lines (bar a first-line indent) agree within this. */
const LEFT_EDGE_TOLERANCE_PT = 2;
/** A paragraph taller than this share of the page is a merged run, not one paragraph. */
const MAX_PAGE_HEIGHT_RATIO = 0.5;

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? (sorted[mid] ?? 0) : ((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2;
};

const centerIn = (outer: Box, box: Box): boolean => {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  return cx >= outer.x && cx <= outer.x + outer.width && cy >= outer.y && cy <= outer.y + outer.height;
};

const SENTENCE_END = /[.!?。．！？][)）"”’']?$/u;
/** List markers the layout classifier may not take (`iv)`, `- ` after punctuation); {@link startsWithListMarker} covers the rest. Each item is its own paragraph. */
const LIST_MARKER = /^\s*(?:\(?(?:[a-z]|\d{1,3}|[ivx]{1,4})[.)]\s|[•·▪●○■□◦‣–—-]\s)/iu;
/** A table-of-contents entry: a title run out to its page number by leaders. */
const LEADERS = /(?:\.\s?){4,}\s*\S{1,6}$|…{2,}\s*\S{1,6}$/u;

/**
 * Split a block's lines into paragraphs. A break needs the previous line to
 * close a sentence and the next to show a new start — set clearly further
 * down than the block's usual pitch, after a short closing line, or with a
 * first-line indent — so a tall inline formula or a hanging indent inside a
 * sentence does not cut it. A list marker always starts a new paragraph.
 */
function splitParagraphs(block: LayoutBlock): LayoutLine[][] {
  const lines = [...block.lines].sort((a, b) => a.y - b.y);
  const pitches = lines.slice(1).map((line, i) => line.y - (lines[i]?.y ?? line.y));
  const usual = pitches.length > 0 ? median(pitches) : 0;
  const left = Math.min(...lines.map((line) => line.x));
  const right = Math.max(...lines.map((line) => line.x + line.width));
  // Indents are measured from the block's usual left edge, not its leftmost
  // line: a numbered paragraph set with a hanging label ("(72) To address …")
  // would otherwise make every body line look indented, and cut the
  // paragraph after each sentence.
  const bodyLeft = median(lines.map((line) => line.x));
  const paragraphs: LayoutLine[][] = [];
  let current: LayoutLine[] = [];
  for (const [i, line] of lines.entries()) {
    const prev = lines[i - 1];
    if (prev) {
      const gap = line.y - prev.y > usual * PARAGRAPH_GAP_RATIO;
      const short = prev.x + prev.width < right - (right - left) * SHORT_LINE_RATIO;
      const indented = line.x - bodyLeft > Math.max(LEFT_EDGE_TOLERANCE_PT, line.fontSize * 0.8);
      const closes = SENTENCE_END.test(prev.text.trim()) && (gap || short || indented);
      if (closes || startsWithListMarker(line.text) || LIST_MARKER.test(line.text)) {
        paragraphs.push(current);
        current = [];
      }
    }
    current.push(line);
  }
  if (current.length > 0) paragraphs.push(current);
  return paragraphs;
}

/** One body paragraph: two or more lines of one size, on one pitch, sharing a left edge. */
function isConfidentParagraph(lines: LayoutLine[]): boolean {
  if (lines.length < 2) return false;
  if (
    lines.some((line) => line.writingMode !== undefined || line.indent !== undefined || LEADERS.test(line.text.trim()))
  )
    return false;
  const font = median(lines.map((line) => line.fontSize));
  if (lines.some((line) => Math.abs(line.fontSize - font) > font * FONT_TOLERANCE)) return false;
  const pitches = lines.slice(1).map((line, i) => line.y - (lines[i]?.y ?? line.y));
  const pitch = median(pitches);
  if (pitch <= 0 || pitches.some((p) => Math.abs(p - pitch) > pitch * PITCH_TOLERANCE)) return false;
  // The first line may be indented; the rest share the paragraph's left edge.
  const body = lines.slice(1);
  const left = Math.min(...body.map((line) => line.x));
  return (
    body.every((line) => line.x - left <= LEFT_EDGE_TOLERANCE_PT) &&
    lines[0] !== undefined &&
    lines[0].x >= left - LEFT_EDGE_TOLERANCE_PT
  );
}

function insideVisualObject(box: Box, regions: readonly VisualRegion[] | undefined): boolean {
  // Text inside a figure or table region, or in any region's caption, is not
  // body prose: a caption is #337's case, and a label inside art is a label.
  return (regions ?? []).some(
    (region) =>
      centerIn(region, box) ||
      (region.associatedText ?? []).some((text) => text.relation === 'caption' && centerIn(text, box)),
  );
}

/**
 * The body paragraph a located box sits in, when the page's layout makes it
 * unambiguous. A hit in running prose ("… achieves a BLEU score of 41.0, …")
 * stands for the sentence's paragraph, and its line alone often starts or
 * ends mid-sentence. Returns nothing — the caller keeps the line — for a hit
 * in a table row, inside a figure, table or caption region, in a heading or
 * code block, or in a block whose lines do not read as one regular
 * paragraph of two or more lines.
 */
export function paragraphForBox(
  box: Box,
  page: Pick<PageResult, 'height' | 'layout' | 'visualRegions'>,
): Box | undefined {
  const layout = page.layout;
  if (!layout || isInTableRow(box, layout) || insideVisualObject(box, page.visualRegions)) return undefined;
  const blocks = layout.blocks.filter((block) => centerIn(block, box));
  if (blocks.length !== 1) return undefined;
  const [block] = blocks as [LayoutBlock];
  if (block.role !== undefined || block.writingMode !== undefined) return undefined;
  const paragraph = splitParagraphs(block).find((lines) => lines.some((line) => centerIn(line, box)));
  if (!paragraph || !isConfidentParagraph(paragraph)) return undefined;
  // A caption with no paired region is still a caption, not body prose; it
  // keeps its line, as an uncertain caption pairing does.
  if (isCaptionText(paragraph[0]?.text ?? '')) return undefined;
  const bounds = unionBoxes(paragraph);
  return bounds.height <= page.height * MAX_PAGE_HEIGHT_RATIO ? bounds : undefined;
}
