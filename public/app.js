const socket = io();
const app = document.querySelector('#app');
let state = null, roomCode = null, myPlayerId = null, isDisplay = false, introRun = false, fastTimer = null, bankStatusTimer = null, audioEnabled = true, serverOffset = 0;
const blockedAudio = new Set(), queuedHostCues = new Set();
let hostAudioQueue = Promise.resolve(), activeRecognition = null, activeHostPlayback = null, cancelledCues = new Set(), clockInterval = null;
let roundDraft = { key: null, value: '' };
let fastMicListening = false, fastMicWindow = null;
let fastMic = null, fastMicSession = null, fastMicMuted = false, fastMicError = '', fastMicRestart = null, fastDraft = { key: null, value: '' };
let closingSequenceKey = null, closingStage = null, closingPlayback = null;
let introBackgroundAudio = null;
let session = JSON.parse(localStorage.getItem('feudSession') || 'null');

const pathBits = location.pathname.split('/').filter(Boolean);
if (pathBits[0] === 'join' && pathBits[1]) showJoin(pathBits[1].toUpperCase());
else if (pathBits[0] === 'host' && pathBits[1]) watchRoom(pathBits[1].toUpperCase());
else if (new URLSearchParams(location.search).has('test')) showTestMenu();
else if (new URLSearchParams(location.search).has('remote')) createRoom('remote', true);
else showLanding();

socket.on('connect', () => {
  if (session?.code && session?.playerId && location.pathname.split('/')[1] === 'join' && location.pathname.split('/')[2]?.toUpperCase() === session.code) {
    socket.emit('rejoin', session, result => {
      if (result?.ok) { roomCode = session.code; myPlayerId = result.playerId; saveSession(); }
    });
  } else if (isDisplay && roomCode) watchRoom(roomCode);
});
socket.on('state', next => {
  const answer=document.querySelector('#answer');
  if(answer&&state)roundDraft={key:`${state.code}:${state.answerToken}`,value:answer.value};
  if (state?.phase === 'fast_early_win' && next.phase !== 'fast_early_win' && closingStage === 'celebration') closingStage = null;
  serverOffset = next.serverNow - Date.now(); state = next; roomCode = next.code; render();
});
socket.on('cue', queueHostCue);
socket.on('fastReturn', () => {
  navigator.vibrate?.([500, 180, 500, 180, 700]);
  toast('Your Fast Money turn is next—return to the TV!');
});
function queueHostCue(cue) {
  if (queuedHostCues.has(cue.cueId)) return;
  if (cue.sound && cue.sound !== 'faceoff_walkup') playEffect(cue.sound);
  if (cue.speechUrl && shouldHearHost()) {
    queuedHostCues.add(cue.cueId);
    hostAudioQueue = hostAudioQueue.then(async () => {
      if (cancelledCues.delete(cue.cueId)) return;
      await playHostSpeech(cue.speechUrl, cue.text, cue.cueId, cue.sound);
      if (cue.requiresAck && isAudioController() && !cancelledCues.has(cue.cueId)) socket.emit('cueFinished', { code: roomCode, cueId: cue.cueId });
    }).catch(() => {}).finally(() => queuedHostCues.delete(cue.cueId));
  }
}
socket.on('goodAnswer', showGoodAnswer);
socket.on('cancelCue', ({ cueId }) => cancelHostCue(cueId));
socket.on('answerResult', result => { if (!result.correct) flashStrike(result.count || 1); });
socket.on('boardReveal', result => { playEffect(result.fastIndex != null && result.points === 0 ? 'strike' : 'ding'); requestAnimationFrame(() => document.querySelector(`[data-${result.fastIndex == null ? `board-slot="${result.index}"` : `fast-slot="${result.fastIndex}-${result.index}"`}]`)?.classList.add('flip-now')); });

function showLanding() {
  clearInterval(bankStatusTimer);
  document.body.classList.add('feud-lobby');
  app.innerHTML = `<main class="feud-join-stage"><img class="feud-lobby-logo" src="/assets/feud-lobby-logo.webp" alt="Family Feud"><aside class="feud-join-details" aria-live="polite"><p class="feud-lobby-status">Preparing the join code…</p></aside></main>`;
  createRoom('host', true);
}

function showTestMenu() {
  clearInterval(bankStatusTimer);
  app.innerHTML = `<main class="page"><section class="panel test-setup"><h1>TEST MODE</h1><p>Rehearse on your own. Two sample families are provided; you control whichever contestant is up. The normal AI host, judging, 15-second guesses, microphone, and reveals stay active.</p><p>Test mode deliberately repeats the same sample questions. Regular games draw unused surveys from a separate bank. Rehearsals do not consume that bank. AI audio, judging, and optional image generation use your configured API.</p><label>Era to rehearse<select id="testEra"><option value="dawson">Richard Dawson</option><option value="harvey">Steve Harvey</option><option value="combs">Ray Combs</option><option value="canada">Gerry Dee (Canada)</option><option value="random">Surprise me</option></select></label><label>Your contestant name <input id="testName" maxlength="24" value="Alex"></label><details><summary>Optional: use your photo and test the introduction souvenir</summary><div class="photo-row"><img class="photo-preview" id="testPreview" alt="Your optional photo"><label class="secondary file-button">Upload your photo<input type="file" id="testPhoto" accept="image/*"></label></div><label class="consent-check"><input type="checkbox" id="testKissConsent"><span>I am 18 or older, this is my photo, and I agree that OpenAI may create an obviously fictional Richard Dawson greeting-kiss souvenir using it. This is optional and only runs in a Richard Dawson introduction test.</span></label></details><div class="test-actions"><button class="primary" data-test-part="intro">Test Introduction + Main Game</button><button class="primary" data-test-part="fast">Test Fast Money</button></div><p>Fast Money includes player selection, both timed halves, both reveals, and the final payout.</p><a href="/">Back to regular games</a></section></main>`;
  let photo = '';
  document.querySelector('#testPhoto').onchange = async event => {
    const file = event.target.files[0]; if (!file) return;
    photo = await resizeImage(file); document.querySelector('#testPreview').src = photo;
  };
  document.querySelectorAll('[data-test-part]').forEach(button => button.onclick = () => {
    const part = button.dataset.testPart;
    const era = val('#testEra');
    const kissConsent = ['dawson','random'].includes(era) && part === 'intro' && document.querySelector('#testKissConsent').checked;
    if (kissConsent && !photo) return toast('Upload your own photo to test the souvenir.');
    unlockAudio();
    const buttons = [...document.querySelectorAll('[data-test-part]')]; buttons.forEach(b => b.disabled = true);
    socket.emit('createTestRoom', { part, era, name: val('#testName'), photo, kissConsent }, result => {
      if (!result?.ok) { buttons.forEach(b => b.disabled = false); return toast(result?.error || 'Could not start the test.'); }
      roomCode = result.code; myPlayerId = result.playerId; isDisplay = false; introRun = false;
      history.replaceState({}, '', `/join/${result.code}`); saveSession();
    });
  });
}

function isTestController() { return !!state?.testPart && state.adminId === myPlayerId; }
function testToolbar() {
  if (!state?.testPart) return '';
  const contestant = state.players.find(p => p.id === state.turnPlayerId);
  return `<nav class="test-toolbar" aria-label="Test controls"><strong>TEST: ${isHarvey() ? "HARVEY" : isCombs() ? "COMBS" : "DAWSON"} · ${state.testPart === 'intro' ? 'INTRO + MAIN GAME' : 'FAST MONEY'}</strong><span>${contestant ? `You control ${escapeHtml(contestant.name)}` : 'You control both families'}</span><a href="/?test=1">Restart / switch test</a><a href="/">Exit test</a></nav>`;
}

