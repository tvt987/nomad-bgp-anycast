import { describe, expect, it } from "vitest";
import { GLOBAL_POPS, DEFAULT_ROGUE_AS } from "../topology";
import { TRANSLATIONS } from "../../i18n/translations";
import {
  bakeWarTableReliefDataTexture,
  createCurvedWarTableChassisGeometry,
  createCurvedWarTableGeometry,
  latLonToWarTable,
  latToTableV,
  lonToTableU,
  tableUToLon,
  tableVToLat,
  uvToCurvedWarTable,
  WAR_TABLE_CONFIG,
} from "../../graphics/warTableReliefTexture";
import {
  clampDeltaTime,
  dampFactor,
  dampValue,
  detectRenderTier,
  UnifiedFpsTracker,
} from "../../graphics/studioStageRuntime";
import {
  createNocAmbientDomeMaterial,
  createPacketStreamBusMaterial,
  createSectionCutawayMaterial,
  createVolumetricFieldMaterial,
  createWarTableReliefMaterial,
} from "../../graphics/warTableShaders";

describe("Curved 110-deg NORAD War-Table Geometry & Pre-Baked Relief Invariants", () => {
  it("enforces exact 110-degree panoramic arc span and 512x512 relief resolution", () => {
    expect(Math.round((WAR_TABLE_CONFIG.arcSpanRad * 180) / Math.PI)).toBe(110);
    expect(WAR_TABLE_CONFIG.reliefWidth).toBe(512);
    expect(WAR_TABLE_CONFIG.reliefHeight).toBe(512);
  });

  it("maintains strict monotonic bijection between lon/lat and war-table UV coordinates", () => {
    const sampleLons = [-150, -121.8, -77.4, -0.1, 4.9, 8.7, 28.8, 103.8, 106.6, 139.6, 160];
    let prevU = -1;
    for (const lon of sampleLons) {
      const u = lonToTableU(lon);
      expect(u).toBeGreaterThan(prevU);
      expect(tableUToLon(u)).toBeCloseTo(lon, 4);
      prevU = u;
    }

    const sampleLats = [-40, 1.35, 10.82, 35.67, 47.01, 51.5, 68];
    let prevV = -1;
    for (const lat of sampleLats) {
      const v = latToTableV(lat);
      expect(v).toBeGreaterThan(prevV);
      expect(tableVToLat(v)).toBeCloseTo(lat, 4);
      prevV = v;
    }
  });

  it("maps all 8 Tier-1 IXP monoliths + Rogue AS64512 onto the curved deck with zero tower collision", () => {
    const hubs = [
      ...GLOBAL_POPS.map((p) => ({ code: p.code, lat: p.latitude, lon: p.longitude })),
      { code: "AS64512", lat: DEFAULT_ROGUE_AS.latitude, lon: DEFAULT_ROGUE_AS.longitude },
    ];
    const pts = hubs.map((h) => ({ code: h.code, p: latLonToWarTable(h.lat, h.lon) }));

    for (let i = 0; i < pts.length; i++) {
      expect(Number.isFinite(pts[i].p.x)).toBe(true);
      expect(Number.isFinite(pts[i].p.y)).toBe(true);
      expect(Number.isFinite(pts[i].p.z)).toBe(true);
      expect(pts[i].p.ny).toBeGreaterThan(0.9);
      for (let j = i + 1; j < pts.length; j++) {
        const d = Math.hypot(
          pts[i].p.x - pts[j].p.x,
          pts[i].p.y - pts[j].p.y,
          pts[i].p.z - pts[j].p.z
        );
        expect(d, `Separation between ${pts[i].code} and ${pts[j].code}`).toBeGreaterThan(0.75);
      }
    }
  });

  it("produces unit-length normals across the curved panoramic surface", () => {
    const p = uvToCurvedWarTable(0.25, 0.75);
    const len = Math.hypot(p.nx, p.ny, p.nz);
    expect(len).toBeCloseTo(1.0, 5);
  });

  it("builds valid indexed curved deck and chamfered chassis BufferGeometries", () => {
    const deck = createCurvedWarTableGeometry(20, 40);
    expect(deck.attributes.position.count).toBe(21 * 41);
    expect(deck.index?.count).toBe(20 * 40 * 6);
    deck.dispose();

    const chassis = createCurvedWarTableChassisGeometry(32);
    expect(chassis.attributes.position.count).toBeGreaterThan(200);
    expect(chassis.index?.count).toBeGreaterThan(300);
    chassis.dispose();
  });

  it("bakes continental land, coastline glow, bathymetry & IXP halos into DataTexture ONCE", () => {
    const tex = bakeWarTableReliefDataTexture(128, 128);
    expect(tex.image.width).toBe(128);
    expect(tex.image.height).toBe(128);
    const data = tex.image.data as Uint8Array;
    let landPixels = 0;
    let oceanPixels = 0;
    let coastPixels = 0;
    let ixpPixels = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i] > 25) landPixels++;
      else oceanPixels++;
      if (data[i + 1] > 140) coastPixels++;
      if (data[i + 3] > 120) ixpPixels++;
    }
    expect(landPixels).toBeGreaterThan(1500);
    expect(oceanPixels).toBeGreaterThan(5000);
    expect(coastPixels).toBeGreaterThan(300);
    expect(ixpPixels).toBeGreaterThan(20);
    tex.dispose();
  });

  it("registers >= 5 distinct custom GLSL shaders tagged for live telemetry inspection", () => {
    const tex = bakeWarTableReliefDataTexture(32, 32);
    const mats = [
      createWarTableReliefMaterial(tex),
      createPacketStreamBusMaterial(0),
      createPacketStreamBusMaterial(2),
      createVolumetricFieldMaterial({
        mode: "fresnel-barrier",
        primaryColorHex: "#10b981",
        accentColorHex: "#6ee7b7",
      }),
      createVolumetricFieldMaterial({
        mode: "hijack-vortex",
        primaryColorHex: "#ef4444",
        accentColorHex: "#fb923c",
      }),
      createSectionCutawayMaterial(),
      createNocAmbientDomeMaterial(),
    ];
    const tags = new Set(mats.map((m) => m.userData.tvtCustomShader));
    expect(tags.size).toBe(7);
    for (const m of mats) m.dispose();
    tex.dispose();
  });
});

