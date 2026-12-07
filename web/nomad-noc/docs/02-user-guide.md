# 02. Hướng Dẫn Sử Dụng / Interactive User Guide

> Tài liệu hướng dẫn từng bước cách vận hành **Nomad BGP Anycast NOC Studio** từ thanh tiêu đề, tương tác trực tiếp trên bàn tác chiến 3D cong 110 độ, kịch bản Trục Quang Tự Trị (Living Backbone), phòng tác chiến RPKI cho tới 4 phân hệ phân tích chuyên sâu và chạy backend `.NET 10`.
>
> Step-by-step operational walkthrough covering the Masthead controls, 3D Curved War-Table manipulation, Living Backbone autonomous hardware choreography phases, RPKI War Room rail, 4 deep BGP workbenches, and local `.NET 10` API execution.

---

## 1. Bố Cục Giao Diện & Thanh Tiêu Đề / Layout & Masthead Controls

Thanh tiêu đề (`.noc-masthead`) nằm cố định phía trên bàn 3D và cung cấp các nút thao tác tức thời không che khuất sân khấu:

| Điều Khiển / Control | Phím Tắt / Key | Chức Năng / Function |
| --- | --- | --- |
| `Noon Lighting` / `Naval Night` (`Sáng ban ngày` / `Đêm hải quân`) | `D` | Chuyển mượt giữa 2 chế độ ánh sáng PMREM + shader (`nocturne` hải quân đêm và `daylight` sáng ban ngày) |
| `AS Cutaway` / `Close Cutaway` (`Mặt cắt AS`) | `C` | Kích hoạt 6 pít-tông thủy lực nâng mặt bàn kính bazan lên `+1.15m`, để lộ lớp bo mạch đồng FIB và 16 chip TCAM Router ASIC bên dưới |
| `RPKI/ASPA`, `RFC 4271`, `Failover`, `Export` | -- | Cuộn mượt tới đúng phân hệ phân tích sâu bên dưới bàn 3D |
| `Docs & Tech` / `Tài Liệu` | -- | Mở trình đọc Hồ Sơ Kỹ Thuật 4 tài liệu tích hợp (tự động tạm dừng WebGL nền về 0% GPU trong lúc đọc) |
| `Keys ?` / `Phím ?` | `?` | Bật/tắt bảng tra cứu phím tắt nhanh; nhấn `Escape` để đóng |
| `EN / VI` | `L` | Chuyển đổi song ngữ Anh -- Việt toàn bộ giao diện NOC tức thì |

---

## 2. Điều Khiển Bàn Tác Chiến 3D / 3D Curved War-Table Controls

### Thao Tác Chuột & Camera / Mouse & Camera Navigation
1. **Xoay quỹ đạo (Orbit)**: Nhấn giữ chuột trái và kéo trực tiếp trên sân khấu 3D để xoay góc nhìn (`yaw` trong `[-1.05, +1.05] rad`, `pitch` trong `[-0.42, +0.48] rad`).
2. **Thu phóng chống kẹt cuộn trang (Rule 12 Anti-Scroll-Trap)**:
   - Cuộn chuột bình thường (`Wheel`) sẽ **cuộn trang web tự nhiên** xuống các bảng phân tích sâu.
   - Giữ **`Ctrl + Scroll`** (hoặc `Meta/Alt + Scroll`), hoặc bấm nút **`+` / `-`** trên thanh điều khiển đáy sân khấu để thu phóng 3D (`0.58x` đến `1.55x`).
