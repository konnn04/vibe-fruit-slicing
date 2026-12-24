# Chém Hoa Quả

[English](README.md) | Tiếng Việt

[![Build và deploy](https://github.com/konnn04/vibe-fruit-slicing/actions/workflows/deploy.yml/badge.svg)](https://github.com/konnn04/vibe-fruit-slicing/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-eab04a.svg)](LICENSE)

Game chém trái cây 3D chơi bằng tay qua webcam. Chụm ngón cái với ngón trỏ là rút dao, vung tay là chém, xoè ra là cất dao. Không cần cài gì, chỉ cần trình duyệt và một chiếc webcam.

**[Chơi ngay](https://konnn04.github.io/vibe-fruit-slicing/)**

![Trong ván chơi](docs/gameplay.jpg)

| Chọn chế độ bằng cách chém | Cài đặt |
| --- | --- |
| ![Menu chọn chế độ](docs/menu-vi.jpg) | ![Bảng cài đặt](docs/settings-vi.jpg) |

## Điểm nổi bật

- **Chơi bằng tay thật:** một hoặc hai tay, hai kiểu cử chỉ. Không có webcam thì dùng chuột hoặc cảm ứng.
- **Cắt 3D thật:** quả bị cắt đúng theo đường tay vung, ruột mỗi loại một kiểu, nửa quả còn chém tiếp được.
- **Bạn trong tranh sơn mài:** hình webcam thành tranh son đỏ viền vàng lá, nước quả bắn lên nền rồi chảy xuống.
- **Không cần GPU:** máy yếu có bản Nhẹ, trình duyệt tắt WebGL thì game vẽ hoàn toàn bằng CPU.
- **Không có file hình hay âm thanh nào trong game:** vỏ quả, ruột quả, nhạc và hiệu ứng đều do code tạo ra.
- **Hai ngôn ngữ:** tiếng Việt và tiếng Anh.

## Cách chơi

### Cử chỉ rút dao

| Kiểu | Cách làm | Mũi dao | Hợp khi |
| --- | --- | --- | --- |
| Chụm hai ngón | Chạm đầu ngón cái vào ngón trỏ | Giữa hai đầu ngón | Camera nét, đủ sáng |
| Chừa ngón trỏ | Gập ngón giữa, áp út và út, duỗi ngón trỏ | Đầu ngón trỏ | Camera mờ |

Đổi kiểu trong **Cài đặt → Cách chém**.

### Chế độ

| Chế độ | Luật |
| --- | --- |
| Ba mạng | Rơi một quả hoặc trúng bom mất một mạng. Sầu riêng xuất hiện khi đạt 500 điểm, sau đó cứ thêm khoảng 900 điểm lại có |
| 60 giây | Có khế vàng, ớt hiểm, dưa băng. Trúng bom trừ 50 điểm. Hết giờ được chém một trái sầu riêng |
| Thảnh thơi | 90 giây, không bom, không mạng. Hết giờ cũng có sầu riêng |

### Tính điểm

| Hành động | Điểm |
| --- | --- |
| Chém một quả | 10 đến 20, tuỳ loại |
| Cắt đúng giữa tâm | +10 |
| Chém từ 3 quả trong một chuỗi | +10 cho mỗi quả trong chuỗi |
| Chém tiếp nửa quả | +2 |
| Mỗi nhát vào sầu riêng | +10 |

Quả đặc biệt ở chế độ 60 giây: **khế vàng** nhân đôi điểm trong 8 giây, **ớt hiểm** gọi mưa trái cây trong 5 giây, **dưa băng** làm chậm mọi thứ trong 5 giây.

### Phím tắt

| Phím | Tác dụng |
| --- | --- |
| `P` hoặc `Esc` | Tạm dừng, mở cài đặt |
| `M` | Tắt tiếng |
| `F` | Toàn màn hình |
| `V` | Đổi nền camera: sơn mài hoặc camera gốc |

## Chạy trên máy

Cần Node 22.12+, [pnpm](https://pnpm.io/installation) và Chrome hoặc Edge bản mới.

```bash
git clone https://github.com/konnn04/vibe-fruit-slicing.git
cd vibe-fruit-slicing
pnpm install
pnpm dev
```

| Lệnh | Việc |
| --- | --- |
| `pnpm dev` | Chạy ở `http://localhost:5173` |
| `pnpm build` | Kiểm tra kiểu rồi build ra `dist/` |
| `pnpm preview` | Xem thử bản build |

Trình duyệt chỉ cho dùng camera trên `localhost` hoặc HTTPS.

## Cài đặt trong game

Mở bằng nút thanh trượt ở góc dưới bên phải, hoặc phím `P` khi đang chơi. Mọi thay đổi áp dụng ngay và được nhớ cho lần sau.

| Mục | Chỉnh được |
| --- | --- |
| Ngôn ngữ | Tiếng Việt, English |
| Cách chém | Cử chỉ rút dao, độ nhạy, số tay theo dõi |
| Vùng chơi | Lề hai bên, lề trên dưới |
| Camera | Camera đang dùng, kiểu nền, độ tối nền |
| Đồ hoạ | Chất lượng, độ nét, rung màn hình, hiện FPS |
| Âm thanh | Âm lượng chung, nhạc nền, hiệu ứng |

## Gặp trục trặc

**Làm đúng cử chỉ mà dao không ra.** Kéo **Độ nhạy cử chỉ** sang phải. Camera mờ thì đổi sang kiểu chừa ngón trỏ.

**Vung nhanh thì hụt.** Tăng ánh sáng phía trước mặt vì phòng tối làm tay nhoè. Ngồi cách camera khoảng 0,6 đến 1,5 m.

**Tay hay ra khỏi tầm camera.** Tăng lề trong **Vùng chơi** để trái cây bay gần giữa màn hình hơn.

**Game giật.** Chọn chất lượng **Nhẹ** và theo dõi **1 tay**.

**Muốn có bản Đẹp nhưng game báo vẽ bằng CPU.** Bật GPU cho trình duyệt:

1. Mở `edge://settings/system` hoặc `chrome://settings/system`, bật mục dùng tăng tốc đồ hoạ (graphics acceleration).
2. Windows: vào Cài đặt, Hệ thống, Màn hình, Đồ hoạ. Thêm trình duyệt vào danh sách, chọn Hiệu năng cao.
3. Đóng hẳn trình duyệt rồi mở lại. Vẫn chưa được thì cập nhật driver card đồ hoạ.
4. Kiểm tra ở `edge://gpu` hoặc `chrome://gpu`: dòng WebGL2 phải ghi "Hardware accelerated".

## Bên trong hoạt động thế nào

```mermaid
flowchart LR
  A[Webcam] --> B[MediaPipe<br/>trong Web Worker]
  B --> C[Nhận cử chỉ<br/>và làm mượt]
  C --> D[Lưỡi dao]
  M[Chuột, cảm ứng] --> D
  D --> E[Va chạm<br/>và cắt lưới 3D]
  E --> F[Luật chơi, âm thanh]
  E --> G{Cách vẽ}
  G -->|có WebGL| H[Three.js<br/>Đẹp hoặc Nhẹ]
  G -->|không WebGL| I[Bộ vẽ CPU<br/>trên canvas 2D]
```

- **Nhận diện tay** chạy trong Web Worker nên không làm khựng hình. Game đo thử GPU và CPU rồi dùng bên nhanh hơn.
- **Cử chỉ** tính theo tỉ lệ trong bàn tay, nên không phụ thuộc tay ở xa hay gần. Bộ lọc One Euro giúp đứng yên thì mượt, vung nhanh thì bám sát.
- **Mặt cắt** chứa cả hướng chém lẫn tia nhìn, nên vết cắt trùng khít với vệt dao trên màn hình.
- **Chất lượng Tự động** chọn bản Nhẹ khi trình duyệt vẽ bằng CPU, và tự hạ xuống khi máy đuối giữa chừng.

## Cấu trúc code

```
src/
  main.ts              nối các phần, vòng lặp, cài đặt, phím tắt
  core/
    math.ts            toán, nhiễu
    quality.ts         nhận ra máy vẽ bằng CPU
  i18n/                từ điển Việt, Anh và hàm đổi ngôn ngữ
  input/
    hand.worker.ts     MediaPipe trong Web Worker
    handTracker.ts     mở và đổi camera, ghép tay giữa các khung hình
    pinch.ts           nhận biết cử chỉ, bộ lọc One Euro
    noWebgl.ts         cho MediaPipe chạy khi trình duyệt tắt WebGL
    blade.ts           lưỡi dao chung cho tay, chuột, cảm ứng
  fruit/
    catalog.ts         danh sách quả: hình khối, điểm, màu, vật liệu
    textures.ts        vỏ và ruột vẽ bằng thuật toán
    soup.ts, slicer.ts dựng lưới và cắt lưới theo mặt phẳng bất kỳ
  render/
    stageBase.ts       phần chung: toạ độ, rung lắc, sắc thái
    stage.ts           cách vẽ bằng WebGL (bản Đẹp và Nhẹ)
    soft/              cách vẽ hoàn toàn bằng CPU
  audio/sound.ts       hiệu ứng và nhạc tổng hợp bằng Web Audio
  game/
    game.ts            luật chơi, va chạm, vật lý
    director.ts        nhịp và đội hình tung quả
  ui/                  HUD và các màn hình
```

### Muốn sửa thì sửa ở đâu

| Việc | Chỗ sửa |
| --- | --- |
| Thêm quả mới | `SPECS` và `buildShape` trong `fruit/catalog.ts`, `skins` và `fleshes` trong `fruit/textures.ts` |
| Độ khó, nhịp tung quả | `game/director.ts` |
| Thời gian, số mạng | `MODES` trong `game/game.ts` |
| Ngưỡng nhận cử chỉ | `on` và `off` trong `input/pinch.ts` |
| Chữ trong game | `i18n/vi.ts` và `i18n/en.ts` |

Thêm câu mới thì thêm vào cả hai file ngôn ngữ, thiếu một bên là `pnpm build` báo lỗi. Trong HTML dùng `data-i18n="khoá"`, trong code dùng `t('khoá')`.

## Deploy

Mỗi lần push lên `main`, GitHub Actions (`.github/workflows/deploy.yml`) kiểm tra kiểu, build rồi đẩy `dist/` lên nhánh `gh-pages`. Pull request chỉ build để kiểm tra, không deploy.

Bật một lần sau lần chạy đầu tiên: **Settings → Pages → Build and deployment → Deploy from a branch → `gh-pages` / `(root)`**.

Fork về chạy dưới tên khác thì không phải sửa code, vì mọi đường dẫn đều tương đối.

## Quyền riêng tư

Hình từ camera được xử lý ngay trên máy và không gửi đi đâu. Thư viện MediaPipe có gửi số liệu hiệu năng (không kèm hình) về Google. Cài đặt và kỷ lục lưu trong trình duyệt của bạn.

## Đóng góp

Mở issue hoặc pull request đều được. Trước khi gửi, chạy `pnpm build` để chắc code qua kiểm tra kiểu.

## Giấy phép

Mã nguồn theo [MIT](LICENSE). Thư viện, mô hình nhận diện tay và phông chữ giữ giấy phép riêng, xem [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
