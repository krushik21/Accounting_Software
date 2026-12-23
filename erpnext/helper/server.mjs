// Starts the site helper. Usage, on the ERPNext server: node erpnext/helper/server.mjs
// Settings come from the environment, else from erpnext/.env (SITE_HELPER_*).
import { execFile } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHelper } from './helper.mjs';

const here = dirname(fileURLToPath(import.meta.url));
const scripts = join(here, '..', 'scripts');

const file = {};
for (const line of readFileSync(join(here, '..', '.env'), 'utf8').split('\n')) {
  const m = line.match(/^([A-Z_]+)=(.*)$/);
  if (m) file[m[1]] = m[2].replace(/^["']|["']$/g, '');
}
const setting = (name, fallback) => process.env[name] || file[name] || fallback;

/** Runs one of our own scripts. The site name is an argument, never part of a shell command line. */
const run = (command, args, env = {}) =>
  new Promise((resolve, reject) => {
    execFile(
      command,
      args,
      { env: { ...process.env, ...env }, timeout: 20 * 60 * 1000, maxBuffer: 50 * 1024 * 1024 },
      (error, stdout, stderr) => {
        // Only the last lines of the error output are kept for the log; standard output may hold a key.
        if (error) reject(new Error(String(stderr).trim().split('\n').slice(-5).join(' | ')));
        else resolve(stdout);
      },
    );
  });

const runner = {
  exists: async (site) => {
    const out = await run('bash', [join(scripts, 'site-exists.sh'), site]);
    return out.trim().endsWith('yes');
  },
  create: async (site, { resume }) => {
    console.log(`Creating ${site}…`);
    await run('bash', [join(scripts, 'create-site.sh'), site], { SKIP_KEY: '1', RESUME: resume ? '1' : '' });
    console.log(`Created ${site}`);
  },
  makeKey: async (site) => {
    const out = await run('bash', [join(scripts, 'site-key.sh'), site]);
    const apiKey = out.match(/^API key {3}: (\S+)$/m)?.[1];
    const apiSecret = out.match(/^API secret: (\S+)$/m)?.[1];
    if (!apiKey || !apiSecret) throw new Error('the key script printed no key');
    return { apiKey, apiSecret };
  },
};

const port = Number(setting('SITE_HELPER_PORT', '3003'));
const host = setting('SITE_HELPER_HOST', '127.0.0.1');
const { server } = await createHelper({
  runner,
  stateFile: join(here, '.sites.json'),
  token: setting('SITE_HELPER_TOKEN', ''),
  siteUrl: setting('SITE_HELPER_SITE_URL', `http://{site}:${setting('HTTP_PUBLISH_PORT', '8080')}`),
  suffix: setting('SITE_HELPER_SUFFIX', '.localhost'),
  reserved: [setting('SITE_NAME', 'accounting.localhost')],
  log: (message) => console.error(message),
});
server.listen(port, host, () => console.log(`Site helper listening on ${host}:${port}`));
