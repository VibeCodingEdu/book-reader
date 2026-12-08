-- מאגרים שהמשתמש הוסיף לקטלוג (תיקיית דרייב, קטלוג OPDS, דף עם קישורים).
-- הכתיבה האחרונה גוברת (updated_at); מחיקה נשמרת כ-deleted=1.
CREATE TABLE IF NOT EXISTS repos (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  url TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted INTEGER NOT NULL DEFAULT 0
);
