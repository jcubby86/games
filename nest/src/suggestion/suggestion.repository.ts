import { SuggestionDto } from '@games/shared';
import { Injectable } from '@nestjs/common';
import { and, or } from '@prisma/orm-postgres/orm-client';

import type { SuggestionProvider } from './suggestion.factory';
import { shuffle } from './suggestion.utils';
import { Category } from 'src/prisma/enums';
import { PrismaService } from 'src/prisma.service';

@Injectable()
export class SuggestionRepository implements SuggestionProvider {
  constructor(private readonly prisma: PrismaService) {}

  async getSuggestions(
    categories: Category[],
    quantity: number = 5,
    includeAi: boolean = true,
  ): Promise<SuggestionDto[]> {
    // Weighted random sample: rows with more likes tend to sort first.
    const suggestions = await this.prisma.orm.Suggestion.select(
      'value',
      'category',
      'uuid',
      'likes',
      'type',
    )
      .where((s) => s.category.in(categories))
      .where((s) =>
        includeAi
          ? or(s.type.eq('HUMAN'), and(s.type.eq('AI'), s.likes.neq(-1)))
          : s.type.eq('HUMAN'),
      )
      .orderBy((s, { fns }) =>
        fns.raw`POWER(random(), 1.0 / (${s.likes} + 1))`
          .returns('pg/float8@1')
          .desc(),
      )
      .limit(quantity)
      .all();

    const freshAiUuids = suggestions
      .filter((s) => s.type === 'AI' && s.likes === 0)
      .map((s) => s.uuid);

    if (freshAiUuids.length > 0) {
      await this.prisma.orm.Suggestion.where((s) =>
        s.uuid.in(freshAiUuids),
      ).updateAll({ likes: -1 });
    }

    return suggestions.map(({ value, category, uuid }) => ({
      value,
      category,
      uuid,
    }));
  }

  async getExamples(category: Category, count: number): Promise<string[]> {
    const suggestions = await this.prisma.orm.Suggestion.where({
      category,
      type: 'HUMAN',
    })
      .select('value')
      .all();
    return shuffle(suggestions.map((s) => s.value)).slice(0, count);
  }

  async countAiSuggestions(category: Category): Promise<number> {
    const { total } = await this.prisma.orm.Suggestion.where({
      category,
      type: 'AI',
      likes: 0,
    }).aggregate((a) => ({ total: a.count() }));
    return total;
  }

  async createAiSuggestions(category: Category, values: string[]) {
    if (values.length === 0) return;
    await this.prisma.orm.Suggestion.createAndCount(
      values.map((value) => ({ category, value, type: 'AI' as const })),
      { onConflict: 'skip' },
    );
  }

  async deleteUnlikedUsedAiSuggestions(before: Date): Promise<number> {
    return this.prisma.orm.Suggestion.where({ type: 'AI', likes: -1 })
      .where((s) => s.updatedAt.lt(before))
      .deleteAndCount();
  }

  async incrementLikes(uuid: string): Promise<SuggestionDto | undefined> {
    // Raw SQL so that a like leaves "updatedAt" alone, as it did before:
    // an ORM update would also set it.
    const { db } = this.prisma;
    const rows = await db.query(
      db.raw.sql`
        UPDATE "Suggestion"
        SET likes = CASE WHEN likes = -1 THEN 1 ELSE likes + 1 END
        WHERE uuid = ${uuid}
        RETURNING value, category::text AS category, uuid
      `
        .returnsRow({
          value: 'pg/text@1',
          category: 'pg/text@1',
          uuid: 'pg/text@1',
        })
        .build(),
    );
    const row = rows[0];
    return row && { ...row, category: row.category };
  }

  enabled() {
    return true;
  }
}
