import assert from "node:assert/strict"
import { readdir, readFile, rm, stat } from "node:fs/promises"
import { join } from "node:path"
import test from "node:test"
import { debugRun } from "../debug.js"
import { runStage } from "../stage.js"

test("provider rejection records the stage without retrying or logging the prompt", async t => {
  const debug = await debugRun()
  t.after(() => rm(debug.directory, { recursive: true, force: true }))
  let calls = 0
  await assert.rejects(runStage({ name: "goal", task: "private input", debug,
    generate: () => { calls++; throw new Error("invalid_prompt: private input") },
  }), /goal: invalid_prompt/)
  assert.equal(calls, 1)
  const [file] = await readdir(debug.directory)
  assert.deepEqual(JSON.parse(await readFile(join(debug.directory, file), "utf8")),
    { stage: "goal", error: "invalid_prompt" })
})

test("debug preserves rejected output even if the next turn succeeds", async t => {
  const debug = await debugRun()
  t.after(() => rm(debug.directory, { recursive: true, force: true }))
  const responses = ['{"broken":', '{"ok":true}']
  await runStage({ name: "execution-flow", task: "", input: {}, debug,
    generate: () => responses.shift(), validate: value => assert.equal(value.ok, true) })
  const files = await readdir(debug.directory)
  assert.equal(files.length, 1)
  const file = join(debug.directory, files[0])
  assert.equal((await stat(file)).mode & 0o777, 0o600)
  assert.equal(JSON.parse(await readFile(file, "utf8")).response, '{"broken":')
})
