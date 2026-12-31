const test = require('node:test');
const assert = require('node:assert/strict');
const { io: connect } = require('socket.io-client');
const { BUILTIN_GAME } = require('../src/game');
const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
const bankDirectory = fs.mkdtempSync(path.join(os.tmpdir(), 'feud-flow-bank-'));
const previousDirectory = process.env.DATA_DIR;
process.env.DATA_DIR = bankDirectory;
const { server, io, rooms, makeRoom, beginRound, publicRoom, awardRound, beginFastMoney, startFastPlayer, finishFastPlayer, openAnswer, answerClockExpired, disposeRoom, fallbackEndCredits } = require('../server');

if (previousDirectory === undefined) delete process.env.DATA_DIR; else process.env.DATA_DIR = previousDirectory;
const previousKey = process.env.OPENAI_API_KEY;
delete process.env.OPENAI_API_KEY; // Deterministic offline surveys/judging, never spend API credits in tests.
let url;
test.before(async () => { await new Promise(resolve => server.listen(0, '127.0.0.1', resolve)); url = `http://127.0.0.1:${server.address().port}`; });
test.after(async () => { await new Promise(resolve => io.close(resolve)); fs.rmSync(bankDirectory, {recursive:true,force:true}); if (previousKey) process.env.OPENAI_API_KEY = previousKey; });
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

test('title-screen status reports complete ready games from the survey bank', async () => {
  const response = await fetch(`${url}/api/survey-bank`), status = await response.json();
  assert.equal(response.ok, true);
  assert.equal(typeof status.ready, 'number'); assert.ok(status.ready > 0);
  assert.equal(typeof status.target, 'number');
  assert.equal(typeof status.generating, 'boolean');
  const client = fs.readFileSync(path.join(__dirname, '../public/app.js'), 'utf8');
  assert.match(client, /id="gameBankStatus">Checking complete games/);
  assert.match(client, /fetch\('\/api\/survey-bank', \{ cache: 'no-store' \}\)/);
  assert.match(client, /setInterval\(refreshBankStatus, 10000\)/);
});

test('every room has era-specific proper end credits even without the API', () => {
  const room = makeRoom('remote', 'harvey');
  const credits = fallbackEndCredits('harvey');
  assert.equal(room.endCredits.length, 8);
  assert.match(credits.find(item => item.role.includes('WARDROBE')).role, /STEVE HARVEY/);
  assert.ok(credits.some(item => item.role === 'CONTESTANT FLIGHTS PROVIDED BY'));
  assert.equal(publicRoom(room).creditsPromise, undefined);
  disposeRoom(room);
});
async function until(predicate, timeout = 2500) {
  const deadline = Date.now() + timeout;
  while (!predicate()) { if (Date.now() > deadline) throw new Error('State transition timed out'); await pause(5); }
}
async function fixture(t) {
  const room = makeRoom('remote', 'dawson'), clients = [];
  for (const name of ['Alice', 'Bob']) {
    const client = connect(url, { transports: ['websocket'], forceNew: true }); clients.push(client);
    await new Promise(resolve => client.once('connect', resolve));
    const joined = await client.emitWithAck('joinRoom', { code: room.code, name, familyName: name, photo: 'data:image/png;base64,AAAA' });
    assert.equal(joined.ok, true);
  }
  room.game = structuredClone(BUILTIN_GAME);
  room.families = room.players.map(p => ({ name: p.name, playerIds: [p.id] }));
  t.after(() => { disposeRoom(room); clients.forEach(c => c.disconnect()); });
  const finish = async () => {
    const id = room.pendingCue?.cueId; assert.ok(id, 'Host must have an active cue');
    const controller = clients.find(client => client.id === publicRoom(room).audioControllerId) || clients[0];
    controller.emit('cueFinished', { code: room.code, cueId: id });
    await until(() => room.pendingCue?.cueId !== id);
  };
  return { room, clients, finish };
}

test('early buzz cancels speech; second contestant hears full question; answer submissions are serialized', async t => {
  const { room, clients, finish } = await fixture(t);
  beginRound(room, 0);
  assert.match(room.speechCues.get(room.pendingCue.cueId).text, /Let's have Alice.*Let's have Bob/);
  assert.equal(room.speechCues.get(room.pendingCue.cueId).sound, 'faceoff_walkup');
  const invitation = room.pendingCue.cueId;
  clients[1].emit('cueFinished', { code: room.code, cueId: invitation }); await pause(10);
  assert.equal(room.pendingCue.cueId, invitation, 'Only the host audio controller can advance');
  clients[0].emit('buzz', { code: room.code }); await pause(20); assert.equal(room.phase, 'faceoff');
  await finish(); // Invitation -> question is loading, not yet playing.
  const questionCue = room.pendingCue.cueId;
  clients[0].emit('buzz', { code: room.code }); await pause(20); assert.equal(room.faceoff.buzzedBy, null);
  clients[0].emit('cueStarted', { code: room.code, cueId: questionCue }); await until(() => room.faceoff.canBuzz);
  const cancelled = []; clients[1].on('cancelCue', data => cancelled.push(data.cueId));
  clients[0].emit('buzz', { code: room.code }); await until(() => room.phase === 'answer');
  assert.equal(room.pendingCue, null); assert.ok(room.answerDeadline - Date.now() <= 15000);
  await until(() => cancelled.includes(questionCue));
  clients[0].emit('cueFinished', { code: room.code, cueId: questionCue }); await pause(10);
  assert.equal(room.phase, 'answer');
  const token = room.answerToken;
  const result = await clients[0].emitWithAck('submitAnswer', { code: room.code, token, answer: 'phone' });
  assert.equal(result.ok, true); await until(() => room.pendingCue);
  assert.equal(room.answerDeadline, null);
  const duplicate = await clients[0].emitWithAck('submitAnswer', { code: room.code, token, answer: 'keys' });
  assert.equal(duplicate.ok, false); assert.deepEqual(room.revealed, []);
  await finish(); assert.deepEqual(room.revealed, [1]); // Survey result now flips.
  await finish(); // Result -> complete question for the other player.
  assert.match(room.speechCues.get(room.pendingCue.cueId).text, /Let me read Bob the entire question before they answer/);
  assert.ok(!publicRoom(room).message.includes(room.game.rounds[0].question), 'Spoken question must stay out of the visible banner');
  assert.equal(room.answerDeadline, null); assert.equal(room.inputLocked, true);
  await finish(); assert.equal(room.turnPlayerId, clients[1].id); assert.ok(room.answerDeadline > Date.now());
});

