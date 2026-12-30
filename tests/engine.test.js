'use strict';
const {test} = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const engine = require('../src/passport.js');
const read = name => fs.readFileSync(path.resolve(__dirname,'..',name));
const head = 'sample_id,batch_id,assay,unit,split,group_id';
const clean = head + '\n001,b1,A,RFU,train,a\n1,b1,B,ratio,test,b';
const from = text => engine.generate(Buffer.from(text));
const report = async text => (await from(text)).report;
const codes = r => r.findings.map(f => f.code);
const hash = b => createHash('sha256').update(b).digest('hex');

test('Fictional example catches the three links missed by sample-only checks',async()=>{
  const r = await report(read('examples/study.csv'));
  assert.equal(r.status,'BLOCK');
  assert.equal(r.summary.blockers,7);
  assert.equal(r.linkage.mixedComponents,3);
  assert.equal(r.linkage.sampleOnlyMixed,0);
  assert.equal(r.linkage.recordsInMixedComponents,7);
  assert.equal(r.linkage.testLinkedToTrain,2);
  assert.deepEqual(r.linkage.components[0].edges,[
    {from:2,to:9,field:'group_id'}, {from:9,to:16,field:'specimen_id'}
  ]);
  assert.deepEqual(r.findings.find(f=>f.code==='DUPLICATE_RECORD').records,[20,23]);
  assert.deepEqual(r.findings.find(f=>f.code==='UNIT_CONFLICT').unitGroups[1],[15]);
  assert.deepEqual(r.findings.filter(f=>f.code==='REQUIRED_VALUE').map(f=>f.records),[[7],[12]]);
});

test('Reviewed fixture has three separate splits, no findings and distinct sample IDs',async()=>{
  const r = await report(read('examples/reviewed.csv'));
  assert.equal(r.status,'PASS');
  assert.equal(r.summary.distinctSamples,21);
  assert.deepEqual(r.summary.splitCounts,{train:7,validation:7,test:7,unknown:0});
  assert.deepEqual(r.findings,[]);
});

test('Included reports and offline demo are byte-for-byte reproducible',async()=>{
  const ctx={window:{}};
  vm.runInNewContext(read('src/demo.js').toString(),ctx);
  for (const [i,name] of ['study','reviewed'].entries()) {
    const data=read('examples/'+name+'.csv');
    assert.equal(ctx.window.passportExamples[i],data.toString());
    const {files} = await engine.generate(data);
    if (i===0) for (const [file,text] of Object.entries(files)) {
      assert.equal(text,read('examples/report/'+file).toString());
    }
  }
});

test('UTF-8 BOM, case, header separators, commas, escaped quotes and logical newlines',async()=>{
  const r = await report('\ufeffSample-ID,Batch ID,Assay,Unit,SPLIT,GroupID\r\n"X""23",b,"A,\r\nB",r,training,g\r\nY,b,"A,\r\nB",r,val,g\r\n');
  assert.deepEqual(r.findings[0].records,[2,3]);
  assert.equal(r.summary.assays,1);
  assert.equal(r.summary.records,2);
  assert.equal(r.summary.splitCounts.validation,1);
});

test('Malformed structures and invalid encoding fail without partial output',async()=>{
  for (const text of ['',head,head+'\n',head+'\n"',head+'\na,b',head+'\na,b,c,d,e,f,g',
    'a,A\nx,x','Sample ID,sample_id\n1,2',',g\n1,2','h\nbad"quote',
    'h\n"quote"suffix','h\na\x00b',Buffer.from([0xc3,0x28])]) {
    await assert.rejects(()=>from(text),engine.InputError);
  }
});

test('Hard size limits apply before hashing',async()=>{
  for (const v of [Buffer.alloc(engine.LIMIT+1),'h\n'+'v'.repeat(8193),'h\n'+'x\n'.repeat(20001),
    Array.from({length:65},(_,i)=>'col'+i).join(',')+'\n1']) {
    await assert.rejects(()=>from(v),engine.InputError);
  }
});

test('Different assays can use different units. Leading zeros remain significant',async()=>{
  const r=await report(clean);
  assert.equal(r.status,'PASS');
  assert.equal(r.summary.distinctSamples,2);
  assert.equal(r.linkage.mixedComponents,0);
});

test('Blank optional keys do not create a spurious edge',async()=>{
  const r=await report(head+'\na,01,A,U,train,NA\nb,01,A,U,test,unknown');
  assert.equal(r.status,'REVIEW');
  assert.deepEqual(codes(r),['LINKAGE_GAP']);
  assert.deepEqual(r.linkage.components,[]);
});

test('No identity, no grouping column and no split get distinct treatment',async()=>{
  const missing=await report('assay,unit,split\nA,U,train\nA,U,test');
  assert.equal(missing.status,'BLOCK');
  assert.equal(missing.linkage.mixedComponents,null);
  assert.equal(missing.columns.presentValues.sample_id,null);
  assert.equal(missing.summary.batches,null);
  const only=await report('sample_id,batch_id,assay,unit,split\na,b,A,u,train\nb,b,A,u,test');
  assert.deepEqual(codes(only),['LINKAGE_UNAVAILABLE']);
  const one=await report(clean.replace('test','train'));
  assert.equal(one.linkage.mixedComponents,null);
  assert.equal(one.linkage.testLinkedToTrain,null);
  assert.ok(codes(one).includes('SINGLE_SPLIT'));
});

