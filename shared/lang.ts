// זיהוי גס של שפת הטקסט – כדי לסמן ספר שאינו באנגלית. לא מנוע תרגום, רק הערכה.

const STOP: Record<string, string[]> = {
  en: ['the', 'and', 'of', 'to', 'a', 'in', 'is', 'that', 'it', 'was', 'he', 'for', 'with', 'his', 'you', 'not', 'on', 'but', 'had', 'she', 'they', 'her', 'at', 'be', 'this', 'have', 'which', 'were', 'what', 'would'],
  fr: ['le', 'la', 'les', 'de', 'des', 'et', 'est', 'un', 'une', 'du', 'que', 'qui', 'dans', 'pas', 'pour', 'il', 'elle', 'je', 'au', 'sur', 'ne', 'se', 'son', 'sa', 'avec', 'mais', 'nous', 'vous', 'ce', 'était'],
  es: ['el', 'la', 'los', 'las', 'de', 'y', 'que', 'en', 'un', 'una', 'es', 'por', 'con', 'no', 'del', 'se', 'para', 'su', 'al', 'lo', 'como', 'más', 'pero', 'sus', 'le', 'ya', 'o', 'este', 'era', 'muy'],
  de: ['der', 'die', 'das', 'und', 'ist', 'nicht', 'ein', 'eine', 'zu', 'den', 'mit', 'sich', 'des', 'auf', 'für', 'im', 'dem', 'von', 'sie', 'er', 'es', 'ich', 'auch', 'war', 'wie', 'aber', 'noch', 'nach', 'wird', 'bei'],
  it: ['il', 'di', 'che', 'e', 'la', 'un', 'una', 'per', 'non', 'del', 'della', 'sono', 'con', 'si', 'gli', 'le', 'lo', 'mi', 'ma', 'come', 'era', 'anche', 'ho', 'ha', 'questo', 'nel', 'alla', 'più', 'se', 'io'],
  pt: ['o', 'a', 'os', 'as', 'de', 'do', 'da', 'que', 'e', 'em', 'um', 'uma', 'para', 'com', 'não', 'no', 'na', 'por', 'se', 'mais', 'ao', 'dos', 'das', 'como', 'mas', 'foi', 'ele', 'ela', 'seu', 'sua'],
  nl: ['de', 'het', 'een', 'en', 'van', 'is', 'dat', 'op', 'te', 'in', 'niet', 'zijn', 'met', 'voor', 'hij', 'ze', 'die', 'er', 'aan', 'maar', 'om', 'ook', 'als', 'dan', 'bij', 'nog', 'wat', 'was', 'ik', 'zij'],
};

const SCRIPTS: [string, RegExp][] = [
  ['he', /[֐-׿]/g],
  ['ar', /[؀-ۿ]/g],
  ['ru', /[Ѐ-ӿ]/g],
  ['el', /[Ͱ-Ͽ]/g],
  ['ja', /[぀-ヿ]/g],
  ['zh', /[一-鿿]/g],
  ['ko', /[가-힯]/g],
];

export const LANG_NAMES: Record<string, string> = {
  en: 'אנגלית', fr: 'צרפתית', es: 'ספרדית', de: 'גרמנית', it: 'איטלקית', pt: 'פורטוגזית', nl: 'הולנדית',
  he: 'עברית', ar: 'ערבית', ru: 'רוסית', el: 'יוונית', ja: 'יפנית', zh: 'סינית', ko: 'קוריאנית',
};

/** קוד שפה משוער ('en', 'fr', 'he'...) או 'und' כשאין מספיק טקסט / לא ידוע */
export function detectLang(text: string): string {
  const sample = text.slice(0, 20000);
  const latin = (sample.match(/[a-zA-ZÀ-ɏ]/g) ?? []).length;
  let best = 'und';
  let bestN = 0;
  for (const [code, re] of SCRIPTS) {
    const n = (sample.match(re) ?? []).length;
    if (n > bestN) [best, bestN] = [code, n];
  }
  if (bestN > latin) return bestN >= 20 ? best : 'und';

  const words = sample.toLowerCase().match(/[a-zÀ-ɏ']+/g) ?? [];
  if (words.length < 20) return 'und';
  const counts: Record<string, number> = {};
  const sets = Object.entries(STOP).map(([code, list]) => [code, new Set(list)] as const);
  for (const w of words) for (const [code, set] of sets) if (set.has(w)) counts[code] = (counts[code] ?? 0) + 1;
  const ranked = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!ranked.length || ranked[0][1] / words.length < 0.08) return 'und';
  return ranked[0][0];
}

/** שם השפה בעברית לתג "לא באנגלית" */
export const langName = (code: string) => LANG_NAMES[code] ?? 'שפה אחרת';
