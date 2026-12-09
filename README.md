# opencode-sashiko-review

Review local Git commits in OpenCode 2.5. The plugin uses Sashiko-style
independent analysis and verification, with specialist checks for storage and
consensus changes. No Sashiko CLI is required.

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
```

Each commit gets a Chinese report in the session. Uncommitted files are
excluded.

## Further reading

- [Review guide](docs/review.md): targets, results and limits.
- [Workflow](docs/workflow.md): stages, evidence and prompt sources.
- [Development log](DEVLOG.md): design decisions and validation history.
