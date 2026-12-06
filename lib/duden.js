// Duden online (duden.de) — منبع اصلی معنی‌های آلمانی (Bedeutungen) برای هر کلمه.
// صفحه‌ی مدخل: https://www.duden.de/rechtschreibung/<slug>
// پیدا کردن slug: صفحه‌ی جست‌وجوی https://www.duden.de/suchen/dudenonline/<word>
// (هم‌نویسه‌ها slugهای جدا دارند: auszer_Praeposition / auszer_Konjunktion، Bank_Sitzgelegenheit / Bank_Geldinstitut).
// خروجی: تا ۳ مدخل هم‌نویسه، هر کدام با Wortart، آرتیکل/جنس، جمع/گرامر، Rektion، معنی‌ها + مثال‌ها، مترادف‌ها.
// کاملا fail-open: هر خطا/مسدودی/تایم‌اوت => null (مدخل از ویکی‌واژه ادامه پیدا می‌کند).
// پارسر بدون وابستگی (regex روی HTML) است؛ اگر Duden ساختار HTML را عوض کند، فقط null برمی‌گردد.

const BASE = 'https://www.duden.de';
const HEADERS = {
  'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36',
  accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'accept-language': 'de-DE,de;q=0.9,en;q=0.5',
};
const MAX_ENTRIES = 3;
const MAX_SENSES = 20;
const MAX_EXAMPLES = 5;

/** ß→sz، ä→ae، ö→oe، ü→ue، فاصله→_ (قاعده‌ی slug دودن) */
export function dudenSlug(word = '') {
  return String(word).trim()
    .replace(/ß/g, 'sz')
    .replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
    .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue')
    .replace(/\s+/g, '_');
}

const decodeEntities = (s) => String(s || '')
  .replace(/&nbsp;/g, ' ')
  .replace(/&shy;/g, '')
  .replace(/&lt;/g, '<')
  .replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"')
  .replace(/&#0?39;|&apos;/g, "'")
  .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
  .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
  .replace(/&amp;/g, '&');

/** HTML → متن ساده (حذف soft hyphen که دودن داخل کلمه‌ها می‌گذارد: au­ßer) */
export function stripHtml(s) {
  return decodeEntities(String(s || '')
    .replace(/<svg[\s\S]*?<\/svg>/g, '')
    .replace(/<[^>]+>/g, ' '))
    .replace(/\u00ad/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+([,;.:!?)])/g, '$1')
    .replace(/\(\s+/g, '(')
    .trim();
}

async function fetchHtml(url, timeoutMs = 7000) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, { headers: HEADERS, signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) return { status: res.status, html: null, url: res.url || url };
    const html = await res.text();
    return { status: res.status, html, url: res.url || url };
  } catch {
    return { status: 0, html: null, url };
  } finally {
    clearTimeout(timer);
  }
}

/** متن یک division (بخش) صفحه: از id="..." تا division بعدی */
function division(html, id) {
  const start = html.search(new RegExp(`<div class="division[^"]*"\\s+id="${id}"`));
  if (start < 0) return '';
  const rest = html.slice(start + 10);
  const next = rest.search(/<div class="division[^"]*"\s+id="|<\/article>/);
  return next < 0 ? rest : rest.slice(0, next);
}

/** مقدار یک tuple (Wortart، Gebrauch، Grammatik…) در یک تکه HTML */
function tupleVal(html, key) {
  const re = new RegExp(`<dt class="tuple__key">\\s*${key}[\\s\\S]*?</dt>\\s*<dd class="tuple__val">([\\s\\S]*?)</dd>`);
  const m = html.match(re);
  return m ? stripHtml(m[1]) : null;
}

function noteList(html, titleRe) {
  const out = [];
  const re = /<dl class="note">\s*<dt class="note__title">([\s\S]*?)<\/dt>\s*<dd>([\s\S]*?)<\/dd>\s*<\/dl>/g;
  for (const m of html.matchAll(re)) {
    if (!titleRe.test(stripHtml(m[1]))) continue;
    for (const li of m[2].matchAll(/<li>([\s\S]*?)<\/li>/g)) {
      const t = stripHtml(li[1]);
      if (t) out.push(t);
    }
  }
  return out;
}

const GENDER = { maskulin: 'm', feminin: 'f', neutrum: 'n' };
const ARTICLE = { m: 'der', f: 'die', n: 'das' };

/** «Substantiv, maskulin» → Substantiv؛ «starkes Verb» → Verb (سازگار با wordType ویکی‌واژه) */
export function normalizeWortart(wortart = '') {
  const w = String(wortart || '');
  if (/Substantiv/i.test(w)) return 'Substantiv';
  if (/Verb/i.test(w)) return 'Verb';
  if (/Adjektiv/i.test(w)) return 'Adjektiv';
  if (/Adverb/i.test(w)) return 'Adverb';
  if (/Präposition/i.test(w)) return 'Präposition';
  if (/Konjunktion/i.test(w)) return 'Konjunktion';
  if (/Pronomen/i.test(w)) return 'Pronomen';
  if (/Artikel/i.test(w)) return 'Artikel';
  if (/Interjektion/i.test(w)) return 'Interjektion';
  if (/Partikel/i.test(w)) return 'Partikel';
  if (/Numerale|Zahlwort/i.test(w)) return 'Numerale';
  return w.split(',')[0].trim() || null;
}

