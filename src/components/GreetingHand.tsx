import { useState, type CSSProperties } from 'react';

type GestureId = 'wave' | 'thumbsUp' | 'clap' | 'highFive' | 'victory' | 'fistBump';

interface GestureDef {
  id: GestureId;
  emoji: string;
  label: string;
  nextLabel: string;
  animClass: string;
  ring: boolean;
}

const GESTURES: GestureDef[] = [
  {
    id: 'wave',
    emoji: '👋',
    label: 'Waving hand',
    nextLabel: 'thumbs up',
    animClass: 'gradly-hand-wave',
    ring: false,
  },
  {
    id: 'thumbsUp',
    emoji: '👍',
    label: 'Thumbs up',
    nextLabel: 'clap',
    animClass: 'gradly-hand-thumbsUp',
    ring: false,
  },
  {
    id: 'clap',
    emoji: '👏',
    label: 'Clap',
    nextLabel: 'high five',
    animClass: 'gradly-hand-clap',
    ring: true,
  },
  {
    id: 'highFive',
    emoji: '🙌',
    label: 'High five',
    nextLabel: 'victory',
    animClass: 'gradly-hand-highFive',
    ring: true,
  },
  {
    id: 'victory',
    emoji: '✌️',
    label: 'Victory',
    nextLabel: 'fist bump',
    animClass: 'gradly-hand-victory',
    ring: false,
  },
  {
    id: 'fistBump',
    emoji: '👊',
    label: 'Fist bump',
    nextLabel: 'wave',
    animClass: 'gradly-hand-fistBump',
    ring: true,
  },
];

const PARTICLES: { px: string; py: string; colorClass: string; delay: string; size: string }[] = [
  { px: '-22px', py: '-16px', colorClass: 'bg-[#FF6A00]', delay: '0ms', size: 'w-1.5 h-1.5' },
  { px: '0px', py: '-24px', colorClass: 'bg-[#FF6A00]', delay: '25ms', size: 'w-1.5 h-1.5' },
  { px: '22px', py: '-14px', colorClass: 'bg-[#292723] dark:bg-[#F5F0E6]', delay: '15ms', size: 'w-1.5 h-1.5' },
  { px: '24px', py: '8px', colorClass: 'bg-[#FF6A00]/80', delay: '35ms', size: 'w-1 h-1' },
  { px: '-24px', py: '6px', colorClass: 'bg-[#292723]/75 dark:bg-[#F5F0E6]/80', delay: '30ms', size: 'w-1 h-1' },
  { px: '12px', py: '20px', colorClass: 'bg-[#FF6A00]', delay: '45ms', size: 'w-1 h-1' },
];

export function GreetingHand() {
  const [gestureIndex, setGestureIndex] = useState(0);
  const [playCount, setPlayCount] = useState(0);
  const [interacted, setInteracted] = useState(false);

  const current = GESTURES[gestureIndex];

  const handleTrigger = () => {
    setInteracted(true);
    setGestureIndex((prev) => (prev + 1) % GESTURES.length);
    setPlayCount((c) => c + 1);
  };

  return (
    <button
      type="button"
      onClick={handleTrigger}
      aria-label={`${current.label}. Click or press Enter for ${current.nextLabel}`}
      title={`Tap for ${current.nextLabel}`}
      className="relative inline-flex items-center justify-center align-middle w-10 h-10 -my-1 rounded-xl hover:bg-[#EAE2D3]/80 dark:hover:bg-[#24221E] active:scale-95 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-[#FF6A00] cursor-pointer select-none"
    >
      {interacted && current.ring && (
        <span
          key={`ring-${playCount}`}
          aria-hidden="true"
          className="gradly-burst-ring pointer-events-none absolute left-1/2 top-1/2 w-8 h-8 rounded-full border-2 border-[#FF6A00]/60"
        />
      )}

      {interacted && (
        <span key={`burst-${playCount}`} aria-hidden="true" className="pointer-events-none absolute inset-0">
          {PARTICLES.map((p, idx) => (
            <span
              key={idx}
              className={`gradly-particle absolute left-1/2 top-1/2 rounded-full ${p.size} ${p.colorClass}`}
              style={
                {
                  '--px': p.px,
                  '--py': p.py,
                  animationDelay: p.delay,
                } as CSSProperties
              }
            />
          ))}
        </span>
      )}

      <span
        key={`${current.id}-${playCount}`}
        aria-hidden="true"
        className={`inline-block text-[26px] leading-none ${current.animClass}`}
      >
        {current.emoji}
      </span>
    </button>
  );
}
