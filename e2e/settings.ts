import type { Page } from '@playwright/test';

/** Opens the settings at the part of this name */
export async function openSettings(page: Page, part: string) {
  await page.click('#open-settings');
  await turnTo(page, part);
}

/** To another part of the open settings. Where they are narrow, the list has to come back first. */
export async function turnTo(page: Page, part: string) {
  const list = page.locator('#settings-parts > nav');
  if (!(await list.isVisible())) await page.locator('#settings-parts section:visible h3 button').click();
  await list.getByText(part, { exact: true }).click();
}
