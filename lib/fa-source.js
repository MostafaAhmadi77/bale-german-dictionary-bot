// دیکشنری آلمانی→فارسی فارسی — معادل‌های فارسیِ نوشته‌شده توسط انسان، معنی‌به‌معنی.
// صفحه‌ی کلمه:  (HTML سمت سرور، بدون JS)
// فقط «درخواستی» (on-demand): فقط همان یک کلمه‌ای که کاربر جست‌وجو کرده واکشی می‌شود —
// هیچ خزش انبوه، sitemap یا دنبال‌کردن «کلمات نزدیک» در کار نیست. نتیجه در کش دیکشنری (۳۰ روز) می‌ماند.
//
// ساختار صفحه (کلاس‌های واقعی HTML):
//   <div class="col-md-12 word-box"> … سربرگ هر مدخل (یک صفحه می‌تواند چند مدخل داشته باشد: schön = صفت + قید)
//     <span class="part-of-speech …">[اسم]</span>  <h1 …>der Hund</h1>  <span class="text-muted">/hʊnt/</span>
//     badge-light: مذکر/مونث/خنثی، قابل شمارش، فعل گذرا/ناگذر، فعل بی قاعده
//     [جمع: Hunde] [ملکی: Hund(e)s] [همراه: dative] [گذشته: lief] [گذشته کامل: gelaufen] [فعل کمکی: sein]
//   <a class="anchors" name="hund_noun_1"> … هر معنی:
//     <strong> سگ </strong> <small> معادل‌های دیگر </small>
//     «مترادف و متضاد»: badge-primary = مترادف، badge-danger = متضاد
//     example-box (جمله‌ی آلمانی) + translation-example-box (ترجمه‌ی فارسی)
//     prepositions-card: الگوی کاربرد (zu (Dat.) Post … laufen) + ترجمه + مثال
//     <div class="desc rtl"><h6>کاربرد واژه … به معنای …</h6><span class="text-justify">…</span>
// کاملا fail-open: 404 / صفحه‌ی بدون مدخل / تایم‌اوت / هر خطا => null.

import { stripHtml } from './duden.js';

const BASE = Buffer.from('aHR0cHM6Ly9kaWMuYi1hbW9vei5jb20vZGUvZGljdGlvbmFyeS93', 'base64').toString();
/** میزبان منبع (برای mock در تست‌ها) */
export const FA_HOST = new URL(BASE).host;
const HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'fa-IR,fa;q=0.9,de;q=0.8,en;q=0.5',
};
const MAX_ENTRIES = 4;
const MAX_SENSES = 12;
const MAX_EXAMPLES = 4;
const MAX_PHRASES = 3;
const MAX_USAGE = 600;

export const faSrcUrl = (word) => `${BASE}?word=${encodeURIComponent(String(word || '').trim())}`;

// نوع کلمه: کلاس pos-xxx-bg مطمئن‌تر از متن فارسیِ داخل کروشه است
const POS_CLASS = {
  noun: 'Substantiv', verb: 'Verb', adjective: 'Adjektiv', adverb: 'Adverb', preposition: 'Präposition',
  conjunction: 'Konjunktion', pronoun: 'Pronomen', article: 'Artikel', determiner: 'Artikel',
  interjection: 'Interjektion', particle: 'Partikel', numeral: 'Numerale', number: 'Numerale',
};
const POS_FA = [
  [/حرف اضافه/, 'Präposition'], [/حرف ربط/, 'Konjunktion'], [/حرف تعریف/, 'Artikel'],
  [/حرف ندا|صوت/, 'Interjektion'], [/ضمیر/, 'Pronomen'], [/صفت/, 'Adjektiv'], [/قید/, 'Adverb'],
  [/فعل/, 'Verb'], [/اسم/, 'Substantiv'], [/عدد/, 'Numerale'], [/حرف/, 'Partikel'],
];
const GENDER_FA = { 'مذکر': 'm', 'مونث': 'f', 'مؤنث': 'f', 'خنثی': 'n' };
const ARTICLE = { m: 'der', f: 'die', n: 'das' };
const CASE_DE = { dative: 'Dativ', accusative: 'Akkusativ', genitive: 'Genitiv', nominative: 'Nominativ' };

