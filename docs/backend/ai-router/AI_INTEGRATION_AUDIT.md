# 02 · Những điểm cần thay đổi trong backend

[Khảo sát](AI_PROVIDER_RESEARCH.md) · [Thiết kế](AI_ROUTER_ARCHITECTURE.md) · [Kiểm thử](AI_BENCHMARK_PLAN.md)

Kiểm tra tĩnh tại workspace ngày 23/12/2026. Đường dẫn ngắn dưới đây tính từ [src/services/ai](../../../musicflow_backend/src/services/ai/). Phát hiện rủi ro qua cấu trúc mã, chưa kết luận lỗi đã xảy ra trên production.

## Theo dấu một tin nhắn

1. [ai.controller.js](../../../musicflow_backend/src/controllers/ai.controller.js) và [assistant.controller.js](../../../musicflow_backend/src/controllers/assistant.controller.js) là các điểm vào cần kiểm tra hồi quy. Giữ hợp đồng với web và Flutter.
2. [assistant.service.js](../../../musicflow_backend/src/services/ai/assistant/assistant.service.js#L1238) giữ lượt ở `quota.reserve`. Khoảng dòng 1270–1293, loại yêu cầu, khóa Gemini và quyền người dùng quyết định nhánh xử lý. Đọc lịch sử, hồ sơ và tiền xử lý có thể chạy song song. Nhánh edit, control và local đã có xử lý riêng, giữ nguyên.
3. [aiOrchestrator](../../../musicflow_backend/src/services/ai/assistant/aiOrchestrator.service.js#L47) có thể bỏ qua phân tích. Khi cần, [moodEnricher](../../../musicflow_backend/src/services/ai/mood/moodEnricher.service.js#L76) gọi Groq lấy JSON để bổ sung prompt. Nếu lỗi, yêu cầu gốc vẫn có thể đi tiếp. Đây là một bước riêng có thể tiêu thêm lượt AI ngay cả khi mọi thứ thành công.
4. [assistant.service.js dòng 1353](../../../musicflow_backend/src/services/ai/assistant/assistant.service.js#L1353) gọi Gemini, dựng lịch sử và danh sách công cụ theo vai trò. Trong callback, mã xử lý cả function calls, tạo playlist và tạo ảnh. Sau đó có kiểm tra kết quả, phương án nội bộ, lưu tin nhắn và `quota.finish(reservation, saved)` ở dòng 1787.

## Thứ tự xử lý rủi ro

| Ưu tiên | Bằng chứng | Thay đổi cần làm |
|---|---|---|
| P0 | `executeAssistantToolCalls` nằm trong callback mà router có thể gọi lại. [Tiện ích](../../../musicflow_backend/src/services/ai/assistant/assistantToolCalls.util.js) giới hạn 3 công cụ nhưng giới hạn số lượng không chống thực thi trùng. | Chỉ thử lại suy luận trước khi có tác dụng phụ. Kiểm tra quyền và ghi nhận tác vụ sau khi router trả kết quả. Test lỗi sau khi tạo playlist, trước khi lưu chat. |
| P0 | [geminiRouter dòng 430–456](../../../musicflow_backend/src/services/ai/providers/geminiRouter.service.js#L430) thêm model phát hiện động và có thể đẩy preferredModel lên đầu. Danh sách theo tier ban đầu chưa đủ để bảo đảm miễn phí. | Áp dụng cùng bộ lọc gói, giá, quyền, dữ liệu và khả năng sau khi xác định ID thật, kể cả model được ưu tiên. Tắt tự thêm model khi chưa duyệt. |
| P0 | [groqProvider](../../../musicflow_backend/src/services/ai/providers/groqProvider.service.js#L20) chờ 1.800 ms, tự giữ retryAt, mặc định 60 giây khi 429. [Gemini](../../../musicflow_backend/src/services/ai/providers/geminiRouter.service.js#L474) có vòng lặp thử lại riêng. | Adapter gọi đúng một lần. Ngân sách thời gian và số lần thử thuộc router. Giữ phân loại lỗi, chuyển trạng thái hạn mức lên một nơi. |
| P1 | Nhánh AI kiểm tra biến khóa Gemini. Mất Gemini có thể làm tuyến mới không được xét dù Groq còn dùng được. | Kiểm tra pool có ứng viên phù hợp. Giữ đường xử lý nội bộ khi trống. |
| P1 | [Prompt](../../../musicflow_backend/src/ai/prompts/mood-enricher.md) yêu cầu tempo và language, validator chỉ kiểm tra constraints là object, chưa kiểm tra phần tử mảng. | Kiểm tra enum, kiểu phần tử và giới hạn độ dài. Giữ nguyên sáu trường khi đối chiếu với đường cũ. |
| P1 | `assistant/aiQuota.service.js` tính lượt người dùng. `providers/geminiQuota.service.js` theo dõi tài nguyên upstream. | Một reservation cho tin nhắn, ghi nhận riêng từng lần gọi provider. Không trừ lượt lần hai khi failover. |
| P1 | `buildGeminiHistory` và `response.functionCalls()` gắn với SDK. | Chuẩn hóa lịch sử, đối số, mã công cụ và lỗi. Lấy actor, role và ID playlist từ backend. Không chuyển chữ ký riêng của Gemini sang model khác. |

## Phạm vi vận hành

- Giữ `assistant/aiIntent`, `listenerRouting`, `assistantSongHistory` và `mood/{moodPlaylist,moodSelection,moodEdit}` làm nguồn nghiệp vụ. Model chỉ đề xuất thao tác. Bài hát phải được xác nhận qua dữ liệu MusicFlow.
- `analysis/{aiAutoTagging,aiModeration,songIntelligence}` và `providers/imageGenerator` còn phụ thuộc SDK Gemini. Giữ API router cũ cho các nơi này. Không thay toàn cục. Giữ kiểm duyệt âm thanh, tạo ảnh và worker Lyrics Sync ngoài thử nghiệm văn bản.
- `providers/geminiEmbedding` dùng giới hạn, model và dữ liệu vector riêng. Đổi model cần đánh giá lại chỉ mục. Giữ hàm tính ngày Pacific mà embedding đang nhập từ router cũ.
- Kiểm tra `src/server.js` khi khởi động và `src/services/search/search.service.js` trước khi xóa export cũ. Có import chưa chứng minh có cuộc gọi tính phí.
- Giữ bộ kiểm thử trong `musicflow_backend/tests`. Đối chiếu `src/scripts/benchmark-ai-pipeline-v2.js` khi đo đường cũ, tránh chạy script dùng dịch vụ thật cùng kiểm thử offline.

## Điều kiện chuyển sang Phase 1

Bắt đầu bằng adapter giả, giữ mặc định luồng cũ. Với nhánh mới, bỏ tiền xử lý Groq riêng khi mô hình chính đủ khả năng trả kế hoạch hoàn chỉnh. So sánh chất lượng với đường cũ bằng cùng dữ liệu giả. Nếu chưa đạt, giữ nhóm yêu cầu đó ở đường cũ, không gọi song song hai model để so kết quả trên tin nhắn thật.
