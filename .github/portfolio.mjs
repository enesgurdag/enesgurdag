// Run with Node 22+ at the repository root. No packages required.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

// Only approved display names enter the profile. The third field matches
// sha256(lowercase owner/repo)[:24] without publishing private repository paths.
const projects = [
  ["drive","Safe Drive VR Istanbul","c98d38d9b715511b84b4446a"],
  ["ar","Kuyumcu AR","19d0029d280f229df7c7a29f"],
  ["crane","Tower Crane Simulator","9116944662b273c92e0b34a9"],
  ["tahud","TAHUD","7b58c4bd7a7ec87c40f8c8d9"],
  ["formavita","FormaVita","bf5451739ed244473f04a1f1"],
  ["kcal","KCalCenter","c7fd12310150cf2ba4cb9178"],
  ["queen","Save the Queen","9f98070f3f816fe85747d434"],
  ["golf","Mini Golf","51466780a0b8488e1f286871"],
  ["startup","Start-Up Project","fb3744d123d81115b6cf3fdb"],
  ["joylava","JoyLava","0e8ca748ba61375b5e3c897a"],
  ["portfolio","enesgurdag.com","d0ea80c5b3d37b69dc95bf9f"],
  ["amorcade","AMORCADE Games","2df09e3ea12c6e2fadf64326"],
  ["dietitian","dytcanangurdag.com","3bdccbd01acc82373b327b8c"],
  ["pages","GitHub Pages","4dcca5a47f2c246fe38e2413"]
];
const publicKeys = new Set(['formavita','golf','pages']);
const hash = text => createHash('sha256').update(text).digest('hex').slice(0,24);

