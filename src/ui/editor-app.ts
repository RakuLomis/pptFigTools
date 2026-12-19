import type { Circle, Line, Point, SceneObject, SnapHit } from '../core/types';
import { clamp, distance, normalizeBounds, translateObject } from '../core/geometry';
import { describeSnapTarget, findNearestSnapOnCircles } from '../core/snap';
import { SceneStore } from '../editor/scene-store';
import { createHost } from '../hosts';
import type { HostAdapter } from '../hosts/types';
import { renderScene, type PreviewState } from './canvas-renderer';
import { computeViewport, screenToSlide, type Viewport } from './viewport';
import { devReport } from '../dev/report';

type Tool = 'select' | 'line' | 'circle';

interface Settings {
  showSnapPoints: boolean;
  snapRadiusPx: number;
  startAngleDeg: number;
}

type DragState =
  | {
      kind: 'draw-line';
      pointerId: number;
      start: Point;
      end: Point;
      startHit: SnapHit | null;
      endHit: SnapHit | null;
    }
  | {
      kind: 'draw-circle';
      pointerId: number;
      center: Point;
      edge: Point;
    }
  | {
      kind: 'marquee';
      pointerId: number;
      start: Point;
      end: Point;
      baseSelection: Set<string>;
      additive: boolean;
    }
  | {
      kind: 'move';
      pointerId: number;
      origin: Point;
      originals: Map<string, SceneObject>;
    }
  | {
      kind: 'endpoint';
      pointerId: number;
      lineId: string;
      end: 'start' | 'end';
    };

interface EditorElements {
  canvas: HTMLCanvasElement;
  canvasWrap: HTMLDivElement;
  slideSubtitle: HTMLParagraphElement;
  mockBanner: HTMLDivElement;
  blocker: HTMLDivElement;
  blockerText: HTMLParagraphElement;
  hintText: HTMLSpanElement;
  selectionText: HTMLSpanElement;
  syncDot: HTMLSpanElement;
  syncText: HTMLSpanElement;
  applyBtn: HTMLButtonElement;
  refreshBtn: HTMLButtonElement;
  retryBtn: HTMLButtonElement;
  undoBtn: HTMLButtonElement;
  redoBtn: HTMLButtonElement;
  deleteBtn: HTMLButtonElement;
  showPoints: HTMLInputElement;
  tolerance: HTMLInputElement;
  toleranceValue: HTMLElement;
  phase: HTMLSelectElement;
  toast: HTMLDivElement;
  toolButtons: HTMLButtonElement[];
}

const SETTINGS_KEY = 'pptFigTools.settings.v1';
const DEFAULT_SETTINGS: Settings = {
  showSnapPoints: true,
  snapRadiusPx: 12,
  startAngleDeg: 0,
};
const OBJECT_HIT_PX = 6;
const HANDLE_HIT_PX = 10;
const MIN_LINE_LENGTH = 1;
const MIN_CIRCLE_RADIUS = 1;

const ICONS = {
  select:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 3.5l13 7.2-5.7 1.4-2.5 6.1z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg>',
  line:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 19L19 5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><circle cx="5" cy="19" r="2.2" fill="#fff" stroke="currentColor" stroke-width="1.6"/><circle cx="19" cy="5" r="2.2" fill="#fff" stroke="currentColor" stroke-width="1.6"/></svg>',
  circle:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="7.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/></svg>',
  undo:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7H5V3M5 7a8 8 0 1 1-1.2 8.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  redo:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M15 7h4V3M19 7a8 8 0 1 0 1.2 8.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  delete:
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 7h14M10 7V4.5h4V7M7 7l.8 12h8.4L17 7M10 10.5v5M14 10.5v5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>',
};

