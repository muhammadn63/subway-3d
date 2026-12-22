import test from 'node:test'; import assert from 'node:assert/strict'; import { readFileSync, readdirSync } from 'node:fs';
test('no comment has swallowed code after it', () => {
  const bad = []; for (const d of ['../public/js/', '../']) for (const f of readdirSync(new URL(d, import.meta.url))) { if (!f.endsWith('.js') || f.includes('.min.')) continue; readFileSync(new URL(d + f, import.meta.url), 'utf8').split('\n').forEach((l, i) => { const m = /(?:^|[;{}\s])\/\/ (.*)$/.exec(l.replace(/https?:\/\//g, '').replace(/`[^`]*`|'[^']*'/g, '""')); if (m && (!/^\s*\/\//.test(l) && /[;}]\s*$/.test(m[1]) || /;\s*(for|if|const|let|return|\$\(|[a-z]\w*\.)|[a-z] (for|const|let) \(?\w+ (of|=) /.test(m[1]))) bad.push(f + ':' + (i + 1)); }); }
  assert.deepEqual(bad, []);
});
