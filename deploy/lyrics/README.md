# MusicFlow Lyrics Sync trên AWS Fargate

Chỉ triển khai ở Mumbai (ap-south-1) sau khi xác nhận đúng tài khoản. Dev giữ LYRICS_WORKER_MODE=poll. Không bật thêm ECS Service, EC2, NAT Gateway hay cân bằng tải. Tác vụ dùng IP công khai tạm thời, nhóm bảo mật không có luật inbound và kết nối HTTPS đến backend. Chỉ backend truy cập Atlas.

## 1. Chuẩn bị CloudShell

Gói musicflow-fargate.zip được tạo ở thư mục gốc bằng `python -B deploy/lyrics/package_worker.py`. Cần tệp model Git LFS thật. Tải ZIP bằng CloudShell → Actions → Upload file. Không gửi khóa vào chat. Chạy từng dòng trong CloudShell.

```bash
cd ~
unzip -o musicflow-fargate.zip -d musicflow-fargate
cd musicflow-fargate
python3 -c 'import boto3' || python3 -m pip install --user boto3
python3 setup.py
```

Lệnh cuối chỉ đọc. Kiểm tra bốn số cuối tài khoản, quota và subnet. Nếu không đúng tài khoản, dừng tại đây. Bước tiếp theo dùng credit AWS cho ECR, log, mạng và một task kiểm thử ngắn.

```bash
python3 setup.py --apply
```

Script build Docker và nạp model trong CloudShell, đẩy image riêng lên ECR, tạo execution role, security group, cluster, log group giữ 7 ngày và task definition 2 vCPU / 8 GiB. Task thử chỉ chạy ONNX trên tín hiệu im lặng rồi thoát. Chờ Exit: 0 và 5 dòng cấu hình Render. Không có tác vụ lắng nghe thường trực. Khi chạy lại sẽ đăng ký revision mới và thay quyền RunTask của user chuyên dụng. Chỉ chạy lại khi đã dừng nhận job và hàng đợi trống.

Nếu build đã xong nhưng CloudShell hết chỗ khi chạy thử tại chỗ, giữ nguyên phiên, kiểm tra `docker image inspect musicflow-lyrics --format '{{.Id}}'` và đối chiếu mã với dòng writing image của lần build vừa rồi. Dùng script mới với `python3 setup.py --apply --reuse-image IMAGE_ID` (thay IMAGE_ID bằng ít nhất 12 ký tự đầu sau sha256:). Lệnh này vẫn kiểm thử trên Fargate. Không dùng lại image nếu đã sửa worker sau lần build đó.

Nếu báo Docker thiếu dung lượng, dùng môi trường CloudShell mới còn trống hoặc máy Linux x86-64 có AWS CLI, Docker và boto3 cùng phiên đăng nhập AWS. Nếu AWS chặn IAM hoặc ECS, giữ nguyên Free Plan và kiểm tra chính xác quyền bị từ chối. Không cấp AdministratorAccess để xử lý. Script không tự dọn các tài nguyên đã tạo nếu lỗi. Có thể xem log ở CloudWatch → Log groups → /ecs/musicflow-lyrics.

Nếu bản cũ báo lỗi `No space left on device: '/tmp/tmp...'` khi tạo TemporaryDirectory, dùng `df -h /tmp /dev/shm "$HOME"` để xem dung lượng trống. Khi /dev/shm còn chỗ, chạy `TMPDIR=/dev/shm python3 setup.py --apply --reuse-image IMAGE_ID`. Chỉ thay đổi thư mục tạm của tiến trình, không di chuyển kho Docker. Không xóa image đã build.

## 2. Cấu hình Render

Triển khai backend mới bằng npm ci trên Node 22 hoặc 24 và web từ cùng phiên bản. Không thay MONGO_URI. Backend cần MongoDB Atlas hoặc replica set hỗ trợ transaction. Giữ worker cũ cho đến khi các job cũ đã xong, rồi dừng worker production cũ. Nếu muốn duy trì polling song song phải cập nhật worker cũ lên bản đã lọc dispatchMode.

