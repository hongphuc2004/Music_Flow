# 01 · Chọn nguồn AI miễn phí cho MusicFlow

23/12/2026 · [Kiểm toán mã nguồn](AI_INTEGRATION_AUDIT.md) · [Thiết kế](AI_ROUTER_ARCHITECTURE.md) · [Kiểm thử](AI_BENCHMARK_PLAN.md)

**Đề xuất** — Thử Groq và Gemini bằng dữ liệu giả lập trước vì backend đã có cả hai kết nối. Cloudflare là ứng viên tiếp theo để thử cùng dòng GPT-OSS trên hạ tầng khác. Chưa duyệt thêm model cho production. Số liệu lấy từ tài liệu công khai, chưa đo tài khoản của MusicFlow.

## Bốn nguồn ưu tiên

| Nguồn | Hạn mức công bố | Điều kiện chọn |
|---|---|---|
| [Groq](https://console.groq.com/docs/rate-limits) | Free ghi 10 RPM, 100 RPD, 8.000 TPM, 200.000 TPD cho từng dòng `openai/gpt-oss-20b` và `openai/gpt-oss-120b`. Giới hạn theo tổ chức. | Dùng 20B làm đối chứng. Xác định nhóm dùng chung bằng console và header trước khi tính tổng. |
| [Gemini](https://ai.google.dev/gemini-api/docs/rate-limits) | Theo dự án, xem số thực trong AI Studio. RPD đặt lại lúc 0 giờ theo America/Los_Angeles. [3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) có Free Tier. | [2.5 Flash](https://ai.google.dev/gemini-api/docs/models/gemini-2.5-flash) được chuyển sang 3.5 Flash-Lite. Gộp alias khi tính hạn mức. Kiểm tra khu vực và người dùng bên dưới. |
| [Cloudflare Workers AI](https://developers.cloudflare.com/workers-ai/platform/pricing/) | 10.000 Neurons dùng chung mỗi ngày, reset 00:00 UTC. Gói Paid có thể tính vượt mức. | Dùng Workers Free hoặc chặn chi cứng. Khi cạn ngân sách, khóa cả nhóm. |
| [OpenRouter](https://openrouter.ai/docs/faq) | 50 lượt miễn phí/ngày nếu chưa mua đủ 10 credit. Mức 1.000 yêu cầu đã mua credit nên loại khỏi dự toán. | Chỉ duyệt ID [`:free`](https://openrouter.ai/docs/guides/routing/model-variants/free) còn hoạt động. Khóa đường chuyển sang model trả phí và xác minh nhà xử lý cuối. |

RPM/RPD là số lượt mỗi phút/ngày. TPM/TPD là số token mỗi phút/ngày. Giới hạn chạm trước quyết định khi nào dừng. Dữ liệu thiếu được ghi là chưa biết.

Ví dụ [Cloudflare 20B](https://developers.cloudflare.com/workers-ai/models/gpt-oss-20b/) dùng 1.000 token vào và 200 token ra tính phí. Theo bảng giá, (1.000 × 18.182 + 200 × 27.273) / 1.000.000 ≈ 23,64 Neurons mỗi lần. Tối đa lý thuyết khoảng 423 lần/ngày nếu chỉ dùng cho tác vụ này. Cần đo token suy luận, lịch sử, công cụ và lần thử lỗi trước khi dự báo số tin nhắn.

## Sáu nguồn chưa đưa vào pool vận hành

| Nguồn | Phát hiện |
|---|---|
| [SambaNova](https://docs.sambanova.ai/docs/en/models/rate-limits) | GPT-OSS-120B và Gemma 4 31B có 20 RPM, 20 RPD, 200.000 TPD mỗi hàng Free. Nhà cung cấp xếp vào Preview, chỉ dùng đánh giá. |
| [Cerebras](https://inference-docs.cerebras.ai/console/account-billing) | Hết Free Trial phải mua credit. |
| [NVIDIA](https://docs.nvidia.com/ai-workbench/how-to/integrations/nvidia-integrations) | Có endpoint miễn phí cho nhà phát triển. Chưa xác minh hạn mức định kỳ và quyền phục vụ ứng dụng công khai. |
| [Cohere](https://docs.cohere.com/docs/cohere-faqs) | Khóa thử nghiệm dành cho đánh giá. [Giới hạn](https://docs.cohere.com/docs/rate-limits) 1.000 lần/tháng. |
| [Hugging Face Inference Providers](https://huggingface.co/docs/inference-providers/pricing) | Bảng giá tài khoản Free hiện không có credit tháng. |
| [Mistral](https://docs.mistral.ai/admin/billing-usage/subscriptions) | Free mode cho Studio/Vibe không bao gồm gọi API model. |

## Khả năng thay thế

| Endpoint | Cửa sổ và giao thức công bố | Cần thử riêng |
|---|---|---|
| [Groq 20B](https://console.groq.com/docs/model/openai/gpt-oss-20b) | 131.072 token, JSON object, schema và công cụ | Tổ hợp tùy chọn, thời gian chờ và đối số |
| [Gemini 3.5 Flash-Lite](https://ai.google.dev/gemini-api/docs/models/gemini-3.5-flash-lite) | Đầu vào 1.048.576 token, đầu ra 65.536, structured output và function calling | SDK hiện có, alias và lịch sử công cụ |
| [Cloudflare 20B](https://developers.cloudflare.com/workers-ai/models/gpt-oss-20b/) | 128.000 token, giao diện tương thích OpenAI | Xác minh schema và công cụ trên đúng endpoint. [JSON Mode](https://developers.cloudflare.com/workers-ai/features/json-mode/) có danh sách riêng. |
| OpenRouter | Phụ thuộc ID và nhà xử lý | Chưa chốt ID. Loại tuyến chưa biết giá hoặc khả năng. |

Chưa đo tiếng Việt, streaming và độ trễ trên Render. Tắt khả năng chưa xác minh. Thử lại khi alias, phiên bản, giá hoặc nhà xử lý thay đổi.

## Trước khi bật cho người dùng

1. Ghi bằng chứng có ngày cho từng môi trường gồm ID thực, gói, phạm vi chia sẻ, giờ reset, chặn chi phí và chính sách lưu dữ liệu. Không lưu khóa trong tài liệu.
2. [Điều khoản Gemini](https://ai.google.dev/gemini-api/terms) giới hạn ứng dụng hướng đến hoặc có khả năng được người dưới 18 tuổi sử dụng. Tại EEA, Anh và Thụy Sĩ chỉ được dùng dịch vụ trả phí khi cung cấp ứng dụng cho người dùng. Xem xét đối tượng thực tế của MusicFlow và cách Google sử dụng dữ liệu gói miễn phí trước khi mở tuyến. Không gửi dữ liệu cá nhân nhạy cảm.
3. [Groq](https://console.groq.com/docs/your-data) có ngoại lệ về lưu dữ liệu. Xác minh chính sách của từng nguồn. Bỏ qua nơi không được phép nhận cùng dữ liệu.
4. Chỉ bật endpoint đã qua kiểm thử và có bằng chứng chi phí bằng 0. Tôn trọng giới hạn dùng chung, không xoay khóa để vượt hạn mức.
