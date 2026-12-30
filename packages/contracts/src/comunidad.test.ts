import { describe, expect, it } from "vitest";
import {
  CreateReviewInputSchema,
  ERROR_CODES,
  REVIEW_TAGS,
  RatingSummarySchema,
  ReviewContentSchema,
  ReviewListQuerySchema,
  createReviewRoute,
  getReviewMediaRoute,
  hiddenCreatorsRoutes,
  listReviewsRoute,
  updateReviewRoute,
  uploadReviewPhotoRoute,
} from "./index.js";

const tripId = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a11";
const photoId = "8f14e45f-ceea-4e67-a1b4-0d7b7f0c3a12";
const content = { stars: 4, tags: ["exact_times"], text: null, media: [] };

describe("comunidad", () => {
  it("fixes the tags and the new error codes", () => {
    expect(REVIEW_TAGS).toEqual([
      "exact_times",
      "current_prices",
      "easy_to_follow",
      "well_chosen",
      "unrealistic",
    ]);
    expect(ERROR_CODES).toEqual(
      expect.arrayContaining(["REVIEW_NOT_ALLOWED", "ALREADY_REVIEWED", "REVIEW_MEDIA_MISSING"]),
    );
  });

  it("needs 1 to 5 stars, known tags, up to 1000 characters and up to 6 photos", () => {
    expect(CreateReviewInputSchema.safeParse({ ...content, tripId }).success).toBe(true);
    expect(ReviewContentSchema.safeParse({ ...content, stars: 0 }).success).toBe(false);
    expect(ReviewContentSchema.safeParse({ ...content, stars: 6 }).success).toBe(false);
    expect(ReviewContentSchema.safeParse({ ...content, tags: ["bonito"] }).success).toBe(false);
    expect(ReviewContentSchema.safeParse({ ...content, text: "x".repeat(1000) }).success).toBe(
      true,
    );
    expect(ReviewContentSchema.safeParse({ ...content, text: "x".repeat(1001) }).success).toBe(
      false,
    );
    // Los espacios de los lados no cuentan: se quitan antes de medir.
    const padded = ReviewContentSchema.safeParse({ ...content, text: `  ${"x".repeat(1000)}\n` });
    expect(padded.success && padded.data.text).toBe("x".repeat(1000));
    const photo = { kind: "trip", photoId, people: "none" };
    expect(ReviewContentSchema.safeParse({ ...content, media: Array(6).fill(photo) }).success).toBe(
      true,
    );
    expect(ReviewContentSchema.safeParse({ ...content, media: Array(7).fill(photo) }).success).toBe(
      false,
    );
    // Una foto del viaje no puede ir «difuminada»: esa es una subida nueva.
    expect(
      ReviewContentSchema.safeParse({ ...content, media: [{ ...photo, people: "blurred" }] })
        .success,
    ).toBe(false);
  });

  it("lists with filter all by default and caps the page", () => {
    expect(ReviewListQuerySchema.parse({})).toMatchObject({ filter: "all", limit: 20 });
    expect(ReviewListQuerySchema.safeParse({ limit: "51" }).success).toBe(false);
    expect(ReviewListQuerySchema.safeParse({ filter: "videos" }).success).toBe(false);
  });

  it("the summary has bars from 1 to 5 and no average without reviews", () => {
    expect(
      RatingSummarySchema.safeParse({
        average: null,
        count: 0,
        histogram: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      }).success,
    ).toBe(true);
  });

  it("editing has the same per-profile limit as creating (429)", () => {
    expect(updateReviewRoute.responses).toHaveProperty("429");
  });

  it("reading and photos are public; writing and hidden creators need a session", () => {
    expect(listReviewsRoute).not.toHaveProperty("security");
    expect(getReviewMediaRoute).not.toHaveProperty("security");
    expect(createReviewRoute.security).toEqual([{ bearerAuth: [] }]);
    expect(uploadReviewPhotoRoute.security).toEqual([{ bearerAuth: [] }]);
    for (const route of Object.values(hiddenCreatorsRoutes)) {
      expect(route.security).toEqual([{ bearerAuth: [] }]);
    }
    expect(Object.keys(createReviewRoute.responses)).toEqual(
      expect.arrayContaining(["201", "403", "409", "429"]),
    );
  });
});
