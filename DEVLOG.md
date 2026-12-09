# Development log

## 2026-12-09 — Local commit review

- Chose local commits as the first review target. Pinning each review to a Git
  snapshot keeps later commits and working-tree edits out of the evidence.
- Replaced three fixed analyses and a single verifier with the staged workflow
  in [How a commit is reviewed](docs/workflow.md). Tracking candidate IDs made
  it possible to detect findings lost during deduplication.
- Added storage and consensus prompts for changes that cross the persistence and
  replication boundary. Folded simplification checks into existing stages to
  avoid a separate model call.

OpenCode 2.5.0 command registration and the offline workflow test (`npm test`)
were verified. The test uses simulated model responses. It does not measure
finding quality on historical patches.
