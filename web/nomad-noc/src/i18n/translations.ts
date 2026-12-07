export type Lang = "en" | "vi";

export interface TranslationDict {
  brandTitle: string;
  brandSubtitle: string;
  badgeTwin: string;
  badgeRfc: string;
  btnLightingDay: string;
  btnLightingNight: string;
  btnCutawayOn: string;
  btnCutawayOff: string;
  navRpki: string;
  navRfc4271: string;
  navFailover: string;
  navExport: string;
  kpiIngress: string;
  kpiHijacked: string;
  kpiGlobalRtt: string;
  kpiConvergence: string;
  railTitle: string;
  btnInjectHijack: string;
  btnEnforceRpki: string;
  btnRestoreClean: string;
  attackVectorLabel: string;
  attackModeOrigin: string;
  attackModeForged: string;
  toggleRov: string;
  toggleAspa: string;
  popDrainStripLabel: string;
  camWarTable: string;
  camHijackMacro: string;
  camPacificEu: string;
  camTopDown: string;
  zoomHint: string;
  motionPause: string;
  motionResume: string;
  resetCam: string;
  postureHealthy: string;
  postureBlackhole: string;
  postureShielded: string;
  posturePartialLeak: string;
  secRpkiTitle: string;
  secRpkiSub: string;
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
  bpPresetForgedAspa: string;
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
  attractTitle: string;
  convTitle: string;
  expTitle: string;
  expSubtitle: string;
  expCopy: string;
  expCopied: string;
  expDownload: string;
  expAuditPdf: string;
  expSyncNote: string;
  loadingModule: string;
  footerTagline: string;
  shortcutsTrigger: string;
  shortcutsTitle: string;
  shortcutsClose: string;
  shortcutSpace: string;
  shortcutReset: string;
  shortcutLang: string;
  shortcutCutaway: string;
  shortcutLighting: string;
  shortcutHelp: string;
  directorBarLabel: string;
  phaseAnycastFlow: string;
  phaseHijackCut: string;
  phaseBgpReroute: string;
  phaseRpkiValid: string;
  phaseAnycastFlowDesc: string;
  phaseHijackCutDesc: string;
  phaseBgpRerouteDesc: string;
  phaseRpkiValidDesc: string;
  directorAutoCycle: string;
  directorAutoCycleOn: string;
  btnDocs: string;
  btnTourStart: string;
  btnTourActive: string;
  btnSoundOff: string;
  btnSoundOn: string;
  tourStop0Title: string;
  tourStop1Title: string;
  tourStop2Title: string;
  tourStop3Title: string;
  tourNextStopLabel: string;
  shortcutTour: string;
  shortcutSound: string;
}

