import { useEffect, useRef, useState } from 'react';
import { Viewer } from '@photo-sphere-viewer/core';
import '@photo-sphere-viewer/core/index.css';
import { assetUrl } from '../utils/format';

/** 360° equirectangular viewer: drag to rotate, scroll / buttons to zoom, fullscreen. */
export default function PanoramaViewer({ src, caption, isDemo }) {
  const container = useRef(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!src || !container.current) return undefined;
    setError(null);
    let viewer;
    // Created on the next tick: when React mounts an effect twice (StrictMode), the first mount is
    // cancelled before it starts a download, so no shared in-flight image request gets aborted.
    const timer = setTimeout(() => {
      try {
        viewer = new Viewer({
          container: container.current,
          panorama: assetUrl(src),
          caption,
          navbar: ['zoom', 'move', 'caption', 'fullscreen'],
          defaultZoomLvl: 30,
          mousewheelCtrlKey: false,
        });
        viewer.addEventListener('panorama-error', () => setError('Could not load this panorama image.'));
      } catch {
        setError('Your browser cannot display 360° panoramas (WebGL is required).');
      }
    }, 0);
    return () => {
      clearTimeout(timer);
      if (viewer) viewer.destroy();
    };
  }, [src, caption]);

  if (!src) return <div className="state">No 360° tour available for this room.</div>;
  return (
    <div className="panorama">
      {isDemo && <span className="badge demo panorama-label">DEMO PANORAMA · not a real hotel photo</span>}
      {error ? <div className="state error">{error}</div> : <div ref={container} style={{ width: '100%', height: '100%' }} />}
    </div>
  );
}
