# 03. Công Nghệ Bên Trong / Tech Stack & System Architecture

> Phân tích kiến trúc song sinh xác định `.NET 10` + `TypeScript`, các thuật toán định tuyến mạng cốt lõi, hệ thống 5 bộ shader GLSL tùy chỉnh + 7 bộ vật liệu PBR thủ tục, chiến lược giữ mượt **60 FPS trên cả GPU rời lẫn SwiftShader (0 PointLight)** và kỷ luật bảo mật OWASP Strict CSP của **Nomad BGP Anycast v3.0**.
>
> Deep technical breakdown of the deterministic `.NET 10` + `TypeScript` dual-runtime architecture, core routing engines, custom GLSL/PBR 3D pipeline, 60 FPS GPU & SwiftShader anti-lag discipline (0 PointLights), and OWASP Strict CSP hardening.

---

## 1. Ngăn Xếp Công Nghệ Chính Xác / Exact Technology Stack

| Lớp / Layer | Công Nghệ & Phiên Bản Thực Tế / Exact Versions | Vai Trò Trong Hệ Thống / Role |
| --- | --- | --- |
| **Frontend UI** | `react@^18.3.1`, `react-dom@^18.3.1`, `typescript@^5.7.3` (`strict: true`, `noUnusedLocals`, `noUnusedParameters`) | Giao diện NOC song ngữ `EN/VI`, lazy code-splitting, Zero-HTML-injection |
| **3D Graphics Engine** | `three@^0.172.0` (`@types/three@^0.172.0`), WebGL2, 5 custom GLSL shaders | Bàn tác chiến cong 110 độ, 7 PBR stacks, 2 PMREM IBL, khí tài 3D tự trị (Tháp Laser RPKI, Vệ tinh LEO, Drone) |
| **Build & Bundler** | `vite@^6.2.0`, `@vitejs/plugin-react@^4.3.4`, Rollup `manualChunks` (`es2022`) | Chia chunk tách biệt `react-vendor`, `three-core`, `workbench-deep`, `ProjectDocsDrawer` |
| **Frontend Test** | `vitest@^3.0.7` (`environment: "node"`) | Kiểm thử thuật toán BGP/RPKI/Failover, đồ họa, mượt 60 FPS, Living Director & Docs |
| **Backend Engine** | `.NET 10.0` (`net10.0`), ASP.NET Core Minimal API (`NomadBgp.Api` + `NomadBgp.Core`), `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>`, `<AnalysisLevel>latest</AnalysisLevel>` | 5 Singleton engines + 8 REST endpoints chuẩn hóa `OpenAPI 3.1.0` (`openapi/openapi.yaml`) |
| **Backend Test** | `xUnit` + `WebApplicationFactory` (`NomadBgp.Tests`, 5 test suites) | Kiểm thử đơn vị, tích hợp API HTTP và đối soát chéo `tests/golden_vectors.json` |
| **DevOps & CI/CD** | `Docker` (`docker-compose.yml`, port `5146`, healthcheck `/health`), GitHub Actions (`.NET 10` + `Node.js 22`) -> GitHub Pages | Build & test 2 chiều tự động trước khi triển khai tĩnh không máy chủ |

---

## 2. Kiến Trúc Song Sinh Xác Định / Dual-Runtime Deterministic Twin Architecture

Dự án áp dụng mô hình **Deterministic Dual-Runtime Twin**: cùng một đồ thị 8 PoP / 12 liên kết xương sống và cùng 5 thuật toán cốt lõi được hiện thực song song bằng **C# `.NET 10`** (phục vụ REST API & container) và **TypeScript** (chạy trực tiếp 0 độ trễ mạng trong trình duyệt tĩnh GitHub Pages), được khóa chặt độ khớp từng bit bởi tập kiểm chuẩn **`tests/golden_vectors.json`**:

```text
+-----------------------------------------------------------------------------------+
|                        NOMAD BGP ANYCAST v3.0 MONOREPO                            |
+-----------------------------------------+-----------------------------------------+
|  BACKEND: services/bgp-engine-dotnet    |  FRONTEND: web/nomad-noc (React + 3D)   |
|  (.NET 10 Minimal API, Port 5146)       |  (GitHub Pages Static SPA, Strict CSP)  |
+-----------------------------------------+-----------------------------------------+
|  NomadBgp.Core/Data/GlobalTier1Graph.cs |  src/engine/topology.ts                 |
|  NomadBgp.Core/Engines/                 |  src/engine/                            |
|   - RpkiRovHijackEngine.cs      <=======|=====>  rpkiHijack.ts                    |
|   - Rfc4271BestPathEngine.cs    <=======|=====>  rfc4271.ts                       |
|   - AnycastFailoverEngine.cs    <=======|=====>  anycastFailover.ts               |
|   - BgpConvergenceEngine.cs     <=======|=====>  bgpConvergence.ts                |
|   - RouterConfigExporter.cs     <=======|=====>  configExport.ts                  |
|                                         |                                         |
|  NomadBgp.Api/Program.cs (8 Endpoints)  |  src/engines/nocActivityDirector.ts     |
|  openapi/openapi.yaml (OpenAPI 3.1.0)   |  src/graphics/ (WebGL2 + GLSL + PBR)    |
+-----------------------------------------+-----------------------------------------+
                          \                                /
                           v                              v
                     [ tests/golden_vectors.json (Wave 11 Schema) ]
                     Bit-for-Bit Cross-Language Parity Verification
```

### Danh Mục 8 Endpoint REST API (`.NET 10` Minimal API)
- `GET /health` -- Trạng thái dịch vụ, số lượng PoP (`8`), ROA (`4`), ASPA (`3`).
- `GET /api/v1/topology` -- Đồ thị 8 PoP Tier-1 IXP, 12 liên kết xương sống, hồ sơ `AS64512`, bảng ROA/ASPA và danh sách tuyến ứng viên mặc định.
- `POST /api/v1/bgp/best-path` -- Thực thi chọn tuyến RFC 4271 8 bước + Stage 0 RPKI/ASPA.
- `POST /api/v1/bgp/simulate-hijack` -- Mô phỏng `/24 Origin Hijack` hoặc `Forged-Origin Path Leak`.
- `POST /api/v1/anycast/failover` -- Tính toán chuyển mạch PoP theo sức chứa và AS-path prepending.
- `POST /api/v1/bgp/export-frr` -- Xuất `bgpd.conf` (FRRouting 10.x), `bird.conf` (BIRD 2.15) và VRP JSON.
- `POST /api/v1/anycast/attract` -- Tính điểm PoP Anycast gần nhất theo công thức Haversine.
- `POST /api/v1/bgp/convergence` -- Tính thời gian hội tụ BGP, cửa sổ rớt gói và lượng gói withdrawal.

---

## 3. Các Động Cơ Thuật Toán Cốt Lõi / Core Routing & Telemetry Engines

1. **RPKI ROV Bitwise IPv4 CIDR & ASPA (`rpkiHijack.ts` / `RpkiRovHijackEngine.cs`)**:
   - Phân tích CIDR IPv4 thành số nguyên không dấu 32-bit bằng phép dịch bit `((raw << 8) | octet) >>> 0` và mặt nạ `(0xffffffff << (32 - prefixLength)) >>> 0`.
   - Kiểm tra bao hàm dải mạng con `isSubnetOf` và ngưỡng `prefixLength <= roa.maxLength` để trả về `VALID`, `INVALID`, hoặc `NOT_FOUND`.
   - **ASPA Verification**: Nén các AS lặp liên tiếp (do prepending), sau đó duyệt từng cặp liền kề `(customerAsn -> upstreamAsn)` từ cuối chuỗi `AS_PATH` về đầu để đối chiếu với danh sách nhà cung cấp được ủy quyền (`AS65001 -> [174, 1299, 2914, 3356]`). Bắt chính xác bước nhảy trái phép `AS64512 <- AS65001`.