test('15-second answer deadline produces exactly one strike without a client submission', async t => {
  const { room, clients, finish } = await fixture(t);
  const strikes = []; clients[0].on('answerResult', data => strikes.push(data));
  beginRound(room, 0); await finish(); await finish();
  clients[0].emit('buzz', { code: room.code }); await until(() => room.phase === 'answer');
  await until(() => room.judging && room.pendingCue, 16500);
  await until(() => strikes.length === 1);
  assert.equal(strikes[0].timedOut, true); assert.equal(strikes[0].count, 1);
  const late = await clients[0].emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: 'keys' });
  assert.equal(late.ok, false); assert.deepEqual(room.revealed, []);
  await pause(30); assert.equal(strikes.length, 1);
});

test('re-reading a regular question pauses and restores the answer clock', async t => {
  const { room, clients, finish } = await fixture(t);
  room.round = 0; room.controlFamily = 0; room.faceoff = { winnerFamily: 0 };
  openAnswer(room, clients[0].id);
  const before = room.answerDeadline - Date.now();
  const result = await clients[0].emitWithAck('rereadQuestion', { code: room.code });
  assert.equal(result.ok, true);
  assert.equal(publicRoom(room).rereadUsed, true);
  assert.equal(room.answerDeadline, null);
  assert.equal(room.inputLocked, true);
  assert.match(room.speechCues.get(room.pendingCue.cueId).text, /Here is the question again/);
  await pause(25);
  await finish();
  const after = room.answerDeadline - Date.now();
  assert.ok(after <= before && after >= before - 75, `Expected about ${before}ms, got ${after}ms`);
  assert.equal(room.inputLocked, false);
  assert.equal((await clients[0].emitWithAck('rereadQuestion', { code: room.code })).ok, false);
  assert.equal((await clients[1].emitWithAck('rereadQuestion', { code: room.code })).ok, false);
});

test('a player cannot request a reread after buzzing in during a faceoff', async t => {
  const { room, clients } = await fixture(t);
  room.round=0; room.phase='answer'; room.controlFamily=null; room.turnPlayerId=clients[0].id;
  room.faceoff={winnerFamily:null,buzzedBy:clients[0].id}; room.answerToken=1;
  room.answerDeadline=Date.now()+15000; room.answerTimer=setTimeout(()=>{},15000);
  assert.equal((await clients[0].emitWithAck('rereadQuestion',{code:room.code})).ok,false);
  assert.equal(publicRoom(room).rereadUsed,false);
});

