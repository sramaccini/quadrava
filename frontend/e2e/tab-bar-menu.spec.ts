import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('lc.language', 'en');
    localStorage.setItem('lc.theme', 'light');
  });
  await page.goto('/showcase/showcase-tasks');
});

test('an item of the «…» of a bar of links opens wherever its row is clicked, edges included', async ({ page }) => {
  await page.getByRole('button', { name: 'More showcase pages' }).click();
  const item = page.getByRole('menuitem', { name: 'Advanced tables' });
  await expect(item).toBeVisible();
  const row = (await item.locator('xpath=..').boundingBox())!;
  // The top left corner of the row, where NG-ZORRO puts the padding of the item.
  await page.mouse.click(row.x + 2, row.y + 2);
  await expect(page).toHaveURL(/showcase-advanced-tables/);
  await expect(page.getByRole('heading', { level: 1, name: 'Showcase: advanced tables' })).toBeVisible();
});

test('the keyboard still opens an item of the «…»', async ({ page }) => {
  await page.getByRole('button', { name: 'More showcase pages' }).click();
  await expect(page.getByRole('menuitem', { name: 'Advanced tables' })).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/showcase-advanced-tables/);
});
