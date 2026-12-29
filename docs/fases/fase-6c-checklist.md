# Fase 6c · Menos fricción

Diseño: `docs/superpowers/specs/2026-12-29-fase-6c-friccion-design.md`. Cada tarea añade aquí lo suyo.

## Criterios

- [ ] Una foto se añade desde la parada en 3 toques.
- [ ] Nada se pierde por volver atrás o quedarse sin red.
- [ ] Ninguna foto con personas se publica sin preguntar.
- [ ] El caso del estudio se publica en 20 toques o menos.

Deuda de la 6a (tarea 1):

- [x] Si falla el borrado de un recuerdo vacío al salir de la pantalla, sale un aviso.
- [x] Un fallo al recargar el diario con datos en pantalla es un aviso sobre la lista.
- [x] Mientras se busca la ubicación, «Cambiar» y «Hacer foto» están apagados.
- [x] «Añadir a un viaje» vuelve a estar activo si la pantalla perdió el foco al enviar.
- [x] Sin red, «Mover a otro día» está apagado y dice por qué.
- [x] El rechazo dice la parada de cada foto marcada (`rejection.reasons[].media[].stopId`).
- [x] «Usar un plan» es idempotente con `Idempotency-Key` (24 h por cuenta; tabla `planes.use_requests`, migración 0026).

## Pruebas en el móvil

- [ ] Sin red, abre una parada de un viaje de varios días: los días de «Mover a otro día» salen apagados.
- [ ] Con red muy mala, pulsa «Añadir al viaje» y, si falla, repite sin cambiar nada: queda un solo viaje.
- [ ] Con un plan rechazado por fotos, cada miniatura dice su parada.

## Pendiente

- El aviso del recuerdo vacío usa el diálogo del sistema; cuando exista `Toast` se puede pasar a él.
- Las filas de `planes.use_requests` caducan a las 24 h pero solo se borran con la cuenta.
- Una petición a «usar» que muera a medias en el servidor deja su clave ocupada 24 h (409); la app manda otra al cambiar la elección o volver a entrar en la pantalla.
- Un vídeo de la galería no trae fecha: en «Elegir fotos» cae en «Otras fechas» (sin día) salvo que se cambie con «Cambiar día o parada». Leerla pediría permiso de lectura de la fototeca (`expo-media-library`).
- `e2e/publicar.yaml` (6a) ya no pasa tal cual: «Continuar» de Detalles y de Paradas queda apagado mientras falte algo, y un borrador nuevo no trae resumen ni consejos.
- «Cómo llegar a la siguiente» solo se puede escribir en las paradas que ya tienen tramo (medio y minutos).