2. **RFC 4271 8-Stage Tie-Breaker (`rfc4271.ts` / `Rfc4271BestPathEngine.cs`)**:
   - Stage 0 lọc bỏ ứng viên `ROV INVALID` hoặc `ASPA INVALID` trước khi so sánh.
   - Stages 1--8: `Weight (max)` -> `LOCAL_PREF (max)` -> `AS_PATH length (min)` -> `ORIGIN (IGP=0 < EGP=1 < INCOMPLETE=2)` -> `MED (min, tôn trọng alwaysCompareMed hoặc cùng neighbor ASN đầu tiên)` -> `PEER_TYPE (EBGP=0 < IBGP=1)` -> `IGP_METRIC (min)` -> `ROUTER_ID (min uint32)`.
3. **Floyd-Warshall RTT & Two-Pass Capacity Failover (`topology.ts`, `anycastFailover.ts`)**:
   - Tiền tính ma trận RTT ngắn nhất giữa mọi cặp PoP bằng **Floyd-Warshall** trên 12 liên kết backbone (`buildRttMatrix`).
   - Lượt 1 (**Soft-Cap Pass 92%**): Phân bổ lưu lượng từ PoP xả tải (100%) hoặc PoP prepend (`min(72%, prepends * 16%)`) vào các PoP khỏe mạnh gần nhất theo thứ tự tăng dần RTT mà không vượt ngưỡng mềm `92%`.
   - Lượt 2 (**Hard-Cap 100% & Overflow Telemetry**): Nếu còn dư, tiếp tục lấp đến `100%` công suất trước khi đánh dấu `OVERLOADED` và kích hoạt cảnh báo vi phạm capacity SLA.
4. **Haversine Fiber Attraction & Convergence SLA (`bgpConvergence.ts`)**:
   - Khoảng cách vòng cung lớn trên bán kính Trái Đất `6,371 km`, độ trễ sợi quang silica `200 km/ms` (`fiberRtt = 2 * km / 200`), cộng `0.5 * baselineRttMs` và phạt `+18.0 ms` cho mỗi lần `AS65001` prepend.
   - Mô hình hội tụ tính toán cho 3 kịch bản: `RPKI_ROV_LOCAL_DROP` (`12 + 0.002 * routes ms`, `0 ms` loss), `GRACEFUL_SHUTDOWN_DRAIN` (RFC 8326), và `HARD_LINK_FAILURE` (so sánh Fast BFD `150 ms` với BGP Hold Timer `9,000 ms`).

---

## 4. Kiến Trúc Đồ Họa 3D WebGL2, GLSL & PBR / 3D Graphics Architecture

### 5 Bộ Shader GLSL Chuyên Dụng (`src/graphics/warTableShaders.ts`)
Đăng ký `7` mã định danh shader tùy chỉnh (`tvtCustomShader`) cho hệ thống đo đạc telemetry:
1. **`WarTableReliefGLSL`**: Đọc duy nhất `1` texture nổi 512x512 (`uReliefMap`: `R=elevation`, `G=coastGlow`, `B=bathymetry`, `A=ixpHalo`) -- loại bỏ hoàn toàn vòng lặp lục địa theo pixel; dựng lưới kinh vĩ độ chống răng cưa `fwidth`, sóng lan truyền lây nhiễm đỏ `AS64512`, sóng quét xác thực ngọc lục bảo `uRpkiSweepRadius`, và Fresnel viền kính bazan.
2. **`PacketStreamBusGLSL` (Modes `0`, `1`, `2`)**: Chạy xung quang học 2 tần số dọc các ống cung Bezier gộp (`0=Anycast xanh/vàng`, `1=Failover hổ phách`, `2=Hijack đỏ thẫm`).
3. **`VolumetricFieldGLSL` (Modes `fresnel-barrier` & `hijack-vortex`)**: Lưới lục giác Fresnel cho 8 vòm khiên RPKI và phễu xoáy plasma 2 chuỗi xoắn cho `AS64512`.
4. **`SectionCutawayGLSL`**: Mặt phẳng cắt tọa độ thế giới (`uClipPlane` + `discard`) với bề mặt cắt mặt trong (`!gl_FrontFacing`) tô nét gạch kỹ thuật (`poche`) và viền phát sáng vàng kim (`uRimColor`) để lộ lớp đồng FIB/TCAM.
5. **`NocAmbientDeckGLSL`**: Vòm phòng chỉ huy NORAD pha trộn mượt giữa Đêm Hải Quân và Sáng Ban Ngày kèm dải ánh sáng báo động đỏ quanh đường chân trời khi xảy ra blackhole.

