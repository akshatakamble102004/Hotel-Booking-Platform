import { useEffect, useState } from 'react';

const IMAGES = [
  'https://images.unsplash.com/photo-1566073771259-6a8506099945?w=1600&q=80',
  'https://images.unsplash.com/photo-1551882547-ff40c63fe5fa?w=1600&q=80',
  'https://images.unsplash.com/photo-1520250497591-112f2f40a3f4?w=1600&q=80',
  'https://images.unsplash.com/photo-1542314831-068cd1dbfeeb?w=1600&q=80',
  'https://images.unsplash.com/photo-1445019980597-93fa8acb246c?w=1600&q=80',
];

const INTERVAL = 6000;

export default function HeroCarousel() {
  const [current, setCurrent] = useState(0);
  const [loaded, setLoaded] = useState(new Set([0]));
  const reducedMotion = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  useEffect(() => {
    if (reducedMotion) return;
    const id = setInterval(() => setCurrent((c) => (c + 1) % IMAGES.length), INTERVAL);
    return () => clearInterval(id);
  }, [reducedMotion]);

  useEffect(() => {
    const next = (current + 1) % IMAGES.length;
    if (!loaded.has(next)) {
      const img = new Image();
      img.src = IMAGES[next];
      img.onload = () => setLoaded((s) => new Set(s).add(next));
    }
  }, [current, loaded]);

  return (
    <div className="hero-carousel" aria-hidden="true">
      {IMAGES.map((src, i) => (
        <div
          key={i}
          className={`hero-slide ${i === current ? 'active' : ''}`}
          style={{ backgroundImage: `url(${src})` }}
        />
      ))}
    </div>
  );
}