function template(): string {
  return `
    <div class="app">
      <header class="topbar">
        <div class="brand">
          <img class="brand-icon" src="./images/icon.svg" alt="" />
          <div class="brand-text">
            <h1>图元吸附画板</h1>
            <p id="slide-subtitle">正在读取幻灯片…</p>
          </div>
        </div>
        <button id="refresh-btn" class="ghost-btn" type="button" title="重新读取当前幻灯片">刷新</button>
      </header>

      <div id="mock-banner" class="banner" hidden>
        预览模式：当前未连接 WPS，使用示例圆演示吸附。点击“应用到幻灯片”只会更新本页面的模拟画布。
      </div>

      <div class="toolbar" role="toolbar" aria-label="画板工具">
        <button class="tool-btn" data-tool="select" type="button" title="选择、移动、框选 (V)" aria-pressed="false">
          ${ICONS.select}<span>选择</span>
        </button>
        <button class="tool-btn" data-tool="line" type="button" title="画线段 (L)" aria-pressed="false">
          ${ICONS.line}<span>画线</span>
        </button>
        <button class="tool-btn" data-tool="circle" type="button" title="画圆 (C)" aria-pressed="false">
          ${ICONS.circle}<span>画圆</span>
        </button>
        <span class="toolbar-spacer"></span>
        <button id="undo-btn" class="icon-btn" type="button" title="撤销 (Ctrl+Z)" aria-label="撤销">${ICONS.undo}</button>
        <button id="redo-btn" class="icon-btn" type="button" title="重做 (Ctrl+Y)" aria-label="重做">${ICONS.redo}</button>
        <button id="delete-btn" class="icon-btn" type="button" title="删除选中图形 (Delete)" aria-label="删除选中图形">${ICONS.delete}</button>
      </div>

      <div class="canvas-wrap" id="canvas-wrap">
        <canvas id="canvas" tabindex="0" aria-label="图元吸附画板"></canvas>
        <div id="canvas-blocker" class="canvas-blocker" hidden>
          <strong>无法读取当前幻灯片</strong>
          <p id="blocker-text"></p>
          <button id="retry-btn" class="ghost-btn" type="button">重试</button>
        </div>
      </div>

      <div class="statusbar">
        <span id="hint-text" class="hint-text">正在加载…</span>
        <span id="selection-text" class="selection-text"></span>
      </div>

      <details class="settings">
        <summary>设置与操作提示</summary>
        <div class="settings-body">
          <label class="check-row">
            <input id="show-points" type="checkbox" checked />
            <span>显示圆心与圆周 12 等分点</span>
          </label>
          <label class="range-row">
            <span>吸附范围 <b id="tolerance-value">12 px</b></span>
            <input id="tolerance" type="range" min="6" max="24" step="1" value="12" />
          </label>
          <label class="select-row">
            <span>圆周第 1 点</span>
            <select id="phase">
              <option value="0">12 点方向</option>
              <option value="90">3 点方向</option>
            </select>
          </label>
          <p class="help">
            画线：按住从起点拖到终点，端点靠近圆心或圆周点时自动吸附。<br />
            框选：在“选择”工具下从空白处拖动，可一次选中多个圆和线段。<br />
            移动：拖动选中的图形；拖动线段的端点手柄可重新吸附。<br />
            按住 Alt 临时关闭吸附。
          </p>
        </div>
      </details>

      <footer class="actionbar">
        <div class="sync-info">
          <span id="sync-dot" class="sync-dot"></span>
          <span id="sync-text">读取中…</span>
        </div>
        <button id="apply-btn" class="primary-btn" type="button" disabled>应用到幻灯片</button>
      </footer>

      <div id="toast" class="toast" role="status" aria-live="polite"></div>
    </div>
  `;
}

function getElement<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector);
  if (!element) throw new Error(`Missing element: ${selector}`);
  return element;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function loadSettings(): Settings {
  try {
    const raw = window.localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<Settings> | null;
    if (!parsed || typeof parsed !== 'object') return { ...DEFAULT_SETTINGS };
    return {
      showSnapPoints:
        typeof parsed.showSnapPoints === 'boolean'
          ? parsed.showSnapPoints
          : DEFAULT_SETTINGS.showSnapPoints,
      snapRadiusPx:
        typeof parsed.snapRadiusPx === 'number' && Number.isFinite(parsed.snapRadiusPx)
          ? Math.min(24, Math.max(6, Math.round(parsed.snapRadiusPx)))
          : DEFAULT_SETTINGS.snapRadiusPx,
      startAngleDeg: parsed.startAngleDeg === 90 ? 90 : 0,
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

function saveSettings(settings: Settings): void {
  try {
    window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // 某些 WPS 环境/隐私设置可能禁用 localStorage，设置仍保留在当前页面。
  }
}

function makeObjectId(prefix: 'line' | 'circle'): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return `${prefix}-${crypto.randomUUID()}`;
    }
  } catch {
    // 继续使用时间戳回退。
  }
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.tagName === 'INPUT' ||
    target.tagName === 'SELECT' ||
    target.tagName === 'TEXTAREA' ||
    target.isContentEditable
  );
}

