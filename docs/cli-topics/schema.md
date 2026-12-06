---
name: schema
description: The top-level DocumentResult, the per-page PageOverview and PageResult fields, PageQuality, and the coordinate system every bbox uses. Use when consuming -f json / -f toon / processDocument() output programmatically.
---

# Structured output schema

Reference for `-f json`, `-f xml`, and `-f toon` consumers. Read this when an agent or tooling consumes the structured payload programmatically and needs to know every field, its shape, and its coordinate convention.

The JSON-style field paths below are exact for `-f json`, decoded `-f toon`, and `processDocument()`. `-f xml` is a presentation projection that renames and flattens some of them (`page` → `no`, `pageLabel` → `label`, `quality.*` → page attributes) and its empty-field presence can differ; `-f markdown` deliberately transforms or omits fields. The per-format contracts are in `pdfvision docs formats`, and the exported TypeScript type names are listed in `pdfvision docs library`.

Encrypted PDFs require `--password <value>`, `--password-stdin`, or `processDocument(..., { password })` when pdf.js asks for a document password. The password is used only for decryption and is never emitted in JSON/XML/TOON/Markdown. Prefer `--password-stdin` for CLI workflows where argv or shell history exposure matters; `--password` can be supplied as an explicit fallback when stdin is empty.

## DocumentResult (top level)

```ts
interface DocumentResult {
  file: string;                // path/URL the CLI was invoked with
  totalPages: number;          // total in the source PDF, not in the selection
  metadata: DocumentMetadata;  // title / author / subject / creator (all string | null)
  pageLabels?: string[];       // full 0-indexed viewer page-label array; present iff --page-labels
  attachments?: DocumentAttachment[]; // embedded file metadata; present iff --attachments
  attachmentCount?: number;    // catalog EmbeddedFiles by default; --attachments uses deduplicated catalog + all-page FileAttachment annotations; omitted when zero
  javascriptActionCount?: number; // document-level JavaScript scripts; always computed, omitted when zero
  outlineCount?: number;       // top-level outline entries; always computed, omitted when zero
  xfa?: boolean;               // true iff the PDF declares an XFA (LiveCycle) form; the xfa_form / xfa_static_content warning says whether that broke extraction
  outline?: DocumentOutlineItem[]; // document bookmarks; present iff --outline
  viewer?: DocumentViewerState; // viewer settings; present iff --viewer
  layers?: DocumentLayers;       // optional content groups; present iff --layers
  overview?: PageOverview[];   // per-page density summary; present iff pages.length > 1
  pages: PageResult[];         // one entry per selected page, in page-number order
}
```

`file` is patched on cache hit to the current invocation's path or `--remote` URL, so a downstream consumer sees a meaningful input label even when the cached entry came from a different invocation that touched the same content hash.

The three document counts describe the source document independently of `--pages`; `pages[]` and any `overview[]` entries describe only selected pages. This contract applies to full JSON, decoded TOON, and `processDocument()` results. `--matches-only` uses a compact search result and omits the document counts. All three are omitted when zero.

- `attachmentCount` counts catalog `EmbeddedFiles` by default. With `--attachments`, pdfvision also scans file-attachment annotations on every document page, even when `--pages` selects a subset; `attachments[]` and the count reflect the deduplicated catalog and annotations. The structured metadata includes names and sizes, never embedded bytes. Writing files requires `--attachments --attachment-output <dir>`.
- `javascriptActionCount` counts document-level script entries, not action names, including named JavaScript and JavaScript entries from the catalog `OpenAction`. It excludes page and widget actions. `--viewer` exposes document scripts in `viewer.jsActions` and scripts from selected pages in `pages[].jsActions`; `--form-fields` exposes widget actions. pdfvision reports scripts as data and does not execute them.
- `outlineCount` counts top-level bookmark entries, not the full recursive tree. `--outline` exposes that tree in `outline[]`.

## PageOverview (density summary)

