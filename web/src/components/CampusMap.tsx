import type { Block } from "@/lib/api";

interface Point {
  lat: number;
  lng: number;
}

/**
 * Offline campus schematic: plots every place from its coordinates, highlights where the
 * item was found and the security office to take it to, and draws the walk between them.
 * Works without any map service or internet connection.
 */
export function CampusMap({
  blocks,
  from,
  to,
  toLabel,
}: {
  blocks: Block[];
  from?: { location: Point; name: string } | null;
  to?: { location: Point; name: string } | null;
  toLabel?: string;
}) {
  const pts = blocks.map((b) => b.location);
  if (from) pts.push(from.location);
  if (to) pts.push(to.location);
  if (pts.length === 0) return null;

  const W = 640;
  const H = 400;
  const PAD = 48;
  const lats = pts.map((p) => p.lat);
  const lngs = pts.map((p) => p.lng);
  const [minLat, maxLat] = [Math.min(...lats), Math.max(...lats)];
  const [minLng, maxLng] = [Math.min(...lngs), Math.max(...lngs)];
  const cos = Math.cos((((minLat + maxLat) / 2) * Math.PI) / 180);
  const spanX = (maxLng - minLng) * cos || 1e-6;
  const spanY = maxLat - minLat || 1e-6;
  const scale = Math.min((W - PAD * 2) / spanX, (H - PAD * 2) / spanY);
  const offX = (W - spanX * scale) / 2;
  const offY = (H - spanY * scale) / 2;
  const project = (p: Point) => ({
    x: offX + (p.lng - minLng) * cos * scale,
    y: H - (offY + (p.lat - minLat) * scale),
  });

  const a = from ? project(from.location) : null;
  const b = to ? project(to.location) : null;
  const metres = from && to ? Math.round(distanceMetres(from.location, to.location)) : null;
  const minutes = metres != null ? Math.max(1, Math.round(metres / 80)) : null;

  return (
    <figure className="m-0">
      <div className="neu-inset overflow-hidden rounded-2xl">
        <svg viewBox={`0 0 ${W} ${H}`} className="block h-auto w-full" role="img" aria-label={`Campus map from ${from?.name ?? ""} to ${to?.name ?? ""}`}>
          <defs>
            <pattern id="grid" width="32" height="32" patternUnits="userSpaceOnUse">
              <path d="M32 0H0V32" fill="none" stroke="var(--line)" strokeWidth="1" />
            </pattern>
          </defs>
          <rect width={W} height={H} fill="url(#grid)" opacity="0.6" />
          {blocks.map((bl) => {
            const p = project(bl.location);
            return (
              <g key={bl._id}>
                <rect x={p.x - 7} y={p.y - 7} width="14" height="14" rx="4" fill="var(--card)" stroke="var(--muted)" strokeWidth="1.2" opacity="0.8" />
                <title>{bl.name}</title>
              </g>
            );
          })}
          {a && b && (
            <path
              d={`M${a.x},${a.y} Q${(a.x + b.x) / 2},${Math.min(a.y, b.y) - 50} ${b.x},${b.y}`}
              fill="none"
              stroke="var(--ink)"
              strokeWidth="3"
              strokeDasharray="2 9"
              strokeLinecap="round"
            />
          )}
          {a && (
            <g>
              <circle cx={a.x} cy={a.y} r="14" fill="var(--signal)" stroke="#16213e" strokeWidth="2.5" />
              <text x={a.x} y={a.y - 22} textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--ink)">
                {from?.name}
              </text>
            </g>
          )}
          {b && (
            <g>
              <rect x={b.x - 15} y={b.y - 15} width="30" height="30" rx="9" fill="#16213e" />
              <path d={`M${b.x - 7},${b.y - 2} l7,-7 l7,7 v8 h-14z`} fill="#ffc72c" />
              <text x={b.x} y={b.y + 34} textAnchor="middle" fontSize="15" fontWeight="700" fill="var(--ink)">
                {toLabel ?? to?.name}
              </text>
            </g>
          )}
        </svg>
      </div>
      {metres != null && (
        <figcaption className="mt-2 text-sm text-muted">
          About {metres < 1000 ? `${metres} m` : `${(metres / 1000).toFixed(1)} km`}, roughly {minutes} min on foot. Map positions are approximate.
        </figcaption>
      )}
    </figure>
  );
}

function distanceMetres(p: Point, q: Point) {
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(q.lat - p.lat);
  const dLng = toRad(q.lng - p.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(p.lat)) * Math.cos(toRad(q.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