3. **4 Góc Máy Chuẩn (Camera Presets) & Tham Quan Camera 4 Điểm (`Tour`, phím `T`)**:
   - `War-Table`: Góc toàn cảnh 110 độ nhìn trọn cả 8 PoP (`SJC/IAD` trái -> `LON/AMS/FRA/AS64512` giữa -> `SIN/SGN/TYO` phải), cặp Tháp Laser RPKI, Bàn Route-Reflector, 3 Drone đánh chặn và 3 Vệ tinh LEO quỹ đạo.
   - `AS64512 Macro`: Cận cảnh xoáy plasma đỏ `AS64512`, hàng rào laser RPKI và hành lang Châu Âu (`FRA/AMS/LON`). Tự động kích hoạt khi bật `AS Cutaway`.
   - `Pacific-EU`: Góc nghiêng dọc vành đai Thái Bình Dương -- Châu Âu.
   - `Top-Down Aerial`: Góc nhìn bản đồ chiến thuật từ trên cao.
   - **Guided Camera Tour (`Tour`)**: Tự động trượt mượt C2 smootherstep qua 4 điểm nhấn điện ảnh: `01 RPKI Turret & Interceptor Drone`, `02 LEO Satellites & Anycast Mesh`, `03 RPKI Laser-Fence & ROA Seal`, `04 BGP War-Table & LEO Overview`.
4. **Đặt lại, Âm Thanh & Tạm dừng**: Bấm `Reset` (hoặc phím `R`) để đưa camera về góc chuẩn; bấm `Sound: OFF/ON` (phím `M`) để bật âm thanh mô phỏng Web Audio (tắt mặc định, phản ứng theo khóa laser RPKI & đảo kênh vệ tinh LEO); bấm `Pause / Play` (phím `Space`) để đóng băng/chạy lại mô phỏng 3D.

### Tương Tác Raycast Trực Tiếp Trên 3D / Direct 3D Raycast Manipulation
- **Di chuột (Hover) lên tháp PoP hoặc xoáy `AS64512`**: Hiển thị thẻ chú thích không gian (Spatial Callout Card) kèm đường dẫn nét đứt SVG chỉ rõ tên IXP, lưu lượng `Gbps / Capacity`, độ trễ hiệu dụng (`ms`) và trạng thái (`HEALTHY`, `RPKI ROV SHIELDED`, `PREPEND`, `DRAINED`, `HIJACKED`).
- **Nhấn (Click) vào bất kỳ tháp PoP nào (trong 8 tháp)**: Bật/tắt chế độ xả tải **RFC 8326 Graceful Shutdown** cho đúng PoP đó (lõi tháp hạ độ cao, chuyển sắc hổ phách và luồng failover tự động tính lại). Hệ thống bảo vệ không cho xả đồng thời cả 8/8 PoP.
- **Nhấn (Click) vào xoáy đỏ `AS64512`**: Phát động ngay cuộc tấn công `/24 Hijack` (khi đang sạch) hoặc kích hoạt lá chắn RPKI ROV + ASPA (khi đang bị blackhole).

---

## 3. Điều Phối Kịch Bản Trục Quang Tự Trị / Living Backbone Routing Bar (4 Phases)

Thanh `LIVING BACKBONE` / `TRỤC QUANG TỰ TRỊ` (`.noc-director-bar`) ở cạnh dưới sân khấu 3D cho phép chuyển đổi 4 pha diễn hoạt đồng bộ giữa cặp Tháp Laser RPKI, 3 Vệ tinh LEO, 3 Drone đánh chặn, luồng hạt và trạng thái mô phỏng BGP:

| Pha / Phase | Thời Lượng | Chế Độ Khí Tài Tự Trị (`defenseMode`) | Trạng Thái Mô Phỏng Tự Động Kích Hoạt | Hiệu Ứng Thị Giác Chính |
| --- | --- | --- | --- | --- |
| `01 LEO Anycast Mesh` | `7.5 s` | `leo_mesh_scan` (quét lưới quang sạch) | Sạch (`hijack=OFF`, `ROV=ON`, `ASPA=ON`, `drained=[]`) | `3` vệ tinh LEO chiếu đường xuống vàng, cặp tháp RPKI quét xác thực `8` PoP, `32` tia quang xanh (`14.2 ms`) |
| `02 AS64512 Hijack` | `6.5 s` | `laser_fence_lockdown` (khóa hàng rào laser đỏ) | Tấn công (`hijack=ON`, `ROV=OFF`, `ASPA=OFF`) | Cặp tháp RPKI khóa chùm laser đỏ `INVALID` dựng lồng hàng rào lục giác quanh `AS64512`, `3` drone đánh chặn bao vây, `16` gói withdrawal (`82.0%` blackhole) |
| `03 Laser Quarantine` | `7.5 s` | `interceptor_reroute` (cách ly & chuyển tuyến drone) | Xả tải `FRA` (`drained=["FRA"]`, `ROV=ON`) | Hàng rào laser giữ chặt `AS64512`, vệ tinh LEO đảo kênh từ `FRA` sang `LON`/`SIN`, drone phát vòng xung `BGP WITHDRAW` hộ tống `8` vòng cung vàng `<80ms` (`78.4 ms`, `0%` drop) |
| `04 Global RPKI Seal` | `7.5 s` | `rpki_cryptographic_seal` (niêm phong mật mã lục bảo) | Chặn thành công (`hijack=ON`, `ROV=ON`, `ASPA=ON`) | Sóng quét mật mã lục bảo lan tỏa mặt bàn, cặp tháp RPKI & vương miện lục bảo khóa chặt `8` PoP (`14.2 ms`) |

