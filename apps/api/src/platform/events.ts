import type { DomainEvent } from "@app/shared";

export interface EventBus {
  publish(event: DomainEvent): Promise<void>;
  subscribe<E extends DomainEvent>(type: E["type"], handler: (e: E) => Promise<void>): void;
}

/** Bus en proceso y síncrono: `publish` espera a los handlers en orden y propaga el primer error. */
export function createEventBus(): EventBus {
  const handlers = new Map<string, ((e: never) => Promise<void>)[]>();
  return {
    async publish(event) {
      for (const handler of handlers.get(event.type) ?? []) {
        await (handler as (e: typeof event) => Promise<void>)(event);
      }
    },
    subscribe(type, handler) {
      handlers.set(type, [...(handlers.get(type) ?? []), handler]);
    },
  };
}
