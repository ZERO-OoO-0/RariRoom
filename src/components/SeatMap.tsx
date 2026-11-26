'use client';

import { useLayoutEffect, useRef, useState } from 'react';

import { seatLabel, type SeatOccupant } from '@/shared/protocol';
import Avatar from './Avatar';

export interface Bubble {
  id: string;
  userId: string;
  text: string;
  at: number;
}

interface Position {
  left: number;
  top: number;
}

export default function SeatMap({
  seats,
  meId,
  hostId,
  bubbles,
  rows,
  cols,
  canSit,
  onTake,
  onLeave,
}: {
  seats: SeatOccupant[];
  meId: string;
  hostId: string;
  bubbles: Bubble[];
  rows: number;
  cols: number;
  canSit: boolean;
  onTake: (seatId: number) => void;
  onLeave: () => void;
}) {
  const mapRef = useRef<HTMLDivElement>(null);
  const [positions, setPositions] = useState<Record<number, Position>>({});

  const seatOf = new Map(seats.map((seat) => [seat.userId, seat.seatId]));
  const occupantOf = new Map(seats.map((seat) => [seat.seatId, seat]));

  useLayoutEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    const measure = () => {
      const base = map.getBoundingClientRect();
      const next: Record<number, Position> = {};
      for (const bubble of bubbles) {
        const seatId = seatOf.get(bubble.userId);
        if (seatId === undefined) continue;
        const element = map.querySelector<HTMLElement>(`[data-seat="${seatId}"]`);
        if (!element) continue;
        const rect = element.getBoundingClientRect();
        next[seatId] = {
          left: rect.left - base.left + rect.width / 2,
          top: rect.top - base.top - 3,
        };
      }
      setPositions(next);
    };
    measure();
    const timer = setTimeout(measure, 120);
    window.addEventListener('resize', measure);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('resize', measure);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bubbles, seats, rows, cols]);

  return (
    <div className="seatmap" ref={mapRef}>
      <div className="seatmap__floor">
        {Array.from({ length: rows }, (_, row) => (
          <div className="seat-row" key={row}>
            <span className="seat-row__label">{String.fromCharCode(65 + row)}</span>
            {Array.from({ length: cols }, (_, col) => {
              const seatId = row * cols + col;
              const occupant = occupantOf.get(seatId);
              const mine = occupant?.userId === meId;
              const isHost = occupant?.userId === hostId;
              const label = seatLabel(seatId, cols);
              return (
                <button
                  type="button"
                  data-seat={seatId}
                  key={seatId}
                  className={[
                    'seat',
                    occupant ? 'seat--taken' : 'seat--empty',
                    mine ? 'seat--mine' : '',
                    isHost ? 'seat--host' : '',
                  ]
                    .filter(Boolean)
                    .join(' ')}
                  title={occupant ? occupant.username : label}
                  aria-label={occupant ? occupant.username : `空座 ${label}`}
                  disabled={!canSit && !mine}
                  onClick={() => {
                    if (occupant && occupant.userId === meId) onLeave();
                    else if (!occupant) onTake(seatId);
                  }}
                >
                  {occupant ? <Avatar name={occupant.username} src={occupant.avatarUrl} size={22} /> : null}
                  {isHost ? <span className="seat__crown" aria-hidden="true" /> : null}
                </button>
              );
            })}
          </div>
        ))}
      </div>

      <div className="seatmap__bubbles" aria-live="polite">
        {(() => {
          const stack = new Map<number, number>();
          return bubbles.map((bubble) => {
            const seatId = seatOf.get(bubble.userId);
            if (seatId === undefined) return null;
            const position = positions[seatId];
            if (!position) return null;
            const depth = stack.get(seatId) ?? 0;
            stack.set(seatId, depth + 1);
            return (
              <span
                key={bubble.id}
                className="bubble"
                style={{ left: position.left, top: position.top - depth * 30 }}
              >
                {bubble.text}
              </span>
            );
          });
        })()}
      </div>
    </div>
  );
}
