import { describe, expect, it } from "vitest";
import { handleAccountDeleted } from "./account-deleted.js";

describe("handleAccountDeleted", () => {
  it("borra las lecturas de ticket de la cuenta que se va y la quita de sus lápidas", async () => {
    const deleted: string[] = [];
    const forgotten: string[] = [];
    await handleAccountDeleted(
      {
        deleteReceiptReads: (profileId) => {
          deleted.push(profileId);
          return Promise.resolve();
        },
        forgetDeleter: (profileId) => {
          forgotten.push(profileId);
          return Promise.resolve();
        },
      },
      { profileId: "ana" },
    );
    expect(deleted).toEqual(["ana"]);
    expect(forgotten).toEqual(["ana"]);
  });
});
