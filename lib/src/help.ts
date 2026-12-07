/**
 * @license MIT
 * @file Schema-driven help with a fixed, terminal-aware presentation.
 * @author Yu <me@iki.moe>
 * @copyright Yu 2026
 */

import {
  flag_names,
  is_array_resolver,
  is_boolean,
  resolver_unit,
} from './schema'
import { strip } from './tint'
import type { _ContextScope, Argument, Flag } from './types'
import { to_array } from './utils'

type _Row = readonly [string, string]

interface _HelpWriter {
  readonly width: number
  readonly lines: string[]
}

function argument_label(key: string, param: Argument): string {
  const name = is_array_resolver(param.resolver) ? `${key}...` : key
  return (param.required ?? true) && !Object.hasOwn(param, 'fallback')
    ? `<${name}>`
    : `[${name}]`
}

function value_label(flag: Flag): string {
  if (is_boolean(flag.resolver)) return ''
  const resolver = resolver_unit(flag.resolver)
  const name =
    resolver === Number
      ? 'number'
      : resolver === String || resolver === undefined
        ? 'string'
        : 'value'
  // Repeatable options still take one value per occurrence, not a list.
  return ` <${name}>`
}

function default_text(value: unknown): string {
  if (typeof value === 'function') return '[function]'
  if (value === undefined) return 'undefined'
  if (typeof value === 'number' && !Number.isFinite(value)) {
    return String(value)
  }
  if (typeof value === 'bigint' || typeof value === 'symbol') {
    return String(value)
  }
  try {
    return (
      JSON.stringify(value, (_, item: unknown) =>
        typeof item === 'bigint' ? String(item) : item,
      ) ?? '[value]'
    )
  } catch {
    return '[unserializable value]'
  }
}

function parameter_desc(param: Argument | Flag, required: boolean): string {
  const parts = [param.desc ?? '']
  if (param.choices) {
    parts.push(`[choices: ${param.choices.map(default_text).join(', ')}]`)
  }
  if (Object.hasOwn(param, 'fallback')) {
    parts.push(`[default: ${default_text(param.fallback)}]`)
  } else if (param.required ?? required) {
    parts.push('[required]')
  }
  if (is_array_resolver(param.resolver) && !required) {
    parts.push('[repeatable]')
  }
  if (param.deprecated) parts.push(`[deprecated: ${param.deprecated}]`)
  return parts.filter(Boolean).join(' ')
}

// MARK: - layout

function string_width(text: string): number {
  return typeof Bun !== 'undefined' && typeof Bun.stringWidth === 'function'
    ? Bun.stringWidth(text)
    : strip(text).length
}

function split_word(
  word: string,
  width: number,
  continuation: number,
): string[] {
  const parts: string[] = []
  let part = ''
  for (const char of word) {
    if (part && string_width(part + char) > width) {
      parts.push(part)
      part = ''
      width = continuation
    }
    part += char
  }
  if (part) parts.push(part)
  return parts
}

function wrap_line(
  writer: _HelpWriter,
  text: string,
  prefix: string,
  continuation: string,
): void {
  let line = prefix
  let indent = prefix
  for (const word of text.trim().split(/\s+/)) {
    if (!word) continue
    const gap = line === indent ? '' : ' '
    if (line !== indent && string_width(line + gap + word) > writer.width) {
      writer.lines.push(line)
      indent = continuation
      line = indent
    }
    const pieces = split_word(
      word,
      Math.max(1, writer.width - string_width(indent)),
      Math.max(1, writer.width - string_width(continuation)),
    )
    for (const [index, piece] of pieces.entries()) {
      if (index > 0) {
        writer.lines.push(line)
        indent = continuation
        line = indent
      }
      line += (line === indent ? '' : ' ') + piece
    }
  }
  writer.lines.push(line.trimEnd())
}

function paragraph(
  writer: _HelpWriter,
  text: string,
  prefix = '',
  continuation = prefix,
): void {
  for (const line of text.split('\n')) {
    wrap_line(writer, line, prefix, continuation)
  }
}

function section(
  writer: _HelpWriter,
  title: string,
  rows: readonly _Row[],
): void {
  if (rows.length === 0) return
  writer.lines.push('', `${title}:`)
  const labelWidth = Math.max(...rows.map(([label]) => string_width(label)))
  const stacked = labelWidth + 4 > Math.floor(writer.width / 2)
  for (const [label, desc] of rows) {
    if (!desc || stacked) {
      paragraph(writer, label, '  ', '    ')
      if (desc) paragraph(writer, desc, '    ')
    } else {
      const prefix = `  ${label}${' '.repeat(labelWidth - string_width(label) + 2)}`
      paragraph(writer, desc, prefix, ' '.repeat(labelWidth + 4))
    }
  }
}

function usage_lines(writer: _HelpWriter, scope: _ContextScope): void {
  const base = [scope.name, ...scope.path].join(' ')
  const options = Object.values(scope.flags).some((flag) => !flag.hidden)
    ? ' [options]'
    : ''
  const args = Object.entries(scope.args)
    .map(([key, param]) => argument_label(key, param))
    .join(' ')
  const hasChildren = Object.values(scope.sub).some(
    (child) => !child.hidden,
  )
  writer.lines.push('Usage:')
  if (scope.cmd.handler || !hasChildren) {
    paragraph(
      writer,
      `${base}${options}${args ? ` ${args}` : ''}`,
      '  ',
      '    ',
    )
  }
  if (hasChildren) {
    paragraph(writer, `${base} <command>${options}`, '  ', '    ')
  }
}

/**
 * Width comes from the output terminal, not application configuration.
 * Non-terminal output has a stable 80-column layout.
 */
export function help_text(scope: _ContextScope, columns = 80): string {
  const width =
    Number.isFinite(columns) && columns >= 12 ? Math.floor(columns) : 80
  const writer: _HelpWriter = { width, lines: [] }
  if (scope.cmd.desc) {
    paragraph(writer, scope.cmd.desc)
    writer.lines.push('')
  }
  if (scope.cmd.deprecated) {
    paragraph(writer, `Deprecated: ${scope.cmd.deprecated}`)
  }
  usage_lines(writer, scope)
  section(
    writer,
    'Commands',
    Object.entries(scope.sub)
      .filter(([, child]) => !child.hidden)
      .map(([key, child]) => {
        const aliases = to_array(child.alias ?? [])
        const label =
          aliases.length > 0 ? `${key} (${aliases.join(', ')})` : key
        const desc = [
          child.desc,
          child.deprecated
            ? `[deprecated: ${child.deprecated}]`
            : undefined,
        ]
          .filter(Boolean)
          .join(' ')
        return [label, desc]
      }),
  )
  section(
    writer,
    'Arguments',
    Object.entries(scope.args).map(([key, param]) => [
      argument_label(key, param),
      parameter_desc(param, true),
    ]),
  )
  section(
    writer,
    'Options',
    Object.entries(scope.flags)
      .filter(([, flag]) => !flag.hidden)
      .map(([key, flag]) => [
        flag_names(key, flag).join(', ') + value_label(flag),
        parameter_desc(flag, false),
      ]),
  )
  section(
    writer,
    'Examples',
    (scope.cmd.examples ?? []).map((example) => [example, '']),
  )
  return `${writer.lines.join('\n')}\n`
}
