/**
 * ChessDuoM — Temel Küfür / Hakaret Filtresi
 * Mesajı kelime kelime normalize eder (Türkçe karakter, leet-speak, tekrar eden harfler)
 * ve yasaklı kelimeleri yıldızla maskeler.
 */

// Türkçe karakterleriyle birebir eşleşen yasaklı kelimeler
const EXACT_TR = new Set([
  'amk', 'aq', 'amq', 'mk', 'oç', 'piç', 'göt', 'götveren', 'ibne', 'salak', 'aptal',
  'gerizekalı', 'şerefsiz', 'kahpe', 'yavşak', 'dangalak', 'mal', 'sik', 'sikik', 'puşt',
  'orospu', 'pezevenk', 'yarrak', 'amcık', 'fuck', 'shit', 'bitch', 'asshole', 'dick', 'cunt',
]);

// ASCII'ye katlanmış hâlinde kelimenin başında aranacak kökler (ekli türevleri yakalar)
const STEMS_ASCII = [
  'orospu', 'siktir', 'sikerim', 'sikeyim', 'sikiyim', 'sikis', 'yarrak', 'yarak', 'amcik',
  'amina', 'aminak', 'pezevenk', 'kahpe', 'serefsiz', 'gerizekali', 'yavsak', 'ibne',
  'gotveren', 'pust', 'fuck', 'bitch', 'motherf', 'asshole',
];

const LEET_MAP = {
  '0': 'o',
  '1': 'i',
  '3': 'e',
  '4': 'a',
  '5': 's',
  '7': 't',
  '@': 'a',
  '$': 's',
  '!': 'i',
};

const TR_FOLD = { ç: 'c', ğ: 'g', ı: 'i', ö: 'o', ş: 's', ü: 'u', â: 'a', î: 'i', û: 'u' };

function basicNormalize(token) {
  const lower = token.toLocaleLowerCase('tr-TR');
  let out = '';
  for (const ch of lower) {
    if (LEET_MAP[ch]) {
      out += LEET_MAP[ch];
    } else if (/[\p{L}]/u.test(ch)) {
      out += ch;
    }
  }
  // "siiiiktir" → "siktir"
  return out.replace(/(.)\1{2,}/gu, '$1');
}

function asciiFold(text) {
  let out = '';
  for (const ch of text) out += TR_FOLD[ch] ?? ch;
  return out.replace(/(.)\1+/g, '$1');
}

function isProfaneToken(token) {
  const basic = basicNormalize(token);
  if (!basic) return false;
  if (EXACT_TR.has(basic)) return true;

  const ascii = asciiFold(basic);
  return STEMS_ASCII.some((stem) => ascii.startsWith(asciiFold(stem)));
}

/**
 * @param {string} text
 * @returns {{ text: string, filtered: boolean }}
 */
export function filterProfanity(text) {
  let filtered = false;
  const cleaned = text.replace(/\S+/g, (word) => {
    if (isProfaneToken(word)) {
      filtered = true;
      return '*'.repeat(Math.min(Math.max(word.length, 3), 8));
    }
    return word;
  });
  return { text: cleaned, filtered };
}
