-- שמות פרטיים שזוהו בכל פרק (פעם אחת לפרק).
CREATE TABLE IF NOT EXISTS chapter_names (
  book_id TEXT NOT NULL,
  idx INTEGER NOT NULL,
  parser_version INTEGER NOT NULL,
  data TEXT NOT NULL,            -- JSON: ["Della", "New York"]
  created_at INTEGER NOT NULL,
  PRIMARY KEY (book_id, idx, parser_version)
);
