# ADR-002: Global Anycast PoP Failover, Capacity-Aware Spillover & Router Config Generation

- **Status**: Accepted
- **Date**: 2026-12-04
- **Owners**: Nomad BGP Anycast Architecture Team (Truong Van Tinh)

## 1. Context

Operating a global Anycast prefix (`203.0.113.0/24`) across 8 Tier-1 IXP Points of Presence (`SGN`, `SIN`, `TYO`, `FRA`, `AMS`, `LON`, `IAD`, `SJC`, totaling 1,650 Gbps baseline ingress) requires deterministic traffic engineering during scheduled IXP maintenance, fiber cuts, or volumetric surges. Naively withdrawing BGP announcements can trigger cascading overload on adjacent PoPs if headroom and backbone RTT deltas are not modeled beforehand.

## 2. Decision

1. **All-Pairs Inter-PoP Backbone RTT Graph**:
   - Compute deterministic all-pairs shortest-path RTTs across the 12 Tier-1 backbone links (Floyd-Warshall over `GlobalTier1Graph.BackboneLinks`), enabling accurate spillover routing from any drained or prepended PoP to its nearest healthy neighbors.

2. **Two-Pass Capacity-Aware Reallocation**:
   - **Soft-Cap Pass (92% utilization target)**: Drained PoPs (100% egress) and AS-path prepended PoPs (16% catchment shed per prepend, capped at 72% at `x5` prepends) allocate traffic to nearest healthy PoPs without pushing healthy PoPs into congestion.
   - **Hard-Cap & Overload Telemetry Pass**: If nearby PoPs reach soft capacity, traffic cascades to secondary neighbors up to 100% capacity before flagging `OVERLOADED` and failing the capacity SLA check.
   - Draining all 8 PoPs simultaneously is rejected (`400 Bad Request` / `InvalidOperationException`) to prevent total global blackholing.

3. **Live FRRouting 10.x & BIRD 2.15 Config Synthesis**:
   - Every PoP drain translates directly into RFC 8326 `GRACEFUL_SHUTDOWN` (`65535:0` well-known community + `local-preference 0`).
   - Every AS-path prepend slider emits exact `set as-path prepend 65001 ...` (FRR) and `bgp_path.prepend(65001);` (BIRD 2) policy stanzas alongside synchronized RPKI RTR cache sessions (`routinator` + `stayrtr`) and VRP JSON payloads.

## 3. Consequences

- **Positive**: Operators preview exact RTT delta (`+ms`), per-PoP utilization (`%`), and spillover flows before pushing router configs to edge clusters.
- **Positive**: Zero drift between visual NOC telemetry and exported `bgpd.conf`, `bird.conf`, and `rpki-roa-vrp.json` production artifacts.
- **Trade-off**: Prepend traffic-shed curves use a deterministic 16%/hop catchment model rather than live per-eyeball FlowSpec telemetry; production rollouts should still monitor NetFlow/sFlow during progressive drains.
