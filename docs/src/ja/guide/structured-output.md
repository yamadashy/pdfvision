---
title: 構造化出力
description: pdfvision の DocumentResult、PageResult、overview、quality、layout、OCR、warnings、座標系、PDF 機能フィールドの概要。
---

# 構造化出力

`--format json` は `DocumentResult` をシリアライズします。出力された `--format toon` は、デコードすると JSON の parse 結果と完全に一致し、未設定の `undefined` は存在しません。ただし、単独の UTF-16 サロゲートは UTF-8 の境界越しに保持できないため、この場合はエラーとなり JSON が必要です。正しいサロゲートペアと、文字どおりの backslash-u は影響を受けません。XML は可逆な `DocumentResult` シリアライズではなく、タグ形式の near-parity 表示用 projection です。Markdown はフィールドを意図的に変換・省略します。

この schema はエージェント向けの evidence model として設計されています。「テキストはこれです」だけでなく、どれだけテキストが見つかったか、どの視覚要素があるか、ネイティブテキストは信頼できそうか、根拠がページ上のどこにあるか、どの PDF 機能が存在したかを同時に伝えます。

## 形式ごとの契約

このページの JSON 形式パスは、JSON、デコード後の TOON、`processDocument()` でのみ正確です。XML では `page` → `no`、`pageLabel` → `label` となり、ネストされた `quality` は属性へ平坦化されます。ページ結果の rotation は属性に残りますが、overview の rotation は現在省略され、空フィールドの扱いも異なります。

JSON と正常に出力された TOON は、`pages[].rawText` と `layout.blocks[].repeated` を正確なフィールドとして保持します。XML は兄弟の `<rawText>` と `<block repeated="true">` を使います。Markdown は `rawText` を省略し、`--strip-repeated` 指定時だけ繰り返しブロックを除きます。JSON/TOON のトップレベル `xfa` は、XML では `<document xfa="true">` です。XML 1.0 で禁止されたコードユニットは `[[pdfvision:U+XXXX]]` で表します。元の `[[pdfvision:` は `[[pdfvision:literal:` に変換するため、マーカーとの区別は失われません。

## トップレベル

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

オプションに応じてトップレベルに次のフィールドが追加されます。

- `pageLabels`: `--page-labels`。
- `attachments`: `--attachments`。
- `outline`: `--outline`。
- `viewer`: `--viewer`。
- `layers`: `--layers`。

The presence contract below applies to full JSON and decoded TOON output. `--matches-only` uses a compact search result and omits these document counts. The document counts describe the source document independently of `--pages`; `pages[]` and any `overview[]` entries describe only the selected pages.

| Count | Default scope | Detail expansion |
| --- | --- | --- |
| `attachmentCount` | Catalog `EmbeddedFiles`. | `--attachments` also scans file-attachment annotations on every document page, even when `--pages` selects a subset. `attachments[]` and the count then reflect the deduplicated catalog and annotations. Structured metadata includes names and sizes, never embedded bytes; writing files requires `--attachments --attachment-output <dir>`. |
| `javascriptActionCount` | Document-level script entries, including named scripts and JavaScript entries from the catalog `OpenAction`; this is not an action-name count and excludes page and widget actions. | `--viewer` exposes document scripts and scripts on selected pages. `--form-fields` exposes widget actions. |
| `outlineCount` | Top-level bookmark entries, not a recursive count. | `--outline` exposes the bookmark tree. |

All three document counts are omitted when zero. Per-page `formFieldCount`, `linkCount`, and `annotationCount` describe each selected page and are also omitted when zero; an overview count may explicitly be `0` when its matching detail flag ran. Count fields remain scalar signals, while flags expose details in separate fields.

## Page Overview

`overview[]` はエージェントが最初に見るべき場所です。

- `charCount`
- `imageCount`
- `vectorCount`
- `textCoverage`
- `nonPrintableRatio`
- `renderContentRatio`
- `quality`
- warning count と match count

ネイティブテキストが空、疎、視覚的に矛盾、またはグリフ破損しているページを見つけるために使います。

長い文書では特に重要です。overview を見れば、深く調べるべきページを小さく絞れます。

- テキストが少なく画像/ベクターが多いページは、グラフ、スライド、スキャン、フォームの可能性があります。
- warning があるページは、要約前に検証すべきです。
- search match があるページは、直接クロップして視覚的な根拠にできます。
- blank や sparse な visual status のページは、OCR へ進める価値が低い場合があります。

## Page Result