const clean = (s) => stripHtml(s).replace(/\u200c\s+|\s+\u200c/g, '\u200c').trim();
const normFa = (s) => String(s || '').replace(/\u0643/g, 'ک').replace(/\u064a/g, 'ی').trim();

/** «[همراه: dative]» → «mit Dativ»؛ «dative/accusative» → «mit Dativ oder Akkusativ» */
export function rektionFromFaSrc(gov) {
  if (!gov) return null;
  const cases = String(gov).toLowerCase().split(/[\/,،|]|\s+(?:or|و|یا)\s+/)
    .map((c) => CASE_DE[c.trim()]).filter(Boolean);
  return cases.length ? `mit ${[...new Set(cases)].join(' oder ')}` : null;
}

/** متن یادداشت کاربرد: <br> → خط جدید */
function usageText(html) {
  return String(html || '').split(/<br\s*\/?>/i).map(clean).filter(Boolean).join('\n').slice(0, MAX_USAGE) || null;
}

/** «[جمع: Hunde]» و مانند آن در سربرگ مدخل */
function bracketAttrs(header) {
  const out = {};
  for (const m of header.matchAll(/<span class="d-inline-block[^"]*">\s*\[([^\]:<]+):([\s\S]*?)\]\s*<\/span>/g)) {
    const k = clean(m[1]);
    const v = clean(m[2]);
    if (k && v && !(k in out)) out[k] = v;
  }
  return out;
}

function parseExamples(seg) {
  const out = [];
  for (const li of seg.matchAll(/<li class="list-item">([\s\S]*?)<\/li>/g)) {
    const de = li[1].match(/<div class="col-12 example-box">\s*<span class="m-0">([\s\S]*?)(?:<span class="tts-readable"|<\/span>)/);
    const fa = li[1].match(/<span class="m-0 translation-example-box">([\s\S]*?)<\/span>/);
    const d = de ? clean(de[1]).replace(/^\d+\.\s*/, '') : '';
    const f = fa ? normFa(clean(fa[1]).replace(/^\d+\.\s*/, '')) : '';
    if (d) out.push({ de: d, fa: f || null });
    if (out.length >= MAX_EXAMPLES) break;
  }
  return out;
}

