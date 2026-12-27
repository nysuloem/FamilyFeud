const test=require('node:test'), assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=p=>fs.readFileSync(p,'utf8');
function harness(fail=false){
 const calls=[], v={setAttribute(){}};
 const content={innerHTML:'',querySelector(selector){assert.equal(selector,'.dawson-opening-video');return {append(video){assert.equal(video,v);calls.push('mounted')}}}};
 const state={phase:'intro',families:[{name:'First',playerIds:['a']},{name:'Second',playerIds:['b']}],faceoff:{buzzedBy:'b',players:['a','b']}};
 const x=vm.createContext({state,window:{},document:{createElement:()=>v},escapeHtml:String,stopIntroBackgroundMusic:async ms=>{assert.equal(ms,0);calls.push('music stopped')},playAudioElement:async (video,signal,onStart)=>{assert.equal(video,v);calls.push(video.src);if(fail)throw Error('video unavailable');onStart();calls.push('playing');onStart();calls.push('ended')},playAudioFile:async src=>calls.push(src)});
 vm.runInContext(source('public/dawson.js'),x);return {x,content,calls,v};
}
test('Dawson host video retains bed until playing and waits for video end',async()=>{
 const {x,content,calls,v}=harness();
 assert.equal(x.prepareDawsonHostVideo(),v);assert.equal(v.preload,'auto');assert.equal(v.playsInline,true);
 await x.playDawsonHostVideo(content,v);
 assert.deepEqual(calls,['mounted','/assets/dawson-host-intro.mp4?v=20261226start','music stopped','playing','ended']);
 assert.match(content.innerHTML,/dawson-opening-video/);
});
test('Dawson host media failure preserves prior photo/audio fallback',async()=>{
 const {x,content,calls,v}=harness(true);x.prepareDawsonHostVideo();
 await x.playDawsonHostVideo(content,v);
 assert.deepEqual(calls,['mounted','/assets/dawson-host-intro.mp4?v=20261226start','music stopped','/assets/intro-theme.mp3']);
 assert.match(content.innerHTML,/richard-dawson-isolated.png/);
});
test('Dawson podium is aligned to supplied photo and only winning side lights',()=>{
 const {x}=harness();
 const html=x.faceoffPodiumLights();
 assert.match(html,/viewBox="0 0 1155 864"/);
 assert.match(html,/class="podium-light-panel lit" data-podium-side="1"/);
 assert.doesNotMatch(html,/class="podium-light-panel lit" data-podium-side="0"/);
 const css=source('public/dawson.css');
 assert.match(css,/dawson-faceoff-new.webp/);
 assert.match(css,/aspect-ratio:1155\/864/);
 assert.match(css,/\.family-introduction:not\(\.combs-family-introduction\)/);
 assert.match(source('public/tv-display.css'),/--scene-ratio:1065 \/ 864/);
});
test('Dawson host clip follows both family announcements and precedes souvenir',()=>{
 const app=source('public/app.js');
 const start=app.indexOf('const hostVideo=prepareDawsonHostVideo()');
 const family=app.indexOf("await playFamilyAnnouncement(index, 'members'",start);
 const cue=app.indexOf('await playDawsonStart(start)',family);
 const video=app.indexOf('await playDawsonHostVideo(introContent,hostVideo)',cue);
 const souvenir=app.indexOf('state.kissStatus',video);
 assert(start>=0&&family>start&&cue>family&&video>cue&&souvenir>video);
});

test('Dawson reveal uses the uploaded wooden frame with a fitted window',()=>{
 const css=source('public/dawson.css');
 assert.match(css,/url\('\/assets\/dawson-classic-frame.webp'\)/);
 assert.match(css,/aspect-ratio:976\/737/);
 assert.match(css,/\.family-introduction:not\(\.combs-family-introduction\) .family-reveal-window/);
 assert.ok(fs.statSync('public/assets/dawson-classic-frame.webp').size>0);
});

test('opening title has the wooden frame before the first family',()=>{
 const css=source('public/dawson.css');
 const {x}=harness();
 assert.match(x.dawsonOpeningTitle(),/class="family-introduction dawson-opening-title"/);
 assert.doesNotMatch(css,/\.family-introduction:not\(\.combs-family-introduction\):not\(\.dawson-opening-title\)/);
 assert.match(css,/\.family-introduction:not\(\.combs-family-introduction\)::before/);
});

