/**
 * Puerto por el que `viajes` pregunta si un viaje ya tiene gastos o pagos. Lo implementa `gastos` y
 * se conecta en `app.ts`: `viajes` nunca importa `gastos`. Con actividad, la moneda del viaje no
 * se puede cambiar.
 */
export interface TripExpenses {
  hasActivity(tripId: string): Promise<boolean>;
}