export class EditorApp {
  private readonly root: HTMLElement;
  private readonly host: HostAdapter;
  private readonly store = new SceneStore();
  private settings: Settings = loadSettings();
  private tool: Tool = 'line';
  private hostError: string | null = null;
  private view: Viewport = computeViewport(320, 220, 960, 540);
  private dpr = 1;
  private drag: DragState | null = null;
  private preview: PreviewState = null;
  private activeSnap: SnapHit | null = null;
  private renderQueued = false;
  private resizeObserver: ResizeObserver | null = null;
  private toastTimer: number | null = null;
  private elements!: EditorElements;

  constructor(root: HTMLElement) {
    this.root = root;
    this.host = createHost();
  }

  start(): void {
    this.root.innerHTML = template();
    this.elements = this.queryElements();
    this.applySettingsToControls();
    this.bindEvents();
    this.resizeCanvas();
    this.loadFromHost();
  }

  private queryElements(): EditorElements {
    const root = this.root;
    return {
      canvas: getElement<HTMLCanvasElement>(root, '#canvas'),
      canvasWrap: getElement<HTMLDivElement>(root, '#canvas-wrap'),
      slideSubtitle: getElement<HTMLParagraphElement>(root, '#slide-subtitle'),
      mockBanner: getElement<HTMLDivElement>(root, '#mock-banner'),
      blocker: getElement<HTMLDivElement>(root, '#canvas-blocker'),
      blockerText: getElement<HTMLParagraphElement>(root, '#blocker-text'),
      hintText: getElement<HTMLSpanElement>(root, '#hint-text'),
      selectionText: getElement<HTMLSpanElement>(root, '#selection-text'),
      syncDot: getElement<HTMLSpanElement>(root, '#sync-dot'),
      syncText: getElement<HTMLSpanElement>(root, '#sync-text'),
      applyBtn: getElement<HTMLButtonElement>(root, '#apply-btn'),
      refreshBtn: getElement<HTMLButtonElement>(root, '#refresh-btn'),
      retryBtn: getElement<HTMLButtonElement>(root, '#retry-btn'),
      undoBtn: getElement<HTMLButtonElement>(root, '#undo-btn'),
      redoBtn: getElement<HTMLButtonElement>(root, '#redo-btn'),
      deleteBtn: getElement<HTMLButtonElement>(root, '#delete-btn'),
      showPoints: getElement<HTMLInputElement>(root, '#show-points'),
      tolerance: getElement<HTMLInputElement>(root, '#tolerance'),
      toleranceValue: getElement<HTMLElement>(root, '#tolerance-value'),
      phase: getElement<HTMLSelectElement>(root, '#phase'),
      toast: getElement<HTMLDivElement>(root, '#toast'),
      toolButtons: Array.from(root.querySelectorAll<HTMLButtonElement>('.tool-btn')),
    };
  }

  private applySettingsToControls(): void {
    this.elements.showPoints.checked = this.settings.showSnapPoints;
    this.elements.tolerance.value = String(this.settings.snapRadiusPx);
    this.elements.toleranceValue.textContent = `${this.settings.snapRadiusPx} px`;
    this.elements.phase.value = String(this.settings.startAngleDeg);
  }

