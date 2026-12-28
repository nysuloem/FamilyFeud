const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const server = fs.readFileSync('server.js', 'utf8');
const app = fs.readFileSync('public/app.js', 'utf8');
function section(s, a, b) {
  const start = s.indexOf(a), end = s.indexOf(b, start);
  assert(start >= 0 && end > start, 'expected source section');
  return s.slice(start, end);
}
function harness({overridePending=false}={}) {
  let eraDraws = 0, fail = false, consumed=!overridePending;
  const rooms = new Map(), listeners = {};
  const context = {
    rooms, socket: {id:'first', data:{}, join(){}, on(event,handler){listeners[event]=handler}},
    newCode:()=> 'ABCD', chooseEra:()=>{eraDraws++; return 'harvey'}, nextEraOverride:'test-override',
    canadaBank:{hasUsedOverride:()=>consumed,take(options){if(fail)throw Error('not ready');if(options?.eraOverrideId==='test-override')consumed=true;return {fastMoney:[],canadian:true}}},
    fallbackEndCredits:era=>[{role:era}], surveyBank:{take(){if(fail)throw Error('not ready');return {fastMoney:[]}}},
    refillSurveys(){}, emit(){}, prepareKissImage:async()=>{}, prepareEndCredits:async()=>{},
    process:{env:{}}, player:(room,id)=>room.players.find(p=>p.id===id), setMessage(room,message){room.message=message},
    currentRereadKey:()=>null, audioController:()=>null, waitingForSecondFastPlayer:()=>false,
    canRevealFast:()=>false,canRevealFastTop:()=>false
  };
  vm.createContext(context);
  vm.runInContext(section(server,'function makeRoom(','function waitingForSecondFastPlayer(')+section(server,'function publicRoom(','function emit(room)')+section(server,"  socket.on('createRoom'","  socket.on('watchRoom'")+section(server,"  socket.on('startGame'","  socket.on('introComplete'"),context);
  function create() {rooms.delete('ABCD');listeners.createRoom({mode:'host'},()=>{});return rooms.get('ABCD')}
  async function start(room,id) {context.socket.id=id;let reply;await listeners.startGame({code:room.code},r=>reply=r);return reply}
  return {create,start,context,draws:()=>eraDraws,fail:()=>{fail=true}, recover:()=>{fail=false}, consumed:()=>consumed};
}
test('a regular game has no selected host or host-specific credits before start',()=>{
  const h=harness(), room=h.create(), visible=h.context.publicRoom(room);
  assert.equal(h.draws(),0);assert.equal(room.era,null);assert.equal(room.endCredits,null);
  assert.equal(visible.era,null);assert.equal(visible.endCredits,null);
});
test('only first joined player can start, and only with two or more contestants',async()=>{
  const h=harness(), room=h.create();room.adminId='first';room.players=[{id:'first',familyName:'A'}];
  assert.equal((await h.start(room,'first')).ok,false);room.players.push({id:'second',familyName:'B'});
  assert.equal((await h.start(room,'second')).ok,false);assert.equal(h.draws(),0);
  assert.equal((await h.start(room,'first')).ok,true);assert.equal(room.era,'harvey');assert.equal(room.phase,'intro');assert.equal(h.draws(),1);
  assert.equal((await h.start(room,'first')).ok,false);assert.equal(h.draws(),1);
});
test('failed survey reservation leaves the era hidden',async()=>{
  const h=harness(),room=h.create();room.adminId='first';room.players=[{id:'first'},{id:'second'}];h.fail();
  assert.equal((await h.start(room,'first')).ok,false);assert.equal(room.phase,'lobby');assert.equal(room.era,null);assert.equal(h.draws(),1);
});
test('TV lobby shows artwork, QR, count only; first phone controls start',()=>{
  const context={state:{phase:'lobby',mode:'host',code:'ABCD',players:[],adminId:null},app:{innerHTML:''},isDisplay:true,myPlayerId:null,pathBits:[],location:{origin:'https://test.example'},escapeHtml:String,document:{querySelector:()=>null}};
  vm.createContext(context);vm.runInContext(section(app,'function renderLobby()','function renderFaceoffBuzzer()'),context);
  context.renderLobby();assert.match(context.app.innerHTML,/feud-lobby-logo.webp/);assert.match(context.app.innerHTML,/\/api\/room\/ABCD\/qr/);assert.match(context.app.innerHTML,/<strong>0<\/strong>/);assert.doesNotMatch(context.app.innerHTML,/id="start"|HARVEY|DAWSON|join-code/);
  context.state.players=[{id:'first',name:'A',connected:true},{id:'second',name:'B',connected:true}];context.state.adminId='first';context.renderLobby();assert.match(context.app.innerHTML,/<strong>2<\/strong>/);assert.doesNotMatch(context.app.innerHTML,/id="start"/);
  context.isDisplay=false;context.myPlayerId='first';context.renderLobby();assert.match(context.app.innerHTML,/id="start"/);
  context.myPlayerId='second';context.renderLobby();assert.doesNotMatch(context.app.innerHTML,/id="start"/);
});
test('root automatically requests a host room, with remote and test paths retained',()=>{
  assert.match(app,/function showLanding\(\)[\s\S]+?createRoom\('host', true\)/);
  assert.match(app,/has\('test'\)\) showTestMenu\(\)/);assert.match(app,/has\('remote'\)\) createRoom\('remote', true\)/);
});


test('the next successful normal start is Canada once; failed starts do not consume the override',async()=>{
  const h=harness({overridePending:true});
  let room=h.create();room.adminId='first';room.players=[{id:'first'},{id:'second'}];
  assert.equal(h.consumed(),false);assert.equal((await h.start(room,'second')).ok,false);
  h.fail();assert.equal((await h.start(room,'first')).ok,false);assert.equal(h.consumed(),false);assert.equal(room.era,null);
  h.recover();assert.equal((await h.start(room,'first')).ok,true);assert.equal(room.era,'canada');assert.equal(room.game.canadian,true);
  assert.equal(h.consumed(),true);assert.equal(h.draws(),0);
  room=h.create();room.adminId='first';room.players=[{id:'first'},{id:'second'}];
  assert.equal((await h.start(room,'first')).ok,true);assert.equal(room.era,'harvey');assert.equal(h.draws(),1);
});
