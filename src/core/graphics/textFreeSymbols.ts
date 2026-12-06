import type { TextSpan } from '../../types/index.js';
import { centre, isBlankFill, isRound, type Point, vertices } from './shapeKinds.js';
import type { VectorShape, VectorShapeSet } from './vectorShapes.js';

/**
 * Symbols drawn with no text: a hazard pictogram (a diamond frame round a
 * small drawing), a warning triangle, an icon in a circle. What they show
 * is in the render only, and the text beside them seldom says which
 * symbols are printed. The symbol is not classified; only its region is
 * found, so a reader can render it.
 *
 * A symbol is a frame — a closed diamond (its tips maybe cut off),
 * triangle, circle or upright square 18–100 pt across, drawn as one
 * outline or as a ring — with a drawing inside it: shapes in a paint that
 * shows on the frame's ground, clear of its border, more than a single
 * mark, spanning a good part of it, and not a row of letters. No text lies
 * in or on the frame, and nothing else touches it: a table cell, a
 * flowchart node or a frame inside a larger drawing has rules, neighbours
 * or a shaded half meeting its border. Checkboxes, radio buttons and
 * bullets are smaller than a frame; a chart's pie, a figure round a
 * picture and a label drawn as outlines are left out.
 */

const FRAME_MIN_PT = 18;
const FRAME_MAX_PT = 100;
const FRAME_MAX_ASPECT = 1.3;
/** The drawing reaches across at least this share of the frame, one way or the other. */
const DRAWING_MIN_SPAN = 0.3;
/** A drawing has at least this many vertices in all: more than one simple mark. */
const DRAWING_MIN_VERTICES = 8;
/** A letter in a frame is at least this tall, and at most this share of the frame's inside. */
const GLYPH_MIN_PT = 2.5;
const GLYPH_MAX_SHARE = 0.35;
/** One shape alone this small in its frame is a mark (a numeral, a plus), not a drawing. */
const SINGLE_MARK_MAX_SHARE = 0.5;
/** A shape this close to the frame's size is another frame round it, not a drawing in it. */
const DRAWING_MAX_SHARE = 0.85;
/** A drawing keeps at least this share of the frame's size off its border. */
const BORDER_CLEARANCE = 0.01;
/** Frames this many frame sizes apart are one group of symbols. */
const GROUP_GAP = 0.6;
const MAX_FRAMES = 200;

type SymbolFrameKind = 'diamond' | 'triangle' | 'circle' | 'square';

export interface TextFreeSymbolGroup {
  x: number;
  y: number;
  width: number;
  height: number;
  /** Symbols in the group. */
  count: number;
}