```ts
interface PageOverview {
  page: number;
  pageLabel?: string;             // viewer-visible page label; present iff --page-labels and labels exist
  charCount: number;
  imageCount: number;             // raster image draws (XObject + inline + mask + image-bearing patterns), per drawn instance
  vectorCount: number;            // vector drawing ops (paths / shadings), e.g. form boxes, chart rules, slide shapes
  textCoverage: number;           // 0..1, fraction of page area covered by text glyph bboxes
  nonPrintableRatio: number;      // 0..1, pre-C0-strip NUL / control / noncharacter fraction
  nonPrintableCount: number;      // raw count — stays discriminable when the 3dp ratio rounds to 0
  renderContentRatio?: number;    // 0..1, fraction of pixels differing from the page's dominant background (present iff --render or --ocr)
  rotation?: number;               // clockwise page rotation in degrees; present only for rotated pages; geometry is already turned, except under rotated_page_read_unrotated
  userUnit?: number;               // PDF /UserUnit; omitted when 1; physical points = raw page-view value * userUnit
  quality: PageQuality;           // derived classification — see below
  warningCount?: number;          // mirror of pages[N].warnings.length, omitted when no rule fired
  matchCount?: number;            // mirror of pages[N].matches.length; present-with-0 means "search ran, no hit"
  vectorBoxCount?: number;        // mirror of pages[N].vectorBoxes.length; present iff --vector-boxes
  visualRegionCount?: number;     // mirror of pages[N].visualRegions.length; present iff --visual-regions
  formFieldCount?: number;        // furniture presence count; automatic when non-zero, present-with-0 when the matching flag ran
  linkCount?: number;             // furniture presence count; automatic when non-zero, present-with-0 when the matching flag ran
  annotationCount?: number;       // furniture presence count; automatic when non-zero, present-with-0 when the matching flag ran
  structureNodeCount?: number;    // count of tagged-PDF structure nodes; present iff --structure
  width: number;                  // raw units, displayed (post-/Rotate) frame; stored under rotated_page_read_unrotated
  height: number;
}
```

The per-page `formFieldCount`, `linkCount`, and `annotationCount` fields each describe a selected page. On `pages[]`, they are emitted automatically when non-zero and omitted when zero. An `overview[]` count may explicitly be `0` when its matching detail flag ran. The flags expose details in separate fields rather than changing these scalar counts into arrays.

