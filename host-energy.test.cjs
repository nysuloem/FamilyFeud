const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {ERAS}=require('./src/eras');
test('all four eras request over-the-top performance for regular cues and family introductions',async()=>{
 const server=fs.readFileSync('server.js','utf8'),calls=[];
 const api=vm.createContext({ERAS,player:(room,id)=>room.players.find(p=>p.id===id),process:{env:{OPENAI_API_KEY:'test'}},AbortSignal,Buffer,fetch:async(url,options)=>{calls.push(JSON.parse(options.body));return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}}});
 vm.runInContext(server.slice(server.indexOf('async function createAnnouncement('),server.indexOf('setInterval(() => {',server.indexOf('async function createHostSpeech('))),api);
 for(const era of Object.keys(ERAS)){
  const room={era,families:[{name:'Brown',playerIds:['a']}],players:[{id:'a',name:'Ada Brown'}]};
  await api.createAnnouncement(room,0,'name');await api.createHostSpeech('Survey says!',era);
 }
 assert.equal(calls.length,8);
 for(const body of calls){
  assert.match(body.instructions,/OVER-THE-TOP enthusiastic/);
  assert.match(body.instructions,/Energy level 10 out of 10/);
  assert.match(body.instructions,/Read the script exactly/);
 }
 assert.equal(calls[1].input,'Survey says!');
});
test('Dawson faceoff inner card edges are equally distant from the photographed buzzer centers',()=>{
 const css=fs.readFileSync('public/dawson.css','utf8');
 const left=Number(css.match(/\.faceoff-side-0\{left:([\d.]+)%/)[1]);
 const right=Number(css.match(/\.faceoff-side-1\{left:([\d.]+)%/)[1]);
 const width=Number(css.match(/\.faceoff-contestant\{[^}]*width:([\d.]+)%/)[1]);
 assert.ok(Math.abs((435/1155*100-(left+width))-(right-630/1155*100))<.05);
});
