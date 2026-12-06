import { describe, expect, it } from 'vitest';
import { joinScriptFractions, type TextRule, textRulesFromBoxes } from '../../src/core/text/scriptFractions.js';
import { attachScripts } from '../../src/core/text/scripts.js';
import type { RawTextItem } from '../../src/core/text/textItems.js';

/** A text item whose baseline is `y` (PDF space, up is positive). */
function item(str: string, x: number, width: number, y: number, size: number, extra: Partial<RawTextItem> = {}) {
  return { str, width, height: size, transform: [size, 0, 0, size, x, y], fontName: 'f1', hasEOL: false, ...extra };
}
const rule = (left: number, right: number, bottom: number): TextRule => ({ left, right, bottom, top: bottom + 0.5 });
const read = (items: unknown[], rules: TextRule[]) =>
  (attachScripts(joinScriptFractions(items, rules)) as RawTextItem[]).map((entry) => entry.str).join('');

// Perelman, The entropy formula for the Ricci flow, p.18: τ^{−n/2} with the
// fraction a size smaller than the sign before it, stacked over a mask rule.
const negativeHalfPower = () => [
  item('so (7.12) implies that', 110.9, 115.9, 402.8, 11.96),
  item(' ', 226.8, 6, 402.8, 11.96),
  item('τ', 232.8, 5.1, 402.8, 11.96),
  item(' ', 237.9, 1.3, 402.8, 11.96),
  item('−', 239.2, 6.6, 407.3, 7.97),
  item(' ', 245.7, 1.2, 407.3, 7.97),
  item('n', 247.0, 4.6, 410.5, 5.98),
  item('', 247.6, 0, 404.2, 5.98),
  item('2', 247.6, 3.7, 404.2, 5.98),
  item(' ', 251.2, 2.1, 404.2, 5.98),
  item('exp(', 253.3, 22.4, 402.8, 11.96),
];
const negativeHalfRule = rule(247.07, 251.75, 409.0);

describe('joinScriptFractions', () => {
  it('reads a fraction in an exponent as one script', () => {
    expect(read(negativeHalfPower(), [negativeHalfRule])).toBe('so (7.12) implies that τ^{−n/2} exp(');
  });

  it('reads a fraction set right after its base as its script', () => {
    const items = [
      item('τ', 340.8, 5.1, 510.8, 11.96),
      item('3', 347.0, 3.7, 518.2, 5.98),
      item('2', 347.1, 3.7, 511.9, 5.98),
      item(' ', 350.7, 1.6, 511.9, 5.98),
      item('K,', 352.4, 13.5, 510.8, 11.96),
    ];
    expect(read(items, [rule(347.07, 350.79, 516.9)])).toBe('τ^{3/2} K,');
  });

  it('leaves the stacked runs apart without a rule between them', () => {
    expect(read(negativeHalfPower(), [])).toBe(read(negativeHalfPower(), [rule(100, 104, 300)]));
    expect(read(negativeHalfPower(), [])).not.toContain('n/2');
  });

  it('leaves a text-style fraction beside body text to the math pass', () => {
    // with equality only if 2Ric + 1/√τ Hess: parts at script size on the body's axis.
    const items = [
      item('2Ric +', 110.9, 144.7, 480.7, 11.96),
      item(' ', 255.6, 7.9, 480.7, 11.96),
      item('1', 263.5, 4.2, 485.5, 7.97),
      item('τ', 266.9, 3.8, 476.0, 7.97),
      item(' ', 270.6, 2.1, 476.0, 7.97),
      item('Hess', 272.8, 23.1, 480.7, 11.96),
    ];
    const rules = [rule(262.79, 271.55, 482.2)];
    expect(joinScriptFractions(items, rules)).toEqual(items);
  });

  it('leaves a rule with more than one run over it', () => {
    const items = negativeHalfPower();
    items.splice(7, 0, item('m', 247.2, 4.2, 410.4, 5.98));
    expect(read(items, [negativeHalfRule])).not.toContain('n/2');
  });

  it('brackets a part that is more than one term', () => {
    const items = [
      item('x', 100, 5.5, 500, 11.96),
      item('n−1', 105.8, 9.6, 505.6, 5.98),
      item('2', 108.8, 3.7, 499.2, 5.98),
    ];
    expect(read(items, [rule(105.8, 115.4, 504.1)])).toBe('x^{(n−1)/2}');
  });
});

describe('textRulesFromBoxes', () => {
  it('turns thin horizontal boxes into rules in PDF user space', () => {
    const boxes = [
      { x: 247.07, y: 382.5, width: 4.68, height: 0.5 },
      { x: 10, y: 10, width: 0.5, height: 40 },
      { x: 10, y: 10, width: 40, height: 20 },
    ];
    expect(textRulesFromBoxes(boxes, 792, 0, 0)).toEqual([{ left: 247.07, right: 251.75, bottom: 409, top: 409.5 }]);
  });
});
