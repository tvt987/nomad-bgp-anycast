import type {
  AspaRecord,
  BackboneLink,
  BgpRouteCandidate,
  PopNode,
  RoaRecord,
  RogueAsProfile,
} from "./types";

export const PRIMARY_VICTIM_ASN = 65001;
export const DEFAULT_ROGUE_ASN = 64512;
export const PRIMARY_SUPERNET_PREFIX = "203.0.112.0/23";
export const PRIMARY_ANYCAST_PREFIX = "203.0.113.0/24";

export const DEFAULT_ROGUE_AS: RogueAsProfile = {
  asn: DEFAULT_ROGUE_ASN,
  label: "ROGUE-TRANSIT-AS64512",
  latitude: 47.0105,
  longitude: 28.8638,
  announcedPrefix: PRIMARY_ANYCAST_PREFIX,
  routerId: "198.51.100.254",
};

export const GLOBAL_POPS: readonly PopNode[] = [
  {
    code: "SGN",
    city: "Ho Chi Minh City",
    region: "APAC-SEA",
    primaryIxp: "VNIX / Viettel-IX",
    latitude: 10.8231,
    longitude: 106.6297,
    routerId: "10.65.1.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 140.0,
    capacityGbps: 320.0,
    baselineRttMs: 12.0,
    unprotectedHijackShare: 0.65,
    upstreamTier1Asns: [2914, 174, 3356],
  },
  {
    code: "SIN",
    city: "Singapore",
    region: "APAC-SEA",
    primaryIxp: "Equinix SG3 / SGIX",
    latitude: 1.3521,
    longitude: 103.8198,
    routerId: "10.65.2.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 220.0,
    capacityGbps: 480.0,
    baselineRttMs: 14.0,
    unprotectedHijackShare: 0.75,
    upstreamTier1Asns: [2914, 3356, 1299],
  },
  {
    code: "TYO",
    city: "Tokyo",
    region: "APAC-NE",
    primaryIxp: "JPIX / BBIX",
    latitude: 35.6762,
    longitude: 139.6503,
    routerId: "10.65.3.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 210.0,
    capacityGbps: 450.0,
    baselineRttMs: 16.0,
    unprotectedHijackShare: 0.80,
    upstreamTier1Asns: [2914, 174, 1299],
  },
  {
    code: "FRA",
    city: "Frankfurt",
    region: "EMEA-CENTRAL",
    primaryIxp: "DE-CIX Frankfurt",
    latitude: 50.1109,
    longitude: 8.6821,
    routerId: "10.65.4.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 260.0,
    capacityGbps: 550.0,
    baselineRttMs: 15.0,
    unprotectedHijackShare: 0.90,
    upstreamTier1Asns: [1299, 3356, 174],
  },
  {
    code: "AMS",
    city: "Amsterdam",
    region: "EMEA-WEST",
    primaryIxp: "AMS-IX",
    latitude: 52.3676,
    longitude: 4.9041,
    routerId: "10.65.5.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 190.0,
    capacityGbps: 420.0,
    baselineRttMs: 13.0,
    unprotectedHijackShare: 0.90,
    upstreamTier1Asns: [1299, 2914, 3356],
  },
  {
    code: "LON",
    city: "London",
    region: "EMEA-UK",
    primaryIxp: "LINX LON1",
    latitude: 51.5074,
    longitude: -0.1278,
    routerId: "10.65.6.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 200.0,
    capacityGbps: 440.0,
    baselineRttMs: 14.0,
    unprotectedHijackShare: 0.85,
    upstreamTier1Asns: [3356, 1299, 174],
  },
  {
    code: "IAD",
    city: "Ashburn",
    region: "NAM-EAST",
    primaryIxp: "Equinix DC2 / NYIIX-VA",
    latitude: 39.0438,
    longitude: -77.4874,
    routerId: "10.65.7.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 250.0,
    capacityGbps: 540.0,
    baselineRttMs: 16.0,
    unprotectedHijackShare: 0.84,
    upstreamTier1Asns: [3356, 174, 2914],
  },
  {
    code: "SJC",
    city: "San Jose",
    region: "NAM-WEST",
    primaryIxp: "CoreSite SV1 / Any2West",
    latitude: 37.3382,
    longitude: -121.8863,
    routerId: "10.65.8.1",
    localAsn: PRIMARY_VICTIM_ASN,
    baselineTrafficGbps: 180.0,
    capacityGbps: 400.0,
    baselineRttMs: 15.0,
    unprotectedHijackShare: 0.80,
    upstreamTier1Asns: [174, 2914, 3356],
  },
];

