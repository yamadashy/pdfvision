import type { ImageBox, PageAnnotation, PageResult, PageWarning, TextSpan, VectorBox } from '../../types/index.js';
import type { InvisibleTextEvidence } from '../graphics/invisibleText.js';
import type { OpaqueFillTextEvidence } from '../graphics/opaqueFillText.js';
import type { VectorFigureEvidence } from '../graphics/vectorFigures.js';
import type { BBox } from '../layout/geometry.js';
import { detectTextOverlap } from '../warningTextOverlap/index.js';
import { detectTextMatchesBackground } from './backgroundMatchText.js';
import { detectDisplayMathLayout } from './displayMath.js';
import { detectDuplicateTextLayer } from './duplicateLayer.js';
import {
  detectBodyNearRepeatedChrome,
  detectNearBottomEdge,
  detectOffPage,
  detectPageEdgeTextTruncated,
  suppressOffPageForTruncatedBlocks,
} from './edge.js';
import { detectFaintText } from './faintText.js';
import {
  detectFontMappingWarning,
  detectGlyphGarbageText,
  detectLocalizedGlyphNoise,
  detectRawEmbeddedSourceText,
  detectTinyNativeTextNoise,
  hasUnreliableGlyphGeometry,
} from './glyphText.js';
import { detectInvisibleText } from './invisibleText.js';
import { detectLayoutTableUncertainty } from './layoutTables.js';
import { detectVectorOutlinedText } from './outlinedText.js';
import { warningInputsInPhysicalPoints } from './physicalGeometry.js';
import { qualifyUnreliableLayoutOrder } from './readingOrder/rebuildConsistency.js';
import { detectFormLabelReadingOrderDivergence, detectReadingOrderDivergence } from './readingOrder.js';
import { detectTextUnderOpaqueFill } from './redactionBypass.js';
import { detectRotatedPageReadUnrotated, detectTurnedTextReadUpright } from './rotatedPage.js';
import { detectRtlScriptText } from './rtlScript.js';
import { detectSymbolFontSubstitution } from './symbolFontSigns.js';
import { detectDotLeaderNoise, detectTabularNumericLayout } from './tabular.js';
import { detectTextFreeSymbols } from './textFreeSymbols.js';
import { detectUnresolvedArrows } from './unresolvedArrows.js';
import { detectVectorChartLabels } from './vectorChartLabels.js';
import {
  detectDenseVectorGraphics,
  detectHighConfidenceOcrNativeMismatch,
  detectHighConfidenceOcrNativeSpacingLoss,
  detectLargeRasterLowTextOverlap,
  detectLowConfidenceOcr,
  detectOptionalContentTextHiddenLayerRisk,
  detectRasterBackedTextLayer,
  detectRasterImageWithoutNativeText,
  detectRasterTextLayerSymbolNoise,
  detectRasterTextLayerWordFragmentation,
  detectTextRowVectorBars,
  detectVectorGraphicsWithoutNativeText,
  detectVisibleAnnotationTextMissingFromNative,
} from './visualEvidence.js';

/** Context flags the orchestrator passes to the detector so the
 *  rules can route on facts that the page alone doesn't know. */
