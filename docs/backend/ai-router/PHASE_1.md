# Phase 1 · Thử chuyển model trong trợ lý người nghe

[Kiến trúc đích](AI_ROUTER_ARCHITECTURE.md) · [Điều kiện nhà cung cấp](AI_PROVIDER_RESEARCH.md) · [Bộ đo tiếng Việt](AI_BENCHMARK_PLAN.md)

## Thử offline

Chạy `node tests/textPool.test.js` trong `musicflow_backend` để kiểm tra bằng API giả lập. Chạy `npm test` để kiểm tra cả backend. Các bài này dùng dữ liệu giả, không cần nhập khóa.

## Phạm vi

Cờ mặc định tắt. Trợ lý của người nghe ở nhánh auto, enrich và gemini mới dùng pool khi bật. Giữ xử lý nội bộ cho điều khiển, chỉnh playlist và các câu đơn giản. Admin, Artist, tạo ảnh, embedding, kiểm duyệt và các dịch vụ ngoài suy luận văn bản giữ cơ chế riêng. Việc chạy công cụ đã được đưa ra ngoài vòng retry cả ở đường Gemini cũ.

Khi bật, bỏ lượt viết lại prompt bằng Groq. Cả hai model nhận cùng lịch sử và công cụ. Chỉ gọi lần lượt. Không nhận ID tùy ý từ client. Cùng một provider dùng chung trạng thái chờ trong tiến trình, còn model đang phục vụ được ghi riêng theo gói. Khi không còn ứng viên, dùng xử lý nội bộ hiện có. Lỗi quyền và từ chối chính sách dừng ngay.

## Ví dụ thử trong môi trường phát triển

Chỉ thêm các dòng sau vào cấu hình backend riêng sau khi xác nhận tài khoản miễn phí, quyền xử lý nội dung và phạm vi người dùng. Giữ khóa trong cơ chế cấu hình bí mật hiện có. Pool đọc GROQ_API_KEY và GEMINI_API_KEY chính.

```dotenv
AI_TEXT_POOL_ENABLED=true
GROQ_QUOTA_TIER=free
GEMINI_QUOTA_TIER=free
AI_TEXT_POOL_BASIC=groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite
AI_TEXT_POOL_PLUS=groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite
AI_TEXT_POOL_PREMIUM=groq:openai/gpt-oss-20b,gemini:gemini-3.5-flash-lite
```

Mỗi dòng là danh sách độc lập. Gói bỏ trống không có ứng viên từ xa trong pool. Chỉ khai báo free nếu tài khoản thật đúng gói. Biến môi trường không thể ngăn nhà cung cấp tính tiền nếu khai báo sai. Cần kiểm tra trực tiếp console. Sau khi khởi động lại backend, thử một câu cảm xúc, tiếp đến lệnh “Tắt nhạc”. Dùng kiểm thử giả lập để tái hiện 429, không cố làm cạn quota thật. Đặt AI_TEXT_POOL_ENABLED=false và khởi động lại để quay về đường cũ.

## Giới hạn tại thời điểm Phase 1

Từ [Phase 2](PHASE_2.md), MongoDB lưu lựa chọn model, thời gian chờ và trạng thái vô hiệu hóa. Khởi động lại backend không còn xóa các trạng thái này.

- Tối đa 15 giây mỗi lần và 20 giây cho suy luận, mỗi endpoint được thử một lần. Dùng Retry-After của 429, thiếu thì chờ 60 giây. Với 401, 402, 403, 404 xem cách khôi phục ở giai đoạn 2.
- Chưa đồng bộ nhiều tiến trình, chưa lưu cooldown khi khởi động lại, chưa phân loại quota ngày, chưa đồng bộ bộ đếm với router Gemini cũ. Phase 2 sẽ xử lý các điểm này.
- Ngăn việc router gọi lại thao tác ghi trong cùng lượt. Chưa bảo đảm chống trùng khi client gửi lại HTTP hoặc tiến trình dừng sau khi ghi.
- Chưa đo chất lượng tiếng Việt, độ trễ và tính tương thích trực tiếp với hai API. Chưa bật production.