test('Dawson uses supplied transparent reading cutout only while asking Fast Money questions',()=>{
 const {x}=harness();
 x.state.era='dawson';x.contestantPortrait=()=>'<div class="fast-guest"></div>';
 assert.match(x.fastHostAndContestant({name:'Ada'},false),/dawson-fast-reading-cutout.webp/);
 assert.match(x.fastHostAndContestant({name:'Ada'},true),/dawson-fast-reveal.png/);
 assert.doesNotMatch(x.fastHostAndContestant({name:'Ada'},true),/dawson-fast-reading-cutout.webp/);
 assert.match(source('public/dawson.css'),/\.fast-timed-host\{[^}]*object-fit:contain[^}]*background:transparent/);
 assert.ok(fs.statSync('public/assets/dawson-fast-reading-cutout.webp').size>0);
});

test('Dawson start cue preloads the announcement and speaks it before video, with fallback',async()=>{
  const {x}=harness();x.state.code='TEST';
  const calls=[],blob={audio:true};
  x.fetch=async url=>{assert.match(url,/announcement\?family=0&part=start/);return {ok:true,status:200,blob:async()=>blob}};
  x.playAudioBlob=async b=>{assert.equal(b,blob);calls.push('API audio')};
  x.speakAsync=async text=>calls.push(text);
  await x.playDawsonStart(await x.preloadDawsonStart());
  await x.playDawsonStart(null);
  assert.deepEqual(calls,['API audio',"Let's start!"]);
  assert.match(source('server.js'),/part==='start' && \['dawson','combs'\].includes\(room.era\)/);
});

test('Dawson stage has a family name on each yellow wall panel and no duplicate name under photos',()=>{
  const {x}=harness();x.state.players=[{id:'a',name:'Ada'},{id:'b',name:'Ben'}];
  x.state.scores=[0,0];x.state.bank=0;x.contestantPortrait=p=>p.name;
  const html=x.dawsonStage({answers:[]});
  assert.match(html,/dawson-family-sign sign-0"><span>First<\/span>/);
  assert.match(html,/dawson-family-sign sign-1"><span>Second<\/span>/);
  assert.doesNotMatch(html,/stage-podium/);
  assert.match(source('public/dawson.css'),/\.dawson-family-sign span\{[^}]*'Rye'/);
});
test('Dawson faceoff crops the excess right side and keeps photo and registered overlays together',()=>{
  const {x}=harness();x.state.players=[{id:'a',name:'Ada'},{id:'b',name:'Ben'}];x.contestantPortrait=p=>p.name;
  assert.match(x.dawsonFaceoff(),/dawson-faceoff-scene"><svg class="faceoff-podium-lights"/);
  assert.match(source('public/dawson.css'),/\.dawson-faceoff\{[^}]*aspect-ratio:1065\/864/);
  assert.match(source('public/dawson.css'),/\.dawson-faceoff-scene\{[^}]*width:108.450704225%/);
  assert.equal(1065/2,(435+630)/2);
});

test('Dawson faceoff podium stays text-free before and after a buzz',()=>{
 const {x}=harness();x.state.players=[{id:'a',name:'Ada'},{id:'b',name:'Ben'}];x.contestantPortrait=p=>p.name;
 for(const buzzedBy of [null,'a','b']){
  x.state.faceoff.buzzedBy=buzzedBy;
  assert.doesNotMatch(x.dawsonFaceoff(),/faceoff-podium-label|FAMILY FEUD/);
  assert.match(x.dawsonFaceoff(),/faceoff-podium-lights/);
 }
});
test('Dawson names follow opposite panel perspectives, layered behind score wings',()=>{
 const css=source('public/dawson.css');
 assert.match(css,/\.dawson-family-sign\.sign-0\{[^}]*rotateY\(17deg\) skewY\(-2.5deg\)/);
 assert.match(css,/\.dawson-family-sign\.sign-1\{[^}]*rotateY\(-17deg\) skewY\(2.5deg\)/);
 assert.match(css,/\.dawson-family-sign\{[^}]*z-index:1/);
 assert.match(css,/\.score-wing\{[^}]*z-index:3/);
});
