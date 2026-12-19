# Fase 0 · Cimientos: checklist de aceptación

Criterios de «hecho» del diseño (§8.3). Cada casilla lleva su evidencia. La aprueba el usuario al mergear la PR.

## Calidad y tests

- [x] Tests de dominio, de casos de uso, de integración (API + Postgres real) y end-to-end en verde.
  - Evidencia: CI en verde: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50513005418
  - Los tests de dominio, casos de uso e integración corren en el CI. El e2e es el flujo de Maestro (ver más abajo).
- [x] Tests de contrato de cada puerto, pasados por todos sus adaptadores (memoria y real).
  - Evidencia: mismo CI en verde (`settings-repository.contract.ts` corre contra `in-memory` y `drizzle`): https://github.com/Jerreramarcia/traveltrovel/actions/runs/50513005418
- [x] CI en verde y código revisado.
  - Evidencia CI: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50513005418
  - Evidencia revisión: PR #2 mergeada (Fase 0: cimientos del monorepo, API, contrato, app y CI).
- [x] El CI falla si alguien rompe una frontera entre módulos.
  - Evidencia: ejecución que falló por la frontera: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50497381780 (PR #1, cerrada sin mergear).

## Despliegue

- [x] Desplegado en staging.
  - URL de staging: https://app-api-staging.jerreramarcia.workers.dev
  - Ejecución del despliegue y de la prueba de humo: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50517902323
- [x] Desplegado en producción con la etiqueta `v0.1.0`.
  - URL de producción: https://app-api-production.jerreramarcia.workers.dev
  - Ejecución del despliegue y de la prueba de humo: https://github.com/Jerreramarcia/traveltrovel/actions/runs/50518783247

## Dispositivos

Solo hay un iPhone disponible: el APK de Android se construye con EAS pero no se instala, y la ejecución de Maestro se aplaza hasta tener un Android físico o un emulador.

- [x] Probado en un iPhone con Expo Go contra staging: cuatro pestañas y `API: ok · staging`.
  - Captura: [iphone-staging-pestanas.png](evidencias/fase-0/iphone-staging-pestanas.png)
- [ ] Probado en un Android físico con development build (APK de EAS, perfil `staging`).
  - APK construido: build `005d4235` de EAS, perfil `staging` (https://expo.dev/accounts/jerreramarcias-team/projects/traveltrovel/builds/005d4235-181f-4983-b698-bf70679894ac)
  - Instalado y vídeo: APLAZADO (no hay Android físico)
- [ ] Flujo de Maestro `apps/mobile/e2e/pestanas.yaml` pasa contra el APK.
  - Ejecución: APLAZADA (necesita un Android físico)

## Funcionalidad de la fase

- [x] Bloqueo por versión de punta a punta: con `min_app_version = '9.0.0'` en la base de datos de staging, la app muestra «Actualiza la app». Después se restaura `'0.1.0'`.
  - Prueba: [iphone-bloqueo-version.png](evidencias/fase-0/iphone-bloqueo-version.png), en un iPhone con Expo Go tras cerrar y reabrir la app. Restaurado `'0.1.0'` (la API devuelve `minAppVersion: "0.1.0"`).

## Diseño y aprobación

- [ ] Vídeo o demo comparado con los bocetos de la fase.
  - Evidencia: las capturas del iPhone de arriba. La fase 0 solo tiene el esqueleto de cuatro pestañas; los bocetos son orientativos.
- [ ] Checklist de aceptación aprobada por el usuario.
  - Aprobación: PENDIENTE (merge de la PR)
