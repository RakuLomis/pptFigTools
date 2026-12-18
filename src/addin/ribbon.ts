import { getWpsApp } from '../wps/app';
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

  const storage = app.PluginStorage;
  const existingId = storage.getItem(TASKPANE_KEY);
  if (existingId) {
    try {
      const pane = app.GetTaskPane(existingId);
      if (pane) {
        pane.Visible = !pane.Visible;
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
  pane.Visible = true;
}

const ribbon = {
  OnAddinLoad(ribbonUI: unknown): boolean {
    const app = getApp();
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

export {};
