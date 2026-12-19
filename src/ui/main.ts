import './styles.css';
import { EditorApp } from './editor-app';
import { getWpsApp } from '../wps/app';
import { devReport } from '../dev/report';

const app = document.querySelector<HTMLDivElement>('#app');

if (app) {
  new EditorApp(app).start();
}

if (
  import.meta.env.DEV &&
  new URLSearchParams(window.location.search).has('wps-selftest')
) {
  void import('../dev/wps-selftest')
    .then((module) => module.runWpsSelfTest())
    .catch((error) => {
      devReport('wps-selftest-import-failed', {
        error: error instanceof Error ? error.message : String(error),
      });
    });
}

if (import.meta.env.DEV) {
  window.addEventListener('error', (event) => {
    devReport('window-error', { message: event.message, source: event.filename });
  });
  window.addEventListener('unhandledrejection', (event) => {
    devReport('unhandled-rejection', { message: String(event.reason) });
  });
  const wpsApp = getWpsApp();
  let hasApp = false;
  let presentation = '';
  let slideId = '';
  let shapes = '';
  try {
    const slide = wpsApp?.ActiveWindow?.View?.Slide;
    hasApp = Boolean(wpsApp);
    presentation = wpsApp?.ActivePresentation?.Name ?? '';
    slideId = String(slide?.SlideID ?? '');
    shapes = String(slide?.Shapes?.Count ?? '');
  } catch (error) {
    devReport('taskpane-diag-error', {
      error: error instanceof Error ? error.message : String(error),
    });
  }
  devReport('taskpane-module-loaded', {
    hasApp,
    presentation,
    slideId,
    shapes,
    hasWpsGlobal: typeof window.wps !== 'undefined',
  });
}
