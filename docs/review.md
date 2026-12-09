# Reviewing commits

## Choose a target

- `/sashiko-review` reviews `HEAD`.
- `/sashiko-review HEAD~2` reviews one commit, the grandparent of `HEAD`.
- `/sashiko-review main..HEAD` reviews commits reachable from `HEAD` but not
  `main`, with parents before children. Both endpoints must be explicit.

Merge commits are compared with their first parent. The plugin reads source from
the commit under review, even when the working tree has local edits.

## Review a GitHub pull request

After `gh pr checkout`, run `/sashiko-review PR`. The plugin uses `gh pr view`
in the session directory to identify the current branch’s PR. It reviews the
published PR head, excluding uncommitted changes and unpushed commits.

Inside a GitHub checkout, use `/sashiko-review PR #134` to review pull request
134 from its `origin`. This also works in a subdirectory. For a different
repository (including the upstream of a fork), use its full PR URL.

GitHub targets require Git and the authenticated GitHub CLI (`gh`). Run
`/sashiko-review open OWNER/REPO` to list open PRs, including drafts. The
listing includes a review command for each PR. The session invokes the review
tool; listing skips the analysis stages.

Pass a GitHub PR URL to review it from any session directory. The plugin reads
the PR title, description and exact base and head revisions. It fetches those
objects into a temporary repository without checking out the PR. The patch is
the diff from the merge base to the head, so intermediate changes reverted
within the PR are excluded. Parent evidence comes from the merge base. The
plugin removes the temporary repository after review and does not publish
comments, approve or merge the PR.

## Review a Gerrit change

Pass a change URL such as `/sashiko-review https://review.example/c/zbs/+/1234`.
Append `/5` to review patch set 5. Without a patch-set number, the plugin
selects the newest published patch set. In a matching checkout it reuses the Git
remote; elsewhere the project must be fetchable over HTTP(S).

From a Gerrit checkout, `/sashiko-review I<40 hex digits>` resolves the
Change-Id using `gerrit query` over the `gerrit` or `origin` SSH remote. If the
ID matches multiple branches, use the numbered change URL. SSH needs
noninteractive authentication. Both forms fetch the selected patch set into a
temporary repository, review the commit against its parent and report in the
session without voting or posting comments.

## Review a Gerrit change chain

Use `/sashiko-review chain <Gerrit URL or Change-Id>` with the **top change** of
the stack. The default without `chain` reviews only the specified change. For
example, `/sashiko-review chain https://review.example/c/zbs/+/1234/5` starts at
patch set 5, even if the top change has a newer patch set.

The plugin follows parent commits that match open changes in the same project.
It reviews the exact dependency patch sets, oldest dependencies first, and
visits shared ancestors only once. It stops at merged or unrelated parents.
Descendants, siblings and topic-only peers are outside the selected stack.
Discovery uses Gerrit SSH when available, otherwise the public REST API.

If a stage repeatedly returns unreadable JSON, the chain marks the affected
change incomplete and continues. A failed change is not a clean review.

## Read the report

Each report names the commit and its position in the range. `已确认` marks a
verified finding; `待核实` marks a question the available evidence did not resolve.
A failed specialist stage is listed under `审查不完整`. A fatal stage failure stops
the range and leaves earlier reports in the session.

## Model and evidence limits

### Debugging stage output

Set `options.debug` to `true` on the plugin entry in `opencode.jsonc`:

```jsonc
{
  "plugins": [
    {
      "package": "git+https://github.com/fanyang89/opencode-sashiko-review.git",
      "options": { "debug": true }
    }
  ]
}
```

Keep the revision suffix on an existing pinned package. Debugging is off by
default. When enabled, each run reports its private directory under the OpenCode
server’s `TMPDIR` (or OS temp directory). Each rejected stage response is saved
verbatim with the stage name and error. These files can include code excerpts;
they remain available after the review until removed.

### Model context and Git output

The plugin sends the patch and requested source excerpts to the session model,
or to the server default if none is selected. A large patch can exceed its
context window.

Each Git command has a 2 MiB output limit. Evidence searches return at most 50
matching lines. Each evidence response is capped at 12,000 characters.
