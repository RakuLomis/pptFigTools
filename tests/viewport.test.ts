import { describe, expect, it } from 'vitest';
import {
  computeViewport,
  screenToSlide,
  slideRect,
  slideToScreen,
} from '../src/ui/viewport';

describe('viewport mapping', () => {
  it('fits the slide into the available size while preserving aspect ratio', () => {
    const view = computeViewport(420, 760, 960, 540, 12);
    expect(view.scale).toBeCloseTo(396 / 960, 9);
    expect(view.offsetX).toBeCloseTo(12, 9);
    expect(view.offsetY).toBeCloseTo((760 - 540 * (396 / 960)) / 2, 9);
  });

  it('maps between screen and slide coordinates', () => {
    const view = computeViewport(400, 300, 960, 540, 10);
    const screen = slideToScreen(view, { x: 123, y: 456 });
    expect(screenToSlide(view, screen)).toEqual({ x: 123, y: 456 });
    const rect = slideRect(view);
    expect(rect.width).toBeCloseTo(960 * view.scale, 9);
    expect(rect.height).toBeCloseTo(540 * view.scale, 9);
    expect(rect.x).toBeCloseTo(view.offsetX, 9);
  });

  it('stays finite for tiny or zero-sized canvases', () => {
    const view = computeViewport(0, 0, 960, 540, 12);
    expect(Number.isFinite(view.scale)).toBe(true);
    expect(view.scale).toBeGreaterThan(0);
    expect(Number.isFinite(view.offsetX)).toBe(true);
    expect(Number.isFinite(view.offsetY)).toBe(true);
  });
});
