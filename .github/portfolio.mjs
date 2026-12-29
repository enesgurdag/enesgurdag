// Run with Node 22+ at the repository root. No packages required.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import assert from 'node:assert/strict';

// Curated project titles and badges stay intact. The third field matches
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
const hash = text => createHash('sha256').update(text).digest('hex').slice(0,24);

const owner = 'enesgurdag';
// Unlisted older projects join on their next push without revealing private names.
const since = Date.parse('2026-12-26T00:00:00+03:00');

// Fetch every page, not just the first page containing the featured projects.
// Limit the data passed to rendering. Never use descriptions or commit content.
async function fetchRepos(token) {
  const headers = {Accept:'application/vnd.github+json', 'User-Agent':'enesgurdag-portfolio', Authorization:'Bearer '+token};
  const repos = new Map();
  for (let page=1; ; page++) {
    const url = 'https://api.github.com/user/repos?affiliation=owner&sort=created&direction=asc&per_page=100&page='+page;
    const response = await fetch(url, {headers, redirect:'error', signal:AbortSignal.timeout(20000)});
    if (!response.ok) throw Error('Repository metadata unavailable ('+response.status+'). Check the read-only token.');
    const batch = await response.json();
    assert(Array.isArray(batch));
    for (const r of batch) {
      if (r.owner.login.toLowerCase() !== owner || r.fork || r.name.toLowerCase() === owner) continue;
      assert(Number.isSafeInteger(r.id) && /^[a-zA-Z0-9_.-]+$/.test(r.name));
      const id = hash('repo:'+r.id);
      repos.set(id, {id, name:r.name, public:r.private===false && r.visibility==='public',
        language:r.language || null, created:Date.parse(r.created_at), pushed:Date.parse(r.pushed_at),
        initial:r.size===0 && !r.language});
    }
    if (batch.length < 100) break;
  }
  return [...repos.values()];
}

function inventory(readme,repos) {
  const byName = new Map(projects.map(([key,,digest])=>[digest,key]));
  // A stable ID keeps a renamed repository attached to its original title.
  const byId = new Map([...readme.matchAll(/<!-- project:([a-z]+):([a-f0-9]{24}) -->/g)].map(m=>[m[2],m[1]]));
  const known = new Map(), extra = [], languages = new Map();
  for (const r of repos) {
    if (r.language) languages.set(r.language,(languages.get(r.language)||0)+1);
    const key = byId.get(r.id) || byName.get(hash(owner+'/'+r.name.toLowerCase()));
    if (key) {
      assert(!known.has(key),'Conflicting featured repository.');
      known.set(key,r);
    } else if (r.created>=since || r.pushed>=since) {
      const name = r.public ? r.name : 'Private project';
      extra.push({...r,name,key:'repo-'+r.id});
    }
  }
  const featured = projects.map(([key,name])=>{
    assert(known.has(key),'Missing metadata for '+name+'. Keeping the last complete profile.');
    return {...known.get(key),key,name};
  });
  extra.sort((a,b)=>b.created-a.created || a.id.localeCompare(b.id));
  return {featured,extra,languages};
}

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
  return svg(135,44,p.alt,[
    rect(0,0,135,44,9,latest ? '#093b3a' : '#122443'),
    clock(16,22,accent),
    text(31,18,p.date,14,700,'#f8fbff'),
    text(31,35,p.time+' · UTC+3',13,600,accent)
  ]);
}

