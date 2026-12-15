-- Slideshow photos can join the mosaic; the finale plays on a timer.
alter table public.settings
  add column mosaic_memories boolean not null default true,
  add column finale_every int not null default 15 check (finale_every between 0 and 240),
  add column finale_seconds int not null default 45 check (finale_seconds between 10 and 600),
  add column finale_at timestamptz;
