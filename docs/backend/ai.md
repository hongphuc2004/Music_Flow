# Dịch vụ AI của MusicFlow

Nếu cần lần theo một tin nhắn, bắt đầu ở [assistant.controller.js](../../musicflow_backend/src/controllers/assistant.controller.js), sau đó mở [assistant.service.js](../../musicflow_backend/src/services/ai/assistant/assistant.service.js) và tìm `processMessage`.

## Tìm file theo việc cần làm

Các đường dẫn dưới đây tính từ [musicflow_backend/src/services](../../musicflow_backend/src/services).

| Thư mục | Câu hỏi | File nên mở |
|---|---|---|
| [ai/assistant](../../musicflow_backend/src/services/ai/assistant) | Yêu cầu nào xử lý bằng luật, yêu cầu nào gọi mô hình? | `listenerRouting.service.js`, `aiIntent.service.js`, `aiOrchestrator.service.js` |
| ai/assistant | Lịch sử, công cụ và hạn mức người dùng ở đâu? | `assistantSongHistory.js`, `assistantToolCalls.util.js`, `aiQuota.service.js` |
| [ai/mood](../../musicflow_backend/src/services/ai/mood) | Vì sao chọn những bài này? Làm sao đổi một bài? | `moodPlaylist.service.js`, `moodSelection.service.js`, `moodEdit.service.js` |
| ai/mood | Kiểm tra kết quả phân tích cảm xúc của Groq thế nào? | `moodEnricher.service.js` |
| [ai/providers](../../musicflow_backend/src/services/ai/providers) | Kết nối Groq, chọn model Gemini và theo dõi hạn mức nhà cung cấp ở đâu? | `groqProvider.service.js`, `geminiRouter.service.js`, `geminiQuota.service.js` |
| ai/providers | Tìm bài theo nghĩa hoặc tạo ảnh thế nào? | `geminiEmbedding.service.js`, `imageGenerator.service.js` |
| [ai/analysis](../../musicflow_backend/src/services/ai/analysis) | Gắn nhãn, phân tích lời và kiểm duyệt bài ở đâu? | `aiAutoTagging.service.js`, `songIntelligence.service.js`, `aiModeration.service.js` |
| [recommendation](../../musicflow_backend/src/services/recommendation) | Gu nghe nhạc và sở thích gần đây ảnh hưởng kết quả thế nào? | `personalization.service.js`, `recommendation.service.js`, `adaptiveRecommendation.service.js` |
| [search](../../musicflow_backend/src/services/search) | Tìm trong kho và tìm liên kết ngoài ở đâu? | `search.service.js`, `externalMusicSearch.service.js` |

[Thư mục src/ai](../../musicflow_backend/src/ai) chứa mẫu câu lệnh, luật, tài liệu tham chiếu và mã đọc chúng. Khi sửa câu hướng dẫn phân tích cảm xúc, mở `src/ai/prompts/mood-enricher.md`. Khi sửa cách xử lý phản hồi, mở `src/services/ai/mood/moodEnricher.service.js`.

## Theo dõi một yêu cầu từ giao diện

1. Web gửi `POST /api/ai/assistant/messages`. Controller kiểm tra dữ liệu. Trợ lý nhận diện lệnh chỉnh sửa, kiểm tra hạn mức và chọn cách xử lý.
2. “Tạo 5 bài nhạc chill” có thể đi thẳng vào xử lý nội bộ. “Hôm nay tôi rất cô đơn” đi vào nhánh làm rõ ngữ cảnh nếu Gemini được cấu hình. “Ý nghĩa bài hát này” có thể đi thẳng đến Gemini.
3. Khi cần làm rõ ngữ cảnh, Groq nhận câu người dùng và trả dữ liệu có cấu trúc. Nếu thiếu `GROQ_API_KEY`, hết thời gian chờ, gặp lỗi hoặc sai cấu trúc, bộ điều phối gửi yêu cầu gốc sang Gemini. Model và hạn mức phụ thuộc cấu hình. Hạn mức ứng dụng trong `aiQuota.service.js` và giới hạn nhà cung cấp trong `geminiQuota.service.js` phục vụ hai mục đích khác nhau.
4. Khi tạo playlist, máy chủ lọc bài công khai, loại bài bị chặn, xếp hạng ứng viên rồi chọn theo lịch sử và độ đa dạng. Với “từ buồn đến vui”, xem `journeyFor` và `buildJourney`. Với “đổi bài số 1”, xem `parseEdit` và `editPlaylist`. Thao tác lưu từ chat sang Thư viện nằm trong `savePlaylist` ở controller.
5. Khi tìm bài không có trong kho, trợ lý có thể gợi ý liên kết ngoài. Cấu hình tìm kiếm liên quan gồm `YOUTUBE_API_KEY`, `SPOTIFY_CLIENT_ID` và `SPOTIFY_CLIENT_SECRET`.

## Nghiệp vụ liên quan

- [song.service.js](../../musicflow_backend/src/services/song.service.js) gọi kiểm duyệt khi tạo hoặc cập nhật bài. Kết quả có thể là `SAFE`, `REVIEW` hoặc `BLOCK`. [Tác vụ phân tích](../../musicflow_backend/src/jobs/songIntelligence.job.js) xử lý các bài cần bổ sung thông tin.
- [lyrics.service.js](../../musicflow_backend/src/services/lyrics.service.js) quản lý bản nháp, xuất bản và tác vụ đồng bộ. [Worker Python](../../musicflow_lyrics_sync/main.py) đọc tác vụ và xử lý âm thanh. Phần căn lời có sẵn dùng Wav2Vec2 và CTC. Nhận diện lời từ âm thanh là một luồng riêng.
- `geminiRouter.service.js` lưu trạng thái ở `musicflow_backend/data/`. Thư mục này nằm ngoài mã nguồn.

## Kiểm thử

Từ `musicflow_backend/`, chạy `npm test` để chạy các bộ kiểm thử đăng ký trong `package.json`. Khi thêm bộ mới, tạo file `tests/<tên>.test.js` và thêm đường dẫn vào lệnh test.

```sh
node --test tests/moodPlaylist.test.js tests/aiOperations.test.js
node --test tests/assistantApi.integration.test.js tests/geminiFallback.test.js
```