test('a broad answer gets a clarification prompt and a fresh turn without a strike',async t=>{
  const {room,clients,finish}=await fixture(t),originalKey=process.env.OPENAI_API_KEY,originalFetch=global.fetch,strikes=[];
  t.after(()=>{if(originalKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=originalKey;global.fetch=originalFetch;});
  room.round=0;room.controlFamily=0;room.game.rounds[0]={question:'Name another animal.',answers:[{text:'DOG',points:60,aliases:['dog']},{text:'ANOTHER CAT',points:40,aliases:['another cat']}]};
  openAnswer(room,clients[0].id);const firstToken=room.answerToken;clients[0].on('answerResult',result=>strikes.push(result));
  process.env.OPENAI_API_KEY='test-key';global.fetch=async()=>({ok:true,json:async()=>({output_text:JSON.stringify({index:-1,accepted:false,clarify:true,reason:'It could match two animals.'})})});
  assert.equal((await clients[0].emitWithAck('submitAnswer',{code:room.code,token:firstToken,answer:'another animal'})).ok,true);
  await until(()=>room.pendingCue);assert.equal(room.speechCues.get(room.pendingCue.cueId).text,'Can you be more specific?');assert.equal(room.strikes,0);assert.deepEqual(room.revealed,[]);assert.deepEqual(strikes,[]);
  await finish();assert.equal(room.phase,'answer');assert.equal(room.turnPlayerId,clients[0].id);assert.ok(room.answerToken>firstToken);assert.ok(room.answerDeadline>Date.now());
});

test('re-reading a Fast Money question pauses and restores the Fast Money clock', async t => {
  const { room, clients, finish } = await fixture(t);
  room.round = -1; room.fastPlayers = [clients[0].id, clients[1].id]; room.fastIndex = 0;
  room.fastQuestionIndex = 2; room.fastAttempt = 0; room.phase = 'fast_play'; room.turnPlayerId = clients[0].id;
  room.fastDeadline = Date.now() + 30000;
  room.fastTimer = setTimeout(() => {}, 30000);
  const before = room.fastDeadline - Date.now();
  const result = await clients[0].emitWithAck('rereadQuestion', { code: room.code });
  assert.equal(result.ok, true);
  assert.equal(publicRoom(room).rereadUsed, true);
  assert.equal(room.fastDeadline, null);
  assert.equal(room.inputLocked, true);
  assert.equal(room.speechCues.get(room.pendingCue.cueId).text, room.game.fastMoney[2].question);
  await pause(25);
  await finish();
  const after = room.fastDeadline - Date.now();
  assert.ok(after <= before && after >= before - 75, `Expected about ${before}ms, got ${after}ms`);
  assert.equal(room.inputLocked, false);
  assert.equal((await clients[0].emitWithAck('rereadQuestion', { code: room.code })).ok, false);
  assert.equal((await clients[1].emitWithAck('rereadQuestion', { code: room.code })).ok, false);
});

test('active Fast Money contestant controls remote narration when the admin is waiting second', async t => {
  const { room, clients } = await fixture(t);
  room.round = -1;
  room.winnerFamily = 1;
  room.fastPlayers = [clients[1].id, clients[0].id];
  startFastPlayer(room, 0);
  assert.equal(publicRoom(room).audioControllerId, clients[1].id);
  const cueId = room.pendingCue.cueId;
  clients[0].emit('cueFinished', { code: room.code, cueId });
  await pause(20);
  assert.equal(room.pendingCue.cueId, cueId, 'Waiting admin cannot advance hidden Fast Money audio');
  clients[1].emit('cueFinished', { code: room.code, cueId });
  await until(() => room.pendingCue?.cueId !== cueId);
  assert.equal(room.phase, 'fast_play');
});

test('remaining answers reveal from the bottom up, and next round is unavailable until finished', async t => {
  const { room, finish } = await fixture(t);
  room.round = 0; room.revealed = [0]; room.bank = 31;
  awardRound(room, 0); assert.equal(room.phase, 'round_reveal'); assert.deepEqual(room.revealed, [0]);
  for (const expected of [6,5,4,3,2,1]) { await finish(); assert.equal(room.revealed.at(-1), expected); assert.equal(room.phase, 'round_reveal'); }
  await finish(); assert.equal(room.phase, 'round_end'); assert.equal(room.scores[0], 31);
  await until(()=>room.round===1,4000);assert.equal(room.phase,'faceoff');
});

async function playFast(f, indices) {
  const { room, clients, finish } = f;
  await finish(); // Preparation -> first question.
  assert.equal(room.fastDeadline, null, 'First question must finish before the clock starts');
  assert.equal(room.fastTimer, null);
  let deadline;
  for (let q = 0; q < 5; q++) {
    assert.equal(room.inputLocked, true);
    assert.equal(room.speechCues.get(room.pendingCue.cueId).text, room.game.fastMoney[q].question);
    await finish();
    if (q === 0) { deadline = room.fastDeadline; assert.ok(deadline > Date.now()); }
    else assert.equal(room.fastDeadline, deadline, 'Later questions use the same running clock');
    const answer = room.game.fastMoney[q].answers[indices[q]].text;
    const result = await clients[0].emitWithAck('submitFastAnswer', { code: room.code, answer, questionIndex: q, fastIndex: room.fastIndex });
    assert.equal(result.ok, true);
    await until(() => room.pendingCue || room.phase === 'fast_reveal');
  }
  await until(() => room.phase === 'fast_reveal');
  assert.equal(room.fastRevealCount, 0);
  assert.equal(publicRoom(room).fastScores[room.fastIndex][1], null, 'No future score leakage');
  for (let q = 0; q < 5; q++) {
    const idx = room.fastIndex;
    assert.equal(room.fastRevealStep, 'question');
    assert.equal(room.speechCues.get(room.pendingCue.cueId).text, room.game.fastMoney[q].question);
    assert.equal(publicRoom(room).fastAnswers[idx][q], null);
    assert.equal(publicRoom(room).fastScores[idx][q], null);
    await finish(); // Question -> answer readback.
    assert.match(room.speechCues.get(room.pendingCue.cueId).text, /^You said /);
    assert.equal(publicRoom(room).fastAnswers[idx][q], null, 'Answer waits for readback playback to start');
    clients[0].emit('cueStarted', { code: room.code, cueId: room.pendingCue.cueId });
    await until(() => room.fastRevealStep === 'answer');
    assert.equal(publicRoom(room).fastAnswers[idx][q], room.fastAnswers[idx][q]);
    assert.equal(publicRoom(room).fastScores[idx][q], null);
    await finish(); // Answer -> Survey says.
    assert.equal(room.speechCues.get(room.pendingCue.cueId).text, 'Survey says…');
    assert.equal(publicRoom(room).fastScores[idx][q], null);
    await finish(); // Survey says -> points and effect.
    assert.equal(publicRoom(room).fastScores[idx][q], room.fastScores[idx][q]);
    if (['fast_early_win', 'fast_results'].includes(room.phase)) return;
    if(q < 4) assert.equal(publicRoom(room).game.fastMoney[q+1].question, null);
    await finish(); // Points -> next question.
  }
  assert.equal(room.phase, 'fast_reveal_done');
}

test('both Fast Money players progress through real reveals to the Harvey $20,000 jackpot; questions stay off play screens', async t => {
  const f = await fixture(t), { room, clients } = f;
  room.era='harvey';room.round = 3; room.scores = [350, 100]; beginFastMoney(room);
  assert.equal(room.round, -1, 'Fast Money must not render the old main board');
  assert.ok(publicRoom(room).game.fastMoney.every(q => q.question === null));
  await playFast(f, [0, 0, 0, 0, 0]);
  await until(() => room.fastIndex === 1, 4000);
  await playFast(f, [1, 1, 1, 1, 1]);
  assert.equal(room.fastPrize, 20000);
  assert.equal(room.fastWinningRevealCount, 1, 'The first second-player reveal crosses 200 and ends Fast Money immediately');
  assert.equal(room.phase, 'fast_early_win');
  assert.deepEqual(publicRoom(room).fastScores[1].slice(1), [null, null, null, null]);
  assert.match(room.message, /214 points.*\$20,000/);
  assert.ok(publicRoom(room).fastTopAnswers[0]);
  assert.deepEqual(publicRoom(room).fastTopAnswers.slice(1), [null, null, null, null]);
  clients[0].emit('fastCelebrationComplete', { code: room.code }); await until(() => room.pendingCue);
  assert.match(room.speechCues.get(room.pendingCue.cueId).text, /remaining answers scored/);
  await f.finish();
  assert.equal(room.phase, 'fast_post_win');
  assert.ok(publicRoom(room).fastScores[1].every(score => score != null), 'all remaining scores appear together');
  for (let i = 1; i < 5; i++) {
    assert.match(room.speechCues.get(room.pendingCue.cueId).text, /number one answer was/);
    await f.finish();
  }
  assert.equal(room.phase, 'fast_results');
  assert.ok(publicRoom(room).fastTopAnswers.every(Boolean));
});

test('server can end Fast Money during an unfinished spoken question and score unanswered entries', async t => {
  const f = await fixture(t), { room, finish } = f;
  room.round = 3; room.scores = [350, 100]; beginFastMoney(room); await finish(); await finish();
  await f.clients[0].emitWithAck('submitFastAnswer', { code: room.code, answer: 'xyzzy', questionIndex: 0, fastIndex: 0 });
  assert.ok(room.fastTimer); assert.ok(room.pendingCue); assert.equal(room.inputLocked, true);
  await finishFastPlayer(room);
  assert.equal(room.phase, 'fast_reveal'); assert.deepEqual(room.fastAnswers[0], ['xyzzy', '', '', '', '']);
  assert.deepEqual(room.fastScores[0], [0, 0, 0, 0, 0]);
});

test('the waiting second Fast Money player receives no answers, scores, questions, or host cue text', async t => {
  const { room, clients } = await fixture(t);
  room.fastPlayers = clients.map(client => client.id); startFastPlayer(room, 0);
  room.fastAnswers[0] = ['buttons', 'coffee', '', '', '']; room.fastScores[0] = [30, 20, 0, 0, 0];
  room.phase = 'fast_reveal'; room.fastRevealIndex = 0; room.fastRevealCount = 2; room.fastRevealStep = 'points'; room.message = 'Coffee — 20 points';
  const hidden = publicRoom(room, clients[1].id);
  assert.equal(hidden.pendingSpeech, null);
  assert.deepEqual(hidden.fastAnswers, [null, null]); assert.deepEqual(hidden.fastScores, [null, null]);
  assert.ok(hidden.game.fastMoney.every(question => question.question === null));
  assert.doesNotMatch(hidden.message, /buttons|coffee|points/i);
});

test('second-player duplicates buzz and retry the same question without resetting the clock', async t => {
  const f = await fixture(t), { room, clients, finish } = f;
  room.round = 3; room.scores = [350, 100]; beginFastMoney(room);
  await playFast(f, [0, 0, 0, 0, 0]);
  clients[0].emit('continueFastMoney', { code: room.code }); await until(() => room.fastIndex === 1);
  await finish();await finish();
  const deadline=room.fastDeadline;
  const first=room.game.fastMoney[0].answers[0];
  const give=(answer,attempt)=>clients[0].emitWithAck('submitFastAnswer',{code:room.code,answer,questionIndex:0,fastIndex:1,attempt});
  for(const [attempt,answer] of [first.text,first.aliases[0]].entries()){
    assert.equal((await give(answer,attempt)).ok,true);
    await until(()=>room.pendingCue);
    const cue=room.speechCues.get(room.pendingCue.cueId);
    assert.equal(cue.text,'Try again!');assert.equal(cue.sound,'fast_duplicate');
    assert.equal(room.fastQuestionIndex,0);assert.equal(room.fastAttempt,attempt+1);
    assert.equal(room.fastDeadline,deadline);assert.deepEqual(room.fastDraftAnswers,[]);
    assert.ok(publicRoom(room).fastAnswers[0].every(a=>a===null));
    await finish();assert.equal(room.inputLocked,false);
    assert.equal((await give('a stale packet',attempt)).ok,false);
  }
  const alternate=room.game.fastMoney[0].answers[1];
  assert.equal((await give(alternate.text,2)).ok,true);
  await until(()=>room.fastQuestionIndex===1);
  assert.equal(room.fastDraftAnswers[0],alternate.text);assert.equal(room.fastDeadline,deadline);
  await finishFastPlayer(room);
  assert.equal(room.fastScores[1][0],alternate.points);
  assert.deepEqual(room.fastScores[1].slice(1),[0,0,0,0]);
  const total=room.fastScores.flat().reduce((a,b)=>a+b,0);
  assert.equal(room.fastPrize,total>=200?10000:total*5);
});

test('the deadline can interrupt a duplicate retry without accepting it',async t=>{
  const {room,clients,finish}=await fixture(t);
  room.scores=[350,100];beginFastMoney(room);
  await finish();await finish();
  room.fastIndex=1;room.fastAnswers[0]=['pizza','','','',''];room.fastMatches[0]=[0,-1,-1,-1,-1];room.fastScores[0]=[0,0,0,0,0];
  assert.equal((await clients[0].emitWithAck('submitFastAnswer',{code:room.code,answer:'pizza',questionIndex:0,fastIndex:1})).ok,true);
  await until(()=>room.pendingCue);
  const retryCue=room.pendingCue.cueId;
  await finishFastPlayer(room);
  clients[0].emit('cueFinished',{code:room.code,cueId:retryCue});await pause(20);
  assert.equal(room.phase,'fast_reveal');assert.deepEqual(room.fastAnswers[1],['','','','','']);
  assert.deepEqual(room.fastScores[1],[0,0,0,0,0]);assert.equal(room.fastPrize,0);
});

test('300 banked points after Round 3 goes straight to Fast Money for either family', async t => {
  for (const [family, roundPoints, expectedRound] of [[0, 99, 3], [1, 100, -1], [0, 112, -1]]) {
    const { room, clients, finish } = await fixture(t);
    room.era = 'canada';
    room.round = 2;
    room.scores = family === 0 ? [200, 40] : [40, 200];
    room.bank = roundPoints;
    room.revealed = room.game.rounds[2].answers.map((_, index) => index);
    awardRound(room, family);
    await finish();
    assert.equal(room.phase, 'round_end');
    clients[0].emit('nextRound', { code: room.code });
    await until(() => room.round === expectedRound);
    if (expectedRound === -1) {
      assert.equal(room.winnerFamily, family);
      assert.equal(room.fastSelectorId, room.families[family].playerIds[0]);
    } else {
      assert.equal(room.winnerFamily, null);
      assert.equal(room.phase, 'faceoff');
    }
  }
});

test('automatic progression routes round four through Sudden Death when needed and into Fast Money',async t=>{
  for(const [round,scores,nextRound] of [[3,[150,100],4],[3,[350,100],-1],[4,[350,100],-1]]){
    const {room,finish}=await fixture(t);
    room.round=round;room.scores=scores;room.revealed=Array.from({length:round===4?1:4},(_,i)=>i);room.bank=0;
    awardRound(room,0);await finish();
    assert.equal(room.phase,'round_end');assert.ok(room.transitionTimer);
    await until(()=>room.round===nextRound,4000);
    assert.equal(room.phase,nextRound===4?'faceoff':'host_wait');
  }
});

async function rehearsal(t, part) {
  const client = connect(url, { transports: ['websocket'], forceNew: true });
  await new Promise(resolve => client.once('connect', resolve));
  const created = await client.emitWithAck('createTestRoom', { part, name: 'Pat' });
  assert.equal(created.ok, true);
  const room = rooms.get(created.code);
  t.after(() => { disposeRoom(room); client.disconnect(); });
  const finish = async () => {
    const id = room.pendingCue?.cueId; assert.ok(id);
    client.emit('cueFinished', { code: room.code, cueId: id });
    await until(() => room.pendingCue?.cueId !== id);
  };
  return { room, clients: [client], finish };
}

test('solo introduction test controls the opponent and ends after the first round', async t => {
  const { room, clients: [client], finish } = await rehearsal(t, 'intro');
  assert.equal(room.phase, 'intro'); assert.equal(room.round, -1);
  assert.equal(room.players.length, 4); assert.equal(room.kissStatus, 'off');
  assert.deepEqual(room.families.map(f => f.playerIds.length), [2, 2]);
  assert.equal(room.players[0].name, 'Pat');
  client.emit('introComplete', { code: room.code }); await until(() => room.phase === 'faceoff');
  await finish(); await finish();
  const opponent = room.faceoff.players[1];
  client.emit('buzz', { code: room.code, playerId: opponent }); await until(() => room.phase === 'answer');
  assert.equal(room.turnPlayerId, opponent);
  const answer = await client.emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: 'phone' });
  assert.equal(answer.ok, true); await until(() => room.pendingCue);
  await finish(); await finish();
  assert.match(room.speechCues.get(room.pendingCue.cueId).text, /Let me read Pat the entire question/);
  await finish();
  assert.equal((await client.emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: 'keys' })).ok, true);
  await until(() => room.pendingCue); await finish(); await finish(); await finish();
  assert.equal(room.phase, 'decision');
  client.emit('playOrPass', { code: room.code, choice: 'pass' }); await until(() => room.phase === 'host_wait');
  await finish(); assert.equal(room.controlFamily, 1);
  // Intentionally strike out and fail the steal, exercising every sample player's turn.
  for (let i = 0; i < 4; i++) {
    assert.equal((await client.emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: 'xyzzy' })).ok, true);
    await until(() => room.pendingCue); await finish(); await finish();
    if (i === 1) { assert.match(room.speechCues.get(room.pendingCue.cueId).text, /get ready to steal/); await finish(); }
    if(i===2){assert.ok(room.speechCues.get(room.pendingCue.cueId).text.includes(room.game.rounds[0].question));assert.match(room.speechCues.get(room.pendingCue.cueId).text,/Shout out some possible answers/);assert.equal(room.answerDeadline,null);}
    if (i < 3) await finish();
  }
  assert.equal(room.phase, 'round_reveal');
  while (room.pendingCue) await finish();
  assert.equal(room.phase, 'round_end'); assert.equal(room.revealed.length, 7);
  client.emit('nextRound', { code: room.code }); await pause(20);
  assert.equal(room.round, 0); assert.equal(room.phase, 'round_end');
  assert.match(room.message, /test complete/);
});

