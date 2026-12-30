// Compares a folder of published models with the list in the extension (extension/paketler.json): nothing missing,
// nothing extra but the page for people, every piece as listed, and the licenses with every pack.
//
//   node tools/check-models.mjs <folder>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { CARD, pieceName } from './models.mjs';

const NOTICE = 'models/NOTICE.txt';
// For each model: what NOTICE.txt must say about it, and the license files that travel with it. A new model gets
// its line here.
export const LICENSES = {
  'models/Supertone/supertonic-3/': { says: ['Supertonic 3', 'Attachment A', '16-bit'], files: ['models/Supertone/supertonic-3/LICENSE'] },
  'models/tinyasr/': { says: ['tinyasr', 'YODAS', 'Apache License'], files: ['models/tinyasr/LICENSE'] },
  'models/onnx-community/silero-vad/': { says: ['Silero Team', 'Permission is hereby granted'], files: [] },
  'models/onnx-community/wespeaker-voxceleb-resnet34-LM/': { says: ['WeSpeaker', 'creativecommons.org/licenses/by/4.0'], files: [] },
  'models/onnx-community/whisper-small.en_timestamped/': { says: ['Whisper small.en', 'Apache License'], files: [] },
  'models/ceviri-entr/': { says: ['QuickMT', 'creativecommons.org/licenses/by/4.0'], files: ['models/ceviri-entr/NOTICE.txt'] },
  'models/lexicon/': { says: ['Carnegie Mellon University'], files: ['models/lexicon/CMUDICT-LICENSE.txt'] },
};

export function checkList(list, notice) {
  const out = [];
  if (!list.flat || !list.split) out.push('the list is not made for a release: run tools/models.mjs');
  if ('base' in list) out.push('the list must not name an address; the build writes it (tools/config.mjs)');
  for (const p of list.packs) {
    if (!p.files.includes(NOTICE)) out.push(`pack "${p.id}": ${NOTICE} is not in it`);
    for (const f of p.files) {
      if (f === NOTICE) continue;
      const dir = Object.keys(LICENSES).find((d) => f.startsWith(d));
      if (!dir) {
        out.push(`${f}: no license is known for it (LICENSES in tools/check-models.mjs)`);
        continue;
      }
      for (const l of LICENSES[dir].files) if (!p.files.includes(l)) out.push(`pack "${p.id}": ${l} must come with ${dir}`);
      for (const s of LICENSES[dir].says) if (!notice.includes(s)) out.push(`${NOTICE} does not say "${s}", needed for ${dir}`);
    }
  }
  return [...new Set(out)];
}

export function checkFolder(list, folder) {
  const out = [];
  const wanted = new Map(Object.entries(list.files).flatMap(([f, { bytes, parts }]) => parts.map((sha, i) => [pieceName(f, i, parts.length), { sha, size: Math.min(list.chunk, bytes - i * list.chunk) }])));
  for (const n of fs.readdirSync(folder)) if (!wanted.has(n) && !CARD.includes(n)) out.push(`${n}: not in the list`);
  for (const [name, { sha, size }] of wanted) {
    const file = path.join(folder, name);
    if (!fs.existsSync(file)) out.push(`${name}: missing`);
    else if (fs.statSync(file).size !== size) out.push(`${name}: ${fs.statSync(file).size} bytes, the list says ${size}`);
    else if (crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') !== sha) out.push(`${name}: differs from the list`);
  }
  return out;
}

if (import.meta.main) {
  const folder = process.argv[2];
  const list = JSON.parse(fs.readFileSync('extension/paketler.json', 'utf8'));
  const notice = path.join(folder, pieceName(NOTICE, 0, 1));
  const out = [...checkList(list, fs.existsSync(notice) ? fs.readFileSync(notice, 'utf8') : ''), ...checkFolder(list, folder)];
  for (const p of out) console.log(process.env.GITHUB_ACTIONS ? `::error::${p}` : p);
  if (!out.length) console.log(`${Object.keys(list.files).length} files in ${fs.readdirSync(folder).length} pieces match the list`);
  process.exitCode = out.length ? 1 : 0;
}
