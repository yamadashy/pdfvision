import type { LineGlyphLookup } from '../graphics/lineGlyphs.js';
import { joinBaselineRuns } from './baselineRuns.js';
import { mapSymbolFontText, type PageFontTextHints } from './fontTextHints.js';
import { joinJustifiedGlyphRuns } from './justifiedGlyphRuns.js';
import { removeTrackingSpaces } from './letterSpacing.js';
import { collapseOverdrawnText } from './overdraw.js';
import { joinScriptFractions, type TextRule } from './scriptFractions.js';
import { attachScripts } from './scripts.js';
import { isRawTextItem } from './textItems.js';

/**
 * Correct pdf.js text-content items before page text, spans and layout are
 * built from them, so every surface reads the same corrected text. Order
 * matters: symbol glyphs are decoded first (later passes compare text),
 * overdrawn copies are dropped before anything is merged, a fraction set in
 * a script is joined into one run, and scripts are attached last, to bases
 * that are already whole.
 */
export function prepareTextItems(
  items: readonly unknown[],
  hints: PageFontTextHints = new Map(),
  lineGlyphs?: LineGlyphLookup,
  rules: readonly TextRule[] = [],
): unknown[] {
  let prepared = hints.size > 0 ? decodeSymbolFonts(items, hints) : [...items];
  prepared = collapseOverdrawnText(prepared);
  if (hints.size > 0) prepared = removeTrackingSpaces(prepared, hints);
  prepared = joinJustifiedGlyphRuns(prepared, lineGlyphs);
  prepared = joinBaselineRuns(prepared);
  prepared = joinScriptFractions(prepared, rules);
  // An OCR layer's glyph boxes jitter in size and baseline; nothing in them is a script.
  return attachScripts(prepared, (fontName) => hints.get(fontName)?.invisible !== true);
}

function decodeSymbolFonts(items: readonly unknown[], hints: PageFontTextHints): unknown[] {
  return items.map((item) => {
    if (!isRawTextItem(item) || typeof item.fontName !== 'string') return item;
    const charMap = hints.get(item.fontName)?.charMap;
    if (!charMap) return item;
    const str = mapSymbolFontText(item.str, charMap);
    return str === item.str ? item : { ...item, str };
  });
}