function createRoom(mode, automatic = false) {
  clearInterval(bankStatusTimer);
  if (!automatic) unlockAudio();
  socket.emit('createRoom', { mode }, result => {
    if (!result?.ok) {
      const status = document.querySelector('.feud-join-details');
      if (status) { status.innerHTML = '<p>Could not create the game.</p><button class="primary" id="retryRoom">Try again</button>'; document.querySelector('#retryRoom').onclick = showLanding; }
      return toast('Could not create the game.');
    }
    if (mode === 'host') { history.replaceState({}, '', `/host/${result.code}`); roomCode = result.code; isDisplay = true; document.addEventListener('pointerdown', unlockAudio, { once: true }); }
    else { location.href = `/join/${result.code}?creator=1`; }
  });
}

function watchRoom(code) {
  roomCode = code; isDisplay = true; audioEnabled = true;
  socket.emit('watchRoom', { code }, result => {
    if (!result?.ok) return toast(result?.error || 'Game not found');
    state = result.room;
    if (state?.pendingSpeech) queueHostCue(state.pendingSpeech);
  });
}

function showJoin(code) {
  roomCode = code;
  if (session?.code === code && session.playerId) {
    app.innerHTML = `<main class="page"><section class="panel"><h2>Rejoining game…</h2></section></main>`; return;
  }
  app.innerHTML = `<main class="page"><section class="panel join-wrap"><h1>Join the Family Feud</h1><form class="join-form" id="joinForm"><label>Your name<input id="name" maxlength="24" required autocomplete="name" placeholder="e.g., Jason"></label><div class="photo-row"><img class="photo-preview" id="preview" alt="Your photo"><div class="photo-actions"><button class="secondary" type="button" id="camera">Take a selfie</button><label class="secondary file-button">Upload a photo<input type="file" id="file" accept="image/*"></label></div></div><label>Suggest a family name<input id="family" maxlength="24" required placeholder="e.g., Brown"><small>We’ll add “Family” on the game board.</small></label><label class="consent-check"><input type="checkbox" id="kissConsent"><span>I am 18 or older, this is my photo, and I agree that OpenAI may create an obviously fictional Richard Dawson greeting-kiss souvenir using it.<small>Optional, for the Richard Dawson era only. Your photo remains available for the normal game even if this is unchecked.</small></span></label><button class="primary" type="submit">Join Game</button></form></section></main>`;
  let photo = '';
  document.querySelector('#camera').onclick = async () => { const result = await takeSelfie(); if (result) setPhoto(result); };
  document.querySelector('#file').onchange = async e => { if (e.target.files[0]) setPhoto(await resizeImage(e.target.files[0])); };
  function setPhoto(value) { photo = value; document.querySelector('#preview').src = value; }
  document.querySelector('#joinForm').onsubmit = e => {
    e.preventDefault(); if (!photo) return toast('Please take or upload a photo.'); unlockAudio();
    const submit = e.target.querySelector('[type=submit]'); submit.disabled = true;
    socket.emit('joinRoom', { code, name: val('#name'), familyName: val('#family'), photo, kissConsent: document.querySelector('#kissConsent').checked }, result => {
      submit.disabled = false; if (!result?.ok) return toast(result.error);
      myPlayerId = result.playerId; saveSession();
    });
  };
}

function render() {
  if (!state) return; clearInterval(clockInterval);
  const inLobby = !state.testPart && ['lobby', 'generating'].includes(state.phase);
  document.body?.classList?.toggle('feud-lobby', inLobby);
  document.body?.classList?.toggle('harvey-era', !inLobby && isHarvey());
  document.body?.classList?.toggle('combs-era', !inLobby && isCombs());
  document.body?.classList?.toggle('canada-era', !inLobby && isCanada());
  document.body?.classList?.toggle('dawson-era', !inLobby && !isHarvey() && !isCombs() && !isCanada());
  updateTVDisplay();
  syncFastMicrophone();
  if (state.testPart && state.phase === 'generating') {
    app.innerHTML = `${testToolbar()}<main class="page"><section class="panel"><h1>Preparing your test…</h1><p>${state.kissStatus === 'preparing' ? 'Creating your optional souvenir. This can take up to 90 seconds.' : 'Setting up the sample families.'}</p></section></main>`; return;
  }
  if (state.phase === 'lobby' || state.phase === 'generating') return renderLobby();
  if (state.phase === 'intro') return renderIntro();
  if (state.phase === 'faceoff' && state.mode === 'host' && state.faceoff?.players.includes(myPlayerId) && !isDisplay) return renderFaceoffBuzzer();
  if (isWaitingFastMoneyPlayer()) return renderFastMoneyHoldingScreen();
  renderGame();
}

function isWaitingFastMoneyPlayer() {
  return !isDisplay && !isTestController() && state.fastPlayers?.[0] !== state.fastPlayers?.[1] && myPlayerId === state.fastPlayers?.[1] && state.fastIndex === 0
    && ['host_wait', 'fast_play', 'fast_judging', 'fast_reveal', 'fast_reveal_done'].includes(state.phase);
}

function renderFastMoneyHoldingScreen() {
  stopFastMicrophone();
  app.innerHTML = `<main class="page fast-holding"><section class="landing"><div class="logo"><span>FAMILY<br>FEUD</span></div><p class="tagline">Fast Money is in progress.</p><p>Stay away from the TV—we’ll vibrate this phone when it’s your turn.</p></section></main>`;
}

function renderLobby() {
  const joined = state.players.some(p => p.id === myPlayerId);
  if (!joined && !isDisplay && pathBits[0] === 'join') return;
  const admin = !isDisplay && joined && state.adminId === myPlayerId;
  const count = state.players.length;
  const url = `${location.origin}/join/${state.code}`;
  const logo = '<img class="feud-lobby-logo" src="/assets/feud-lobby-logo.webp" alt="Family Feud">';
  const tracker = `<div class="feud-join-count" role="status" aria-live="polite"><strong>${count}</strong><span>${count === 1 ? 'contestant joined' : 'contestants joined'}</span></div>`;
  if (isDisplay) {
    app.innerHTML = `<main class="feud-join-stage">${logo}<aside class="feud-join-details"><a class="feud-qr-link" href="${escapeHtml(url)}" target="_blank" rel="noopener" aria-label="Open contestant joining page"><img class="feud-qr" src="/api/room/${state.code}/qr" alt="Scan to join the game"></a><div class="feud-scan-label">SCAN TO JOIN</div>${tracker}</aside></main>`;
    return;
  }
  const roster = admin ? `<ul class="feud-lobby-roster">${state.players.map(p => `<li>${escapeHtml(p.name)}${p.connected ? '' : ' (reconnecting…)'}</li>`).join('')}</ul>` : '';
  app.innerHTML = `<main class="feud-phone-lobby">${logo}${tracker}${roster}${state.phase === 'generating' ? '<p>Preparing the game…</p>' : admin ? `<p>Start when everyone's in.</p><button class="primary" id="start" ${count < 2 ? 'disabled' : ''}>Start the Game</button>${count < 2 ? '<p><small>At least two contestants are needed.</small></p>' : ''}` : '<p>Waiting for the first player to start…</p>'}${state.mode === 'remote' ? '<button class="secondary" id="share">Share join link</button>' : ''}</main>`;
  const shareButton = document.querySelector('#share'); if (shareButton) shareButton.onclick = () => share(url);
  const start = document.querySelector('#start'); if (start) start.onclick = () => { unlockAudio(); start.disabled = true; socket.emit('startGame', { code: state.code }, r => { if (!r?.ok) { start.disabled = false; toast(r?.error || 'Could not start the game.'); } }); };
}

