import { bootstrapSession } from './session.mjs';
import { platforms } from './platforms.mjs';

function arg(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const platform = arg('--platform');
const account = arg('--account');
const dataDir = arg('--data-dir') ?? process.env.CONNECTOR_DATA_DIR ?? './.publisher-data';
const executablePath = arg('--chrome-path') ?? process.env.CONNECTOR_CHROME_PATH ?? undefined;
const timeoutMs = Number(arg('--timeout-ms') ?? 10 * 60_000);

if (!platform || !platforms[platform] || !account) {
  console.error('Usage: pnpm --filter @geov4/publisher-connector bootstrap-session -- --platform <zhihu|baijiahao|toutiao|sohu> --account <account> [--data-dir <path>] [--chrome-path <path>]');
  process.exit(2);
}

console.error(`Opening ${platform} login/editor for account "${account}". Complete authentication in the browser window; passwords and cookies stay inside the connector profile.`);
try {
  const result = await bootstrapSession({ platform, account }, {
    dataDir,
    executablePath,
    bootstrapTimeoutMs: timeoutMs,
    onProgress(state) { console.error(`session=${state.status} url=${state.currentUrl}`); },
  });
  console.log(JSON.stringify(result, null, 2));
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exit(1);
}
