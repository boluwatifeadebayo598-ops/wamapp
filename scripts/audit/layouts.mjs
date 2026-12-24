// Verify every <Tabs.Screen name=...> / <Stack.Screen name=...> in a _layout resolves to a file/dir sibling.
import fs from 'fs'; import path from 'path';
const root = path.resolve(new URL('../..', import.meta.url).pathname);
function walk(d, out=[]) { for (const f of fs.readdirSync(d)) { const p = path.join(d,f); if (fs.statSync(p).isDirectory()) walk(p,out); else out.push(p);} return out; }
let bad=0;
for (const f of walk(path.join(root,'app')).filter(f=>/_layout\.tsx$/.test(f))) {
  const dir = path.dirname(f); const src = fs.readFileSync(f,'utf8');
  for (const m of src.matchAll(/(?:Tabs|Stack)\.Screen[^>]*?name=["']([^"']+)["']/gs)) {
    const n = m[1]; const cands=[path.join(dir,n+'.tsx'),path.join(dir,n+'.ts'),path.join(dir,n,'_layout.tsx'),path.join(dir,n,'index.tsx')];
    if (!cands.some(fs.existsSync)) { bad++; console.log('LAYOUT-SCREEN-MISSING', path.relative(root,f), n); }
  }
}
console.log('layout issues:', bad);
// Every direct child route of a Tabs layout must be declared (else unexpected extra tab shows up)
for (const g of fs.readdirSync(path.join(root,'app')).filter(x=>/^\(.+\)$/.test(x))) {
  const dir = path.join(root,'app',g); const src = fs.readFileSync(path.join(dir,'_layout.tsx'),'utf8');
  const declared = new Set([...src.matchAll(/Tabs\.Screen[^>]*?name=["']([^"']+)["']/gs)].map(m=>m[1]));
  for (const c of fs.readdirSync(dir)) { if (c.startsWith('_')) continue; const n=c.replace(/\.tsx?$/,''); if (!declared.has(n)) { bad++; console.log('UNDECLARED-TAB-CHILD', g, n); } }
  // hidden ones must have href:null except 5 visible
  const vis = [...src.matchAll(/<Tabs\.Screen\s+name="([^"]+)"\s+options=\{\{\s*title/g)].map(m=>m[1]);
  console.log(g, 'visible tabs:', vis.join(','));
}
console.log('total issues:', bad);
