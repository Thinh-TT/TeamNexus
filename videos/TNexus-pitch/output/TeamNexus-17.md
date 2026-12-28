# TeamNexus • Lời dẫn bảo vệ

## 1. TeamNexus

Thành viên 1   0:00–0:15

Kính chào quý thầy cô. Chúng em là nhóm TNexus. Với TeamNexus, nhóm nghiên cứu cách phân công cho AI khi một công việc mới xuất hiện trên bảng của đội phần mềm.

Nguồn: Bìa TeamNexus, project-docs/competition/README.md

## 2. Ba vấn đề nghiên cứu

Thành viên 1   0:15–0:50

Khi một lỗi được báo lên, nhóm cần phân loại lỗi và có thể phải lập cả kế hoạch sửa. Hai việc này có cần cùng một mô hình không? Nếu mỗi lần phân loại đều gọi dịch vụ bên ngoài, phí sẽ tăng theo số thẻ. Và nếu trợ lý tự tạo thêm việc, ai có thể kiểm tra và sửa lại quyết định ấy? Đó là ba vấn đề nhóm tập trung nghiên cứu.

Nguồn: 01, 06, 08 • project-docs, tài liệu đánh số theo tên tệp.

## 3. Mục tiêu và phạm vi

Thành viên 1   0:50–1:20

Với câu hỏi đầu, nhóm xây dựng hai cách xử lý tùy theo nhiệm vụ. Với câu hỏi thứ hai, chúng em so sánh phí và chất lượng trên cùng một tập thẻ. Với câu hỏi cuối, nhóm theo dõi một đề xuất tạo việc con từ lúc chờ duyệt đến khi hoàn tác. Phạm vi đo chi phí ở đây chỉ gồm API phân loại.

Nguồn: 05, 08, 09 • project-docs, tài liệu đánh số theo tên tệp.

## 4. Đóng góp mới

Thành viên 1   1:20–2:00

Ở giai đoạn trước, TeamNexus đã có bảng Kanban đồng bộ theo thời gian thực, trợ lý cơ bản và chức năng duyệt, hoàn tác. Trong đồ án này, chúng em phân tách hai loại quyết định AI và huấn luyện mô hình nhỏ để giảm số lượt gọi dịch vụ. Nhóm cũng bổ sung khả năng tìm tài liệu nội bộ và mở rộng cơ chế kiểm soát sang các đề xuất gửi từ công cụ bên ngoài qua MCP. Em xin minh họa bằng một lỗi đăng nhập.

Nguồn: 05 mục 3–4 • project-docs, tài liệu đánh số theo tên tệp.

## 5. TN-42

Thành viên 1   2:00–2:35

Ngày mai nhóm phát hành phiên bản mới. Một người dùng vừa báo rằng sau khi đổi mật khẩu, họ lại bị đưa về trang đăng nhập. Đây là thẻ TN-42. Để chuyển thẻ cho đúng người, nhóm cần xác định lĩnh vực và mức ưu tiên. Để xử lý lỗi, nhóm còn cần xem quy trình xác thực và quyết định phải kiểm thử lại những gì.

Nguồn: 06 và kịch bản TN-42 • project-docs, tài liệu đánh số theo tên tệp.

## 6. Hybrid AI

Thành viên 1   2:35–3:15

Trong TeamNexus, System 1 trả về các trường có cấu trúc để ứng dụng sử dụng, chẳng hạn lĩnh vực hay mức ưu tiên. Jev đảm nhận phần phân loại trên đám mây. Còn khi cần phân tích tài liệu và lập kế hoạch, System 2 dùng DeepSeek để đọc ngữ cảnh và gọi công cụ. Việc chọn nhánh phụ thuộc vào nhiệm vụ. Bây giờ ta xét riêng nhánh phân loại để xem khi nào có thể tiết kiệm một lượt gọi Jev.

Nguồn: 06 • project-docs, tài liệu đánh số theo tên tệp.

## 7. Chưng cất và phân loại theo tầng

Thành viên 1   3:15–4:00

