import { describe, expect, it } from 'vitest';
import { SceneStore } from '../src/editor/scene-store';
import type { Circle, Line } from '../src/core/types';

const circle: Circle = {
  id: 'c1',
  kind: 'circle',
  cx: 100,
  cy: 100,
  rx: 50,
  ry: 50,
  rotationDeg: 0,
};

const line: Line = {
  id: 'l1',
  kind: 'line',
  start: { x: 150, y: 100 },
  end: { x: 300, y: 200 },
};

function createStore(): SceneStore {
  const store = new SceneStore();
  store.load({
    slideId: '1',
    slideWidth: 960,
    slideHeight: 540,
    references: [{ id: 'ref1', cx: 500, cy: 300, rx: 80, ry: 80, rotationDeg: 0 }],
    objects: [circle, line],
    links: { c1: 'shape-1' },
  });
  return store;
}

describe('SceneStore', () => {
  it('loads objects, references and links', () => {
    const store = createStore();
    expect(store.objects).toHaveLength(2);
    expect(store.references).toHaveLength(1);
    expect(store.links).toEqual({ c1: 'shape-1' });
    expect(store.circlesForSnap.map((item) => item.id)).toEqual(['c1', 'ref1']);
    expect(store.unsyncedCount).toBe(1);
  });

  it('adds and selects objects as an undoable change', () => {
    const store = createStore();
    store.clearSelection();
    const newCircle: Circle = { ...circle, id: 'c2' };
    store.addObject(newCircle);
    expect(store.objects).toHaveLength(3);
    expect(store.selection.has('c2')).toBe(true);
    expect(store.canUndo).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.objects).toHaveLength(2);
    expect(store.canRedo).toBe(true);
    expect(store.redo()).toBe(true);
    expect(store.objects).toHaveLength(3);
  });

  it('removes selected objects and restores them on undo', () => {
    const store = createStore();
    store.selectOnly('l1');
    const removed = store.removeSelected();
    expect(removed.map((object) => object.id)).toEqual(['l1']);
    expect(store.objects.map((object) => object.id)).toEqual(['c1']);
    expect(store.unsyncedCount).toBe(1);
    store.undo();
    expect(store.objects.map((object) => object.id)).toEqual(['c1', 'l1']);
    expect(store.selection.size).toBe(0);
    expect(store.unsyncedCount).toBe(1);
  });

  it('tracks linked shapes when objects are removed and undone', () => {
    const store = createStore();
    store.selectOnly('c1');
    store.removeSelected();
    expect(store.links).toEqual({ c1: 'shape-1' });
    expect(store.unsyncedCount).toBe(2);
    store.undo();
    expect(store.unsyncedCount).toBe(1);
  });

  it('supports transactions for dragging and cancels cleanly', () => {
    const store = createStore();
    store.selectOnly('l1');
    const before = store.beginTransaction();
    store.translateSelected(10, 20);
    expect(store.objects[1]).toMatchObject({
      start: { x: 160, y: 120 },
      end: { x: 310, y: 220 },
    });
    expect(store.commitTransaction()).toBe(true);
    expect(store.canUndo).toBe(true);
    expect(store.undo()).toBe(true);
    expect(store.objects[1]).toEqual(before[1]);

    store.beginTransaction();
    store.translateSelected(100, 100);
    store.cancelTransaction();
    expect(store.objects[1]).toEqual(line);
    expect(store.canRedo).toBe(true);
  });

  it('hit tests from the topmost object and finds selected endpoint handles', () => {
    const store = createStore();
    expect(store.hitTest({ x: 100, y: 50 }, 4)?.id).toBe('c1');
    expect(store.hitTest({ x: 225, y: 150 }, 4)?.id).toBe('l1');
    expect(store.hitTest({ x: 400, y: 400 }, 4)).toBeUndefined();

    expect(store.findEndpointHandle({ x: 150, y: 100 }, 5)).toBeNull();
    store.selectOnly('l1');
    expect(store.findEndpointHandle({ x: 151, y: 101 }, 5)).toMatchObject({
      lineId: 'l1',
      end: 'start',
    });
  });

  it('selects objects fully enclosed by a marquee and supports additive selection', () => {
    const store = createStore();
    store.selectWithinBounds({ minX: 40, minY: 40, maxX: 160, maxY: 160 });
    expect([...store.selection]).toEqual(['c1']);
    store.selectWithinBounds({ minX: 145, minY: 95, maxX: 305, maxY: 205 }, true);
    expect([...store.selection].sort()).toEqual(['c1', 'l1']);
    store.selectWithinBounds({ minX: 0, minY: 0, maxX: 10, maxY: 10 });
    expect(store.selection.size).toBe(0);
  });

  it('does not record empty changes or allow nested transactions', () => {
    const store = createStore();
    expect(store.change(() => undefined)).toBe(false);
    expect(store.canUndo).toBe(false);
    store.beginTransaction();
    expect(() => store.beginTransaction()).toThrow();
    expect(() => store.change(() => undefined)).toThrow();
    store.cancelTransaction();
  });

  it('tracks unsynced geometry changes until markSynced is called', () => {
    const store = createStore();
    store.links.l1 = 'shape-2';
    store.selectOnly('c1');
    store.change(() => {
      store.translateSelected(10, 0);
    });
    expect(store.unsyncedCount).toBe(1);
    store.markSynced();
    expect(store.unsyncedCount).toBe(0);
    expect(store.objects[0]).toMatchObject({ cx: 110 });
    store.undo();
    expect(store.unsyncedCount).toBe(1);
  });
});
