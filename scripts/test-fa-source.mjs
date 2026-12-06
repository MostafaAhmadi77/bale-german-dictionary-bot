// تست منبع فارسی (v13):  node scripts/test-fa-source.mjs
// ۱) پارس آفلاین نمونه‌ی ذخیره‌شده‌ی außer (اگر /workspace/work/bam.html یا FASRC_SAMPLE موجود باشد)
// ۲) واکشی زنده‌ی برای ۷ کلمه + کلمه‌ی ناموجود + تایم‌اوت
// ۳) lookupGerman زنده: persian از منبع فارسی، faSource=faSrc، Gemini صدا زده نمی‌شود (fetch شمرده می‌شود)
// ۴) منبع فارسی در دسترس نیست (mock 503) → مسیر قبلی Duden+Gemini(mock) بدون خطا

import fs from 'node:fs';
import { FA_HOST, fetchFaSrc, parseFaSrc, rektionFromFaSrc } from '../lib/fa-source.js';
import { kv } from '../lib/store.js';

const WORDS = ['außer', 'Hund', 'Bank', 'laufen', 'Schloss', 'umfahren', 'schön'];
let failed = 0;
const check = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) failed++; };

// ---------- ۱) آفلاین ----------
const sample = process.env.FASRC_SAMPLE || '/workspace/work/bam.html';
if (fs.existsSync(sample)) {
  const p = parseFaSrc(fs.readFileSync(sample, 'utf8'));
  const e = p?.entries?.[0];
  check('offline außer: Präposition, IPA, mit Dativ', e?.wordType === 'Präposition' && e.ipa === 'ˈaʊ̯sɐ' && e.rektion === 'mit Dativ');
  check('offline außer: senses به‌جز / خارج از (بیرون)', e?.senses[0].fa === 'به‌جز' && e.senses[1].fa === 'خارج از' && e.senses[1].faAlt.includes('بیرون'));
  check('offline außer: examples de+fa, usage, syn/ant',
    e?.senses[0].examples.length === 3 && e.senses[0].examples[0].fa?.startsWith('به‌جز')
    && /کاربرد واژه/.test(e.senses[0].usage?.title || '') && e.senses[1].antonyms.includes('innerhalb'));
} else {
  console.log(`(offline sample ${sample} not found — skipped)`);
}
check('rektion mapping', rektionFromFaSrc('dative') === 'mit Dativ' && rektionFromFaSrc('accusative/dative') === 'mit Akkusativ oder Dativ');
check('parse garbage → null', parseFaSrc('<html>nothing</html>') === null);

// ---------- ۲) زنده ----------
const live = {};
for (const w of WORDS) {
  const t = Date.now();
  const b = await fetchFaSrc(w);
  live[w] = b;
  check(`faSrc ${w} (${Date.now() - t}ms): ${b ? b.entries.map((e) => `${e.article ? e.article + ' ' : ''}${e.headword} [${e.wordType}] ${e.senses.map((s) => s.fa).join(' / ')}`).join(' | ') : 'null'}`,
    Boolean(b && b.entries[0].senses[0].fa));
}
check('Hund: der / Hunde / سگ', live.Hund?.entries[0].article === 'der' && live.Hund.entries[0].plural === 'Hunde' && live.Hund.entries[0].senses[0].fa === 'سگ');
check('Bank: بانک + نیمکت', ['بانک', 'نیمکت'].every((f) => live.Bank?.entries.some((e) => e.senses.some((s) => s.fa === f))));
check('Schloss: قصر + قفل', ['قصر', 'قفل'].every((f) => live.Schloss?.entries.some((e) => e.senses.some((s) => s.fa === f))));
check('laufen: verb forms lief/gelaufen/sein', live.laufen?.entries[0].verb?.past === 'lief' && /sein/.test(live.laufen.entries[0].verb.auxiliary || ''));
check('schön: Adjektiv + Adverb entries', live['schön']?.entries.map((e) => e.wordType).join() === 'Adjektiv,Adverb');
check('umfahren: ≥2 senses', live.umfahren?.entries[0].senses.length >= 2);
check('examples have Persian', WORDS.every((w) => !live[w] || live[w].entries.some((e) => e.senses.some((s) => s.examples.some((x) => x.fa)))));
check('not found → null', (await fetchFaSrc('qxzzyvbnwort')) === null);
check('timeout → null', (await fetchFaSrc('Hund', { timeoutMs: 30 })) === null);
check('empty → null', (await fetchFaSrc('')) === null);

