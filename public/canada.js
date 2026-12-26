function isCanada(){return state?.era==='canada';}
function canadaOpening(){return '<div class="canada-opening-title"><img src="/assets/canada-logo.webp" alt="Family Feud Canada"></div>';}
function canadaFamilyIntro(family){
  const lamps=Array.from({length:37},(_,i)=>{
    const angle=Math.PI*i/36;
    return '<i style="--x:'+(50-46*Math.cos(angle)).toFixed(2)+'%;--y:'+(83-76*Math.sin(angle)).toFixed(2)+'%"></i>';
  }).join('');
  const leaves=Array.from({length:252},()=>'<span>🍁</span>').join('');
  return '<section class="canada-intro-family"><div class="canada-maple-arch"><div class="canada-maple-wall" aria-hidden="true">'+leaves+'</div></div><div class="canada-arch-lamps" aria-hidden="true">'+lamps+'</div><div class="canada-intro-lineup">'+family.playerIds.map(id=>contestantPortrait(state.players.find(p=>p.id===id),'harvey')).join('')+'</div><div class="canada-intro-podium"><strong>'+escapeHtml(family.name)+' FAMILY</strong></div></section>';
}
async function runCanadaIntroduction(){
  const content=document.querySelector('#introContent');
  const opening=document.createElement('video');
  opening.src='/assets/canada-opening-v2.mp4';opening.preload='auto';opening.playsInline=true;
  const video=document.createElement('video');
  video.src='/assets/canada-opening-host-v2.mp4';video.preload='auto';video.playsInline=true;
  const announcementsPromise=preloadFamilyAnnouncements(['name','members']);
  try{
    if(content)content.innerHTML='<section class="canada-intro-video canada-opening-video"></section>';
    content?.querySelector('.canada-opening-video')?.append(opening);
    try{await playAudioElement(opening);}catch{if(content)content.innerHTML=canadaOpening();}
    if(state.phase!=='intro')return;
    startIntroBackgroundMusic('/assets/harvey-family-intro-bed.mp3');
    const announcements=await announcementsPromise;
    for(let i=0;i<state.families.length;i++){
      if(state.phase!=='intro')return;
      if(content)content.innerHTML=canadaFamilyIntro(state.families[i]);
      refreshContestantBadges();
      await playFamilyAnnouncement(i,'name',announcements);
      if(state.phase!=='intro')return;
      await playFamilyAnnouncement(i,'members',announcements);
    }
    if(state.phase!=='intro')return;
    if(content)content.innerHTML='<section class="canada-intro-video"></section>';
    content?.querySelector('.canada-intro-video')?.append(video);
    try{await playAudioElement(video,undefined,()=>stopIntroBackgroundMusic(0));}
    catch{await stopIntroBackgroundMusic(0);if(content)content.innerHTML='<section class="canada-intro-video"><img src="/assets/canada-faceoff.webp" alt="Gerry Dee"></section>';await speakAsync('Gerry Dee!');}
  }finally{await stopIntroBackgroundMusic(0);}
}
// Each lamp is registered in the original 1326 × 768 photo coordinates.
function canadaPodiumLight(side,lit){
  const label=lit?'Buzzed first':'Waiting';
  const geometry=side===0
    ? {strip:'344,550 613,549 613,564 344,565',rim:'M376 775 V688 Q376 661 405 661 L553 660 Q582 660 582 688 V775',x:422,y:708.5}
    : {strip:'724,547 993,546 993,560 724,561',rim:'M758 775 V683 Q758 658 787 658 L937 657 Q965 657 965 683 V775',x:805,y:705.5};
  const dots=lit?Array.from({length:28},(_,i)=>'<circle cx="'+(geometry.x+(i%7)*18.85)+'" cy="'+(geometry.y+Math.floor(i/7)*19.05)+'" r="6.5"/>').join(''):'';
  return '<svg class="canada-podium side-'+side+(lit?' lit':'')+'" viewBox="0 0 1326 768" preserveAspectRatio="none" role="img" aria-label="'+label+'">'+(lit?'<polygon class="canada-podium-strip" points="'+geometry.strip+'"/><path class="canada-podium-rim" d="'+geometry.rim+'"/><g class="canada-podium-dots">'+dots+'</g>':'')+'</svg>';
}
function canadaFaceoff(){
  const winner=state.faceoff.players.indexOf(state.faceoff.buzzedBy);
  return '<section class="canada-faceoff" aria-label="Canadian face-off">'+state.faceoff.players.map((id,i)=>{
    const p=state.players.find(p=>p.id===id);
    return '<article class="canada-faceoff-player side-'+i+'">'+contestantPortrait(p,'harvey')+'</article>'+canadaPodiumLight(i,winner===i);
  }).join('')+'</section>';
}
function canadaStage(round){
  const panels=Array.from({length:8},(_,i)=>{
    const a=round.answers[i];
    return '<div class="canada-answer '+(a?.text?'revealed':a?'covered':'unused')+'" data-board-slot="'+i+'">'+(a?.text?'<span class="canada-answer-label">'+escapeHtml(a.text)+'</span><b>'+a.points+'</b>':a?'<strong>'+(i+1)+'</strong>':'')+'</div>';
  }).join('');
  const teams=state.families.map((f,i)=>'<section class="canada-stage-family side-'+i+'"><div class="canada-stage-lineup">'+f.playerIds.map(id=>'<article class="'+(state.turnPlayerId===id?'active':'')+'">'+contestantPortrait(state.players.find(p=>p.id===id),'harvey')+'</article>').join('')+'</div><strong class="canada-family-name">'+escapeHtml(f.name)+'</strong></section>').join('');
  return '<section class="canada-stage"><div class="canada-bank" aria-label="Round bank">'+state.bank+'</div><div class="canada-wing-score side-0" aria-label="Left family score">'+state.scores[0]+'</div><div class="canada-wing-score side-1" aria-label="Right family score">'+state.scores[1]+'</div><div class="canada-survey-grid">'+panels+'</div>'+teams+'</section>';
}
const canadaRevealStarts=new Map();
function canadaFastStage(){
  const card=closingCard();if(card)return card;
  const reveal=['fast_reveal','fast_reveal_done','fast_early_win','fast_post_win','fast_results'].includes(state.phase);
  const idx=(reveal?state.fastRevealIndex:state.fastIndex)??0;
  const p=state.players.find(p=>p.id===state.fastPlayers[idx]);
  const clock=!!p&&['fast_play','host_wait'].includes(state.phase);
  const remaining=state.fastDeadline?Math.max(0,Math.ceil((state.fastDeadline-serverTime())/1000)):state.fastIndex===1?60:45;
  if(!reveal)return '<section class="canada-fast-play"><div class="canada-fast-title">FAST MONEY</div>'+(p?contestantPortrait(p,'harvey'):'')+(clock?'<div class="canada-clock" data-harvey-fast-clock>'+remaining+'</div>':'')+'</section>';
  const total=state.fastScores.flat().reduce((a,b)=>a+(Number(b)||0),0);
  const rows=[0,1].map(col=>Array.from({length:5},(_,i)=>{
    const answer=state.fastAnswers[col]?.[i],points=state.fastScores[col]?.[i];
    const pending=answer!=null&&points==null;
    const key=[state.code,col,i].join(':');
    if(pending&&!canadaRevealStarts.has(key)){if(canadaRevealStarts.size>100)canadaRevealStarts.clear();canadaRevealStarts.set(key,Date.now());}
    const elapsed=pending?Math.min(650,Date.now()-canadaRevealStarts.get(key)):0;
    return '<div class="canada-fast-row col-'+col+'" data-fast-slot="'+col+'-'+i+'" style="--row:'+i+';--elapsed:-'+elapsed+'ms"><span class="'+(pending?'sweeping':'')+'">'+(answer!=null?escapeHtml(answer||'NO ANSWER'):'')+'</span><b>'+(points!=null?points:'')+'</b>'+(pending?'<i class="canada-red-block"></i>':'')+'</div>';
  }).join('')).join('');
  return '<section class="canada-fast-board" aria-label="Fast Money survey results">'+rows+'<div class="canada-fast-total">TOTAL <b>'+total+'</b></div>'+(['fast_early_win','fast_results'].includes(state.phase)?'<div class="canada-payout">$'+Number(state.fastPrize||0).toLocaleString()+' WON!</div>':'')+'</section>';
}
