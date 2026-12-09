import { Plugin } from "@opencode/plugin"
import { commits } from "./git.js"
import { review } from "./review.js"

export default Plugin.define({
  id: "sashiko-review",
  async setup(ctx) {
    await ctx.command.transform(editor => editor.add({
      name: "sashiko-review",
      description: "Review a local Git commit or A..B range (default HEAD)",
      async execute({ sessionID, prompt }) {
        const session = await ctx.session.get({ sessionID })
        const cwd = session.location.directory
        const post = text => ctx.session.synthetic({ sessionID, text, description: text, resume: false })
        const generate = async prompt => {
          const result = await ctx.experimental.generate.text({ model: session.model, prompt })
          if (!result.text.trim()) throw new Error("Empty model response")
          return result.text
        }
        const ids = await commits(cwd, prompt.text)
        if (!ids.length) await post("审查范围为空。")
        for (const [index, id] of ids.entries()) {
          try {
            await post(`## ${id} (${index + 1}/${ids.length})\n\n${await review(cwd, id, generate)}`)
          } catch (error) {
            await post(`审查未完成：${id} (${index + 1}/${ids.length})。${error.message}`)
            break
          }
        }
      },
    }))
  },
})
