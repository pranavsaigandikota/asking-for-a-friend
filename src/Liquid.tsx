/** The pool behind the question box. While we look for people with the same problem, it pulls together. */
export function Liquid({ state }: { state: "rest" | "working" }) {
  return (
    <svg className={`liquid ${state}`} viewBox="0 0 360 200" aria-hidden="true">
      <defs>
        {/* Bigger than the picture, so a drop is never cut off at the edge. */}
        <filter id="goo" filterUnits="userSpaceOnUse" x="-90" y="-100" width="540" height="400">
          <feGaussianBlur in="SourceGraphic" stdDeviation="9" />
          <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 22 -9" />
        </filter>
        <linearGradient id="sheen" x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#4CC9FF" />
          <stop offset="0.45" stopColor="#2B8CFF" />
          <stop offset="1" stopColor="#7A3CFF" />
        </linearGradient>
      </defs>
      <g filter="url(#goo)" fill="url(#sheen)">
        {[34, 26, 30, 20, 16, 23].map((r, i) => (
          <circle key={i} className={`d${i}`} cx="180" cy="100" r={r} />
        ))}
      </g>
    </svg>
  );
}
