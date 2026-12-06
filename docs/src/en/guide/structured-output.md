---
title: Structured Output
description: Understand pdfvision DocumentResult, PageResult, overview, quality, layout, OCR, warnings, coordinates, and optional PDF feature fields.
---

# Structured Output

`--format json` serializes `DocumentResult`. Every emitted `--format toon` payload decodes to the exact parsed JSON output, with unset `undefined` fields absent. Because TOON cannot preserve an unpaired UTF-16 surrogate across UTF-8, that edge case errors and requires JSON; valid pairs and literal backslash-u text are unaffected. XML is a tag-shaped near-parity presentation projection rather than a reversible `DocumentResult` serialization, and Markdown deliberately transforms or omits fields. Compare formats on your own documents and in the target model context.

The schema is designed as an evidence model for agents. It does not only say "here is the text"; it also says how much text was found, what visual material exists, whether the native text looks trustworthy, where evidence appears on the page, and what optional PDF features were present.

## Format Contracts

JSON-style paths on this page are exact only for JSON, decoded TOON, and `processDocument()`. XML maps `page` to `no`, `pageLabel` to `label`, and nested `quality` fields to flat attributes. It keeps page-result rotation as an attribute but currently omits overview rotation, and its empty-field presence can differ.

Format-specific truths: JSON/TOON use the exact `pages[].rawText` and `layout.blocks[].repeated` fields for successful output; XML uses sibling `<rawText>` and `<block repeated="true">`; Markdown omits `rawText` and removes repeated blocks only with `--strip-repeated`. JSON/TOON use top-level `xfa`, while XML uses `<document xfa="true">`. XML-1.0-forbidden code units are represented as `[[pdfvision:U+XXXX]]`, and literal `[[pdfvision:` prefixes are escaped as `[[pdfvision:literal:` so the representation is unambiguous.

## Top-Level Shape

```ts
interface DocumentResult {
  file: string;
  totalPages: number;
  metadata: DocumentMetadata;
  attachmentCount?: number;
  javascriptActionCount?: number;
  outlineCount?: number;
  overview?: PageOverview[];
  pages: PageResult[];
}
```

Optional top-level fields appear when requested:

- `pageLabels` with `--page-labels`.
- `attachments` with `--attachments`.
- `outline` with `--outline`.
- `viewer` with `--viewer`.
- `layers` with `--layers`.

The presence contract below applies to full JSON and decoded TOON output. `--matches-only` uses a compact search result and omits these document counts. The document counts describe the source document independently of `--pages`; `pages[]` and any `overview[]` entries describe only the selected pages.

| Count | Default scope | Detail expansion |
| --- | --- | --- |
| `attachmentCount` | Catalog `EmbeddedFiles`. | `--attachments` also scans file-attachment annotations on every document page, even when `--pages` selects a subset. `attachments[]` and the count then reflect the deduplicated catalog and annotations. Structured metadata includes names and sizes, never embedded bytes; writing files requires `--attachments --attachment-output <dir>`. |
| `javascriptActionCount` | Document-level script entries, including named scripts and JavaScript entries from the catalog `OpenAction`; this is not an action-name count and excludes page and widget actions. | `--viewer` exposes document scripts and scripts on selected pages. `--form-fields` exposes widget actions. |
| `outlineCount` | Top-level bookmark entries, not a recursive count. | `--outline` exposes the bookmark tree. |

All three document counts are omitted when zero. Per-page `formFieldCount`, `linkCount`, and `annotationCount` describe each selected page and are also omitted when zero; an overview count may explicitly be `0` when its matching detail flag ran. Count fields remain scalar signals, while flags expose details in separate fields.

## Page Overview

`overview[]` is the first place an agent should look. It summarizes each page with fields such as:

- `charCount`
- `imageCount`
- `vectorCount`
- `textCoverage`
- `nonPrintableRatio`
- `renderContentRatio`
- `quality`
- warning and match counts when available

Use it to detect pages where native text may be empty, sparse, visually contradicted, or glyph-corrupted.

The overview is especially useful for long documents because it lets the agent choose a small set of pages for deeper inspection. For example:

- a page with low text and high image/vector counts may be a chart, slide, scan, or form.
- a page with warning counts should be verified before summarization.
- a page with search matches can be cropped directly for visual evidence.
- a page with blank or sparse visual status may not be worth OCR escalation.

## Page Result

Each `pages[]` entry includes:

