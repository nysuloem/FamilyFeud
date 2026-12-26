const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {ERAS,chooseEra}=require('./src/eras');
const source=p=>fs.readFileSync(p,'utf8');
test('three equally eligible eras and Combs test selector',()=>{assert.deepEqual([0,1,2].map(i=>chooseEra(n=>{assert.equal(n,3);return i})),['dawson','harvey','combs']);assert.equal(ERAS.combs.fastMoneyJackpot,10000);assert.match(source('public/app.js'),/value="combs">Ray Combs/);});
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
test('Combs board adapts to the number of answers and leaves hidden rows blank',()=>{
  for(const count of [1,4,5,6,7,8]){
    const board=ctx.combsBoard({answers:Array.from({length:count},()=>({text:null,points:null}))});
    assert.match(board,new RegExp('--columns:'+(count>6?2:1)+';--rows:'+(count>6?4:count)));
    assert.equal((board.match(/class="combs-slot-number"/g)||[]).length,count);
  }
});
test('intro uses only supplied photograph and waits for supplied recording',async()=>{
  const log=[],content={innerHTML:''};
  const x=vm.createContext({document:{querySelector:()=>content},state:{phase:'intro',families:[],players:[]},preloadFamilyAnnouncements:async()=>({}),playAudioFile:async path=>{log.push(path);assert.match(content.innerHTML,/combs-intro-photo.webp/);assert.doesNotMatch(content.innerHTML,/<h1|RAY COMBS/)},speakAsync:()=>assert.fail('unexpected fallback'),setTimeout:fn=>fn()});
  vm.runInContext(source('public/combs.js'),x);
  await x.runCombsIntroduction();
  assert.deepEqual(log,['/assets/combs-intro.mp3']);
});
