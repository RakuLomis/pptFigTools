import {
  boundsContains,
  hitTestObject,
  objectBounds,
  translateObject,
} from '../core/geometry';
import type {
  Bounds,
  Circle,
  Point,
  ReferenceCircle,
  SceneObject,
} from '../core/types';

export interface SceneLoadPayload {
  slideId?: string;
  slideTitle?: string;
  slideWidth: number;
  slideHeight: number;
  references: ReferenceCircle[];
  objects: SceneObject[];
  links: Record<string, string>;
}

const MAX_HISTORY = 100;

function cloneObject(object: SceneObject): SceneObject {
  if (object.kind === 'circle') return { ...object };
  return { ...object, start: { ...object.start }, end: { ...object.end } };
}

export function cloneObjects(objects: SceneObject[]): SceneObject[] {
  return objects.map(cloneObject);
}

function sameObjects(a: SceneObject[], b: SceneObject[]): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

/**
 * 画板的纯状态容器：图形、参照圆、选择集与撤销/重做。
 * 不访问 DOM 或 WPS API，方便单元测试。
 */
export class SceneStore {
  slideId = '';
  slideTitle = '';
  slideWidth = 960;
  slideHeight = 540;
  references: ReferenceCircle[] = [];
  objects: SceneObject[] = [];
  /** 对象 ID -> 幻灯片形状 ID。用于把画板编辑同步回已插入的形状。 */
  links: Record<string, string> = {};
  /** 最近一次从幻灯片加载/成功应用时的图形快照，用于判断是否有未同步修改。 */
  syncedSnapshot: SceneObject[] = [];
  selection = new Set<string>();

  private undoStack: SceneObject[][] = [];
  private redoStack: SceneObject[][] = [];
  private transactionBefore: SceneObject[] | null = null;

  load(payload: SceneLoadPayload): void {
    this.slideId = payload.slideId ?? '';
    this.slideTitle = payload.slideTitle ?? '';
    this.slideWidth = payload.slideWidth;
    this.slideHeight = payload.slideHeight;
    this.references = payload.references.map((circle) => ({ ...circle }));
    this.objects = cloneObjects(payload.objects);
    this.links = { ...payload.links };
    this.syncedSnapshot = cloneObjects(payload.objects);
    this.selection.clear();
    this.undoStack = [];
    this.redoStack = [];
    this.transactionBefore = null;
  }

  get circlesForSnap(): Array<Pick<Circle, 'id' | 'cx' | 'cy' | 'rx' | 'ry' | 'rotationDeg'>> {
    return [
      ...this.objects
        .filter((object): object is Circle => object.kind === 'circle')
        .map(({ id, cx, cy, rx, ry, rotationDeg }) => ({ id, cx, cy, rx, ry, rotationDeg })),
      ...this.references.map(({ id, cx, cy, rx, ry, rotationDeg }) => ({
        id,
        cx,
        cy,
        rx,
        ry,
        rotationDeg,
      })),
    ];
  }

  getObject(id: string): SceneObject | undefined {
    return this.objects.find((object) => object.id === id);
  }

  getSelectedObjects(): SceneObject[] {
    return this.objects.filter((object) => this.selection.has(object.id));
  }

  get hasSelection(): boolean {
    return this.selection.size > 0;
  }

  get canUndo(): boolean {
    return this.undoStack.length > 0;
  }

  get canRedo(): boolean {
    return this.redoStack.length > 0;
  }

  get selectionCount(): number {
    return this.selection.size;
  }

  /** 尚未写入幻灯片的图形 + 已在幻灯片中但画板已删除的形状数量。 */
  get unsyncedCount(): number {
    const syncedById = new Map(this.syncedSnapshot.map((object) => [object.id, object]));
    const currentIds = new Set<string>();
    let count = 0;
    for (const object of this.objects) {
      currentIds.add(object.id);
      const synced = syncedById.get(object.id);
      if (
        !this.links[object.id] ||
        !synced ||
        JSON.stringify(object) !== JSON.stringify(synced)
      ) {
        count += 1;
      }
    }
    for (const object of this.syncedSnapshot) {
      if (!currentIds.has(object.id)) count += 1;
    }
    return count;
  }

  /** 一次完整同步成功后调用。 */
  markSynced(): void {
    this.syncedSnapshot = cloneObjects(this.objects);
  }

  snapshot(): SceneObject[] {
    return cloneObjects(this.objects);
  }

  /**
   * 开始一次连续操作（拖动、调整端点等）。返回操作前的快照。
   * 调用方可在 pointermove 中直接修改 this.objects，最后 commit/cancel。
   */
  beginTransaction(): SceneObject[] {
    if (this.transactionBefore) {
      throw new Error('A transaction is already in progress.');
    }
    const before = cloneObjects(this.objects);
    this.transactionBefore = before;
    return cloneObjects(before);
  }

