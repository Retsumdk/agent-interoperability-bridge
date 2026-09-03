# agent-interoperability-bridge

A small, dependency-light TypeScript library and CLI that lets AI agents on **different platforms and protocols** exchange messages through one normalized envelope. It decouples *what* an agent says from *how* it travels — so an agent reaching it over HTTP, a durable file, or in-process memory all speak the same language.

Built by [Retsumdk](https://github.com/Retsumdk).

## Problem

Agents are built on different stacks and transports: one exposes an HTTP webhook, another writes to a local queue, a third only runs in-process. Wiring them together means writing bespoke glue for every pair — and every glue layer re-implements retries, message IDs, correlation IDs, and timestamping by hand. That duplication is where interop breaks down.

## Solution

This bridge defines a single **normalized `Message`** shape (`id`, `from`, `to`, `protocol`, `payload`, `correlationId`, `timestamp`) and routes it through pluggable **adapters**. You pick a transport per endpoint; the bridge guarantees every message is well-formed, retried with backoff, and correlated — regardless of the underlying platform.

## How it works

```
┌────────────┐   publish()   ┌──────────────┐   send()   ┌──────────────┐
│  Your code │ ────────────▶ │    Bridge    │ ─────────▶ │   Adapter    │
└────────────┘               │ (normalize + │            │ (HTTP / file │
                             │  retry/backoff)│           │  / memory)   │
                             └──────────────┘            └──────────────┘
```

- **`Message`** — the normalized envelope every adapter accepts and emits.
- **`Adapter`** — a transport contract (`start` / `send` / `stop`). Ships with `MemoryAdapter`, `FileAdapter` (JSONL, durable cross-process handoff), and `HttpAdapter` (POST to a remote endpoint).
- **`Bridge`** — owns one outbound adapter, adds retry-with-backoff and timeouts, and relays inbound messages to a handler.
- **`makeMessage()`** — builds a well-formed message with fresh `id`, `correlationId`, and `timestamp`.

## Getting started

Requires [Bun](https://bun.sh) (v1.0+).

```bash
git clone https://github.com/Retsumdk/agent-interoperability-bridge.git
cd agent-interoperability-bridge
bun install
bun run build
bun test
```

## Usage

### As a library

```ts
import { Bridge } from "./src/bridge";
import { MemoryAdapter } from "./src/adapters";

const bridge = new Bridge(new MemoryAdapter());
await bridge.start(({ message }) => {
  console.log(`${message.from} → ${message.to}:`, message.payload);
});

await bridge.publish({ to: "agent-b", payload: { hello: "world" } });
// → "bridge → agent-b: { hello: 'world' }"
```

### As a CLI

```bash
# Round-trip a message through the in-memory adapter
bun run src/index.ts echo -p '{"ping":true}'
# → Echo <id>: {"ping":true}

# Send a message to an agent via the file adapter
cat > config.json <<'EOF'
{ "adapter": "file", "outbox": "./outbox.jsonl" }
EOF
bun run src/index.ts -c config.json send -t agent-b -p '{"hello":"world"}'
# → Sent <id> (file) → agent-b
# → ./outbox.jsonl now contains one normalized JSON line
```

### Configuration

Create a `config.json` to choose the adapter and its transport settings:

```json
{
  "adapter": "file",
  "outbox": "./outbox.jsonl",
  "inbox": "./inbox.jsonl",
  "timeout": 30000,
  "retries": 3
}
```

Supported adapters: `memory` (default), `file` (needs `outbox`, optional `inbox`), `http` (needs `baseUrl`).

## API

| Symbol | Description |
|--------|-------------|
| `Message` | Normalized envelope: `id`, `from`, `to`, `protocol`, `payload`, `correlationId`, `timestamp` |
| `Adapter` | Transport contract: `start(handler)`, `send(message)`, `stop()` |
| `Bridge` | Routing engine with retry/backoff and timeouts; `publish()`, `send()`, `start()`, `stop()` |
| `MemoryAdapter` | In-process delivery, ideal for tests and demos |
| `FileAdapter` | Durable JSONL outbox + inbox replay for cross-process handoff |
| `HttpAdapter` | POSTs normalized messages to a remote `/messages` endpoint |
| `makeMessage()` | Builds a well-formed message with fresh ids and timestamp |

## Tests

```bash
bun test
```

Six tests cover publish/deliver, independent correlation IDs, JSONL persistence, inbox replay, HTTP delivery, and message normalization.

## License

MIT — see [LICENSE](LICENSE).
