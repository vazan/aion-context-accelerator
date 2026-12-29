/** Builds release/: a self-contained plugin and local marketplace, with no dependencies to install. */
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.join(root, 'release');
if (!existsSync(path.join(root, 'dist/plugin/hook.js'))) throw new Error('run "pnpm run build" first');
rmSync(out, { recursive: true, force: true });
mkdirSync(out);
for (const item of ['dist', 'hooks', '.claude-plugin', 'LICENSE', 'NOTICE', 'sbom.cdx.json']) {
  cpSync(path.join(root, item), path.join(out, item), { recursive: true });
}
const { name, version, license } = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8'));
writeFileSync(path.join(out, 'package.json'), `${JSON.stringify({ name, version, license, private: true, type: 'module' }, null, 2)}\n`);
const marketplace = {
  name: 'aion',
  description: 'AION context tools',
  owner: { name: 'AION' },
  plugins: [{ name, source: './', description: 'Shortens noisy command output locally and keeps the original recoverable.' }],
};
writeFileSync(path.join(out, '.claude-plugin/marketplace.json'), `${JSON.stringify(marketplace, null, 2)}\n`);
console.log(out);
