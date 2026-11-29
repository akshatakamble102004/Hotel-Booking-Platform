import { useRef } from 'react';

export default function HScrollSection({ children }) {
  const ref = useRef(null);
  const scroll = (dir) => {
    if (!ref.current) return;
    ref.current.scrollBy({ left: dir * 320, behavior: 'smooth' });
  };

  return (
    <div className="hscroll-wrap">
      <button type="button" className="hscroll-btn left" onClick={() => scroll(-1)} aria-label="Scroll left">&lsaquo;</button>
      <div className="hscroll" ref={ref}>{children}</div>
      <button type="button" className="hscroll-btn right" onClick={() => scroll(1)} aria-label="Scroll right">&rsaquo;</button>
    </div>
  );
}
