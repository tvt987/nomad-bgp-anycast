# Nomad BGP Anycast v3.0

**Global BGP Anycast Routing, RPKI ROA Hijack Shield & Tier-1 IXP Peering Studio (.NET 10 + React 18 + Three.js)**

- **Live NOC Studio**: [https://tvt987.github.io/nomad-bgp-anycast/](https://tvt987.github.io/nomad-bgp-anycast/)
- **Backend Engine**: `.NET 10` Minimal API (`NomadBgp.sln`, `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>`)
- **Frontend Twin**: React 18 + TypeScript + Vite + Three.js 3D Globe (Bilingual `EN / VI`, Strict OWASP CSP)
- **Automated Verification**: `56` xUnit backend tests + `48` Vitest frontend twin tests = **`104` CI tests**

## Architecture Overview

Nomad BGP Anycast models an 8-PoP Global Tier-1 IXP Internet Graph (`SGN`, `SIN`, `TYO`, `FRA`, `AMS`, `LON`, `IAD`, `SJC` -- `1,650 Gbps` aggregate Anycast ingress) with bit-for-bit parity between the `.NET 10` backend engine and the TypeScript NOC frontend twin:

1. **RFC 4271 BGP Best-Path Selection Engine**:
   - Full 8-step tie-breaker pipeline (`Weight -> LocalPref -> AS_PATH length -> Origin -> MED -> eBGP > iBGP -> IGP metric -> RouterID`) preceded by Step 0 RPKI ROV + ASPA cryptographic admission filtering.
2. **RPKI ROA Route Origin Validation (RFC 6811) & ASPA Hijack Simulator**:
   - Models a rogue `/24` more-specific prefix hijack by `AS64512` targeting `AS65001`'s `203.0.113.0/24`, proving **82.0% global traffic blackholing (`1,353 / 1,650 Gbps`)** without ROV vs **100% rogue drop and instant healing** under RPKI ROV + ASPA path verification.
   - Supports both **More-Specific Origin Hijack** (`AS64512`) and **Forged-Origin Path Leak** (`AS64512 -> AS65001`) attack vectors.
3. **Global Anycast PoP Failover & AS-Path Prepending Engine**:
   - Capacity-aware failover across all-pairs inter-PoP shortest-path RTTs, RFC 8326 Graceful Shutdown PoP draining, and `x1..x5` `AS65001` path prepending with live RTT delta and capacity headroom telemetry.
4. **Production Router Configuration Exporter**:
   - Generates syntax-valid **FRRouting 10.x (`bgpd.conf`)**, **BIRD 2.15 (`bird.conf`)**, and **RPKI ROA + ASPA VRP JSON** synced directly with NOC failover and security state.

## Monorepo Layout

```text
nomad-bgp-anycast/
├── services/bgp-engine-dotnet/
│   ├── NomadBgp.sln
│   ├── Dockerfile
│   ├── src/NomadBgp.Core/      # RFC 4271, RPKI ROV/ASPA, Anycast Failover, FRR/BIRD2 Exporter
│   ├── src/NomadBgp.Api/       # .NET 10 Minimal API (/health, /api/v1/bgp/*, /api/v1/anycast/*)
│   └── tests/NomadBgp.Tests/   # 56 xUnit unit & WebApplicationFactory integration tests
├── web/nomad-noc/              # React 18 + TS + Three.js 3D Globe NOC Studio (48 Vitest tests)
├── openapi/openapi.yaml        # OpenAPI 3.1.0 specification
├── docs/                       # ADR-001 (RFC 4271 & RPKI) + ADR-002 (Anycast Failover)
├── docker-compose.yml          # Containerized .NET 10 engine stack
└── .github/workflows/ci-and-deploy.yml
```

## Quick Start

### 1. Run .NET 10 Backend & 56 xUnit Tests
```bash
cd services/bgp-engine-dotnet
dotnet test NomadBgp.sln -c Release
dotnet run --project src/NomadBgp.Api
```

### 2. Run Frontend NOC Studio & 48 Vitest Tests
```bash
cd web/nomad-noc
npm ci
npm test
npm run build
npm run dev
```

### 3. Docker Compose
```bash
docker compose up --build
curl http://localhost:5146/health
```

## REST API Endpoints (OpenAPI 3.1.0)

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/health` | Service health, PoP count, ROA/ASPA table status |
| `GET` | `/api/v1/topology` | 8-PoP Tier-1 IXP graph, backbone links, ROAs & ASPAs |
| `POST` | `/api/v1/bgp/best-path` | Deterministic RFC 4271 8-step best-path decision trace |
| `POST` | `/api/v1/bgp/simulate-hijack` | Simulate AS64512 `/24` hijack vs RPKI ROV + ASPA defense |
| `POST` | `/api/v1/anycast/failover` | Capacity-aware PoP drain & AS-path prepending reallocation |
| `POST` | `/api/v1/bgp/export-frr` | Export FRRouting `bgpd.conf`, BIRD 2 `bird.conf`, ROA JSON |

## Architecture Decision Records

- [ADR-001: RFC 4271 BGP Best-Path Selection, RPKI ROA ROV & ASPA](docs/ADR-001-RFC4271-BGP-And-RPKI-ROV.md)
- [ADR-002: Global Anycast PoP Failover & Traffic Engineering](docs/ADR-002-Anycast-Failover-Traffic-Engineering.md)