### Ánh Xạ Bàn Cong 110 Độ & 7 Bộ Vật Liệu PBR Thủ Tục
- **`warTableReliefTexture.ts`**: Biểu diễn ánh xạ đơn điệu từng đoạn song ánh 1:1 giữa `(lat, lon)` và UV `(u, v)` (`LON_BREAKPOINTS`, `LAT_BREAKPOINTS`), mở rộng nhẹ hành lang peering dày đặc Châu Âu (`LON/AMS/FRA/AS64512`) và Đông Nam Á (`SIN/SGN`), trải lên mặt bàn hình quạt cung `110 deg` (`innerRadius=6.4`, `outerRadius=13.0`, độ nghiêng bắc `+0.72`).
- **`proceduralPbrFoundry.ts`**: Sinh `7` bộ bản đồ PBR hoàn toàn thủ tục bằng nhiễu FBM tuần hoàn (`DataTexture` 256x256, `normalScale = 0.22 <= 0.28`): `brushed-titanium`, `anodized-obsidian`, `champagne-gold`, `copper-pcb` (kèm `emissiveMap`), `architectural-concrete`, `forged-carbon`, và `optical-breadboard` (`28+` texture GPU, không tải bất kỳ ảnh ngoài nào).
- **`proceduralPmrem.ts`**: Nướng sẵn 1 lần duy nhất lúc khởi tạo cả 2 môi trường IBL (`ObsidianLabPMREM` và `ClinicalDaylightPMREM`) -- **0 lần nướng lại trong `rAF`**.

---

## 5. Chiến Lược Chống Lag 60 FPS & SwiftShader / 60 FPS Anti-Lag Engineering

Toàn bộ vòng đời WebGL2 được điều phối tập trung trong `src/graphics/studioStageRuntime.ts` theo các nguyên tắc khắt khe:

1. **Tuyệt Đối 0 `PointLight` (Zero PointLights)**:
   - Sân khấu chỉ dùng đúng **`1` Key `DirectionalLight` (đổ bóng) + `1` Rim `DirectionalLight` + `1` `HemisphereLight`** kết hợp môi trường IBL PMREM và độ phát quang nhẹ (`emissive`) trên cặp tháp quang học RPKI, vệ tinh LEO, drone đánh chặn và màn hình Route-Reflector. Điều này giữ chi phí fragment shader ở mức tối thiểu trên cả iGPU lẫn SwiftShader.
2. **Phát Hiện Tầng Phần Cứng Tự Động (`detectRenderTier`)**:
   - **`high-gpu`**: `maxDpr <= 1.5` (`<= 1.25` trên GPU tích hợp), shadow map `2048x2048` `PCFSoftShadowMap`. Nếu phát hiện 6 khung hình liên tiếp `> 24ms`, `stepDownHardwareQuality()` tự động hạ tỷ lệ `hwDprScale` (`0.85 -> 0.72`) và khóa `shadowMap.autoUpdate = false`.
   - **`balanced-swiftshader`**: Nhận diện trình dựng phần mềm (`swiftshader|llvmpipe|mesa|swrast`), ép `maxDpr = 1.0`, shadow map `512x512` `PCFShadowMap`, `shadowAutoUpdate = false`, giãn nhịp `140 ms`, và chèn hàng rào đồng bộ không chặn **`WebGL2 fenceSync`** (`SYNC_GPU_COMMANDS_COMPLETE`) ngăn hàng đợi lệnh GPU bị nghẽn.
