import { expect, test } from '@playwright/test';
import {
  dragOnSlide,
  getSlideMapper,
  openEditor,
  toClient,
} from './helpers';

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openEditor(page);
  expect(errors).toEqual([]);
});

test('loads the browser preview with sample reference circles', async ({ page }) => {
  await expect(page.locator('#mock-banner')).toBeVisible();
  await expect(page.locator('#slide-subtitle')).toContainText('参考圆 2');
  await expect(page.locator('#hint-text')).toContainText('画线');
  await expect(page.locator('#apply-btn')).toHaveText('已同步');
  await expect(page.locator('#apply-btn')).toBeDisabled();
  await expect(page.locator('[data-tool="line"]')).toHaveClass(/active/);
});

test('draws a snapped line and applies it to the simulated slide', async ({ page }) => {
  const mapper = await getSlideMapper(page);
  await dragOnSlide(page, [264, 194], [263, 304], {
    mapper,
    onChange: async () => {
      await expect(page.locator('#hint-text')).toContainText('已吸附：圆周点 #7');
      await expect(page.locator('#hint-text')).toContainText('180°');
    },
  });

  await expect(page.locator('#selection-text')).toContainText('图形 1 · 已选 1');
  await expect(page.locator('#apply-btn')).toHaveText('应用到幻灯片 (1)');
  await page.locator('#apply-btn').click();
  await expect(page.locator('#toast')).toContainText('已应用到幻灯片：新建 1');
  await expect(page.locator('#apply-btn')).toHaveText('已同步');
  await expect(page.locator('#apply-btn')).toBeDisabled();
  await expect(page.locator('#sync-text')).toHaveText('已与幻灯片同步');
});

test('supports marquee multi-select, group move, undo/redo, and endpoint snapping', async ({ page }) => {
  // Circle: center (500,150), radius 50.
  await page.locator('[data-tool="circle"]').click();
  await dragOnSlide(page, [500, 150], [550, 150]);
  await expect(page.locator('#selection-text')).toContainText('图形 1');

  // Line: snapped to left reference circle center and bottom perimeter point.
  await page.locator('[data-tool="line"]').click();
  await dragOnSlide(page, [263, 193], [262, 305]);
  await expect(page.locator('#selection-text')).toContainText('图形 2');

  // Apply once so the objects are linked to their simulated slide shapes.
  await page.locator('#apply-btn').click();
  await expect(page.locator('#apply-btn')).toHaveText('已同步');

  // Clear selection, then marquee around both the circle and the line.
  await page.locator('[data-tool="select"]').click();
  let mapper = await getSlideMapper(page);
  let blank = toClient(mapper, 900, 500);
  await page.mouse.click(blank.x, blank.y);
  await expect(page.locator('#selection-text')).not.toContainText('已选');
  await dragOnSlide(page, [220, 80], [580, 340]);
  await expect(page.locator('#selection-text')).toContainText('已选 2');

  // Drag the selected line body +40 x; the circle must move with it.
  mapper = await getSlideMapper(page);
  await dragOnSlide(page, [260, 249], [300, 249], { mapper });
  await expect(page.locator('#apply-btn')).toHaveText('应用到幻灯片 (2)');

  // Undo returns geometry to the last synced state; redo marks it dirty again.
  await page.keyboard.press('Control+z');
  await expect(page.locator('#apply-btn')).toHaveText('已同步');
  await expect(page.locator('#apply-btn')).toBeDisabled();
  await page.keyboard.press('Control+y');
  await expect(page.locator('#apply-btn')).toHaveText('应用到幻灯片 (2)');

  // Clear selection and select the moved line by clicking its body.
  mapper = await getSlideMapper(page);
  blank = toClient(mapper, 900, 500);
  await page.mouse.click(blank.x, blank.y);
  const lineBody = toClient(mapper, 300, 249);
  await page.mouse.click(lineBody.x, lineBody.y);
  await expect(page.locator('#selection-text')).toContainText('已选 1');

  // Drag the line's lower endpoint to the center of the right reference ellipse.
  await dragOnSlide(page, [300, 308], [677, 332], {
    mapper,
    onChange: async () => {
      await expect(page.locator('#hint-text')).toContainText('已吸附：圆心');
    },
  });
  await expect(page.locator('#apply-btn')).toBeEnabled();
  await page.locator('#apply-btn').click();
  await expect(page.locator('#apply-btn')).toHaveText('已同步');
});

test('supports keyboard delete, apply, refresh, and unsynced-change confirmation', async ({ page }) => {
  await dragOnSlide(page, [263, 193], [263, 305]);
  await expect(page.locator('#apply-btn')).toHaveText('应用到幻灯片 (1)');

  // Refresh with unsynced changes: dismiss, edits remain.
  page.once('dialog', async (dialog) => {
    expect(dialog.message()).toContain('尚未同步');
    await dialog.dismiss();
  });
  await page.locator('#refresh-btn').click();
  await expect(page.locator('#selection-text')).toContainText('图形 1');

  // Apply, refresh, and confirm the object is re-created from the simulated slide.
  await page.locator('#apply-btn').click();
  await expect(page.locator('#apply-btn')).toHaveText('已同步');
  page.once('dialog', async (dialog) => {
    await dialog.accept();
  });
  await page.locator('#refresh-btn').click();
  await expect(page.locator('#selection-text')).toContainText('图形 1');
  await expect(page.locator('#apply-btn')).toHaveText('已同步');

  // Select all, delete with the keyboard, and sync the deletion.
  await page.locator('[data-tool="select"]').click();
  await page.keyboard.press('Control+a');
  await expect(page.locator('#selection-text')).toContainText('已选 1');
  await page.keyboard.press('Delete');
  await expect(page.locator('#apply-btn')).toHaveText('应用到幻灯片 (1)');
  await page.locator('#apply-btn').click();
  await expect(page.locator('#toast')).toContainText('删除 1');
  await expect(page.locator('#selection-text')).toHaveText('');
});

test('changing the first perimeter point phase changes where endpoints snap', async ({ page }) => {
  await page.locator('.settings summary').click();
  await page.locator('#phase').selectOption('90');
  const mapper = await getSlideMapper(page);

  await page.locator('[data-tool="line"]').click();
  await dragOnSlide(page, [263, 193], [377, 192], {
    mapper,
    onChange: async () => {
      await expect(page.locator('#hint-text')).toContainText('已吸附：圆周点 #1');
      await expect(page.locator('#hint-text')).toContainText('90°');
    },
  });
  await expect(page.locator('#apply-btn')).toHaveText('应用到幻灯片 (1)');
});
