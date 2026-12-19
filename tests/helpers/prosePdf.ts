import PDFDocument from 'pdfkit';

/** One page: two three-line prose paragraphs; only the second says BLEU. */
export async function buildProsePdf(): Promise<Uint8Array> {
  const chunks: Buffer[] = [];
  const doc = new PDFDocument({ size: [612, 792], margin: 0 });
  doc.on('data', (chunk: Buffer) => chunks.push(chunk));
  const done = new Promise<void>((resolveDone) => doc.on('end', resolveDone));
  doc.font('Helvetica').fontSize(10);
  const first = [
    'On the English-to-German task, the big model outperforms the best previously reported',
    'models by more than two points, establishing a new state of the art of 28.4 for this',
    'benchmark at a fraction of the training cost.',
  ];
  const second = [
    'On the English-to-French task, our big model achieves a BLEU score of 41.0, outperforming',
    'all of the previously published single models, at less than a quarter of the training cost',
    'of the previous state-of-the-art model.',
  ];
  for (const [i, text] of first.entries()) doc.text(text, 100, 100 + i * 11, { lineBreak: false });
  for (const [i, text] of second.entries()) doc.text(text, 100, 150 + i * 11, { lineBreak: false });
  doc.end();
  await done;
  return new Uint8Array(Buffer.concat(chunks));
}
