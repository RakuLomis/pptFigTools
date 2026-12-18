import type { Point, ReferenceCircle, SceneObject } from '../core/types';
import type { WpsApplication, WpsShape, WpsSlide } from '../wps/types';
import type { HostAdapter, HostApplyResult, HostSlideData } from './types';

const OWNER = 'pptFigTools';
const TAG_OWNER = 'ftOwner';
const TAG_TYPE = 'ftType';
const TAG_ID = 'ftId';
const TAG_GEOM = 'ftGeom';

const MSO_AUTO_SHAPE = 1;
const MSO_SHAPE_OVAL = 9;
const MSO_FLIP_HORIZONTAL = 0;
const MSO_FLIP_VERTICAL = 1;
const MIN_LINE_SIZE = 0.05;

function readTag(shape: WpsShape, name: string): string {
  try {
    const value = shape.Tags.Item(name);
    return value === null || value === undefined ? '' : String(value);
  } catch {
    return '';
  }
}

function writeTag(shape: WpsShape, name: string, value: string): void {
  try {
    shape.Tags.Delete(name);
  } catch {
    // 标签不存在时 Delete 可能抛错，忽略后直接 Add。
  }
  shape.Tags.Add(name, value);
}

function toBoolean(value: unknown): boolean {
  return Number(value ?? 0) !== 0;
}

function numberOr(value: unknown, fallback = 0): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parsePointList(geom: string): { start: Point; end: Point } | null {
  const values = geom.split(',').map((part) => Number(part.trim()));
  if (values.length !== 4 || values.some((value) => !Number.isFinite(value))) return null;
  return {
    start: { x: values[0], y: values[1] },
    end: { x: values[2], y: values[3] },
  };
}

function lineEndpointsFromShape(shape: WpsShape): { start: Point; end: Point } {
  const left = numberOr(shape.Left);
  const top = numberOr(shape.Top);
  const width = Math.max(numberOr(shape.Width), 0);
  const height = Math.max(numberOr(shape.Height), 0);
  const hFlip = toBoolean(shape.HorizontalFlip);
  const vFlip = toBoolean(shape.VerticalFlip);
  return {
    start: {
      x: hFlip ? left + width : left,
      y: vFlip ? top + height : top,
    },
    end: {
      x: hFlip ? left : left + width,
      y: vFlip ? top : top + height,
    },
  };
}

function isOval(shape: WpsShape): boolean {
  if (shape.Type !== MSO_AUTO_SHAPE) return false;
  try {
    return shape.AutoShapeType === MSO_SHAPE_OVAL;
  } catch {
    return false;
  }
}

function rgb(red: number, green: number, blue: number): number {
  return red + green * 256 + blue * 65536;
}

/**
 * WPS 演示宿主适配器。
 * 使用同步的 WPS JS API，将画板模型读写到当前活动幻灯片。
 */
export class WpsHost implements HostAdapter {
  readonly kind = 'wps' as const;
  private readonly app: WpsApplication;

  constructor(app: WpsApplication) {
    this.app = app;
  }

