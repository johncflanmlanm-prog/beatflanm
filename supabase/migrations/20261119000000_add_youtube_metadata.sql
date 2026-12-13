ALTER TABLE public.beats
  ADD COLUMN IF NOT EXISTS youtube_video_id text,
  ADD COLUMN IF NOT EXISTS youtube_thumbnail_url text,
  ADD COLUMN IF NOT EXISTS youtube_channel_title text,
  ADD COLUMN IF NOT EXISTS youtube_published_at timestamptz;
