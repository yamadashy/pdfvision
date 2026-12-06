// A survey summary page with two charts exported from an office suite. Such
// exports paint every bar of one series as a single path, one rectangle per
// subpath, rather than one path per bar. The stacked bar chart labels most
// segments inside them, but two thin segments carry their labels above the
// bar on leader lines. The column chart overlays two measures for the same two
// services (a pale bar for reach, a dark one inside it for news use), so its
// legend names each service twice, once per measure.

const W = 612;
const NEWS_SOURCES = [
  { name: 'Aggregator app', color: '#4472c4' },
  { name: 'Social media', color: '#ed7d31' },
  { name: 'Newsletter', color: '#a5a5a5' },
  { name: 'Printed paper', color: '#ffc000' },
  { name: 'Publisher site', color: '#5b9bd5' },
  { name: 'None of these', color: '#70ad47' },
];
// Shares per year, in legend order; `callout` marks segments too thin for their label.
const SOURCE_ROWS = [
  { year: 2015, shares: [30.4, 3.1, 2.2, 50.6, 2.0, 11.7], callout: [1, 2], unlabelled: [4] },
  { year: 2025, shares: [44.9, 18.2, 6.8, 14.1, 6.5, 9.5], callout: [], unlabelled: [] },
];
const AGES = ['18-29', '30-44', '45-59', '60+'];
const SERVICES = [
  { name: 'Podcasts', reachColor: '#dae3f3', newsColor: '#4472c4' },
  { name: 'Newsletters', reachColor: '#fbe5d6', newsColor: '#f4b183' },
];
// [reach, used for news] per age group, per service.
const USE = {
  Podcasts: [
    [61, 27],
    [54, 22],
    [38, 15],
    [21, 8],
  ],
  Newsletters: [
    [33, 19],
    [47, 30],
    [52, 34],
    [44, 29],
  ],
};

export const meta = {
  title: 'Survey page with two charts exported from an office suite',
  stresses:
    'every bar of a series painted as one path of several rectangles; 100% stacked bars with two labels set above the bar on leader lines; a column chart overlaying two measures, its legend naming each service twice',
  status: 'ok',
  showcase: true,
  hard: 'Each series is one path of many rectangles, so its box spans every bar; two stacked labels sit outside their segments, and the column chart names each colour pair with the same service names, so no name tells its bars apart.',
  families: ['vector-meaning'],
};

const table = (header, rows) =>
  [
    `| ${header.join(' | ')} |`,
    `| ${header.map((_, i) => (i === 0 ? '---' : '---:')).join(' | ')} |`,
    ...rows.map((r) => `| ${r.join(' | ')} |`),
  ].join('\n');

export const truth = `
One Letter page: a heading, an intro paragraph and two charts, each in a rounded panel.

**Main way people read news online, 2015 and 2025**: 100% stacked horizontal bars, segments in legend
order. ${NEWS_SOURCES[1].name} and ${NEWS_SOURCES[2].name} in 2015 are labelled above the bar on leader
lines; ${NEWS_SOURCES[4].name} in 2015 carries no label.

${table(
  ['Year', ...NEWS_SOURCES.map((s) => s.name)],
  SOURCE_ROWS.map((r) => [
    String(r.year),
    ...r.shares.map((s, i) => (r.unlabelled.includes(i) ? `(${s.toFixed(1)}%, unlabelled)` : `${s.toFixed(1)}%`)),
  ]),
)}

**Podcast and newsletter use by age**: grouped columns. For each service a pale bar is the share who used it
in the past week (reach) and a dark bar inside it the share who used it for news. The legend has two rows,
"Reach" and "Used for news", each naming both services.

${table(
  ['Age', ...SERVICES.flatMap((s) => [`${s.name} reach`, `${s.name} for news`])],
  AGES.map((age, a) => [age, ...SERVICES.flatMap((s) => USE[s.name][a].map((v) => `${v}%`))]),
)}

## Questions an agent should be able to answer

1. What share of people mainly read news through an aggregator app in 2025? — 44.9%
2. Which source was the main one for most people in 2015? — Printed paper (50.6%)
3. What share of 2015 readers mainly used social media? — 3.1%
4. What share of 30-44 year olds used newsletters for news? — 30%
5. In which age group do podcasts reach the most people? — 18-29 (61%)

How the current read does: \`### Chart values\` reads the stacked chart's labelled segments
(\`| Aggregator app | 30.4% | 44.9% |\`, \`| Printed paper | 50.6% | 14.1% |\`), which answers
questions 1 and 2. The two callout labels stand above the bar, off their segments, so they are not
paired and the chart is named by \`vector_chart_labels\` with its panel for question 3. The column
chart's legend names Podcasts and Newsletters twice, so no colour has a name of its own: nothing is
paired, and \`vector_chart_labels\` names its panel instead; questions 4 and 5 need that render.
`;

function panel(doc, x, y, w, h) {
  doc.lineWidth(1).strokeColor('#1f3864').roundedRect(x, y, w, h, 6).stroke();
  doc.strokeColor('black');
}

function legend(doc, h, items, x, y) {
  let cursor = x;
  for (const item of items) {
    doc.rect(cursor, y + 1, 6, 6).fill(item.color);
    doc.fillColor('black');
    cursor = h.text(item.name, cursor + 9, y, { size: 7.5 }).right + 12;
  }
}

