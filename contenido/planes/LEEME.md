# Planes de partida

Planes gratis escritos por el equipo para que el marketplace tenga contenido desde el primer día. Se cargan en cada despliegue con `pnpm --filter @app/api seed:planes`, justo después de las migraciones: son planes de autoría `app` (sin cuenta), publicados y destacados, y solo se crea una versión nueva si cambia su contenido.

## Reglas

- **Imprescindibles y rincones.** Cada día mezcla lo que nadie quiere perderse con lugares que un turista no encuentra solo: una calle de barrio, un mercado de vecinos, un mirador sin colas, una taberna de siempre, un taller, un patio. Al menos un tercio de las paradas de cada plan llevan `rincon: true`.
- **Rincones de verdad.** Un rincón es un sitio que existe, abierto al público y conocido por la gente del lugar, no un «secreto» que sale en todas las listas de «secretos». Nada privado ni que moleste a los vecinos.
- **Salir de la ciudad cuando merece la pena.** Si hay un sitio increíble cerca y se llega en transporte público directo, el plan lo incluye como día de excursión (campo `excursion` del día): normalmente hasta 90 minutos de ida y nunca más de 2 horas, con vuelta el mismo día. Un día de excursión en planes de 3–4 días; hasta dos en planes de 5 o más. El día cuenta el trayecto: primera parada la estación de salida, hora de vuelta en `consejo`. Nada de excursiones que obliguen a coche, tour organizado o madrugones absurdos.
- **Días completos, con noche.** Cada día acaba con la cena y algo de noche (un mirador iluminado, un bar o una taberna de barrio, música en directo, un paseo), y la última parada termina a las 20:00 o más tarde. La cena va a la hora local de verdad, no a la española (en Nueva York hacia las 19:00; en Ciudad de México o Roma más tarde). En los días de excursión, la noche ya es de vuelta en la ciudad.
- **Ritmo creíble.** Horas y traslados que se pueden hacer a pie o en transporte público. Comidas a hora local. Como mucho 8 paradas al día.
- **Datos comprobados.** Nombre, barrio, coordenadas y si es gratis se comprueban en fuentes públicas (web oficial, ayuntamiento, Wikipedia, OpenStreetMap). Las fuentes van en `fuentes` de cada parada; no se enseñan en la app. Los horarios cambian: el plan da horas orientativas y avisa en `consejo` cuando conviene reservar o comprobar.
- **Texto original.** Escrito para este plan, en español de España, tono cercano y concreto. Nunca copiado ni parafraseado de guías, blogs o reseñas.
- **Sin sello «Plan probado», sin reseñas ni valoraciones inventadas, sin fotos.** Las imágenes se resuelven aparte.
- **Precios.** Nivel por parada (`gratis`, `€`, `€€`, `€€€`) y presupuesto orientativo por persona y día en euros, sin alojamiento.

## Formato

Un fichero JSON por plan, `<ciudad>-<dias>-dias.json`, que valida contra `plan.schema.json`. Validar todos:

```
node contenido/planes/validar.mjs
```
