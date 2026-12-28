# Đo thử bốn nguồn AI ngày 24/12/2026

## Đo Groq sau khi chọn công cụ theo yêu cầu

Đo trực tiếp 5 câu tổng hợp, không thực thi công cụ. Các câu này đi qua bộ chọn công cụ trong benchmark, kể cả khi ứng dụng có thể xử lý cục bộ. Mỗi câu gửi một công cụ. Câu nối tiếp, câu liên quan gu cá nhân và yêu cầu chưa rõ vẫn có thể cần đủ ngữ cảnh.

| Ca | Token đầu vào trước | Token đầu vào sau |
|---|---:|---:|
| MF001 | 1.676 | 536 |
| MF058 | 1.670 | 530 |
| MF067 | 1.665 | 525 |
| MF076 | 1.665 | 394 |
| MF020 | 1.665 | 525 |

Lượt đầu sau khi thu gọn trượt MF058 và gặp HTTP 400 ở MF067. Chưa xác định nguyên nhân HTTP 400. Sau khi làm rõ hướng dẫn tìm nhạc, lượt cuối đạt 5/5, trung vị 591 ms. Trung bình giảm từ 1.668 xuống 502 token đầu vào mỗi câu, khoảng 70%. Chưa đo lại các nguồn khác với bộ chọn mới.

## Kiểm tra lại sau khi sửa

Các lượt dưới đây dùng câu tổng hợp và API thật. Mỗi nguồn được đo riêng ở từng bước sửa. Số mẫu nhỏ nên kết quả chỉ dùng để kiểm tra tích hợp.

| Nguồn | Kết quả | Trung vị phản hồi | Ghi nhận |
|---|---|---:|---|
| Groq | 5/5 | 695 ms | MF001 giảm từ 3.242 xuống 1.676 token đầu vào. Đã rút gọn hướng dẫn và giãn thời gian giữa các lần đo. |
| Gemini | 4/5 | 2.511 ms | Trượt MF067. Khi chẩn đoán có lần nhận `Vũ.`. Sau khi yêu cầu giữ nguyên tên, thử riêng MF067 đạt 1/1. |
| Cloudflare | 5/5 | 1.981 ms | Trước đó có lần thiếu kết thúc hợp lệ và có lần nhận phản hồi lỗi ở 256 token. Đã đặt giới hạn đầu ra 1.024 token. |
| OpenRouter | Chưa chấm được | — | HTTP 429, chưa có tín hiệu xác định hết hạn mức ngày. |

Đã kiểm tra chuyển nguồn trong tiến trình dev riêng, dùng bộ đếm trong RAM. OpenRouter trả HTTP 429, Cloudflare tiếp nhận cùng yêu cầu và trả đúng `search_music` với `artist` là `Vũ`. Không thực thi tìm kiếm trên MongoDB. Chưa bật chuyển nguồn cho hội thoại thật ở dev hoặc production.

Sau lượt đo Groq, đã thêm kiểm tra ngân sách còn lại so với số token đầu vào vừa dùng khi có thời gian reset. Kiểm tra này dùng header giả lập trong bộ test. Lượt đo Groq và Gemini diễn ra trước chỉnh sửa cuối về dấu chấm trong tên nghệ sĩ.

## Lượt đo ban đầu

Đã gọi API thật từ môi trường dev. Mỗi nguồn nhận tối đa 5 câu tổng hợp theo cùng thứ tự, dừng khi có lỗi hoặc tín hiệu hết hạn mức. Không thực thi công cụ ghi dữ liệu. Không bật router production.

| Nguồn | Model | Lần gọi | Ca đạt | Lý do dừng |
|---|---|---:|---:|---|
| Groq | openai/gpt-oss-20b | 3 | 2 | limited ở MF067 |
| Gemini | gemini-3.5-flash-lite | 5 | 3 | unavailable ở MF020 |
| Cloudflare | @cf/openai/gpt-oss-20b | 1 | 0 | invalid ở MF001 |
| OpenRouter | google/gemma-4-31b-it:free | 1 | 0 | HTTP 429 ở MF001 |

## Kết quả từng câu

| Ca | Groq | Gemini | Cloudflare | OpenRouter |
|---|---|---|---|---|
| MF001 · Buồn ngủ, cần tỉnh táo | Đạt | Đạt | Phản hồi không hợp lệ | 429 |
| MF058 · Tránh nhạc buồn, muốn vui | Đạt | Đạt | Chưa gọi | Chưa gọi |
| MF067 · Tìm bài hát của Vũ | Dừng ở giới hạn | Chưa khớp tiêu chí | Chưa gọi | Chưa gọi |
| MF076 · Tạo playlist chill 10 bài | Chưa gọi | Đạt | Chưa gọi | Chưa gọi |
| MF020 · Bật nhạc ru ngủ | Chưa gọi | Không khả dụng | Chưa gọi | Chưa gọi |

MF058 kiểm tra cả mood mà model đề xuất và điều kiện loại trừ của backend. MF067 yêu cầu đúng công cụ search_music và đúng tên nghệ sĩ. Kết quả không lưu câu trả lời gốc nên chưa xác định thành phần nào bị lệch. Cloudflare không qua bước đọc hoặc xác thực phản hồi. Tín hiệu này chưa đủ để kết luận lỗi cấu hình, quyền hay nội dung.

## Cách đọc

Tổng cộng 10 lần gọi, có 5 kết quả đạt tiêu chí. Chưa đủ dữ liệu để xếp hạng tốc độ hay độ chính xác. Công cụ lúc chạy gộp lỗi vào số mẫu và thời gian phản hồi. Với Groq, trạng thái limited có thể do HTTP 429 hoặc do phản hồi cuối có header báo hết lượt. Không suy diễn MF067 là câu sai. Sau lượt này, công cụ đã tách attempted, samples, failedCase và chỉ tính độ trễ trên phản hồi hợp lệ. Chưa chạy lại API thật.

OpenRouter dùng Gemma 4 vì danh mục endpoint GPT-OSS-20B Free trả 404 tại thời điểm kiểm tra. Bốn nguồn dùng cùng công cụ theo quyền người nghe. Đo từng nguồn riêng nên chưa kiểm chứng chuyển nguồn tự động với mạng thật. Xem [phương pháp đo](PHASE_4.md).
