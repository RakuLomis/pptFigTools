import type { ReferenceCircle, SceneObject } from '../core/types';
import type { HostAdapter, HostApplyResult, HostSlideData } from './types';

interface MockSlideState {
  slideWidth: number;
  slideHeight: number;
  references: ReferenceCircle[];
  objects: SceneObject[];
  links: Record<string, string>;
}

/**
 * 浏览器演示/自动化测试用宿主。不访问 WPS，状态仅存在当前页面内存里。
 */
export class MockHost implements HostAdapter {
  readonly kind = 'mock' as const;
  private shapeCounter = 0;
  private state: MockSlideState;

  constructor(initial?: Partial<MockSlideState>) {
    this.state = {
      slideWidth: initial?.slideWidth ?? 960,
      slideHeight: initial?.slideHeight ?? 540,
      references: initial?.references ?? MockHost.sampleReferences(),
      objects: initial?.objects ?? [],
      links: initial?.links ?? {},
    };
  }

  static sampleReferences(): ReferenceCircle[] {
    return [
      { id: 'ref-left', cx: 260, cy: 190, rx: 118, ry: 118, rotationDeg: 0 },
      { id: 'ref-right', cx: 680, cy: 330, rx: 135, ry: 95, rotationDeg: -18 },
    ];
  }

  loadSlide(): HostSlideData {
    return {
      host: 'mock',
      slideId: 'mock-slide-1',
      slideTitle: '浏览器预览',
      presentationName: '预览演示文稿',
      slideWidth: this.state.slideWidth,
      slideHeight: this.state.slideHeight,
      references: this.state.references.map((circle) => ({ ...circle })),
      objects: this.state.objects.map((object) =>
        object.kind === 'circle'
          ? { ...object }
          : { ...object, start: { ...object.start }, end: { ...object.end } },
      ),
      links: { ...this.state.links },
    };
  }

  applyScene(
    objects: SceneObject[],
    links: Record<string, string>,
    _slideId: string,
  ): HostApplyResult {
    const nextLinks: Record<string, string> = { ...links };
    const objectIds = new Set(objects.map((object) => object.id));
    let created = 0;
    let updated = 0;
    let deleted = 0;

    for (const id of Object.keys(nextLinks)) {
      if (!objectIds.has(id)) {
        delete nextLinks[id];
        deleted += 1;
      }
    }

    for (const object of objects) {
      if (nextLinks[object.id]) {
        updated += 1;
      } else {
        this.shapeCounter += 1;
        nextLinks[object.id] = `mock-shape-${this.shapeCounter}`;
        created += 1;
      }
    }

    this.state.objects = objects.map((object) =>
      object.kind === 'circle'
        ? { ...object }
        : { ...object, start: { ...object.start }, end: { ...object.end } },
    );
    this.state.links = { ...nextLinks };
    return { links: nextLinks, created, updated, deleted, errors: [] };
  }
}