test('solo Fast Money test runs both selected contestants and both reveals without playing main rounds', async t => {
  const f = await rehearsal(t, 'fast'), { room, clients: [client] } = f;
  assert.equal(room.phase, 'fast_select'); assert.equal(room.round, -1);
  assert.equal(room.kissStatus, 'off');
  const playerIds = [...room.families[0].playerIds].reverse();
  client.emit('selectFastPlayers', { code: room.code, playerIds }); await until(() => room.pendingCue);
  assert.equal(room.turnPlayerId, playerIds[0]);
  await playFast(f, [0, 0, 0, 0, 0]);
  client.emit('continueFastMoney', { code: room.code }); await until(() => room.fastIndex === 1);
  await playFast(f, [1, 1, 1, 1, 1]);
  if (room.phase === 'fast_early_win') {
    client.emit('fastCelebrationComplete', { code: room.code }); await until(() => room.pendingCue);
    await f.finish();
    while (room.phase === 'fast_post_win') await f.finish();
  } else {
    client.emit('continueFastMoney', { code: room.code }); await until(() => room.phase === 'fast_results');
  }
  assert.equal(room.fastPrize, 10000);
});

test('test mode cannot override ordinary turns or be claimed by a spectator', async t => {
  const normal = await fixture(t), { room, clients, finish } = normal;
  beginRound(room, 0); await finish(); await finish();
  clients[0].emit('buzz', { code: room.code, playerId: clients[1].id }); await until(() => room.phase === 'answer');
  assert.equal(room.turnPlayerId, clients[0].id, 'Regular rooms ignore impersonation');
  assert.equal((await clients[1].emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: 'keys' })).ok, false);
  const f = await rehearsal(t, 'intro');
  const spectator = clients[1];
  assert.equal((await spectator.emitWithAck('rejoin', { code: f.room.code, playerId: f.room.players[1].id })).ok, false);
  spectator.emit('watchRoom', { code: f.room.code }); await pause(10);
  spectator.emit('introComplete', { code: f.room.code }); await pause(10); assert.equal(f.room.phase, 'intro');
  clients[0].emit('introComplete', { code: f.room.code }); await pause(10); assert.equal(f.room.phase, 'intro');
  f.clients[0].emit('introComplete', { code: f.room.code }); await until(() => f.room.phase === 'faceoff');
  await f.finish(); await f.finish();
  spectator.emit('buzz', { code: f.room.code, playerId: f.room.faceoff.players[1] }); await pause(20);
  assert.equal(f.room.phase, 'faceoff'); assert.equal(f.room.faceoff.buzzedBy, null);
});

