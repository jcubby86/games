#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/9c7a9adeb62a5845a86ee5f52e6c3fb38213a38f73856b670b319b2584e088dc/contract';
import endContract from '../../snapshots/9c7a9adeb62a5845a86ee5f52e6c3fb38213a38f73856b670b319b2584e088dc/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';
import postgres from '@prisma/orm-postgres/runtime';
import { contractFromJson } from '@prisma/orm-postgres/static';

import { seedSuggestions } from './seed-suggestions.ts';

// A query builder over the end contract; it connects to nothing.
const { sql: db } = postgres({ contract: contractFromJson<End>(endContract) });

export default class M extends Migration<never, End> {
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createSchema({ schema: 'public' }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'Category',
        members: ['FEMALE_NAME', 'MALE_NAME', 'PAST_ACTION', 'PRESENT_ACTION', 'STATEMENT'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'GamePhase',
        members: ['JOIN', 'PLAY', 'READ', 'END'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'GameType',
        members: ['STORY', 'NAME'],
      }),
      this.createNativeEnumType({
        schema: 'public',
        typeName: 'SuggestionType',
        members: ['HUMAN', 'AI'],
      }),
      this.createTable({
        schema: 'public',
        table: 'Game',
        columns: [
          col('code', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('phase', '"GamePhase"', {
            notNull: true,
            default: lit('JOIN'),
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'GamePhase' } },
          }),
          col('type', '"GameType"', {
            notNull: true,
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'GameType' } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('uuid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'NameEntry',
        columns: [
          col('gameId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('name', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('normalized', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('order', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('playerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Player',
        columns: [
          col('color', 'text', {
            notNull: true,
            default: lit('#6c757d'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('gameId', 'int4', { codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('nickname', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('uuid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'StoryEntry',
        columns: [
          col('gameId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('playerId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('story', 'text', { codecRef: { codecId: 'pg/text@1' } }),
          col('values', 'text[]', { codecRef: { codecId: 'pg/text@1', many: true } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createTable({
        schema: 'public',
        table: 'Suggestion',
        columns: [
          col('category', '"Category"', {
            notNull: true,
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'Category' } },
          }),
          col('createdAt', 'timestamp(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('likes', 'int4', {
            notNull: true,
            default: lit(0),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('type', '"SuggestionType"', {
            notNull: true,
            default: lit('HUMAN'),
            codecRef: { codecId: 'pg/enum@1', typeParams: { typeName: 'SuggestionType' } },
          }),
          col('updatedAt', 'timestamp(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamp-date@1', typeParams: { precision: 3 } },
          }),
          col('uuid', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
          col('value', 'text', { notNull: true, codecRef: { codecId: 'pg/text@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Game',
        index: 'Game_code_idx',
        columns: ['code'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Game',
        index: 'Game_code_key',
        columns: ['code'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'Game',
        index: 'Game_uuid_idx',
        columns: ['uuid'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Game',
        index: 'Game_uuid_key',
        columns: ['uuid'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'NameEntry',
        index: 'NameEntry_gameId_idx',
        columns: ['gameId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'NameEntry',
        index: 'NameEntry_gameId_normalized_key',
        columns: ['gameId', 'normalized'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'NameEntry',
        index: 'NameEntry_gameId_playerId_key',
        columns: ['gameId', 'playerId'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'NameEntry',
        index: 'NameEntry_playerId_idx',
        columns: ['playerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Player',
        index: 'Player_gameId_idx',
        columns: ['gameId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Player',
        index: 'Player_gameId_nickname_key',
        columns: ['gameId', 'nickname'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'Player',
        index: 'Player_uuid_idx',
        columns: ['uuid'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Player',
        index: 'Player_uuid_key',
        columns: ['uuid'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'StoryEntry',
        index: 'StoryEntry_gameId_idx',
        columns: ['gameId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'StoryEntry',
        index: 'StoryEntry_gameId_playerId_key',
        columns: ['gameId', 'playerId'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'StoryEntry',
        index: 'StoryEntry_playerId_idx',
        columns: ['playerId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Suggestion',
        index: 'Suggestion_category_idx',
        columns: ['category'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Suggestion',
        index: 'Suggestion_category_type_idx',
        columns: ['category', 'type'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Suggestion',
        index: 'Suggestion_category_value_key',
        columns: ['category', 'value'],
        extras: { unique: true },
      }),
      this.createIndex({
        schema: 'public',
        table: 'Suggestion',
        index: 'Suggestion_uuid_key',
        columns: ['uuid'],
        extras: { unique: true },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'NameEntry',
        foreignKey: {
          name: 'NameEntry_gameId_fkey',
          columns: ['gameId'],
          references: { schema: 'public', table: 'Game', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'NameEntry',
        foreignKey: {
          name: 'NameEntry_playerId_fkey',
          columns: ['playerId'],
          references: { schema: 'public', table: 'Player', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Player',
        foreignKey: {
          name: 'Player_gameId_fkey',
          columns: ['gameId'],
          references: { schema: 'public', table: 'Game', columns: ['id'] },
          onDelete: 'setNull',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StoryEntry',
        foreignKey: {
          name: 'StoryEntry_gameId_fkey',
          columns: ['gameId'],
          references: { schema: 'public', table: 'Game', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'StoryEntry',
        foreignKey: {
          name: 'StoryEntry_playerId_fkey',
          columns: ['playerId'],
          references: { schema: 'public', table: 'Player', columns: ['id'] },
          onDelete: 'restrict',
          onUpdate: 'cascade',
        },
      }),
      // Seed the suggestions a new database starts with (what the Prisma 7
      // migration 20260819172152_seed_suggestions did). This baseline runs
      // only on an empty database, right after the tables above are
      // created, so the insert needs no check: an existing database is
      // signed at this migration's contract and never runs it.
      this.dataTransform(this.endContract, 'seed-suggestions', {
        run: () =>
          db.public.Suggestion.insert(
            seedSuggestions.map(({ category, value }) => ({ category, value })),
          ),
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