`overview[]` is the first thing to inspect for silent-failure detection. The `quality` field gives a one-shot classification; the raw signals below let agents combine signals their own way:
- `imageCount > 0 && textCoverage ≈ 0` → image-flattened page; the text stream is empty.
- `imageCount > 0 || vectorCount > 0` plus very low `textCoverage` and a tiny `charCount` → the visible page is mostly outside native text (often just a page number over a slide/image). Maps to `quality.nativeTextStatus === 'sparse_text_with_visual_content'`.
- Very low `charCount` plus dense vector structure can also map to `sparse_text_with_visual_content` even when `textCoverage` is not low, because one large watermark text item can cover much of the page while the visible form/table/chart content lives in vectors.
- Any native text plus `quality.visualStatus === 'blank'` → native text is not visible on the rasterised page. Common cases: hidden OCR residue, invisible/broken-font text, or render/text-layer mismatches. Maps to `quality.nativeTextStatus === 'sparse_text_on_blank_visual'`.
- `vectorCount > 0 && textCoverage is low` → visible non-raster structure exists even when `imageCount` is zero; forms, charts, diagrams, and slide shapes may require `--render`.
- `0.05 <= nonPrintableRatio < 0.3` → one or more fonts lack a usable ToUnicode CMap; native text contains readable fragments mixed with raw glyph indices. Native text is incomplete even if some words look usable. Maps to `quality.nativeTextStatus === 'mixed_glyph_indices'`.
- `nonPrintableRatio >= 0.3` → ToUnicode CMap missing for most of the page; the text stream is mostly raw glyph indices (NUL + control chars) even though `textCoverage` looks fine. Native text is unusable; fall back to `--render` or `--ocr`. Maps to `quality.nativeTextStatus === 'unusable_glyph_indices'`.
- Normalized `pages[].text` strips non-visible C0 controls except tab / newline / carriage return, but `nonPrintableRatio` and `nonPrintableCount` still use the pre-strip text signal so sparse control-byte evidence remains visible.
- Private Use Area glyph-code strings are intentionally excluded from `nonPrintableRatio`; icon fonts can use PUA legitimately. When the page text is PUA-dominant, `pages[].warnings[].code === 'glyph_garbage_text'` fires even if `quality.nativeTextStatus === 'ok'` and `nonPrintableRatio === 0`. When repeated PUA glyphs appear inside otherwise readable text, `localized_glyph_noise` fires so formulas or custom-symbol runs can be checked against the render.
- `quality.visualStatus === 'sparse'` → rasterised page is not blank, but visible marks are sparse. This covers `0.001 < renderContentRatio <= 0.005`, tiny corroborated image/vector/annotation traces below the blank threshold, and text-only or annotation-only pages with nonzero visible ink below the blank threshold; inspect geometry or render a crop before calling it a render failure.
- `quality.visualStatus === 'blank'` → rasterised page is effectively blank against its own dominant background (only meaningful when `--render` or `--ocr` was on). Background-aware so dark covers and beige scans don't false-trip it. Catches render-pipeline failures pdfvision can't otherwise surface: pdf.js + @napi-rs/canvas can't decode JPEG2000 image streams (common in Internet Archive scans), and PDFs whose fonts have no resolvable glyphs draw nothing. When OCR runs against this, `confidence: 0` is *not* an OCR miss — the input was a near-uniform image.
## PageResult (per page)

```ts
interface PageResult {
  page: number;
  pageLabel?: string;           // viewer-visible label such as i, ii, A-1, 1; present iff --page-labels and labels exist
  text: string;                  // NFKC-normalized and C0-cleaned unless --no-normalize
  rawText?: string;              // pre-normalization text — present when normalization changed it
  charCount: number;
  imageCount: number;
  vectorCount: number;
  textCoverage: number;
  nonPrintableRatio: number;     // pre-C0-strip NUL / control / noncharacter ratio
  nonPrintableCount: number;     // pre-C0-strip raw count alongside the ratio
  renderContentRatio?: number;   // pixel fraction differing from the page's dominant background (present iff --render or --ocr)
  quality: PageQuality;          // derived per-page classification — agent-side dispatch lives on this field
  rotation?: number;              // clockwise page rotation in degrees; present only for rotated pages; geometry is already turned, except under rotated_page_read_unrotated
  userUnit?: number;              // PDF /UserUnit; omitted when 1; mirrored in overview[]
  width: number;
  height: number;
  image?: string;                // absolute PNG path — present iff --render
  renderRegion?: { x, y, width, height }; // echoed back when --render-region was set; lets consumers tell crop vs full
  spans?: TextSpan[];            // present iff --geometry
  layout?: PageLayout;           // present iff --layout
  imageBoxes?: ImageBox[];       // present iff --image-boxes
  vectorBoxes?: VectorBox[];     // present iff --vector-boxes
  visualRegions?: VisualRegion[]; // present iff --visual-regions
  formFieldCount?: number;       // always computed; omitted when zero
  formFields?: FormField[];      // present iff --form-fields
  linkCount?: number;            // always computed; omitted when zero
  links?: PageLink[];            // present iff --links
  annotationCount?: number;      // always computed; omitted when zero
  annotations?: PageAnnotation[]; // present iff --annotations
  structure?: PageStructureNode | null; // present iff --structure; null means no page structure tree
  structureTables?: PageStructureTable[]; // tagged tables; present iff --structure found Table nodes
  jsActions?: Record<string, string[]>; // page-level JavaScript actions, present iff --viewer and the page defines them
  ocr?: PageOcr;                 // present iff --ocr
  warnings?: PageWarning[];      // omitted when no rule fired on the page
  matches?: SearchMatch[];       // present iff --search; empty array means "search ran, no hit on this page"
}

interface PageQuality {
  nativeTextStatus:
    | 'ok'                       // usable native text that is not sparse relative to non-text visuals
    | 'mixed_glyph_indices'      // 0.05 <= nonPrintableRatio < 0.3 — readable fragments mixed with glyph garbage
    | 'unusable_glyph_indices'   // nonPrintableRatio >= 0.3 — fall back to --ocr / --render
    | 'sparse_text_on_blank_visual' // native text exists but the rendered page is effectively blank
    | 'sparse_text_with_visual_content' // native text exists but is too sparse for a visual page
    | 'empty_but_visual_content' // no native text but the page has images / vectors / non-blank pixels / visible annotations not contradicted by a blank render
    | 'empty';                   // no text, no detected visual content
  visualStatus?:                 // present iff --render or --ocr triggered a raster
    | 'ok'                       // renderContentRatio > 0.005 — renderer drew clearly populated content
    | 'sparse'                   // sparse marks: 0.001 < ratio <= 0.005, or corroborated tiny visual traces
    | 'blank';                   // effectively blank against the page's own background
}
```

