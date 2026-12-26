
function isCombs(){ return state?.era === 'combs'; }

// Original survey panels placed over the user's supplied stage photography.
function combsBoard(round){
  const count=Math.min(8,round.answers.length);
  const columns=count>6?2:1, rows=columns===2?4:Math.max(1,count);
  return `<div class="combs-board" aria-label="Survey answers" style="--columns:${columns};--rows:${rows}">${Array.from({length:columns*rows},(_,i)=>{
    const a=round.answers[i];
    return `<div class="combs-slot ${a?.text?'revealed':'covered'} ${a?'':'unused'}" data-board-slot="${i}" style="grid-row:${i%rows+1};grid-column:${Math.floor(i/rows)+1}" title="${escapeHtml(a?.text||'')}">${a?.text?`<span class="combs-answer-label">${escapeHtml(a.text)}</span><b>${a.points}</b>`:a?`<span class="combs-slot-number">${i+1}</span>`:''}</div>`;
  }).join('')}</div>`;
}

function combsFamily(index){
  const family=state.families[index];
  return `<section class="combs-family combs-family-${index}" aria-label="${escapeHtml(family.name)} family"><div class="combs-roster" style="--members:${Math.max(1,family.playerIds.length)}">${family.playerIds.map(id=>{const p=state.players.find(p=>p.id===id);return p?`<article class="${id===state.turnPlayerId?'active':''}">${contestantPortrait(p,'combs')}</article>`:''}).join('')}</div><h2>${escapeHtml(family.name)} FAMILY</h2></section>`;
}
function combsStage(round){
  return `<section class="combs-stage" aria-label="Ray Combs era game stage"><div class="combs-bank" aria-label="Round bank">${dotNumber(state.bank)}</div>${combsBoard(round)}<div class="combs-score left" aria-label="${escapeHtml(state.families[0].name)} score">${dotNumber(state.scores[0])}</div><div class="combs-score right" aria-label="${escapeHtml(state.families[1].name)} score">${dotNumber(state.scores[1])}</div>${combsFamily(0)}${combsFamily(1)}</section>`;
}
function combsFaceoff(){
  const sides=state.faceoff.players, winner=sides.indexOf(state.faceoff.buzzedBy);
  return `<section class="combs-faceoff" aria-label="Ray Combs face-off">${sides.map((id,side)=>{const p=state.players.find(p=>p.id===id);const f=state.families.find(f=>f.playerIds.includes(id));return p?`<article class="combs-faceoff-player side-${side} ${state.turnPlayerId===id?'active':''}">${contestantPortrait(p,'combs')}<strong>${escapeHtml(f?.name||'')} FAMILY</strong></article>`:''}).join('')}<div class="combs-buzzer-panel ${winner===0?'sweep-left':winner===1?'sweep-right':''}" style="--delay:-${state.faceoff.buzzedAt ? Math.max(0,Math.min(.65,(serverTime()-state.faceoff.buzzedAt)/1000)) : 0}s" data-buzzer-side="${winner}" role="img" aria-label="${winner<0?'Waiting for first buzz':escapeHtml(state.players.find(p=>p.id===sides[winner])?.name||'Contestant')+' buzzed first'}"><div class="combs-buzzer-bars">${['#ffe88b','#ffcc41','#ff9c27','#ed5925','#b52c2c'].map((color,i)=>`<i style="--bar:${color};--step:${i}"></i>`).join('')}</div></div></section>`;
}
function combsFastHostAndContestant(contestant,reveal){
  return `<div class="fast-host-pair ${reveal?'reveal-pair':'timed-pair'} combs-fast-pair"><img class="combs-fast-host" src="/assets/combs-${reveal?'reveal':'reading'}.webp" alt="Ray Combs">${contestantPortrait(contestant,'combs','fast-guest')}</div>`;
}
function combsOpening(){
  return `<section class="combs-opening"><img src="/assets/combs-intro-photo.webp" alt="Ray Combs at the podium"></section>`;
}
function combsFamilyIntroduction(family){
  return dawsonFamilyIntroduction(family,'combs');
}
async function runCombsIntroduction(){
  const content=document.querySelector('#introContent');
  const announcementsPromise=preloadFamilyAnnouncements(['name','members']);
  const startPromise=preloadCombsStart();
  const video=document.createElement('video');
  video.src='/assets/combs-host-intro.mp4?v=20261226extended';
  video.preload='auto';
  video.playsInline=true;
  video.setAttribute('aria-label','Ray Combs host entrance');
  if(content&&state.families.length)content.innerHTML=combsFamilyIntroduction(state.families[0]);
  if(state.phase!=='intro')return;
  startIntroBackgroundMusic('/assets/combs-family-bed.mp3?v=20261226loop');
  let bedRunning=true;
  const stopBed=()=>{
    if(!bedRunning)return;
    bedRunning=false;
    return stopIntroBackgroundMusic(0);
  };
  try {
    const announcements=await announcementsPromise;
    for(let i=0;i<state.families.length;i++){
      if(state.phase!=='intro')return;
      if(content)content.innerHTML=combsFamilyIntroduction(state.families[i]);
      refreshContestantBadges();
      fitFamilyName();
      document.fonts?.ready.then(fitFamilyName);
      await playFamilyAnnouncement(i,'name',announcements);
      if(state.phase!=='intro')return;
      content?.querySelector('.family-reveal-window')?.classList.add('open');
      await new Promise(resolve=>setTimeout(resolve,1050));
      if(state.phase!=='intro')return;
      await playFamilyAnnouncement(i,'members',announcements);
      await new Promise(resolve=>setTimeout(resolve,250));
    }
    if(state.phase!=='intro')return;
    const start=await startPromise;
    if(state.phase!=='intro')return;
    try { if(start)await playAudioBlob(start);else await speakAsync("Let's start!"); }
    catch { await speakAsync("Let's start!"); }
    if(state.phase!=='intro')return;
    if(content)content.innerHTML='<section class="combs-opening"></section>';
    content?.querySelector('.combs-opening')?.append(video);
    try {
      // Hold the music through buffering and the start cue; cut only when
      // the video is actually playing so there is no silent transition.
      await playAudioElement(video,undefined,stopBed);
    } catch {
      await stopBed();
      if(state.phase!=='intro')return;
      if(content)content.innerHTML=combsOpening();
      try { await playAudioFile('/assets/combs-intro.mp3'); }
      catch { await speakAsync("And here's your host, Ray Combs!"); }
    }
    if(state.phase!=='intro')return;
    await new Promise(resolve=>setTimeout(resolve,300));
  } finally {
    await stopBed();
  }
}
async function preloadCombsStart(){
  try {
    const response=await fetch(`/api/room/${state.code}/announcement?family=0&part=start`);
    if(!response.ok||response.status===204)return null;
    return await response.blob();
  } catch { return null; }
}