export interface PageWarningContext {
  /** True when the cross-page repeated-chrome pass had enough pages
   *  (≥ 2 with layout) to produce meaningful `block.repeated` flags.
   *  Defaults to `true` so unit tests that hand-build pages with
   *  explicit `repeated: true` flags don't have to thread the field
   *  through their helpers. */
  chromeDetectionReliable?: boolean;
  /** True when a full-page raster scan backs a dense text layer. In
   *  that case layout bboxes describe hidden OCR text, not the pixels a
   *  human sees, so geometry-driven warnings are more noise than signal. */
  rasterBackedTextLayer?: boolean;
  /** True when the page text stream contains optional-content marked
   *  text items. */
  optionalContentText?: boolean;
  /** True when the document has at least one hidden optional-content
   *  group in the default viewer state. */
  hasHiddenOptionalContent?: boolean;
  /** Internal raster bboxes used for warnings even when public
   *  `pages[].imageBoxes` was not requested. */
  imageBoxes?: ImageBox[];
  /** Internal vector bboxes used for warnings even when public
   *  `pages[].vectorBoxes` was not requested. */
  vectorBoxes?: VectorBox[];
  /** Internal boxes of vector fills painted in a visible non-white colour. */
  colouredFills?: VectorBox[];
  /** Line-chart series, pies and outlined-text regions read from path shapes. */
  vectorFigures?: VectorFigureEvidence;
  /** Arrows drawn on the page that did not resolve to a pair of text boxes. */
  unresolvedArrows?: BBox[];
  /** Internal annotations used for warnings even when public
   *  `pages[].annotations` was not requested. */
  annotations?: PageAnnotation[];
  /** Internal spans used for warnings even when public
   *  `pages[].spans` was not requested. */
  spans?: TextSpan[];
  /** Invisible text-show operations found in the page operator list. */
  invisibleText?: InvisibleTextEvidence;
  /** The page has a /Rotate that would turn its upright text sideways, so it was read unrotated. */
  readUnrotated?: { sidewaysTextShare: number };
  /** Ordered text-show and later opaque dark-fill evidence from the page operator list. */
  opaqueFillText?: OpaqueFillTextEvidence;
  /** Non-fatal pdf.js warnings captured during parsing/rendering. */
  pdfJsWarnings?: readonly string[];
}

/**
 * Detect geometry-driven layout anomalies on a single page.
 *
 * Runs after `markRepeatedBlocks` so the cross-page chrome detection
 * has already flagged running headers / footers / page numbers — body
 * vs chrome distinctions are routed through `block.repeated`. All
 * rules are pure functions of `page.layout` (+ `page.width`,
 * `page.height`), so the detector can be tested without a real PDF.
 *
 * The rule catalog is intentionally narrow for v1 — the goal is to
 * catch the high-signal cases (the colopl page-13 footer-overlap kind
 * of thing) without firing on every benign layout. New rules should
 * cite a real-world failure mode before being added.
 *
 * Returns an empty array (rather than `undefined`) so callers can
 * uniformly `for (...)` over it. `processor.ts` is responsible for
 * omitting the field from the public output when the array is empty.
 */
export function detectPageWarnings(page: PageResult, context: PageWarningContext = {}): PageWarning[] {
  const physical = warningInputsInPhysicalPoints(page, context);
  return detectPageWarningsInPhysicalPoints(physical.page, physical.context);
}

