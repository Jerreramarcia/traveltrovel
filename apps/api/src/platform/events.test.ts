import type { DomainEvent } from "@app/shared";
import { describe, expect, it } from "vitest";
import { createEventBus } from "./events.js";

type Ping = DomainEvent & { type: "Ping" };
const ping = (): Ping => ({ type: "Ping", occurredAt: new Date() });

describe("createEventBus", () => {
  it("awaits handlers in order", async () => {
    const bus = createEventBus();
    const seen: number[] = [];
    bus.subscribe("Ping", async () => {
      await Promise.resolve();
      seen.push(1);
    });
    bus.subscribe("Ping", () => {
      seen.push(2);
      return Promise.resolve();
    });
    await bus.publish(ping());
    expect(seen).toEqual([1, 2]);
  });

  it("ignores events without subscribers", async () => {
    await expect(createEventBus().publish(ping())).resolves.toBeUndefined();
  });

  it("rejects when a handler throws", async () => {
    const bus = createEventBus();
    bus.subscribe("Ping", () => Promise.reject(new Error("boom")));
    await expect(bus.publish(ping())).rejects.toThrow("boom");
  });
});
