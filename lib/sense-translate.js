// معنی فارسیِ «هر معنی» (sense) با Gemini — به‌جای ترجمه‌ی کلمه‌به‌کلمه‌ی بی‌زمینه‌ی MyMemory.
// ورودی: کلمه‌ی آلمانی، نوع کلمه، معنی‌های شماره‌دارِ آلمانی (Duden یا ویکی‌واژه) + مثال‌ها،
// و ترجمه‌های فارسی/انگلیسیِ خود ویکی‌واژه به‌عنوان «راهنما».
// خروجی: JSON سخت‌گیرانه — برای هر معنی یک معادل فارسیِ کوتاه (۱–۳ کلمه) + توضیح کوتاه اختیاری،
// و یک معنی اصلیِ کلی. هر پاسخ نامعتبر/خطا/تایم‌اوت => { ok: false } (فراخواننده سراغ پشتیبان می‌رود).
// همان کلید (GEMINI_API_KEY) و همان مدل/سبک فراخوانِ lib/ai-check.js.

import { GEMINI_MODEL, GEMINI_ENDPOINT } from './ai-check.js';

const MAX_SENSES_SENT = 14;     // معنی‌های بیشتر (مثل ۲۰ معنی laufen) فقط هزینه/تأخیر اضافه می‌کنند
const MAX_EXAMPLES_SENT = 3;

const hasLatin = (s) => /[A-Za-z]/.test(s);
const hasPersian = (s) => /[\u0600-\u06FF]/.test(s);

