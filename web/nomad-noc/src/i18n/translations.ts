export type Lang = "en" | "vi";

export interface TranslationDict {
  brandTitle: string;
  brandSubtitle: string;
  badgeVersion: string;
  badgeRfc: string;
  langLabel: string;
  kpiTotalTraffic: string;
  kpiHijackedRatio: string;
  kpiRpkiPosture: string;
  kpiGlobalRtt: string;
  tab01: string;
  tab02: string;
  tab03: string;
  tab04: string;
  btnLaunchHijack: string;
  btnEnforceRpki: string;
  btnResetNormal: string;
  camGlobal: string;
  camHijack: string;
  camPolar: string;
  attackModeOrigin: string;
  attackModeForged: string;
  toggleAspa: string;
  globeTitle: string;
  globeSubtitle: string;
  postureHealthy: string;
  postureBlackhole: string;
  postureShielded: string;
  posturePartialLeak: string;
  roaTableTitle: string;
  popImpactTitle: string;
  chartLatencyTitle: string;
  chartTrafficTitle: string;
  colPop: string;
  colIxp: string;
  colTraffic: string;
  colHijacked: string;
  colState: string;
  colPath: string;
  colPrefix: string;
  colMaxLen: string;
  colOrigin: string;
  colTa: string;
  bpTitle: string;
  bpSubtitle: string;
  bpPresetDefault: string;
  bpPresetHijackNoRov: string;
  bpPresetHijackWithRov: string;
  bpPresetMedTie: string;
  bpToggleRov: string;
  bpToggleAspa: string;
  bpToggleMed: string;
  bpWinnerBanner: string;
  bpDecidedBy: string;
  bpWaterfallTitle: string;
  bpCandidatesTitle: string;
  bpReset: string;
  fcTitle: string;
  fcSubtitle: string;
  fcDrainBtn: string;
  fcRestoreBtn: string;
  fcPrependLabel: string;
  fcSurgeLabel: string;
  fcResetAll: string;
  fcFlowsTitle: string;
  fcNoFlows: string;
  fcWithinCap: string;
  fcOverloaded: string;
  expTitle: string;
  expSubtitle: string;
  expCopy: string;
  expCopied: string;
  expDownload: string;
  expSyncNote: string;
  loadingModule: string;
  svgFallbackNotice: string;
  footerTagline: string;
  motionPause: string;
  motionResume: string;
  shortcutsTrigger: string;
  shortcutsTitle: string;
  shortcutsClose: string;
  shortcutTabs: string;
  shortcutSpace: string;
  shortcutReset: string;
  shortcutLang: string;
  shortcutHelp: string;
}

