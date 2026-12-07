# 04. Kỹ Năng Kỹ Thuật Đã Dùng / Engineering Skills Matrix

> Bản đồ năng lực **Solution Architect & Senior/Master Full-Stack / 3D Systems Engineer** được chứng minh trực tiếp qua mã nguồn thực tế trong kho lưu trữ **`nomad-bgp-anycast`** của **Trương Văn Tình**.
>
> Concrete Solution Architect & Senior/Master engineering competencies demonstrated directly in the real `nomad-bgp-anycast` codebase by **Truong Van Tinh**.

---

## 1. Kiến Trúc Mạng & Hệ Thống Phân Tán / Network Protocol & Distributed Systems

| Kỹ Năng / Competency | Minh Chứng Thực Tế Trong Mã Nguồn / Codebase Evidence | Tác Động Kiến Trúc / Architectural Impact |
| --- | --- | --- |
| **BGP-4 RFC 4271 Decision Engine** | `services/bgp-engine-dotnet/src/NomadBgp.Core/Engines/Rfc4271BestPathEngine.cs` & `web/nomad-noc/src/engine/rfc4271.ts` | Hiện thực trọn vẹn 8 bước phân định kèm dấu vết loại trừ từng bước (`BestPathStep`) và kiểm soát `alwaysCompareMed` |
| **RPKI ROV (RFC 6811) & Bitwise IPv4 CIDR** | `RpkiRovHijackEngine.cs` & `rpkiHijack.ts` (`parseIpv4Cidr`, `isSubnetOf`, `validateRouteOrigin`) | So khớp dải mạng bằng mặt nạ 32-bit không dấu chính xác ở cấp bit, xác thực `maxLength` không dựa vào thư viện ngoài |
| **ASPA Upstream Path Verification** | `verifyAsPathAspa` trong `rpkiHijack.ts` & `RpkiRovHijackEngine.cs` | Tự động nén AS lặp do prepending và phát hiện tấn công giả mạo nguồn (`AS64512 65001`) vượt mặt ROV truyền thống |
| **Graph Theory & Capacity-Aware Failover** | `buildRttMatrix` (Floyd-Warshall) trong `topology.ts` & thuật toán 2 lượt `softCap 92%` / `hardCap 100%` trong `anycastFailover.ts` | Bảo đảm định tuyến lại lưu lượng Anycast theo RTT ngắn nhất mà vẫn kiểm soát được nguy cơ quá tải dây chuyền |
| **Fiber Optics & BGP Convergence Modeling** | `bgpConvergence.ts` / `BgpConvergenceEngine.cs` (Haversine `6371 km`, `200 km/ms`, RFC 8326, BFD `150 ms` vs Hold `9000 ms`) | Định lượng rõ chênh lệch độ trễ và cửa sổ mất gói giữa RPKI local drop, graceful drain và đứt liên kết cứng |
| **Production Router Config Automation** | `RouterConfigExporter.cs` & `configExport.ts` | Tự động tổng hợp cấu hình chuẩn thực chiến cho **FRRouting 10.x (`bgpd.conf`)**, **BIRD 2.15 (`bird.conf`)** và **VRP JSON** |

---

## 2. Kiến Trúc Full-Stack, Hợp Đồng API & Song Sinh Xác Định / Full-Stack & Contract Rigor

