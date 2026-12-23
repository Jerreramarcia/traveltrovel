ALTER TABLE "viajes"."trips" ADD COLUMN "currency" text;--> statement-breakpoint
-- backfill: moneda de cada viaje existente
-- La moneda del perfil de quien creó el viaje, o EUR si ese perfil ya no existe. Solo toca las
-- filas sin moneda: repetirlo no cambia nada. (SQL a mano: lee `perfil` solo en esta migración.)
UPDATE "viajes"."trips" AS t
SET "currency" = COALESCE(
  (SELECT p."currency" FROM "perfil"."profiles" AS p WHERE p."id" = t."owner_profile_id"),
  'EUR'
)
WHERE t."currency" IS NULL;--> statement-breakpoint
ALTER TABLE "viajes"."trips" ALTER COLUMN "currency" SET NOT NULL;
