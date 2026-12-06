// A page of a bus operator's monthly service report: on-time performance by
// depot as a horizontal bar chart. Each bar starts at 0 on a percentage axis
// printed under the chart, its colour says whether the depot met the 90%
// target (legend above the chart), and no value is printed on or beside the
// bars — the percentage exists only as the bar's length against the axis.
// Operator and depots are fictional.

const SANS = 'Helvetica';
const BOLD = 'Helvetica-Bold';

const TARGET = 90;
const STATUS = {
  met: { label: 'Met target', fill: '#2e7d5b' },
  missed: { label: 'Below target', fill: '#c0392b' },
};
const DEPOTS = [
  { name: 'Northgate', value: 94 },
  { name: 'Riverside', value: 87 },
  { name: 'Eastfield', value: 91 },
  { name: 'Harbour Road', value: 78 },
  { name: 'Westmoor', value: 96 },
  { name: 'Station Park', value: 83 },
];
const status = (depot) => (depot.value >= TARGET ? STATUS.met : STATUS.missed);

export const meta = {
  title: 'Horizontal bar chart of depots against a percentage axis, coloured by target status',
  stresses:
    'bars in text rows whose value is only their length against a numeric axis; status only as colour, keyed by a legend; no value labels',
  status: 'ok',
  families: ['vector-meaning'],
};

export const truth = `
One Letter page from **Lakeshore Transit — Monthly Service Report, March 2026**: heading
**On-time performance by depot**, a legend (${Object.values(STATUS)
  .map((s) => s.label)
  .join(', ')}), a horizontal bar chart with one bar per depot starting at 0, an axis
\`0% 20% 40% 60% 80% 100%\` under it and a dashed target line at ${TARGET}%. No value is printed on the chart.

| Depot | On-time | Status (colour only) |
| --- | ---: | --- |
${DEPOTS.map((d) => `| ${d.name} | ${d.value}% | ${status(d).label} |`).join('\n')}

## Questions an agent should be able to answer

1. Which depots missed the target? — ${DEPOTS.filter((d) => d.value < TARGET)
  .map((d) => d.name)
  .join(', ')} (colour only)
2. What was Harbour Road's on-time rate? — ${DEPOTS.find((d) => d.name === 'Harbour Road').value}% (bar length only)
3. Which depot did best? — ${[...DEPOTS].sort((a, b) => b.value - a.value)[0].name} (bar length only)

**Current reading (ok — status read, values recovered through a warning):** \`### Bars in rows\` lists
the six bars with their depot, colour and legend name, so question 1 is answered from the text. The axis
is numeric (tick labels at points, not cells), so no start or end is given — nothing is estimated from
the bar lengths — and \`text_row_vector_bars\` says the axis was not read and names the region to render
for questions 2 and 3.
`;

const LEFT = 150;
const AXIS_W = 360;
const TOP = 170;
const ROW_H = 26;
const BAR_H = 12;
const ax = (value) => LEFT + (value / 100) * AXIS_W;

export function draw(doc, h) {
  doc.fillColor('#1b3a5c');
  h.text('Lakeshore Transit — Monthly Service Report, March 2026', 60, 60, { font: BOLD, size: 14 });
  doc.fillColor('#333');
  h.text('On-time means departing no more than one minute early or five minutes late at every timing point.', 60, 84, {
    font: SANS,
    size: 9,
  });
  doc.fillColor('#111');
  h.text('On-time performance by depot', 60, 120, { font: BOLD, size: 11 });

  // Legend: square keys, name right after each.
  let lx = LEFT;
  for (const s of Object.values(STATUS)) {
    doc.rect(lx, 143, 8, 8).fill(s.fill);
    doc.fillColor('#222');
    h.text(s.label, lx + 12, 143, { font: SANS, size: 8 });
    lx += 100;
  }

  const bottom = TOP + DEPOTS.length * ROW_H;
  for (let v = 0; v <= 100; v += 20) {
    doc
      .moveTo(ax(v), TOP - 4)
      .lineTo(ax(v), bottom)
      .lineWidth(0.3)
      .stroke('#d0d4d9');
    doc.fillColor('#555');
    h.text(`${v}%`, ax(v), bottom + 6, { font: SANS, size: 7.5, align: 'center' });
  }
  DEPOTS.forEach((d, i) => {
    const y = TOP + i * ROW_H;
    doc.fillColor('#222');
    h.text(d.name, LEFT - 8, y + (ROW_H - 8) / 2, { font: SANS, size: 8.5, align: 'right' });
    doc.rect(LEFT, y + (ROW_H - BAR_H) / 2, ax(d.value) - LEFT, BAR_H).fill(status(d).fill);
  });
  doc
    .moveTo(LEFT, TOP - 4)
    .lineTo(LEFT, bottom)
    .lineWidth(0.8)
    .stroke('#333');
  doc.moveTo(ax(TARGET), TOP - 8).lineTo(ax(TARGET), bottom + 2);
  doc.dash(3, { space: 2 }).lineWidth(1).stroke('#333');
  doc.undash();
  doc.fillColor('#333');
  h.text(`Target ${TARGET}%`, ax(TARGET), TOP - 18, { font: SANS, size: 7.5, align: 'center' });

  doc.fillColor('#333');
  h.text(
    'Harbour Road ran a reduced timetable for two weeks while the Quay Street bridge was closed.',
    60,
    bottom + 40,
    { font: SANS, size: 9 },
  );
  doc.fillColor('black');
}