- Bấm **`Auto-Cycle` (`Tự Động`)** để hệ thống tự động tuần hoàn liên tục qua cả 4 pha (chu kỳ `29.0 s`). Bấm chọn thủ công một pha bất kỳ sẽ khóa tại pha đó và tắt `Auto-Cycle`.

---

## 4. Phòng Tác Chiến RPKI Bên Phải / RPKI Hijack War Room Rail

Cột điều khiển bên phải bàn 3D cung cấp quy trình tác chiến chuẩn 3 bước:

1. **Quan sát 4 chỉ số KPI trực tiếp**: `INGRESS` (`1,650G`, số PoP khỏe mạnh `x/8 IXP`), `HIJACKED` (`0.0%` vs `82.0%`), `GLOBAL RTT` (`14.54 ms` + delta `+ms`), và `CONVERGENCE` (`14.2 ms` / `78.4 ms` / `349 ms` / `LEAK`).
2. **Thử nghiệm 2 kiểu tấn công (Attack Vector)**:
   - Chọn **`/24 Origin Hijack`** rồi bấm **`Inject /24 Hijack (AS64512)`**: Quan sát tỷ lệ chiếm đoạt vọt lên **`82.0%` (`1,353G LEAK`)**. Sau đó bấm **`Enforce RPKI ROA + ASPA`**: tỷ lệ hijack lập tức về **`0.0%`** (`100% DROPPED & HEALED` trong `14.2 ms`).
   - Chuyển sang **`Forged-Origin Leak`** (`AS64512 65001`), bật `RPKI ROV` nhưng **tắt `ASPA Path Guard`**: Quan sát cảnh báo `FORGED LEAK -- ENABLE ASPA` chứng minh ROV đơn lẻ không chặn được giả mạo AS_PATH (`45.9%` lưu lượng vẫn bị rò rỉ). Bật lại `ASPA Path Guard` để chặn tuyệt đối `100%`.
3. **Xả tải nhanh từng PoP**: Nhấn các chip `SGN`, `SIN`, `TYO`, `FRA`, `AMS`, `LON`, `IAD`, `SJC` ở cuối cột phải (hoặc bấm trực tiếp lên tháp 3D). Bấm **`Restore Clean Anycast`** để đưa toàn hệ thống về trạng thái sạch ban đầu.

---

## 5. Quy Trình 4 Phân Hệ Phân Tích Sâu / Deep Workbench Workflows

### 5.1. Stage 0 RPKI ROV vs ASPA Debugger (`#rpki-aspa`)
- Chọn nhanh 4 kịch bản mẫu: `/24 Origin Hijack`, `Forged-Origin (64512 65001)`, `MaxLen Violation (/25)`, hoặc `Clean Tier-1 (1299 65001)`.
- Hoặc nhập trực tiếp bất kỳ dải CIDR IPv4 (ví dụ `203.0.113.0/25`) và chuỗi `AS_PATH` cách nhau bởi khoảng trắng (ví dụ `64512 65001`) để xem phán quyết đồng thời của RFC 6811 ROV (`VALID` / `INVALID` / `NOT_FOUND`) và ASPA (`VALID_ASPA` / `INVALID_ASPA`).
- Đối chiếu bảng **Per-PoP IXP Catchment Telemetry** và bảng **Validated ROA Payloads (VRP) & ASPA Registry** ngay bên dưới.

