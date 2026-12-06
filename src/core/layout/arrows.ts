import type { LayoutConnection } from '../../types/index.js';
import { arrowTip, filledTriangle, isBlankFill, type Point, vertices } from '../graphics/shapeKinds.js';
import type { VectorShape, VectorShapeSet } from '../graphics/vectorShapes.js';
import type { BBox } from './geometry.js';

/**
 * Arrows as drawn: a thin stroked line (one polyline, or segments joined end
 * to end) capped by a small filled triangle, and a block arrow (a filled
 * shaft-and-head outline). `connectors.ts` ties line arrows to the boxes of
 * text at their ends; the rest are only located, so a page whose arrows
 * carry meaning no text holds can say so.
 */

/** The arrowhead sits on the line's end, give or take. */
const HEAD_REACH_PT = 2;
const HEAD_MAX_LENGTH_PT = 16;
const JOIN_PT = 0.6;
const MIN_CONNECTOR_LENGTH_PT = 6;
const MAX_CONNECTOR_WIDTH_PT = 3;
const MAX_CONNECTOR_VERTICES = 12;
export const MAX_CANDIDATE_LINES = 600;
const BLOCK_ARROW_MIN_LENGTH_PT = 16;
const BLOCK_ARROW_MAX_REACH_PT = 120;
const SAME_BOX_PT = 0.5;

export interface ArrowHead {
  shape: VectorShape;
  triangle: Point[];
}

export interface Polyline {
  points: Point[];
  box: BBox;
}

/** Small filled triangles: the heads a line arrow can carry. */
export function arrowHeads(shapes: readonly VectorShape[]): ArrowHead[] {
  return shapes
    .map((shape) => ({ shape, triangle: filledTriangle(shape) }))
    .filter(
      (item): item is ArrowHead =>
        item.triangle !== undefined && Math.max(item.shape.width, item.shape.height) <= HEAD_MAX_LENGTH_PT,
    );
}

/** The thin stroked open lines of a page, segments drawn one by one joined into polylines. */
export function strokedLines(shapes: readonly VectorShape[]): Polyline[] {
  return joinSegments(shapes.flatMap(openStrokes));
}

/** The tip of an arrowhead set on this end of a line, pointing along its last segment. */
export function headAt(end: Point, before: Point, heads: readonly ArrowHead[]): Point | undefined {
  return headShapeAt(end, before, heads)?.apex;
}

function headShapeAt(
  end: Point,
  before: Point,
  heads: readonly ArrowHead[],
): { apex: Point; shape: VectorShape } | undefined {
  const length = Math.hypot(end.x - before.x, end.y - before.y);
  if (length <= 0) return undefined;
  const dx = (end.x - before.x) / length;
  const dy = (end.y - before.y) / length;
  for (const { shape, triangle } of heads) {
    if (
      end.x < shape.x - HEAD_REACH_PT ||
      end.x > shape.x + shape.width + HEAD_REACH_PT ||
      end.y < shape.y - HEAD_REACH_PT ||
      end.y > shape.y + shape.height + HEAD_REACH_PT
    ) {
      continue;
    }
    const head = arrowTip(triangle, { x: dx, y: dy });
    if (!head) continue;
    // The tip is ahead of (or at) the line's end, not behind it.
    if ((head.apex.x - end.x) * dx + (head.apex.y - end.y) * dy < -HEAD_REACH_PT) continue;
    return { apex: head.apex, shape };
  }
  return undefined;
}

/**
 * Arrows on the page that `layout.connections` does not list: line arrows
 * with one head whose ends did not resolve to two boxes of text, and block
 * arrows, which are never resolved. Each is returned as the box it covers, head
 * included; a block arrow's box reaches past both its ends to the regions
 * it joins. Nothing is returned when the page's paths were truncated or
 * hold too many lines to have been read, since which arrows resolved is
 * then unknown.
 */
