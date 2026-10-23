import { describe, expect, it } from 'bun:test'

import { app, cmd, snippet } from '@/helper'

import { invoke_app } from './shared'

describe('fixed CLI boundaries', () => {
  it('keeps root defaults, checks, flags and arguments out of child actions', async () => {
    let checked = false
    let received: unknown
    const globals = snippet({
      flags: {
        verbose: { alias: 'v', resolver: Boolean, fallback: false },
      },
    })
    const main = cmd(
      {
        flags: {
          root: {
            required: true,
            check: () => {
              checked = true
            },
          },
        },
        args: { input: {} },
      },
      () => {},
    )
    const leaf = cmd({ use: [globals] }, (ctx) => {
      received = ctx
    })
    const spec = { flags: globals.flags, main, sub: { leaf } }
    const result = await invoke_app(spec, ['-v', 'leaf'])
    expect(result.exitCode).toBe(0)
    expect(result.stderr).toBe('')
    expect(received).toMatchObject({ args: {}, flags: { verbose: true } })
    expect(checked).toBe(false)
    expect(
      (await invoke_app(spec, ['leaf', '--help'])).stdout,
    ).not.toContain('--root')
    expect((await invoke_app(spec, ['--help'])).stdout).toContain('--root')
    const root = await invoke_app(spec, [])
    expect(root.exitCode).toBe(1)
    expect(root.stderr).toContain('Missing required flag')
    expect(root.stderr).toContain('Missing required argument')
  })

  it.each([
    { argv: ['--root=one', 'leaf'] },
    { argv: ['--root', 'one', 'leaf'] },
    { argv: ['leaf', '--root=one'] },
  ])(
    'rejects root-local options supplied for a child: %j',
    async ({ argv }) => {
      let handled = false
      const main = cmd({ flags: { root: {} } }, () => {})
      const leaf = cmd({}, () => {
        handled = true
      })
      const result = await invoke_app({ main, sub: { leaf } }, argv)
      expect(result.exitCode).toBe(1)
      expect(result.stderr).toContain('Unknown flag occurred')
      expect(result.stderr).toContain('`--root')
      expect(handled).toBe(false)
    },
  )

  it('does not leak a root-local value even when a child reuses the same definition', async () => {
    const local = snippet({ flags: { label: { fallback: 'default' } } })
    let received: unknown
    const main = cmd({ use: [local] }, () => {})
    const leaf = cmd({ use: [local] }, (ctx) => {
      received = ctx.flags.label
    })
    const bad = await invoke_app({ main, sub: { leaf } }, [
      '--label=root',
      'leaf',
    ])
    expect(bad.exitCode).toBe(1)
    expect(bad.stderr).toContain('Unknown flag occurred')
    const good = await invoke_app({ main, sub: { leaf } }, [
      'leaf',
      '--label=child',
    ])
    expect(good.exitCode).toBe(0)
    expect(received).toBe('child')
  })

  it('allows independently typed local flags with the same name in separate actions', async () => {
    let rootValue: unknown
    let childValue: unknown
    const main = cmd(
      { flags: { value: { resolver: Number, required: true } } },
      (ctx) => {
        rootValue = ctx.flags.value
      },
    )
    const leaf = cmd(
      { flags: { value: { resolver: String, required: true } } },
      (ctx) => {
        childValue = ctx.flags.value
      },
    )
    expect(
      (await invoke_app({ main, sub: { leaf } }, ['--value=42'])).exitCode,
    ).toBe(0)
    expect(rootValue).toBe(42)
    expect(
      (await invoke_app({ main, sub: { leaf } }, ['leaf', '--value=text']))
        .exitCode,
    ).toBe(0)
    expect(childValue).toBe('text')
  })

  it('inherits parent options but never accepts a child option before its parent', async () => {
    let received: unknown
    const local = snippet({ flags: { token: { required: true } } })
    const leaf = cmd({ use: [local] }, (ctx) => {
      received = ctx.flags.token
    })
    const spec = { sub: { group: cmd({ use: [local], sub: { leaf } }) } }
    expect(
      (await invoke_app(spec, ['group', '--token=a', 'leaf'])).exitCode,
    ).toBe(0)
    expect(received).toBe('a')
    const invalid = await invoke_app(spec, ['--token=a', 'group', 'leaf'])
    expect(invalid.exitCode).toBe(1)
    expect(invalid.stderr).toContain('Unknown flag occurred')
  })

  it('preserves command-like values, commas and whitespace without splitting', async () => {
    let received: unknown
    const common = snippet({
      flags: { tag: { resolver: [String], fallback: [] } },
    })
    const leaf = cmd(
      { use: [common], args: { files: { resolver: [String] } } },
      (ctx) => {
        received = ctx
      },
    )
    const result = await invoke_app(
      { flags: common.flags, sub: { leaf } },
      [
        '--tag',
        'leaf',
        'leaf',
        '--tag=a,b',
        '--tag=',
        '--tag',
        ' a b ',
        '--',
        '-file',
        'a,b',
      ],
    )
    expect(result.exitCode).toBe(0)
    expect(received).toMatchObject({
      flags: { tag: ['leaf', 'a,b', '', ' a b '] },
      args: { files: ['-file', 'a,b'] },
    })
  })

  it('does not accept comma-separated numbers as an array shorthand', async () => {
    const main = cmd(
      { flags: { number: { resolver: [Number] } } },
      () => {},
    )
    const invalid = await invoke_app({ main }, ['--number=1,2'])
    expect(invalid.exitCode).toBe(1)
    expect(invalid.stderr).toContain('not a valid number')
    expect(
      (await invoke_app({ main }, ['--number', '-1', '--number=2']))
        .exitCode,
    ).toBe(0)
  })

  it('keeps help mandatory and reserves built-in names and aliases', async () => {
    const collision = await invoke_app(
      { sub: { leaf: cmd({ alias: 'help' }) } },
      ['--help'],
    )
    expect(collision.exitCode).toBe(1)
    expect(collision.stderr).toContain('reserved')
    const help = await invoke_app({}, ['help'])
    expect(help.exitCode).toBe(0)
    expect(help.stdout).toContain('Usage:')
    const version = await invoke_app({ ver: '1.2.3' }, ['-V'])
    expect(version).toEqual({ stdout: '1.2.3\n', stderr: '', exitCode: 0 })
  })

  it('removes configuration switches from the authoring API', () => {
    // @ts-expect-error There is no parser-configuration argument.
    app({}, { tweaks: { variadicFlagValues: true } })
    // @ts-expect-error Built-in handling cannot be disabled.
    app({ config: { help: false, version: false } })
    expect(true).toBe(true)
  })
})
