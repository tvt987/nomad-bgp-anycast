import * as THREE from "three";

export interface WarTableSurfacePoint {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly u: number;
  readonly v: number;
  readonly nx: number;
  readonly ny: number;
  readonly nz: number;
}

/**
 * 110-deg Curved Panoramic NORAD Holographic Basalt-Glass Relief War-Table dimensions.
 * Concave amphitheater arc facing the hero camera at (0, ~6.4, ~13.8) so North America
 * wraps the left wing, Europe + Rogue AS64512 sit center-stage, and APAC wraps the right wing.
 */
export const WAR_TABLE_CONFIG = {
  arcSpanRad: (110 * Math.PI) / 180,
  centerZ: 10.6,
  innerRadius: 6.4,
  outerRadius: 13.0,
  deckBaseY: 1.55,
  northTiltLift: 0.72,
  reliefWidth: 512,
  reliefHeight: 512,
} as const;

// Monotonic cartographic piecewise breakpoints (lonDeg -> normalized u in [0, 1])
// Gently widens dense European peering corridor (LON/AMS/FRA/AS64512) and SEA (SIN/SGN)
// while preserving strict 1:1 continent alignment with the baked 512x512 relief texture.
const LON_BREAKPOINTS: readonly (readonly [number, number])[] = [
  [-155, 0.0],
  [-125, 0.08],
  [-75, 0.24],
  [-15, 0.36],
  [0, 0.425],
  [10, 0.515],
  [30, 0.615],
  [95, 0.755],
  [112, 0.84],
  [145, 0.945],
  [168, 1.0],
];

const LAT_BREAKPOINTS: readonly (readonly [number, number])[] = [
  [-45, 0.0],
  [0, 0.21],
  [13, 0.42],
  [36, 0.65],
  [54, 0.85],
  [72, 1.0],
];

function evalPiecewiseForward(
  val: number,
  table: readonly (readonly [number, number])[]
): number {
  if (val <= table[0][0]) return table[0][1];
  const last = table[table.length - 1];
  if (val >= last[0]) return last[1];
  for (let i = 0; i < table.length - 1; i++) {
    const [x0, y0] = table[i];
    const [x1, y1] = table[i + 1];
    if (val >= x0 && val <= x1) {
      const t = (val - x0) / (x1 - x0);
      return y0 + t * (y1 - y0);
    }
  }
  return last[1];
}

function evalPiecewiseInverse(
  u: number,
  table: readonly (readonly [number, number])[]
): number {
  if (u <= table[0][1]) return table[0][0];
  const last = table[table.length - 1];
  if (u >= last[1]) return last[0];
  for (let i = 0; i < table.length - 1; i++) {
    const [x0, y0] = table[i];
    const [x1, y1] = table[i + 1];
    if (u >= y0 && u <= y1) {
      const t = (u - y0) / (y1 - y0);
      return x0 + t * (x1 - x0);
    }
  }
  return last[0];
}

export function lonToTableU(lonDeg: number): number {
  return evalPiecewiseForward(lonDeg, LON_BREAKPOINTS);
}

export function latToTableV(latDeg: number): number {
  return evalPiecewiseForward(latDeg, LAT_BREAKPOINTS);
}

export function tableUToLon(u: number): number {
  return evalPiecewiseInverse(u, LON_BREAKPOINTS);
}

export function tableVToLat(v: number): number {
  return evalPiecewiseInverse(v, LAT_BREAKPOINTS);
}

/**
 * Maps normalized relief UV (u, v in [0, 1]) onto the 110-deg curved panoramic
 * war-table deck surface in Three.js world space, returning position + surface normal.
 */
export function uvToCurvedWarTable(
  u: number,
  v: number,
  elevationOffset = 0
): WarTableSurfacePoint {
  const { arcSpanRad, centerZ, innerRadius, outerRadius, deckBaseY, northTiltLift } =
    WAR_TABLE_CONFIG;
  const theta = (u - 0.5) * arcSpanRad;
  const radius = innerRadius + v * (outerRadius - innerRadius);
  const sinT = Math.sin(theta);
  const cosT = Math.cos(theta);

  // Subtle ergonomic crown along azimuth + gentle north tilt toward the viewer
  const tiltSlope = northTiltLift / (outerRadius - innerRadius);
  const y = deckBaseY + v * northTiltLift + elevationOffset;
  const x = radius * sinT;
  const z = centerZ - radius * cosT;

  // Analytic surface normal perpendicular to the tilted radial arc
  const nx = -sinT * tiltSlope;
  const ny = 1.0;
  const nz = cosT * tiltSlope;
  const invLen = 1 / Math.hypot(nx, ny, nz);

  return {
    x,
    y,
    z,
    u,
    v,
    nx: nx * invLen,
    ny: ny * invLen,
    nz: nz * invLen,
  };
}