各 `pages[]` には、`text`、`rawText`、生の page-view units で表したページ寸法、既定値以外の場合の `userUnit`、密度フィールド、必要に応じて `spans`、`layout`、`imageBoxes`、`vectorBoxes`、`visualRegions`、`formFields`、`links`、`annotations`、`structure`、`ocr`、`warnings`、`matches` が入ります。

OCR はネイティブテキストを上書きしません。利用側が `page.text` と `page.ocr?.text` を比較して選びます。

Superscripts and subscripts are written inline as `^…` / `_…` in `text`, layout text, and spans — `^x` for one character or a digit run, `^{…}` otherwise (`10^19`, `P_{drop}`, `^1` for a footnote marker); a raised and a lowered script on one base stay two scripts (`Γ^k_{ij}`, `SO_3^{2−}`, `0.112^{+0.008}_{−0.009}`) a script of a script is nested in it (`η_{t_0}`), and a fraction set inside a script over its own rule is one script (`τ^{−n/2}`) — so an exponent never reads as trailing digits. Before that, copies of a run overdrawn to fake bold are kept once, spaces pdf.js inserts into letter-spaced text are removed, and ZapfDingbats/Symbol glyphs that pdf.js returns as character codes are decoded (`3` → `✓`). See `pdfvision docs schema`. Letter spacing set with `TJ` adjustments between every glyph of a word (`C L A S S`, a tracked Japanese line) is removed like character spacing, as are letters placed one at a time whose gaps are equal while their pitch varies, the space after the full-size capital of a faked small-caps word (`G ROVER` → `GROVER`), and a justified Japanese line spread glyph by glyph beside lines set to the same measure; letters typed with spaces between them, or centred in table cells, keep their spaces.

オプションフィールドは意図的に opt-in です。`--layout --form-fields` の JSON と、それらのフラグを付けていない JSON は別物です。要求した機能で要素が見つからなかった場合は、空配列や null-like な形を使い、「未要求」と「要求したが存在しない」を区別しやすくします。

## Quality Fields

`quality.nativeTextStatus` はネイティブテキスト層の状態を表します。

- `ok`
- `mixed_glyph_indices`
- `unusable_glyph_indices`
- `sparse_text_on_blank_visual`
- `sparse_text_with_visual_content`
- `empty_but_visual_content`
- `empty`

`quality.visualStatus` は、レンダリングまたは OCR により raster が作られたときに現れます。

- `ok`
- `sparse`
- `blank`

これらは命令ではなく観測値です。レンダリングするか、OCR するか、クロップするか、ネイティブテキストを信頼するかはエージェントが決めます。

実用上の読み方:

- `ok`: ネイティブテキストを最初の根拠として使いやすい。
- `mixed_glyph_indices` または `unusable_glyph_indices`: テキストを信頼する前にレンダリングや OCR で検証する。
- `sparse_text_with_visual_content`: テキストに表れていない視覚的な意味がある可能性が高い。
- `empty_but_visual_content`: レンダリングまたは OCR がほぼ必要。
- `sparse_text_on_blank_visual`: 不可視テキストや人間には見えない残骸の可能性がある。
- `visualStatus: "blank"`: raster では見える内容が確認できなかった。

## 座標系

All boxes use raw page-view units of the page as displayed: the pdf.js `page.view` visible box turned by the page's `/Rotate`, with a top-left origin. On a page rotated 90° or 270°, `pages[].width` / `height` are the stored box's height / width. A page whose text is upright only as stored is read and rendered unrotated instead, with a `rotated_page_read_unrotated` warning. Text drawn turned on the page itself (a sideways table, a landscape sheet without `/Rotate`) is read in its own upright frame while its bboxes stay in the page frame; layout `rotation` marks it. 表示ボックスは、有効な CropBox が適用される場合は CropBox ∩ MediaBox、それ以外は MediaBox です。`pages[].width` / `height`、ゼロ基準座標、`renderRegion` の境界も、このボックスを基準にします。`pages[].userUnit` と `overview[].userUnit` は、既定値 1 以外の PDF `/UserUnit` を示し、1 の場合は省略されます。物理サイズのポイント数は「生の page-view 値 × userUnit（省略時は 1）」、レンダリング後のピクセル数は「生の領域 × UserUnit × render scale」です。bbox は変更せず `--render-region` に渡せます。For full-page PNG overlays, scale by image/page dimensions; this holds on rotated pages too, including `rotated_page_read_unrotated` pages, whose render is unrotated like their coordinates.

警告検出のしきい値と `pt` / `pt²` を含むメッセージには、抽出済みジオメトリを物理ポイントへ換算した非公開ビューを使います。ただし、抽出処理のすべてが物理サイズに対して不変になるわけではありません。レイアウトのグループ化、フォームラベルの再構築、vector box の整形、visual region の生成には、生の単位に基づくヒューリスティックが残っているため、物理的に同等な PDF でも上流の抽出結果が異なる場合があります。

