import { describe, expect, it } from 'vitest';
import { WpsHost } from '../src/hosts/wps-host';
import type { Circle, Line, SceneObject } from '../src/core/types';
import { createFakeWps } from './helpers/fake-wps';

const circle: Circle = {
  id: 'obj-circle',
  kind: 'circle',
  cx: 250,
  cy: 150,
  rx: 80,
  ry: 80,
  rotationDeg: 0,
};

const line: Line = {
  id: 'obj-line',
  kind: 'line',
  start: { x: 100, y: 100 },
  end: { x: 300, y: 200 },
};

function addTaggedShape(
  slide: ReturnType<typeof createFakeWps>['slide'],
  kind: 'circle' | 'line',
  id: string,
): void {
  const shape =
    kind === 'circle'
      ? slide.Shapes.AddShape(9, 100, 100, 200, 200)
      : slide.Shapes.AddLine(50, 60, 150, 160);
  shape.Tags.Add('ftOwner', 'pptFigTools');
  shape.Tags.Add('ftType', kind);
  shape.Tags.Add('ftId', id);
  if (kind === 'line') shape.Tags.Add('ftGeom', '50,60,150,160');
}

describe('WpsHost.loadSlide', () => {
  it('reads slide size, oval references, and tagged tool shapes', () => {
    const { app, slide } = createFakeWps();
    const nativeOval = slide.Shapes.AddShape(9, 100, 100, 200, 200);
    nativeOval.Rotation = 15;
    slide.Shapes.AddShape(1, 0, 0, 50, 50); // rectangle, ignored
    slide.Shapes.AddLine(10, 10, 30, 30); // untagged line, ignored
    addTaggedShape(slide, 'circle', 'tool-circle');
    addTaggedShape(slide, 'line', 'tool-line');
    const host = new WpsHost(app);

    const data = host.loadSlide();

    expect(data.host).toBe('wps');
    expect(data.slideId).toBe('256');
    expect(data.slideWidth).toBe(960);
    expect(data.slideHeight).toBe(540);
    expect(data.references).toHaveLength(1);
    expect(data.references[0]).toMatchObject({
      id: `ref-${nativeOval.Id}`,
      cx: 200,
      cy: 200,
      rx: 100,
      ry: 100,
      rotationDeg: 15,
    });
    expect(data.objects).toHaveLength(2);
    expect(data.objects[0]).toMatchObject({
      id: 'tool-circle',
      kind: 'circle',
      cx: 200,
      cy: 200,
      rx: 100,
      ry: 100,
    });
    expect(data.objects[1]).toEqual({
      id: 'tool-line',
      kind: 'line',
      start: { x: 50, y: 60 },
      end: { x: 150, y: 160 },
    });
    expect(data.links).toHaveProperty('tool-circle');
    expect(data.links).toHaveProperty('tool-line');
  });

  it('derives line endpoints from flip flags when the geometry tag is missing', () => {
    const { app, slide } = createFakeWps();
    const shape = slide.Shapes.AddLine(300, 200, 100, 100);
    shape.Tags.Add('ftOwner', 'pptFigTools');
    shape.Tags.Add('ftType', 'line');
    shape.Tags.Add('ftId', 'derived-line');
    const data = new WpsHost(app).loadSlide();
    expect(data.objects[0]).toEqual({
      id: 'derived-line',
      kind: 'line',
      start: { x: 300, y: 200 },
      end: { x: 100, y: 100 },
    });
  });
});