export function latLonToWarTable(
  latDeg: number,
  lonDeg: number,
  elevationOffset = 0
): WarTableSurfacePoint {
  return uvToCurvedWarTable(lonToTableU(lonDeg), latToTableV(latDeg), elevationOffset);
}

/**
 * Builds the curved 110-deg panoramic sector mesh with normalized world-consistent UVs
 * for the holographic basalt-glass relief deck (or sub-table optical backplane).
 */
export function createCurvedWarTableGeometry(
  radialSegs = 40,
  arcSegs = 88,
  elevationOffset = 0,
  radialPadding = 0
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const cols = arcSegs + 1;
  const rows = radialSegs + 1;
  const positions = new Float32Array(cols * rows * 3);
  const normals = new Float32Array(cols * rows * 3);
  const uvs = new Float32Array(cols * rows * 2);
  const indices: number[] = [];

  const { arcSpanRad, centerZ, innerRadius, outerRadius, deckBaseY, northTiltLift } =
    WAR_TABLE_CONFIG;
  const rIn = innerRadius - radialPadding;
  const rOut = outerRadius + radialPadding;
  const tiltSlope = northTiltLift / (outerRadius - innerRadius);

  let ptr = 0;
  let uvPtr = 0;
  for (let rIdx = 0; rIdx < rows; rIdx++) {
    const v = rIdx / radialSegs;
    const radius = rIn + v * (rOut - rIn);
    const y = deckBaseY + v * northTiltLift + elevationOffset;

    for (let aIdx = 0; aIdx < cols; aIdx++) {
      const u = aIdx / arcSegs;
      const theta = (u - 0.5) * arcSpanRad;
      const sinT = Math.sin(theta);
      const cosT = Math.cos(theta);

      positions[ptr] = radius * sinT;
      positions[ptr + 1] = y;
      positions[ptr + 2] = centerZ - radius * cosT;

      const nx = -sinT * tiltSlope;
      const ny = 1.0;
      const nz = cosT * tiltSlope;
      const invLen = 1 / Math.hypot(nx, ny, nz);
      normals[ptr] = nx * invLen;
      normals[ptr + 1] = ny * invLen;
      normals[ptr + 2] = nz * invLen;
      ptr += 3;

      uvs[uvPtr] = u;
      uvs[uvPtr + 1] = v;
      uvPtr += 2;
    }
  }

  for (let rIdx = 0; rIdx < radialSegs; rIdx++) {
    for (let aIdx = 0; aIdx < arcSegs; aIdx++) {
      const a = rIdx * cols + aIdx;
      const b = a + 1;
      const c = (rIdx + 1) * cols + aIdx;
      const d = c + 1;
      indices.push(a, b, d, a, d, c);
    }
  }

  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("normal", new THREE.BufferAttribute(normals, 3));
  geo.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  return geo;
}

/**
 * Builds the thick chamfered basalt/titanium outer bezel rim around the curved 110-deg deck
 * with Rule 2 world-space consistent texel UVs on top, underside, and side aprons.
 */
