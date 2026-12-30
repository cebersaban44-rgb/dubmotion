// The two addresses the build needs. They are here and nowhere else.

// This project's page: "Send on GitHub" and "Source code" in the settings open it.
export const REPOSITORY = 'https://github.com/cebersaban44-rgb/dubmotion';

// Where the extension downloads the speech models from (docs/MODELS.md):
//   https://huggingface.co/dubmotion/dubmotion-models/resolve/<40-character commit>/
// The commit is one fixed version: a later upload never changes what an installed extension downloads. A GitHub release
// (https://github.com/<owner>/<repository>/releases/download/models-v1/) with the same files would work too. Until it is
// set, a release build stops; "npm run build -- --local" works without it.
export const MODEL_BASE = 'https://huggingface.co/dubmotion/dubmotion-models/resolve/fb46b03392a9e8de7d05be4a374fc92a7c49c1fc/';

// The packs people may add in the settings if they like. [] leaves Whisper out: it is then not offered, and its runtime
// (rt/ort-tf, 27 MB) stays out of the package.
export const OPTIONAL_PACKS = [];

export const LOCAL_BASE = 'http://localhost:5173/';

const GITHUB = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\/models-v\d+\/$/;
const HUGGING_FACE = /^https:\/\/huggingface\.co\/[\w.-]+\/[\w.-]+\/resolve\/[0-9a-f]{40}\/$/;

// What is wrong with an address, or null.
export function modelBaseProblem(base) {
  if (base === 'NOT-SET') return 'the model address is not set: publish the models, then set MODEL_BASE in tools/config.mjs';
  if (GITHUB.test(base) || HUGGING_FACE.test(base)) return null;
  return `MODEL_BASE in tools/config.mjs is not a fixed version of a model release: ${base}`;
}

// Hugging Face lets every page read public files (it answers with Access-Control-Allow-Origin, and so does the server it
// forwards to), so the extension needs no permission for it. GitHub does not: there it needs one for the address and one
// for the address it forwards to, and a new permission turns an installed extension off until its user agrees.
export const modelHosts = (base) => (GITHUB.test(base) ? ['https://github.com/*', 'https://release-assets.githubusercontent.com/*'] : []);

// The same for connect-src in the manifest, which lists every address the extension's pages may reach. Chrome also checks the
// address a download is forwarded to: Hugging Face sends large files on to a server under hf.co (us.aws.cdn.hf.co in
// December 2026; the name depends on the place and has changed before) and serves small ones itself.
export function modelSources(base) {
  if (GITHUB.test(base)) return ['https://github.com', 'https://release-assets.githubusercontent.com'];
  if (HUGGING_FACE.test(base)) return ['https://huggingface.co', 'https://*.hf.co'];
  return /^http:/.test(base) ? [new URL(base).origin] : []; // a server on this computer, for a local build
}