test('test setup validates its entry point and requires an actual upload for souvenir consent', async t => {
  const client = connect(url, { transports: ['websocket'], forceNew: true });
  await new Promise(resolve => client.once('connect', resolve)); t.after(() => client.disconnect());
  const count = rooms.size;
  assert.equal((await client.emitWithAck('createTestRoom', { part: 'bad' })).ok, false);
  assert.equal((await client.emitWithAck('createTestRoom', { part: 'intro', kissConsent: true })).ok, false);
  assert.equal((await client.emitWithAck('createTestRoom', { part: 'intro', photo: '<script>' })).ok, false);
  assert.equal(rooms.size, count);
});

test('a solo test owner can reconnect and still control sample contestants', async t => {
  const { room, clients: [original] } = await rehearsal(t, 'fast');
  const oldId = original.id; original.disconnect();
  const client = connect(url, { transports: ['websocket'], forceNew: true });
  await new Promise(resolve => client.once('connect', resolve)); t.after(() => client.disconnect());
  const result = await client.emitWithAck('rejoin', { code: room.code, playerId: oldId });
  assert.equal(result.ok, true); assert.equal(room.adminId, client.id); assert.equal(room.fastSelectorId, client.id);
  assert.ok(room.families[0].playerIds.includes(client.id));
  client.emit('selectFastPlayers', { code: room.code, playerIds: [...room.families[0].playerIds].reverse() });
  await until(() => room.pendingCue);
  for (let i = 0; i < 2; i++) {
    const cueId = room.pendingCue.cueId; client.emit('cueFinished', { code: room.code, cueId });
    await until(() => room.pendingCue?.cueId !== cueId);
  }
  assert.equal(room.turnPlayerId, room.players[1].id);
  assert.equal((await client.emitWithAck('submitFastAnswer', { code: room.code, answer: 'pizza', questionIndex: 0, fastIndex: 0 })).ok, true);
});