export function createCurvedWarTableChassisGeometry(
  arcSegs = 80,
  thickness = 0.28,
  radialPadding = 0.26
): THREE.BufferGeometry {
  const geo = new THREE.BufferGeometry();
  const { arcSpanRad, centerZ, innerRadius, outerRadius, deckBaseY, northTiltLift } =
    WAR_TABLE_CONFIG;
  const rIn = innerRadius - radialPadding;
  const rOut = outerRadius + radialPadding;

  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];

  const pushQuad = (
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    u0: number,
    u1: number,
    v0: number,
    v1: number
  ) => {
    const base = positions.length / 3;
    positions.push(...p0, ...p1, ...p2, ...p3);
    uvs.push(u0, v0, u1, v0, u1, v1, u0, v1);
    indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };

  const pt = (r: number, theta: number, y: number): [number, number, number] => [
    r * Math.sin(theta),
    y,
    centerZ - r * Math.cos(theta),
  ];

  const yInTop = deckBaseY - 0.02;
  const yInBot = yInTop - thickness;
  const yOutTop = deckBaseY + northTiltLift - 0.02;
  const yOutBot = yOutTop - thickness;
  const bezelBand = 0.34;

  for (let i = 0; i < arcSegs; i++) {
    const u0 = i / arcSegs;
    const u1 = (i + 1) / arcSegs;
    const t0 = (u0 - 0.5) * arcSpanRad;
    const t1 = (u1 - 0.5) * arcSpanRad;

    // Front (south) outer skirt + top rim lip
    pushQuad(
      pt(rIn, t0, yInBot),
      pt(rIn, t1, yInBot),
      pt(rIn, t1, yInTop),
      pt(rIn, t0, yInTop),
      u0 * 6,
      u1 * 6,
      0,
      0.35
    );
    pushQuad(
      pt(rIn, t0, yInTop),
      pt(rIn, t1, yInTop),
      pt(rIn + bezelBand, t1, yInTop + 0.02),
      pt(rIn + bezelBand, t0, yInTop + 0.02),
      u0 * 6,
      u1 * 6,
      0,
      0.38
    );

    // Rear (north) outer skirt + top rim lip
    pushQuad(
      pt(rOut, t1, yOutBot),
      pt(rOut, t0, yOutBot),
      pt(rOut, t0, yOutTop),
      pt(rOut, t1, yOutTop),
      u0 * 9,
      u1 * 9,
      0,
      0.35
    );
    pushQuad(
      pt(rOut - bezelBand, t0, yOutTop + 0.02),
      pt(rOut - bezelBand, t1, yOutTop + 0.02),
      pt(rOut, t1, yOutTop),
      pt(rOut, t0, yOutTop),
      u0 * 9,
      u1 * 9,
      0,
      0.38
    );

    // Underside structural hull
    pushQuad(
      pt(rIn, t1, yInBot),
      pt(rIn, t0, yInBot),
      pt(rOut, t0, yOutBot),
      pt(rOut, t1, yOutBot),
      u0 * 7,
      u1 * 7,
      0,
      3.5
    );
  }

  // Left and Right radial end-cap aprons
  const tLeft = -0.5 * arcSpanRad;
  const tRight = 0.5 * arcSpanRad;
  pushQuad(
    pt(rOut, tLeft, yOutBot),
    pt(rIn, tLeft, yInBot),
    pt(rIn, tLeft, yInTop),
    pt(rOut, tLeft, yOutTop),
    0,
    3.5,
    0,
    0.35
  );
  pushQuad(
    pt(rIn, tRight, yInBot),
    pt(rOut, tRight, yOutBot),
    pt(rOut, tRight, yOutTop),
    pt(rIn, tRight, yInTop),
    0,
    3.5,
    0,
    0.35
  );

  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geo.setIndex(indices);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------------------
// Pre-Baked 512x512 Continental Bathymetry & Elevation DataTexture
// Rule 0.2: Baked ONCE at init -> ZERO per-pixel continent loops in GLSL!
// ---------------------------------------------------------------------------

interface ContinentPoly {
  readonly pts: readonly (readonly [number, number])[]; // [lon, lat]
  readonly minLon: number;
  readonly maxLon: number;
  readonly minLat: number;
  readonly maxLat: number;
}

function makePoly(pts: readonly (readonly [number, number])[]): ContinentPoly {
  let minLon = 999;
  let maxLon = -999;
  let minLat = 999;
  let maxLat = -999;
  for (const [lon, lat] of pts) {
    if (lon < minLon) minLon = lon;
    if (lon > maxLon) maxLon = lon;
    if (lat < minLat) minLat = lat;
    if (lat > maxLat) maxLat = lat;
  }
  return { pts, minLon, maxLon, minLat, maxLat };
}