  private bindEvents(): void {
    for (const button of this.elements.toolButtons) {
      button.addEventListener('click', () => {
        const tool = button.dataset.tool;
        if (tool === 'select' || tool === 'line' || tool === 'circle') this.setTool(tool);
      });
    }
    this.elements.undoBtn.addEventListener('click', () => this.undo());
    this.elements.redoBtn.addEventListener('click', () => this.redo());
    this.elements.deleteBtn.addEventListener('click', () => this.deleteSelection());
    this.elements.applyBtn.addEventListener('click', () => this.applyToSlide());
    this.elements.refreshBtn.addEventListener('click', () => this.refresh());
    this.elements.retryBtn.addEventListener('click', () => this.loadFromHost());

    this.elements.showPoints.addEventListener('change', () => {
      this.settings.showSnapPoints = this.elements.showPoints.checked;
      this.onSettingsChanged();
    });
    this.elements.tolerance.addEventListener('input', () => {
      const value = Number(this.elements.tolerance.value);
      this.settings.snapRadiusPx = Number.isFinite(value)
        ? Math.min(24, Math.max(6, Math.round(value)))
        : DEFAULT_SETTINGS.snapRadiusPx;
      this.elements.toleranceValue.textContent = `${this.settings.snapRadiusPx} px`;
      this.onSettingsChanged();
    });
    this.elements.phase.addEventListener('change', () => {
      this.settings.startAngleDeg = this.elements.phase.value === '90' ? 90 : 0;
      this.onSettingsChanged();
    });

    const canvas = this.elements.canvas;
    canvas.addEventListener('pointerdown', (event) => this.onPointerDown(event));
    canvas.addEventListener('pointermove', (event) => this.onPointerMove(event));
    canvas.addEventListener('pointerup', (event) => this.onPointerUp(event, false));
    canvas.addEventListener('pointercancel', (event) => this.onPointerUp(event, true));
    canvas.addEventListener('pointerleave', () => {
      if (!this.drag) this.updateCursor();
    });
    window.addEventListener('keydown', (event) => this.onKeyDown(event));
    window.addEventListener('blur', () => this.cancelDrag());
    window.addEventListener('resize', () => this.resizeCanvas());
    if (typeof ResizeObserver !== 'undefined') {
      this.resizeObserver = new ResizeObserver(() => this.resizeCanvas());
      this.resizeObserver.observe(this.elements.canvasWrap);
    }
  }

  private onSettingsChanged(): void {
    saveSettings(this.settings);
    this.updateHint();
    this.requestRender();
  }

  private loadFromHost(): void {
    try {
      const data = this.host.loadSlide();
      this.store.load(data);
      this.hostError = null;
      this.drag = null;
      this.preview = null;
      this.activeSnap = null;
      this.resizeCanvas();
      this.updateUi();
      devReport('editor-loaded', {
        host: this.host.kind,
        slideTitle: this.store.slideTitle,
        slideId: this.store.slideId,
        objects: this.store.objects.length,
        references: this.store.references.length,
        links: Object.keys(this.store.links).length,
        canvasWidth: Math.round(this.view.width),
        canvasHeight: Math.round(this.view.height),
        scale: Number(this.view.scale.toFixed(4)),
      });
    } catch (error) {
      this.hostError = errorMessage(error);
      if (this.drag) {
        if (this.drag.kind === 'move' || this.drag.kind === 'endpoint') {
          this.store.cancelTransaction();
        }
      }
      this.drag = null;
      this.preview = null;
      this.activeSnap = null;
      this.updateUi();
      devReport('editor-load-failed', { host: this.host.kind, error: this.hostError });
    }
  }

  private refresh(): void {
    if (this.drag) return;
    if (!this.hostError && this.store.unsyncedCount > 0) {
      const proceed = window.confirm(
        `画板有 ${this.store.unsyncedCount} 项修改尚未同步到幻灯片。\n刷新会丢弃这些修改，是否继续？`,
      );
      if (!proceed) return;
    }
    this.loadFromHost();
    if (!this.hostError) this.showToast('已重新读取当前幻灯片');
  }

  private applyToSlide(): void {
    if (this.hostError || this.drag) return;
    if (this.store.unsyncedCount === 0) {
      this.showToast('画板已与幻灯片同步');
      return;
    }
    try {
      const result = this.host.applyScene(
        this.store.objects,
        this.store.links,
        this.store.slideId,
      );
      this.store.links = { ...result.links };
      if (result.errors.length === 0) {
        this.store.markSynced();
        this.showToast(
          `已应用到幻灯片：新建 ${result.created}，更新 ${result.updated}，删除 ${result.deleted}`,
        );
      } else {
        this.showToast(
          `同步未完全成功（${result.errors.length} 项失败）：${result.errors[0]}`,
          'error',
        );
      }
      devReport('editor-applied', {
        host: this.host.kind,
        created: result.created,
        updated: result.updated,
        deleted: result.deleted,
        errors: result.errors.length,
        errorSample: result.errors[0] ?? '',
        unsynced: this.store.unsyncedCount,
      });
    } catch (error) {
      this.showToast(`同步失败：${errorMessage(error)}`, 'error');
      devReport('editor-apply-failed', {
        host: this.host.kind,
        error: errorMessage(error),
      });
    }
    this.updateUi();
  }

