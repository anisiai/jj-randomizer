import { expect, test } from '@playwright/test';

test('Spin → Start round → the countdown runs and the round finishes', async ({ page }) => {
  await page.clock.install(); // control time, so the test doesn't wait two real minutes
  await page.goto('/');

  await page.getByRole('button', { name: 'Spin' }).click();

  // After a spin: a song with its Spotify link, and a challenge with its category.
  await expect(page.getByRole('region', { name: 'Song' })).toBeVisible();
  await expect(page.getByRole('link', { name: /in Spotify/ })).toHaveAttribute('href', /open\.spotify\.com/);
  await expect(page.getByRole('region', { name: 'Challenge' })).toContainText(
    /Technique|Timing|Teamwork|Difficulty|Presentation/i,
  );

  await page.getByRole('button', { name: 'Start round' }).click();
  const clock = page.getByTestId('clock');
  await expect(clock).toHaveText('2:00');

  await page.clock.runFor(36_000);
  await expect(clock).toHaveText('1:24');

  await page.clock.runFor(90_000);
  await expect(clock).toHaveText('Done');
  await expect(page.getByRole('button', { name: 'Spin again' })).toBeVisible();
});

test('the round length setting is used and remembered', async ({ page }) => {
  await page.goto('/');
  await page.getByLabel('Round').selectOption('90');
  await page.reload();
  await expect(page.getByLabel('Round')).toHaveValue('90');

  await page.getByRole('button', { name: 'Spin' }).click();
  await page.getByRole('button', { name: 'Start round' }).click();
  await expect(page.getByTestId('clock')).toHaveText('1:30');
});
