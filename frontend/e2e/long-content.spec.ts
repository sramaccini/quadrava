import { expect, test } from '@playwright/test';

/** Content larger than its room, where the browser lays it out: long badges in the tables, a graph wider than its box. */
test.describe('Long content', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('lc.language', 'en'));
  });

  test('a badge with a long text is shortened in its column and shows it whole in the tooltip', async ({ page }) => {
    await page.goto('/showcase/showcase-tables');
    const badge = page.locator('lc-table lc-badge').first();
    await expect(badge).toBeVisible();
    await badge.hover();
    await expect(page.locator('.ant-tooltip')).toHaveCount(0);
    await page.mouse.move(0, 0);
    // The demo has only short statuses: the text of one is made as long as the name of a status can be.
    const text = 'Waiting for the approval of the customer and of the supplier';
    await badge.locator('nz-tag').evaluate((tag, long) => {
      const node = [...tag.childNodes].find((n) => n.nodeType === Node.TEXT_NODE && n.textContent?.trim());
      node!.textContent = long;
    }, text);
    expect((await badge.boundingBox())!.width).toBeLessThanOrEqual(210);
    await badge.hover();
    await expect(page.locator('.ant-tooltip')).toBeVisible();
  });

  test('a graph wider than its box opens with the current node in view, without moving the page or the focus', async ({ page }) => {
    await page.setViewportSize({ width: 420, height: 800 });
    await page.goto('/showcase/showcase-tasks');
    const status = page.locator('[data-node-id="task-status"] button').first();
    // The task goes to its last status, in the last column of the graph.
    for (const move of ['Start', 'Finish']) {
      await status.click();
      await page.getByRole('menuitem', { name: move }).click();
      await expect(page.getByRole('menu')).toHaveCount(0);
    }
    await expect(status).toContainText('Done');
    await status.click();
    // An open window blocks the scrolling of the page and resets scrollY: the place of a button of the page tells more.
    const place = () => status.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const before = await place();
    await page.getByRole('menuitem', { name: 'View the workflow' }).click();
    const dialog = page.getByRole('dialog');
    const canvas = dialog.locator('lc-graph .canvas');
    await expect(canvas).toBeVisible();
    await expect.poll(() => canvas.evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
    await expect
      .poll(() =>
        canvas.evaluate((el) => {
          const box = el.getBoundingClientRect();
          const node = el.querySelector('g.current rect')!.getBoundingClientRect();
          return node.left >= box.left && node.right <= box.right && node.top >= box.top && node.bottom <= box.bottom;
        }),
      )
      .toBe(true);
    expect(await canvas.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
    expect(await place()).toBe(before);
    expect(await canvas.evaluate((el) => el.contains(document.activeElement))).toBe(false);
  });
});
