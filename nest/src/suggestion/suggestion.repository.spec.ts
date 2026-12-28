import { Test, TestingModule } from '@nestjs/testing';

import { mockOrm, ModelMock } from '../../test/orm-mock';
import { SuggestionRepository } from './suggestion.repository';
import { Category } from 'src/prisma/enums';
import { PrismaService } from 'src/prisma.service';

describe('SuggestionRepository', () => {
  let repository: SuggestionRepository;
  let orm: Record<'Suggestion', ModelMock>;
  let db: { query: jest.Mock; raw: { sql: jest.Mock } };

  beforeEach(async () => {
    orm = mockOrm('Suggestion');
    orm.Suggestion.all.mockResolvedValue([]);
    orm.Suggestion.aggregate.mockResolvedValue({ total: 0 });
    orm.Suggestion.createAndCount.mockResolvedValue(0);
    orm.Suggestion.updateAll.mockResolvedValue([]);
    orm.Suggestion.deleteAndCount.mockResolvedValue(0);
    const plan = {};
    db = {
      query: jest.fn().mockResolvedValue([]),
      raw: {
        sql: jest.fn(() => ({ returnsRow: () => ({ build: () => plan }) })),
      },
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        SuggestionRepository,
        { provide: PrismaService, useValue: { orm, db } },
      ],
    }).compile();

    repository = module.get(SuggestionRepository);
  });

  it('draws a weighted random selection across categories', async () => {
    const rows = [
      {
        value: 'a',
        category: Category.STATEMENT,
        uuid: 'uuid-a',
        likes: 0,
        type: 'HUMAN',
      },
    ];
    orm.Suggestion.all.mockResolvedValue(rows);

    const result = await repository.getSuggestions(
      [Category.STATEMENT],
      3,
      true,
    );

    expect(result).toEqual([
      { value: 'a', category: Category.STATEMENT, uuid: 'uuid-a' },
    ]);
    expect(orm.Suggestion.all).toHaveBeenCalledTimes(1);
    // The first filter keeps the requested categories.
    const [categoryFilter] = orm.Suggestion.where.mock.calls[0] as [
      (s: { category: { in: jest.Mock } }) => unknown,
    ];
    const categoryIn = jest.fn();
    categoryFilter({ category: { in: categoryIn } });
    expect(categoryIn).toHaveBeenCalledWith([Category.STATEMENT]);
    // Ordered by the weighted random key, then limited to the quantity.
    const [order] = orm.Suggestion.orderBy.mock.calls[0] as [
      (s: { likes: unknown }, tools: { fns: { raw: jest.Mock } }) => unknown,
    ];
    const raw = jest.fn(() => ({
      returns: () => ({ desc: () => undefined }),
    }));
    order({ likes: 'likes' }, { fns: { raw } });
    const [strings] = raw.mock.calls[0] as unknown as [TemplateStringsArray];
    expect(strings.join('')).toContain('POWER(random()');
    expect(orm.Suggestion.limit).toHaveBeenCalledWith(3);
    expect(orm.Suggestion.updateAll).not.toHaveBeenCalled();
  });

  it('marks fresh AI suggestions as used once drawn, without touching liked or human ones', async () => {
    const rows = [
      {
        value: 'fresh',
        category: Category.STATEMENT,
        uuid: 'uuid-fresh',
        likes: 0,
        type: 'AI',
      },
      {
        value: 'liked',
        category: Category.STATEMENT,
        uuid: 'uuid-liked',
        likes: 3,
        type: 'AI',
      },
      {
        value: 'human',
        category: Category.STATEMENT,
        uuid: 'uuid-human',
        likes: 0,
        type: 'HUMAN',
      },
    ];
    orm.Suggestion.all.mockResolvedValue(rows);

    await repository.getSuggestions([Category.STATEMENT], 3);

    const [uuidFilter] = orm.Suggestion.where.mock.calls.at(-1) as [
      (s: { uuid: { in: jest.Mock } }) => unknown,
    ];
    const uuidIn = jest.fn();
    uuidFilter({ uuid: { in: uuidIn } });
    expect(uuidIn).toHaveBeenCalledWith(['uuid-fresh']);
    expect(orm.Suggestion.updateAll).toHaveBeenCalledWith({ likes: -1 });
  });

  it('only draws examples from human suggestions', async () => {
    orm.Suggestion.all.mockResolvedValue([{ value: 'a' }, { value: 'b' }]);

    await repository.getExamples(Category.STATEMENT, 2);

    expect(orm.Suggestion.where).toHaveBeenCalledWith({
      category: Category.STATEMENT,
      type: 'HUMAN',
    });
    expect(orm.Suggestion.select).toHaveBeenCalledWith('value');
  });

  it('counts only fresh (unused) AI suggestions for a category', async () => {
    orm.Suggestion.aggregate.mockResolvedValue({ total: 7 });

    const count = await repository.countAiSuggestions(Category.STATEMENT);

    expect(count).toBe(7);
    expect(orm.Suggestion.where).toHaveBeenCalledWith({
      category: Category.STATEMENT,
      type: 'AI',
      likes: 0,
    });
  });

  it('creates AI suggestions and skips duplicates', async () => {
    await repository.createAiSuggestions(Category.STATEMENT, ['a', 'b']);

    expect(orm.Suggestion.createAndCount).toHaveBeenCalledWith(
      [
        { category: Category.STATEMENT, value: 'a', type: 'AI' },
        { category: Category.STATEMENT, value: 'b', type: 'AI' },
      ],
      { onConflict: 'skip' },
    );
  });

  it('deletes unliked AI suggestions used before the given cutoff', async () => {
    orm.Suggestion.deleteAndCount.mockResolvedValue(4);
    const before = new Date('2026-01-01T00:00:00Z');

    const count = await repository.deleteUnlikedUsedAiSuggestions(before);

    expect(count).toBe(4);
    expect(orm.Suggestion.where).toHaveBeenCalledWith({
      type: 'AI',
      likes: -1,
    });
    const [updatedFilter] = orm.Suggestion.where.mock.calls[1] as [
      (s: { updatedAt: { lt: jest.Mock } }) => unknown,
    ];
    const lt = jest.fn();
    updatedFilter({ updatedAt: { lt } });
    expect(lt).toHaveBeenCalledWith(before);
  });

  it('increments likes for a suggestion by uuid', async () => {
    db.query.mockResolvedValue([
      { value: 'a', category: Category.STATEMENT, uuid: 'uuid-a' },
    ]);

    const result = await repository.incrementLikes('uuid-a');

    expect(result).toEqual({
      value: 'a',
      category: Category.STATEMENT,
      uuid: 'uuid-a',
    });
    const [strings, ...values] = db.raw.sql.mock.calls[0] as [
      TemplateStringsArray,
      ...unknown[],
    ];
    expect(strings.join('')).toContain(
      'CASE WHEN likes = -1 THEN 1 ELSE likes + 1 END',
    );
    expect(values).toEqual(['uuid-a']);
  });

  it('returns undefined when liking an unknown uuid', async () => {
    db.query.mockResolvedValue([]);

    const result = await repository.incrementLikes('unknown-uuid');

    expect(result).toBeUndefined();
  });
});