function stackedBars(doc, h, x, y) {
  const left = x + 46;
  const width = 420;
  const height = 18;
  const tops = SOURCE_ROWS.map((_, r) => y + 40 + r * 40);
  doc.fontSize(7);
  [0, 20, 40, 60, 80, 100].forEach((tick) => {
    h.text(`${tick}%`, left + (tick / 100) * width, y + 14, { size: 7, align: 'center' });
  });
  // One path per series: its segment in every year's bar.
  const starts = SOURCE_ROWS.map(() => left);
  const segments = SOURCE_ROWS.map(() => []);
  NEWS_SOURCES.forEach((source, i) => {
    SOURCE_ROWS.forEach((row, r) => {
      const w = (row.shares[i] / 100) * width;
      doc.rect(starts[r], tops[r], w, height);
      segments[r].push({ x: starts[r], w });
      starts[r] += w;
    });
    doc.fill(source.color);
  });
  SOURCE_ROWS.forEach((row, r) => {
    doc.fillColor('black');
    h.text(String(row.year), left - 8, tops[r] + 5, { size: 8.5, align: 'right' });
    let calloutX = segments[r][row.callout[0] ?? 0]?.x - 22;
    row.shares.forEach((share, i) => {
      if (row.unlabelled.includes(i)) return;
      const seg = segments[r][i];
      const label = `${share.toFixed(1)}%`;
      if (row.callout.includes(i)) {
        doc.lineWidth(0.5).strokeColor('#a6a6a6');
        doc
          .moveTo(seg.x + seg.w / 2, tops[r])
          .lineTo(calloutX + 8, tops[r] - 10)
          .stroke();
        doc.fillColor('black');
        h.text(label, calloutX, tops[r] - 19, { size: 7, align: 'center' });
        calloutX += 30;
        return;
      }
      doc.fillColor(i === 0 ? 'white' : 'black');
      h.text(label, seg.x + seg.w / 2, tops[r] + 5, { size: 7.5, align: 'center' });
    });
  });
  doc.fillColor('black');
  legend(doc, h, NEWS_SOURCES.slice(0, 3), left, y + 128);
  legend(doc, h, NEWS_SOURCES.slice(3), left, y + 142);
}

function columns(doc, h, x, y) {
  const base = y + 170;
  const plotLeft = x + 40;
  const scale = 1.8;
  const barW = 16;
  const groupW = 100;
  [0, 10, 20, 30, 40, 50, 60, 70].forEach((tick) => {
    h.text(`${tick}%`, plotLeft - 6, base - tick * scale - 4, { size: 7, align: 'right' });
  });
  doc.lineWidth(0.4).strokeColor('#d9d9d9');
  doc
    .moveTo(plotLeft, base)
    .lineTo(plotLeft + groupW * AGES.length, base)
    .stroke();
  doc.strokeColor('black');
  const barX = (a, s) => plotLeft + 26 + a * groupW + s * (barW + 6);
  // One path per measure and service: its bar in every age group.
  SERVICES.forEach((service, s) => {
    AGES.forEach((_, a) => {
      const v = USE[service.name][a][0];
      doc.rect(barX(a, s), base - v * scale, barW, v * scale);
    });
    doc.fill(service.reachColor);
    AGES.forEach((_, a) => {
      const v = USE[service.name][a][1];
      doc.rect(barX(a, s), base - v * scale, barW, v * scale);
    });
    doc.fill(service.newsColor);
  });
  SERVICES.forEach((service, s) => {
    AGES.forEach((_, a) => {
      const [reach, news] = USE[service.name][a];
      const cx = barX(a, s) + barW / 2;
      doc.fillColor('black');
      h.text(`${reach}%`, cx, base - reach * scale - 10, { size: 7, align: 'center' });
      doc.fillColor('white');
      h.text(`${news}%`, cx, base - news * scale + 3, { size: 7, align: 'center' });
    });
  });
  doc.fillColor('black');
  AGES.forEach((age, a) => {
    h.text(age, barX(a, 0) + barW + 3, base + 5, { size: 8, align: 'center' });
  });
  const legendY = base + 22;
  h.text('Reach', plotLeft, legendY, { size: 7.5, font: 'Helvetica-Bold' });
  legend(
    doc,
    h,
    SERVICES.map((s) => ({ name: s.name, color: s.reachColor })),
    plotLeft + 70,
    legendY,
  );
  h.text('Used for news', plotLeft, legendY + 14, { size: 7.5, font: 'Helvetica-Bold' });
  legend(
    doc,
    h,
    SERVICES.map((s) => ({ name: s.name, color: s.newsColor })),
    plotLeft + 70,
    legendY + 14,
  );
}

export function draw(doc, h) {
  h.text('2  How people find news', 54, 50, { font: 'Helvetica-Bold', size: 15 });
  h.paragraph(
    'Aggregator apps have replaced the printed paper as the main way people read news online. Podcasts reach the young most, while newsletters are read for news most by people in middle age.',
    54,
    76,
    W - 108,
    { font: 'Helvetica', size: 9.5 },
  );

  h.text('Main way people read news online, 2015 and 2025', 54, 124, { font: 'Helvetica-Bold', size: 9 });
  panel(doc, 54, 138, 504, 172);
  stackedBars(doc, h, 54, 140);

  h.text('Podcast and newsletter use by age', 54, 330, { font: 'Helvetica-Bold', size: 9 });
  panel(doc, 54, 344, 504, 236);
  columns(doc, h, 54, 350);

  h.text('Digital News Survey 2025', 54, 752, { size: 8 });
  h.text('2', W - 54, 752, { size: 8, align: 'right' });
}
