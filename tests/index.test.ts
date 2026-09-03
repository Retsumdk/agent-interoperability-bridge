import { describe, test, expect } from "bun:test";
describe("agent-interoperability-bridge", () => {
  test("module loads", async () => { const m = await import("./index"); expect(m).toBeDefined(); });
});
