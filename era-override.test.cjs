const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),os=require('node:os');
const {SurveyBank}=require('./src/survey-bank');
const {canadaSeeds}=require('./src/canada-surveys');
test('one-time override is persisted with the Canada survey reservation and survives a restart',()=>{
 const directory=fs.mkdtempSync(path.join(os.tmpdir(),'feud-era-'));
 try{
  const options={directory,filename:'canada.json',seedGames:canadaSeeds},id='one-off-canada';
  const bank=new SurveyBank(options);
  assert.equal(bank.hasUsedOverride(id),false);
  bank.take({eraOverrideId:id});
  const reopened=new SurveyBank(options);
  assert.equal(reopened.hasUsedOverride(id),true);
  assert.equal(reopened.hasUsedOverride('another-override'),false);
  assert.equal(reopened.data.used.filter(record=>record.eraOverrideId===id).length,1);
 }finally{fs.rmSync(directory,{recursive:true,force:true})}
});