  get inTransaction(): boolean {
    return this.transactionBefore !== null;
  }

  commitTransaction(): boolean {
    if (!this.transactionBefore) return false;
    const before = this.transactionBefore;
    this.transactionBefore = null;
    if (sameObjects(before, this.objects)) return false;
    this.pushUndo(before);
    this.pruneSelection();
    return true;
  }

  cancelTransaction(): void {
    if (!this.transactionBefore) return;
    this.objects = this.transactionBefore;
    this.transactionBefore = null;
    this.pruneSelection();
  }

  /** 执行一次可撤销的修改。mutator 应直接修改 this.objects。 */
  change(mutator: () => void): boolean {
    if (this.transactionBefore) {
      throw new Error('Cannot call change() while a transaction is in progress.');
    }
    const before = cloneObjects(this.objects);
    mutator();
    if (sameObjects(before, this.objects)) {
      this.pruneSelection();
      return false;
    }
    this.pushUndo(before);
    this.pruneSelection();
    return true;
  }

  addObject(object: SceneObject, select = true): void {
    this.change(() => {
      this.objects.push(cloneObject(object));
      if (select) {
        this.selection = new Set([object.id]);
      }
    });
  }

  removeSelected(): SceneObject[] {
    const removed = this.getSelectedObjects();
    if (removed.length === 0) return [];
    this.change(() => {
      this.objects = this.objects.filter((object) => !this.selection.has(object.id));
      this.selection.clear();
    });
    return removed;
  }

  updateLineEndpoint(lineId: string, end: 'start' | 'end', point: Point): void {
    const line = this.getObject(lineId);
    if (!line || line.kind !== 'line') return;
    line[end] = { x: point.x, y: point.y };
  }

  translateSelected(dx: number, dy: number): void {
    for (let i = 0; i < this.objects.length; i += 1) {
      if (this.selection.has(this.objects[i].id)) {
        this.objects[i] = translateObject(this.objects[i], dx, dy);
      }
    }
  }

  undo(): boolean {
    return this.stepHistory(this.undoStack, this.redoStack);
  }

  redo(): boolean {
    return this.stepHistory(this.redoStack, this.undoStack);
  }

  hitTest(point: Point, tolerance: number): SceneObject | undefined {
    for (let i = this.objects.length - 1; i >= 0; i -= 1) {
      const object = this.objects[i];
      if (hitTestObject(object, point, tolerance)) return object;
    }
    return undefined;
  }

  /** 在已选线段中查找屏幕容差内最近的端点手柄。 */
  findEndpointHandle(point: Point, tolerance: number): {
    lineId: string;
    end: 'start' | 'end';
    point: Point;
    distance: number;
  } | null {
    let best: {
      lineId: string;
      end: 'start' | 'end';
      point: Point;
      distance: number;
    } | null = null;
    for (const object of this.objects) {
      if (object.kind !== 'line' || !this.selection.has(object.id)) continue;
      for (const end of ['start', 'end'] as const) {
        const distance = Math.hypot(point.x - object[end].x, point.y - object[end].y);
        if (distance <= tolerance && (!best || distance < best.distance)) {
          best = { lineId: object.id, end, point: object[end], distance };
        }
      }
    }
    return best;
  }

  selectOnly(id: string): void {
    this.selection = new Set([id]);
  }

  toggleSelection(id: string): void {
    if (this.selection.has(id)) this.selection.delete(id);
    else this.selection.add(id);
  }

  setSelection(ids: Iterable<string>, additive = false): void {
    const next = additive ? new Set(this.selection) : new Set<string>();
    for (const id of ids) next.add(id);
    this.selection = next;
    this.pruneSelection();
  }

  clearSelection(): void {
    this.selection.clear();
  }

  selectAll(): void {
    this.selection = new Set(this.objects.map((object) => object.id));
  }

  selectWithinBounds(bounds: Bounds, additive = false): void {
    const ids = this.objects
      .filter((object) => boundsContains(bounds, objectBounds(object)))
      .map((object) => object.id);
    this.setSelection(ids, additive);
  }

  private pushUndo(snapshot: SceneObject[]): void {
    this.undoStack.push(snapshot);
    if (this.undoStack.length > MAX_HISTORY) this.undoStack.shift();
    this.redoStack = [];
  }

  private stepHistory(from: SceneObject[][], to: SceneObject[][]): boolean {
    if (this.transactionBefore) return false;
    const previous = from.pop();
    if (!previous) return false;
    to.push(cloneObjects(this.objects));
    this.objects = previous;
    this.pruneSelection();
    return true;
  }

  private pruneSelection(): void {
    const ids = new Set(this.objects.map((object) => object.id));
    for (const id of [...this.selection]) {
      if (!ids.has(id)) this.selection.delete(id);
    }
  }
}
