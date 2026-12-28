/**
 * A stand-in for one Prisma 8 ORM collection (`prisma.orm.<Model>`) in unit
 * tests. Builder methods (`where`, `include`, …) return the same mock, so any
 * chain works; terminals (`first`, `all`, `create`, …) are plain `jest.fn()`s
 * to stub and assert on.
 */
const BUILDERS = [
  'where',
  'include',
  'select',
  'orderBy',
  'limit',
  'with',
] as const;
const TERMINALS = [
  'first',
  'all',
  'create',
  'createAndCount',
  'updateFirst',
  'updateAll',
  'upsert',
  'deleteAndCount',
  'aggregate',
] as const;

export type ModelMock = Record<
  (typeof BUILDERS)[number] | (typeof TERMINALS)[number],
  jest.Mock
>;

export function mockModel(): ModelMock {
  const model = {} as ModelMock;
  for (const name of BUILDERS) {
    model[name] = jest.fn(() => model);
  }
  for (const name of TERMINALS) {
    model[name] = jest.fn();
  }
  return model;
}

export function mockOrm<K extends string>(
  ...models: K[]
): Record<K, ModelMock> {
  return Object.fromEntries(models.map((m) => [m, mockModel()])) as Record<
    K,
    ModelMock
  >;
}
