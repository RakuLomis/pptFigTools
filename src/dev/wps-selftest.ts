import { devReport } from './report';
import { getWpsApp } from '../wps/app';

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function must<T extends Element>(selector: string): T {
  const element = document.querySelector<T>(selector);
  if (!element) throw new Error(`missing element ${selector}`);
  return element;
}

function button(selector: string): HTMLButtonElement {
  return must<HTMLButtonElement>(selector);
}

/**
 * 仅开发模式：在真实 WPS 任务窗格中自动走一遍“画圆 → 画线吸附 → 移动 → 端点吸附 →
 * 应用 → 刷新 → 删除 → 应用”的主流程。期间会创建并清理画板形状，请只在空白演示文稿中运行。
 */
export async function runWpsSelfTest(): Promise<void> {
  const events: string[] = [];
  const record = (event: string, data: Record<string, string | number | boolean> = {}): void => {
    events.push(event);
    devReport(event, data);
  };

  try {
    const app = getWpsApp();
    const presentation = app?.ActivePresentation;
    const slide = app?.ActiveWindow?.View?.Slide;
    if (!app || !presentation || !slide) throw new Error('WPS host not available');
    const shapesBefore = Number(slide.Shapes.Count);
    const slideWidth = Number(presentation.PageSetup.SlideWidth);
    const slideHeight = Number(presentation.PageSetup.SlideHeight);
    const canvas = must<HTMLCanvasElement>('#canvas');
    const canvasRect = canvas.getBoundingClientRect();
    const padding = 12;
    const scale = Math.min(
      (canvasRect.width - padding * 2) / slideWidth,
      (canvasRect.height - padding * 2) / slideHeight,
    );
    const offsetX = (canvasRect.width - slideWidth * scale) / 2;
    const offsetY = (canvasRect.height - slideHeight * scale) / 2;
    const pt = (x: number, y: number): { clientX: number; clientY: number } => ({
      clientX: canvasRect.left + offsetX + x * scale,
      clientY: canvasRect.top + offsetY + y * scale,
    });

    let pointerId = 41;
    const dispatch = (type: string, x: number, y: number): void => {
      const coordinates = pt(x, y);
      canvas.dispatchEvent(
        new PointerEvent(type, {
          bubbles: true,
          cancelable: true,
          clientX: coordinates.clientX,
          clientY: coordinates.clientY,
          pointerId,
          pointerType: 'mouse',
          isPrimary: true,
          button: type === 'pointermove' ? -1 : 0,
          buttons: type === 'pointerup' ? 0 : 1,
        }),
      );
    };
    const drag = async (
      from: [number, number],
      to: [number, number],
      onMove?: () => void,
    ): Promise<void> => {
      pointerId += 1;
      dispatch('pointerdown', from[0], from[1]);
      for (let step = 1; step <= 5; step += 1) {
        const t = step / 5;
        dispatch(
          'pointermove',
          from[0] + (to[0] - from[0]) * t,
          from[1] + (to[1] - from[1]) * t,
        );
      }
      onMove?.();
      dispatch('pointerup', to[0], to[1]);
      await wait(60);
    };
    const expect = (condition: boolean, message: string): void => {
      if (!condition) throw new Error(message);
    };
    const hint = (): string => must<HTMLSpanElement>('#hint-text').textContent ?? '';
    const selectionText = (): string =>
      must<HTMLSpanElement>('#selection-text').textContent ?? '';
    const applyText = (): string => button('#apply-btn').textContent ?? '';

    record('wps-selftest-start', {
      shapesBefore,
      canvasWidth: Math.round(canvasRect.width),
      canvasHeight: Math.round(canvasRect.height),
      scale: Number(scale.toFixed(4)),
      hostKind: must<HTMLParagraphElement>('#slide-subtitle').textContent ?? '',
      mockBannerVisible: !must<HTMLDivElement>('#mock-banner').hidden,
    });

    // 1. Draw a circle centered at (500,270), radius 100.
    button('[data-tool="circle"]').click();
    await drag([500, 270], [600, 270]);
    expect(
      selectionText().includes('图形 1') && applyText().includes('(1)'),
      `circle creation failed: selection="${selectionText()}" apply="${applyText()}"`,
    );
    record('wps-selftest-circle-created');

    // 2. Draw a line whose start snaps to the center and end snaps to the bottom
    //    perimeter point (index 6 / #7, 180°).
    button('[data-tool="line"]').click();
    let lineHint = '';
    await drag([505, 275], [503, 365], () => {
      lineHint = hint();
    });
    expect(lineHint.includes('圆周点 #7') && lineHint.includes('180°'), `line snap hint unexpected: ${lineHint}`);
    expect(selectionText().includes('图形 2'), `line creation failed: "${selectionText()}"`);
    record('wps-selftest-line-drawn', { lineHint });

    // 3. Move the selected line by dragging its body +24 x.
    button('[data-tool="select"]').click();
    let moveHint = '';
    await drag([500, 320], [524, 320], () => {
      moveHint = hint();
    });
    expect(moveHint.includes('移动 1'), `move hint unexpected: ${moveHint}`);
    record('wps-selftest-line-moved', { moveHint });

    // 4. Drag the bottom endpoint to the circle center; it should snap to 圆心.
    let endpointHint = '';
    await drag([524, 370], [502, 272], () => {
      endpointHint = hint();
    });
    expect(endpointHint.includes('圆心'), `endpoint snap hint unexpected: ${endpointHint}`);
    record('wps-selftest-endpoint-snapped', { endpointHint });

    // 5. Apply to the real slide.
    button('#apply-btn').click();
    await wait(350);
    const shapesAfterApply = Number(slide.Shapes.Count);
    expect(shapesAfterApply === shapesBefore + 2, `shapes after apply: ${shapesAfterApply}, before: ${shapesBefore}`);
    expect(applyText().includes('已同步'), `apply did not complete: ${applyText()}`);
    record('wps-selftest-applied', {
      shapesAfterApply,
      toast: must<HTMLDivElement>('#toast').textContent ?? '',
    });

    // 6. Refresh from the slide: tagged shapes should be reloaded as editable objects.
    button('#refresh-btn').click();
    await wait(350);
    expect(selectionText().includes('图形 2'), `reload did not restore objects: "${selectionText()}"`);
    expect(applyText().includes('已同步'), `reload state unexpected: ${applyText()}`);
    record('wps-selftest-reloaded', {
      selectionText: selectionText(),
      shapesOnSlide: Number(slide.Shapes.Count),
    });

    // 7. Update already-linked shapes in place: move the circle, then move a line
    //    endpoint across quadrants (exercises Flip and width/height updates).
    button('[data-tool="select"]').click();
    await drag([500, 300], [540, 330]);
    expect(applyText().includes('(1)'), `circle move state unexpected: "${applyText()}"`);
    const circleMoveState = applyText();
    await pageClick([512, 270]);
    expect(selectionText().includes('已选 1'), `line select failed: "${selectionText()}"`);
    let updateHint = '';
    await drag([524, 270], [538, 397], () => {
      updateHint = hint();
    });
    expect(updateHint.includes('圆周点 #7'), `update endpoint hint unexpected: ${updateHint}`);
    button('#apply-btn').click();
    await wait(350);
    const shapesAfterUpdate = Number(slide.Shapes.Count);
    expect(shapesAfterUpdate === shapesBefore + 2, `update changed shape count: ${shapesAfterUpdate}`);
    expect(applyText().includes('已同步'), `update apply failed: ${applyText()}`);
    record('wps-selftest-updated', {
      circleMoveState,
      updateHint,
      shapesAfterUpdate,
      toast: must<HTMLDivElement>('#toast').textContent ?? '',
    });

    // 8. Select all, delete, and apply again to verify deletion sync and clean up the slide.
    button('[data-tool="select"]').click();
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a', ctrlKey: true, bubbles: true, cancelable: true }));
    await wait(80);
    expect(selectionText().includes('已选 2'), `select-all failed: "${selectionText()}"`);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Delete', bubbles: true, cancelable: true }));
    await wait(80);
    expect(applyText().includes('(2)'), `delete state unexpected: "${applyText()}"`);
    button('#apply-btn').click();
    await wait(350);
    const shapesAfterCleanup = Number(slide.Shapes.Count);
    expect(shapesAfterCleanup === shapesBefore, `cleanup left shapes: ${shapesAfterCleanup}, expected: ${shapesBefore}`);
    record('wps-selftest-complete', {
      events: events.length,
      shapesAfterCleanup,
      finalApplyText: applyText(),
    });
  } catch (error) {
    const message = error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error);
    devReport('wps-selftest-failed', { step: events.length, error: message });
  }
}

async function pageClick(point: [number, number]): Promise<void> {
  const canvas = must<HTMLCanvasElement>('#canvas');
  const rect = canvas.getBoundingClientRect();
  const app = getWpsApp();
  const slideWidth = Number(app?.ActivePresentation?.PageSetup.SlideWidth);
  const slideHeight = Number(app?.ActivePresentation?.PageSetup.SlideHeight);
  const scale = Math.min((rect.width - 24) / slideWidth, (rect.height - 24) / slideHeight);
  const x = rect.left + (rect.width - slideWidth * scale) / 2 + point[0] * scale;
  const y = rect.top + (rect.height - slideHeight * scale) / 2 + point[1] * scale;
  canvas.dispatchEvent(
    new PointerEvent('pointerdown', {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerId: 999,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: 1,
    }),
  );
  canvas.dispatchEvent(
    new PointerEvent('pointerup', {
      bubbles: true,
      cancelable: true,
      clientX: x,
      clientY: y,
      pointerId: 999,
      pointerType: 'mouse',
      isPrimary: true,
      button: 0,
      buttons: 0,
    }),
  );
  await wait(80);
}
