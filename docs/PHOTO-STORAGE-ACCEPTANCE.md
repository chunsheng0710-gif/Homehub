# Real Storage acceptance (isolated only)

Uses local Supabase CLI Docker services, real temporary Auth users, actual Storage object uploads and the restricted Pillow decoder. Tests pending privacy, ready owner downloads, cross-agent and anonymous denial, signed URL denial, direct write denial, partial-upload recovery, late-ready rejection and both-object deletion. The isolated runner deletes the stack even when tests fail. Production is never contacted.

This does not implement public photo delivery. Private storage must stay private. The existing public gallery does not yet have a verified, revocation-aware real-photo endpoint; that is a separate release gate.
