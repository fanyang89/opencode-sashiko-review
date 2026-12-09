import { execFile } from "node:child_process"
import { promisify } from "node:util"

const exec = promisify(execFile)

export async function git(cwd, ...args) {
  const { stdout } = await exec("git", ["--no-pager", ...args], {
    cwd, maxBuffer: 2 * 1024 * 1024, timeout: 30_000,
  })
  return stdout
}

export async function commits(cwd, target) {
  const refs = (target.trim() || "HEAD").split("..")
  if (refs.length > 2 || refs.some(ref => !ref || /^[.-]/.test(ref) || /[\s:]/.test(ref))) {
    throw new Error("Expected a commit or an explicit A..B range")
  }
  const ids = await Promise.all(refs.map(async ref =>
    (await git(cwd, "rev-parse", "--verify", "--end-of-options", `${ref}^{commit}`)).trim()))
  if (ids.length === 1) return ids
  const list = await git(cwd, "rev-list", "--reverse", "--topo-order", ids.join(".."), "--")
  return list.trim() ? list.trim().split("\n") : []
}

export function patch(cwd, id) {
  return git(cwd, "show", "--root", "--diff-merges=first-parent", "--format=fuller",
    "--patch", "--no-color", "--no-ext-diff", "--no-textconv", id, "--")
}

export async function evidence(cwd, id, request, parent = `${id}^1`) {
  if (request.side !== undefined && !["parent", "revision"].includes(request.side)) {
    throw new Error("Expected side parent or revision")
  }
  const tree = request.side === "parent" ? parent : id
  if (request.search && typeof request.search === "string" && !request.search.includes("\n")) {
    try {
      const root = (await git(cwd, "rev-parse", "--show-toplevel")).trimEnd()
      const matches = await git(root, "grep", "--no-color", "-n", "-I", "-F", "-e", request.search, tree, "--")
      const excerpt = matches.trimEnd().split("\n").slice(0, 50).join("\n").slice(0, 12000)
      return excerpt.length < matches.trimEnd().length ? `${excerpt}\n[More matches omitted]` : excerpt
    } catch (err) {
      if (err.code === 1) return "No matches."
      throw err
    }
  }
  if (typeof request.path !== "string" || !Number.isSafeInteger(request.line) || request.line < 1) {
    throw new Error("Expected a snapshot path and positive line number")
  }
  const text = await git(cwd, "cat-file", "blob", `${tree}:${request.path}`)
  const start = Math.max(0, request.line - 31)
  return text.split("\n").slice(start, request.line + 30)
    .map((line, i) => `${start + i + 1}: ${line}`).join("\n").slice(0, 12000)
}
