#!/usr/bin/env node
import { run } from '../src/cli/find.mjs';

process.exitCode = await run(process.argv.slice(2));