const CONTINENT_POLYGONS: readonly ContinentPoly[] = [
  // North America + Central America
  makePoly([
    [-164, 62], [-152, 70], [-134, 69], [-112, 68], [-94, 64], [-80, 62],
    [-64, 58], [-55, 50], [-65, 44], [-71, 41], [-76, 36], [-80, 26],
    [-83, 25], [-86, 30], [-96, 28], [-97, 21], [-88, 16], [-82, 10],
    [-78, 8], [-86, 12], [-96, 16], [-106, 21], [-112, 29], [-118, 33],
    [-123, 39], [-125, 48], [-136, 56], [-150, 60],
  ]),
  // Greenland
  makePoly([
    [-52, 61], [-42, 60], [-24, 68], [-18, 76], [-36, 80], [-56, 74], [-54, 66],
  ]),
  // South America
  makePoly([
    [-78, 9], [-70, 11], [-60, 8], [-50, 1], [-36, -6], [-38, -16],
    [-46, -24], [-55, -34], [-65, -43], [-71, -50], [-75, -42],
    [-72, -24], [-78, -10], [-81, -2],
  ]),
  // UK & Ireland
  makePoly([
    [-6.5, 50.2], [1.8, 51.0], [1.6, 53.5], [-1.5, 55.8], [-3.2, 58.6],
    [-6.0, 57.5], [-5.8, 54.0], [-9.6, 52.0], [-7.8, 50.8],
  ]),
  // Continental Europe & Scandinavia
  makePoly([
    [-9.5, 37.0], [-5.5, 36.0], [2.5, 41.2], [5.5, 43.3], [12.5, 44.5],
    [16.2, 40.5], [22.5, 37.5], [27.5, 40.8], [30.5, 46.5], [39.0, 47.0],
    [45.0, 52.0], [44.0, 66.0], [31.0, 70.0], [20.0, 70.0], [10.0, 64.0],
    [5.0, 60.5], [10.5, 57.5], [8.5, 54.5], [4.5, 52.5], [1.5, 50.9],
    [-4.5, 48.2], [-2.0, 43.5], [-9.2, 43.0],
  ]),
  // Africa & Arabian Peninsula
  makePoly([
    [-17, 15], [-12, 28], [-6, 35], [10, 37], [25, 32], [33, 31],
    [35, 29], [43, 13], [51, 12], [44, 2], [40, -12], [33, -26],
    [22, -35], [16, -32], [12, -16], [9, 3], [-5, 5], [-15, 10],
  ]),
  // Arabian Peninsula + Middle East
  makePoly([
    [34, 31], [36, 36], [46, 38], [56, 26], [59, 22], [44, 13], [38, 22],
  ]),
  // Eurasia / Asia Mainland + India + Southeast Asia
  makePoly([
    [38, 46], [46, 40], [58, 37], [67, 25], [73, 19], [77, 8], [81, 15],
    [88, 22], [94, 19], [98, 14], [101, 2], [104.5, 1.2], [104.0, 9.5],
    [107.2, 10.6], [109.2, 13.5], [106.8, 20.8], [114.0, 22.4], [121.8, 31.2],
    [120.5, 38.0], [126.5, 35.0], [129.0, 38.5], [135.0, 44.0], [142.0, 53.0],
    [160.0, 61.0], [166.0, 67.0], [130.0, 72.0], [85.0, 72.0], [44.0, 67.0],
  ]),
  // Japan Archipelago
  makePoly([
    [130.0, 31.2], [134.5, 33.4], [140.5, 35.5], [141.8, 40.5],
    [145.0, 43.8], [141.0, 44.5], [139.0, 39.2], [135.5, 35.8], [130.8, 33.8],
  ]),
  // Indonesia / Sumatra / Java / Borneo / Philippines
  makePoly([
    [95.5, 5.4], [105.5, -5.8], [115.0, -8.2], [114.0, -6.4], [103.5, -1.5], [97.5, 3.8],
  ]),
  makePoly([
    [109.2, 1.5], [118.2, 5.2], [117.5, -3.5], [111.5, -3.2],
  ]),
  makePoly([
    [120.0, 14.5], [122.4, 18.2], [126.0, 7.2], [122.5, 7.0],
  ]),
  // Australia + New Zealand
  makePoly([
    [114, -22], [129, -14], [142, -11], [153, -26], [150, -37],
    [138, -36], [124, -34], [115, -34],
  ]),
  makePoly([
    [167, -45], [174, -36], [178, -38], [171, -46],
  ]),
];