`text` is the pdfjs-derived text stream. Raw text items are deduplicated before normalization using the contract in `pdfvision docs layout`, so optional-content and overprint duplicates do not read as repeated words. Before text, spans, and layout are built, five pdf.js artifacts are corrected: a run painted several times at sub-glyph offsets to fake bold is kept once; spaces pdf.js puts into letter-spaced text are removed — character spacing (anything wider than kerning; past about half an em, where pdf.js gives each glyph its own item, only words of letters are rejoined, with the punctuation drawn in them, and figures only on a line with such a word, as matrices and figure rows are spaced that wide too), a `TJ` adjustment between every glyph of a word from one word boundary to the next (equal, or differing only by pair kerning: `C L A S S` → `CLASS`, a tracked Japanese line), letters each placed on their own at equal gaps while their pitch varies (letters centred in table or calendar cells and letters typed with spaces between them keep their spaces), a full-size capital closer than a word space to the smaller tracked capitals of faked small caps (`G ROVER` → `GROVER`), and a justified CJK line spread glyph by glyph, measured from the glyphs' drawn positions, when its glyphs sit at one pitch and a tightly set line of the same measure is a few lines away (a gap clearly wider than the pitch stays a word space); glyphs of the standard ZapfDingbats and Symbol fonts that pdf.js returns as their character codes are decoded (`3` → `✓`); text set along a curve or a turned line one glyph or word per item (a map's street name, a seal) is joined in curve order into one run (`QUAYSIDE WALK`), while upright single glyphs such as form digit cells, plot markers and vertical CJK stay apart; and a smaller run on a raised or lowered baseline touching the text before it (or opening a line) is written as a superscript or subscript (not after a big operator such as `∑`, whose limits the layout pass places — `pdfvision docs layout`) — `^x` / `_x` for one character or a digit run with an optional sign, `^{…}` / `_{…}` otherwise (`10^19`, `s^−1`, `P_{drop}`, `e^{−f}`, `^1 Measured on…`). A raised and a lowered script on one base stay two scripts in the order they are drawn, whether stacked or set one after the other (`Γ^k_{ij}`, `0.112^{+0.008}_{−0.009}`, `SO_3^{2−}`), and a smaller run shifted from a script's own baseline is nested in it (`η_{t_0}`); a fraction set inside a script — two runs smaller again, stacked over a thin rule (a vector path or a solid image mask) right after the base or a sign that is itself a script — is one script run (`τ^{−n/2}`, `x^{(n−1)/2}`), while a fraction beside body text is left to the layout pass. A word space keeps a run apart from the text before it; the sliver of space TeX leaves for an italic correction does not (`F^m_t`). Note, significance and trademark marks (`*`, `†`, `※1`, `®`) and bracketed citations (`[4]`) stay plain, as they read the same raised or not. With normalization on, Unicode superscript and subscript characters are written the same way before NFKC would fold them (`m²` → `m^2`, `H₂O` → `H_2O`). Detected body-sized Japanese vertical columns are joined in source-stream order when that order matches the detected top-to-bottom column order; if a run disagrees, only that run falls back to the raw item join. Inline tatechuyoko digit groups in vertical Japanese columns, such as `10`, are kept in the column text when the source stream order matches the geometry. On Japanese and Chinese annotated-reading pages, furigana/ruby is attached inline as `base《ruby》` when pdfvision can associate the smaller kana or pinyin-shaped run with an unambiguous CJK base range, including adjacent half-size vertical ruby columns, smaller kana above horizontal base text, and pinyin-shaped Latin readings above horizontal CJK base text; ambiguous or unassociated ruby stays excluded, and search uses ruby-inclusive plus ruby-stripped lines so base-word queries still match. Short medium-size note-reference marks in the right gutter of a vertical body column are also excluded from reconstructed text/layout; `--geometry` still exposes their retained source text-item spans. `rawText`, when present, is the exact sibling field in JSON and successful TOON output, a sibling `<rawText>` element in XML (with XML-forbidden code units represented by the documented markers), and omitted from Markdown. `ocr.text` (when `--ocr` is on) is the OCR result alongside, **never overwriting `text`** — consumers diff or pick whichever signal looks better for the page.

