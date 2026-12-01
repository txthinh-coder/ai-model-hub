# Nhật ký chỉnh sửa — AI Model Hub

## [2026-12-01 22:26] — Cấu hình `.gitignore` & khởi tạo Git bảo vệ file `.env`

- **Nguyên nhân / Mục tiêu**: Đảm bảo file `.env` (chứa các API key cá nhân) và dữ liệu cục bộ không bị đẩy lên GitHub `https://github.com/txthinh-coder/ai-model-hub`.
- **Chi tiết thay đổi theo tệp**:
  - `.gitignore`: Chặn `.env`, `.env.*` (chỉ giữ lại `.env.example`), `node_modules/`, `dist/`, `data/*.db*`, `data/*.log`, `logs/`.
- **Kiểm thử / Build**:
  - Khởi tạo Git local (`main`), gắn remote `origin`, kiểm tra `git check-ignore -v .env` và `git status` xác nhận `.env` đã bị loại trừ hoàn toàn.

## [2026-12-01 22:00] — Hiển thị hạn mức, cảnh báo chạm giới hạn (429/503/529) & rút gọn nút `?`

- **Nguyên nhân / Mục tiêu**: Giúp người dùng theo dõi lượt/token đã dùng trong ngày, hạn mức còn lại từ nhà cung cấp, cảnh báo khi chạm giới hạn và rút gọn các nút `Help?` thành chỉ icon `?`.
- **Chi tiết thay đổi theo tệp**:
  - `server/providers.mjs`: Ghi nhận header `x-ratelimit-remaining-requests`, `x-ratelimit-remaining-tokens`, `retry-after` và phân loại trạng thái (`ok`, `rate_limited`, `overloaded`, `auth_error`); bổ sung `getOpenRouterKeyInfo()` đọc thông tin gói từ `/api/v1/key`.
  - `server/index.mjs`: Mở rộng `GET /api/providers` trả thêm `today` (lượt gọi, lỗi, token trong ngày) và `quota` (trạng thái, rate-limit, lỗi gần nhất).
  - `src/types.ts`, `src/App.tsx`: Thêm kiểu `ProviderQuota`, tự động làm mới danh sách provider khi mở tab **Nhà cung cấp**.
  - `src/components/ProvidersView.tsx`: Hiển thị badge cảnh báo `Chạm giới hạn (429)`, `Quá tải (503/529)`, `Lỗi key / hết tín dụng`, khối thống kê hôm nay & hạn mức còn lại; đổi các nút `Help?` thành chỉ icon `?`.
  - `src/components/ChatView.tsx`: Đổi nút `Help?` thành chỉ icon `?`.
- **Kiểm thử / Build**:
  - `npm.cmd run build` (`tsc -b && vite build`): thành công trong `6.77s`, không lỗi TypeScript/build.
  - Khởi động lại server qua `ai-model-hub.bat`, gọi thử Groq và kiểm tra `GET /api/providers`: ghi nhận `remReq=999`, `remTok=7460`, OpenRouter `isFreeTier=true` và thống kê `today.calls`.

## [2026-12-01 21:45] — Bổ sung hướng dẫn Help? theo từng model, ẩn tên biến `.env` và khóa chuyển lịch sử khi AI đang chạy

- **Nguyên nhân / Mục tiêu**:
  1. Hiển thị rõ trạng thái khóa danh sách lịch sử hội thoại và nút `Chat mới` khi AI đang xử lý.
  2. Rút gọn placeholder ô nhập chat thành `Nhập tin nhắn…`.
  3. Ẩn hoàn toàn tên biến `.env` / API key khỏi tab **Nhà cung cấp**.
  4. Bổ sung mục **Help?** phân tích vai trò, điểm mạnh và ngữ cảnh sử dụng hiệu quả của từng model theo từng nhà cung cấp.
- **Chi tiết thay đổi theo tệp**:
  - `src/components/ModelHelpModal.tsx`: Tạo hộp thoại hướng dẫn chọn nhanh theo tác vụ (video YouTube, ảnh Vision, code, suy luận sâu, siêu tốc, offline) và phân tích chi tiết từng model của 6 nhà cung cấp.
  - `src/components/ProvidersView.tsx`: Xóa mô tả `.env` và dòng `Biến .env: ...`; thêm nút **Help?** ở tiêu đề và trên từng thẻ nhà cung cấp.
  - `src/components/ChatView.tsx`: Khóa giao diện lịch sử chat kèm thông báo khi `busy`, rút gọn placeholder, thêm nút **Help?** trên thanh chọn model.
