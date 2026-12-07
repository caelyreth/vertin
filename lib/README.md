### vertin

Minimalist, opinionated, schema-driven CLI framework for TypeScript, Bun, and Node.js. Zero runtime dependencies.

### Philosophy

Most CLI libraries accumulate dialect flags, parser hooks, and custom renderers until every tool parses and formats differently. `vertin` takes the opposite trade-off: one fixed, [CLIG](https://clig.dev/)-aligned grammar with full end-to-end TypeScript inference and zero plugin surface.

One schema drives argument parsing, type inference, help wrapping, version reporting, semantic deprecation warnings, typo suggestions, and caret diagnostics.

### Installation

```sh
bun add vertin
```

Or with npm:

```sh
npm install vertin
```

### Quick Start

```ts
import { app, check, cmd, flags, snippet } from 'vertin'

const server = snippet({
  flags: flags({
    port: {
      alias: 'p',
      resolver: Number,
      fallback: 4179,
      desc: 'Listening port',
      check: check<number>(
        ({ value }) =>
          (Number.isInteger(value) && value > 0) ||
          'Port must be a positive integer',
      ),
    },
    host: {
      desc: 'Bind address',
    },
  }),
})

await app({
  name: 'verso',
  ver: '0.1.0',
  desc: 'Static product and documentation site toolkit',
  flags: flags({
    quiet: {
      alias: 'q',
      resolver: Boolean,
      fallback: false,
      desc: 'Suppress informational logs',
    },
  }),
  sub: {
    dev: cmd(
      {
        desc: 'Start development server',
        examples: ['verso dev --port 4179 --host 0.0.0.0'],
        use: [server],
      },
      async (ctx) => {
        console.log(ctx.flags.port, ctx.flags.host, ctx.flags.quiet)
      },
    ),
    build: cmd(
      {
        desc: 'Build production output',
        args: {
          dir: { fallback: '.', desc: 'Project root' },
        },
      },
      async (ctx) => {
        console.log(`Building ${ctx.args.dir}`)
      },
    ),
  },
}).run()
```

### Core Concepts

#### Fixed Grammar

- Value-taking flags consume exactly one token per occurrence (`--tag a --tag b` or `--tag=a`).
- Array parameters (`resolver: [String]`) collect repeated occurrences; commas, whitespace, and empty values stay literal.
- Boolean flags support `--no-<flag>` negation (`--no-cache`) and short single-character clusters (`-vc`).
- Numeric flags accept negative values (`--priority -2`) without mistaking them for flags.
- `--` terminates option parsing so trailing tokens are treated strictly as positional arguments.

#### Option Scoping & Snippets

- `app.flags` are global across every subcommand, before and after command tokens.
- A parent command's `flags` are inherited by descendants; child scopes cannot silently shadow a parent flag key.
- `app.main` parameters belong strictly to the root action and are rejected before descendant commands.
- `snippet({ args, flags })` bundles reusable parameter contracts with full handler type inference via `use: [my_snippet]`.

#### Resolvers, Choices, and Checks

- Built-in resolvers: `String`, `Number` (finite numbers only), `Boolean`, or `[T]` for arrays.
- Custom resolver functions `(raw: string) => T` infer `T` directly onto `ctx.args` and `ctx.flags`.
- `choices` validates resolved values with literal union narrowing and nearest-token typo hints.
- `check(({ value }) => ...)` runs synchronous or asynchronous validation after resolution, returning `false` or an error message string on failure.

#### Help, Version, and Metadata

- Help is built in (`help [command]`, `--help`, `-h`) and wraps dynamically to terminal columns (or 80 columns when redirected).
- Version handling (`--version`, `-V`) activates automatically when `ver` is set on `app`.
- Omit `handler` on a command with `sub` to define a command group whose default action prints its help listing.
- Semantic metadata supports `examples`, `hidden` (omitted from help and typo hints while still callable), and `deprecated` notices (shown in help and warned on stderr when selected).

#### Programmatic Invocation

Pass an explicit argument list to `.run(argv)` or `run(spec, argv)` when wrapping an existing entrypoint:

```ts
export async function runCli(argv: readonly string[]): Promise<void> {
  await cli.run(argv)
}
```

### Example

See [asset-catalog](./examples/asset-catalog) for a complete CLI exercising inline parameters, snippets, inherited flags, custom resolvers, async checks, choices, aliases, and subcommands.

### License

MIT License © 2026 Yu (Caelyreth)