export const BACKBONE_LINKS: readonly BackboneLink[] = [
  { sourcePop: "SGN", targetPop: "SIN", rttMs: 24.0, capacityGbps: 400.0 },
  { sourcePop: "SGN", targetPop: "TYO", rttMs: 68.0, capacityGbps: 300.0 },
  { sourcePop: "SIN", targetPop: "TYO", rttMs: 66.0, capacityGbps: 400.0 },
  { sourcePop: "SIN", targetPop: "FRA", rttMs: 158.0, capacityGbps: 400.0 },
  { sourcePop: "TYO", targetPop: "SJC", rttMs: 104.0, capacityGbps: 500.0 },
  { sourcePop: "FRA", targetPop: "AMS", rttMs: 9.0, capacityGbps: 600.0 },
  { sourcePop: "FRA", targetPop: "LON", rttMs: 15.0, capacityGbps: 600.0 },
  { sourcePop: "AMS", targetPop: "LON", rttMs: 8.0, capacityGbps: 600.0 },
  { sourcePop: "LON", targetPop: "IAD", rttMs: 74.0, capacityGbps: 600.0 },
  { sourcePop: "FRA", targetPop: "IAD", rttMs: 86.0, capacityGbps: 500.0 },
  { sourcePop: "IAD", targetPop: "SJC", rttMs: 64.0, capacityGbps: 600.0 },
  { sourcePop: "AMS", targetPop: "IAD", rttMs: 80.0, capacityGbps: 500.0 },
];

export const DEFAULT_ROAS: readonly RoaRecord[] = [
  {
    prefix: "203.0.112.0/23",
    maxLength: 24,
    originAsn: PRIMARY_VICTIM_ASN,
    trustAnchor: "APNIC-RPKI-TA",
    expiresUtc: "2027-12-31T23:59:59Z",
  },
  {
    prefix: "203.0.113.0/24",
    maxLength: 24,
    originAsn: PRIMARY_VICTIM_ASN,
    trustAnchor: "APNIC-RPKI-TA",
    expiresUtc: "2027-12-31T23:59:59Z",
  },
  {
    prefix: "192.0.2.0/24",
    maxLength: 24,
    originAsn: 65002,
    trustAnchor: "RIPE-NCC-TA",
    expiresUtc: "2027-06-30T23:59:59Z",
  },
  {
    prefix: "198.18.0.0/16",
    maxLength: 20,
    originAsn: 65003,
    trustAnchor: "ARIN-RPKI-TA",
    expiresUtc: "2027-09-30T23:59:59Z",
  },
];

export const DEFAULT_ASPAS: readonly AspaRecord[] = [
  { customerAsn: PRIMARY_VICTIM_ASN, authorizedProviderAsns: [174, 1299, 2914, 3356] },
  { customerAsn: 65002, authorizedProviderAsns: [1299, 3356] },
  { customerAsn: 65003, authorizedProviderAsns: [174, 2914] },
];

