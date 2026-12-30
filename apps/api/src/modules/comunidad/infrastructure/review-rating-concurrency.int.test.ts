import { randomUUID } from "node:crypto";
import type { DomainEvent } from "@app/shared";
import { sql } from "drizzle-orm";
import { afterAll, describe, expect, it } from "vitest";
import type { ReviewRepository } from "../application/review-repository.js";
import { createReview } from "../application/review-use-cases.js";
import { ANA, TOM, ZOE, setupComunidad, tokyoTrip } from "../testing/setup.js";
import { createDb } from "../../../platform/db.js";
import { DrizzleReviewRepository } from "./drizzle-review-repository.js";

const databaseUrl = process.env.DATABASE_URL;
if (!databaseUrl) throw new Error("DATABASE_URL es obligatoria para test:int");

const PLAN = randomUUID();
// Dos conexiones: como dos peticiones atendidas por dos workers distintos.
const first = createDb(databaseUrl);
const second = createDb(databaseUrl);
const connections = [first, second];

afterAll(async () => {
  const { db } = first;
  await db.execute(sql`delete from comunidad.reviews where plan_id = ${PLAN}`);
  await db.execute(sql`delete from comunidad.review_creations where plan_id = ${PLAN}`);
  for (const conn of connections) await conn.close();
});

/**
 * Hace coincidir las dos transacciones: tras insertar su reseña, cada una espera (hasta 500 ms) a
 * que la otra también haya insertado antes de recalcular la nota.
 */
function meetAfterInsert() {
  let arrived = 0;
  let release = () => {};
  const both = new Promise<void>((resolve) => (release = resolve));
  const arrive = async () => {
    arrived += 1;
    if (arrived === 2) release();
    await Promise.race([both, new Promise((resolve) => setTimeout(resolve, 500))]);
  };
  return (repo: ReviewRepository): ReviewRepository =>
    Object.assign(Object.create(repo) as ReviewRepository, {
      withTransaction: <T>(fn: (tx: ReviewRepository) => Promise<T>) =>
        repo.withTransaction((tx) =>
          fn(
            Object.assign(Object.create(tx) as ReviewRepository, {
              insert: async (...args: Parameters<ReviewRepository["insert"]>) => {
                const inserted = await tx.insert(...args);
                await arrive();
                return inserted;
              },
            }),
          ),
        ),
    });
}

describe("two people reviewing the same plan at once", () => {
  it("the last published rating counts both reviews", async () => {
    const events: DomainEvent[] = [];
    const racing = meetAfterInsert();
    const both = connections.map((conn) => {
      const { deps, plans, eligibility } = setupComunidad();
      plans.set(PLAN, { authorProfileId: ZOE, visible: true, title: "K", publishedVersion: 1 });
      eligibility.set(ANA, PLAN, [tokyoTrip()]);
      eligibility.set(TOM, PLAN, [tokyoTrip()]);
      deps.repo = racing(new DrizzleReviewRepository(conn.db));
      deps.newId = randomUUID;
      deps.events = {
        publish: (event) => {
          events.push(event);
          return Promise.resolve();
        },
      };
      return deps;
    });
    const [a, b] = both as [(typeof both)[number], (typeof both)[number]];
    const base = { tripId: tokyoTrip().tripId, tags: [], text: null, media: [] };
    await Promise.all([
      createReview(a, ANA, PLAN, { ...base, stars: 5 }),
      createReview(b, TOM, PLAN, { ...base, stars: 3 }),
    ]);
    const ratings = events.filter((e) => e.type === "comunidad.PlanRatingChanged");
    expect(ratings).toHaveLength(2);
    expect(ratings.at(-1)).toMatchObject({ count: 2, average: 4 });
    expect(await new DrizzleReviewRepository(first.db).histogram(PLAN)).toMatchObject({
      3: 1,
      5: 1,
    });
  });
});
