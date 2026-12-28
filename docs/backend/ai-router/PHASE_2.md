# Phase 2 · Hạn mức và phục hồi của Groq, Gemini

[Hướng dẫn bật thử](PHASE_1.md) · [Thiết kế](AI_ROUTER_ARCHITECTURE.md) · [Kiểm thử](AI_BENCHMARK_PLAN.md)

**Pool mặc định tắt.** Khi bật `AI_TEXT_POOL_ENABLED=true`, các tiến trình phải dùng chung database, tài khoản nhà cung cấp và cấu hình hạn mức. Bản này quản lý một tổ chức Groq và một dự án Gemini chính trên mỗi database. Nếu dev và production cùng dùng một tài khoản với hai database, cần chia ngân sách trước khi bật vì hai bộ đếm độc lập.

## Cấu hình

| Biến | Khi để trống | Cách tính |
|---|---|---|
| AI_TEXT_GROQ_RPM | 10 | Số lượt tối đa trong 60 giây gần nhất |
| AI_TEXT_GROQ_RPD | 100 | Giới hạn dự phòng trong 24 giờ gần nhất |
| AI_TEXT_GEMINI_RPM | Dựa vào phản hồi của API | Nhập giới hạn phút từ AI Studio để chặn trước khi gửi |
| AI_TEXT_GEMINI_RPD | Dựa vào phản hồi của API | Nhập giới hạn ngày từ AI Studio để chặn trước khi gửi |

Giá trị 0 hoặc sai định dạng chặn cấp suất. Các giới hạn này áp dụng cho lượt gọi. Chưa đặt trước tổng token đầu vào và đầu ra. Token có thể hết trước số lượt. Kiểm tra gói miễn phí trong console của từng nhà cung cấp trước khi bật.

- [Groq](https://console.groq.com/docs/rate-limits) trả số lượt ngày và token phút còn lại qua header. Khi còn 0, router chờ theo tín hiệu reset. Cửa sổ 24 giờ của MusicFlow có thể chặt hơn hạn mức thực.
- [Gemini](https://ai.google.dev/gemini-api/docs/rate-limits) đặt lại giới hạn ngày lúc 0 giờ Thái Bình Dương. Khi lỗi chỉ rõ đã hết lượt ngày theo model, router chờ ít nhất đến mốc này. Với 429 thiếu thông tin, mặc định chờ 60 giây.

## Khi nhiều yêu cầu cùng đến

Mongoose lưu tài liệu `listener-text-v1` qua model `AiTextPoolState`. Ba gói có lựa chọn active riêng. Mỗi nguồn dùng một bộ đếm và trạng thái chờ chung. Tài liệu chỉ lưu nhãn nguồn, thời gian, phiên bản và bộ đếm. Khóa API và nội dung chat không được ghi vào đây.

1. Backend giữ suất bằng cập nhật có điều kiện theo `revision`. Nếu có xung đột, đọc lại trạng thái và xét lại giới hạn. Khi không thể giữ suất, pool bỏ qua suy luận từ xa.
2. Mỗi suất đã giữ được tính một lượt kể cả khi timeout, mất kết nối hoặc 429. Bộ đếm này tách khỏi lượt của người nghe và có thể cao hơn số lượt nhà cung cấp ghi nhận.
3. Nếu không lưu được kết quả cấp hạn mức sau khi gọi, backend ghi cảnh báo và không gửi lại yêu cầu thành công. Kiểm tra kết nối MongoDB vì thời gian chờ mới có thể chưa được lưu.

Đường Groq cũ và hai ID Gemini chính `gemini-3.5-flash-lite`, `gemini-2.5-flash` cũng giữ suất khi bật pool. Router Gemini cũ vẫn có bộ đếm riêng. Lịch sử trước khi bật, dự án dự phòng, embedding và các model ngoài nhóm chưa được tính vào bộ đếm chung.

## Khi nguồn bị gián đoạn

- Ba lần lỗi tạm thời hoặc đầu ra sai liên tiếp khiến nguồn nghỉ từ 30 giây, tối đa 5 phút. Sau thời gian chờ, chỉ một yêu cầu thật được thử. Nếu tiến trình chết, quyền thử hết hạn sau 60 giây. Model phục hồi chờ đến khi cần mới tiếp quản.
- Lỗi 401, 402, 403 hoặc 404 từ adapter của pool lưu cờ `disabled` qua các lần khởi động lại. Sau khi sửa khóa, quyền, giá hoặc ID, tăng `AI_TEXT_<PROVIDER>_CREDENTIAL_VERSION` (ví dụ `AI_TEXT_GROQ_CREDENTIAL_VERSION`) đồng nhất trên các máy chủ và nạp lại cấu hình. Router cho phép thử lại khi cần và giữ nguyên bộ đếm.
- Để quay lui, đặt `AI_TEXT_POOL_ENABLED=false` và khởi động lại các tiến trình. Đường cũ trở lại theo dõi hạn mức riêng.

## Kiểm thử

Trong `musicflow_backend`, chạy `npm test`. Để kiểm thử riêng với MongoDB tạm trên localhost, đặt `MF_TEST_MONGO_PORT` bằng cổng tạm rồi chạy `node tests/textQuota.mongo.test.js`. Bài thử tạo tài liệu ID ngẫu nhiên trong database `mf_quota_test`, không đọc MONGO_URI và không dùng khóa thật.

Kết quả kiểm tra gồm 84/84 bài backend và một bài MongoDB 7 độc lập. Hai kết nối gửi 100 yêu cầu cùng tranh một suất, chỉ một yêu cầu được chấp nhận. Sau khi đóng cả hai và mở kết nối mới, lựa chọn Gemini và thời gian chờ Groq vẫn còn. Chưa đo tải trên Render hoặc gọi API thật.
