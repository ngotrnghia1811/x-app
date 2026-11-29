import type { Result, Runner } from '../scripts/lib/install-core.mjs'

export interface Call {
  host: string
  script: string
}

// A runner that runs nothing. It records each script and gives the answer of the test. No SSH and no build runs.
export function fakeRunner(answer: (host: string, script: string) => Partial<Result> | undefined) {
  const calls: Call[] = []
  const give = (host: string, script: string): Promise<Result> => {
    calls.push({ host, script })
    return Promise.resolve({ code: 0, stdout: '', stderr: '', ...answer(host, script) })
  }
  const runner: Runner = {
    run: (host, script) => give(host, script),
    copy: (host, from, to) => give(host, `copy ${from} to ${to}`),
  }
  return { runner, calls }
}

export const out = (...lines: string[]) => ({ stdout: `${lines.join('\n')}\n` })
