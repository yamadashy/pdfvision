---
title: 布局与警告
description: 理解 pdfvision 的布局重建、视觉区域、几何信息和页面警告。
---

# 布局与警告

PDF 的含义常常存在于位置关系中：分栏、标题、表单标签、表格、脚注、图、链接、注释、重复页眉或页脚都会影响阅读方式。`--layout` 保留这些信号，而不是把页面压平成一个文本流。

对于 AI 智能体，这一点很重要，因为看似合理的文本流仍然可能是错的。双栏论文可能被跨栏读取，财务表可能丢失行边界，表单值可能离开标签，页脚可能被误当正文。pdfvision 暴露布局和 warning 信号，让智能体能发现这些情况。

## 布局重建

```bash
pdfvision document.pdf --layout --format json
```

布局输出包括：

- `pages[].layout.blocks[].lines`: 带几何信息的重建文本行。
- `pages[].layout.blocks`: 按阅读顺序排列的块、角色和 bbox。Lines are split at the column gutters the whole page shows, so narrow gutters between columns set on their own baselines do not fuse neighbouring columns, and a layout table that is only those text columns read across is not reported; text rotated in the page margin (print-production lines, arXiv stamps) is read after the page body. Framed or tinted boxes, bands between matching rules (pull quotes, ruled tables) and vector figures with their labels are read as one unit, so a boxed warning's body follows its heading and a ruled table reads row by row; a column interrupted by a photo, pull quote or sidebar is read to its end before the next column, and a sidebar beside a full-width abstract is read after it instead of line by line. Short runs set as rows on one column grid (a contents entry and its page number, a hazard code and its statement, a rule-less table) are read as one line per row, cells in reading order; text columns, lists set side by side and margin line numbers are left as they were.
- `pages[].layout.tables`: 原生文本可能压平行列关系时的数字表格提示。Each cell carries its geometric `column` (plus `columnSpan` when a header or merged value's text overlaps several columns; a centered group header narrower than its group covers only the columns under its text, so render to confirm a group's width), so an empty cell stays an empty column instead of shifting later values left. Rows that continue the grid stay in the table — a row that is `—` in every column between two table rows, a group heading or a sparse row between them, word-valued rows such as `Yes | No` right after the last row — and a wrapped label or cell line joins the row it sits clearly closer to; a header row set as widely spaced words stays a row of its own instead of being glued onto the first label, and a `Table 1 (continued)` caption stays out of the table. A value carrying several footnote markers (`(9,350) (a)(b)`) is a value, so its row keeps its label. A table drawn as a ruled grid is read from its rules, merged cells repeated in every row they span; a booktabs table keeps text beyond its rules out and takes the header between them; two grids side by side come back as two tables; clock times are values; a header joined across a narrow gap is split at the columns below it; a group heading above a row label stays a row of its own; and text columns read across are not reported as a table. A merged cell of a ruled table is repeated in each row it spans; in JSON, XML and TOON each copy carries `rowSpan`, the number of rows that one cell covers. A wrapped header cell's second line and a group label under the header no longer cut the header off, header lines that are wrapped cells are joined per column (`Release date`), a group label centred in a rule band of its own (`Closed source`) stays a row of the table, blocks set side by side (an invoice's recipient and issuer addresses) are not read as one table, and a one- or two-row table of prose lines across a column gutter is dropped. A rule-less table whose rows sometimes carry a detail line under a cell (a bank statement's reference line) is still found. 当页面有提到粗体的图例（`Times in bold are p.m.`、`粗体为…`），且表格中同类单元格既有粗体也有常规字体时，粗体单元格带有 `bold: true`（Markdown 中为 `**…**`）；整行粗体的行（表头、合计行）和没有此类图例的页面不会标记。
- 竖排 CJK 文本恢复。On a page set in vertical writing, each column is one line, columns read right to left and tiers (段) top to bottom, and a two-page spread reads its right page first; 縦中横 digits, vertical dashes and brackets, and a column-head number with its blank em box (`第八条 市町村の…`) stay in their column.
- code blocks: monospaced rows set apart from the page's prose and on one character grid become `role: "code"` blocks with their indentation rebuilt as leading spaces and any line-number gutter left out of the text (reported as `codeLineNumbers`); Markdown fences them.
- a paper's author grid (centred stacks of name, affiliation and email side by side) is read one block per author, row by row, with each footnote mark on its name.
- margin line numbers (pleading paper, bills, review drafts: a page-high column of consecutive integers on the text's line pitch) are left out of the text and set on the lines they number as `lineNumber` (`pages[].layout.lineNumbers` gives the range); Markdown starts each numbered line with its number, under a note naming the range, so a line can be cited page:line.
- nested list items and index or contents entries keep their depth: two leading spaces per level in the text and `indent` on the line. Ordinary paragraphs (first-line indents, block quotes, hanging indents) stay flush.
- two-dimensional math read onto one line: a fraction (a vector rule with a run centred above and below it and a relation beside it) reads `(c (1 + z))/H_0`, a big operator with its limits `∑_{k=1}^N`, a matrix between vector brackets `[[a, b], [c, d]]`, and an equation number joins its equation (`… , (1)`). A formula of that shape that cannot be read soundly keeps its fragments and is named by `display_math_layout`.
- `pages[].layout.markedText`: passages marked only by a drawn line beside them — the side lines (傍線) of a vertical 新旧対照表 that show what an amendment changed — listed with their bounding boxes (Markdown: a `### Marked text` table with `--layout`).
- answers drawn on a form: a tick or cross over a drawn □, a dot in a ○, reported in `layout.markedText` as `checked` / `unchecked` / `selected` / `unselected` with the option's label and the question at the row's left (Markdown: `### Choice marks`), on pages where at least one box is marked.
- arrows between boxes of text (a flowchart, a process diagram) in `layout.connections` as `from` → `to` with the label beside the arrow (Markdown: `### Connections`, `- A → B (Yes)`), when both ends touch boxes of text and an arrowhead gives the direction.
- chart values paired with their series by colour in `layout.charts`: a legend swatch's colour matched to a line, slice or bar segment (including bars an office suite paints as one path per series) and the value label set on it, with the axis category (Markdown: `### Chart values`, a series × category grid); a layout-table row made of a chart's legend names is dropped instead of becoming a shifted header, and charts set side by side in their own drawn panels are read panel by panel, so a table row does not join one chart's labels to the next chart's or to a table beside it. See `pdfvision docs visual`.
- 排列在文本行中的条形（甘特图的任务条、水平条形图）输出到 `layout.rowBars`：每个条形所在行的文本、填充颜色及该颜色对应的图例名称；若条形旁有一行等间距的非数字标签（每周起始日、月份），还给出条形起止处所在区间的标签（Markdown：`### Bars in rows`）。若是数值轴、标签间距不均或没有标签，则只给出行和颜色，不会臆造日期。参见 `pdfvision docs visual`。
- turned text: a sideways table or text box on an upright page, or a landscape sheet set onto a portrait page without `/Rotate`, is read in its own upright frame — lines, row order and tables as a reader turning the page sees them. Its blocks and tables carry `rotation` (the clockwise turn that shows it upright, as `/Rotate` counts it) and keep page-frame bboxes; Markdown notes where the region starts. A turned axis title, margin stamp or header cell is left as before.
- names set one glyph per text object along a curve or a turned line (map labels, seals) are joined in curve order into one run, so `QUAYSIDE WALK` reads and searches as written.
- a justified line stretched so far that its word spaces look like column gutters is read as one line when a prose line beside it fills the same measure.
- a column chart set in its own frame reads value then category for each bar.

当原生文本流与视觉阅读顺序不同，Markdown 输出可以使用恢复后的 layout order。

需要 layout 的场景：

- 页面有分栏、侧栏、图题或脚注。
- 任务依赖标题或章节层级。
- 表单标签必须与值关联。
- 表格行列很重要。
- 重复的页面 chrome 不应被当作正文。
- 搜索结果或提取字段需要视觉坐标进行验证。

`layout.blocks` 不是为了隐藏原生文本。它给智能体提供带 geometry 和 role hints 的另一种 reading-order view，同时 `pages[].text` 仍可用于比较。

## 几何信息

```bash
pdfvision document.pdf --geometry --format json
```

`--geometry` 为每个保留的定位 pdf.js 文本项在 `pages[].spans` 中输出一个 span。文本项可能是一个字符、单词或更长字符串；相邻项保持分离。bbox 是整个文本项的舍入轴对齐包围框，而不是字形轮廓。每个 span 还包含近似字号 `fontSize`，可用于标题检测等场景。

## 视觉框和区域

```bash
pdfvision document.pdf --layout --image-boxes --vector-boxes --visual-regions --format json
```

重要字段：

- `pages[].imageBoxes`: 栅格图像。
- `pages[].vectorBoxes`: 图表路径、表格线、表单框、幻灯片形状等矢量绘制。
- `pages[].visualRegions`: 图、图表、表格、表单和示意图的可裁剪区域。

当智能体只需要检查这些区域时，使用 `--render-visual-regions`。

这是“把一切抽成文本”和“查看 PDF”之间的关键差异。幻灯片图表、签名框、标注图或表格网格可能没有多少有用原生文本，但其 image/vector geometry 会告诉智能体应该看哪里。

visual regions 可以作为到多模态模型的桥梁：

1. 用 `--visual-regions` 发现候选区域。
2. 选择 kind、page、bbox 和关联文本合适的区域。
3. 重新运行 `--render-region`，或使用 `--render-visual-regions`。
4. 让视觉模型只检查该证据区域。

## 页面警告

`pages[].warnings` 描述在信任原生文本前应该检查的异常。

常见警告包括：

- 文本重叠或文本框超出页面。
- 正文挤到重复页眉或页脚附近。
- 被压平的数字表格。
- layout table hints whose cells did not resolve into one consistent grid (`layout_table_uncertain`), including a wrapped label whose first lines could belong to the row above as well as to its own values, and a label set in two lines around its values' line.
- vector chart labels (bar, line and pie charts) kept together but not paired with their bars, points or slices (`vector_chart_labels`), naming the chart region to render (each framed chart in a row on its own, and bars in legend colours whose values were not all paired); not raised when every value was paired by colour.
- words or values drawn as letter-shaped outlines with no text behind them, such as a package drawing's dimensions (`vector_outlined_text`), naming the region to render.
- display math (a fraction or bracketed matrix) that could not be read onto one line (`display_math_layout`), naming the region to render.
- signs set in a symbol font whose character map reports them as ordinary characters, so `−52%` reads as `252%` (`symbol_font_substitution`).
- rotated pages read in their stored orientation because `/Rotate` would turn their text sideways (`rotated_page_read_unrotated`).
- most of a page drawn turned with no `/Rotate` to match, read in its own upright frame (`rotated_text_read_upright`): bboxes stay in the page frame, and a render shows the text turned.
- 原生文本顺序与视觉阅读顺序不一致。
- 字形乱码、PUA 字符串或局部 mojibake。
- 全页扫描上的 OCR 文本层。
- 扫描页上的低置信度 OCR。
- 内部标签可能需要视觉模型读取的大型栅格区域。
- 表单、图表或示意图这样的密集矢量页面。
- 排列在文本行中的彩色条形，例如甘特图的任务条或水平条形图，其日期、工期、数值或状态不在文本中（`text_row_vector_bars`）；警告会指向 `### Bars in rows`，说明是否读出了坐标轴，并给出查看其余内容需要渲染的区域。
- 页面上绘制的箭头无法关联到两个文本框，因此不在 `layout.connections` 中（例如甘特条之间的箭头、连接两列的块状箭头；`vector_connectors_unresolved`）；警告会给出箭头数量和需要渲染的区域。
- 在框（菱形、三角形、圆形或正方形）中绘制小图形、框内外都没有文本的符号，例如安全数据表的危险象形图、警告标志或图标（`vector_symbols_no_text`）；印了哪些符号不在文本中，警告会给出需要渲染的区域。

### Hidden Native Text

A PDF can contain successfully extracted and searchable native text that is not visible on the rendered page. These checks run by default—no geometry or vector flag is required—and they leave the original extracted text unchanged. Inspect `pages[].warnings` separately from `quality.nativeTextStatus`, which can still be `ok`.

| Code | What it means |
| --- | --- |
| `invisible_text` | Text was shown while PDF text rendering mode `Tr 3` was active, so it remains in native extraction but is not painted for a viewer. |
| `text_under_opaque_fill` | A later opaque dark rectangular fill covers extracted text, decided per glyph so a box over a few words inside a sentence counts. The message names each covered passage with a bbox for `--render-region`. This can reveal a specific visual-only redaction failure, but it is not a general redaction detector. |
| `text_matches_background` | Extracted text is filled in the colour of the paint behind it, such as white text on a white page, so a reader sees blank space. It fires only where that background is provably known (a plain rectangle or the bare page), never over images, gradients, or complex shapes. Severity is `warning`: the usual cause is invisible production metadata such as a printer slug, not concealment, but the text is still not what a reader sees. The message names each passage with a bbox. |
| `faint_text` | Extracted text is drawn faint: after its opacity, it stands only a little apart from the known paint behind it (black at 15% opacity, light grey on white). On slide decks built up over overlay pages these are the items not yet revealed on that step; elsewhere a watermark or dimmed text. Ordinary grey text does not fire it. The message names each passage with a bbox. |

To avoid expected scan/OCR layers, `invisible_text` is suppressed when a full-page raster backs the page, while `text_under_opaque_fill` and `text_matches_background` are suppressed when `raster_backed_text_layer` applies. Inspect the affected page as rendered:

```bash
pdfvision document.pdf -p 3 --render --format json
```

A render establishes only what the page visibly shows. Neither a warning nor its absence validates whether redaction succeeded, and absence does not certify visibility, correctness, or safety. These detectors do not find arbitrary hidden text or prompt injection. See `pdfvision docs warnings <code>` for each detector's full details and limits, and [Security and Privacy](./security-and-privacy.md) before acting on or sharing PDF-derived content.

警告不是最终判断，而是告诉智能体下一步应检查哪里。

## 智能体应如何使用警告

把 warning 当作 routing signal：

- 如果原生文本字形损坏，在摘要前先与 render 或 OCR 比较。
- 如果阅读顺序分歧，叙事顺序优先使用 layout blocks，而不是 raw page text。When the warning says the layout-rebuilt order is unreliable here too, side-by-side blocks were read line by line or run together, so render the page instead of trusting either order.
- 如果出现 table warning，保留行列证据；当数值重要时裁剪表格。`layout_table_uncertain` names the table and its bbox: render that region before trusting its cells.
- If `symbol_font_substitution` appears, do not report a sign, direction, bound, or p-value from native text: render the region the warning names and read the minus, `<`, `>`, `±`, and `=` signs from the image.
- 如果出现 large raster 或 dense vector warning，在验证前假设标签可能是 visual-only。
- 如果涉及 repeated chrome，避免混合页眉、页脚、页码和正文。
- If a code's inline message is not enough, `pdfvision docs warnings <code>` prints that one code's meaning, limits, and next step; `pdfvision docs warnings` lists every code with a one-line gloss.

重要习惯不是让整个提取失败，而是让智能体选择下一步观察。pdfvision 会返回足够的证据来支持这个选择。
