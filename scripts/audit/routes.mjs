// Static route audit: every navigation target string in app/ and src/ must resolve to a file under app/.
// Run: node scripts/audit/routes.mjs
import fs from 'fs';
import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const appFiles = walk(path.join(ROOT, 'app')).filter((f) => /\.(tsx|ts)$/.test(f));
const routes = appFiles.map((f) => path.relative(path.join(ROOT, 'app'), f).replace(/\.(tsx|ts)$/, '').replace(/\/index$/, '').replace(/^index$/, ''))
  .filter((r) => !r.endsWith('_layout'));
const groups = new Set();
const norm = (r) => r.split('/').filter((s) => !/^\(.*\)$/.test(s)).join('/');
const patterns = routes.map((r) => ({ raw: r, full: r, np: norm(r) }));
function matches(target) {
  let t = target.split('?')[0].split('#')[0].replace(/\/$/, '');
  if (t.startsWith('/')) t = t.slice(1);
  const segs = t.split('/');
  return patterns.some((p) => {
    const ps = p.full.split('/');
    // compare with groups kept (targets usually include the group) or dropped
    for (const cand of [ps, ps.filter((s) => !/^\(.*\)$/.test(s))]) {
      if (cand.length !== segs.length) continue;
      if (cand.every((c, i) => (c.startsWith('[') && segs[i] !== '') || c === segs[i])) return true;
    }
    return false;
  });
}
const srcFiles = [...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'src'))].filter((f) => /\.(tsx|ts)$/.test(f));
const bad = [];
let total = 0;
const re = /(?:push|replace|navigate|href|homeHref|Href)\s*[=:(]\s*\{?\s*[`'"](\/[^`'"]*)[`'"]/g;
const re2 = /(?:push|replace|navigate)\(\s*\{\s*pathname:\s*[`'"](\/[^`'"]*)[`'"]/g;
const pathnameRe = /pathname:\s*[`'"](\/[^`'"]*)[`'"]/g;
const literalRe = /[`'"](\/\((?:ceo|hr|branch|hod|worker|national|state|regional)\)[^`'"\s]*)[`'"]/g;
for (const f of srcFiles) {
  const txt = fs.readFileSync(f, 'utf8');
  const found = new Set();
  for (const rx of [re, re2, pathnameRe, literalRe]) { let m; rx.lastIndex = 0; while ((m = rx.exec(txt))) found.add(m[1]); }
  for (const t of found) {
    total++;
    // template literals with ${...} => replace by x for matching
    const probe = t.replace(/\$\{[^}]*\}/g, 'x');
    if (/^\/\((\w+)\)$/.test(probe) && routes.some((r) => r.startsWith(probe.slice(1) + '/'))) continue; // a role group root
    if (probe.startsWith('/x/') && ['ceo','hr','branch','hod','worker','national','state','regional'].every((g) => matches('/(' + g + ')' + probe.slice(2)))) continue;
    if (!matches(probe)) bad.push(`${path.relative(ROOT, f)}: ${t}`);
  }
}
console.log(`routes: ${routes.length}, navigation literals checked: ${total}`);
if (bad.length) { console.log('UNRESOLVED:'); bad.forEach((b) => console.log('  ' + b)); process.exitCode = 1; } else console.log('all navigation targets resolve');
