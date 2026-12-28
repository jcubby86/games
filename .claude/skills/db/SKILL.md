---
name: db
description: Change the Prisma schema, plan/apply migrations, re-emit the contract, or inspect data for the NestJS backend. Use whenever a model in nest/prisma/schema.prisma needs to change, or when asked to run migrations or open Prisma Studio.
---

# DB (Prisma 8)

Backend database access is Prisma 8 (`@prisma/orm-postgres`) + Postgres, configured in [nest/prisma.config.ts](../../../nest/prisma.config.ts). The schema is still the Prisma 7-format [nest/prisma/schema.prisma](../../../nest/prisma/schema.prisma), read as the contract through `prisma7Schema(...)`. Migrations: [nest/migrations/app/](../../../nest/migrations/app/). Requires `DATABASE_URL` in `nest/.env` pointing at a running Postgres instance.

For anything Prisma 8 specific (query API, migration commands, error codes), follow the synced `prisma-8` skill: it matches the installed version.

All commands below run from `nest/`.

## Changing the schema

1. Edit `prisma/schema.prisma`.
2. Re-emit the contract, which `src/prisma/contract.json` and `contract.d.ts` are built from:

   ```bash
   npx prisma contract emit
   ```

   Commit both files: there is no generate step, so CI and Docker use them as committed. Never edit them by hand.

3. Plan a migration from the database's signature to the new contract, then apply it locally:

   ```bash
   npx prisma migration plan --name <short_description>
   npx prisma db migrate
   ```

   Name it like the existing ones (`add_player_color`, `add_suggestion_type_and_likes`) — snake_case, describes the change. Review the planned `migration.ts` before applying.

4. Update any affected code: queries go through `PrismaService.orm.<Model>` ([nest/src/prisma.service.ts](../../../nest/src/prisma.service.ts)); row types live in [nest/src/prisma/models.ts](../../../nest/src/prisma/models.ts) and enums in [nest/src/prisma/enums.ts](../../../nest/src/prisma/enums.ts). Update DTOs in `shared/src` (`@games/shared`) if the shape returned to the frontend changed, and run `npm run build:shared` from the repo root afterward.

## Applying migrations

In Docker, [nest/docker-entrypoint.sh](../../../nest/docker-entrypoint.sh) runs `npx prisma db migrate` on container start, applying any pending migrations under `migrations/app/`. A database must be signed (`npx prisma db sign`) before Prisma 8 will migrate it; `npx prisma db verify` checks that it matches the contract.

Never reset or drop a database to get past a migration or signature error; see the `prisma-8` skill's migrations reference.

## Inspecting data

```bash
npm run prisma:studio
```

Opens Prisma Studio (a local GUI) against whatever `DATABASE_URL` points to — double-check it's not pointed at a shared/prod database before writing through it.

## Notes

- Never hand-edit migration packages under `migrations/app/` except where a planned `migration.ts` leaves a `placeholder(...)` to fill — if a migration is wrong, plan a new one that corrects it.
- The seeded suggestions a new database starts with are inserted by the `seed-suggestions` data transform at the end of the baseline ([nest/migrations/app/20261228T2307_baseline/migration.ts](../../../nest/migrations/app/20261228T2307_baseline/migration.ts), data in `seed-suggestions.ts`). It runs only when a fresh database is built; existing databases are signed at the baseline's contract and never run it. Running a migration's `migration.ts` with `node` re-emits `ops.json` with new seed uuids and timestamps, so don't re-run it once any database has applied it.
- Tests mock the ORM collections with [nest/test/orm-mock.ts](../../../nest/test/orm-mock.ts) (see `nest/src/**/*.spec.ts`) — no real database is needed to run `npm test`.
