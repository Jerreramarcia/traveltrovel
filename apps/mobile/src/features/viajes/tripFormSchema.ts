import { daysBetween } from "@app/shared";
import { z } from "zod";
import type { Place } from "./api";

export const MAX_DAYS = 90;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

// Los mensajes de error son claves de `viajes.form.*`: el formulario las traduce.
export const tripFormSchema = z
  .object({
    name: z.string().trim().min(1, "nameInvalid").max(80, "nameInvalid"),
    // `z.any` y no `z.custom`: este no aborta, así el error de fechas sale a la vez que el del destino.
    destination: z
      .any()
      .refine((value) => typeof value === "object" && value !== null, "destinationRequired")
      .transform((value) => value as Place),
    startDate: z
      .string()
      .trim()
      .pipe(z.iso.date({ error: "dateInvalid" })),
    endDate: z
      .string()
      .trim()
      .pipe(z.iso.date({ error: "dateInvalid" })),
  })
  .check((ctx) => {
    const { startDate, endDate } = ctx.value;
    // Solo se comparan fechas bien escritas; las demás ya llevan su propio error.
    if (!DATE.test(startDate.trim()) || !DATE.test(endDate.trim())) return;
    const days = daysBetween(startDate.trim(), endDate.trim()) + 1;
    if (days < 1) {
      ctx.issues.push({
        code: "custom",
        input: endDate,
        path: ["endDate"],
        message: "endBeforeStart",
      });
    } else if (days > MAX_DAYS) {
      ctx.issues.push({ code: "custom", input: endDate, path: ["endDate"], message: "tooLong" });
    }
  });

export type TripFormInput = z.input<typeof tripFormSchema>;
export type TripFormOutput = z.output<typeof tripFormSchema>;
