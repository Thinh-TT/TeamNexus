# TeamNexus — HUTECH IT Got Talent 2026

12 trang chính trong 9 phút, 4 trang phản biện. Trang 9 phát video từ phút 5:35 đến 6:55.

## 01. TeamNexus

Thành viên 1    0:00–0:15

Kính chào Ban giám khảo. Chúng em là nhóm TNexus. Hôm nay, nhóm xin giới thiệu TeamNexus qua một lỗi đăng nhập xuất hiện ngay trước ngày phát hành.

Nguồn: project-docs/competition/README.md

## 02. Lỗi đăng nhập TN-42

Thành viên 1    0:15–0:55

Ngày mai đội phần mềm phải phát hành phiên bản mới. Tối nay, một khách hàng báo rằng sau khi đổi mật khẩu, họ vẫn không thể đăng nhập. Thẻ TN-42 vừa xuất hiện trên bảng. Trưởng nhóm cần biết việc này gấp đến đâu. Lập trình viên muốn tìm quy trình xác thực ngay khi đang viết mã. Và nếu AI đề xuất thêm hai việc, ai sẽ kiểm tra xem chúng có trùng với những việc đang làm hay không?

Nguồn: TN-42, bảng Phát hành phiên bản 2.0

## 03. Bốn trụ cột AI

Thành viên 1    0:55–1:35

TeamNexus dùng cùng một mã thẻ để nối các bước này. Đầu tiên hệ thống chọn cách xử lý phù hợp với yêu cầu. Khi cần kiến thức của dự án, trợ lý tìm tài liệu mà người hỏi được phép đọc. Qua MCP, công cụ bên ngoài cũng có thể làm việc với TN-42. Cả hai đường đều dẫn đến một nơi để quản lý xem xét đề xuất và kiểm tra lịch sử.

Nguồn: project-docs/competition/02-semifinal-and-final/06-pitch-deck-outline.md

## 04. Hybrid AI

Thành viên 1    1:35–2:30

Để phân loại TN-42, ứng dụng cần những trường cụ thể như lĩnh vực và mức ưu tiên. Đó là nhiệm vụ của System 1. Để phân tích tài liệu và lên kế hoạch sửa lỗi, System 2 dùng DeepSeek để suy luận và gọi công cụ. Riêng trong System 1, nhóm huấn luyện mô hình nhỏ từ các ví dụ do Jev gán nhãn. Mô hình này chạy trên CPU qua ONNX Runtime. Khi điểm tin cậy lĩnh vực dưới 0,85, cấu hình thử nghiệm chuyển thẻ cho Jev. Vậy giảm số lượt gọi có ảnh hưởng đến chất lượng không?

Nguồn: project-docs/06-adjust-and-upgrade-with-jev.md và project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md

## 05. Hiệu quả phân loại

Thành viên 1    2:30–3:20

Nhóm so sánh trên cùng 250 mẫu có nhãn do con người rà soát. Cấu hình kết hợp giữ 128 mẫu tại máy chủ và chuyển 122 mẫu cho Jev. Giả sử mỗi lượt gọi có cùng đơn giá, phí API phân loại giảm 51,2%. Đổi lại, điểm Macro-F1 lĩnh vực giảm 0,0175 và độ chính xác về mức ưu tiên giảm 13,6 điểm phần trăm. Trung vị độ trễ giảm mạnh nhưng 5% yêu cầu chậm nhất vẫn mất khoảng 713 mili giây trở lên. Em xin mời bạn tiếp theo quay lại TN-42 để xem trợ lý tìm câu trả lời ở đâu.

Nguồn: project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md (Benchmark B, Single-Head 0,85)

## 06. Agent Chat và RAG

Thành viên 2    3:20–4:00

Người xử lý TN-42 cần biết chuyện gì xảy ra sau khi đổi mật khẩu. Khi người dùng đặt câu hỏi, Agent Chat gọi công cụ tìm kiếm theo nghĩa trong kho tri thức của nhóm. Ở đây, tài liệu Quy trình xác thực yêu cầu thu hồi phiên cũ và cấp phiên mới. Từ đó, người xử lý biết cần kiểm tra bước nào. Trong bản thử nghiệm, truy vấn kho dữ liệu chạy thật, còn mô hình tạo vector và câu trả lời dùng mô phỏng.

Nguồn: web/rag.png, web/source.png và project-docs/competition/02-semifinal-and-final/06-pitch-deck-outline.md

## 07. Stateless MCP

Thành viên 2    4:00–4:55

Giả sử trưởng nhóm đang làm việc với một trợ lý trong trình soạn thảo mã. Thông qua giao thức MCP, công cụ có thể đọc TN-42 và đề xuất hai việc con. Để kiểm chứng, nhóm dùng ứng dụng khách dòng lệnh gửi yêu cầu vào máy chủ TeamNexus. Mỗi yêu cầu đều phải qua kiểm tra quyền. Đề xuất tách việc đòi hỏi vai trò quản lý trở lên. Kết quả trả về ở đây là Pending. Lệnh gửi thành công nhưng bảng vẫn chỉ có bảy thẻ. Nhật ký cho phép đối chiếu yêu cầu này với đề xuất trên web.

Nguồn: mcp/transcript.json và project-docs/09-stateless-mcp-server-design.md

## 08. Kiểm soát và truy vết

Thành viên 2    4:55–5:35

Trên web, người quản lý thấy nguồn MCP và nội dung hai việc trước khi quyết định. Nếu đã có người xử lý, quản lý có thể từ chối. Khi duyệt, hệ thống lưu mã thẻ mới để hoàn tác đúng đối tượng. Mời Ban giám khảo quan sát trong video xem hai thẻ mới xuất hiện lúc nào và điều gì xảy ra với thẻ gốc sau khi hoàn tác.