Khi huấn luyện, nhóm dùng dự đoán của Jev làm nhãn để mô hình nhỏ học cách phân loại. Cách này gọi là chưng cất tri thức. Khi vận hành, mô hình nhỏ chạy trước trên máy chủ. Nếu điểm tin cậy về lĩnh vực dưới ngưỡng, TeamNexus chuyển thẻ cho Jev. Ngưỡng 0,85 là điều kiện định tuyến, không có nghĩa mô hình luôn đúng 85%. Vì mô hình nhỏ cũng có thể học theo lỗi của Jev, em xin mời bạn tiếp theo trình bày cách nhóm kiểm chứng kết quả.

Nguồn: 08 và Benchmark B (project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md) • project-docs, tài liệu đánh số theo tên tệp.

## 8. Thiết kế thực nghiệm

Thành viên 2   4:00–4:50

Từ 4.000 mẫu, nhóm dùng 3.038 mẫu để huấn luyện và 712 mẫu riêng để hiệu chỉnh điểm tin cậy. Chúng em giữ lại 250 mẫu để kiểm thử. Khi rà soát tập này, người đánh giá sửa 26 trường nhãn trên 25 dòng, trong đó có tám nhãn lĩnh vực. Vì vậy, nhóm chấm cả hai cấu hình theo nhãn đã rà soát. Một cấu hình luôn gọi Jev. Cấu hình còn lại chạy mô hình nhỏ trước. Nhóm đo phí, thời gian phản hồi và Macro-F1, tức điểm F1 trung bình của các lớp với trọng số bằng nhau.

Nguồn: Benchmark B, mục Auto-Triage và Human Ground Truth (project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md) • project-docs, tài liệu đánh số theo tên tệp.

## 9. Kiến trúc tổng thể

Thành viên 2   4:50–5:25

Người dùng mở thẻ trên giao diện web. API kiểm tra quyền truy cập trước khi xử lý. Trong mô-đun AI, RAG giúp trợ lý tìm các đoạn tài liệu liên quan trong phạm vi nhóm. Công cụ bên ngoài có thể gửi yêu cầu qua giao thức MCP. Khi một đề xuất tạo thẻ được duyệt, dịch vụ quản lý bảng mới thực hiện thay đổi. Bốn mô-đun dùng chung cơ sở dữ liệu PostgreSQL.

Nguồn: 01, 09 và diagrams/TeamNexus-SystemArchitecture.drawio • project-docs, tài liệu đánh số theo tên tệp.

## 10. Định tuyến theo độ tin cậy

Thành viên 2   5:25–6:05

Ta quay lại nhánh phân loại. Với cấu hình Single-Head, hệ thống chỉ dùng điểm tin cậy lĩnh vực để quyết định có gọi Jev hay không. Trong 250 mẫu, 128 mẫu đạt ngưỡng và được xử lý tại máy chủ. 122 mẫu còn lại chuyển lên Jev. Đây là quyết định bình thường khi mô hình thiếu tự tin. Nó khác với trường hợp dịch vụ gặp lỗi, và cũng không chuyển yêu cầu phân loại sang DeepSeek.

Nguồn: Benchmark B và 03-fallback-and-safety-architecture.md (project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md) • project-docs, tài liệu đánh số theo tên tệp.

## 11. Kiểm soát và truy vết

Thành viên 2   6:05–7:00

Đối với TN-42, trợ lý đề xuất hai việc con. Ở thời điểm này, bảng chưa có thêm thẻ nào. Người quản lý có thể từ chối nếu đã có người xử lý. Nếu người quản lý duyệt, hệ thống kiểm tra quyền, tạo thẻ và lưu mã từng thẻ mới. Công cụ gọi qua MCP cũng chỉ có thể gửi đề xuất. Sau này, người quản lý có thể xem ai đã yêu cầu, ai đã duyệt và hoàn tác đúng hai thẻ đó. Trong video, mời thầy cô quan sát số thẻ trên bảng và vị trí của TN-42. Nhóm dùng phản hồi AI mô phỏng để lặp lại tình huống, còn thao tác trên bảng chạy trên ứng dụng thật.

Nguồn: 09, AiActionService.cs và CreateSubtasksApplier.cs

## 12. Theo dấu TN-42

Thành viên 2   7:00–8:00

[Phát video 60 giây, không đọc đè.] Khi chờ duyệt, bảng có bảy thẻ. TN-43 và TN-44 xuất hiện sau khi duyệt. Khi hoàn tác, bảng trở lại bảy thẻ và vẫn giữ TN-42. Thành viên 3 tiếp lời ngay khi video kết thúc.