  loadSlide(): HostSlideData {
    const presentation = this.app.ActivePresentation;
    if (!presentation) throw new Error('当前没有打开的演示文稿。');
    const slide = this.app.ActiveWindow?.View?.Slide;
    if (!slide) throw new Error('请先切换到一张幻灯片。');

    const pageSetup = presentation.PageSetup;
    const slideWidth = numberOr(pageSetup.SlideWidth, 960);
    const slideHeight = numberOr(pageSetup.SlideHeight, 540);
    const references: ReferenceCircle[] = [];
    const objects: SceneObject[] = [];
    const links: Record<string, string> = {};
    const shapes = slide.Shapes;
    const count = numberOr(shapes.Count, 0);

    for (let index = 1; index <= count; index += 1) {
      let shape: WpsShape;
      try {
        shape = shapes.Item(index);
      } catch {
        continue;
      }
      const shapeId = String(shape.Id);
      const owner = readTag(shape, TAG_OWNER);
      const type = readTag(shape, TAG_TYPE);

      if (owner === OWNER && (type === 'circle' || type === 'line')) {
        const id = readTag(shape, TAG_ID) || `shape-${shapeId}`;
        links[id] = shapeId;
        if (type === 'circle') {
          const width = Math.max(numberOr(shape.Width), 0);
          const height = Math.max(numberOr(shape.Height), 0);
          objects.push({
            id,
            kind: 'circle',
            cx: numberOr(shape.Left) + width / 2,
            cy: numberOr(shape.Top) + height / 2,
            rx: width / 2,
            ry: height / 2,
            rotationDeg: numberOr(shape.Rotation),
          });
        } else {
          const endpoints = parsePointList(readTag(shape, TAG_GEOM)) ?? lineEndpointsFromShape(shape);
          objects.push({ id, kind: 'line', start: endpoints.start, end: endpoints.end });
        }
        continue;
      }

      if (isOval(shape)) {
        const width = Math.max(numberOr(shape.Width), 0);
        const height = Math.max(numberOr(shape.Height), 0);
        references.push({
          id: `ref-${shapeId}`,
          shapeId,
          cx: numberOr(shape.Left) + width / 2,
          cy: numberOr(shape.Top) + height / 2,
          rx: width / 2,
          ry: height / 2,
          rotationDeg: numberOr(shape.Rotation),
        });
      }
    }

    return {
      host: 'wps',
      slideId: String(slide.SlideID ?? ''),
      slideTitle: slide.SlideIndex ? `第 ${slide.SlideIndex} 页` : '当前幻灯片',
      presentationName: presentation.Name,
      slideWidth,
      slideHeight,
      references,
      objects,
      links,
    };
  }

  applyScene(
    objects: SceneObject[],
    links: Record<string, string>,
    slideId: string,
  ): HostApplyResult {
    const app = this.app;
    const presentation = app.ActivePresentation;
    if (!presentation) throw new Error('当前没有打开的演示文稿。');
    const slide = app.ActiveWindow?.View?.Slide;
    if (!slide) throw new Error('请先切换到一张幻灯片。');

    const activeId = String(slide.SlideID ?? '');
    if (slideId && activeId && activeId !== slideId) {
      throw new Error('当前幻灯片已切换或刷新。请先点击“刷新”加载新幻灯片后再应用。');
    }

    const nextLinks: Record<string, string> = { ...links };
    const errors: string[] = [];
    let created = 0;
    let updated = 0;
    let deleted = 0;
    const objectIds = new Set(objects.map((object) => object.id));

    const shapeById = new Map<string, WpsShape>();
    try {
      const count = numberOr(slide.Shapes.Count, 0);
      for (let index = 1; index <= count; index += 1) {
        try {
          const shape = slide.Shapes.Item(index);
          shapeById.set(String(shape.Id), shape);
        } catch {
          // 忽略无法读取的临时形状。
        }
      }
    } catch (error) {
      throw new Error(`读取当前幻灯片形状失败：${errorText(error)}`);
    }

    // 先删除画板中已移除、但曾在幻灯片中创建/加载的工具形状。
    for (const objectId of Object.keys(nextLinks)) {
      if (objectIds.has(objectId)) continue;
      const shapeId = nextLinks[objectId];
      const shape = shapeById.get(shapeId);
      if (!shape) {
        delete nextLinks[objectId];
        continue;
      }
      try {
        shape.Delete();
        shapeById.delete(shapeId);
        delete nextLinks[objectId];
        deleted += 1;
      } catch (error) {
        errors.push(`删除形状失败：${errorText(error)}`);
      }
    }

    for (const object of objects) {
      let shape = nextLinks[object.id] ? shapeById.get(nextLinks[object.id]) : undefined;
      if (nextLinks[object.id] && !shape) {
        // 用户在 WPS 中手动删除了形状：清除失效链接，下一轮重新创建。
        delete nextLinks[object.id];
      }

      try {
        if (!shape) {
          shape =
            object.kind === 'circle'
              ? this.createCircle(slide, object)
              : this.createLine(slide, object);
          nextLinks[object.id] = String(shape.Id);
          shapeById.set(String(shape.Id), shape);
          created += 1;
        } else if (object.kind === 'circle') {
          this.updateCircle(shape, object);
          updated += 1;
        } else {
          this.updateLine(shape, object);
          updated += 1;
        }
        this.writeMetadata(shape, object);
      } catch (error) {
        errors.push(`${object.kind === 'circle' ? '圆' : '线段'} "${object.id}" 写入失败：${errorText(error)}`);
      }
    }

    return { links: nextLinks, created, updated, deleted, errors };
  }

