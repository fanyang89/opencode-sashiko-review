# How a commit is reviewed

`review.js` runs the following stages once per commit:

1. **Plan.** Select specialists for the changed behavior. A replica ACK that
   depends on log persistence can warrant both storage and consensus analysis.
2. **Analyze.** Goal, implementation and execution flow always run. Each stage
   records concerns and counterevidence. No candidates means review ends here.
3. **Group.** Assign each candidate to one cluster by root cause. Reject a
   grouping that drops or duplicates an ID.
4. **Verify.** Evaluate each cluster independently. Conflicting evidence goes to
   post-verification, where the model queries the commit tree before confirming
   or dismissing a concern.
5. **Report.** Render decisions directly into Markdown without a model call.

`stage.js` isolates stage history, retries invalid output once per turn and
limits a tool-enabled stage to eight snapshot queries. Up to three stages run at
once. If an analysis response still cannot be parsed as JSON, one final call can
return plain-text records. Those records go through the same analysis validator.
`git.js` resolves revisions and supplies read-only snapshot evidence. Searches
and file reads default to the reviewed commit. Stages can also inspect its first
parent to distinguish a regression from a pre-existing defect.

## Prompt sources

`prompts/infra.js` adapts caller tracing and evidence-based dismissal from
Sashiko’s `callstack.md` and `false-positive-guide.md` under
`projects/linux/prompts/` at commit `2323881c92b1dbec77d66d3deb0ce89b54750d90`.
Other procedures draw on `locking.md` (shared-field timelines) and
`inline-template.md` (maintainer-facing comments). Upstream license texts are in
`prompts/licenses/`.

In upstream Sashiko, `src/workflows/linux_patch_review.rs` defines planning, the
three mandatory analyses, and optional resource, locking, security, performance
and hardware analyses. It also defines deduplication, verification shards,
per-finding post-verification and reporting. The Markdown guides supplement
those stage instructions; they are not the entire workflow.

This plugin borrows the kernel practice of reviewing each commit as a bisect
point: check its rationale against the parent, inspect callers at that revision
and consult subsystem documentation or sibling implementations. These are source
checks, not a build or an automated bisect.

Storage and consensus prompts are specific to this plugin. The implementation
stage also uses Ponytail-style checks for unnecessary complexity. It asks for a
smaller alternative that preserves the observed contract. Linux-specific code
notes, attribution to prior reviews and pre-existing bug disclosure are outside
this workflow.