`quality` is pure observation, not recommendation: pdfvision tells the agent what it saw, the agent picks what to do next.

Feature payloads are opt-in, so a result from `--layout --form-fields` is a different shape from one where those flags were not passed; only the furniture presence counts above are automatic. A flag that ran and found nothing still emits its field: `--form-fields`, `--links`, `--annotations`, and `--search` produce `[]` on a page with no items, and `--structure` produces `null`, so a consumer can tell "not requested" from "requested and absent".

## Layout: author grids, line numbers, indentation

A grid of centred stacks of short lines side by side — a paper's author blocks (name with its marks, affiliation, email) — gives one block per stack, read row by row, left to right. A column of consecutive integers in a margin, at one pitch, reaching over 40% of the page with text on its baselines (pleading paper, bills, review drafts) is left out of the text: each line on a number's baseline carries `lineNumber` (XML `lineNumber`; `layout` gets `firstLineNumber` / `lastLineNumber`), and Markdown starts that line with its number, under a note naming the range. Nested list items (markers at two or more indents) and index or contents entries at three or more indents keep their depth as two leading spaces per level and `indent`; a first-line indent, a block quote, a flat list's hanging indent and right-aligned figures are left flush.

Text set as rows is read as rows. Where at least three rows of short runs share baselines on one column grid (a gap clear in every row, the cells beside it flush left, flush right or centred), each row is one line of `layout.blocks[]`, its cells in reading order separated by a space: a contents entry with its page number (`(1) 都市部 ・・・ 4`), a hazard code with its statement, a receipt item with its price, a rule-less table row by row. A heading between the rows keeps its own block, and the run is read as one unit. Text columns stay as they were: two cells of running text, a prose gutter, a painted column rule (a ruled grid is read from its rules) or two boxes side by side, neighbouring columns holding the same kind of entry (an index, bullet lists, signature blocks, a directory of names over titles, a glyph chart, a numbered topic list), a side head set larger than the text beside it, a passage running on from row to row (a court caption), prose a gutter away from a table, and chart labels beside text outside the chart. A row keeps its label's indent (`  Products 69,958 67,184` under `Net sales:`), and one-line items on one baseline read left to right. A row line's bbox spans its cells; `layout.tables[]` keeps each value's column and empty cells, and also finds a rule-less table whose rows sometimes carry a detail line under a cell (a statement's `Card ending 7731`).

## Coordinate system

