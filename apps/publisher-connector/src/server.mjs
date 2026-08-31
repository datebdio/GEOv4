import { createServer } from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import { publishWithBrowser } from './automation.mjs';
import { inspectSession } from './session.mjs';
import { platforms } from './platforms.mjs';

const port = Number(process.env.CONNECTOR_PORT ?? 3200);
const token = process.env.CONNECTOR_TOKEN;
const dataDir = process.env.CONNECTOR_DATA_DIR ?? '/data';
const executablePath = process.env.CONNECTOR_CHROME_PATH || undefined;
if (!token) throw new Error('CONNECTOR_TOKEN is required');
await fs.mkdir(dataDir, { recursive: true });
const resultFile = path.join(dataDir, 'idempotency.json');
let results = {};
try { results = JSON.parse(await fs.readFile(resultFile, 'utf8')); } catch {}

async function readBody(request) {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  return JSON.parse(Buffer.concat(chunks).toString('utf8'));
}

function authorize(request, response) {
  if (request.headers.authorization === `Bearer ${token}`) return true;
  response.writeHead(401).end(JSON.stringify({ error: 'unauthorized' }));
  return false;
}

function validateAccountInput(input) {
  if (!input || !platforms[input.platform]) throw new Error('unsupported_platform');
  if (typeof input.account !== 'string' || !input.account.trim()) throw new Error('invalid_account');
  return { platform: input.platform, account: input.account.trim() };
}

const server = createServer(async (request, response) => {
  response.setHeader('content-type', 'application/json');
  if (request.url === '/health') {
    response.end(JSON.stringify({ status: 'ok', platforms: Object.keys(platforms), defaultMode: process.env.CONNECTOR_MODE === 'publish' ? 'publish' : 'draft' }));
    return;
  }
  if (!authorize(request, response)) return;

  if (request.method === 'POST' && request.url === '/v1/sessions/status') {
    try {
      const input = validateAccountInput(await readBody(request));
      const result = await inspectSession(input, { dataDir, executablePath, headless: true });
      response.end(JSON.stringify(result));
    } catch (error) {
      response.writeHead(422).end(JSON.stringify({ error: error instanceof Error ? error.message : 'session_check_failed' }));
    }
    return;
  }

  if (request.method !== 'POST' || request.url !== '/v1/publish') {
    response.writeHead(404).end(JSON.stringify({ error: 'not_found' }));
    return;
  }

  try {
    const input = await readBody(request);
    validateAccountInput(input);
    const key = request.headers['idempotency-key'];
    if (!key || key !== input.idempotencyKey) throw new Error('invalid_idempotency_key');
    if (results[key]) { response.end(JSON.stringify(results[key])); return; }
    const result = await publishWithBrowser(input, {
      dataDir,
      executablePath,
      headless: process.env.CONNECTOR_HEADLESS !== 'false',
      mode: process.env.CONNECTOR_MODE === 'publish' ? 'publish' : 'draft',
    });
    results[key] = result;
    await fs.writeFile(resultFile, JSON.stringify(results, null, 2));
    response.end(JSON.stringify(result));
  } catch (error) {
    response.writeHead(422).end(JSON.stringify({ error: error instanceof Error ? error.message : 'publish_failed' }));
  }
});
server.listen(port, process.env.CONNECTOR_HOST ?? '127.0.0.1');
