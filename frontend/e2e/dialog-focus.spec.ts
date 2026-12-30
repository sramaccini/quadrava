import { expect, test } from '@playwright/test';

/** Focus in the windows of the demo: what jsdom cannot see, because the focus trap needs a real layout. */
test.describe('Windows: focus while opening', () => {
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('lc.language', 'en'));
  });

  test('a field the user is typing in keeps the focus when the opening animation of a form window ends', async ({ page }) => {
    await page.goto('/showcase/showcase-fields');
    // A slow opening, so that the user is in the field before the animation ends (as on a slow machine).
    await page.addStyleTag({ content: '.lc-dialog-form .ant-modal.ant-zoom-enter-active { animation-duration: 1.5s !important; }' });
    await page.getByRole('button', { name: 'New contact' }).click();
    const dialog = page.getByRole('dialog');
    const name = dialog.getByLabel('Full name');
    // focus() does not wait for the window to stand still, like a user clicking while it grows.
    await name.focus();
    await page.keyboard.type('One');
    const modal = dialog.locator('.ant-modal');
    await expect.poll(() => modal.evaluate((el) => el.getAnimations().length)).toBe(0);
    await page.keyboard.type(' two');
    await expect(name).toBeFocused();
    await expect(name).toHaveValue('One two');
    await expect(dialog).toBeVisible();
  });

  test('a field reached before the first frame of the window keeps the focus', async ({ page }) => {
    await page.goto('/showcase/showcase-fields');
    await page.getByRole('button', { name: 'New contact' }).waitFor();
    // As soon as the field is in the page, before the browser draws a frame, the focus goes to it.
    await page.evaluate(() => {
      const observer = new MutationObserver(() => {
        const field = document.querySelector<HTMLInputElement>('.lc-dialog-form lc-form input');
        if (!field) return;
        observer.disconnect();
        field.focus();
      });
      observer.observe(document.body, { childList: true, subtree: true });
    });
    await page.getByRole('button', { name: 'New contact' }).click();
    const dialog = page.getByRole('dialog');
    await expect.poll(() => dialog.locator('.ant-modal').evaluate((el) => el.getAnimations().length)).toBe(0);
    await expect(dialog.getByLabel('Full name')).toBeFocused();
  });

  test('when the user is not in the window yet, the focus goes inside it but not to the cross', async ({ page }) => {
    await page.goto('/showcase/showcase-fields');
    await page.getByRole('button', { name: 'New contact' }).click();
    const dialog = page.getByRole('dialog');
    await expect(dialog.locator('.ant-modal')).toBeVisible();
    await expect.poll(() => dialog.locator('.ant-modal').evaluate((el) => el.getAnimations().length)).toBe(0);
    await expect.poll(() => dialog.evaluate((el) => el.contains(document.activeElement))).toBe(true);
    await expect(dialog.getByRole('button', { name: 'Close' })).not.toBeFocused();
  });
});
