---
title: 結構化輸出
description: 理解 pdfvision 的 DocumentResult、PageResult、overview、quality、layout、OCR、warnings、座標和可選 PDF 功能欄位。
---

# 結構化輸出

`--format json` 序列化 `DocumentResult`。每個成功輸出的 `--format toon` 在解碼後都與 JSON 的 parse 結果完全一致，未設定的 `undefined` 保持不存在。TOON 無法讓未配對的 UTF-16 代理項無損通過 UTF-8 邊界，因此此邊界情況會報錯並要求使用 JSON；有效的代理項配對和字面值 backslash-u 文字不受影響。XML 是用於呈現的標籤形 near-parity projection，不是可逆的 `DocumentResult` 序列化。Markdown 會刻意轉換或省略欄位。

該 schema 被設計成代理的 evidence model。它不只說「這裡是文字」，還會說明找到了多少文字、頁面上有哪些視覺材料、原生文字是否可信、證據出現在頁面的哪裡，以及請求到的 PDF 功能欄位是否存在。

## 格式契約

本頁的 JSON 風格路徑僅對 JSON、解碼後的 TOON 和 `processDocument()` 精確有效。XML 將 `page` 對應為 `no`、`pageLabel` 對應為 `label`，並將巢狀 `quality` 展平為屬性。頁面結果保留 rotation 屬性，overview rotation 目前省略，空欄位的存在方式也可能不同。

JSON 和成功輸出的 TOON 精確使用 `pages[].rawText` 和 `layout.blocks[].repeated`；XML 使用同層 `<rawText>` 和 `<block repeated="true">`；Markdown 省略 `rawText`，僅在指定 `--strip-repeated` 時移除重複區塊。JSON/TOON 使用頂層 `xfa`，XML 使用 `<document xfa="true">`。XML 1.0 禁止的程式碼單元會表示為 `[[pdfvision:U+XXXX]]`，原文中的 `[[pdfvision:` 前綴則轉義為 `[[pdfvision:literal:`，因此這種表示不會產生歧義。

## 頂層結構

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

按需出現的頂層欄位包括：

- `pageLabels`：`--page-labels`。
- `attachments`：`--attachments`。
- `outline`：`--outline`。
- `viewer`：`--viewer`。
- `layers`：`--layers`。

The presence contract below applies to full JSON and decoded TOON output. `--matches-only` uses a compact search result and omits these document counts. The document counts describe the source document independently of `--pages`; `pages[]` and any `overview[]` entries describe only the selected pages.

| Count | Default scope | Detail expansion |
| --- | --- | --- |
| `attachmentCount` | Catalog `EmbeddedFiles`. | `--attachments` also scans file-attachment annotations on every document page, even when `--pages` selects a subset. `attachments[]` and the count then reflect the deduplicated catalog and annotations. Structured metadata includes names and sizes, never embedded bytes; writing files requires `--attachments --attachment-output <dir>`. |
| `javascriptActionCount` | Document-level script entries, including named scripts and JavaScript entries from the catalog `OpenAction`; this is not an action-name count and excludes page and widget actions. | `--viewer` exposes document scripts and scripts on selected pages. `--form-fields` exposes widget actions. |
| `outlineCount` | Top-level bookmark entries, not a recursive count. | `--outline` exposes the bookmark tree. |

All three document counts are omitted when zero. Per-page `formFieldCount`, `linkCount`, and `annotationCount` describe each selected page and are also omitted when zero; an overview count may explicitly be `0` when its matching detail flag ran. Count fields remain scalar signals, while flags expose details in separate fields.

## Page Overview

`overview[]` 是代理首先應該檢查的位置。

- `charCount`
- `imageCount`
- `vectorCount`
- `textCoverage`
- `nonPrintableRatio`
- `renderContentRatio`
- `quality`
- warning 和 match 計數

它用於發現原生文字為空、稀疏、與視覺矛盾或字形損壞的頁面。

在長文件中，overview 尤其有用，因為它能讓代理只選擇少量頁面進行深入檢查。

- 文字少而 image/vector 多的頁面，可能是圖表、投影片、掃描件或表單。
- 有 warning 的頁面，在摘要前應該先驗證。
- 有 search match 的頁面可以直接裁切為視覺證據。
- visual status 為空白或稀疏的頁面，可能不值得升級到 OCR。

## Page Result

