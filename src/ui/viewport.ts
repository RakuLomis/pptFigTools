import type { Point } from '../core/types';

export interface Viewport {
  width: number;
  height: number;
  scale: number;
  offsetX: number;
  offsetY: number;
  slideWidth: number;
  slideHeight: number;
}

/** 在画布 CSS 像素尺寸内等比适配整张幻灯片。 */
export function computeViewport(
  width: number,
  height: number,
  slideWidth: number,
  slideHeight: number,
  padding = 12,
): Viewport {
  const safeWidth = Math.max(width, 1);
  const safeHeight = Math.max(height, 1);
  const safeSlideWidth = Math.max(slideWidth, 1);
  const safeSlideHeight = Math.max(slideHeight, 1);
  const availableWidth = Math.max(safeWidth - padding * 2, 1);
  const availableHeight = Math.max(safeHeight - padding * 2, 1);
  const scale = Math.max(
    Math.min(availableWidth / safeSlideWidth, availableHeight / safeSlideHeight),
    1e-6,
  );
  return {
    width: safeWidth,
    height: safeHeight,
    scale,
    offsetX: (safeWidth - safeSlideWidth * scale) / 2,
    offsetY: (safeHeight - safeSlideHeight * scale) / 2,
    slideWidth: safeSlideWidth,
    slideHeight: safeSlideHeight,
  };
}

export function slideToScreen(view: Viewport, point: Point): Point {
  return {
    x: view.offsetX + point.x * view.scale,
    y: view.offsetY + point.y * view.scale,
  };
}

export function screenToSlide(view: Viewport, point: Point): Point {
  return {
    x: (point.x - view.offsetX) / view.scale,
    y: (point.y - view.offsetY) / view.scale,
  };
}

export function slideRect(view: Viewport): {
  x: number;
  y: number;
  width: number;
  height: number;
} {
  return {
    x: view.offsetX,
    y: view.offsetY,
    width: view.slideWidth * view.scale,
    height: view.slideHeight * view.scale,
  };
}
