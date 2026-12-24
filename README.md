# Chém Hoa Quả

Tiếng Việt | [English](README.en.md)

[![Build và deploy](https://github.com/konnn04/vibe-fruit-slicing/actions/workflows/deploy.yml/badge.svg)](https://github.com/konnn04/vibe-fruit-slicing/actions/workflows/deploy.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-eab04a.svg)](LICENSE)

**[Chơi ngay](https://konnn04.github.io/vibe-fruit-slicing/)**

![Trong ván chơi](docs/gameplay.jpg)

Game chém trái cây 3D chơi bằng tay qua webcam. Chụm ngón cái với ngón trỏ là rút dao, vung tay là chém, xoè ra là cất dao. Camera mờ thì đổi sang kiểu chừa ngón trỏ trong Cài đặt. Chơi được cả hai tay, hoặc bằng chuột và cảm ứng.

## Chạy

```bash
git clone https://github.com/konnn04/vibe-fruit-slicing.git
cd vibe-fruit-slicing
pnpm install
pnpm dev
```

Cần Node 22.12+, [pnpm](https://pnpm.io/installation) và Chrome hoặc Edge bản mới, không bắt buộc có GPU. Camera chỉ hoạt động trên `localhost` hoặc HTTPS. `pnpm build` xuất ra `dist/`, đưa lên host tĩnh nào cũng được.

## Chế độ

| Chế độ | Luật |
| --- | --- |
| Ba mạng | Rơi một quả hoặc trúng bom mất một mạng. Mỗi khoảng 500 đến 900 điểm có một trái sầu riêng |
| 60 giây | Có khế vàng (x2 điểm), ớt hiểm (mưa trái cây), dưa băng (chậm thời gian). Trúng bom trừ 50 điểm. Hết giờ có sầu riêng |
| Thảnh thơi | 90 giây, không bom, không mạng |

Chém từ 3 quả liền một nhát được thưởng chuỗi. Cắt đúng giữa tâm được thêm 10 điểm. Nửa quả còn chém tiếp được.

Phím tắt: `P` hoặc `Esc` tạm dừng, `M` tắt tiếng, `F` toàn màn hình, `V` đổi nền camera sơn mài hoặc camera gốc.

## Mẹo để nhận tay tốt

- Ngồi cách camera khoảng 0,6 đến 1,5 m, đủ sáng phía trước mặt. Phòng tối làm tay nhoè khi vung.
- Chụm mà dao không ra thì vào Tạm dừng, kéo "Độ nhạy khi chụm" sang phải.
- Cuối bảng cài đặt có số khung/giây và thời gian nhận diện tay. Máy yếu thì chọn theo dõi 1 tay.

## Cài đặt và máy yếu

Nút thanh trượt ở góc dưới bên phải (hoặc `P`) mở bảng cài đặt: chất lượng đồ hoạ, độ nét, rung màn hình, FPS, âm lượng chung, nhạc, hiệu ứng, camera đang dùng, kiểu nền camera, độ tối nền, cử chỉ rút dao, lề vùng chơi, số tay theo dõi, độ nhạy khi chụm. Mọi mức chỉnh được nhớ cho lần sau.

Chất lượng để **Tự động** thì game chọn bản **Nhẹ** khi trình duyệt vẽ bằng CPU (máy không có GPU), và tự chuyển sang Nhẹ khi máy đuối. Lúc đó MediaPipe cũng chạy bằng CPU và mặc định theo dõi một tay.

Nếu trình duyệt tắt hẳn WebGL, game tự vẽ mọi thứ bằng CPU ra canvas 2D (`render/soft/`) và nhận diện tay qua một lớp WebGL giả (`input/noWebgl.ts`).

## Bật GPU để có bản Đẹp

1. Mở `edge://settings/system` (hoặc `chrome://settings/system`), bật "Use graphics acceleration when available".
2. Windows: Cài đặt, Hệ thống, Màn hình, Đồ hoạ. Thêm trình duyệt vào danh sách, chọn Hiệu năng cao.
3. Đóng hẳn trình duyệt rồi mở lại. Vẫn chưa được thì cập nhật driver card đồ hoạ.
4. Kiểm tra ở `edge://gpu` (hoặc `chrome://gpu`): dòng WebGL2 phải ghi "Hardware accelerated".

## Ngôn ngữ

Game có tiếng Việt và tiếng Anh. Lần đầu mở, game theo ngôn ngữ của trình duyệt; đổi bằng nút `EN`/`VI` ở góc dưới hoặc trong Cài đặt.

Chữ nằm trong `src/i18n/vi.ts` và `src/i18n/en.ts`. Thêm câu mới thì thêm vào cả hai file, thiếu là `pnpm build` báo lỗi. Trong HTML dùng `data-i18n="khoá"`, trong code dùng `t('khoá')`.

## Cấu trúc

```
src/
  main.ts              nối các phần, vòng lặp, phím tắt
  core/math.ts         toán, nhiễu
  core/quality.ts      nhận ra máy vẽ bằng CPU
  i18n/                từ điển Việt, Anh và hàm đổi ngôn ngữ
  input/
    hand.worker.ts     MediaPipe chạy trong Web Worker, không làm khựng hình
    handTracker.ts     mở camera, ghép tay giữa các khung hình
    pinch.ts           nhận biết cử chỉ (chụm, chừa ngón trỏ), bộ lọc One Euro
    noWebgl.ts         cho MediaPipe chạy khi trình duyệt tắt WebGL
    blade.ts           lưỡi dao chung cho tay, chuột, cảm ứng
  fruit/
    catalog.ts         danh sách quả: hình khối, điểm, màu, vật liệu
    textures.ts        vỏ và ruột vẽ bằng thuật toán
    soup.ts, slicer.ts dựng lưới và cắt lưới theo mặt phẳng bất kỳ
  render/              nền sơn mài, nước quả, hạt, vệt dao, hậu kỳ
    stage.ts           cách vẽ bằng WebGL (bản Đẹp và Nhẹ)
    soft/              cách vẽ hoàn toàn bằng CPU
  audio/sound.ts       hiệu ứng và nhạc tổng hợp bằng Web Audio
  game/
    game.ts            luật chơi, va chạm, vật lý
    director.ts        nhịp và đội hình tung quả
  ui/                  HUD và các màn hình
```

Thêm quả mới: thêm một mục vào `SPECS` và `buildShape` (catalog.ts), một hàm vào `skins` và `fleshes` (textures.ts).
Chỉnh độ khó: `game/director.ts`. Chỉnh ngưỡng cử chỉ: `on` và `off` trong `input/pinch.ts`.

## Deploy

Mỗi lần push lên `main`, GitHub Actions (`.github/workflows/deploy.yml`) kiểm tra kiểu, build rồi đẩy `dist/` lên nhánh `gh-pages`. Pull request chỉ build để kiểm tra, không deploy.

Bật một lần sau lần chạy đầu tiên: **Settings → Pages → Build and deployment → Deploy from a branch → `gh-pages` / `(root)`**.

Fork về chạy dưới tên khác không phải sửa gì trong code vì mọi đường dẫn đều tương đối.

## Quyền riêng tư

Hình từ camera được xử lý ngay trên máy. Thư viện MediaPipe có gửi số liệu hiệu năng (không kèm hình) về Google.

## Đóng góp

Mở issue hoặc pull request đều được. Trước khi gửi, chạy `pnpm build` để chắc code qua kiểm tra kiểu và build được.

## Giấy phép

Mã nguồn theo [MIT](LICENSE). Thư viện, mô hình nhận diện tay và phông chữ giữ giấy phép riêng, xem [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