function parseSenses(html) {
  const sec = division(html, 'bedeutungen') || division(html, 'bedeutung');
  if (!sec) return [];
  const senses = [];
  const idRe = /id="Bedeutung-([0-9a-zα-ω]+)"/g;
  const marks = [...sec.matchAll(idRe)].map((m) => ({ id: m[1], index: m.index }));
  if (marks.length) {
    marks.forEach((mark, i) => {
      const seg = sec.slice(mark.index, i + 1 < marks.length ? marks[i + 1].index : sec.length);
      const textM = seg.match(/<div class="enumeration__text">([\s\S]*?)<\/div>/);
      let text = textM ? stripHtml(textM[1]) : '';
      if (!text) {
        // معنی بدون enumeration__text، فقط با tuple: «Kurzform für: Drehbank, Hobelbank…» (Bank 2a)
        for (const t of seg.matchAll(/<dt class="tuple__key">([\s\S]*?)<\/dt>\s*<dd class="tuple__val">([\s\S]*?)<\/dd>/g)) {
          const key = stripHtml(t[1]).replace(/:$/, '');
          if (/^(Gebrauch|Grammatik|Herkunft|Beispiele?)$/.test(key)) continue;
          text = `${key}: ${stripHtml(t[2])}`;
          break;
        }
      }
      if (!text) return;
      senses.push({
        id: mark.id,
        text: text.slice(0, 400),
        usage: tupleVal(seg, 'Gebrauch'),
        grammar: tupleVal(seg, 'Grammatik'),
        examples: noteList(seg, /^Beispiele?$/).slice(0, MAX_EXAMPLES),
      });
    });
  } else {
    // صفحه‌ی تک‌معنایی: <h2>Bedeutung</h2> <p>…</p>
    const p = sec.match(/<\/header>\s*<p>([\s\S]*?)<\/p>/);
    const texts = p ? [stripHtml(p[1])]
      : [...sec.matchAll(/<div class="enumeration__text">([\s\S]*?)<\/div>/g)].map((m) => stripHtml(m[1]));
    texts.filter(Boolean).forEach((text, i) => senses.push({
      id: String(i + 1),
      text: text.slice(0, 400),
      usage: tupleVal(sec, 'Gebrauch'),
      grammar: tupleVal(sec, 'Grammatik'),
      examples: noteList(sec, /^Beispiele?$/).slice(0, MAX_EXAMPLES),
    }));
  }
  return senses.slice(0, MAX_SENSES);
}

/** Grammatik-Abschnitt: «der Hund; Genitiv: des Hund[e]s, Plural: die Hunde» + Rektion (mit Dativ…) */
function parseGrammar(html) {
  const sec = division(html, 'grammatik');
  if (!sec) return { grammar: null, plural: null, rektion: null, rektionDetails: [] };
  const paras = [...sec.matchAll(/<p>([\s\S]*?)<\/p>/g)].map((m) => stripHtml(m[1])).filter(Boolean);
  const grammar = paras.find((p) => /Genitiv:|Plural:|^(der|die|das)\s/.test(p)) || null;
  let plural = null;
  if (grammar) {
    const pm = grammar.match(/Plural:\s*(?:die\s+)?([^;,]+?)(?:\s*[;,]|$)/);
    if (pm) plural = pm[1].trim();
    else if (/ohne Plural|Plural selten|kein Plural/i.test(grammar)) plural = null;
  }
  // «Präposition mit Dativ:» / «mit Akkusativ (bei Verben der Bewegung):»
  const rektionDetails = paras
    .filter((p) => /\bmit (Dativ|Akkusativ|Genitiv)/.test(p))
    .map((p) => p.replace(/:\s*$/, '').trim());
  let rektion = null;
  if (rektionDetails.length) {
    const m = rektionDetails[0].match(/mit (Dativ(?: oder Akkusativ)?|Akkusativ(?: oder Dativ)?|Genitiv(?: oder Dativ)?)/);
    rektion = m ? `mit ${m[1]}` : null;
  }
  return { grammar, plural, rektion, rektionDetails: rektionDetails.slice(0, 4) };
}

function parseSynonyms(html) {
  const sec = division(html, 'synonyme');
  if (!sec) return [];
  const ul = sec.match(/<ul>([\s\S]*?)<\/ul>/);
  if (!ul) return [];
  const out = [];
  for (const li of ul[1].matchAll(/<li>([\s\S]*?)<\/li>/g)) {
    for (const part of stripHtml(li[1]).split(/[,;]/)) {
      const w = part.replace(/\(.*?\)/g, '').replace(/[[\]]/g, '').trim();
      if (w && w.length <= 40 && !out.includes(w)) out.push(w);
    }
  }
  return out.slice(0, 10);
}