- **Kiểm thử / Build**:
  - `npm.cmd run build` (`tsc -b && vite build`): thành công trong `10.75s`, không lỗi TypeScript/build.
  - Khởi động lại server qua `ai-model-hub.bat`.

## [2026-12-01 21:31] — Sửa đọc link YouTube, giữ tiến trình chat khi chuyển tab & giao diện Galaxy Avengers

- **Nguyên nhân / Mục tiêu**:
  1. YouTube chặn tải `timedtext` trực tiếp khiến link Shorts không có transcript.
  2. Khi chuyển từ tab Chat sang Dashboard/Nhật ký rồi quay lại, component `ChatView` bị unmount làm mất trạng thái đang chạy và hội thoại hiện tại.
  3. Thiết kế lại giao diện theo phong cách vũ trụ Galaxy kiểu Avengers.
- **Chi tiết thay đổi theo tệp**:
  - `server/links.mjs`: Bổ sung trích xuất `shortDescription` từ trang YouTube và fallback gọi trực tiếp Gemini (`gemini-3.5-flash-lite` / `gemini-3.8-flash` qua `fileData.fileUri`) khi không tải được phụ đề trực tiếp, đồng thời ghi nhận vào `usage_logs`.
  - `src/App.tsx`, `src/components/ChatView.tsx`: Giữ `ChatView` luôn mount (`hidden` khi chuyển tab) để không bị ngắt stream hay mất hội thoại; thêm callback `onBusyChange` hiển thị spinner + nhãn `Đang chạy` ngay trên tab Chat khi đang chuyển sang tab khác.
  - `src/index.css`, `src/App.tsx`, `src/components/ChatView.tsx`: Thiết kế lại theme Galaxy Avengers (`#030510` nền không gian + tinh vân + sao, thẻ `.card` kính mờ viền neon cyan/indigo, nút `.btn-primary` gradient arc-reactor, logo `GALAXY COMMAND`).
- **Kiểm thử / Build**:
  - `npm.cmd run build` (`tsc -b && vite build`): thành công trong `6.42s`.
  - Kiểm thử `extractLinksContext('https://www.youtube.com/shorts/030HPHEqfRo')`: đọc thành công lời thoại và nội dung video qua `gemini-3.5-flash-lite` (`2646 ms`, `984` ký tự).
  - Khởi động lại server qua `ai-model-hub.bat`.

## [2026-12-01 21:07] — Tích hợp Mức 1: đọc link YouTube, GitHub, PowerPoint `.pptx` và Audio/Video qua Groq Whisper

- **Nguyên nhân / Mục tiêu**: Cho phép người dùng dán trực tiếp link YouTube, GitHub hoặc đính kèm file `.pptx`, `.wav`, `.mp3`, `.mp4`, `.webm`... (tối đa 17 MB) để mọi model AI đọc và phân tích.
- **Chi tiết thay đổi theo tệp**:
  - `package.json`: Thêm trực tiếp `"jszip": "^3.10.2"` để giải nén XML trong `.pptx`.
  - `server/attachments.mjs`: Bổ sung `parsePptx` (trích văn bản từng slide + speaker notes từ `.pptx`) và `transcribeWithGroq` (gọi `whisper-large-v3-turbo` trên Groq cho `.wav`, `.mp3`, `.m4a`, `.mp4`, `.webm`... kèm ghi nhận vào `usage_logs`).
  - `server/links.mjs`: Tạo module tự động trích xuất nội dung khi tin nhắn chứa link YouTube (tiêu đề, kênh, phụ đề/transcript) hoặc link GitHub (thông tin repo, cây thư mục, `README.md`, `package.json` hoặc file `/blob/`).
  - `server/index.mjs`: Tích hợp `extractLinksContext` vào `POST /api/chat`.
  - `src/components/ChatView.tsx`, `README.md`: Mở rộng danh sách định dạng chấp nhận và cập nhật mô tả giao diện.