test('two faceoff misses move down both families in original buzz order without reopening buzzers', async t => {
  const { room, clients: [client], finish } = await rehearsal(t, 'intro');
  client.emit('introComplete', { code: room.code }); await until(() => room.phase === 'faceoff');
  await finish(); await finish();
  const original = [...room.faceoff.players], firstBuzzer = original[1];
  client.emit('buzz', { code: room.code, playerId: firstBuzzer }); await until(() => room.phase === 'answer');
  const give = async text => {
    assert.equal((await client.emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: text })).ok, true);
    await until(() => room.pendingCue); await finish(); await finish();
  };
  await give('xyzzy'); await finish(); assert.equal(room.turnPlayerId, original[0]);
  await give('xyzzy');
  assert.equal(room.phase, 'host_wait'); assert.equal(room.faceoff.buzzedBy, firstBuzzer);
  assert.equal(room.faceoff.canBuzz, false); assert.equal(room.faceoff.attempts.length, 2);
  assert.deepEqual(room.faceoff.players, [room.players[1].id, room.players[3].id]);
  assert.equal(room.turnPlayerId, room.players[3].id); assert.equal(room.answerDeadline, null);
  client.emit('buzz', { code: room.code, playerId: room.players[1].id }); await pause(10);
  assert.equal(room.turnPlayerId, room.players[3].id);
  await finish(); assert.ok(room.answerDeadline > Date.now());
  await give('phone');
  assert.equal(room.turnPlayerId, room.players[1].id);
  assert.match(room.speechCues.get(room.pendingCue.cueId).text, /Let me read Sam the entire question/);
  await finish(); await give('keys'); await finish();
  assert.equal(room.phase, 'decision'); assert.equal(room.faceoff.winnerFamily, 0);
  assert.deepEqual(room.revealed, [1, 0]);
});

test('continued faceoff wraps uneven families and a number one answer immediately wins', async t => {
  const { room, clients: [client], finish } = await rehearsal(t, 'intro');
  room.families[1].playerIds = [room.players[2].id];
  client.emit('introComplete', { code: room.code }); await until(() => room.phase === 'faceoff');
  await finish(); await finish();
  client.emit('buzz', { code: room.code, playerId: client.id }); await until(() => room.phase === 'answer');
  for (let i = 0; i < 4; i++) {
    assert.equal((await client.emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: 'xyzzy' })).ok, true);
    await until(() => room.pendingCue); await finish(); await finish(); await finish();
    assert.equal(room.faceoff.canBuzz, false);
  }
  assert.deepEqual(room.faceoff.players, [client.id, room.players[2].id]);
  assert.equal(room.turnPlayerId, client.id); assert.equal(room.faceoff.attempts.length, 4);
  assert.equal((await client.emitWithAck('submitAnswer', { code: room.code, token: room.answerToken, answer: 'keys' })).ok, true);
  await until(() => room.pendingCue); await finish(); assert.equal(room.faceoff.showBoard, true);
  await finish(); await finish();
  assert.equal(room.phase, 'decision'); assert.equal(room.faceoff.winnerFamily, 0);
  assert.equal(room.faceoff.attempts.length, 5, 'No extra opposing guess after number one');
});

test('steal allows 30 seconds, accepts answers during the warning, and cancels stale warning completion',async t=>{
  const {room,clients,finish}=await fixture(t);
  room.round=0;room.controlFamily=0;room.isSteal=true;
  openAnswer(room,clients[0].id);
  assert.ok(room.answerDeadline-Date.now()>29000);
  clearTimeout(room.answerTimer);answerClockExpired(room,room.answerToken);
  assert.equal(room.answerDeadline,null);assert.equal(room.stealWarning,true);assert.equal(room.inputLocked,false);
  const warning=room.pendingCue.cueId;
  assert.equal(room.speechCues.get(warning).text,'I need an answer!');
  const result=await clients[0].emitWithAck('submitAnswer',{code:room.code,token:room.answerToken,answer:'keys'});
  assert.equal(result.ok,true);await until(()=>room.pendingCue?.cueId!==warning);
  clients[0].emit('cueFinished',{code:room.code,cueId:warning});await pause(10);
  assert.equal(room.answerDeadline,null);assert.equal(room.judging,true);
  await finish();await finish();assert.equal(room.phase,'round_reveal');
});

test('steal final three seconds start only after the warning finishes and expire once',async t=>{
  const {room,clients,finish}=await fixture(t),strikes=[];
  clients[0].on('answerResult',result=>strikes.push(result));
  room.round=0;room.controlFamily=0;room.isSteal=true;openAnswer(room,clients[0].id);
  clearTimeout(room.answerTimer);answerClockExpired(room,room.answerToken);
  assert.equal(strikes.length,0);assert.equal(room.answerDeadline,null);
  await finish();assert.ok(room.answerDeadline-Date.now()>2800);assert.ok(room.answerDeadline-Date.now()<=3000);
  clearTimeout(room.answerTimer);answerClockExpired(room,room.answerToken);answerClockExpired(room,room.answerToken);
  await until(()=>strikes.length===1);assert.equal(strikes[0].timedOut,true);
});

