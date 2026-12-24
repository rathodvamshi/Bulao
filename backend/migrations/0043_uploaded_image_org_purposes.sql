-- Expand uploaded_image_assets.purpose CHECK constraint to allow organization_logo and organization_cover
CREATE TABLE uploaded_image_assets_new (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  purpose TEXT NOT NULL CHECK(purpose IN ('profile','service','organization_logo','organization_cover')),
  thumbnail_url TEXT NOT NULL,
  medium_url TEXT NOT NULL,
  full_url TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

INSERT INTO uploaded_image_assets_new (id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at)
SELECT id, user_id, purpose, thumbnail_url, medium_url, full_url, created_at
FROM uploaded_image_assets;

DROP TABLE uploaded_image_assets;
ALTER TABLE uploaded_image_assets_new RENAME TO uploaded_image_assets;
CREATE INDEX IF NOT EXISTS uploaded_image_assets_owner ON uploaded_image_assets(user_id, created_at);