Nguồn: videos/TNexus-pitch/output/TNexus-demo.mp4

## 13. Phí và chất lượng

Thành viên 3   8:00–9:10

Video vừa rồi minh họa quyền kiểm soát. Để trả lời câu hỏi về chi phí, chúng em quay lại phép đo trên 250 mẫu. Nếu mỗi lượt gọi có cùng đơn giá, 128 lượt xử lý cục bộ giúp giảm 51,2% phí API phân loại. Quy đổi trên 100.000 lượt, mức phí ước tính từ 3,05 còn 1,49 đô la Mỹ. Con số này chưa tính máy chủ. Đổi lại, Macro-F1 lĩnh vực giảm 0,0175 điểm. Với mức ưu tiên, mức giảm đáng chú ý hơn, từ 99,6% xuống 86%. Về tốc độ, một nửa yêu cầu hoàn thành trong khoảng 23 mili giây hoặc nhanh hơn, nhưng ở phân vị 95 vẫn cần 713 mili giây. Vì vậy nhóm không dùng trung vị để đại diện cho mọi yêu cầu.

Nguồn: Benchmark B, Cloud và Cascade Single-Head 0,85 (project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md)

## 14. Thẻ thực tế

Thành viên 3   9:10–10:05

Nhóm tiếp tục kiểm tra trên 50 thẻ thực tế. Ở cùng ngưỡng 0,85, hệ thống giữ lại 38 thẻ và chuyển 12 thẻ cho Jev. Cả 38 thẻ giữ lại đều đúng về lĩnh vực. Kết quả này chỉ áp dụng cho phần giữ lại và một tiêu chí. Để thấy giới hạn của mô hình nhỏ, hãy xét riêng cấu hình chỉ chạy cục bộ. Độ chính xác về mức ưu tiên là 71,6% ở tập trước và còn 52% ở tập thực tế. Một số thẻ chỉ có tiêu đề ngắn. Nhóm cần thử nghiệm có đối chứng để biết việc thiếu mô tả ảnh hưởng đến đâu.

Nguồn: Benchmark B và C (project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md)

## 15. Đánh giá mục tiêu

Thành viên 3   10:05–11:00

Quay lại ba câu hỏi ban đầu, nhóm đã phân công tác vụ theo đầu ra cần thiết. Chúng em chưa so sánh mọi phương án phân công để kết luận đây là cách tốt nhất. Với chi phí, phép thử xác nhận số lần gọi API giảm, đồng thời cho thấy cần theo dõi chất lượng từng nhãn. Với quyền kiểm soát, ngoài video bảy thẻ vừa xem, nhóm còn có một ca kiểm thử độc lập. Từ bảng trống, Smart Setup đề xuất ba thẻ. Sau khi duyệt rồi hoàn tác, bảng trở lại trạng thái trống. Kết luận này áp dụng cho thao tác tạo thẻ đã kiểm tra.

Nguồn: 06, Benchmark B/C và báo cáo ACC-01a (project-docs/competition/02-semifinal-and-final/01-dataset-and-shift-analysis.md) project-docs/report/phase-17-browser-qa-report.md

## 16. Kết luận và hướng phát triển

Thành viên 3   11:00–11:45

Đóng góp của nhóm là tách quyết định chọn cách xử lý khỏi quyết định có cần gọi dịch vụ bên ngoài hay không. Khi trợ lý muốn thay đổi bảng, người có quyền vẫn quyết định và có thể truy lại thao tác. Tiếp theo, nhóm muốn thử trên nhiều đội phần mềm, đo chi phí máy chủ cùng phí API và theo dõi cả thời gian giao việc. Nhóm cũng sẽ kiểm tra thêm các loại hành động, đặc biệt khi nhiều người cùng sửa dữ liệu sau lúc duyệt.

Nguồn: Tổng hợp trang 13–15, hướng phát triển đề xuất

## 17. Cảm ơn hội đồng

Thành viên 3   11:45–12:00

Nhóm TNexus xin cảm ơn quý thầy cô đã lắng nghe. Chúng em xin tiếp nhận câu hỏi và sẵn sàng trình diễn lại từng bước trên TeamNexus.

Nguồn: Tổng hợp trang 15