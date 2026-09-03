#!/usr/bin/env bun
/**
 * agent-interoperability-bridge — CLI
 * Route messages between agents on different platforms and protocols.
 * Built by Retsumdk
 */

import { Command } from "commander";
import { existsSync, readFileSync } from "fs";
import { join } from "path";
import { Bridge } from "./bridge";
import { FileAdapter, HttpAdapter, MemoryAdapter } from "./adapters";
import type { Adapter, Message } from "./types";

interface Config {
  adapter: "memory" | "file" | "http";
  baseUrl?: string;
  outbox?: string;
  inbox?: string;
  timeout: number;
  retries: number;
}

const DEFAULTS: Config = {
  adapter: "memory",
  timeout: 30000,
  retries: 3,
};

function loadConfig(path: string): Config {
  const cfgPath = path === "config.json" ? join(process.cwd(), "config.json") : path;
  if (existsSync(cfgPath)) {
    try {
      return { ...DEFAULTS, ...JSON.parse(readFileSync(cfgPath, "utf-8")) };
    } catch {
      /* fall through to defaults on malformed config */
    }
  }
  return { ...DEFAULTS };
}

function makeAdapter(cfg: Config): Adapter {
  switch (cfg.adapter) {
    case "file":
      return new FileAdapter(cfg.outbox ?? "./outbox.jsonl", cfg.inbox);
    case "http":
      return new HttpAdapter(cfg.baseUrl ?? "http://localhost:8080");
    case "memory":
    default:
      return new MemoryAdapter();
  }
}

const program = new Command();
program
  .name("agent-interoperability-bridge")
  .description("Route messages between agents on different platforms and protocols")
  .version("1.0.0")
  .option("-c, --config <path>", "Config file path", "config.json")
  .option("-v, --verbose", "Verbose mode");

program
  .command("send")
  .description("Send a message to an agent")
  .requiredOption("-t, --to <agent>", "Destination agent id")
  .requiredOption("-p, --payload <json>", "JSON payload")
  .option("-f, --from <agent>", "Source agent id", "cli")
  .action(async (opts, cmd) => {
    const cfg = loadConfig(cmd.parent?.getOptionValue("config") ?? "config.json");
    const adapter = makeAdapter(cfg);
    const bridge = new Bridge(adapter);
    const message = await bridge.publish({
      to: opts.to,
      from: opts.from,
      payload: JSON.parse(opts.payload),
    });
    console.log(`Sent ${message.id} (${adapter.name}) → ${opts.to}`);
  });

program
  .command("listen")
  .description("Listen for inbound messages and print them")
  .action(async (cmd) => {
    const cfg = loadConfig(cmd.parent?.getOptionValue("config") ?? "config.json");
    const adapter = makeAdapter(cfg);
    const bridge = new Bridge(adapter);
    await bridge.start(({ message }) => {
      console.log(`[${message.protocol}] ${message.from} → ${message.to}: ${JSON.stringify(message.payload)}`);
    });
    console.log(`Listening on ${adapter.name} adapter. Press Ctrl+C to stop.`);
    await new Promise(() => {});
  });

program
  .command("echo")
  .description("Round-trip a message through the in-memory adapter")
  .requiredOption("-p, --payload <json>", "JSON payload")
  .action(async (opts) => {
    const adapter = new MemoryAdapter();
    const bridge = new Bridge(adapter);
    const received: Message[] = [];
    await bridge.start(({ message }) => {
      received.push(message);
    });
    await bridge.publish({ to: "echo", payload: JSON.parse(opts.payload) });
    if (received.length > 0) {
      const m = received[0];
      console.log(`Echo ${m.id}: ${JSON.stringify(m.payload)}`);
    } else {
      console.log("No echo received");
    }
    await bridge.stop();
  });

program.parse(process.argv);
