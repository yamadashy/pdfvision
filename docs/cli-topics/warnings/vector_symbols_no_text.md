---
code: vector_symbols_no_text
availability: always on; uses the internal path shapes of vector drawings
summary: Symbols drawn as a frame round a small drawing (hazard pictograms, signs, icons) carry no text, so which symbols are printed is not in the text.
---

A hazard pictogram, a warning sign or an icon drawn as vector paths leaves no trace in the text, and the words beside it seldom say which symbols are printed (a safety data sheet's signal word hints at a hazard, not at its pictograms). The warning fires on a page with native text when a frame holds a small drawing and no text lies in or on it:

- the frame is one closed diamond (its tips may be cut off), triangle, circle or upright square, 18–100 pt across, drawn as one outline or as a ring;
- the drawing inside is painted in a colour that shows on the frame's ground, stands clear of the border, is more than a single mark and spans at least 30% of the frame;
- nothing else touches the frame.

Symbols set close together form one group. The message counts the symbols and names the largest group (and up to two more) to `--render-region`. pdfvision does not classify the symbol.

**Limits:** a frame that something else touches is taken as part of something larger and not counted: a table cell next to other cells, a node on a line, a frame divided by a rule or a shaded half. A single mark in a frame (a chevron, a plus, a numeral), letters drawn as outlines (left to `vector_outlined_text`), nested squares such as a QR code's finder, checkboxes and bullets (under 18 pt), pies and frames over a picture are not counted either. Pictograms embedded as images are not seen here. On a page whose paths exceed the shape budget, nothing is reported.

**Next step:** when the answer depends on which symbols are printed (which hazard pictograms a label carries, what an icon marks), render the region and read them from the image.
