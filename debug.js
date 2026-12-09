import { mkdtemp, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join } from "node:path"

export async function debugRun() {
  const directory = await mkdtemp(join(tmpdir(), "sashiko-review-"))
  let sequence = 0
  return {
    directory,
    async rejected(stage, error, response) {
      const file = join(directory, `${++sequence}-${stage}.json`)
      await writeFile(file, JSON.stringify({ stage, error: error.message, response }, null, 2),
        { mode: 0o600, flag: "wx" })
    },
  }
}
