import { useId, useMemo } from 'react';
import { motion, useMotionValue, useTransform } from 'framer-motion';
import { useEffect, useState } from 'react';
import { sceneFor } from './crowd.js';

const STRIPES = Array.from({ length: 12 }, (_, i) => i);

const shapeNow = () => (typeof window !== 'undefined' && window.innerHeight > window.innerWidth * 1.05 ? 'tall' : 'wide');
/** 'tall' on phones held upright, otherwise 'wide'. */
function useShape() {
  const [shape, setShape] = useState(shapeNow);
  useEffect(() => {
    const on = () => setShape(shapeNow());
    window.addEventListener('resize', on);
    return () => window.removeEventListener('resize', on);
  }, []);
  return shape;
}

function Sky({ id, scene }) {
  const VIEW = scene.view;
  return (
    <svg className="stadium__svg" viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-sky`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--c-sky-top)" />
          <stop offset="1" stopColor="var(--c-sky-bottom)" />
        </linearGradient>
      </defs>
      <rect width={VIEW.w} height={VIEW.h} fill={`url(#${id}-sky)`} />
      {scene.stars.map((s) => (
        <circle key={s.id} className={`star star--${s.twinkle}`} cx={s.x} cy={s.y} r={s.r} fill="var(--c-cream)" />
      ))}
    </svg>
  );
}

function Stands({ id, scene }) {
  const VIEW = scene.view;
  const { inner, outer } = scene.rings;
  const ring = `M ${VIEW.cx - outer.rx} ${VIEW.cy} A ${outer.rx} ${outer.ry} 0 1 1 ${VIEW.cx + outer.rx} ${VIEW.cy} A ${outer.rx} ${outer.ry} 0 1 1 ${VIEW.cx - outer.rx} ${VIEW.cy} Z M ${VIEW.cx - inner.rx} ${VIEW.cy} A ${inner.rx} ${inner.ry} 0 1 0 ${VIEW.cx + inner.rx} ${VIEW.cy} A ${inner.rx} ${inner.ry} 0 1 0 ${VIEW.cx - inner.rx} ${VIEW.cy} Z`;
  return (
    <svg className="stadium__svg" viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-stand`} cx="50%" cy="67%" r="60%">
          <stop offset="0.45" stopColor="var(--c-stand-light)" />
          <stop offset="1" stopColor="var(--c-stand)" />
        </radialGradient>
      </defs>
      <path d={ring} fillRule="evenodd" fill={`url(#${id}-stand)`} stroke="var(--c-stand-light)" strokeWidth="2" />
      <g className="crowd">
        {scene.crowd.map((d) => (
          <circle key={d.id} className={`crowd__dot crowd__dot--${d.group} crowd__dot--${d.tone}`} cx={d.x} cy={d.y} r={d.r} />
        ))}
      </g>
    </svg>
  );
}

function Towers({ lit, id, scene }) {
  const VIEW = scene.view;
  const TOWERS = scene.towers;
  return (
    <svg className="stadium__svg" viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <radialGradient id={`${id}-glow`}>
          <stop offset="0" stopColor="var(--c-floodlight-core)" stopOpacity="0.95" />
          <stop offset="0.35" stopColor="var(--c-floodlight-core)" stopOpacity="0.35" />
          <stop offset="1" stopColor="var(--c-floodlight-core)" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${id}-beam`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--c-floodlight-core)" stopOpacity="0.5" />
          <stop offset="1" stopColor="var(--c-floodlight-core)" stopOpacity="0" />
        </linearGradient>
      </defs>
      {TOWERS.map((t, i) => {
        const on = lit > i;
        const top = t.base - t.height;
        const w = 62 * t.scale;
        const toX = VIEW.cx + (t.x < VIEW.cx ? -40 : 40);
        return (
          <g key={t.id} className={`tower${on ? ' tower--on' : ''}`}>
            <rect x={t.x - 3 * t.scale} y={top} width={6 * t.scale} height={t.height} fill="var(--c-stand-light)" />
            <rect x={t.x - w / 2} y={top - 26 * t.scale} width={w} height={34 * t.scale} rx="3" fill="var(--c-stand)" stroke="var(--c-stand-light)" />
            {[0, 1, 2].map((c) => [0, 1].map((rw) => (
              <circle key={`${c}${rw}`} className="tower__lamp" cx={t.x - w / 3 + (c * w) / 3} cy={top - 18 * t.scale + rw * 14 * t.scale} r={4.500 * t.scale} />
            )))}
            <circle className="tower__glow" cx={t.x} cy={top - 8 * t.scale} r={150 * t.scale} fill={`url(#${id}-glow)`} />
            <polygon className="tower__beam" points={`${t.x - 22 * t.scale},${top} ${t.x + 22 * t.scale},${top} ${toX + 150},${VIEW.cy + 90} ${toX - 150},${VIEW.cy + 90}`} fill={`url(#${id}-beam)`} />
          </g>
        );
      })}
    </svg>
  );
}

