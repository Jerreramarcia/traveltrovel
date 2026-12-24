# Fase 6a · Marketplace de planes gratis, con fotos y vídeos: checklist

Criterios de aceptación de `docs/superpowers/specs/2026-12-24-fase-6a-marketplace-design.md` (§12 y §2.1). Se rellena tarea a tarea.

## Tarea 1 · Deuda de la fase 5 (§2.1)

| Punto | Estado | Evidencia |
|---|---|---|
| Sin red, desactivados con su motivo: Editar reserva, Colocar y Borrar fotos, editar parada, Archivar y Eliminar viaje (y Reabrir), Abrir en Mapas | Hecho en código | `BookingDetailScreen.test.tsx`, `PhotosScreen.test.tsx`, `PhotoViewerScreen.test.tsx`, `StopCardScreen.test.tsx`, `TripDetailsScreen.test.tsx` (el patrón de la fase 5: `useIsOnline` + «Necesita conexión») |
| 409 `ID_CONFLICT` con el mismo contenido en el servidor (reserva, fichero, foto) cuenta como hecho | Hecho en código | `cartera/api.test.ts`, `medios/upload.test.ts`, `lib/apiResult.ts` (`acceptIfAlreadyDone`) |
| 429 de una sincronización lanzada desde `useChange` programa la reanudación (mismo temporizador que `ExpensesOutboxSync`); un 5xx con red encolado como `attempted` lanza `syncOutbox` | Hecho en código | `gastos/offline/resumeSync.test.ts`, `gastos/ExpenseFormScreen.test.tsx`, `ExpensesOutboxSync.test.tsx` |
| Al cerrar sesión se vacía la caché de imágenes del sistema | Hecho en código (tarea 11) | `medios/imageCache.test.ts` (`Image.clearDiskCache()` y `clearMemoryCache()` desde un `addAccountDataCleaner`, solo con `signOut`); `PhotoSlot`, `BookingDetailScreen` y la galería de los planes usan `expo-image` |
| Borrado en R2 que falla: 3 intentos con espera corta y, si no, `medios.pending_deletions`, que barre el siguiente borrado (sin cron) | Hecho en código | `platform/retrying-file-storage.test.ts`, `medios/infrastructure/*pending-deletions*.test.ts`, `app.int.test.ts` |
| Cuenta que no es la actual y lleva más de 30 días sin entrar: se borran su carpeta, su caché y su cola al arrancar | Hecho en código | `sinconexion/staleAccounts.test.ts`, `OfflineProvider.test.tsx` |
| `undoGuestClaim`: las reservas privadas de esa cuenta en el viaje se borran | Hecho en código | `grupo/claim-guest.test.ts`, `cartera/application/cleanup.test.ts`, `app.int.test.ts` |
| `BookingFormScreen` partido en piezas (`features/cartera/form/`), tokens y tests del borrado en dos pasos, abrir un PDF y el brillo en Android | Hecho en código | `BookingFormScreen.test.tsx`, `openFile.test.ts`, `BookingCodeScreen.test.tsx` |

## Pendiente

- **Moverse de día en una parada sin red (Tarea 1).** «Mover a otro día» de la ficha de parada sigue activo sin red y falla con su error normal; no estaba en la lista del spec.
- **Cola de `useChange` (Tarea 1).** La reanudación tras un 429 la cancela `ExpensesOutboxSync` al desmontarse o cambiar la red, pero la sincronización reanudada no lleva `isActive`.
- **`deletePrefix` sin reintento (Tarea 1).** `withDeleteRetry` solo cubre `delete`; `deletePrefix` no reintenta ni apunta, así que un borrado de prefijo que falla en R2 (limpieza de viaje, cuenta o reservas) sigue dejando huérfanos.
- **Cuentas con solo caché (Tarea 1).** `purgeStaleAccounts` no borra nunca una cuenta anterior que solo tiene caché en el kv (sin ficheros y sin entrada en `accounts.seen.v1`).
- **«Pendientes aplazados» de la PR #17 (Tarea 1).** Se han atendido los del spec §2.1; el resto de la lista (p. ej. un reintento de fichero sin comprobar el autor, el visor con «Cerrar» y autor con mes, colores `rgba` sueltos) sigue como en `docs/fases/fase-5-checklist.md`.

## Tarea 11 · Ficha del plan, galería y vídeo

| Punto | Estado | Evidencia |
|---|---|---|
| Ficha del plan (sin cuenta y con ella), tarjeta de parada, galería (por día, por lugar y vídeos), visor de fotos y vídeos y «Ver con fotos» | Hecho en código | `planes/PlanScreen.test.tsx`, `StopCardScreen.test.tsx`, `PlanGalleryScreen.test.tsx`, `PlanViewerScreen.test.tsx`, `PlanWithPhotosScreen.test.tsx` |
| `MediaCarousel`, `MediaTile`, `MediaViewer` y `VideoPlayer` (portada y reproducir al pulsar) en `medios`; `PhotoViewerScreen` ahora usa `MediaViewer` | Hecho en código | `medios/MediaCarousel.test.tsx`, `VideoPlayer.test.tsx`, `PhotoViewerScreen.test.tsx` |
| Caché de imágenes del sistema vaciada al cerrar sesión (`expo-image`) | Hecho en código | `medios/imageCache.test.ts` |
| Guardar el plan o la parada y usar el plan solo llevan a su ruta (`/planes/:id/guardado`, `/planes/:id/usar`), que crean las tareas 12 y 13; sin sesión, a «Crea tu cuenta» | Hecho en código | `PlanScreen.test.tsx`, `StopCardScreen.test.tsx` |
