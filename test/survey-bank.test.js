const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {SurveyBank,questions,similar}=require('../src/survey-bank');
const {validatePackage,BUILTIN_GAME,matchAnswer}=require('../src/game');
const {compactBoardLabels,hasCompactBoardLabels}=require('../src/board-labels');
const seeds=require('../data/survey-seeds.json');
function directory(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'feud-bank-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return dir;}
test('240 valid prepared surveys are disjoint from each other and fixed test questions',()=>{
  assert.equal(seeds.length,24);assert.ok(seeds.every(validatePackage));
  const all=[...questions(BUILTIN_GAME),...seeds.flatMap(questions)];
  assert.equal(new Set(all).size,250);
  assert.equal(new Set(seeds.map(g=>g.id)).size,24);
  for(let i=0;i<all.length;i++)for(const previous of all.slice(0,i))assert.equal(similar(all[i],previous),false,`${all[i]} repeats ${previous}`);
});
test('consumed packs never return after restarts or exhaustion; reservations are saved before use',t=>{
  const dir=directory(t),seen=new Set();
  for(let i=0;i<24;i++){
    const bank=new SurveyBank({directory:dir});assert.equal(bank.count(),24-i);
    for(const q of questions(bank.take())){assert.equal(seen.has(q),false);seen.add(q);}
    assert.equal(JSON.parse(fs.readFileSync(bank.file)).used.length,i+1);
  }
  assert.equal(seen.size,240);
  assert.throws(()=>new SurveyBank({directory:dir}).take(),/All prepared surveys/);
});
test('background refill deduplicates, remembers questions, and never blocks taking a ready game',async t=>{
  let resolve,calls=0,avoided;
  const bank=new SurveyBank({directory:directory(t),seedGames:seeds.slice(0,2),target:2,generate:args=>{calls++;avoided=args.avoidQuestions;return new Promise(r=>resolve=r);}});
  const first=bank.take();const refill=bank.refill();
  assert.equal(bank.refill(),refill,'One refill task at a time');
  assert.ok(questions(first).every(q=>avoided.includes(q)));
  assert.equal(bank.count(),1);bank.take();assert.equal(bank.count(),0,'Ready packs are available during generation');
  // End this run after adding one, so the test can inspect it.
  bank.target=1;resolve(seeds[2]);await refill;
  assert.equal(calls,1);assert.equal(bank.count(),1);assert.equal(bank.data.used.length,2);
  const reloaded=new SurveyBank({directory:bank.directory,seedGames:seeds.slice(0,2)});
  assert.equal(reloaded.count(),1);assert.deepEqual(questions(reloaded.take()),questions(seeds[2]));
});
test('API failure and duplicate generation cannot fall back to the sample game',async t=>{
  const bank=new SurveyBank({directory:directory(t),seedGames:[],target:1,generate:async()=>{throw Error('offline');}});
  await bank.refill();assert.equal(bank.count(),0);
  bank.generate=async()=>structuredClone(BUILTIN_GAME);await bank.refill();assert.equal(bank.count(),0);
  assert.throws(()=>bank.take(),/All prepared surveys/);
});
test('corrupt history is not silently reset and replayed',t=>{
  const dir=directory(t);fs.writeFileSync(path.join(dir,'survey-bank.json'),'broken');
  assert.throws(()=>new SurveyBank({directory:dir}).count(),/Cannot read survey history/);
});

test('all prepared and test boards have compact labels with idempotent alias preservation',()=>{
  for(const game of [BUILTIN_GAME,...seeds]){
    assert.ok(hasCompactBoardLabels(game));
    assert.deepEqual(compactBoardLabels(structuredClone(game)),game);
  }
  const snowman=seeds.flatMap(g=>[...g.rounds,g.suddenDeath,...g.fastMoney]).find(b=>/snowman/i.test(b.question));
  const sun=snowman.answers.findIndex(a=>a.text==='SUN');
  assert.ok(sun>=0);
  for(const wording of ['Sun','gets too warm','warm weather','heat'])assert.equal(matchAnswer(wording,snowman.answers).index,sun);
});

test('existing volume labels migrate without losing aliases, scores, IDs or used history',t=>{
  const dir=directory(t),bank=new SurveyBank({directory:dir});
  bank.take();
  const legacy=structuredClone(bank.data);
  const answer=legacy.available[0].rounds[0].answers[0];
  answer.text='SUN / GETS TOO WARM';answer.aliases=['hot weather'];
  fs.writeFileSync(bank.file,JSON.stringify(legacy));
  const migrated=new SurveyBank({directory:dir});
  assert.equal(migrated.count(),23);
  assert.deepEqual(migrated.data.used,legacy.used);
  assert.deepEqual(migrated.data.knownQuestions,legacy.knownQuestions);
  assert.deepEqual(migrated.data.seeded,legacy.seeded);
  assert.deepEqual(migrated.data.available.map(g=>g.id),legacy.available.map(g=>g.id));
  const changed=migrated.data.available[0].rounds[0].answers[0];
  assert.equal(changed.text,'SUN');assert.equal(changed.points,answer.points);
  for(const text of ['hot weather','SUN / GETS TOO WARM','SUN','GETS TOO WARM'])assert.ok(changed.aliases.includes(text));
  const restarted=new SurveyBank({directory:dir});
  assert.equal(restarted.count(),23);
  assert.deepEqual(restarted.data,migrated.data,'Migration is persisted and repeat-safe');
});


test('upgrading an existing volume adds only the twelve new packs and keeps all usage history',t=>{
  const dir=directory(t),original=new SurveyBank({directory:dir,seedGames:seeds.slice(0,12)});
  for(let i=0;i<5;i++)original.take();
  const used=structuredClone(original.data.used),known=[...original.data.knownQuestions];
  const beforeIds=original.data.available.map(g=>g.id);
  const upgraded=new SurveyBank({directory:dir});
  assert.equal(upgraded.count(),19);
  assert.deepEqual(upgraded.data.used,used);
  assert.ok(known.every(q=>upgraded.data.knownQuestions.includes(q)));
  assert.deepEqual(upgraded.data.available.filter(g=>!beforeIds.includes(g.id)).map(g=>g.id),seeds.slice(12).map(g=>g.id));
  for(const game of used)assert.equal(upgraded.data.available.some(g=>g.id===game.id),false);
  const restarted=new SurveyBank({directory:dir});
  assert.equal(restarted.count(),19,'New packs import only once');
  assert.deepEqual(restarted.data.used,used);
});

test('Canada boards use natural prompts and new packs take priority without replaying used surveys',t=>{
  const {canadaSeeds,featuredCanadaIds,formatCanadianQuestion,hasCanadianLabel}=require('../src/canada-surveys');
  const dir=directory(t);
  const legacy=structuredClone(canadaSeeds[0]);
  const rink=legacy.fastMoney[1];
  rink.question='Name something you bring to an outdoor Canadian hockey rink.';
  const filename='survey-bank-canada.json';
  new SurveyBank({directory:dir,filename,seedGames:[legacy,...canadaSeeds.slice(1,3)]}).load();
  const config={directory:dir,filename,seedGames:canadaSeeds,preferredIds:featuredCanadaIds,formatQuestion:formatCanadianQuestion};
  const bank=new SurveyBank(config);
  assert.equal(bank.count(),canadaSeeds.length);
  assert.equal(featuredCanadaIds.length,3);
  const newQuestions=canadaSeeds.filter(g=>featuredCanadaIds.includes(g.id)).flatMap(questions);
  newQuestions.forEach((prompt,i)=>assert.ok(newQuestions.slice(0,i).every(old=>!similar(prompt,old)),prompt));
  const savedRink=bank.data.available.find(g=>g.id===legacy.id).fastMoney[1];
  assert.equal(savedRink.question,'Name something you bring to an outdoor hockey rink.');
  assert.deepEqual(savedRink.answers,rink.answers);
  assert.equal(formatCanadianQuestion('Name something you pack for a Canadian national park hike.'),'Name something you pack for a hike in a national park.');
  const received=featuredCanadaIds.map(()=>new SurveyBank(config).take());
  assert.deepEqual(received.map(g=>g.id),featuredCanadaIds);
  assert.ok(received.every(validatePackage));
  assert.ok(received.flatMap(questions).every(prompt=>!hasCanadianLabel(prompt)));
  assert.ok(!featuredCanadaIds.includes(new SurveyBank(config).take().id));
});
