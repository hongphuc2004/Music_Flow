# Phase 3 · Thêm Cloudflare Workers AI và OpenRouter Free

[Quy tắc chuyển model](AI_ROUTER_ARCHITECTURE.md) · [Hạn mức dùng chung](PHASE_2.md) · [Kế hoạch đo chất lượng](AI_BENCHMARK_PLAN.md)

**Trạng thái** — Đã kiểm thử bằng phản hồi giả lập. Hai nguồn mới chưa được kiểm chứng trên tài khoản thật. Pool vẫn tắt mặc định. Chỉ bật trong môi trường thử nghiệm sau khi xác nhận gói miễn phí, điều kiện xử lý dữ liệu và nhà cung cấp cuối.

## Cấu hình từng nguồn

Trong backend, giữ khóa ở biến môi trường riêng của môi trường triển khai. File `.env.example` chỉ chứa tên biến và giá trị mẫu.

| Nguồn | Điều kiện tham gia | ID trong danh sách của gói |
|---|---|---|
| Cloudflare | Đặt `CLOUDFLARE_ACCOUNT_ID` là Account ID 32 ký tự hex, `CLOUDFLARE_API_TOKEN` có quyền gọi Workers AI và `CLOUDFLARE_QUOTA_TIER=free` sau khi xác nhận Workers Free | `cloudflare:@cf/openai/gpt-oss-20b` |
| OpenRouter | Đặt `OPENROUTER_API_KEY`, `OPENROUTER_QUOTA_TIER=free` và `OPENROUTER_ALLOWED_PROVIDERS` là danh sách slug nhà xử lý đã duyệt, phân cách bằng dấu phẩy | `openrouter:google/gemma-4-31b-it:free` |

Kiểm tra [Gemma 4 31B Free](https://openrouter.ai/google/gemma-4-31b-it:free) và [danh sách endpoint](https://openrouter.ai/api/v1/models/google/gemma-4-31b-it:free/endpoints) trước khi chọn slug. Ngày 24/12/2026, `google-ai-studio` có giá đầu vào và đầu ra bằng 0 và hỗ trợ tools. Tuyến GPT-OSS-20B Free cũ trả 404 khi tra endpoint. Khi cấu hình nhiều ID cùng nhà cung cấp, pool chỉ xét ID hợp lệ đầu tiên. Chỉ chọn nhà xử lý phù hợp với chính sách dữ liệu. Theo [quy tắc định tuyến OpenRouter](https://openrouter.ai/docs/guides/routing/provider-selection), backend gửi danh sách `only`, yêu cầu hỗ trợ đủ tham số, từ chối thu thập dữ liệu, tắt chuyển nguồn tự động bên trong OpenRouter và giới hạn giá prompt, completion, request bằng 0.

Ví dụ trình tự cho Basic khi cả bốn nguồn đã được duyệt và đã có thông tin kết nối theo [Phase 1](PHASE_1.md)

```dotenv
AI_TEXT_POOL_BASIC=groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite,cloudflare:@cf/openai/gpt-oss-20b,openrouter:google/gemma-4-31b-it:free
```

Plus và Premium đọc danh sách riêng ở `AI_TEXT_POOL_PLUS` và `AI_TEXT_POOL_PREMIUM`. Để thử độc lập, chỉ đặt ID của một nguồn trong gói thử. Bật `AI_TEXT_POOL_ENABLED=true` và khởi động lại backend. Dùng hội thoại tổng hợp, kiểm tra kết quả của lệnh tạo playlist và điều chỉnh danh sách. Xác nhận số lượt và chi phí trong console. Đặt lại cờ thành false và khởi động lại để quay về luồng cũ.

## Hạn mức và thời gian chờ

- [Cloudflare](https://developers.cloudflare.com/workers-ai/platform/pricing/) cấp ngân sách theo Neurons. `AI_TEXT_CLOUDFLARE_RPM` và `AI_TEXT_CLOUDFLARE_RPD` chỉ giới hạn lượt, để trống sẽ dựa vào phản hồi API. Theo [bảng mã lỗi](https://developers.cloudflare.com/workers-ai/platform/errors/), HTTP 429 mã 3036 khiến nguồn nghỉ đến 00:00 UTC hoặc lâu hơn nếu Retry-After yêu cầu. Mã 3040 chỉ tạm nghỉ. Cấu hình local không chặn được hóa đơn khi tài khoản thực là Workers Paid.
- [OpenRouter](https://openrouter.ai/docs/faq) có hạn mức khác nhau tùy tài khoản. MusicFlow đặt trần nội bộ 20 lượt/phút và 50 lượt/24 giờ. Có thể giảm qua `AI_TEXT_OPENROUTER_RPM` và `AI_TEXT_OPENROUTER_RPD`. Lỗi hết lượt ngày dùng mốc reset nếu có. Khi không có chỉ dẫn, chờ 24 giờ. Lỗi 403 dừng yêu cầu. Lỗi 404 do không còn endpoint tương thích cho phép thử nguồn tiếp theo.
- Từng nguồn chỉ được thử một lần. Khi có bốn ứng viên, lượt đầu có tối đa 5 giây. Ngân sách suy luận chung 20 giây không tăng khi chuyển nguồn. Nguồn đã thành công tiếp tục phục vụ, kể cả khi nguồn trước đã hồi quota.

## Kiểm tra lại

Chạy `node tests/textPool.test.js` trong `musicflow_backend` để thử chuyển qua bốn nguồn, sai cấu hình, lỗi chính sách, hết lượt ngày và giữ ngữ cảnh. Chạy `npm test` để kiểm tra toàn backend. Các bài này không đo chất lượng tiếng Việt hoặc tốc độ thực tế của dịch vụ.
