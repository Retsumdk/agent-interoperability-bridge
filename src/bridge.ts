/**
 * Bridge — the core routing engine that normalizes and relays messages
 * between adapters.
 * Built by Retsumdk
 */

import type { Adapter, Message, MessageHandler } from "./types";
import { makeMessage } from "./adapters";

export interface SendOptions {
  retries?: number;
  timeoutMs?: number;
}

/**
 * A Bridge owns a single outbound adapter and relays inbound messages to a
 * handler. It adds retry-with-backoff on send and guarantees messages are
 * well-formed before they touch the transport.
 */
export class Bridge {
  constructor(private readonly adapter: Adapter) {}

  /** Register the inbound handler and start the adapter. */
  async start(handler: MessageHandler): Promise<void> {
    await this.adapter.start(handler);
  }

  /** Send a pre-built message through the adapter with retry/backoff. */
  async send(message: Message, opts: SendOptions = {}): Promise<void> {
    const retries = opts.retries ?? 3;
    const timeoutMs = opts.timeoutMs ?? 30000;
    let attempt = 0;
    for (;;) {
      try {
        const timer = new Promise<never>((_, reject) =>
          setTimeout(() => reject(new Error("send timeout")), timeoutMs),
        );
        await Promise.race([this.adapter.send(message), timer]);
        return;
      } catch (err) {
        attempt += 1;
        if (attempt > retries) throw err;
        await new Promise((r) => setTimeout(r, 100 * attempt));
      }
    }
  }

  /** Build and send a message, returning the created message. */
  async publish(input: {
    to: string;
    payload: unknown;
    from?: string;
    protocol?: string;
  }): Promise<Message> {
    const message = makeMessage({
      to: input.to,
      payload: input.payload,
      from: input.from,
      protocol: input.protocol ?? this.adapter.name,
    });
    await this.send(message);
    return message;
  }

  /** Stop the adapter. */
  async stop(): Promise<void> {
    await this.adapter.stop();
  }
}
