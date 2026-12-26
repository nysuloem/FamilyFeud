function isHarvey(){return state?.era === 'harvey';}
function harveyLogo(){return `<section class="harvey-opening-logo" aria-label="Family Feud"><span>FAMILY<br>FEUD</span></section>`;}
function harveyOpeningLogo(){return `<div class="harvey-intro-hero">${harveyLogo()}</div>`;}
function harveyHostCard(){return `<div class="harvey-intro-hero harvey-host-card"><img class="harvey-intro-steve harvey-host-reveal" src="/assets/steve-harvey-cutout.png" alt="Steve Harvey">${harveyLogo()}</div>`;}
function prepareHarveyHostVideo(){
  const video=document.createElement('video');
  video.src='/assets/harvey-host-intro.mp4?v=20261226';
  video.preload='auto';
  video.playsInline=true;
  video.setAttribute('aria-label','Steve Harvey host entrance');
  return video;
}
async function runHarveyIntroduction(){
  const content=document.querySelector('#introContent');
  if(content)content.innerHTML=harveyOpeningLogo();
  const announcementsPromise=preloadFamilyAnnouncements(['name']);
  const video=prepareHarveyHostVideo();
  await playHarveyOpeningIntoMusic(content);
  const announcements=await announcementsPromise;
  try{
    for(let index=0;index<state.families.length;index++){
      if(state.phase!=='intro')return;
      if(content)content.innerHTML=harveyFamilyIntroduction(state.families[index]);
      refreshContestantBadges();
      await playFamilyAnnouncement(index,'name',announcements);
      if(state.phase!=='intro')return;
      await new Promise(resolve=>setTimeout(resolve,450));
    }
    if(state.phase!=='intro')return;
    if(content)content.innerHTML='<section class="harvey-opening-video"></section>';
    content?.querySelector('.harvey-opening-video')?.append(video);
    try {
      await playAudioElement(video,undefined,()=>stopIntroBackgroundMusic(0));
    } catch {
      await stopIntroBackgroundMusic(0);
      if(state.phase!=='intro')return;
      if(content)content.innerHTML=harveyHostCard();
      await playAudioFile('/assets/harvey-return.mp3');
    }
    if(state.phase!=='intro')return;
    await new Promise(resolve=>setTimeout(resolve,300));
  }finally{
    await stopIntroBackgroundMusic(0);
  }
}
async function playHarveyOpeningIntoMusic(content){
  let bedStarted=false,steveShown=false,bedTimer=null,steveTimer=null;
  await playAudioElement(new Audio('/assets/harvey-opening.mp3'),undefined,()=>{
    steveTimer=setTimeout(()=>{steveShown=true;if(content)content.innerHTML=harveyHostCard();},7000);
    bedTimer=setTimeout(()=>{bedStarted=true;startIntroBackgroundMusic('/assets/harvey-family-intro-bed.mp3');},16600);
  });
  clearTimeout(steveTimer);clearTimeout(bedTimer);
  if(!steveShown&&content)content.innerHTML=harveyHostCard();
  if(!bedStarted)startIntroBackgroundMusic('/assets/harvey-family-intro-bed.mp3');
}
function harveyFamilyIntroduction(family){
  return `<section class="harvey-family-intro"><header><span>MEET THE FAMILY</span><h1>${escapeHtml(family.name)}</h1></header><div class="harvey-intro-lineup">${family.playerIds.map(id=>{const p=state.players.find(p=>p.id===id);return `<article>${contestantPortrait(p, 'harvey')}</article>`}).join('')}</div><div class="harvey-intro-rail">FAMILY FEUD</div></section>`;
}
function harveyBoard(round){
  return `<div class="harvey-board">${Array.from({length:8},(_,i)=>{
    const a=round.answers[i];
    return `<div class="harvey-slot ${a?.text?'revealed':'covered'} ${a?'':'unused'}" data-board-slot="${i}" style="grid-row:${i%4+1};grid-column:${Math.floor(i/4)+1}" title="${escapeHtml(a?.text||'')}">${a?.text?`<span>${escapeHtml(a.text)}</span><b>${a.points}</b>`:a?`<i>${i+1}</i>`:''}</div>`;
  }).join('')}</div>`;
}
function harveyFamily(index){
  const f=state.families[index];
  return `<section class="harvey-family harvey-family-${index}"><div class="harvey-players">${f.playerIds.map(id=>{const p=state.players.find(p=>p.id===id);return `<article class="${id===state.turnPlayerId?'active':''}">${contestantPortrait(p, 'harvey')}</article>`}).join('')}</div><div class="harvey-family-podium"><strong>${escapeHtml(f.name)}</strong><b>${state.scores[index]}</b></div></section>`;
}
function harveyStage(round){
  return `<section class="harvey-stage" aria-label="Steve Harvey era Family Feud stage"><div class="harvey-board-wrap"><div class="harvey-bank" aria-label="Round bank">${state.bank}</div>${harveyBoard(round)}<div class="harvey-multiplier">FAMILY FEUD</div></div>${harveyFamily(0)}${harveyFamily(1)}</section>`;
}
function harveyPodiumLights(){
  const winner=state.faceoff.buzzedBy?state.families.findIndex(f=>f.playerIds.includes(state.faceoff.buzzedBy)):-1;
  return [0,1].map(side=>`<div class="harvey-podium-lights side-${side} ${side===winner?'lit':''}" data-podium-side="${side}" aria-label="${escapeHtml(state.families[side].name)} ${side===winner?'buzzed first':'buzzer waiting'}">${'<i></i>'.repeat(16)}</div>`).join('');
}
function harveyFaceoff(){
  return `<section class="harvey-faceoff" aria-label="Steve Harvey faceoff podium">${state.faceoff.players.map((id,side)=>{const p=state.players.find(p=>p.id===id);return `<article class="harvey-faceoff-player side-${side} ${state.turnPlayerId===id?'active':''}">${contestantPortrait(p, 'harvey')}</article>`}).join('')}${harveyPodiumLights()}</section>`;
}
function harveyFastStage(){
  const card=closingCard();if(card)return card;
  const reveal=['fast_reveal','fast_reveal_done','fast_early_win','fast_post_win','fast_results'].includes(state.phase);
  const idx=(reveal?state.fastRevealIndex:state.fastIndex)??0;
  const both=reveal&&(idx===1||state.phase==='fast_results');
  const p=state.players.find(p=>p.id===state.fastPlayers[idx]);
  const total=(!reveal && state.fastIndex === 1 && state.fastFirstTotal != null) ? state.fastFirstTotal : state.fastScores.flat().reduce((a,b)=>a+(Number(b)||0),0);
  const rows=column=>Array.from({length:5},(_,i)=>{
    const answer=state.fastAnswers[column]?.[i],points=state.fastScores[column]?.[i];
    return `<div class="harvey-fast-row" data-fast-slot="${column}-${i}"><span>${reveal&&answer!=null?escapeHtml(answer||'NO ANSWER'):''}</span><b>${reveal&&points!=null?points:''}</b></div>`;
  }).join('');
  const remaining=state.fastDeadline?Math.max(0,Math.ceil((state.fastDeadline-serverTime())/1000)):state.fastIndex===1?60:45;
  const clock=!!p&&['fast_play','host_wait'].includes(state.phase);
  return `<section class="harvey-fast-shell" aria-label="Steve Harvey era Fast Money"><h1>FAST MONEY</h1><div class="harvey-fast-columns"><div>${rows(0)}</div><div>${both?rows(1):p?`<div class="harvey-fast-portrait">${contestantPortrait(p, 'harvey')}</div>`:'<div class="harvey-fast-welcome">Who will play<br>FAST MONEY?</div>'}</div></div><div class="harvey-fast-total">TOTAL <b>${total}</b></div>${clock?`<div class="harvey-fast-clock" data-harvey-fast-clock>${remaining}</div>`:''}${['fast_early_win','fast_results'].includes(state.phase)?`<div class="harvey-payout">${total>=200?'$20,000':'$'+Number(state.fastPrize||0).toLocaleString()} WON!</div>`:''}</section>`;
}

