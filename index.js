import { Plugin } from "@opencode/plugin"
import { commits } from "./git.js"
import { review } from "./review.js"
import { listOpen, resolveTarget, withPullRequest } from "./github.js"
import { gerritTarget, withGerritChange } from "./gerrit.js"

export default Plugin.define({
  id: "sashiko-review",
  async setup(ctx) {
    await ctx.command.transform(editor => editor.add({
      name: "sashiko-review",
      description: "Review commits, ranges, GitHub PRs or Gerrit changes. Use chain <Gerrit URL or Change-Id> for a stack, open OWNER/REPO for open PRs.",
      async execute({ sessionID, prompt, delivery }) {
        await ctx.session.prompt({ sessionID, delivery,
          text: `Run the sashiko_review tool once with this literal target: ${JSON.stringify(prompt.text.trim())}. Display its report or error in Chinese. Do not edit files or publish comments.` })
      },
    }))
    await ctx.tool.transform(editor => editor.add({
      name: "sashiko_review",
      description: "Run the Sashiko read-only review and return the finished report.",
      options: { codemode: false },
      input: { type: "object", properties: { target: { type: "string" } }, required: ["target"], additionalProperties: false },
      async execute({ target: text }, { sessionID, progress, signal }) {
        const session = await ctx.session.get({ sessionID })
        const cwd = session.location.directory
        const reports = []
        const generate = async prompt => {
          signal.throwIfAborted()
          const result = await ctx.experimental.generate.text({ model: session.model, prompt }, { signal })
          if (!result.text.trim()) throw new Error("Empty model response")
          return result.text
        }
        try {
          await progress({ status: `正在读取审查目标：${text.trim() || "HEAD"}…` })
          const change = gerritTarget(text)
          if (change) return await withGerritChange(cwd, change, async (dir, id, label) => {
            await progress({ status: `正在审查 ${label}` })
            return { content: `## ${label}\n\n${id}\n\n${await review(dir, id, generate)}` }
          })
          const target = await resolveTarget(cwd, text)
          if (target) {
            if (!target.number) {
              return { content: await listOpen(target.repo) }
            }
            return await withPullRequest(target, async (dir, pr) => {
              await progress({ status: `正在审查 ${target.repo}#${target.number} · ${pr.commit.slice(0, 12)}` })
              const result = pr.patch ? await review(dir, pr.commit, generate, pr) : "审查范围为空。"
              return { content: `## ${target.repo}#${target.number} · ${pr.title}\n\n${pr.url}\n\n${pr.mergeBase}...${pr.commit}\n\n${result}` }
            })
          }
          const ids = await commits(cwd, text)
          if (!ids.length) return { content: "审查范围为空。" }
          for (const [index, id] of ids.entries()) {
            try {
              await progress({ status: `正在审查 ${id} (${index + 1}/${ids.length})` })
              reports.push(`## ${id} (${index + 1}/${ids.length})\n\n${await review(cwd, id, generate)}`)
            } catch (error) {
              throw new Error(`${id} (${index + 1}/${ids.length})。${error.message}`)
            }
          }
        } catch (error) {
          reports.push(`审查未完成：${error.message}`)
        }
        return { content: reports.join("\n\n") }
      },
    }))
  },
})