Nguồn: web/pending.png, web/nine.png, web/restored.png và project-docs/competition/02-semifinal-and-final/03-fallback-and-safety-architecture.md

## 09. Theo dấu TN-42

Thành viên 2    5:35–6:55

[Thành viên 2 phát video 80 giây. Không đọc đè. Thành viên 3 tiếp lời khi logo kết thúc.] Video dùng ảnh ứng dụng trên dữ liệu thử nghiệm và tái hiện kết quả thật từ ứng dụng khách MCP dòng lệnh. Jev, embedding và câu trả lời AI được mô phỏng. Truy vấn pgvector, gửi đề xuất, duyệt và hoàn tác chạy trên hệ thống thử nghiệm.

Nguồn: videos/TNexus-competition/output/TeamNexus-80s.mp4

## 10. Chi phí vận hành

Thành viên 3    6:55–7:35

Như Ban giám khảo vừa thấy, TN-42 vẫn còn trên bảng. Để vận hành quy trình này cho một doanh nghiệp, chúng em phải tính thêm chi phí ngoài API phân loại. Mô hình cục bộ cần CPU và RAM. Dịch vụ suy luận và tìm kiếm tính phí theo lượng dùng. Nhóm còn phải duy trì máy chủ, dữ liệu, sao lưu và cập nhật mô hình. Dự toán hạ tầng cố định cho kịch bản doanh nghiệp nhỏ là 45 đến 95 đô la Mỹ mỗi tháng, chưa gồm mọi biến phí.

Nguồn: project-docs/competition/02-semifinal-and-final/02-tco-and-infrastructure-economics.md

## 11. Thử nghiệm thị trường

Thành viên 3    7:35–8:25

Khách hàng nhóm muốn tiếp cận đầu tiên là công ty phần mềm có từ 10 đến 50 nhân sự kỹ thuật. Điểm chúng em muốn kiểm chứng là liệu trưởng nhóm có thể giao việc nhanh hơn khi công cụ lập trình và bảng công việc cùng dùng một quy trình duyệt. Nhóm dự kiến thử với 10 đến 15 đội, đo thời gian từ lúc nhận lỗi tới lúc giao việc, số đề xuất phải sửa và mức sử dụng hằng tuần. Mức Pro 129 nghìn đồng mỗi người mỗi tháng mới là giả thuyết để kiểm tra mức sẵn sàng trả phí.

Nguồn: project-docs/competition/02-semifinal-and-final/04-commercialization-and-gtm-plan.md

## 12. Trải nghiệm TeamNexus

Thành viên 3    8:25–9:00

Từ một thẻ lỗi, nhóm đã cho thấy cách trợ lý tra tài liệu và gửi đề xuất từ công cụ bên ngoài, trong khi người quản lý vẫn kiểm soát thay đổi trên bảng. Bước tiếp theo là kiểm chứng quy trình này cùng các đội phần mềm và thử nghiệm duyệt đề xuất trên điện thoại. Mời Ban giám khảo quét mã để mở TeamNexus. Nhóm TNexus xin cảm ơn và sẵn sàng trả lời câu hỏi.

Nguồn: project-docs/competition/README.md và project-docs/competition/02-semifinal-and-final/04-commercialization-and-gtm-plan.md

## B1. Ngưỡng phân loại

Phản biện B1

Ở cùng ngưỡng 0,85, cấu hình dùng nhiều đầu ra giữ chất lượng phân loại lĩnh vực cao hơn nhưng gọi Jev nhiều hơn. Mức giảm 66% thuộc cấu hình một đầu ra ở ngưỡng 0,75. Trên 50 thẻ thực tế, 38 thẻ giữ lại đều đúng lĩnh vực. Đây chỉ là kết quả trên phần giữ lại, không đại diện cho mọi nhãn.

Nguồn: project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md (Benchmark B và C)

## B2. Điểm hòa vốn

Phản biện B2

Trên 100.000 lượt, chênh lệch phí API làm tròn là 1,56 USD. Nếu phải nâng máy chủ, chỉ riêng khoản này có thể chưa đủ bù chi phí. Cần đo số lượt gọi và thời gian phản hồi thực tế. Mức RAM đỉnh 395,03 MB đo trên tiến trình thử nghiệm, không phải mức tải tối đa của máy chủ thương mại.

Nguồn: project-docs/competition/02-semifinal-and-final/02-tco-and-infrastructure-economics.md

## B3. Dự phòng và quyền thao tác

Phản biện B3

Phân biệt độ tin cậy thấp với lỗi dịch vụ. Nếu kết quả cuối dưới 0,50, người dùng tự chọn. Nếu Jev gặp lỗi và cơ chế dự phòng được bật, hệ thống có thể dùng mô hình cục bộ. AI Observer có bước xác thực cảnh báo. Với MCP, quyền gửi đề xuất không cấp quyền tự phê duyệt.

Nguồn: project-docs/competition/02-semifinal-and-final/03-fallback-and-safety-architecture.md

## B4. Kinh tế đơn vị

Phản biện B4

Kịch bản minh họa dùng 15 người ở mức quy đổi khoảng 5 USD mỗi người mỗi tháng. Giá vốn ước tính từ 11,25 đến 16,75 USD cho một nhóm, nên biên gộp ở khoảng 78 đến 85%. Chưa có số liệu doanh thu thực tế. Nhóm sẽ đo chi phí theo nhóm, tỷ lệ dùng lại và số đội sẵn sàng chuyển sang trả phí.

Nguồn: project-docs/competition/02-semifinal-and-final/04-commercialization-and-gtm-plan.md