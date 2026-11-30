// Everything heavy about the terminal, loaded on demand by ShellProvider.
import { ALL_COMMANDS } from './commands'
import { ShellSession, type ShellHost } from './session'

export function createSession(host: ShellHost): ShellSession {
  return new ShellSession(host, ALL_COMMANDS)
}
