'use strict';
(() => {
  const $ = id => document.getElementById(id);
  const engine = window.BioDataPassport;
  const splits = ['train','validation','test'];
  const labels = {sample_id:'sample ID',batch_id:'batch ID',group_id:'group ID',
    specimen_id:'specimen ID',patient_id:'patient ID',donor_id:'donor ID',subject_id:'subject ID',participant_id:'participant ID'};
  const el = (tag, text, cls) => {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (cls) node.className = cls;
    return node;
  };
  const many = (n, word) => String(n ?? 'Unknown') + ' ' + word + (n === 1 ? '' : word === 'batch' ? 'es' : 's');
  const excerpt = (seq, max=18) => seq.slice(0,max).join(', ') + (seq.length > max ? ' …' : '');
  let active = null, serial = 0, page = 0, extra = [], shown = 0;
  const urls = [];

  function clear() {
    active = null; page = 0; shown = 0; extra = [];
    $('results').hidden = true;
    $('coverage').open = false;
    $('hash').parentElement.open = false;
    $('error').hidden = true;
    $('announce').textContent = '';
    for (const name of ['downloads','trace','paths','columns','fields','issues','hash','decision','baseline','mapTotal']) {
      $(name).replaceChildren();
    }
    while (urls.length) URL.revokeObjectURL(urls.pop());
  }

  function explain(i) {
    const g = active.linkage.components[i];
    const side = $('trace');
    for (const path of $('paths').querySelectorAll('button')) {
      path.setAttribute('aria-pressed',String(Number(path.dataset.index) === i));
    }
    const all = Object.values(g.records).flat().sort((a,b)=>a-b);
    const h = el('h3','Records ' + excerpt(all,6));
    const list = el('ul');
    for (const e of g.edges.slice(0,4)) {
      list.append(el('li',`${e.from} and ${e.to} share a ${labels[e.field]}.`));
    }
    if (g.edges.length > 4) list.append(el('li','See remaining links in the full JSON report.'));
    if (g.records.unknown.length) list.append(el('li','Unassigned records in this set: ' + excerpt(g.records.unknown,5)));
    side.replaceChildren(el('p',`Linked set ${i+1} of ${active.linkage.components.length}`,'position'),
      h,list,el('p','Review these records together before allocating splits. The numbers refer to CSV records, including the header as 1.','hint'));
  }

  function renderMap(focus = false) {
    const link = active.linkage;
    const counts = active.summary.splitCounts;
    const start = page*5;
    $('paths').replaceChildren();
    $('columns').replaceChildren();
    for (const k of splits) {
      const title = el('div', k[0].toUpperCase()+k.slice(1)+' ');
      title.append(el('span',counts[k]));
      $('columns').append(title);
    }
    if (counts.unknown) {
      $('columns').append(el('span','Unassigned records: '+counts.unknown,'sr'));
    }
    $('mapTotal').textContent = link.evaluable ?
      many(link.mixedComponents,'linked set') + ' across splits' : 'Separation unknown';
    $('baseline').textContent = link.sampleOnlyMixed == null ? 'Sample-only comparison unavailable.' :
      `Sample IDs alone find ${link.sampleOnlyMixed} of ${link.mixedComponents} cross-split sets.`;
    // A single sample-only set may be merged with others via additional keys.
    if (link.sampleOnlyMixed) $('baseline').textContent =
      'Sample-only audit · ' + many(link.sampleOnlyMixed,'cross-split set') + ' before connecting other keys.';
    if (!link.mixedComponents) $('baseline').textContent =
      'Only supplied keys are checked. Missing links can hide overlap.';
    $('next').hidden = link.components.length <= 5;
    $('next').textContent = start + 5 < link.components.length ? 'Next sets' : 'First sets';
    if (!link.components.length) {
      $('paths').append(el('p',link.evaluable ? 'No links across recognized splits were found.' :
        'Provide a shared type of linkage key in two recognized splits to check separation.','blank'));
      const context = active.status === 'PASS' ?
        'Check permissions, transformations, task suitability and hidden dependencies before fitting.' :
        'Resolve missing information and review the remaining findings before relying on this result.';
      $('trace').replaceChildren(el('p','Interpretation','position'),
        el('h3',active.status === 'PASS' ? 'Listed checks passed' : 'Coverage matters'),
        el('p',context,'hint'));
      return;
    }
    link.components.slice(start,start+5).forEach((g,index) => {
      const i = start + index;
      const button = el('button',null,'path');
      button.dataset.index = i;
      const present = [];
      const desc = [];
      splits.forEach((k,j) => {
        const seq = g.records[k];
        if (!seq.length) return;
        present.push(j);
        desc.push(k+' records '+excerpt(seq,4));
        button.append(el('span',String(seq[0])+(seq.length > 1 ? ' +'+(seq.length-1) : ''),'node pos'+j));
      });
      button.append(el('span',null,'wire from'+present[0]+' to'+present[present.length-1]));
      button.setAttribute('aria-label',`Set ${i+1}. ${desc.join('. ')}. Inspect links.`);
      button.addEventListener('click',()=>explain(i));
      $('paths').append(button);
    });
    explain(start);
    if (focus) $('paths').querySelector('button').focus();
  }

  function more() {
    const chunk = extra.slice(shown,shown+15);
    const first = shown;
    for (const f of chunk) {
      const d = el('details');
      const title = el('summary',f.title);
      const where = f.records.length > 2 ? many(f.records.length,'record') :
        f.records.length ? 'Record' + (f.records.length===1?' ':'s ') + f.records.join(', ') :
        'Sheet';
      title.append(el('span',where,'where'));
      d.append(title,el('p',(f.level==='block'?'Blocker':'Review')+' · '+f.action));
      if (f.unitGroups) {
        f.unitGroups.slice(0,8).forEach((group,i)=> d.append(el('p','Unit '+(i+1)+' · records '+excerpt(group))));
      } else if (f.records.length > 2) d.append(el('p','Records '+excerpt(f.records)));
      if (f.records.length > 18 || f.unitGroups?.length > 8) d.append(el('p','Complete evidence is in report.json.'));
      $('issues').append(d);
    }
    shown += chunk.length;
    $('more').hidden = shown >= extra.length;
    if (first && chunk.length) $('issues').children[first].querySelector('summary').focus();
  }

  function present(bundle, demo) {
    active = bundle.report;
    const {summary:s,status,linkage:l} = active;
    const stats = [demo===0?'Fictional study':demo===1?'Reviewed example':'Local CSV', many(s.records,'record')];
    if (s.batches !== null) stats.push(many(s.batches,'batch'));
    if (s.assays !== null) stats.push(many(s.assays,'assay'));
    $('meta').textContent = stats.join('  ·  ');
    $('results').dataset.status = status;
    $('badge').textContent = status === 'PASS' ? 'Checks passed' :
      [s.blockers ? many(s.blockers,'blocker') : '',s.reviews ? many(s.reviews,'review item') : ''].filter(Boolean).join(' · ');
    $('decision').textContent = l.testLinkedToTrain === 1 ?
      'One test record links back to training.' : l.testLinkedToTrain ?
      `${l.testLinkedToTrain} of ${s.splitCounts.test} test records link back to training.` :
      l.mixedComponents ? 'Some related records belong to different splits.' :
      status === 'PASS' ? 'No issues found in the supplied metadata.' : 'Review the evidence before training.';
    renderMap();
    extra = active.findings.filter(f => f.code !== 'SPLIT_LINK');
    $('checkTitle').textContent = l.mixedComponents ? 'Other findings' : 'Findings';
    $('jump').textContent = extra.length ? 'See findings ↓' : 'Field coverage ↓';
    if (!extra.length) $('issues').append(el('p',l.mixedComponents ? 'No additional findings.' : 'No findings from the listed checks.'));
    more();
    const list = el('dl');
    for (const [field,n] of Object.entries(active.columns.presentValues)) {
      list.append(el('dt',field),el('dd',n===null?'Not supplied':n+' / '+s.records));
    }
    $('fields').append(list,el('p',many(active.columns.ignored,'other column')+' ignored for linkage and validation.'));
    $('hash').textContent = active.input.sha256;
    for (const [name,label] of [['dataset-card.md','Dataset card'],['report.json','Full report'],['manifest.json','Manifest']]) {
      const a = el('a','↓  '+label,'down');
      a.download = name;
      const type = name.endsWith('.json') ? 'application/json' : 'text/markdown';
      a.href = URL.createObjectURL(new Blob([bundle.files[name]],{type}));
      urls.push(a.href);
      a.append(el('span',name));
      $('downloads').append(a);
    }
    $('results').hidden = false;
    $('announce').textContent = $('meta').textContent + '. ' + $('badge').textContent + '. ' + $('decision').textContent;
  }

  async function load(demo,file) {
    const ticket = ++serial;
    clear();
    $('meta').textContent = 'Reading metadata locally…';
    $('original').setAttribute('aria-pressed',String(demo===0));
    $('revision').setAttribute('aria-pressed',String(demo===1));
    try {
      if (file && file.size > engine.LIMIT) throw new engine.InputError('CSV exceeds 4 MiB. Use a smaller complete sample sheet.');
      const bytes = file ? new Uint8Array(await file.arrayBuffer()) :
        new TextEncoder().encode(window.passportExamples[demo]);
      if (ticket !== serial) return;
      const bundle = await engine.generate(bytes);
      if (ticket === serial) present(bundle,demo);
    } catch (err) {
      if (ticket !== serial) return;
      clear();
      $('meta').textContent = 'No active result. Choose another sheet.';
      $('error').textContent = err instanceof engine.InputError ? err.message :
        'Could not read the sheet. Check the CSV guide or try the offline CLI.';
      $('error').hidden = false;
    }
  }

  $('version').textContent = 'v'+engine.VERSION;
  $('open').onclick = () => $('file').click();
  $('file').onchange = () => {
    const file = $('file').files[0];
    $('file').value = '';
    if (file) load(null,file);
  };
  $('help').onclick = () => $('guide').showModal();
  $('original').onclick = () => load(0);
  $('revision').onclick = () => load(1);
  $('next').onclick = () => {
    page = (page+1)*5 >= active.linkage.components.length ? 0 : page+1;
    renderMap(true);
  };
  $('more').onclick = more;
  $('jump').onclick = () => {
    if (!extra.length) $('coverage').open = true;
    $('inspection').querySelector('summary')?.focus();
  };
  load(0);
})();
