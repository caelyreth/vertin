### Asset catalog

A read-only CLI that inspects local files and describes named asset
collections, including ownership, tags, visibility, sizes, and checksums.
It never uploads assets, writes files, or contacts the asset server.
Visibility and origin are catalog metadata, not access controls or uploads.
File paths are relative to the directory from which you run the CLI.

From the repository root:

```sh
bun examples/asset-catalog/src/index.ts --help
bun examples/asset-catalog/src/index.ts --version

bun examples/asset-catalog/src/index.ts inspect README.md documentation

bun examples/asset-catalog/src/index.ts catalog create Docs README.md LICENSE --owner platform

bun examples/asset-catalog/src/index.ts cat --visibility public new -vc docs README.md LICENSE --owner platform --tag reference --tag public --tag reviewed --priority -2 --format json

bun examples/asset-catalog/src/index.ts inspect README.md --no-checksum

bun examples/asset-catalog/src/index.ts
bun examples/asset-catalog/src/index.ts catalog
bun examples/asset-catalog/src/index.ts help catalog create
```

For a shorter command while exploring, define a shell function:

```sh
assets() { bun examples/asset-catalog/src/index.ts "$@"; }
assets inspect README.md --format json
```

#### Validation examples

These fail before running the action:

```sh
assets catalog craete

assets catalog create docs README.md --owner platform --visibility secret --priority 99

assets catalog create 'bad/name' missing.svg

assets inspect README.md --formta json
```

The example demonstrates inline parameter definitions, inferred handler
types, reusable snippets, global and inherited flags, command aliases,
handlerless groups, generated help, version handling, choices, fallbacks,
required/optional/rest arguments, custom resolvers, asynchronous validation
and handlers, repeatable arrays, example metadata, negative numbers, boolean negation,
short-option clusters, diagnostics, and typo suggestions.

Each value-taking flag consumes exactly one value. Repeat `--tag` for
multiple tags; commas and quoted whitespace are literal values. App flags
are global, catalog flags apply to its descendants, and root-main options
are local to the root action. Help and version conventions are built in,
not configurable.

The package depends on `vertin` through `workspace:*`. Its local TypeScript
configuration points that import at the library source so you can explore
it without rebuilding the library.
