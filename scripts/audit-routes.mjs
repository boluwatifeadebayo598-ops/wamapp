// Static audit of every route: role, route, back mechanism, load strategy. `node scripts/audit-routes.mjs` prints a markdown table
// (docs/NAV_SWEEP.md embeds it); `--check` exits 1 when a screen fetches live data with a bare effect and no cache/SWR hook.
import fs from 'node:fs';
import path from 'node:path';

const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk('app').filter((f) => f.endsWith('.tsx') && !f.endsWith('_layout.tsx'));
const rows = [];
let bad = 0;
// screens that do their own one-shot fetch on purpose (forms, token screens, auth)
const ONE_SHOT = /(login|forgot|reset-password|set-password|home-location|invite|onboarding|create-account|create-password|terms|privacy|index)\b/;
for (const f of files) {
  const m = f.match(/^app\/\((\w+)\)\/(.+)\.tsx$/);
  const role = m ? m[1] : 'public';
  const route = '/' + (m ? m[2] : f.replace(/^app\//, '').replace(/\.tsx$/, '')).replace(/\/index$/, '');
  const src = fs.readFileSync(f, 'utf8');
  const wrapper = src.split('\n').length < 40 && /export default|export \{/.test(src) && /from '\.\.\/\.\.\/\.\.\/src\/(components|screens)/.test(src);
  const swr = /useSwrFocus|useTeamDept|useCachedList|swrPeek|peekChat|useHomeData/.test(src);
  const effectFetch = /useFocusEffect|useEffect/.test(src) && /(list|load|fetch|get)[A-Z]\w*\(/.test(src);
  const back = /ScreenHeader|useChatBack|ChatThread|dismissTo|router\.back/.test(src) ? 'header/dismiss' : /tabFriendly/.test(src) ? 'tab root (history)' : wrapper ? 'shared component' : 'n/a';
  const load = swr ? 'SWR cache-first' : wrapper ? 'shared component' : effectFetch ? 'effect fetch' : 'static/local';
  const unsafe = load === 'effect fetch' && !ONE_SHOT.test(route) && role !== 'public' && !/\/(compose|create|edit|issue|decide|review|activation|promote|transfer|remove|select|bulk|raise|resolve|contest|sent|call|info|person|scheduled|saved|\[id\]|profile|why)/.test(route);
  if (unsafe) bad++;
  rows.push({ role, route, back, load, status: unsafe ? 'REVIEW' : 'ok' });
}
if (process.argv.includes('--check')) {
  if (bad) { console.log(rows.filter((r) => r.status === 'REVIEW').map((r) => `${r.role} ${r.route}`).join('\n')); console.log(`${bad} list screens without cache-first loading`); process.exit(1); }
  console.log(`audit-routes: ${rows.length} routes, 0 uncached list screens`);
} else {
  console.log('| Role | Route | Back | Load | Status |\n|---|---|---|---|---|');
  for (const r of rows.sort((a, b) => a.role.localeCompare(b.role) || a.route.localeCompare(b.route))) console.log(`| ${r.role} | \`${r.route}\` | ${r.back} | ${r.load} | ${r.status} |`);
}
