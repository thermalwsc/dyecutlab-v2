-- =========================================================
-- 20261203000000_bucket_size_limit.sql
-- DYE CUT LAB — week 10 security review: cap the size of any file in the private bucket
-- =========================================================
-- Finding: the 25 MB upload rule, the file type list and the 100 files per project rule are enforced in
-- the upload route (app/api/projects/[projectId]/files/route.ts). But the storage insert policy lets a signed-in
-- owner write into their own project folder directly with the browser key, which skips that route. Proofs
-- (up to 50 MB) and production photos (25 MB) are uploaded that way on purpose.
--
-- Fix: the bucket itself now refuses any single file over 50 MB (the largest legitimate file, the proof limit).
-- The route keeps its tighter 25 MB rule for customer uploads.
--
-- What this does NOT do: it does not change who may upload, any policy or any existing file.
-- Safe to run twice. It touches one row of storage.buckets.

update storage.buckets
   set file_size_limit = 52428800   -- 50 MB
 where id = 'project-files';

-- Check afterwards (read-only):
--   select id, public, file_size_limit from storage.buckets where id = 'project-files';
--   expected: public = false, file_size_limit = 52428800