const normFa = (s) => String(s || '')
  .replace(/\u0643/g, 'ک').replace(/\u064a/g, 'ی')
  .replace(/\s+/g, ' ')
  .trim()
  .replace(/^[«"'\-–—•*\s]+|[»"'\s.。]+$/g, '');

/** معادل کوتاه فارسی: فارسی، بدون حروف لاتین، بدون جمله (حداکثر ~۴ کلمه / ۴۰ کاراکتر) */
export function saneFaTerm(s, { maxLen = 40, maxWords = 5 } = {}) {
  if (typeof s !== 'string') return null;
  const t = normFa(s);
  if (!t || t.length > maxLen || !hasPersian(t) || hasLatin(t)) return null;
  if (/[.!?؟]/.test(t)) return null;
  if (t.split(/[\s،,]+/).filter(Boolean).length > maxWords) return null;
  return t;
}

/** توضیح کوتاه فارسی (اختیاری) */
export function saneFaGloss(s) {
  if (typeof s !== 'string') return null;
  const t = normFa(s);
  if (!t || t.length > 140 || !hasPersian(t)) return null;
  // چند کلمه‌ی لاتین (مثلا نام علمی) قابل قبول است ولی نه متن انگلیسی
  if ((t.match(/[A-Za-z]+/g) || []).length > 3) return null;
  return t;
}

const clip = (s, n) => { const t = String(s || '').trim(); return t.length > n ? t.slice(0, n - 1) + '…' : t; };

/**
 * @param {object} input
 *   word, wordType, source ('duden'|'wiktionary'),
 *   entries: [{ wortart, article, plural, rektion, senses: [{ id, text, usage, grammar, examples }] }],
 *   hints: { fa: string[], en: string[] }, extraExamples: string[]
 */
export function buildSensePrompt(input) {
  const lines = [];
  lines.push(
    'You are an expert German→Persian (Farsi) lexicographer writing a learner dictionary for Iranian students.',
    'Translate the MEANING of each numbered German sense below into Persian. Use the sense definition and its examples as context —',
    'never translate the bare word in isolation, and never confuse homographs (different entries E1, E2… are different words).',
    '',
    `German headword: ${input.word}`,
    `Source dictionary: ${input.source === 'duden' ? 'Duden' : 'Wiktionary (German)'}`,
  );
  input.entries.forEach((e, ei) => {
    lines.push('', `Entry E${ei + 1}: part of speech: ${e.wortart || input.wordType || 'unknown'}`
      + (e.article ? `; article: ${e.article}` : '')
      + (e.plural ? `; plural: ${e.plural}` : '')
      + (e.rektion ? `; governs: ${e.rektion}` : ''));
    e.senses.slice(0, MAX_SENSES_SENT).forEach((s) => {
      const tags = [s.usage, s.grammar].filter(Boolean).join('; ');
      lines.push(`  [E${ei + 1}.${s.id}] ${clip(s.text, 300)}${tags ? ` (${tags})` : ''}`);
      (s.examples || []).slice(0, MAX_EXAMPLES_SENT).forEach((x) => lines.push(`      e.g. ${clip(x, 140)}`));
    });
  });
  if (input.extraExamples?.length) {
    lines.push('', 'More usage examples (not tied to a sense):');
    input.extraExamples.slice(0, 4).forEach((x) => lines.push(`  - ${clip(x, 140)}`));
  }
  if (input.hints?.fa?.length) {
    lines.push('', `Persian translations listed by Wiktionary (hints only; may be incomplete or wrong): ${input.hints.fa.slice(0, 8).join('، ')}`);
  }
  if (input.hints?.en?.length) {
    lines.push(`English translations listed by Wiktionary (hints only): ${input.hints.en.slice(0, 6).join(', ')}`);
  }
  lines.push(
    '',
    'Rules:',
    '- "fa": the most accurate, natural Persian equivalent for THAT sense, 1–3 words, Persian script only, no Latin letters, no sentence, no trailing punctuation.',
    '- Verbs: use the Persian infinitive (مصدر), e.g. دویدن، رفتن. Nouns: singular noun. Adjectives: adjective. Prepositions/conjunctions: the equivalent Persian preposition/conjunction (e.g. «به‌جز»).',
    '- "gloss": optional short Persian clarification (max ~12 words) when "fa" alone is ambiguous; otherwise null.',
    '- "primary": the overall main Persian meaning(s) a learner should see first: the most common sense of each entry, joined with «، » (max 3 items).',
    '- "en": the main English equivalent (1–3 words) of the most common sense.',
    '- Return every sense id exactly as given (e.g. "1a"). Do not invent senses.',
    'Answer with ONLY this JSON (no markdown):',
    '{"primary":"…","en":"…","entries":[{"e":1,"primary":"…","senses":[{"id":"1a","fa":"…","gloss":null}]}]}',
  );
  return lines.join('\n');
}

/** اعتبارسنجی و نگاشت پاسخ مدل روی ورودی (تابع خالص — برای تست با پاسخ ساختگی) */
export function validateSenseJson(raw, input) {
  let v = raw;
  if (typeof raw === 'string') {
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) return null;
    try { v = JSON.parse(m[0]); } catch { return null; }
  }
  if (!v || typeof v !== 'object' || !Array.isArray(v.entries)) return null;
  const entries = input.entries.map((e, ei) => {
    const got = v.entries.find((x) => Number(x?.e) === ei + 1) || v.entries[ei] || {};
    const byId = new Map((Array.isArray(got.senses) ? got.senses : [])
      .filter((s) => s && s.id != null).map((s) => [String(s.id).replace(/^E\d+\./, ''), s]));
    const senses = e.senses.map((s) => {
      const g = byId.get(String(s.id));
      return { id: s.id, fa: saneFaTerm(g?.fa), gloss: saneFaGloss(g?.gloss) };
    });
    return { primary: saneFaTerm(got.primary, { maxLen: 60, maxWords: 8 }), senses };
  });
  const translated = entries.reduce((n, e) => n + e.senses.filter((s) => s.fa).length, 0);
  if (!translated) return null;
  let primary = saneFaTerm(v.primary, { maxLen: 70, maxWords: 9 });
  if (!primary) {
    const firsts = entries.map((e) => e.primary || e.senses.find((s) => s.fa)?.fa).filter(Boolean);
    primary = [...new Set(firsts)].slice(0, 3).join('، ') || null;
  }
  const en = typeof v.en === 'string' && /^[A-Za-z][A-Za-z ,'()-]{0,40}$/.test(v.en.trim()) ? v.en.trim() : null;
  return { primary, en, entries };
}

/**
 * @returns {Promise<{ok: true, primary, en, entries, model} | {ok: false, reason: 'no_key'|'no_senses'|'http'|'invalid'}>}
 */
export async function translateSenses(input, { timeoutMs = 12000, retries = 1, fetchImpl = fetch } = {}) {
  const key = null /* Gemini removed (Dec 2026) */;
  if (!key) return { ok: false, reason: 'no_key' };
  if (!input?.entries?.some((e) => e.senses?.length)) return { ok: false, reason: 'no_senses' };
  const body = JSON.stringify({
    contents: [{ parts: [{ text: buildSensePrompt(input) }] }],
    // مثل ai-check: بدون thinkingConfig (روی مدل lite خطای 400 می‌دهد)
    generationConfig: { temperature: 0.1, maxOutputTokens: 2048, responseMimeType: 'application/json' },
  });
  let res = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      res = await fetchImpl(GEMINI_ENDPOINT, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        signal: ctrl.signal,
        body,
      });
    } catch {
      res = null;
    } finally {
      clearTimeout(timer);
    }
    if (res?.ok) break;
    if (attempt < retries && (res === null || res.status === 503 || res.status === 429 || res.status >= 500)) {
      await new Promise((r) => setTimeout(r, 1200));
      continue;
    }
    return { ok: false, reason: 'http' };
  }
  try {
    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('') || '';
    const out = validateSenseJson(text, input);
    return out ? { ok: true, model: GEMINI_MODEL, ...out } : { ok: false, reason: 'invalid' };
  } catch {
    return { ok: false, reason: 'invalid' };
  }
}
