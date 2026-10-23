import { describe, expect, it } from 'bun:test'

import { create_scope } from '@/core'
import { help_text } from '@/help'
import { cmd } from '@/helper'
import { internal_commands } from '@/internal'
import { prepare } from '@/schema'
import type { App } from '@/types'

import { memory_collector } from './shared'

function render(spec: App, columns?: number): string {
  const memory = memory_collector()
  const node = prepare(spec, internal_commands(spec), memory.collector)
  return help_text(
    create_scope(spec, node, 'tool', memory.collector),
    columns,
  )
}

describe('help presentation defaults', () => {
  it.each([24, 40, 80, 120])(
    'fits descriptions, labels, usage and examples in %i columns',
    (columns) => {
      const spec = {
        desc: 'A long description that should wrap into readable paragraphs without needing a custom formatter.\nSecond paragraph with more details.',
        examples: [`tool --output=${'x'.repeat(90)}`],
        main: cmd(
          {
            args: {
              source: {
                desc: 'The source directory containing all the files to inspect',
              },
            },
            flags: {
              output: {
                alias: 'o',
                fallback: '/tmp/output',
                desc: 'Where the command should write its result if requested',
              },
              ['long'.repeat(30)]: {
                desc: 'Long unbroken labels must wrap too',
              },
              extraordinarilyLongOptionName: {
                desc: 'A deliberately long label must not squeeze the description into a tiny column',
              },
            },
          },
          () => {},
        ),
      }
      const text = render(spec, columns)
      for (const line of text.split('\n')) {
        expect(Bun.stringWidth(line)).toBeLessThanOrEqual(columns)
        expect(line).toBe(line.trimEnd())
      }
      const joined = text.replace(/\s+/g, ' ')
      expect(joined).toContain('A long description that should wrap')
      expect(joined).toContain('Second paragraph')
      expect(text).toContain('Examples:')
    },
  )

  it('measures wide Unicode text by display width', () => {
    const text = render(
      {
        desc: '文件目录说明用于终端显示文件目录说明用于终端显示',
        main: cmd({}, () => {}),
      },
      24,
    )
    for (const line of text.split('\n')) {
      expect(Bun.stringWidth(line)).toBeLessThanOrEqual(24)
    }
  })

  it('displays strings, empty arrays and objects without ambiguous coercion', () => {
    const main = cmd(
      {
        flags: {
          empty: { fallback: '' },
          list: { resolver: [String], fallback: [] },
          values: { resolver: [String], fallback: ['a,b', 'two words'] },
          cache: { resolver: Boolean, fallback: false },
          object: {
            resolver: (raw) => ({ mode: raw }),
            fallback: { mode: 'safe' },
          },
          url: {
            resolver: (raw) => new URL(raw),
            fallback: new URL('https://example.com'),
          },
        },
      },
      () => {},
    )
    const text = render({ main }, 120)
    expect(text).toContain('[default: ""]')
    expect(text).toContain('[default: []] [repeatable]')
    expect(text).toContain('[default: ["a,b","two words"]]')
    expect(text).toContain('[default: false]')
    expect(text).toContain('[default: {"mode":"safe"}]')
    expect(text).toContain('[default: "https://example.com/"]')
    expect(text).not.toContain('[object Object]')
    expect(text).toContain('--list <string>')
    expect(text).not.toContain('--list <string...>')
  })

  it('handles unusual fallback values without failing help', () => {
    const circular: { self?: unknown } = {}
    circular.self = circular
    const main = cmd(
      {
        flags: {
          cycle: { resolver: () => circular, fallback: circular },
          numeric: { resolver: Number, fallback: NaN },
          omitted: { resolver: () => undefined, fallback: undefined },
        },
      },
      () => {},
    )
    const text = render({ main }, 120)
    expect(text).toContain('[default: [unserializable value]]')
    expect(text).toContain('[default: NaN]')
    expect(text).toContain('[default: undefined]')
  })

  it.each([NaN, Infinity, 0, -1])(
    'uses the standard width for invalid terminal width %s',
    (columns) => {
      const spec = { desc: 'A simple command', main: cmd({}, () => {}) }
      expect(render(spec, columns)).toBe(render(spec, 80))
    },
  )
})