// GitHub Linguist's primary language, one vote per owned source repository.
const colors = new Map(Object.entries({
  TypeScript:'#3178c6','C#':'#239346',Kotlin:'#8957e5',GDScript:'#485c90',
  'C++':'#db4883',HTML:'#e34c26',JavaScript:'#d8a000',Python:'#3572a5',
  Swift:'#f05138',Dart:'#00a4c4',Go:'#00add8',Java:'#b07219',PHP:'#4f5d95',
  CSS:'#663399',Rust:'#b86139',Ruby:'#a31429',Shell:'#669535',Vue:'#239e76'
}));
const order = [...colors.keys()];
const priority = lang => colors.has(lang) ? order.indexOf(lang) : order.length;
function languageChart(counts) {
  const list = [...counts].sort(([a,n],[b,m])=>m-n || priority(a)-priority(b) || a.localeCompare(b));
  const total = list.reduce((sum,[,n])=>sum+n,0);
  const summary = total+(total===1?' repository':' repositories')+' · '+list.length+(list.length===1?' language':' languages');
  const label = 'Primary languages · '+summary+' · '+list.map(([k,n])=>k+' '+n).join(', ');
  const height = Math.max(195,69+21*list.length);
  const rows = list.flatMap(([name,count],i)=>{
    const y=72+i*21, width=141*count/list[0][1];
    const color=colors.get(name) || 'hsl('+(parseInt(hash(name).slice(0,4),16)%360)+',57%,45%)';
    return [
      text(20,y,name,13,600,'#24292f',name.length>13?'textLength="94" lengthAdjust="spacingAndGlyphs"':''),
      rect(124,y-9,141,8,4,'#eaf0f6'),
      rect(124,y-9,Math.max(2,width).toFixed(1),8,4,color),
      text(309,y,count,13,600,'#24292f','text-anchor="end"')
    ];
  });
  return {label, image:svg(330,height,label,[
    '<rect x="0.5" y="0.5" width="329" height="'+(height-1)+'" rx="5" fill="#fff" stroke="#e4e2e2"/>',
    text(20,30,'Primary languages',18,700,'#2f80ed'),text(20,50,summary,12,500,'#57606a'),...rows
  ])};
}

function shortName(name) {
  const units = c => /[WM@]/.test(c) ? 1.65 : /[A-Z]/.test(c) ? 1.15 : 1;
  if ([...name].reduce((n,c)=>n+units(c),0)<=23) return name;
  let result='', width=0;
  for (const c of name) {width+=units(c); if (width>21) break; result+=c;}
  return result+'…';
}
function panel(sorted,active) {
  const top = sorted[0];
  const count = sorted.length;
  const label = 'Last updated · '+top.name+' · '+top.date+' at '+top.time+' (Istanbul)';
  const barWidth = 340/count;
  const meter = count>50 ? [rect(35,188,340,9,4,'#304560'),rect(35,188,340*active/count,9,4,'url(#line)')]
    : sorted.map((_,i)=>rect((35+i*barWidth).toFixed(1),188,(barWidth-4).toFixed(1),9,3,i<active?'url(#line)':'#304560'));
  const cap = 'letter-spacing="1.9"';
  const end = 'text-anchor="end"';
  const rowStep = 45;
  const rows = sorted.slice(1,5).flatMap((p,i) => {
    const y=91+rowStep*i;
    return [
      dot(473,y-6,5,['#78d6ff','#93b7ff','#adabff','#b5a0ff'][i]),
      text(491,y,shortName(p.name),p.name.length>18 || /[WM@]{3}/.test(p.name)?16:18,600,'#f1f6ff'),
      text(867,y,p.date,16,500,'#bfd0eb',end),
      text(953,y,p.time,17,600,'#e3edff',end),
      i<Math.min(3,count-2) ? rect(491,y+16,463,1,0,'#293d5c') : ''
    ];
  });
  const size = Math.min(36, Math.round(578/shortName(top.name).replace(/[WM@]/g,'MM').length));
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
    text(34,105,shortName(top.name),size,700,'#ffffff'),
    clock(44,134,'#9dc8ff'),text(63,140,top.date+'   ·   '+top.time,19,500,'#d5e6ff'),
    ...meter,
    text(35,228,active+' of '+count+' projects updated in 7 days',17,600,'#d4e4fc'),
    text(466,48,'RECENT UPDATES',15,700,'#91c0ff',cap),
    text(953,48,'Istanbul  ·  UTC+3',15,500,'#bacde8',end),
    rect(473,85,1,rowStep*Math.min(count-2,3),0,'#36496d'),...rows,
  ]);
}

function updateBlock(md,key,content,anchor) {
  const start='<!-- '+key+':begin -->', end='<!-- '+key+':end -->';
  const block = [start,...content,end].join('\n');
  if (!md.includes(start) && !md.includes(end)) {
    assert(anchor && md.split(anchor).length===2,'Missing block anchor for '+key);
    return md.replace(anchor,()=>block+'\n\n'+anchor);
  }
  assert(md.split(start).length===2 && md.split(end).length===2 && md.indexOf(end)>md.indexOf(start));
  return md.slice(0,md.indexOf(start))+block+md.slice(md.indexOf(end)+end.length);
}

