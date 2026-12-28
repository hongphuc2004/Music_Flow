# Tìm mã nguồn theo chức năng

Trang trong `pages/` điều phối màn hình. Mỗi thư mục ở đây chứa các phần cùng phục vụ một nghiệp vụ, kể cả khi nhiều trang cùng sử dụng.

| Muốn sửa gì? | Bắt đầu ở đâu? |
| --- | --- |
| Thẻ playlist trên cả hai giao diện AI | `assistant/AssistantPlaylistCard.jsx` |
| Đọc câu trả lời AI thành tiếng | `assistant/useAssistantTTS.js` |
| Tạo playlist hoặc tải nhạc lên từ Thư viện | `library/PlaylistEditorDialog.jsx` hoặc `library/UploadSongDialog.jsx` |
| Biên tập, căn thời gian và xuất bản lời ở Admin và Nghệ sĩ | `lyricsSync/ArtistLyricsDialog.jsx` |
| Điều phối phát nhạc và danh sách phát | `player/ClientPlayerProvider.jsx` và `player/QueueTracks.jsx` |
| Hiển thị lời, Karaoke và Cinema khi nghe nhạc | `player/lyrics/LyricsPlayer.jsx` và `player/lyrics/KaraokeLine.jsx` |

## Khi thêm mã mới

- Đặt logic riêng cạnh chức năng sử dụng nó. Các hook phục vụ trình phát nằm trong `player/hooks/`.
- Giữ phần dùng chung giữa nhiều nghiệp vụ ở cấp `src/`. Chẳng hạn, tìm kiếm và trợ lý AI cùng dùng `hooks/useVoiceRecognition.js`. Trình phát và trình biên tập lời cùng dùng `utils/lyrics.js`.
- Giữ các hàm gọi API trong `src/services/`. Chỉ tạo thêm thư mục con khi có một nhóm mã cần quản lý cùng nhau.
