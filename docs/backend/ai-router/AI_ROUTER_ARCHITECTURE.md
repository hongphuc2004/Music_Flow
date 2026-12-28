# 03 · Một model phục vụ, các model tương đương dự phòng

[Khảo sát](AI_PROVIDER_RESEARCH.md) · [Mã hiện tại](AI_INTEGRATION_AUDIT.md) · [Kiểm thử](AI_BENCHMARK_PLAN.md)

**Quy tắc chính** — Với cùng tập yêu cầu tương thích, giữ A khi A thành công. Nếu A bị giới hạn và B thành công, tiếp tục dùng B cho các tin sau. Khi A hồi phục, A đứng chờ. Không chia đều lượt, không gửi cùng tin nhắn cho nhiều model cùng lúc. Yêu cầu xử lý được tại máy chủ có thể dùng 0 lượt AI.

## Điều học từ 9Router

[Combos](https://github.com/decolua/9router/blob/master/gitbook/content/en/features/combos.md) mô tả chiến lược thử theo thứ tự, bắt đầu từ đầu danh sách, và chế độ xoay vòng. [Mã combo.js](https://github.com/decolua/9router/blob/master/open-sse/services/combo.js) phân biệt lỗi yêu cầu với việc toàn bộ thành viên không sẵn sàng và theo dõi mốc thử lại. MusicFlow giữ ứng viên vừa thành công để tránh quay về đầu danh sách mỗi tin. Một lỗi do dữ liệu của người dùng không làm hạ trạng thái toàn nhóm. [Repo tham khảo](https://github.com/decolua/9router) ghi MIT. Thiết kế độc lập, không nhập mã nguồn hay cấu hình đăng nhập của dự án đó.

## Ví dụ với ba tin liên tiếp

| Tin | Gọi tuần tự | Kết quả |
|---|---|---|
| Tạo playlist nhạc vui | A thành công | Lưu danh sách P, A tiếp tục hoạt động |
| Thêm 5 bài | Nếu lệnh xử lý nội bộ được thì sửa P tại server. Nếu cần AI và A trả 429, thử B với cùng P và yêu cầu | Ghi thay đổi đúng một lần, B tiếp quản nếu được dùng thành công |
| Tìm nhạc để tỉnh ngủ | B dù A đã hết thời gian chờ | A sẵn sàng dự phòng |

## Hợp đồng nội bộ đề xuất

- Registry lưu provider, model ID đề nghị và ID hiệu lực, môi trường, phiên bản kiểm chứng, khả năng JSON/tool/stream, giới hạn ngữ cảnh, tier cho phép, lớp dữ liệu, bằng chứng miễn phí và danh sách nhóm quota. Chỉ tham chiếu tên biến cấu hình.
- Input bất biến gồm mã yêu cầu, phiên bản hợp đồng, lịch sử tối thiểu, câu hiện tại, tham chiếu playlist, công cụ được phép và hạn chót. Cắt lượt cũ theo cửa sổ của tập ứng viên, giữ ràng buộc mới nhất và cặp tool call/result. Nếu vẫn quá dài, bỏ ứng viên thiếu dung lượng.
- Adapter thực hiện một cuộc gọi. Kết quả hợp lệ gồm văn bản hoặc danh sách lệnh có tên và đối số, usage, ID thực. Lỗi gồm loại, phạm vi, mốc thử lại và thông tin đã phát dữ liệu hay chưa. Không ghi prompt, API key, nội dung chat hoặc đối số vào log.
- Các model cùng vượt bài kiểm thử của một hợp đồng được thay thế lẫn nhau. Tập có thể chồng lấn. JSON thuần chưa chứng minh hỗ trợ công cụ. Không gán công việc cố định cho từng model. Chưa bật streaming đến khi kiểm tra được lỗi giữa luồng.

## Thuật toán

1. Xác thực người dùng, giữ lượt đúng một lần, phân loại nhánh nội bộ. Chụp ngữ cảnh và quyền từ server. Lọc theo môi trường, tier, chi phí, dữ liệu, khả năng, độ dài và quota. Chuẩn hóa alias trước khi loại trùng.
2. Ưu tiên active của nhóm tương thích và chính sách truy cập, sau đó theo thứ tự cấu hình. Nếu active chỉ thiếu khả năng cho một tin, bỏ qua trong tin đó, giữ active của nhóm cũ.
3. Kiểm tra và giữ suất trước khi gọi. Chỉ một lần gọi đang chờ cho mỗi yêu cầu. Từ [Phase 3](PHASE_3.md), thử từng nguồn đã duyệt tối đa một lần, tối đa bốn nguồn trong 30 giây. Chia thời gian còn lại cho số ứng viên còn lại, mỗi lượt tối đa 15 giây. Hủy yêu cầu trước nếu hết thời gian. Timeout cục bộ không bảo đảm upstream đã ngừng xử lý.
4. Kiểm tra cấu trúc và nội dung trả về. Khi thành công, cập nhật active có kiểm tra phiên bản. Sau khi chọn kết quả cuối mới cho phép backend thực thi. Chỉ chuyển model khi lỗi có thể phục hồi và chưa phát nội dung, chưa thực thi lệnh. Dừng khi hết thời gian, hết ứng viên hoặc người dùng hủy.
5. Gọi công cụ đã xác thực ngoài vòng thử lại. Dùng khóa duy nhất theo actor, cuộc trò chuyện, ID tin và thứ tự lệnh đã chốt. Lưu trạng thái trước khi ghi và kết quả sau khi ghi. Nếu mất kết nối sau khi ghi, đối chiếu bản ghi đích trước khi thử tiếp. Dùng transaction hoặc khóa duy nhất ở đích cho thao tác DB. Với dịch vụ ngoài thiếu idempotency, treo kết quả chưa rõ để đối soát.
6. Lưu tin và kết thúc reservation theo chính sách hiện có. Khi hết pool, dùng tìm kiếm hoặc gợi ý nội bộ nếu phù hợp. Trường hợp còn lại báo tạm gián đoạn kèm mốc thử lại nếu biết, không báo thành công giả.

## Phạm vi lỗi

| Tín hiệu | Xử lý |
|---|---|
| 429 ngắn hạn | Đọc Retry-After dạng giây hoặc ngày HTTP và tín hiệu reset. Đặt cooldown đúng nhóm RPM/TPM. Chuyển sang ứng viên còn ngân sách độc lập. |
| Hết ngày hoặc Neurons | Đánh dấu exhausted đến reset của nguồn cho toàn bộ thành viên dùng chung. Khi không rõ phạm vi, tạm nghỉ nguồn liên quan, không thử lần lượt mọi alias. |
| 502/503/504, timeout | Chuyển tuần tự nếu còn thời gian. Sau nhiều lỗi mở circuit tạm thời với thời gian chờ tăng dần có độ lệch ngẫu nhiên. |
| 401/403 do cấu hình, 402, model bị gỡ | Tắt thông tin xác thực hoặc ID lỗi, báo quản trị. Chỉ dùng ứng viên độc lập đã được duyệt. |
| 400 do đầu vào, bị từ chối bởi chính sách, thiếu quyền | Dừng. Không chuyển provider để vượt từ chối. |
| JSON sai, thiếu trường | Loại kết quả trước khi thực thi. Có thể thử ứng viên hợp lệ kế tiếp trong ngân sách. Tách lỗi adapter khỏi lỗi model. |
| Đã đẩy token hoặc thực thi lệnh | Dừng tự động chuyển. Trả trạng thái gián đoạn hoặc kết quả đã lưu. |

## Đồng thời và phục hồi

RAM làm bộ nhớ đệm. Đề xuất lưu mốc reset, phiên bản active, số lần thất bại và suất giữ tạm trong MongoDB. Cập nhật có điều kiện theo phiên bản cho từng nhóm quota. Nếu giữ một phần thất bại, hoàn lại phần chưa gửi. Không hoàn token upstream khi chưa biết đã bị tính hay chưa. Khi hết cooldown, chỉ một request thực được giữ quyền thử lại nếu cần. Không phát request nền để tiêu hết quota. Không cho phản hồi thành công cũ xóa mốc 429 mới.

## Triển khai và quay lui

1. Phase 1 dùng mock và cờ tắt mặc định. Thử cùng hợp đồng qua Groq và Gemini riêng rẽ trên dữ liệu tổng hợp sau khi xác minh tài khoản.
2. Phase 2 thêm trạng thái bền vững và kiểm tra đồng thời. Phase 3 chỉ thêm nguồn vượt kiểm thử. Phase 4 so với đường cũ theo độ đúng, độ trễ p50/p95, lượt gọi mỗi tin, lỗi và quota.
3. Phase 5 hiển thị số đo có nguồn, thời điểm và nhãn ước tính. Phase 6 mới xét các nghiệp vụ khác. Tắt cờ cho tin mới nếu sai quyền, ghi trùng, có nguy cơ tính phí hoặc chất lượng giảm. Không chạy lại tin đang xử lý qua cả hai đường.