function pointInPoly(lon: number, lat: number, poly: ContinentPoly): boolean {
  if (lon < poly.minLon || lon > poly.maxLon || lat < poly.minLat || lat > poly.maxLat) {
    return false;
  }
  const pts = poly.pts;
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0];
    const yi = pts[i][1];
    const xj = pts[j][0];
    const yj = pts[j][1];
    const intersect =
      yi > lat !== yj > lat && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-7) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function hash2(x: number, y: number): number {
  let h = (x * 374761393 + y * 668265263) | 0;
  h = ((h ^ (h >>> 13)) * 1274126177) | 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

function smoothNoise(x: number, y: number): number {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return a + (b - a) * ux + (c - a) * uy + (a - b - c + d) * ux * uy;
}

function fbm3Fast(x: number, y: number): number {
  return (
    smoothNoise(x, y) * 0.57 +
    smoothNoise(x * 2.07 + 13.1, y * 2.07 + 7.4) * 0.29 +
    smoothNoise(x * 4.19 - 5.3, y * 4.19 + 19.2) * 0.14
  );
}

const IXP_HOTSPOTS: readonly (readonly [number, number])[] = [
  [106.6297, 10.8231], // SGN
  [103.8198, 1.3521], // SIN
  [139.6503, 35.6762], // TYO
  [8.6821, 50.1109], // FRA
  [4.9041, 52.3676], // AMS
  [-0.1278, 51.5074], // LON
  [-77.4874, 39.0438], // IAD
  [-121.8863, 37.3382], // SJC
];

/**
 * Generates the pre-baked 512x512 RGBA continental bathymetry/elevation DataTexture ONCE at init:
 * - R: continental elevation relief (0 in ocean, 0.22..1.0 on land)
 * - G: razor-sharp coastal shoreline glow mask
 * - B: ocean bathymetry shelf contours & abyssal trenches
 * - A: metropolitan IXP peering cluster halo
 */
export function bakeWarTableReliefDataTexture(
  width: number = WAR_TABLE_CONFIG.reliefWidth,
  height: number = WAR_TABLE_CONFIG.reliefHeight
): THREE.DataTexture {
  const total = width * height;
  const landMask = new Uint8Array(total);
  const distToOcean = new Uint16Array(total);
  const distToLand = new Uint16Array(total);
  const INF = 2000;

  // Precompute inverse lon/lat per pixel axis
  const lons = new Float32Array(width);
  const lats = new Float32Array(height);
  for (let x = 0; x < width; x++) {
    lons[x] = tableUToLon((x + 0.5) / width);
  }
  for (let y = 0; y < height; y++) {
    lats[y] = tableVToLat((y + 0.5) / height);
  }

  for (let y = 0; y < height; y++) {
    const lat = lats[y];
    const rowOff = y * width;
    for (let x = 0; x < width; x++) {
      const lon = lons[x];
      let isLand = false;
      for (let p = 0; p < CONTINENT_POLYGONS.length; p++) {
        if (pointInPoly(lon, lat, CONTINENT_POLYGONS[p])) {
          isLand = true;
          break;
        }
      }
      const idx = rowOff + x;
      landMask[idx] = isLand ? 1 : 0;
      distToOcean[idx] = isLand ? INF : 0;
      distToLand[idx] = isLand ? 0 : INF;
    }
  }

  // O(N) 2-pass Chamfer Distance Transform for instant coastal shelf + coastline glow
  for (let y = 0; y < height; y++) {
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const idx = row + x;
      if (x > 0) {
        const a = distToOcean[idx - 1] + 2;
        if (a < distToOcean[idx]) distToOcean[idx] = a;
        const b = distToLand[idx - 1] + 2;
        if (b < distToLand[idx]) distToLand[idx] = b;
      }
      if (y > 0) {
        const up = idx - width;
        const a = distToOcean[up] + 2;
        if (a < distToOcean[idx]) distToOcean[idx] = a;
        const b = distToLand[up] + 2;
        if (b < distToLand[idx]) distToLand[idx] = b;
        if (x > 0) {
          const aDiag = distToOcean[up - 1] + 3;
          if (aDiag < distToOcean[idx]) distToOcean[idx] = aDiag;
          const bDiag = distToLand[up - 1] + 3;
          if (bDiag < distToLand[idx]) distToLand[idx] = bDiag;
        }
        if (x + 1 < width) {
          const aDiag2 = distToOcean[up + 1] + 3;
          if (aDiag2 < distToOcean[idx]) distToOcean[idx] = aDiag2;
          const bDiag2 = distToLand[up + 1] + 3;
          if (bDiag2 < distToLand[idx]) distToLand[idx] = bDiag2;
        }
      }
    }
  }

  for (let y = height - 1; y >= 0; y--) {
    const row = y * width;
    for (let x = width - 1; x >= 0; x--) {
      const idx = row + x;
      if (x + 1 < width) {
        const a = distToOcean[idx + 1] + 2;
        if (a < distToOcean[idx]) distToOcean[idx] = a;
        const b = distToLand[idx + 1] + 2;
        if (b < distToLand[idx]) distToLand[idx] = b;
      }
      if (y + 1 < height) {
        const dn = idx + width;
        const a = distToOcean[dn] + 2;
        if (a < distToOcean[idx]) distToOcean[idx] = a;
        const b = distToLand[dn] + 2;
        if (b < distToLand[idx]) distToLand[idx] = b;
        if (x + 1 < width) {
          const aDiag = distToOcean[dn + 1] + 3;
          if (aDiag < distToOcean[idx]) distToOcean[idx] = aDiag;
          const bDiag = distToLand[dn + 1] + 3;
          if (bDiag < distToLand[idx]) distToLand[idx] = bDiag;
        }
        if (x > 0) {
          const aDiag2 = distToOcean[dn - 1] + 3;
          if (aDiag2 < distToOcean[idx]) distToOcean[idx] = aDiag2;
          const bDiag2 = distToLand[dn - 1] + 3;
          if (bDiag2 < distToLand[idx]) distToLand[idx] = bDiag2;
        }
      }
    }
  }

  const hotspotsUv = IXP_HOTSPOTS.map(([lon, lat]) => [lonToTableU(lon), latToTableV(lat)]);
  const rgba = new Uint8Array(new ArrayBuffer(total * 4));

  for (let y = 0; y < height; y++) {
    const v = (y + 0.5) / height;
    const row = y * width;
    for (let x = 0; x < width; x++) {
      const u = (x + 0.5) / width;
      const idx = row + x;
      const isLand = landMask[idx] === 1;
      const dOcean = distToOcean[idx] * 0.5;
      const dLand = distToLand[idx] * 0.5;
      const n = fbm3Fast(u * 16.0, v * 10.0);
      const ridge = 1.0 - Math.abs(fbm3Fast(u * 26.0 + 4.1, v * 16.0 - 2.7) * 2.0 - 1.0);

      // R: Continental Elevation
      let elev = 0;
      if (isLand) {
        const interior = Math.min(1.0, dOcean / 18.0);
        elev = Math.min(1.0, 0.24 + interior * 0.42 + n * 0.22 + ridge * ridge * 0.24);
      }

      // G: Crisp Coastline Glow Hairline (peak directly along shoreline boundary)
      const edgeDist = isLand ? dOcean : dLand;
      const coastGlow = Math.exp(-edgeDist * edgeDist * 0.16);

      // B: Bathymetry Continental Shelf & Abyssal Contours
      let bathy = 0;
      if (!isLand) {
        const shelf = Math.exp(-dLand * 0.065);
        const contour = 0.5 + 0.5 * Math.sin(dLand * 0.42 + n * 3.1);
        bathy = Math.min(1.0, shelf * 0.68 + (0.14 + n * 0.18) * (0.65 + 0.35 * contour));
      } else {
        bathy = 0.15 + ridge * 0.25;
      }

      // A: IXP Metro Peering Density Halo
      let ixpGlow = 0;
      for (let h = 0; h < hotspotsUv.length; h++) {
        const du = u - hotspotsUv[h][0];
        const dv = v - hotspotsUv[h][1];
        const d2 = du * du + dv * dv;
        const pulse = Math.exp(-d2 / 0.0014);
        if (pulse > ixpGlow) ixpGlow = pulse;
      }

      const o = idx * 4;
      rgba[o] = Math.round(Math.min(1, Math.max(0, elev)) * 255);
      rgba[o + 1] = Math.round(Math.min(1, Math.max(0, coastGlow)) * 255);
      rgba[o + 2] = Math.round(Math.min(1, Math.max(0, bathy)) * 255);
      rgba[o + 3] = Math.round(Math.min(1, Math.max(0, ixpGlow)) * 255);
    }
  }

  const tex = new THREE.DataTexture(rgba, width, height, THREE.RGBAFormat, THREE.UnsignedByteType);
  tex.colorSpace = THREE.NoColorSpace;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}
