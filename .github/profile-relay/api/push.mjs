import { createHash, createHmac, createSign, timingSafeEqual } from 'node:crypto';

const owner = 57771655;
const profile = 1508602664;
const endpoint = 'https://api.github.com';
const dispatch = '/repos/enesgurdag/enesgurdag/actions/workflows/portfolio.yml/dispatches';
const json = value => Buffer.from(JSON.stringify(value)).toString('base64url');

function signedAppToken(appId, privateKey) {
  const now = Math.floor(Date.now() / 1000);
  const data = json({ alg:'RS256', typ:'JWT' }) + '.' + json({ iat:now-60, exp:now+300, iss:appId });
  return data + '.' + createSign('RSA-SHA256').update(data).sign(privateKey, 'base64url');
}

async function post(path, token, body) {
  const response = await fetch(endpoint + path, {
    method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2400),
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: 'Bearer ' + token,
      'Content-Type': 'application/json',
      'User-Agent': 'enesgurdag-portfolio-refresh',
      'X-GitHub-Api-Version': '2026-03-10',
    },
    body: JSON.stringify(body),
  });
  if (!response.ok) throw Object.assign(Error('GitHub request failed'), {status: response.status});
  return response.json();
}

let access;
async function installationToken() {
  if (access && Date.parse(access.expires_at)>Date.now()+60000) return access.token;
  const { APP_ID, INSTALLATION_ID, APP_KEY_BASE64 } = process.env;
  if (!/^\d+$/.test(INSTALLATION_ID) || !APP_ID || !APP_KEY_BASE64) throw Error('Not configured');
  const jwt = signedAppToken(APP_ID, Buffer.from(APP_KEY_BASE64, 'base64'));
  const result = await post('/app/installations/'+INSTALLATION_ID+'/access_tokens', jwt,
    { repository_ids: [profile], permissions: { actions:'write' } });
  if (!result.token) throw Error('Token unavailable');
  access = result;
  return result.token;
}

function sender(data, raw, signature) {
  if (!/^sha256=[a-f0-9]{64}$/.test(signature)) return null;
  const supplied = Buffer.from(signature.slice(7), 'hex');
  const matches = secret => timingSafeEqual(createHmac('sha256', secret).update(raw).digest(), supplied);
  const { EVENTS_WEBHOOK_SECRET, SIGNING_ROOT } = process.env;
  if (EVENTS_WEBHOOK_SECRET && matches(EVENTS_WEBHOOK_SECRET)) return 'app';
  const id = data?.repository?.id;
  if (!Number.isSafeInteger(id) || !SIGNING_ROOT) return null;
  const perRepo = createHmac('sha256', SIGNING_ROOT).update('repo:'+id).digest('hex');
  return matches(perRepo) ? 'direct' : null;
}

const ignored = () => new Response(null,{status:204});
const forbidden = () => new Response(null,{status:403});

// Suppress immediate duplicate deliveries on the same warm instance.
// GitHub Actions also serializes and rechecks actual metadata before publishing.
const deliveries = new Map();
async function trigger() {
  const token = await installationToken();
  let receipt;
  try {
    receipt = await post(dispatch, token, {ref:'main'});
  } catch (error) {
    if (error.status !== 401) throw error;
    if (access?.token === token) access = undefined;
    receipt = await post(dispatch, await installationToken(), {ref:'main'});
  }
  if (!Number.isSafeInteger(receipt.workflow_run_id)) throw Error('Missing dispatch receipt');
  return receipt.workflow_run_id;
}

export async function POST(request) {
  if (!process.env.SIGNING_ROOT && !process.env.EVENTS_WEBHOOK_SECRET) return new Response(null,{status:503});
  const raw = Buffer.from(await request.arrayBuffer());
  let data;
  try { data = JSON.parse(raw); } catch { return new Response(null,{status:400}); }
  const source = sender(data, raw, request.headers.get('x-hub-signature-256'));
  if (!source) return forbidden();
  const event = request.headers.get('x-github-event');
  const fromApp = source === 'app';
  if (fromApp) {
    // GitHub sends the application ping before it has an installation.
    if (event === 'ping') return ignored();
    const id = data?.installation?.id;
    if (!Number.isSafeInteger(id) || String(id) !== process.env.EVENTS_INSTALLATION_ID) return forbidden();
    if (event === 'installation' || event === 'installation_repositories') return ignored();
  }
  const repo = data?.repository;
  if (!Number.isSafeInteger(repo?.id) || repo.owner?.id !== owner) return forbidden();
  if (repo.id === profile || repo.fork !== false) return fromApp ? ignored() : forbidden();
  if (event === 'ping') return ignored();
  if (fromApp && event === 'repository') {
    if (!['created','renamed','privatized','publicized','deleted','transferred'].includes(data.action)) return ignored();
  } else {
    if (event !== 'push' || !/^refs\/(heads|tags)\//.test(data.ref) || !data.after) return new Response(null,{status:422});
    // Dedicated hooks already dispatch these pushes, even on a different instance.
    const direct = (process.env.DIRECT_REPOSITORY_IDS || '').split(',');
    if (fromApp && direct.includes(String(repo.id))) return ignored();
  }
  // Only the fixed destination and branch are sent to the public workflow.
  const key = createHash('sha256').update(raw).digest('hex');
  const now = Date.now();
  for (const [id, item] of deliveries) {
    if (item.until < now) deliveries.delete(id);
  }
  if (!deliveries.has(key)) {
    if (deliveries.size >= 512) deliveries.delete(deliveries.keys().next().value);
    deliveries.set(key, {until:now+300000, result:trigger()});
  }
  try {
    const runId = await deliveries.get(key).result;
    return new Response(null,{status:202,headers:{'X-Profile-Run-Id':String(runId)}});
  } catch {
    deliveries.delete(key);
    return new Response(null,{status:502});
  }
}