interface Box {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface SymbolBox extends Box {
  kind: SymbolFrameKind;
}

export function findTextFreeSymbols(
  set: VectorShapeSet | undefined,
  spans: readonly TextSpan[],
  page: { width: number; height: number },
  pies: readonly Box[] = [],
  images: readonly Box[] = [],
  outlinedText: readonly Box[] = [],
): TextFreeSymbolGroup[] {
  // Beside text: a page with none is left to `vector_graphics_no_native_text`.
  if (!set || set.truncated || set.shapes.length === 0 || spans.length === 0) return [];
  const { shapes } = set;
  const frames: Frame[] = [];
  for (const shape of shapes) {
    const frame = frameOf(shape);
    if (frame) frames.push(frame);
    if (frames.length > MAX_FRAMES) return [];
  }
  const isFrame = new Set(frames.map((frame) => frame.shape));
  const symbols: SymbolBox[] = [];
  for (const frame of frames) {
    const symbol = symbolIn(frame, shapes, isFrame, spans, page, [...pies, ...images, ...outlinedText]);
    if (symbol && !symbols.some((seen) => sameBox(seen, symbol, 1))) symbols.push(symbol);
  }
  return groupSymbols(symbols);
}

interface Frame {
  shape: VectorShape;
  kind: SymbolFrameKind;
  /** The frame's inside: its inner outline when it is drawn as a ring, else its own outline. */
  hole: Box;
  polygon?: Point[];
  /** A ring (an outline with its inside cut out) leaves what is under it visible. */
  hollow: boolean;
}

function symbolIn(
  frame: Frame,
  shapes: readonly VectorShape[],
  isFrame: ReadonlySet<VectorShape>,
  spans: readonly TextSpan[],
  page: { width: number; height: number },
  figures: readonly Box[],
): SymbolBox | undefined {
  const { shape: outline, hole } = frame;
  const c = centre(outline);
  if (c.x < 0 || c.y < 0 || c.x > page.width || c.y > page.height) return undefined;
  if (spans.some((span) => overlaps(span, outline))) return undefined;
  // Part of a chart or of a figure built round a picture, or a label drawn as outlines (`vector_outlined_text` names it).
  if (figures.some((figure) => overlaps(figure, outline))) return undefined;
  const size = Math.max(outline.width, outline.height);
  const slack = Math.max(1, outline.lineWidth);
  let ground: string | undefined = frame.hollow ? undefined : outline.fill;
  const drawing: VectorShape[] = [];
  for (const shape of shapes) {
    if (shape === outline) continue;
    // The frame's other paint pass (a white ground, then its border) is the frame.
    if (sameBox(shape, outline, slack + size * 0.1) && Math.min(shape.width, shape.height) >= size * 0.85) {
      if (frame.hollow && shape.order < outline.order && shape.fill !== undefined) ground = shape.fill;
      continue;
    }
    if (within(shape, hole, slack)) {
      // Under a filled frame a drawing is hidden.
      if (!frame.hollow && outline.fill !== undefined && shape.order < outline.order) return undefined;
      // A second border inside the first is the frame; any other shape that large divides it (a shaded half).
      if (Math.max(shape.width, shape.height) >= size * DRAWING_MAX_SHARE) {
        if (concentric(shape, outline, size)) continue;
        return undefined;
      }
      if (!inside(centre(shape), frame)) continue;
      // A drawing stands clear of its frame; a line or fill running to the border divides it (a grid, a shaded half).
      if (!clearOfBorder(shape, frame)) return undefined;
      drawing.push(shape);
      continue;
    }
    if (contains(shape, outline, slack) || isFrame.has(shape)) continue;
    // Anything else touching the frame — a neighbouring cell, a rule along or through it — makes it part of something larger.
    if (overlaps(shape, expand(outline, slack))) return undefined;
  }
  const seen = drawing.filter((shape) => visibleOn(shape, ground));
  if (seen.length === 0) return undefined;
  // Frames nested in a frame (a QR code's finder square, a target) are a pattern, not a drawing.
  if (seen.every((shape) => concentric(shape, outline, size))) return undefined;
  // A single mark (a chevron, a plus, a tick, a numeral) makes a button or a bullet, not a drawing.
  if (seen.reduce((sum, shape) => sum + vertexCount(shape), 0) < DRAWING_MIN_VERTICES) return undefined;
  if (seen.length === 1 && Math.max(seen[0].width / hole.width, seen[0].height / hole.height) < SINGLE_MARK_MAX_SHARE) {
    return undefined;
  }
  // Letters set in a row (a badge's "AAA", a label on a bubble) are a word drawn as outlines, not a symbol.
  if (hasGlyphRow(seen, hole)) return undefined;
  const span = union(seen);
  if (Math.max(span.width / hole.width, span.height / hole.height) < DRAWING_MIN_SPAN) return undefined;
  return { x: outline.x, y: outline.y, width: outline.width, height: outline.height, kind: frame.kind };
}

/**
 * A closed outline shaped like a symbol's frame, painted visibly: one
 * subpath, or two when the frame is a filled ring (a pictogram's red
 * border drawn as an outer and an inner outline).
 */
function frameOf(shape: VectorShape): Frame | undefined {
  const { width, height } = shape;
  if (Math.min(width, height) < FRAME_MIN_PT || Math.max(width, height) > FRAME_MAX_PT) return undefined;
  if (Math.max(width, height) > Math.min(width, height) * FRAME_MAX_ASPECT) return undefined;
  if (shape.subpaths.length > 2 || !shape.subpaths.every((subpath) => subpath.closed)) return undefined;
  const stroked = shape.stroke !== undefined && shape.lineWidth > 0 && !isBlankFill(shape.stroke);
  if (!stroked && isBlankFill(shape.fill)) return undefined;
  const boxes = shape.subpaths.map((subpath) => boundsOf(subpath.points));
  const outer = boxes[0].width * boxes[0].height >= (boxes[1]?.width ?? 0) * (boxes[1]?.height ?? 0) ? 0 : 1;
  let hole = boxes[outer];
  let inner = outer;
  if (boxes.length === 2) {
    inner = 1 - outer;
    hole = boxes[inner];
    // A ring's inside is most of it, centred in it; anything else is a drawing cut out of a plate.
    const holeCentre = centre(hole);
    const c = centre(boxes[outer]);
    if (Math.hypot(holeCentre.x - c.x, holeCentre.y - c.y) > Math.max(width, height) * 0.05) return undefined;
    if (hole.width < width * 0.7 || hole.height < height * 0.7) return undefined;
  }
  const hollow = boxes.length === 2;
  const outerShape = { ...shape, subpaths: [shape.subpaths[outer]] };
  if (shape.curves > 0) return isRound(outerShape) ? { shape, kind: 'circle', hole, hollow } : undefined;
  const points = vertices(outerShape);
  const polygon = vertices({ ...shape, subpaths: [shape.subpaths[inner]] });
  const kind = polygonKind(points, boxes[outer]);
  return kind ? { shape, kind, hole, polygon, hollow } : undefined;
}

/** A triangle, an upright square, or a diamond (a square on its corner, its tips maybe cut off). */
function polygonKind(points: readonly Point[], box: Box): SymbolFrameKind | undefined {
  if (points.length === 3) return 'triangle';
  const size = Math.max(box.width, box.height);
  if (points.length === 4) {
    const axisAligned = points.every((point, i) => {
      const next = points[(i + 1) % 4];
      return Math.abs(point.x - next.x) <= 0.3 || Math.abs(point.y - next.y) <= 0.3;
    });
    if (axisAligned) return 'square';
  }
  if (points.length > 8) return undefined;
  const c = centre(box);
  // Every vertex on the diamond through the box's mid-sides, and each tip reached.
  const onDiamond = points.every((p) => {
    const l1 = Math.abs(p.x - c.x) / (box.width / 2) + Math.abs(p.y - c.y) / (box.height / 2);
    return l1 >= 0.8 && l1 <= 1.05;
  });
  const tips = [
    { x: c.x, y: box.y },
    { x: box.x + box.width, y: c.y },
    { x: c.x, y: box.y + box.height },
    { x: box.x, y: c.y },
  ];
  const reached = tips.every((tip) => points.some((p) => Math.hypot(p.x - tip.x, p.y - tip.y) <= size * 0.12));
  return onDiamond && reached ? 'diamond' : undefined;
}

/** Every vertex of `shape` lies inside the frame's inside shrunk about its centre, off the border. */
function clearOfBorder(shape: VectorShape, frame: Frame): boolean {
  const { hole } = frame;
  const c = centre(hole);
  const margin = Math.max(
    frame.hollow ? 0 : frame.shape.lineWidth / 2,
    Math.max(hole.width, hole.height) * BORDER_CLEARANCE,
    0.5,
  );
  const scale = 1 + (2 * margin) / Math.max(hole.width, hole.height);
  return shape.subpaths.every((subpath) => {
    for (let i = 0; i + 1 < subpath.points.length; i += 2) {
      const point = { x: c.x + (subpath.points[i] - c.x) * scale, y: c.y + (subpath.points[i + 1] - c.y) * scale };
      if (!inside(point, frame)) return false;
    }
    return true;
  });
}

function inside(point: Point, frame: Frame): boolean {
  const { hole, polygon } = frame;
  if (frame.kind === 'circle' || !polygon) {
    const c = centre(hole);
    return ((point.x - c.x) / (hole.width / 2)) ** 2 + ((point.y - c.y) / (hole.height / 2)) ** 2 <= 1;
  }
  let odd = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i];
    const b = polygon[j];
    if (a.y > point.y !== b.y > point.y && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x) odd = !odd;
  }
  return odd;
}

