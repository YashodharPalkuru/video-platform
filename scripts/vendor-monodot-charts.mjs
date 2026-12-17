#!/usr/bin/env node
/**
 * Copies Monodot's chart components (LineChart, AreaChart, BarChart, DonutChart, Sparkline) from a design-studio
 * checkout into studio-ui/src/vendor/monodot-charts/, so the studio uses the real Monodot charts without needing the
 * GitHub Packages token. Run again after a chart change in design-studio:
 *
 *   node scripts/vendor-monodot-charts.mjs [path/to/design-studio]   (default ../design-studio)
 *
 * Only the chart modules come over. `Table` and `useStrings` from monodot.js are replaced by shim.js; the chart CSS
 * and chart colour tokens become charts.css, keyed to the studio's [data-theme].
 */
import {execSync} from 'node:child_process';
import {mkdirSync, readFileSync, writeFileSync} from 'node:fs';
import {join, resolve} from 'node:path';

const ds = resolve(process.argv[2] ?? join(process.cwd(), '..', 'design-studio'));
const src = join(ds, 'packages/react/src');
const out = resolve('studio-ui/src/vendor/monodot-charts');
mkdirSync(out, {recursive: true});
let sha = 'unknown';
try { sha = execSync('git rev-parse --short HEAD', {cwd: ds}).toString().trim(); } catch { /* not a git checkout */ }
const head = (f) => `// Copied from design-studio packages/react/src/${f} @ ${sha} by scripts/vendor-monodot-charts.mjs. Do not edit here.\n`;

for (const f of ['charts.js', 'chart.js', 'chart-geom.js', 'india.js', 'react-util.js', 'charts.d.ts']) {
  const text = readFileSync(join(src, f), 'utf8').replace(/from '\.\/monodot\.js'/g, "from './shim.js'");
  writeFileSync(join(out, f), head(f) + text);
}

// Chart rules from monodot.css: every rule that names md-chart, md-donut or md-spark.
// Whole top-level blocks (a rule or an @-block), so a rule over two lines stays whole.
const blocks = []; let cur = ''; let depth = 0;
for (const ch of readFileSync(join(src, 'monodot.css'), 'utf8')) { cur += ch; if (ch === '{') depth++; if (ch === '}' && --depth === 0) { blocks.push(cur.trim()); cur = ''; } }
const css = blocks.map((b) => b.replace(/^(\/\*[\s\S]*?\*\/\s*)+/, '')).filter((b) => /\.md-(chart|donut|spark)/.test(b.split('{')[0]) || (b.startsWith('@') && /\.md-(chart|donut|spark)/.test(b)));
const tokens = (file) => readFileSync(join(ds, 'dist/monodot/web', file), 'utf8').split('\n').filter((l) => /^\s*--chart-/.test(l)).map((l) => l.replace(/\s*\/\*\*.*\*\/\s*$/, '')).join('\n');
writeFileSync(join(out, 'charts.css'), [
  `/* Copied from design-studio (monodot.css chart rules + dist/monodot/web chart tokens) @ ${sha} by scripts/vendor-monodot-charts.mjs. Do not edit here. */`,
  '/* Monodot names the studio calls differently. */',
  '.md-chart, .md-spark { --space-2: 8px; --space-3: 12px; --space-4: 16px; --space-5: 20px; --ink-2: var(--ink2); --font-mono: "Space Mono", ui-monospace, monospace;',
  '  --type-body-font-size: 16px; --type-body-line-height: 1.5; --type-heading-font-weight: 500; --type-body-s-font-size: 13px; --type-body-s-line-height: 1.45;',
  '  --type-caption-font-size: 11px; --type-caption-letter-spacing: .02em; --type-heading-font-size: 22px; --type-display-m-font-weight: 500; --radius-sm: 4px; }',
  `:root, [data-theme="dark"] {\n${tokens('tokens.dark.css')}\n}`,
  `[data-theme="light"] {\n${tokens('tokens.light.css')}\n}`,
  ...css, '',
].join('\n'));
console.log(`monodot charts @ ${sha} -> ${out}`);
