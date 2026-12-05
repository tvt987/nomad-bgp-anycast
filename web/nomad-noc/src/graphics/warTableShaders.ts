import * as THREE from "three";

// ---------------------------------------------------------------------------
// 1. WarTableReliefGLSL (Squadron 11G Bespoke Shader)
// Samples pre-baked 512x512 continental bathymetry/elevation DataTexture across
// the 110-deg curved holographic basalt-glass NORAD war-table (ZERO per-pixel
// continent loops!), with graticule, glowing coastal IXP hubs, sweeping emerald
// RPKI-ROV cryptographic wave (uRpkiSweepRadius), crimson hijack contagion,
// and seamless Naval-Nocturne <-> Daylight-Slate lighting morph.
// ---------------------------------------------------------------------------

export const WAR_TABLE_RELIEF_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const WAR_TABLE_RELIEF_FRAGMENT_SHADER = /* glsl */ `
  uniform sampler2D uReliefMap;
  uniform float uTime;
  uniform float uDaylightMix;
  uniform float uRpkiSweepRadius;
  uniform float uRpkiSweepActive;
  uniform vec2 uRpkiSweepOrigin;
  uniform float uHijackIntensity;
  uniform vec2 uHijackCenter;
  uniform float uCutawayOpacity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vec4 relief = texture2D(uReliefMap, vUv);
    float elevation = relief.r;
    float coastGlow = relief.g;
    float bathy = relief.b;
    float ixpHalo = relief.a;

    bool isLand = elevation > 0.08;

    // Deep Naval-Slate Nocturne palette vs Crisp Architectural Daylight Slate-Cobalt palette
    vec3 oceanDark = mix(vec3(0.025, 0.055, 0.115), vec3(0.08, 0.18, 0.32), bathy);
    vec3 oceanDay = mix(vec3(0.16, 0.28, 0.44), vec3(0.28, 0.44, 0.62), bathy);
    vec3 oceanCol = mix(oceanDark, oceanDay, uDaylightMix);

    vec3 landDark = mix(vec3(0.08, 0.145, 0.235), vec3(0.21, 0.30, 0.42), elevation);
    vec3 landDay = mix(vec3(0.58, 0.65, 0.72), vec3(0.84, 0.87, 0.90), elevation);
    vec3 landCol = mix(landDark, landDay, uDaylightMix);

    vec3 baseCol = isLand ? landCol : oceanCol;

    // Subtle elevation contour bands on continents
    if (isLand) {
      float topoBand = smoothstep(0.88, 0.98, abs(sin(elevation * 28.0)));
      vec3 topoTint = mix(vec3(0.32, 0.56, 0.82), vec3(0.32, 0.42, 0.54), uDaylightMix);
      baseCol = mix(baseCol, topoTint, topoBand * 0.24);
    }

    // Crisp lat/lon cartographic graticule lines
    vec2 gridUv = vUv * vec2(18.0, 9.0);
    vec2 gridDist = abs(fract(gridUv - 0.5) - 0.5) / max(fwidth(gridUv), vec2(0.002));
    float gridLine = 1.0 - min(min(gridDist.x, gridDist.y), 1.0);
    vec3 gridCol = mix(vec3(0.20, 0.52, 0.82), vec3(0.24, 0.40, 0.60), uDaylightMix);
    baseCol += gridCol * gridLine * (isLand ? 0.12 : 0.22);

    // Laser-etched glowing coastal silhouette + Amber-Gold IXP corridor shimmer
    vec3 coastTint = mix(vec3(0.26, 0.74, 0.96), vec3(0.10, 0.44, 0.78), uDaylightMix);
    vec3 ixpTint = vec3(0.98, 0.74, 0.22);
    baseCol += coastTint * coastGlow * (0.58 - 0.16 * uDaylightMix);
    baseCol += ixpTint * ixpHalo * (0.48 + 0.14 * sin(uTime * 2.8));

    // Rogue AS64512 Crimson Hijack Contagion Spill
    if (uHijackIntensity > 0.01) {
      vec2 dH = (vUv - uHijackCenter) * vec2(1.8, 1.0);
      float distH = length(dH);
      float pulse = 0.5 + 0.5 * sin(distH * 28.0 - uTime * 5.2);
      float bleed = smoothstep(0.75, 0.02, distH) * uHijackIntensity;
      float ring = exp(-pow(abs(distH - fract(uTime * 0.35) * 0.65) * 18.0, 2.0)) * uHijackIntensity;
      vec3 crimson = vec3(0.95, 0.14, 0.20);
      baseCol = mix(baseCol, crimson * (0.62 + 0.42 * pulse), clamp(bleed * 0.62, 0.0, 0.72));
      baseCol += crimson * ring * 0.9;
    }

    // Sweeping Emerald RPKI-ROV Cryptographic Validation Wave
    if (uRpkiSweepActive > 0.01) {
      vec2 dR = (vUv - uRpkiSweepOrigin) * vec2(1.85, 1.0);
      float distR = length(dR);
      float waveFront = exp(-pow((distR - uRpkiSweepRadius) * 22.0, 2.0));
      float verifiedField = smoothstep(uRpkiSweepRadius + 0.04, uRpkiSweepRadius - 0.12, distR) * 0.22;
      vec3 emerald = vec3(0.08, 0.88, 0.58);
      baseCol += emerald * (waveFront * 1.45 + verifiedField) * uRpkiSweepActive;
    }

    // Holographic Basalt-Glass Fresnel Reflection & Specular Edge Bevel
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - max(dot(N, V), 0.001), 3.4);
    vec3 rimSpec = mix(vec3(0.28, 0.64, 0.94), vec3(0.88, 0.94, 1.0), uDaylightMix);
    baseCol += rimSpec * fresnel * 0.38;

    // Perimeter glass frame chamfer highlight
    float edgeMask =
      smoothstep(0.02, 0.0, vUv.x) +
      smoothstep(0.98, 1.0, vUv.x) +
      smoothstep(0.03, 0.0, vUv.y) +
      smoothstep(0.97, 1.0, vUv.y);
    baseCol += vec3(0.94, 0.74, 0.30) * clamp(edgeMask, 0.0, 1.0) * 0.35;

    gl_FragColor = vec4(baseCol, uCutawayOpacity);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createWarTableReliefMaterial(
  reliefTexture: THREE.DataTexture
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.DoubleSide,
    vertexShader: WAR_TABLE_RELIEF_VERTEX_SHADER,
    fragmentShader: WAR_TABLE_RELIEF_FRAGMENT_SHADER,
    uniforms: {
      uReliefMap: { value: reliefTexture },
      uTime: { value: 0 },
      uDaylightMix: { value: 0 },
      uRpkiSweepRadius: { value: 0 },
      uRpkiSweepActive: { value: 0 },
      uRpkiSweepOrigin: { value: new THREE.Vector2(0.51, 0.81) },
      uHijackIntensity: { value: 0 },
      uHijackCenter: { value: new THREE.Vector2(0.61, 0.76) },
      uCutawayOpacity: { value: 0.96 },
    },
  });
  mat.userData.tvtCustomShader = "WarTableReliefGLSL";
  return mat;
}

// ---------------------------------------------------------------------------
// 2. PacketStreamBusGLSL (Squadron 11G Shared Frontier Shader)
// Directional high-speed BGP optical packet pulses along Tier-1 fiber arcs.
// uMode: 0 = Emerald/Gold Anycast, 1 = Amber Failover, 2 = Crimson Hijack Flood
// ---------------------------------------------------------------------------

export const PACKET_STREAM_BUS_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const PACKET_STREAM_BUS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uSpeed;
  uniform float uDirection;
  uniform int uMode;
  uniform float uIntensity;

  varying vec2 vUv;
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;

  void main() {
    float flowCoord = vUv.x * 4.0 - uTime * uSpeed * uDirection;
    float packet1 = smoothstep(0.0, 0.65, fract(flowCoord)) * smoothstep(1.0, 0.78, fract(flowCoord));
    float packet2 = smoothstep(0.0, 0.55, fract(flowCoord * 2.0 + 0.37)) * smoothstep(1.0, 0.72, fract(flowCoord * 2.0 + 0.37));
    float pulse = max(packet1, packet2 * 0.72);

    // Rich non-clipping Amber-Gold & Emerald Anycast optical pulses
    vec3 baseCol = vec3(0.05, 0.56, 0.44);
    vec3 headCol = vec3(0.98, 0.72, 0.14);

    if (uMode == 1) {
      // Warm Amber-Gold failover / AS-path prepend reroute
      baseCol = vec3(0.76, 0.36, 0.05);
      headCol = vec3(1.0, 0.78, 0.22);
    } else if (uMode == 2) {
      // Rich Crimson-Ruby AS64512 hijack suction beam
      baseCol = vec3(0.68, 0.05, 0.12);
      headCol = vec3(1.0, 0.22, 0.24);
    }

    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float core = 0.58 + 0.42 * abs(dot(N, V));

    vec3 col = mix(baseCol, headCol, pulse) * (0.76 + pulse * 0.52) * core * uIntensity;
    float alpha = clamp((0.68 + pulse * 0.30) * uIntensity, 0.15, 0.96);

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createPacketStreamBusMaterial(
  mode: 0 | 1 | 2 = 0,
  speed = 1.45
): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.NormalBlending,
    side: THREE.DoubleSide,
    vertexShader: PACKET_STREAM_BUS_VERTEX_SHADER,
    fragmentShader: PACKET_STREAM_BUS_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uSpeed: { value: speed },
      uDirection: { value: 1.0 },
      uMode: { value: mode },
      uIntensity: { value: 1.0 },
    },
  });
  mat.userData.tvtCustomShader = `PacketStreamBusGLSL:${mode}`;
  return mat;
}

// ---------------------------------------------------------------------------
// 3. VolumetricFieldGLSL (Vendored from Wave 11 Graphics Kit)
// Mode 0: Emerald hex-lattice RPKI-ROV Shield Dome
// Mode 3: Crimson helical AS64512 Hijack Vortex Plasma
// ---------------------------------------------------------------------------

export const VOLUMETRIC_FIELD_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const VOLUMETRIC_FIELD_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform int uFieldMode;
  uniform vec3 uPrimaryColor;
  uniform vec3 uAccentColor;
  uniform float uOpacity;
  uniform vec3 uPulseOrigin;
  uniform float uPulseRadius;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  float hexLattice(vec2 p) {
    p *= 9.0;
    vec2 r = vec2(1.0, 1.7320508);
    vec2 h = r * 0.5;
    vec2 a = mod(p, r) - h;
    vec2 b = mod(p - h, r) - h;
    vec2 gv = dot(a, a) < dot(b, b) ? a : b;
    float edge = max(abs(gv.x), dot(abs(gv), normalize(r)));
    return smoothstep(0.41, 0.49, edge);
  }

  void main() {
    vec3 N = normalize(vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    float fresnel = pow(1.0 - abs(dot(N, V)), 2.2);

    vec3 col = uPrimaryColor;
    float alpha = uOpacity;

    if (uFieldMode == 0) {
      float grid = hexLattice(vUv * 2.2);
      float distPulse = abs(length(vWorldPos - uPulseOrigin) - uPulseRadius);
      float shock = exp(-distPulse * distPulse * 1.2);
      float scan = 0.5 + 0.5 * sin(vWorldPos.y * 5.2 - uTime * 3.0);
      col = mix(uPrimaryColor, uAccentColor, fresnel * 0.7 + shock * 0.85);
      col *= 0.88 + grid * 0.92 + shock * 1.65;
      alpha = clamp((fresnel * 0.72 + grid * 0.24 + shock * 0.58 + scan * 0.08) * uOpacity, 0.05, 0.94);
    } else {
      float helix1 = 0.5 + 0.5 * sin(vUv.x * 25.1327 + vUv.y * 12.566 - uTime * 4.4);
      float helix2 = 0.5 + 0.5 * sin(vUv.x * 37.699 - vUv.y * 18.849 + uTime * 5.2);
      float core = pow(helix1 * 0.6 + helix2 * 0.4, 1.5);
      col = mix(uPrimaryColor, uAccentColor, core * 0.72) * (0.76 + core * 0.62 + fresnel * 0.35);
      alpha = clamp((0.38 + fresnel * 0.44 + core * 0.42) * uOpacity, 0.08, 0.92);
    }

    gl_FragColor = vec4(col, alpha);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createVolumetricFieldMaterial(options: {
  readonly mode: "fresnel-barrier" | "hijack-vortex";
  readonly primaryColorHex: string;
  readonly accentColorHex: string;
  readonly opacity?: number;
}): THREE.ShaderMaterial {
  const isVortex = options.mode === "hijack-vortex";
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.NormalBlending,
    vertexShader: VOLUMETRIC_FIELD_VERTEX_SHADER,
    fragmentShader: VOLUMETRIC_FIELD_FRAGMENT_SHADER,
    uniforms: {
      uTime: { value: 0 },
      uFieldMode: { value: isVortex ? 3 : 0 },
      uPrimaryColor: { value: new THREE.Color(options.primaryColorHex) },
      uAccentColor: { value: new THREE.Color(options.accentColorHex) },
      uOpacity: { value: options.opacity ?? 0.78 },
      uPulseOrigin: { value: new THREE.Vector3(0, 2, 0) },
      uPulseRadius: { value: 0 },
    },
  });
  mat.userData.tvtCustomShader = `VolumetricFieldGLSL:${options.mode}`;
  return mat;
}

// ---------------------------------------------------------------------------
// 4. SectionCutawayGLSL (Vendored from Wave 11 Graphics Kit)
// Architectural cutaway shroud for sub-table Tier-1 FIB / TCAM optical core.
// ---------------------------------------------------------------------------

export const SECTION_CUTAWAY_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    vUv = uv;
    vec4 wp = modelMatrix * vec4(position, 1.0);
    vWorldPos = wp.xyz;
    vWorldNormal = normalize(mat3(modelMatrix) * normal);
    gl_Position = projectionMatrix * viewMatrix * wp;
  }
`;