### 5.2. RFC 4271 8-Stage Best-Path Inspector (`#rfc4271`)
- Chọn 1 trong 5 bộ preset (`8-PoP Default`, `Hijack (ROV Off)`, `Hijack (ROV On)`, `Forged Leak (ASPA)`, `MED / IGP Tie`).
- Bật/tắt 3 chính sách: `Enforce RPKI ROV`, `Enforce ASPA`, `Always Compare MED`.
- **Chỉnh sửa trực tiếp trên bảng LOC-RIB**: Thay đổi `Weight`, `LOCAL_PREF`, `ORIGIN` (`IGP`/`EGP`/`INCOMPLETE`), `MED`, `Peer Type` (`EBGP`/`IBGP`), `IGP Metric` của từng tuyến ứng viên và quan sát ngay thác loại trừ 9 bước (`Step 0 -> Step 8`) đổi màu xanh ngọc ở bước ra quyết định (`DECIDING CRITERION`).

### 5.3. Anycast PoP Failover & AS-Path Prepending Lab (`#failover`)
- **Client Attraction Probe**: Xem 5 khách hàng mẫu (`Hanoi Metro`, `Munich Enterprise`, `Seattle Cloud`, `Osaka Exchange`, `New York Finance`) tự động chuyển PoP gần nhất (tính theo khoảng cách vòng cung lớn Haversine và vận tốc ánh sáng trong sợi quang silica `200 km/ms`) mỗi khi xả tải hoặc prepend PoP.
- **BGP Convergence Timer**: Chuyển giữa 3 chế độ (`RPKI Local Drop`, `RFC 8326 Drain`, `Hard Link Cut`), kéo thanh trượt `AS Diameter` (`1..6 hops`), `Affected Prefixes` (`100..5000`), và bật/tắt `Fast BFD (150ms)` để kiểm tra ngưỡng `SLA <= 1000ms`.
- **Traffic Surge & Per-PoP Controls**: Kéo hệ số lưu lượng toàn cầu `Traffic Surge` (`0.50x..2.00x`), điều chỉnh thanh trượt `AS65001 Prepends` (`0..5`, mỗi cấp xả `16%` tối đa `72%`) hoặc bấm `Drain PoP / Restore PoP` trên 8 thẻ PoP và theo dõi biểu đồ SVG độ trễ / tải thực tế + bảng luồng chuyển mạch backbone.

### 5.4. Production Router Config & A4 Incident Dossier (`#export`)
- Chuyển giữa 3 tab cấu hình: **`FRRouting 10.x (bgpd.conf)`**, **`BIRD 2.15 (bird.conf)`**, và **`RPKI ROA + ASPA (JSON)`**. Mọi thay đổi xả tải PoP, prepend, ROV và ASPA đều phản ánh tức thời vào mã cấu hình.
- Bấm **`Copy Config`** hoặc **`Download File`** để lấy tệp triển khai.
- Bấm **`Export A4 PDF`** để xuất tệp báo cáo sự cố `nomad-bgp-incident-audit-a4.html` chuẩn khổ in A4 có nhúng sẵn ảnh chụp màn hình PNG trực tiếp từ bàn tác chiến 3D.

---

## 6. Chạy Cục Bộ & Kiểm Thử Backend .NET 10 / Local Development & API

```bash
# 1. Khoi chay Frontend NOC Studio (React 18 + Vite + Three.js)
cd web/nomad-noc
npm ci
npm test
npm run dev

# 2. Khoi chay Backend .NET 10 Minimal API & xUnit Tests
cd services/bgp-engine-dotnet
dotnet test NomadBgp.sln -c Release
dotnet run --project src/NomadBgp.Api

# 3. Hoac chay nhanh bang Docker Compose (cong 5146)
docker compose up --build
curl http://localhost:5146/health
```
