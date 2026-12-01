# AI Model Hub

Ứng dụng web cá nhân tích hợp nhiều model AI miễn phí (Google Gemini, Groq, OpenRouter `:free`, NVIDIA NIM, Cloudflare Workers AI, Ollama local) kèm Dashboard thống kê chi tiết phục vụ báo cáo đề tài phân tích AI.

## Tính năng chính

- **Chat đa model**: chọn nhà cung cấp và model ngay trên thanh điều khiển, hỗ trợ stream theo thời gian thực, khối suy luận (`<think>` / `reasoning_content`), đính kèm/kéo-thả/dán tệp tối đa 17 MB (ảnh cho model Vision, PDF qua `unpdf`, PowerPoint `.pptx` qua `jszip`, Excel `.xlsx` qua `exceljs`, audio/video `.wav/.mp3/.mp4/.webm` qua Groq Whisper, văn bản/code/CSV), tự động đọc link **YouTube** (transcript) và **GitHub** (cấu trúc + README + code), đổi model giữa chừng trong cùng hội thoại, lưu lịch sử vào SQLite.
- **Dashboard thống kê**:
  - 7 chỉ số tổng quan: tổng lượt gọi, thành công, tỉ lệ lỗi, token vào/ra, độ trễ TB, TTFT TB (time to first token), số model đã dùng.
  - Biểu đồ theo ngày, theo giờ, tỉ trọng nhà cung cấp, token tiêu thụ, thành công/lỗi, top 10 model, so sánh độ trễ, tỉ lệ lỗi.
  - Bảng tổng hợp theo từng model & danh sách lỗi thường gặp.
  - Bộ lọc nhanh (Hôm nay / 7 ngày / 30 ngày / Tất cả / Tùy chỉnh ngày / Nhà cung cấp).
- **Xuất báo cáo**: tải **Excel (`.xlsx`)** nhiều sheet (`Tổng quan`, `Theo nhà cung cấp`, `Theo model`, `Theo ngày`, `Theo giờ`, `Lỗi thường gặp`, `Nhật ký chi tiết`), tải **CSV**, hoặc **In / PDF**.
- **Nhật ký & Kiểm tra kết nối**: xem chi tiết từng lượt gọi, tìm kiếm, lọc theo trạng thái và kiểm tra nhanh API key/model.

## Cài đặt & chạy

### Cách nhanh (Windows): dùng 1 file `.bat` vừa bật vừa tắt
Nhấp đúp [`ai-model-hub.bat`](ai-model-hub.bat):
- Nếu server chưa chạy: tự kiểm tra `node_modules` / `dist`, khởi động nền trên cổng `8787` và mở trình duyệt.
- Nếu server đang chạy: tự động dừng server.
- Có thể truyền tham số `ai-model-hub.bat start` hoặc `ai-model-hub.bat stop` từ terminal.

### Chạy thủ công

1. Sao chép `.env.example` thành `.env` và điền API key của bạn (provider nào chưa có key sẽ tự ẩn khỏi danh sách chọn).
2. Cài đặt và chạy môi trường dev:

```bash
npm install
npm run dev
```

- Frontend (Vite): `http://localhost:5174`
- Backend (Express + SQLite): `http://localhost:8787`

Hoặc build bản production và chạy trên 1 cổng duy nhất (`http://localhost:8787`):

```bash
npm run build
npm start
```
