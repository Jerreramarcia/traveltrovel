import { getApiClient, getUploadClient } from "../../lib/api";
import { installFakeApi, reply } from "../../lib/testing";
import { deleteBookingFile, uploadBookingFile } from "./api";
import { FLIGHT_ID, IMAGE_FILE_ID, TRIP_ID } from "./testing";

jest.mock("../../lib/api");

// Cualquier función que lea los bytes del fichero.
const readsBytes: unknown = expect.any(Function);

const files = `/v1/viajes/${TRIP_ID}/reservas/${FLIGHT_ID}/ficheros`;

let append: jest.SpyInstance<void, [string, unknown]>;

beforeEach(() => {
  jest.clearAllMocks();
  // El `FormData` de Node convierte en texto las partes que no son `Blob`: se mira `append`.
  append = jest.spyOn(FormData.prototype, "append");
});

afterEach(() => {
  append.mockRestore();
});

describe("booking files", () => {
  it("uploads through the uploads client (its own, longer timeout), not the ordinary one", async () => {
    const calls = installFakeApi({ [`POST ${files}`]: () => reply(201, {}) });
    await uploadBookingFile(TRIP_ID, FLIGHT_ID, IMAGE_FILE_ID, {
      uri: "file:///billete.pdf",
      name: "billete.pdf",
      type: "application/pdf",
    });
    expect(calls.map((call) => call.key)).toEqual([`POST ${files}`]);
    // La parte que entiende el `fetch` de Expo: sin `uri`, con su nombre y su tipo.
    const part = append.mock.calls.find(([key]) => key === "file")?.[1];
    expect(part).toEqual({
      name: "billete.pdf",
      type: "application/pdf",
      bytes: readsBytes,
    });
    expect(getUploadClient).toHaveBeenCalledTimes(1);
    expect(getApiClient).not.toHaveBeenCalled();
  });

  it("deleting a file is an ordinary request", async () => {
    installFakeApi({ [`DELETE ${files}/${IMAGE_FILE_ID}`]: () => reply(204) });
    await deleteBookingFile(TRIP_ID, FLIGHT_ID, IMAGE_FILE_ID);
    expect(getApiClient).toHaveBeenCalledTimes(1);
    expect(getUploadClient).not.toHaveBeenCalled();
  });
});
