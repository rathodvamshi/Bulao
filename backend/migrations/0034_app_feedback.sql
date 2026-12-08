CREATE TABLE app_feedback (
  id TEXT PRIMARY KEY NOT NULL,
  user_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('App problem', 'Account', 'Safety', 'Suggestion', 'Other')),
  message TEXT NOT NULL CHECK (length(message) BETWEEN 10 AND 500),
  created_at INTEGER NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON UPDATE NO ACTION ON DELETE NO ACTION
);

CREATE INDEX app_feedback_user_created_idx ON app_feedback(user_id, created_at DESC);
