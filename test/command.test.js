import assert from "node:assert/strict"
import test from "node:test"
import plugin from "../index.js"

test("PR lookup shows a start message and a visible failure without a model call", async () => {
  let command
  let tool
  let prompt
  const progress = []
  await plugin.setup({
    command: { transform: register => register({ add: value => { command = value } }) },
    tool: { transform: register => register({ add: value => { tool = value } }) },
    session: {
      get: () => ({ location: { directory: "/dev/null" } }),
      prompt: input => { prompt = input },
    },
  })
  await command.execute({ sessionID: "test", prompt: { text: "" } })
  assert.match(prompt.text, /sashiko_review.*"HEAD"/)
  await command.execute({ sessionID: "test", prompt: { text: "PR" } })
  assert.match(prompt.text, /sashiko_review.*"PR"/)
  const result = await tool.execute({ target: "PR" }, {
    sessionID: "test", progress: item => progress.push(item), signal: new AbortController().signal,
  })
  assert.match(progress[0].status, /PR/)
  assert.match(result.content, /审查未完成/)
})
