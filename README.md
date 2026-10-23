### vertin

> Refactoring...

`vertin` is a command-line application scaffolding tool designed to help you build CLI applications with ease.

### Philosophy

`vertin` is a CLI framework designed for general-purpose use by the end-user. However, from a developer's perspective, it is intentionally _highly opinionated_, virtually enforcing a _specific, streamlined style_ for your command-line interface.

Unlike other frameworks (such as [oclif](https://oclif.io/), [Clerc](https://clerc.js.org/), or [Gunshi](https://gunshi.dev/)) that offer extensive customization and plugin systems, `vertin` chooses to prioritize a _good default experience_ with minimal configurable options.

The core philosophy is to reduce your cognitive load and lower the cost of architectural decision-making. As a result, `vertin` is a framework with minimal extensibility. Its core functionality is built in and non-replaceable. Parsing follows one consistent grammar, and help and version handling follow fixed conventions rather than application-specific switches.

`vertin`’s design philosophy is heavily inspired by [CLIG](https://clig.dev/) (Command Line Interface Guidelines). Its built-in API allows you to directly construct a CLI program that adheres to these widely accepted principles.

The deliberate exclusion of a plugin system enables deep integration. A single, unified schema drives _generated help_, _validation_, and _precise error messages_, and provides the foundation for future automatic shell completions.

Value-taking flags consume one value per occurrence. Repetition collects arrays; commas remain literal. Application flags are global, parent-command flags apply to descendants, and the root action's own parameters remain local. Help is always available; version handling is automatic when version metadata is supplied.

Semantic metadata such as examples, hidden entries, and deprecation notices describe the interface without replacing its presentation or parsing policy.

Despite its integrated feature set, `vertin` does not have a complex API. Due to its opinionated nature, the API remains incredibly simple and declarative, often feeling more like defining a configuration file than writing complex application logic.