每個 `pages[]` 項目包含 `text`、`rawText`、以原始 page-view units 表示的頁面尺寸、非預設時出現的 `userUnit`、密度欄位，以及按需出現的 `spans`、`layout`、`imageBoxes`、`vectorBoxes`、`visualRegions`、`formFields`、`links`、`annotations`、`structure`、`ocr`、`warnings` 和 `matches`。

OCR 不會覆蓋原生文字。使用方應比較 `page.text` 與 `page.ocr?.text` 後再選擇。

Superscripts and subscripts are written inline as `^…` / `_…` in `text`, layout text, and spans — `^x` for one character or a digit run, `^{…}` otherwise (`10^19`, `P_{drop}`, `^1` for a footnote marker); a raised and a lowered script on one base stay two scripts (`Γ^k_{ij}`, `SO_3^{2−}`, `0.112^{+0.008}_{−0.009}`) a script of a script is nested in it (`η_{t_0}`), and a fraction set inside a script over its own rule is one script (`τ^{−n/2}`) — so an exponent never reads as trailing digits. Before that, copies of a run overdrawn to fake bold are kept once, spaces pdf.js inserts into letter-spaced text are removed, and ZapfDingbats/Symbol glyphs that pdf.js returns as character codes are decoded (`3` → `✓`). See `pdfvision docs schema`. Letter spacing set with `TJ` adjustments between every glyph of a word (`C L A S S`, a tracked Japanese line) is removed like character spacing, as are letters placed one at a time whose gaps are equal while their pitch varies, the space after the full-size capital of a faked small-caps word (`G ROVER` → `GROVER`), and a justified Japanese line spread glyph by glyph beside lines set to the same measure; letters typed with spaces between them, or centred in table cells, keep their spaces.

可選欄位是有意 opt-in 的。`--layout --form-fields` 的 JSON 與沒有請求這些 flags 的 JSON 不同。當請求了某個功能但沒有找到元素時，pdfvision 會盡量使用空陣列或 null-like 結構，幫助消費者區分「未請求」和「請求了但不存在」。

## Quality Fields

`quality.nativeTextStatus` 描述原生文字層：

- `ok`
- `mixed_glyph_indices`
- `unusable_glyph_indices`
- `sparse_text_on_blank_visual`
- `sparse_text_with_visual_content`
- `empty_but_visual_content`
- `empty`

`quality.visualStatus` 在渲染或 OCR 產生 raster 後出現：

- `ok`
- `sparse`
- `blank`

這些欄位是觀察值，不是命令。代理決定是否渲染、OCR、裁切或信任原生文字。

實用解讀：

- `ok`：原生文字通常可以作為第一來源。
- `mixed_glyph_indices` 或 `unusable_glyph_indices`：信任文字前先用渲染或 OCR 驗證。
- `sparse_text_with_visual_content`：頁面可能有未進入文字層的視覺含義。
- `empty_but_visual_content`：通常需要渲染或 OCR。
- `sparse_text_on_blank_visual`：文字層可能包含不可見殘留。
- `visualStatus: "blank"`：raster 沒有顯示可見內容。

## 座標

All boxes use raw page-view units of the page as displayed: the pdf.js `page.view` visible box turned by the page's `/Rotate`, with a top-left origin. On a page rotated 90° or 270°, `pages[].width` / `height` are the stored box's height / width. A page whose text is upright only as stored is read and rendered unrotated instead, with a `rotated_page_read_unrotated` warning. Text drawn turned on the page itself (a sideways table, a landscape sheet without `/Rotate`) is read in its own upright frame while its bboxes stay in the page frame; layout `rotation` marks it. 存在有效 CropBox 時，可見框是 CropBox ∩ MediaBox，否則是 MediaBox。`pages[].width` / `height`、零基準座標和 `renderRegion` 邊界均相對於此框。`pages[].userUnit` 與 `overview[].userUnit` 只在 PDF `/UserUnit` 不為預設值 1 時出現。物理點數 = 原始 page-view 值 × `userUnit`（省略時按 1）；渲染像素數 = 原始區域 × UserUnit × render scale。bbox 可原樣傳給 `--render-region`；Rotated pages need no extra transform; a page with the `rotated_page_read_unrotated` warning is read and rendered unrotated.

警告偵測閾值以及包含 `pt` / `pt²` 的訊息，會使用已擷取幾何的私有物理點視圖。但這並不保證整個擷取流程在物理尺寸上保持不變：版面分組、表單標籤重建、vector box 整形和 visual region 產生仍包含以原始單位為基礎的啟發式規則，因此物理上等價的 PDF 仍可能產生不同的上游訊號。

