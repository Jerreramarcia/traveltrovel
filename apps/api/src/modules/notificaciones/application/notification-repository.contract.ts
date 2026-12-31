import { afterEach, describe, expect, it } from "vitest";
import type { Notification } from "../domain/notification.js";
import type { NotificationRepository } from "./notification-repository.js";

type Subject = { repo: NotificationRepository; cleanup(): Promise<void> };

const BASE = new Date("2026-12-20T10:00:00.000Z");

/** Prefijo de los ids de la batería: la base real se comparte y solo se borra esto. */
export const TEST_ID_PREFIX = "00000000-0000-7000-8000-";

let counter = 0;
const nextId = () => `${TEST_ID_PREFIX}${String(++counter).padStart(12, "0")}`;

function notice(overrides: Partial<Notification> = {}): Notification {
  return {
    id: nextId(),
    recipientProfileId: nextId(),
    type: "member_joined",
    tripId: nextId(),
    planId: null,
    tripName: "Japón",
    actorProfileId: nextId(),
    actorName: "Ana",
    role: null,
    detail: null,
    subjectProfileId: null,
    createdAt: BASE,
    readAt: null,
    ...overrides,
  };
}

/** Batería común: la pasan el repositorio en memoria y el de Postgres. */
export function describeNotificationRepositoryContract(
  name: string,
  make: () => Promise<Subject>,
): void {
  describe(`NotificationRepository (${name})`, () => {
    let subject: Subject;
    afterEach(async () => {
      await subject.cleanup();
    });
    const start = async () => {
      subject = await make();
      return subject.repo;
    };

    it("lists newest first by createdAt then id, after an exclusive cursor", async () => {
      const repo = await start();
      const me = nextId();
      const a = notice({ recipientProfileId: me, createdAt: new Date(BASE.getTime() + 1000) });
      const b = notice({ recipientProfileId: me, createdAt: new Date(BASE.getTime() + 2000) });
      const c = notice({ recipientProfileId: me, createdAt: new Date(BASE.getTime() + 2000) });
      await repo.insertMany([a, b, c]);
      const all = await repo.list(me, null, 10);
      expect(all.map((n) => n.id)).toEqual([c.id, b.id, a.id]);
      const after = await repo.list(me, { createdAt: c.createdAt, id: c.id }, 10);
      expect(after.map((n) => n.id)).toEqual([b.id, a.id]);
      expect(await repo.list(me, null, 2)).toHaveLength(2);
    });

    it("counts unread and marks all of one person as read", async () => {
      const repo = await start();
      const me = nextId();
      const other = nextId();
      await repo.insertMany([
        notice({ recipientProfileId: me }),
        notice({ recipientProfileId: me }),
        notice({ recipientProfileId: other }),
      ]);
      expect(await repo.countUnread(me)).toBe(2);
      await repo.markAllRead(me, BASE);
      expect(await repo.countUnread(me)).toBe(0);
      expect(await repo.countUnread(other)).toBe(1);
      expect(
        (await repo.list(me, null, 10)).every((n) => n.readAt?.getTime() === BASE.getTime()),
      ).toBe(true);
    });

    it("with upTo marks only the ones created up to that moment, inclusive", async () => {
      const repo = await start();
      const me = nextId();
      const at = (ms: number) => new Date(BASE.getTime() + ms);
      const seen = notice({ recipientProfileId: me, createdAt: at(0) });
      const edge = notice({ recipientProfileId: me, createdAt: at(1000) });
      const later = notice({ recipientProfileId: me, createdAt: at(1001) });
      await repo.insertMany([seen, edge, later]);
      await repo.markAllRead(me, at(5000), at(1000));
      const byId = new Map((await repo.list(me, null, 10)).map((n) => [n.id, n.readAt]));
      expect(byId.get(seen.id)?.getTime()).toBe(at(5000).getTime());
      expect(byId.get(edge.id)?.getTime()).toBe(at(5000).getTime());
      expect(byId.get(later.id)).toBeNull();
      expect(await repo.countUnread(me)).toBe(1);
    });

    it("finds a recent notice of the same type, recipient, trip and actor only since the given time", async () => {
      const repo = await start();
      const me = nextId();
      const tripId = nextId();
      const actor = nextId();
      const own = notice({
        recipientProfileId: me,
        tripId,
        actorProfileId: actor,
        type: "plan_changed",
      });
      await repo.insertMany([own]);
      const before = new Date(BASE.getTime() - 1000);
      expect(await repo.findRecent("plan_changed", me, tripId, actor, before)).toEqual(own);
      expect(
        await repo.findRecent("plan_changed", me, tripId, actor, new Date(BASE.getTime() + 1)),
      ).toBeNull();
      expect(await repo.findRecent("plan_changed", me, tripId, nextId(), before)).toBeNull();
      expect(await repo.findRecent("plan_changed", me, nextId(), actor, before)).toBeNull();
      expect(await repo.findRecent("plan_changed", nextId(), tripId, actor, before)).toBeNull();
      expect(await repo.findRecent("expense_added", me, tripId, actor, before)).toBeNull();
    });

    it("regroups a notice: new detail and createdAt, unread again", async () => {
      const repo = await start();
      const me = nextId();
      const original = notice({
        recipientProfileId: me,
        type: "expense_added",
        readAt: BASE,
        detail: {
          text: "Cena",
          amount: { amountMinor: 1000, currency: "EUR" },
          count: 1,
          subjectName: null,
          kind: null,
          stopId: null,
          note: null,
        },
      });
      await repo.insertMany([original]);
      const later = new Date(BASE.getTime() + 60_000);
      const detail = {
        text: null,
        amount: null,
        count: 2,
        subjectName: null,
        kind: null,
        stopId: null,
        note: null,
      };
      await repo.regroup(original.id, detail, later);
      expect(await repo.listReceivedBy(me)).toEqual([
        { ...original, detail, createdAt: later, readAt: null },
      ]);
    });

    it("deletes what a person received and anonymizes what they caused", async () => {
      const repo = await start();
      const tom = nextId();
      const ana = nextId();
      await repo.insertMany([
        notice({ recipientProfileId: tom, actorProfileId: ana }),
        notice({ recipientProfileId: ana, actorProfileId: tom, actorName: "Tomás" }),
      ]);
      await repo.deleteReceivedBy(tom);
      expect(await repo.listReceivedBy(tom)).toEqual([]);
      await repo.anonymizeActor(tom, "Antiguo miembro");
      expect(await repo.listReceivedBy(ana)).toEqual([
        expect.objectContaining({ actorProfileId: null, actorName: "Antiguo miembro" }),
      ]);
    });

    it("anonymizes the subject name of the notices that point at a profile", async () => {
      const repo = await start();
      const me = nextId();
      const ana = nextId();
      const reminder = (subjectProfileId: string | null, subjectName: string) =>
        notice({
          recipientProfileId: me,
          type: "payment_reminder",
          subjectProfileId,
          detail: {
            text: null,
            amount: { amountMinor: 500, currency: "EUR" },
            count: null,
            subjectName,
            kind: null,
            stopId: null,
            note: null,
          },
        });
      const hers = reminder(ana, "Ana");
      const other = reminder(nextId(), "Tom");
      await repo.insertMany([hers, other]);
      await repo.anonymizeSubject(ana, "Antiguo miembro");
      const stored = await repo.listReceivedBy(me);
      expect(stored).toContainEqual({
        ...hers,
        subjectProfileId: null,
        detail: { ...hers.detail, subjectName: "Antiguo miembro" },
      });
      expect(stored).toContainEqual(other);
    });

    it("round-trips every field", async () => {
      const repo = await start();
      const me = nextId();
      const original = notice({
        recipientProfileId: me,
        type: "role_changed",
        role: "viewer",
        tripId: null,
        actorProfileId: null,
        actorName: null,
        readAt: BASE,
      });
      await repo.insertMany([original]);
      expect(await repo.listReceivedBy(me)).toEqual([original]);
      const withDetail = notice({
        recipientProfileId: me,
        type: "payment_reminder",
        detail: {
          text: null,
          amount: { amountMinor: 9_007_199_254_740_000, currency: "JPY" },
          count: null,
          subjectName: "Ana",
          kind: null,
          stopId: null,
          note: null,
        },
      });
      await repo.insertMany([withDetail]);
      expect(await repo.listReceivedBy(me)).toContainEqual(withDetail);
      const withSubject = notice({ recipientProfileId: me, subjectProfileId: nextId() });
      await repo.insertMany([withSubject]);
      expect(await repo.listReceivedBy(me)).toContainEqual(withSubject);
      const ofPlan = notice({
        recipientProfileId: me,
        type: "stop_notice",
        tripId: null,
        planId: nextId(),
        tripName: "Kioto en 3 días",
        actorProfileId: null,
        actorName: null,
        detail: {
          text: "Fushimi Inari",
          amount: null,
          count: null,
          subjectName: null,
          kind: "closed",
          stopId: nextId(),
          note: "Cerrado por obras",
        },
      });
      await repo.insertMany([ofPlan]);
      expect(await repo.listReceivedBy(me)).toContainEqual(ofPlan);
    });
  });
}
