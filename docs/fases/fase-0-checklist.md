# Fase 0 · Cimientos: checklist de aceptación

Criterios de «hecho» del diseño (§8.3). Cada casilla lleva su evidencia. La aprueba el usuario al mergear la PR.

## Calidad y tests

- [ ] Tests de dominio, de casos de uso, de integración (API + Postgres real) y end-to-end en verde.
  - Evidencia: CI en verde: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50513005418
  - Los tests de dominio, casos de uso e integración corren en el CI. El e2e es el flujo de Maestro (ver más abajo).
- [ ] Tests de contrato de cada puerto, pasados por todos sus adaptadores (memoria y real).
  - Evidencia: mismo CI en verde (`settings-repository.contract.ts` corre contra `in-memory` y `drizzle`): https://github.com/Jerreramarcia/traveltrovel/actions/runs/50513005418
- [ ] CI en verde y código revisado.
  - Evidencia CI: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50513005418
  - Evidencia revisión: PR #2 mergeada (Fase 0: cimientos del monorepo, API, contrato, app y CI).
- [ ] El CI falla si alguien rompe una frontera entre módulos.
  - Evidencia: ejecución que falló por la frontera: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50497381780 (PR #1, cerrada sin mergear).

## Despliegue

- [ ] Desplegado en staging.
  - URL de staging: https://app-api-staging.jerreramarcia.workers.dev
  - Ejecución del despliegue y de la prueba de humo: PENDIENTE
- [ ] Desplegado en producción con la etiqueta `v0.1.0`.
  - URL de producción: https://app-api-production.jerreramarcia.workers.dev
  - Ejecución del despliegue y de la prueba de humo: PENDIENTE

## Dispositivos

Solo hay un iPhone disponible: el APK de Android se construye con EAS pero no se instala, y la ejecución de Maestro se aplaza hasta tener un Android físico o un emulador.

- [ ] Probado en un iPhone con Expo Go contra staging: cuatro pestañas y `API: ok · staging`.
  - Vídeo: PENDIENTE
- [ ] Probado en un Android físico con development build (APK de EAS, perfil `staging`).
  - APK construido: PENDIENTE
  - Instalado y vídeo: APLAZADO (no hay Android físico)
- [ ] Flujo de Maestro `apps/mobile/e2e/pestanas.yaml` pasa contra el APK.
  - Ejecución: APLAZADA (necesita un Android físico)

## Funcionalidad de la fase

- [ ] Bloqueo por versión de punta a punta: con `min_app_version = '9.0.0'` en la base de datos de staging, la app muestra «Actualiza la app». Después se restaura `'0.1.0'`.
  - Prueba: PENDIENTE

## Diseño y aprobación

- [ ] Vídeo o demo comparado con los bocetos de la fase.
  - Evidencia: PENDIENTE
- [ ] Checklist de aceptación aprobada por el usuario.
  - Aprobación: PENDIENTE (merge de la PR)
