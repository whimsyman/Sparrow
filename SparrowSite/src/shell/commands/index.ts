import type { Command } from '../session'
import { coreCommands } from './core'
import { fileCommands } from './files'
import { netCommands } from './net'
import { opsCommands } from './ops'

export const ALL_COMMANDS: Command[] = [...coreCommands, ...fileCommands, ...opsCommands, ...netCommands]
