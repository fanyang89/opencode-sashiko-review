# opencode-sashiko-review

Review local Git commits and GitHub pull requests in OpenCode 2.5. The plugin
uses Sashiko-style independent analysis and verification, with specialist checks
for storage and consensus changes. No Sashiko CLI is required.

## Quick start

Run `npm ci` in the plugin checkout. Add its absolute path to the `plugins`
array in the target repository’s `opencode.jsonc`:

```jsonc
{
  "$schema": "https://opencode.ai/config.json",
  "plugins": ["/absolute/path/to/opencode-sashiko-review"]
}
```

In OpenCode, review the latest commit or a branch:

```text
/sashiko-review
/sashiko-review main..HEAD
/sashiko-review PR
/sashiko-review PR #134
/sashiko-review https://review.example/c/project/+/1234/5
/sashiko-review open fanyang89/grpc-lite
/sashiko-review https://github.com/fanyang89/grpc-lite/pull/134
```

Local ranges produce one Chinese report per commit. A PR URL produces one report
for the net change. Reports stay in the session.

## Further reading

- [Review guide](docs/review.md): targets, results and limits.
- [Workflow](docs/workflow.md): stages, evidence and prompt sources.
- [Development log](DEVLOG.md): design decisions and validation history.
