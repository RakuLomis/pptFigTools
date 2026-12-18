import type { WpsApplication } from './types';

/** 取得 WPS 宿主 Application；兼容 WPS 加载项常见的两种注入方式。 */
export function getWpsApp(): WpsApplication | undefined {
  const direct = window.Application ?? (globalThis as { Application?: WpsApplication }).Application;
  if (direct) return direct;

  const fromWps =
    window.wps?.WpsApplication?.() ??
    (globalThis as { wps?: { WpsApplication?: () => WpsApplication | undefined } }).wps?.WpsApplication?.();
  if (fromWps) {
    window.Application = fromWps;
    return fromWps;
  }
  return undefined;
}
