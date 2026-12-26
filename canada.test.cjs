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
