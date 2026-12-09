import { execFile } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { git } from "./git.js"

const exec = promisify(execFile)
const repo = "([A-Za-z0-9-]+/[A-Za-z0-9_][A-Za-z0-9._-]*)"
const prURL = new RegExp(`^https://github\\.com/${repo}/pull/([1-9][0-9]*)/?$`)
const openPRs = new RegExp(`^open\\s+${repo}$`)
const originURL = new RegExp(`^(?:https://github\\.com/|git@github\\.com:|ssh://git@github\\.com/)${repo}/?$`, "i")

export async function resolveTarget(cwd, text) {
  const match = /^PR(?:\s+#([1-9]\d*))?$/i.exec(text.trim())
  if (!match) return githubTarget(text)
  const number = match[1]
  if (!number) {
    const { stdout } = await exec("gh", ["pr", "view", "--json", "url", "--jq", ".url"], {
      cwd, timeout: 60000, env: { ...process.env, GH_PROMPT_DISABLED: "1", GH_REPO: "" },
    }).catch(error => {
      throw new Error(`无法识别当前分支的 PR，可改用完整 PR URL。${error.stderr?.trim() || error.message}`)
    })
    const target = githubTarget(stdout)
    if (!target?.number) throw new Error("gh pr view 未返回有效的 GitHub PR URL。")
    return target
  }
  const remote = await git(cwd, "remote", "get-url", "origin").catch(() => "")
  const name = originURL.exec(remote.trim())?.[1].replace(/\.git$/i, "")
  if (!name) throw new Error("无法从当前仓库的 origin 识别 GitHub 仓库。请使用 /sashiko-review 加完整 PR URL。")
  return { repo: name, number }
}

export function githubTarget(text) {
  const url = prURL.exec(text.trim())
  if (url) return { repo: url[1], number: url[2] }
  const open = openPRs.exec(text.trim())
  if (open) return { repo: open[1] }
  if (/^(https?:|open\s)/.test(text.trim())) throw new Error("Expected a GitHub PR URL or open OWNER/REPO")
}

async function api(path, ...args) {
  const { stdout } = await exec("gh", ["api", "--hostname", "github.com", path, ...args], {
    timeout: 60000, maxBuffer: 8 * 1024 * 1024,
  })
  return stdout
}

export async function listOpen(repo) {
  const lines = await api(`repos/${repo}/pulls?state=open&per_page=100`, "--paginate",
    "--jq", '.[] | "#\\(.number) \\(.title)\\n/sashiko-review \\(.html_url)"')
  return lines.trim() || `${repo} 没有开放的 PR。`
}

export async function withPullRequest({ repo, number }, run) {
  const { base, head, title, body, html_url: url } = JSON.parse(await api(`repos/${repo}/pulls/${number}`))
  if (![base.sha, head.sha].every(sha => /^[0-9a-f]{40}$/.test(sha))) throw new Error("Invalid GitHub commit ID")
  const cwd = await mkdtemp(join(tmpdir(), "sashiko-pr-"))
  try {
    await git(cwd, "init", "-q")
    // Fetch immutable objects from the base repository, including fork PR heads.
    await git(cwd, "-c", "credential.helper=", "-c", "credential.https://github.com.helper=!gh auth git-credential",
      "fetch", "--no-tags", "--no-recurse-submodules", `https://github.com/${repo}.git`, base.sha, head.sha)
    const mergeBase = (await git(cwd, "merge-base", base.sha, head.sha)).trim()
    const patch = await git(cwd, "diff", "--no-ext-diff", "--no-textconv", "--no-color", mergeBase, head.sha, "--")
    return await run(cwd, { url, title, body, base: base.sha, commit: head.sha, mergeBase, patch,
      scope: "Review the net pull request change. Parent evidence means merge base, revision means PR head." })
  } finally {
    await rm(cwd, { recursive: true, force: true })
  }
}
