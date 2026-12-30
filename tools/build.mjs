// Builds the extension.
//
//   npm run build                      dist/extension, ready for the store. Needs MODEL_BASE (tools/config.mjs)
//   npm run build -- --local           dist/extension-local. Models come from a server on this computer that has
//                                      them as they are (http://localhost:5173/models/...)
//   npm run build -- --local <address> the same, from a server for the folder tools/models.mjs makes
//
// Models are never put into the package. The engines (.js, .mjs, .wasm) always are: the store does not allow
// downloading code.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { LOCAL_BASE, MODEL_BASE, OPTIONAL_PACKS, REPOSITORY, modelBaseProblem } from './config.mjs';
import { withPacks } from './models.mjs';
import { allowModels, cleanPackage, inspectPackage, walk } from './package.mjs';

const ROOT = path.resolve(import.meta.dirname, '..');
const args = process.argv.slice(2);
const local = args[0] === '--local';
const address = local ? args[1] : undefined;
if (args.length > (local ? 2 : 0) || (address && !/^http:\/\/(localhost|127\.0\.0\.1):\d+\/([\w./-]*\/)?$/.test(address))) stop('usage: build.mjs [--local [http://localhost:<port>/]]');
const base = local ? address || LOCAL_BASE : MODEL_BASE;
if (!local && modelBaseProblem(base)) stop(modelBaseProblem(base));

const OUT = path.join(ROOT, 'dist', local ? 'extension-local' : 'extension');
const at = (...p) => path.join(ROOT, ...p);
const out = (...p) => path.join(OUT, ...p);
const read = (f) => fs.readFileSync(f, 'utf8');
const json = (f) => JSON.parse(read(f));
const copy = (from, to) => (fs.mkdirSync(path.dirname(to), { recursive: true }), fs.copyFileSync(from, to));
function stop(why) {
  console.error(`${process.env.GITHUB_ACTIONS ? '::error::' : 'NOT BUILT: '}${why}`);
  process.exit(1);
}

const { version } = json(at('package.json'));
const whisper = OPTIONAL_PACKS.includes('whisper-en');
const { build } = await import('vite');
await build({ configFile: at('vite.config.js'), logLevel: 'warn', build: { outDir: OUT } });

// ONNX Runtime, in the three forms that are loaded: for the graphics card (.jsep, the voice), for the processor alone
// (the speech detector and the speaker model; with .jsep these two took far more memory), and the one that comes with
// Transformers.js (Whisper). The bundler's own copies of the .wasm files are never loaded.
for (const f of fs.readdirSync(out('assets'))) if (f.endsWith('.wasm')) fs.rmSync(out('assets', f));
const require = createRequire(import.meta.url);
const packageDir = (from, name) => {
  let d = path.dirname(from.resolve(name));
  while (!(fs.existsSync(path.join(d, 'package.json')) && json(path.join(d, 'package.json')).name === name)) {
    if (d === path.dirname(d)) stop(`${name} is not installed: run npm ci`);
    d = path.dirname(d);
  }
  return d;
};
const transformers = packageDir(require, '@huggingface/transformers');
const inTransformers = createRequire(path.join(transformers, 'package.json'));
const ort = packageDir(require, 'onnxruntime-web');
const ortInTransformers = packageDir(inTransformers, 'onnxruntime-web');
for (const [dir, to, form] of [[ort, 'rt/ort', '.jsep'], [ort, 'rt/ort', ''], ...(whisper ? [[ortInTransformers, 'rt/ort-tf', '.asyncify']] : [])])
  for (const ext of ['mjs', 'wasm']) copy(path.join(dir, 'dist', `ort-wasm-simd-threaded${form}.${ext}`), out(to, `ort-wasm-simd-threaded${form}.${ext}`));
for (const f of ['tinyasr.wasm', 'tinyasr-relaxed.wasm']) copy(at('vendor/tinyasr', f), out('models/tinyasr', f));

