'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const {generate,InputError}=require('../src/passport.js');
const head='sample_id,batch_id,assay,unit,split,group_id';
const run=async text=>(await generate(Buffer.from(text))).report;

test('Invisible formatting cannot silently split a key or shadow a header',async()=>{
  for (const field of ['g\u200b1','\u200b','g\u202e','g1\ufe0f','g1\u034f']) {
    await assert.rejects(()=>run(head+'\na,p,A,u,train,g1\nb,p,A,u,test,'+field),InputError);
  }
  await assert.rejects(()=>run(head.replace('group','gro\u200bup')+'\na,p,A,u,train,g'),InputError);
});

test('Case-sensitive scientific nA is a unit, exact NA is a missing marker',async()=>{
  const sheet=head+'\na,b,X,nA,train,g1\nb,b,X,nA,test,g2';
  assert.equal((await run(sheet)).status,'PASS');
  const r=await run(sheet.replace('nA','NA'));
  assert.equal(r.status,'BLOCK');
  assert.equal(r.findings[0].field,'unit');
});

test('Complementary missing identifiers cannot prove zero overlaps',async()=>{
  const r=await run(head+'\ns1,b,A,RFU,train,\n,b,A,RFU,test,g2');
  assert.equal(r.linkage.evaluable,false);
  for (const k of ['mixedComponents','sampleOnlyMixed','testLinkedToTrain','recordsInMixedComponents']) {
    assert.equal(r.linkage[k],null);
  }
  const s=await run(head+'\n1,b,A,RFU,test,g1\n2,b,A,RFU,val,g2');
  assert.equal(s.status,'REVIEW');
  assert.equal(s.linkage.testLinkedToTrain,null);
  assert.ok(s.findings.some(f=>f.code==='TRAIN_ABSENT'));
});

test('A long chain yields a compact exact spanning tree and counts every test record',async()=>{
  const rows = [head+',specimen_id'];
  for (let i=0;i<600;i++) rows.push([i,'b','A','u',i < 250 ? 'train':'test',
    'g'+Math.floor(i/2),'s'+Math.floor((i+1)/2)].join(','));
  const r=await run(rows.join('\n'));
  assert.equal(r.linkage.components.length,1);
  assert.equal(r.linkage.components[0].edges.length,599);
  assert.equal(r.linkage.testLinkedToTrain,350);
});

// Independent quadratic graph traversal on small seeded fictional sheets.
test('100 small sheets match exhaustive connectivity and every witness is genuine',async()=>{
  let seed=29;
  function draw(n) { seed=(Math.imul(1664525,seed)+1013904223)>>>0; return seed%n; }
  const fields=['sample_id','batch_id','assay','unit','split','group_id','specimen_id','patient_id'];
  const keys=[0,5,6,7];
  for(let iteration=0;iteration<100;iteration++){
    const token=()=>draw(5) ? 'T'+draw(32):'';
    const rows=Array.from({length:18},()=>[token(),'plate','A','RFU',
      ['train','validation','test'][draw(3)],token(),token(),token()]);
    const r=await run([fields,...rows].map(row=>row.join(',')).join('\n'));
    const found=[];
    const seen=new Set();
    for (let i=0;i<rows.length;i++){
      if(seen.has(i)) continue;
      const pending=[i], set=[];
      while(pending.length) {
        const u=pending.pop();
        if(seen.has(u))continue;
        set.push(u);
        seen.add(u);
        for(let j=0;j<rows.length;j++){
          if(keys.some(k=>rows[j][k] && rows[j][k]===rows[u][k])) pending.push(j);
        }
      }
      if(new Set(set.map(i=>rows[i][4])).size>1) found.push(set.map(n=>n+2).sort((a,b)=>a-b));
    }
    const groups=r.linkage.components;
    assert.deepEqual(groups.map(g=>Object.values(g.records).flat().sort((a,b)=>a-b)),found);
    groups.forEach((g,i)=>{
      assert.equal(g.edges.length,found[i].length-1);
      for(const e of g.edges){
        const k=fields.indexOf(e.field);
        assert.ok(keys.includes(k));
        assert.ok(rows[e.from-2][k]);
        assert.equal(rows[e.from-2][k],rows[e.to-2][k]);
        assert.ok(found[i].includes(e.from) && found[i].includes(e.to));
      }
    });
  }
});
