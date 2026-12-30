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
});
