import { getApiClient, getUploadClient } from "../../lib/api";
import { installFakeApi, reply } from "../../lib/testing";
import { deleteBookingFile, uploadBookingFile } from "./api";
import { FLIGHT_ID, IMAGE_FILE_ID, TRIP_ID } from "./testing";

jest.mock("../../lib/api");

const files = `/v1/viajes/${TRIP_ID}/reservas/${FLIGHT_ID}/ficheros`;

beforeEach(() => {
  jest.clearAllMocks();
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
