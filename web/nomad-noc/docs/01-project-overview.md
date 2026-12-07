# 01. Tổng Quan Dự Án / Project Overview -- Nomad BGP Anycast v3.0

> **Nomad BGP Anycast v3.0** -- Bàn chỉ huy tác chiến BGP Anycast 3D cong 110 độ, Lá chắn RPKI ROA/ASPA chống chiếm đoạt tuyến & Phòng thí nghiệm Tier-1 IXP Peering song sinh xác định (`.NET 10` + `React 18` + `Three.js`).
>
> **Nomad BGP Anycast v3.0** -- Curved 110-degree 3D Global BGP Anycast War-Table, RPKI ROA/ASPA Hijack Shield & Deterministic Dual-Runtime Tier-1 IXP Peering Studio (`.NET 10` + `React 18` + `Three.js`).

---

## 1. Bài Toán Thực Tế / Real-World Domain Problem

### Tiếng Việt
Giao thức định tuyến liên miền **BGP-4 (RFC 4271)** là xương sống kết nối hàng chục nghìn Hệ tự trị (Autonomous Systems -- AS) trên Internet toàn cầu, nhưng bản thân BGP không có cơ chế xác thực mật mã mặc định cho quyền sở hữu dải địa chỉ IP hay tính hợp lệ của chuỗi `AS_PATH`. Trong vận hành hạ tầng Anycast quy mô toàn cầu, các đội ngũ NOC (Network Operations Center) đối mặt trực diện với ba rủi ro sống còn:

1. **Chiếm đoạt tuyến chi tiết hơn (/24 More-Specific Origin Hijack)**: Một AS độc hại (`AS64512`) có thể phát quảng bá giả mạo dải `203.0.113.0/24` nằm trong khối siêu mạng `203.0.112.0/23` của `AS65001`. Do quy tắc khớp tiền tố dài nhất (Longest-Prefix Match) và `AS_PATH` ngắn hơn, lưu lượng toàn cầu bị hút vào "hố đen" (blackhole) chỉ trong vài giây.
2. **Rò rỉ đường đi giả mạo nguồn (Forged-Origin Path Leak)**: Kẻ tấn công tinh vi ghép sẵn AS nạn nhân vào cuối đường đi (`AS_PATH: 64512 65001`). Khi đó, kiểm định **RPKI ROV (RFC 6811)** đơn lẻ vẫn chấm trạng thái `VALID` vì origin cuối cùng khớp `AS65001`, đòi hỏi phải bổ sung lớp xác thực **ASPA (Autonomous System Provider Authorization)**.
3. **Chuyển mạch PoP Anycast thiếu mô hình năng lực (Cascading Overload on PoP Failover)**: Khi rút tuyến bảo trì một điểm hiện diện (PoP) tại IXP lớn (như `FRA` DE-CIX Frankfurt) hoặc đứt cáp quang biển (`FRA <-> SIN`), nếu không mô phỏng trước sức chứa khả dụng và độ trễ xuyên lục địa, lưu lượng tràn sang các PoP lân cận (`AMS`, `LON`) dễ gây quá tải dây chuyền.

### English
**Border Gateway Protocol version 4 (BGP-4, RFC 4271)** underpins global inter-domain routing yet lacks native cryptographic verification of prefix ownership or `AS_PATH` authenticity. Production Anycast networks face three critical failure modes:

1. **More-Specific Prefix Hijacking (`/24` Origin Hijack)**: A rogue Autonomous System (`AS64512`) announcing `203.0.113.0/24` against `AS65001`'s `/23` aggregate (`203.0.112.0/23`) siphons global traffic via longest-prefix match and shorter hop counts within seconds.
2. **Forged-Origin Path Leaks (`AS64512 65001`)**: An adversary appending the legitimate origin ASN (`AS65001`) bypasses standalone **RPKI Route Origin Validation (RFC 6811)**, requiring cryptographic upstream provider verification via **ASPA**.
3. **Capacity-Blind Anycast Failover**: Draining a Tier-1 IXP PoP during maintenance or subsea fiber cuts without modeling inter-PoP shortest-path RTTs and soft/hard capacity ceilings triggers cascading congestion across neighbor PoPs.

