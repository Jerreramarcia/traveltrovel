import { describe, expect, it } from "vitest";
import {
  OTHER_STOP_ID,
  photoInput,
  setupMedios,
  STOP_ID,
  storePhoto,
  storeVideo,
  TRIP_ID,
  videoFiles,
  videoInput,
} from "../testing/use-case-setup.js";
import { createVideo } from "./video-use-cases.js";
import { listDiary, mediaByStop } from "./diary-use-cases.js";
import { createMemory, updateMemory } from "./memory-use-cases.js";

const M1 = "60000000-0000-4000-8000-000000000001";
const M2 = "60000000-0000-4000-8000-000000000002";
const memory = (id: string, over = {}) => ({
  id,
  note: "Nota",
  dayNumber: 2,
  stopId: STOP_ID,
  visibility: "group" as const,
  ...over,
});

describe("listDiary", () => {
  it("un recuerdo con dos fotos es una entrada con la nota y las dos fotos; una foto suelta, una entrada sin nota", async () => {
    const { deps, tom, ana, clock } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memory(M1, { note: "Templo" }));
    clock.now += 1000;
    const a = await storePhoto(deps, tom, photoInput({ memoryId: M1 }));
    const b = await storePhoto(deps, tom, photoInput({ memoryId: M1 }));
    clock.now += 1000;
    const loose = await storePhoto(deps, ana, photoInput());

    const { entries, nextCursor } = await listDiary(deps, ana, TRIP_ID, {});
    expect(nextCursor).toBeNull();
    expect(entries.length).toBe(2);
    const [first, second] = entries;
    expect(first?.memory).toMatchObject({ id: M1, note: "Templo", author: { name: "Tom" } });
    expect(first?.author).toEqual({ name: "Tom" });
    expect(first?.dayNumber).toBe(2);
    expect(first?.stopId).toBe(STOP_ID);
    expect(first?.media.map((m) => (m.kind === "photo" ? m.photo.id : m.video.id)).sort()).toEqual(
      [a.id, b.id].sort(),
    );
    expect(second?.memory).toBeNull();
    expect(second?.author).toEqual({ name: "Ana" });
    expect(second?.media).toHaveLength(1);
    expect(second?.media[0]).toMatchObject({ kind: "photo", photo: { id: loose.id } });
  });

  it("un vídeo de un recuerdo sale en su entrada; los vídeos pendientes no salen nunca", async () => {
    const { deps, tom, ana } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memory(M1));
    await createMemory(deps, tom, TRIP_ID, memory(M2));
    const ready = videoInput({ memoryId: M1 });
    await storeVideo(deps, tom, {}, ready);
    await createVideo(deps, tom, TRIP_ID, videoInput({ memoryId: M2 }), videoFiles().poster);
    await createVideo(deps, tom, TRIP_ID, videoInput(), videoFiles({}, 2).poster);
    const { entries } = await listDiary(deps, ana, TRIP_ID, {});
    expect(entries.length).toBe(2);
    expect(entries.find((e) => e.memory?.id === M1)?.media[0]).toMatchObject({
      kind: "video",
      video: { id: ready.id },
    });
    expect(entries.find((e) => e.memory?.id === M2)?.media).toEqual([]);
  });

  it("el recuerdo private y sus fotos no salen para otra persona, pero sí para su autor", async () => {
    const { deps, tom, ana } = setupMedios();
    await createMemory(deps, tom, TRIP_ID, memory(M1, { visibility: "private" }));
    await storePhoto(deps, tom, photoInput({ memoryId: M1 }));
    await createMemory(deps, ana, TRIP_ID, memory(M2));
    expect((await listDiary(deps, ana, TRIP_ID, {})).entries.map((e) => e.memory?.id)).toEqual([
      M2,
    ]);
    expect((await listDiary(deps, tom, TRIP_ID, {})).entries.map((e) => e.memory?.id)).toEqual([
      M1,
      M2,
    ]);
    await updateMemory(deps, tom, TRIP_ID, M1, { visibility: "group" });
    expect((await listDiary(deps, ana, TRIP_ID, {})).entries.length).toBe(2);
  });

  it("filtra por día y pagina con cursor", async () => {
    const { deps, tom, clock } = setupMedios();
    for (let i = 0; i < 52; i += 1) {
      clock.now += 1000;
      const id = `60000000-0000-4000-8000-${String(100 + i).padStart(12, "0")}`;
      await createMemory(deps, tom, TRIP_ID, memory(id, { dayNumber: i % 2 === 0 ? 1 : 2 }));
    }
    const day1 = await listDiary(deps, tom, TRIP_ID, { dayNumber: 1 });
    expect(day1.entries.length).toBe(26);
    expect(day1.entries.every((e) => e.dayNumber === 1)).toBe(true);
    const page1 = await listDiary(deps, tom, TRIP_ID, {});
    expect(page1.entries.length).toBe(50);
    expect(page1.nextCursor).not.toBeNull();
    const page2 = await listDiary(deps, tom, TRIP_ID, { cursor: page1.nextCursor as string });
    expect(page2.entries.length).toBe(2);
    expect(page2.nextCursor).toBeNull();
    const ids = [...page1.entries, ...page2.entries].map((e) => e.memory?.id);
    expect(new Set(ids).size).toBe(52);
  });

  it("un cursor roto da 400 y quien no es miembro, 404", async () => {
    const { deps, tom, zed } = setupMedios();
    await expect(listDiary(deps, tom, TRIP_ID, { cursor: "%%%" })).rejects.toMatchObject({
      status: 400,
    });
    await expect(listDiary(deps, zed, TRIP_ID, {})).rejects.toMatchObject({ status: 404 });
  });
});

describe("mediaByStop", () => {
  it("agrupa por parada y deja fuera lo privado ajeno, lo pendiente y lo sin parada", async () => {
    const { deps, tom, ana, members } = setupMedios();
    members.setPlan(TRIP_ID, {
      startDate: "2027-03-10",
      endDate: "2027-03-17",
      stopIds: [STOP_ID, OTHER_STOP_ID],
    });
    await createMemory(deps, tom, TRIP_ID, memory(M1, { visibility: "private" }));
    const hidden = await storePhoto(deps, tom, photoInput({ memoryId: M1 }));
    const p1 = await storePhoto(deps, tom, photoInput());
    const p2 = await storePhoto(deps, tom, photoInput({ stopId: OTHER_STOP_ID }));
    await storePhoto(deps, tom, photoInput({ stopId: null }));
    const v = videoInput();
    await storeVideo(deps, tom, {}, v);
    await createVideo(deps, tom, TRIP_ID, videoInput(), videoFiles().poster);

    const seen = await mediaByStop(deps, ana, TRIP_ID);
    expect(seen.stops.map((s) => s.stopId)).toEqual([STOP_ID, OTHER_STOP_ID]);
    expect(seen.stops[0]?.photos.map((p) => p.id)).toEqual([p1.id]);
    expect(seen.stops[0]?.videos.map((x) => x.id)).toEqual([v.id]);
    expect(seen.stops[1]?.photos.map((p) => p.id)).toEqual([p2.id]);
    expect(seen.stops[1]?.videos).toEqual([]);

    const mine = await mediaByStop(deps, tom, TRIP_ID);
    expect(mine.stops[0]?.photos.map((p) => p.id).sort()).toEqual([hidden.id, p1.id].sort());
  });

  it("quien no es miembro, 404", async () => {
    const { deps, zed } = setupMedios();
    await expect(mediaByStop(deps, zed, TRIP_ID)).rejects.toMatchObject({ status: 404 });
  });
});