function render(readme, repos, now) {
  const {featured,extra,languages} = inventory(readme,repos);
  const files = new Map();
  const sorted = [...featured,...extra].map(p=>{
    const createdOnly = !Number.isFinite(p.pushed) || (p.initial && p.pushed<=p.created+1000);
    const ms = createdOnly ? p.created : p.pushed;
    assert(Number.isFinite(ms) && ms<=now+60000,'Invalid project timestamp');
    const date = dateFormat.format(ms), time = clockFormat.format(ms);
    const alt = (createdOnly?'Created ':'Last updated ')+date+' at '+time+' (UTC+3)';
    return {...p,ms,date,time,alt};
  }).sort((a,b)=>b.ms-a.ms || a.key.localeCompare(b.key));
  const active = sorted.filter(p=>day(p.ms)>=day(now)-6).length;
  const card = panel(sorted,active), top=sorted[0];
  files.set('activity/overview.svg',card);
  const alt = 'Latest update · '+top.name+' · '+top.date+' at '+top.time+' (UTC+3). '+active+' of '+sorted.length+' projects updated in the last seven days.';
  readme=updateBlock(readme,'portfolio',[
    '<p>','  <img src="./activity/overview.svg?v='+hash(card)+'" alt="'+xml(alt)+'" width="98.5%" />','</p>',
    ...featured.map(p=>'<!-- project:'+p.key+':'+p.id+' -->')
  ]);
  const chart = languageChart(languages);
  files.set('languages.svg',chart.image);
  const chartTag = /<img [^>]*src="\.\/languages\.svg[^"]*"[^>]*>/g;
  assert.equal(readme.match(chartTag)?.length,1,'Expected one Primary languages card');
  readme=readme.replace(chartTag,()=>'<img align="top" src="./languages.svg?v='+hash(chart.image)+'" alt="'+xml(chart.label)+'" width="39%" />');

  const badges = new Map();
  for (const p of sorted) {
    const path='activity/'+p.key+'.svg', pic=badge(p,p===top);
    files.set(path,pic);
    badges.set(p.key,'<img src="./'+path+'?v='+hash(pic+String(p.ms))+'" alt="'+p.alt+'" title="'+p.alt+'" width="135" />');
  }
  // A private repository has a display name but no link or description.
  const table = [];
  if (extra.length) {
    table.push('#### New repositories', '', '| Repository | Primary language | Last updated |', '| :--- | :--- | :--- |');
    for (const p of extra) {
      const title = '<strong>'+xml(p.name)+'</strong>';
      const name = p.public ? '<a href="https://github.com/'+owner+'/'+encodeURIComponent(p.name)+'">'+title+'</a>' : '🔒 '+title;
      const lang = p.language ? xml(p.language).replaceAll('|','&#124;') : 'Not detected yet';
      table.push('| '+name+' | '+lang+' | '+badges.get(p.key)+' |');
    }
    table.push('');
  }
  readme=updateBlock(readme,'repositories',table,'| Simulation & AR |');
  readme=readme.replace('Of these 14 projects, 12 are complete.', 'I’ve completed 12 of the 14 featured projects.');
  const lines=readme.split('\n');
  for (const p of featured) {
    const matches = lines.flatMap((line,i)=> {
      if (!line.startsWith('| ')) return [];
      const cell=line.split('|')[1].split('<br')[0];
      return cell.includes('**'+p.name+'**') || cell.includes('**['+p.name+'](') ? [i] : [];
    });
    assert.equal(matches.length,1,'Expected one row for '+p.name);
    const i=matches[0], cells=lines[i].split('|');
    const title=cells[1].replace(/<br\s*\/?><img src="\.\/activity\/[a-z]+\.svg[^>]*>/g,'').trimEnd();
    cells[1]=title+'<br>'+badges.get(p.key)+' ';
    lines[i]=cells.join('|');
  }
  files.set('README.md',lines.join('\n'));
  return files;
}

