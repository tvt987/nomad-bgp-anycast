import { describe, expect, it } from "vitest";
import { exportRouterConfigs } from "../configExport";

describe("FRRouting, BIRD 2 & RPKI ROA JSON Exporter", () => {
  it("generates FRR bgpd.conf with RPKI cache and invalid drop map", () => {
    const res = exportRouterConfigs({ enforceRpkiRov: true, enforceAspa: true });
    expect(res.frrBgpdConf).toContain("rpki cache routinator.nomad.internal 3323");
    expect(res.frrBgpdConf).toContain("match rpki invalid");
    expect(res.frrBgpdConf).toContain("router bgp 65001");
  });

  it("injects RFC 8326 GRACEFUL_SHUTDOWN community 65535:0 for drained PoPs in FRR", () => {
    const res = exportRouterConfigs({ drainedPops: ["FRA"] });
    expect(res.frrBgpdConf).toContain("route-map EXPORT-FRA permit 10");
    expect(res.frrBgpdConf).toContain("set community 65535:0 additive");
    expect(res.frrBgpdConf).toContain("set local-preference 0");
  });

  it("injects AS-path prepending statements in FRR and BIRD 2", () => {
    const res = exportRouterConfigs({ asPathPrepends: { SGN: 3 } });
    expect(res.frrBgpdConf).toContain("set as-path prepend 65001 65001 65001");
    expect(res.bird2Conf.match(/bgp_path\.prepend\(65001\);/g)).toHaveLength(3);
  });

  it("generates BIRD 2 roa_check reject filter and ASPA path rejection", () => {
    const res = exportRouterConfigs({ enforceRpkiRov: true, enforceAspa: true });
    expect(res.bird2Conf).toContain("roa_check(r4, net, bgp_path.last) = ROA_INVALID");
    expect(res.bird2Conf).toContain("if (bgp_path ~ [= * 64512 65001 =]) then reject;");
  });

  it("omits RPKI cache and adds audit marker when ROV is disabled", () => {
    const res = exportRouterConfigs({ enforceRpkiRov: false, enforceAspa: false });
    expect(res.frrBgpdConf).not.toContain("rpki cache routinator");
    expect(res.frrBgpdConf).toContain("RPKI_ROV_DISABLED_AUDIT_ONLY");
    expect(res.bird2Conf).not.toContain("protocol rpki rpki_routinator");
  });

  it("produces parseable ROA & ASPA JSON with metadata", () => {
    const res = exportRouterConfigs({ localAsn: 65001, prefix: "203.0.113.0/24" });
    const parsed = JSON.parse(res.roaJson) as {
      metadata: { localAsn: number; rovEnforced: boolean };
      roas: Array<{ asn: string; prefix: string }>;
      aspas: Array<{ customerAsn: string; providers: string[] }>;
    };
    expect(parsed.metadata.localAsn).toBe(65001);
    expect(parsed.metadata.rovEnforced).toBe(true);
    expect(parsed.roas.length).toBeGreaterThanOrEqual(4);
    expect(parsed.aspas.length).toBeGreaterThanOrEqual(3);
  });

  it("respects custom local ASN and custom prefix across all 3 artifacts", () => {
    const res = exportRouterConfigs({ localAsn: 65199, prefix: "198.51.100.0/24" });
    expect(res.frrBgpdConf).toContain("router bgp 65199");
    expect(res.frrBgpdConf).toContain("network 198.51.100.0/24");
    expect(res.bird2Conf).toContain("local as 65199;");
    expect(res.bird2Conf).toContain("if net != 198.51.100.0/24 then reject;");
  });

  it("exports all 8 IXP neighbor sessions in both FRR and BIRD 2", () => {
    const res = exportRouterConfigs();
    for (const code of ["SGN", "SIN", "TYO", "FRA", "AMS", "LON", "IAD", "SJC"]) {
      expect(res.frrBgpdConf).toContain(`EXPORT-${code}`);
      expect(res.bird2Conf).toContain(`protocol bgp ixp_${code.toLowerCase()}`);
    }
  });
});