// ---------- ۳) lookupGerman زنده (Gemini نباید صدا زده شود) ----------
const realFetch = globalThis.fetch;
let geminiCalls = 0;
let faSrcDown = false;
globalThis.fetch = async (url, opts) => {
  const u = String(url);
  if (u.includes('generativelanguage.googleapis.com')) {
    geminiCalls++;
    // mock: هر معنی «معادل»
    const prompt = JSON.parse(opts.body).contents[0].parts[0].text;
    const entries = [];
    for (const m of prompt.matchAll(/\[E(\d+)\.([^\]]+)\]/g)) {
      const e = Number(m[1]);
      (entries[e - 1] ||= { e, primary: 'معنی جمینای', senses: [] }).senses.push({ id: m[2], fa: 'معادل جمینای', gloss: null });
    }
    const out = { primary: 'معنی جمینای', en: 'mock', entries };
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }), { status: 200 });
  }
  if (faSrcDown && u.includes(FA_HOST)) return new Response('down', { status: 503 });
  return realFetch(url, opts);
};
process.env.GEMINI_API_KEY = process.env.GEMINI_API_KEY || 'fake-key-for-mock';

const { lookupGerman, dictCacheKey, formatEntry } = await import('../lib/dictionary.js');
const fresh = async (w, opts) => {
  for (const k of [w, w.toLowerCase(), w.charAt(0).toUpperCase() + w.slice(1)]) await kv.del(dictCacheKey(k));
  return lookupGerman(w, opts);
};
const samples = {};
const before = geminiCalls;
for (const w of WORDS) {
  const t = Date.now();
  const e = await fresh(w, { fast: true });
  samples[w] = e;
  const bs = (e.faSrc?.entries || []).flatMap((x) => x.senses);
  check(`lookup ${w} (${Date.now() - t}ms): persian=${e.persian} faSource=${e.faSource} meaningSource=${e.meaningSource} source=${e.source} gemini=${e.geminiStatus} faSrcSenses=${bs.length}`,
    e.found && e.meaningSource === 'faSrc' && (e.faSource === 'faSrc' || e.faSource === 'override') && bs.length > 0);
}
check(`Gemini not called when fa-source covers (calls=${geminiCalls - before})`, geminiCalls === before);
check('außer: persian به‌جز, rektion mit Dativ', samples['außer'].persian === 'به‌جز' && samples['außer'].rektion === 'mit Dativ');
check('Bank: Duden still supplies German definitions', samples.Bank.source === 'duden' ? samples.Bank.definitions.length > 0 : true);
check('backward-compatible fields kept', ['word', 'persian', 'definitions', 'examples', 'senses', 'synonyms'].every((k) => k in samples.Hund));
console.log('\n----- formatEntry(außer) -----\n' + formatEntry(samples['außer']));
console.log('\n----- formatEntry(schön) -----\n' + formatEntry(samples['schön']));

// ---------- ۴) منبع فارسی در دسترس نیست → Duden + Gemini ----------
faSrcDown = true;
const ef = await fresh('Hund', { fast: true });
check(`faSrc down Hund: faSource=${ef.faSource} gemini=${ef.geminiStatus} persian=${ef.persian} faSrc=${ef.faSrc}`,
  ef.found && ef.faSrc === null && ef.meaningSource !== 'faSrc' && (ef.geminiStatus === 'ok' || ef.faSource === 'override'));
faSrcDown = false;

// خروجی برای گزارش
const report = {};
for (const w of ['außer', 'Bank', 'Schloss', 'umfahren']) {
  const e = samples[w];
  report[w] = {
    persian: e.persian, faSource: e.faSource, meaningSource: e.meaningSource, geminiStatus: e.geminiStatus,
    senses: (e.faSrc?.entries || []).flatMap((x) => x.senses.map((s) => ({ wordType: x.wordType, ...s }))).slice(0, 2)
      .map((s) => ({ id: s.id, wordType: s.wordType, fa: s.fa, faAlt: s.faAlt, synonyms: s.synonyms, antonyms: s.antonyms, example: s.examples[0] || null, usage: s.usage?.title || null })),
  };
}
if (process.env.FASRC_REPORT) fs.writeFileSync(process.env.FASRC_REPORT, JSON.stringify(report, null, 2));

console.log(failed ? `\n❌ ${failed} تست رد شد` : '\n🎉 همه‌ی تست‌های منبع فارسی پاس شدند');
process.exit(failed ? 1 : 0);
