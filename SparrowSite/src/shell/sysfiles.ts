// Static files under /sys. In-world flavour only; nothing here is real.

export const SYS_FILES: Record<string, string> = {
  motd: `ARCHON SECURE OPERATING ENVIRONMENT — MESSAGE OF THE DAY

  1. Relay KESTREL is primary. Relay OSPREY is in maintenance until further notice.
  2. Burn-after-read transmissions are destroyed on first open. There is no recovery.
  3. Standing Order 4 is not optional. Every conclusion files an official cause.
  4. Terminals lock after ten minutes idle. Seal your session when you step away.

  No one notices a sparrow.`,

  release: `KSH-ARCHON 4.11 (build 7731-ORCON)
Kernel      archon-hardened 6.19.4-sec
Uplink      RELAY-7 (KESTREL), AES-GCM/X25519, forward secrecy
Storage     replicated, three jurisdictions, none of them on record
Compiled    by a Sparrow who no longer exists`,

  maxims: `If you can tell it was SPARROW, it wasn't SPARROW.
No one notices a sparrow.
The dead do not testify, and we recruit only the dead.
Patience is a weapon. Haste is a signature.
An accident is the only alibi that never needs a witness.
Every cover is a story. Every story needs an ending that bores the reader.
The file you cannot read was never written.
Kael does not repeat instructions.
Silence is not the absence of a message. It is the message.
Leave nothing. Not even the absence of something.`,

  uplink: `RELAY       STATUS        LATENCY   CIPHER         LAST HANDSHAKE
KESTREL     PRIMARY       41 ms     AES-256-GCM    00:00:04 ago
OSPREY      MAINTENANCE   —         —              06:12:51 ago
MERLIN      STANDBY       88 ms     AES-256-GCM    00:01:10 ago
SHRIKE      STANDBY       132 ms    CHACHA20       00:02:37 ago
WREN        DARK          —         —              never (by design)`,

  hosts: `# Relay address book. Hostnames resolve only inside ARCHON transport.
10.47.0.1     kestrel.relay.archon
10.47.0.2     osprey.relay.archon
10.47.0.3     merlin.relay.archon
10.47.0.4     shrike.relay.archon
10.47.9.9     wren.relay.archon      # dark relay, do not ping
10.47.1.10    archive.core.archon
10.47.1.20    comms.core.archon
10.47.1.30    command.core.archon`,
}
