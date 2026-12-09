import assert from "node:assert/strict"
import test from "node:test"
import { runStage } from "../stage.js"

test("execute adjacent queries before evaluating a finding from the same response", async () => {
  const queries = [{ search: 'quote " and literal }{' }, { path: "file", line: 12 }]
  const replies = [queries.map(q => JSON.stringify(q)).join("") + '\n{"result":"premature"}',
    '{"result":"verified"}']
  const seen = []
  const result = await runStage({
    name: "goal", input: {}, task: "", generate: () => replies.shift(),
    lookup: q => { seen.push(q); return "source" },
    validate: value => value.result,
  })
  assert.deepEqual(seen, queries)
  assert.equal(result, "verified")
})

test("never execute a prefix of a truncated query batch", async () => {
  let calls = 0
  await assert.rejects(runStage({
    name: "goal", input: {}, task: "", generate: () => '{"search":"ok"}{"path":',
    lookup: () => calls++, validate: () => assert.fail(),
  }), /goal:/)
  assert.equal(calls, 0)
})
