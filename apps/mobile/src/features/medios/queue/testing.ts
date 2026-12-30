import { File } from "expo-file-system";
import { sessionFixture } from "../../../lib/testing";
import { STOP_FUSHIMI, STOP_GION, TRIP_ID } from "../testing";
import { enqueueUploads, type NewUpload } from "./uploadQueue";

// Cola de ejemplo para los tests de las pantallas de subidas: entra por `enqueueUploads`, como en
// la app, con ficheros en el disco falso.

export const ME = sessionFixture().user.id;

function tempFile(name: string): string {
  const file = new File(`file:///cache/${name}`);
  file.create();
  return file.uri;
}

export function photoUpload(id: string, stopId: string | null = STOP_GION): NewUpload {
  return {
    target: {
      kind: "tripPhoto",
      tripId: TRIP_ID,
      photoId: id,
      dayNumber: 1,
      stopId,
      memoryId: null,
      takenAt: null,
      width: 10,
      height: 10,
    },
    file: tempFile(`${id}.jpg`),
    thumb: tempFile(`${id}-m.jpg`),
  };
}

export function videoUpload(id: string): NewUpload {
  return {
    target: {
      kind: "tripVideo",
      tripId: TRIP_ID,
      videoId: id,
      dayNumber: 2,
      stopId: STOP_FUSHIMI,
      memoryId: null,
      durationSeconds: 12,
      width: 10,
      height: 10,
      posterUri: tempFile(`${id}-p.jpg`),
    },
    file: tempFile(`${id}.mov`),
    thumb: null,
  };
}

/** Encola `count` fotos con ids `f1`, `f2`… */
export async function enqueuePhotos(count: number): Promise<void> {
  await enqueueUploads(
    ME,
    Array.from({ length: count }, (_, index) => photoUpload(`f${String(index + 1)}`)),
  );
}
