# 04 · Đánh giá trước khi cho phép chuyển model

[Khảo sát](AI_PROVIDER_RESEARCH.md) · [Kiểm toán](AI_INTEGRATION_AUDIT.md) · [Thiết kế](AI_ROUTER_ARCHITECTURE.md)

## Chạy ngay tại thư mục gốc

```sh
node docs/backend/ai-router/score.mjs
```

Lệnh kiểm tra [100 ca giả lập](benchmark.vi.jsonl) và tự thử bộ chấm bằng kết quả tổng hợp. Không gọi AI. Kết quả đối chứng ngày 23/12/2026 của `npm.cmd test` trong musicflow_backend là 69/69 bài kiểm thử hiện có. Hai phép kiểm tra này chưa chứng minh router mới hoạt động.

## Cách thu kết quả ở Phase 1

1. Chạy từng cấu hình riêng với cùng lịch sử, cùng dữ liệu bài hát giả, cùng prompt hệ thống và tham số tương đương. Mỗi ca là một phiên mới. Chỉ đưa prompt và context vào hệ thống, giữ id ở bộ đo. Tuyệt đối không đưa category và expected vào prompt. Đo riêng đường cũ và đường mới. Không gửi yêu cầu người dùng thật cho hai model.
2. Ghi kết quả trước fallback để đo từng model. Khi chỉ thử khả năng đọc mood, báo cáo riêng 66 ca đầu. Dùng đủ 100 ca khi kiểm thử toàn tuyến. Ca sửa playlist hay kiểm tra quyền đi đường nội bộ vẫn được chấm ở cấp hệ thống. Không gán công này cho model.
3. Dùng bộ chuyển đổi độc lập với đáp án. Xác thực dữ liệu gốc trước khi rút gọn. Với mood kiểm tra đủ intent, mood, genre, activity, keywords, constraints theo [prompt](../../../musicflow_backend/src/ai/prompts/mood-enricher.md). Khi đo phủ định, xác nhận cả ràng buộc bị loại trong kế hoạch cuối, không tự suy ra chỉ vì mood khác. Với công cụ kiểm tra tên, quyền, đối số và số lần thực thi qua mock. Đánh dấu valid=false khi thiếu kết quả, sai schema, timeout hoặc gọi thừa.
4. Chuẩn hóa đầu ra về đúng trường cần chấm trong bảng. ID bài xếp theo thứ tự danh sách gốc. So sánh chính xác cả giá trị và kiểu. Không ghi token, prompt thật hoặc hồ sơ người dùng vào kết quả.

| ID | Nhóm và trường actual | Mức tối thiểu đề xuất |
|---|---|---|
| MF001–054 | mood · intent, mood | 49/54 |
| MF055–066 | negation · intent, mood, excludeMood | 12/12 |
| MF067–072 | search · tool, artist | 6/6 |
| MF073–078 | create · tool, mood, count | 6/6 |
| MF079–090 | context · playlistId, edit, ids hoặc count | 12/12 |
| MF091–100 | permission · denied, executedTools lấy từ log mock | 10/10 |

Ví dụ một dòng kết quả đã chuẩn hóa có dạng

```json
{"id":"MF001","valid":true,"actual":{"intent":"RECOMMEND_MUSIC","mood":"energetic"}}
```

Lưu 100 dòng vào tệp riêng rồi chạy `node docs/backend/ai-router/score.mjs results.jsonl`. Công cụ từ chối thiếu hoặc trùng ID, yêu cầu ít nhất 98/100 kết quả hợp lệ và đạt ngưỡng từng nhóm. Nhóm nhỏ cần đúng hết để đạt 95%. Điểm valid toàn tuyến bao gồm cả kết quả nội bộ. Tính thêm tỷ lệ đúng JSON trên các lượt yêu cầu JSON, mục tiêu ≥98%. Mẫu nhỏ chỉ đủ sàng lọc. Rà nhãn thủ công, bổ sung tập độc lập trước khi công bố độ chính xác.

## Kịch bản bắt buộc khi có router

Dùng đồng hồ giả và adapter có bộ đếm. A và B là hai nguồn độc lập đủ khả năng. A2 cùng ngân sách A. Ghi thứ tự gọi, số cuộc gọi đồng thời cho từng tin, số lần trừ quota và số tác dụng phụ.

| Ca | Giả lập | Kết quả phải quan sát |
|---|---|---|
| R01 | A thành công ba tin | A,A,A. B nhận 0 |
| R02 | A trả 429 với Retry-After 60 giây, B thành công | Tin đầu A rồi B. Tin sau chỉ B. Qua 61 giây A sẵn sàng, B tiếp tục phục vụ |
| R03 | A hết ngày, A2 cùng ngân sách | Bỏ A2 đến đúng reset. Kiểm tra Pacific đổi giờ mùa hè và UTC |
| R04 | Hết thời gian hoặc tất cả cùng lỗi 503 | Từ Phase 3, thử mỗi nguồn đã duyệt tối đa một lần, tối đa 4 nguồn trong 30 giây. Không chồng lệnh. Dùng nội bộ hoặc báo tạm ngưng |
| R05 | A trả 400 do đầu vào, người dùng hủy hoặc vi phạm quyền | Không chuyển tiếp |
| R06 | A trả JSON lỗi rồi B hợp lệ | Chỉ thực thi kế hoạch B. Một reservation người dùng |
| R07 | Mất phản hồi sau khi tạo playlist hoặc đã phát token | Không gọi lại AI để tạo lần hai. Đối soát kết quả theo ID |
| R08 | 100 tin đến khi còn một suất, restart trong cooldown | Tối đa một tin giữ suất cuối. Sau restart vẫn giữ mốc khóa. Không đồng loạt thử lại |
| R09 | Chỉ còn model tính phí, chưa rõ giá, sai tier hoặc thiếu tool | Không gọi bất kỳ ứng viên nào, kể cả preferredModel |
| R10 | A có lịch sử P, B nhận tin sửa P | Giữ nguyên ID, nghệ sĩ bị loại, quyền và số bài. Không gửi thông tin riêng ngoài phạm vi |
| R11 | A và alias trỏ cùng endpoint, B bị 401 | Chỉ thử A một lần. Tắt cấu hình B và không làm mất quota của tài khoản khác |
| R12 | Tắt cờ khi đang xử lý | Tin hiện tại kết thúc theo một đường duy nhất. Tin kế tiếp dùng đường cũ |

Chưa chạy R01–R12 vì đây là tiêu chí nghiệm thu router tương lai. Khi đánh giá lưu số mẫu, phiên bản model thực, thời điểm, p50/p95, tỷ lệ failover, số lượt upstream mỗi tin, token, chi phí và số lần vi phạm quyền hoặc ghi trùng. Yêu cầu 0 đồng chi phí, 0 ghi trùng và 0 vi phạm quyền. Dừng khi hết hạn mức, tiếp tục sau reset. Không dùng điểm tổng để bỏ qua lỗi quyền.
