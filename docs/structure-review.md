# Rà soát cấu trúc MusicFlow · 23/12/2026

**Khuyến nghị giữ bốn dự án hiện tại.** Ưu tiên bảo đảm có thể lấy đúng mã từ Git, chạy kiểm thử và đóng gói an toàn. Sau đó tách dần những nơi vừa xử lý giao diện vừa gọi mạng hoặc quản lý nhiều nghiệp vụ.

Phạm vi gồm mã nguồn tại máy, thay đổi chưa commit, các file cấu hình triển khai, tài liệu và kiểm thử. Đây là đánh giá cấu trúc, chưa kiểm tra image đang chạy trên Render hay toàn bộ nghiệp vụ với dữ liệu thật. Đường dẫn trong báo cáo tính từ thư mục gốc. Số dòng chỉ giúp tìm điểm cần đọc, không phải tiêu chí bắt buộc để chia file.

## 1. Xử lý trước lần đóng gói hoặc bàn giao tiếp theo

| Mức | Bằng chứng | Tác động và bước xử lý |
|---|---|---|
| Cao | `musicflow_backend/Dockerfile:8` sao chép cả thư mục. `.dockerignore` của backend chỉ chặn đúng tên `.env`, trong khi máy có `.env.dev` và `.env.prod`. | Cả hai file có thể vào image. Loại `.env`, `.env.*`, logs, dữ liệu runtime và file tạm khỏi ngữ cảnh build. Dùng biến môi trường khi chạy. Kiểm tra danh sách đường dẫn trong image thử nghiệm, không in nội dung khóa. |
| Cao | `musicflow_lyrics_sync/Dockerfile:34` và `Dockerfile.gpu:26` dùng `COPY . .`. Có `.env`, `.git`, cache Python nhưng chưa có `.dockerignore`. | Bổ sung quy tắc riêng cho worker. Giữ đúng mô hình ONNX và bộ từ vựng. Với web, `Dockerfile:8` cũng đưa `.env` vào giai đoạn build, nhưng giai đoạn Nginx chỉ lấy thư mục dist. Kiểm tra các biến Vite được phép công khai. |
| Cao | `musicflow_lyrics_sync` có Git riêng. Git gốc cũng quản lý trực tiếp `main.py`, hai bản trong chỉ mục Git có mã đối tượng khác nhau. Git gốc bỏ qua thư mục tests, Git con theo dõi 3 trong 4 file test ở máy và 11 file pyc. | Xác minh nguồn Render thực sự triển khai. Đối chiếu hai lịch sử và lưu phần chưa commit trước khi quyết định dùng một kho hay tách riêng. Không xóa Git con. Nếu chọn kho gốc, đưa các test đã rà soát vào đó và ngừng theo dõi cache. |
| Cao | Mô hình ONNX ở Git gốc là con trỏ LFS 134 byte. Dockerfile có bước thử tải nhưng cho phép lỗi. | Lấy model LFS trước khi build và kiểm tra nạp được model trong image. Không dựa vào Git trong image vì build context có thể thiếu lịch sử hoặc quyền tải. |
| Vừa | `musicflow_backend/package.json:10–13` gọi `src/scripts/fix-song-source-by-role.js`. File tồn tại ở máy nhưng bị cả hai cấp .gitignore loại khỏi Git. | Bản clone mới thiếu script cho 4 lệnh migration. Chỉ đưa script cần thiết đã rà soát vào thư mục migration được Git quản lý. Các script thử nghiệm cục bộ còn 18 tham chiếu cũ tới Mistral hoặc song-like. |
| Vừa | Git gốc đang theo dõi 1.519 file trong `musicflow_app/node_modules`. Flutter có thêm package.json chứa Mongoose, không thấy mã JS của ứng dụng bên ngoài node_modules. | Xác nhận còn công cụ Node nào cần gói này. Sau đó bỏ theo dõi dependency đã cài bằng thay đổi riêng, giữ file trên máy. Giữ pubspec.lock cho ứng dụng Flutter. Quy tắc .gitignore không tự bỏ file đã được theo dõi. |

**Lưu ý khi commit.** Các file dịch vụ backend vừa chuyển và bộ test mới còn ở trạng thái chưa được Git theo dõi. Soát cả file mới lẫn file cũ bị xóa. Chỉ dùng `git commit -a` sẽ bỏ sót file mới. Quy tắc `.*/` cuối .gitignore cũng chặn workflow mới ở .github nếu sau này dùng GitHub Actions.

## 2. Phần nên giữ và phần cần tách

