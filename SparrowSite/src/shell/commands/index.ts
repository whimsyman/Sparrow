import type { Command } from '../session'
import { coreCommands } from './core'
import { docCommands } from './docs'
import { fileCommands } from './files'
import { netCommands } from './net'
import { opsCommands } from './ops'

export const ALL_COMMANDS: Command[] = [...coreCommands, ...fileCommands, ...docCommands, ...opsCommands, ...netCommands]
