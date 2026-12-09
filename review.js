import { evidence, patch } from "./git.js"
import { parallel, PromptRejectedError, runStage } from "./stage.js"
import { core, optional, proof } from "./prompts/infra.js"

function requireValue(condition, message) {
  if (!condition) throw new Error(message)
}
function nonempty(value) {
  return typeof value === "string" && value.trim().length > 0
}
function analysis(value) {
  const items = []
  for (const kind of ["concerns", "dismissed"]) {
    requireValue(Array.isArray(value[kind]), `Expected ${kind} array`)
    for (const item of value[kind]) {
      requireValue(nonempty(item.location) && nonempty(item.reason), "Expected location and reason")
      items.push({ kind, location: item.location, reason: item.reason })
    }
  }
  return items
}

// Code excerpts in reasons often contain quotes or backslashes. This final
// response format needs no escaping; reject the whole answer on unknown lines.
const analysisRecovery = {
  instruction: `Final response: stop querying and summarize your analysis using plain lines INSTEAD of JSON.
One line per item: CONCERN path:line | reason or DISMISSED path:line | counterevidence.
Return NONE alone only if the analysis is complete and there are no items.
Return INCOMPLETE if you lack the evidence to finish. No headings or code fences.`,
  parse(text) {
    const result = { concerns: [], dismissed: [] }
    if (text.trim() === "NONE") return result
    for (const line of text.trim().split(/\r?\n/)) {
      const match = /^(CONCERN|DISMISSED) (.+?:\d+) \| (.+)$/.exec(line)
      if (!match) throw new Error("Invalid analysis record")
      result[match[1] === "CONCERN" ? "concerns" : "dismissed"].push({ location: match[2], reason: match[3] })
    }
    return result
  },
}

export async function review(cwd, id, generate, pullRequest, debug) {
  const snapshot = pullRequest ?? { commit: id, patch: await patch(cwd, id) }
  const lookup = request => evidence(cwd, id, request, pullRequest?.mergeBase)
  const stage = (name, task, input, validate, tools = false, recovery) =>
    runStage({ name, task, input, validate, generate, lookup: tools ? lookup : undefined, recovery, debug })

  const selected = await stage("planning",
    `Select stages by changed behavior, not file names. Select both storage and consensus if
acknowledgement or voting depends on persistence. Skip unrelated specialties.
Return {"stages":["name"]}; [] is valid.`,
    { ...snapshot, optional }, value => {
      requireValue(Array.isArray(value.stages) && value.stages.every(s => Object.hasOwn(optional, s)),
        "Unknown optional stage or missing stages array")
      return [...new Set(value.stages)]
    })
  const failures = []
  const analyses = await parallel([...Object.keys(core), ...selected], async name => {
    try {
      const items = await stage(name, `${core[name] ?? optional[name]}
Inspect the snapshot when a claim depends on unseen code. Only review problems introduced here,
including evidenced maintenance costs. For suggested fixes, prefer deletion or existing code
over new layers, configuration or dependencies; preserve the full required behavior.
Return {"concerns":[{"location":"path:line","reason":"trigger, evidence and impact"}],
"dismissed":[{"location":"path:line","reason":"suspected problem and concrete counterevidence"}]}.
Use empty arrays when appropriate.`, snapshot, analysis, true, analysisRecovery)
      return items.map(item => ({ ...item, stage: name }))
    } catch (error) {
      if (Object.hasOwn(core, name) || error instanceof PromptRejectedError) throw error
      failures.push(`${name}: ${error.message}`)
      return []
    }
  })
  const candidates = analyses.flat().map((item, i) => ({ ...item, id: i + 1 }))
  const coverage = failures.length ? `\n\n审查不完整：${failures.join("；")}` : ""
  if (!candidates.length) return `未发现已确认的回归。${coverage}`

  const clusters = await stage("deduplication",
    'Group candidates about the same root cause, including opposing evidence. Return {"groups":[[1,2],[3]]}. Assign every ID exactly once.',
    candidates, value => {
      requireValue(Array.isArray(value.groups) && value.groups.every(g => Array.isArray(g) && g.length),
        "Expected nonempty groups")
      const ids = value.groups.flat()
      requireValue(ids.length === candidates.length && new Set(ids).size === ids.length &&
        ids.every(i => Number.isInteger(i) && i >= 1 && i <= candidates.length), "Lost, duplicate or unknown candidate ID")
      return value.groups.map(group => group.map(i => candidates[i - 1]))
    })

  const decisions = await parallel(clusters, group => stage("verification",
    `Classify this single cluster. Return {"status":"confirmed|dismissed|contested","location":"path:line","reason":"proof or concrete question"}.
Confirm only with self-contained patch proof. Route speculation and conflicting evidence to contested.
${proof}`,
    { ...snapshot, group }, value => {
      validateDecision(value, ["confirmed", "dismissed", "contested"])
      const raised = group.some(item => item.kind === "concerns")
      const mixed = raised && group.some(item => item.kind === "dismissed")
      requireValue(!(raised && value.status === "dismissed") && !(mixed && value.status !== "contested"),
        "Raised concerns cannot be dismissed directly; mixed evidence requires post-verification")
      return { ...value, group }
    }))

  const resolved = await parallel(decisions, async decision => {
    if (decision.status !== "contested") return decision
    return stage("post-verification",
      `Inspect snapshot evidence for and against this candidate. ${proof}
Return {"status":"confirmed|dismissed|unresolved","location":"path:line","reason":"code evidence, trigger and impact or remaining uncertainty"}.`,
      { ...snapshot, decision }, (value, queries) => {
        validateDecision(value, ["confirmed", "dismissed", "unresolved"])
        requireValue(queries > 0 || value.status === "unresolved", "Inspect repository evidence before resolving")
        return value
      }, true)
  })
  // Render decisions directly: formatting cannot invent or drop findings.
  const lines = resolved.filter(item => item.status !== "dismissed").map(item =>
    `- ${item.status === "confirmed" ? "已确认" : "待核实"} · ${item.location}：${item.reason}`)
  return (lines.join("\n") || "未发现已确认的回归。") + coverage
}

function validateDecision(value, statuses) {
  requireValue(statuses.includes(value.status) && nonempty(value.reason) && nonempty(value.location),
    "Expected a valid status, location and reason")
}
