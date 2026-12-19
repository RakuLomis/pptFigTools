import type { Page } from '@playwright/test';

export const SLIDE_WIDTH = 960;
export const SLIDE_HEIGHT = 540;

export interface SlideMapper {
  x: number;
  y: number;
  scale: number;
}

/** 根据 canvas-wrap 的布局与固定幻灯片尺寸，计算模型点对应的屏幕坐标。 */
export async function getSlideMapper(page: Page): Promise<SlideMapper> {
  return page.evaluate(
    ({ slideWidth, slideHeight }) => {
      const wrap = document.querySelector<HTMLDivElement>('#canvas-wrap');
      if (!wrap) throw new Error('canvas-wrap not found');
      const rect = wrap.getBoundingClientRect();
      const padding = 12;
      const scale = Math.min(
        (rect.width - padding * 2) / slideWidth,
        (rect.height - padding * 2) / slideHeight,
      );
      return {
        x: rect.left + (rect.width - slideWidth * scale) / 2,
        y: rect.top + (rect.height - slideHeight * scale) / 2,
        scale,
      };
    },
    { slideWidth: SLIDE_WIDTH, slideHeight: SLIDE_HEIGHT },
  );
}

export function toClient(
  mapper: SlideMapper,
  x: number,
  y: number,
): { x: number; y: number } {
  return {
    x: mapper.x + x * mapper.scale,
    y: mapper.y + y * mapper.scale,
  };
}

export async function dragOnSlide(
  page: Page,
  from: [number, number],
  to: [number, number],
  options: {
    onChange?: () => Promise<void>;
    steps?: number;
    mapper?: SlideMapper;
  } = {},
): Promise<void> {
  const mapper = options.mapper ?? (await getSlideMapper(page));
  const a = toClient(mapper, from[0], from[1]);
  const b = toClient(mapper, to[0], to[1]);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: options.steps ?? 8 });
  if (options.onChange) await options.onChange();
  await page.mouse.up();
}

export async function openEditor(page: Page): Promise<void> {
  await page.goto('/taskpane.html', { waitUntil: 'networkidle' });
  await page.locator('#canvas-wrap').waitFor();
  await page.waitForTimeout(150);
}
