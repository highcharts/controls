import { test, expect } from '@playwright/test';

test.describe('Highcharts Controls - Standalone Controls', () => {
  test.beforeEach(async ({ page }, testInfo) => {
    if (testInfo.title.includes('works without Highcharts or Grid globals')) {
      return;
    }

    await page.goto('http://localhost:8080/e2e/fixtures/standalone-controls.html');
    await page.waitForFunction(() => {
      const w = window as any;
      return !!w.colorControl && !!w.booleanControl && !!w.numberControl && !!w.selectControl && !!w.textControl && !!w.programmaticControl;
    });
  });

  test('renders the standalone control instances with their default values', async ({ page }) => {
    await expect(page.locator('#color-control-container input[type="color"]')).toHaveValue('#3498db');
    await expect(page.locator('#boolean-control-container input[type="checkbox"]')).not.toBeChecked();
    await expect(page.locator('#number-control-container input[type="range"]')).toHaveValue('16');

    const selectButtons = page.locator('#select-control-container .hcc-button');
    await expect(selectButtons).toHaveCount(3);
    await expect(selectButtons.nth(1)).toHaveClass(/active/);
    await expect(selectButtons.nth(1)).toHaveText('center');

    await expect(page.locator('#color-output')).toHaveText('No color selected');
    await expect(page.locator('#boolean-output')).toHaveText('State: undefined');
    await expect(page.locator('#number-output')).toHaveText('Value: undefined');
    await expect(page.locator('#select-output')).toHaveText('Alignment: center');
  });

  test('works without Highcharts or Grid globals', async ({ page }) => {
    await page.goto('http://localhost:8080');
    await page.evaluate(async () => {
      delete (window as any).Highcharts;
      delete (window as any).Grid;
      const { ColorControl } = await import('/js/controls.js');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const control = new ColorControl({
        type: 'color',
        path: 'chart.backgroundColor',
        value: '#123456'
      });
      control.render(container);
      (window as any).colorControl = control;
    });

    await page.waitForFunction(() => !!(window as any).colorControl);
    await expect(page.locator('input[type="color"]')).toHaveValue('#123456');
    await expect(page.locator('.hcc-color-value')).toHaveText('#123456');
  });

  test('distinguishes color type from the dual color editing mode', async ({ page }) => {
    const control = page.locator('#color-control-container');
    const toggle = control.locator('.hcc-color-mode-button');
    const menu = control.locator('.hcc-color-mode-menu');
    const single = menu.locator('[data-mode="single"]');
    const dual = menu.locator('[data-mode="dual"]');
    const light = menu.locator('[data-mode="light"]');
    const dark = menu.locator('[data-mode="dark"]');

    await page.emulateMedia({ colorScheme: 'dark' });
    await toggle.click();
    await expect(menu).toContainText('One color for both light and dark themes.');
    await expect(menu).toContainText('Separate colors for light and dark themes.');
    await expect(menu).toContainText('Edit and preview one at a time:');
    await expect(single).toHaveAttribute('aria-pressed', 'true');
    await expect(dual).toHaveAttribute('aria-pressed', 'false');

    await dual.click();
    await expect(menu).toBeVisible();
    await expect(dual).toHaveAttribute('aria-pressed', 'true');
    await expect(single).toHaveAttribute('aria-pressed', 'false');
    await expect(dark).toHaveAttribute('aria-pressed', 'true');
    await expect(light).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(() => page.evaluate(() => (window as any).colorControl.value))
      .toBe('light-dark(#3498db, #3498db)');

    await light.click();
    await expect(menu).toBeHidden();
    await expect(toggle).toHaveAttribute('data-mode', 'light');
    await toggle.click();
    await expect(light).toHaveAttribute('aria-pressed', 'true');
    await expect(dark).toHaveAttribute('aria-pressed', 'false');
    await single.click();
    await expect(toggle).toHaveAttribute('data-mode', 'single');
    await expect.poll(() => page.evaluate(() => (window as any).colorControl.value))
      .toBe('#3498db');
  });

  test('positions the color menu outside clipping containers and flips at the viewport edge', async ({ page }) => {
    await page.setViewportSize({ width: 800, height: 600 });
    await page.goto('http://localhost:8080');
    await page.addStyleTag({ url: '/css/controls.css' });
    await page.evaluate(async () => {
      const { ColorControl } = await import('/js/controls.js');
      const host = document.createElement('div');
      host.id = 'clipped-color-host';
      host.style.cssText = 'position:fixed;top:50px;left:40px;width:300px;height:40px;overflow:hidden';
      document.body.appendChild(host);
      const control = new ColorControl({ type: 'color', label: 'Color', value: '#123456' });
      control.render(host);
    });

    const host = page.locator('#clipped-color-host');
    const trigger = host.locator('.hcc-color-mode-button');
    const menu = host.locator('.hcc-color-mode-menu');
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect(menu).toHaveAttribute('popover', 'auto');
    await expect(trigger).toHaveAttribute('aria-expanded', 'true');
    await expect.poll(async () => {
      const triggerBox = await trigger.boundingBox();
      const menuBox = await menu.boundingBox();
      return !!triggerBox && !!menuBox && menuBox.y >= triggerBox.y + triggerBox.height;
    }).toBe(true);
    const option = menu.locator('[data-mode="dark"]');
    await expect(option).toBeInViewport();
    await option.click();
    await expect(menu).toBeHidden();

    await trigger.click();
    await host.evaluate((element: HTMLElement) => {
      element.style.top = '540px';
      document.dispatchEvent(new Event('scroll'));
    });
    await expect.poll(async () => {
      const triggerBox = await trigger.boundingBox();
      const menuBox = await menu.boundingBox();
      return !!triggerBox && !!menuBox && menuBox.y + menuBox.height <= triggerBox.y;
    }).toBe(true);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(trigger).toHaveAttribute('aria-expanded', 'false');

    await page.setViewportSize({ width: 320, height: 180 });
    await host.evaluate((element: HTMLElement) => {
      element.style.top = '65px';
      element.style.left = '0';
    });
    await trigger.click();
    await expect(menu).toBeVisible();
    await expect.poll(async () => {
      const box = await menu.boundingBox();
      return !!box && box.y + box.height <= 180;
    }).toBe(true);
    const bounds = await menu.boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(320);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.y + bounds!.height).toBeLessThanOrEqual(180);
    await expect.poll(() => menu.evaluate((element: HTMLElement) => element.scrollHeight > element.clientHeight)).toBe(true);
    await menu.evaluate((element: HTMLElement) => { element.scrollTop = element.scrollHeight; });
    await expect.poll(() => menu.evaluate((element: HTMLElement) => element.scrollTop)).toBeGreaterThan(0);
  });

  test('parses light-dark() colors according to the active color scheme', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('http://localhost:8080');

    await page.evaluate(async () => {
      const { ColorControl } = await import('/js/controls.js');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const control = new ColorControl({
        type: 'color',
        path: 'chart.backgroundColor',
        value: 'light-dark(#ffffff, #000000)'
      });
      control.render(container);
      (window as any).dualModeColorControl = control;
    });

    await page.waitForFunction(() => !!(window as any).dualModeColorControl);
    await expect(page.locator('input[type="color"]').last()).toHaveValue('#000000');
    const modeButton = page.locator('.hcc-color-mode-button').last();
    await expect(modeButton).toHaveAttribute('data-mode', 'dark');
    await expect(modeButton).toHaveText('☾');

    await modeButton.click();
    await page.locator('.hcc-color-mode-option[data-mode="light"]').click();
    await expect(modeButton).toHaveAttribute('data-mode', 'light');
    await expect(page.locator('input[type="color"]').last()).toHaveValue('#ffffff');
    await expect(page.locator('.hcc-color-value').last()).toHaveText('#ffffff');

    const dualInput = page.locator('input[type="color"]').last();
    await dualInput.evaluate((input: HTMLInputElement) => {
      input.value = '#ff8800';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    await expect(page.locator('input[type="color"]').last()).toHaveValue('#ff8800');
    await expect(page.locator('.hcc-color-value').last()).toHaveText('#ff8800');

    const swatchUpdated = await page.locator('input[type="color"]').last().evaluate((input: HTMLInputElement) => {
      const swatch = getComputedStyle(input).getPropertyValue('--hcc-color-swatch') || '';
      return swatch.includes('#ff8800') && swatch.includes('#000000');
    });
    expect(swatchUpdated).toBeTruthy();
  });

  test('keeps dual light/dark colors when toggling back from single mode', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('http://localhost:8080');

    await page.evaluate(async () => {
      const { ColorControl } = await import('/js/controls.js');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const control = new ColorControl({
        type: 'color',
        path: 'chart.backgroundColor',
        value: 'light-dark(#ff0000, #00ff00)'
      });
      control.render(container);
      (window as any).dualModeRoundTripControl = control;
    });

    await page.waitForFunction(() => !!(window as any).dualModeRoundTripControl);
    const modeButton = page.locator('.hcc-color-mode-button').last();
    await modeButton.click();
    await page.locator('.hcc-color-mode-option[data-mode="single"]').click();
    await expect(modeButton).toHaveAttribute('data-mode', 'single');
    await expect(page.locator('.hcc-color-value').last()).toHaveText('#00ff00');

    await modeButton.click();
    await page.locator('.hcc-color-mode-option[data-mode="dual"]').click();
    await expect(modeButton).toHaveAttribute('data-mode', 'dark');
    await expect.poll(() => page.evaluate(() => (window as any).dualModeRoundTripControl.value))
      .toBe('light-dark(#ff0000, #00ff00)');
    await page.locator('.hcc-color-mode-option[data-mode="light"]').click();
    await expect(modeButton).toHaveAttribute('data-mode', 'light');
    await expect(page.locator('.hcc-color-value').last()).toHaveText('#ff0000');
    await expect(page.locator('input[type="color"]').last()).toHaveValue('#ff0000');

    const restoredValue = await page.evaluate(() => (window as any).dualModeRoundTripControl.value);
    expect(restoredValue).toBe('light-dark(#ff0000, #00ff00)');
  });

  test('updates opacity correctly in both light and dark dual-mode branches', async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('http://localhost:8080');

    await page.evaluate(async () => {
      const { ColorControl } = await import('/js/controls.js');
      const container = document.createElement('div');
      document.body.appendChild(container);
      const control = new ColorControl({
        type: 'color',
        path: 'chart.backgroundColor',
        value: 'light-dark(#ff0000, #00ff00)'
      });
      control.render(container);
      (window as any).dualModeOpacityControl = control;
    });

    await page.waitForFunction(() => !!(window as any).dualModeOpacityControl);
    const opacityDisplay = page.locator('.hcc-opacity-display').last();
    const opacityInput = page.locator('.hcc-opacity-input').last();

    await opacityDisplay.click();
    await opacityInput.evaluate((input: HTMLInputElement) => {
      input.value = '25';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    let dualValue = await page.evaluate(() => (window as any).dualModeOpacityControl.value);
    expect(dualValue).toBe('light-dark(#ff0000, #00ff0040)');

    await page.locator('.hcc-color-mode-button').last().click();
    await page.locator('.hcc-color-mode-option[data-mode="light"]').click();
    await opacityDisplay.click();
    await opacityInput.evaluate((input: HTMLInputElement) => {
      input.value = '75';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });

    dualValue = await page.evaluate(() => (window as any).dualModeOpacityControl.value);
    expect(dualValue).toBe('light-dark(#ff0000bf, #00ff0040)');
  });

  test('applies target color scheme when selecting light or dark mode', async ({ page }) => {
    await page.goto('http://localhost:8080');

    await page.evaluate(async () => {
      const { default: Controls } = await import('/js/controls.js');
      const target = {
        options: {},
        renderTo: document.createElement('div'),
        getOptions() { return this.options; },
        update() { return; }
      };
      document.body.appendChild(target.renderTo);

      const host = document.createElement('div');
      document.body.appendChild(host);
      new Controls(host, {
        target,
        controls: [{
          type: 'color',
          path: 'chart.backgroundColor',
          value: 'light-dark(#ff0000, #00ff00)'
        }]
      });
      (window as any).schemeTarget = target;
    });

    await page.waitForFunction(() => !!(window as any).schemeTarget);
    const colorModeButton = page.locator('.hcc-color-mode-button').last();

    await colorModeButton.click();
    await page.locator('.hcc-color-mode-option[data-mode="light"]').click();
    await expect(page.locator('input[type="color"]').last()).toHaveValue('#ff0000');
    await expect(page.evaluate(() => (window as any).schemeTarget.renderTo.classList.contains('highcharts-light'))).resolves.toBeTruthy();

    await colorModeButton.click();
    await page.locator('.hcc-color-mode-option[data-mode="dark"]').click();
    await expect(page.locator('input[type="color"]').last()).toHaveValue('#00ff00');
    await expect(page.evaluate(() => (window as any).schemeTarget.renderTo.classList.contains('highcharts-dark'))).resolves.toBeTruthy();

    await colorModeButton.click();
    await page.locator('.hcc-color-mode-option[data-mode="single"]').click();
    await expect(page.evaluate(() => (window as any).schemeTarget.renderTo.classList.contains('highcharts-light'))).resolves.toBeFalsy();
    await expect(page.evaluate(() => (window as any).schemeTarget.renderTo.classList.contains('highcharts-dark'))).resolves.toBeFalsy();
  });

  test('allows the color mode dropdown to overflow the group container without clipping', async ({ page }) => {
    await page.goto('http://localhost:8080');

    await page.evaluate(async () => {
      const Controls = (await import('/js/controls.js')).default;
      const container = document.createElement('div');
      document.body.appendChild(container);
      new Controls(container, {
        controls: [{
          group: 'Theme',
          controls: [{
            type: 'color',
            path: 'chart.backgroundColor',
            value: '#123456'
          }]
        }]
      });
      (window as any).overflowGroupControl = true;
    });

    await page.waitForFunction(() => !!(window as any).overflowGroupControl);
    const groupControls = page.locator('.hcc-group-controls').first();
    await expect(groupControls).toHaveCSS('overflow', 'visible');
    await page.locator('.hcc-color-mode-button').first().click();
    await expect(page.locator('.hcc-color-mode-menu').first()).toBeVisible();
  });

  test('updates output text and demo state when standalone controls change', async ({ page }) => {
    const colorInput = page.locator('#color-control-container input[type="color"]');
    await colorInput.evaluate((input: HTMLInputElement) => {
      input.value = '#ff0000';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(page.locator('#color-output')).toHaveText('Color changed to: #ff0000');

    const booleanToggle = page.locator('#boolean-control-container .hcc-toggle-slider');
    await booleanToggle.click();
    await expect(page.locator('#boolean-control-container input[type="checkbox"]')).toBeChecked();
    await expect(page.locator('#boolean-output')).toHaveText('State: true');
    await expect(page.locator('#boolean-demo-box')).toHaveCSS('display', 'block');

    const numberInput = page.locator('#number-control-container input[type="range"]');
    await numberInput.evaluate((input: HTMLInputElement) => {
      input.value = '28';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(page.locator('#number-output')).toHaveText('Value: 28px');

    const selectButtons = page.locator('#select-control-container .hcc-button');
    await selectButtons.nth(2).click();
    await expect(page.locator('#select-output')).toHaveText('Alignment: right');
    await expect(page.locator('#select-demo-box')).toHaveCSS('text-align', 'right');

    const textInput = page.locator('#text-control-container input[type="text"]');
    await textInput.fill('Updated Title');
    await expect(page.locator('#text-output')).toHaveText('Title: Updated Title');
    await expect(page.locator('#text-demo-box')).toHaveText('Updated Title');

    const wcTextControl = page.locator('#wc-text-control');
    await wcTextControl.evaluate((el: any) => {
      el.value = 'WC Title';
    });
    await expect(page.locator('#wc-text-output')).toHaveText('Title: WC Title');
  });

  test('supports multi-control rendering without a chart target and programmatic updates', async ({ page }) => {
    await expect(page.locator('#multi-controls-container .hcc-preview-section')).toHaveCount(0);

    const multiColor = page.locator('#multi-controls-container input[type="color"]');
    await multiColor.evaluate((input: HTMLInputElement) => {
      input.value = '#123456';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(page.locator('#theme-bg')).toHaveText('#123456');

    const multiToggle = page.locator('#multi-controls-container .hcc-toggle-slider');
    await multiToggle.click();
    await expect(page.locator('#multi-controls-container input[type="checkbox"]')).toBeChecked();
    await expect(page.locator('#theme-dark')).toHaveText('true');

    const multiRange = page.locator('#multi-controls-container input[type="range"][title="Opacity"]');
    await multiRange.evaluate((input: HTMLInputElement) => {
      input.value = '70';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(page.locator('#theme-opacity')).toHaveText('70%');

    await page.locator('#set-value-btn').click();
    await expect(page.locator('#programmatic-output')).toHaveText('Value: #e74c3c');
  });

  test('supports standalone web component controls with native input-like value updates', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));

    const colorControl = page.locator('#wc-color-control');
    await expect(colorControl.locator('input[type="color"]')).toHaveValue('#3498db');

    await colorControl.evaluate((el: any) => {
      el.value = '#123456';
    });
    await expect(colorControl.locator('input[type="color"]')).toHaveValue('#123456');
    await expect(page.locator('#wc-color-output')).toHaveText('Color changed to: #123456');

    const colorInput = colorControl.locator('input[type="color"]');
    await colorInput.evaluate((input: HTMLInputElement) => {
      input.value = '#ff0000';
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await expect(page.locator('#wc-color-output')).toHaveText('Color changed to: #ff0000');

    const booleanControl = page.locator('#wc-boolean-control');
    await booleanControl.evaluate((el: any) => {
      el.value = true;
    });
    await expect(booleanControl.locator('input[type="checkbox"]')).toBeChecked();
    await expect(page.locator('#wc-boolean-output')).toHaveText('State: true');

    const numberControl = page.locator('#wc-number-control');
    await numberControl.evaluate((el: any) => {
      el.value = 28;
    });
    await expect(numberControl.locator('input[type="range"]')).toHaveValue('28');
    await expect(page.locator('#wc-number-output')).toHaveText('Value: 28px');

    const selectControl = page.locator('#wc-select-control');
    await selectControl.evaluate((el: any) => {
      el.value = 'right';
    });
    await expect(page.locator('#wc-select-output')).toHaveText('Alignment: right');

    await page.locator('#set-wc-value-btn').click();
    await expect(page.locator('#wc-color-output')).toHaveText('Color changed to: #e74c3c');

    expect(errors).toEqual([]);
  });
});
