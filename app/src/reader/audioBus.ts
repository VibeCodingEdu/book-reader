// תיאום בין שני הנגנים של הספר: ההקלטה מהמאגר (MP3) וההקראה של האפליקציה (Google TTS).
// רק אחד מנגן בכל רגע: כשאחד מתחיל, הוא מודיע, והשני עוצר.

export type AudioSource = 'recording' | 'tts';

const EVT = 'reader-audio-start';

/** הנגן הזה התחיל לנגן */
export function announcePlay(source: AudioSource): void {
  window.dispatchEvent(new CustomEvent<AudioSource>(EVT, { detail: source }));
}

/** קורא ל-fn כשהנגן השני מתחיל לנגן. מחזיר פונקציית ניתוק. */
export function onOtherPlay(me: AudioSource, fn: () => void): () => void {
  const h = (e: Event) => {
    if ((e as CustomEvent<AudioSource>).detail !== me) fn();
  };
  window.addEventListener(EVT, h);
  return () => window.removeEventListener(EVT, h);
}
