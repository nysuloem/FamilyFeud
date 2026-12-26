const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
function harness(fail=false){
 const calls=[],video={setAttribute(){}};
 const content={innerHTML:'',querySelector(s){assert.equal(s,'.harvey-opening-video');return {append(v){assert.equal(v,video);calls.push('mounted')}}}};
 const state={phase:'intro',families:[{name:'First'},{name:'Second'}]};
 const x=vm.createContext({state,document:{querySelector:()=>content,createElement:()=>video},preloadFamilyAnnouncements:async()=>[],refreshContestantBadges(){},playFamilyAnnouncement:async i=>calls.push('family '+i),stopIntroBackgroundMusic:async ms=>{assert.equal(ms,0);calls.push('bed stop')},playAudioFile:async src=>calls.push(src),playAudioElement:async(v,s,start)=>{assert.equal(v,video);calls.push('video');if(fail)throw Error('media unavailable');start();calls.push('ended')},setTimeout:resolve=>resolve()});
 vm.runInContext(fs.readFileSync('public/harvey.js','utf8'),x);
 x.playHarveyOpeningIntoMusic=async()=>calls.push('opening');x.harveyFamilyIntroduction=f=>f.name;
 return {x,calls,video,content};
}
test('Harvey video plays after both family announcements; waits for end with no overlapping bed',async()=>{
 const {x,calls,video,content}=harness();await x.runHarveyIntroduction();
 assert.equal(video.preload,'auto');assert.equal(video.playsInline,true);
 assert.match(video.src,/harvey-host-intro.mp4/);
 assert.deepEqual(calls,['opening','family 0','family 1','mounted','video','bed stop','ended','bed stop']);
 assert.match(content.innerHTML,/harvey-opening-video/);
});
test('Harvey media failure restores prior return announcement',async()=>{
 const {x,calls,content}=harness(true);await x.runHarveyIntroduction();
 assert.deepEqual(calls,['opening','family 0','family 1','mounted','video','bed stop','/assets/harvey-return.mp3','bed stop']);
 assert.match(content.innerHTML,/steve-harvey-cutout.png/);
});
