// Run: node scripts/test-babel-terms.mjs   (checks the build step that wraps fixed wording for organisation titles)
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const babel = require('@babel/core');
const plugin = require('../plugins/babel-terms.js');
let n = 0, failed = 0;
const check = (name, cond, extra = '') => { n += 1; if (!cond) { failed += 1; console.error(`FAIL ${name} ${extra}`); } };
const run = (code, file = 'x.tsx') => babel.transformSync(code, { plugins: [plugin], parserOpts: { plugins: ['jsx', 'typescript'] }, filename: file, configFile: false, babelrc: false, compact: false, generatorOpts: { jsescOption: { minimal: true } } }).code;
// evaluate a snippet's transformed code with a fake translator to see the real result
const evalWith = (code, fn) => { const T = (s) => fn(s); return new Function('__wamT', `${code}`)(T); };

// JSX text
let out = run(`const A = () => <Text>Only HR/Admin and the CEO can approve.</Text>;`);
check('JSX text is wrapped', /__wamT\("Only HR\/Admin and the CEO can approve\."\)/.test(out), out);
out = run(`const A = () => (\n  <Text>\n    Ask your CEO\n    or HR for help\n  </Text>\n);`);
check('multi-line JSX text keeps React whitespace rules', /__wamT\("Ask your CEO or HR for help"\)/.test(out), out);
check('text without the words is untouched', !/__wamT/.test(run(`const A = () => <Text>Check in at your location</Text>;`)));
check('names and variables are never wrapped', !/__wamT/.test(run(`const A = ({name}) => <Text>{name}</Text>;`)));
// attributes
out = run(`const A = () => <Chip label="HOD" tone="teal" />;`);
check('display prop with a fixed string is wrapped', /label=\{__wamT\("HOD"\)\}/.test(out), out);
check('non-display props are untouched', !/__wamT/.test(run(`const A = () => <Chip kind="HOD" value="CEO" testID="Branch" />;`)));
out = run(`const A = () => <Text>{live ? 'ORG · HR/Admin & CEO approve' : 'DEMO'}</Text>;`);
check('conditional strings in JSX are wrapped', /\? __wamT\("ORG · HR\/Admin & CEO approve"\) : 'DEMO'/.test(out), out);
// template
out = run('const A = () => <Text>{`${name} becomes the Branch Manager of ${branch}`}</Text>;');
check('template pieces are wrapped, the variables are not', /name \+ __wamT\(" becomes the Branch Manager of "\) \+ branch/.test(out.replace(/\s+/g, ' ').replace(/\(""\s*\+\s*/, '(')) || /__wamT\(" becomes the Branch Manager of "\)/.test(out), out);
// Alert
out = run(`Alert.alert('Change Branch Manager?', 'Only HR/Admin can do this.', [{ text: 'OK' }]);`);
check('Alert title and message are wrapped', /Alert\.alert\(__wamT\("Change Branch Manager\?"\), __wamT\("Only HR\/Admin can do this\."\)/.test(out), out);
// object fields
out = run(`function f() { return { ok: false, error: 'Only the CEO can change this.' }; }`);
check('error field inside a function is wrapped', /error: __wamT\("Only the CEO can change this\."\)/.test(out), out);
out = run(`export const TILES = [{ title: 'People', subtitle: 'Invite Admin · HR · HOD · Worker' }];`);
check('module-level field becomes a getter (translated when READ, not when the file loads)', /get subtitle\(\) \{\s*return __wamT\("Invite Admin · HR · HOD · Worker"\);/.test(out), out);
const evaluated = new Function('__wamT', `${out.replace(/export /, '')}; return TILES;`)((s) => s.replace('HR', 'Admin Office'));
check('and the getter result is computed at read time', evaluated[0].subtitle === 'Invite Admin · Admin Office · HOD · Worker' && evaluated[0].title === 'People');
check('values / ids / keys are untouched', !/__wamT/.test(run(`const o = { value: 'HOD', id: 'Branch', kind: 'CEO', role: 'worker' };`)));
check('plain string constants are untouched (code, not wording)', !/__wamT/.test(run(`const ROLE = 'HOD'; if (appRole !== 'Branch Manager') {}`)));
// real files: every file under app/ and src/ must still compile after the plugin
let files = 0, wrapped = 0;
const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.tsx?$/.test(f.name) && !/(orgTerms|termsText|termsTextCore|legal|mock)\w*\.tsx?$/.test(f.name)) { try { const o = run(fs.readFileSync(p, 'utf8'), p); files += 1; wrapped += (o.match(/__wamT\(/g) || []).length; } catch (e) { check(`compiles: ${p}`, false, e.message.split('\n')[0]); } } } };
walk('app'); walk('src');
console.log(`(${files} files compiled, ${wrapped} fixed strings wrapped)`);
check('the whole app compiles with the plugin and wraps a real number of strings', files > 300 && wrapped > 150, `${files} files, ${wrapped} wraps`);
console.log(`${n - failed}/${n} babel-terms checks passed`);
if (failed) process.exit(1);
