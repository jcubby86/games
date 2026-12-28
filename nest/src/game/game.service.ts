import {
  GameDto,
  PlayerDto,
  GameUpdatedMessageData,
  PLAYER_COLORS,
} from '@games/shared';
import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';

import { gameCodeLength, nicknameMaxLength } from './game.constants';
import { mapToGameDto, mapToPlayerDto } from './game.mappers';
import { isPrismaUniqueError } from 'src/filters/prisma-exception.filter';
import { NameService } from 'src/name/name.service';
import { GamePhase, GameType } from 'src/prisma/enums';
import { Game, Player } from 'src/prisma/models';
import { PrismaService } from 'src/prisma.service';
import { StoryService } from 'src/story/story.service';

export interface GameUpdatedEvent {
  game: Game;
  player: Player | null;
  action: GameUpdatedMessageData['action'];
}

@Injectable()
export class GameService {
  private readonly logger = new Logger(GameService.name);

  constructor(
    private prisma: PrismaService,
    private storyService: StoryService,
    private nameService: NameService,
    private eventEmitter: EventEmitter2,
  ) {}

  generateCode(): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    let code = '';
    for (let i = 0; i < gameCodeLength; i++) {
      code += alphabet[Math.floor(Math.random() * alphabet.length)];
    }
    return code;
  }

  pickPlayerColor(usedColors: string[]): string {
    const availableColors = PLAYER_COLORS.filter(
      (color) => !usedColors.includes(color),
    );
    const pool = availableColors.length > 0 ? availableColors : PLAYER_COLORS;
    return pool[Math.floor(Math.random() * pool.length)];
  }

  async createGame(type: string): Promise<GameDto> {
    if (!Object.values(GameType).includes(type as GameType)) {
      throw new BadRequestException('Invalid Game Type');
    }

    const game = await this.prisma.orm.Game.create({
      code: this.generateCode(),
      type: type as GameType,
    });

    return mapToGameDto(game);
  }

  async getGameByCode(code: string): Promise<GameDto> {
    const game = await this.prisma.orm.Game.where({ code }).first();
    if (!game) {
      throw new NotFoundException('Game not found');
    }
    return mapToGameDto(game);
  }

  async getGame(uuid: string): Promise<GameDto> {
    const game = await this.prisma.orm.Game.where({ uuid })
      .include('players', (players) => players.orderBy((p) => p.id.asc()))
      .first();
    if (!game) {
      throw new NotFoundException('Game not found');
    }
    return mapToGameDto(
      game,
      game.players.map((p) => mapToPlayerDto(p)),
    );
  }

  async updateGame(uuid: string, phase: string): Promise<GameDto> {
    if (!Object.values(GamePhase).includes(phase as GamePhase)) {
      throw new BadRequestException('Invalid Game Phase');
    }
    const game = await this.prisma.orm.Game.where({ uuid }).updateFirst({
      phase: phase as GamePhase,
    });
    if (!game) {
      throw new NotFoundException('Game not found');
    }

    this.eventEmitter.emit('game.updated', {
      game,
      action: 'phase.updated',
      player: null,
    } satisfies GameUpdatedEvent);

    return mapToGameDto(game);
  }

  async addPlayer(gameUuid: string, nickname: string): Promise<PlayerDto> {
    if (!nickname || nickname.trim().length === 0) {
      throw new BadRequestException('Nickname cannot be empty');
    }

    const game = await this.prisma.orm.Game.where({ uuid: gameUuid })
      .include('players', (players) => players.select('color'))
      .first();
    if (!game) {
      throw new NotFoundException('Game not found');
    } else if (game.phase !== GamePhase.JOIN) {
      throw new BadRequestException(
        'Cannot join a game that has already started',
      );
    }

    try {
      const player = await this.prisma.orm.Player.create({
        nickname: nickname.toLowerCase().substring(0, nicknameMaxLength),
        color: this.pickPlayerColor(game.players.map((p) => p.color)),
        gameId: game.id,
      });

      this.eventEmitter.emit('game.updated', {
        game,
        player,
        action: 'player.joined',
      } satisfies GameUpdatedEvent);

      return this.getPlayer(player.uuid);
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        throw new BadRequestException('Nickname already taken in this game');
      }
      throw error;
    }
  }

  async updatePlayer(uuid: string, nickname: string): Promise<PlayerDto> {
    if (!nickname || nickname.trim().length === 0) {
      throw new BadRequestException('Nickname cannot be empty');
    }

    try {
      const player = await this.prisma.orm.Player.where({ uuid })
        .include('game')
        .updateFirst({
          nickname: nickname.toLowerCase().substring(0, nicknameMaxLength),
        });
      if (!player) {
        throw new NotFoundException('Player not found');
      }

      this.eventEmitter.emit('game.updated', {
        game: player.game!,
        player,
        action: 'player.updated',
      } satisfies GameUpdatedEvent);

      return this.getPlayer(player.uuid);
    } catch (error) {
      if (isPrismaUniqueError(error)) {
        throw new BadRequestException('Nickname already taken in this game');
      }
      throw error;
    }
  }

  async getPlayer(uuid: string): Promise<PlayerDto> {
    const player = await this.prisma.orm.Player.where({ uuid })
      .include('game', (game) =>
        game.include('players', (players) =>
          players.select('id', 'uuid', 'nickname').orderBy((p) => p.id.asc()),
        ),
      )
      .first();
    if (!player) {
      throw new NotFoundException('Player not found');
    } else if (!player.game) {
      return mapToPlayerDto(player);
    }

    const roles: string[] = [];
    if (player.game.players[0].id === player.id) {
      roles.push('host');
    }

    switch (player.game.type) {
      case GameType.NAME:
        return this.nameService.getPlayer(player, player.game, roles);
      case GameType.STORY:
        return this.storyService.getPlayer(player, player.game, roles);
    }
  }

  async leaveGame(playerUuid: string): Promise<PlayerDto> {
    const player = await this.prisma.orm.Player.where({ uuid: playerUuid })
      .include('game')
      .first();

    if (!player) {
      throw new NotFoundException('Player not found');
    } else if (player.game) {
      await this.prisma.orm.Player.where({ id: player.id }).updateFirst({
        gameId: null,
      });

      this.eventEmitter.emit('game.updated', {
        game: player.game,
        player,
        action: 'player.left',
      } satisfies GameUpdatedEvent);

      player.game = null;
    }

    return mapToPlayerDto(player);
  }
}
