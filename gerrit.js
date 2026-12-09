import { execFile } from "node:child_process"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { promisify } from "node:util"
import { git } from "./git.js"
import { StageOutputError } from "./stage.js"

const exec = promisify(execFile)
const projectPattern = /^[\w-][\w.-]*(?:\/[\w-][\w.-]*)*$/
const numberPattern = /^[1-9]\d*$/

export function gerritTarget(text) {
  const value = text.trim()
  const chain = /^chain\s+(.+)$/i.exec(value)
  if (chain) {
    const target = gerritTarget(chain[1])
    if (!target || target.chain) throw new Error("chain 需要 Gerrit change URL 或 Change-Id。")
    return { ...target, chain: true }
  }
  if (/^I[0-9a-f]{40}$/i.test(value) && value.startsWith("I")) return { changeId: value }
  if (!/^https?:\/\//i.test(value)) return
  const url = new URL(value)
  const match = /^(.*?)\/c\/(.+)\/\+\/([1-9]\d*)(?:\/([1-9]\d*))?\/?$/.exec(url.pathname)
  if (!match) return
  const project = decodeURIComponent(match[2])
  if (!projectPattern.test(project) || url.username || url.password) throw new Error("Invalid Gerrit change URL")
  return { project, number: match[3], patchSet: match[4], host: url.hostname, webRoot: `${url.origin}${match[1]}/`,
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
    return { ...target, ssh: match?.url.protocol === "ssh:" ? match.url : undefined,
      repository: match?.repository ?? target.repository }
  }
  const remote = remotes.find(r => r.url.protocol === "ssh:")
  if (!remote) throw new Error("Change-Id 查询需要 SSH Gerrit remote（gerrit 或 origin）；也可以输入完整 change URL。")
  const { url, project } = remote
  const rows = await sshQuery(cwd, url, project, `change:${target.changeId}`, "--current-patch-set")
  const changes = rows.filter(row => row.id?.toLowerCase() === target.changeId.toLowerCase())
  if (changes.length !== 1) throw new Error(`Change-Id 在 ${project} 匹配 ${changes.length} 条变更；请指定完整 change URL。`)
  const number = String(changes[0].number)
  const patchSet = String(changes[0].currentPatchSet?.number)
  if (![number, patchSet].every(n => numberPattern.test(n))) throw new Error("Invalid Gerrit query result")
  return { project, number, patchSet, repository: remote.repository, ssh: url }
}

async function sshQuery(cwd, url, project, filter, flag) {
  const args = ["-o", "BatchMode=yes"]
  if (url.port) args.push("-p", url.port)
  if (url.username) args.push("-l", decodeURIComponent(url.username))
  args.push("--", url.hostname, "gerrit", "query", "--format=JSON", flag, `project:${project}`, filter)
  const { stdout } = await exec("ssh", args, { cwd, timeout: 30000 })
  const rows = stdout.trim().split("\n").filter(Boolean).map(line => JSON.parse(line))
  if (rows.at(-1)?.type !== "stats" || rows.some(row => row.type === "error")) throw new Error("Gerrit query failed")
  return rows.filter(row => row.project === project)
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
    const label = `${change.project}~${change.number} · patch set ${patchSet}`
    if (!target.chain) return await run(dir, id, label)
    const seen = new Set()
    const ordered = []
    async function visit(sha, name) {
      if (seen.has(sha)) return
      seen.add(sha)
      const parents = (await git(dir, "show", "-s", "--format=%P", sha)).trim().split(" ").filter(Boolean)
      for (const parent of parents) {
        if (seen.has(parent)) continue
        const dep = await openParent(cwd, change, parent)
        if (!dep) continue
        const ref = `refs/changes/${dep.number.slice(-2).padStart(2, "0")}/${dep.number}/${dep.version}`
        await git(dir, "fetch", "--no-tags", "--no-recurse-submodules", "--depth=2", change.repository, ref)
        if ((await git(dir, "rev-parse", "FETCH_HEAD")).trim() !== parent) throw new Error("Gerrit patch set changed")
        await visit(parent, `${change.project}~${dep.number} · patch set ${dep.version}`)
      }
      ordered.push({ sha, name })
    }
    await visit(id, label)
    const reports = []
    for (const [index, entry] of ordered.entries()) {
      const position = `${entry.name} (${index + 1}/${ordered.length})`
      try {
        reports.push((await run(dir, entry.sha, position)).content)
      } catch (error) {
        reports.push(`审查未完成：${position}。${error.message}`)
        if (!(error instanceof StageOutputError)) break
      }
    }
    return { content: reports.join("\n\n") }
  } finally {
    await rm(dir, { recursive: true, force: true })
  }
}

async function openParent(cwd, change, sha) {
  let matches
  if (change.ssh) {
    const rows = await sshQuery(cwd, change.ssh, change.project, `commit:${sha}`, "--patch-sets")
    matches = rows.filter(row => row.open).flatMap(row => row.patchSets
      .filter(ps => ps.revision === sha).map(ps => ({ number: String(row.number), version: String(ps.number) })))
  } else {
    const url = new URL("changes/", change.webRoot)
    url.search = new URLSearchParams({ q: `project:${change.project} status:open commit:${sha}`, o: "ALL_REVISIONS" })
    const response = await fetch(url, { signal: AbortSignal.timeout(30000) })
    if (!response.ok) throw new Error(`Gerrit change query: HTTP ${response.status}`)
    const rows = JSON.parse((await response.text()).replace(/^\)\]\}'\r?\n/, ""))
    matches = rows.filter(row => row.project === change.project && row.revisions?.[sha])
      .map(row => ({ number: String(row._number), version: String(row.revisions[sha]._number) }))
  }
  if (matches.length > 1 || matches.some(m => !numberPattern.test(m.number) || !numberPattern.test(m.version))) {
    throw new Error(`无法唯一确定父提交 ${sha} 对应的 Gerrit patch set。`)
  }
  return matches[0]
}
