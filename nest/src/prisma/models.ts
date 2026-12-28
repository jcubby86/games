import type { Scalars } from '@prisma/orm-postgres/components/runtime';

import type { Models } from './contract';

// Rows without relations, the shape a default query returns.
export type Game = Scalars<Models.public_Game>;
export type Player = Scalars<Models.public_Player>;
export type NameEntry = Scalars<Models.public_NameEntry>;
export type StoryEntry = Scalars<Models.public_StoryEntry>;
export type Suggestion = Scalars<Models.public_Suggestion>;
