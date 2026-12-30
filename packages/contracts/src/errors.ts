import { z } from "@hono/zod-openapi";

export const ERROR_CODES = [
  "NOT_FOUND",
  "INTERNAL_ERROR",
  "INVALID_REQUEST",
  "UNAUTHENTICATED",
  "FORBIDDEN",
  "RATE_LIMITED",
  "INVALID_CREDENTIALS",
  "INVALID_CODE",
  "EXPIRED_CODE",
  "WEAK_PASSWORD",
  "USERNAME_TAKEN",
  "LAST_LOGIN_METHOD",
  "GOOGLE_EMAIL_CONFLICT",
  "AUTH_PROVIDER_UNAVAILABLE",
  "TRIP_DAYS_HAVE_STOPS",
  "ID_CONFLICT",
  "PLACES_UNAVAILABLE",
  "PLACE_LINK_UNRECOGNIZED",
  "INVITATION_EXPIRED",
  "ORGANIZER_MUST_TRANSFER",
  "LAST_ACCOUNT_MEMBER",
  "SPLIT_MISMATCH",
  "PARTICIPANT_NOT_ACTIVE",
  "RATES_UNAVAILABLE",
  "TRIP_CURRENCY_LOCKED",
  "REMINDER_TOO_SOON",
  "NO_PENDING_DEBT",
  "RECEIPT_LIMIT",
  "RECEIPT_UNREADABLE",
  "RECEIPT_UNAVAILABLE",
  "GUEST_ALREADY_CLAIMED",
  "EXPENSE_CHANGED",
  "EXPENSE_DELETED",
  "FILE_TOO_LARGE",
  "UNSUPPORTED_FILE_TYPE",
  "TOO_MANY_FILES",
  "TOO_MANY_PHOTOS",
  "PHOTO_HAS_METADATA",
  "VIDEO_TOO_LONG",
  "PLAN_DOES_NOT_FIT",
  "PLAN_MEDIA_MISSING",
  "PLAN_ALREADY_EXISTS",
  "PLAN_NOT_SUBMITTABLE",
  "PLAN_ORIGINAL_BLURRED",
  "PRECONDITION_FAILED",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const ErrorResponseSchema = z
  .object({
    error: z.object({
      code: z.string().min(1),
      message: z.string(),
      details: z.record(z.string(), z.unknown()).optional(),
    }),
  })
  .openapi("ErrorResponse");

export type ErrorResponse = z.infer<typeof ErrorResponseSchema>;
