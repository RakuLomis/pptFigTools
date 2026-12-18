import { describe, expect, it } from 'vitest';
import {
  boundsContains,
  circleBounds,
  distancePointToSegment,
  distanceToCircleOutline,
  hitTestObject,
  lineBounds,
  normalizeBounds,
  rotatePointAround,
  translateObject,
} from '../src/core/geometry';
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

describe('geometry helpers', () => {
  it('rotates points clockwise in screen coordinates', () => {
    const rotated = rotatePointAround({ x: 200, y: 50 }, { x: 200, y: 150 }, 90);
    expect(rotated.x).toBeCloseTo(300, 9);
    expect(rotated.y).toBeCloseTo(150, 9);
  });

  it('computes an axis-aligned bounds for a rotated ellipse', () => {
    const bounds = circleBounds({ ...circle, rx: 100, ry: 50, rotationDeg: 90 });
    expect(bounds.minX).toBeCloseTo(150, 9);
    expect(bounds.maxX).toBeCloseTo(250, 9);
    expect(bounds.minY).toBeCloseTo(50, 9);
    expect(bounds.maxY).toBeCloseTo(250, 9);
  });

  it('computes line bounds and containment', () => {
    const bounds = lineBounds({ start: { x: 5, y: 300 }, end: { x: 100, y: 20 } });
    expect(bounds).toEqual({ minX: 5, minY: 20, maxX: 100, maxY: 300 });
    expect(
      boundsContains(normalizeBounds({ x: 0, y: 0 }, { x: 120, y: 320 }), bounds),
    ).toBe(true);
    expect(
      boundsContains(normalizeBounds({ x: 0, y: 0 }, { x: 99, y: 320 }), bounds),
    ).toBe(false);
  });

  it('closest point on segment clamps to endpoints', () => {
    const start = { x: 0, y: 0 };
    const end = { x: 100, y: 0 };
    expect(distancePointToSegment({ x: 50, y: 10 }, start, end)).toBeCloseTo(10, 9);
    expect(distancePointToSegment({ x: -20, y: 0 }, start, end)).toBeCloseTo(20, 9);
    expect(distancePointToSegment({ x: 120, y: 0 }, start, end)).toBeCloseTo(20, 9);
  });

  it('measures distance to the outline of a circle and rotated ellipse', () => {
    expect(distanceToCircleOutline(circle, { x: 310, y: 150 })).toBeCloseTo(10, 9);
    expect(distanceToCircleOutline(circle, { x: 200, y: 150 })).toBeCloseTo(100, 9);
    const ellipse = { ...circle, ry: 50, rotationDeg: 90 };
    expect(distanceToCircleOutline(ellipse, { x: 200, y: 250 })).toBeCloseTo(0, 9);
    expect(distanceToCircleOutline(ellipse, { x: 200, y: 260 })).toBeCloseTo(10, 9);
  });

  it('hit tests objects with tolerance', () => {
    expect(hitTestObject(circle, { x: 200, y: 150 }, 4)).toBe(true);
    expect(hitTestObject(circle, { x: 303, y: 150 }, 4)).toBe(true);
    expect(hitTestObject(circle, { x: 305, y: 150 }, 4)).toBe(false);
    const line = { id: 'l1', kind: 'line' as const, start: { x: 0, y: 0 }, end: { x: 100, y: 100 } };
    expect(hitTestObject(line, { x: 50, y: 55 }, 6)).toBe(true);
    expect(hitTestObject(line, { x: 50, y: 60 }, 6)).toBe(false);
  });

  it('translates circles and lines without mutating the source', () => {
    const moved = translateObject(circle, 10, -5);
    expect(moved).toMatchObject({ cx: 210, cy: 145 });
    expect(circle).toMatchObject({ cx: 200, cy: 150 });

    const line = { id: 'l1', kind: 'line' as const, start: { x: 0, y: 0 }, end: { x: 10, y: 10 } };
    expect(translateObject(line, 5, 6)).toMatchObject({
      start: { x: 5, y: 6 },
      end: { x: 15, y: 16 },
    });
  });
});
