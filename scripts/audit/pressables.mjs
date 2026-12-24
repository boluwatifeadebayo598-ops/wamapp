// Static check: every <Pressable>/<TouchableOpacity>/<Button> has an onPress (or is a pure wrapper with a reason), and no handler is console-only/empty.
import fs from 'fs'; import path from 'path';
const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '../..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]);
const files = [...walk(path.join(ROOT, 'app')), ...walk(path.join(ROOT, 'src'))].filter((f) => /\.tsx$/.test(f) && !f.includes('data/mock'));
let issues = 0, tags = 0;
for (const f of files) {
  const t = fs.readFileSync(f, 'utf8');
  const re = /<(Pressable|TouchableOpacity|TouchableHighlight|Button)\b/g; let m;
  while ((m = re.exec(t))) {
    // read the opening tag with balanced braces until the matching '>'
    let i = m.index + m[0].length, depth = 0, q = null;
    for (; i < t.length; i++) {
      const c = t[i];
      if (q) { if (c === q && t[i - 1] !== '\\') q = null; continue; }
      if (c === '"' || c === "'" || c === '`') { q = c; continue; }
      if (c === '{') depth++; else if (c === '}') depth--;
      else if (c === '>' && depth === 0 && t[i - 1] !== '=') break;
    }
    const tag = t.slice(m.index, i + 1);
    tags++;
    const line = t.slice(0, m.index).split('\n').length;
    const hasPress = /\bonPress\s*=|\bonPressIn\s*=|\bonLongPress\s*=|\{\.\.\.\w+\}/.test(tag);
    if (!hasPress) { issues++; console.log(`NO onPress: ${path.relative(ROOT, f)}:${line}`); continue; }
    if (/onPress=\{\s*\(\)\s*=>\s*(\{\s*\}|undefined|null)\s*\}/.test(tag) || /onPress=\{\s*\(\)\s*=>\s*console\./.test(tag)) { issues++; console.log(`EMPTY/console onPress: ${path.relative(ROOT, f)}:${line}`); }
  }
}
console.log(`checked ${tags} touchables, ${issues} issues`);
