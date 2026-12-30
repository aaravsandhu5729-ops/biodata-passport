/* The same dependency-free engine runs under Node and file://. No network I/O. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory(require('node:crypto').webcrypto);
  else root.BioDataPassport = factory(root.crypto);
})(globalThis, function (crypto) {
  'use strict';
  const VERSION = '1.0.0';
  const RULESET = 'sample-sheet/1.0';
  const LIMIT = 4 * 1024 * 1024;
  const ENTITIES = ['sample_id', 'group_id', 'specimen_id', 'patient_id', 'donor_id', 'subject_id', 'participant_id'];
  const REQUIRED = ['sample_id', 'batch_id', 'assay', 'unit', 'split'];
  const FIELDS = REQUIRED.concat(ENTITIES.slice(1));
  const SPLITS = ['train', 'validation', 'test'];
  const ALIASES = new Map([
    ['train', 'train'], ['training', 'train'], ['val', 'validation'], ['valid', 'validation'],
    ['validation', 'validation'], ['test', 'test'], ['testing', 'test']
  ]);
  const UNKNOWN = /^(?:n\/a|na|null|unknown|missing|none|nan|not available|\.|-)$/i;
  const encoder = new TextEncoder();

  class InputError extends Error {}
  function check(ok, detail) {
    if (!ok) throw new InputError(detail);
  }

  function header(name) {
    return name.trim().toLowerCase().replace(/[\s_-]+/g, '');
  }
  function clean(s, field) {
    check(!/[\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(s), 'Invisible formatting character in ' + field + '. Review the source.');
    const value = s.normalize('NFC').trim();
    // Preserve scientific case, e.g. the unit nA, while reserving the exact marker NA.
    if (field === 'unit' && /^na$/i.test(value) && value !== 'NA') return value;
    return UNKNOWN.test(value) ? '' : value;
  }

  // Strict comma CSV, supporting doubled quotes and CR, LF or CRLF inside quotes.
  // Record numbers are logical (header = 1). Never echo the source in exceptions.
  function parse(bytes) {
    check(bytes instanceof Uint8Array, 'Expected a UTF-8 CSV file.');
    check(bytes.length <= LIMIT, 'The file exceeds 4 MiB. Use a smaller complete sample sheet.');
    let text;
    try { text = new TextDecoder('utf-8', {fatal:true}).decode(bytes); }
    catch { throw new InputError('Invalid UTF-8. Export the sheet as UTF-8 CSV.'); }
    check(!/[\0-\x08\x0b\x0c\x0e-\x1f\x7f]/.test(text), 'Unsupported control character in CSV.');
    const table = [];
    let cells = [], field = '', quoted = false, closed = false, cellCount = 0;
    function endField() {
      check(++cellCount <= 300000 && cells.length < 64, 'Limit exceeded. Use up to 64 columns and 300,000 cells.');
      cells.push(field);
      field = '';
      closed = false;
    }
    function endRow() {
      endField();
      check(table.length < 20001, 'The sheet exceeds 20,000 data records.');
      check(!table.length || cells.length === table[0].length,
        'Wrong column count at record ' + (table.length + 1) + '. Check commas and quotes.');
      table.push(cells);
      cells = [];
    }
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quoted) {
        if (c !== '"') field += c;
        else if (text[i + 1] === '"') { field += '"'; i++; }
        else { quoted = false; closed = true; }
      } else if (c === ',') endField();
      else if (c === '\n' || c === '\r') {
        if (c === '\r' && text[i + 1] === '\n') i++;
        endRow();
      } else if (c === '"' && !field && !closed) quoted = true;
      else {
        check(!closed && c !== '"', 'Malformed quote at record ' + (table.length + 1) + '.');
        field += c;
      }
      check(field.length <= 8192, 'Cell exceeds 8,192 characters at record ' + (table.length + 1) + '.');
    }
    check(!quoted, 'Unclosed quote at record ' + (table.length + 1) + '.');
    if (field.length || cells.length || closed) endRow();
    check(table.length > 1, 'Include a column header and at least one sample.');
    const rawHeaders = table.shift();
    check(rawHeaders.every(h => !/[\p{Cf}\p{Default_Ignorable_Code_Point}]/u.test(h)), 'Invisible formatting character in a column header.');
    const headers = rawHeaders.map(header);
    check(headers.every(Boolean), 'Every column needs a header.');
    check(new Set(headers).size === headers.length, 'Duplicate headers after normalizing spaces, dashes and case.');
    const names = FIELDS.filter(f => headers.includes(header(f)));
    const positions = names.map(f => headers.indexOf(header(f)));
    const ids = ENTITIES.filter(f => names.includes(f));
    const rows = table.map((raw, index) => {
      const data = {n:index + 2, raw};
      names.forEach((k,j) => { data[k] = clean(raw[positions[j]], k); });
      data.partition = ALIASES.get((data.split || '').toLowerCase()) || 'unknown';
      return data;
    });
    const extraKey = headers.some((name,i) => !positions.includes(i) &&
      /^(?:patient|subject|individual|donor|group|participant|biospecimen|specimen|replicate|sample|person)(?:id|key|code|identifier|number)?$/.test(name));
    return {rows, names, ids, ignored:headers.length - names.length, extraKey};
  }

  function by(rows, fn) {
    const map = new Map();
    for (const r of rows) {
      const k = fn(r);
      if (!k) continue;
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(r);
    }
    return map;
  }
  const numbers = rows => rows.map(r => r.n);
  const partitions = rows => [...new Set(rows.map(r => r.partition).filter(p => p !== 'unknown'))];

  // Separate namespaces prevent e.g. group '01' linking to specimen '01'.
  // Union by size. Keep one edge per actual merge as a compact witness tree.
  function components(rows, ids) {
    const parent = Array.from({length:rows.length+2}, (_,i) => i);
    const size = parent.map(() => 1);
    const edges = [];
    function find(n) {
      while (parent[n] !== n) { parent[n] = parent[parent[n]]; n = parent[n]; }
      return n;
    }
    for (const field of ids) {
      for (const set of by(rows, r => r[field]).values()) {
        const first = set[0].n;
        for (let j = 1; j < set.length; j++) {
          const next = set[j].n;
          let a = find(first), b = find(next);
          if (a === b) continue;
          if (size[a] < size[b]) [a,b] = [b,a];
          parent[b] = a;
          size[a] += size[b];
          edges.push({from:first, to:next, field});
        }
      }
    }
    const paths = by(edges, e => find(e.from));
    const mixed = [];
    let testFromTrain = 0, affected = 0;
    for (const [key, set] of by(rows, r => find(r.n))) {
      if (partitions(set).length < 2) continue;
      const records = {train:[], validation:[], test:[], unknown:[]};
      for (const s of set) records[s.partition].push(s.n);
      affected += set.length;
      if (records.train.length) testFromTrain += records.test.length;
      mixed.push({records, edges:paths.get(key)});
    }
    return {mixed, affected, testFromTrain};
  }

  function auditParsed({rows, names, ids, ignored, extraKey}) {
    const findings = [];
    function add(code, level, field, title, action, evidence = []) {
      check(findings.length < 10000, 'Over 10,000 findings. Resolve systematic input issues first.');
      findings.push({code,level,field,title,action,records:evidence});
    }
    for (const k of REQUIRED) {
      if (!names.includes(k)) {
        add('REQUIRED_COLUMN','block',k,'Missing column ' + k,'Supply this column in the source export.');
      } else {
        const blank = numbers(rows.filter(r => !r[k]));
        if (blank.length) add('REQUIRED_VALUE','block',k,'Missing ' + k,
          'Recover the value from the source. Leave unresolved records out of training.', blank);
      }
    }
    if (extraKey) {
      add('UNRECOGNIZED_KEY','review',null,'An ignored column may contain a linkage key',
        'Check extra headers against the field guide. Map the column explicitly if appropriate.');
    }
    const invalid = numbers(rows.filter(r => r.split && r.partition === 'unknown'));
    if (invalid.length) add('INVALID_SPLIT','block','split','Unrecognized split',
      'Use train, validation or test. Resolve unknown assignments before fitting.',invalid);
    if (partitions(rows).length < 2) add('SINGLE_SPLIT','review','split','Split separation not testable',
      'Include the complete partitioned cohort in a single audit.');
    if (partitions(rows).length > 1 && !partitions(rows).includes('train')) {
      add('TRAIN_ABSENT','review','split','Training partition missing',
        'Supply the training rows before checking independence from training.');
    }
    if (!ids.some(k => k !== 'sample_id')) {
      add('LINKAGE_UNAVAILABLE','review',null,'No grouping key beyond sample ID',
        'Add an authorized group or specimen key where repeated measurements are possible.');
    }
    for (const k of ids) {
      const blanks = numbers(rows.filter(r => !r[k]));
      if (k !== 'sample_id' && blanks.length) add('LINKAGE_GAP','review',k,'Incomplete ' + k,
        'Linkage through this field is unknown for the listed records.',blanks);
    }
    for (const k of ids.concat(['assay','batch_id'])) {
      if (!names.includes(k)) continue;
      for (const set of by(rows,r => (r[k] || '').toLowerCase()).values()) {
        if (new Set(set.map(r => r[k])).size > 1) {
          add('CASE_VARIANT','review',k,'Check capitalization of ' + k,
            'Verify whether these spellings refer to the same entity. They were kept separate.',numbers(set));
        }
      }
    }
    // Equality of parsed records includes any extra columns, but never exports them.
    for (const set of by(rows,r => JSON.stringify(r.raw)).values()) {
      if (set.length > 1) add('DUPLICATE_RECORD','block','sample_id','Repeated record',
        'Confirm the source export. Avoid weighting a repeated observation twice.',numbers(set));
    }
    for (const set of by(rows,r => r.sample_id).values()) {
      if (set.length > 1 && set.some(r => r.raw.some((v,i) => v !== set[0].raw[i]))) {
        add('SAMPLE_CONFLICT','block','sample_id','One sample ID has different records',
          'Check the source identity. This format expects one row per sample.',numbers(set));
      }
    }
    const assays = by(rows,r => r.assay);
    for (const set of assays.values()) {
      const buckets = [...by(set, r => r.unit).values()];
      if (buckets.length > 1) {
        add('UNIT_CONFLICT','block','unit','Mixed units in one assay',
          'Check the source scale and transformation history before comparing values. No conversion was applied.',
          numbers(set.filter(r => r.unit)));
        findings[findings.length - 1].unitGroups = buckets.map(numbers);
      }
    }
    const batches = by(rows,r => r.batch_id);
    if (batches.size > 1 && partitions(rows).length > 1 &&
        [...batches.values()].every(set => partitions(set).length <= 1)) {
      add('BATCH_NESTING','review','batch_id','Each known batch belongs to one split',
        'Check for technical confounding or document an intentional batch holdout.');
    }
    const graph = components(rows, ids);
    graph.mixed.forEach((group,i) => {
      add('SPLIT_LINK','block',null,'Linked records span splits',
        'Review the source links. Allocate connected records together before fitting and reserve a fresh holdout if exposed.',
        Object.values(group.records).flat().sort((a,b) => a-b));
      findings[findings.length - 1].component = i + 1;
    });
    const sampleOnly = components(rows, ['sample_id']);
    const splitCounts = {train:0,validation:0,test:0,unknown:0};
    for (const r of rows) splitCounts[r.partition]++;
    const block = findings.filter(f => f.level === 'block').length;
    const review = findings.length - block;
    const coverage = {};
    for (const k of FIELDS) coverage[k] = names.includes(k) ? rows.filter(r => !!r[k]).length : null;
    const scope = new Map(ids.map(k => [k,partitions(rows.filter(row => row[k]))]));
    const evaluable = graph.mixed.length > 0 || [...scope.values()].some(parts => parts.length >= 2);
    const trainTest = graph.testFromTrain > 0 ||
      [...scope.values()].some(parts => parts.includes('train') && parts.includes('test'));
    return {
      status: block ? 'BLOCK' : review ? 'REVIEW' : 'PASS',
      summary: {records:rows.length, distinctSamples:names.includes('sample_id') ? by(rows,r=>r.sample_id).size : null,
        batches:names.includes('batch_id') ? batches.size : null, assays:names.includes('assay') ? assays.size : null,
        splitCounts, blockers:block, reviews:review},
      columns:{provided:names, ignored, presentValues:coverage},
      linkage:{fields:ids, evaluable,
        sampleOnlyMixed:(scope.get('sample_id') || []).length >= 2 ? sampleOnly.mixed.length : null,
        mixedComponents:evaluable ? graph.mixed.length : null, recordsInMixedComponents:evaluable ? graph.affected : null,
        testLinkedToTrain:trainTest ? graph.testFromTrain : null,
        components:graph.mixed},
      findings
    };
  }

  async function sha256(bytes) {
    check(crypto && crypto.subtle, 'This browser lacks local SHA-256. Use the Node CLI or a compatible browser.');
    const hash = await crypto.subtle.digest('SHA-256',bytes);
    return Array.from(new Uint8Array(hash), n => n.toString(16).padStart(2,'0')).join('');
  }


const pretty = obj => JSON.stringify(obj,null,2) + '\n';
  const shown = x => x == null ? 'not assessed' : String(x);
  function excerpt(records) {
    return records.slice(0,12).join(', ') + (records.length > 12 ? ' …' : '');
  }

  function card(report) {
    const {summary:s,linkage:l,columns,findings} = report;
    const lines = [
      '# Dataset card · sample metadata', '',
      '**' + report.status + '** · BioData Passport ' + VERSION + ' · ' + RULESET, '',
      'This card describes one CSV snapshot. A pass covers only the supplied columns and implemented checks.',
      'No measurements, reference labels or model behavior were evaluated.', '',
      '## Snapshot', '',
      '| Metric | Count |','|---|---:|',
      '| Records | ' + s.records + ' |', '| Distinct nonempty sample IDs | ' + shown(s.distinctSamples) + ' |',
      '| Known batches | ' + shown(s.batches) + ' |', '| Known assays | ' + shown(s.assays) + ' |',
      ...Object.entries(s.splitCounts).map(([k,n]) => '| Split · ' + k + ' | ' + n + ' |'),
      '', '## Split audit', '',
      '- Linkage keys supplied · ' + (l.fields.join(', ') || 'none'),
      '- Mixed components using sample IDs alone · ' + shown(l.sampleOnlyMixed),
      '- Mixed components using all available keys · ' + shown(l.mixedComponents),
      '- Records in those components · ' + shown(l.recordsInMixedComponents),
      '- Test records linked directly or indirectly to training · ' + shown(l.testLinkedToTrain),
      '', 'A missing key cannot establish independence. Shared keys indicate possible overlap and need context.',
      'Batches are technical metadata and do not connect records.', '',
      '## Field coverage', '', '| Field | Nonempty records |', '|---|---:|',
      ...Object.entries(columns.presentValues).map(([name,n]) => '| ' + name + ' | ' + (n === null ? 'not supplied' : n) + ' |'),
      '', 'Other columns ignored for linkage and validation · ' + columns.ignored,
      '', '## Findings', '', 'Blockers · ' + s.blockers + '  ', 'Review items · ' + s.reviews, ''
    ];
    if (!findings.length) lines.push('No implemented rule raised a finding.');
    for (const f of findings.slice(0,30)) {
      lines.push('- **' + f.code + '** · ' + f.title + (f.records.length ? ' (records ' + excerpt(f.records) + ')' : '') + '. ' + f.action);
    }
    lines.push('', 'The first 30 findings are shown with up to 12 record numbers each. See report.json for the full evidence.',
      'Numbers refer to logical CSV records, counting the header as 1.', '',
      '## Researcher notes to complete in a separate copy', '',
      '- [ ] Dataset origin, collection window, stewardship and permission to use',
      '- [ ] Intended prediction task, population, exclusions and limitations',
      '- [ ] Assay definitions, unit conventions, missingness and transformations',
      '- [ ] Independent sampling unit, partition strategy, label provenance and prior exposure',
      '- [ ] Known sources of bias, permitted sharing, retention and reviewer sign-off', '',
      '## Reproduction', '', 'Input SHA-256 · ' + report.input.sha256, '',
      'Record numbers, relationship graphs and hashes can link a report to a source. Review disclosure before sharing.', '');
    return lines.join('\n');
  }

  async function generate(input) {
    check(input instanceof Uint8Array && input.length <= LIMIT, 'Expected a UTF-8 CSV up to 4 MiB.');
    const bytes = new Uint8Array(input);
    const result = auditParsed(parse(bytes));
    const source = {sha256:await sha256(bytes), bytes:bytes.length};
    const report = {schema:'biodata-passport/report/1',version:VERSION,ruleset:RULESET,input:source,...result};
    const files = {'report.json':pretty(report), 'dataset-card.md':card(report)};
    const artifacts = {};
    for (const [name,content] of Object.entries(files)) {
      const data = encoder.encode(content);
      artifacts[name] = {sha256:await sha256(data),bytes:data.length};
    }
    const manifest = {schema:'biodata-passport/manifest/1',version:VERSION,ruleset:RULESET,
      input:source,status:report.status,artifacts};
    files['manifest.json'] = pretty(manifest);
    return {report,manifest,files};
  }

  return Object.freeze({VERSION, RULESET, LIMIT, InputError, generate});
});
