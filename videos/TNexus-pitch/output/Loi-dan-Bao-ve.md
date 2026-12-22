# TeamNexus · Bảo vệ đồ án

20 slide chính, 12 phút và 4 slide phản biện. Thay ba dòng tên, MSSV và lớp mẫu ở trang bìa trước khi nộp.

## 01. TeamNexus (0:00–0:20)

Kính chào hội đồng. Nhóm TNexus xin giới thiệu TeamNexus. Chúng em đặt ra hai câu hỏi. Làm sao giảm chi phí phân loại công việc bằng AI? Khi AI có thể thay đổi bảng, ai là người quyết định? Phần đầu nêu rõ nền tảng đã có và phần nghiên cứu của nhóm.

*Tham khảo · project-docs/01-system-specification.md và https://www.hutech.edu.vn/khoacntt*

## 02. Một lỗi đăng nhập trước ngày phát hành (0:20–1:00)

Hãy hình dung ngày mai nhóm phát hành phiên bản mới. Một người dùng báo rằng đổi mật khẩu xong vẫn bị đẩy về trang đăng nhập. Đây là thẻ TN-42 mà hội đồng sẽ gặp lại trong video. Nhóm cần phân loại nhanh, nhưng nếu trợ lý tự tạo thêm việc thì cả đội có thể nhận một kế hoạch chưa ai duyệt. TeamNexus tách hai quyết định này ra.

*Tham khảo · Kịch bản minh họa TN-42, bảng Phát hành phiên bản 2.0 trong môi trường thử nghiệm.*

## 03. Đồ án bổ sung gì cho nền tảng có sẵn? (1:00–1:30)

Các con số ở đây là giai đoạn phát triển. Nền tảng ban đầu đã xử lý đồng bộ bảng và có trợ lý cơ bản. Phần nghiên cứu tập trung vào cách tổ chức quyết định AI, khai thác tri thức riêng của nhóm, đánh giá mô hình nhỏ và duy trì quyền kiểm soát khi AI có thể gọi công cụ.

*Tham khảo · project-docs/05-academic-project-transition.md, mục 3 và 4.*

## 04. Đề xuất của AI đi qua bước kiểm duyệt (1:30–2:00)

Từ ứng dụng web hay công cụ lập trình, yêu cầu đều phải đi qua kiểm tra quyền. Trợ lý đọc ngữ cảnh và tạo một bản ghi chờ duyệt. Dịch vụ quản lý bảng chỉ nhận lệnh tạo thẻ sau khi có quyết định. Điều này giúp nhóm kiểm tra được ai đã yêu cầu, ai phê duyệt và kết quả thay đổi. Mô hình có thể khác nhau nhưng quy trình duyệt vẫn giữ nguyên.

*Tham khảo · project-docs/01-system-specification.md và project-docs/09-stateless-mcp-server-design.md*

## 05. Dữ liệu cần để hoàn tác một đề xuất (2:00–2:25)

Từ không gian làm việc, hệ thống xác định bảng và người có quyền thao tác. Khi người quản lý duyệt, dịch vụ lưu mã các thẻ mới. Nhờ đó hệ thống có thể gỡ chính xác các thẻ do đề xuất tạo ra và giữ lại thẻ báo lỗi gốc.

*Tham khảo · project-docs/04-database-design.md và CreateSubtasksApplier.cs*

## 06. Quyền duyệt phụ thuộc vào vai trò trong nhóm (2:25–2:45)

Hệ thống kiểm tra vai trò tại thời điểm thao tác trong từng không gian làm việc. Người ở ngoài không thể dùng phản hồi để suy ra bảng có tồn tại. Khi người dùng thiếu quyền, API vẫn từ chối kể cả khi có người gửi yêu cầu trực tiếp.

*Tham khảo · project-docs/01-system-specification.md và AiActionService.cs*

## 07. Hai cách xử lý yêu cầu bằng AI (2:45–3:20)

