import { describe, expect, it } from 'vitest';
import type { SavedWord } from '../../shared/words';
import { learnedForms } from './difficulty';

const word = (over: Partial<SavedWord>): SavedWord => ({
  id: 'w1234567', bookId: 'b', bookTitle: '', sentenceId: 'c0.p0.s0', parserVersion: 1, wordOffset: 0,
  unit: 'glimmered', unitType: 'word', lemma: 'glimmer', pos: '', ipa: '', meaning: '', sentence: '',
  stage: 'known', createdAt: 1, updatedAt: 1, deleted: false, ...over,
});

describe('learnedForms', () => {
  it('רק מילים בשלב "כמעט ידועה", כולל נטיות', () => {
    const s = learnedForms([word({}), word({ unit: 'ardent', lemma: 'ardent', stage: 'learning' })]);
    expect(s.has('glimmer')).toBe(true);
    expect(s.has('glimmering')).toBe(true);
    expect(s.has('glimmered')).toBe(true);
    expect(s.has('ardent')).toBe(false);
  });
  it('ביטויים, שמות ומילים מחוקות לא נספרים', () => {
    const s = learnedForms([
      word({ unit: 'broke out', lemma: 'break out', unitType: 'phrasal_verb' }),
      word({ unit: 'Dolittle', lemma: 'Dolittle', unitType: 'proper_noun' }),
      word({ unit: 'chaste', lemma: 'chaste', deleted: true }),
    ]);
    expect(s.size).toBe(0);
  });
});