| Khu vực | Giữ nguyên | Nên tách khi chỉnh tiếp |
|---|---|---|
| Backend | `src/ai` lưu luật và prompt, `src/services/ai` xử lý nghiệp vụ, `tests` tách khỏi mã chạy. Giữ models, middleware, config, jobs và repositories. | `src/routes/admin.route.js` khoảng 2.047 dòng, xử lý nhiều endpoint và ghi dữ liệu trực tiếp. Tách nhóm playlist và chủ đề trước, giữ nguyên URL, xác thực và quyền admin. Sau đó tách xử lý công cụ khỏi assistant.service.js, thống kê và bảng xếp hạng khỏi song.service.js. |
| Web | Giữ ba nhóm pages theo vai trò, features/assistant, hooks/player, services và theme hiện tại. | `AccountSwitcherMenu.jsx:327` tự gọi refresh trong khi `services/api.js:96` cũng có luồng refresh. Tách hàm gọi mạng dùng chung nhưng giữ đúng phiên tài khoản đích. Tách ClientLibrary thành các tab và hộp thoại, ArtistLyricsDialog thành trình sửa, điều khiển tác vụ và phần nghe thử. Giữ giao diện cũ và màu sidebar. |
| Flutter | Giữ core/audio, data/models, data/services, presentation và test. Giữ các thư mục nền tảng Android, iOS, web và desktop theo chuẩn Flutter. | `ai_dj_screen.dart:165,230,324,366` và `voice_ai_dj_sheet.dart:201` gọi HTTP trực tiếp. Đối chiếu với `assistant_api_service.dart:148,247,268,289` rồi dùng chung lớp truy cập dữ liệu, giữ scope và cách xử lý lỗi. Đưa phần HTTP của edit_profile_screen vào service. Tách phần điều khiển và phần hiển thị của player_screen. |
| Worker | Giữ pipeline theo bước tải, xử lý âm thanh, căn, hậu xử lý và đánh giá. Giữ các điểm khởi động riêng khi còn triển khai trên nhiều nền tảng. | `pipeline/aligner.py` khoảng 1.423 dòng. Chỉ tách chuẩn hóa lời, suy luận ONNX và thuật toán CTC sau khi có test đối chiếu đầu ra. Kiểm tra `main.py:379–442` vì trạng thái hoàn thành hiện độc lập với chất lượng và vẫn có thể ghi nháp khi kiểm tra thất bại. |
| Tài liệu | Giữ docs/backend, docs/web, docs/mobile. | Cập nhật `docs/architecture.md:40,66,117–118` còn nêu Mistral. `docs/lyrics_alignment_pipeline.md:34,47` có tuyên bố đúng 100% thiếu bằng chứng. Tách bản báo cáo đã nộp khỏi tài liệu vận hành hiện tại, ghi ngày và phiên bản. |
| Công cụ | Giữ .agents, .codex, .claude, .vscode tại vị trí công cụ đang đọc. | Không gom theo tên thư mục nếu chưa kiểm tra đường dẫn cấu hình. Không đưa cấu hình cá nhân hoặc dữ liệu runtime vào Git. |

## 3. Trình tự đề xuất và cách nghiệm thu

1. **Đóng gói và Git.** Xử lý các mục ở phần 1. Kiểm tra bằng bản clone sạch, xác nhận đủ file test, migration và mô hình. Kiểm tra tên file trong image. Không chạy lệnh migration ghi dữ liệu chỉ để thử đường dẫn.
2. **Lập mốc kiểm thử.** Sửa bất đồng giữa test CTC và đặc tả trạng thái, bổ sung ca ký hiệu lặp. Thêm kiểm thử web cho chuyển tài khoản, tab Thư viện và lời karaoke trước khi tách giao diện.
3. **Thu gọn từng nghiệp vụ.** Mỗi lần chỉ chuyển một nhóm, giữ nguyên API và đường dẫn ứng dụng. Kiểm tra sau mỗi bước. Bắt đầu từ request trợ lý Flutter và refresh web, sau đó tách admin backend, cuối cùng mới đụng đến thuật toán.
4. **Cập nhật hướng dẫn.** Đồng bộ sơ đồ với đúng mã đang triển khai, ghi rõ phần nào phụ thuộc khóa dịch vụ và số liệu nào chỉ là minh họa.

## 4. Kết quả kiểm tra trên máy

| Kiểm tra | Kết quả |
|---|---|
| Backend · npm test | 69/69 đạt |
| Flutter · flutter test --no-pub | 36/36 đạt với dependency có sẵn |
| Web · npm run lint và npm run build | Build đạt, 0 lỗi lint, 1 cảnh báo dependency fetchSongs ở ArtistSong.jsx:174. Chưa thấy script test tự động trong package.json. |
| Worker · test_ctc_alignment_benchmark.py | 11/12 đạt. Dòng 92 mong bảng 50 × 5, thực tế 50 × 9 do trạng thái mở rộng 2N + 1 với N = 4. Cần rà đặc tả trước khi sửa test. Chưa chạy các bộ Python khác. |
| Docker Compose · hai profile dev và prod | Cấu hình hợp lệ. Chưa build hay triển khai image. |
