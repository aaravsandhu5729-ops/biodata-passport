#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const engine = require('./src/passport.js');
const instructions = `BioData Passport ${engine.VERSION} — offline audit for fictional assay sample sheets

  node cli.js audit INPUT.csv --out NEW_FOLDER [--strict]
  node cli.js verify INPUT.csv --out EXISTING_FOLDER
  node cli.js --help

Audit creates report.json, dataset-card.md and manifest.json, even on BLOCK.
Exit codes: 0 pass or advisory, 1 blocked or strict review, 2 input/I/O error,
3 verification mismatch. Verify checks exact reproduction, not eligibility.
Use UTF-8 and one record per sample. See README.md for field definitions.`;

function readBounded(filename) {
  const meta = fs.lstatSync(filename);
  if (!meta.isFile() || meta.size > engine.LIMIT) {
    throw new engine.InputError('Use a regular file up to 4 MiB. Symlinks are not accepted.');
  }
  const fd = fs.openSync(filename, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0));
  try {
    const buf = Buffer.alloc(meta.size + 1);
    let n = 0;
    while (n < buf.length) {
      const got = fs.readSync(fd, buf, n, buf.length - n);
      if (!got) break;
      n += got;
    }
    if (n !== meta.size) throw new engine.InputError('File changed size during the audit. Retry with a fixed snapshot.');
    return buf.subarray(0,n);
  } finally { fs.closeSync(fd); }
}

function writeNew(folder, files) {
  try { fs.mkdirSync(folder, {mode:0o700}); }
  catch (e) {
    if (e.code === 'EEXIST') throw new engine.InputError('Output already exists. Choose a new folder.');
    throw e;
  }
  // The manifest is written last so incomplete writes cannot look like a finished bundle.
  for (const [name, body] of Object.entries(files)) {
    fs.writeFileSync(path.join(folder,name), body, {encoding:'utf8',mode:0o600,flag:'wx'});
  }
}

function verify(folder, files) {
  try {
    if (!fs.lstatSync(folder).isDirectory()) return false;
    return Object.entries(files).every(([name, body]) => {
      const filename = path.join(folder,name);
      const meta = fs.lstatSync(filename);
      return meta.isFile() && meta.size === Buffer.byteLength(body) &&
        fs.readFileSync(filename).equals(Buffer.from(body));
    });
  } catch (e) {
    if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return false;
    throw e;
  }
}

async function main(args) {
  if (args.length === 1 && ['--help','-h'].includes(args[0])) {
    console.log(instructions);
    return 0;
  }
  if (args.length === 1 && args[0] === '--version') { console.log(engine.VERSION); return 0; }
  const [cmd, source, option, folder, strict] = args;
  if (!['audit','verify'].includes(cmd) || !source || !folder || option !== '--out' ||
      args.length > 5 || (args.length === 5 && (cmd !== 'audit' || strict !== '--strict'))) {
    console.error(instructions);
    return 2;
  }
  const {report:r,files} = await engine.generate(readBounded(source));
  if (cmd === 'verify') {
    if (!verify(folder,files)) {
      console.error('MISMATCH  Input, rules, or expected artifacts differ or are missing.');
      return 3;
    }
    console.log('VERIFIED  All three artifacts reproduce exactly. Audit status: ' + r.status);
    return 0;
  }
  writeNew(folder,files);
  console.log(`${r.status}  ${r.summary.records} records | ${r.summary.blockers} blockers | ${r.summary.reviews} review items`);
  console.log('Cross-split components: ' + (r.linkage.mixedComponents ?? 'not assessed'));
  for (const f of r.findings.slice(0,8)) {
    const loc = f.records.length ? ' · records ' + f.records.slice(0,8).join(', ') +
      (f.records.length > 8 ? ' …' : '') : '';
    console.log('  ' + f.code + '  ' + f.title + loc);
  }
  console.log('Saved report.json, dataset-card.md and manifest.json.');
  return r.status === 'BLOCK' || (strict && r.status === 'REVIEW') ? 1 : 0;
}

main(process.argv.slice(2)).then(code => { process.exitCode = code; }).catch(error => {
  // Omit filenames, raw headers and platform exception strings.
  console.error(error instanceof engine.InputError ? error.message :
    'Could not audit or write the files. Check Node version, file permissions and the output parent.');
  process.exitCode = 2;
});
