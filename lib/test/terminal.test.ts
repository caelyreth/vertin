import { describe, expect, it } from 'bun:test'

import { strip } from '@/tint'

const fixture = Bun.fileURLToPath(
  new URL('./fixtures/diagnostics.ts', import.meta.url),
)

async function render_diagnostics(forceColor: string | undefined) {
  const child = Bun.spawn([process.execPath, fixture], {
    stdout: 'pipe',
    stderr: 'pipe',
    env: {
      ...Bun.env,
      NO_COLOR: forceColor === undefined ? '1' : '',
      FORCE_COLOR: forceColor ?? '',
      NODE_DISABLE_COLORS: '',
    },
  })
  const [stdout, stderr, exitCode] = await Promise.all([
    new Response(child.stdout).text(),
    new Response(child.stderr).text(),
    child.exited,
  ])
  return { stdout, stderr, exitCode }
}

describe('terminal diagnostics', () => {
  it('preserves diagnostic text with color enabled or disabled', async () => {
    const [plain, disabled, colored] = await Promise.all([
      render_diagnostics(undefined),
      render_diagnostics('0'),
      render_diagnostics('1'),
    ])

    expect(plain.exitCode).toBe(0)
    expect(disabled.exitCode).toBe(0)
    expect(colored.exitCode).toBe(0)
    expect(plain.stdout).toBe('')
    expect(disabled.stdout).toBe('')
    expect(colored.stdout).toBe('')
    expect(plain.stderr).not.toContain('\x1b[')
    expect(disabled.stderr).not.toContain('\x1b[')
    expect(colored.stderr).toContain('\x1b[')
    expect(strip(colored.stderr)).toBe(plain.stderr)
    expect(disabled.stderr).toBe(plain.stderr)
    expect(plain.stderr).toContain('WARN Draft name adjusted')
    expect(plain.stderr).toContain('INFO Workspace scanned')
    expect(plain.stderr).toContain('ERROR Cannot write file')
    expect(plain.stderr.match(/Workspace scanned/g)).toHaveLength(1)
  })
})
