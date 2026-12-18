// Rendert ein SVG als quadratisches PNG: node scripts/render-icon.mjs <svg> <png> [groesse]
import { chromium } from '@playwright/test';
import fs from 'node:fs';
const [src, out, size = '1024'] = process.argv.slice(2);
const n = Number(size);
const svg = fs.readFileSync(src, 'utf8').replace('<svg ', `<svg width="${n}" height="${n}" `);
const browser = await chromium.launch({ channel: 'chrome' });
const page = await browser.newPage({ viewport: { width: n, height: n } });
await page.setContent(`<html><body style="margin:0">${svg}</body></html>`);
await page.screenshot({ path: out });
await browser.close();
