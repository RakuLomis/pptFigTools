import type {
  Bounds,
  Circle,
  Line,
  Point,
  SceneObject,
  SnapCircle,
} from './types';

export const EPSILON = 1e-9;

export function distance(a: Point, b: Point): number {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

export function rotateVector(point: Point, degrees: number): Point {
  const radians = (degrees * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  return {
    x: point.x * cos - point.y * sin,
    y: point.x * sin + point.y * cos,
  };
}

export function rotatePointAround(point: Point, center: Point, degrees: number): Point {
  const rotated = rotateVector({ x: point.x - center.x, y: point.y - center.y }, degrees);
  return { x: center.x + rotated.x, y: center.y + rotated.y };
}

/** 将点从圆/椭圆的局部坐标转换到幻灯片坐标。 */
export function circleLocalToSlide(circle: SnapCircle, local: Point): Point {
  const rotated = rotateVector(local, circle.rotationDeg);
  return { x: circle.cx + rotated.x, y: circle.cy + rotated.y };
}

/** 将幻灯片点转换到圆/椭圆的局部坐标（未缩放）。 */
export function slideToCircleLocal(circle: SnapCircle, point: Point): Point {
  return rotateVector({ x: point.x - circle.cx, y: point.y - circle.cy }, -circle.rotationDeg);
}

export function circleCenter(circle: Pick<Circle, 'cx' | 'cy'>): Point {
  return { x: circle.cx, y: circle.cy };
}

/**
 * 圆/椭圆旋转后的轴对齐包围盒。
 * 半宽 = sqrt((rx cos φ)^2 + (ry sin φ)^2)
 * 半高 = sqrt((rx sin φ)^2 + (ry cos φ)^2)
 */
export function circleBounds(circle: SnapCircle): Bounds {
  const radians = (circle.rotationDeg * Math.PI) / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const halfWidth = Math.hypot(circle.rx * cos, circle.ry * sin);
  const halfHeight = Math.hypot(circle.rx * sin, circle.ry * cos);
  return {
    minX: circle.cx - halfWidth,
    minY: circle.cy - halfHeight,
    maxX: circle.cx + halfWidth,
    maxY: circle.cy + halfHeight,
  };
}

export function lineBounds(line: Pick<Line, 'start' | 'end'>): Bounds {
  return {
    minX: Math.min(line.start.x, line.end.x),
    minY: Math.min(line.start.y, line.end.y),
    maxX: Math.max(line.start.x, line.end.x),
    maxY: Math.max(line.start.y, line.end.y),
  };
}

export function objectBounds(object: SceneObject): Bounds {
  return object.kind === 'circle' ? circleBounds(object) : lineBounds(object);
}

/** 判断 inner 是否完全被 outer 包含（留出 epsilon 容差）。 */
export function boundsContains(outer: Bounds, inner: Bounds): boolean {
  return (
    inner.minX >= outer.minX - EPSILON &&
    inner.maxX <= outer.maxX + EPSILON &&
    inner.minY >= outer.minY - EPSILON &&
    inner.maxY <= outer.maxY + EPSILON
  );
}

export function normalizeBounds(a: Point, b: Point): Bounds {
  return {
    minX: Math.min(a.x, b.x),
    minY: Math.min(a.y, b.y),
    maxX: Math.max(a.x, b.x),
    maxY: Math.max(a.y, b.y),
  };
}

/** 点到线段的最短距离。 */
export function distancePointToSegment(point: Point, start: Point, end: Point): number {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared <= EPSILON) {
    return distance(point, start);
  }
  let t = ((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared;
  t = Math.max(0, Math.min(1, t));
  return distance(point, { x: start.x + t * dx, y: start.y + t * dy });
}

/** 点到圆/椭圆轮廓的近似最短距离，用于命中测试。 */
export function distanceToCircleOutline(circle: SnapCircle, point: Point): number {
  const local = slideToCircleLocal(circle, point);
  if (circle.rx <= EPSILON || circle.ry <= EPSILON) {
    return Math.hypot(local.x, local.y);
  }
  const q = Math.hypot(local.x / circle.rx, local.y / circle.ry);
  if (q <= EPSILON) {
    return Math.min(circle.rx, circle.ry);
  }
  return Math.abs(q - 1) * Math.hypot(local.x, local.y) / q;
}

export function pointInsideCircle(
  circle: SnapCircle,
  point: Point,
  tolerance = 0,
): boolean {
  const local = slideToCircleLocal(circle, point);
  const rx = circle.rx + tolerance;
  const ry = circle.ry + tolerance;
  if (rx <= EPSILON || ry <= EPSILON) return false;
  return (local.x * local.x) / (rx * rx) + (local.y * local.y) / (ry * ry) <= 1 + EPSILON;
}

export function hitTestObject(object: SceneObject, point: Point, tolerance: number): boolean {
  if (object.kind === 'line') {
    return distancePointToSegment(point, object.start, object.end) <= tolerance;
  }
  return (
    pointInsideCircle(object, point, tolerance) ||
    distanceToCircleOutline(object, point) <= tolerance
  );
}

export function translateObject<T extends SceneObject>(object: T, dx: number, dy: number): T {
  if (object.kind === 'circle') {
    return { ...object, cx: object.cx + dx, cy: object.cy + dy };
  }
  return {
    ...object,
    start: { x: object.start.x + dx, y: object.start.y + dy },
    end: { x: object.end.x + dx, y: object.end.y + dy },
  };
}

export function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}