// Chrome's toolbar takes no SVG.
const { default: sharp } = await import('sharp');
fs.mkdirSync(out('icons'), { recursive: true });
for (const n of ['simge', 'simge-acik']) for (const k of [16, 32, 48, 128]) await sharp(out('ui', `${n}.svg`), { density: 384 }).resize(k, k).png().toFile(out('icons', `${n}-${k}.png`));

// The manifest: version from package.json, and where the models come from; a local build says what it is.
const manifest = allowModels(json(out('manifest.json')), base);
manifest.version = version.split('-')[0];
if (version.includes('-')) manifest.version_name = version;
if (local) {
  manifest.name = 'Dubmotion (local)';
  manifest.host_permissions.push(`${new URL(base).origin}/*`);
}
fs.writeFileSync(out('manifest.json'), JSON.stringify(manifest, null, 2));

// The model list: where from, and whether the files are there whole or in pieces.
const whole = local && !address;
fs.writeFileSync(out('paketler.json'), JSON.stringify({ ...withPacks(json(out('paketler.json')), OPTIONAL_PACKS), base, flat: !whole, split: !whole }));

// third-party-notices.txt: our list, then the full texts. A library whose version is not the one in the list means
// the list was not looked at again after an update.
{
  const list = read(at('THIRD_PARTY_NOTICES.md'));
  const v = (d) => json(path.join(d, 'package.json')).version;
  const lib = (name) => packageDir(inTransformers, name);
  const libraries = [['Transformers.js', transformers], ['@huggingface/tokenizers', lib('@huggingface/tokenizers')], ['@huggingface/jinja', lib('@huggingface/jinja')]];
  for (const [n, d] of [...libraries, ['ONNX Runtime Web', ort], ['ONNX Runtime Web in Transformers.js', ortInTransformers]]) if (!list.includes(v(d))) stop(`THIRD_PARTY_NOTICES.md does not name ${n} ${v(d)}: check its license and update the list`);
  const ortNotices = at('licenses', `onnxruntime-${v(ort)}-ThirdPartyNotices.txt`);
  if (!fs.existsSync(ortNotices)) stop(`licenses/${path.basename(ortNotices)} is missing: take ThirdPartyNotices.txt from ONNX Runtime's repository at the tag v${v(ort)}`);
  const texts = new Map(); // same text, several libraries: printed once
  const add = (name, file) => {
    const t = read(file).replace(/\r\n/g, '\n').trim();
    const id = createHash('sha256').update(t.replace(/\s+/g, ' ')).digest('hex');
    texts.set(id, { names: [...(texts.get(id)?.names || []), name], t });
  };
  for (const [n, d] of libraries) add(`${n} ${v(d)}`, path.join(d, 'LICENSE'));
  add('tinyasr engine', at('vendor/tinyasr/LICENSE'));
  add('Supertonic inference code', at('licenses/supertonic-code-MIT.txt'));
  add(`ONNX Runtime ${v(ort)}`, at('licenses/onnxruntime-MIT.txt'));
  add(`Third-party notices of ONNX Runtime ${v(ort)}`, ortNotices);
  const line = '='.repeat(78);
  fs.writeFileSync(out('third-party-notices.txt'), `Dubmotion ${version}\n${REPOSITORY}\n\n${list.trim()}\n${[...texts.values()].map((x) => `\n\n${line}\n${x.names.join(', ')}\n${line}\n\n${x.t}\n`).join('')}`);
}

// Last: take out what looks like remote code, then refuse anything the store or PRIVACY.md would not allow.
cleanPackage(OUT);
const found = inspectPackage(OUT, { base, local });
if (found.length) stop(`${found.length} problem(s) in the package\n  ${found.join('\n  ')}`);
const bytes = walk(OUT).reduce((n, f) => n + fs.statSync(out(f)).size, 0);
console.log(`Dubmotion ${version}${local ? ' (local)' : ''}: ${path.relative(ROOT, OUT)}, ${(bytes / 1e6).toFixed(1)} MB, models from ${base}`);
