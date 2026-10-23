/**
 * @license MIT
 * @file One fixed grammar for command selection and flag parsing.
 * @author Yu <me@iki.moe>
 * @copyright Yu 2026
 */

import { invalid_command } from './errors'
import {
  is_boolean,
  resolver_unit,
  type _Action,
  type _Node,
} from './schema'
import { suggest_hint } from './suggest'
import type { _Flags, _Message, Flag, Resolver } from './types'

export interface _RawValue {
  readonly value: string
  readonly offset: number
  readonly token: string
  readonly option?: number
}

export interface _ParsedArgv {
  readonly args: _RawValue[]
  readonly flags: Record<string, _RawValue[]>
  readonly unkArgs: string[]
  readonly unkFlags: string[]
}

export interface _Invocation {
  readonly action: _Action
  readonly argv: readonly string[]
  readonly parsed: _ParsedArgv
  readonly messages: readonly _Message[]
}

interface _ParseEnv {
  readonly argv: readonly string[]
  readonly flags: _Flags
  readonly tokens: ReadonlyMap<string, string>
  readonly report: (message: _Message) => void
}

interface _ScanState {
  node: _Node
  routing: boolean
}

function empty_argv(): _ParsedArgv {
  return {
    args: [],
    flags: Object.create(null) as Record<string, _RawValue[]>,
    unkArgs: [],
    unkFlags: [],
  }
}

// MARK: - values

function is_flag_token(token: string | undefined): token is string {
  return token?.startsWith('-') === true && token !== '-'
}

function can_read_as_value(
  token: string | undefined,
  resolver: Resolver | undefined,
): token is string {
  if (token === undefined) return false
  if (!is_flag_token(token)) return true
  return resolver_unit(resolver) === Number && !Number.isNaN(Number(token))
}

function split_flag(token: string): readonly [string, string | undefined] {
  const index = token.indexOf('=')
  return index === -1
    ? [token, undefined]
    : [token.slice(0, index), token.slice(index + 1)]
}

function push_flag_value(
  parsed: _ParsedArgv,
  key: string,
  value: string,
  offset: number,
  token: string,
  option: number = offset,
): void {
  const values = (parsed.flags[key] ??= [])
  values.push({ value, offset, token, option })
}

// MARK: - flags

function boolean_key(token: string, env: _ParseEnv): string | undefined {
  const key = env.tokens.get(token)
  return key && is_boolean(env.flags[key]?.resolver) ? key : undefined
}

function negated_key(
  name: string,
  inline: string | undefined,
  env: _ParseEnv,
): string | undefined {
  if (inline !== undefined || !name.startsWith('--no-')) return undefined
  return boolean_key(`--${name.slice(5)}`, env)
}

function cluster_keys(
  name: string,
  inline: string | undefined,
  env: _ParseEnv,
): readonly string[] | undefined {
  if (inline !== undefined || name.startsWith('--') || name.length <= 2) {
    return undefined
  }
  const keys: string[] = []
  for (const char of name.slice(1)) {
    const key = boolean_key(`-${char}`, env)
    if (!key) return undefined
    keys.push(key)
  }
  return keys
}

function flag_candidates(env: _ParseEnv): readonly string[] {
  const names: string[] = []
  for (const [token, key] of env.tokens) {
    const flag = env.flags[key]!
    if (flag.hidden) continue
    names.push(token)
    if (token.startsWith('--') && is_boolean(flag.resolver)) {
      names.push(`--no-${token.slice(2)}`)
    }
  }
  return names
}

function unknown_flag(
  parsed: _ParsedArgv,
  token: string,
  offset: number,
  env: _ParseEnv,
): void {
  parsed.unkFlags.push(token)
  env.report({
    level: 'error',
    desc: 'Unknown flag occurred',
    diag: {
      source: env.argv,
      offset,
      prefix: '> ',
      markup: `\`${token}\` is not a known flag`,
      hint: suggest_hint(token.split('=')[0]!, flag_candidates(env)),
    },
  })
}

function read_separate_value(
  parsed: _ParsedArgv,
  key: string,
  token: string,
  flag: Flag,
  offset: number,
  env: _ParseEnv,
): number {
  if (is_boolean(flag.resolver)) {
    push_flag_value(parsed, key, 'true', offset, token)
    return offset
  }
  const next = env.argv[offset + 1]
  if (!can_read_as_value(next, flag.resolver)) {
    env.report({
      level: 'error',
      desc: 'Missing flag value',
      diag: {
        source: env.argv,
        offset,
        prefix: '> ',
        markup: `\`${token}\` requires a value`,
      },
    })
    return offset
  }
  push_flag_value(parsed, key, next, offset + 1, token, offset)
  return offset + 1
}