// Synthetic metadata stays in memory. Only the result of fetchRepos is published.
function check(readme) {
  const now=since+86400000+300000;
  const sample=projects.map(([key],i)=>({id:hash('test:'+key),name:'demo'+i,created:since-30*86400000,
    pushed:now-i*86400000,language:'TypeScript'}));
  const fixture=updateBlock(readme,'portfolio',projects.map(([key],i)=>'<!-- project:'+key+':'+sample[i].id+' -->'));
  const first=render(fixture,sample,now), md=first.get('README.md');
  assert.deepEqual(render(md,sample,now),first);
  assert(md.includes('27 Dec 2026 at 00:05'));
  assert(md.includes('7 of '+projects.length+' projects'));
  assert.equal(first.size,projects.length+3);
  assert.throws(()=>render(md,sample.slice(1),now),/Missing metadata/);
  assert.throws(()=>render(md.replaceAll('**TAHUD**','**Missing**'),sample,now));
  const previous={name:'earlier-example',id:hash('old'),created:since-1,pushed:now,language:'Go'};
  const empty={name:'example_kit',id:hash('empty'),created:now+5000,pushed:NaN,language:null,public:false};
  const open={name:'public-kit',id:hash('open'),created:now+1000,pushed:now+2000,language:'Rust',public:true};
  const repos=[...sample,previous,open,empty];
  const next=render(md,repos,now+5000), page=next.get('README.md');
  assert(page.includes('🔒 <strong>Private project</strong>') && !page.includes('example_kit'));
  assert(page.includes('Not detected yet') && page.includes('Latest update · Private project'));
  assert(page.includes('https://github.com/enesgurdag/public-kit'));
  assert(!page.includes('earlier-example') && !page.includes('undefined'));
  assert(page.includes('Go 1') && page.includes('Rust 1'));
  assert.deepEqual(render(page,[...repos].reverse(),now+5000),next);
  empty.language='Rust'; empty.pushed=now+6000;
  const updated=render(page,repos,now+6000);
  assert(updated.get('README.md').includes('Rust 2'));
  assert(![...updated.values()].some(content=>content.includes(empty.name)));
  assert.notEqual(updated.get('languages.svg'),next.get('languages.svg'));
  assert.equal(updated.get('activity/ar.svg'),first.get('activity/ar.svg'));
  assert.deepEqual(render(updated.get('README.md'),sample,now),first);
  const madePublic={...empty,public:true};
  const publicAgain=render(updated.get('README.md'),[...sample,previous,madePublic,open],now+7000);
  assert(publicAgain.get('README.md').includes('https://github.com/enesgurdag/'+encodeURIComponent(madePublic.name)));
  assert([...publicAgain.values()].some(content=>content.includes(madePublic.name)));
  // An update to a pre-discovery project must reach the overview too.
  const olderPrivate={...previous,name:'hidden-legacy-name',public:false,pushed:now+9000};
  const olderPublic={...previous,id:hash('previous-public'),name:'older-public',public:true,pushed:now+8000};
  assert.deepEqual(render(md,[...sample,{...olderPrivate,language:null,pushed:since-1}],now),first);
  const all=render(md,[...sample,olderPrivate,olderPublic],now+9000);
  assert(all.get('README.md').includes('Latest update · Private project'));
  assert(all.get('README.md').includes('https://github.com/enesgurdag/older-public'));
  assert(all.get('activity/overview.svg').includes('older-public'));
  assert(![...all.values()].some(content=>content.includes(olderPrivate.name)));
  assert.deepEqual(render(all.get('README.md'),[olderPublic,...sample,olderPrivate],now+9000),all);
  console.log('Passed discovery, privacy, empty repo, language change, weekly activity and repeat-run tests.');
}

const original=readFileSync('README.md','utf8');
check(original);
if (!process.argv.includes('--test')) {
  const token=process.env.PORTFOLIO_TOKEN;
  if (!token) throw Error('Missing read-only metadata token. Keeping last complete profile.');
  const repos=await fetchRepos(token);
  console.log('Read metadata for '+repos.length+' source repositories.');
  const output=render(original,repos,Date.now());
  mkdirSync('activity',{recursive:true});
  for (const [path,data] of output) writeFileSync(path,data);
  // Retire badges only from the generated namespace after a successful refresh.
  for (const name of readdirSync('activity')) {
    if (/^repo-[0-9a-f]{24}\.svg$/.test(name) && !output.has('activity/'+name)) unlinkSync('activity/'+name);
  }
  const detected=repos.filter(r=>r.language);
  console.log('Rendered '+(output.size-3)+' projects. Found '+new Set(detected.map(r=>r.language)).size+' primary languages across '+detected.length+' repositories.');
}
