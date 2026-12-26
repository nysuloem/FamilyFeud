const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('missed round answers are announced by rank and text only; points remain on board',()=>{
 const lines=[],messages=[],indices=[];
 const answers=[{text:'MAIL',points:43},{text:'BOOKS',points:17},{text:'SHOES',points:8}];
 const room={game:{rounds:[{answers}]},round:0,phase:'round_reveal',testPart:'intro',revealed:[0]};
 const server=fs.readFileSync('server.js','utf8');
 const ctx=vm.createContext({boardFor:r=>r.game.rounds[r.round],revealSlot:(r,i)=>{r.revealed.push(i);indices.push(i);messages.push(r.message)},runHostedCue:(r,line,sound,next)=>{lines.push(line);next()},emit(){}});
 vm.runInContext(server.slice(server.indexOf('function revealRemainingAnswer('),server.indexOf('function beginFastMoney(')),ctx);
 ctx.revealRemainingAnswer(room,[2,1]);
 assert.deepEqual(lines,['Number 3. SHOES.','Number 2. BOOKS.']);
 assert.deepEqual(messages,['SHOES — 8','BOOKS — 17']);
 assert.deepEqual(indices,[2,1]);
 assert.deepEqual(room.revealed,[0,2,1]);assert.equal(room.phase,'round_end');
});
