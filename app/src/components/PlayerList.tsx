import { PlayerDto } from '@games/shared';
import { CSSProperties } from 'react';
import { Container, ListGroup } from 'react-bootstrap';

import { useAppContext } from '../contexts/AppContext';
import { useSocketContext } from '../contexts/SocketContext';

interface PlayerListProps {
  players?: PlayerDto[];
  showText?: boolean;
}

const PlayerList = ({ players, showText }: PlayerListProps) => {
  const { context } = useAppContext();
  const { pokeCounts, sendPoke } = useSocketContext();

  if (!players || players.length === 0) {
    return <></>;
  }

  return (
    <Container fluid>
      <ListGroup id="player-list">
        {players.map((p: PlayerDto) => {
          const isCurrentPlayer = p.uuid === context.player?.uuid;
          const pokeCount = pokeCounts[p.uuid] ?? 0;
          return (
            <ListGroup.Item
              action
              key={p.uuid}
              className="border d-flex justify-content-between align-items-center no-select"
              style={{ '--player-color': p.color } as CSSProperties}
              disabled={isCurrentPlayer}
              aria-disabled={isCurrentPlayer}
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isCurrentPlayer) {
                  sendPoke(p);
                }
              }}
            >
              {p.nickname}
              {isCurrentPlayer && (
                <span
                  className="badge rounded-pill text-white center-content"
                  style={{ backgroundColor: p.color }}
                >
                  You
                </span>
              )}
              {pokeCount > 0 && (
                <span
                  className="badge rounded-pill text-white center-content"
                  style={{ backgroundColor: p.color }}
                >
                  {pokeCount >= 99 ? '99+' : pokeCount}
                </span>
              )}
            </ListGroup.Item>
          );
        })}
      </ListGroup>
      {(players.length > 1 || showText) && (
        <p className="text-center my-3 text-muted">
          Try poking other players by clicking their names!
        </p>
      )}
    </Container>
  );
};

export default PlayerList;
