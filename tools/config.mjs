// The two addresses the build needs. They are here and nowhere else.

// This project's page: "Send on GitHub" and "Source code" in the settings open it.
export const REPOSITORY = 'https://github.com/cebersaban44-rgb/dubmotion';

// Where the extension downloads the speech models from (docs/MODELS.md). One of:
//   https://github.com/<owner>/<repository>/releases/download/models-v1/
//   https://huggingface.co/<owner>/<repository>/resolve/<40-character commit>/
// Both name one fixed version, so the files behind the address never change. Until it is set, a release build
// stops; "npm run build -- --local" works without it.
export const MODEL_BASE = 'NOT-SET';

export const LOCAL_BASE = 'http://localhost:5173/';

const GITHUB = /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/releases\/download\/models-v\d+\/$/;
const HUGGING_FACE = /^https:\/\/huggingface\.co\/[\w.-]+\/[\w.-]+\/resolve\/[0-9a-f]{40}\/$/;

// What is wrong with an address, or null.
export function modelBaseProblem(base) {
  if (base === 'NOT-SET') return 'the model address is not set: publish the models, then set MODEL_BASE in tools/config.mjs';
  if (GITHUB.test(base) || HUGGING_FACE.test(base)) return null;
  return `MODEL_BASE in tools/config.mjs is not a fixed version of a model release: ${base}`;
}

// GitHub does not let web pages read its downloads, so the extension needs permission for it and for the address
// it forwards to. Hugging Face allows it for everyone.
export const modelHosts = (base) => (GITHUB.test(base) ? ['https://github.com/*', 'https://release-assets.githubusercontent.com/*'] : []);

// The same for connect-src in the manifest, which lists every address the extension's pages may reach. Chrome also checks the
// address a download is forwarded to: Hugging Face sends large files on to a server under hf.co.
export function modelSources(base) {
  if (GITHUB.test(base)) return ['https://github.com', 'https://release-assets.githubusercontent.com'];
  if (HUGGING_FACE.test(base)) return ['https://huggingface.co', 'https://*.hf.co'];
  return /^http:/.test(base) ? [new URL(base).origin] : []; // a server on this computer, for a local build
}