  private setTool(tool: Tool): void {
    if (this.hostError || this.drag) return;
    this.tool = tool;
    this.activeSnap = null;
    this.preview = null;
    this.updateUi();
  }

  private undo(): void {
    if (this.hostError || this.drag) return;
    if (!this.store.undo()) return;
    this.activeSnap = null;
    this.preview = null;
    this.updateUi();
  }

  private redo(): void {
    if (this.hostError || this.drag) return;
    if (!this.store.redo()) return;
    this.activeSnap = null;
    this.preview = null;
    this.updateUi();
  }

  private deleteSelection(): void {
    if (this.hostError || this.drag || this.store.selectionCount === 0) return;
    const removed = this.store.removeSelected();
    if (removed.length === 0) return;
    if (removed.some((object) => this.store.links[object.id])) {
      this.showToast('已从画板移除；应用到幻灯片后会同步删除对应形状');
    }
    this.activeSnap = null;
    this.preview = null;
    this.updateUi();
  }

  private cancelDrag(): void {
    const drag = this.drag;
    if (!drag) return;
    if (drag.kind === 'move' || drag.kind === 'endpoint') {
      this.store.cancelTransaction();
    } else if (drag.kind === 'marquee') {
      this.store.selection = new Set(drag.baseSelection);
    }
    this.drag = null;
    this.preview = null;
    this.activeSnap = null;
    this.updateUi();
  }

  private resolveSnap(raw: Point, altKey: boolean): { point: Point; hit: SnapHit | null } {
    if (altKey || this.store.circlesForSnap.length === 0) {
      return { point: { ...raw }, hit: null };
    }
    const hit = findNearestSnapOnCircles(
      raw,
      this.store.circlesForSnap,
      this.settings.snapRadiusPx / Math.max(this.view.scale, 1e-6),
      { startAngleDeg: this.settings.startAngleDeg },
    );
    if (!hit) return { point: { ...raw }, hit: null };
    return { point: { x: hit.target.x, y: hit.target.y }, hit };
  }

  private clampPointToSlide(point: Point): Point {
    return {
      x: clamp(point.x, 0, this.store.slideWidth),
      y: clamp(point.y, 0, this.store.slideHeight),
    };
  }

  private isInsideSlide(point: Point): boolean {
    return (
      point.x >= 0 &&
      point.x <= this.store.slideWidth &&
      point.y >= 0 &&
      point.y <= this.store.slideHeight
    );
  }

  private eventPoint(event: PointerEvent | MouseEvent): Point {
    const rect = this.elements.canvas.getBoundingClientRect();
    return screenToSlide(this.view, {
      x: event.clientX - rect.left,
      y: event.clientY - rect.top,
    });
  }

  private beginCapture(event: PointerEvent): void {
    try {
      this.elements.canvas.setPointerCapture(event.pointerId);
    } catch {
      // 某些触控/旧 WebView 可能不支持指针捕获，仍可依赖 canvas 内的移动事件。
    }
  }

  private endCapture(event: PointerEvent): void {
    try {
      if (this.elements.canvas.hasPointerCapture(event.pointerId)) {
        this.elements.canvas.releasePointerCapture(event.pointerId);
      }
    } catch {
      // 忽略指针捕获释放错误。
    }
  }

  private onPointerDown(event: PointerEvent): void {
    if (event.pointerType === 'mouse' && event.button !== 0) return;
    if (this.hostError || this.drag) return;
    const point = this.eventPoint(event);

    if (this.tool === 'select') {
      this.beginSelectGesture(event, point);
      return;
    }

    if (!this.isInsideSlide(point)) return;
    this.store.clearSelection();
    this.activeSnap = null;
    this.elements.canvas.focus({ preventScroll: true });

    if (this.tool === 'line') {
      const raw = this.clampPointToSlide(point);
      const resolved = this.resolveSnap(raw, event.altKey);
      this.drag = {
        kind: 'draw-line',
        pointerId: event.pointerId,
        start: resolved.point,
        end: resolved.point,
        startHit: resolved.hit,
        endHit: null,
      };
      this.activeSnap = resolved.hit;
      this.preview = { kind: 'line', start: resolved.point, end: resolved.point };
    } else {
      const raw = this.clampPointToSlide(point);
      this.drag = {
        kind: 'draw-circle',
        pointerId: event.pointerId,
        center: raw,
        edge: raw,
      };
      this.preview = { kind: 'circle', center: raw, radius: 0 };
    }

    this.beginCapture(event);
    event.preventDefault();
    this.updateUi();
  }

