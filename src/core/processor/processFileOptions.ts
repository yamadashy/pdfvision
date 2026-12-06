import type { ProcessDocumentOptions, ProcessOptions } from '../../types/index.js';

export function validateProcessFileOptions(options: ProcessOptions): void {
  // Validate format-specific options up front so the caller doesn't pay
  // the extraction cost (potentially seconds of pdf.js / OCR work) only
  // to hit a render-time mismatch. `stripRepeated` depends on the
  // layout pass having tagged blocks with `repeated: true`, which only
  // happens when `layout: true` is requested.
  if (options.stripRepeated && !options.layout) {
    throw new Error('stripRepeated requires layout: true');
  }
  if (options.stripRepeated && options.format !== 'markdown') {
    // Structured output already exposes `repeated: true` on each layout block,
    // so passing `stripRepeated` with those formats is a misconfigured
    // call (the flag would silently no-op against the formatter).
    // Match the CLI's posture and fail loudly so library users notice
    // the flag had no effect.
    throw new Error(`stripRepeated only applies to markdown output (got format: ${options.format})`);
  }
  // matchesOnly reshapes output into a flat match list — meaningless
  // without a query. Mirror the CLI's `--matches-only requires --search`
  // guard so library callers fail fast too.
  const hasSearch = options.search !== undefined && (!Array.isArray(options.search) || options.search.length > 0);
  if (options.matchesOnly && !hasSearch) {
    throw new Error('matchesOnly requires search');
  }
}

export function buildProcessDocumentOptions(options: ProcessOptions): ProcessDocumentOptions {
  return {
    pages: options.pages,
    sourceData: options.sourceData,
    password: options.password,
    render: options.render,
    noCache: options.noCache,
    renderOutput: options.renderOutput,
    renderScale: options.renderScale,
    renderRegion: options.renderRegion,
    search: options.search,
    searchRegex: options.searchRegex,
    searchCaseSensitive: options.searchCaseSensitive,
    normalize: options.normalize,
    geometry: options.geometry,
    // Markdown output always computes layout internally: the default body
    // is the layout-rebuilt reading-order text and the per-page / overview
    // warnings include the layout-derived ones (reading_order_divergence,
    // text_overlap, ...). The structured `pages[].layout` sections stay
    // gated behind the user's explicit --layout (see formatMarkdown), and
    // json/xml/toon keep the original opt-in so their schema is unchanged.
    // matchesOnly reports a crop-ready `region` per match, which is
    // grown from the containing table row or visual line — so the layout
    // pass has to run even when the caller did not ask for layout
    // output. Measured at ~3% of a whole-document search.
    layout: options.layout || options.format === 'markdown' || !!options.matchesOnly,
    imageBoxes: options.imageBoxes,
    vectorBoxes: options.vectorBoxes,
    // matchesOnly also reports the captioned table or figure a hit belongs
    // to, and the caption ↔ region pairing comes from the visual-region pass.
    visualRegions: options.visualRegions || !!options.matchesOnly,
    renderVisualRegions: options.renderVisualRegions,
    formFields: options.formFields,
    links: options.links,
    annotations: options.annotations,
    structure: options.structure,
    pageLabels: options.pageLabels,
    attachments: options.attachments,
    attachmentOutput: options.attachmentOutput,
    outline: options.outline,
    viewer: options.viewer,
    layers: options.layers,
    ocr: options.ocr,
    ocrLang: options.ocrLang,
    onWarning: options.onWarning,
  };
}