function renderFaceoffBuzzer(){
  const enabled = state.faceoff.canBuzz && !state.faceoff.buzzedBy;
  app.innerHTML = `<main class="faceoff-phone"><button class="buzz" id="buzz" ${enabled ? '' : 'disabled'}>${enabled ? 'BUZZ!' : 'LISTEN'}</button></main>`;
  document.querySelector('#buzz').onclick=()=>{if(enabled){cancelCurrentHost();socket.emit('buzz',{code:state.code})}};
  offerSoundUnlock();
}

function renderIntro() {
  if (introRun && document.querySelector('#introContent')) return;
  const opening = isCanada() ? canadaOpening() : isHarvey() ? '<section class="harvey-opening-video"></section>' : isCombs() ? (state.families?.length ? combsFamilyIntroduction(state.families[0]) : '') : dawsonOpeningTitle();
  app.innerHTML = `${testToolbar()}<section class="intro-overlay"><div class="intro-content" id="introContent">${opening}</div></section>`;
  runIntro();
}

async function runIntro() {
  if (introRun || !state?.families?.length || !audioEnabled) return;
  if (state.mode !== 'remote' && !isDisplay) return;
  introRun = true;
  try {
    if (isCanada()) { await runCanadaIntroduction(); return; }
    if (isHarvey()) { await runHarveyIntroduction(); return; }
    if (isCombs()) { await runCombsIntroduction(); return; }
    // The sequence is deliberate: opening clip, family introductions over the
    // supplied music bed, then the host clip.
    const announcementsPromise=preloadFamilyAnnouncements();
    const startPromise=preloadDawsonStart();
    const hostVideo=prepareDawsonHostVideo();
    await playDawsonOpeningIntoMusic();
    const announcements=await announcementsPromise;
    const introContent = document.querySelector('#introContent');
    try {
      for (let index = 0; index < state.families.length; index++) {
        if (state.phase !== 'intro') return;
        if (introContent) introContent.innerHTML = dawsonFamilyIntroduction(state.families[index]);
        refreshContestantBadges();
        fitFamilyName();
        document.fonts?.ready.then(fitFamilyName);
        await playFamilyAnnouncement(index, 'name', announcements);
        if (state.phase !== 'intro') return;
        introContent?.querySelector('.family-reveal-window')?.classList.add('open');
        await new Promise(resolve => setTimeout(resolve, 1050));
        await playFamilyAnnouncement(index, 'members', announcements);
        await new Promise(resolve => setTimeout(resolve, 250));
      }
      if(state.phase!=='intro')return;
      const kissed = state.players.find(p => p.id === state.kissPlayerId) || randomPlayer();
      const start=await startPromise;
      if(state.phase!=='intro')return;
      await playDawsonStart(start);
      if(state.phase!=='intro')return;
      await playDawsonHostVideo(introContent,hostVideo);
      if(state.phase!=='intro')return;
      if (introContent) introContent.innerHTML = state.kissStatus === 'ready' ? `<img class="kiss-souvenir" src="/api/room/${state.code}/kiss" alt="AI-edited Richard Dawson greeting ${escapeHtml(kissed.name)}"><p class="kiss">Richard greeted ${escapeHtml(kissed.name)}! 💋</p><p class="kiss-disclosure">AI-edited fictional souvenir</p>` : `<div class="host-card"><img class="host-isolated" src="/assets/richard-dawson-isolated.png" alt="Richard Dawson"><div><h1 class="intro-title">RICHARD<br>DAWSON</h1><p class="kiss">Richard greeted ${escapeHtml(kissed.name)}! 💋</p></div></div>`;
      await new Promise(resolve => setTimeout(resolve, state.kissStatus === 'ready' ? 3800 : 1200));
      await new Promise(resolve => setTimeout(resolve, 900));
    } finally {
      await stopIntroBackgroundMusic(0);
    }
  } finally {
    if (state?.phase === 'intro' && (state.adminId === myPlayerId || isDisplay)) socket.emit('introComplete', { code: state.code });
  }
}

async function preloadFamilyAnnouncements(parts=['name','members']){
  const entries=state.families.flatMap((_,index)=>parts.map(part=>({index,part,key:`${index}:${part}`})));
  const results=await Promise.all(entries.map(async entry=>{
    try{const response=await fetch(`/api/room/${state.code}/announcement?family=${entry.index}&part=${entry.part}`);if(!response.ok||response.status===204)throw new Error('No API voice');return [entry.key,await response.blob()]}
    catch{return [entry.key,null]}
  }));
  return Object.fromEntries(results);
}

async function playDawsonOpeningIntoMusic(){
  let bedStarted=false,bedTimer=null;
  await playAudioElement(new Audio('/assets/richard-dawson-intro.mp3'),undefined,()=>{
    bedTimer=setTimeout(()=>{bedStarted=true;startIntroBackgroundMusic();},5600);
  });
  clearTimeout(bedTimer);
  if(!bedStarted)startIntroBackgroundMusic();
}

async function playFamilyAnnouncement(index, part, preloaded){
  const family = state.families[index];
  const fallback = isCombs() ? (part === 'name' ? `${index ? 'And the' : 'This is the'} ${family.name} family:` : `${family.playerIds.map(id=>state.players.find(p=>p.id===id)?.name.trim().split(/\s+/)[0]).filter(Boolean).join(', ')}. ${index?'On your marks!':'Ready for action!'}`) : part === 'name' ? (isHarvey() ? `${index ? 'And the' : 'And here are your families! The'} ${family.name} family!` : `${index ? 'And now, introducing' : 'Introducing'} the ${family.name} family!`) : `${names(family)}!`;
  const key=`${index}:${part}`;
  if(preloaded&&Object.hasOwn(preloaded,key))return preloaded[key]?playAudioBlob(preloaded[key]):speakAsync(fallback);
  try{const response=await fetch(`/api/room/${state.code}/announcement?family=${index}&part=${part}`);if(!response.ok||response.status===204)throw new Error('No API voice');await playAudioBlob(await response.blob())}
  catch{return speakAsync(fallback)}
}

