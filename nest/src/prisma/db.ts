import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';

import type { Contract } from './contract';
import contractJson from './contract.json';

export const contract = contractFromJson<Contract>(contractJson);

export function createDb(url: string | undefined) {
  return postgres({ contract, url: url! });
}

export type Db = ReturnType<typeof createDb>;
export type Orm = Db['orm']['public'];
