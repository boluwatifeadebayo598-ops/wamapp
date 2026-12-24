import { buildRules, isCompanyWords, translateWith } from './termsTextCore.ts';
import { getOrgTerms, subscribeOrgTerms } from './orgTermsStore';

/**
 * Installs the global `__wamT(text)` that the build step (plugins/babel-terms.js) puts around the app's FIXED wording.
 * Imported first by index.js, so it exists before any screen renders. Company words (the default) = returns the text as is.
 */
let rules: ReturnType<typeof buildRules> = [];
const cache = new Map<string, string>();

function refresh() {
  const t = getOrgTerms();
  rules = isCompanyWords(t) ? [] : buildRules(t);
  cache.clear();
}
subscribeOrgTerms(refresh);
refresh();

function wamT(text: string): string {
  if (rules.length === 0) return text;
  const hit = cache.get(text);
  if (hit !== undefined) return hit;
  const out = translateWith(rules, text);
  if (cache.size > 4000) cache.clear();
  cache.set(text, out);
  return out;
}

(globalThis as unknown as { __wamT: (text: string) => string }).__wamT = wamT;