function playAudioFile(src){return playAudioElement(new Audio(src))}
function playAudioBlob(blob){return playAudioElement(new Audio(URL.createObjectURL(blob)))}
function startIntroBackgroundMusic(src='/assets/dawson-family-intro-bed.mp3',volume=.3){
  stopIntroBackgroundMusic(0);
  const audio=new Audio(src);
  audio.loop=true;audio.volume=volume;
  const retry=()=>{
    blockedAudio.delete(retry);
    if(introBackgroundAudio?.audio!==audio)return;
    audio.play().catch(error=>{if(error.name==='NotAllowedError'){blockedAudio.add(retry);offerSoundUnlock();}});
  };
  introBackgroundAudio={audio,retry};retry();return audio;
}
// Start the new instrumental bed during the final second of a modern opening.
async function playOpeningWithFamilyBed(video){
  let started=false;
  const startBed=()=>{
    if(started||state.phase!=='intro')return;
    started=true;
    startIntroBackgroundMusic('/assets/modern-family-intro-bed.mp3',.20);
  };
  const check=()=>{if(Number.isFinite(video.duration)&&video.duration-video.currentTime<=1)startBed();};
  video.addEventListener('timeupdate',check);
  try{await playAudioElement(video,undefined,check);}
  finally{video.removeEventListener('timeupdate',check);startBed();}
}
function stopIntroBackgroundMusic(duration=550){
  const current=introBackgroundAudio;introBackgroundAudio=null;
  if(!current)return Promise.resolve();
  blockedAudio.delete(current.retry);
  if(duration<=0){current.audio.pause();return Promise.resolve();}
  const startVolume=current.audio.volume,start=Date.now();
  return new Promise(resolve=>{
    const fade=setInterval(()=>{
      const progress=Math.min(1,(Date.now()-start)/duration);
      current.audio.volume=startVolume*(1-progress);
      if(progress===1){clearInterval(fade);current.audio.pause();resolve();}
    },40);
  });
}
function playAudioElement(audio, signal, onStart) {
  return new Promise((resolve, reject) => {
    const cleanup = () => { blockedAudio.delete(retry); signal?.removeEventListener('abort', aborted); };
    const ended = () => { cleanup(); resolve(); };
    const failed = error => { cleanup(); reject(error); };
    const aborted = () => { audio.pause(); ended(); };
    const retry = () => {
      blockedAudio.delete(retry);
      if (signal?.aborted) return aborted();
      audio.play().catch(error => {
        if (signal?.aborted) return aborted();
        if (error.name !== 'NotAllowedError') return failed(error);
        // Keep the cue pending: autoplay restrictions must not skip host speech.
        blockedAudio.add(retry); offerSoundUnlock();
      });
    };
    audio.onplaying = onStart; audio.onended = ended; audio.onerror = failed;
    signal?.addEventListener('abort', aborted, { once: true });
    retry();
  });
}

function renderGame() {
  clearInterval(fastTimer); introRun = false;
  const round = state.round >= 0 ? state.game.rounds[state.round] : null;
  const faceoffScene = showFaceoffScene();
  const gameStage = isCanada() ? (faceoffScene ? canadaFaceoff() : round ? canadaStage(round) : canadaFastStage()) : isHarvey() ? (faceoffScene ? harveyFaceoff() : round ? harveyStage(round) : harveyFastStage()) : isCombs() ? (faceoffScene ? combsFaceoff() : round ? combsStage(round) : dawsonFastStage()) : (faceoffScene ? dawsonFaceoff() : round ? dawsonStage(round) : dawsonFastStage());
  const tvOnlyBoard = isDisplay;
  const hideNarration = isDisplay || !!state.testPart;
  app.innerHTML = `${testToolbar()}<main class="game-shell ${faceoffScene ? 'faceoff-layout' : ''} ${tvOnlyBoard ? 'board-only' : ''}"><section class="stage">${gameStage}${closingStage === 'celebration' ? celebrationOverlay() : ''}</section>${hideNarration ? '' : `<div class="status-banner">${escapeHtml(state.message)}</div>`}${tvOnlyBoard ? '' : `<section class="controls" id="controls">${phoneStrikes()}${controls()}${rereadControl()}${goodAnswerControl()}</section>`}</main>`;
  wireControls();
  refreshContestantBadges();
  fitBoardLabels();
  document.fonts?.ready.then(fitBoardLabels);
  const answer=document.querySelector('#answer');
  if(answer&&roundDraft.key===`${state.code}:${state.answerToken}`)answer.value=roundDraft.value;
  updateFastMicUI();
  startVisibleClocks();
  offerSoundUnlock();
  maybeStartClosingSequence();
}

function closingCard() {
  if (!['credits','jason','done'].includes(closingStage)) return null;
  if (closingStage === 'credits') {
    const host = isHarvey() ? 'STEVE HARVEY' : isCombs() ? 'RAY COMBS' : 'RICHARD DAWSON';
    const families = (state.families || []).map(f => `${escapeHtml(f.name)} FAMILY`).join(' <span>•</span> ');
    const contestants = (state.players || []).map(p => escapeHtml(p.name)).join(' · ');
    const credits = (state.endCredits || []).map(credit => `<article><small>${escapeHtml(credit.role)}</small><strong>${escapeHtml(credit.name)}</strong></article>`).join('');
    return `<section class="feud-credits"><div class="credits-roll"><h1>FAMILY FEUD</h1><p class="credits-families">${families}</p><article><small>HOST</small><strong>${host}</strong></article><article><small>TONIGHT'S CONTESTANTS</small><strong>${contestants}</strong></article>${credits}<h2>THANKS FOR PLAYING!</h2><p class="credits-copyright">No surveys were harmed in the making of this feud.</p></div></section>`;
  }
  if (closingStage === 'jason' || closingStage === 'done') return `<section class="made-by-jason"><img src="/assets/made-by-jason-logo.png" alt="Made by Jason — red-haired, red-bearded man"></section>`;
  return null;
}

function celebrationOverlay() {
  const colors = ['#ef2b2d','#ffca28','#2388d9','#42b96b','#ad55d8','#ff7a21'];
  const balloons = Array.from({ length: 30 }, (_, i) => `<i class="win-balloon" style="--x:${(i * 37) % 101}%;--delay:${(i % 15) * .31}s;--dur:${6 + (i % 6) * .65}s;--drift:${(i % 2 ? 1 : -1) * (35 + (i % 5) * 12)}px;--color:${colors[i % colors.length]}"></i>`).join('');
  const confetti = Array.from({ length: 48 }, (_, i) => `<b class="win-confetti" style="--x:${(i * 53) % 101}%;--delay:${(i % 16) * .23}s;--dur:${3.8 + (i % 7) * .35}s;--spin:${360 + (i % 5) * 180}deg;--color:${colors[(i + 2) % colors.length]}"></b>`).join('');
  const jackpot=isHarvey()?20000:10000;
  return `<section class="fast-win-celebration" aria-label="${jackpot.toLocaleString()} dollar celebration"><div class="win-burst"></div><div class="win-prize"><span>YOU WON</span><strong>$${jackpot.toLocaleString()}</strong></div><div class="balloon-rain">${balloons}${confetti}</div></section>`;
}

async function maybeStartClosingSequence() {
  if (state?.phase === 'fast_early_win') {
    const key = `early:${state.code}:${state.fastWinningRevealCount}`;
    if (closingSequenceKey === key) return;
    closingSequenceKey = key; closingStage = 'celebration'; renderGame();
    if (!shouldHearHost()) return;
    try { await playClosingAudio('/assets/fast-money-celebration.mp3'); }
    catch {}
    finally { if (state?.phase === 'fast_early_win') socket.emit('fastCelebrationComplete', { code: state.code }); }
    return;
  }
  if (state?.phase !== 'fast_results') return;
  const total = state.fastScores.flat().reduce((sum, value) => sum + (Number(value) || 0), 0);
  const key = `final:${state.code}:${total}`;
  if (closingSequenceKey === key) return;
  closingSequenceKey = key; closingStage = total >= 200 && !state.fastCelebrationPlayed ? 'celebration' : 'credits';
  // Paint the celebration/credits before waiting for their audio to finish.
  renderGame();
  if (!shouldHearHost()) return;
  try {
    if (total >= 200 && !state.fastCelebrationPlayed) await playClosingAudio('/assets/fast-money-celebration.mp3');
    closingStage = 'credits'; renderGame();
    await playClosingAudio('/assets/fast-money-end-credits.mp3');
    closingStage = 'jason'; renderGame();
    await playClosingAudio('/assets/made-by-jason.mp3');
    closingStage = 'done'; renderGame();
  } catch {}
}

