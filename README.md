# TravelTrovel

Monorepo de la app de viajes: app Expo, API Hono en Cloudflare Workers y paquetes compartidos. El nombre TravelTrovel es **provisional**.

Diseño y decisiones en `docs/` (spec en `docs/superpowers/specs/`, ADR en `docs/adr/`).

## Requisitos

- Node 24 (ver `.nvmrc`)
- pnpm (versión fijada en `packageManager`)
- Docker (Postgres local para los tests de integración)

## Scripts de la raíz

| Script                    | Qué hace                                                     |
| ------------------------- | ------------------------------------------------------------ |
| `pnpm lint`               | ESLint en todos los paquetes (`turbo run lint`)              |
| `pnpm typecheck`          | Comprobación de tipos (`turbo run typecheck`)                |
| `pnpm test`               | Tests unitarios (`turbo run test`)                           |
| `pnpm test:int`           | Tests de integración, necesitan `DATABASE_URL`               |
| `pnpm build`              | Bundles: Worker (`wrangler --dry-run`) y app (`expo export`) |
| `pnpm boundaries`         | Comprueba las fronteras entre capas y módulos                |
| `pnpm contracts:generate` | Regenera el contrato OpenAPI y los tipos del cliente         |
| `pnpm format:check`       | Comprueba el formato con Prettier (`pnpm format` lo aplica)  |
