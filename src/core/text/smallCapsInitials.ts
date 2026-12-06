import type { PageFontTextHints } from './fontTextHints.js';
import { isRawTextItem, isWhitespaceItem, type RawTextItem, uprightGeometry, withTextAndExtent } from './textItems.js';

/**
 * Faked small caps: a full-size capital drawn on its own, then the rest of
 * the word a size smaller and letter-spaced (`G` + `[(R) -148 (O) -148 …] TJ`).
 * Once letterSpacing.ts has rejoined the tracked capitals, the capital still
 * sits a tracking-sized gap before them, which pdf.js reads as a word space
 * (`G ROVER`); pdf.js may also have merged the capital onto the text before
 * it (`with the K` + `ESTREL`). The capital is joined to the word when the
 * word was drawn tracked, is all capitals, is set smaller than the capital
 * the way small caps are, and starts closer to it than a word space.
 */

const MIN_SMALL_CAPS_RATIO = 0.6;
const MAX_SMALL_CAPS_RATIO = 0.9;
// Below a word space, even one a justified line has shrunk (~0.2 em at the tightest).
const MAX_INITIAL_GAP_EM = 0.2;
const SAME_BASELINE_EM = 0.05;
/** The item ends in a capital standing alone: its own item, or a word start pdf.js merged on. */
const CAPITAL_RE = /(?:^|\s)\p{Lu}$/u;
const CAPITALS_RE = /^\p{Lu}{2,}$/u;

export function joinSmallCapsInitials(items: readonly unknown[], hints: PageFontTextHints): unknown[] {
  const replace = new Map<number, RawTextItem>();
  const drop = new Set<number>();
  for (let index = 0; index < items.length; index++) {
    const initial = items[index];
    if (!isRawTextItem(initial) || initial.hasEOL || !CAPITAL_RE.test(initial.str)) continue;
    const next = nextTextItem(items, index);
    if (!next) continue;
    const { item, index: nextIndex } = next;
    const word = item.str.split(' ')[0];
    const tracked = typeof item.fontName === 'string' ? hints.get(item.fontName)?.trackedWords : undefined;
    if (!tracked || !CAPITALS_RE.test(word) || !tracked.split('\u0000').some((entry) => entry.startsWith(word))) {
      continue;
    }
    const a = uprightGeometry(initial);
    const b = uprightGeometry(item);
    if (!a || !b) continue;
    // The capital's size is the item's: pdf.js only merges glyphs of one size.
    const ratio = b.fontSize / a.fontSize;
    const gap = b.left - a.right;
    if (
      ratio < MIN_SMALL_CAPS_RATIO ||
      ratio > MAX_SMALL_CAPS_RATIO ||
      Math.abs(b.baseline - a.baseline) > a.fontSize * SAME_BASELINE_EM ||
      gap < -a.fontSize * SAME_BASELINE_EM ||
      gap > a.fontSize * MAX_INITIAL_GAP_EM
    ) {
      continue;
    }
    replace.set(index, {
      ...withTextAndExtent(initial, initial.str + item.str, a.left, b.right),
      hasEOL: !!item.hasEOL,
    });
    for (let i = index + 1; i <= nextIndex; i++) drop.add(i);
    index = nextIndex;
  }
  if (replace.size === 0) return [...items];
  return items.flatMap((item, index) => {
    const replacement = replace.get(index);
    if (replacement) return [replacement];
    return drop.has(index) ? [] : [item];
  });
}

/** The next item with text, past pdf.js's space items on the same line. */
function nextTextItem(items: readonly unknown[], from: number): { item: RawTextItem; index: number } | undefined {
  for (let index = from + 1; index < items.length; index++) {
    const item = items[index];
    if (!isRawTextItem(item)) continue;
    if (item.str.length === 0) continue;
    if (isWhitespaceItem(item)) {
      if (item.hasEOL) return undefined;
      continue;
    }
    return { item, index };
  }
  return undefined;
}
