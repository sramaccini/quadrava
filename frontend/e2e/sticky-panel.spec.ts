import { expect, test, type Locator, type Page } from '@playwright/test';

/** Child of a grid with `sticky` and `stickyHeader` (last block of the layout containers showcase). */
test.describe('Sticky panel of a grid', () => {
  async function open(page: Page, width = 1400): Promise<Locator> {
    await page.setViewportSize({ width, height: 700 });
    await page.addInitScript(() => localStorage.setItem('lc.language', 'en'));
    await page.goto('/showcase/showcase-containers');
    await expect(page.locator('[data-node-id="sticky-table-3"] tbody tr').nth(1)).toBeVisible();
    return page.locator('[data-node-id="sticky-side"]');
  }
  const top = async (l: Locator): Promise<number> => (await l.boundingBox())!.y;
  const scrollPageTo = (page: Page, panel: Locator, extra: number): Promise<void> =>
    panel.evaluate((el, by) => window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY + by), extra);

  test('stays near the top of the window while the page scrolls, with its own scroll and its first row fixed', async ({ page }) => {
    const panel = await open(page);
    await scrollPageTo(page, panel, 300);
    await expect.poll(async () => Math.round(await top(panel))).toBe(12);
    expect((await panel.boundingBox())!.height).toBeLessThanOrEqual(700 - 24);

    // From the keyboard: the panel takes the focus and scrolls, the first row does not move.
    await expect(panel).toHaveAttribute('tabindex', '0');
    await panel.focus();
    await page.keyboard.press('End');
    await expect.poll(() => panel.evaluate((el) => el.scrollTop)).toBeGreaterThan(50);
    const head = page.locator('[data-node-id="sticky-head"]');
    await expect.poll(async () => Math.abs((await top(head)) - (await top(panel)))).toBeLessThan(2);

    // Going back with Shift+Tab, the focused field stops under the fixed row.
    await page.getByLabel('Notes', { exact: true }).last().focus();
    const headBottom = (await top(head)) + (await head.boundingBox())!.height;
    for (let i = 0; i < 11; i++) await page.keyboard.press('Shift+Tab');
    await expect(page.locator('[data-node-id="sticky-owner"] input')).toBeFocused();
    expect(await top(page.locator('[data-node-id="sticky-owner"] input'))).toBeGreaterThanOrEqual(headBottom);
  });

  test('in a single column and on paper it is a component like the others', async ({ page }) => {
    const panel = await open(page, 600);
    const style = (): Promise<string[]> => panel.evaluate((el) => [getComputedStyle(el).position, getComputedStyle(el).maxHeight, getComputedStyle(el).overflowY]);
    expect(await style()).toEqual(['static', 'none', 'visible']);
    await expect(panel).not.toHaveAttribute('tabindex');
    await page.setViewportSize({ width: 1400, height: 700 });
    expect((await style())[0]).toBe('sticky');
    await page.emulateMedia({ media: 'print' });
    expect(await style()).toEqual(['static', 'none', 'visible']);
  });

  test('a list opened from the panel is not cut and follows its scroll', async ({ page }) => {
    const panel = await open(page);
    await scrollPageTo(page, panel, 300);
    const select = panel.locator('nz-select');
    await select.click();
    const option = page.locator('.ant-select-item-option').first();
    await expect(option).toBeVisible();
    const distance = async (): Promise<number> => (await top(option)) - (await top(select));
    const before = await distance();
    await panel.evaluate((el) => el.scrollBy(0, 20));
    await expect.poll(async () => Math.abs((await distance()) - before)).toBeLessThanOrEqual(1);
  });

  test('the suggestions of a field at the bottom of the panel are not cut by its scroll', async ({ page }) => {
    const panel = await open(page);
    await scrollPageTo(page, panel, 300);
    const field = panel.getByRole('combobox', { name: 'Contact' });
    // The field at the lower edge of the panel: the list goes past it, or above the field.
    await field.evaluate((el) => el.scrollIntoView({ block: 'end' }));
    await scrollPageTo(page, panel, 0);
    await field.pressSequentially('s');
    const option = page.getByRole('option', { name: 'Smith Ltd' });
    await expect(option).toBeVisible();
    // What the user would click there is the option itself, not what covers it.
    await option.click();
    await expect(field).toHaveValue('Smith Ltd');
    await expect(option).toBeHidden();
  });
});
