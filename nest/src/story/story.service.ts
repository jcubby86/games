import { Hint, PlayerDto, StoryEntryDto } from '@games/shared';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2, OnEvent } from '@nestjs/event-emitter';

import { hints } from './story.constants';
import { storyEntryMaxLength } from 'src/game/game.constants';
import { mapToGameDto, mapToPlayerDto } from 'src/game/game.mappers';
import type { GameUpdatedEvent } from 'src/game/game.service';
import { GamePhase, GameType } from 'src/prisma/enums';
import { Game, Player, StoryEntry } from 'src/prisma/models';
import { PrismaService } from 'src/prisma.service';

/**
 * The answers of a story entry. The `values` column is a Postgres `text[]`
 * that the schema leaves nullable, so its type allows nulls the app never
 * writes.
 */
function storyValues(entry: Pick<StoryEntry, 'values'>): string[] {
  return (entry.values ?? []).filter((v): v is string => v !== null);
}

interface StoryMapEntry {
  player: Player;
  entry?: StoryEntry;
  length: number;
  canSubmit: () => boolean;
}

@Injectable()
export class StoryService {
  private readonly logger = new Logger(StoryService.name);

  constructor(
    private prisma: PrismaService,
    private eventEmitter: EventEmitter2,
  ) {}

  static mapToStoryEntryDto(entry?: StoryEntry): StoryEntryDto {
    const values = entry ? storyValues(entry) : [];
    return {
      values,
      story: entry?.story || undefined,
      hint: hints[values.length],
    };
  }

  async addStoryEntry(
    playerUuid: string,
    value: string,
  ): Promise<StoryEntryDto> {
    if (!value || value.trim().length === 0) {
      throw new BadRequestException('Value cannot be empty');
    }

    const player = await this.prisma.orm.Player.where({ uuid: playerUuid })
      .include('game')
      .first();
    if (!player) {
      throw new NotFoundException('Player not found');
    } else if (player.game!.type !== GameType.STORY) {
      throw new BadRequestException('Game is not of type STORY');
    } else if (player.game!.phase !== GamePhase.PLAY) {
      throw new BadRequestException('Game is not in PLAY phase');
    } else if (!(await this.canSubmit(player, player.game!))) {
      throw new BadRequestException('Player cannot submit entry at this time');
    }

    const entry = await this.appendStoryValue(player.gameId!, player.id, value);

    this.eventEmitter.emit('story.updated', {
      game: player.game!,
      action: 'player.entry.submitted',
      player,
    } satisfies GameUpdatedEvent);

    const values = storyValues(entry);
    return {
      values,
      story: entry.story || undefined,
      hint: hints[values.length],
    };
  }

  /**
   * Appends `value` to the player's story entry, creating the entry on the
   * first answer, in one statement. The ORM's upsert takes plain values only,
   * so the append (`array_append`) is written as raw SQL.
   */
  private async appendStoryValue(
    gameId: number,
    playerId: number,
    value: string,
  ): Promise<StoryEntry> {
    const { db } = this.prisma;
    const [{ id }] = await db.query(
      db.raw.sql`
        INSERT INTO "StoryEntry" ("values", "gameId", "playerId")
        VALUES (ARRAY[${value}]::text[], ${gameId}, ${playerId})
        ON CONFLICT ("gameId", "playerId") DO UPDATE
        SET "values" = array_append(
          "StoryEntry"."values",
          ${value.substring(0, storyEntryMaxLength)}::text
        )
        RETURNING id
      `
        .returnsRow({ id: 'pg/int4@1' })
        .build(),
    );
    return (await this.prisma.orm.StoryEntry.first({ id }))!;
  }

  @OnEvent('story.updated')
  async handleStoryUpdatedEvent(event: GameUpdatedEvent) {
    const players = await this.prisma.orm.Player.where({
      gameId: event.game.id,
    })
      .include('storyEntries', (entries) =>
        entries.where({ gameId: event.game.id }).orderBy((e) => e.id.asc()),
      )
      .orderBy((p) => p.id.asc())
      .all();

    const playerMap = await this.getPlayerSubmissionMap(event.game);
    const entries = Array.from(playerMap.values());

    const allSubmitted = entries.every((entry) => entry.canSubmit());
    const minLength = Math.min(...entries.map((entry) => entry.length));

    if (allSubmitted && minLength >= hints.length) {
      this.logger.debug(
        `All story entries completed for game ${event.game.uuid}, generating stories. Transitioning to READ phase.`,
      );

      const stories = players.map((p) => p.storyEntries[0]);

      this.createStories(stories);
      await this.prisma.db.transaction(async (tx) => {
        for (const e of stories) {
          await tx.orm.public.StoryEntry.where({ id: e.id }).updateFirst({
            story: e.story,
          });
        }
      });

      await this.prisma.orm.Game.where({ id: event.game.id }).updateFirst({
        phase: GamePhase.READ,
      });

      this.eventEmitter.emit('game.updated', {
        game: event.game,
        action: 'phase.updated',
        player: null,
      } satisfies GameUpdatedEvent);
    } else if (allSubmitted) {
      this.eventEmitter.emit('game.updated', {
        game: event.game,
        action: 'player.entry.submitted',
        player: null,
      } satisfies GameUpdatedEvent);
    } else {
      this.eventEmitter.emit('game.updated', event);
    }
  }