function playClosingAudio(src) {
  closingPlayback?.pause();
  closingPlayback = new Audio(src);
  return playAudioElement(closingPlayback).finally(() => { closingPlayback = null; });
}

// Refit after every reveal, font load and resize; retain the full answer text.
function fitBoardLabels() {
  for (const label of document.querySelectorAll?.('.dawson-label, .dawson-family-sign span, .harvey-slot.revealed > span, .combs-answer-label, .canada-answer-label, .canada-fast-row span') || []) {
    label.style.fontSize = '';
    const style = getComputedStyle(label);
    const padding = (parseFloat(style.paddingLeft) || 0) + (parseFloat(style.paddingRight) || 0);
    const available = label.clientWidth - padding;
    if (available <= 0) continue;
    const measured = label.scrollWidth - padding;
    const size = parseFloat(style.fontSize);
    const height = label.parentElement.clientHeight;
    const scale = Math.min(1, available / Math.max(1, measured), height / size);
    if (scale < 1) label.style.fontSize = `${size * scale * .96}px`;
  }
}
window.addEventListener?.('resize', fitBoardLabels);

function showFaceoffScene() {
  return !!state.faceoff && state.controlFamily === null && state.faceoff.winnerFamily === null && !state.faceoff.showBoard && ['faceoff', 'host_wait', 'answer'].includes(state.phase);
}

function faceoffBuzzControls() {
  if (state.phase !== 'faceoff' || isDisplay || state.faceoff.buzzedBy) return '';
  const enabled = state.faceoff.canBuzz;
  if (isTestController()) return `<div class="remote-buzzers">${state.faceoff.players.map(id => `<button class="buzz" data-test-buzz="${escapeHtml(id)}" ${enabled ? '' : 'disabled'}><small>${escapeHtml(state.players.find(p => p.id === id).name)}</small>${enabled ? 'BUZZ!' : 'LISTEN'}</button>`).join('')}</div>`;
  if (state.faceoff.players.includes(myPlayerId)) return `<div class="remote-buzzers"><button class="buzz" id="buzz" ${enabled ? '' : 'disabled'}>${enabled ? 'BUZZ!' : 'LISTEN'}</button></div>`;
  return '';
}

function board(round) {
  return `<div class="era-board"><div class="board-inner"><div class="answers">${round.answers.map((a,i)=>a.text ? `<div class="answer-slot"><div class="answer-text">${escapeHtml(a.text)}</div><div class="answer-points">${a.points}</div></div>` : `<div class="answer-slot hidden"><span>${i+1}</span></div>`).join('')}</div></div></div>`;
}

function fastStage() {
  const card = closingCard(); if (card) return card;
  if (state.phase === 'fast_reveal' || state.phase === 'fast_reveal_done') return fastRevealStage();
  if (state.phase === 'fast_results') {
    const rows = state.game.fastMoney.map((q,i)=>`<div class="fast-row"><div class="fast-cell">${escapeHtml(state.fastAnswers[0]?.[i] || '—')}</div><div class="fast-cell fast-point">${state.fastScores[0]?.[i] || 0}</div><div class="fast-cell">${escapeHtml(state.fastAnswers[1]?.[i] || '—')}</div><div class="fast-cell fast-point">${state.fastScores[1]?.[i] || 0}</div></div>`).join('');
    const total = (state.fastScores.flat().filter(Number).reduce((a,b)=>a+b,0));
    return `<div class="panel fast-results"><div class="winner">${total >= 200 ? `$${(isHarvey()?20000:10000).toLocaleString()} WIN!` : `$${Number(state.fastPrize || 0).toLocaleString()} WON`}</div><h2>${total} FAST MONEY POINTS</h2>${rows}</div>`;
  }
  return `<div class="era-board"><div class="board-inner"><div class="question">FAST MONEY</div><div class="answers">${state.game.fastMoney.map((q,i)=>`<div class="answer-slot hidden"><span>${i+1}</span></div>`).join('')}</div></div></div>`;
}

function fastRevealStage(){
  const idx=state.fastRevealIndex, contestant=state.players.find(p=>p.id===state.fastPlayers[idx]);
  const shown=state.phase==='fast_reveal_done'?5:state.fastRevealCount;
  const rows=state.game.fastMoney.slice(0,shown).map((q,i)=>`<div class="fm-reveal-row"><div><small>${escapeHtml(q.question)}</small><strong>${escapeHtml(state.fastAnswers[idx]?.[i]||'NO ANSWER')}</strong></div><span>${state.fastScores[idx]?.[i]||0}</span></div>`).join('');
  return `<div class="panel fast-results"><div class="winner">${escapeHtml(contestant?.name||'PLAYER')}’S ANSWERS</div>${rows}</div>`;
}

function controls() {
  const mine = state.turnPlayerId === myPlayerId || (isTestController() && !!state.turnPlayerId);
  if (state.phase === 'faceoff') return faceoffBuzzControls() || '<span class="muted">Listen to the host. Faceoff contestants buzz on their own phones.</span>';
  if (state.phase === 'answer' && mine && !state.inputLocked) return `<span class="answer-clock" data-answer-clock>${state.isSteal ? '30.0' : '15.0'}</span><form class="answer-form" id="answerForm"><input id="answer" autocomplete="off" placeholder="Answer now" autofocus required><button class="mic-button" type="button" data-mic="#answer" aria-label="Speak answer">🎤 <span>Speak</span></button><button class="primary" type="submit">Submit</button></form><p class="mic-status" aria-live="polite"></p>`;
  if (state.phase === 'decision' && (state.faceoff.winnerFamily === familyIndex() || isTestController())) return '<div class="decision"><button class="primary" data-choice="play">PLAY</button><button class="secondary" data-choice="pass">PASS</button></div>';
  if (state.testPart && (state.phase === 'round_end' || state.phase === 'fast_results')) return '<p>Test complete.</p><a class="primary" href="/?test=1">Replay or choose another test</a>';
  if (state.phase === 'fast_select' && state.fastSelectorId === myPlayerId) {
    const winner = state.winnerFamily ?? (state.scores[0] >= state.scores[1] ? 0 : 1);
    const options = state.families[winner].playerIds.map(id=>{const p=state.players.find(x=>x.id===id);return `<option value="${id}">${escapeHtml(p.name)}</option>`}).join('');
    return `<form id="fastSelect"><p>Choose the two players and their order:</p><label>Plays first<select name="fastFirst"><option value="">Choose a player</option>${options}</select></label><label>Plays second<select name="fastSecond"><option value="">Choose a player</option>${options}</select></label><br><br><button class="primary">Start Fast Money</button></form>`;
  }
  if (fastMicEligible()) return fastForm();
  return '<span class="muted">Follow the game on screen…</span>';
}

