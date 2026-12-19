/**
 * 仅声明本工具用到的 WPS 演示 JS API 子集。
 * WPS 加载项页面通过 `window.Application` 暴露宿主对象。
 */
export interface WpsTags {
  Add(name: string, value: string): void;
  Item(name: string): string;
  Delete(name: string): void;
  Count: number;
}

export interface WpsShape {
  Id: number;
  Name: string;
  Type: number;
  AutoShapeType?: number;
  Left: number;
  Top: number;
  Width: number;
  Height: number;
  Rotation: number;
  HorizontalFlip?: boolean;
  VerticalFlip?: boolean;
  Tags: WpsTags;
  Line?: {
    Visible?: number;
    ForeColor?: { RGB: number };
    Weight?: number;
  };
  Fill?: {
    Visible?: number;
  };
  Delete(): void;
  Flip?: (cmd: number) => void;
}

export interface WpsShapes {
  Count: number;
  Item(index: number): WpsShape;
  AddShape(type: number, left: number, top: number, width: number, height: number): WpsShape;
  AddLine(beginX: number, beginY: number, endX: number, endY: number): WpsShape;
}

export interface WpsSlide {
  SlideID: number;
  SlideIndex?: number;
  Name?: string;
  Shapes: WpsShapes;
}

export interface WpsView {
  Slide: WpsSlide;
}

export interface WpsWindow {
  View: WpsView;
  Selection?: unknown;
}

export interface WpsPageSetup {
  SlideWidth: number;
  SlideHeight: number;
}

export interface WpsPresentation {
  Name: string;
  FullName?: string;
  PageSetup: WpsPageSetup;
  Slides: { Count: number; Item(index: number): WpsSlide };
}

export interface WpsTaskPane {
  ID: string;
  Visible: boolean;
  DockPosition?: number;
  Width?: number;
  Height?: number;
  Navigate?: (url: string) => void;
}

export interface WpsPluginStorage {
  getItem(key: string): string | null | undefined;
  setItem(key: string, value: string): void;
}

export interface WpsApplication {
  Name?: string;
  Version?: string;
  ActivePresentation?: WpsPresentation;
  ActiveWindow?: WpsWindow;
  PluginStorage: WpsPluginStorage;
  ribbonUI?: { InvalidateControl(id: string): void };
  CreateTaskPane(url: string, title?: string): WpsTaskPane;
  GetTaskPane(id: string): WpsTaskPane;
  Enum?: Record<string, number>;
}

declare global {
  interface Window {
    Application?: WpsApplication;
    wps?: {
      WpsApplication?: () => WpsApplication | undefined;
    };
    ribbon?: {
      OnAddinLoad(ribbonUI: unknown): boolean;
      OnAction(control: { Id: string }): boolean;
      OnGetEnabled(control: { Id: string }): boolean;
      OnGetVisible(control: { Id: string }): boolean;
      GetImage(control: { Id: string }): string;
    };
  }
}