function Ground({ id, scene }) {
  const VIEW = scene.view;
  const { ground } = scene.rings;
  const pitch = scene.pitch;
  const stripeW = (ground.rx * 2) / STRIPES.length;
  return (
    <svg className="stadium__svg" viewBox={`0 0 ${VIEW.w} ${VIEW.h}`} preserveAspectRatio="xMidYMid slice" aria-hidden="true" focusable="false">
      <defs>
        <clipPath id={`${id}-oval`}>
          <ellipse cx={VIEW.cx} cy={VIEW.cy} rx={ground.rx} ry={ground.ry} />
        </clipPath>
      </defs>
      <ellipse cx={VIEW.cx} cy={VIEW.cy} rx={ground.rx} ry={ground.ry} fill="var(--c-ground-dark)" />
      <g clipPath={`url(#${id}-oval)`}>
        {STRIPES.map((i) => (
          <rect key={i} x={VIEW.cx - ground.rx + i * stripeW} y={VIEW.cy - ground.ry} width={stripeW} height={ground.ry * 2} fill={i % 2 ? 'var(--c-ground-stripe)' : 'var(--c-ground)'} />
        ))}
        <ellipse cx={VIEW.cx} cy={VIEW.cy} rx={ground.rx * 0.62} ry={ground.ry * 0.6} fill="none" stroke="var(--c-card-edge)" strokeWidth="1.500" strokeDasharray="5 6" />
      </g>
      <ellipse cx={VIEW.cx} cy={VIEW.cy} rx={ground.rx} ry={ground.ry} fill="none" stroke="var(--c-cream)" strokeOpacity="0.55" strokeWidth="2.500" strokeDasharray="10 8" />
      <polygon points={`${VIEW.cx - pitch.w},${VIEW.cy - pitch.h} ${VIEW.cx + pitch.w},${VIEW.cy - pitch.h} ${VIEW.cx + pitch.w + pitch.flare},${VIEW.cy + pitch.h} ${VIEW.cx - pitch.w - pitch.flare},${VIEW.cy + pitch.h}`} fill="var(--c-strip)" opacity="0.9" />
      {[-pitch.h, pitch.h].map((dy) => (
        <g key={dy} stroke="var(--c-cream)" strokeWidth="1.800">
          <line x1={VIEW.cx - 6} x2={VIEW.cx - 6} y1={VIEW.cy + dy - 8} y2={VIEW.cy + dy + 2} />
          <line x1={VIEW.cx} x2={VIEW.cx} y1={VIEW.cy + dy - 8} y2={VIEW.cy + dy + 2} />
          <line x1={VIEW.cx + 6} x2={VIEW.cx + 6} y1={VIEW.cy + dy - 8} y2={VIEW.cy + dy + 2} />
        </g>
      ))}
    </svg>
  );
}

/**
 * The stadium artwork as four stacked SVG layers (sky, stands with a flickering crowd, floodlight
 * towers, the oval ground and pitch) so they can zoom at different rates for parallax depth.
 *  progress  a framer-motion value 0..1 that zooms the layers (the opening drone shot), or undefined for no zoom
 *  lit       how many floodlight towers are on (0 to 4)
 *  still     no animation at all (a static picture)
 */
export function StadiumScene({ progress, lit = 4, still = false, className = '' }) {
  const id = useId().replace(/:/g, '');
  const shape = useShape();
  const scene = sceneFor(shape);
  const idle = useMotionValue(0);
  const p = progress ?? idle;
  const skyZ = useTransform(p, [0, 1], [1, 1.15]);
  const groundZ = useTransform(p, [0, 1], [1, 1.45]);
  const standsZ = useTransform(p, [0, 1], [1, 1.6]);
  const towersZ = useTransform(p, [0, 1], [1, 2.1]);
  const layer = (z) => (progress ? { scale: z } : undefined);
  const dark = useMemo(() => Math.max(0, 1 - lit / 4), [lit]);
  return (
    <div className={`stadium${still ? ' stadium--still' : ''} ${className}`} data-lit={lit} aria-hidden="true">
      <motion.div className="stadium__layer" style={layer(skyZ)}><Sky id={id} scene={scene} /></motion.div>
      <motion.div className="stadium__layer" style={layer(groundZ)}><Ground id={id} scene={scene} /></motion.div>
      <motion.div className="stadium__layer" style={layer(standsZ)}><Stands id={id} scene={scene} /></motion.div>
      <motion.div className="stadium__layer" style={layer(towersZ)}><Towers lit={lit} id={id} scene={scene} /></motion.div>
      <span className="stadium__shade" style={{ opacity: 0.02 + dark * 0.5 }} />
    </div>
  );
}