Với TN-42, câu hỏi đầu tiên là lỗi thuộc lĩnh vực nào và cần xử lý gấp đến đâu. System 1 trả về các trường có cấu trúc để ứng dụng dùng ngay. Câu hỏi thứ hai đòi hỏi đọc bối cảnh và phối hợp các bước. System 2 có thể gọi công cụ để soạn một đề xuất. Phép thử tiết kiệm chi phí tiếp theo chỉ xét phần phân loại.

*Tham khảo · project-docs/06-adjust-and-upgrade-with-jev.md*

## 08. Mô hình nhỏ học từ các ví dụ Jev đã gán nhãn (3:20–3:55)

Chưng cất tri thức ở đây nghĩa là dùng các dự đoán của mô hình lớn làm tín hiệu huấn luyện mô hình nhỏ. Hai bài toán có đầu vào khác nhau. Một mô hình nhận văn bản của thẻ, mô hình kia nhận đặc trưng của bảng. Khi mô hình lớn gán nhãn sai, mô hình nhỏ có thể học theo. Vì thế nhóm cần bộ kiểm tra riêng.

*Tham khảo · project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md và project-docs/08-model-cascading-and-knowledge-distillation.md*

## 09. Khi nào phải gọi dịch vụ đám mây? (3:55–4:30)

Đây là quyết định bên trong bước phân loại. Mô hình nhỏ xử lý trước. Nếu điểm tin cậy về lĩnh vực dưới 0,85, hệ thống chuyển yêu cầu cho Jev. Ngưỡng cao hơn sẽ đẩy nhiều yêu cầu lên đám mây hơn. Nhóm đo cả phí API và độ chính xác để không đánh đổi chất lượng một cách vô thức. Điểm 0,85 không đồng nghĩa với tỷ lệ đúng 85%.

*Tham khảo · project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md · Benchmark B, Cascade Single-Head.*

## 10. Nhóm kiểm tra lại nhãn và dữ liệu đầu vào (4:30–5:00)

Có 25 nhãn lĩnh vực trong 250 mẫu khác kết quả ban đầu của Jev. Vì vậy, chỉ đo độ giống Jev sẽ bỏ qua một phần sai lệch. Macro-F1 tính trung bình điểm F1 của từng lớp, giúp lớp có ít ví dụ vẫn có trọng lượng khi đánh giá. Nhóm tách riêng tập 50 thẻ thực tế.

*Tham khảo · project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md · Benchmark B và C.*

## 11. Phí API phân loại giảm 51,2% trong thử nghiệm (5:00–5:45)

Trong 250 mẫu, 128 trường hợp được giữ ở máy chủ và 122 trường hợp còn lại chuyển lên Jev. Với giả định đơn giá như nhau cho từng lượt, phí API giảm 51,2%. Phần đánh đổi là Macro-F1 giảm 0,0175. Trung vị giảm mạnh vì hơn một nửa số mẫu được xử lý cục bộ. Ở phân vị 95, cấu hình kết hợp vẫn mất 713 mili giây. Vì thế nhóm không khẳng định mọi yêu cầu đều phản hồi trong 23 mili giây.

*Tham khảo · project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md · Benchmark B trên .NET 10.0.15, ngưỡng 0,85.*

## 12. Trợ lý tìm tài liệu của nhóm ngay khi cần (5:45–6:30)

Giả sử nhóm có tài liệu hướng dẫn xác thực. Khi gặp lỗi đăng nhập, lập trình viên có thể hỏi về quy trình đó. RAG tìm các đoạn liên quan bằng tìm kiếm ngữ nghĩa trên pgvector, trong phạm vi không gian làm việc. MCP cung cấp một giao thức để công cụ AI trong trình soạn thảo truy cập dữ liệu mà người dùng có quyền xem. Nếu người dùng muốn tạo thêm công việc, công cụ vẫn phải gửi đề xuất chờ duyệt. Phần tiếp theo minh họa một đề xuất cụ thể như vậy.

