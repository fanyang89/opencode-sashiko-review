import assert from "node:assert/strict"
import test from "node:test"
import { githubTarget, resolveTarget } from "../github.js"

test("dispatch GitHub targets without taking over local revision names", async () => {
  assert.equal(await resolveTarget(".", "PR #134 trailing"), undefined)
  assert.deepEqual(githubTarget("open fanyang89/grpc-lite"), { repo: "fanyang89/grpc-lite" })
  assert.deepEqual(githubTarget("https://github.com/fanyang89/grpc-lite/pull/134/"),
    { repo: "fanyang89/grpc-lite", number: "134" })
  assert.equal(githubTarget("open"), undefined)
  assert.equal(githubTarget("main..feature/pr"), undefined)
  assert.throws(() => githubTarget("open ../bad"))
  assert.throws(() => githubTarget("https://example.com/org/repo/pull/2"))
})