/** پارس یک صفحه‌ی مدخل Duden (تابع خالص — برای تست آفلاین export شده) */
export function parseDudenEntry(html, { slug = null, url = null } = {}) {
  if (!html || !/lemma__main/.test(html)) return null;
  const h1 = html.match(/<h1[^>]*class="lemma__title[^"]*"[^>]*>([\s\S]*?)<\/h1>/);
  const headword = h1 ? stripHtml((h1[1].match(/<span class="lemma__main">([\s\S]*?)<\/span>/) || [])[1] || '') : null;
  if (!headword) return null;
  const determiner = h1 ? stripHtml((h1[1].match(/<span class="lemma__determiner">([\s\S]*?)<\/span>/) || [])[1] || '') : '';
  const wortart = tupleVal(html, 'Wortart:') || tupleVal(html, 'Wortart');
  const genderWord = (wortart || '').match(/maskulin|feminin|neutrum/i)?.[0]?.toLowerCase();
  const gender = genderWord ? GENDER[genderWord] : null;
  const ipaM = html.match(/<span class="ipa">\s*\[?([^<\]]+)\]?\s*<\/span>/);
  const g = parseGrammar(html);
  // برای فعل‌ها Rektion گاهی فقط در Grammatikِ هر معنی است («mit Dativ»)
  const senses = parseSenses(html);
  let rektion = g.rektion;
  if (!rektion) {
    const sg = senses.map((s) => s.grammar || '').find((t) => /mit (Dativ|Akkusativ|Genitiv)/.test(t));
    if (sg) rektion = sg.match(/mit (Dativ|Akkusativ|Genitiv)(?: oder (Dativ|Akkusativ|Genitiv))?/)?.[0] || null;
  }
  return {
    headword,
    slug,
    url,
    wortart: wortart || null,
    wordType: normalizeWortart(wortart),
    gender,
    article: determiner && /^(der|die|das)$/.test(determiner) ? determiner : (gender ? ARTICLE[gender] : null),
    plural: g.plural,
    grammar: g.grammar,
    rektion,
    rektionDetails: g.rektionDetails,
    ipa: ipaM ? ipaM[1].trim() : null,
    senses,
    synonyms: parseSynonyms(html),
  };
}

/** نتایج جست‌وجو: فقط مدخل‌هایی که عنوانشان دقیقا خود کلمه است (اول با همان بزرگی/کوچکی حرف) */
export function parseDudenSearch(html, word) {
  if (!html) return [];
  const items = [];
  const re = /<section class="vignette">[\s\S]*?<a class="vignette__label" href="\/rechtschreibung\/([^"#?]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?<p class="vignette__snippet">([\s\S]*?)<\/p>/g;
  for (const m of html.matchAll(re)) {
    items.push({ slug: decodeURIComponent(m[1]), label: stripHtml(m[2]), snippet: stripHtml(m[3]) });
  }
  const w = String(word).trim();
  const exact = items.filter((it) => it.label === w);
  const ci = items.filter((it) => it.label !== w && it.label.toLowerCase() === w.toLowerCase());
  // اگر املای دقیق پیدا شد، هم‌نویسه‌ی با حرف بزرگ/کوچکِ دیگر نمی‌آید (Schloss ≠ schloss از schließen)
  return (exact.length ? exact : ci).slice(0, MAX_ENTRIES);
}

/**
 * واکشی کامل از Duden.
 * @returns {Promise<{word, entries: object[], source: 'duden'}|null>}
 */
export async function fetchDuden(word, { timeoutMs = 7000 } = {}) {
  const w = String(word || '').trim();
  if (!w || w.length > 60) return null;
  try {
    const search = await fetchHtml(`${BASE}/suchen/dudenonline/${encodeURIComponent(w)}`, timeoutMs);
    let hits = parseDudenSearch(search.html, w);
    // جست‌وجو مسدود/خالی بود: مستقیم slug ساخته‌شده را امتحان کن
    if (!hits.length) hits = [{ slug: dudenSlug(w), label: w, snippet: '' }];
    const pages = await Promise.all(hits.map(async (hit) => {
      const url = `${BASE}/rechtschreibung/${encodeURIComponent(hit.slug).replace(/%2F/g, '/')}`;
      const page = await fetchHtml(url, timeoutMs);
      const parsed = parseDudenEntry(page.html, { slug: hit.slug, url });
      return parsed && parsed.senses.length ? parsed : null;
    }));
    const entries = pages.filter(Boolean)
      // ورودیِ ساخته‌شده ممکن است به مدخلِ کلمه‌ی دیگری برسد — عنوان باید خود کلمه باشد
      .filter((e) => e.headword.toLowerCase() === w.toLowerCase());
    if (!entries.length) return null;
    return { word: w, entries, source: 'duden' };
  } catch {
    return null;
  }
}
