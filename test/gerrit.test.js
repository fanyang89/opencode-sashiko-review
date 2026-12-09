import assert from "node:assert/strict"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { gerritTarget, withGerritChange } from "../gerrit.js"
import { git } from "../git.js"
import { review } from "../review.js"

test("Gerrit ref lookup pins an explicit patch set or selects the latest numeric ref", async t => {
  const dir = await mkdtemp(join(tmpdir(), "gerrit-test-"))
  t.after(() => rm(dir, { recursive: true, force: true }))
  await git(dir, "init", "-q")
  const hashes = []
  for (const version of ["2", "10"]) {
    await git(dir, "-c", "user.name=Test", "-c", "user.email=test@example.org", "-c", "commit.gpgsign=false",
      "commit", "--allow-empty", "-qm", version)
    const id = (await git(dir, "rev-parse", "HEAD")).trim()
    await git(dir, "update-ref", `refs/changes/07/7/${version}`, id)
    hashes.push(id)
  }
  await git(dir, "update-ref", "refs/changes/07/7/meta", hashes[0])
  const url = "https://review.example/c/team/storage/+/7"
  for (const [suffix, expected] of [["/2", hashes[0]], ["", hashes[1]]]) {
    const target = gerritTarget(url + suffix)
    assert.equal(target.project, "team/storage")
    target.repository = `file://${dir}`
    assert.equal(await withGerritChange(dir, target, (_, id) => id), expected)
  }
  assert.equal(gerritTarget("https://github.com/org/repo/pull/7"), undefined)
  assert.deepEqual(gerritTarget(`I${"a".repeat(40)}`), { changeId: `I${"a".repeat(40)}` })
  const chain = gerritTarget(`chain ${url}/10`)
  chain.repository = `file://${dir}`
  t.mock.method(globalThis, "fetch", async url => {
    assert.equal(url.origin, "https://review.example")
    assert.match(url.searchParams.get("q"), new RegExp(`commit:${hashes[0]}$`))
    return Response.json([{ project: "team/storage", _number: 7, revisions: { [hashes[0]]: { _number: 2 } } }])
  })
  const report = await withGerritChange(dir, chain, async (_, id) => ({ content: id }))
  assert.equal(report.content, hashes.join("\n\n"))
  for (const final of ["NONE", "INCOMPLETE"]) {
    let recovered = 0
    const report = await withGerritChange(dir, chain, async (cwd, id) => {
      const result = await review(cwd, id, async prompt => {
        if (prompt.startsWith("Stage: planning")) return '{"stages":[]}'
        if (id === hashes[0] && prompt.startsWith("Stage: execution-flow")) {
          if (!prompt.includes("INSTEAD of JSON")) return '{"concerns":'
          recovered++
          return final
        }
        return '{"concerns":[],"dismissed":[]}'
      })
      return { content: `${id}: ${result}` }
    })
    assert.equal(recovered, 1)
    assert.ok(report.content.includes(hashes[1]))
    assert.equal(report.content.includes("审查未完成"), final === "INCOMPLETE")
  }
})