test('Unknown split is a blocker and cannot create a named partition',async()=>{
  const r=await report(clean.replace('test','tset'));
  assert.equal(r.summary.splitCounts.unknown,1);
  assert.ok(codes(r).includes('INVALID_SPLIT'));
  assert.equal(r.linkage.evaluable,false);
});

test('A shared batch is not a biological link and fully nested batches prompt review',async()=>{
  const r=await report(clean.replace('1,b1,B','1,b2,B'));
  assert.deepEqual(codes(r),['BATCH_NESTING']);
  assert.equal(r.status,'REVIEW');
  assert.equal(r.linkage.testLinkedToTrain,0);
});

test('A repeated ID with differing fields is a conflict even within a split',async()=>{
  const r=await report(clean+'\n001,b1,A,RFU,train,c');
  assert.deepEqual(codes(r),['SAMPLE_CONFLICT']);
  assert.equal(r.linkage.mixedComponents,0);
  const other=await report(clean+'\n001,b1,A,RFU,test,c');
  assert.equal(other.linkage.sampleOnlyMixed,1);
  assert.equal(other.linkage.testLinkedToTrain,1);
});

test('Units are compared literally within an assay and never converted',async()=>{
  const r=await report(clean+'\n2,b1,A,rfu,validation,d');
  assert.deepEqual(codes(r),['UNIT_CONFLICT']);
  assert.deepEqual(r.findings[0].unitGroups,[[2],[4]]);
  const absent=await report(clean.replace(',RFU,',',,'));
  assert.deepEqual(codes(absent),['REQUIRED_VALUE']);
});

test('Each ID namespace works independently and ignores same strings in other columns',async()=>{
  for (const field of ['patient_id','specimen_id','donor_id','group_id','subject_id','participant_id']) {
    const text=head.replace('group_id',field)+'\nA,b,A,u,train,z\nB,b,A,u,test,z';
    assert.equal((await report(text)).linkage.components[0].edges[0].field,field);
  }
  const cross=await report(head+',patient_id\nA,b,A,u,train,X,Y\nB,b,A,u,test,Y,X');
  assert.equal(cross.status,'PASS');
});

test('Trims and composes Unicode. Case-only differences are warned, not silently merged',async()=>{
  const r=await report(head+'\nA,b,F,u,train, Å \nB,b,F,u,test,A\u030a');
  assert.equal(r.linkage.mixedComponents,1);
  const s=await report(head+'\nA,b,F,u,train,X\nB,b,F,u,test,x');
  assert.deepEqual(codes(s),['CASE_VARIANT']);
  assert.equal(s.linkage.mixedComponents,0);
});

test('Paths through an unassigned row preserve the warning and all witness edges',async()=>{
  const r=await report(head+',specimen_id\nA,b,F,u,train,1,a\nB,b,F,u,,1,b\nC,b,F,u,test,2,b');
  assert.deepEqual(r.linkage.components[0].records.unknown,[3]);
  assert.equal(r.linkage.components[0].edges.length,2);
  assert.equal(r.linkage.testLinkedToTrain,1);
  assert.equal(r.status,'BLOCK');
});

test('Exports contain no source values or arbitrary extra header names',async()=>{
  const tag='CANARY_SHOULD_NEVER_APPEAR';
  const raw=head+','+tag+'_header\n'+tag+',b,A,'+tag+',train,X,'+tag+
    '\n'+tag+',b,A,u,test,X,<script>alert(1)</script>';
  const {files,report:r}=await from(raw);
  assert.equal(r.columns.ignored,1);
  assert.ok(codes(r).includes('UNIT_CONFLICT'));
  for (const f of Object.values(files)) {
    assert.ok(!f.includes(tag));
    assert.ok(!f.includes('<script>'));
  }
});

test('File and artifact digests bind original bytes, including line endings',async()=>{
  const {manifest:m,files}=await from(clean);
  assert.equal(m.input.sha256,hash(clean));
  assert.notEqual(m.input.sha256,(await from(clean.replaceAll('\n','\r\n'))).manifest.input.sha256);
  for (const [name,v] of Object.entries(m.artifacts)) {
    assert.equal(v.sha256,hash(files[name]));
    assert.equal(v.bytes,Buffer.byteLength(files[name]));
  }
});

test('An unsupported identity header raises review without guessing how to group',async()=>{
  const r=await report(head+',Person Code\na,b,A,u,train,x,z\nb,b,A,u,test,y,z');
  assert.deepEqual(codes(r),['UNRECOGNIZED_KEY']);
  assert.equal(r.status,'REVIEW');
  assert.equal(r.linkage.mixedComponents,0);
  assert.ok(!JSON.stringify(r).includes('Person Code'));
});
