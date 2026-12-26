
function isCombs(){ return state?.era === 'combs'; }

// Original survey panels placed over the user's supplied stage photography.
function combsBoard(round){
  return `<div class="combs-board" aria-label="Survey answers">${Array.from({length:8},(_,i)=>{
    const a=round.answers[i];
    return `<div class="combs-slot ${a?.text?'revealed':'covered'} ${a?'':'unused'}" data-board-slot="${i}" style="grid-row:${i%4+1};grid-column:${Math.floor(i/4)+1}" title="${escapeHtml(a?.text||'')}">${a?.text?`<span class="combs-answer-label">${escapeHtml(a.text)}</span><b>${a.points}</b>`:a?`<span class="combs-slot-number">${i+1}</span>`:''}</div>`;
  }).join('')}</div>`;
}

function combsFamily(index){
  const family=state.families[index];
  return `<section class="combs-family combs-family-${index}" aria-label="${escapeHtml(family.name)} family"><h2>${escapeHtml(family.name)} FAMILY</h2><div class="combs-roster" style="--members:${Math.max(1,Math.min(3,family.playerIds.length))}">${family.playerIds.map(id=>{const p=state.players.find(p=>p.id===id);return p?`<article class="${id===state.turnPlayerId?'active':''}">${contestantPortrait(p,'combs')}</article>`:''}).join('')}</div></section>`;
}
function combsStage(round){
  return `<section class="combs-stage" aria-label="Ray Combs era game stage"><div class="combs-round">${state.round===4?'SUDDEN DEATH':`ROUND ${state.round+1}${state.round===2?' · DOUBLE':state.round===3?' · TRIPLE':''}`}</div><div class="combs-bank" aria-label="Round bank">${state.bank}</div>${combsBoard(round)}<div class="combs-score left" aria-label="${escapeHtml(state.families[0].name)} score">${state.scores[0]}</div><div class="combs-score right" aria-label="${escapeHtml(state.families[1].name)} score">${state.scores[1]}</div>${combsFamily(0)}${combsFamily(1)}</section>`;
}
function combsFaceoff(){
  const sides=state.faceoff.players, winner=sides.indexOf(state.faceoff.buzzedBy);
  return `<section class="combs-faceoff" aria-label="Ray Combs face-off"><div class="combs-round">${state.round===4?'SUDDEN DEATH':`ROUND ${state.round+1}`} · FACE-OFF</div>${sides.map((id,side)=>{const p=state.players.find(p=>p.id===id);const f=state.families.find(f=>f.playerIds.includes(id));return p?`<article class="combs-faceoff-player side-${side} ${state.turnPlayerId===id?'active':''}">${contestantPortrait(p,'combs')}<strong>${escapeHtml(f?.name||'')} FAMILY</strong></article>`:''}).join('')}<div class="combs-buzzer-panel ${winner===0?'sweep-left':winner===1?'sweep-right':''}" style="--delay:-${state.faceoff.buzzedAt ? Math.max(0,Math.min(.65,(serverTime()-state.faceoff.buzzedAt)/1000)) : 0}s" data-buzzer-side="${winner}" role="img" aria-label="${winner<0?'Waiting for first buzz':escapeHtml(state.players.find(p=>p.id===sides[winner])?.name||'Contestant')+' buzzed first'}"><div class="combs-buzzer-bars">${['#ffe88b','#ffcc41','#ff9c27','#ed5925','#b52c2c'].map((color,i)=>`<i style="--bar:${color};--step:${i}"></i>`).join('')}</div></div></section>`;
}
function combsFastHostAndContestant(contestant,reveal){
  return `<div class="fast-host-pair ${reveal?'reveal-pair':'timed-pair'} combs-fast-pair"><img class="combs-fast-host" src="/assets/combs-${reveal?'reveal':'reading'}.webp" alt="Ray Combs">${contestantPortrait(contestant,'combs','fast-guest')}</div>`;
}
function combsOpening(){
  return `<section class="combs-opening" aria-label="Ray Combs era"><div class="combs-opening-title">RAY COMBS</div></section>`;
}
async function runCombsIntroduction(){
  const content=document.querySelector('#introContent');
  const announcements=await preloadFamilyAnnouncements();
  if(content)content.innerHTML=combsOpening();
  try { const response=await fetch(`/api/room/${state.code}/announcement?part=host`); if(!response.ok||response.status===204)throw new Error('No API voice'); await playAudioBlob(await response.blob()); } catch { await speakAsync("And here's your host, Ray Combs!"); }
  for(let i=0;i<state.families.length;i++){
    if(state.phase!=='intro')return;
    const f=state.families[i];
    if(content)content.innerHTML=`<section class="combs-intro-family"><h1>${escapeHtml(f.name)} FAMILY</h1><div>${f.playerIds.map(id=>{const p=state.players.find(p=>p.id===id);return p?contestantPortrait(p,'combs'):''}).join('')}</div></section>`;
    refreshContestantBadges();
    await playFamilyAnnouncement(i,'name',announcements);
    if(state.phase!=='intro')return;
    await playFamilyAnnouncement(i,'members',announcements);
  }
  if(content)content.innerHTML=`<section class="combs-intro-host"><img src="/assets/combs-reveal.webp" alt="Ray Combs"><h1>RAY COMBS</h1></section>`;
  await new Promise(resolve=>setTimeout(resolve,900));
}
