-- Add cover/wallpaper URL to organizations for per-business custom wallpapers
ALTER TABLE organizations ADD COLUMN cover_url TEXT;
