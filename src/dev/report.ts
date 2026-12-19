/**
 * 仅开发构建启用：把宿主诊断信息写回 Vite 的本地请求日志。
 * 生产构建中 import.meta.env.DEV 为 false，调用方会跳过上报。
 * 发送内容只包含计数、名称和错误文本，不包含幻灯片内容。
 */
export function devReport(
  event: string,
  data: Record<string, string | number | boolean | null | undefined> = {},
): void {
  if (!import.meta.env.DEV) return;
  try {
    const payload = encodeURIComponent(JSON.stringify({ event, ...data }));
    void fetch(`/__pptfigtools_log?data=${payload}`, { cache: 'no-store' }).catch(() => {
      // 诊断上报失败不影响正常功能。
    });
  } catch {
    // 忽略诊断失败。
  }
}
