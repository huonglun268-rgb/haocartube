---
title: HaoCarTube
emoji: 🚗
colorFrom: red
colorTo: gray
sdk: docker
app_port: 7860
---

# CarYT — YouTube Không Quảng Cáo cho APTV & Màn Zin CarPlay

Ứng dụng web tối ưu riêng cho trình duyệt tích hợp của **APTV trên Apple CarPlay (màn zin)**:
- **100% không quảng cáo** (phát luồng `<video>` HTML5 sạch qua proxy HTTP Range).
- **Thiết kế màn hình ngang, nút bấm lớn, Dark Mode** đỡ chói mắt khi lái xe.
- **Bàn phím ảo chữ to (`⌨️`) + Gợi ý tìm kiếm** ngay trên màn zin.
- **Thể loại 1 chạm** (Remix, Bolero, Nhạc trẻ, Lofi, VinaHouse, Thời sự...) + **Yêu thích** + **Lịch sử** + **Tự động chuyển bài**.
- Hỗ trợ thêm link playlist `/playlist.m3u` cho mục IPTV của APTV.

## Cách đưa lên Cloud miễn phí (Chạy 24/7)

### Cách 1: HuggingFace Spaces (Miễn phí, không ngủ giữa chừng khi đang dùng)
1. Vào [huggingface.co/new-space](https://huggingface.co/new-space) → đăng nhập miễn phí.
2. Đặt tên Space (ví dụ `caryt-carplay`), chọn **SDK: Docker** → **Blank** → **Public** (hoặc Private) → Create Space.
3. Vào tab **Files** → **Add file → Upload files** → kéo thả toàn bộ các file trong thư mục này (trừ `node_modules`) lên.
4. Đợi ~2 phút build xong → lấy link `https://<ten-user>-<ten-space>.hf.space` lưu làm **Trang chủ (Home)** trong trình duyệt APTV.

### Cách 2: Render.com (Miễn phí)
1. Đẩy thư mục này lên GitHub (trừ `node_modules`).
2. Vào [render.com](https://render.com) → **New + → Web Service** → chọn repo vừa tạo → Runtime **Docker** → chọn gói **Free** → **Create Web Service**.
3. Lấy link `https://xxx.onrender.com` lưu vào APTV.

### Cách 3: VPS riêng (Nhanh & ổn định nhất)
```bash
docker build -t caryt .
docker run -d --name caryt --restart unless-stopped -p 7860:7860 caryt
```

### Nếu YouTube trên Cloud báo chặn IP datacenter ("Sign in to confirm you're not a bot")
Chỉ cần thêm 1 biến môi trường (Environment Variable / Secret) tên `YOUTUBE_COOKIES_B64` chứa file `cookies.txt` YouTube (đã mã hóa base64) trong cài đặt của HuggingFace Space hoặc Render là chạy mượt 100%.
