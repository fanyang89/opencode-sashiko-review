# Reviewing commits

## Choose a target

- `/sashiko-review` reviews `HEAD`.
- `/sashiko-review HEAD~2` reviews one commit, the grandparent of `HEAD`.
- `/sashiko-review main..HEAD` reviews commits reachable from `HEAD` but not
  `main`, with parents before children. Both endpoints must be explicit.

Merge commits are compared with their first parent. The plugin reads source from
the commit under review, even when the working tree has local edits.

## Read the report

Each report names the commit and its position in the range. `已确认` marks a
verified finding; `待核实` marks a question the available evidence did not resolve.
A failed specialist stage is listed under `审查不完整`. A fatal stage failure stops
the range and leaves earlier reports in the session.

## Model and evidence limits

The plugin sends the patch and requested source excerpts to the session model,
or to the server default if none is selected. A large patch can exceed its
context window.

Each Git command has a 2 MiB output limit. Evidence searches return at most 50
matching lines. Each evidence response is capped at 12,000 characters.