function parse_flag_token(
  parsed: _ParsedArgv,
  token: string,
  offset: number,
  env: _ParseEnv,
): number {
  const [name, inline] = split_flag(token)
  const direct = env.tokens.get(name)
  if (direct !== undefined) {
    if (inline === undefined) {
      return read_separate_value(
        parsed,
        direct,
        token,
        env.flags[direct]!,
        offset,
        env,
      )
    }
    push_flag_value(parsed, direct, inline, offset, token)
    return offset
  }
  const negated = negated_key(name, inline, env)
  if (negated !== undefined) {
    push_flag_value(parsed, negated, 'false', offset, token)
    return offset
  }
  const keys = cluster_keys(name, inline, env)
  if (keys) {
    for (const key of keys) {
      push_flag_value(parsed, key, 'true', offset, token)
    }
  } else {
    unknown_flag(parsed, token, offset, env)
  }
  return offset
}

// MARK: - command selection

function command_candidates(node: _Node): readonly string[] {
  return [...node.children]
    .filter(([, child]) => !child.spec.hidden)
    .map(([name]) => name)
}

function needs_command(node: _Node): boolean {
  return (
    !node.spec.handler ||
    (node.children.size > 0 && Object.keys(node.params.args).length === 0)
  )
}

function enter_command(
  state: _ScanState,
  child: _Node,
  parsed: _ParsedArgv,
  env: _ParseEnv,
): void {
  // An option supplied for an action cannot leak into a different scope,
  // even if that scope declares an unrelated option with the same name.
  for (const [key, values] of Object.entries(parsed.flags)) {
    if (state.node.flags[key] === child.inherited[key]) continue
    for (const raw of values) {
      unknown_flag(parsed, raw.token, raw.option ?? raw.offset, {
        ...env,
        flags: child.flags,
        tokens: child.tokens,
      })
    }
    delete parsed.flags[key]
  }
  state.node = child
}

function select_or_append(
  state: _ScanState,
  parsed: _ParsedArgv,
  offset: number,
  env: _ParseEnv,
): void {
  const token = env.argv[offset]!
  const child = state.routing ? state.node.children.get(token) : undefined
  if (child) {
    enter_command(state, child, parsed, env)
    return
  }
  if (state.routing && needs_command(state.node)) {
    env.report(
      invalid_command(
        env.argv,
        offset,
        token,
        command_candidates(state.node),
      ),
    )
  }
  state.routing = false
  parsed.args.push({ value: token, offset, token })
}

function selected_action(node: _Node, parsed: _ParsedArgv): _Action {
  const candidates = node.actions
    .filter(({ key }) => {
      const value = parsed.flags[key]?.at(-1)?.value
      return value === 'true' || value === '1'
    })
    .map(({ action }) => action)
  return [node.action, ...candidates].sort(
    (a, b) => a.priority - b.priority,
  )[0]!
}

/**
 * Each value-taking flag consumes exactly one token. Repetition collects
 * arrays; commas, whitespace and empty values are never rewritten.
 */
export function parse(
  root: _Node,
  argv: readonly string[],
  offset: number = 2,
): _Invocation {
  const state: _ScanState = { node: root, routing: true }
  const parsed = empty_argv()
  const messages: _Message[] = []
  const report = (message: _Message): void => {
    messages.push(message)
  }
  for (let i = offset; i < argv.length; i += 1) {
    const token = argv[i]!
    if (token === '--') {
      for (let j = i + 1; j < argv.length; j += 1) {
        parsed.args.push({ value: argv[j]!, offset: j, token: argv[j]! })
      }
      break
    }
    const env: _ParseEnv = {
      argv,
      flags: state.node.flags,
      tokens: state.node.tokens,
      report,
    }
    if (is_flag_token(token)) {
      i = parse_flag_token(parsed, token, i, env)
    } else {
      select_or_append(state, parsed, i, env)
    }
  }
  const action = selected_action(state.node, parsed)
  if (action.command.deprecated) {
    messages.push({
      level: 'warn',
      desc: `Command \`${[argv[1], ...state.node.path].join(' ')}\` is deprecated: ${action.command.deprecated}`,
    })
  }
  return action === state.node.action
    ? { action, argv, parsed, messages }
    : { action, argv, parsed: empty_argv(), messages: [] }
}