/** A shape a reader sees against the frame's inside: painted, and not in the ground's colour. */
function visibleOn(shape: VectorShape, ground: string | undefined): boolean {
  const paints = [shape.fill, shape.stroke].filter((paint): paint is string => paint !== undefined);
  return paints.some((paint) => (isBlankFill(ground) ? !isBlankFill(paint) : paint !== ground));
}

/**
 * Three or more letter-sized filled outlines on one baseline, each within
 * a letter's width of the last: a word drawn as outlines.
 */
function hasGlyphRow(drawing: readonly VectorShape[], hole: Box): boolean {
  const glyphs: Box[] = [];
  for (const shape of drawing) {
    if (shape.stroke !== undefined || shape.fill === undefined) continue;
    const boxes = shape.subpaths.map((subpath) => boundsOf(subpath.points));
    for (const box of boxes) {
      if (
        boxes.some(
          (other) => other !== box && within(box, other, 0) && other.width * other.height > box.width * box.height,
        )
      ) {
        continue;
      }
      if (box.height >= GLYPH_MIN_PT && box.height <= hole.height * GLYPH_MAX_SHARE && box.width <= box.height * 1.6) {
        glyphs.push(box);
      }
    }
  }
  glyphs.sort((a, b) => a.x - b.x);
  for (let i = 0; i < glyphs.length; i++) {
    const first = glyphs[i];
    const bottom = first.y + first.height;
    let right = first.x + first.width;
    let count = 1;
    for (const next of glyphs.slice(i + 1)) {
      const size = Math.max(first.height, next.height);
      if (Math.abs(next.y + next.height - bottom) > Math.max(0.6, size * 0.2)) continue;
      // Letters of one case share a height; drops or strokes of a drawing vary.
      if (Math.abs(next.height - first.height) > first.height * 0.1) continue;
      // Letters stand side by side; parts of a drawing overlap.
      if (next.x < right - size * 0.15) continue;
      if (next.x - right > size * 0.8) break;
      right = Math.max(right, next.x + next.width);
      if (++count >= 3) return true;
    }
  }
  return false;
}

