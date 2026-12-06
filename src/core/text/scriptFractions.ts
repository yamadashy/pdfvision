import type { VectorBox } from '../../types/index.js';
import { shiftKind } from './scripts.js';
import {
  codePointLength,
  isRawTextItem,
  isWhitespaceItem,
  type RawTextItem,
  type UprightGeometry,
  uprightGeometry,
} from './textItems.js';

/**
 * Read a fraction set inside a script as one script run: `τ^{−n/2}`,
 * `τ̄^{−3/2}`.
 *
 * TeX sets `\frac{n}{2}` in an exponent as two runs a size smaller again,
 * stacked over a rule only a vector path or a solid image mask carries.
 * Read as text, the numerator joins the exponent (`τ^−n`) and the
 * denominator falls to a line of its own, where `2` reads as a stray
 * number. The script pass cannot tell the pair from a stacked prescript or
 * a text-style `½` without the rule, so this pass, which has the rules,
 * joins the two parts into one run first; the script pass then attaches it
 * like any other script.
 *
 * The shape is narrow: one short run centred over a thin rule and one
 * centred under it, the same size, the rule barely wider than they are,
 * set right after a run that the merged fraction would be a script of — a
 * base it is raised or lowered against, or a sign that is itself a script
 * of the run before it (`τ` `−` then `n` over `2`). A fraction beside body
 * text (`1/√τ`, display fractions) fails the size test and is left to the
 * layout's math pass.
 */

/** A rule in PDF user space (y grows upward). */
export interface TextRule {
  left: number;
  right: number;
  bottom: number;
  top: number;
}

const RULE_MAX_THICKNESS_PT = 1;
const MAX_RULES = 400;
/** Numerator baseline above the rule's top, in ems of the part. */
const NUM_MIN_RISE_EM = -0.1;
const NUM_MAX_RISE_EM = 0.9;
/** Denominator baseline below the rule's bottom: its x-height clears the rule. */
const DEN_MIN_DROP_EM = 0.45;
const DEN_MAX_DROP_EM = 1.3;
const PART_MAX_CENTRE_OFFSET_EM = 0.6;
const PART_OVERHANG_EM = 0.4;
const RULE_MAX_EXTRA_EM = 1.2;
const PART_SIZE_TOLERANCE = 0.1;
const MAX_PART_CHARS = 6;
/** TeX's scriptscript size is about three quarters of its script size. */
const SCRIPT_SCRIPT_RATIO = 0.75;
/** The math axis, where a fraction rule sits, is a quarter em above the baseline. */
const AXIS_ABOVE_BASELINE_EM = 0.25;
const AXIS_TOLERANCE_EM = 0.3;
const CARRIER_SIZE_TOLERANCE = 0.15;
/** The fraction starts right after the run it belongs to; a thin space may sit between. */
const CARRIER_MIN_GAP_EM = -0.15;
const CARRIER_MAX_GAP_EM = 0.25;

const PART_RE = /^[\p{L}\p{N}.′+\-−]+$/u;
const ATOMIC_PART_RE = /^(?:\p{N}+(?:\.\p{N}+)?|\p{L}′?)$/u;

/** Thin horizontal rules of `boxes` (top-left page frame) in PDF user space. */
export function textRulesFromBoxes(
  boxes: readonly VectorBox[],
  pageHeight: number,
  viewMinX: number,
  viewMinY: number,
): TextRule[] {
  const rules: TextRule[] = [];
  for (const box of boxes) {
    if (![box.x, box.y, box.width, box.height].every(Number.isFinite)) continue;
    if (box.height > RULE_MAX_THICKNESS_PT || box.width < box.height * 2) continue;
    const top = pageHeight - box.y + viewMinY;
    rules.push({ left: box.x + viewMinX, right: box.x + box.width + viewMinX, bottom: top - box.height, top });
  }
  return rules.length > MAX_RULES ? [] : rules;
}

interface Part {
  index: number;
  item: RawTextItem;
  geometry: UprightGeometry;
  text: string;
}

export function joinScriptFractions(items: readonly unknown[], rules: readonly TextRule[]): unknown[] {
  if (rules.length === 0) return [...items];
  const parts: Part[] = [];
  items.forEach((item, index) => {
    if (!isRawTextItem(item)) return;
    const text = item.str.trim();
    if (text.length === 0 || codePointLength(text) > MAX_PART_CHARS || !PART_RE.test(text)) return;
    const geometry = uprightGeometry(item);
    if (geometry && geometry.fontSize > 0) parts.push({ index, item, geometry, text });
  });
  if (parts.length < 2) return [...items];

  const replace = new Map<number, unknown>();
  const drop = new Set<number>();
  for (const rule of rules) {
    const fraction = fractionOver(rule, parts);
    if (!fraction) continue;
    const { num, den } = fraction;
    if ([num.index, den.index].some((index) => replace.has(index) || drop.has(index))) continue;
    const first = Math.min(num.index, den.index);
    const left = Math.min(num.geometry.left, den.geometry.left, rule.left);
    const carrier = carrierBefore(items, first, left);
    if (!carrier) continue;
    const placed = placeFraction({ ...carrier.geometry, previous: carrier.previous }, num.geometry.fontSize, rule);
    if (!placed) continue;
    const right = Math.max(num.geometry.right, den.geometry.right, rule.right);
    // A thin space (an italic correction after a base, math spacing after a
    // sign) is part of the script, not a word space before it.
    const start = carrier.space === undefined ? left : Math.min(left, carrier.geometry.right);
    const text = `${fractionPart(num.text)}/${fractionPart(den.text)}`;
    replace.set(first, {
      ...num.item,
      str: text,
      width: right - start,
      height: placed.fontSize,
      transform: [placed.fontSize, 0, 0, placed.fontSize, start, placed.baseline],
      hasEOL: !!num.item.hasEOL || !!den.item.hasEOL,
    });
    drop.add(Math.max(num.index, den.index));
    if (carrier.space !== undefined) drop.add(carrier.space);
  }
  if (replace.size === 0) return [...items];
  const out: unknown[] = [];
  items.forEach((item, index) => {
    if (drop.has(index)) return;
    out.push(replace.get(index) ?? item);
  });
  return out;
}

