'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const {spawnSync} = require('node:child_process');

const root = path.resolve(__dirname,'..');
const cli = path.join(root,'cli.js');
const fixture = key => path.join(root,'examples',key+'.csv');
function setup(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(),'passport-test-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  const out = path.join(dir,'new reports');
  const invoke = (...args) => {
    const result = spawnSync(process.execPath,[cli,...args],{cwd:dir,encoding:'utf8'});
    assert.ifError(result.error);
    return {code:result.status, text:result.stdout+result.stderr};
  };
  const audit = (source,...flags) => invoke('audit',source,'--out',out,...flags);
  const verify = source => invoke('verify',source,'--out',out);
  return {dir,out,invoke,audit,verify};
}

test('CLI emits and verifies blocked audit without overwriting',t=>{
  const {out,audit,verify}=setup(t);
  const file=fixture('study');
  assert.equal(audit(file).code,1);
  assert.equal(verify(file).code,0);
  assert.deepEqual(fs.readdirSync(out).sort(),['dataset-card.md','manifest.json','report.json']);
  assert.equal(audit(fixture('reviewed')).code,2);
  assert.equal(verify(file).code,0);
  assert.equal(verify(fixture('reviewed')).code,3);
});

test('CLI clean results, tampered artifacts and removed manifest',t=>{
  const {out,audit,verify}=setup(t);
  const file=fixture('reviewed');
  assert.equal(audit(file,'--strict').code,0);
  for (const name of fs.readdirSync(out)) {
    const location = path.join(out,name);
    const data=fs.readFileSync(location);
    fs.writeFileSync(location,Buffer.alloc(data.length,32));
    assert.equal(verify(file).code,3);
    fs.writeFileSync(location,data);
    assert.equal(verify(file).code,0);
  }
  fs.unlinkSync(path.join(out,'manifest.json'));
  assert.equal(verify(file).code,3);
});

test('Review is advisory by default and nonzero with strict mode',t=>{
  const {dir,audit,invoke}=setup(t);
  const csv=path.join(dir,'few.csv');
  fs.writeFileSync(csv,'sample_id,batch_id,assay,unit,split\n1,b,A,u,train\n2,b,A,u,test\n');
  const a=audit(csv);
  assert.equal(a.code,0);
  assert.match(a.text,/REVIEW/);
  assert.equal(invoke('audit',csv,'--out','strict','--strict').code,1);
});

test('CLI never prints file paths or private cell data, including errors',t=>{
  const {dir,out,audit,invoke}=setup(t);
  const canary='SYNTHETIC_PRIVATE_CANARY';
  const csv=path.join(dir,canary+'.csv');
  for (const text of [null,'a,b\n"'+canary,'one,two\n'+canary+',two,three']) {
    if (text) fs.writeFileSync(csv,text);
    const r=audit(csv);
    assert.equal(r.code,2);
    assert.ok(!r.text.includes(canary) && !r.text.includes(dir));
    assert.ok(!fs.existsSync(out));
  }
  const r=invoke('audit',csv,'--unknown');
  assert.equal(r.code,2);
  assert.ok(!r.text.includes(canary));
  fs.writeFileSync(csv,'sample_id,batch_id,assay,unit,split,group_id\n'+canary+',b,a,u,train,g\n'+canary+',b,a,u,test,g');
  const result=audit(csv);
  assert.equal(result.code,1);
  assert.ok(!result.text.includes(canary) && !result.text.includes(dir));
  for (const name of fs.readdirSync(out)) {
    assert.ok(!fs.readFileSync(path.join(out,name),'utf8').includes(canary));
  }
});

test('CLI help, version and invocation errors',t=>{
  const {invoke}=setup(t);
  assert.equal(invoke('--help').code,0);
  assert.equal(invoke('--version').text.trim(),require('../src/passport.js').VERSION);
  assert.equal(invoke().code,2);
  assert.equal(invoke('verify',fixture('study'),'--out','nosuch','--strict').code,2);
});