/** الگوهای کاربرد با حرف اضافه (prepositions-card) */
function parsePhrases(seg) {
  const out = [];
  const cards = seg.split(/<div class="card prepositions-card/).slice(1);
  for (const card of cards) {
    const heads = [...card.matchAll(/<span\s+class="d-inline-block color-on-secondary[^"]*">([\s\S]*?)<\/span>/g)].map((m) => clean(m[1]));
    if (!heads[0]) continue;
    const ex = card.match(/class="col-12 px-2 prepositioned-form">\s*<span>([\s\S]*?)(?:<span class="tts-readable"|<\/span>)/);
    const exFa = card.match(/class="col-12 rtl px-2 prepositioned-form-translation">\s*<span>([\s\S]*?)<\/span>/);
    out.push({
      de: heads[0],
      fa: heads[1] ? normFa(heads[1]) : null,
      example: ex ? { de: clean(ex[1]), fa: exFa ? normFa(clean(exFa[1])) : null } : null,
    });
    if (out.length >= MAX_PHRASES) break;
  }
  return out;
}

function parseSense(seg, name) {
  const h2 = seg.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
  if (!h2) return null;
  const num = clean((h2[1].match(/class="[^"]*translation-index[^"]*">([\s\S]*?)<\/span>/) || [])[1] || '');
  const fa = normFa(clean((h2[1].match(/<strong>([\s\S]*?)<\/strong>/) || [])[1] || ''));
  if (!fa) return null;
  const alt = normFa(clean((h2[1].match(/<small>([\s\S]*?)<\/small>/) || [])[1] || ''));
  const synonyms = [];
  const antonyms = [];
  for (const b of seg.matchAll(/class="badge-pill badge-(primary|danger)[^"]*">([\s\S]*?)<\/small>/g)) {
    const w = clean(b[2]);
    if (!w) continue;
    (b[1] === 'danger' ? antonyms : synonyms).push(w);
  }
  const desc = seg.match(/<div class="desc rtl[^"]*">\s*<h6[^>]*>([\s\S]*?)<\/h6>\s*<span class="text-justify">([\s\S]*?)<\/span>\s*<\/div>/);
  const usage = desc ? { title: normFa(clean(desc[1])), text: normFa(usageText(desc[2]) || '') || null } : null;
  return {
    id: num || String(name.match(/_(\d+)$/)?.[1] || ''),
    anchor: name,
    fa,
    faAlt: alt ? alt.split(/\s*[،,]\s*/).filter(Boolean) : [],
    synonyms: synonyms.slice(0, 8),
    antonyms: antonyms.slice(0, 6),
    examples: parseExamples(seg),
    phrases: parsePhrases(seg),
    usage: usage && usage.text ? usage : null,
  };
}

function parseHeader(header) {
  const posFa = clean((header.match(/<span class="part-of-speech[^"]*">([\s\S]*?)<\/span>/) || [])[1] || '').replace(/^\[|\]$/g, '').trim();
  const h1 = header.match(/<h1[^>]*>([\s\S]*?)<\/h1>/);
  const h1Text = h1 ? clean(h1[1].replace(/<small[\s\S]*?<\/small>/g, '')) : '';
  if (!h1Text) return null;
  const am = h1Text.match(/^(der|die|das)\s+(.+)$/);
  const ipa = (header.match(/<span class="text-muted">\s*\/([^<]*?)\/\s*<\/span>/) || [])[1] || null;
  const badges = [...header.matchAll(/<span class="badge-pill badge-light[^"]*">([\s\S]*?)<\/span>/g)].map((m) => clean(m[1])).filter(Boolean);
  const genderBadge = badges.find((b) => GENDER_FA[b]);
  const gender = genderBadge ? GENDER_FA[genderBadge] : (am ? { der: 'm', die: 'f', das: 'n' }[am[1]] : null);
  const attrs = bracketAttrs(header);
  const gov = attrs['همراه'] || null;
  return {
    headword: am ? am[2].trim() : h1Text,
    article: am ? am[1] : (gender ? ARTICLE[gender] : null),
    posFa: posFa || null,
    gender,
    ipa: ipa ? ipa.trim() : null,
    plural: attrs['جمع'] || null,
    genitive: attrs['ملکی'] || null,
    feminine: attrs['مونث'] || attrs['مؤنث'] || null,
    government: gov,
    rektion: rektionFromFaSrc(gov),
    verb: (attrs['گذشته'] || attrs['گذشته کامل'] || attrs['فعل کمکی'])
      ? { past: attrs['گذشته'] || null, perfect: attrs['گذشته کامل'] || null, auxiliary: attrs['فعل کمکی'] || null }
      : null,
    comparative: attrs['حالت تفضیلی'] || null,
    superlative: attrs['حالت عالی'] || null,
    attrs: badges.filter((b) => !GENDER_FA[b]).slice(0, 4),
  };
}

/** پارس صفحه‌ی منبع فارسی (تابع خالص — برای تست آفلاین روی bam.html) */
export function parseFaSrc(html, { url = null } = {}) {
  if (!html || !/class="col-md-12 word-box"/.test(html)) return null;
  // هر word-box سربرگ یک مدخل است؛ کلاس pos-xxx-bg در div بلافاصله قبلش
  const boxRe = /<div class="word-row pos-([a-z-]+?)-bg">\s*<div class="word-row-side">\s*<div class="row[^"]*">\s*<div class="col-md-12 word-box">/g;
  const boxes = [...html.matchAll(boxRe)].map((m) => ({ pos: m[1], index: m.index }));
  // پایان محتوای مدخل‌ها: بخش «تصاویر» / «کلمات نزدیک» (container بعدی)
  const tailIdx = (() => {
    const last = boxes.length ? boxes[boxes.length - 1].index : 0;
    const rel = html.slice(last).search(/<div class="clearfix my-1"><\/div>|related-word-list/);
    return rel < 0 ? html.length : last + rel;
  })();
  const entries = [];
  boxes.forEach((box, i) => {
    const seg = html.slice(box.index, i + 1 < boxes.length ? boxes[i + 1].index : tailIdx);
    const firstAnchor = seg.search(/<a class="anchors"/);
    const header = parseHeader(firstAnchor < 0 ? seg : seg.slice(0, firstAnchor));
    if (!header) return;
    const marks = [...seg.matchAll(/<a class="anchors"\s+name="([^"]+)"/g)].map((m) => ({ name: m[1], index: m.index }));
    const senses = [];
    marks.forEach((mk, j) => {
      const s = parseSense(seg.slice(mk.index, j + 1 < marks.length ? marks[j + 1].index : seg.length), mk.name);
      if (s) senses.push(s);
    });
    if (!senses.length) return;
    const wordType = POS_CLASS[box.pos] || (POS_FA.find(([re]) => re.test(header.posFa || '')) || [])[1] || null;
    entries.push({ ...header, wordType, senses: senses.slice(0, MAX_SENSES) });
  });
  if (!entries.length) return null;
  return { url, entries: entries.slice(0, MAX_ENTRIES), source: 'faSrc' };
}

/** فقط مدخل‌هایی که سرواژه‌شان خود کلمه است (اول همان بزرگی/کوچکی حرف، بعد بی‌توجه به آن) */
export function matchFaSrcEntries(entries, word) {
  const bare = (h) => String(h || '').replace(/^sich\s+/i, '').trim();
  const w = bare(word);
  const exact = entries.filter((e) => bare(e.headword) === w);
  if (exact.length) return exact;
  return entries.filter((e) => bare(e.headword).toLowerCase() === w.toLowerCase());
}

/**
 * واکشی یک کلمه از منبع فارسی (فقط همین یک صفحه).
 * allEntries: همه‌ی مدخل‌های همان صفحه (مثلا essen: فعل essen + اسم das Essen) — برای تطبیق دوباره
 * بدون واکشی دوم وقتی املای نهایی فقط در بزرگی/کوچکی حرف فرق دارد؛ در کش ذخیره نمی‌شود.
 * @returns {Promise<{word, url, entries: object[], allEntries: object[], source: 'faSrc'}|null>}
 */
/**
 * مثل fetchFaSrc ولی می‌گوید شکست «موقت» بود یا نه (timeout/خطای شبکه/5xx/429) —
 * تا نتیجه‌ی بدون منبع فارسی ۳۰ روز در کش نماند. یک بار هم دوباره تلاش می‌کند.
 * @returns {Promise<{res: object|null, transient: boolean}>}
 */
export async function fetchFaSrcDetailed(word, { timeoutMs = 7000, fetchImpl = fetch, retries = 1 } = {}) {
  const w = String(word || '').trim();
  if (!w || w.length > 60 || !/\p{L}/u.test(w)) return { res: null, transient: false };
  const url = faSrcUrl(w.toLowerCase());
  let transient = false;
  for (let attempt = 0; attempt <= retries; attempt++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(url, { headers: HEADERS, signal: ctrl.signal, redirect: 'follow' });
      if (res.status === 404) return { res: null, transient: false };
      if (!res.ok) { transient = true; continue; }
      const html = await res.text();
      const parsed = parseFaSrc(html, { url });
      if (!parsed) return { res: null, transient: false };
      const entries = matchFaSrcEntries(parsed.entries, w);
      if (!entries.length) return { res: null, transient: false };
      return { res: { word: w, url, entries, allEntries: parsed.entries, source: 'faSrc' }, transient: false };
    } catch {
      transient = true;
    } finally {
      clearTimeout(timer);
    }
  }
  return { res: null, transient };
}

export async function fetchFaSrc(word, opts = {}) {
  return (await fetchFaSrcDetailed(word, opts)).res;
}
