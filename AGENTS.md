## About tickets repo

Tickets live in `.tickets/` — a git repo of its own inside this working tree. A ticket change is a commit in that repo, never in this one. Nothing in this repo cites it — no comment, doc comment, test name, error message or ADR.

It is a worktree of the tickets repo: teardown belongs there.

`.tickets/README.md` is the rulebook for that repo — read it before touching anything there.