function fastForm() {
  const locked = state.inputLocked;
  return `<div class="fast-progress">ANSWER ${state.fastQuestionIndex+1} OF 5${locked ? ' · LISTEN TO THE HOST' : ''}</div><form class="answer-form" id="fastForm"><input id="fastAnswer" autocomplete="off" placeholder="${locked ? 'Listen to the host…' : 'Type or speak your answer'}" ${locked ? 'disabled' : ''} required><button class="mic-button" type="button" id="fastMicToggle" aria-label="Toggle Fast Money microphone">🎤 <span>Mic on</span></button><button class="primary" type="submit" ${locked ? 'disabled' : ''}>Submit</button><button class="secondary fast-pass" type="button" id="fastPass" ${locked ? 'disabled' : ''}>Pass</button></form><p class="mic-status" aria-live="polite"></p>`;
}

function phoneStrikes(){
  if(isDisplay||state.round<0||state.controlFamily==null||state.isSteal||!['answer','host_wait'].includes(state.phase)||familyIndex()!==state.controlFamily)return '';
  const count=Math.min(3,Math.max(0,state.strikes||0));
  return `<div class="phone-strikes" role="status" aria-label="${count} of 3 strikes"><span>Your family’s strikes</span>${[0,1,2].map(i=>`<b class="${i<count?'earned':''}" aria-hidden="true">X</b>`).join('')}</div>`;
}

function rereadControl(){
  const mine=state.turnPlayerId===myPlayerId||(isTestController()&&!!state.turnPlayerId);
  const faceoffAnswer=state.controlFamily==null&&!!state.faceoff&&state.faceoff.winnerFamily==null;
  const regularAnswer=state.phase==='answer'&&!faceoffAnswer&&!state.inputLocked&&!!state.answerDeadline;
  const fastAnswer=state.phase==='fast_play'&&!state.inputLocked&&!!state.fastDeadline;
  return mine&&!state.rereadUsed&&(regularAnswer||fastAnswer)?'<button class="secondary reread-button" id="rereadQuestion">Read Question Again</button>':'';
}

function goodAnswerControl(){
  if(isDisplay||state.phase!=='answer'||!state.turnPlayerId||myPlayerId===state.turnPlayerId)return '';
  const family=state.families.find(f=>f.playerIds.includes(myPlayerId));
  return family?.playerIds.includes(state.turnPlayerId)?'<button class="secondary good-answer-button" id="goodAnswer">Good Answer!</button>':'';
}
function showGoodAnswer(reaction){
  document.querySelector('.good-answer-shout')?.remove();
  const el=document.createElement('div');el.className='good-answer-shout';
  el.innerHTML=`<strong>GOOD ANSWER!</strong><span>${escapeHtml(reaction.name)} · ${escapeHtml(reaction.family)} family</span>`;
  document.body.append(el);setTimeout(()=>el.remove(),2200);
}
function wireControls() {
  document.querySelector('#rereadQuestion')?.addEventListener('click',e=>{e.currentTarget.disabled=true;socket.emit('rereadQuestion',{code:state.code},result=>{if(!result?.ok)e.currentTarget.disabled=false;});});
  document.querySelector('#goodAnswer')?.addEventListener('click',e=>{e.currentTarget.disabled=true;socket.emit('goodAnswer',{code:state.code});});
  document.querySelector('#buzz')?.addEventListener('click', () => { if (state.faceoff.canBuzz) { cancelCurrentHost(); socket.emit('buzz', { code: state.code }); } });
  document.querySelectorAll('[data-test-buzz]').forEach(button => button.onclick = () => { if (state.faceoff.canBuzz) { cancelCurrentHost(); socket.emit('buzz', { code: state.code, playerId: button.dataset.testBuzz }); } });
  document.querySelector('#answerForm')?.addEventListener('submit', e => {
    e.preventDefault(); const answer=val('#answer'); if(!answer) return;
    const button=e.target.querySelector('[type=submit]'); button.disabled=true; button.textContent='OpenAI is judging…';
    socket.emit('submitAnswer',{code:state.code,answer,token:state.answerToken},r=>{if(!r?.ok){toast(r.error);button.disabled=false;button.textContent='Submit'}});
  });
  document.querySelectorAll('[data-mic]').forEach(button => button.addEventListener('click', () => startMicrophone(button.dataset.mic, button)));
  document.querySelectorAll('[data-choice]').forEach(b=>b.onclick=()=>socket.emit('playOrPass',{code:state.code,choice:b.dataset.choice}));
  document.querySelector('#fastSelect')?.addEventListener('submit',e=>{e.preventDefault();const ids=[e.target.elements.fastFirst.value,e.target.elements.fastSecond.value];if(ids.some(id=>!id)||ids[0]===ids[1])return toast('Choose two different players and set who plays first.');socket.emit('selectFastPlayers',{code:state.code,playerIds:ids});});
  document.querySelector('#fastForm')?.addEventListener('submit',e=>{e.preventDefault();submitFast(e.target);});
  document.querySelector('#fastPass')?.addEventListener('click', passFastQuestion);
  document.querySelector('#fastAnswer')?.addEventListener('input',e=>{fastDraft={key:fastAnswerKey(),value:e.target.value};});
  document.querySelector('#fastMicToggle')?.addEventListener('click',()=>{
    if(fastMicError || fastMicMuted){fastMicMuted=false;fastMicError='';syncFastMicrophone();}
    else {fastMicMuted=true;stopFastMicrophone();}
    updateFastMicUI();
  });
}

