import { useEffect, useRef } from 'react';
import { Crown } from '../../ui/Crown';
import { sound } from '../../ui/sound';

/** Card-suit colours, plus gold: spades black-blue, hearts red, diamonds blue, clubs green. */
const COLOURS = ['#f3cf6e', '#ffe9a8', '#ff5a5f', '#5aa0ff', '#57d68d', '#ffffff'];
const LENGTH_MS = 4200;
const REDUCED_LENGTH_MS = 1800;

interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  colour: string;
  size: number;
}

interface Rocket {
  x: number;
  y: number;
  vy: number;
  burstAt: number;
  colour: string;
}

const reducedMotion = () =>
  typeof window !== 'undefined' &&
  window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true;

/**
 * Fireworks over the table for the game's winner, with their name under a crown.
 * Tap anywhere to skip. With "reduce motion" on, just the name glows for a moment.
 */
export function Fireworks({ title, onDone }: { title: string; onDone: () => void }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const done = useRef(onDone);
  useEffect(() => {
    done.current = onDone;
  }, [onDone]);

  useEffect(() => {
    const calm = reducedMotion();
    const finish = setTimeout(() => done.current(), calm ? REDUCED_LENGTH_MS : LENGTH_MS);
    const el = canvas.current;
    const ctx = el?.getContext('2d');
    if (calm || !el || !ctx) return () => clearTimeout(finish);

    const scale = Math.min(window.devicePixelRatio || 1, 2);
    const resize = () => {
      el.width = el.clientWidth * scale;
      el.height = el.clientHeight * scale;
    };
    resize();
    window.addEventListener('resize', resize);

    const rockets: Rocket[] = [];
    const particles: Particle[] = [];
    const start = performance.now();
    let launched = 0;
    let last = start;
    let frame = 0;

    const launch = () => {
      const w = el.width;
      const h = el.height;
      rockets.push({
        x: w * (0.15 + Math.random() * 0.7),
        y: h,
        vy: -h * (0.95 + Math.random() * 0.35),
        burstAt: h * (0.18 + Math.random() * 0.3),
        colour: COLOURS[Math.floor(Math.random() * COLOURS.length)] as string,
      });
    };

    const burst = (r: Rocket) => {
      const count = 70 + Math.floor(Math.random() * 30);
      const speed = el.height * (0.22 + Math.random() * 0.12);
      const second = COLOURS[Math.floor(Math.random() * COLOURS.length)] as string;
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + Math.random() * 0.1;
        const v = speed * (0.55 + Math.random() * 0.45);
        particles.push({
          x: r.x,
          y: r.y,
          vx: Math.cos(angle) * v,
          vy: Math.sin(angle) * v,
          life: 1,
          colour: i % 3 === 0 ? second : r.colour,
          size: (1.6 + Math.random() * 1.6) * scale,
        });
      }
      sound.firework();
    };

    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const elapsed = now - start;
      // Seven rockets over the first three seconds.
      while (launched < 7 && elapsed > launched * 430) {
        launch();
        launched++;
      }
      ctx.globalCompositeOperation = 'destination-out';
      ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
      ctx.fillRect(0, 0, el.width, el.height);
      ctx.globalCompositeOperation = 'lighter';

      for (let i = rockets.length - 1; i >= 0; i--) {
        const r = rockets[i] as Rocket;
        r.y += r.vy * dt;
        r.vy *= 0.985;
        ctx.fillStyle = r.colour;
        ctx.beginPath();
        ctx.arc(r.x, r.y, 2.2 * scale, 0, Math.PI * 2);
        ctx.fill();
        if (r.y <= r.burstAt) {
          burst(r);
          rockets.splice(i, 1);
        }
      }
      const gravity = el.height * 0.32;
      for (let i = particles.length - 1; i >= 0; i--) {
        const p = particles[i] as Particle;
        p.vx *= 0.97;
        p.vy = p.vy * 0.97 + gravity * dt;
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.life -= dt * 0.75;
        if (p.life <= 0) {
          particles.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.min(1, p.life * 1.4);
        ctx.fillStyle = p.colour;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);

    return () => {
      clearTimeout(finish);
      cancelAnimationFrame(frame);
      window.removeEventListener('resize', resize);
    };
  }, []);

  return (
    <div
      className="fireworks"
      role="button"
      tabIndex={0}
      aria-label={`${title}. Tap to continue.`}
      onClick={() => done.current()}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') done.current();
      }}
    >
      <canvas ref={canvas} className="fireworks-canvas" aria-hidden="true" />
      <div className="fireworks-title">
        <Crown className="fireworks-crown" />
        <p>{title}</p>
      </div>
    </div>
  );
}