---

## 2. Quy Mô Đồ Thị Internet Toàn Cầu / Global 8-PoP Tier-1 IXP Graph

Hệ thống mô hình hóa chính xác **8 PoP IXP Tier-1**, **12 tuyến cáp trục xương sống (Backbone Links)** với tổng lưu lượng nền **`1,650 Gbps`** và tổng công suất thiết kế **`3,600 Gbps`** cho dải Anycast **`203.0.113.0/24`** thuộc **`AS65001`**:

| PoP | Thành Phố / City | Khu Vực / Region | Trạm IXP Tier-1 / Primary IXP | Lưu Lượng Nền / Baseline | Công Suất / Capacity | RTT Nền / Base RTT | Tỷ Lệ Bị Hijack (Không ROV) | Tier-1 Upstreams |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `SGN` | Ho Chi Minh City | `APAC-SEA` | VNIX / Viettel-IX | `140 Gbps` | `320 Gbps` | `12.0 ms` | `65%` (`91G`) | `AS2914, AS174, AS3356` |
| `SIN` | Singapore | `APAC-SEA` | Equinix SG3 / SGIX | `220 Gbps` | `480 Gbps` | `14.0 ms` | `75%` (`165G`) | `AS2914, AS3356, AS1299` |
| `TYO` | Tokyo | `APAC-NE` | JPIX / BBIX | `210 Gbps` | `450 Gbps` | `16.0 ms` | `80%` (`168G`) | `AS2914, AS174, AS1299` |
| `FRA` | Frankfurt | `EMEA-CENTRAL` | DE-CIX Frankfurt | `260 Gbps` | `550 Gbps` | `15.0 ms` | `90%` (`234G`) | `AS1299, AS3356, AS174` |
| `AMS` | Amsterdam | `EMEA-WEST` | AMS-IX | `190 Gbps` | `420 Gbps` | `13.0 ms` | `90%` (`171G`) | `AS1299, AS2914, AS3356` |
| `LON` | London | `EMEA-UK` | LINX LON1 | `200 Gbps` | `440 Gbps` | `14.0 ms` | `85%` (`170G`) | `AS3356, AS1299, AS174` |
| `IAD` | Ashburn | `NAM-EAST` | Equinix DC2 / NYIIX-VA | `250 Gbps` | `540 Gbps` | `16.0 ms` | `84%` (`210G`) | `AS3356, AS174, AS2914` |
| `SJC` | San Jose | `NAM-WEST` | CoreSite SV1 / Any2West | `180 Gbps` | `400 Gbps` | `15.0 ms` | `80%` (`144G`) | `AS174, AS2914, AS3356` |
| **Tổng** | **8 Global Hubs** | **APAC / EMEA / NAM** | **12 Backbone Links** | **`1,650 Gbps`** | **`3,600 Gbps`** | **`14.54 ms`** | **`82.0%` (`1,353G`)** | **4 Tier-1 Transits** |

---

## 3. Các Năng Lực Chủ Lực / Flagship Capabilities

1. **Bàn Tác Chiến 3D Cong 110 Độ Chuẩn NORAD (`BgpWarTable3D`)**:
   - Bề mặt địa hình nổi 512x512 kính bazan toàn ảnh cong 110 độ hiển thị đồng thời Bắc Mỹ (cánh trái), Châu Âu + xoáy `AS64512` (trung tâm) và Châu Á-Thái Bình Dương (cánh phải).
   - 8 tháp đơn khối IXP bằng titan hở lõi phát quang theo tỷ lệ tải thực tế, vòm lá chắn lưới lục giác RPKI Fresnel, và chế độ **Mặt Cắt AS Cutaway** nâng bàn bằng 6 pít-tông thủy lực lộ bảng mạch đồng FIB & 16 chip TCAM Router ASIC.