test('Good Answer reactions are teammate-only, once per turn, and never alter the answer timer',async t=>{
  const {room,clients}=await fixture(t),reactions=[];
  room.round=0;room.controlFamily=0;openAnswer(room,clients[0].id);
  clients[0].on('goodAnswer',r=>reactions.push(r));
  clients[0].emit('goodAnswer',{code:room.code});clients[1].emit('goodAnswer',{code:room.code});
  await pause(15);assert.equal(reactions.length,0,'Answerer and opponent cannot cheer');
  room.families=[{name:'Team',playerIds:room.players.map(p=>p.id)},{name:'Other',playerIds:[]}];
  const deadline=room.answerDeadline;
  clients[1].emit('goodAnswer',{code:room.code});clients[1].emit('goodAnswer',{code:room.code});
  await until(()=>reactions.length===1);assert.equal(room.answerDeadline,deadline);
  assert.equal(reactions[0].name,'Bob');
});


test('regular starts immediately load distinct prepared games without consuming test fixtures',async t=>{
  const first=await fixture(t),second=await fixture(t);
  const start=Date.now();
  assert.equal((await first.clients[0].emitWithAck('startGame',{code:first.room.code})).ok,true);
  await until(()=>first.room.phase==='intro');
  assert.ok(Date.now()-start<2000,'Starting a prepared game must not wait for survey generation');
  assert.equal((await second.clients[0].emitWithAck('startGame',{code:second.room.code})).ok,true);
  await until(()=>second.room.phase==='intro');
  assert.notEqual(first.room.game.id,second.room.game.id);
  assert.notEqual(first.room.game.rounds[0].question,BUILTIN_GAME.rounds[0].question);
  const history=JSON.parse(fs.readFileSync(path.join(bankDirectory,'survey-bank.json'),'utf8'));
  assert.equal(history.used.length,2);assert.equal(history.available.length,22);
});

test('competing faceoff buzzer presses produce only one winning buzz cue',async t=>{
  const {room,clients,finish}=await fixture(t),buzzes=[];
  clients[0].on('cue',cue=>{if(cue.sound==='buzz')buzzes.push(cue);});
  beginRound(room,0);await finish();await finish();
  clients[0].emit('buzz',{code:room.code});clients[1].emit('buzz',{code:room.code});
  await until(()=>room.phase==='answer');await pause(20);
  assert.equal(buzzes.length,1);const first=room.faceoff.buzzedBy;
  clients[1].emit('buzz',{code:room.code});await pause(10);
  assert.equal(buzzes.length,1);assert.equal(room.faceoff.buzzedBy,first);
  beginRound(room,1);assert.equal(room.faceoff.buzzedBy,null);
});