function submitFast(form) { const answer=form.querySelector('#fastAnswer').value.trim();if(!answer||state.inputLocked)return;const button=form.querySelector('button[type="submit"],button.primary');button.disabled=true;socket.emit('submitFastAnswer',{code:state.code,answer,questionIndex:state.fastQuestionIndex,fastIndex:state.fastIndex,attempt:state.fastAttempt||0},result=>{if(!result?.ok)button.disabled=false}); }
function passFastQuestion() {
  if (state.phase !== 'fast_play' || state.inputLocked) return;
  const button = document.querySelector('#fastPass');
  if (button?.disabled) return;
  if (button) button.disabled = true;
  stopFastMicrophone();
  socket.emit('passFastQuestion', { code: state.code, questionIndex: state.fastQuestionIndex, fastIndex: state.fastIndex, attempt: state.fastAttempt || 0 }, result => {
    if (!result?.ok) { if (button) button.disabled = false; syncFastMicrophone(); }
  });
}
function scoreCard(i,right=false){const f=state.families[i];return `<div class="family-score ${right?'right':''}"><div>${f?`${escapeHtml(f.name)}<br><small>FAMILY</small>`:'FAMILY'}</div><div class="score-number">${state.scores[i]||0}</div></div>`}
function playerCard(p){return `<div class="player-card">${contestantPortrait(p, (isHarvey()||isCanada())?'harvey':isCombs()?'combs':'dawson')}${p.connected?'':'<small>Reconnecting…</small>'}</div>`}
function familyPanel(f){return `<article class="family-panel"><h2>${escapeHtml(f.name)} FAMILY</h2><div class="family-list">${f.playerIds.map(id=>playerCard(state.players.find(p=>p.id===id))).join('')}</div></article>`}
function familyIndex(){return state.families.findIndex(f=>f.playerIds.includes(myPlayerId))}
function names(f){return f.playerIds.map(id=>state.players.find(p=>p.id===id)?.name).filter(Boolean).join(', ')}
function randomPlayer(){return state.players[Math.floor(Math.random()*state.players.length)]}
function val(sel){return document.querySelector(sel)?.value.trim()||''}
function saveSession(){session={code:roomCode,playerId:myPlayerId};localStorage.setItem('feudSession',JSON.stringify(session))}
function escapeHtml(v=''){return String(v).replace(/[&<>'"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;',"'":'&#39;','"':'&quot;'}[c]))}
function toast(text){const el=document.querySelector('#toast');el.textContent=text;el.classList.add('show');setTimeout(()=>el.classList.remove('show'),3000)}
function flashStrike(count=1){const el=document.createElement('div');const modern=isHarvey()||isCanada();el.className=modern?'strike-flash harvey-strike modern-strike':'strike-flash';el.innerHTML=Array.from({length:Math.min(3,count)},()=>modern?'<img class="modern-strike-image" src="/assets/modern-strike.webp" alt="Strike">':`<span class="strike-frame"><svg viewBox="0 0 100 130" aria-hidden="true"><path d="M18 16L82 114M82 16L18 114" stroke="#a92d1e" stroke-width="24" stroke-linecap="square"/></svg></span>`).join('');document.body.append(el);setTimeout(()=>el.remove(),1250)}
async function share(url){try{if(navigator.share)await navigator.share({title:'Join our Family Feud game',url});else{await navigator.clipboard.writeText(url);toast('Join link copied!')}}catch{}}
function unlockAudio(){
  audioEnabled=true;
  for (const retry of [...blockedAudio]) retry();
  document.querySelector('#audioUnlock')?.remove();
  const Ctx=window.AudioContext||window.webkitAudioContext;
  if(Ctx){window.feudAudio=window.feudAudio||new Ctx();window.feudAudio.resume()?.catch(()=>{});const oscillator=window.feudAudio.createOscillator(),gain=window.feudAudio.createGain();gain.gain.value=0;oscillator.connect(gain).connect(window.feudAudio.destination);oscillator.start();oscillator.stop(window.feudAudio.currentTime+.01)}
}
function speak(text){if(!('speechSynthesis'in window)||!audioEnabled)return;const u=new SpeechSynthesisUtterance(text);u.rate=1.06;u.pitch=1.03;u.volume=1;speechSynthesis.speak(u)}
function shouldHearHost(){return audioEnabled&&(isDisplay||state?.mode==='remote')}
function isAudioController(){return state?.mode==='host'?isDisplay:state?.audioControllerId===myPlayerId}
async function playHostSpeech(url,text,cueId,sound){
  const controller=new AbortController(),signal=controller.signal;
  const session={cueId,audio:null,music:null,controller};activeHostPlayback=session;syncFastMicrophone();
  let didStart=false;
  const started=()=>{
    if(signal.aborted||didStart)return;didStart=true;
    if(sound==='faceoff_walkup'){session.music=new Audio((isHarvey()||isCanada())?'/assets/harvey-faceoff-walkup.mp3':'/assets/faceoff-walkup.mp3');session.music.volume=.3;session.music.play().catch(()=>{});}
    if(isAudioController())socket.emit('cueStarted',{code:roomCode,cueId});
  };
  let objectUrl;
  try{
    const response=await fetch(url,{signal});if(!response.ok||response.status===204)throw new Error('No API audio');
    const blob=await response.blob();if(signal.aborted)return;
    objectUrl=URL.createObjectURL(blob);const audio=new Audio(objectUrl);session.audio=audio;
    await playAudioElement(audio,signal,started);
  }catch(error){
    if(!signal.aborted)await speakAsync(text,signal,started);
  }finally{
    session.music?.pause();
    if(objectUrl)URL.revokeObjectURL(objectUrl);
    if(activeHostPlayback===session){activeHostPlayback=null;syncFastMicrophone();updateFastMicUI();}
  }
}
function cancelHostCue(cueId){cancelledCues.add(cueId);if(activeHostPlayback?.cueId===cueId){activeHostPlayback.controller.abort();activeHostPlayback.audio?.pause();activeHostPlayback.music?.pause();if('speechSynthesis'in window)speechSynthesis.cancel()}}
function cancelCurrentHost(){if(activeHostPlayback)cancelHostCue(activeHostPlayback.cueId)}
function speakAsync(text,signal,onStart){return new Promise(resolve=>{if(!('speechSynthesis'in window)||!audioEnabled||signal?.aborted)return resolve();const u=new SpeechSynthesisUtterance(text);u.rate=state?.phase==='fast_play'?1.25:1.06;u.pitch=1.03;const done=()=>{signal?.removeEventListener('abort',aborted);resolve()};const aborted=()=>{speechSynthesis.cancel();done()};signal?.addEventListener('abort',aborted,{once:true});u.onstart=onStart;u.onend=done;u.onerror=done;speechSynthesis.speak(u)})}

