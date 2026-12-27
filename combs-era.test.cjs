const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {ERAS,chooseEra}=require('./src/eras');
const source=p=>fs.readFileSync(p,'utf8');
test('four equally eligible eras and Combs test selector',()=>{assert.deepEqual([0,1,2,3].map(i=>chooseEra(n=>{assert.equal(n,4);return i})),['dawson','harvey','combs','canada']);assert.equal(ERAS.combs.fastMoneyJackpot,10000);assert.match(source('public/app.js'),/value="combs">Ray Combs/);});
const state={era:'combs',round:0,phase:'fast_play',families:[{name:'A',playerIds:['a']},{name:'B',playerIds:['b']}],players:[{id:'a',name:'Ada',photo:'a.jpg'},{id:'b',name:'Ben',photo:'b.jpg'}],faceoff:{players:['a','b'],buzzedBy:null},scores:[0,0],bank:0,fastIndex:0,fastPlayers:['a','b'],fastAnswers:[['Guess'],['Second']],fastScores:[[10],[20]],fastTopAnswers:['SECRET TOP ANSWER'],fastRevealIndex:0};
const ctx=vm.createContext({window:{},state,escapeHtml:String,contestantPortrait:p=>p.name,serverTime:()=>Date.now(),closingCard:()=>null});
for(const file of ['public/combs.js','public/dawson.js','public/harvey.js'])vm.runInContext(source(file),ctx);
test('Combs faceoff light targets only winning contestant',()=>{for(const [id,side] of [['a','left'],['b','right']]){state.faceoff.buzzedBy=id;assert.match(ctx.combsFaceoff(),new RegExp('sweep-'+side));}state.faceoff.buzzedBy=null;assert.doesNotMatch(ctx.combsFaceoff(),/sweep-(left|right)/);});
test('Combs stage shows revealed answer but not hidden answer',()=>{const html=ctx.combsStage({answers:[{text:'Example',points:27},{text:null,points:null}]});assert.match(html,/Example/);assert.match(html,/27/);assert.match(html,/data-board-slot="1".*?combs-slot-number">2/);assert.match(html,/Ada/);});
test('all Fast Money displays omit the separate top-answer caption',()=>{for(const era of ['dawson','harvey','combs']){state.era=era;state.phase='fast_reveal';state.fastRevealIndex=1;const html=era==='harvey'?ctx.harveyFastStage():ctx.dawsonFastStage();assert.doesNotMatch(html,/SECRET TOP ANSWER|number one answer|fast-top-answer/i);assert.match(html,/Guess/);}});
test('Combs timed and first reveal portraits use supplied images',()=>{state.era='combs';state.phase='fast_play';state.fastIndex=0;assert.match(ctx.dawsonFastStage(),/combs-reading.webp/);state.phase='fast_reveal';state.fastRevealIndex=0;assert.match(ctx.dawsonFastStage(),/combs-reveal.webp/);});
test('winning row announces its top answer before completing Fast Money',()=>{const s=source('server.js');let calls=[];const c=vm.createContext({runHostedCue:(room,text,sound,complete,start)=>{calls.push(text);start?.();complete()},emitBoardReveal(){},emit(){},completeFastMoney:(room,count)=>calls.push('WIN '+count)});vm.runInContext(s.slice(s.indexOf('function revealNextFastAnswer('),s.indexOf('function multiplier(')),c);c.revealNextFastAnswer({fastRevealCount:0,fastRevealIndex:1,game:{fastMoney:[{question:'Question?',answers:[{text:'Top'}]}]},fastAnswers:[[],['Guess']],fastScores:[[195],[5]]});assert.deepEqual(calls.slice(-2),['5 points. The number one answer was Top.','WIN 1']);});

test('no round, sudden death, face-off or multiplier title overlays on the three stages',()=>{
  const round={answers:[{text:'PAPER ROUTE',points:25},{text:null,points:null}]};
  for(const r of [0,2,3,4]){
    state.round=r;
    for(const era of ['combs','dawson','harvey']){
      state.era=era;
      const main=ctx[era+'Stage'](round);
      const face=ctx[era+'Faceoff']();
      assert.doesNotMatch(main+face,/>\s*(?:ROUND \d|SUDDEN DEATH|FACE-OFF|DOUBLE POINTS|TRIPLE POINTS)/);
      assert.match(main,/PAPER ROUTE/);
    }
  }
});
test('Combs board always has twelve slots, unused slots unnumbered',()=>{
  for(const count of [1,4,5,6,7,8]){
    const board=ctx.combsBoard({answers:Array.from({length:count},()=>({text:null,points:null}))});
    assert.match(board,/--columns:2;--rows:6/);assert.equal((board.match(/data-board-slot=/g)||[]).length,12);assert.equal((board.match(/covered unused/g)||[]).length,12-count);
    assert.equal((board.match(/class="combs-slot-number"/g)||[]).length,count);
  }
});
function introHarness({failVideo=false,endEarly=false}={}){
  const calls=[],families=[{name:'Brown',playerIds:['a']},{name:'Green',playerIds:['b']}];
  const video={};
  const content={innerHTML:'',querySelector(selector){return selector==='.combs-opening'?{append(v){assert.equal(v,video);calls.push('video mounted')}}:{classList:{add:n=>calls.push('door '+n)}}}};
  const x=vm.createContext({window:{},document:{querySelector:()=>content,createElement:()=>Object.assign(video,{setAttribute(){}})},state:{phase:'intro',families,players:[{id:'a',name:'Ada'},{id:'b',name:'Ben'}]},escapeHtml:String,contestantPortrait:p=>p.name,preloadFamilyAnnouncements:async()=>({}),fetch:async()=>({ok:true,status:200,blob:async()=> 'start blob'}),playFamilyAnnouncement:async(i,part)=>{calls.push(i+':'+part);assert.match(content.innerHTML,/combs-family-introduction/);assert.match(content.innerHTML,/family-name-door/);if(endEarly)x.state.phase='game'},refreshContestantBadges(){},setTimeout:fn=>fn(),startIntroBackgroundMusic:p=>calls.push(p),stopIntroBackgroundMusic:async()=>calls.push('bed stopped'),playAudioBlob:async b=>calls.push(b),playAudioElement:async(v,signal,onStart)=>{calls.push(v.src);if(failVideo)throw Error('video unavailable');calls.push('video playing');onStart?.();onStart?.();},playAudioFile:async path=>{calls.push(path);assert.match(content.innerHTML,/combs-intro-photo.webp/)},speakAsync:async line=>calls.push(line)});
  vm.runInContext(source('public/dawson.js'),x);
  vm.runInContext(source('public/combs.js'),x);
  vm.runInContext('fitFamilyName=()=>{}',x);
  return {x,calls,families};
}
test('Combs families reveal over music, then start cue precedes video',async()=>{
  const {x,calls,families}=introHarness();
  await x.runCombsIntroduction();
  assert.deepEqual(calls,['/assets/combs-family-bed.mp3?v=20261226loop','0:name','door open','0:members','1:name','door open','1:members','start blob','video mounted','/assets/combs-host-intro.mp4?v=20261226trim','video playing','bed stopped']);
  assert.match(x.dawsonFamilyIntroduction(families[0]),/class="family-introduction"/);
  assert.doesNotMatch(x.dawsonFamilyIntroduction(families[0]),/combs-family-introduction/);
});
test('Combs video failure falls back to photo and supplied host audio',async()=>{
  const {x,calls}=introHarness({failVideo:true});
  await x.runCombsIntroduction();
  assert.deepEqual(calls.slice(-3),['/assets/combs-host-intro.mp4?v=20261226trim','bed stopped','/assets/combs-intro.mp3']);
});
test('leaving intro early stops the family bed without playing video',async()=>{
  const {x,calls}=introHarness({endEarly:true});
  await x.runCombsIntroduction();
  assert.deepEqual(calls,['/assets/combs-family-bed.mp3?v=20261226loop','0:name','bed stopped']);
});
test('TV frame uniformly scales 16:9 resolutions and retains clock clearance',()=>{
  const x=vm.createContext({window:{},document:{}});
  vm.runInContext(source('public/tv-display.js'),x);
  assert.equal(x.tvDisplayScale(1280,720),2/3);
  assert.equal(x.tvDisplayScale(1920,1080),1);
  assert.equal(x.tvDisplayScale(3840,2160),2);
  assert.equal(x.tvDisplayScale(1024,768),1024/1920);
  assert.match(source('public/tv-display.css'),/board-only>\.stage:has\(\.harvey-fast-clock\)\{padding-bottom:76px\}/);
});

test('Combs announcer uses supplied script and first names in the API and fallback',async()=>{
  const families=[{name:'Brown',playerIds:['a','b']},{name:'Green',playerIds:['c','d']}];
  const players=[{id:'a',name:'Ada Brown'},{id:'b',name:'Ben Brown'},{id:'c',name:'Cara Green'},{id:'d',name:'Dan Green'}];
  const expected=['This is the Brown family:','Ada, Ben. Ready for action!','And the Green family:','Cara, Dan. On your marks!'];
  const audioCalls=[],fallbackCalls=[];
  const state={era:'combs',families,players};
  const api=vm.createContext({ERAS,player:(room,id)=>room.players.find(p=>p.id===id),process:{env:{OPENAI_API_KEY:'test'}},AbortSignal,Buffer,fetch:async(url,options)=>{audioCalls.push(JSON.parse(options.body).input);return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}}});
  const server=source('server.js');
  vm.runInContext(server.slice(server.indexOf('async function createAnnouncement('),server.indexOf('async function createHostSpeech(')),api);
  const app=source('public/app.js');
  const browser=vm.createContext({state,isCombs:()=>true,isHarvey:()=>false,speakAsync:async line=>fallbackCalls.push(line)});
  vm.runInContext(app.slice(app.indexOf('async function playFamilyAnnouncement('),app.indexOf('function playAudioFile(')),browser);
  for(let i=0;i<2;i++)for(const part of ['name','members']){
    await api.createAnnouncement(state,i,part);
    await browser.playFamilyAnnouncement(i,part,{[`${i}:${part}`]:null});
  }
  assert.deepEqual(audioCalls,expected);
  assert.deepEqual(fallbackCalls,expected);
});

test('Combs and Dawson family names are only on the sliding door',()=>{
  const {x,families}=introHarness();
  assert.match(x.combsFamilyIntroduction(families[0]),/<div class="intro-family-rail" aria-hidden="true"><\/div>/);
  assert.match(x.combsFamilyIntroduction(families[0]),/<h1[^>]*>Brown<\/h1>/);
  assert.match(x.dawsonFamilyIntroduction(families[0]),/<div class="intro-family-rail" aria-hidden="true"><\/div>/);
  assert.match(x.dawsonFamilyIntroduction(families[0]),/<h1[^>]*>Brown<\/h1>/);
});
test('Combs faceoff bars fill the entire stepped panel, preserving the trim',()=>{
  const css=source('public/combs.css');
  assert.match(css,/\.combs-buzzer-panel \{[^}]*clip-path:polygon\(/);
  assert.match(css,/\.combs-buzzer-bars \{[^}]*top:0; bottom:0; width:50%/);
  assert.match(css,/@keyframes combs-sweep-left[^\n]*to\{left:0%/);
  assert.match(css,/@keyframes combs-sweep-right[^\n]*to\{left:50%/);
  assert.match(css,/combs-stage-empty.webp/);
});

test('Combs uses the supplied red frame throughout the family introduction',()=>{
  const css=source('public/combs.css');
  assert.match(css,/\.family-introduction\.combs-family-introduction::before\{[^}]*combs-classic-frame\.webp/);
  assert.match(css,/\.family-introduction\.combs-family-introduction \.family-reveal-window\{[^}]*z-index:2/);
  assert.match(css,/\.tv-display\.combs-era \.family-introduction\.combs-family-introduction\{[^}]*100cqh/);
  assert.ok(fs.statSync('public/assets/combs-classic-frame.webp').size>0);
  const {x,families}=introHarness();
  for(const f of families)assert.match(x.combsFamilyIntroduction(f),/class="family-introduction combs-family-introduction"/);
});