export const TRANSLATIONS: Record<Lang, TranslationDict> = {
  en: {
    brandTitle: "NOMAD BGP ANYCAST",
    brandSubtitle: "Global Tier-1 IXP Peering, RFC 4271 Decision Engine & RPKI ROA Hijack Shield",
    badgeVersion: "v3.0 GOLD NOC",
    badgeRfc: "RFC 4271 + RFC 6811 + ASPA",
    langLabel: "VI",
    kpiTotalTraffic: "GLOBAL ANYCAST INGRESS",
    kpiHijackedRatio: "HIJACKED TRAFFIC SHARE",
    kpiRpkiPosture: "RPKI ROV / ASPA POSTURE",
    kpiGlobalRtt: "WEIGHTED GLOBAL RTT",
    tab01: "01 // 3D BGP GLOBE & RPKI HIJACK SHIELD",
    tab02: "02 // RFC 4271 BEST-PATH DECISION INSPECTOR",
    tab03: "03 // ANYCAST POP FAILOVER & PREPENDING",
    tab04: "04 // FRR / BIRD2 CONFIG & ROA JSON EXPORT",
    btnLaunchHijack: "LAUNCH BGP PREFIX HIJACK (AS64512)",
    btnEnforceRpki: "ENFORCE RPKI ROA + ROV",
    btnResetNormal: "RESTORE CLEAN ANYCAST",
    camGlobal: "GLOBAL",
    camHijack: "HIJACK AS",
    camPolar: "POLAR",
    attackModeOrigin: "MORE-SPECIFIC /24 ORIGIN HIJACK",
    attackModeForged: "FORGED-ORIGIN PATH LEAK",
    toggleAspa: "ASPA PATH VERIFICATION",
    globeTitle: "LIVE 3D AUTONOMOUS-SYSTEM INTERNET GLOBE",
    globeSubtitle: "8 Tier-1 IXP Monoliths (SGN, SIN, TYO, FRA, AMS, LON, IAD, SJC) vs Rogue AS64512",
    postureHealthy: "NOMINAL ANYCAST",
    postureBlackhole: "CRITICAL BLACKHOLE (82% HIJACKED)",
    postureShielded: "100% DROPPED & HEALED",
    posturePartialLeak: "PARTIAL LEAK -- ENABLE ASPA",
    roaTableTitle: "VALIDATED ROA PAYLOADS (VRP) & ASPA REGISTRY",
    popImpactTitle: "PER-POP IXP CATCHMENT TELEMETRY",
    chartLatencyTitle: "GLOBAL POP LATENCY & RTT DELTA (MS)",
    chartTrafficTitle: "POP TRAFFIC SHIFT & CAPACITY HEADROOM (GBPS)",
    colPop: "POP",
    colIxp: "TIER-1 IXP",
    colTraffic: "INGRESS",
    colHijacked: "HIJACKED",
    colState: "ROUTE STATE",
    colPath: "OBSERVED AS_PATH",
    colPrefix: "PREFIX",
    colMaxLen: "MAX LEN",
    colOrigin: "ORIGIN ASN",
    colTa: "TRUST ANCHOR",
    bpTitle: "RFC 4271 8-STEP BEST-PATH TIE-BREAKER INSPECTOR",
    bpSubtitle: "Adjust live route attributes across 8 global PoPs and inspect deterministic elimination steps",
    bpPresetDefault: "8-POP DEFAULT GRAPH",
    bpPresetHijackNoRov: "ROGUE /24 HIJACK (ROV OFF)",
    bpPresetHijackWithRov: "ROGUE /24 BLOCKED (ROV ON)",
    bpPresetMedTie: "MED / IGP / ROUTER-ID TIE",
    bpToggleRov: "ENFORCE RPKI ROV",
    bpToggleAspa: "ENFORCE ASPA",
    bpToggleMed: "ALWAYS-COMPARE-MED",
    bpWinnerBanner: "SELECTED BEST PATH",
    bpDecidedBy: "DECIDING CRITERION",
    bpWaterfallTitle: "STEP-BY-STEP RFC 4271 ELIMINATION TRACE",
    bpCandidatesTitle: "LOC-RIB CANDIDATE TABLE (EDITABLE)",
    bpReset: "RESET ATTRIBUTES",
    fcTitle: "GLOBAL ANYCAST POP FAILOVER & AS-PATH PREPENDING",
    fcSubtitle: "Drain overloaded IXP PoPs via RFC 8326 Graceful Shutdown or steer load with AS65001 prepends",
    fcDrainBtn: "DRAIN POP",
    fcRestoreBtn: "RESTORE POP",
    fcPrependLabel: "AS65001 PREPENDS",
    fcSurgeLabel: "GLOBAL TRAFFIC MULTIPLIER",
    fcResetAll: "RESTORE ALL 8 POPS",
    fcFlowsTitle: "BACKBONE FAILOVER & TRAFFIC STEERING FLOWS",
    fcNoFlows: "All 8 PoPs operating at nominal baseline -- zero failover spillover active.",
    fcWithinCap: "ALL HEALTHY POPS WITHIN CAPACITY SLA",
    fcOverloaded: "CAPACITY OVERLOAD DETECTED -- SHED LOAD OR RESTORE POP",
    expTitle: "PRODUCTION ROUTER CONFIG & RPKI ROA JSON GENERATOR",
    expSubtitle: "Live syntax-valid FRRouting 10.x bgpd.conf, BIRD 2.15 bird.conf & VRP JSON synced with NOC state",
    expCopy: "COPY CONFIG",
    expCopied: "COPIED",
    expDownload: "DOWNLOAD FILE",
    expSyncNote: "Synchronized live with active PoP drains, AS-path prepends, RPKI ROV & ASPA posture.",
    loadingModule: "INITIALIZING TELEMETRY MODULE...",
    svgFallbackNotice: "2D VECTOR GLOBE FALLBACK ACTIVE (WEBGL UNAVAILABLE)",
    footerTagline: "Nomad BGP Anycast Studio v3.0 // Deterministic .NET 10 + TypeScript Twin // Zero External Runtime Telemetry",
    motionPause: "PAUSE",
    motionResume: "PLAY",
    shortcutsTrigger: "KEYS ?",
    shortcutsTitle: "NOC STUDIO KEYBOARD SHORTCUTS",
    shortcutsClose: "ESC",
    shortcutTabs: "Switch NOC workbench tabs",
    shortcutSpace: "Play / Pause 3D globe orbit",
    shortcutReset: "Smooth reset 3D globe camera",
    shortcutLang: "Toggle EN / VI language",
    shortcutHelp: "Toggle shortcut legend",
  },
  vi: {
    brandTitle: "NOMAD BGP ANYCAST",
    brandSubtitle: "Mô phỏng BGP Anycast Tier-1 IXP, Bộ chọn tuyến RFC 4271 & Lá chắn chống Hijack RPKI ROA",
    badgeVersion: "v3.0 NOC CHUYÊN DỤNG",
    badgeRfc: "RFC 4271 + RFC 6811 + ASPA",
    langLabel: "EN",
    kpiTotalTraffic: "LƯU LƯỢNG ANYCAST TOÀN CẦU",
    kpiHijackedRatio: "TỶ LỆ LƯU LƯỢNG BỊ HIJACK",
    kpiRpkiPosture: "TRẠNG THÁI RPKI ROV / ASPA",
    kpiGlobalRtt: "ĐỘ TRỄ RTT TRUNG BÌNH",
    tab01: "01 // QUẢ CẦU 3D BGP & LÁ CHẮN RPKI",
    tab02: "02 // KIỂM ĐỊNH QUYẾT ĐỊNH RFC 4271",
    tab03: "03 // FAILOVER POP ANYCAST & PREPENDING",
    tab04: "04 // XUẤT CẤU HÌNH FRR / BIRD2 & ROA JSON",
    btnLaunchHijack: "PHÁT ĐỘNG HIJACK PREFIX BGP (AS64512)",
    btnEnforceRpki: "BẮT BUỘC RPKI ROA + ROV",
    btnResetNormal: "KHÔI PHỤC ANYCAST SẠCH",
    camGlobal: "TOÀN CẦU",
    camHijack: "AS GIẢ MẠO",
    camPolar: "CỰC BẮC",
    attackModeOrigin: "HIJACK /24 CHÍNH XÁC HƠN (ORIGIN)",
    attackModeForged: "GIẢ MẠO ĐƯỜNG ĐI AS_PATH (FORGED)",
    toggleAspa: "XÁC THỰC ĐƯỜNG ĐI ASPA",
    globeTitle: "QUẢ CẦU 3D HỆ THỐNG TỰ TRỊ INTERNET (AS)",
    globeSubtitle: "8 Cụm IXP Tier-1 (SGN, SIN, TYO, FRA, AMS, LON, IAD, SJC) đối đầu AS64512 giả mạo",
    postureHealthy: "ANYCAST ỔN ĐỊNH",
    postureBlackhole: "HỐ ĐEN NGHIÊM TRỌNG (82% BỊ HIJACK)",
    postureShielded: "CHẶN 100% & TỰ PHỤC HỒI",
    posturePartialLeak: "RÒ RỈ MỘT PHẦN -- CẦN BẬT ASPA",
    roaTableTitle: "BẢNG CHỨNG CHỈ ROA (VRP) & NHÀ CUNG CẤP ASPA",
    popImpactTitle: "GIÁM SÁT VÙNG PHỦ IXP THEO TỪNG POP",
    chartLatencyTitle: "ĐỘ TRỄ RTT & BIÊN ĐỘ TĂNG THÊM THEO POP (MS)",
    chartTrafficTitle: "DỊCH CHUYỂN LƯU LƯỢNG & CÔNG SUẤT POP (GBPS)",
    colPop: "POP",
    colIxp: "TRẠM IXP TIER-1",
    colTraffic: "LƯU LƯỢNG",
    colHijacked: "BỊ HIJACK",
    colState: "TRẠNG THÁI TUYẾN",
    colPath: "CHUỖI AS_PATH",
    colPrefix: "DẢI MẠNG",
    colMaxLen: "ĐỘ DÀI TỐI ĐA",
    colOrigin: "AS GỐC",
    colTa: "TỔ CHỨC TIN CẬY",
    bpTitle: "BỘ KIỂM ĐỊNH CHỌN TUYẾN TỐT NHẤT 8 BƯỚC RFC 4271",
    bpSubtitle: "Điều chỉnh thuộc tính BGP trực tiếp trên 8 PoP và theo dõi từng bước loại trừ xác định",
    bpPresetDefault: "MẶC ĐỊNH 8 POP",
    bpPresetHijackNoRov: "HIJACK /24 (TẮT ROV)",
    bpPresetHijackWithRov: "CHẶN HIJACK /24 (BẬT ROV)",
    bpPresetMedTie: "PHÂN ĐỊNH MED / IGP / ROUTER-ID",
    bpToggleRov: "BẬT RPKI ROV",
    bpToggleAspa: "BẬT ASPA",
    bpToggleMed: "SO SÁNH MED CHUNG",
    bpWinnerBanner: "TUYẾN ĐƯỢC CHỌN",
    bpDecidedBy: "TIÊU CHÍ QUYẾT ĐỊNH",
    bpWaterfallTitle: "LUỒNG LOẠI TRỪ TỪNG BƯỚC RFC 4271",
    bpCandidatesTitle: "BẢNG LOC-RIB ỨNG VIÊN (CHỈNH SỬA TRỰC TIẾP)",
    bpReset: "ĐẶT LẠI THUỘC TÍNH",
    fcTitle: "CHUYỂN MẠCH FAILOVER POP ANYCAST & AS-PATH PREPENDING",
    fcSubtitle: "Xả tải PoP IXP quá tải bằng RFC 8326 Graceful Shutdown hoặc điều hướng bằng AS65001 prepend",
    fcDrainBtn: "XẢ TẢI POP",
    fcRestoreBtn: "KHÔI PHỤC POP",
    fcPrependLabel: "SỐ LẦN PREPEND AS65001",
    fcSurgeLabel: "HỆ SỐ TẢI LƯU LƯỢNG TOÀN CẦU",
    fcResetAll: "KHÔI PHỤC CẢ 8 POP",
    fcFlowsTitle: "LUỒNG CHUYỂN MẠCH BACKBONE & ĐIỀU HƯỚNG LƯU LƯỢNG",
    fcNoFlows: "Cả 8 PoP đang hoạt động ở mức cơ sở -- chưa phát sinh chuyển mạch tải.",
    fcWithinCap: "TẤT CẢ POP KHỎE MẠNH ĐỀU TRONG NGƯỠNG SLA",
    fcOverloaded: "PHÁT HIỆN QUÁ TẢI CÔNG SUẤT -- CẦN GIẢM TẢI HOẶC MỞ LẠI POP",
    expTitle: "TRÌNH TẠO CẤU HÌNH ROUTER & RPKI ROA JSON SẢN XUẤT",
    expSubtitle: "Sinh trực tiếp FRRouting 10.x bgpd.conf, BIRD 2.15 bird.conf & VRP JSON đồng bộ với NOC",
    expCopy: "SAO CHÉP CẤU HÌNH",
    expCopied: "ĐÃ SAO CHÉP",
    expDownload: "TẢI TỆP XUỐNG",
    expSyncNote: "Tự động đồng bộ theo trạng thái xả tải PoP, prepend AS-path, RPKI ROV & ASPA hiện tại.",
    loadingModule: "ĐANG KHỞI TẠO MÔ-ĐUN GIÁM SÁT...",
    svgFallbackNotice: "CHẾ ĐỘ BẢN ĐỒ VECTOR 2D DỰ PHÒNG (WEBGL KHÔNG KHẢ DỤNG)",
    footerTagline: "Nomad BGP Anycast Studio v3.0 // Đồng bộ .NET 10 + TypeScript Twin // Không theo dõi ngoài",
    motionPause: "TẠM DỪNG",
    motionResume: "CHẠY",
    shortcutsTrigger: "PHÍM ?",
    shortcutsTitle: "PHÍM TẮT ĐIỀU KHIỂN NOC STUDIO",
    shortcutsClose: "ESC",
    shortcutTabs: "Chuyển đổi 4 thẻ giám sát NOC",
    shortcutSpace: "Chạy / Tạm dừng xoay địa cầu 3D",
    shortcutReset: "Đặt lại góc nhìn 3D mượt",
    shortcutLang: "Đổi ngôn ngữ EN / VI",
    shortcutHelp: "Bật / Tắt bảng phím tắt",
  },
};
