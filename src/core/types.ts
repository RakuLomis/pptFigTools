export interface Point {
  x: number;
  y: number;
}

/** 可编辑圆/椭圆。坐标与尺寸单位均为幻灯片点数（pt）。 */
export interface Circle {
  id: string;
  kind: 'circle';
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  /** 顺时针角度，绕圆心旋转。 */
  rotationDeg: number;
}

export interface Line {
  id: string;
  kind: 'line';
  start: Point;
  end: Point;
}

export type SceneObject = Circle | Line;

/** 来自当前幻灯片的只读圆/椭圆参照。 */
export interface ReferenceCircle {
  id: string;
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rotationDeg: number;
  shapeId?: string;
}

export type SnapCircle = Pick<Circle, 'id' | 'cx' | 'cy' | 'rx' | 'ry' | 'rotationDeg'>;

export type SnapKind = 'center' | 'perimeter';

export interface SnapTarget {
  x: number;
  y: number;
  kind: SnapKind;
  circleId: string;
  /** 圆周点编号；圆心没有该字段。 */
  index?: number;
  /** 相对 12 点钟方向顺时针的角度，用于状态提示。 */
  angleDeg?: number;
}

export interface SnapHit {
  target: SnapTarget;
  distance: number;
}

export interface SnapOptions {
  /** 圆周等分点数量，默认 12。 */
  points?: number;
  /** 0 号圆周点相对 12 点钟方向顺时针偏移的角度，默认 0。 */
  startAngleDeg?: number;
}

export interface Bounds {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
