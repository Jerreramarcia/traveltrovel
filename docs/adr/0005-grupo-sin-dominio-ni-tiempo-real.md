# ADR 0005 · Grupo: enlaces en `workers.dev`, sin dominio ni tiempo real

- **Estado:** aceptado
- **Fecha:** 2026-12-22
- **Origen:** fase 3, «Grupo» (spec `docs/superpowers/specs/2026-12-22-fase-3-grupo-design.md`, §7.4, §7.9 y §7.11)

## Contexto

Un viaje pasa a ser de un grupo y se invita con un enlace. Ese enlace tiene que abrirse en cualquier móvil, con o sin la app instalada. Todo debe costar cero hasta la beta: no hay dominio propio, ni notificaciones push, ni servicio de tiempo real.

## Decisión

### El enlace vive en `workers.dev`

Un Worker nuevo, `apps/web` (`app-web-staging` y `app-web-production`), pinta la página pública `GET /i/<token>`. El enlace que se comparte es `${INVITE_BASE_URL}/i/<token>`, con el host de `*.jerreramarcia.workers.dev` de cada entorno (en local, `http://localhost:8788`). No hay enlaces universales ni dominio: ambos quedan para la beta.

En staging y producción el Worker llama a la API por un binding de servicio (`services` → `API`, a `app-api-<entorno>`), no por su URL: Cloudflare no deja que un Worker pida por URL a otro de la misma zona `workers.dev` (error 1042). Por eso la API se despliega antes que la web. Al binding le pasa la `cf-connecting-ip` del visitante para que el límite por IP de la API cuente a cada visitante y no a todos en el cupo del Worker; no abre ninguna vía nueva para falsearla (al binding solo llega este Worker). En local, sin binding, usa `API_URL`.

El Worker pide la vista previa a la API (`GET /v1/invitaciones/{token}`), que solo devuelve lo mínimo (nombre del viaje, fechas, nombre de pila de quien invita, número de miembros, rol y tipo). Un token con formato inválido da 404 sin llamar a la API; uno caducado da 410; si la API no responde, 502 sin datos. Todo texto ajeno se escapa y la respuesta lleva una CSP cerrada (`default-src 'none'`, solo estilos y script en línea), `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` y `Cache-Control: no-store`.

### «Abrir en la app» con `APP_LINK_BASE`

El botón apunta a `${APP_LINK_BASE}invitacion/<token>`. `APP_LINK_BASE` es una variable del Worker: `traveltrovel://` en los tres entornos, y se cambia a `exp://<host>/--/` para probar con Expo Go. Como un navegador no siempre puede abrir el esquema, la página enseña el enlace con un botón «Copiar enlace» y el texto «Si no se abre, copia este enlace y pégalo en la app, en Mis viajes › Unirme con un enlace.». La app extrae el token de lo que se pegue.

### CORS solo en local y staging

La API admite CORS solo para `http://localhost:8081` (la app en Expo web) y solo en local y staging. En producción no hay CORS, nunca. La página pública no lo necesita: llama a la API desde el Worker, no desde el navegador.

### Push y tiempo real, para la beta

Los cambios se ven al recargar (deslizar para recargar) y los avisos son del módulo `notificaciones`, dentro de la app. Las notificaciones push y el tiempo real (`RealtimeBus`, temporizadores de recarga) se dejan para la beta, cuando haya dominio y se pueda decidir el coste.

## Por qué

- **Coste cero:** `workers.dev`, Neon y planes gratuitos; no se añade ningún servicio con claves.
- **Sin dependencias en la web:** HTML con estilos en línea sacados de `@app/ui/palette` (sin `react-native`), sin fuentes ni scripts de terceros.
- **Riesgo asumido:** el host `workers.dev` no es de marca ni abre la app por sí solo; mientras no haya dominio, el paso por «Copiar enlace» es el camino de respaldo.
