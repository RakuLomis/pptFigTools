import { EPSILON, circleLocalToSlide, distance } from './geometry';
import type {
  Point,
  SnapCircle,
  SnapHit,
  SnapOptions,
  SnapTarget,
} from './types';

export const DEFAULT_SNAP_POINTS = 12;
export const DEFAULT_START_ANGLE_DEG = 0;

function normalizeAngle(degrees: number): number {
  const value = degrees % 360;
  return value < 0 ? value + 360 : value;
}

function compareTargetPriority(a: SnapTarget, b: SnapTarget): number {
  const kindRank = (target: SnapTarget): number => (target.kind === 'center' ? 0 : 1);
  const kindDiff = kindRank(a) - kindRank(b);
  if (kindDiff !== 0) return kindDiff;
  const indexDiff = (a.index ?? -1) - (b.index ?? -1);
  if (indexDiff !== 0) return indexDiff;
  return 0;
}

/**
 * 生成一个圆的 13 个吸附目标：圆心 + 圆周等分点。
 * 0 号圆周点默认在 12 点钟方向，随后顺时针排列；旋转圆时点集随圆一起旋转。
 */
export function getCircleSnapTargets(
  circle: SnapCircle,
  options: SnapOptions = {},
): SnapTarget[] {
  const points = options.points ?? DEFAULT_SNAP_POINTS;
  const startAngleDeg = options.startAngleDeg ?? DEFAULT_START_ANGLE_DEG;
  if (!Number.isInteger(points) || points <= 0) {
    throw new Error('points must be a positive integer');
  }

  const targets: SnapTarget[] = [
    {
      x: circle.cx,
      y: circle.cy,
      kind: 'center',
      circleId: circle.id,
      angleDeg: 0,
    },
  ];

  const step = 360 / points;
  for (let index = 0; index < points; index += 1) {
    const angleDeg = startAngleDeg + index * step;
    const localAngle = ((-90 + angleDeg) * Math.PI) / 180;
    const local = {
      x: circle.rx * Math.cos(localAngle),
      y: circle.ry * Math.sin(localAngle),
    };
    const point = circleLocalToSlide(circle, local);
    targets.push({
      x: point.x,
      y: point.y,
      kind: 'perimeter',
      circleId: circle.id,
      index,
      angleDeg: normalizeAngle(angleDeg),
    });
  }
  return targets;
}

export function buildSnapTargets(
  circles: SnapCircle[],
  options: SnapOptions = {},
): SnapTarget[] {
  return circles.flatMap((circle) => getCircleSnapTargets(circle, options));
}

/**
 * 找最近的吸附目标。距离必须在容差内（含边界）；等距时圆心优先，
 * 其次圆周点编号小者优先，再其次输入顺序靠前者优先。
 */
export function findNearestSnap(
  point: Point,
  targets: SnapTarget[],
  tolerance: number,
): SnapHit | null {
  if (!(tolerance >= 0)) return null;
  const toleranceSquared = tolerance * tolerance;
  let best: SnapHit | null = null;

  for (const target of targets) {
    const d = distance(point, target);
    const dSquared = d * d;
    if (dSquared > toleranceSquared + EPSILON) continue;

    if (!best) {
      best = { target, distance: d };
      continue;
    }

    const currentSquared = best.distance * best.distance;
    if (dSquared < currentSquared - EPSILON) {
      best = { target, distance: d };
    } else if (
      Math.abs(dSquared - currentSquared) <= EPSILON &&
      compareTargetPriority(target, best.target) < 0
    ) {
      best = { target, distance: d };
    }
  }

  return best;
}

export function findNearestSnapOnCircles(
  point: Point,
  circles: SnapCircle[],
  tolerance: number,
  options: SnapOptions = {},
): SnapHit | null {
  return findNearestSnap(point, buildSnapTargets(circles, options), tolerance);
}

export function snapPoint(
  point: Point,
  hit: SnapHit | null,
): Point {
  return hit ? { x: hit.target.x, y: hit.target.y } : point;
}

export function describeSnapTarget(target: SnapTarget): string {
  if (target.kind === 'center') return '圆心';
  return `圆周点 #${(target.index ?? 0) + 1}`;
}
