import { describe, expect, it } from 'vitest';
import {
  buildSnapTargets,
  describeSnapTarget,
  findNearestSnap,
  findNearestSnapOnCircles,
  getCircleSnapTargets,
  snapPoint,
} from '../src/core/snap';
import type { Circle } from '../src/core/types';

const circle: Circle = {
  id: 'c1',
  kind: 'circle',
  cx: 200,
  cy: 150,
  rx: 100,
  ry: 100,
  rotationDeg: 0,
};

describe('circle snap targets', () => {
  it('creates a center target and 12 perimeter targets', () => {
    const targets = getCircleSnapTargets(circle);
    expect(targets).toHaveLength(13);
    expect(targets[0]).toMatchObject({ kind: 'center', x: 200, y: 150 });
    expect(targets[1]).toMatchObject({ kind: 'perimeter', index: 0, x: 200, y: 50 });
    expect(targets[4]).toMatchObject({ index: 3, x: 300, y: 150 });
    expect(targets[7]).toMatchObject({ index: 6, x: 200, y: 250 });
    expect(targets[10]).toMatchObject({ index: 9, x: 100, y: 150 });
  });

  it('places perimeter targets at 30 degree increments', () => {
    const points = getCircleSnapTargets(circle).slice(1);
    for (let i = 0; i < points.length; i += 1) {
      const next = points[(i + 1) % points.length];
      const angleA = Math.atan2(points[i].y - circle.cy, points[i].x - circle.cx);
      const angleB = Math.atan2(next.y - circle.cy, next.x - circle.cx);
      let diff = ((angleB - angleA) * 180) / Math.PI;
      if (diff < 0) diff += 360;
      expect(diff).toBeCloseTo(30, 9);
      expect(Math.hypot(points[i].x - circle.cx, points[i].y - circle.cy)).toBeCloseTo(100, 9);
    }
  });

  it('supports a start angle at 3 o clock', () => {
    const targets = getCircleSnapTargets(circle, { startAngleDeg: 90 });
    expect(targets[1]).toMatchObject({ x: 300, y: 150, index: 0 });
    expect(targets[1].angleDeg).toBe(90);
    expect(targets[4]).toMatchObject({ x: 200, y: 250, index: 3 });
  });

  it('rotates perimeter points with the circle and keeps the center', () => {
    const rotated = getCircleSnapTargets({ ...circle, rotationDeg: 30 });
    expect(rotated[0]).toMatchObject({ x: 200, y: 150 });
    expect(rotated[1].x).toBeCloseTo(200 + 100 * Math.sin((30 * Math.PI) / 180), 9);
    expect(rotated[1].y).toBeCloseTo(150 - 100 * Math.cos((30 * Math.PI) / 180), 9);
  });

  it('supports non-circular ellipses using equal parameter angles', () => {
    const targets = getCircleSnapTargets({ ...circle, ry: 50 });
    expect(targets[1]).toMatchObject({ x: 200, y: 100 });
    expect(targets[4]).toMatchObject({ x: 300, y: 150 });
    expect(targets[7]).toMatchObject({ x: 200, y: 200 });
    expect(targets[10]).toMatchObject({ x: 100, y: 150 });
  });

  it('builds targets for multiple circles', () => {
    const targets = buildSnapTargets([circle, { ...circle, id: 'c2' }]);
    expect(targets).toHaveLength(26);
  });
});

describe('findNearestSnap', () => {
  const targets = getCircleSnapTargets(circle);

  it('snaps to the nearest target inside the tolerance', () => {
    const hit = findNearestSnap({ x: 203, y: 52 }, targets, 5);
    expect(hit?.target).toMatchObject({ kind: 'perimeter', index: 0 });
    expect(snapPoint({ x: 203, y: 52 }, hit)).toEqual({ x: 200, y: 50 });
  });

  it('returns null when no target is inside the tolerance', () => {
    expect(findNearestSnap({ x: 203, y: 52 }, targets, 2)).toBeNull();
  });

  it('includes the tolerance boundary', () => {
    expect(findNearestSnap({ x: 305, y: 150 }, targets, 5)?.target).toMatchObject({
      kind: 'perimeter',
      index: 3,
    });
    expect(findNearestSnap({ x: 305.001, y: 150 }, targets, 5)).toBeNull();
    expect(findNearestSnap({ x: 205, y: 150 }, targets, 5)?.target.kind).toBe('center');
  });

  it('prefers the circle center on an equal-distance tie', () => {
    const tieTargets = getCircleSnapTargets({ ...circle, rx: 10, ry: 10 });
    const centerHit = findNearestSnap({ x: 205, y: 150 }, tieTargets, 10);
    expect(centerHit?.target.kind).toBe('center');
  });

  it('prefers the lower perimeter index on an equal-distance tie', () => {
    const tieTargets = [
      { x: 10, y: 0, kind: 'perimeter' as const, circleId: 'c', index: 5 },
      { x: -10, y: 0, kind: 'perimeter' as const, circleId: 'c', index: 2 },
    ];
    const hit = findNearestSnap({ x: 0, y: 0 }, tieTargets, 20);
    expect(hit?.target.index).toBe(2);
  });

  it('picks the nearest among multiple circles', () => {
    const circles: Circle[] = [
      { ...circle, id: 'a', cx: 0, cy: 0, rx: 50, ry: 50 },
      { ...circle, id: 'b', cx: 500, cy: 500, rx: 50, ry: 50 },
    ];
    const hit = findNearestSnapOnCircles({ x: 496, y: 500 }, circles, 10);
    expect(hit?.target.circleId).toBe('b');
  });

  it('describes center and perimeter targets', () => {
    expect(describeSnapTarget(targets[0])).toBe('圆心');
    expect(describeSnapTarget(targets[4])).toBe('圆周点 #4');
  });
});
