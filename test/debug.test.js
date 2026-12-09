import assert from "node:assert/strict"
import { readdir, readFile, rm, stat } from "node:fs/promises"
import { join } from "node:path"
import test from "node:test"
import { debugRun } from "../debug.js"
import { runStage } from "../stage.js"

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