function fastMicEligible(){return !isDisplay && !!state?.fastPlayers?.length && state.turnPlayerId===state.fastPlayers[state.fastIndex] && (state.turnPlayerId===myPlayerId||isTestController()) && ['host_wait','fast_play'].includes(state.phase);}
function fastAnswerKey(){return `${state?.code}:${state?.fastIndex}:${state?.fastQuestionIndex}:${state?.fastAttempt||0}`;}
function acceptingFastSpeech(){return fastMicEligible() && state.phase==='fast_play' && !state.inputLocked && !activeHostPlayback && !fastMicMuted;}
function stopFastMicrophone(){fastMicListening=false;clearTimeout(fastMicRestart);fastMicRestart=null;const mic=fastMic;fastMic=null;mic?.abort();}
function syncFastMicrophone(){
  if(!fastMicEligible()){stopFastMicrophone();fastMicSession=null;return;}
  const sessionKey=`${state.code}:${state.fastIndex}`;
  if(fastMicSession!==sessionKey){stopFastMicrophone();fastMicSession=sessionKey;fastMicMuted=false;fastMicError='';fastDraft={key:null,value:''};}
  if(fastDraft.key!==fastAnswerKey())fastDraft={key:fastAnswerKey(),value:''};
  // Start a fresh recognition session for each answer window. Some browsers do not
  // fire speechstart again after hearing the host; never require it to accept results.
  const windowKey = acceptingFastSpeech() ? fastAnswerKey() : null;
  if(windowKey!==fastMicWindow){stopFastMicrophone();fastMicWindow=windowKey;}
  if(!windowKey || fastMic || fastMicMuted || fastMicError || fastMicRestart)return;
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition){fastMicError='Voice input is not supported in this browser. Type your answer instead.';return;}
  activeRecognition?.abort();activeRecognition=null;
  const mic=new Recognition();fastMic=mic;mic.lang='en-CA';mic.continuous=true;mic.interimResults=true;
  const utteranceKey=windowKey;
  mic.onstart=()=>{if(fastMic===mic){fastMicListening=true;updateFastMicUI();}};
  mic.onresult=event=>{
    if(fastMic!==mic||!acceptingFastSpeech()||utteranceKey!==fastAnswerKey())return;
    let words='';for(let i=event.resultIndex;i<event.results.length;i++)words+=event.results[i][0].transcript;
    if(words.trim()){fastDraft={key:utteranceKey,value:words.trim()};updateFastMicUI();}
  };
  mic.onerror=event=>{
    if(fastMic!==mic)return;
    if(['not-allowed','service-not-allowed','audio-capture'].includes(event.error)){
      fastMicError=event.error==='audio-capture'?'Microphone unavailable. Type your answer or retry the mic.':'Allow microphone access, then tap the mic to retry. You can also type.';
      stopFastMicrophone();
    }
    updateFastMicUI();
  };
  mic.onend=()=>{
    if(fastMic!==mic)return;fastMic=null;fastMicListening=false;
    if(fastMicEligible()&&!fastMicMuted&&!fastMicError)fastMicRestart=setTimeout(()=>{fastMicRestart=null;syncFastMicrophone();updateFastMicUI();},250);
  };
  try{mic.start();}catch{fastMic=null;fastMicError='Tap the mic to enable voice input, or type your answer.';}
}
function updateFastMicUI(){
  const button=document.querySelector('#fastMicToggle');if(!button)return;
  button.classList.toggle('listening',fastMicListening&&!fastMicMuted);button.setAttribute('aria-pressed',String(fastMicListening&&!fastMicMuted));
  button.querySelector('span').textContent=fastMicError?'Retry mic':fastMicMuted?'Mic off':fastMicListening?'Listening':'Mic ready';
  const input=document.querySelector('#fastAnswer');if(input&&fastDraft.key===fastAnswerKey())input.value=fastDraft.value;
  const status=document.querySelector('.mic-status');if(status)status.textContent=fastMicError||(fastMicMuted?'Microphone off. Type your answer or tap to turn it on.':state.inputLocked?'Mic enabled. Listening resumes automatically after the host.':fastDraft.value?'Review your answer, then press Submit.':'Listening… say your answer, then press Submit.');
}
function startMicrophone(selector,button){
  const Recognition=window.SpeechRecognition||window.webkitSpeechRecognition;
  if(!Recognition)return toast('Voice input is not supported in this browser. You can still type your answer.');
  activeRecognition?.abort(); const input=document.querySelector(selector),status=document.querySelector('.mic-status');
  const recognition=new Recognition(); activeRecognition=recognition; recognition.lang='en-CA'; recognition.interimResults=true; recognition.continuous=false;
  button.classList.add('listening'); if(status)status.textContent='Listening… say your answer.';
  recognition.onresult=event=>{let words='';for(let i=event.resultIndex;i<event.results.length;i++)words+=event.results[i][0].transcript;input.value=words.trim();if(event.results[event.results.length-1].isFinal&&status)status.textContent=`Heard: “${input.value}” — review it, then submit when ready.`};
  recognition.onerror=event=>{if(status)status.textContent=event.error==='not-allowed'?'Microphone permission was not granted. You can type instead.':'I could not hear that clearly. Tap the microphone to try again.'};
  recognition.onend=()=>{button.classList.remove('listening');activeRecognition=null;if(status&&!input.value)status.textContent='Tap the microphone and speak, or type your answer.'};
  recognition.start();
}
function effectAudioSource(type){
  if (type === 'fast_duplicate') return '/assets/fast-money-duplicate.mp3';
  if (type === 'fast_complete') return '/assets/fast-money-complete.mp3';
  const filename={ding:'answer-ding',strike:'strike-buzzer',buzz:'faceoff-buzzer'}[type];
  return `/assets/dawson-${filename}-clean.mp3`;
}
function playEffect(type){if(!audioEnabled)return;if(['ding','strike','buzz','fast_duplicate','fast_complete'].includes(type)){new Audio(effectAudioSource(type)).play().catch(()=>{});return}const ctx=window.feudAudio||(window.feudAudio=new(window.AudioContext||window.webkitAudioContext)());const now=ctx.currentTime;const tones={buzz:[440,.16],reveal:[660,.12],strike:[120,.42],win:[523,.7],round:[330,.25],fast:[780,.2]}[type]||[440,.1];for(let i=0;i<(type==='win'?4:1);i++){const o=ctx.createOscillator(),g=ctx.createGain();o.connect(g).connect(ctx.destination);o.frequency.value=tones[0]*(type==='win'?1+i*.25:1);g.gain.setValueAtTime(.18,now+i*.12);g.gain.exponentialRampToValueAtTime(.001,now+i*.12+tones[1]);o.start(now+i*.12);o.stop(now+i*.12+tones[1])}}

function serverTime(){return Date.now()+serverOffset}
function offerSoundUnlock(){
  if((audioEnabled&&!blockedAudio.size)||(!isDisplay&&state?.mode!=='remote'))return;
  if(document.querySelector('#audioUnlock'))return;
  const button=document.createElement('button');button.id='audioUnlock';button.className='secondary sound-unlock';button.textContent='Tap to continue with sound';app.append(button);
  button.onclick=()=>{const waiting=blockedAudio.size>0;unlockAudio();button.remove();if(waiting)return;if(state?.phase==='intro'){runIntro();return;}const cue=state.pendingSpeech;if(!cue)return;hostAudioQueue=hostAudioQueue.then(async()=>{await playHostSpeech(cue.speechUrl,cue.text,cue.cueId,cue.sound);if(isAudioController()&&!cancelledCues.has(cue.cueId))socket.emit('cueFinished',{code:roomCode,cueId:cue.cueId})})};
}
function startVisibleClocks(){
  clearInterval(clockInterval);
  const tick=()=>{
    const answer=document.querySelector('[data-answer-clock]');if(answer&&state.answerDeadline){const left=Math.max(0,state.answerDeadline-serverTime());answer.textContent=(left/1000).toFixed(1);answer.classList.toggle('urgent',left<2000)}
    if(answer&&!state.answerDeadline&&state.stealWarning)answer.textContent='ANSWER NOW';
    const modernFast=document.querySelector('[data-harvey-fast-clock]');if(modernFast&&state.fastDeadline)modernFast.textContent=Math.max(0,Math.ceil((state.fastDeadline-serverTime())/1000));
    const fast=document.querySelector('[data-fast-clock]');if(fast&&state.fastDeadline)fast.innerHTML=dotNumber(Math.max(0,Math.ceil((state.fastDeadline-serverTime())/1000)),2);
  };tick();clockInterval=setInterval(tick,100);
}
async function resizeImage(file){const img=await new Promise((resolve,reject)=>{const i=new Image;i.onload=()=>resolve(i);i.onerror=reject;i.src=URL.createObjectURL(file)});const size=500,c=document.createElement('canvas');c.width=c.height=size;const x=c.getContext('2d'),scale=Math.max(size/img.width,size/img.height),w=img.width*scale,h=img.height*scale;x.drawImage(img,(size-w)/2,(size-h)/2,w,h);return c.toDataURL('image/jpeg',.78)}
async function takeSelfie(){let stream;try{stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false})}catch{return toast('Camera unavailable. Please upload a photo instead.')}return new Promise(resolve=>{const modal=document.createElement('div');modal.className='camera-modal';modal.innerHTML='<div class="camera-box"><video autoplay playsinline></video><button class="primary">Take Photo</button><button class="secondary" data-cancel>Cancel</button></div>';document.body.append(modal);const video=modal.querySelector('video');video.srcObject=stream;const finish=v=>{stream.getTracks().forEach(t=>t.stop());modal.remove();resolve(v)};modal.querySelector('.primary').onclick=()=>{const c=document.createElement('canvas');c.width=c.height=500;const x=c.getContext('2d'),scale=Math.max(500/video.videoWidth,500/video.videoHeight),w=video.videoWidth*scale,h=video.videoHeight*scale;x.translate(500,0);x.scale(-1,1);x.drawImage(video,(500-w)/2,(500-h)/2,w,h);finish(c.toDataURL('image/jpeg',.78))};modal.querySelector('[data-cancel]').onclick=()=>finish(null)})}