function detectPageWarningsInPhysicalPoints(page: PageResult, context: PageWarningContext): PageWarning[] {
  const warnings: PageWarning[] = [];

  detectGlyphGarbageText(page, warnings);
  detectRtlScriptText(page, warnings);
  detectLocalizedGlyphNoise(page, warnings);
  detectFontMappingWarning(page, context, warnings);
  detectRawEmbeddedSourceText(page, warnings);
  detectInvisibleText(page, context, warnings);
  detectRotatedPageReadUnrotated(page, context, warnings);
  detectTurnedTextReadUpright(page, warnings);
  detectTextUnderOpaqueFill(page, context, warnings);
  detectTextMatchesBackground(page, context, warnings);
  detectFaintText(page, context, warnings);
  detectRasterBackedTextLayer(page, context, warnings);
  detectRasterTextLayerSymbolNoise(page, context, warnings);
  detectRasterTextLayerWordFragmentation(page, context, warnings);
  detectLowConfidenceOcr(page, context, warnings);
  detectHighConfidenceOcrNativeMismatch(page, context, warnings);
  detectHighConfidenceOcrNativeSpacingLoss(page, context, warnings);
  detectDenseVectorGraphics(page, context, warnings);
  detectVectorGraphicsWithoutNativeText(page, context, warnings);
  detectVectorOutlinedText(page, context, warnings);
  detectTextFreeSymbols(page, context, warnings);
  detectRasterImageWithoutNativeText(page, context, warnings);
  detectLargeRasterLowTextOverlap(page, context, warnings);
  detectTextRowVectorBars(page, context, warnings);
  detectVisibleAnnotationTextMissingFromNative(page, context, warnings);
  detectOptionalContentTextHiddenLayerRisk(context, warnings);
  detectDuplicateTextLayer(page, context, warnings);
  detectDotLeaderNoise(page, warnings);
  detectTinyNativeTextNoise(page, warnings);

  const unreliableGlyphGeometry = hasUnreliableGlyphGeometry(page);
  if (!context.rasterBackedTextLayer && !unreliableGlyphGeometry) {
    detectSymbolFontSubstitution(page, context.spans ?? page.spans ?? [], warnings);
    detectDisplayMathLayout(page, context.spans ?? page.spans, context.vectorBoxes ?? page.vectorBoxes, warnings);
    detectPageEdgeTextTruncated(
      context.spans ?? page.spans ?? [],
      page.width,
      page.height,
      page.layout?.blocks,
      warnings,
    );
  }

  if (!page.layout || page.layout.blocks.length === 0 || context.rasterBackedTextLayer || unreliableGlyphGeometry) {
    sortWarnings(warnings);
    return warnings;
  }
  const blocks = page.layout.blocks;
  // Default true: keep the unit tests' hand-built pages (which set
  // `repeated: true` directly on blocks) free to exercise rules
  // without threading the context through every helper.
  const chromeDetectionReliable = context.chromeDetectionReliable !== false;

  detectOffPage(blocks, page.width, page.height, warnings);
  suppressOffPageForTruncatedBlocks(warnings);
  detectTextOverlap(blocks, warnings, page.imageBoxes ?? context.imageBoxes, page);
  detectTabularNumericLayout(blocks, warnings);
  detectVectorChartLabels(
    page,
    blocks,
    context.vectorBoxes ?? page.vectorBoxes,
    context.imageBoxes ?? page.imageBoxes,
    warnings,
    context.vectorFigures,
  );
  detectLayoutTableUncertainty(page, warnings);
  detectUnresolvedArrows(page, context.unresolvedArrows, warnings);
  const readingOrderFrom = warnings.length;
  detectReadingOrderDivergence(page, blocks, warnings);
  detectFormLabelReadingOrderDivergence(page, blocks, warnings);
  qualifyUnreliableLayoutOrder(blocks, warnings, readingOrderFrom);
  // `near_bottom_edge` only distinguishes body from chrome via the
  // `repeated` flag, which is meaningless when chrome detection
  // didn't run reliably (single-page extraction, or every layout
  // page deselected). Suppress to avoid false positives where a
  // running footer reads as "body crowded against the bottom".
  if (chromeDetectionReliable) {
    detectNearBottomEdge(blocks, page.width, page.height, warnings);
  }
  detectBodyNearRepeatedChrome(blocks, warnings);

  sortWarnings(warnings);
  return warnings;
}

function sortWarnings(warnings: PageWarning[]): void {
  // Stable sort by (severity error first, then code, then blockIndex)
  // so the rendered output is deterministic across runs and easy to
  // diff in tests / golden files.
  warnings.sort((a, b) => {
    if (a.severity !== b.severity) return a.severity === 'error' ? -1 : 1;
    if (a.code !== b.code) return a.code < b.code ? -1 : 1;
    const ai = a.blockIndex ?? -1;
    const bi = b.blockIndex ?? -1;
    if (ai !== bi) return ai - bi;
    const aImage = a.imageBoxIndex ?? -1;
    const bImage = b.imageBoxIndex ?? -1;
    if (aImage !== bImage) return aImage - bImage;
    return (a.tableIndex ?? -1) - (b.tableIndex ?? -1);
  });
}