export const SECTION_CUTAWAY_FRAGMENT_SHADER = /* glsl */ `
  uniform vec4 uClipPlane;
  uniform float uCutEnabled;
  uniform float uRimWidth;
  uniform vec3 uBaseColor;
  uniform vec3 uPocheColor;
  uniform vec3 uRimColor;
  uniform vec3 uSunDirection;
  uniform vec3 uSunColor;
  uniform vec3 uAmbientColor;

  varying vec3 vWorldPos;
  varying vec3 vWorldNormal;
  varying vec2 vUv;

  void main() {
    float clipDist = dot(vWorldPos, uClipPlane.xyz) + uClipPlane.w;
    if (uCutEnabled > 0.5 && clipDist < 0.0) {
      discard;
    }

    vec3 N = normalize(gl_FrontFacing ? vWorldNormal : -vWorldNormal);
    vec3 V = normalize(cameraPosition - vWorldPos);
    vec3 L = normalize(uSunDirection);
    float rimMask = uCutEnabled > 0.5 ? (1.0 - smoothstep(0.0, max(uRimWidth, 0.03), clipDist)) : 0.0;

    vec3 col = vec3(0.0);
    if (!gl_FrontFacing && uCutEnabled > 0.5) {
      float hatch = 0.94 + 0.06 * sin((vWorldPos.x + vWorldPos.z) * 14.0);
      col = mix(uPocheColor * hatch, uRimColor * 1.2, rimMask * 0.9);
    } else {
      float diff = max(dot(N, L), 0.0);
      vec3 H = normalize(V + L);
      float spec = pow(max(dot(N, H), 0.0), 32.0) * 0.25;
      float hemi = 0.5 + 0.5 * N.y;
      vec3 lit = uBaseColor * (uAmbientColor * (0.48 + 0.42 * hemi) + uSunColor * diff * 0.85) + uSunColor * spec;
      col = mix(lit, uRimColor * 1.3, rimMask);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSectionCutawayMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    vertexShader: SECTION_CUTAWAY_VERTEX_SHADER,
    fragmentShader: SECTION_CUTAWAY_FRAGMENT_SHADER,
    uniforms: {
      uClipPlane: { value: new THREE.Vector4(0, -1, 0, 20.0) },
      uCutEnabled: { value: 0.0 },
      uRimWidth: { value: 0.22 },
      uBaseColor: { value: new THREE.Color("#1d2b40") },
      uPocheColor: { value: new THREE.Color("#0e1726") },
      uRimColor: { value: new THREE.Color("#f5b942") },
      uSunDirection: { value: new THREE.Vector3(-0.45, 0.78, 0.42).normalize() },
      uSunColor: { value: new THREE.Color("#dbeafe") },
      uAmbientColor: { value: new THREE.Color("#5b7fa6") },
    },
  });
  mat.userData.tvtCustomShader = "SectionCutawayGLSL";
  return mat;
}

// ---------------------------------------------------------------------------
// 5. NocAmbientDeckGLSL (Architectural Chamber Backdrop & Horizon Aerial Haze)
// Smooth Naval-Nocturne <-> Daylight Slate-Cobalt architectural enclosure dome
// with subtle NORAD radial floor telemetry rings and zero hard fog seams.
// ---------------------------------------------------------------------------

export const NOC_AMBIENT_DOME_VERTEX_SHADER = /* glsl */ `
  varying vec3 vWorldDir;
  void main() {
    vWorldDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

export const NOC_AMBIENT_DOME_FRAGMENT_SHADER = /* glsl */ `
  uniform float uDaylightMix;
  uniform float uHijackGlow;
  varying vec3 vWorldDir;

  void main() {
    float h = clamp(vWorldDir.y, -0.4, 1.0);

    vec3 nightZenith = vec3(0.022, 0.042, 0.082);
    vec3 nightHorizon = vec3(0.058, 0.105, 0.185);
    vec3 nightFloor = vec3(0.018, 0.032, 0.062);

    vec3 dayZenith = vec3(0.56, 0.69, 0.84);
    vec3 dayHorizon = vec3(0.84, 0.89, 0.94);
    vec3 dayFloor = vec3(0.68, 0.74, 0.81);

    vec3 zenith = mix(nightZenith, dayZenith, uDaylightMix);
    vec3 horizon = mix(nightHorizon, dayHorizon, uDaylightMix);
    vec3 floorCol = mix(nightFloor, dayFloor, uDaylightMix);

    vec3 col = h >= 0.0
      ? mix(horizon, zenith, pow(clamp(h, 0.0, 1.0), 0.58))
      : mix(horizon * 0.82, floorCol, pow(clamp(-h * 2.5, 0.0, 1.0), 0.6));

    // Subtle crimson NORAD perimeter alarm wash during active hijack blackhole
    float alarmBand = exp(-abs(h - 0.08) * 9.0) * uHijackGlow * (1.0 - 0.5 * uDaylightMix);
    col += vec3(0.55, 0.06, 0.09) * alarmBand * 0.55;

    // Subtle warm amber ceiling specular glow behind the war-table
    float warmBand = exp(-abs(h - 0.24) * 7.0) * (1.0 - uDaylightMix);
    col += vec3(0.18, 0.13, 0.06) * warmBand * 0.35;

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createNocAmbientDomeMaterial(): THREE.ShaderMaterial {
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    vertexShader: NOC_AMBIENT_DOME_VERTEX_SHADER,
    fragmentShader: NOC_AMBIENT_DOME_FRAGMENT_SHADER,
    uniforms: {
      uDaylightMix: { value: 0.0 },
      uHijackGlow: { value: 0.0 },
    },
  });
  mat.userData.tvtCustomShader = "NocAmbientDeckGLSL";
  return mat;
}
