import { describe, expect, it } from 'bun:test'

import { cmd } from '@/helper'

import { invoke_app } from './shared'

describe('semantic metadata', () => {
  it('omits hidden commands and aliases from discovery without disabling them', async () => {
    let handled = false
    const secret = cmd(
      { hidden: true, alias: 'private', desc: 'Secret command' },
      () => {
        handled = true
      },
    )
    const spec = {
      sub: { secret, visible: cmd({ desc: 'Visible command' }) },
    }
    const help = await invoke_app(spec, ['--help'])
    expect(help.stdout).toContain('Visible command')
    expect(help.stdout).not.toContain('Secret command')
    expect(help.stdout).not.toContain('private')
    const typo = await invoke_app(spec, ['secrt'])
    expect(typo.stderr).not.toContain('Did you mean')
    expect((await invoke_app(spec, ['private'])).exitCode).toBe(0)
    expect(handled).toBe(true)
    expect((await invoke_app(spec, ['help', 'private'])).stdout).toContain(
      'Secret command',
    )
  })

  it('hides flag help and suggestions, not flag parsing or validation', async () => {
    let received: unknown
    const main = cmd(
      {
        flags: {
          secret: {
            alias: 'private',
            hidden: true,
            required: true,
            choices: ['safe'],
          },
        },
      },
      (ctx) => {
        received = ctx.flags.secret
      },
    )
    const help = await invoke_app({ main }, ['--help'])
    expect(help.exitCode).toBe(0)
    expect(help.stdout).not.toContain('--secret')
    expect(help.stdout).not.toContain('--private')
    const typo = await invoke_app({ main }, ['--secrt=x'])
    expect(typo.stderr).not.toContain('Did you mean `--secret`')
    expect((await invoke_app({ main }, [])).stderr).toContain(
      'Missing required flag',
    )
    expect((await invoke_app({ main }, ['--secret=bad'])).stderr).toContain(
      'Invalid parameter choice',
    )
    expect((await invoke_app({ main }, ['--private=safe'])).exitCode).toBe(
      0,
    )
    expect(received).toBe('safe')
  })

  it('renders deprecation notices and warns on selected commands without failing', async () => {
    let handled = false
    const legacy = cmd(
      {
        deprecated: 'Use modern instead',
        desc: 'Old command',
        alias: 'old',
      },
      () => {
        handled = true
      },
    )
    const spec = { sub: { legacy, modern: cmd({}) } }
    const help = await invoke_app(spec, ['--help'])
    expect(help.stdout).toContain('[deprecated: Use modern instead]')
    expect(help.stderr).toBe('')
    const own = await invoke_app(spec, ['help', 'legacy'])
    expect(own.stdout).toContain('Deprecated: Use modern instead')
    const result = await invoke_app(spec, ['old'])
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('is deprecated: Use modern instead')
    expect(handled).toBe(true)
    const root = await invoke_app({ main: legacy }, [])
    expect(root.exitCode).toBe(0)
    expect(root.stderr).toContain('is deprecated')
  })

  it('warns only on supplied deprecated parameter values, not fallbacks or help', async () => {
    const main = cmd(
      {
        args: { name: { required: false, deprecated: 'Use --name' } },
        flags: {
          tag: {
            resolver: [String],
            fallback: [],
            deprecated: 'Use --label',
          },
        },
      },
      () => {},
    )
    expect((await invoke_app({ main }, [])).stderr).toBe('')
    const result = await invoke_app({ main }, [
      'value',
      '--tag=a',
      '--tag=b',
    ])
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toContain('Argument `name` is deprecated')
    expect(result.stderr.match(/Flag `--tag` is deprecated/g)).toHaveLength(
      1,
    )
    const help = await invoke_app({ main }, ['--help'])
    expect(help.stderr).toBe('')
    expect(help.stdout).toContain('[deprecated: Use --label]')
  })

  it('renders root and command examples verbatim, with fixed wrapping', async () => {
    const create = cmd(
      { examples: ['tool create project --owner team'] },
      () => {},
    )
    const spec = { examples: ['tool help create'], sub: { create } }
    const root = await invoke_app(spec, ['--help'])
    expect(root.stdout).toContain('Examples:\n  tool help create')
    const child = await invoke_app(spec, ['create', '--help'])
    expect(child.stdout).toContain(
      'Examples:\n  tool create project --owner team',
    )
    expect(child.stdout).not.toContain('tool help create')
  })
})