// One request per 100 repos. Keep only the push time for allowlisted projects.
async function fetchTimes(token) {
  const wanted = new Map(projects.map(([key,,id]) => [id,key]));
  const times = new Map();
  const path = token ? 'user/repos?affiliation=owner' : 'users/enesgurdag/repos?type=owner';
  const headers = {Accept:'application/vnd.github+json', 'User-Agent':'enesgurdag-portfolio'};
  const auth = token || process.env.PUBLIC_TOKEN;
  if (auth) headers.Authorization = 'Bearer '+auth;
  for (let page=1; ; page++) {
    const url = 'https://api.github.com/'+path+'&per_page=100&page='+page;
    const response = await fetch(url, {headers, redirect:'error', signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('Metadata request failed ('+response.status+'). Check the repository selection and token expiry.');
    const batch = await response.json();
    for (const repo of batch) {
      const key = wanted.get(hash(repo.full_name.toLowerCase()));
      if (!key || (!token && !publicKeys.has(key))) continue;
      const timestamp = Date.parse(repo.pushed_at);
      if (Number.isFinite(timestamp)) times.set(key, timestamp);
    }
    if (batch.length < 100 || times.size===projects.length) break;
  }
  for (const [key,name] of projects) {
    if ((token || publicKeys.has(key)) && !times.has(key)) {
      throw Error('Missing metadata for '+name+'. Retaining the last complete profile.');
    }
  }
  return times;
}

// Generate only the portfolio elements. No network input is rendered as markup.
const timeZone = 'Europe/Istanbul';
const dateFormat = new Intl.DateTimeFormat('en-GB', {timeZone, day:'2-digit', month:'short', year:'numeric'});
const clockFormat = new Intl.DateTimeFormat('en-GB', {timeZone, hour:'2-digit', minute:'2-digit', hourCycle:'h23'});
const dayFormat = new Intl.DateTimeFormat('sv-SE', {timeZone, year:'numeric', month:'2-digit', day:'2-digit'});
const day = ms => Date.parse(dayFormat.format(ms)) / 86400000;
const xml = s => String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
const text = (x,y,label,size,weight,fill,more='') =>
  '<text x="'+x+'" y="'+y+'" font-size="'+size+'" font-weight="'+weight+'" fill="'+fill+'" '+more+'>'+xml(label)+'</text>';
const dot = (x,y,r,fill) => '<circle cx="'+x+'" cy="'+y+'" r="'+r+'" fill="'+fill+'"/>';
const rect = (x,y,w,h,r,fill) => '<rect x="'+x+'" y="'+y+'" width="'+w+'" height="'+h+'" rx="'+r+'" fill="'+fill+'"/>';
const clock = (x,y,color) => '<g transform="translate('+x+' '+y+')" fill="none" stroke="'+color+'" stroke-width="1.8" stroke-linecap="round"><circle r="8"/><path d="M0 -4v4l3 2"/></g>';
const svg = (w,h,title,body) => [
  '<svg xmlns="http://www.w3.org/2000/svg" width="'+w+'" height="'+h+'" viewBox="0 0 '+w+' '+h+'" role="img" aria-label="'+xml(title)+'">',
  '<title>'+xml(title)+'</title>',
  '<g font-family="-apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif">',
  ...body, '</g>', '</svg>', ''
].join('\n');

function badge(p,latest) {
  const accent = latest ? '#6df4cd' : '#91bfff';
  return svg(150,44,p.alt,[
    rect(0,0,150,44,9,latest ? '#093b3a' : '#122443'),
    clock(18,22,accent),
    text(35,17,p.date,13,700,'#f8fbff'),
    text(35,34,p.time+'  ·  UTC+3',12,600,accent)
  ]);
}

function panel(sorted,active,partial) {
  const top = sorted[0];
  const count = sorted.length;
  const label = 'Last updated · '+top.name+' · '+top.date+' at '+top.time+' (Istanbul)';
  const barWidth = 340/count;
  const cap = 'letter-spacing="1.9"';
  const end = 'text-anchor="end"';
  const rowStep = sorted.length < 5 ? 67 : 45;
  const rows = sorted.slice(1,5).flatMap((p,i) => {
    const y=91+rowStep*i;
    return [
      dot(473,y-6,5,['#78d6ff','#93b7ff','#adabff','#b5a0ff'][i]),
      text(491,y,p.name,p.name.length>19?17:18,600,'#f1f6ff'),
      text(867,y,p.date,16,500,'#bfd0eb',end),
      text(953,y,p.time,17,600,'#e3edff',end),
      i<Math.min(3,count-2) ? rect(491,y+16,463,1,0,'#293d5c') : ''
    ];
  });
  const size = Math.min(36, Math.round(605/top.name.length));
  return svg(990,268,label,[
    '<defs><linearGradient id="night" x2="1" y2="0.55"><stop stop-color="#112f55"/><stop offset="0.6" stop-color="#0c1930"/><stop offset="1" stop-color="#101b35"/></linearGradient>',
    '<linearGradient id="line"><stop stop-color="#58e3cf"/><stop offset="1" stop-color="#759fff"/></linearGradient>',
    '<clipPath id="shape"><rect width="990" height="268" rx="19"/></clipPath></defs>',
    rect(0,0,990,268,19,'url(#night)'),
    '<g clip-path="url(#shape)" stroke="#588ae1" stroke-width="1.2" opacity="0.18" fill="none">',
    ...Array.from({length:6},(_,i)=>'<circle cx="393" cy="-38" r="'+(66+i*17)+'"/>'),'</g>',
    rect(430,25,1,218,0,'#30425f'),
    dot(46,43,12,'#17505e'),dot(46,43,5,'#60f2ce'),
    text(69,48,'LAST UPDATED',15,700,'#7aefd7',cap),
    text(34,105,top.name,size,700,'#ffffff'),
    clock(44,134,'#9dc8ff'),text(63,140,top.date+'   ·   '+top.time,19,500,'#d5e6ff'),
    ...sorted.map((_,i)=>rect((35+i*barWidth).toFixed(1),188,(barWidth-4).toFixed(1),9,3,i<active?'url(#line)':'#304560')),
    text(35,228,active+' of '+count+' projects updated in 7 days',17,600,'#d4e4fc'),
    text(466,48,'RECENT PUSHES',15,700,'#91c0ff',cap),
    text(953,48,'Istanbul  ·  UTC+3',15,500,'#bacde8',end),
    rect(473,85,1,rowStep*Math.min(count-2,3),0,'#36496d'),...rows,
    partial ? text(953,255,'Private projects last checked 26 Dec 2026',13,500,'#aac5ed',end) : ''
  ]);
}

function render(readme, times, now, partial=false) {
  const sorted = projects.map(([key,name]) => {
    const ms = times.get(key);
    if (ms === undefined) return null;
    assert(Number.isFinite(ms) && ms <= now+60000, 'Invalid timestamp for '+name);
    const date = dateFormat.format(ms), time = clockFormat.format(ms);
    return {key,name,ms,date,time,alt:'Last updated '+date+' at '+time+' (UTC+3)'};
  }).filter(Boolean).sort((a,b)=>b.ms-a.ms);
  assert(sorted.length, 'No push times available');
  const files = new Map();
  const active = sorted.filter(p=>day(p.ms)>=day(now)-6).length;
  const card = panel(sorted,active,partial);
  files.set('activity/overview.svg',card);
  const top = sorted[0];
  const alt = 'Latest push · '+top.name+' · '+top.date+' at '+top.time+' (UTC+3). '+active+' of '+sorted.length+' projects updated in the last seven days.';
  const start = '<!-- portfolio:begin -->', stop = '<!-- portfolio:end -->';
  const anchor = '### GitHub activity across public and private repositories';
  const block = [start,'<p>','  <img src="./activity/overview.svg?v='+hash(card)+'" alt="'+xml(alt)+'" width="98.5%" />','</p>',stop].join('\n');
  assert.equal(readme.split(start).length, readme.split(stop).length);
  if (readme.includes(start)) {
    assert.equal(readme.split(start).length,2);
    assert(readme.indexOf(stop)>readme.indexOf(start));
    readme = readme.slice(0,readme.indexOf(start))+block+readme.slice(readme.indexOf(stop)+stop.length);
  } else {
    assert.equal(readme.split(anchor).length,2);
    readme = readme.replace(anchor,anchor+'\n\n'+block);
  }
  const lines = readme.split('\n');
  for (const p of sorted) {
    const path = 'activity/'+p.key+'.svg';
    const pic = badge(p,p===top);
    files.set(path,pic);
    const matches = lines.flatMap((line,i)=> {
      if (!line.startsWith('| ')) return [];
      const cell=line.split('|')[1].split('<br')[0];
      return cell.includes('**'+p.name+'**') || cell.includes('**['+p.name+'](') ? [i] : [];
    });
    assert.equal(matches.length,1,'Expected one row for '+p.name);
    const i=matches[0], cells=lines[i].split('|');
    const title=cells[1].replace(/<br\s*\/?><img src="\.\/activity\/[a-z]+\.svg[^>]*>/g,'').trimEnd();
    const version=hash(pic+String(p.ms));
    cells[1]=title+'<br><img src="./'+path+'?v='+version+'" alt="'+p.alt+'" title="'+p.alt+'" width="135" /> ';
    lines[i]=cells.join('|');
  }
  files.set('README.md',lines.join('\n'));
  return files;
}

function check(readme) {
  // Test offline in memory. No fixture data is ever written to disk.
  const now = Date.parse('2026-12-26T21:05:00Z');
  const sample = new Map(projects.map(([key],i)=>[key,now-i*86400000]));
  const first = render(readme,sample,now);
  const md = first.get('README.md');
  assert.deepEqual(render(md,sample,now), first);
  assert(md.includes('27 Dec 2026 at 00:05'));
  assert(md.includes('7 of '+projects.length+' projects'));
  assert.equal(md.split('<!-- portfolio:begin -->').length,2);
  assert.equal(first.size,projects.length+2);
  sample.set('tahud',now+1000);
  const changed = render(md,sample,now+1000);
  assert(changed.get('README.md').includes('Latest push · TAHUD'));
  assert.equal(first.get('activity/ar.svg'),changed.get('activity/ar.svg'));
  assert.throws(()=>render(md.replace('| 🔒 **TAHUD**','| 🔒 **Missing**'),sample,now));
  console.log('Verified time zone, weekly window, reruns, changed project, and table integrity.');
}

const original = readFileSync('README.md','utf8');
check(original);
if (!process.argv.includes('--test')) {
  const token = process.env.PORTFOLIO_TOKEN;
  if (!token && original.includes('./activity/drive.svg') && !original.includes('<!-- portfolio:snapshot -->')) {
    throw Error('The metadata token is missing. Keeping the last full snapshot.');
  }
  const times = await fetchTimes(token);
  const liveCount = times.size;
  // Initial private push times verified in GitHub's activity UI. Never overwrite
  // a connected profile with the bootstrap snapshot if credentials disappear.
  if (!token) {
    const snapshot = {
        "drive": "2026-12-21T18:51:54Z",
        "ar": "2026-11-18T21:15:13Z",
        "crane": "2026-11-01T10:23:48Z",
        "tahud": "2026-12-25T21:21:41Z",
        "kcal": "2026-09-19T19:08:20Z",
        "queen": "2026-12-23T11:53:39Z",
        "startup": "2023-03-25T22:28:02Z",
        "joylava": "2026-12-26T08:26:47Z",
        "portfolio": "2026-12-26T08:20:21Z",
        "amorcade": "2026-12-22T13:28:18Z",
        "dietitian": "2026-09-07T09:33:06Z"
    };
    for (const [key,time] of Object.entries(snapshot)) times.set(key,Date.parse(time));
  }
  const output = render(original,times,Date.now(),!token);
  if (!token) output.set('README.md',output.get('README.md').replace('<!-- portfolio:begin -->','<!-- portfolio:begin --><!-- portfolio:snapshot -->'));
  mkdirSync('activity',{recursive:true});
  for (const [path,data] of output) writeFileSync(path,data);
  console.log('Read GitHub push times for '+liveCount+' portfolio projects.');
}