All coordinates (spans, layout blocks, image boxes, vector boxes, visual regions, form fields, `renderRegion`) use raw units in the displayed page frame: the pdf.js `page.view` visible box turned by the page's `/Rotate`, the way a viewer shows it, with `(0, 0)` at its top-left and `y` growing downward. This box is CropBox ∩ MediaBox when a distinct valid CropBox applies, otherwise MediaBox. On a page with `rotation` 90 or 270, `width` / `height` are the stored box's height / width, and text lines, reading order, and tables are rebuilt along the displayed axes, so a rotated page reads like the same page stored upright. The one exception is a page whose text is upright only as stored, which `/Rotate` would turn sideways: it is read, reported, and rendered unrotated and carries a `rotated_page_read_unrotated` warning. Text drawn turned on the page itself (a sideways table, a landscape sheet with no `/Rotate`) is read in its own upright frame while its bboxes stay in this one: layout `rotation` marks it (`pdfvision docs layout`). Either way, the coordinates match that page's `--render` PNG. `pages[].userUnit` and `overview[].userUnit` expose a non-default PDF `/UserUnit` and are omitted when it is 1. Physical points = raw page-view value × UserUnit; rendered pixels = raw region × UserUnit × render scale, on rotated pages too. `pages[].width` / `height` and `renderRegion` bounds are raw values relative to the visible box, and the same bbox passes unchanged to `--render-region`. JSON, decoded TOON, and the library retain clockwise rotation in `pages[].rotation` and `overview[].rotation`; XML keeps page-result rotation on `<pages><page rotation="...">` but currently omits overview rotation.

Warning-detector thresholds and `pt` / `pt²` messages use a private physical-point view of the geometry already extracted, while public bboxes stay raw. This does not make the full extraction pipeline physically invariant: layout grouping, form-label reconstruction, vector-box shaping, and visual-region generation still include raw-unit heuristics and can produce different upstream signals for physically equivalent non-default-UserUnit PDFs.

To map coordinates onto a full-page PNG (rotated or not: the render is in the same frame as the coordinates — displayed, or unrotated on a `rotated_page_read_unrotated` page):

```ts
const sx = image.width / page.width;
const sy = image.height / page.height;
const pixelBox = { x: box.x * sx, y: box.y * sy, width: box.width * sx, height: box.height * sy };
```

Every coordinate-bearing field — spans, layout blocks and lines, image boxes, vector boxes, visual regions, form fields, link and annotation boxes, structure node bboxes, OCR words, search matches — uses this one system, so moving from a structured field to a visual crop never requires inventing a second one.

## Fields by task

Which fields answer which question, and the topic that documents them in full:

- Text reading — `pages[].text`, `rawText`, `quality`, `warnings[]` (`pdfvision docs warnings`, or `pdfvision docs warnings <code>` for one code).
- Layout-sensitive reading — `layout.blocks[]`, `layout.blocks[].lines[]`, `layout.tables[]`, `spans[]` (`pdfvision docs layout`).
- Visual inspection — `image`, `renderContentRatio`, `imageBoxes[]`, `vectorBoxes[]`, `visualRegions[]` (`pdfvision docs visual`).
- Scan recovery — `ocr.text`, `ocr.confidence`, `ocr.words`, `quality.visualStatus` (`pdfvision docs ocr`).
- Evidence search — `matches[].source`, `matches[].bbox`, `matches[].context` (`pdfvision docs search`).
- Form analysis — `formFields[]`: `value`, `checked`, `flags`, `actions`, `label`, plus the widget bbox (`pdfvision docs interactive`).
- Navigation and document features — `pageLabels`, `outline`, `links[]`, `viewer`, `layers`, `structure` (`pdfvision docs document-features`).
- File inventory — `attachments[]` metadata, plus `attachments[].path` once `--attachment-output` wrote the bytes (`pdfvision docs document-features`).

When a conclusion rests on one of these, keep the page number and the bbox that produced it; that pair is what a follow-up `--render-region` crop needs to show the evidence.
