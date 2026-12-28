# TeamNexus · Sổ tay bảo vệ đồ án

Trang tĩnh độc lập dùng React, TypeScript, Ant Design và Vite đã có tại `frontend/`. Mở [index.html](./index.html) sau khi dựng hoặc giải nén gói ngoại tuyến. Xem [hướng dẫn trình bày](./HUONG-DAN.txt).

## Kiến thức nền

Mở `#/kien-thuc-nen` hoặc chọn mục cùng tên. Danh mục trong [content/study.mjs](content/study.mjs) gồm 27 bài thuộc 12 nhóm, 6 lộ trình, 102 mục từ Anh – Việt, 27 tình huống phản biện và 81 cặp câu hỏi dùng cho thẻ nhớ và trắc nghiệm. Mỗi bài có ba tầng và một sơ đồ.

Mỗi bài dùng mã ổn định để lưu hai dấu độc lập trong `tn-atlas-study-v1`. Giữ mã khi đổi tiêu đề. Tham số `flow` và `step` (đếm từ 0) xác định điểm dẫn sang mã nguồn và liên kết ngược. Các lộ trình có thể bỏ qua kiến thức đã biết, người học có thể mở bài tiền đề ở phần Căn bản.

Bảy dòng đầu trong thân bài lần lượt chứa thuật ngữ, sơ đồ, nguyên lý, ứng dụng, câu hỏi, trả lời ngắn và phân tích giới hạn. Mỗi dòng tiếp theo có bốn trường phân cách bằng dấu | gồm câu hỏi, đáp án, phương án sai và giải thích. Chạy kiểm tra dữ liệu và rà ý nghĩa từng liên kết khi thay đổi mã nguồn.

## Phạm vi bản 8cc22ad

- Đặc tả 01 được chia thành 13 nhóm. 225 mục bao gồm thao tác nghiệp vụ, điểm vào kỹ thuật và các bước hỗ trợ. Các tập này giao nhau.
- Đối chiếu tĩnh 123 khai báo HTTP dưới `src/Modules`, hai phương thức và 12 sự kiện BoardHub, 6 dịch vụ nền, 10 bộ áp dụng, 19 công cụ của trợ lý hợp nhất, 7 công cụ tác nhân cùng 14 công cụ, 5 tài nguyên và 3 mẫu lệnh MCP.
- 743 bước chính và 63 mục có trích đoạn riêng cho nhánh lỗi. Các mục còn lại nêu điều kiện cần kiểm tra. 712 đoạn trích nằm trong 179 tệp. Cây tệp chỉ lập chỉ mục mã và kiểu giao diện có trong Git dưới ba gốc nguồn, không nhúng toàn bộ nội dung của 864 tệp.
- Mô hình EF có 39 bảng và 80 khóa ngoại. Nhãn “Dữ liệu liên quan” chỉ ngữ cảnh nghiệp vụ. Không phải mọi bước đều đọc hoặc ghi tất cả các bảng được liệt kê.
- Mã và tên ca kiểm thử là căn cứ tĩnh. Các số liệu kiểm thử của dự án ở trang tổng quan gắn với phiên bản khảo sát. Chưa xác minh trực tiếp các dịch vụ ngoài hoặc mọi đường chạy trên production.

## Tái tạo bản phát hành

Chạy từ thư mục gốc TeamNexus trong PowerShell với Node 24 và các gói đã có ở frontend. Cần danh sách Git đồng bộ với các tệp mã nguồn. Các lệnh này chỉ dựng trang tra cứu.

```powershell
node project-docs/defense-atlas/scripts/build.mjs
node frontend/node_modules/typescript/bin/tsc -p project-docs/defense-atlas/tsconfig.json
frontend/node_modules/.bin/oxlint.cmd project-docs/defense-atlas/src project-docs/defense-atlas/scripts project-docs/defense-atlas/content
node project-docs/defense-atlas/scripts/browser-check.mjs
```

Kịch bản trình duyệt sử dụng Chrome và Edge đã cài cùng trình điều khiển Playwright có sẵn trong môi trường video của nhóm. Nếu đặt ở nơi khác, đặt biến `ATLAS_PLAYWRIGHT` trỏ đến thư mục gói Node Playwright đã có. Kịch bản mở đúng tệp bằng `file://` khi ngắt mạng trong trình duyệt, sau đó thử HTTP cục bộ. Có thể đặt `ATLAS_PREVIEW` thành đường dẫn tuyệt đối của bản đã giải nén. Ảnh kiểm tra nằm trong `qa/` và không đưa lên máy chủ.

## Cập nhật nội dung

1. Đọc lại tài liệu 01–09, kế hoạch giai đoạn, phần đăng ký mô-đun và báo cáo kiểm thử. Chạy `node project-docs/defense-atlas/scripts/source.mjs --list` để rà tuyến và dịch vụ. Kiểm tra lại cả nơi gọi gián tiếp qua DI, các nhóm tuyến mới và các kênh ngoài HTTP.
2. Chỉnh `content/catalog.mjs` cho khai báo HTTP và `content/special.mjs` cho luồng khác. `scripts/compile.mjs` lấy các điểm neo mã, lược đồ EF và liên kết. Một ví dụ gọi từ giao diện được tìm theo tên đối tượng API và hàm bao ngoài. Công cụ không phân tích đầy đủ mọi nhánh thực thi hoặc mọi tên bí danh.
3. Chạy `node project-docs/defense-atlas/scripts/compile.mjs`. Rà thay đổi trong `atlas.json` cục bộ, đặc biệt là đoạn trích, quyền, bảng, trường hợp lỗi, kiểm thử, thông tin có thể nhận dạng và dữ liệu bí mật. Cập nhật số liệu kiểm kê trong `scripts/verify.mjs` theo bằng chứng nếu nguồn thay đổi. Không hạ ngưỡng để bỏ qua lỗi.
4. Sau khi đã kiểm tra nội dung, chạy `node project-docs/defense-atlas/scripts/verify.mjs --accept-sources` để xác nhận dấu kiểm tra mới. Cập nhật hướng dẫn và các số liệu có gắn mốc Git. Dựng và thử lại theo lệnh bên trên.
5. Chỉ đóng gói `index.html` và hướng dẫn. `atlas.json`, HTML dựng ra, ZIP và ảnh kiểm tra là sản phẩm sinh lại được, đã loại khỏi Git.

## Đóng gói và đưa lên máy chủ

```powershell
Set-Location project-docs/defense-atlas
Compress-Archive -LiteralPath index.html,HUONG-DAN.txt -DestinationPath TeamNexus-Defense-Atlas.zip -Force
Compress-Archive -LiteralPath index.html -DestinationPath TeamNexus-Hosting.zip -Force
```

Bản hosting chỉ cần tệp `index.html` ở thư mục đích. Dùng cơ chế giới hạn truy cập của máy chủ nếu chỉ chia sẻ cho nhóm. Tệp tự chứa mã đã chọn, kể cả khi tắt hiển thị một phần giao diện. Chỉ xuất bản sau khi nhóm chọn nơi lưu và quyền truy cập. Đường dẫn sau `#` hoạt động cả khi trang nằm trong thư mục con. Thử mở một liên kết luồng trong tab mới và thử người xem ngoài nhóm theo chính sách đã chọn.

Giữ lại gói của phiên bản trước để phục hồi bằng cách thay tệp HTML, không cần thay đổi cơ sở dữ liệu hay triển khai lại API.