*Tham khảo · project-docs/09-stateless-mcp-server-design.md và project-docs/competition/01-preliminary/assets/04-ui-hybrid-triage-and-rag.png*

## 13. Mỗi yêu cầu MCP đều có kiểm tra quyền (6:30–7:00)

MCP là giao thức kết nối công cụ AI với nguồn dữ liệu và thao tác bên ngoài. Máy chủ xử lý từng yêu cầu độc lập. Nếu một người đã rời nhóm, mã truy cập trước đây không đủ để tiếp tục xem dữ liệu. Công cụ đề xuất thay đổi cũng không tự phê duyệt được.

*Tham khảo · project-docs/09-stateless-mcp-server-design.md và project-docs/competition/01-preliminary/assets/05-ui-stateless-mcp-and-accountability.png*

## 14. AI đề xuất hai việc, bảng vẫn có bảy thẻ (7:00–7:40)

Quay lại TN-42. Trợ lý đề xuất một việc sửa lỗi xác thực và một việc kiểm thử sau khi đổi mật khẩu. Ở thời điểm này, hệ thống đã lưu đề xuất vào nhật ký nhưng bảng vẫn có bảy thẻ. Người quản lý có thể xem ngay nội dung sẽ được áp dụng. Nếu đã có người xử lý, họ có thể từ chối để tránh tạo việc trùng.

*Tham khảo · Lần quay TN-42 và project-docs/competition/02-semifinal-and-final/03-fallback-and-safety-architecture.md*

## 15. Người quản lý quyết định thay đổi nào có hiệu lực (7:40–8:20)

Nếu quản lý đồng ý, hai thẻ mới xuất hiện và nhóm thấy thay đổi trên bảng. Nếu sau đó nhóm chọn phương án xử lý khác, quản lý hoàn tác đúng hành động vừa duyệt. Hệ thống sử dụng mã thẻ đã lưu, thay vì phỏng đoán theo tiêu đề. Với loại hành động tạo thẻ trong ví dụ này, thao tác gỡ là xóa mềm.

*Tham khảo · AiActionService.cs và Services/Appliers/CreateSubtasksApplier.cs*

## 16. Kiểm thử xác nhận bảng trở về trạng thái ban đầu (8:20–9:00)

Đây là ca kiểm thử độc lập. Nhóm bắt đầu với bảng hai cột chưa có thẻ, yêu cầu Smart Setup đề xuất ba công việc và kiểm tra từng trạng thái. Ca này cho thấy một hành động tạo thẻ có thể hoàn tác trong điều kiện đã kiểm thử. Video tiếp theo dùng bảng có sẵn bảy thẻ để kiểm tra thêm một điểm. Thẻ cũ có được giữ lại hay không?

*Tham khảo · project-docs/report/phase-17-browser-qa-report.md · ACC-01a*

## 17. Theo dấu một công việc (9:00–10:00)

Đây là TN-42. Hệ thống gợi ý mức ưu tiên khẩn cấp cho sự cố đăng nhập. Trong môi trường thử nghiệm, nhóm dùng phản hồi AI mô phỏng để có thể lặp lại tình huống. Hãy quan sát cột Cần làm. Khi trợ lý mới đề xuất, hai thẻ chưa xuất hiện. Sau khi quản lý duyệt, TN-43 và TN-44 xuất hiện trên bảng. Bây giờ quản lý chọn hoàn tác. Hai thẻ mới biến mất, còn TN-42 vẫn ở đúng vị trí. Người quản lý có thể truy lại quyết định trong lịch sử. Đây là phần minh họa thao tác. Thời lượng từng cảnh đã được điều chỉnh để người xem theo dõi.

*Tham khảo · Video gốc do nhóm dựng cho bài trình bày. Phiên thử nghiệm cục bộ với PostgreSQL và phản hồi AI mô phỏng.*

## 18. Độ chính xác giảm trên tập thẻ thực tế (10:00–10:35)