function buildRttMatrix(): Map<string, number> {
  const codes = GLOBAL_POPS.map((p) => p.code);
  const n = codes.length;
  const dist: number[][] = Array.from({ length: n }, (_, i) =>
    Array.from({ length: n }, (_, j) => (i === j ? 0.0 : 9999.0))
  );
  const idx = new Map<string, number>(codes.map((c, i) => [c, i]));

  for (const link of BACKBONE_LINKS) {
    const u = idx.get(link.sourcePop)!;
    const v = idx.get(link.targetPop)!;
    dist[u][v] = Math.min(dist[u][v], link.rttMs);
    dist[v][u] = Math.min(dist[v][u], link.rttMs);
  }

  for (let k = 0; k < n; k++) {
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const throughK = dist[i][k] + dist[k][j];
        if (throughK < dist[i][j]) {
          dist[i][j] = throughK;
        }
      }
    }
  }

  const map = new Map<string, number>();
  for (let i = 0; i < n; i++) {
    for (let j = 0; j < n; j++) {
      map.set(`${codes[i]}:${codes[j]}`, Math.round(dist[i][j] * 10) / 10);
    }
  }
  return map;
}

const INTER_POP_RTT_MATRIX = buildRttMatrix();

export function getInterPopRtt(fromPop: string, toPop: string): number {
  const a = fromPop.toUpperCase();
  const b = toPop.toUpperCase();
  if (a === b) return 0.0;
  return INTER_POP_RTT_MATRIX.get(`${a}:${b}`) ?? 180.0;
}

export function buildDefaultBestPathCandidates(
  prefix: string = PRIMARY_ANYCAST_PREFIX
): BgpRouteCandidate[] {
  return [
    {
      routeId: "RT-SGN-VNIX",
      popCode: "SGN",
      prefix,
      nextHop: "198.19.1.1",
      weight: 0,
      localPref: 200,
      asPath: [2914, 65001],
      origin: "IGP",
      med: 12,
      peerType: "EBGP",
      igpMetric: 10,
      routerId: "10.65.1.1",
    },
    {
      routeId: "RT-SIN-SGIX",
      popCode: "SIN",
      prefix,
      nextHop: "198.19.2.1",
      weight: 0,
      localPref: 200,
      asPath: [2914, 65001],
      origin: "IGP",
      med: 14,
      peerType: "EBGP",
      igpMetric: 14,
      routerId: "10.65.2.1",
    },
    {
      routeId: "RT-TYO-JPIX",
      popCode: "TYO",
      prefix,
      nextHop: "198.19.3.1",
      weight: 0,
      localPref: 200,
      asPath: [2914, 174, 65001],
      origin: "IGP",
      med: 18,
      peerType: "EBGP",
      igpMetric: 16,
      routerId: "10.65.3.1",
    },
    {
      routeId: "RT-FRA-DECIX",
      popCode: "FRA",
      prefix,
      nextHop: "198.19.4.1",
      weight: 0,
      localPref: 200,
      asPath: [1299, 65001],
      origin: "IGP",
      med: 10,
      peerType: "EBGP",
      igpMetric: 15,
      routerId: "10.65.4.1",
    },
    {
      routeId: "RT-AMS-AMSIX",
      popCode: "AMS",
      prefix,
      nextHop: "198.19.5.1",
      weight: 0,
      localPref: 200,
      asPath: [1299, 65001],
      origin: "IGP",
      med: 10,
      peerType: "EBGP",
      igpMetric: 13,
      routerId: "10.65.5.1",
    },
    {
      routeId: "RT-LON-LINX",
      popCode: "LON",
      prefix,
      nextHop: "198.19.6.1",
      weight: 0,
      localPref: 200,
      asPath: [3356, 65001],
      origin: "IGP",
      med: 15,
      peerType: "EBGP",
      igpMetric: 14,
      routerId: "10.65.6.1",
    },
    {
      routeId: "RT-IAD-EQX",
      popCode: "IAD",
      prefix,
      nextHop: "198.19.7.1",
      weight: 0,
      localPref: 180,
      asPath: [3356, 65001],
      origin: "IGP",
      med: 16,
      peerType: "EBGP",
      igpMetric: 16,
      routerId: "10.65.7.1",
    },
    {
      routeId: "RT-SJC-SV1",
      popCode: "SJC",
      prefix,
      nextHop: "198.19.8.1",
      weight: 0,
      localPref: 200,
      asPath: [174, 65001],
      origin: "EGP",
      med: 11,
      peerType: "EBGP",
      igpMetric: 15,
      routerId: "10.65.8.1",
    },
  ];
}
