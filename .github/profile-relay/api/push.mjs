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

function valid(data, raw, signature) {
  const id = data?.repository?.id;
  if (!Number.isSafeInteger(id) || !/^sha256=[a-f0-9]{64}$/.test(signature)) return false;
  const perRepo = createHmac('sha256', process.env.SIGNING_ROOT).update('repo:'+id).digest('hex');
  const expected = createHmac('sha256', perRepo).update(raw).digest();
  return timingSafeEqual(expected, Buffer.from(signature.slice(7), 'hex'));
}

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
  if (!process.env.SIGNING_ROOT) return new Response(null,{status:503});
  const raw = Buffer.from(await request.arrayBuffer());
  let data;
  try { data = JSON.parse(raw); } catch { return new Response(null,{status:400}); }
  if (!valid(data, raw, request.headers.get('x-hub-signature-256'))) return new Response(null,{status:403});
  const repo = data.repository;
  if (repo.owner?.id !== owner || repo.id === profile || repo.fork !== false) return new Response(null,{status:403});
  const event = request.headers.get('x-github-event');
  if (event==='ping') return new Response(null,{status:204});
  if (event!=='push' || !/^refs\/(heads|tags)\//.test(data.ref) || !data.after) return new Response(null,{status:422});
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
