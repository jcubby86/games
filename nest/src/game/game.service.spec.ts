import { PLAYER_COLORS } from '@games/shared';
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { Test, TestingModule } from '@nestjs/testing';

import { mockOrm, ModelMock } from '../../test/orm-mock';
import { gameCodeLength } from './game.constants';
import { mapToGameDto, mapToPlayerDto } from './game.mappers';
import { GameService } from './game.service';
import { isPrismaUniqueError } from 'src/filters/prisma-exception.filter';
import { NameService } from 'src/name/name.service';
import { GamePhase, GameType } from 'src/prisma/enums';
import { Game, Player } from 'src/prisma/models';
import { PrismaService } from 'src/prisma.service';
import { StoryService } from 'src/story/story.service';

jest.mock('src/filters/prisma-exception.filter');

const mockIsPrismaUniqueError = isPrismaUniqueError as jest.Mock;

function makeGame(overrides: Partial<Game> = {}): Game {
  return {
    id: 1,
    uuid: 'game-uuid',
    code: 'ABCD',
    type: GameType.STORY,
    phase: GamePhase.JOIN,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

function makePlayer(overrides: Partial<Player> = {}): Player {
  return {
    id: 1,
    uuid: 'player-uuid',
    nickname: 'nick',
    color: '#e6194b',
    gameId: 1,
    createdAt: new Date(),
    updatedAt: new Date(),
    ...overrides,
  };
}

describe('GameService', () => {
  let service: GameService;
  let orm: Record<'Game' | 'Player', ModelMock>;
  let storyService: { getPlayer: jest.Mock };
  let nameService: { getPlayer: jest.Mock };
  let eventEmitter: { emit: jest.Mock };

  beforeEach(async () => {
    mockIsPrismaUniqueError.mockReturnValue(false);

    orm = mockOrm('Game', 'Player');
    storyService = { getPlayer: jest.fn() };
    nameService = { getPlayer: jest.fn() };
    eventEmitter = { emit: jest.fn() };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        GameService,
        { provide: PrismaService, useValue: { orm } },
        { provide: StoryService, useValue: storyService },
        { provide: NameService, useValue: nameService },
        { provide: EventEmitter2, useValue: eventEmitter },
      ],
    }).compile();

    service = module.get<GameService>(GameService);
  });

  describe('generateCode', () => {
    it('generates an uppercase alphabetic code of the configured length', () => {
      for (let i = 0; i < 20; i++) {
        const code = service.generateCode();
        expect(code).toHaveLength(gameCodeLength);
        expect(code).toMatch(/^[A-Z]+$/);
      }
    });
  });

  describe('pickPlayerColor', () => {
    it('excludes colors already used in the game', () => {
      const used = PLAYER_COLORS.slice(0, PLAYER_COLORS.length - 1);
      for (let i = 0; i < 20; i++) {
        expect(service.pickPlayerColor(used)).toBe(
          PLAYER_COLORS[PLAYER_COLORS.length - 1],
        );
      }
    });

    it('falls back to the full palette once every color is taken', () => {
      const color = service.pickPlayerColor([...PLAYER_COLORS]);
      expect(PLAYER_COLORS).toContain(color);
    });
  });

  describe('mapToGameDto', () => {
    it('maps game fields and omits players when not provided', () => {
      const game = makeGame();
      expect(mapToGameDto(game)).toEqual({
        type: game.type,
        code: game.code,
        uuid: game.uuid,
        phase: game.phase,
        players: undefined,
      });
    });
  });

  describe('mapToPlayerDto', () => {
    it('defaults canSubmit to false when omitted', () => {
      const player = makePlayer();
      expect(mapToPlayerDto(player)).toEqual({
        uuid: player.uuid,
        nickname: player.nickname,
        color: player.color,
        canSubmit: false,
        game: undefined,
        roles: undefined,
      });
    });
  });

  describe('createGame', () => {
    it('throws for an invalid game type', async () => {
      await expect(service.createGame('NOT_A_TYPE')).rejects.toThrow(
        BadRequestException,
      );
      expect(orm.Game.create).not.toHaveBeenCalled();
    });

    it('creates and returns the mapped game for a valid type', async () => {
      const game = makeGame({ type: GameType.NAME });
      orm.Game.create.mockResolvedValue(game);

      const result = await service.createGame('NAME');

      expect(orm.Game.create).toHaveBeenCalledWith({
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        code: expect.any(String),
        type: 'NAME',
      });
      expect(result).toEqual(mapToGameDto(game));
    });
  });

  describe('getGameByCode', () => {
    it('throws NotFoundException when no game matches', async () => {
      orm.Game.first.mockResolvedValue(null);
      await expect(service.getGameByCode('ABCD')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns the mapped game when found', async () => {
      const game = makeGame();
      orm.Game.first.mockResolvedValue(game);

      const result = await service.getGameByCode('ABCD');

      expect(result).toEqual(mapToGameDto(game));
    });
  });

  describe('getGame', () => {
    it('throws NotFoundException when no game matches', async () => {
      orm.Game.first.mockResolvedValue(null);
      await expect(service.getGame('game-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns the game with mapped players', async () => {
      const player = makePlayer();
      const game = { ...makeGame(), players: [player] };
      orm.Game.first.mockResolvedValue(game);

      const result = await service.getGame('game-uuid');

      expect(result.players).toEqual([mapToPlayerDto(player)]);
    });
  });

  describe('updateGame', () => {
    it('throws for an invalid phase', async () => {
      await expect(
        service.updateGame('game-uuid', 'NOT_A_PHASE'),
      ).rejects.toThrow(BadRequestException);
      expect(orm.Game.updateFirst).not.toHaveBeenCalled();
    });

    it('updates the phase and emits a game.updated event', async () => {
      const game = makeGame({ phase: GamePhase.PLAY });
      orm.Game.updateFirst.mockResolvedValue(game);

      const result = await service.updateGame('game-uuid', 'PLAY');

      expect(orm.Game.where).toHaveBeenCalledWith({ uuid: 'game-uuid' });
      expect(orm.Game.updateFirst).toHaveBeenCalledWith({ phase: 'PLAY' });
      expect(eventEmitter.emit).toHaveBeenCalledWith('game.updated', {
        game,
        action: 'phase.updated',
        player: null,
      });
      expect(result).toEqual(mapToGameDto(game));
    });
  });

  describe('addPlayer', () => {
    it('throws for an empty nickname', async () => {
      await expect(service.addPlayer('game-uuid', '  ')).rejects.toThrow(
        BadRequestException,
      );
      expect(orm.Game.first).not.toHaveBeenCalled();
    });

    it('throws NotFoundException when the game does not exist', async () => {
      orm.Game.first.mockResolvedValue(null);
      await expect(service.addPlayer('game-uuid', 'nick')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('throws when the game has already started', async () => {
      orm.Game.first.mockResolvedValue(makeGame({ phase: GamePhase.PLAY }));
      await expect(service.addPlayer('game-uuid', 'nick')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('creates the player, emits an event, and returns it via getPlayer', async () => {
      const game = { ...makeGame({ phase: GamePhase.JOIN }), players: [] };
      const player = makePlayer();
      orm.Game.first.mockResolvedValue(game);
      orm.Player.create.mockResolvedValue(player);
      const getPlayerSpy = jest.spyOn(service, 'getPlayer').mockResolvedValue({
        uuid: player.uuid,
        nickname: player.nickname,
        color: player.color,
      });

      const result = await service.addPlayer('game-uuid', 'NickName');

      expect(orm.Player.create).toHaveBeenCalledWith({
        nickname: 'nickname',
        // eslint-disable-next-line @typescript-eslint/no-unsafe-assignment
        color: expect.any(String),
        gameId: game.id,
      });
      expect(eventEmitter.emit).toHaveBeenCalledWith('game.updated', {
        game,
        player,
        action: 'player.joined',
      });
      expect(getPlayerSpy).toHaveBeenCalledWith(player.uuid);
      expect(result).toEqual({
        uuid: player.uuid,
        nickname: player.nickname,
        color: player.color,
      });
    });

    it('throws a friendly error when the nickname is already taken', async () => {
      orm.Game.first.mockResolvedValue({
        ...makeGame({ phase: GamePhase.JOIN }),
        players: [],
      });
      orm.Player.create.mockRejectedValue(new Error('unique violation'));
      mockIsPrismaUniqueError.mockReturnValue(true);

      await expect(service.addPlayer('game-uuid', 'nick')).rejects.toThrow(
        'Nickname already taken in this game',
      );
    });

    it('rethrows unrecognized errors', async () => {
      orm.Game.first.mockResolvedValue({
        ...makeGame({ phase: GamePhase.JOIN }),
        players: [],
      });
      const dbError = new Error('connection lost');
      orm.Player.create.mockRejectedValue(dbError);
      mockIsPrismaUniqueError.mockReturnValue(false);

      await expect(service.addPlayer('game-uuid', 'nick')).rejects.toBe(
        dbError,
      );
    });
  });

  describe('updatePlayer', () => {
    it('throws for an empty nickname', async () => {
      await expect(service.updatePlayer('player-uuid', '')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('updates the player, emits an event, and returns it via getPlayer', async () => {
      const game = makeGame();
      const player = { ...makePlayer(), game };
      orm.Player.updateFirst.mockResolvedValue(player);
      const getPlayerSpy = jest.spyOn(service, 'getPlayer').mockResolvedValue({
        uuid: player.uuid,
        nickname: player.nickname,
        color: player.color,
      });

      const result = await service.updatePlayer('player-uuid', 'NewNick');

      expect(orm.Player.where).toHaveBeenCalledWith({ uuid: 'player-uuid' });
      expect(orm.Player.include).toHaveBeenCalledWith('game');
      expect(orm.Player.updateFirst).toHaveBeenCalledWith({
        nickname: 'newnick',
      });
      expect(eventEmitter.emit).toHaveBeenCalledWith('game.updated', {
        game,
        player,
        action: 'player.updated',
      });
      expect(getPlayerSpy).toHaveBeenCalledWith(player.uuid);
      expect(result).toEqual({
        uuid: player.uuid,
        nickname: player.nickname,
        color: player.color,
      });
    });

    it('throws a friendly error when the nickname is already taken', async () => {
      orm.Player.updateFirst.mockRejectedValue(new Error('unique violation'));
      mockIsPrismaUniqueError.mockReturnValue(true);

      await expect(service.updatePlayer('player-uuid', 'nick')).rejects.toThrow(
        'Nickname already taken in this game',
      );
    });
  });

  describe('getPlayer', () => {
    it('throws NotFoundException when the player does not exist', async () => {
      orm.Player.first.mockResolvedValue(null);
      await expect(service.getPlayer('player-uuid')).rejects.toThrow(
        NotFoundException,
      );
    });

    it('returns a plain player dto when the player has no game', async () => {
      const player = { ...makePlayer(), game: null };
      orm.Player.first.mockResolvedValue(player);

      const result = await service.getPlayer('player-uuid');

      expect(result).toEqual(mapToPlayerDto(player));
      expect(nameService.getPlayer).not.toHaveBeenCalled();
      expect(storyService.getPlayer).not.toHaveBeenCalled();
    });

    it('assigns the host role to the first player in the game', async () => {
      const host = makePlayer({ id: 1, uuid: 'host-uuid' });
      const game = makeGame({ type: GameType.NAME });
      const player = { ...host, game: { ...game, players: [host] } };
      orm.Player.first.mockResolvedValue(player);
      nameService.getPlayer.mockResolvedValue({ uuid: host.uuid });

      await service.getPlayer('host-uuid');

      expect(nameService.getPlayer).toHaveBeenCalledWith(player, player.game, [
        'host',
      ]);
    });

    it('delegates to storyService for STORY games', async () => {
      const other = makePlayer({ id: 1, uuid: 'other-uuid' });
      const player = makePlayer({ id: 2, uuid: 'player-uuid' });
      const game = makeGame({ type: GameType.STORY });
      const withGame = {
        ...player,
        game: { ...game, players: [other, player] },
      };
      orm.Player.first.mockResolvedValue(withGame);
      storyService.getPlayer.mockResolvedValue({ uuid: player.uuid });

      await service.getPlayer('player-uuid');

      expect(storyService.getPlayer).toHaveBeenCalledWith(
        withGame,
        withGame.game,
        [],
      );
      expect(nameService.getPlayer).not.toHaveBeenCalled();
    });
  });

  describe('leaveGame', () => {
    it('leaves the current game, updates gameId, and emits an event', async () => {
      const game = makeGame();
      const player = { ...makePlayer(), game };
      orm.Player.first.mockResolvedValue(player);
      orm.Player.updateFirst.mockResolvedValue({ ...player, gameId: null });

      const result = await service.leaveGame('player-uuid');

      expect(orm.Player.where).toHaveBeenCalledWith({ id: player.id });
      expect(orm.Player.updateFirst).toHaveBeenCalledWith({ gameId: null });
      expect(eventEmitter.emit).toHaveBeenCalledWith('game.updated', {
        game,
        player,
        action: 'player.left',
      });
      expect(result).toEqual(mapToPlayerDto(player));
    });

    it('does nothing extra when the player is not in a game', async () => {
      const player = { ...makePlayer(), game: null };
      orm.Player.first.mockResolvedValue(player);

      const result = await service.leaveGame('player-uuid');

      expect(orm.Player.updateFirst).not.toHaveBeenCalled();
      expect(eventEmitter.emit).not.toHaveBeenCalled();
      expect(result).toEqual(mapToPlayerDto(player));
    });
  });
});