Đây là kết quả của mô hình chỉ chạy cục bộ, khác với cấu hình kết hợp ở phần trước. Trên 50 thẻ thực tế, chúng em thấy nhiều tiêu đề cụt và thiếu ngữ cảnh. Giảm độ chính xác là điều đã đo được. Để biết nguyên nhân chính xác cần thêm các thử nghiệm có đối chứng.

*Tham khảo · project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md · Benchmark C, LocalOnly.*

## 19. Nhóm phần mềm nhỏ là nơi thử nghiệm tiếp theo (10:35–11:20)

Nhóm muốn thử ở một doanh nghiệp phần mềm có quy trình xử lý lỗi sẵn có. Có thể so sánh thời gian giao việc trước và sau khi bật trợ lý, đồng thời ghi nhận các đề xuất bị từ chối hoặc hoàn tác. Giá 129.000 đồng mới là giả định. Yếu tố quyết định là người dùng có tiết kiệm thời gian đủ để trả mức đó hay không và tổng chi phí vận hành có phù hợp hay không.

*Tham khảo · project-docs/competition/02-semifinal-and-final/04-commercialization-and-gtm-plan.md và project-docs/competition/02-semifinal-and-final/02-tco-and-infrastructure-economics.md*

## 20. Hai kết quả từ cùng một bài toán điều phối (11:20–12:00)

Khi công việc mới đến, TeamNexus có thể xử lý một phần yêu cầu phân loại trên máy chủ. Khi AI muốn thay đổi bảng, người quản lý quyết định có áp dụng hay không. Mức tiết kiệm có giới hạn theo dữ liệu và cấu hình. Kết quả phê duyệt có thể xem trực tiếp trên bảng. Nhóm TNexus cảm ơn hội đồng và sẵn sàng trình diễn lại theo câu hỏi của thầy cô.

*Tham khảo · project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md và video thử nghiệm TN-42.*

## B1. Ngưỡng tin cậy ảnh hưởng thế nào đến phí API? (Phản biện)

Ngưỡng 0,85 là một phương án cân bằng trong thí nghiệm. Tăng ngưỡng có thể cải thiện Macro-F1 nhưng cũng tăng phí. Trên tập 50 thẻ thực tế, mô hình phân loại đúng lĩnh vực của 38 thẻ được giữ lại. Kết quả ấy không áp dụng cho mọi thẻ hoặc mọi tiêu chí.

*Tham khảo · project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md · Benchmark B và C.*

## B2. Chi phí vận hành gồm những khoản nào? (Phản biện)

Các khoảng giá là giả định trong hồ sơ kinh tế hạ tầng. Khoản tiết kiệm 51,2% chỉ áp dụng cho phí API phân loại. Cần biết số lượt gọi và tài nguyên bổ sung mới tính được điểm hòa vốn.

*Tham khảo · project-docs/competition/02-semifinal-and-final/02-tco-and-infrastructure-economics.md*

## B3. Nếu AI thiếu tự tin hoặc gặp lỗi thì sao? (Phản biện)

Điểm tin cậy thấp là kết quả phân loại hợp lệ. Lỗi nhà cung cấp là tình huống vận hành khác. Cả hai đều không trao thêm quyền ghi cho trợ lý. Mỗi loại hành động có quy tắc hoàn tác riêng.

*Tham khảo · project-docs/competition/02-semifinal-and-final/03-fallback-and-safety-architecture.md và CreateSubtasksApplier.cs*

## B4. Giá dịch vụ là giả thuyết cần kiểm chứng (Phản biện)

Nhóm sẽ bắt đầu bằng một thử nghiệm nhỏ và đo số người quay lại, thời gian tiết kiệm và chi phí trên mỗi nhóm. Các giả định về mức giá và biên lợi nhuận cần được cập nhật sau thử nghiệm.

*Tham khảo · project-docs/competition/02-semifinal-and-final/04-commercialization-and-gtm-plan.md · Bảng giá dự kiến.*