function vertexCount(shape: VectorShape): number {
  return shape.subpaths.reduce((sum, subpath) => sum + subpath.points.length / 2, 0);
}

function boundsOf(points: readonly number[]): Box {
  let minX = Number.POSITIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (let i = 0; i + 1 < points.length; i += 2) {
    minX = Math.min(minX, points[i]);
    maxX = Math.max(maxX, points[i]);
    minY = Math.min(minY, points[i + 1]);
    maxY = Math.max(maxY, points[i + 1]);
  }
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

function groupSymbols(symbols: readonly SymbolBox[]): TextFreeSymbolGroup[] {
  const parent = symbols.map((_, i) => i);
  const find = (i: number): number => {
    let root = i;
    while (parent[root] !== root) root = parent[root];
    parent[i] = root;
    return root;
  };
  for (let i = 0; i < symbols.length; i++) {
    for (let j = i + 1; j < symbols.length; j++) {
      const a = symbols[i];
      const b = symbols[j];
      const reach = Math.max(a.width, a.height, b.width, b.height) * GROUP_GAP;
      const dx = Math.max(0, b.x - (a.x + a.width), a.x - (b.x + b.width));
      const dy = Math.max(0, b.y - (a.y + a.height), a.y - (b.y + b.height));
      if (dx <= reach && dy <= reach) parent[find(i)] = find(j);
    }
  }
  const groups = new Map<number, SymbolBox[]>();
  symbols.forEach((symbol, i) => {
    const root = find(i);
    groups.set(root, [...(groups.get(root) ?? []), symbol]);
  });
  return [...groups.values()].map((group) => ({ ...union(group), count: group.length }));
}

function union(boxes: readonly Box[]): Box {
  const x = Math.min(...boxes.map((box) => box.x));
  const y = Math.min(...boxes.map((box) => box.y));
  return {
    x,
    y,
    width: Math.max(...boxes.map((box) => box.x + box.width)) - x,
    height: Math.max(...boxes.map((box) => box.y + box.height)) - y,
  };
}

function concentric(shape: VectorShape, frame: VectorShape, size: number): boolean {
  const a = centre(shape);
  const b = centre(frame);
  if (Math.hypot(a.x - b.x, a.y - b.y) > size * 0.05) return false;
  return Math.abs(shape.width / frame.width - shape.height / frame.height) <= 0.1;
}

function sameBox(a: Box, b: Box, slack: number): boolean {
  return (
    Math.abs(a.x - b.x) <= slack &&
    Math.abs(a.y - b.y) <= slack &&
    Math.abs(a.width - b.width) <= slack &&
    Math.abs(a.height - b.height) <= slack
  );
}

function expand(box: Box, by: number): Box {
  return { x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by };
}

function within(inner: Box, outer: Box, slack: number): boolean {
  return (
    inner.x >= outer.x - slack &&
    inner.y >= outer.y - slack &&
    inner.x + inner.width <= outer.x + outer.width + slack &&
    inner.y + inner.height <= outer.y + outer.height + slack
  );
}

function contains(outer: Box, inner: Box, slack: number): boolean {
  return within(inner, outer, slack) && (outer.width > inner.width + slack || outer.height > inner.height + slack);
}

function overlaps(a: Box, b: Box): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}
