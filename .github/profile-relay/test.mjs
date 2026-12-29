import assert from 'node:assert/strict';
import {createHmac,generateKeyPairSync} from 'node:crypto';
import {POST} from './api/push.mjs';
const root = 'testing-only';
const repo = {id:456,owner:{id:57771655},fork:false};
const data = {repository:repo,after:'123456',ref:'refs/heads/feature'};
const key = id=>createHmac('sha256',root).update('repo:'+id).digest('hex');
function event(type, payload, id=payload.repository.id, suffix='') {
  const body=JSON.stringify(payload);
  const signature=createHmac('sha256',key(id)).update(body).digest('hex');
  return new Request('https://example.invalid/api/push',{method:'POST',headers:{'x-hub-signature-256':'sha256='+signature,'x-github-event':type},body:body+suffix});
}
const calls=[];
global.fetch = async (url, options)=>{
  calls.push([url,JSON.parse(options.body)]);
  return Response.json(url.endsWith('/access_tokens') ?
    {token:'test-value', expires_at:new Date(Date.now()+1000000).toISOString()} : {workflow_run_id:1});
};
process.env.SIGNING_ROOT=root;
process.env.APP_ID='110';
process.env.INSTALLATION_ID='321';
process.env.APP_KEY_BASE64=generateKeyPairSync('rsa',{modulusLength:2048}).privateKey.export({format:'pem',type:'pkcs8'}).toString();
process.env.APP_KEY_BASE64=Buffer.from(process.env.APP_KEY_BASE64).toString('base64');
assert.equal((await POST(event('ping',{repository:repo}))).status,204);
assert.equal((await POST(event('issues',data))).status,422);
assert.equal((await POST(event('push',data,repo.id,' '))).status,403);
assert.equal((await POST(event('push',data,9))).status,403);
for (const r of [{id:1508602664},{owner:{id:1}},{fork:true}]) {
  assert.equal((await POST(event('push',{...data,repository:{...repo,...r}}))).status,403);
}
assert.equal(calls.length,0);
for (const ref of ['refs/heads/feature','refs/tags/v2']) {
  const response=await POST(event('push',{...data,ref}));
  assert.equal(response.status,202);
  assert.equal(response.headers.get('x-profile-run-id'),'1');
}
assert.deepEqual(calls[0],['https://api.github.com/app/installations/321/access_tokens',
  {repository_ids:[1508602664],permissions:{actions:'write'}}]);
assert.deepEqual(calls.slice(1),Array(2).fill(['https://api.github.com/repos/enesgurdag/enesgurdag/actions/workflows/portfolio.yml/dispatches',{ref:'main'}]));
const countBefore = calls.length;
assert.equal((await POST(event('push',data))).status,202);
assert.equal(calls.length,countBefore);
const mockFetch=global.fetch;
let unauth=true;
global.fetch=async(url,options)=>{
  if (unauth) {unauth=false; return new Response(null,{status:401});}
  return mockFetch(url,options);
};
const revoked={...data,after:'revoked'};
assert.equal((await POST(event('push',revoked))).status,202);
assert.deepEqual(calls.slice(-2),calls.slice(0,2));
global.fetch=async()=>new Response(null,{status:503});
const retry={...data,after:'network'};
assert.equal((await POST(event('push',retry))).status,502);
global.fetch=mockFetch;
const before=calls.length;
const responses=await Promise.all([POST(event('push',retry)),POST(event('push',retry))]);
assert.deepEqual(responses.map(r=>r.status),[202,202]);
assert.equal(calls.length,before+1);
console.log('Passed signed ping, raw body, repo isolation, owner, loop, branch, tag, limited scope and API failure tests.');

process.env.EVENTS_WEBHOOK_SECRET = 'test-events-only';
process.env.EVENTS_INSTALLATION_ID = '800';
process.env.DIRECT_REPOSITORY_IDS = '456,101';
const installation = {id:800};
const created = {action:'created',installation,repository:{...repo,id:45,private:true,name:'hidden-project'}};
const initialPush = {...data,installation,repository:created.repository,ref:'refs/heads/main'};
async function appEvent(type,payload,suffix='') {
  const body = JSON.stringify(payload);
  const sig = createHmac('sha256',process.env.EVENTS_WEBHOOK_SECRET).update(body).digest('hex');
  return POST(new Request('https://example.invalid/api/push',{
    method:'POST', body:body+suffix, headers:{'x-hub-signature-256':'sha256='+sig,'x-github-event':type},
  }));
}
const start = calls.length;
assert.equal((await appEvent('ping',{zen:'Hello'})).status,204);
assert.equal((await appEvent('installation',{installation,action:'created'})).status,204);
assert.equal((await appEvent('push',{...data,installation})).status,204);
assert.equal((await appEvent('repository',{...created,action:'edited'})).status,204);
assert.equal((await appEvent('repository',created,' ')).status,403);
assert.equal((await appEvent('push',{...initialPush,installation:{id:999}})).status,403);
assert.equal((await appEvent('push',data)).status,403);
assert.equal((await appEvent('push',{...initialPush,repository:{...repo,owner:{id:1}}})).status,403);
assert.equal((await POST(event('repository',created))).status,422);
for (const other of [{id:1508602664},{fork:true}]) {
  const repository = {...repo,...other};
  assert.equal((await appEvent('push',{...initialPush,repository})).status,204);
  assert.equal((await appEvent('repository',{...created,repository})).status,204);
}
assert.equal(calls.length,start);
for (const [type,payload] of [['repository',created],['push',initialPush],['repository',{...created,action:'privatized'}]]) {
  const res = await appEvent(type,payload);
  assert.equal(res.status,202);
  assert.equal(res.headers.get('x-profile-run-id'),'1');
}
assert.equal((await appEvent('push',initialPush)).status,202);
assert.equal((await POST(event('push',{...data,after:'direct-only'}))).status,202);
assert.deepEqual(calls.slice(start),Array(4).fill(calls[1]));
console.log('Passed new repository, first push, visibility, installation, profile, fork and duplicate route tests.');
