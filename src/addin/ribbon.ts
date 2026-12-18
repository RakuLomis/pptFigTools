import type { WpsApplication, WpsTaskPane } from '../wps/types';

const TASKPANE_KEY = 'pptFigTools.taskpaneId';

function getApp(): WpsApplication | undefined {
  return window.Application;
}

function getBaseUrl(): string {
  const href = window.location.href.split('#')[0].split('?')[0];
  return href.slice(0, href.lastIndexOf('/') + 1);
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

  const pane: WpsTaskPane = app.CreateTaskPane(`${getBaseUrl()}taskpane.html`);
  storage.setItem(TASKPANE_KEY, pane.ID);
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

  GetImage(_control: { Id: string }): string {
    return 'images/icon.svg';
  },
};

window.ribbon = ribbon;

export {};
