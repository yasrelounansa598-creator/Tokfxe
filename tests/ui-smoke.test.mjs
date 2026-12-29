import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';
import { after, before, test } from 'node:test';
import { chromium } from 'playwright';

const port = 4173;
const baseUrl = `http://127.0.0.1:${port}`;
let server;
let browser;

before(async () => {
  server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', String(port), '--strictPort'], {
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, CI: 'true' },
  });

  let ready = false;
  for (let attempt = 0; attempt < 60; attempt += 1) {
    if (server.exitCode !== null) {
      throw new Error('Vite preview exited before becoming ready.');
    }
    try {
      const response = await fetch(baseUrl);
      if (response.ok) {
        ready = true;
        break;
      }
    } catch {
      // The preview server is still starting.
    }
    await delay(500);
  }
  assert.equal(ready, true, 'Vite preview server should become ready');

  browser = await chromium.launch({
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage'],
  });
});

after(async () => {
  await browser?.close();
  if (server && server.exitCode === null) {
    server.kill('SIGTERM');
  }
});

test('production web app renders and core guest navigation/auth validation work', async () => {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
  page.setDefaultTimeout(5_000);
  const pageErrors = [];
  page.on('pageerror', (error) => pageErrors.push(error.message));

  await page.goto(baseUrl, { waitUntil: 'domcontentloaded' });
  await page.locator('#root > *').waitFor({ state: 'attached' });
  assert.match(await page.title(), /Tok Fxe/);

  const explore = page.getByRole('button', { name: 'استكشف' });
  await explore.click();
  assert.equal(await explore.getAttribute('aria-current'), 'page');

  const home = page.getByRole('button', { name: 'الرئيسية' });
  await home.click();
  assert.equal(await home.getAttribute('aria-current'), 'page');

  await page.getByRole('button', { name: 'صفحتي' }).click();
  await page.getByText('تسجيل الدخول إلى Tok Fxe').waitFor();

  // The email field uses native HTML required/type=email validation. A real
  // click is blocked by the browser before React's submit handler runs.
  const email = page.locator('form input[type="email"]').first();
  const submit = page.locator('form').first().locator('button[type="submit"]');
  await submit.click();
  assert.equal(
    await email.evaluate((element) => element.validity.valueMissing),
    true,
    'empty email should be blocked by native required-field validation',
  );

  await email.fill('not-an-email');
  assert.equal(
    await email.evaluate((element) => element.validity.typeMismatch),
    true,
    'malformed email should be blocked by native email validation',
  );

  assert.deepEqual(pageErrors, [], 'the page should not emit uncaught JavaScript errors');
  await page.close();
});
