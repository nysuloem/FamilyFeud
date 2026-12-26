function isCanada(){return state?.era==='canada';}
function canadaOpening(){return '<div class="canada-opening-title"><span aria-hidden="true">🍁</span><h1>CANADA</h1></div>';}
function canadaFamilyIntro(family){
  return '<section class="canada-intro-family"><h1>'+escapeHtml(family.name)+' FAMILY</h1><div>'+family.playerIds.map(id=>contestantPortrait(state.players.find(p=>p.id===id),'harvey')).join('')+'</div></section>';
}
async function runCanadaIntroduction(){
  const content=document.querySelector('#introContent');
  const video=document.createElement('video');
  video.src='/assets/canada-host-intro.mp4';video.preload='auto';video.playsInline=true;
  const announcementsPromise=preloadFamilyAnnouncements(['name','members']);
  const cuePromise=fetch('/api/room/'+state.code+'/announcement?family=0&part=start').then(r=>r.ok&&r.status!==204?r.blob():null).catch(()=>null);
  startIntroBackgroundMusic('/assets/harvey-family-intro-bed.mp3');
  try{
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
    const cue=await cuePromise;
    try{if(cue)await playAudioBlob(cue);else await speakAsync('And now the star of our show');}
    catch{await speakAsync('And now the star of our show');}
    if(state.phase!=='intro')return;
    if(content)content.innerHTML='<section class="canada-intro-video"></section>';
    content?.querySelector('.canada-intro-video')?.append(video);
    try{await playAudioElement(video,undefined,()=>stopIntroBackgroundMusic(0));}
    catch{await stopIntroBackgroundMusic(0);if(content)content.innerHTML='<section class="canada-intro-video"><img src="/assets/canada-faceoff.webp" alt="Gerry Dee"></section>';await speakAsync('Gerry Dee!');}
  }finally{await stopIntroBackgroundMusic(0);}
}
function canadaFaceoff(){
  const winner=state.faceoff.players.indexOf(state.faceoff.buzzedBy);
  return '<section class="canada-faceoff" aria-label="Canadian face-off">'+state.faceoff.players.map((id,i)=>{
    const p=state.players.find(p=>p.id===id);
    return '<article class="canada-faceoff-player side-'+i+'">'+contestantPortrait(p,'harvey')+'</article><div class="canada-podium side-'+i+(winner===i?' lit':'')+'" aria-label="'+(winner===i?'Buzzed first':'Waiting')+'"><i></i><b></b></div>';
  }).join('')+'</section>';
}
function canadaStage(round){
  const count=round.answers.length;
  const panels=round.answers.map((a,i)=>'<div class="canada-answer '+(a.text?'revealed':'covered')+'" data-board-slot="'+i+'">'+(a.text?'<span class="canada-answer-label">'+escapeHtml(a.text)+'</span><b>'+a.points+'</b>':'<strong>'+(i+1)+'</strong>')+'</div>').join('');
  return '<section class="canada-stage"><div class="canada-bank">'+state.bank+'</div><div class="canada-survey-grid" style="--rows:'+Math.ceil(count/2)+'">'+panels+'</div><div class="canada-teams">'+[0,1].map(harveyFamily).join('')+'</div></section>';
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
