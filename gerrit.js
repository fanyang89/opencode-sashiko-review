import { execFile } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { git } from "./git.js"

const exec = promisify(execFile)
const projectPattern = /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/
const numberPattern = /^[1-9]\d*$/

export function gerritTarget(text) {
  const value = text.trim()
  if (/^I[0-9a-f]{40}$/i.test(value) && value.startsWith("I")) return { changeId: value }
  if (!/^https?:\/\//i.test(value)) return
  const url = new URL(value)
  const match = /^(.*?)\/c\/(.+)\/\+\/([1-9]\d*)(?:\/([1-9]\d*))?\/?$/.exec(url.pathname)
  if (!match) return
  const project = decodeURIComponent(match[2])
  if (!projectPattern.test(project) || url.username || url.password) throw new Error("Invalid Gerrit change URL")
  return { project, number: match[3], patchSet: match[4], host: url.hostname,
    repository: `${url.origin}${match[1]}/${project}` }
}

async function remoteInfo(cwd, name) {
  const raw = await git(cwd, "remote", "get-url", name).catch(() => "")
  const address = raw.trim().replace(/^([\w.-]+@[\w.-]+):([^/].*)$/, "ssh://$1/$2")
  if (!/^(ssh|https?):\/\//.test(address)) return
  const url = new URL(address)
  if (url.password || (url.protocol !== "ssh:" && url.username)) return
  const project = decodeURIComponent(url.pathname.slice(1)).replace(/\.git$/, "")
  if (projectPattern.test(project)) return { url, project, repository: raw.trim() }
}

async function locate(cwd, target) {
  const remotes = (await Promise.all(["gerrit", "origin"].map(name => remoteInfo(cwd, name)))).filter(Boolean)
  if (!target.changeId) {
    const match = remotes.find(r => r.url.hostname === target.host && r.project === target.project)
    return { ...target, repository: match?.repository ?? target.repository }
  }
  const remote = remotes.find(r => r.url.protocol === "ssh:")
  if (!remote) throw new Error("Change-Id 查询需要 SSH Gerrit remote（gerrit 或 origin）；也可以输入完整 change URL。")
  const { url, project } = remote
  const args = ["-o", "BatchMode=yes"]
  if (url.port) args.push("-p", url.port)
  if (url.username) args.push("-l", decodeURIComponent(url.username))
  args.push("--", url.hostname, "gerrit", "query", "--format=JSON", "--current-patch-set",
    `project:${project}`, `change:${target.changeId}`)
  const { stdout } = await exec("ssh", args, { cwd, timeout: 30000 })
  const changes = stdout.trim().split("\n").filter(Boolean).map(line => JSON.parse(line))
    .filter(row => row.project === project && row.id?.toLowerCase() === target.changeId.toLowerCase())
  if (changes.length !== 1) throw new Error(`Change-Id 在 ${project} 匹配 ${changes.length} 条变更；请指定完整 change URL。`)
  const number = String(changes[0].number)
  const patchSet = String(changes[0].currentPatchSet?.number)
  if (![number, patchSet].every(n => numberPattern.test(n))) throw new Error("Invalid Gerrit query result")
  return { project, number, patchSet, repository: remote.repository }
}

export async function withGerritChange(cwd, target, run) {
  const change = await locate(cwd, target)
  const prefix = `refs/changes/${change.number.slice(-2).padStart(2, "0")}/${change.number}/`
  let patchSet = change.patchSet
  if (!patchSet) {
    const refs = await git(cwd, "ls-remote", "--refs", change.repository, `${prefix}*`)
    const versions = refs.trim().split("\n").map(line => line.split("\t")[1])
      .filter(ref => ref?.startsWith(prefix)).map(ref => ref.slice(prefix.length)).filter(n => numberPattern.test(n))
    patchSet = versions.sort((a, b) => Number(b) - Number(a))[0]
    if (!patchSet) throw new Error(`找不到 ${change.project}~${change.number} 的 patch set。`)
  }
  const dir = await mkdtemp(join(tmpdir(), "sashiko-gerrit-"))
  try {
    await git(dir, "init", "-q")
    await git(dir, "fetch", "--no-tags", "--no-recurse-submodules", "--depth=2", change.repository, prefix + patchSet)
    const id = (await git(dir, "rev-parse", "--verify", "FETCH_HEAD^{commit}")).trim()
    return await run(dir, id, `${change.project}~${change.number} · patch set ${patchSet}`)
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}