test('an answer submitted before Fast Money expires is judged once even if its check finishes afterward',async t=>{
  const {room,clients,finish}=await fixture(t);
  room.scores=[350,100];beginFastMoney(room);await finish();await finish();
  room.fastIndex=1;room.fastAnswers[0]=['pizza','','','',''];room.fastMatches[0]=[0,-1,-1,-1,-1];room.fastScores[0]=[0,0,0,0,0];
  const originalFetch=global.fetch,originalKey=process.env.OPENAI_API_KEY;
  let complete;
  global.fetch=()=>new Promise(resolve=>{complete=()=>resolve({ok:true,json:async()=>({output_text:JSON.stringify({index:1,accepted:true,reason:'same concept'})})})});
  process.env.OPENAI_API_KEY='test';
  t.after(()=>{global.fetch=originalFetch;if(originalKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=originalKey});
  const answer='an unusual paraphrase';
  assert.equal((await clients[0].emitWithAck('submitFastAnswer',{code:room.code,answer,questionIndex:0,fastIndex:1})).ok,true);
  await until(()=>complete);assert.ok(room.fastPendingAnswer);assert.equal(publicRoom(room).fastPendingAnswer,undefined);
  const finishing=finishFastPlayer(room);assert.equal(room.phase,'fast_judging');
  complete();await finishing;
  assert.equal(room.phase,'fast_reveal');assert.equal(room.fastAnswers[1][0],answer);
  assert.equal(room.fastScores[1][0],room.game.fastMoney[0].answers[1].points);
});

test('the chosen era persists across public state, rounds and reconnecting',async t=>{
  const {room,clients,finish}=await fixture(t);room.era='harvey';
  assert.equal(publicRoom(room).era,'harvey');beginRound(room,0);await finish();await finish();
  const oldId=clients[0].id;clients[0].disconnect();
  const client=connect(url,{transports:['websocket'],forceNew:true});t.after(()=>client.disconnect());
  await new Promise(resolve=>client.once('connect',resolve));
  assert.equal((await client.emitWithAck('rejoin',{code:room.code,playerId:oldId})).ok,true);
  beginRound(room,1);assert.equal(publicRoom(room).era,'harvey');
  assert.equal(room.speechCues.get(room.pendingCue.cueId).sound,'faceoff_walkup');
});

test('test mode accepts either era and Harvey never creates the Dawson souvenir',async t=>{
  for(const era of ['dawson','harvey']){
    const client=connect(url,{transports:['websocket'],forceNew:true});await new Promise(resolve=>client.once('connect',resolve));
    t.after(()=>client.disconnect());
    const result=await client.emitWithAck('createTestRoom',{part:'intro',era,name:'Pat',photo:'data:image/png;base64,AAAA',kissConsent:true});
    assert.equal(result.ok,true);const room=rooms.get(result.code);t.after(()=>disposeRoom(room));
    await until(()=>room.phase==='intro');assert.equal(publicRoom(room).era,era);
    if(era==='harvey'){assert.equal(room.kissStatus,'off');assert.equal(room.kissPlayerId,null);}
  }
});

test('Harvey announcements use Steve once and only the two family surnames',async t=>{
  const {room}=await fixture(t);room.era='harvey';
  room.families[0].name='Brown';room.families[1].name='Smith';
  const originalFetch=global.fetch,originalKey=process.env.OPENAI_API_KEY,payloads=[];
  global.fetch=async(url,options)=>{payloads.push(JSON.parse(options.body));return {ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer}};
  process.env.OPENAI_API_KEY='test';
  t.after(()=>{global.fetch=originalFetch;if(originalKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=originalKey});
  for(const query of ['part=host','family=0&part=name','family=1&part=name']){
    const response=await originalFetch(`${url}/api/room/${room.code}/announcement?${query}`);
    assert.equal(response.status,200);assert.match(response.headers.get('content-type'),/audio\/mpeg/);
  }
  assert.deepEqual(payloads.map(p=>p.input),["And here's your host, Steve Harvey!",'And here are your families! The Brown family!','And the Smith family!']);
  assert.ok(payloads.every(p=>p.voice==='echo'&&/modern/.test(p.instructions)));
  assert.doesNotMatch(payloads.map(p=>p.input).join(' '),/Dawson|Alice|Bob/);
});

test('host speech requests use a distinct AI voice for each era',async t=>{
  const {room}=await fixture(t);
  const originalFetch=global.fetch,originalKey=process.env.OPENAI_API_KEY;const payloads=[];
  global.fetch=async(url,options)=>{payloads.push(JSON.parse(options.body));return {ok:true,arrayBuffer:async()=>new Uint8Array([1,2,3]).buffer}};
  process.env.OPENAI_API_KEY='test';
  t.after(()=>{global.fetch=originalFetch;if(originalKey===undefined)delete process.env.OPENAI_API_KEY;else process.env.OPENAI_API_KEY=originalKey});
  for(const era of ['dawson','harvey']){
    room.era=era;beginRound(room,0);
    const response=await originalFetch(`${url}/api/room/${room.code}/speech/${room.pendingCue.cueId}`);
    assert.equal(response.status,200);await response.arrayBuffer();
  }
  assert.deepEqual(payloads.map(p=>p.voice),['onyx','echo']);
  assert.match(payloads[0].instructions,/1970s/);assert.match(payloads[1].instructions,/modern/);
});


test('passes revisit in order, reject stale inputs, preserve the clock and score by original question', async t => {
  const { room, clients, finish } = await fixture(t);
  room.fastPlayers = clients.map(c => c.id); startFastPlayer(room, 0);
  await finish(); await finish();
  const deadline = room.fastDeadline;
  const packet = () => ({ code: room.code, fastIndex: 0, questionIndex: room.fastQuestionIndex, attempt: room.fastAttempt });
  const original = packet();
  assert.equal((await clients[1].emitWithAck('passFastQuestion', packet())).ok, false);
  for (const qi of [0,1,2,3,4,0,2]) {
    assert.equal(room.fastQuestionIndex, qi);
    assert.equal(room.fastDeadline, deadline);
    if (qi === 0 && room.fastAttempt === 1) {
      assert.equal((await clients[0].emitWithAck('passFastQuestion', original)).ok, false);
      assert.equal((await clients[0].emitWithAck('submitFastAnswer', {...original, answer:'stale'})).ok, false);
    }
    const passing = (qi === 0 || qi === 2) && room.fastAttempt === 0;
    const event = passing ? 'passFastQuestion' : 'submitFastAnswer';
    assert.equal((await clients[0].emitWithAck(event, {...packet(), answer:room.game.fastMoney[qi].answers[0].text})).ok, true);
    await until(() => room.pendingCue);
    if (room.phase === 'fast_play') {
      assert.equal((await clients[0].emitWithAck('passFastQuestion', packet())).ok, false, 'Cannot pass while host is reading');
      await finish();
    }
  }
  assert.equal(room.phase, 'fast_reveal');
  assert.deepEqual(room.fastAnswers[0], room.game.fastMoney.map(q => q.answers[0].text));
  assert.deepEqual(room.fastScores[0], room.game.fastMoney.map(q => q.answers[0].points));
});

test('second player retains only the first total, can pass every question, retry a duplicate on return, and time out', async t => {
  const { room, clients, finish } = await fixture(t);
  room.fastPlayers = clients.map(c => c.id);
  room.fastAnswers[0] = room.game.fastMoney.map(q => q.answers[0].text);
  room.fastMatches[0] = [0,0,0,0,0]; room.fastScores[0] = [30,20,10,40,17];
  startFastPlayer(room, 1);
  assert.match(room.speechCues.get(room.pendingCue.cueId).text, /Alice scored 117 points, so you need 83 points, Bob/);
  const visible = publicRoom(room);
  assert.equal(visible.fastFirstTotal, 117);
  assert.ok(visible.fastAnswers[0].every(a => a === null));
  assert.ok(visible.fastScores[0].every(a => a === null));
  assert.equal(visible.fastQuestionQueue, undefined);
  await finish(); await finish(); const deadline = room.fastDeadline;
  const packet = () => ({code:room.code, fastIndex:1, questionIndex:room.fastQuestionIndex, attempt:room.fastAttempt});
  for (let q=0; q<5; q++) {
    assert.equal(room.fastQuestionIndex,q);
    assert.equal((await clients[1].emitWithAck('passFastQuestion',packet())).ok,true);
    await finish();
  }
  assert.equal(room.fastQuestionIndex,0); assert.equal(room.fastAttempt,1);
  assert.equal((await clients[1].emitWithAck('submitFastAnswer',{...packet(), answer:room.fastAnswers[0][0]})).ok,true);
  await until(() => room.pendingCue);
  assert.equal(room.speechCues.get(room.pendingCue.cueId).text, 'Try again!');
  await finish(); assert.equal(room.fastAttempt,2);
  assert.equal((await clients[1].emitWithAck('passFastQuestion',packet())).ok,true);
  assert.equal(room.fastQuestionIndex,1); assert.equal(room.fastDeadline,deadline);
  await finish(); room.fastDeadline = Date.now()-1;
  assert.equal((await clients[1].emitWithAck('passFastQuestion',packet())).ok,false);
  await until(() => room.phase === 'fast_reveal');
  assert.deepEqual(room.fastAnswers[1],['','','','','']);
  assert.deepEqual(room.fastScores[1],[0,0,0,0,0]);
});