export function unresolvedArrows(
  shapeSet: VectorShapeSet | undefined,
  connections: readonly LayoutConnection[] | undefined,
): BBox[] {
  if (!shapeSet || shapeSet.truncated || shapeSet.shapes.length === 0) return [];
  const { shapes } = shapeSet;
  const out: BBox[] = [];
  const heads = arrowHeads(shapes);
  if (heads.length > 0) {
    const lines = strokedLines(shapes);
    if (lines.length > MAX_CANDIDATE_LINES) return [];
    for (const line of lines) {
      const { points } = line;
      const atEnd = headShapeAt(points[points.length - 1], points[points.length - 2], heads);
      const atStart = headShapeAt(points[0], points[1], heads);
      if (!atEnd && !atStart) continue;
      // Headed at both ends yet not between two boxes: a dimension line, measuring rather than linking.
      if (atEnd && atStart) continue;
      if (connections?.some((connection) => sameBox(connection, line.box))) continue;
      const box = [line.box, ...[atEnd, atStart].flatMap((head) => (head ? [head.shape] : []))].reduce(union);
      // A line drawn twice (a halo pass, then the line) is one arrow.
      if (out.some((seen) => sameBox(seen, box))) continue;
      out.push(box);
    }
  }
  for (const shape of shapes) {
    const axis = blockArrowAxis(shape);
    if (!axis) continue;
    // A block arrow joins whole regions (columns, stages) beyond its own ends: reach out along its axis.
    const reach = Math.min(Math.max(shape.width, shape.height), BLOCK_ARROW_MAX_REACH_PT);
    const dx = Math.abs(axis.x) * reach;
    const dy = Math.abs(axis.y) * reach;
    out.push({ x: shape.x - dx, y: shape.y - dy, width: shape.width + 2 * dx, height: shape.height + 2 * dy });
  }
  return out;
}

/**
 * A filled seven-point outline mirrored about the line from its tip to
 * the middle of its tail: a shaft of even width, then shoulders wider than
 * the shaft that taper to the tip — the block arrow of a slide or a
 * process diagram. Chevrons, pentagon tags and stars fail one of these.
 * Returns the unit vector the arrow points along.
 */
export function blockArrowAxis(shape: VectorShape): Point | undefined {
  if (shape.fill === undefined || isBlankFill(shape.fill) || shape.subpaths.length !== 1 || shape.curves > 0) {
    return undefined;
  }
  if (Math.max(shape.width, shape.height) < BLOCK_ARROW_MIN_LENGTH_PT) return undefined;
  const points = vertices(shape);
  if (points.length !== 7) return undefined;
  const tolerance = Math.max(1, Math.max(shape.width, shape.height) * 0.04);
  const at = (i: number) => points[((i % 7) + 7) % 7];
  for (let tip = 0; tip < 7; tip++) {
    const apex = at(tip);
    const tail = { x: (at(tip + 3).x + at(tip + 4).x) / 2, y: (at(tip + 3).y + at(tip + 4).y) / 2 };
    const length = Math.hypot(apex.x - tail.x, apex.y - tail.y);
    if (length < BLOCK_ARROW_MIN_LENGTH_PT * 0.5) continue;
    const ux = (apex.x - tail.x) / length;
    const uy = (apex.y - tail.y) / length;
    const along = (p: Point) => (p.x - tail.x) * ux + (p.y - tail.y) * uy;
    const across = (p: Point) => (p.x - tail.x) * -uy + (p.y - tail.y) * ux;
    // Mirror pairs: shoulders, shaft joints, tail corners.
    const mirrored = [1, 2, 3].every(
      (k) =>
        Math.abs(along(at(tip + k)) - along(at(tip - k))) <= tolerance &&
        Math.abs(across(at(tip + k)) + across(at(tip - k))) <= tolerance,
    );
    if (!mirrored) continue;
    const shoulder = Math.abs(across(at(tip + 1)));
    const joint = Math.abs(across(at(tip + 2)));
    const corner = Math.abs(across(at(tip + 3)));
    if (joint < tolerance || shoulder < joint * 1.2 + tolerance) continue;
    // An even shaft: joint and tail corner the same distance off the axis.
    if (Math.abs(joint - corner) > tolerance) continue;
    // Tail, then shaft, then shoulders, then the tip, in order along the axis.
    if (along(at(tip + 2)) < along(at(tip + 3)) + tolerance) continue;
    if (along(at(tip + 1)) > along(at(tip + 2)) + tolerance) continue;
    if (length - along(at(tip + 1)) < tolerance) continue;
    return { x: ux, y: uy };
  }
  return undefined;
}