座標を持つフィールドには、spans、layout blocks/lines、image boxes、vector boxes、visual regions、form fields、links、annotations、structure references、OCR words、search matches が含まれます。これにより、エージェントは新しい座標系を発明せずに、構造化抽出から視覚クロップへ移れます。

## タスク別の根拠フィールド

次の対応を目安にしてください。

- テキスト読解: `pages[].text`, `rawText`, `quality`, `warnings`。
- レイアウト依存の読解: `layout.blocks[].lines`, `layout.blocks`, `layout.tables`, `spans`。
- 視覚確認: `image`, `renderContentRatio`, `imageBoxes`, `vectorBoxes`, `visualRegions`。
- スキャン復元: `ocr.text`, `ocr.confidence`, `ocr.words`, `quality.visualStatus`。
- 根拠検索: `matches[].source`, `matches[].bbox`, `matches[].context`。
- フォーム分析: `formFields`, labels, values, selected state, flags, actions。
- ナビゲーションと文書機能: `pageLabels`, `outline`, `links`, `viewer`, `layers`, `structure`。
- ファイル棚卸し: `attachments` metadata と、明示的に抽出した attachment paths。

エージェントのワークフローでは、結論に至ったフィールドを残すことが重要です。要約が表セルに依存するなら page number と bbox を残します。OCR を使ったなら confidence と crop を残します。warning が抽出戦略を変えたなら warning code を残します。

## オプションの PDF 機能フィールド

PDF には plain text stream の外に意味があることがあります。pdfvision は軽量抽出を保つためにこれらを opt-in にしていますが、viewer 上の見え方に意味がある文書では重要です。

`--form-fields` は申請書、アンケート、行政フォームで使います。widget type、value、checked state、choices、flags、export values、actions、bbox、近傍ラベルを出します。空の box と選択済み checkbox、または可視 choice field を区別するのに役立ちます。 A label printed at the left margin is paired with a field in a column further right when nothing lies between them on that row, and the boxes of a split date share the label printed before the first box.

`--links` と `--outline` はナビゲーションが多い文書で使います。links は page-level annotation と bbox/target、outline は階層と解決済み destination を保持します。link targets は link output を要求していなくても `--search` の対象になります。引用、目次、マニュアル、レポートで「どこを指しているか」が根拠の一部になる場合に有効です。 A link's `text` is the text whose glyphs sit inside its own rectangle, so side-by-side links and inline links in a sentence do not borrow their neighbours' words. On a page whose glyphs cannot be placed (vertical fonts, broken text state), `text` falls back to the layout line clipped by character proportion, which can borrow a neighbouring word; check the bbox when it matters.

`--annotations` はコメント、ハイライト、stamp、ink、shape、file attachment icon、可視 FreeText note が意味を変える可能性がある場合に使います。FreeText annotation は `pages[].text` に無いのに人間には見えることがあるため、annotation output を要求していなくても `--search` の対象になります。 Highlight, Underline, Squiggly, and StrikeOut rows carry `markedText`, the page text under the markup, so an agent sees what was struck out or highlighted without matching boxes against text geometry. `markedText` is absent when no glyph sits under the markup or when some text on the page cannot be placed glyph by glyph; then match `quadBoxes[]` against `--layout` lines or render the box.

`--viewer`, `--page-labels`, `--layers` は PDF の viewer state が意味を持つときに使います。物理ページ番号と異なるページラベル、open action、viewer preferences、optional content groups、既定 layer visibility、document permission flags を観測できます。これらは PDF に関する観測であり、実行すべき命令ではありません。

`--structure` は tagged PDF が accessibility role、figure alt text、language hint、論理グループを持つ可能性があるときに使います。tagged structure は PDF 作者が提供する情報なので、正確性が重要な場合は見えるページ根拠と照合します。

`--attachments` は attachment pane、page file-attachment icon、補足ファイルを含む PDF で使います。構造化出力には attachment metadata とサイズが入り、bytes は `--attachment-output` を明示した場合だけ書き出されます。attachment path はファイルが抽出された根拠であり、安全に開けるという意味ではありません。

## 詳細 schema

TypeScript パッケージは `DocumentResult`, `PageResult`, `PageWarning`, `LayoutBlock`, `LayoutLine`, `TextSpan`, `ImageBox`, `VectorBox`, `VisualRegion`, `FormField`, `PageOcr`, `ProcessDocumentOptions` などの schema 型を export しています。