- **Kiểm thử / Build**:
  - `npm.cmd run build` (`tsc -b && vite build`): thành công trong `8.11s`.
  - Kiểm thử `extractLinksContext` với `https://www.youtube.com/watch?v=CyyzVyf51hs` (lấy được tiêu đề, kênh, báo rõ video không có phụ đề) và `https://github.com/txthinh-coder/ai-command-office` (lấy được 61 tệp, mô tả, README, `package.json`).
  - Khởi động lại server qua `ai-model-hub.bat`.

## [2026-12-01 20:56] — Bổ sung đính kèm file tối đa 17 MB (ảnh, PDF, Excel, văn bản)

- **Nguyên nhân / Mục tiêu**: Tích hợp tính năng đính kèm tệp tối đa 17 MB tương tự Arena.ai để AI đọc và phân tích dữ liệu từ ảnh, PDF, Excel, văn bản/code.
- **Chi tiết thay đổi theo tệp**:
  - `package.json`: Cài thêm `multer` (nhận upload multipart giới hạn 17 MB/file) và `unpdf` (trích xuất văn bản từ file PDF).
  - `server/attachments.mjs`: Xử lý file tải lên: chuyển ảnh sang base64 `dataUrl` cho model Vision, trích text PDF qua `unpdf`, đọc sheet Excel `.xlsx` qua `exceljs`, đọc UTF-8 cho `.txt/.md/.csv/.json/code`.
  - `server/db.mjs`: Thêm cột `attachments` cho bảng `messages` (tự động `ALTER TABLE` nếu DB đã tồn tại).
  - `server/index.mjs`: Thêm `POST /api/attachments`, mở rộng `POST /api/chat` ghép nội dung file văn bản vào prompt và gửi ảnh theo chuẩn `image_url`.
  - `src/types.ts`, `src/api.ts`, `src/components/ChatView.tsx`: Thêm nút đính kèm (kèm kéo-thả & dán ảnh `Ctrl+V`), kiểm tra giới hạn 17 MB, xem trước thumbnail/chip tệp và hiển thị trong bong bóng chat.
  - `README.md`: Cập nhật mô tả tính năng đính kèm file.
- **Kiểm thử / Build**:
  - `npm.cmd run build` (`tsc -b && vite build`): thành công trong 8.43s, không lỗi TypeScript/build.
  - Khởi động lại bằng `ai-model-hub.bat`, kiểm tra `GET /` trả `200`, `POST /api/attachments` trích xuất nội dung file `README.md` thành công.

## [2026-12-01 20:51] — Hiển thị log trực tiếp trên cửa sổ server và lưu vào thư mục `logs/`

- **Nguyên nhân / Mục tiêu**: Trước đó `ai-model-hub.bat` chuyển hướng toàn bộ output sang `data\server.log` khiến cửa sổ `AI Model Hub Server` bị đen trống. Người dùng muốn xem log trực tiếp trên cửa sổ đó đồng thời lưu lại vào thư mục `logs/`.
- **Chi tiết thay đổi theo tệp**:
  - `server/logger.mjs`: Tạo module tee `stdout`/`stderr` kèm mốc giờ ra cả console và file `logs/server-YYYY-MM-DD.log`.
  - `server/index.mjs`: Nạp `logger.mjs`, ghi log mọi request `/api/*` (method, URL, HTTP status, thời gian xử lý) và kết quả gọi model AI (trạng thái, độ trễ, token hoặc lỗi).
  - `ai-model-hub.bat`: Bỏ chuyển hướng `> data\server.log 2>&1` để hiển thị log trực tiếp trong cửa sổ `AI Model Hub Server` với mã `chcp 65001`.
  - `.gitignore`: Thêm `logs/` để không commit file log.
- **Kiểm thử / Build**:
  - Khởi động lại bằng `ai-model-hub.bat stop` và `ai-model-hub.bat start`, gọi thử `GET /api/providers` trả `200`, xác nhận file `logs/server-2026-12-01.log` được tạo và ghi đầy đủ log kèm timestamp.

## [2026-12-01 20:45] — Tích hợp file `.bat` bật/tắt server 1 chạm