/** The thin stroked open subpaths of a shape: line segments and polylines. */
function openStrokes(shape: VectorShape): Point[][] {
  if (shape.stroke === undefined || shape.lineWidth > MAX_CONNECTOR_WIDTH_PT) return [];
  if (shape.fill !== undefined && !isBlankFill(shape.fill)) return [];
  const out: Point[][] = [];
  for (let i = 0; i < shape.subpaths.length; i++) {
    if (shape.subpaths[i].closed) continue;
    const points = vertices(shape, i);
    if (points.length >= 2 && points.length <= MAX_CONNECTOR_VERTICES) out.push(points);
  }
  return out;
}

/**
 * Segments drawn one by one join where one ends exactly where another
 * starts and nothing else meets there; a junction of three is a branch,
 * which no single arrow describes.
 */
function joinSegments(paths: Point[][]): Polyline[] {
  const key = (p: Point) => `${Math.round(p.x / JOIN_PT)},${Math.round(p.y / JOIN_PT)}`;
  const ends = new Map<string, number>();
  for (const path of paths) {
    for (const p of [path[0], path[path.length - 1]]) ends.set(key(p), (ends.get(key(p)) ?? 0) + 1);
  }
  const used = new Set<number>();
  const out: Polyline[] = [];
  for (let i = 0; i < paths.length; i++) {
    if (used.has(i)) continue;
    used.add(i);
    let points = [...paths[i]];
    for (let grew = true; grew && points.length <= MAX_CONNECTOR_VERTICES; ) {
      grew = false;
      for (let j = 0; j < paths.length; j++) {
        if (used.has(j)) continue;
        const other = paths[j];
        const tail = key(points[points.length - 1]);
        const head = key(points[0]);
        if (ends.get(tail) === 2 && key(other[0]) === tail) points = [...points, ...other.slice(1)];
        else if (ends.get(tail) === 2 && key(other[other.length - 1]) === tail)
          points = [...points, ...[...other].reverse().slice(1)];
        else if (ends.get(head) === 2 && key(other[other.length - 1]) === head)
          points = [...other.slice(0, -1), ...points];
        else if (ends.get(head) === 2 && key(other[0]) === head)
          points = [...[...other].reverse().slice(0, -1), ...points];
        else continue;
        used.add(j);
        grew = true;
      }
    }
    if (pathLength(points) < MIN_CONNECTOR_LENGTH_PT) continue;
    const xs = points.map((p) => p.x);
    const ys = points.map((p) => p.y);
    const x = Math.min(...xs);
    const y = Math.min(...ys);
    out.push({ points, box: { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y } });
  }
  return out;
}

function pathLength(points: readonly Point[]): number {
  let total = 0;
  for (let i = 1; i < points.length; i++)
    total += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  return total;
}

function union(a: BBox, b: BBox): BBox {
  const x = Math.min(a.x, b.x);
  const y = Math.min(a.y, b.y);
  return {
    x,
    y,
    width: Math.max(a.x + a.width, b.x + b.width) - x,
    height: Math.max(a.y + a.height, b.y + b.height) - y,
  };
}

export function sameBox(a: BBox, b: BBox): boolean {
  return (
    Math.abs(a.x - b.x) <= SAME_BOX_PT &&
    Math.abs(a.y - b.y) <= SAME_BOX_PT &&
    Math.abs(a.width - b.width) <= SAME_BOX_PT &&
    Math.abs(a.height - b.height) <= SAME_BOX_PT
  );
}
