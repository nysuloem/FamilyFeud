const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
test('Combs-era portraits receive their own blue and gold badge; other eras retain their own',()=>{
 const ctx=vm.createContext({escapeHtml:String,window:{}});
 vm.runInContext(fs.readFileSync('public/contestant-badges.js','utf8'),ctx);
 for(const era of ['dawson','combs','harvey']){
  const portrait=ctx.contestantPortrait({name:'Sean',photo:'portrait.png'},era);
  assert.match(portrait,new RegExp('badge-'+era));
  assert.match(portrait,/>Sean<\/text>/);
 }
 assert.match(ctx.contestantNameBadge('Sean','combs'),/viewBox="0 0 200 108"/);
 const css=fs.readFileSync('public/contestant-badges.css','utf8');
 assert.match(css,/\.badge-combs ellipse\{fill:#3978bf;stroke:#f6d778/);
 assert.match(css,/\.badge-combs text\{fill:#ffdf83/);
});
