# Fase 1 · Cuenta: checklist de aceptación

Criterios de aceptación del diseño (`docs/superpowers/specs/2026-12-19-fase-1-cuenta-design.md`, §9). Cada casilla lleva su evidencia. La aprueba el usuario al mergear la PR.

Por decisión del usuario, esta fase no lleva evidencias gráficas en el repositorio. Las grabaciones de la prueba en el iPhone se quedan en su dispositivo.

## Flujos en el iPhone

- [x] Los flujos de §2 funcionan en el iPhone con Expo Go contra staging.
  - Prueba del usuario, 2026-12-20, con Expo Go contra `https://app-api-staging.jerreramarcia.workers.dev` (commit `ff54737`, el merge de la PR #6). Resultado: «todo ha ido bien».
  - Flujos recorridos:
    - crear cuenta con un correo real y verificarla con el código de 6 dígitos;
    - primeros pasos;
    - salir y volver a entrar;
    - recuperar la contraseña con código;
    - cambiar la contraseña desde Ajustes;
    - perfil, privado por defecto;
    - cada ajuste, persistente tras cerrar la app;
    - descargar mis datos con la hoja de compartir;
    - eliminar la cuenta, con la pantalla «Tu cuenta se ha eliminado»;
    - Google con un correo nuevo, con aceptación de términos;
    - Google con un correo que ya tenía cuenta con contraseña.
  - Google con un correo que ya tenía contraseña entra en la misma cuenta, con el mismo perfil y los mismos datos. Queda anotado en el ADR 0003.
  - Desviación aceptada: conectar y desconectar Google desde Ajustes (§2, «Cuentas conectadas») pasa a otra fase. Decisión del usuario del 2026-12-20.
- [ ] Un vídeo de cada flujo en el repositorio.
  - No aplica: el usuario decidió no subir evidencias gráficas.

## Tests

- [x] Tests de contrato de `AuthProvider` en verde con los dos adaptadores.
  - El de Neon corre contra la rama `ci-auth` (job `auth-contract`): https://github.com/Jerreramarcia/traveltrovel/actions/runs/50623649476
  - `auth-contract` es una comprobación obligatoria en la regla `main-protegida` desde el 2026-12-20.
- [x] Tests de integración de `perfil` y `soporte-legal` con Postgres real.
  - `drizzle-profile-repository.int.test.ts` y `drizzle-acceptance-repository.int.test.ts`, en el job `ci`: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50630739809
- [x] El JSON de la descarga contiene el perfil, las preferencias y las aceptaciones, y no contiene tokens.
  - Test `exports profile, preferences, acceptances and account without tokens or passwords` (`apps/api/src/modules/perfil/http/account-routes.test.ts`), en el mismo CI.
- [ ] Flujo de Maestro de entrada, perfil y ajustes.
  - Escrito: `apps/mobile/e2e/cuenta.yaml`. Las credenciales llegan por variables, nunca en el repo.
  - Ejecución: APLAZADA, como en la fase 0, porque no hay un Android físico.

## Borrado de cuenta (SQL en staging)

- [x] Borrar una cuenta deja el perfil anonimizado y la identidad borrada en el proveedor.
  - Comprobado el 2026-12-20 sobre la rama `staging`, tras el borrado hecho en el iPhone:
    - `perfil.profiles`: `deleted_at` relleno, nombre `Usuario eliminado`, usuario `eliminado-<id>`, ciudad y «sobre ti» vacíos, y preferencias por defecto (perfil privado).
    - `neon_auth.user`: ninguna fila para ese `auth_id`. `neon_auth.session` y `neon_auth.account`: 0 filas.
    - `soporte_legal.acceptances`: se conservan las 3 aceptaciones, como registro legal.

## Límites de peticiones

- [x] Medido si Neon Auth limita por la IP del Worker.
  - 2026-12-20, contra staging: 22 intentos de entrar con correos distintos, 12 de ellos en paralelo en menos de 1 s. Todos dieron 401 y ninguno 429.
  - Conclusión: Neon no limita por IP detrás del Worker.
  - Medida tomada: `entrar` se limita también por IP, 5 por 60 s, con el binding `RATE_LIMIT_5` (PR #7). Detalle en el ADR 0003.

## Despliegue

- [x] Desplegado en staging.
  - URL: https://app-api-staging.jerreramarcia.workers.dev
  - Despliegue y prueba de humo: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50631538174
- [x] Desplegado en producción con la etiqueta `v0.2.0`.
  - URL: https://app-api-production.jerreramarcia.workers.dev
  - Despliegue y prueba de humo: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50631665834
  - Neon Auth activado en la rama `production`:
    - solo admite la API de producción como origen, sin `localhost`;
    - verificación con código;
    - revoca las sesiones al cambiar la contraseña.
  - Cuenta de servicio con rol `admin` en staging y en producción. Los secretos se cargaron con `scripts/setup-auth-secrets.mjs`, sin mostrar ningún valor.
  - Comprobación tras desplegar: entrar con datos falsos devuelve 401 `INVALID_CREDENTIALS`.

## Aprobación

- [ ] Checklist de aceptación aprobada por el usuario.
  - Aprobación: PENDIENTE (merge de esta PR)
