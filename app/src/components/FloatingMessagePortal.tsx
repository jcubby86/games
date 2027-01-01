import { clsx } from 'clsx';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import Icon from './Icon';

// Size in em of a message at scale 1.
const BASE_FONT_SIZE = 0.75;

type Message = {
  id: number;
  duration?: number;
  sway?: number;
  scale?: number;
  nickname: string;
  color?: string;
  onFinish?: () => void;
};

const listeners: Array<(m: Message) => void> = [];
let idCounter = 0;

export function showFloatingMessage(opts: Omit<Message, 'id' | 'onFinish'>) {
  const id = ++idCounter;
  const msg: Message = { id, ...opts };
  listeners.forEach((l) => l(msg));
  return id;
}

function calculateSway(maxSway: number) {
  return Math.random() * (maxSway * 2) - maxSway;
}

// Far enough to clear the top of the screen from the off-screen start, with
// some randomness so messages rise at slightly different speeds.
function calculateRise(scale: number) {
  return -(window.innerHeight + 50 * scale + Math.random() * 150);
}

function FloatingMessage({
  duration = 5,
  sway = 150,
  scale = 1,
  nickname,
  color,
  onFinish,
}: Omit<Message, 'id'>) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const [visible, setVisible] = useState(true);
  const vxRef = useRef(calculateSway(sway));
  const vyRef = useRef(calculateRise(scale));

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    el.style.setProperty('--float-x', `${vxRef.current}px`);
    el.style.setProperty('--float-duration', `${duration}s`);
    el.style.setProperty('--float-distance', `${vyRef.current}px`);

    const inner = el.querySelector('.float-up-fade__inner');
    const handle = () => {
      setVisible(false);
      onFinish?.();
    };

    inner?.addEventListener('animationend', handle);
    return () => inner?.removeEventListener('animationend', handle);
  }, [duration, onFinish]);

  if (!visible) return null;

  return (
    <span ref={ref} className="float-up-fade">
      <span
        className={clsx(
          'float-up-fade__inner no-select border px-1 rounded-pill text-white',
          color ? '' : 'bg-danger-subtle border-danger-subtle',
        )}
        style={{
          fontSize: `${BASE_FONT_SIZE * scale}em`,
          ...(color && { backgroundColor: color, borderColor: color }),
        }}
      >
        {nickname} <Icon icon="hand-index-thumb" />
      </span>
    </span>
  );
}

export function FloatingMessagePortal() {
  const [messages, setMessages] = useState<Message[]>([]);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const listener = (m: Message) => setMessages((prev) => [...prev, m]);
    listeners.push(listener);
    return () => {
      listeners.splice(listeners.indexOf(listener), 1);
    };
  }, []);

  const remove = (id: number) =>
    setMessages((prev) => prev.filter((m) => m.id !== id));

  if (typeof document === 'undefined') return null;

  return createPortal(
    <div ref={containerRef} className="float-root" style={{}}>
      {messages.map((m) => (
        <div
          key={m.id}
          className="float-item"
          style={
            {
              '--float-start': `${40 * (m.scale ?? 1)}px`,
            } as React.CSSProperties
          }
        >
          <FloatingMessage
            onFinish={() => remove(m.id)}
            duration={m.duration}
            sway={m.sway}
            scale={m.scale}
            nickname={m.nickname}
            color={m.color}
          />
        </div>
      ))}
    </div>,
    document.body,
  );
}
