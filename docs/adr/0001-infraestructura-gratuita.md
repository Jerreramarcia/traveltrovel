# ADR 0001 · Infraestructura gratuita de la fase 0

- **Estado:** aceptado
- **Fecha:** 2026-12-19

## Contexto

TravelTrovel se construye a coste cero hasta una beta cerrada (spec §5): solo planes gratuitos, sin Apple Developer, Google Play Console ni dominio. La arquitectura es un monolito modular con API Hono, app Expo y Postgres. Hay que elegir proveedores cuyos planes gratuitos soporten ese stack y conocer sus límites antes de construir sobre ellos.

## Decisión

- **API:** Cloudflare Workers (plan Free), desplegado con Wrangler.
- **Base de datos:** Neon (plan Free), con las ramas `production` y `staging`. Se accede con el driver `postgres` (postgres.js) por TCP desde el Worker.
- **Compilaciones de la app:** EAS Free (APK de Android; iPhone con Expo Go).
- **Errores:** Sentry Developer, con los proyectos `api` y `mobile`.
- **CI y repositorio:** GitHub Free, repositorio **público**, con GitHub Actions.

Nombres de secretos y variables:

- GitHub Actions: `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `DATABASE_URL_STAGING`, `DATABASE_URL_PRODUCTION`.
- Worker: `DATABASE_URL`, `SENTRY_DSN`.
- App: `EXPO_PUBLIC_SENTRY_DSN`.

## Límites verificados

Verificados el 2026-12-19 en la documentación oficial vigente.

| Proveedor | Límite | Valor | Fuente |
|---|---|---|---|
| Cloudflare Workers Free | Peticiones al día | 100.000 (reinicio a medianoche UTC; al superarlo, error 1027) | https://developers.cloudflare.com/workers/platform/limits/ |
| Cloudflare Workers Free | CPU por petición | 10 ms (HTTP y Cron Triggers) | https://developers.cloudflare.com/workers/platform/limits/ |
| Cloudflare Workers Free | Subrequests por invocación | 50 | https://developers.cloudflare.com/workers/platform/limits/ |
| Cloudflare Workers Free | Workers por cuenta | 100 | https://developers.cloudflare.com/workers/platform/limits/ |
| Cloudflare Workers | `connect()` TCP | Sin restricción por plan documentada. El anuncio dice "available today to everyone"; la página de TCP sockets no limita por plan (bloquea IPs de Cloudflare y el puerto 25). **Confirmado en Workers Free el 2026-12-19:** el Worker de staging conecta por TCP con Neon (postgres.js, URL con pooler) y llega a ejecutar consultas. En Workers hay que quitar `channel_binding=require` de la URL: postgres.js no puede hashear el certificado del servidor (`CHANNEL_BINDING_REQUIRED`); `sslmode=require` se mantiene. | https://developers.cloudflare.com/workers/runtime-apis/tcp-sockets/ · https://blog.cloudflare.com/workers-tcp-socket-api-connect-databases |
| Cloudflare Workers | Entornos (Wrangler) | La documentación no indica límite ni restricción por plan. Se comprueba al desplegar `staging` y `production` en la tarea 13. | https://developers.cloudflare.com/workers/wrangler/environments/ |
| Cloudflare Hyperdrive | Precio y plan | Incluido en los planes Free y de pago de Workers; 100.000 consultas al día en Free (reinicio a las 00:00 UTC) | https://developers.cloudflare.com/hyperdrive/platform/pricing/ |
| Neon Free | Almacenamiento | 1 GB por proyecto (20 GB en total entre proyectos Free) | https://neon.com/docs/introduction/plans |
| Neon Free | Ramas | 10 por proyecto, incluida la raíz | https://neon.com/docs/introduction/plans |
| Neon Free | Cómputo | 100 CU-horas por proyecto al mes; al agotarse se suspende hasta el siguiente periodo | https://neon.com/docs/introduction/plans |
| Neon Free | Suspensión por inactividad | Sí, a los 5 minutos; no se puede desactivar | https://neon.com/docs/introduction/scale-to-zero |
| Neon Free | Despertar | "Unos cientos de milisegundos" según la documentación | https://neon.com/docs/introduction/scale-to-zero |
| EAS Free | Builds | Hasta 15 de Android y 15 de iOS. La página no dice de forma explícita que se reinicien cada mes. Cola de baja prioridad (esperas de más de 90 min en horas punta). | https://expo.dev/pricing |
| Sentry Developer | Eventos | 5.000 errores al mes, 1 usuario, proyectos ilimitados | https://sentry.io/pricing/ |
| GitHub Free, repo público | Minutos de Actions | Ilimitados en runners estándar alojados por GitHub (no consumen la cuota incluida) | https://docs.github.com/en/billing/managing-billing-for-your-products/managing-billing-for-github-actions/about-billing-for-github-actions |
| GitHub Free, repo público | Rulesets | Disponibles en el repositorio público: el ruleset `main-protegida` se creó con GitHub Free el 2026-12-19. La documentación solo cita Team y Enterprise; en un repo privado con GitHub Free la API devolvió 403 "Upgrade to GitHub Pro or make this repository public" (comprobado el 2026-12-19). | https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-rulesets/about-rulesets |

## Consecuencias

- **CPU por petición (10 ms):** es el límite más estrecho. Trabajo pesado como el hash de contraseñas de la fase 1 no cabe en 10 ms de CPU con un hash lento estándar. Ya está señalado para la fase 1: habrá que elegir un algoritmo y un coste compatibles, o reconsiderar el plan de Workers.
- **Arranque en frío de Neon:** tras 5 minutos sin uso el cómputo se suspende y la primera consulta tarda más. La documentación habla de cientos de milisegundos, pero hay que tratar la primera petición como lenta. Por eso `GET /v1/sistema/estado` debe degradar con 503 y la app no debe bloquear al usuario si la base no responde. El cliente corta a los 10 s.
- **Cuota de Neon:** 100 CU-horas al mes por proyecto. Si se agotan, la base se suspende hasta el siguiente periodo.
- **TCP a Postgres en Workers Free:** confirmado con el Worker de staging (tarea 13). La URL del Worker va sin `channel_binding` (ver la tabla). Si algún día fallara, la alternativa es Hyperdrive (disponible en Free) o el driver HTTP de Neon.
- **Repo público:** así GitHub Free permite rulesets. El ruleset `main-protegida` (tarea 12) exige PR y el check `ci` en verde para entrar en `main`, e impide force-push y borrado. Consecuencia: el código es visible; no se commitean secretos, `HANDOFF.md` ni notas personales.
- **Cuotas de EAS y Sentry:** EAS Free incluye hasta 15 builds de Android (la página no indica el periodo de la cuota) y Sentry Developer 5.000 errores al mes. Bastan para la fase 0, siempre que el CI no lance builds de EAS ni envíe eventos a Sentry.
- **Peticiones diarias:** 100.000 al día cubren sobradamente staging y beta cerrada; superar el límite deja la API caída hasta medianoche UTC.
