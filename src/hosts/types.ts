import type { ReferenceCircle, SceneObject } from '../core/types';

export interface HostSlideData {
  host: 'wps' | 'mock';
  slideId: string;
  slideTitle: string;
  presentationName?: string;
  slideWidth: number;
  slideHeight: number;
  references: ReferenceCircle[];
  objects: SceneObject[];
  links: Record<string, string>;
}

export interface HostApplyResult {
  links: Record<string, string>;
  created: number;
  updated: number;
  deleted: number;
  errors: string[];
}

export interface HostAdapter {
  readonly kind: 'wps' | 'mock';
  loadSlide(): HostSlideData;
  /**
   * 将画板中的图形同步到幻灯片：创建未链接图形、更新已链接图形、
   * 删除画板中已移除的链接形状。失败项保留未链接状态以便重试。
   */
  applyScene(
    objects: SceneObject[],
    links: Record<string, string>,
    slideId: string,
  ): HostApplyResult;
}
