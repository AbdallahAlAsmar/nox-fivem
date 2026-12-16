#!/usr/bin/env node
// Noxes Cloud Headless Playwright NUI Verifier
// Serves a resource's web/ or html/ directory over loopback HTTP, mocks
// `https://<resource>/<callback>` requests, dispatches a smoke message, and
// captures any console.error / pageerror plus an optional 1280x720 screenshot.

import http from 'http';
import fs from 'fs';
import path from 'path';

const targetDir = process.argv[2];
const screenshotPath = process.argv[3] || null;

if (!targetDir) {
  console.error(JSON.stringify({ passed: false, skipped: true, summary: 'Missing NUI directory argument' }));
  process.exit(2);
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
};

let playwright;
try {
  playwright = await import('playwright');
} catch {
  console.log(
    JSON.stringify({
      passed: true,
      skipped: true,
      errors: [],
      summary: 'Playwright not installed in this environment (runs in Noxes Cloud CPU Verify image).',
    }),
  );
  process.exit(0);
}

const root = path.resolve(targetDir);
const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];
  const safePath = path.normalize(reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, ''));
  const fullPath = path.join(root, safePath);
  if (!fullPath.startsWith(root) || !fs.existsSync(fullPath)) {
    res.writeHead(404);
    res.end('Not found');
    return;
  }
  const ext = path.extname(fullPath).toLowerCase();
  res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
  fs.createReadStream(fullPath).pipe(res);
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();
const url = `http://127.0.0.1:${port}/index.html`;

const errors = [];
const interceptedCallbacks = [];
const browser = await playwright.chromium.launch({ headless: true });

try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push({ kind: 'console.error', text: msg.text() });
  });
  page.on('pageerror', (err) => {
    errors.push({ kind: 'pageerror', text: err.message });
  });

  // Mock FiveM NUI host callbacks cleanly.
  await page.route('https://*/*', async (route) => {
    interceptedCallbacks.push(route.request().url());
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ ok: true }),
    });
  });

  await page.addInitScript(() => {
    window.GetParentResourceName = () => 'noxes_sandbox_resource';
  });

  await page.goto(url, { waitUntil: 'networkidle', timeout: 15000 });
  await page.evaluate(() => {
    window.postMessage({ action: 'open', type: 'show', data: { sandbox: true } }, '*');
  });
  await page.waitForTimeout(250);

  if (screenshotPath) {
    await page.screenshot({ path: screenshotPath, fullPage: true });
  }
} finally {
  await browser.close();
  server.close();
}

const passed = errors.length === 0;
console.log(
  JSON.stringify({
    passed,
    skipped: false,
    errors,
    interceptedCallbacks,
    screenshotPath,
    summary: passed
      ? `NUI verified cleanly (${interceptedCallbacks.length} callback(s) mocked)`
      : `NUI failed with ${errors.length} runtime error(s)`,
  }),
);
process.exit(passed ? 0 : 1);