- `text` and optional `rawText`.
- page dimensions in raw page-view units of the page as displayed (after `/Rotate`; as stored under the same exception), plus optional `userUnit` when it is not 1.
- optional page rotation in degrees when the PDF page is rotated; every other field is already reported in the rotated, displayed frame, except on a page flagged `rotated_page_read_unrotated`, which keeps its stored frame.
- density fields mirrored from the overview.
- optional `formFieldCount`, `linkCount`, and `annotationCount` presence signals, omitted when zero.
- optional `image` path when `--render` is used.
- optional `spans`, `layout`, `imageBoxes`, `vectorBoxes`, `visualRegions`, `formFields`, `links`, `annotations`, `structure`, `ocr`, `warnings`, and `matches`.

OCR never overwrites native text. Consumers should compare `page.text` and `page.ocr?.text` and decide which signal is appropriate.

Superscripts and subscripts are written inline as `^…` / `_…` in `text`, layout text, and spans — `^x` for one character or a digit run, `^{…}` otherwise (`10^19`, `P_{drop}`, `^1` for a footnote marker); a raised and a lowered script on one base stay two scripts (`Γ^k_{ij}`, `SO_3^{2−}`, `0.112^{+0.008}_{−0.009}`) a script of a script is nested in it (`η_{t_0}`), and a fraction set inside a script over its own rule is one script (`τ^{−n/2}`) — so an exponent never reads as trailing digits. Before that, copies of a run overdrawn to fake bold are kept once, spaces pdf.js inserts into letter-spaced text are removed, and ZapfDingbats/Symbol glyphs that pdf.js returns as character codes are decoded (`3` → `✓`). See `pdfvision docs schema`. Letter spacing set with `TJ` adjustments between every glyph of a word (`C L A S S`, a tracked Japanese line) is removed like character spacing, as are letters placed one at a time whose gaps are equal while their pitch varies, the space after the full-size capital of a faked small-caps word (`G ROVER` → `GROVER`), and a justified Japanese line spread glyph by glyph beside lines set to the same measure; letters typed with spaces between them, or centred in table cells, keep their spaces.

Full feature payloads are intentionally opt-in; only the compact furniture presence counts above are automatic. A JSON result from `--layout --form-fields` is different from a result where those flags were not requested. When a feature was requested and no items were found, pdfvision uses empty arrays or null-like shapes where useful so consumers can distinguish "not requested" from "requested and absent".

## Quality Fields

`quality.nativeTextStatus` describes the native text layer:

- `ok`
- `mixed_glyph_indices`
- `unusable_glyph_indices`
- `sparse_text_on_blank_visual`
- `sparse_text_with_visual_content`
- `empty_but_visual_content`
- `empty`

`quality.visualStatus` appears when rendering or OCR creates a raster:

- `ok`
- `sparse`
- `blank`

These fields are observations, not commands. The agent decides whether to render, OCR, crop, or trust native text.

Practical interpretation:

- `ok`: native text is a reasonable first source.
- `mixed_glyph_indices` or `unusable_glyph_indices`: verify with render or OCR before trusting text.
- `sparse_text_with_visual_content`: the page likely contains visual meaning not represented in text.
- `empty_but_visual_content`: render or OCR is probably required.
- `sparse_text_on_blank_visual`: the text layer may contain invisible or non-human-visible residue.
- `visualStatus: "blank"` after rendering means the raster path did not reveal visible content.

## Coordinates

All boxes use raw page-view units of the page as displayed: the pdf.js `page.view` visible box turned by the page's `/Rotate`, with a top-left origin. On a page rotated 90° or 270°, `pages[].width` / `height` are the stored box's height / width. A page whose text is upright only as stored is read and rendered unrotated instead, with a `rotated_page_read_unrotated` warning. Text drawn turned on the page itself (a sideways table, a landscape sheet without `/Rotate`) is read in its own upright frame while its bboxes stay in the page frame; layout `rotation` marks it. The visible box is CropBox ∩ MediaBox when a distinct valid CropBox applies, otherwise MediaBox. `pages[].width` / `height`, zero-based coordinates, and `renderRegion` bounds are relative to it. `pages[].userUnit` and `overview[].userUnit` expose a non-default PDF `/UserUnit` and are omitted when it is 1. Physical points equal a raw page-view value × `userUnit` (or 1 when omitted); rendered pixels equal a raw region × UserUnit × render scale.

Pass raw bboxes unchanged to `--render-region`. For full-page PNG overlays, scale by image/page dimensions; this holds on rotated pages too, including `rotated_page_read_unrotated` pages, whose render is unrotated like their coordinates.

