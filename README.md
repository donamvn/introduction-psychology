# Nhập môn Tâm lý học — Đại học Yale (Coursera)

Trang học tập song ngữ Việt–Anh chạy trên GitHub Pages tại **[https://1.ai.vn/introduction-psychology/](https://1.ai.vn/introduction-psychology/)**.

## Cấu trúc dữ liệu
- `data/course.json`: Danh mục 7 học phần (Modules 1–7) và trạng thái từng bài học (`video`, `reading`, `audio`, `practice`).
- `data/glossary.json`: Bảng 118 thuật ngữ Tâm lý học Anh–Việt chuẩn hóa xuyên suốt toàn khóa.
- `data/drive_manifest.json`: Bản đồ thư mục Google Drive riêng tư (`OnlineCourses/Introduction-to-Psychology-Yale/`) lưu video gốc và MP4 lồng tiếng Việt + phụ đề tiếng Anh gắn cứng.
- `lessons/*.json`: Nội dung chi tiết từng bài học (tóm tắt, đoạn song ngữ, khung gợi ý bài tập, tham chiếu hình Việt hóa và audio/phụ đề).
- `media/audio/*.mp3` & `media/subtitles/*.vtt`: Bản audio lồng tiếng Việt (ElevenLabs `eleven_v4`) và phụ đề WebVTT đồng bộ trên web.
- `assets/course-map-vi.png`: Sơ đồ lộ trình 7 học phần Việt hóa.

## Cập nhật bài học mới
Sử dụng ứng dụng Rust **[`course-studio`](https://github.com/donamvn/course-studio)** hoặc quy trình xử lý qua Cloud Antigravity để thêm bài học mới vào `lessons/` và cập nhật `data/course.json`.