  trimQuotes(s: string) {
    return s.replace(/^"+|"+$/g, '').trim();
  }

  /**
   * Removes a leading copy of the hint's prefix that the player typed
   * themselves (e.g. "so they ran away" for the "So they " hint). Only the
   * prefix's words have to match: punctuation and quotes between or after
   * them are optional, so "he said hi" and 'He said, "hi' both become "hi".
   */
  stripPrefix(s: string, prefix: string) {
    const words = prefix.match(/\w+/g);
    if (!words) return s;
    const pattern = `^${words.join('[\\s,]+')}\\b[\\s,:;"“”]*`;
    const stripped = s.replace(new RegExp(pattern, 'i'), '');
    return stripped.trim() || s;
  }

  endsWithPunctuation(s: string) {
    return /[.!?]$/.test(s);
  }

  /** Wraps one player's answer in its hint's prefix and suffix. */
  formatPart({ prefix, suffix }: Hint, rawValue: string) {
    const value = this.trimQuotes(this.stripPrefix(rawValue.trim(), prefix));
    // Don't double up on punctuation, e.g. 'He said, "Wow!."'
    const end = this.endsWithPunctuation(value)
      ? suffix.replace('.', '')
      : suffix;
    return prefix + value + end;
  }

  /**
   * Builds each story by taking the answer to each hint from a different
   * player, rotating through the entries from a random starting offset.
   */
  createStories(entries: StoryEntry[]) {
    const offset = Math.floor(Math.random() * entries.length);
    entries.forEach((entry, i) => {
      entry.story = hints
        .map((hint, j) => {
          const author = entries[(i + j + offset) % entries.length];
          return this.formatPart(hint, storyValues(author)[j]);
        })
        .join('');
    });
  }

  async canSubmit(player: Player, game: Game): Promise<boolean> {
    const playerMap = await this.getPlayerSubmissionMap(game);
    return playerMap.get(player.uuid)!.canSubmit();
  }

  private async getPlayerSubmissionMap(game: Game) {
    const gamePlayers = await this.prisma.orm.Player.where({ gameId: game.id })
      .include('storyEntries', (entries) =>
        entries.where({ gameId: game.id }).orderBy((e) => e.id.asc()),
      )
      .orderBy((p) => p.id.asc())
      .all();

    const playerMap = new Map<string, StoryMapEntry>();
    let minLength = -1;

    for (const gp of gamePlayers) {
      const entry = gp.storyEntries[0];
      const currentLength = entry ? storyValues(entry).length : 0;
      if (minLength === -1 || currentLength < minLength) {
        minLength = currentLength;
      }

      playerMap.set(gp.uuid, {
        player: gp,
        entry,
        length: currentLength,
        canSubmit: () =>
          game.phase === GamePhase.PLAY && currentLength <= minLength,
      });
    }

    return playerMap;
  }

  async getPlayer(
    player: Player,
    game: Game,
    roles?: string[],
  ): Promise<PlayerDto> {
    const playerMap = await this.getPlayerSubmissionMap(game);
    const entries = Array.from(playerMap.values());

    const response = mapToPlayerDto(
      player,
      playerMap.get(player.uuid)!.canSubmit(),
      mapToGameDto(
        game,
        entries.map((e) => mapToPlayerDto(e.player, e.canSubmit())),
      ),
      roles,
    );

    if (game.phase === GamePhase.PLAY) {
      const playerEntry = playerMap.get(player.uuid)!;
      response.entry = {
        values: playerEntry.entry ? storyValues(playerEntry.entry) : [],
        hint: hints[playerEntry.length],
      };
    } else if (game.phase === GamePhase.READ) {
      const playerEntry = playerMap.get(player.uuid)!;
      response.entry = {
        values: storyValues(playerEntry.entry!),
        story: playerEntry.entry!.story!,
      };
    }

    return response;
  }

  async getStoryArchives(uuid: string) {
    const entries = await this.prisma.orm.StoryEntry.where((e) =>
      e.game.some({ uuid }),
    )
      .include('player', (player) => player.select('uuid', 'nickname', 'color'))
      .orderBy((e) => e.id.asc())
      .all();

    return entries.map((entry) => ({
      player: {
        uuid: entry.player!.uuid,
        nickname: entry.player!.nickname,
        color: entry.player!.color,
      },
      story: entry.story ?? '',
    }));
  }
}
