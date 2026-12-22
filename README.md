# Forma

Đảo đề Word, in phiếu trả lời, chấm bằng camera, xuất bảng điểm. Một ứng dụng web cài được (PWA) và một bản APK, chạy không cần mạng, dữ liệu nằm trên máy.

- Web: https://harieedawwn.github.io/Forma/
- APK: https://github.com/harieedawwn/Forma/releases/latest/download/Forma.apk

| Bước | Việc |
|---|---|
| Đề | Thả file `.docx`, app đọc câu hỏi và đáp án rồi tạo sẵn các mã đề. Tải một file ZIP hoặc in thẳng |
| Phiếu | Phiếu vừa đúng số câu, hoặc mẫu Bộ GDĐT 2025, TNMaker, QM2025, HSG, hoặc mẫu riêng |
| Chấm | Camera tự chụp, hoặc chọn ảnh, PDF máy quét |
| Điểm | Bảng điểm, phổ điểm, độ khó từng câu, Excel |

Đáp án đúng trong file Word: gạch chân, đổi màu, tô nền, dấu `*` trước chữ cái, hoặc dòng `Đáp án: B`. Dòng `<g0>` `<g1>` `<g2>` `<g3>` đặt trước nhóm câu để giữ nguyên, chỉ đảo câu, chỉ đảo đáp án, đảo cả hai.

Đọc và ghi được QR `AX2`, QR `type 5`, Excel đáp án và JSON 1.1 của DaoTN, ScanTN, PhieuJSON. Toàn bộ mã được viết mới, không chứa mã hay hình của các ứng dụng đó.

## Phát triển

`npm ci`, `npm run dev`, `npm test`, `npm run build`. Đẩy lên `main` thì GitHub Actions tự đưa web lên Pages và tạo APK trong Releases.