3. **Zero rAF Heap Allocations & Draw-Call Batching**:
   - Toàn bộ biến toán học trong `rAF` dùng chung `StageScratchPool` và các scratch `Vector3`/`Quaternion`/`Matrix4` cấp phát trước trong `livingNocActors.ts`.
   - Gom nhóm hình học bằng `InstancedMesh` (`32` cyan jets, `16` withdrawal packets, `20` golden jets, `32` sườn tháp IXP, `16` chip TCAM ASIC, `13` trụ lan can, `8` chân bàn, `6` pít-tông thủy lực) và `mergeGeometriesSimple` cho toàn bộ ống quang học.
   - Chặn `dt` chặt chẽ trong `[0, 0.05s]` (`clampDeltaTime`) và nội suy tắt dần độc lập tần số quét (`1 - exp(-speed * dt)`), bảo đảm chuyển động giống hệt nhau giữa màn hình 60Hz và 120Hz.
4. **0% GPU Khi Không Cần Thiết & Tạm Dừng Khi Mở Modal**:
   - Tự dừng vòng lặp khi ẩn tab (`visibilitychange`), cuộn khỏi khung nhìn (`IntersectionObserver`), trong lúc cuộn trang nhanh (`scrollingUntilMs`), và lắng nghe sự kiện **`tvt:pause-bg-webgl`** để đóng băng hoàn toàn GPU về **0%** khi mở `ProjectDocsDrawer`.
   - **Zero `backdrop-filter`** trên mọi phần tử HUD và modal, tránh tái tổng hợp mặt kính tốn GPU trên WebGL2.
   - Đồng hồ đo hiệu năng đơn nguồn **`UnifiedFpsTracker`**: Bỏ qua 3 frame biên dịch shader ban đầu, làm mượt EMA và lượng tử hóa nhất quán giữa `FPS` và `cpuMs` cùng bộ kiểm tra 5 tia tầm nhìn Hero (`evaluateHeroLineOfSight`).

---

## 6. Bảo Mật OWASP Strict CSP & Tối Ưu Gói Tải / Security & Code Splitting

- **Strict Content Security Policy (`index.html`)**:
  ```http
  default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline';
  font-src 'self' data:; img-src 'self' data: blob:; connect-src 'self';
  object-src 'none'; base-uri 'self'; form-action 'self';
  ```
- **Zero External Runtime Telemetry**: Không gọi Google Fonts, không gọi CDN ảnh/HDRI ngoài, không gửi dữ liệu theo dõi ra ngoài.
- **Zero HTML Injection (SAST Clean)**: Toàn bộ giao diện React kể cả trình đọc tài liệu `ProjectDocsDrawer.tsx` render Markdown bằng **100% cây React JSX thuần** -- tuyệt đối không dùng các điểm tiêm HTML thô vào DOM hay `eval`.
- **Chiến Lược Chia Gói Tải (Rollup `manualChunks` + `React.lazy`)**:
  - `T=0` chỉ tải lõi nhỏ gọn (`index`, `react-vendor`, `three-core`).
  - `WorkbenchDeep` (`workbench-deep` chunk) được hoãn tải sau khung vẽ Hero đầu tiên (`rAF + 180ms`).
  - `ProjectDocsDrawer` cùng 4 tệp `.md?raw` chỉ được tải lười (`React.lazy`) khi người dùng chủ động nhấn mở `Docs & Tech`.
