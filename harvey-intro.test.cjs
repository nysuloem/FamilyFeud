const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function harness(fail=false){
 const calls=[],video={setAttribute(){}};
 const content={innerHTML:'',querySelector(s){assert.equal(s,'.harvey-opening-video');return {append(v){assert.equal(v,video);calls.push('mounted')}}}};
 const state={phase:'intro',families:[{name:'First'},{name:'Second'}]};
 const x=vm.createContext({state,document:{querySelector:()=>content,createElement:()=>video},preloadFamilyAnnouncements:async()=>[],refreshContestantBadges(){},playFamilyAnnouncement:async i=>calls.push('family '+i),stopIntroBackgroundMusic:async ms=>{assert.equal(ms,0);calls.push('bed stop')},playOpeningWithFamilyBed:async v=>{assert.equal(v,video);calls.push('video','bed start');if(fail)throw Error('media unavailable');calls.push('ended')},setTimeout:resolve=>resolve()});
 vm.runInContext(fs.readFileSync('public/harvey.js','utf8'),x);
 x.harveyFamilyIntroduction=f=>f.name;
 return {x,calls,video,content};
}
test('Harvey video plays first, then both family announcements over the new bed',async()=>{
 const {x,calls,video,content}=harness();await x.runHarveyIntroduction();
 assert.equal(video.preload,'auto');assert.equal(video.playsInline,true);
 assert.match(video.src,/harvey-host-intro-quartertrim.mp4/);
 assert.deepEqual(calls,['mounted','video','bed start','ended','family 0','family 1','bed stop']);
 assert.equal(content.innerHTML,'Second');
});
test('Harvey media failure still introduces the families',async()=>{
 const {x,calls,content}=harness(true);await x.runHarveyIntroduction();
 assert.deepEqual(calls,['mounted','video','bed start','family 0','family 1','bed stop']);
 assert.equal(content.innerHTML,'Second');
});
test('Modern family bed starts in last second, does not restart at end',async()=>{
 const source=fs.readFileSync('public/app.js','utf8');
 const snippet=source.slice(source.indexOf('async function playOpeningWithFamilyBed'),source.indexOf('function stopIntroBackgroundMusic'));
 let listener,starts=[];
 const video={duration:10,currentTime:0,addEventListener:(type,fn)=>{assert.equal(type,'timeupdate');listener=fn},removeEventListener:(type,fn)=>{assert.equal(fn,listener);listener=null}};
 const x=vm.createContext({state:{phase:'intro'},startIntroBackgroundMusic:(...args)=>starts.push(args),playAudioElement:async(v,_,onStart)=>{onStart();assert.equal(starts.length,0);v.currentTime=8.8;listener();assert.equal(starts.length,0);v.currentTime=9.1;listener();assert.equal(starts.length,1);v.currentTime=9.7;listener();}});
 vm.runInContext(snippet,x);
 await x.playOpeningWithFamilyBed(video);
 assert.deepEqual(starts,[['/assets/modern-family-intro-bed.mp3',.20]]);
 assert.equal(listener,null);
});
test('Modern strike display uses supplied image only for Harvey and Canada',()=>{
 const source=fs.readFileSync('public/app.js','utf8');
 const snippet=source.slice(source.indexOf('function flashStrike('),source.indexOf('\n',source.indexOf('function flashStrike(')));
 for(const era of ['harvey','canada','dawson','combs']){
  let appended;
  const x=vm.createContext({isHarvey:()=>era==='harvey',isCanada:()=>era==='canada',document:{createElement:()=>({}),body:{append:el=>appended=el}},setTimeout:()=>{}});
  vm.runInContext(snippet,x);x.flashStrike(3);
  if(['harvey','canada'].includes(era)){assert.equal((appended.innerHTML.match(/modern-strike.webp/g)||[]).length,3);assert.doesNotMatch(appended.innerHTML,/<svg/);}
  else {assert.equal((appended.innerHTML.match(/<svg/g)||[]).length,3);assert.doesNotMatch(appended.innerHTML,/modern-strike.webp/);}
 }
});
