/**
 * Transport adapters for the agent interoperability bridge.
 * Built by Retsumdk
 */

import { randomUUID } from "crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "fs";
import type { Adapter, DeliveryEvent, Message, MessageHandler } from "./types";

/** Build a well-formed, normalized message. */
export function makeMessage(input: {
  to: string;
  payload: unknown;
  from?: string;
  protocol?: string;
}): Message {
  return {
    id: randomUUID(),
    from: input.from ?? "bridge",
    to: input.to,
    protocol: input.protocol ?? "memory",
    payload: input.payload,
    correlationId: randomUUID(),
    timestamp: Date.now(),
  };
}

/** In-memory adapter — ideal for tests and single-process demos. */
export class MemoryAdapter implements Adapter {
  readonly name = "memory";
  private handler: MessageHandler | null = null;

  async start(handler: MessageHandler): Promise<void> {
    this.handler = handler;
  }

  async send(message: Message): Promise<void> {
    if (this.handler) {
      await this.handler({ message, adapter: this.name } satisfies DeliveryEvent);
    }
  }

  async stop(): Promise<void> {
    this.handler = null;
  }
}

/**
 * Filesystem adapter — appends outbound messages to a JSONL file and
 * delivers messages written to an inbox file. Good for durable, cross-process
 * handoff between agents on the same machine.
 */
export class FileAdapter implements Adapter {
  readonly name = "file";
  private handler: MessageHandler | null = null;
  private inbox: string;

  constructor(
    private readonly outbox: string,
    inbox?: string,
  ) {
    this.inbox = inbox ?? outbox.replace(/\.jsonl$/, "-inbox.jsonl");
  }

  async start(handler: MessageHandler): Promise<void> {
    this.handler = handler;
    if (existsSync(this.inbox)) {
      for (const line of readFileSync(this.inbox, "utf-8").split("\n")) {
        if (!line.trim()) continue;
        const message = JSON.parse(line) as Message;
        await this.handler?.({ message, adapter: this.name } satisfies DeliveryEvent);
      }
    }
  }

  async send(message: Message): Promise<void> {
    appendFileSync(this.outbox, `${JSON.stringify(message)}\n`);
  }

  async stop(): Promise<void> {
    this.handler = null;
  }
}

/** HTTP adapter — POSTs messages to a remote endpoint (e.g. a webhook). */
export class HttpAdapter implements Adapter {
  readonly name = "http";

  constructor(private readonly baseUrl: string) {}

  async start(_handler: MessageHandler): Promise<void> {
    // HTTP is outbound-only; inbound requires a server, which is out of scope.
  }

  async send(message: Message): Promise<void> {
    const res = await fetch(`${this.baseUrl.replace(/\/$/, "")}/messages`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(message),
    });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${await res.text()}`);
    }
  }

  async stop(): Promise<void> {
    /* no-op */
  }
}
