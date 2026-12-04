-- Notes to or about a specific team member (roadmap phase 3).
-- subject_id: the person the note is for / about.
-- share_with_subject = 1: that person can read it (feedback, instructions);
-- 0: a note about them kept to the author (or managers, via visibility).
alter table staff_notes add column subject_id text references profiles (id) on delete cascade;
alter table staff_notes add column share_with_subject integer not null default 0;
create index if not exists staff_notes_subject_idx on staff_notes (subject_id);