  private beginSelectGesture(event: PointerEvent, point: Point): void {
    const scale = Math.max(this.view.scale, 1e-6);
    const handle = this.store.findEndpointHandle(point, HANDLE_HIT_PX / scale);
    if (handle) {
      this.store.beginTransaction();
      this.drag = {
        kind: 'endpoint',
        pointerId: event.pointerId,
        lineId: handle.lineId,
        end: handle.end,
      };
      this.activeSnap = null;
      this.preview = null;
      this.beginCapture(event);
      event.preventDefault();
      this.elements.canvas.focus({ preventScroll: true });
      this.updateUi();
      return;
    }

    const hit = this.store.hitTest(point, OBJECT_HIT_PX / scale);
    if (hit) {
      if (event.shiftKey) {
        this.store.toggleSelection(hit.id);
        this.updateUi();
        return;
      }
      if (!this.store.selection.has(hit.id)) {
        this.store.selectOnly(hit.id);
      }
      const before = this.store.beginTransaction();
      const originals = new Map<string, SceneObject>();
      for (const object of before) {
        if (this.store.selection.has(object.id)) originals.set(object.id, object);
      }
      this.drag = {
        kind: 'move',
        pointerId: event.pointerId,
        origin: point,
        originals,
      };
      this.activeSnap = null;
      this.preview = null;
      this.beginCapture(event);
      event.preventDefault();
      this.elements.canvas.focus({ preventScroll: true });
      this.updateUi();
      return;
    }

    const baseSelection = new Set(this.store.selection);
    if (!event.shiftKey) this.store.clearSelection();
    this.drag = {
      kind: 'marquee',
      pointerId: event.pointerId,
      start: point,
      end: point,
      baseSelection,
      additive: event.shiftKey,
    };
    this.preview = { kind: 'marquee', start: point, end: point };
    this.activeSnap = null;
    this.beginCapture(event);
    event.preventDefault();
    this.elements.canvas.focus({ preventScroll: true });
    this.updateUi();
  }

  private onPointerMove(event: PointerEvent): void {
    if (this.drag) {
      if (event.pointerId !== this.drag.pointerId) return;
      const drag = this.drag;
      const raw = this.eventPoint(event);

      if (drag.kind === 'draw-line') {
        const resolved = this.resolveSnap(this.clampPointToSlide(raw), event.altKey);
        drag.end = resolved.point;
        drag.endHit = resolved.hit;
        this.activeSnap = resolved.hit ?? drag.startHit;
        this.preview = { kind: 'line', start: drag.start, end: drag.end };
      } else if (drag.kind === 'draw-circle') {
        drag.edge = this.clampPointToSlide(raw);
        this.activeSnap = null;
        this.preview = {
          kind: 'circle',
          center: drag.center,
          radius: distance(drag.center, drag.edge),
        };
      } else if (drag.kind === 'marquee') {
        drag.end = raw;
        this.activeSnap = null;
        this.preview = { kind: 'marquee', start: drag.start, end: drag.end };
      } else if (drag.kind === 'move') {
        const dx = raw.x - drag.origin.x;
        const dy = raw.y - drag.origin.y;
        for (const [id, original] of drag.originals) {
          const index = this.store.objects.findIndex((object) => object.id === id);
          if (index >= 0) {
            this.store.objects[index] = translateObject(original, dx, dy);
          }
        }
        this.activeSnap = null;
        this.preview = null;
      } else {
        const resolved = this.resolveSnap(this.clampPointToSlide(raw), event.altKey);
        this.store.updateLineEndpoint(drag.lineId, drag.end, resolved.point);
        this.activeSnap = resolved.hit;
        this.preview = null;
      }

      event.preventDefault();
      this.updateHint();
      this.updateCursor();
      this.requestRender();
      return;
    }

    this.updateCursor(this.eventPoint(event));
  }

