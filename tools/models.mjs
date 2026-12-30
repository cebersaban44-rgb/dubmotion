// Makes the folder that is uploaded as a model release, and the list the extension checks it against.
//
//   node tools/models.mjs --from <folder>     <folder>/models/... → dist/models/ and extension/paketler.json
//   node tools/models.mjs --from <folder> --list-only
//
// Every file is cut into pieces of 16 MB, each a file of its own. The extension then downloads plain files: a
// download that broke off goes on with the next missing piece, each piece is checked by itself in little memory,
// and no server needs to support partial downloads. A release has no folders, so "/" becomes "__":
//   models/tinyasr/LICENSE                      → models__tinyasr__LICENSE
//   models/tinyasr/en-ru-uk.tzf.gz (33 MB)      → models__tinyasr__en-ru-uk.tzf.gz.000 and .001
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const CHUNK = 16 * 1024 * 1024;

const S = 'models/Supertone/supertonic-3';
const O = 'models/onnx-community';
const NETS = ['duration_predictor', 'text_encoder', 'vector_estimator', 'vocoder'];
const VOICES = ['M1', 'M2', 'M3', 'M4', 'M5', 'F1', 'F2', 'F3', 'F4', 'F5'];
// The weights are in files of their own (.data): the browser then puts them straight on the graphics card. Inside the .onnx file
// they are first copied to memory that is never given back (about 270 MB)
// (tools/split-voice-weights.py). Graphics cards that cannot calculate with 16-bit numbers get the small 32-bit graphs in onnx_buyut, and
// a map (.harita.json) by which the browser widens the same 16-bit weights while it reads them (tools/make-voice-maps.py).
const VOICE = [...NETS.flatMap((n) => [`${S}/onnx_fp16d/${n}.onnx`, `${S}/onnx_fp16d/${n}.data`]), ...NETS.flatMap((n) => [`${S}/onnx_buyut/${n}.onnx`, `${S}/onnx_buyut/${n}.harita.json`]), `${S}/onnx/tts.json`, `${S}/onnx/unicode_indexer.json`, ...VOICES.map((v) => `${S}/voice_styles/${v}.json`), `${S}/LICENSE`];
const NOTICE = 'models/NOTICE.txt'; // licenses and our changes: comes with every pack, whichever is downloaded

export const PACKS = [
  { id: 'ses', required: true, files: VOICE }, // the Turkish voice
  { id: 'yardimci', required: true, files: [`${O}/silero-vad/onnx/model.onnx`, ...['config.json', 'preprocessor_config.json', 'onnx/model_quantized.onnx'].map((f) => `${O}/wespeaker-voxceleb-resnet34-LM/${f}`), 'models/lexicon/en-tr-okunus.json', 'models/lexicon/CMUDICT-LICENSE.txt'] },
  { id: 'dinleme-en', required: true, files: ['en-ru-uk.tzf.gz', 'silero_vad.onnx.gz', 'tinylid.bin.gz', 'LICENSE', 'KAYNAK.txt'].map((f) => `models/tinyasr/${f}`) },
  { id: 'whisper-en', required: false, files: ['config.json', 'generation_config.json', 'preprocessor_config.json', 'tokenizer.json', 'tokenizer_config.json', 'special_tokens_map.json', 'added_tokens.json', 'vocab.json', 'merges.txt', 'normalizer.json', 'onnx/encoder_model_fp16.onnx', 'onnx/decoder_model_merged_q4f16.onnx'].map((f) => `${O}/whisper-small.en_timestamped/${f}`) },
].map((p) => ({ ...p, files: [...p.files, NOTICE] }));

// The name of piece i (of n) of a file in the release. engine/packs.js makes the same names.
export const pieceName = (file, i, n) => file.replaceAll('/', '__') + (n > 1 ? `.${String(i).padStart(3, '0')}` : '');

// Reads every file once: writes its pieces into `out` (or nowhere, when out is null) and returns the list.
export function makeRelease(from, out, packs = PACKS, chunk = CHUNK) {
  const all = [...new Set(packs.flatMap((p) => p.files))];
  const missing = all.filter((f) => !fs.existsSync(path.join(from, f)));
  if (missing.length) throw new Error(`missing in ${from}:\n  ${missing.join('\n  ')}`);
  const names = all.map((f) => pieceName(f, 0, 1).toLowerCase());
  if (new Set(names).size !== names.length) throw new Error('two files get the same name in the release');
  if (out) fs.mkdirSync(out, { recursive: true });
  const files = {};
  const buf = Buffer.alloc(chunk);
  for (const f of all) {
    const fd = fs.openSync(path.join(from, f), 'r');
    const bytes = fs.fstatSync(fd).size;
    const n = Math.max(1, Math.ceil(bytes / chunk));
    const parts = [];
    for (let i = 0; i < n; i++) {
      const piece = buf.subarray(0, fs.readSync(fd, buf, 0, chunk, i * chunk));
      parts.push(createHash('sha256').update(piece).digest('hex'));
      if (out) fs.writeFileSync(path.join(out, pieceName(f, i, n)), piece);
    }
    fs.closeSync(fd);
    files[f] = { bytes, parts };
  }
  return { v: 1, chunk, packs: packs.map((p) => ({ id: p.id, required: p.required, bytes: p.files.reduce((s, f) => s + files[f].bytes, 0), files: p.files })), files, flat: true, split: true };
}

if (import.meta.main) {
  const ROOT = path.resolve(import.meta.dirname, '..');
  const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
  const from = arg('--from') || ROOT;
  const out = process.argv.includes('--list-only') ? null : path.join(ROOT, 'dist', 'models');
  if (out) fs.rmSync(out, { recursive: true, force: true });
  let list;
  try {
    list = makeRelease(from, out);
  } catch (e) {
    console.error(e.message);
    process.exit(1);
  }
  fs.writeFileSync(path.join(ROOT, 'extension', 'paketler.json'), JSON.stringify(list) + '\n');
  for (const p of list.packs) console.log(p.id.padEnd(12), (p.bytes / 1e6).toFixed(1).padStart(7), 'MB', String(p.files.length).padStart(3), 'files', p.required ? 'required' : '');
  if (out) console.log(`${fs.readdirSync(out).length} files to upload in ${path.relative(ROOT, out)}`);
}
