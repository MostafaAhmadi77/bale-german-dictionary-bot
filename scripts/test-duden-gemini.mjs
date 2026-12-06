// تست خط لوله‌ی معنی v12 (Duden + Gemini) — در v13 مسیر پشتیبان وقتی منبع فارسی نیست:  node scripts/test-duden-gemini.mjs [--live-gemini]
// ۱) پارس زنده‌ی duden.de برای کلمه‌های نمونه
// ۲) lookupGerman بدون کلید Gemini → باید بدون خطا به پشتیبان برگردد (geminiStatus = no_key)
// ۳) lookupGerman با Gemini ساختگی (mock روی fetch) → معنی‌به‌معنی فارسی، faSource = gemini
// ۴) Gemini خطای 500 → باز هم بدون خطا، با پشتیبان
// --live-gemini: به‌جای mock با GEMINI_API_KEY واقعیِ محیط تست می‌کند.

import { fetchDuden } from '../lib/duden.js';
import { validateSenseJson } from '../lib/sense-translate.js';
import { kv } from '../lib/store.js';
import { FA_HOST } from '../lib/fa-source.js';

const WORDS = ['außer', 'Hund', 'Bank', 'laufen', 'schön', 'umfahren', 'Schloss'];
const liveGemini = process.argv.includes('--live-gemini');
let failed = 0;
const check = (name, cond) => { console.log(`${cond ? '✅' : '❌'} ${name}`); if (!cond) failed++; };

// ---------- ۱) Duden زنده ----------
const dudenOk = {};
for (const w of WORDS) {
  const d = await fetchDuden(w);
  dudenOk[w] = Boolean(d);
  check(`duden ${w}: ${d ? d.entries.map((e) => `${e.slug} (${e.wordType}, ${e.senses.length} senses)`).join(' | ') : 'null'}`, Boolean(d));
  if (w === 'außer' && d) check('außer: Präposition mit Dativ', d.entries.some((e) => e.wordType === 'Präposition' && e.rektion === 'mit Dativ'));
  if (w === 'Hund' && d) check('Hund: der / Hunde', d.entries[0].article === 'der' && d.entries[0].plural === 'Hunde');
  if (w === 'Bank' && d) check('Bank: 2 homographs (Bänke / Banken)', d.entries.length >= 2 && d.entries.map((e) => e.plural).join() === 'Bänke,Banken');
  if (w === 'umfahren' && d) check('umfahren: 2 homographs', d.entries.length === 2);
  if (w === 'Schloss' && d) check('Schloss: lowercase "schloss" excluded', d.entries.every((e) => e.headword === 'Schloss'));
}

// ---------- validator ----------
const vin = { entries: [{ senses: [{ id: '1a' }, { id: '1b' }] }] };
check('validator rejects garbage', validateSenseJson('not json', vin) === null);
check('validator drops latin / sentences', validateSenseJson('{"primary":"سگ","entries":[{"e":1,"senses":[{"id":"1a","fa":"dog"},{"id":"1b","fa":"سگ نر"}]}]}', vin)
  ?.entries[0].senses.map((s) => s.fa).join('|') === '|سگ نر');

// ---------- mock Gemini ----------
const realFetch = globalThis.fetch;
let geminiMode = 'ok';
let geminiCalls = 0;
function mockGemini(body) {
  const prompt = JSON.parse(body).contents[0].parts[0].text;
  const entries = [];
  for (const m of prompt.matchAll(/\[E(\d+)\.([^\]]+)\]/g)) {
    const e = Number(m[1]);
    (entries[e - 1] ||= { e, primary: `معنی${'ی'.repeat(e)}`, senses: [] }).senses.push({ id: m[2], fa: `معادل ${m[2].replace(/[0-9a-z]/g, '')}`.trim() || 'معادل', gloss: null });
  }
  return { primary: entries.map((e) => e.primary).join('، '), en: 'mock', entries };
}
// v13: منبع فارسی اولویت اول معنی فارسی است و وقتی کلمه را پوشش دهد Gemini صدا زده نمی‌شود.
// این اسکریپت مسیرِ پشتیبانِ Duden+Gemini را تست می‌کند، پس منبع فارسی اینجا «در دسترس نیست» (503).
// مسیر منبع فارسی: scripts/test-fa-source.mjs
globalThis.fetch = async (url, opts) => {
  if (String(url).includes(FA_HOST)) return new Response('blocked in this test', { status: 503 });
  return realFetch(url, opts);
};
const noFaSrcFetch = globalThis.fetch;
if (!liveGemini) {
  globalThis.fetch = async (url, opts) => {
    if (String(url).includes('generativelanguage.googleapis.com')) {
      geminiCalls++;
      if (geminiMode === 'fail') return new Response('{"error":"boom"}', { status: 500 });
      const out = mockGemini(opts.body);
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(out) }] } }] }), { status: 200 });
    }
    return noFaSrcFetch(url, opts);
  };
}

const { lookupGerman, dictCacheKey, formatEntry } = await import('../lib/dictionary.js');
const fresh = async (w, opts) => {
  for (const k of [w, w.toLowerCase(), w.charAt(0).toUpperCase() + w.slice(1)]) await kv.del(dictCacheKey(k));
  return lookupGerman(w, opts);
};

// ---------- ۲) بدون کلید ----------
const savedKey = process.env.GEMINI_API_KEY;
delete process.env.GEMINI_API_KEY;
for (const w of ['Hund', 'außer']) {
  const e = await fresh(w, { fast: true });
  check(`no-key ${w}: found, geminiStatus=${e.geminiStatus}, source=${e.source}, persian=${e.persian}`,
    e.found && e.geminiStatus === 'no_key' && Array.isArray(e.senses));
}

// ---------- ۳) Gemini (mock یا واقعی) ----------
process.env.GEMINI_API_KEY = liveGemini ? savedKey : 'fake-key-for-mock';
if (liveGemini && !savedKey) { console.log('⚠️ --live-gemini بدون GEMINI_API_KEY'); process.exit(1); }
const samples = {};
for (const w of WORDS) {
  const e = await fresh(w, { fast: true });
  samples[w] = e;
  const withFa = (e.senses || []).filter((s) => s.fa).length;
  check(`gemini ${w}: found=${e.found} source=${e.source} faSource=${e.faSource} persian=${e.persian} senses=${e.senses?.length} withFa=${withFa}`,
    e.found && e.geminiStatus === 'ok' && withFa > 0 && (e.faSource === 'gemini' || e.faSource === 'override'));
  if (dudenOk[w]) check(`${w}: source duden`, e.source === 'duden');
}
check('außer: rektion mit Dativ on entry', samples['außer']?.rektion === 'mit Dativ');
console.log('\n----- formatEntry(Bank) -----\n' + formatEntry(samples.Bank));

// ---------- ۴) Gemini خطا ----------
geminiMode = 'fail';
const ef = await fresh('Schloss', { fast: true });
check(`gemini-fail Schloss: found=${ef.found} geminiStatus=${ef.geminiStatus} persian=${ef.persian}`,
  liveGemini || (ef.found && ef.geminiStatus === 'http' && ef.faSource !== 'gemini'));

if (!liveGemini) console.log(`(mock Gemini calls: ${geminiCalls})`);
console.log(failed ? `\n❌ ${failed} تست رد شد` : '\n🎉 همه‌ی تست‌ها پاس شدند');
process.exit(failed ? 1 : 0);
