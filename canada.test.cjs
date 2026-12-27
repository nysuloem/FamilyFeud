const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {judgeAnswer,validatePackage}=require('./src/game');
const {canadaSeeds}=require('./src/canada-surveys');
test('Canadian seed packages all validate and have no duplicate prompts',()=>{
 assert.ok(canadaSeeds.every(validatePackage));const all=canadaSeeds.flatMap(g=>[...g.rounds,g.suddenDeath,...g.fastMoney].map(q=>q.question));assert.equal(new Set(all).size,all.length);
});
test('accept glass for broken glass and string for thread without AI dependence',async()=>{
 for(const [guess,text] of [['glass','BROKEN GLASS'],['string','THREAD'],['thread','STRING']])assert.equal((await judgeAnswer(guess,[{text,aliases:[]}])).index,0);
});
test('does not award a revealed match',async()=>assert.equal((await judgeAnswer('string',[{text:'THREAD',aliases:[]}],[0])).index,-1));
const state={code:'TEST',era:'canada',phase:'fast_reveal',fastRevealIndex:0,fastPlayers:['a','b'],players:[{id:'a',name:'A'},{id:'b',name:'B'}],fastAnswers:[['Poutine',null],null],fastScores:[[null,null],null],faceoff:{players:['a','b'],buzzedBy:'b'}};
const ctx=vm.createContext({state,escapeHtml:String,contestantPortrait:p=>p.name,closingCard:()=>null,serverTime:()=>Date.now()});vm.runInContext(fs.readFileSync('public/canada.js','utf8'),ctx);
test('Canadian podium lights only first buzzer',()=>{const html=ctx.canadaFaceoff();assert.match(html,/canada-podium side-1 lit/);assert.doesNotMatch(html,/canada-podium side-0 lit/);});
test('Fast Money answer holds red block until score appears; unused slot stays blank',()=>{let html=ctx.canadaFastStage();assert.match(html,/Poutine/);assert.equal((html.match(/canada-red-block/g)||[]).length,1);assert.equal((html.match(/data-fast-slot=/g)||[]).length,10);state.fastScores[0][0]=23;html=ctx.canadaFastStage();assert.doesNotMatch(html,/canada-red-block/);assert.match(html,/<b>23<\/b>/);});

test('Canadian game board has eight slots, with blanks not numbered and scores in wings',()=>{
  Object.assign(state,{bank:27,scores:[43,81],families:[{name:'First',playerIds:['a']},{name:'Second',playerIds:['b']}]});
  const html=ctx.canadaStage({answers:[{text:'MAPLE SYRUP',points:27},{},{},{},{},{}]});
  assert.equal((html.match(/data-board-slot=/g)||[]).length,8);
  assert.equal((html.match(/canada-answer unused/g)||[]).length,2);
  assert.equal((html.match(/canada-answer covered/g)||[]).length,5);
  assert.match(html,/MAPLE SYRUP<\/span><b>27/);
  assert.match(html,/Left family score">43/);assert.match(html,/Right family score">81/);
});
test('Canadian intro uses family portraits and maple arch',()=>{
  const html=ctx.canadaFamilyIntro({name:'First',playerIds:['a','b']});
  assert.match(html,/canada-maple-wall/);assert.match(html,/canada-arch-lamps/);
  assert.match(html,/First FAMILY/);
});
test('Canadian opening precedes families and host intro, with a one-second opening music overlap',async()=>{
  const calls=[];
  const content={innerHTML:'',querySelector:()=>({append:v=>calls.push('mount '+v.src)})};
  const x=vm.createContext({state:{...state,phase:'intro'},escapeHtml:String,contestantPortrait:p=>p.name,
    document:{querySelector:()=>content,createElement:()=>({})},fetch:async()=>({ok:false}),
    preloadFamilyAnnouncements:async()=>[],playFamilyAnnouncement:async(i,part)=>calls.push(i+' '+part),refreshContestantBadges(){},
    speakAsync:async s=>calls.push(s),playOpeningWithFamilyBed:async v=>{calls.push('play '+v.src,'bed start','ended');},stopIntroBackgroundMusic:async()=>calls.push('bed stop'),
    playAudioElement:async(v,_,start)=>{calls.push('play '+v.src);start?.();calls.push('ended');}});
  vm.runInContext(fs.readFileSync('public/canada.js','utf8'),x);
  await x.runCanadaIntroduction();
  assert.deepEqual(calls,['mount /assets/canada-opening-v2.mp4','play /assets/canada-opening-v2.mp4','bed start','ended','0 name','0 members','1 name','1 members','mount /assets/canada-opening-host-v4.mp4','play /assets/canada-opening-host-v4.mp4','bed stop','ended','bed stop']);
});
test('Canadian survey narration is era-specific',()=>{assert.match(fs.readFileSync('server.js','utf8'),/room\.era === 'canada' \? 'We surveyed 100 Canadians' : 'We asked 100 people'/)});

test('Canadian podium glow follows the photo rather than a separate rectangle',()=>{
 const left=ctx.canadaPodiumLight(0,true),right=ctx.canadaPodiumLight(1,true);
 for(const svg of [left,right]){
   assert.match(svg,/viewBox="0 0 1326 768"/);
   assert.match(svg,/canada-podium-strip/);assert.match(svg,/canada-podium-rim/);
   assert.equal((svg.match(/<circle /g)||[]).length,28);
 }
 assert.match(left,/cx="422"/);assert.match(right,/cx="805"/);
 assert.doesNotMatch(ctx.canadaPodiumLight(0,false),/<path|<circle|<polygon/);
});
