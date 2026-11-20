ALTER TABLE public.user_preferences
  ADD COLUMN IF NOT EXISTS text_size text NOT NULL DEFAULT 'normal' CHECK (text_size IN ('normal','large','xl')),
  ADD COLUMN IF NOT EXISTS high_contrast boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS reduce_motion boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS readable_font boolean NOT NULL DEFAULT false;