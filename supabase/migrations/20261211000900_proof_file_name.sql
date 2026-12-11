-- Keep the original file name so the UI shows a friendly label instead of the
-- long storage path.
alter table public.job_proofs
  add column if not exists file_name text
    check (file_name is null or char_length(file_name) <= 200);