describe('WpsHost.applyScene', () => {
  it('creates circles and lines with metadata and default styles', () => {
    const { app, slide } = createFakeWps();
    const host = new WpsHost(app);

    const result = host.applyScene([circle, line], {}, '256');

    expect(result.created).toBe(2);
    expect(result.deleted).toBe(0);
    expect(result.errors).toEqual([]);
    expect(Object.keys(result.links)).toEqual(['obj-circle', 'obj-line']);
    expect(slide.Shapes.Count).toBe(2);

    const createdCircle = slide.Shapes.Item(1);
    expect(createdCircle).toMatchObject({
      Type: 1,
      AutoShapeType: 9,
      Left: 170,
      Top: 70,
      Width: 160,
      Height: 160,
    });
    expect(createdCircle.Tags.Item('ftType')).toBe('circle');
    expect(createdCircle.Tags.Item('ftId')).toBe('obj-circle');
    expect(createdCircle.Fill.Visible).toBe(0);
    expect(createdCircle.Line.ForeColor.RGB).toBe(37 + 99 * 256 + 235 * 65536);

    const createdLine = slide.Shapes.Item(2);
    expect(createdLine).toMatchObject({
      Type: 9,
      Left: 100,
      Top: 100,
      Width: 200,
      Height: 100,
      HorizontalFlip: false,
      VerticalFlip: false,
    });
    expect(createdLine.Tags.Item('ftGeom')).toBe('100,100,300,200');
  });

  it('updates existing circles and lines in place without losing links', () => {
    const { app, slide } = createFakeWps();
    const host = new WpsHost(app);
    const first = host.applyScene([circle, line], {}, '256');
    const movedCircle = { ...circle, cx: 300, cy: 200, rx: 60, ry: 40 };
    const reversedLine: Line = {
      ...line,
      start: { x: 300, y: 200 },
      end: { x: 100, y: 100 },
    };

    const second = host.applyScene([movedCircle, reversedLine], first.links, '256');

    expect(second.updated).toBe(2);
    expect(second.created).toBe(0);
    expect(second.links).toEqual(first.links);
    expect(slide.Shapes.Count).toBe(2);
    expect(slide.Shapes.Item(1)).toMatchObject({
      Left: 240,
      Top: 160,
      Width: 120,
      Height: 80,
    });
    expect(slide.Shapes.Item(2)).toMatchObject({
      Left: 100,
      Top: 100,
      Width: 200,
      Height: 100,
      HorizontalFlip: true,
      VerticalFlip: true,
      Rotation: 0,
    });
    expect(slide.Shapes.Item(2).Tags.Item('ftGeom')).toBe('300,200,100,100');
  });

  it('handles all four line directions when updating an existing line', () => {
    const { app, slide } = createFakeWps();
    const host = new WpsHost(app);
    const first = host.applyScene([line], {}, '256');
    const cases: Array<{ start: [number, number]; end: [number, number]; h: boolean; v: boolean }> = [
      { start: [300, 100], end: [100, 200], h: true, v: false },
      { start: [100, 200], end: [300, 100], h: false, v: true },
      { start: [300, 200], end: [100, 100], h: true, v: true },
      { start: [100, 100], end: [300, 200], h: false, v: false },
    ];
    let links = first.links;
    for (const item of cases) {
      const updatedLine: Line = {
        ...line,
        start: { x: item.start[0], y: item.start[1] },
        end: { x: item.end[0], y: item.end[1] },
      };
      links = host.applyScene([updatedLine], links, '256').links;
      expect(slide.Shapes.Item(1)).toMatchObject({
        HorizontalFlip: item.h,
        VerticalFlip: item.v,
        Left: 100,
        Top: 100,
        Width: 200,
        Height: 100,
      });
    }
  });

  it('deletes linked shapes whose objects were removed from the canvas', () => {
    const { app, slide } = createFakeWps();
    const host = new WpsHost(app);
    const first = host.applyScene([circle, line], {}, '256');
    const remaining: SceneObject[] = [circle];

    const second = host.applyScene(remaining, first.links, '256');

    expect(second.deleted).toBe(1);
    expect(slide.Shapes.Count).toBe(1);
    expect(slide.Shapes.Item(1).Tags.Item('ftType')).toBe('circle');
    expect(second.links).not.toHaveProperty('obj-line');
  });

  it('recreates a shape when its link points to a missing shape', () => {
    const { app, slide } = createFakeWps();
    const host = new WpsHost(app);
    const result = host.applyScene([circle], { 'obj-circle': 'does-not-exist' }, '256');
    expect(result.created).toBe(1);
    expect(result.updated).toBe(0);
    expect(result.links['obj-circle']).toBeDefined();
    expect(slide.Shapes.Count).toBe(1);
  });

  it('refuses to apply after the active slide changed', () => {
    const { app, presentation, slide } = createFakeWps();
    const host = new WpsHost(app);
    const first = host.applyScene([circle], {}, '256');
    presentation.addSlide();
    const otherSlide = presentation.Slides.Item(2);
    (app.ActiveWindow as { View: { Slide: typeof slide } }).View.Slide = otherSlide;
    expect(() => host.applyScene([circle], first.links, '256')).toThrow(/切换|刷新/);
  });

  it('round-trips applied objects through loadSlide', () => {
    const { app } = createFakeWps();
    const host = new WpsHost(app);
    const first = host.applyScene([circle, line], {}, '256');
    const reloaded = host.loadSlide();
    expect(reloaded.objects).toEqual([circle, line]);
    expect(reloaded.links).toEqual(first.links);
    expect(reloaded.references).toHaveLength(0);
  });
});