Warning-detector thresholds and `pt` / `pt²` messages use a private physical-point view of already extracted geometry. This does not make all extraction physically invariant: layout grouping, form-label reconstruction, vector-box shaping, and visual-region generation still include raw-unit heuristics and can produce different upstream signals for physically equivalent PDFs.

Coordinate-bearing fields include spans, layout blocks and lines, image boxes, vector boxes, visual regions, form fields, links, annotations, structure references, OCR words, and search matches. This means an agent can move from structured extraction to a visual crop without inventing a new coordinate system.

## Evidence Fields by Task

Use these fields as a mental map:

- Text reading: `pages[].text`, `rawText`, `quality`, `warnings`.
- Layout-sensitive reading: `layout.blocks[].lines`, `layout.blocks`, `layout.tables`, `spans`.
- Visual inspection: `image`, `renderContentRatio`, `imageBoxes`, `vectorBoxes`, `visualRegions`.
- Scan recovery: `ocr.text`, `ocr.confidence`, `ocr.words`, `quality.visualStatus`.
- Evidence search: `matches[].source`, `matches[].bbox`, `matches[].context`.
- Form analysis: `formFields`, labels, values, selected state, flags, actions.
- Navigation and document features: `pageLabels`, `outline`, `links`, `viewer`, `layers`, `structure`.
- File inventory: `attachments` metadata and optional extracted attachment paths.

For agent workflows, the most important pattern is to preserve the field that led to a conclusion. If a summary depends on a table cell, keep the page number and bbox. If OCR was used, keep confidence and the crop. If a warning changed the extraction strategy, keep the warning code.

## Optional PDF Feature Fields

Many PDFs contain information outside the plain text stream. pdfvision keeps full feature contents opt-in so lightweight extraction stays small, while automatic presence counts reveal when the corresponding flag may matter.

Use `--form-fields` for applications, questionnaires, and government forms. It exposes widget type, value, checked state, choices, flags, export values, actions, bbox, and nearby labels. This is often the only reliable way to distinguish a blank box from a selected checkbox or a visible choice field. A label printed at the left margin is paired with a field in a column further right when nothing lies between them on that row, and the boxes of a split date share the label printed before the first box.

Use `--links` and `--outline` for navigation-heavy documents. Links are page-level annotations with bboxes and targets, while outlines are document-level bookmarks that preserve hierarchy and resolved destinations when available. Link targets are also searched by `--search`, even when link output itself is not requested. They are useful for citations, table-of-contents entries, manuals, and reports where "where this points" is part of the evidence. A link's `text` is the text whose glyphs sit inside its own rectangle, so side-by-side links and inline links in a sentence do not borrow their neighbours' words. On a page whose glyphs cannot be placed (vertical fonts, broken text state), `text` falls back to the layout line clipped by character proportion, which can borrow a neighbouring word; check the bbox when it matters.

Use `--annotations` when comments, highlights, stamps, ink, shapes, file-attachment icons, or visible FreeText notes may change the meaning of the page. FreeText annotations are also searched by `--search`, even when annotation output itself is not requested, because they can be visible to a human reader while absent from `pages[].text`. Highlight, Underline, Squiggly, and StrikeOut rows carry `markedText`, the page text under the markup, so an agent sees what was struck out or highlighted without matching boxes against text geometry. `markedText` is absent when no glyph sits under the markup or when some text on the page cannot be placed glyph by glyph; then match `quadBoxes[]` against `--layout` lines or render the box.

Use `--viewer`, `--page-labels`, and `--layers` when the PDF's viewer state matters. These fields can show page labels that differ from physical page numbers, open actions, viewer preferences, optional content groups, default layer visibility, and document permission flags. Treat these as observations about the PDF, not instructions to execute or enforce.

Use `--structure` when a tagged PDF may contain accessibility roles, figure alt text, language hints, or logical grouping that visual layout alone does not reveal. Tagged structure is supplied by the PDF author and should be compared with visible page evidence when accuracy matters.

Use `--attachments` for PDFs with an attachment pane, page file-attachment icons, or supplemental files. Structured output includes attachment metadata and size; bytes are written only when `--attachment-output` is explicitly provided. Attachment paths are evidence that files were extracted, not a signal that the files are safe to open.

## Detailed Schema

The TypeScript package exports the full schema types, including `DocumentResult`, `PageResult`, `PageWarning`, `LayoutBlock`, `LayoutLine`, `TextSpan`, `ImageBox`, `VectorBox`, `VisualRegion`, `FormField`, `PageOcr`, and `ProcessDocumentOptions`.
