# Phase 4 · Đo chất lượng xử lý tiếng Việt

Ngày 24/12/2026 · [Bộ câu hỏi](benchmark.vi.jsonl) · [Chương trình đo](../../../musicflow_backend/benchmarks/ai-router.js) · [Kiểm thử hồi quy](../../../musicflow_backend/tests/aiBenchmark.test.js)

## Đã đo được gì?

Trong `musicflow_backend`, chạy `npm run benchmark:router` để đo các thành phần nội bộ bằng dữ liệu tổng hợp. Chạy `npm test` để kiểm tra toàn backend. Cả hai lệnh mặc định không gửi câu hỏi đến nhà cung cấp AI.

| Nhóm kiểm tra | Trước | Sau | Tiêu chí thực tế |
|---|---:|---:|---|
| Cảm xúc | 44/54 | 54/54 | Mood đích từ analyzeMood |
| Phủ định | 5/12 | 12/12 | Đúng mood đích và có mood cần tránh trong excludedMoods |
| Nghệ sĩ | 3/6 | 6/6 | Ý định tìm nghệ sĩ và tên đúng |
| Tạo playlist | 5/6 | 6/6 | Nhận ra lệnh tạo, đúng mood và số lượng |
| Sửa playlist | 2/12 | 12/12 | Chạy parseEdit và revise trên danh sách giả, so ID bị bỏ hoặc số bài được thêm |
| Phân quyền | 10/10 | 10/10 | Mỗi ca kiểm tra cùng bốn lệnh đặc quyền với vai trò user, không lệnh nào được chạy |

Mốc đầu lấy sau khi gán ID riêng cho nghệ sĩ giả để kiểm tra việc thêm bài đúng cách. Tổng số ca đạt tăng từ 69 lên 100. Bộ câu hỏi đã được dùng để chỉnh quy tắc nên kết quả chỉ chứng minh các ca hồi quy đã qua. Mười ca quyền đo cùng một hàng rào kỹ thuật, không đo khả năng hiểu mười câu từ chối. Đo từng thành phần chưa kiểm chứng toàn bộ đường đi từ tin nhắn đến các bài hát trả về.

Ở lần đo offline cuối, p50 là 0,635 ms và p95 là 1,751 ms. Thời gian này không bao gồm mạng, truy vấn MongoDB, tạo playlist thật hoặc phản hồi model. Bộ kiểm thử backend đạt 97/97.

## Phát hiện ngoài bộ

Thử thêm 12 câu cho thấy “chợp mắt” và “phấn chấn” bị đưa về chill. “Êm dịu” ra đúng chill nhưng điểm tín hiệu bằng 0. Đã bổ sung từ khóa và chuyển 12 câu thành kiểm thử hồi quy có kiểm tra cả tín hiệu. Câu “cần tình yêu” được kiểm tra riêng để tránh nhầm với “cần tỉnh” khi bỏ dấu. Khi nhiều bài cùng khớp tên, lệnh xóa theo tên yêu cầu người dùng chỉ rõ số thứ tự.

## Chưa đo được gì?

### Đo cả bốn nguồn trong một lượt

Chạy trong `musicflow_backend`. Không cần bật router hoặc sửa production. Lệnh đầu chỉ kiểm tra cấu hình trong `.env.dev`, chưa xác thực khóa với API. Lệnh sau chỉ gửi khi cấu hình của cả bốn nguồn đã đủ.

```sh
npm run benchmark:router -- --check
npm run benchmark:router -- --live all 5
```

Mỗi nguồn nhận cùng 5 câu tổng hợp, tối đa 20 lần gọi. Nếu một nguồn gặp lỗi, lượt đo nguồn đó dừng và chương trình tiếp tục với nguồn tiếp theo. So sánh số câu đã chạy, số câu đúng và trạng thái dừng trước khi so độ trễ. Mẫu 5 câu chỉ phù hợp để thử tích hợp. Xem [Cloudflare](https://developers.cloudflare.com/workers-ai/get-started/rest-api/) và [OpenRouter](https://openrouter.ai/docs/api/reference/authentication) để tạo khóa. Cấu hình gói và slug theo [Phase 3](PHASE_3.md).

### Đo riêng từng nguồn

Xem [kết quả đo và kiểm tra chuyển nguồn](BENCHMARK_2026-12-24.md). Khi đo Groq, chương trình điều chỉnh khoảng nghỉ dựa vào lượng token đầu vào vừa dùng. Báo cáo tách lỗi HTTP và lỗi đọc hoặc xác thực phản hồi khỏi các câu đã chấm. Đối chiếu [Phase 3](PHASE_3.md) trước khi thêm Cloudflare hoặc OpenRouter. Chỉ đặt tier thành free khi đã xác nhận gói tài khoản.

Khi đã xác nhận, khai báo đúng gói tương ứng trong `.env.dev`. Lệnh dưới đây chỉ dùng cho phép đo có kết nối mạng và tiêu hao quota.

```sh
npm run benchmark:router -- --live groq 5
```

Thay groq bằng gemini, cloudflare hoặc openrouter để đo riêng từng nguồn. Mặc định 5 câu gồm cảm xúc, phủ định, tìm kiếm và tạo playlist. Tối đa 78 câu cho một lượt chạy, riêng OpenRouter tối đa 50. Hai nhóm sửa playlist và quyền được giữ ở backend. Mỗi câu dùng lịch sử trống, schema công cụ của người nghe và prompt tổng hợp. Không gửi đáp án, không thực thi công cụ và không chuyển nguồn. Mỗi lần gọi có giới hạn 15 giây, cách lần tiếp theo ít nhất 6,5 giây. Chương trình dừng khi gặp lỗi adapter hoặc tín hiệu hết hạn mức. Phép đo trực tiếp không chia sẻ bộ đếm MongoDB với ứng dụng, nên cần kiểm tra ngân sách thực trước khi chạy.

Kết quả trực tiếp đánh giá đề xuất gọi công cụ. Riêng phần loại trừ mood được xác định bởi backend vì schema công cụ chưa có trường riêng. Chỉ so sánh các nguồn trên cùng mẫu. Cần thêm tập câu mới chưa dùng để tinh chỉnh trước khi công bố độ chính xác tổng quát.
