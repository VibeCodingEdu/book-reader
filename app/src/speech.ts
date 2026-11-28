// השמעה בקול הדפדפן, עם ידיעה מה מושמע כרגע – כדי שהכפתור יתחלף ל-⏹ ויעצור.
// "מפתח" מזהה את מה שמושמע (למשל מזהה המשפט), כך שרק הכפתור הנכון מסומן.

import { useEffect, useState } from 'preact/hooks';

let current: string | null = null;
const listeners = new Set<(key: string | null) => void>();

function setCurrent(key: string | null) {
  current = key;
  for (const l of listeners) l(key);
}

// iOS: אובייקט ההשמעה נאסף ע"י ה-GC באמצע ולכן נשמר כאן; וגם נבחר קול אנגלי במפורש
let keepAlive: SpeechSynthesisUtterance | null = null;

function pickEnglishVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices();
  const en = voices.filter((v) => v.lang.replace('_', '-').toLowerCase().startsWith('en'));
  return en.find((v) => v.lang.replace('_', '-').toLowerCase() === 'en-us') ?? en[0];
}

// iOS טוען את רשימת הקולות באיחור
if ('speechSynthesis' in window) {
  speechSynthesis.getVoices();
  speechSynthesis.addEventListener?.('voiceschanged', () => speechSynthesis.getVoices());
}

export function speak(text: string, key: string = text, rate = 0.9) {
  if (!('speechSynthesis' in window)) return;
  const ss = speechSynthesis;
  const u = new SpeechSynthesisUtterance(text);
  u.lang = 'en-US';
  const v = pickEnglishVoice();
  if (v) u.voice = v;
  u.rate = rate;
  u.volume = 1;
  keepAlive = u;
  // סיום (או ביטול) – רק אם זה עדיין מה שמושמע; ביטול של קודם לא ימחק את החדש
  u.onend = u.onerror = () => {
    if (current === key) setCurrent(null);
    if (keepAlive === u) keepAlive = null;
  };
  setCurrent(key);
  const start = () => {
    ss.resume(); // iOS לפעמים נתקע במצב "מושהה"
    ss.speak(u);
  };
  if (ss.speaking || ss.pending) {
    ss.cancel();
    // ב-iOS speak() מיד אחרי cancel() נבלע
    setTimeout(start, 60);
  } else {
    start();
  }
}

export function stopSpeaking() {
  if ('speechSynthesis' in window) speechSynthesis.cancel();
  setCurrent(null);
}

/** לחיצה על 🔊: משמיע; לחיצה נוספת (⏹) על אותו פריט – עוצרת */
export function toggleSpeak(text: string, key: string = text) {
  if (current === key) stopSpeaking();
  else speak(text, key);
}

/** המפתח של מה שמושמע כרגע (או null) – מתעדכן אוטומטית */
export function useSpeakingKey(): string | null {
  const [key, setKey] = useState(current);
  useEffect(() => {
    listeners.add(setKey);
    return () => {
      listeners.delete(setKey);
    };
  }, []);
  return key;
}
