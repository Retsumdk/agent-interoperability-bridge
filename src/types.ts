/**
 * Shared types for the agent interoperability bridge.
 * Built by Retsumdk
 */

/** A normalized message that can cross any transport. */
export interface Message {
  id: string;
  from: string;
  to: string;
  protocol: string;
  payload: unknown;
  correlationId: string;
  timestamp: number;
}

/** Inbound delivery event delivered to a handler. */
export interface DeliveryEvent {
  message: Message;
  adapter: string;
}

export type MessageHandler = (event: DeliveryEvent) => Promise<void> | void;

/**
 * A transport adapter. Implementations bridge a specific platform/protocol
 * (HTTP, filesystem, in-memory, etc.) to the normalized Message shape.
 */
export interface Adapter {
  readonly name: string;
  start(handler: MessageHandler): Promise<void>;
  send(message: Message): Promise<void>;
  stop(): Promise<void>;
}
