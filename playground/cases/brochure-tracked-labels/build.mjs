// A product brochure page on Letter whose display type is letter-spaced the
// ways a layout tool writes it once the tracking gets wide: a running label
// with a year (`Tc` past half an em, digits and letters in one string), a
// tagline whose tracked words carry commas and a full stop, and body copy
// whose product names are set in faked small caps (a full-size capital, then
// the rest a size smaller and tracked inside `TJ`). Beside them, text whose
// spacing is real: a capital that is a word of its own before a small-caps
// name, and a row of single digits tracked as wide as the label.

const T = 'Times-Roman';
const HB = 'Helvetica-Bold';
const LEFT = 72;

const LABEL = 'SPRING CATALOGUE 2027';
const TAGLINE = 'DESIGN, BUILD, REPAIR.';
const DIGITS = '4 8 1 5';
/** Body lines: plain strings, or `{ caps }` for a name in faked small caps. */
const BODY = [
  [
    'Field tests ran for six weeks with the ',
    { caps: 'KESTREL' },
    ' survey drone and the ',
    { caps: 'ORBIT' },
    ' logger.',
  ],
  ['Both units passed the class ', { word: 'A' }, ' ', { caps: 'STORM' }, ' rating for wind and rain at the coast.'],
  ['Replacement rotors ship within two days; batteries carry a three-year warranty.'],
];
const SIZE = 11;
const CAPS_SIZE = 8.8;
const CAPS_KERN = -150;

export const meta = {
  title: 'Product brochure with wide-tracked labels and faked small caps',
  stresses:
    'running label tracked past half an em with a year in the same string; tagline of tracked words carrying a comma and a full stop; product names in faked small caps (full-size capital, smaller capitals tracked in TJ); a one-letter word before a small-caps name; a row of single digits tracked as wide',
  families: ['encoding'],
  status: 'ok',
  showcase: true,
  hard: "Wide tracking reaches text extraction as pieces a gap apart — a word's comma, the year after a label, the full-size capital of a small-caps name — the same shape as a row of single figures or a one-letter word before a name; only how the pieces were drawn tells them apart.",
  issue: 268,
};

const plain = (line) => line.map((part) => (typeof part === 'string' ? part : (part.caps ?? part.word))).join('');

export const truth = `
Running label: **${LABEL}** (character spacing past half an em, the year in the same string)

## ${TAGLINE}

(each word tracked as wide; the comma and the full stop are drawn in the tracked string, the word spaces are space glyphs)

${BODY.map(plain).join('\n')}

(\`KESTREL\`, \`ORBIT\` and \`STORM\` are faked small caps: the capital at ${SIZE} pt, the rest at ${CAPS_SIZE} pt tracked
by ${-CAPS_KERN}/1000 em. The \`A\` of class A is a word of its own, a word space before \`STORM\`.)

Order code: \`${DIGITS}\` (single digits tracked as wide as the label; the spaces are real)

## Questions an agent should be able to answer

1. Which catalogue is this page from? — ${LABEL}
2. What is the brochure's tagline? — ${TAGLINE}
3. Which drone and which logger were tested? — ${BODY[0][1].caps} and ${BODY[0][3].caps}
4. What rating did the units pass? — class A ${BODY[1][3].caps}

Every label reads as set (#268): the year joins the tracked label it was drawn with (\`${LABEL}\`), the
tagline keeps its punctuation on its words (\`${TAGLINE}\`), and the small-caps names read \`KESTREL\`,
\`ORBIT\`, \`STORM\`, so all three can be searched. \`A STORM\` keeps its word space, and the order code stays
\`${DIGITS}\`: digits tracked this wide with no word beside them are also how a matrix or a row of figures
is spaced.
`;

export function draw(doc, h) {
  // Running label: one Tj, character spacing 0.75 em.
  h.textOperators(HB, 9, ({ id, hex }) => [`BT /${id} 9 Tf 6.75 Tc ${LEFT} 740 Td ${hex(LABEL)} Tj ET`]);
  h.rule(LEFT, 62, 540, { width: 0.6 });

  // Tagline: each word with its punctuation one Tj at 0.75 em character spacing; the word space a space glyph.
  h.textOperators(HB, 15, ({ id, hex }) => [`BT /${id} 15 Tf 11.25 Tc ${LEFT} 680 Td ${hex(TAGLINE)} Tj ET`]);

  doc.font(T);
  const width = (text, size) => doc.fontSize(size).widthOfString(text);
  h.textOperators(T, SIZE, ({ id, hex }) => {
    const ops = [];
    BODY.forEach((line, row) => {
      const y = 630 - row * 15;
      let x = LEFT;
      for (const part of line) {
        if (typeof part === 'string' || part.word) {
          const text = typeof part === 'string' ? part : part.word;
          // The word space is a move, not a glyph, after the one-letter word.
          if (text === ' ') {
            x += width(' ', SIZE);
            continue;
          }
          ops.push(`BT /${id} ${SIZE} Tf 1 0 0 1 ${x.toFixed(2)} ${y} Tm ${hex(text)} Tj ET`);
          x += width(text, SIZE);
          continue;
        }
        const [first, ...rest] = Array.from(part.caps);
        ops.push(`BT /${id} ${SIZE} Tf 1 0 0 1 ${x.toFixed(2)} ${y} Tm ${hex(first)} Tj ET`);
        // The capital is placed on its own, a little further off than the tracking.
        x += width(first, SIZE) + 1.3 * (-CAPS_KERN / 1000) * CAPS_SIZE;
        const tj = rest.flatMap((char, i) => (i === 0 ? [hex(char)] : [String(CAPS_KERN), hex(char)]));
        ops.push(`BT /${id} ${CAPS_SIZE} Tf 1 0 0 1 ${x.toFixed(2)} ${y} Tm [${tj.join(' ')}] TJ ET`);
        x += width(rest.join(''), CAPS_SIZE) + (rest.length - 1) * (-CAPS_KERN / 1000) * CAPS_SIZE;
      }
    });
    return ops;
  });

  // Order code: single digits, 0.75 em character spacing, no letters beside them.
  h.textOperators(HB, 12, ({ id, hex }) => [
    `BT /${id} 12 Tf ${LEFT} 560 Td ${hex('Order code:')} Tj ET`,
    `BT /${id} 12 Tf 9 Tc ${LEFT + 90} 560 Td ${hex(DIGITS.replaceAll(' ', ''))} Tj ET`,
  ]);
}
