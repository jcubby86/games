import { Injectable, OnModuleDestroy } from '@nestjs/common';

import { createDb, Db, Orm } from './prisma/db';

@Injectable()
export class PrismaService implements OnModuleDestroy {
  readonly db: Db = createDb(process.env.DATABASE_URL);

  /** The ORM collections of the `public` schema: `orm.Game`, `orm.Player`, … */
  get orm(): Orm {
    return this.db.orm.public;
  }

  async onModuleDestroy() {
    await this.db.close();
  }
}