  private createCircle(
    slide: WpsSlide,
    object: Extract<SceneObject, { kind: 'circle' }>,
  ): WpsShape {
    const shape = slide.Shapes.AddShape(
      MSO_SHAPE_OVAL,
      object.cx - object.rx,
      object.cy - object.ry,
      Math.max(object.rx * 2, MIN_LINE_SIZE),
      Math.max(object.ry * 2, MIN_LINE_SIZE),
    );
    shape.Rotation = object.rotationDeg;
    shape.Name = `图元吸附-圆-${shortId(object.id)}`;
    this.applyDefaultStyle(shape, true);
    return shape;
  }

  private createLine(
    slide: WpsSlide,
    object: Extract<SceneObject, { kind: 'line' }>,
  ): WpsShape {
    const shape = slide.Shapes.AddLine(
      object.start.x,
      object.start.y,
      object.end.x,
      object.end.y,
    );
    shape.Name = `图元吸附-线-${shortId(object.id)}`;
    this.applyDefaultStyle(shape, false);
    return shape;
  }

  private updateCircle(
    shape: WpsShape,
    object: Extract<SceneObject, { kind: 'circle' }>,
  ): void {
    shape.Rotation = 0;
    shape.Left = object.cx - object.rx;
    shape.Top = object.cy - object.ry;
    shape.Width = Math.max(object.rx * 2, MIN_LINE_SIZE);
    shape.Height = Math.max(object.ry * 2, MIN_LINE_SIZE);
    shape.Rotation = object.rotationDeg;
  }

  private updateLine(
    shape: WpsShape,
    object: Extract<SceneObject, { kind: 'line' }>,
  ): void {
    const dx = object.end.x - object.start.x;
    const dy = object.end.y - object.start.y;
    const left = Math.min(object.start.x, object.end.x);
    const top = Math.min(object.start.y, object.end.y);
    const width = Math.max(Math.abs(dx), MIN_LINE_SIZE);
    const height = Math.max(Math.abs(dy), MIN_LINE_SIZE);
    const desiredH = dx < 0;
    const desiredV = dy < 0;

    shape.Rotation = 0;
    shape.Left = left;
    shape.Top = top;
    shape.Width = width;
    shape.Height = height;

    const currentH = toBoolean(shape.HorizontalFlip);
    const currentV = toBoolean(shape.VerticalFlip);
    if (currentH !== desiredH) {
      if (shape.Flip) shape.Flip(MSO_FLIP_HORIZONTAL);
      else throw new Error('当前 WPS 版本不支持 Flip，无法更新线段方向。');
    }
    if (currentV !== desiredV) {
      if (shape.Flip) shape.Flip(MSO_FLIP_VERTICAL);
      else throw new Error('当前 WPS 版本不支持 Flip，无法更新线段方向。');
    }
  }

  private writeMetadata(
    shape: WpsShape,
    object: SceneObject,
  ): void {
    writeTag(shape, TAG_OWNER, OWNER);
    writeTag(shape, TAG_TYPE, object.kind);
    writeTag(shape, TAG_ID, object.id);
    if (object.kind === 'line') {
      writeTag(
        shape,
        TAG_GEOM,
        `${object.start.x},${object.start.y},${object.end.x},${object.end.y}`,
      );
    } else {
      try {
        shape.Tags.Delete(TAG_GEOM);
      } catch {
        // 标签不存在时忽略。
      }
    }
  }

  private applyDefaultStyle(shape: WpsShape, isCircle: boolean): void {
    try {
      if (isCircle && shape.Fill) shape.Fill.Visible = 0;
    } catch {
      // 样式设置是尽力而为，不影响几何写入。
    }
    try {
      if (shape.Line) {
        shape.Line.Visible = -1;
        if (shape.Line.ForeColor) {
          shape.Line.ForeColor.RGB = rgb(37, 99, 235);
        }
        shape.Line.Weight = 1.5;
      }
    } catch {
      // 样式设置失败时沿用 WPS 默认样式。
    }
  }
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function shortId(id: string): string {
  return id.length <= 8 ? id : id.slice(-8);
}
