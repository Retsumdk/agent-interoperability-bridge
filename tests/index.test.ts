import { describe, test, expect } from "bun:test";
import { Bridge } from "../src/bridge";
import { FileAdapter, HttpAdapter, MemoryAdapter, makeMessage } from "../src/adapters";
import { mkdtempSync, readFileSync, writeFileSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";

describe("agent-interoperability-bridge", () => {
  test("publishes a message through the memory adapter and delivers it", async () => {
    const adapter = new MemoryAdapter();
    const bridge = new Bridge(adapter);
    const delivered: unknown[] = [];
    await bridge.start(({ message }) => {
      delivered.push(message.payload);
    });
    const sent = await bridge.publish({ to: "agent-b", payload: { hello: "world" } });
    expect(sent.to).toBe("agent-b");
    expect(sent.protocol).toBe("memory");
    expect(sent.id).toBeTruthy();
    expect(delivered).toEqual([{ hello: "world" }]);
    await bridge.stop();
  });

  test("assigns each message an independent correlation id", async () => {
    const adapter = new MemoryAdapter();
    const bridge = new Bridge(adapter);
    const seen: string[] = [];
    await bridge.start(({ message }) => {
      seen.push(message.correlationId);
    });
    await bridge.publish({ to: "a", payload: 1 });
    await bridge.publish({ to: "b", payload: 2 });
    expect(seen.length).toBe(2);
    expect(seen[0]).toBeTruthy();
    expect(seen[1]).toBeTruthy();
    expect(seen[0]).not.toBe(seen[1]);
    await bridge.stop();
  });

  test("persists messages to a JSONL outbox via the file adapter", async () => {
    const dir = mkdtempSync(join(tmpdir(), "aiob-"));
    const outbox = join(dir, "outbox.jsonl");
    const adapter = new FileAdapter(outbox);
    const bridge = new Bridge(adapter);
    await bridge.start(() => {});
    await bridge.publish({ to: "agent-c", payload: { n: 42 } });
    await bridge.stop();
    const line = readFileSync(outbox, "utf-8").trim();
    const parsed = JSON.parse(line) as { to: string; payload: { n: number } };
    expect(parsed.to).toBe("agent-c");
    expect(parsed.payload.n).toBe(42);
    rmSync(dir, { recursive: true, force: true });
  });

  test("replays messages already sitting in the inbox on start", async () => {
    const dir = mkdtempSync(join(tmpdir(), "aiob-"));
    const inbox = join(dir, "inbox.jsonl");
    writeFileSync(inbox, `${JSON.stringify(makeMessage({ to: "agent-d", payload: "queued" }))}\n`);
    const adapter = new FileAdapter(join(dir, "outbox.jsonl"), inbox);
    const bridge = new Bridge(adapter);
    const received: unknown[] = [];
    await bridge.start(({ message }) => {
      received.push(message.payload);
    });
    expect(received).toEqual(["queued"]);
    await bridge.stop();
    rmSync(dir, { recursive: true, force: true });
  });

  test("http adapter posts to the configured endpoint", async () => {
    const seen: unknown[] = [];
    const server = Bun.serve({
      port: 0,
      async fetch(req) {
        seen.push(await req.json());
        return new Response("ok", { status: 200 });
      },
    });
    const adapter = new HttpAdapter(`http://localhost:${server.port}`);
    const bridge = new Bridge(adapter);
    await bridge.start(() => {});
    await bridge.publish({ to: "remote-agent", payload: { ping: true } });
    await bridge.stop();
    server.stop();
    expect(seen.length).toBe(1);
    expect((seen[0] as { to: string }).to).toBe("remote-agent");
  });

  test("makeMessage produces a normalized message with ids and timestamp", () => {
    const m = makeMessage({ to: "x", payload: {} });
    expect(m.id).toBeTruthy();
    expect(m.correlationId).toBeTruthy();
    expect(typeof m.timestamp).toBe("number");
    expect(m.protocol).toBe("memory");
  });
});
