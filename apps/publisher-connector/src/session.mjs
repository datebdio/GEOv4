import fs from 'node:fs/promises';
import path from 'node:path';
import chromium from '@sparticuz/chromium';
import puppeteer from 'puppeteer-core';
import { platforms } from './platforms.mjs';

const authenticationUrlPattern = /(?:login|passport|signin|sign-in|auth|account\/login)/i;

export function sanitizeAccount(account) {
  if (typeof account !== 'string' || !account.trim()) throw new Error('invalid_account');
  const sanitized = account.trim().replace(/[^a-zA-Z0-9_.-]/g, '_').slice(0, 160);
  if (sanitized === '.' || sanitized === '..') return sanitized.replaceAll('.', '_');
  return sanitized;
}

export function profilePath(dataDir, platform, account) {
  if (!platforms[platform]) throw new Error('unsupported_platform');
  const base = path.resolve(dataDir, 'profiles', platform);
  const target = path.resolve(base, sanitizeAccount(account));
  if (target === base || !target.startsWith(`${base}${path.sep}`)) throw new Error('invalid_account');
  return target;
}

export function authenticationRequiredForUrl(url) {
  return authenticationUrlPattern.test(String(url ?? ''));
}

async function exists(target) {
  try { await fs.stat(target); return true; } catch (error) { if (error?.code === 'ENOENT') return false; throw error; }
}

async function browserExecutable(config) {
  return config.executablePath || await chromium.executablePath();
}

export async function launchProfileBrowser(input, config, options = {}) {
  const platform = platforms[input.platform];
  if (!platform) throw new Error('unsupported_platform');
  const profile = profilePath(config.dataDir, input.platform, input.account);
  await fs.mkdir(profile, { recursive: true });
  await fs.mkdir('/tmp/fonts', { recursive: true });
  const browser = await puppeteer.launch({
    args: chromium.args,
    executablePath: await browserExecutable(config),
    headless: options.headless ?? config.headless ?? true,
    userDataDir: profile,
    defaultViewport: { width: 1440, height: 1000 },
  });
  const page = (await browser.pages())[0] ?? await browser.newPage();
  return { browser, page, profile, platform };
}

async function anyVisible(page, selectors) {
  for (const selector of selectors) {
    const handle = await page.$(selector);
    if (handle && await handle.isVisible()) return true;
  }
  return false;
}

export async function classifySessionPage(page, platform) {
  const currentUrl = page.url();
  if (authenticationRequiredForUrl(currentUrl)) return { status: 'authentication_required', currentUrl };
  if (await anyVisible(page, platform.editor)) return { status: 'ready', currentUrl };
  return { status: 'unknown', currentUrl };
}

export async function inspectSession(input, config) {
  const platform = platforms[input.platform];
  if (!platform) throw new Error('unsupported_platform');
  const profile = profilePath(config.dataDir, input.platform, input.account);
  if (!await exists(profile)) {
    return { status: 'authentication_required', currentUrl: platform.url, profileExists: false, checkedAt: new Date().toISOString() };
  }
  const { browser, page } = await launchProfileBrowser(input, config, { headless: true });
  try {
    await page.goto(platform.url, { waitUntil: 'domcontentloaded', timeout: config.navigationTimeoutMs ?? 60_000 });
    const result = await classifySessionPage(page, platform);
    return { ...result, profileExists: true, checkedAt: new Date().toISOString() };
  } finally {
    await browser.close();
  }
}

export async function bootstrapSession(input, config) {
  const timeoutMs = config.bootstrapTimeoutMs ?? 10 * 60_000;
  const { browser, page, platform, profile } = await launchProfileBrowser(input, config, { headless: false });
  const startedAt = Date.now();
  try {
    await page.goto(platform.url, { waitUntil: 'domcontentloaded', timeout: config.navigationTimeoutMs ?? 60_000 });
    for (;;) {
      const state = await classifySessionPage(page, platform);
      config.onProgress?.(state);
      if (state.status === 'ready') {
        const evidenceDir = path.join(config.dataDir, 'evidence');
        await fs.mkdir(evidenceDir, { recursive: true });
        const evidence = path.join(evidenceDir, `session-${input.platform}-${sanitizeAccount(input.account)}.png`);
        await page.screenshot({ path: evidence, fullPage: true });
        return { ...state, profile, evidence, authenticatedAt: new Date().toISOString() };
      }
      if (Date.now() - startedAt >= timeoutMs) throw new Error('session_bootstrap_timeout');
      await new Promise((resolve) => setTimeout(resolve, 2000));
    }
  } finally {
    await browser.close();
  }
}