  private onPointerUp(event: PointerEvent, isCancel: boolean): void {
    if (!this.drag || event.pointerId !== this.drag.pointerId) return;
    const drag = this.drag;
    this.drag = null;
    this.preview = null;
    this.activeSnap = null;

    if (isCancel) {
      if (drag.kind === 'move' || drag.kind === 'endpoint') {
        this.store.cancelTransaction();
      } else if (drag.kind === 'marquee') {
        this.store.selection = new Set(drag.baseSelection);
      }
    } else if (drag.kind === 'draw-line') {
      if (distance(drag.start, drag.end) >= MIN_LINE_LENGTH) {
        const line: Line = {
          id: makeObjectId('line'),
          kind: 'line',
          start: { ...drag.start },
          end: { ...drag.end },
        };
        this.store.addObject(line);
      }
    } else if (drag.kind === 'draw-circle') {
      const radius = distance(drag.center, drag.edge);
      if (radius >= MIN_CIRCLE_RADIUS) {
        const circle: Circle = {
          id: makeObjectId('circle'),
          kind: 'circle',
          cx: drag.center.x,
          cy: drag.center.y,
          rx: radius,
          ry: radius,
          rotationDeg: 0,
        };
        this.store.addObject(circle);
      }
    } else if (drag.kind === 'move' || drag.kind === 'endpoint') {
      this.store.commitTransaction();
    } else {
      this.store.selectWithinBounds(
        normalizeBounds(drag.start, drag.end),
        drag.additive,
      );
    }

    this.endCapture(event);
    this.updateUi();
  }

