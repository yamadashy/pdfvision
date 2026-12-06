import { isBlankFill, type Point, vertices } from './shapeKinds.js';
import type { VectorShape } from './vectorShapes.js';

/**
 * The filled rectangles of one path, each as a bar of its own. Office
 * exports paint every bar of a series as one path, one rectangle per
 * subpath; such a path counts only when every subpath is an upright
 * rectangle, so a glyph or an icon drawn in a legend colour is not taken
 * apart into bars.
 */
export function barSegments(shape: VectorShape): VectorShape[] {
  if (shape.fill === undefined || isBlankFill(shape.fill) || shape.curves > 0) return [];
  if (shape.subpaths.length === 1) return vertices(shape).length === 4 ? [shape] : [];
  const out: VectorShape[] = [];
  for (let i = 0; i < shape.subpaths.length; i++) {
    const box = uprightRectangle(vertices(shape, i));
    if (!box) return [];
    out.push({ ...shape, ...box, subpaths: [shape.subpaths[i]] });
  }
  return out;
}

function uprightRectangle(
  points: readonly Point[],
): { x: number; y: number; width: number; height: number } | undefined {
  if (points.length !== 4) return undefined;
  for (let i = 0; i < 4; i++) {
    const a = points[i];
    const b = points[(i + 1) % 4];
    if (Math.abs(a.x - b.x) > 0.05 && Math.abs(a.y - b.y) > 0.05) return undefined;
  }
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