function fractionOver(rule: TextRule, parts: readonly Part[]): { num: Part; den: Part } | undefined {
  const centre = (rule.left + rule.right) / 2;
  const over = (part: Part) => {
    const { left, right, fontSize } = part.geometry;
    return (
      Math.abs((left + right) / 2 - centre) <= PART_MAX_CENTRE_OFFSET_EM * fontSize &&
      left >= rule.left - PART_OVERHANG_EM * fontSize &&
      right <= rule.right + PART_OVERHANG_EM * fontSize
    );
  };
  const nums = parts.filter((part) => {
    const rise = part.geometry.baseline - rule.top;
    const size = part.geometry.fontSize;
    return rise >= NUM_MIN_RISE_EM * size && rise <= NUM_MAX_RISE_EM * size && over(part);
  });
  const dens = parts.filter((part) => {
    const drop = rule.bottom - part.geometry.baseline;
    const size = part.geometry.fontSize;
    return drop >= DEN_MIN_DROP_EM * size && drop <= DEN_MAX_DROP_EM * size && over(part);
  });
  // More than one run on either side is not a fraction this pass can read soundly.
  if (nums.length !== 1 || dens.length !== 1) return undefined;
  const [num, den] = [nums[0], dens[0]];
  const size = num.geometry.fontSize;
  if (Math.abs(den.geometry.fontSize - size) > size * PART_SIZE_TOLERANCE) return undefined;
  const wider = Math.max(num.geometry.right - num.geometry.left, den.geometry.right - den.geometry.left);
  if (rule.right - rule.left > wider + RULE_MAX_EXTRA_EM * size) return undefined;
  return { num, den };
}

/**
 * The run the fraction follows, skipping zero-width items and one thin
 * space, and the index of that space.
 */
function carrierBefore(
  items: readonly unknown[],
  index: number,
  left: number,
): { geometry: UprightGeometry; previous?: UprightGeometry; space?: number } | undefined {
  let space: number | undefined;
  for (let i = index - 1; i >= 0; i--) {
    const item = items[i];
    if (!isRawTextItem(item)) continue;
    if (item.str.length === 0) {
      if (item.hasEOL) return undefined;
      continue;
    }
    if (isWhitespaceItem(item)) {
      if (space !== undefined || item.hasEOL) return undefined;
      space = i;
      continue;
    }
    const geometry = uprightGeometry(item);
    if (!geometry || item.hasEOL) return undefined;
    const gap = left - geometry.right;
    const size = geometry.fontSize;
    if (gap < CARRIER_MIN_GAP_EM * size || gap > CARRIER_MAX_GAP_EM * size) return undefined;
    return { geometry, previous: previousGeometry(items, i), space };
  }
  return undefined;
}

function previousGeometry(items: readonly unknown[], index: number): UprightGeometry | undefined {
  for (let i = index - 1; i >= 0; i--) {
    const item = items[i];
    if (!isRawTextItem(item) || item.str.length === 0) continue;
    if (isWhitespaceItem(item) && !item.hasEOL) continue;
    return item.hasEOL ? undefined : uprightGeometry(item);
  }
  return undefined;
}

/**
 * Size and baseline the joined fraction takes so the script pass reads it as
 * a script: those of the sign it continues, or a script size against its base.
 */
function placeFraction(
  carrier: UprightGeometry & { previous?: UprightGeometry },
  partSize: number,
  rule: TextRule,
): { fontSize: number; baseline: number } | undefined {
  const axis = (rule.top + rule.bottom) / 2;
  const scriptSize = partSize / SCRIPT_SCRIPT_RATIO;
  // A sign that is itself a script (`τ` `−`): the fraction sits on its axis and continues it.
  const { previous } = carrier;
  if (
    previous &&
    Math.abs(carrier.fontSize - scriptSize) <= carrier.fontSize * CARRIER_SIZE_TOLERANCE &&
    Math.abs(carrier.baseline + AXIS_ABOVE_BASELINE_EM * carrier.fontSize - axis) <=
      AXIS_TOLERANCE_EM * carrier.fontSize &&
    shiftKind(previous, carrier)
  ) {
    return { fontSize: carrier.fontSize, baseline: carrier.baseline };
  }
  // Right after its base: the fraction is a script of it.
  const placed = {
    left: rule.left,
    right: rule.right,
    fontSize: scriptSize,
    baseline: axis - AXIS_ABOVE_BASELINE_EM * scriptSize,
  };
  return shiftKind(carrier, placed) ? { fontSize: scriptSize, baseline: placed.baseline } : undefined;
}

function fractionPart(text: string): string {
  return ATOMIC_PART_RE.test(text) ? text : `(${text})`;
}
