import { expect, test } from '@playwright/test';

test('a full match against the bot, then play again', async ({ page }) => {
  test.setTimeout(300000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.goto('/last-shell/');
  await page.getByPlaceholder('Your name').fill('Tester');
  await page.locator('select').nth(0).selectOption('casino');
  await page.locator('select').nth(1).selectOption('1');
  await page.getByRole('button', { name: 'Play vs Bot' }).click();
  await expect(page.getByText('TESTER (YOU)')).toBeVisible();
  const result = page.locator('.results h2');
  const until = Date.now() + 240000;
  while (Date.now() < until && !(await result.isVisible())) {
    const pick = page.getByRole('button', { name: 'Pick up the shotgun' });
    if (await pick.isVisible()) {
      await pick.click();
      await page.getByRole('button', { name: 'Shoot opponent' }).click();
    } else await page.waitForTimeout(700);
  }
  await expect(result).toHaveText(/YOU SURVIVED|YOU LOST/);
  await page.getByRole('button', { name: 'Play again' }).click();
  await expect(result).toBeHidden();
  await expect(page.getByText('SINGLE ROUND')).toBeVisible();
  expect(errors).toEqual([]);
});

test('reduced flashing and how to play from the settings menu', async ({ page }) => {
  await page.goto('/last-shell/?mock=saloon');
  await page.getByRole('button', { name: 'Settings' }).click();
  await page.getByLabel('Reduced flashing').check();
  expect(await page.evaluate(() => localStorage.getItem('last-shell-reduced-flashing'))).toBe('true');
  await page.getByRole('button', { name: 'How to play' }).click();
  await expect(page.getByRole('heading', { name: 'How to play' })).toBeVisible();
  await expect(page.getByText('Polarity Switch')).toBeVisible();
  await page.getByRole('button', { name: 'Got it' }).click();
  await page.reload();
  await page.getByRole('button', { name: 'Settings' }).click();
  await expect(page.getByLabel('Reduced flashing')).toBeChecked();
});

test('the game refuses hub launches from origins other than Game Hub', async ({ page }) => {
  await page.goto('/last-shell/#game-hub=abc&parent=https%3A%2F%2Fevil.example');
  await expect(page.getByText('Open the match from its Game Hub lobby.')).toBeVisible();
});
