import { describe, expect, it } from "vitest";
import { handleAccountDeleted } from "./account-deleted.js";

describe("handleAccountDeleted", () => {
  it("borra las lecturas de ticket de la cuenta que se va", async () => {
    const deleted: string[] = [];
    await handleAccountDeleted(
      {
        deleteReceiptReads: (profileId) => {
          deleted.push(profileId);
          return Promise.resolve();
        },
      },
      { profileId: "ana" },
    );
    expect(deleted).toEqual(["ana"]);
  });
});