  private onKeyDown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      if (this.drag) {
        event.preventDefault();
        this.cancelDrag();
      } else if (!isEditableTarget(event.target) && !this.hostError) {
        this.store.clearSelection();
        this.updateUi();
      }
      return;
    }
    if (isEditableTarget(event.target) || this.hostError) return;

    const key = event.key.toLowerCase();
    const modifier = event.ctrlKey || event.metaKey;
    if (modifier) {
      if (key === 'z') {
        event.preventDefault();
        if (event.shiftKey) this.redo();
        else this.undo();
      } else if (key === 'y') {
        event.preventDefault();
        this.redo();
      } else if (key === 'a') {
        event.preventDefault();
        if (this.drag) return;
        this.store.selectAll();
        this.updateUi();
      }
      return;
    }
    if (event.altKey) return;

    if (key === 'v') {
      event.preventDefault();
      this.setTool('select');
    } else if (key === 'l') {
      event.preventDefault();
      this.setTool('line');
    } else if (key === 'c') {
      event.preventDefault();
      this.setTool('circle');
    } else if (key === 'delete' || key === 'backspace') {
      event.preventDefault();
      this.deleteSelection();
    }
  }

  private updateHint(): void {
    const activeSnap = this.activeSnap;
    let text = '';
    if (this.hostError) {
      text = '无法读取当前幻灯片';
    } else if (activeSnap) {
      const angle = activeSnap.target.angleDeg;
      const base = `已吸附：${describeSnapTarget(activeSnap.target)}`;
      text =
        activeSnap.target.kind === 'perimeter' && angle !== undefined
          ? `${base} · ${Math.round(angle)}°`
          : base;
    } else if (this.drag) {
      if (this.drag.kind === 'draw-line') text = '拖动到终点，端点自动吸附';
      else if (this.drag.kind === 'draw-circle') text = '向外拖动确定半径';
      else if (this.drag.kind === 'marquee') text = '拖动框选多个图形';
      else if (this.drag.kind === 'move') text = `移动 ${this.store.selectionCount} 个图形`;
      else text = '拖动端点重新吸附';
    } else if (this.tool === 'select') {
      text = '拖动图形移动，空白处拖动框选';
    } else if (this.tool === 'line') {
      text = '画线：按住拖动，端点自动吸附';
    } else {
      text = '画圆：从圆心向外拖动';
    }
    this.elements.hintText.textContent = text;
    this.elements.hintText.classList.toggle('is-snap', Boolean(activeSnap));
  }

  private updateCursor(point?: Point): void {
    const canvas = this.elements.canvas;
    if (this.hostError) {
      canvas.style.cursor = 'default';
      return;
    }
    if (this.drag) {
      canvas.style.cursor = this.drag.kind === 'move' ? 'grabbing' : 'crosshair';
      return;
    }
    if (this.tool !== 'select') {
      canvas.style.cursor = 'crosshair';
      return;
    }
    if (point) {
      const scale = Math.max(this.view.scale, 1e-6);
      if (this.store.findEndpointHandle(point, HANDLE_HIT_PX / scale)) {
        canvas.style.cursor = 'crosshair';
        return;
      }
      if (this.store.hitTest(point, OBJECT_HIT_PX / scale)) {
        canvas.style.cursor = 'move';
        return;
      }
    }
    canvas.style.cursor = 'default';
  }

  private updateUi(): void {
    const blocked = Boolean(this.hostError);
    const unsynced = this.store.unsyncedCount;

    for (const button of this.elements.toolButtons) {
      const active = button.dataset.tool === this.tool;
      button.classList.toggle('active', active);
      button.setAttribute('aria-pressed', String(active));
      button.disabled = blocked;
    }

    this.elements.undoBtn.disabled = blocked || !this.store.canUndo;
    this.elements.redoBtn.disabled = blocked || !this.store.canRedo;
    this.elements.deleteBtn.disabled = blocked || this.store.selectionCount === 0;
    this.elements.applyBtn.disabled = blocked || unsynced === 0;
    this.elements.applyBtn.textContent =
      unsynced > 0 ? `应用到幻灯片 (${unsynced})` : '已同步';

    this.elements.blocker.hidden = !blocked;
    this.elements.blockerText.textContent = this.hostError ?? '';
    this.elements.mockBanner.hidden = this.host.kind !== 'mock';

    if (blocked) {
      this.elements.syncText.textContent = '未连接幻灯片';
      this.elements.syncDot.className = 'sync-dot is-error';
      this.elements.slideSubtitle.textContent = '读取失败，请刷新重试';
    } else {
      this.elements.syncText.textContent =
        unsynced > 0 ? `未同步 ${unsynced} 项` : '已与幻灯片同步';
      this.elements.syncDot.className = `sync-dot ${unsynced > 0 ? 'is-dirty' : 'is-synced'}`;
      const parts = [
        this.store.slideTitle || '当前幻灯片',
        `参考圆 ${this.store.references.length}`,
      ];
      if (this.host.kind === 'mock') parts.push('预览');
      this.elements.slideSubtitle.textContent = parts.join(' · ');
    }

    const count = this.store.selectionCount;
    this.elements.selectionText.textContent =
      this.store.objects.length > 0
        ? `图形 ${this.store.objects.length}${count > 0 ? ` · 已选 ${count}` : ''}`
        : '';
    this.updateHint();
    this.updateCursor();
    this.requestRender();
  }

  private resizeCanvas(): void {
    const width = this.elements.canvasWrap.clientWidth;
    const height = this.elements.canvasWrap.clientHeight;
    if (width <= 0 || height <= 0) return;
    this.view = computeViewport(width, height, this.store.slideWidth, this.store.slideHeight, 12);
    const dpr = Math.max(1, window.devicePixelRatio || 1);
    this.dpr = dpr;
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (this.elements.canvas.width !== pixelWidth) this.elements.canvas.width = pixelWidth;
    if (this.elements.canvas.height !== pixelHeight) this.elements.canvas.height = pixelHeight;
    this.requestRender();
  }

  private requestRender(): void {
    if (this.renderQueued) return;
    this.renderQueued = true;
    window.requestAnimationFrame(() => {
      this.renderQueued = false;
      this.render();
    });
  }

  private render(): void {
    const ctx = this.elements.canvas.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    ctx.clearRect(0, 0, this.view.width, this.view.height);
    if (this.hostError) return;
    renderScene(ctx, {
      store: this.store,
      view: this.view,
      showSnapPoints: this.settings.showSnapPoints,
      startAngleDeg: this.settings.startAngleDeg,
      activeSnap: this.activeSnap,
      preview: this.preview,
    });
  }

  private showToast(message: string, kind: 'info' | 'error' = 'info'): void {
    const toast = this.elements.toast;
    toast.textContent = message;
    toast.classList.toggle('is-error', kind === 'error');
    toast.classList.add('show');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      toast.classList.remove('show');
      this.toastTimer = null;
    }, 3600);
  }
}
