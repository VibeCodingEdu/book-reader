import { describe, expect, it } from 'vitest';
import { detectLang } from './lang';

const en = 'It was the best of times, it was the worst of times, it was the age of wisdom, it was the age of foolishness, and the house of the old man was on the hill. She said that they had gone with him to the town for the day.';
const fr = "Longtemps, je me suis couché de bonne heure. Parfois, à peine ma bougie éteinte, mes yeux se fermaient si vite que je n'avais pas le temps de me dire : je m'endors. Et, une demi-heure après, la pensée qu'il était temps de chercher le sommeil m'éveillait ; je voulais poser le volume que je croyais avoir dans les mains et souffler ma lumière.";
const es = 'En un lugar de la Mancha, de cuyo nombre no quiero acordarme, no ha mucho tiempo que vivía un hidalgo de los de lanza en astillero, adarga antigua, rocín flaco y galgo corredor. Una olla de algo más vaca que carnero, salpicón las más noches, duelos y quebrantos los sábados.';
const he = 'בראשית ברא אלהים את השמים ואת הארץ. והארץ היתה תהו ובהו וחשך על פני תהום ורוח אלהים מרחפת על פני המים.';
const ru = 'Все счастливые семьи похожи друг на друга, каждая несчастливая семья несчастлива по-своему. Всё смешалось в доме Облонских.';

describe('detectLang', () => {
  it('מזהה אנגלית ושפות אחרות', () => {
    expect(detectLang(en)).toBe('en');
    expect(detectLang(fr)).toBe('fr');
    expect(detectLang(es)).toBe('es');
    expect(detectLang(he)).toBe('he');
    expect(detectLang(ru)).toBe('ru');
  });
  it('טקסט קצר מדי – לא ידוע', () => expect(detectLang('Hello world')).toBe('und'));
  it('ספר אנגלי עם מעט עברית בהקדמה נשאר אנגלי', () => expect(detectLang(`הקדמה קצרה. ${en} ${en}`)).toBe('en'));
});
