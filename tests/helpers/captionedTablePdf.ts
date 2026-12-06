import PDFDocument from 'pdfkit';

/**
 * One page: a "Table 2: … BLEU …" caption over a ruled six-row table, then a
 * prose line that mentions BLEU outside it. The header row carries "BLEU" too
 * only when `bleuHeader` is set.
 */
export async function buildCaptionedTablePdf({ bleuHeader = false } = {}): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  const doc = new PDFDocument({ size: [612, 792], margin: 0 });
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolveDone) => doc.on('end', resolveDone));

  doc.font('Helvetica').fontSize(10);
  doc.text('Table 2: Translation quality in BLEU for each model on the newstest2014 sets.', 100, 72, {
    lineBreak: false,
  });
  const columns = [120, 300, 400];
  const rows = [
    [bleuHeader ? 'BLEU model' : 'Model', 'EN-DE', 'EN-FR'],
    ['ByteNet', '23.75', '39.06'],
    ['GNMT + RL', '24.60', '39.92'],
    ['ConvS2S', '25.16', '40.46'],
    ['Base model', '27.30', '38.10'],
    ['Big model', '28.40', '41.80'],
  ];
  const top = 100;
  doc
    .moveTo(110, top - 4)
    .lineTo(480, top - 4)
    .stroke();
  for (const [i, row] of rows.entries()) {
    const y = top + i * 18;
    for (const [c, cell] of row.entries()) doc.text(cell, columns[c] ?? 0, y, { lineBreak: false });
    if (i === 0) {
      doc
        .moveTo(110, y + 14)
        .lineTo(480, y + 14)
        .stroke();
    }
  }
  doc
    .moveTo(110, top + rows.length * 18)
    .lineTo(480, top + rows.length * 18)
    .stroke();
  doc.text('Our big model reaches 28.4 BLEU, ahead of every earlier ensemble.', 100, 320, { lineBreak: false });
  doc.end();

  await done;
  return new Uint8Array(Buffer.concat(chunks));
}
