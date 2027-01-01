import { GameDto, Message, PlayerDto, PokeMessageData } from '@games/shared';
import { useMutation } from '@tanstack/react-query';
import { useNavigate } from '@tanstack/react-router';
import {
  createContext,
  use,
  useEffect,
  useEffectEvent,
  useRef,
  useState,
} from 'react';
import { Socket, io } from 'socket.io-client';

import { showFloatingMessage } from '../components/FloatingMessagePortal';
import { usePlayerQuery } from '../hooks/usePlayerQuery';
import { postPlayer } from '../utils/apiClient';
import { useAppContext } from './AppContext';

const MAX_POKE_COUNT = 99;
const POKE_GROWTH = 0.01;
const MAX_POKE_SCALE = 2;

interface SocketContextType {
  emit: (event: string, message: Message<any>) => void;
  on: (event: string, callback: (message: Message<any>) => void) => void;
  off: (event: string, callback: (message: Message<any>) => void) => void;
  connected: boolean;
  /** Unreturned pokes by player uuid: up when they poke you, down when you poke back. */
  pokeCounts: Record<string, number>;
  sendPoke: (player: PlayerDto) => void;
}

const SocketContext = createContext<SocketContextType | null>(null);

export const SocketContextProvider = ({
  children,
}: {
  children: React.ReactElement;
}) => {
  const { context, dispatchContext } = useAppContext();
  const socketRef = useRef<Socket | null>(null);
  const [pokeCounts, setPokeCounts] = useState<Record<string, number>>({});
  const [connected, setConnected] = useState<boolean>(false);
  const navigate = useNavigate();
  const { invalidatePlayerQuery } = usePlayerQuery();

  const createPlayerMutation = useMutation({
    mutationFn: ({ game }: { game: GameDto }) =>
      postPlayer(game.uuid, context.player!.nickname),
    onSuccess: async (playerResponse) => {
      dispatchContext({
        type: 'save',
        game: playerResponse.data.game!,
        player: playerResponse.data,
        token: playerResponse.headers['x-auth-token'] as string,
      });
      const path = `/${playerResponse.data.game!.type.toLowerCase()}`;
      await navigate({ to: path as any });
    },
  });

  const handleConnect = useEffectEvent(() => {
    setConnected(true);
    return console.log('Connected to websocket server');
  });

  const handleConnectError = useEffectEvent((err: Error) => {
    setConnected(false);

    if (err.message === 'jwt expired') {
      dispatchContext({ type: 'clear' });
    }

    return console.log('Connection error: ', err.message);
  });

  const handleDisconnect = useEffectEvent(() => {
    setConnected(false);
    return console.log('Disconnected from websocket server');
  });

  const handleGameRecreated = useEffectEvent((message: Message<GameDto>) => {
    createPlayerMutation.mutate({ game: message.data });
  });

  const gameUpdated = useEffectEvent(() => {
    void invalidatePlayerQuery();
  });

  const handlePoke = useEffectEvent((message: Message<PokeMessageData>) => {
    const from = message.data.from!;
    const count = Math.min((pokeCounts[from.uuid] ?? 0) + 1, MAX_POKE_COUNT);
    setPokeCounts((prev) => ({
      ...prev,
      [from.uuid]: Math.min((prev[from.uuid] ?? 0) + 1, MAX_POKE_COUNT),
    }));

    showFloatingMessage({
      nickname: from.nickname,
      color: from.color,
      // Grows with each unreturned poke from the same player, up to a limit.
      scale: Math.min(1 + (count - 1) * POKE_GROWTH, MAX_POKE_SCALE),
    });
  });

  useEffect(() => {
    if (!context.token) {
      return;
    }

    socketRef.current = io({
      auth: {
        bearer: context.token,
      },
    });

    socketRef.current.on('connect', handleConnect);
    socketRef.current.on('connect_error', handleConnectError);
    socketRef.current.on('disconnect', handleDisconnect);
    socketRef.current.on('game.updated', gameUpdated);
    socketRef.current.on('game.recreated', handleGameRecreated);
    socketRef.current.on('poke', handlePoke);

    return () => {
      socketRef.current?.disconnect();
    };
  }, [context]);

  const emit: SocketContextType['emit'] = (event, message) => {
    socketRef.current?.emit(event, message);
  };

  const on: SocketContextType['on'] = (event, callback) => {
    socketRef.current?.on(event, callback);
  };

  const off: SocketContextType['off'] = (event, callback) => {
    socketRef.current?.off(event, callback);
  };

  const sendPoke: SocketContextType['sendPoke'] = (player) => {
    emit('poke', { data: { to: player } satisfies PokeMessageData });
    setPokeCounts((prev) => ({
      ...prev,
      [player.uuid]: Math.max((prev[player.uuid] ?? 0) - 1, 0),
    }));
  };

  return (
    <SocketContext
      value={{
        emit,
        on,
        off,
        connected,
        pokeCounts,
        sendPoke,
      }}
    >
      {children}
    </SocketContext>
  );
};

export const useSocketContext = () => {
  const socket = use(SocketContext);
  if (!socket) throw new Error('useSocket must be used inside SocketProvider');
  return socket;
};