| Kỹ Năng / Competency | Minh Chứng Thực Tế Trong Mã Nguồn / Codebase Evidence | Tác Động Kiến Trúc / Architectural Impact |
| --- | --- | --- |
| **`.NET 10` Minimal API & Static Analysis** | `NomadBgp.Core.csproj` (`net10.0`, `<Nullable>enable</Nullable>`, `<TreatWarningsAsErrors>true</TreatWarningsAsErrors>`, `<AnalysisLevel>latest</AnalysisLevel>`) & `Program.cs` | Ép 0 cảnh báo biên dịch, phân tách sạch tầng Domain Core (`NomadBgp.Core`) khỏi tầng HTTP API (`NomadBgp.Api`) |
| **OpenAPI 3.1.0 & ADR Documentation** | `openapi/openapi.yaml`, `docs/ADR-001-RFC4271-BGP-And-RPKI-ROV.md`, `docs/ADR-002-Anycast-Failover-Traffic-Engineering.md` | Khóa hợp đồng dữ liệu minh bạch và lưu vết mọi quyết định kiến trúc cùng đánh đổi kỹ thuật |
| **Cross-Language Bit-for-Bit Parity** | `tests/golden_vectors.json`, `GoldenVectorsParityTests.cs` (C#), `goldenVectors.test.ts` (TS) | Đảm bảo đầu ra giữa `.NET 10` server và TypeScript SPA trùng khớp tuyệt đối trên hàng chục vector kiểm chuẩn |
| **Strict TypeScript 5.7 & React 18 Patterns** | `tsconfig.json` (`strict`, `noUnusedLocals`, `noUnusedParameters`), `App.tsx`, `WorkbenchDeep.tsx` | Quản lý trạng thái rõ ràng bằng `useMemo`, `useImperativeHandle`, `React.lazy` + `Suspense`, `createPortal` |
| **Containerization & Health Checks** | `services/bgp-engine-dotnet/Dockerfile`, `docker-compose.yml` | Đóng gói triển khai lặp lại được với healthcheck tự động `curl -fsS http://localhost:5146/health` |

---

## 3. Đồ Họa 3D Thời Gian Thực, Toán Hình Học & Shader GLSL / Real-Time 3D & Graphics Math

| Kỹ Năng / Competency | Minh Chứng Thực Tế Trong Mã Nguồn / Codebase Evidence | Tác Động Kiến Trúc / Architectural Impact |
| --- | --- | --- |
| **Parametric Curved Surface & Cartography** | `warTableReliefTexture.ts` (`uvToCurvedWarTable`, `createCurvedWarTableGeometry`, `createCurvedWarTableChassisGeometry`) | Thiết kế bàn cong toàn cảnh 110 độ có song ánh liên tục `(lat, lon) <-> (u, v)` và pháp tuyến đơn vị chính xác |
| **Custom GLSL Fragment & Vertex Shaders** | `warTableShaders.ts` (5 shader programs: Relief, PacketStreamBus, VolumetricField, SectionCutaway, NocAmbientDeck) | Dựng hiệu ứng sóng quét mật mã, xoáy plasma, mặt cắt `uClipPlane` với nét poche mà không cần thư viện post-processing nặng |
| **Procedural PBR & PMREM IBL Synthesis** | `proceduralPbrFoundry.ts` (7 PBR stacks, FBM tuần hoàn), `proceduralPmrem.ts` (`ObsidianLabPMREM`, `ClinicalDaylightPMREM`) | Tạo 28+ texture PBR & môi trường phản chiếu kim loại hoàn toàn bằng toán học, 0 phụ thuộc tài nguyên ảnh ngoài |
| **Autonomous Hardware Rigging & Optical Choreography** | `livingNocActors.ts`, `nocActivityDirector.ts`, `bgpGuidedTour.ts` & `bgpAudioFoley.ts` (Twin RPKI Laser-Fence Turrets, 3 LEO Satellites, 3 Interceptor Drones, C2 camera tour, Web Audio foley) | Diễn hoạt trục xương sống Internet tự trị 3D bằng khí tài phần cứng đúng ngữ cảnh, khớp gimbal 2 trục giải tích không tốn ma trận, đồng bộ 4 pha định tuyến và âm thanh thủ tục |
| **3D-to-2D Spatial Projection & Raycasting** | `spatialToolsOverlay.ts` (`projectSingleCalloutPin`) & `BgpWarTable3D.tsx` | Chiếu tọa độ 3D ra đường dẫn SVG + thẻ gọi trực tiếp qua DOM refs trong `rAF` mà không gọi React `setState` mỗi khung hình |

---

## 4. Kỹ Thuật Tối Ưu Hiệu Năng / Performance & Adaptive Runtime Engineering

- **Zero PointLight Lighting Discipline**: Chỉ sử dụng `2 DirectionalLight + 1 HemisphereLight + PMREM IBL`, triệt tiêu gánh nặng đa nguồn sáng động trên shader mảnh.
- **SwiftShader & Hardware Tier Adaptation (`studioStageRuntime.ts`)**: Tự phát hiện GPU phần mềm (`detectRenderTier`), điều chỉnh DPR, kích thước shadow map, dùng **`WebGL2 fenceSync`** chống nghẽn pipeline, và hạ DPR động khi iGPU gặp slow-streak.
- **Zero-Allocation Frame Loop**: Tái sử dụng `StageScratchPool`, gom draw calls bằng `InstancedMesh` và `mergeGeometriesSimple`, chặn `dt` tối đa `0.05s` và nội suy mũ `1 - exp(-k * dt)` chuẩn hóa cho cả 60Hz và 120Hz.
- **Resource Lifecycle & Memory Leak Prevention**: Quản lý hủy tập trung qua `DisposableRegistry` và `disposeThreeSceneGraph`, bảo đảm `0` rò rỉ geometry/material/texture khi unmount.
- **Modal GPU Pause & Lean Initial Bundle**: Sự kiện `tvt:pause-bg-webgl` hạ tải WebGL xuống `0%` khi mở tài liệu; Rollup `manualChunks` tách gọn `react-vendor`, `three-core`, `workbench-deep` và lazy-load `ProjectDocsDrawer`.

---

## 5. Bảo Mật, Chất Lượng Mã Nguồn & CI/CD / Security, Testing & DevOps Rigor

| Hạng Mục / Pillar | Tiêu Chuẩn Áp Dụng / Standard Enforced | Kiểm Chứng Tự Động / Automated Verification |
| --- | --- | --- |
| **OWASP Strict CSP & Zero XSS** | `index.html` Strict CSP (`object-src 'none'`), `escapeHtml` khi xuất HTML A4, **0 raw HTML DOM injection** trong React & Docs Reader | Kiểm tra mã tĩnh & kiểm thử đơn vị `projectDocs.test.ts` |
| **Bilingual EN/VI & Zero Emoji UI** | Toàn bộ nhãn `TRANSLATIONS.en`/`vi` khớp 100% khóa và không chứa ký tự emoji/dingbat | Khẳng định tự động trong `warTableGraphics.test.ts`, `wave9Smoothness.test.ts` & `projectDocs.test.ts` |
| **Automated Test Pyramid** | Backend `xUnit` + `WebApplicationFactory` (`NomadBgp.Tests`) + Frontend `Vitest` (9 test files gồm BGP, RPKI, Failover, Golden Vectors, Smoothness, Graphics, Director, Docs) | Chạy tự động trên mọi push/PR qua `.github/workflows/ci-and-deploy.yml` |
| **Zero-Proxy Playwright Visual QA** | Kiểm thử trình duyệt thật ở `1440x900` (desktop) & `390x844` (mobile): `0` console error, `0` page error, `0px` horizontal overflow, mở & chuyển đủ 4 tab tài liệu | Script `qa_docs.py` + kiểm duyệt ảnh chụp trực tiếp (`01_closed_with_launcher.png`, `02_docs_modal_open.png`) |
| **Continuous Deployment** | GitHub Actions 3 job (`backend-dotnet-ci` + `frontend-noc-ci` -> `deploy-pages`) | Chỉ triển khai lên GitHub Pages khi cả backend `.NET 10` và frontend `React/TS` đạt 100% xanh |
