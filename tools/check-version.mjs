// One version everywhere: package.json, extension/manifest.json, the tag and both changelogs.
//
//   node tools/check-version.mjs                      package.json and the manifest agree
//   node tools/check-version.mjs --tag v1.2.0         ... and the tag, and both changelogs have the version
//   node tools/check-version.mjs --tag v1.2.0 --notes out.md   ... and the release notes are written to out.md
//
// Chrome takes numbers only ("1.2.0"). A test version is "1.2.0-beta.1" in package.json and in the manifest's
// version_name, and "1.2.0" in the manifest's version.
import fs from 'node:fs';

export function versionProblems({ pkg, manifest, tag = null }) {
  const out = [];
  const v = pkg.version;
  if (!/^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/.test(v)) out.push(`package.json: "${v}" is not a version such as 1.2.0`);
  const [base, pre] = v.split(/-(.*)/s);
  if (manifest.version !== base) out.push(`manifest.json says ${manifest.version}, package.json says ${v}`);
  if (pre && manifest.version_name !== v) out.push(`a test version needs "version_name": "${v}" in the manifest`);
  if (!pre && manifest.version_name && manifest.version_name !== v) out.push(`manifest.json: version_name is ${manifest.version_name}`);
  if (tag && tag !== 'v' + v) out.push(`the tag is ${tag}, the files say ${v}`);
  return out;
}

// The text under "## [1.2.0] - 2027-01-15", up to the next version. null: no such section, or an empty one.
export function changelogSection(text, version) {
  const lines = text.split(/\r?\n/);
  const start = lines.findIndex((l) => l.startsWith(`## [${version}]`));
  if (start < 0) return null;
  let end = lines.findIndex((l, i) => i > start && /^## |^\[[^\]]+\]: /.test(l));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join('\n').trim() || null;
}

if (import.meta.main) {
  const arg = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
  const read = (f) => fs.readFileSync(f, 'utf8');
  const pkg = JSON.parse(read('package.json'));
  const tag = arg('--tag');
  const out = versionProblems({ pkg, manifest: JSON.parse(read('extension/manifest.json')), tag });
  if (tag) {
    const en = changelogSection(read('CHANGELOG.md'), pkg.version);
    const tr = changelogSection(read('CHANGELOG.tr.md'), pkg.version);
    if (!en) out.push(`CHANGELOG.md has no text for ${pkg.version}`);
    if (!tr) out.push(`CHANGELOG.tr.md has no text for ${pkg.version}`);
    if (!out.length && arg('--notes')) fs.writeFileSync(arg('--notes'), `${en}\n\n<details>\n<summary><b>Türkçe</b></summary>\n\n${tr}\n\n</details>\n`);
  }
  for (const p of out) console.log(process.env.GITHUB_ACTIONS ? `::error::${p}` : p);
  if (!out.length) console.log(`version ${pkg.version}`);
  if (process.env.GITHUB_OUTPUT && !out.length) fs.appendFileSync(process.env.GITHUB_OUTPUT, `version=${pkg.version}\nprerelease=${pkg.version.includes('-')}\n`);
  process.exitCode = out.length ? 1 : 0;
}
