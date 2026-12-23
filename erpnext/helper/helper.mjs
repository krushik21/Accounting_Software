// The site helper: creates a company's ERPNext site and makes its key, for the accounting service.
// It runs on the ERPNext server because only that machine may create sites. It can do nothing else:
// no deleting, no commands from the caller, and keys only for sites it created, for their owner.
import { createHash, timingSafeEqual } from 'node:crypto';
import { createServer } from 'node:http';
import { readFile, rename, writeFile } from 'node:fs/promises';

// Lower case with at least one dot, so it can never be read as an option or a path.
const SITE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const OWNER = /^[A-Za-z0-9-]{1,64}$/;

class Refused extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const digest = (value) => createHash('sha256').update(value).digest();

/**
 * `runner` does the real work: exists(site), create(site, { resume }), makeKey(site).
 * The state file remembers which sites were made here and for whom. Keys are never written to it.
 */
export async function createHelper({ runner, stateFile, token, siteUrl, suffix, reserved = [], log }) {
  if (!token || token.length < 32) throw new Error('SITE_HELPER_TOKEN must be at least 32 characters');

  let sites = {};
  try {
    sites = JSON.parse(await readFile(stateFile, 'utf8'));
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  // A creation that was running when the helper stopped is not running any more.
  for (const s of Object.values(sites)) if (s.state === 'creating') s.state = 'failed';

  let writing = Promise.resolve();
  const save = () => {
    writing = writing.then(async () => {
      await writeFile(`${stateFile}.tmp`, JSON.stringify(sites, null, 2), { mode: 0o600 });
      await rename(`${stateFile}.tmp`, stateFile);
    });
    return writing;
  };

  // One site at a time: creating two at once would fight over the same database server.
  let queue = Promise.resolve();

  const check = (siteName, owner) => {
    if (typeof siteName !== 'string' || siteName.length > 100 || !SITE.test(siteName))
      throw new Refused(400, 'The site name must be lower case letters, digits, hyphens and dots, for example acme.localhost');
    if (suffix && !siteName.endsWith(suffix))
      throw new Refused(400, `The site name must end with ${suffix}`);
    if (reserved.includes(siteName)) throw new Refused(409, 'This site name is reserved');
    if (typeof owner !== 'string' || !OWNER.test(owner)) throw new Refused(400, 'Owner is missing');
  };

  const mine = (siteName, owner) => {
    const s = sites[siteName];
    if (s && s.owner !== owner)
      throw new Refused(409, 'This site name is already taken. Use another one.');
    return s;
  };

  const view = (siteName, s) => ({
    siteName,
    state: s?.state ?? 'none',
    ...(s?.state === 'ready' ? { baseUrl: siteUrl.replace('{site}', siteName) } : {}),
  });

  async function create(siteName, owner) {
    check(siteName, owner);
    const current = mine(siteName, owner);
    if (current && current.state !== 'failed') return view(siteName, current);
    const resume = Boolean(current) && (await runner.exists(siteName));
    if (!current && (await runner.exists(siteName)))
      throw new Refused(409, 'A site with this name already exists. Paste its key instead.');
    // Another request may have claimed the name while we were looking.
    const claimed = mine(siteName, owner);
    if (claimed && claimed.state !== 'failed') return view(siteName, claimed);

    sites[siteName] = { owner, state: 'creating' };
    await save();
    queue = queue.then(async () => {
      try {
        await runner.create(siteName, { resume });
        sites[siteName].state = 'ready';
      } catch (e) {
        sites[siteName].state = 'failed';
        log(`Creating ${siteName} failed: ${e.message}`);
      }
      await save();
    });
    return view(siteName, sites[siteName]);
  }

  // Two requests at once get the same key: a second one would replace the first's secret.
  const making = new Map();

  async function key(siteName, owner) {
    check(siteName, owner);
    const s = mine(siteName, owner);
    if (s?.state !== 'ready') throw new Refused(409, 'The site is not ready');
    if (!making.has(siteName))
      making.set(siteName, runner.makeKey(siteName).finally(() => making.delete(siteName)));
    const made = await making.get(siteName);
    return { ...view(siteName, s), apiKey: made.apiKey, apiSecret: made.apiSecret };
  }

  const authorised = (req) =>
    timingSafeEqual(digest(req.headers.authorization ?? ''), digest(`Bearer ${token}`));

  async function body(req) {
    let text = '';
    for await (const chunk of req) {
      text += chunk;
      if (text.length > 2000) throw new Refused(413, 'Request too large');
    }
    try {
      return JSON.parse(text || '{}');
    } catch {
      throw new Refused(400, 'Not JSON');
    }
  }

  const server = createServer((req, res) => {
    const send = (status, data) => {
      res.writeHead(status, { 'content-type': 'application/json', 'cache-control': 'no-store' });
      res.end(JSON.stringify(data));
    };
    (async () => {
      if (!authorised(req)) throw new Refused(401, 'Not allowed');
      const url = new URL(req.url, 'http://helper');
      const match = url.pathname.match(/^\/sites(?:\/([^/]+?)(\/key)?)?$/);
      if (!match) throw new Refused(404, 'Not found');
      const [, name, isKey] = match;
      if (req.method === 'POST' && !name) {
        const { siteName, owner } = await body(req);
        return send(202, await create(siteName, owner));
      }
      if (req.method === 'GET' && name && !isKey) {
        const owner = url.searchParams.get('owner') ?? '';
        check(name, owner);
        return send(200, view(name, mine(name, owner)));
      }
      if (req.method === 'POST' && name && isKey) {
        const { owner } = await body(req);
        return send(200, await key(name, owner));
      }
      throw new Refused(404, 'Not found');
    })().catch((e) => {
      if (e instanceof Refused) return send(e.status, { message: e.message });
      log(`Request failed: ${e.message}`);
      send(500, { message: 'The site helper could not do this. See its log.' });
    });
  });

  return { server, idle: () => queue.then(() => writing) };
}
