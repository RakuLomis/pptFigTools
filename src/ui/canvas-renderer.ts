import { describeSnapTarget, getCircleSnapTargets } from '../core/snap';
import type { Point, SnapHit, SnapTarget } from '../core/types';
import type { SceneStore } from '../editor/scene-store';
import { slideToScreen, type Viewport } from './viewport';

export type PreviewState =
  | { kind: 'line'; start: Point; end: Point }
  | { kind: 'circle'; center: Point; radius: number }
  | { kind: 'marquee'; start: Point; end: Point }
  | null;

export interface RenderState {
  store: SceneStore;
  view: Viewport;
  showSnapPoints: boolean;
  startAngleDeg: number;
  activeSnap: SnapHit | null;
  preview: PreviewState;
}

const COLORS = {
  slideBorder: '#cbd5e1',
  reference: '#94a3b8',
  object: '#2563eb',
  selection: '#f59e0b',
  snap: '#e11d48',
  snapReference: '#94a3b8',
  snapEditable: '#0284c7',
};

function roundedRectPath(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number,
): void {
  const r = Math.min(radius, width / 2, height / 2);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawEllipse(
  ctx: CanvasRenderingContext2D,
  view: Viewport,
  circle: { cx: number; cy: number; rx: number; ry: number; rotationDeg: number },
  options: {
    stroke: string;
    lineWidth: number;
    dash?: number[];
    fill?: string;
    alpha?: number;
  },
): void {
  const center = slideToScreen(view, { x: circle.cx, y: circle.cy });
  ctx.save();
  ctx.translate(center.x, center.y);
  ctx.rotate((circle.rotationDeg * Math.PI) / 180);
  ctx.globalAlpha = options.alpha ?? 1;
  ctx.beginPath();
  ctx.ellipse(
    0,
    0,
    Math.max(circle.rx * view.scale, 0.01),
    Math.max(circle.ry * view.scale, 0.01),
    0,
    0,
    Math.PI * 2,
  );
  if (options.fill) {
    ctx.fillStyle = options.fill;
    ctx.fill();
  }
  ctx.setLineDash(options.dash ?? []);
  ctx.strokeStyle = options.stroke;
  ctx.lineWidth = options.lineWidth;
  ctx.stroke();
  ctx.restore();
}

function drawLine(
  ctx: CanvasRenderingContext2D,
  view: Viewport,
  start: Point,
  end: Point,
  options: {
    stroke: string;
    lineWidth: number;
    dash?: number[];
    alpha?: number;
  },
): void {
  const a = slideToScreen(view, start);
  const b = slideToScreen(view, end);
  ctx.save();
  ctx.globalAlpha = options.alpha ?? 1;
  ctx.setLineDash(options.dash ?? []);
  ctx.strokeStyle = options.stroke;
  ctx.lineWidth = options.lineWidth;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(a.x, a.y);
  ctx.lineTo(b.x, b.y);
  ctx.stroke();
  ctx.restore();
}

function drawHandle(
  ctx: CanvasRenderingContext2D,
  point: Point,
  fill: string,
  stroke: string,
  radius = 4.5,
): void {
  ctx.save();
  ctx.beginPath();
  ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.restore();
}

function drawSnapMarkers(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { store, view } = state;
  if (!state.showSnapPoints) return;
  const referenceIds = new Set(store.references.map((circle) => circle.id));

  for (const circle of store.circlesForSnap) {
    const isReference = referenceIds.has(circle.id);
    const color = isReference ? COLORS.snapReference : COLORS.snapEditable;
    const fill = isReference ? '#f8fafc' : '#e0f2fe';
    const targets = getCircleSnapTargets(circle, { startAngleDeg: state.startAngleDeg });
    for (const target of targets) {
      const screen = slideToScreen(view, target);
      if (
        screen.x < -10 ||
        screen.y < -10 ||
        screen.x > view.width + 10 ||
        screen.y > view.height + 10
      ) {
        continue;
      }
      ctx.save();
      ctx.globalAlpha = isReference ? 0.78 : 0.95;
      if (target.kind === 'center') {
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.25;
        ctx.beginPath();
        ctx.moveTo(screen.x - 4.5, screen.y);
        ctx.lineTo(screen.x + 4.5, screen.y);
        ctx.moveTo(screen.x, screen.y - 4.5);
        ctx.lineTo(screen.x, screen.y + 4.5);
        ctx.stroke();
      } else {
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, 2.4, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
        ctx.strokeStyle = color;
        ctx.lineWidth = 1.1;
        ctx.stroke();
      }
      ctx.restore();
    }
  }
}

function drawObjects(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { store, view } = state;
  for (const object of store.objects) {
    if (object.kind === 'circle') {
      drawEllipse(ctx, view, object, {
        stroke: COLORS.object,
        lineWidth: 1.7,
      });
    } else {
      drawLine(ctx, view, object.start, object.end, {
        stroke: COLORS.object,
        lineWidth: 1.9,
      });
    }
  }
}

function drawSelection(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { store, view } = state;
  for (const object of store.getSelectedObjects()) {
    if (object.kind === 'line') {
      drawLine(ctx, view, object.start, object.end, {
        stroke: 'rgba(245, 158, 11, 0.32)',
        lineWidth: 7,
      });
      const start = slideToScreen(view, object.start);
      const end = slideToScreen(view, object.end);
      drawHandle(ctx, start, '#ffffff', COLORS.selection);
      drawHandle(ctx, end, '#ffffff', COLORS.selection);
    } else {
      drawEllipse(ctx, view, object, {
        stroke: COLORS.selection,
        lineWidth: 1.6,
        dash: [5, 3],
        alpha: 0.95,
      });
    }
  }
}

function drawSnapHighlight(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const hit = state.activeSnap;
  if (!hit) return;
  const target: SnapTarget = hit.target;
  const point = slideToScreen(state.view, target);
  const isCenter = target.kind === 'center';
  ctx.save();
  ctx.beginPath();
  ctx.arc(point.x, point.y, 11, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(225, 29, 72, 0.12)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(point.x, point.y, 7.5, 0, Math.PI * 2);
  ctx.strokeStyle = COLORS.snap;
  ctx.lineWidth = 2;
  ctx.stroke();
  if (isCenter) {
    ctx.beginPath();
    ctx.moveTo(point.x - 3, point.y);
    ctx.lineTo(point.x + 3, point.y);
    ctx.moveTo(point.x, point.y - 3);
    ctx.lineTo(point.x, point.y + 3);
    ctx.strokeStyle = COLORS.snap;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  } else {
    ctx.beginPath();
    ctx.arc(point.x, point.y, 2.2, 0, Math.PI * 2);
    ctx.fillStyle = COLORS.snap;
    ctx.fill();
  }

  const angle = target.angleDeg;
  const label =
    isCenter || angle === undefined
      ? describeSnapTarget(target)
      : `${describeSnapTarget(target)} · ${Math.round(angle)}°`;
  ctx.font = '600 11px "Microsoft YaHei UI", "Segoe UI", sans-serif';
  const textWidth = ctx.measureText(label).width;
  const boxWidth = textWidth + 14;
  const boxHeight = 20;
  let boxX = Math.min(
    Math.max(point.x - boxWidth / 2, 4),
    Math.max(state.view.width - boxWidth - 4, 4),
  );
  let boxY = point.y - 34;
  if (boxY < 4) boxY = point.y + 16;
  boxX = Math.round(boxX);
  boxY = Math.round(boxY);
  roundedRectPath(ctx, boxX, boxY, boxWidth, boxHeight, 6);
  ctx.fillStyle = COLORS.snap;
  ctx.fill();
  ctx.fillStyle = '#ffffff';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, boxX + 7, boxY + boxHeight / 2 + 0.5);
  ctx.restore();
}

function drawPreview(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const preview = state.preview;
  if (!preview) return;
  const { view } = state;
  if (preview.kind === 'line') {
    drawLine(ctx, view, preview.start, preview.end, {
      stroke: COLORS.object,
      lineWidth: 1.8,
      dash: [6, 4],
      alpha: 0.95,
    });
    drawHandle(ctx, slideToScreen(view, preview.start), '#ffffff', COLORS.object, 3.5);
    drawHandle(ctx, slideToScreen(view, preview.end), '#ffffff', COLORS.object, 3.5);
  } else if (preview.kind === 'circle') {
    const center = slideToScreen(view, preview.center);
    const edge = slideToScreen(view, {
      x: preview.center.x + preview.radius,
      y: preview.center.y,
    });
    ctx.save();
    ctx.setLineDash([5, 4]);
    ctx.strokeStyle = COLORS.object;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(center.x, center.y, Math.max(edge.x - center.x, 0.01), 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([2, 4]);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.5)';
    ctx.beginPath();
    ctx.moveTo(center.x, center.y);
    ctx.lineTo(edge.x, edge.y);
    ctx.stroke();
    ctx.restore();
    drawHandle(ctx, center, '#ffffff', COLORS.object, 3.5);
  } else {
    const a = slideToScreen(view, preview.start);
    const b = slideToScreen(view, preview.end);
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const width = Math.abs(b.x - a.x);
    const height = Math.abs(b.y - a.y);
    ctx.save();
    ctx.fillStyle = 'rgba(37, 99, 235, 0.08)';
    ctx.fillRect(x, y, width, height);
    ctx.setLineDash([4, 3]);
    ctx.strokeStyle = 'rgba(37, 99, 235, 0.75)';
    ctx.lineWidth = 1.2;
    ctx.strokeRect(x, y, width, height);
    ctx.restore();
  }
}

/**
 * 按从后到前的顺序绘制：幻灯片、参照圆、图形、吸附点、选择态、预览、吸附高亮。
 * ctx 应已经按 devicePixelRatio 设置好变换，绘制单位为 CSS 像素。
 */
export function renderScene(ctx: CanvasRenderingContext2D, state: RenderState): void {
  const { view, store } = state;
  ctx.clearRect(0, 0, view.width, view.height);

  const rect = {
    x: view.offsetX,
    y: view.offsetY,
    width: view.slideWidth * view.scale,
    height: view.slideHeight * view.scale,
  };

  ctx.save();
  ctx.shadowColor = 'rgba(15, 23, 42, 0.18)';
  ctx.shadowBlur = 16;
  ctx.shadowOffsetY = 5;
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(rect.x, rect.y, rect.width, rect.height);
  ctx.restore();

  ctx.save();
  ctx.strokeStyle = COLORS.slideBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(rect.x + 0.5, rect.y + 0.5, rect.width - 1, rect.height - 1);
  ctx.restore();

  for (const reference of store.references) {
    drawEllipse(ctx, view, reference, {
      stroke: COLORS.reference,
      lineWidth: 1.2,
      dash: [5, 4],
      alpha: 0.95,
    });
  }

  drawObjects(ctx, state);
  drawSnapMarkers(ctx, state);
  drawSelection(ctx, state);
  drawPreview(ctx, state);
  drawSnapHighlight(ctx, state);
}