Trong IAM → Users → musicflow-lyrics-render → Security credentials → Create access key → Application running outside AWS, tạo khóa riêng cho backend. Script chỉ tạo user và policy cho đúng task revision, cluster, thao tác dừng/kiểm tra và pass execution role. Không dùng khóa root. Chỉ lưu thông tin xác thực trong Render Environment hoặc kho bí mật. Nếu dùng được cơ chế cấp thông tin xác thực tạm thời tương thích AWS SDK thì ưu tiên cách đó.

Đặt 5 biến mà script in ra trên Render backend, thêm các biến sau trong cùng lần lưu.

| Biến | Giá trị |
|---|---|
| AWS_ACCESS_KEY_ID | ID của khóa riêng vừa tạo |
| AWS_SECRET_ACCESS_KEY | Bí mật tương ứng |
| LYRICS_CALLBACK_ORIGIN | Origin HTTPS của backend Render, không có /api hoặc đường dẫn khác |
| LYRICS_CALLBACK_SECRET | Tạo ngẫu nhiên bằng trình tạo secret của Render, ít nhất 32 ký tự. Không dùng lại JWT_SECRET |
| LYRICS_WORKER_MODE | fargate |

Không điền biến này vào Vercel, web hoặc .env.dev. Lưu các biến và deploy lại backend. Mount API nội bộ trước express.json để hỗ trợ kết quả tối đa 4 MiB. Không log Authorization hoặc xuất kết quả describe-tasks đầy đủ vì overrides chứa token riêng của job. Không đổi secret giữa lúc đang xử lý.

## 3. Kiểm tra thật và đo thời gian

Dùng bài thử được phép sử dụng, để ở bản nháp. Tránh chỉnh sửa dữ liệu của nghệ sĩ khác.

1. Mở giao diện, sửa lời và lưu nháp. Không có task ECS.
2. Căn nhịp từ lời chuẩn. Theo dõi pending → processing → succeeded, kiểm tra dòng và từng từ trong phần nghe thử. Bấm lại cùng đầu vào, không chọn buộc tạo lại, kiểm tra cache không tạo task.
3. Tự nhận diện lời dùng Faster-Whisper CPU, model có thể tải lại từ Hugging Face khi khởi động. Image không có khóa Gemini. Kiểm tra kết quả trước khi lưu nháp. Không tự xuất bản.
4. Gửi ba job khác nhau, tối đa hai vị trí worker. Hủy một job đang chạy, xác nhận ECS dừng và bản nháp không bị ghi đè. Nếu thay đổi bản nháp khi đang căn, backend giữ bản mới và báo cảnh báo.
5. Ghi lại mã job, độ dài audio, thời gian chờ, pullMs và runtimeMs từ log Render. Kiểm tra số task RUNNING về 0 sau khi hoàn tất. Xem chi phí theo dịch vụ trong Billing khi dữ liệu được cập nhật. Tín hiệu thử không đo độ chính xác căn lời.

```bash
aws ecs list-tasks --cluster musicflow-lyrics --region ap-south-1 --desired-status RUNNING
aws logs tail /ecs/musicflow-lyrics --region ap-south-1 --since 30m
```

Giới hạn 5 phút chờ khởi động, 15 phút cho tiến trình, kiểm tra định kỳ 15 giây khi backend đang hoạt động. Nếu backend ngủ, job đợi hoặc dọn trạng thái khi backend thức lại. ECS tính phí cả lúc tải image. Giới hạn đồng thời không phải giới hạn tổng chi tiêu. Đặt cảnh báo Billing và theo dõi số dư. ECR, log và mạng có thể tốn credit kể cả khi không còn task.

## 4. Quay lại cấu hình cũ

Ngừng gửi job mới, hủy hoặc chờ job cũ xong, kiểm tra ECS không còn task. Đổi LYRICS_WORKER_MODE=poll, deploy backend và khởi động lại worker polling production dùng đúng DB. Vô hiệu hóa khóa IAM đã tạo. Nếu bỏ hẳn cấu hình, xóa các revision không dùng, image và kho ECR chuyên dụng, log group, cluster, security group, user và role riêng sau khi kiểm tra không còn phụ thuộc. Không xóa VPC mặc định, MongoDB hoặc dữ liệu bài hát.