2. **Động Cơ Chọn Tuyến RFC 4271 8 Bước + Giai Đoạn 0 RPKI/ASPA (`Rfc4271BestPathEngine` / `rfc4271.ts`)**:
   - Thực thi chính xác Stage 0 lọc mật mã (`RPKI ROV` + `ASPA`), tiếp theo là 8 tiêu chí phân định tất định (`Weight -> LOCAL_PREF -> AS_PATH -> ORIGIN -> MED -> eBGP>iBGP -> IGP Metric -> Router ID`) với khả năng chỉnh sửa trực tiếp bảng LOC-RIB.
3. **Bộ Mô Phỏng Tấn Công RPKI ROV & ASPA Forged-Origin (`RpkiRovHijackEngine` / `rpkiHijack.ts`)**:
   - So sánh trực quan 2 kịch bản tấn công (`/24 Origin Hijack` và `Forged-Origin Path Leak`), kiểm định CIDR IPv4 theo bit (`maxLength`), và chứng minh biên giới bảo vệ giữa ROV đơn lẻ với ROV + ASPA kết hợp.
4. **Phòng Thí Nghiệm Failover Anycast, Haversine RTT & Hội Tụ BGP (`AnycastFailoverEngine`, `BgpConvergenceEngine`)**:
   - Tính ma trận RTT ngắn nhất mọi cặp PoP (Floyd-Warshall), xả tải PoP theo **RFC 8326 Graceful Shutdown (`65535:0`)**, điều hướng tải bằng `AS65001` path prepending (`x1..x5`, mỗi bước xả `16%` tối đa `72%`), đo hút lưu lượng Haversine từ 5 đô thị (`Hanoi`, `Munich`, `Seattle`, `Osaka`, `New York`) và mô phỏng thời gian hội tụ BFD/MRAI.
5. **Xuất Cấu Hình Router Thực Chiến & Báo Cáo Sự Cố A4 (`RouterConfigExporter` / `configExport.ts`)**:
   - Sinh tức thời tệp hợp lệ cú pháp cho **FRRouting 10.x (`bgpd.conf`)**, **BIRD 2.15 (`bird.conf`)**, **RPKI ROA + ASPA VRP JSON (`rpki-roa-vrp.json`)** và hồ sơ kiểm toán sự cố A4 đính kèm ảnh chụp 3D War-Table trực tiếp.

---

## 4. Hệ Sinh Thái Phần Cứng Tự Trị 3D / Autonomous Non-Human Backbone Actors

Module `livingNocActors.ts` kết hợp bộ điều phối `nocActivityDirector.ts` biến sân khấu 3D thành trục xương sống Internet tự trị sống động với 3 tổ hợp khí tài phần cứng chuyên biệt (hoàn toàn không dùng hình nộm hoạt hình), phản ứng đồng bộ theo 4 pha kịch bản:

- **Cặp Tháp Quang Học Hàng Rào Laser RPKI ROA & Bàn Xác Thực Mật Mã (Twin RPKI ROA Laser-Fence Optical Turrets & Cryptographic Route-Reflector Console)**: Đặt trên bệ titan-obsidian và đồng champagne ở vành đai Tây Bắc (`rpki-turret-nw`) và Đông Bắc (`rpki-turret-ne`) cạnh bàn Route-Reflector 3 màn hình có lăng kính ROA xoay tự do (`rpki-route-console`). Khớp gimbal 2 trục (azimuth + pitch) cùng thấu kính sapphire đa diện tự động quét tia xác thực lục bảo qua các tuyến AS sạch, lập tức khóa chùm laser đỏ thẫm `INVALID` dựng lồng hàng rào laser lục giác (`rpki-laser-fence`) cô lập `AS64512` khi xảy ra hijack.
- **3 Vệ Tinh Chuyển Tiếp Trục Quang Quỹ Đạo Thấp (Orbiting LEO Backbone Relay Satellites)**: Chế tác từ thân lõi lá vàng MLI, cánh pin quang điện xanh sapphire có lưới tế bào thủ tục và đĩa thu phát quang hướng tâm (`leo-satellite-0..2`). Duy trì liên kết laser liên vệ tinh (ISL) và chiếu tia đường xuống vàng mảnh tới các trạm Anycast PoP Tier-1 (`IAD/SJC`, `FRA/LON`, `TYO/SIN`), tự động đảo kênh dự phòng tức thì khi một PoP bị xả tải hoặc sự cố.
- **3 Drone Đánh Chặn Định Tuyến Quang Tự Trị (Autonomous Optical-Routing Interceptor Drones)**: Cụm đầu dò hình lục giác titan-obsidian viền đồng champagne có lõi con quay hồi chuyển (`interceptor-drone-0..2`). Tuần tra hành lang xuyên lục địa ở pha ổn định, lập tức lao tới bao vây dị thường `AS64512` theo đội hình tam giác 120 độ trong pha Hijack, phát xung vòng `BGP WITHDRAW` xanh-vàng và hộ tống luồng gói tin chuyển hướng vàng `< 80ms` dọc tuyến dự phòng hợp lệ RPKI.
- **Hệ Sinh Thái Luồng Gói Tin Thực Thể Hóa (`InstancedMesh`)**:
  - `32` tia quang Anycast xanh lục lam (`Cyan Fiber Jets`) bay theo tiếp tuyến đường cong Bezier qua 12 tuyến xương sống.
  - Đèn hiệu cảnh báo đứt cáp/hijack đỏ thẫm trên hành lang `FRA <-> SIN` cùng sóng xung kích và `16` gói tin thu hồi BGP (`Withdrawal Packets`) bắn tỏa ra các PoP.
  - `8` vòng cung dự phòng vàng kim (`Golden Reroute Arcs`) cùng `20` tia gói tin tốc độ cao vượt qua vùng lỗi trong `< 80ms` (`78.4ms`, `0%` rớt gói).
  - Vương miện xác thực mật mã RPKI ngọc lục bảo (`Emerald RPKI Crown` với 6 nút khóa quay) và `8` vòng hào quang khóa chặt đỉnh các tháp PoP Tier-1.

---

## 5. Giá Trị Kinh Doanh & Hiệu Quả Kỹ Thuật / Business & Engineering ROI

| Chỉ Số Đo Lường / Metric | Không Có RPKI/ASPA (Unprotected) | Có Lá Chắn Nomad RPKI + ASPA | Giá Trị Đạt Được / Impact |
| --- | --- | --- | --- |
| Lưu lượng bị chiếm đoạt (`/24` Hijack) | `1,353 / 1,650 Gbps` (`82.0%`) | `0.0 Gbps` (`0.0%`) | Triệt tiêu **100%** vùng ảnh hưởng blackhole |
| Tỷ lệ loại bỏ tuyến giả mạo (`AS64512`) | `0.0%` | `100.0%` | Ngăn chặn cả Origin Hijack lẫn Forged-Origin Leak |
| Thời gian phục hồi / Hội tụ BGP | `LEAK / 820.0 ms` | `14.2 ms` (ROV Drop) / `78.4 ms` (Reroute) | Đạt chuẩn SLA `< 1,000 ms` với `0%` packet drop |
| Độ nhất quán Backend <-> Frontend | Rủi ro lệch logic mô phỏng | **100% Bit-for-Bit Parity** | Kiểm chứng tự động qua `tests/golden_vectors.json` |
| Thời gian chuẩn bị cấu hình đổi tuyến | Soạn tay FRR/BIRD dễ sai sót | **Tức thì (< 10 ms)**, đồng bộ trạng thái | Không lệch giữa mô phỏng NOC và `bgpd.conf` / `bird.conf` |
