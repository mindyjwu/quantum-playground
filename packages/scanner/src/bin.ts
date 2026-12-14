#!/usr/bin/env node
// The `qsafe` command. Kept apart from cli.ts so it runs however it is launched: through npm's symlinked bin, under
// another name, or as the single-file build (scripts/bundle.mjs).
import { main } from "./cli.ts";

main(process.argv.slice(2)).then((code) => (process.exitCode = code));
