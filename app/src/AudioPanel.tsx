import { useEffect, useRef, useState } from 'preact/hooks';
import type { BookMeta } from '../../shared/book';
import { announcePlay, onOtherPlay } from './reader/audioBus';

const RATES = [0.75, 0.9, 1, 1.15, 1.25, 1.5];

/**
 * נגן ההקלטה של הספר מהמאגר (קובץ MP3 מאתר המקור), בלי סימון בטקסט. נגן audio רגיל –
 * באייפון ממשיך לנגן גם כשהמסך כבוי, ומופיע במסך הנעילה. כשההקראה של האפליקציה מתחילה – עוצר.
 */
export function AudioPanel({ book, open }: { book: BookMeta; open: boolean }) {
  const audio = useRef<HTMLAudioElement>(null);
  const [rate, setRate] = useState(1);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (audio.current) audio.current.playbackRate = rate;
  }, [rate]);

  // ההקראה של האפליקציה התחילה – עוצרים
  useEffect(() => onOtherPlay('recording', () => audio.current?.pause()), []);

  if (!book.audioUrl) return null;
  return (
    <div class={`audio-panel ${open ? '' : 'hidden'}`} dir="ltr" role="region" aria-label="הקלטה מהמאגר">
      <p class="player-title" dir="rtl">
        הקלטה מהמאגר (English e-Reader), בלי סימון בטקסט
      </p>
      <audio
        ref={audio}
        src={book.audioUrl}
        controls
        preload="none"
        onError={() => setError(true)}
        onPlay={() => {
          setError(false);
          if (audio.current) audio.current.playbackRate = rate;
          // ההקראה של האפליקציה עוצרת ומשחררת את כפתורי מסך הנעילה; הכותרת שם – של ההקלטה
          announcePlay('recording');
          if ('mediaSession' in navigator) {
            navigator.mediaSession.metadata = new MediaMetadata({ title: book.title, artist: book.author });
          }
        }}
      />
      <select aria-label="מהירות הקראה" value={rate} onChange={(e) => setRate(Number(e.currentTarget.value))}>
        {RATES.map((r) => (
          <option key={r} value={r}>
            {r}×
          </option>
        ))}
      </select>
      {error && (
        <p class="msg bad" dir="rtl">
          לא ניתן לנגן את קובץ השמע (ייתכן שאין לספר הזה הקראה באתר).
        </p>
      )}
    </div>
  );
}