export const TRANSLATIONS: Record<Lang, TranslationDict> = {
  en: {
    brandTitle: "NOMAD BGP ANYCAST",
    brandSubtitle: "Curved 110-deg IXP War-Table · RFC 4271 & RPKI/ASPA NOC",
    badgeTwin: "DETERMINISTIC TWIN",
    badgeRfc: "AS65001 · RFC 4271 + 6811",
    btnLightingDay: "Noon Lighting",
    btnLightingNight: "Naval Night",
    btnCutawayOn: "Close Cutaway",
    btnCutawayOff: "AS Cutaway",
    navRpki: "RPKI/ASPA",
    navRfc4271: "RFC 4271",
    navFailover: "Failover",
    navExport: "Export",
    kpiIngress: "INGRESS",
    kpiHijacked: "HIJACKED",
    kpiGlobalRtt: "GLOBAL RTT",
    kpiConvergence: "CONVERGENCE",
    railTitle: "RPKI HIJACK WAR ROOM",
    btnInjectHijack: "Inject /24 Hijack (AS64512)",
    btnEnforceRpki: "Enforce RPKI ROA + ASPA",
    btnRestoreClean: "Restore Clean Anycast",
    attackVectorLabel: "ATTACK VECTOR",
    attackModeOrigin: "/24 Origin Hijack",
    attackModeForged: "Forged-Origin Leak",
    toggleRov: "RPKI ROV (RFC 6811)",
    toggleAspa: "ASPA Path Guard",
    popDrainStripLabel: "CLICK 3D TOWER OR POP TO DRAIN",
    camWarTable: "War-Table",
    camHijackMacro: "AS64512 Macro",
    camPacificEu: "Pacific-EU",
    camTopDown: "Top-Down Aerial",
    zoomHint: "Ctrl+Scroll",
    motionPause: "Pause",
    motionResume: "Play",
    resetCam: "Reset",
    postureHealthy: "NOMINAL ANYCAST",
    postureBlackhole: "BLACKHOLE · 82.0% HIJACKED",
    postureShielded: "100% DROPPED & HEALED",
    posturePartialLeak: "FORGED LEAK · ENABLE ASPA",
    secRpkiTitle: "STAGE 0 RPKI ROV VS ASPA FORGED-ORIGIN DEBUGGER",
    secRpkiSub: "Verify bitwise IPv4 CIDR maxLength ROAs and catch forged-origin leaks (AS64512 65001) that bypass ROV alone",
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
    bpTitle: "RFC 4271 8-STAGE BEST-PATH TIE-BREAKER INSPECTOR",
    bpSubtitle: "Inspect Weight -> LOCAL_PREF -> AS_PATH -> ORIGIN -> MED -> eBGP>iBGP -> IGP -> RouterID across all 8 PoPs",
    bpPresetDefault: "8-PoP Default",
    bpPresetHijackNoRov: "Hijack (ROV Off)",
    bpPresetHijackWithRov: "Hijack (ROV On)",
    bpPresetForgedAspa: "Forged Leak (ASPA)",
    bpPresetMedTie: "MED / IGP Tie",
    bpToggleRov: "Enforce RPKI ROV",
    bpToggleAspa: "Enforce ASPA",
    bpToggleMed: "Always Compare MED",
    bpWinnerBanner: "SELECTED BEST PATH",
    bpDecidedBy: "DECIDING CRITERION",
    bpWaterfallTitle: "STEP-BY-STEP RFC 4271 ELIMINATION TRACE",
    bpCandidatesTitle: "LOC-RIB CANDIDATE TABLE (EDITABLE)",
    bpReset: "Reset Attributes",
    fcTitle: "ANYCAST POP FAILOVER & AS-PATH PREPENDING LAB",
    fcSubtitle: "Drain IXP PoPs via RFC 8326 Graceful Shutdown, test shortest-RTT attraction, and steer load via AS65001 prepends",
    fcDrainBtn: "Drain PoP",
    fcRestoreBtn: "Restore PoP",
    fcPrependLabel: "AS65001 Prepends",
    fcSurgeLabel: "Traffic Surge",
    fcResetAll: "Restore All 8 PoPs",
    fcFlowsTitle: "BACKBONE FAILOVER & TRAFFIC STEERING FLOWS",
    fcNoFlows: "All 8 PoPs operating at nominal baseline -- zero spillover active.",
    fcWithinCap: "ALL HEALTHY POPS WITHIN CAPACITY SLA",
    fcOverloaded: "CAPACITY OVERLOAD DETECTED -- RESTORE POP OR SHED LOAD",
    attractTitle: "ANYCAST SHORTEST-RTT CLIENT ATTRACTION PROBE",
    convTitle: "BGP CONVERGENCE TIMER & SLA BENCHMARK",
    expTitle: "FRR / BIRD2 CONFIG, ROA VRP JSON & A4 INCIDENT PDF",
    expSubtitle: "Live syntax-valid FRRouting 10.x, BIRD 2.15, RPKI VRP JSON & executive A4 BGP Incident Dossier",
    expCopy: "Copy Config",
    expCopied: "Copied",
    expDownload: "Download File",
    expAuditPdf: "Export A4 PDF",
    expSyncNote: "Synchronized live with active PoP drains, prepends, RPKI ROV & ASPA state.",
    loadingModule: "Loading deep BGP workbench...",
    footerTagline: "Nomad BGP Anycast Wave 11 // Deterministic .NET 10 + TypeScript Twin // Zero External Runtime Telemetry",
    shortcutsTrigger: "Keys ?",
    shortcutsTitle: "NOC STUDIO SHORTCUTS",
    shortcutsClose: "ESC",
    shortcutSpace: "Play / Pause 3D War-Table animation",
    shortcutReset: "Reset 3D War-Table camera",
    shortcutLang: "Toggle EN / VI locale",
    shortcutCutaway: "Toggle AS FIB/TCAM cutaway",
    shortcutLighting: "Toggle Nocturne / Daylight lighting",
    shortcutHelp: "Toggle shortcut panel",
    directorBarLabel: "LIVING BACKBONE",
    phaseAnycastFlow: "LEO Anycast Mesh",
    phaseHijackCut: "AS64512 Hijack",
    phaseBgpReroute: "Laser Quarantine",
    phaseRpkiValid: "Global RPKI Seal",
    phaseAnycastFlowDesc: "Steady Anycast LEO mesh: 3 relay satellites & twin RPKI optical turrets scan clean Tier-1 PoP routes",
    phaseHijackCutDesc: "AS64512 prefix hijack alert: crimson RPKI INVALID laser-fence locks rogue AS as interceptor drones swoop in",
    phaseBgpRerouteDesc: "RPKI ROA laser-fence quarantine & interceptor drone BGP WITHDRAW reroute across golden <80ms bypasses",
    phaseRpkiValidDesc: "Converged global Anycast seal: emerald RPKI verification beams & LEO relays lock all 8 Tier-1 PoPs",
    directorAutoCycle: "Auto-Cycle",
    directorAutoCycleOn: "Auto ON",
    btnDocs: "Docs & Tech",
    btnTourStart: "Tour",
    btnTourActive: "Tour",
    btnSoundOff: "Sound: OFF",
    btnSoundOn: "Sound: ON",
    tourStop0Title: "01 RPKI Turret & Interceptor Drone",
    tourStop1Title: "02 LEO Satellites & Anycast Mesh",
    tourStop2Title: "03 RPKI Laser-Fence & ROA Seal",
    tourStop3Title: "04 BGP War-Table & LEO Overview",
    tourNextStopLabel: "Next",
    shortcutTour: "Toggle 4-stop Guided Camera Tour",
    shortcutSound: "Toggle procedural NOC audio foley",
  },
  vi: {
    brandTitle: "NOMAD BGP ANYCAST",
    brandSubtitle: "Bàn chỉ huy IXP cong 110 độ · RFC 4271 & RPKI/ASPA",
    badgeTwin: "BẢN SAO XÁC ĐỊNH",
    badgeRfc: "AS65001 · RFC 4271 + 6811",
    btnLightingDay: "Sáng ban ngày",
    btnLightingNight: "Đêm hải quân",
    btnCutawayOn: "Đóng mặt cắt",
    btnCutawayOff: "Mặt cắt AS",
    navRpki: "RPKI/ASPA",
    navRfc4271: "RFC 4271",
    navFailover: "Failover",
    navExport: "Xuất tệp",
    kpiIngress: "LƯU LƯỢNG",
    kpiHijacked: "BỊ HIJACK",
    kpiGlobalRtt: "RTT TOÀN CẦU",
    kpiConvergence: "HỘI TỤ BGP",
    railTitle: "PHÒNG TÁC CHIẾN RPKI",
    btnInjectHijack: "Phát động Hijack /24 (AS64512)",
    btnEnforceRpki: "Bật lá chắn RPKI + ASPA",
    btnRestoreClean: "Khôi phục Anycast sạch",
    attackVectorLabel: "KIỂU TẤN CÔNG",
    attackModeOrigin: "Hijack /24 gốc",
    attackModeForged: "Giả mạo AS_PATH",
    toggleRov: "Bật RPKI ROV (RFC 6811)",
    toggleAspa: "Xác thực ASPA",
    popDrainStripLabel: "BẤM THÁP 3D HOẶC POP ĐỂ XẢ TẢI",
    camWarTable: "Bàn chỉ huy",
    camHijackMacro: "Cận AS64512",
    camPacificEu: "Á-Âu Rim",
    camTopDown: "Từ trên cao",
    zoomHint: "Ctrl+Cuộn",
    motionPause: "Dừng",
    motionResume: "Chạy",
    resetCam: "Đặt lại",
    postureHealthy: "ANYCAST ỔN ĐỊNH",
    postureBlackhole: "HỐ ĐEN · 82.0% HIJACK",
    postureShielded: "CHẶN 100% & PHỤC HỒI",
    posturePartialLeak: "RÒ RỈ · CẦN BẬT ASPA",
    secRpkiTitle: "KIỂM ĐỊNH RPKI ROV VÀ CHỐNG GIẢ MẠO ĐƯỜNG ĐI ASPA",
    secRpkiSub: "Kiểm tra bit IPv4 CIDR maxLength ROA và phát hiện rò rỉ giả mạo AS64512 65001 vượt qua ROV đơn lẻ",
    roaTableTitle: "BẢNG CHỨNG CHỈ ROA (VRP) & ASPA",
    popImpactTitle: "GIÁM SÁT VÙNG PHỦ IXP THEO POP",
    chartLatencyTitle: "ĐỘ TRỄ RTT & BIÊN ĐỘ TĂNG THÊM (MS)",
    chartTrafficTitle: "DỊCH CHUYỂN LƯU LƯỢNG & CÔNG SUẤT (GBPS)",
    colPop: "POP",
    colIxp: "TRẠM IXP TIER-1",
    colTraffic: "LƯU LƯỢNG",
    colHijacked: "BỊ HIJACK",
    colState: "TRẠNG THÁI",
    colPath: "CHUỖI AS_PATH",
    colPrefix: "DẢI MẠNG",
    colMaxLen: "ĐỘ DÀI TỐI ĐA",
    colOrigin: "AS GỐC",
    colTa: "TỔ CHỨC TIN CẬY",
    bpTitle: "BỘ KIỂM ĐỊNH CHỌN TUYẾN 8 BƯỚC RFC 4271",
    bpSubtitle: "Theo dõi Weight -> LOCAL_PREF -> AS_PATH -> ORIGIN -> MED -> eBGP>iBGP -> IGP -> RouterID trên 8 PoP",
    bpPresetDefault: "Mặc định 8 PoP",
    bpPresetHijackNoRov: "Hijack (Tắt ROV)",
    bpPresetHijackWithRov: "Chặn (Bật ROV)",
    bpPresetForgedAspa: "Giả mạo (ASPA)",
    bpPresetMedTie: "Phân định MED",
    bpToggleRov: "Bật RPKI ROV",
    bpToggleAspa: "Bật ASPA",
    bpToggleMed: "So sánh MED chung",
    bpWinnerBanner: "TUYẾN TỐT NHẤT ĐƯỢC CHỌN",
    bpDecidedBy: "TIÊU CHÍ QUYẾT ĐỊNH",
    bpWaterfallTitle: "LUỒNG LOẠI TRỪ TỪNG BƯỚC RFC 4271",
    bpCandidatesTitle: "BẢNG LOC-RIB ỨNG VIÊN (CHỈNH TRỰC TIẾP)",
    bpReset: "Đặt lại thuộc tính",
    fcTitle: "FAILOVER POP ANYCAST & AS-PATH PREPENDING",
    fcSubtitle: "Xả tải PoP bằng RFC 8326 Graceful Shutdown, đo hút lưu lượng RTT ngắn nhất và điều hướng prepend AS65001",
    fcDrainBtn: "Xả tải PoP",
    fcRestoreBtn: "Khôi phục PoP",
    fcPrependLabel: "Prepend AS65001",
    fcSurgeLabel: "Hệ số tải",
    fcResetAll: "Khôi phục 8 PoP",
    fcFlowsTitle: "LUỒNG CHUYỂN MẠCH BACKBONE & ĐIỀU HƯỚNG",
    fcNoFlows: "Cả 8 PoP đang hoạt động ổn định -- chưa phát sinh chuyển mạch tải.",
    fcWithinCap: "TẤT CẢ POP ĐỀU TRONG NGƯỠNG CÔNG SUẤT SLA",
    fcOverloaded: "QUÁ TẢI CÔNG SUẤT -- CẦN KHÔI PHỤC POP HOẶC GIẢM TẢI",
    attractTitle: "KIỂM THỬ HÚT LƯU LƯỢNG ANYCAST RTT NGẮN NHẤT",
    convTitle: "THỜI GIAN HỘI TỤ BGP & ĐỐI CHIẾU SLA",
    expTitle: "CẤU HÌNH FRR / BIRD2, ROA JSON & BÁO CÁO PDF A4",
    expSubtitle: "Sinh trực tiếp FRRouting 10.x, BIRD 2.15, VRP JSON và hồ sơ sự cố BGP chuẩn in A4",
    expCopy: "Sao chép",
    expCopied: "Đã chép",
    expDownload: "Tải tệp",
    expAuditPdf: "Xuất PDF A4",
    expSyncNote: "Đồng bộ trực tiếp theo trạng thái xả tải PoP, prepend, RPKI ROV và ASPA.",
    loadingModule: "Đang tải mô-đun phân tích BGP...",
    footerTagline: "Nomad BGP Anycast Wave 11 // Bản sao xác định .NET 10 + TypeScript // Không kết nối ngoài",
    shortcutsTrigger: "Phím ?",
    shortcutsTitle: "PHÍM TẮT NOC STUDIO",
    shortcutsClose: "ESC",
    shortcutSpace: "Chạy / Dừng mô phỏng 3D",
    shortcutReset: "Đặt lại góc nhìn 3D",
    shortcutLang: "Chuyển ngôn ngữ EN / VI",
    shortcutCutaway: "Bật / Tắt mặt cắt lõi FIB/TCAM",
    shortcutLighting: "Đổi ánh sáng Đêm / Ban ngày",
    shortcutHelp: "Mở / Đóng bảng phím tắt",
    directorBarLabel: "TRỤC QUANG TỰ TRỊ",
    phaseAnycastFlow: "Lưới Anycast LEO",
    phaseHijackCut: "Hijack AS64512",
    phaseBgpReroute: "Cách Ly & Chuyển Tuyến",
    phaseRpkiValid: "Niêm Phong RPKI",
    phaseAnycastFlowDesc: "Lưới Anycast LEO ổn định: 3 vệ tinh chuyển tiếp & cặp tháp quang RPKI quét tuyến Tier-1 sạch",
    phaseHijackCutDesc: "Cảnh báo hijack tiền tố AS64512: hàng rào laser RPKI đỏ khóa dị thường, drone đánh chặn áp sát",
    phaseBgpRerouteDesc: "Cách ly hàng rào laser RPKI ROA & drone đánh chặn phát BGP WITHDRAW chuyển tuyến vàng <80ms (0% rớt)",
    phaseRpkiValidDesc: "Niêm phong Anycast toàn cầu hội tụ: tia xác thực RPKI ngọc lục bảo & vệ tinh LEO khóa chặt 8 PoP",
    directorAutoCycle: "Tự Động",
    directorAutoCycleOn: "Tự Động BẬT",
    btnDocs: "Tài Liệu",
    btnTourStart: "Tham Quan",
    btnTourActive: "Tham Quan",
    btnSoundOff: "Âm Thanh: TẮT",
    btnSoundOn: "Âm Thanh: BẬT",
    tourStop0Title: "01 Tháp Laser RPKI & Drone Chuyển Tuyến",
    tourStop1Title: "02 Vệ Tinh Chuyển Tiếp LEO & Lưới Anycast",
    tourStop2Title: "03 Hàng Rào Laser RPKI & Niêm Phong Mật Mã",
    tourStop3Title: "04 Toàn Cảnh Bàn BGP & Trục Quang Quỹ Đạo",
    tourNextStopLabel: "Tiếp",
    shortcutTour: "Bật / Tắt tham quan camera 4 điểm",
    shortcutSound: "Bật / Tắt âm thanh mô phỏng NOC",
  },
};