- **Nguyên nhân / Mục tiêu**: Cho phép người dùng khởi động và dừng AI Model Hub chỉ bằng một file `.bat` duy nhất trên Windows.
- **Chi tiết thay đổi theo tệp**:
  - `ai-model-hub.bat`: Tự đọc `PORT` từ `.env` (mặc định `8787`), kiểm tra trạng thái cổng; nếu chưa chạy thì tự cài/build khi thiếu, bật server nền và mở trình duyệt; nếu đang chạy thì dừng tiến trình. Hỗ trợ thêm tham số `start` / `stop`.
  - `README.md`: Bổ sung hướng dẫn sử dụng `ai-model-hub.bat`.
- **Kiểm thử / Build**:
  - Chạy `cmd /c ai-model-hub.bat` lần 1: khởi động server, `GET http://localhost:8787/` trả `200`.
  - Chạy `cmd /c ai-model-hub.bat` lần 2: dừng PID đang lắng nghe cổng `8787`, kiểm tra `netstat` còn `0` tiến trình lắng nghe.

## [2026-12-01 20:42] — Khởi tạo hoàn chỉnh dự án AI Model Hub

- **Nguyên nhân / Mục tiêu**: Xây dựng ứng dụng web cá nhân tích hợp nhiều model AI có API miễn phí (Google Gemini, Groq, OpenRouter `:free`, NVIDIA NIM, Cloudflare Workers AI, Ollama local) kèm Dashboard thống kê lượt sử dụng, độ trễ, token, tỉ lệ lỗi và xuất báo cáo CSV/Excel phục vụ đề tài phân tích AI.
- **Chi tiết thay đổi theo tệp**:
  - `package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.js`, `postcss.config.js`, `index.html`, `.gitignore`, `.env.example`, `scripts/dev.mjs`: Cấu hình dự án React + Vite + TypeScript + Tailwind + Express.
  - `server/env.mjs`: Đọc động biến môi trường từ `.env`.
  - `server/db.mjs`: Khởi tạo SQLite (`node:sqlite`, file `data/hub.db`) với 3 bảng `conversations`, `messages`, `usage_logs`.
  - `server/providers.mjs`: Tích hợp 6 nhà cung cấp chuẩn OpenAI-compatible, tự lấy danh sách model live (cache 10 phút) kèm danh sách dự phòng, xử lý stream và trích xuất lỗi.
  - `server/stats.mjs`: Tổng hợp số liệu Dashboard theo khoảng ngày/nhà cung cấp/model/trạng thái và xuất báo cáo `.csv` (UTF-8 BOM) và `.xlsx` (7 sheet bằng `exceljs`).
  - `server/index.mjs`: API Express (`/api/providers`, `/api/conversations`, `/api/chat` SSE, `/api/stats`, `/api/logs`, `/api/export.csv`, `/api/export.xlsx`) và phục vụ bản build `dist/`.
  - `src/App.tsx`, `src/api.ts`, `src/types.ts`, `src/index.css`, `src/main.tsx`: Khung ứng dụng 4 tab (Chat, Dashboard, Nhật ký, Nhà cung cấp) và client đọc SSE stream.
  - `src/components/ChatView.tsx`, `src/components/Markdown.tsx`: Giao diện chat 1 model, hỗ trợ stream, khối suy luận (`<think>`), chỉnh temperature/system prompt và lưu lịch sử hội thoại.
  - `src/components/DashboardView.tsx`: 7 thẻ KPI, 8 biểu đồ Recharts, bảng tổng hợp theo model, danh sách lỗi thường gặp và nút xuất CSV/Excel/In PDF.
  - `src/components/LogsView.tsx`, `src/components/ProvidersView.tsx`: Màn hình tra cứu nhật ký phân trang và kiểm tra kết nối từng nhà cung cấp.
  - `README.md`: Hướng dẫn cài đặt, cấu hình `.env` và chạy dev/production.
- **Kiểm thử / Build**:
  - `npm.cmd run build` (`tsc -b && vite build`): thành công, không lỗi TypeScript/build.
  - Kiểm tra thực tế server `node server/index.mjs`: `GET /` (200), `GET /api/providers` (6/6 đã cấu hình), `POST /api/chat` SSE với Groq (`openai/gpt-oss-20b`) trả `200` kèm `reasoning`/`delta`/`done`, `GET /api/stats`, `GET /api/logs`, `GET /api/export.csv` (200) và `GET /api/export.xlsx` (200) đều hoạt động.
