import { getWpsApp } from '../wps/app';
import { devReport } from '../dev/report';
import type { WpsApplication, WpsTaskPane } from '../wps/types';

const TASKPANE_KEY = 'pptFigTools.taskpaneId';

function getApp(): WpsApplication | undefined {
  return getWpsApp();
}

function getTaskPaneUrl(): string {
  return new URL('taskpane.html', window.location.href).toString();
}

function toggleTaskPane(): void {
  const app = getApp();
  if (!app) {
    window.alert('未检测到 WPS 宿主，请在 WPS 演示中打开本加载项。');
    return;
  }
  openTaskPane(app, undefined);
}

function openTaskPane(app: WpsApplication, forceVisible: boolean | undefined): void {
  const storage = app.PluginStorage;
  const existingId = storage.getItem(TASKPANE_KEY);
  if (existingId) {
    try {
      const pane = app.GetTaskPane(existingId);
      if (pane) {
        pane.Visible = forceVisible ?? !pane.Visible;
        try {
          if (pane.Width !== undefined) pane.Width = 420;
        } catch {
          // 某些 WPS 版本任务窗格宽度不可写，保留默认宽度。
        }
        return;
      }
    } catch {
      // 加载项重新注册后旧 ID 可能失效，继续创建新的任务窗格。
    }
  }

  const pane: WpsTaskPane = app.CreateTaskPane(getTaskPaneUrl(), '图元吸附画板');
  storage.setItem(TASKPANE_KEY, pane.ID);
  try {
    pane.DockPosition = app.Enum?.msoCTPDockPositionRight ?? 2;
  } catch {
    // 老版本不支持设置停靠位置时保持默认位置。
  }
  try {
    if (pane.Width !== undefined) pane.Width = 420;
  } catch {
    // 某些 WPS 版本任务窗格宽度不可写，保留默认宽度。
  }
  pane.Visible = true;
}

const ribbon = {
  OnAddinLoad(ribbonUI: unknown): boolean {
    const app = getApp();
    devReport('OnAddinLoad', { hasApp: Boolean(app), hasRibbonUI: Boolean(ribbonUI) });
    if (app) {
      app.ribbonUI = ribbonUI as WpsApplication['ribbonUI'];
    }
    return true;
  },

  OnAction(control: { Id: string }): boolean {
    if (control.Id === 'btnOpenFigTools') {
      toggleTaskPane();
    }
    return true;
  },

  OnGetEnabled(_control: { Id: string }): boolean {
    return true;
  },

  OnGetVisible(_control: { Id: string }): boolean {
    return true;
  },

  GetImage(_control: { Id: string }): string {
    return 'images/icon.svg';
  },
};

window.ribbon = ribbon;

{
  const app = getApp();
  let diagnostic = '';
  let shapes = '';
  try {
    const presentation = app?.ActivePresentation;
    const slide = app?.ActiveWindow?.View?.Slide;
    const shapeInfo: string[] = [];
    if (slide) {
      const count = Number(slide.Shapes.Count ?? 0);
      for (let index = 1; index <= Math.min(count, 10); index += 1) {
        try {
          const shape = slide.Shapes.Item(index);
          shapeInfo.push(
            `${shape.Type}:${String(shape.AutoShapeType ?? '')}:${shape.Name}`,
          );
        } catch (shapeError) {
          shapeInfo.push(
            `error:${shapeError instanceof Error ? shapeError.message : String(shapeError)}`,
          );
        }
      }
    }
    shapes = shapeInfo.join('|');
    diagnostic = JSON.stringify({
      appName: app?.Name ?? '',
      appVersion: app?.Version ?? '',
      presentation: presentation?.Name ?? '',
      slideId: slide?.SlideID ?? '',
      shapes: slide?.Shapes?.Count ?? '',
      slideWidth: presentation?.PageSetup?.SlideWidth ?? '',
      slideHeight: presentation?.PageSetup?.SlideHeight ?? '',
    });
  } catch (error) {
    diagnostic = JSON.stringify({
      error: error instanceof Error ? error.message : String(error),
    });
  }
  devReport('ribbon-module-loaded', {
    hasApp: Boolean(app),
    hasWpsGlobal: typeof window.wps !== 'undefined',
    diagnostic,
    shapes,
  });
  if (import.meta.env.DEV && app) {
    try {
      openTaskPane(app, true);
      devReport('dev-taskpane-opened');
    } catch (error) {
      devReport('dev-taskpane-failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    }
  }
}

export {};