帶座標的欄位包括 spans、layout blocks/lines、image boxes、vector boxes、visual regions、form fields、links、annotations、structure references、OCR words 和 search matches。代理可以從結構化擷取直接跳到視覺裁切，而不需要發明新的座標系。

## 依任務理解證據欄位

- 文字閱讀：`pages[].text`、`rawText`、`quality`、`warnings`。
- 版面敏感閱讀：`layout.blocks[].lines`、`layout.blocks`、`layout.tables`、`spans`。
- 視覺檢查：`image`、`renderContentRatio`、`imageBoxes`、`vectorBoxes`、`visualRegions`。
- 掃描恢復：`ocr.text`、`ocr.confidence`、`ocr.words`、`quality.visualStatus`。
- 證據搜尋：`matches[].source`、`matches[].bbox`、`matches[].context`。
- 表單分析：`formFields`、labels、values、selected state、flags、actions。
- 導覽和文件功能：`pageLabels`、`outline`、`links`、`viewer`、`layers`、`structure`。
- 檔案清單：`attachments` metadata 和顯式擷取的 attachment paths。

對代理工作流程來說，關鍵是保留支援結論的欄位。如果摘要依賴表格儲存格，就保留頁碼和 bbox。如果使用了 OCR，就保留信心分數和裁切圖。如果 warning 改變了擷取策略，就保留 warning code。

## 可選 PDF 功能欄位

許多 PDF 的意義位於純文字流之外。pdfvision 讓這些功能保持 opt-in，以便輕量擷取仍然很小，但在 viewer 體驗有意義的文件中它們非常重要。

使用 `--form-fields` 處理申請表、問卷和政府表單。它暴露 widget type、value、checked state、choices、flags、export values、actions、bbox 和附近標籤，常用於區分空框、已選核取方塊和可見 choice field。 A label printed at the left margin is paired with a field in a column further right when nothing lies between them on that row, and the boxes of a split date share the label printed before the first box.

使用 `--links` 與 `--outline` 處理導覽密集的文件。links 是帶 bbox 與 target 的頁面級 annotation，outline 是保留層級和 resolved destination 的文件級書籤。即使未請求 link output，link targets 也會被 `--search` 搜尋。它們適用於引用、目錄、手冊和「指向哪裡」也是證據一部分的報告。 A link's `text` is the text whose glyphs sit inside its own rectangle, so side-by-side links and inline links in a sentence do not borrow their neighbours' words. On a page whose glyphs cannot be placed (vertical fonts, broken text state), `text` falls back to the layout line clipped by character proportion, which can borrow a neighbouring word; check the bbox when it matters.

使用 `--annotations` 處理評論、高亮、stamp、ink、shape、file-attachment icons 或可見 FreeText notes 可能改變頁面含義的情況。FreeText annotations 也會被 `--search` 搜尋，因為它們可能對人類可見，卻不在 `pages[].text` 中。 Highlight, Underline, Squiggly, and StrikeOut rows carry `markedText`, the page text under the markup, so an agent sees what was struck out or highlighted without matching boxes against text geometry. `markedText` is absent when no glyph sits under the markup or when some text on the page cannot be placed glyph by glyph; then match `quadBoxes[]` against `--layout` lines or render the box.

使用 `--viewer`、`--page-labels`、`--layers` 處理 PDF viewer state 有意義的情況。這些欄位可以顯示不同於實體頁碼的頁碼標籤、open actions、viewer preferences、optional content groups、預設圖層可見性和文件權限 flags。把它們視為關於 PDF 的觀察值，而不是要執行的指令。

使用 `--structure` 處理 tagged PDF 可能包含 accessibility roles、figure alt text、language hints 或邏輯分組的情況。tagged structure 由 PDF 作者提供，準確性重要時應與可見頁面證據比對。

使用 `--attachments` 處理帶附件面板、頁面 file-attachment icons 或補充檔案的 PDF。結構化輸出包含附件 metadata 與大小；只有顯式提供 `--attachment-output` 時才寫出 bytes。附件路徑只是檔案被擷取的證據，不代表這些檔案可以安全開啟。

## 詳細 schema

TypeScript 套件匯出完整 schema 型別，包括 `DocumentResult`、`PageResult`、`PageWarning`、`LayoutBlock`、`LayoutLine`、`TextSpan`、`ImageBox`、`VectorBox`、`VisualRegion`、`FormField`、`PageOcr` 和 `ProcessDocumentOptions`。
