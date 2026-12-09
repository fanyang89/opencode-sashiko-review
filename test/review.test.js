import assert from "node:assert/strict"
import { execFileSync } from "node:child_process"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"
import test from "node:test"
import { commits, evidence } from "../git.js"
import { review } from "../review.js"

test("resolve the range and verify against the commit, even in a dirty checkout", async t => {
  const cwd = await mkdtemp(join(tmpdir(), "sashiko-test-"))
  t.after(() => rm(cwd, { recursive: true, force: true }))
  const git = (...args) => execFileSync("git", ["-c", "user.name=Test", "-c",
    "user.email=test@example.org", "-c", "commit.gpgsign=false", ...args], { cwd, encoding: "utf8" }).trim()
  git("init", "-q")
  await writeFile(join(cwd, "caller"), "old caller\n")
  git("add", "caller")
  git("commit", "-qm", "initial")
  await writeFile(join(cwd, "callee"), "new code\n")
  git("add", "callee")
  git("commit", "-qm", "update")
  const id = git("rev-parse", "HEAD")
  assert.match(await evidence(cwd, id, { side: "parent", path: "caller", line: 1 }), /old caller/)
  assert.equal(await evidence(cwd, id, { side: "parent", search: "new code" }), "No matches.")
  await assert.rejects(evidence(cwd, id, { side: "parent", path: "callee", line: 1 }))
  await writeFile(join(cwd, "caller"), "dirty caller\n")
  assert.deepEqual(await commits(cwd, "HEAD~1..HEAD"), [id])
  assert.deepEqual(await commits(cwd, ""), [id])
  assert.deepEqual(await commits(cwd, "HEAD..HEAD"), [])
  await assert.rejects(commits(cwd, "HEAD...HEAD"))
  await assert.rejects(commits(cwd, "--all"))
  const stages = []
  const report = await review(cwd, id, async prompt => {
    const name = prompt.split("\n")[0].slice(7)
    stages.push(name)
    if (name === "planning") return '{"stages":["locking"]}'
    if (name === "locking") throw new Error("quota")
    if (name === "goal") return '{"concerns":[{"location":"callee:1","reason":"Check caller"}],"dismissed":[]}'
    if (name === "implementation") return '{"dismissed":[{"location":"caller:1","reason":"Caller handles it"}],"concerns":[]}'
    if (name === "execution-flow") return '{"concerns":[],"dismissed":[]}'
    if (name === "deduplication") return '{"groups":[[1,2]]}'
    if (name === "verification") return '{"status":"contested","location":"callee:1","reason":"Inspect caller"}'
    assert.equal(name, "post-verification")
    if (!prompt.includes("Snapshot evidence:")) return '{"search":"old caller"}'
    assert.ok(prompt.includes(`${id}:caller:1:old caller`))
    if (!prompt.includes("1: old caller")) return '{"path":"caller","line":1}'
    assert.ok(!prompt.includes("dirty caller"))
    return '{"status":"confirmed","location":"callee:1","reason":"原调用方仍依赖旧契约。"}'
  })
  assert.match(report, /已确认 · callee:1/)
  assert.match(report, /审查不完整：locking: quota/)
  assert.equal(stages.filter(name => name === "post-verification").length, 3)
  await assert.rejects(review(cwd, id, async () => "invalid planner output"), /planning:/)
  const empty = await review(cwd, id, async prompt => {
    if (prompt.startsWith("Stage: planning")) return '{"stages":[]}'
    assert.match(prompt, /^Stage: (goal|implementation|execution-flow)\n/)
    return '{"concerns":[],"dismissed":[]}'
  })
  assert.equal(empty, "未发现已确认的回归。")
  const specialists = new Set()
  await review(cwd, id, async prompt => {
    const stage = prompt.split("\n")[0].slice(7)
    if (stage === "planning") return '{"stages":["storage","consensus"]}'
    if (stage === "storage" || stage === "consensus") {
      specialists.add(stage)
      assert.ok(prompt.includes(stage === "storage" ? "last durable record" : "voter set"))
    }
    return '{"concerns":[],"dismissed":[]}'
  })
  assert.deepEqual(specialists, new Set(["storage", "consensus"]))
})
