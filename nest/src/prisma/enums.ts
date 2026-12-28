import postgresStatic from '@prisma/orm-postgres/static';

import { contract } from './db';

// Enum values read from the contract, with no database connection. Each is
// both a value (`GamePhase.PLAY`) and a type (`GamePhase`), like the enums the
// Prisma 7 client generated.
const enums = postgresStatic({ contract }).nativeEnums.public;

export const GamePhase = enums.GamePhase.members;
export type GamePhase = typeof enums.GamePhase.Value;

export const GameType = enums.GameType.members;
export type GameType = typeof enums.GameType.Value;

export const Category = enums.Category.members;
export type Category = typeof enums.Category.Value;

export const SuggestionType = enums.SuggestionType.members;
export type SuggestionType = typeof enums.SuggestionType.Value;