describe("Wave 11 Field-Hardening Runtime, Rule 14 Unified FPS & i18n Invariants", () => {
  it("skips the first 3 shader-compile warmup frames in UnifiedFpsTracker (Rule 14)", () => {
    const tracker = new UnifiedFpsTracker(3);
    // Warmup spikes (85ms, 62ms, 48ms) must NOT poison rolling FPS
    expect(tracker.recordFrame(85).warmedUp).toBe(false);
    expect(tracker.recordFrame(62).warmedUp).toBe(false);
    expect(tracker.recordFrame(48).warmedUp).toBe(false);
    expect(tracker.fps).toBe(60);

    // Steady-state lightweight frames (2.4ms CPU work) clamp strictly <= 60 FPS
    const steady = tracker.recordFrame(2.4);
    expect(steady.warmedUp).toBe(true);
    expect(steady.fps).toBe(60);
    expect(steady.cpuMs).toBeLessThan(6);
    expect(tracker.formatBadge("balanced-swiftshader")).toBe("60 FPS · 2.4ms | SW");
  });

  it("reports honest sub-60 FPS when steady CPU render work exceeds 16.7ms budget", () => {
    const tracker = new UnifiedFpsTracker(3);
    tracker.recordFrame(100);
    tracker.recordFrame(90);
    tracker.recordFrame(80);
    for (let i = 0; i < 20; i++) {
      tracker.recordFrame(25.0);
    }
    expect(tracker.fps).toBeLessThan(45);
    expect(tracker.fps).toBeGreaterThan(38);
    expect(tracker.formatBadge("high-gpu", true)).toContain("PAUSED");
  });

  it("clamps negative, NaN, and runaway frame deltas cleanly", () => {
    expect(clampDeltaTime(-0.5)).toBe(0);
    expect(clampDeltaTime(Number.NaN)).toBe(0);
    expect(clampDeltaTime(0.25, 0.05)).toBe(0.05);
    expect(dampFactor(8, 0.016)).toBeGreaterThan(0.1);
    expect(dampValue(0, 10, 10, 0.1)).toBeGreaterThan(6);
  });

  it("detects balanced-swiftshader tier when WebGL context is null", () => {
    const profile = detectRenderTier(null);
    expect(profile.tier).toBe("balanced-swiftshader");
    expect(profile.maxDpr).toBe(1.0);
    expect(profile.shadowAutoUpdate).toBe(false);
  });

  it("ensures complete EN/VI translation key parity with zero UI emojis or dingbats", () => {
    const enKeys = Object.keys(TRANSLATIONS.en).sort();
    const viKeys = Object.keys(TRANSLATIONS.vi).sort();
    expect(enKeys).toEqual(viKeys);

    const emojiRe = /[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/u;
    for (const key of enKeys) {
      const enVal = TRANSLATIONS.en[key as keyof typeof TRANSLATIONS.en];
      const viVal = TRANSLATIONS.vi[key as keyof typeof TRANSLATIONS.vi];
      expect(enVal.length).toBeGreaterThan(0);
      expect(viVal.length).toBeGreaterThan(0);
      expect(emojiRe.test(enVal), `EN emoji in ${key}`).toBe(false);
      expect(emojiRe.test(viVal), `VI emoji in ${key}`).toBe(false);
    }
  });
});
