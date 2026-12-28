export const subjects = [
  'Kiến trúc phần mềm',
  'Backend',
  'Frontend',
  'Cơ sở dữ liệu',
  'Mạng và giao tiếp',
  'Bảo mật',
  'Trí tuệ nhân tạo',
  'Kiến trúc AI lai',
  'RAG và tìm kiếm ngữ nghĩa',
  'AI Agent và kiểm soát',
  'Tối ưu AI',
  'Vận hành và kiểm thử',
]

// Each exercise pairs a recall prompt with a misconception and its correction.
/**
 * @param {number} group
 * @param {string} id
 * @param {string} title
 * @param {string} flow
 * @param {number} step
 * @param {string} requires
 * @param {string} reference
 * @param {string} body
 */
function lesson(group, id, title, flow, step, requires, reference, body) {
  const [terms, diagram, basic, use, question, answer, depth, ...items] = body.trim().split('\n')
  return {
    group,
    id,
    title,
    flow,
    step,
    reference,
    basic,
    use,
    question,
    answer,
    depth,
    requires: requires.split(' ').filter(Boolean),
    terms: terms.split('|').map((pair) => pair.split('=')),
    diagram: diagram.split(' > '),
    items: items.map((row) => {
      const [prompt, right, wrong, why] = row.split('|')
      return { prompt, right, wrong, why }
    }),
  }
}

export const lessons = [
  lesson(
    5,
    'signalr',
    'SignalR và đồng bộ bảng',
    'Tasks-MoveTask',
    5,
    'http',
    'ASP.NET Core SignalR · Hubs và Groups · Đặc tả 01',
    `
SignalR=Thư viện giao tiếp thời gian thực|Hub=Điểm điều phối thông điệp|WebSocket=Kênh hai chiều|Polling=Hỏi máy chủ định kỳ
Kéo thẻ > Lưu vị trí > Phát TaskMoved > Cập nhật bảng
Polling giống việc liên tục hỏi “có gì mới chưa?”. Với SignalR, máy chủ có thể chủ động báo thay đổi qua Hub. WebSocket giữ kênh hai chiều khi điều kiện cho phép. SignalR còn quản lý việc chọn phương thức truyền và gửi theo nhóm.
Máy kéo hiển thị vị trí dự kiến. Theo dõi MoveTaskAsync, rồi BoardEventPublisher phát TaskMoved đến nhóm bảng. Mở hai bước kế tiếp để xem useBoardHub nhận sự kiện và boardStore cập nhật thẻ theo định danh.
Hai máy có thấy cùng một thay đổi cùng lúc không?
Không. Máy kéo có thể hiển thị trước, máy còn lại phải đợi sự kiện. Dữ liệu đã lưu trên máy chủ là căn cứ đối chiếu.
HTTP và thông báo có thể đến lệch thứ tự. Nếu cứ nối thẻ vào danh sách, máy kéo có thể thấy bản sao. Khi mất kết nối cần đối chiếu lại trạng thái. Đừng hứa Hub tự phát lại mọi sự kiện đã lỡ.
Ai có thể chủ động báo thẻ vừa di chuyển?|Máy chủ qua Hub|Chỉ trình duyệt qua polling|Hub gửi sự kiện đến các kết nối thuộc nhóm.
Vì sao nhận cùng thẻ hai lần?|Phản hồi HTTP và sự kiện cùng mô tả thẻ|Cơ sở dữ liệu chắc chắn lưu hai thẻ|Hai đường truyền có thể cùng mang một mã thẻ.
Sau khi mất mạng nên làm gì?|Đối chiếu lại bảng|Giả định mọi sự kiện đã đến|Kết nối lại không chứng minh dữ liệu cục bộ còn đầy đủ.
`,
  ),
  lesson(
    9,
    'rag',
    'RAG và truy xuất tri thức',
    'RAG',
    2,
    'vector llm',
    'Lewis và cộng sự · Retrieval-Augmented Generation (2020) · Tài liệu 06',
    `
Retrieval-Augmented Generation (RAG)=Sinh câu trả lời có bổ sung dữ liệu truy xuất|Context=Ngữ cảnh|Top-k=K kết quả đứng đầu
Câu hỏi > Tìm đoạn phù hợp > Ghép ngữ cảnh > Sinh trả lời
Hãy hình dung một kỳ thi mở tài liệu. Bộ truy xuất chọn vài đoạn có khả năng hữu ích, còn mô hình ngôn ngữ đọc chúng cùng câu hỏi. Thay tài liệu có thể đổi câu trả lời mà không cần huấn luyện lại.
Trong WorkspaceKnowledgeStore, kiểm tra phạm vi workspace và trạng thái Ready trước khi xét khoảng cách cosine. Bước được liên kết minh họa truy xuất, chưa phải câu trả lời cuối của mô hình.
Vì sao trợ lý vẫn có thể trả lời sai khi đã dùng RAG?
Truy xuất có thể bỏ sót bằng chứng hoặc lấy tài liệu cũ. Mô hình cũng có thể diễn giải sai đoạn đúng.
Tách lỗi bằng cách kiểm tra đoạn chuẩn có trong top-k hay không, rồi so từng kết luận với nguồn. Tăng k có thể tăng độ bao phủ nhưng cũng đưa thêm nhiễu và tốn token. Độ gần không thay thế kiểm tra quyền.
RAG cập nhật kiến thức bằng cách nào?|Bổ sung đoạn nguồn khi hỏi|Sửa trọng số sau mọi câu hỏi|Ngữ cảnh được ghép lúc suy luận.
Tài liệu gần nhất thuộc nhóm khác thì sao?|Loại khỏi tập được phép tìm|Cho mô hình tự quyết định|Phạm vi truy cập phải được áp dụng trong truy vấn.
Đoạn chuẩn có mặt nhưng kết luận sai, nên xét gì?|Cách mô hình dùng bằng chứng|Chỉ tăng số đoạn|Truy xuất đã tìm thấy nguồn, cần kiểm tra bước tổng hợp.
`,
  ),

  lesson(
    1,
    'module',
    'Modular Monolith và ranh giới mô-đun',
    'AiAction-Approve',
    5,
    '',
    'ADR 02 · Kiến trúc và hướng phụ thuộc',
    `
Modular Monolith=Khối ứng dụng chia mô-đun|Interface=Hợp đồng hành vi|Cohesion=Tính gắn kết
Yêu cầu duyệt > Ai điều phối > Board xử lý việc > Lưu chung
Một khối triển khai vẫn có thể chia trách nhiệm. Giống bốn phòng ban chung tòa nhà, mỗi mô-đun sở hữu nghiệp vụ riêng và cung cấp hợp đồng cho nơi cần gọi.
Auth, Board, Ai và Reporting cùng chạy trong máy chủ API. Khi duyệt đề xuất tạo việc con, xem cách bộ áp dụng trong Ai gọi nghiệp vụ Board. Board không tham chiếu ngược tới Ai.
Vì sao chưa tách thành microservice?
Dùng chung tiến trình và DbContext giúp duyệt và ghi dữ liệu trong cùng giao dịch, giảm phối hợp qua mạng.
Đổi lại, muốn tăng tài nguyên riêng cho một mô-đun sẽ khó hơn. Chỉ nên đề xuất tách khi có bằng chứng về tải hoặc nhu cầu phát hành độc lập. Có nhiều dự án C# chưa chứng minh có nhiều dịch vụ.
Đơn vị phát hành ở đây là gì?|Máy chủ API chung|Từng lớp C#|Các mô-đun cùng chạy trong host.
Chiều tham chiếu nào phù hợp?|Ai gọi hợp đồng của Board|Board nhập trực tiếp Ai|Chiều ngược tạo phụ thuộc vòng.
Điểm khó khi tăng tải riêng AI?|Phải cân nhắc cả tiến trình|Không thể dùng giao dịch|Tài nguyên của host được chia sẻ.
`,
  ),
  lesson(
    1,
    'di',
    'SOLID, DI và mẫu thiết kế',
    'Job-WebhookOutboxDispatcher',
    0,
    'module',
    'ADR 02 · AiModule và BoardModule',
    `
Dependency Injection (DI)=Tiêm phụ thuộc|Single Responsibility=Một trách nhiệm chính|Null Object=Đối tượng mặc định an toàn
Khai báo hợp đồng > Đăng ký lớp > Tạo phạm vi > Gọi dịch vụ
SOLID hướng tới mã dễ thay đổi. Nguyên tắc đảo ngược phụ thuộc đặt hợp đồng ở phía cần hành vi. DI là cách cấp đối tượng cho nơi dùng thay vì yêu cầu nơi đó tự tạo lớp cụ thể.
Board định nghĩa cổng như IEmailGateway và lớp mặc định. Ai đăng ký triển khai sau Board. Xem AiModule để thấy nơi nối các dịch vụ, rồi theo dõi dispatcher tách việc canh giờ khỏi xử lý.
Dùng DI có tự đảm bảo kiến trúc tốt?
Không. Một lớp nhận quá nhiều dịch vụ vẫn có thể ôm nhiều trách nhiệm.
Null Object hữu ích khi thiếu tính năng tùy chọn, nhưng có thể che cấu hình sai. Kiểm thử tích hợp cần kiểm tra lớp thực sự được phân giải. Không giữ DbContext có phạm vi ngắn trong dịch vụ sống suốt ứng dụng.
Ai nên biết lớp triển khai cụ thể?|Nơi cấu hình DI|Mọi lớp nghiệp vụ|Việc lắp ghép tập trung ở điểm khởi tạo.
Null Object phù hợp khi nào?|Tính năng tùy chọn có thể bỏ qua|Bắt buộc xác thực danh tính|Bỏ qua bước bắt buộc làm sai nghiệp vụ.
Tách runner giúp gì?|Thử một lượt xử lý độc lập|Bắt buộc chờ bộ hẹn giờ|Trách nhiệm lập lịch đã được tách.
`,
  ),
  lesson(
    2,
    'api',
    'C#, .NET 10 và Minimal API',
    'Tasks-MoveTask',
    3,
    'http module',
    'ASP.NET Core · Minimal APIs · ADR 02',
    `
Runtime=Môi trường thực thi|Middleware=Thành phần đường ống yêu cầu|Endpoint=Điểm xử lý|DTO=Đối tượng truyền dữ liệu
HTTP > Middleware > Endpoint và bộ lọc > Dịch vụ > Phản hồi
C# là ngôn ngữ, .NET cung cấp môi trường chạy và thư viện. ASP.NET Core đưa yêu cầu qua các lớp xử lý chung. Minimal API gắn phương thức và đường dẫn với hàm C# mà không yêu cầu lớp controller.
Ở TasksEndpoints, xác định dữ liệu nhận vào và lời gọi MoveTaskAsync. Kiểm tra quyền trong dịch vụ vẫn cần thiết dù tuyến đã yêu cầu đăng nhập. Bộ lọc chuyển lỗi miền thành phản hồi HTTP thống nhất.
Vì sao không đặt mọi quy tắc ngay trong endpoint?
Một thao tác có thể được gọi từ nhiều đường. Đặt quy tắc trong dịch vụ giúp kiểm tra nhất quán khi tái sử dụng.
Endpoint ngắn giúp đọc hợp đồng, nhưng nếu sao chép DTO và logic ở nhiều nơi sẽ khó đồng bộ. Thêm trường tùy chọn ở cuối bản ghi giúp giữ các lời gọi cũ.
Thành phần nào chạy mã C#?|Môi trường .NET|DTO|DTO mô tả dữ liệu qua biên.
Ai nối tuyến với hàm xử lý?|Minimal API|Trình điều khiển PostgreSQL|Ánh xạ tuyến thuộc tầng web.
Quy tắc dùng chung nên ở đâu?|Dịch vụ nghiệp vụ|Chỉ trong nút bấm|Yêu cầu có thể đến từ nhiều giao diện.
`,
  ),
  lesson(
    2,
    'async',
    'Bất đồng bộ và vòng đời yêu cầu',
    'Knowledge-Create',
    3,
    'api',
    'C# · Task-based asynchronous pattern · Thiết kế 04',
    `
Task=Tác vụ bất đồng bộ|Await=Chờ kết quả không chặn luồng khi tác vụ chưa xong|CancellationToken=Tín hiệu hủy
Nhận tài liệu > Chờ ghi dữ liệu > Trả kết quả > Xử lý nền
Khi chờ cơ sở dữ liệu, await có thể trả luồng thực thi cho hệ thống phục vụ việc khác. Khi thao tác hoàn tất, phần còn lại tiếp tục. Điều này khác với chạy song song hai phép tính.
Theo KnowledgeBaseService khi tạo tài liệu. Việc lưu bản ghi và việc tạo embedding do runner thực hiện có vòng đời khác nhau. Tạo thành công chưa bảo đảm tài liệu sẵn sàng tìm kiếm.
Có nên chạy đồng thời nhiều truy vấn trên cùng DbContext?
Không. Hãy chờ từng thao tác hoặc dùng các phạm vi độc lập khi thật sự cần song song.
Hủy yêu cầu là tín hiệu hợp tác. Một thao tác đã cam kết có thể vẫn tồn tại dù trình duyệt ngừng chờ. Không dùng tác vụ bỏ mặc để thay thế hàng đợi bền vững.
Await hữu ích nhất trong ví dụ nào?|Chờ truy vấn I/O|Tự tăng tốc phép nhân|Chờ I/O có thể nhường luồng.
Nhận kết quả tạo tài liệu nghĩa là gì?|Đã qua bước tạo|Mọi vector đã sẵn sàng|Runner xử lý phần còn lại.
Hủy có luôn hoàn tác không?|Không, cần xét thời điểm ghi|Có, kể cả sau commit|Tín hiệu hủy không tự đảo giao dịch.
`,
  ),
  lesson(
    3,
    'react',
    'React, TypeScript và giao diện',
    'Tasks-MoveTask',
    0,
    'http',
    'React · State as a Snapshot · ADR 02',
    `
Component=Thành phần giao diện|Props=Dữ liệu truyền vào|State=Trạng thái|Hook=Hàm dùng khả năng của React|Vite=Công cụ phát triển và đóng gói giao diện|Ant Design=Thư viện thành phần giao diện
Kéo thẻ > Gọi hàm xử lý > Đổi trạng thái > Vẽ lại
Component mô tả giao diện từ props và state. Mỗi lần React gọi component, hàm xử lý nhìn thấy dữ liệu của lần vẽ đó. TypeScript kiểm tra kiểu trước khi chạy, Vite phục vụ phát triển và đóng gói.
BoardView.tsx tiếp nhận thao tác kéo. Theo handleDragEnd sang useBoard để phân biệt quyết định giao diện với lời gọi API. Ant Design cung cấp thành phần chung, còn dữ liệu thẻ thuộc logic ứng dụng.
Vì sao đã khai báo kiểu mà vẫn cần kiểm tra dữ liệu trả về?
Kiểu TypeScript không tự xác minh JSON khi chạy. Máy chủ hoặc dữ liệu cũ có thể thiếu trường.
Ví dụ cần nhãn thay thế nếu thiếu số công việc. Khi đang chờ phản hồi, giữ dấu hiệu đang xử lý và cách khôi phục để người dùng hiểu điều gì xảy ra.
Props đến từ đâu?|Thành phần cha truyền vào|Luôn lấy trực tiếp từ SQL|Props là đầu vào của component.
Vite đảm nhiệm gì?|Phục vụ và đóng gói mã giao diện|Kiểm tra tư cách thành viên|Quyền thuộc máy chủ.
Kiểu TypeScript có kiểm tra JSON lúc chạy?|Không tự động|Có với mọi phản hồi|Khai báo kiểu không phải bộ kiểm tra dữ liệu.
`,
  ),
  lesson(
    3,
    'store',
    'Zustand và cập nhật lạc quan',
    'Tasks-MoveTask',
    7,
    'react',
    'Zustand · Updating state · Đặc tả 01',
    `
Store=Kho trạng thái|Selector=Hàm chọn dữ liệu|Optimistic update=Cập nhật lạc quan
Lưu vị trí cũ > Hiển thị vị trí mới > Chờ máy chủ > Xác nhận hoặc sửa lại
Kho trạng thái dùng chung giúp nhiều cột cùng nhìn thấy một tập thẻ. Selector chọn phần cần đọc. Cập nhật lạc quan hiển thị dự kiến trước khi biết máy chủ có chấp nhận hay không.
Mở applyTaskMoved trong boardStore và so với bước kéo ở BoardView. Xác định thẻ bằng ID khi chuyển cột để tránh thêm bản sao lúc thông báo đến sau phản hồi.
Nếu lần kéo thứ nhất lỗi sau lần kéo thứ hai thì sao?
Khôi phục mù theo ảnh cũ có thể xóa thay đổi mới hơn. Cần đối chiếu thứ tự hoặc tải lại trạng thái chuẩn.
Đánh đổi giữa cảm giác nhanh và logic hòa giải phức tạp. Khi trình bày, phân biệt chiến lược xử lý xung đột đề xuất với nhánh đã có mã chứng minh.
Selector giúp làm gì?|Chọn phần trạng thái cần dùng|Ghi thẳng vào PostgreSQL|Kho phía trình duyệt phục vụ giao diện.
Vị trí lạc quan có chắc chắn đúng?|Chưa, còn chờ phản hồi|Có ngay khi thả|Máy chủ vẫn có thể từ chối.
Khóa nào ổn định khi đổi cột?|ID thẻ|Chỉ số trong danh sách|Thứ tự thay đổi sau mỗi lần kéo.
`,
  ),
  lesson(
    4,
    'sql',
    'PostgreSQL, EF Core và chỉ mục',
    'Tasks-MoveTask',
    4,
    'module',
    'Thiết kế 04 · EF Core · Migrations',
    `
Primary key=Khóa chính|Foreign key=Khóa ngoại|Index=Chỉ mục|ORM=Ánh xạ đối tượng và quan hệ|Migration=Phiên bản thay đổi lược đồ
Biểu thức LINQ > EF Core > SQL > PostgreSQL
Bảng lưu các hàng có khóa chính, khóa ngoại nối hàng giữa các bảng. EF Core ánh xạ thực thể C# và dịch truy vấn LINQ phù hợp thành SQL. Migration mô tả cách chuyển từ lược đồ cũ sang lược đồ mới.
Trong TaskService, đối chiếu thẻ và cột đích. Dùng mục Cơ sở dữ liệu xem quan hệ bảng. Một khóa ngoại có thể xác nhận cột tồn tại nhưng không tự chứng minh người dùng có quyền kéo thẻ.
Thêm chỉ mục cho mọi cột có tốt không?
Không. Chỉ mục có thể giảm số hàng cần đọc, nhưng chiếm dung lượng và tăng chi phí ghi.
Xem điều kiện lọc và thứ tự sắp xếp, rồi so kế hoạch truy vấn trên dữ liệu đại diện. Một chỉ mục tồn tại chưa chắc được PostgreSQL chọn. Migration cần được rà soát trước khi áp dụng.
Khóa ngoại bảo vệ gì?|Quan hệ tham chiếu|Quyền người dùng|Ràng buộc dữ liệu và kiểm tra quyền có vai trò riêng.
ORM giúp gì?|Ánh xạ đối tượng sang dữ liệu quan hệ|Loại bỏ mọi câu SQL|Truy vấn vẫn được thực thi tại cơ sở dữ liệu.
Thêm chỉ mục tốn gì?|Dung lượng và công cập nhật|Chỉ thay đổi giao diện|Mỗi lần ghi có thể cần sửa cấu trúc chỉ mục.
`,
  ),
  lesson(
    4,
    'transaction',
    'Giao dịch và tranh chấp đồng thời',
    'AiAction-Approve',
    3,
    'sql',
    'PostgreSQL · Transactions · Thiết kế 04',
    `
Transaction=Giao dịch|Commit=Cam kết thay đổi|Rollback=Hủy thay đổi chưa cam kết|Atomicity=Tính nguyên tử
Đang chờ > Giành quyền duyệt > Áp dụng > Cam kết
Tính nguyên tử gom nhiều thay đổi thành một đơn vị thành công hoặc thất bại cùng nhau. Nhưng hai yêu cầu vẫn có thể cùng đọc trạng thái cũ. Cần điều kiện ghi để phân định yêu cầu thắng.
Theo ExecuteUpdateAsync ở AiActionService và kiểm tra số hàng đổi từ trạng thái chờ. Bộ áp dụng tham gia giao dịch hiện có. Khi sửa trực tiếp thực thể đang theo dõi, cần SaveChangesAsync trước commit.
Hai người duyệt cùng một lúc có tạo hai bộ việc con?
Điều kiện cập nhật trạng thái chỉ cho phép người giành được bản ghi chờ tiếp tục. Kiểm tra kết quả ghi là bước quyết định.
Rollback xử lý lỗi trước commit. Undo sau commit là thao tác nghiệp vụ mới dựa trên ảnh chụp và phải xét thay đổi phát sinh. Giao dịch cơ sở dữ liệu không thu hồi thư đã gửi.
Hai lần đọc Pending có đủ ngăn trùng?|Không, phải kiểm tra lúc ghi|Có vì dùng cùng câu truy vấn|Cả hai có thể đọc trước lần ghi đầu.
Ai sở hữu giao dịch duyệt?|AiActionService|Mỗi bộ áp dụng tự mở thêm|Giao dịch lồng có thể gây lỗi.
Sau commit dùng gì để đảo nghiệp vụ?|Undo có kiểm tra|Rollback giao dịch cũ|Giao dịch cũ đã kết thúc.
`,
  ),
  lesson(
    5,
    'http',
    'HTTP, REST và hợp đồng API',
    'Tasks-MoveTask',
    2,
    '',
    'RFC 9110 · HTTP Semantics · Đặc tả 01',
    `
Request=Yêu cầu|Response=Phản hồi|Resource=Tài nguyên|Idempotence=Tính lũy đẳng|JSON=Định dạng biểu diễn dữ liệu
Trình duyệt > Phương thức và URL > Máy chủ > Mã trạng thái và dữ liệu
HTTP tổ chức trao đổi bằng yêu cầu và phản hồi. REST mô hình hóa tài nguyên có địa chỉ. Khi đọc API hãy xem phương thức, địa chỉ, tiêu đề, nội dung và mã trạng thái. JSON chỉ là một cách biểu diễn dữ liệu.
Đọc moveTask trong boardApi rồi đối chiếu endpoint kế tiếp. Mã thẻ xác định tài nguyên, vị trí mới thể hiện ý định. Thông báo cho máy khác đi theo kênh riêng.
Mất phản hồi có nghĩa là máy chủ chưa ghi không?
Không. Máy chủ có thể đã ghi trước khi kết nối bị ngắt. Phải kiểm tra trạng thái hoặc cơ chế chống lặp trước khi gửi lại.
Lũy đẳng nghĩa là nhiều yêu cầu giống nhau có cùng tác động dự kiến như một yêu cầu. Mã phản hồi vẫn có thể khác. Không suy ra tính chất này chỉ từ tên hàm.
Thành phần nào mô tả kết quả HTTP?|Mã trạng thái|Tên component|Ứng dụng đọc mã cùng nội dung phản hồi.
JSON đóng vai trò gì?|Định dạng dữ liệu|Phương thức HTTP|Cùng giao thức có thể dùng nhiều định dạng.
Mất phản hồi nên kết luận gì?|Chưa biết kết quả ghi|Chắc chắn chưa ghi|Đường trả về có thể bị ngắt sau khi lưu.
`,
  ),
  lesson(
    5,
    'stream',
    'SSE và hội thoại trực tuyến',
    'UnifiedAgentChat-Stream',
    1,
    'http',
    'HTML Standard · Server-sent events · Đặc tả 01',
    `
Server-Sent Events (SSE)=Sự kiện máy chủ gửi xuống|ReadableStream=Luồng dữ liệu đọc dần|TextDecoder=Bộ giải mã văn bản
Gửi câu hỏi > Kiểm tra phản hồi > Giải mã từng phần > Ghép sự kiện
Thay vì chờ toàn bộ câu trả lời, giao diện đọc dần luồng văn bản. SSE quy định cách phân tách sự kiện. Một lần đọc mạng có thể chứa nửa sự kiện hoặc nhiều sự kiện.
Xem hàm stream trong unifiedAgentChatApi. Fetch cho phép gửi nội dung câu hỏi và tiêu đề chống giả mạo. Kiểm tra trạng thái phản hồi trước khi xử lý luồng, giữ phần còn dở cho lần đọc sau.
Vì sao chat dùng SSE trong khi bảng dùng SignalR?
Một câu hỏi có thể được gửi bằng HTTP rồi nhận nội dung dần theo một chiều. Bảng cần phân phối thay đổi đến nhiều kết nối theo nhóm.
Ký tự tiếng Việt có thể bị cắt giữa các byte. Giải mã liên tục và ghép đúng ranh giới sự kiện giúp tránh lỗi. Hiện chữ sớm không đảm bảo tổng thời gian xử lý giảm.
Một lần đọc tương ứng mấy sự kiện?|Không cố định|Luôn đúng một|Ranh giới gói tin và sự kiện độc lập.
Vì sao dùng fetch ở đây?|Cần gửi thân yêu cầu và tiêu đề|Vì SSE bắt buộc dùng WebSocket|Fetch truy cập được luồng phản hồi.
Thấy chữ đầu sớm có chứng minh hoàn tất sớm?|Không, cần đo cả hai mốc|Có, hai mốc bằng nhau|Độ trễ đầu tiên khác tổng thời gian.
`,
  ),
  lesson(
    6,
    'identity',
    'OAuth, JWT và phân quyền',
    'Auth-Login',
    1,
    'http',
    'ADR 02 · AuthService và IWorkspaceAccess',
    `
OAuth=Ủy quyền truy cập|JWT=Token web dạng JSON|RBAC=Phân quyền theo vai trò|HttpOnly=Cờ ngăn JavaScript đọc cookie
Chọn nhà cung cấp > Xác nhận danh tính > Tạo phiên > Kiểm tra quyền
Đăng nhập trả lời “bạn là ai”, phân quyền trả lời “bạn được làm gì”. OAuth cho phép ủy quyền. Ứng dụng sử dụng thông tin danh tính từ nhà cung cấp để thiết lập phiên riêng. JWT có chữ ký không mặc nhiên che nội dung.
Theo điểm bắt đầu đăng nhập Google hoặc GitHub. Sau khi xác định người dùng, quyền hệ thống và vai trò trong workspace được xét riêng. Tư cách quản trị hệ thống không tự cấp quyền thao tác trên mọi bảng.
Tại sao có lúc trả 404 dù tài nguyên tồn tại?
Với người ngoài workspace, trả 404 tránh xác nhận tài nguyên tồn tại. Thành viên thiếu quyền nhận 403.
Cookie HttpOnly hạn chế đọc trực tiếp từ mã trình duyệt nhưng vẫn có thể được gửi kèm yêu cầu. Máy chủ còn phải kiểm tra hiệu lực phiên và tư cách thành viên hiện tại.
JWT có chữ ký có luôn bí mật?|Không|Có|Chữ ký phục vụ kiểm tra tính xác thực, không tự mã hóa nội dung.
Ai quyết định quyền sửa bảng?|Quyền ở workspace tương ứng|Chỉ tên tài khoản|Cần xét tư cách và vai trò đúng phạm vi.
Thành viên đã xác thực thiếu quyền nhận gì?|403|Luôn 200|Người đã thuộc nhóm vẫn có thể bị từ chối thao tác.
`,
  ),
  lesson(
    6,
    'guard',
    'Cookie, CSRF và ranh giới tin cậy',
    'AiAction-Approve',
    2,
    'identity',
    'ADR 02 · AntiforgeryValidationEndpointFilter',
    `
CSRF=Giả mạo yêu cầu liên trang|Cookie=Dữ liệu trình duyệt gửi theo phạm vi|Antiforgery token=Mã chống giả mạo yêu cầu
Nhận phiên > Gửi kèm mã xác nhận > Kiểm tra yêu cầu > Xét quyền
Trình duyệt có thể tự gửi cookie trong các yêu cầu phù hợp. Chỉ thấy cookie hợp lệ chưa đủ để kết luận người dùng chủ động thực hiện thao tác. Cơ chế chống giả mạo yêu cầu bổ sung bằng chứng gắn với phiên.
Ở tuyến duyệt hành động, đối chiếu bộ lọc yêu cầu với nơi giao diện thêm mã XSRF. Dịch vụ vẫn kiểm tra quyền người duyệt trước khi có thay đổi.
Có thể thay kiểm tra vai trò bằng kiểm tra CSRF không?
Không. Một thành viên có thể gửi đúng mã chống giả mạo nhưng không được phép duyệt hành động đó.
Phân biệt cookie trình duyệt với webhook dùng chữ ký và MCP dùng Bearer riêng. Ba đường vào có cách xác nhận nguồn khác nhau. Không dùng ngoại lệ webhook để bỏ kiểm tra trên giao diện.
Cookie có tự chứng minh ý định?|Không|Có|Trình duyệt có thể gửi cookie tự động.
Mã chống giả mạo có cấp vai trò?|Không, vẫn cần RBAC|Có, thay mọi kiểm tra|Nguồn yêu cầu và quyền hành động khác nhau.
Cần bảo vệ bước nào trên giao diện?|Yêu cầu ghi dùng cookie|Chỉ thay đổi màu nút|Quyết định chấp nhận yêu cầu nằm ở máy chủ.
`,
  ),
  lesson(
    7,
    'ml',
    'AI, Machine Learning và Deep Learning',
    'Cascade',
    1,
    '',
    'Tài liệu 08 · Goodfellow và cộng sự, Deep Learning',
    `
Artificial Intelligence (AI)=Trí tuệ nhân tạo|Machine Learning=Học máy|Deep Learning=Học sâu|Inference=Suy luận
Ví dụ có nhãn > Học tham số > Đánh giá độc lập > Dự đoán
AI bao gồm cả luật do con người viết và hệ thống học từ dữ liệu. Học máy điều chỉnh tham số từ ví dụ. Học sâu dùng nhiều tầng biểu diễn. Phân loại mức ưu tiên có thể dùng mô hình nhỏ, không nhất thiết cần mạng sâu.
Theo bước mô hình học trò suy luận trong Cascade. Chạy mô hình đã xuất và huấn luyện là hai công việc riêng. Sự hiện diện của tệp ONNX chưa nói lên chất lượng hay loại kiến trúc.
Đạt điểm cao trên tập huấn luyện có đủ không?
Chưa. Mô hình có thể học thuộc ví dụ nhưng dự đoán kém trên công việc mới.
Tách dữ liệu đánh giá trước khi tinh chỉnh. Với lớp khẩn hiếm, hãy xem số trường hợp bị bỏ sót thay vì chỉ xem tỷ lệ đúng chung. Đây là nguyên tắc đánh giá, không phải kết quả thực đo của nhóm.
Suy luận là bước nào?|Dùng tham số đã học để dự đoán|Luôn cập nhật trọng số|Dự đoán và huấn luyện có mục tiêu khác nhau.
Học sâu thuộc lĩnh vực nào?|Học máy|Chỉ hệ luật viết tay|Mạng nhiều tầng học biểu diễn từ dữ liệu.
Vì sao cần tập kiểm tra riêng?|Đánh giá ví dụ chưa thấy|Để học thuộc thêm|Dùng cùng dữ liệu làm sai lệch ước lượng.
`,
  ),
  lesson(
    7,
    'llm',
    'Transformer, LLM và thiết kế prompt',
    'UnifiedAgentChat-Stream',
    3,
    'ml',
    'Vaswani và cộng sự · Attention Is All You Need (2017) · Tài liệu 06',
    `
Transformer=Kiến trúc dùng cơ chế chú ý|Attention=Cơ chế chú ý|Token=Đơn vị văn bản của mô hình|Prompt=Chỉ dẫn và ngữ cảnh|LLM=Mô hình ngôn ngữ lớn
Văn bản > Token > Biểu diễn theo ngữ cảnh > Dự đoán token tiếp
Trong câu “giao nó cho Lan”, cơ chế chú ý giúp liên hệ “nó” với thẻ được nhắc trước đó. Mô hình sinh dự đoán token tiếp theo từ ngữ cảnh rồi lặp lại. Một từ có thể tách thành nhiều token.
Tại bước chuẩn bị hội thoại, phân biệt yêu cầu người dùng với thông tin hệ thống bổ sung. TeamNexus tích hợp nhà cung cấp mô hình. Mã chuẩn bị yêu cầu không phải mã tự huấn luyện Transformer.
Prompt tốt có loại bỏ mọi câu trả lời bịa không?
Không. Mục tiêu dự đoán chuỗi hợp lý không tự bảo đảm đúng dữ liệu workspace.
Đưa bằng chứng cần thiết, giới hạn phạm vi và yêu cầu nêu điều chưa biết. Đối chiếu bằng công cụ và phân quyền bên ngoài mô hình. Nhồi lịch sử dài có thể làm mất chỗ cho bằng chứng hữu ích.
Token có luôn là một từ?|Không|Luôn đúng một từ|Bộ tách có thể chia nhỏ từ.
Attention hỗ trợ gì?|Liên hệ các vị trí trong ngữ cảnh|Xác minh quyền thành viên|Cơ chế chú ý xử lý biểu diễn.
Ai kiểm tra quyền thực thi?|Dịch vụ phía máy chủ|Chỉ prompt|Chỉ dẫn bằng ngôn ngữ không phải cơ chế cưỡng chế quyền.
`,
  ),
  lesson(
    8,
    'hybrid',
    'System-1, System-2 và Jev',
    'TaskTriage-Triage',
    3,
    'llm',
    'Tài liệu 06 · TaskTriageService',
    `
System-1=Nhánh quyết định có cấu trúc|System-2=Nhánh suy luận và hội thoại|Candidate=Ứng viên|DeepSeek=Nhà cung cấp mô hình cho hội thoại
Mô tả việc > Xác định lựa chọn > Gọi Jev > Ánh xạ kết quả
Chọn một nhãn từ danh sách và giải thích một kế hoạch là hai bài toán khác nhau. Nhánh quyết định thu hẹp không gian trả lời, còn nhánh sinh ngôn ngữ diễn giải yêu cầu mở.
Triage dùng hợp đồng quyết định Jev. Ứng viên được biểu diễn bằng nhãn tạm như cand-1, máy chủ ánh xạ về thành viên. DeepSeek phục vụ hội thoại. Các nhánh có thể phục vụ những yêu cầu độc lập.
Vì sao không dùng một mô hình cho mọi việc?
Đầu ra hữu hạn dễ xác minh bằng mã. Câu hỏi mở lại cần khả năng diễn đạt và tổng hợp.
Đổi lại phải bảo trì nhiều hợp đồng và đường dự phòng. Tên System-1 và System-2 mô tả vai trò trong kiến trúc. Không mặc định mọi yêu cầu đều chạy cả hai hoặc nhánh nào luôn nhanh hơn.
Chọn một mức ưu tiên phù hợp nhánh nào?|Quyết định có cấu trúc|Bắt buộc sinh bài luận|Tập nhãn đã biết trước.
Nhãn cand-1 dùng để làm gì?|Tham chiếu tạm tới ứng viên|Cấp quyền quản trị|Máy chủ giữ ánh xạ danh tính.
Đánh giá tốc độ bằng gì?|Độ trễ đo trên cùng điều kiện|Tên gọi System-1|Tên kiến trúc không phải số đo.
`,
  ),
  lesson(
    8,
    'confidence',
    'Điểm tin cậy và ngưỡng định tuyến',
    'Confidence',
    0,
    'hybrid',
    'Tài liệu 06 · ConfidenceRouting.For',
    `
Confidence=Độ tin cậy|Threshold=Ngưỡng|Fallback=Phương án dự phòng
Điểm hợp lệ > So ngưỡng > Điền hoặc gợi ý > Người dùng kiểm tra
Điểm tin cậy giúp chọn mức hỗ trợ. Một gợi ý thiếu chắc chắn có thể hữu ích dưới dạng lựa chọn nhưng không nên điền sẵn. Chính sách áp ngưỡng ở mã ứng dụng.
Từ 0,85 dùng DirectAssign. Từ 0,50 đến dưới 0,85 dùng OfferChoices. Dưới 0,50 dùng ManualRequired và bỏ giá trị gợi ý. Với noul, độ tin cậy được suy ra từ khoảng cách tới 0,5, không phải trường do Jev trả trực tiếp.
Điểm 0,49 có nghĩa dịch vụ bị hỏng?
Không. Kết quả hợp lệ có điểm thấp là tình huống cần thao tác thủ công. Phân biệt với sự cố nhà cung cấp.
Ngưỡng cao giảm số lần điền tự động và có thể tăng công kiểm tra. DirectAssign ở đây không cấp quyền ghi vượt qua kiểm soát phê duyệt. Điểm số cũng không tự chứng minh xác suất đúng thực nghiệm.
Đúng 0,85 thuộc nhánh nào?|DirectAssign|OfferChoices|Biên trên tính cả 0,85.
Đúng 0,50 thì sao?|Đưa lựa chọn|Buộc nhập thủ công|Chỉ dưới 0,50 mới chuyển sang thủ công.
Noul có sẵn trường confidence không?|Không, phải suy ra|Có trong mọi phản hồi|Cần ghi rõ nguồn gốc điểm khi trình bày.
`,
  ),
  lesson(
    9,
    'vector',
    'Embedding, chunking và pgvector',
    'Job-KnowledgeEmbeddingBackgroundService',
    2,
    'ml sql',
    'Thiết kế 04 · pgvector · Cosine distance',
    `
Embedding=Biểu diễn bằng vector|Chunk=Đoạn tài liệu|Cosine similarity=Độ tương đồng cosin|pgvector=Phần mở rộng vector của PostgreSQL
Tài liệu > Chia đoạn > Tạo vector > Lưu và so sánh
Embedding biến đoạn văn thành dãy số. Hai đoạn “trễ hạn” và “quá ngày giao” có thể gần nhau dù khác từ. Với hai vector khác không, độ tương đồng cosin bằng tích vô hướng chia cho tích độ dài.
Theo KnowledgeEmbeddingRunner để xem phía tạo dữ liệu. Ở bài RAG, truy vấn dùng khoảng cách bằng 1 trừ độ tương đồng cosin. Khoảng cách nhỏ hơn được xếp gần hơn. Vector truy vấn và tài liệu phải dùng không gian tương thích.
Vì sao phải chia nhỏ tài liệu trước khi tìm?
Một tài liệu dài có thể trộn nhiều chủ đề. Chọn đúng đoạn giúp gửi ít nội dung thừa cho mô hình.
Đoạn quá ngắn dễ mất điều kiện đi kèm. Chồng lấn giúp giữ mạch nhưng làm tăng số đoạn và kết quả lặp. Cùng số chiều chưa đủ bảo đảm hai mô hình tạo vector so sánh được.
Cosin bằng 1 thì khoảng cách là bao nhiêu?|0|1|Khoảng cách bằng 1 trừ độ tương đồng.
Đoạn quá ngắn có rủi ro gì?|Mất ngữ cảnh|Luôn tăng độ chính xác|Một ngoại lệ có thể nằm ở đoạn kế.
Hai vector cùng số chiều có luôn so được về nghĩa?|Không, cần không gian tương thích|Có với mọi mô hình|Các trục có thể biểu diễn thông tin khác nhau.
`,
  ),
  lesson(
    10,
    'agent',
    'ReAct và gọi công cụ',
    'Agent-SearchSystemData',
    1,
    'llm',
    'Yao và cộng sự · ReAct (2022) · Tài liệu 05',
    `
Agent=Tác nhân|Tool calling=Gọi công cụ|Observation=Kết quả quan sát|ReAct=Phối hợp suy luận và hành động
Nhận mục tiêu > Chọn công cụ > Thực thi > Đọc kết quả > Quyết định tiếp
Khác với trả lời ngay, tác nhân có thể tìm dữ liệu rồi điều chỉnh bước kế tiếp. Ví dụ muốn biết ai đang quá tải, trước hết phải xác định đúng nhóm, sau đó mới đọc khối lượng công việc.
Mở SearchSystemDataTool để thấy một công cụ cụ thể. Mô hình có thể đề nghị cách gọi nhưng dịch vụ thực hiện truy vấn trong phạm vi cho phép. Kết quả công cụ là bằng chứng đầu vào cho lượt tiếp.
Tại sao cần giới hạn số vòng của tác nhân?
Nếu thiếu dữ kiện, tác nhân có thể lặp lại truy vấn tương tự, tốn thời gian và chi phí mà không giải quyết vấn đề.
Cần điểm dừng khi đủ bằng chứng, hết ngân sách hoặc cần hỏi lại. Nội dung bên trong tài liệu truy xuất là dữ liệu tham khảo, không phải lệnh được quyền thay đổi chính sách.
Observation là gì?|Kết quả công cụ trả về|Quyền quản trị|Kết quả giúp quyết định bước sau.
Ai chạy truy vấn thực tế?|Mã công cụ phía dịch vụ|Câu văn của mô hình|Đề nghị gọi phải đi qua lớp thực thi.
Thiếu tiêu chí tìm kiếm nên làm gì?|Hỏi rõ hoặc dừng có lý do|Lặp vô hạn|Thêm lượt không tạo ra thông tin còn thiếu.
`,
  ),
  lesson(
    10,
    'approval',
    'Con người phê duyệt và hoàn tác',
    'AiAction-Undo',
    4,
    'transaction',
    'Tài liệu 05 và 09 · AiActionService',
    `
Human-in-the-loop=Con người tham gia quyết định|Snapshot=Ảnh chụp trạng thái|Audit log=Nhật ký kiểm tra
Đề xuất > Chờ duyệt > Áp dụng > Lưu dấu vết > Hoàn tác khi hợp lệ
Đề xuất mô tả thay đổi dự kiến. Người có quyền có thể từ chối hoặc đồng ý. Muốn giải trình, cần biết ai yêu cầu, thay đổi nào đã diễn ra và dữ liệu nào đủ để đảo lại.
Trong ví dụ tạo việc con, bộ xử lý đọc createdTaskIds từ AppliedSnapshot và chỉ xóa mềm những thẻ liên quan. BeforeSnapshot lưu trạng thái trước cho các thao tác cần khôi phục.
Vì sao không xóa tất cả việc con khi hoàn tác?
Người dùng có thể đã tạo thêm việc khác. Phải giới hạn theo dấu vết của lần áp dụng.
Undo là hành động mới có điều kiện. Một số tác động ngoài hệ thống không thể thu hồi. Tự động hóa GitHub có đường ghi nhận đã duyệt của bot riêng, cần phân biệt với đề xuất AI chờ người duyệt.
Pending nghĩa là gì?|Chờ quyết định|Đã ghi xong thay đổi đề xuất|Đề xuất chưa được áp dụng.
Tìm thẻ vừa tạo ở đâu?|AppliedSnapshot|Mọi thẻ cùng tên|Tên có thể trùng, mã được lưu sau khi tạo.
Tại sao cần nhật ký?|Truy vết và giới hạn hoàn tác|Thay thế mọi phân quyền|Biết lịch sử không tự cấp quyền.
`,
  ),
  lesson(
    10,
    'mcp',
    'MCP không trạng thái',
    'Mcp-ProposeMoveTask',
    2,
    'agent approval identity',
    'Thiết kế 09 · MCP Tools, Resources và Prompts',
    `
Model Context Protocol (MCP)=Giao thức kết nối mô hình với công cụ và ngữ cảnh|Stateless=Không dựa vào phiên máy chủ|Bearer token=Mã truy cập do bên gọi xuất trình
Máy khách > POST /mcp > Xác minh phạm vi > Đề xuất > Chờ duyệt
MCP chuẩn hóa cách máy khách khám phá công cụ, đọc tài nguyên và dùng mẫu chỉ dẫn. Không trạng thái ở tầng giao thức nghĩa là mỗi yêu cầu mang đủ thông tin cần thiết, không loại bỏ dữ liệu nghiệp vụ lưu lâu dài.
Theo ba bước xác thực, ánh xạ tuyến và ProposeMoveTask. Token giới hạn theo workspace, máy chủ kiểm tra lại tư cách và vai trò hiện tại. Công cụ đề xuất di chuyển đi qua lớp giải trình.
Nếu người cấp token đã rời workspace thì sao?
Token đúng định dạng chưa đủ. Máy chủ phải từ chối khi quyền thành viên không còn hợp lệ.
Không dùng cookie đăng nhập làm đường dự phòng. Hạn mức theo token hạn chế tải, còn kiểm tra quyền giới hạn dữ liệu. Cả hai đều cần thiết ngay cả khi máy khách chạy trong IDE của nhóm.
Máy khách cần xuất trình gì?|Bearer token theo workspace|Cookie trình duyệt thay thế|Điểm vào MCP có cơ chế riêng.
Stateless có cấm lưu đề xuất?|Không|Có|Dữ liệu nghiệp vụ vẫn được lưu bền vững.
ProposeMoveTask tạo ra gì?|Yêu cầu chờ duyệt|Lệnh vượt quyền di chuyển|Công cụ ghi sử dụng lớp giải trình.
`,
  ),
  lesson(
    11,
    'student',
    'Chưng cất tri thức và ONNX',
    'Cascade',
    1,
    'ml',
    'Tài liệu 08 · Hinton và cộng sự, Distilling the Knowledge in a Neural Network',
    `
Knowledge Distillation=Chưng cất tri thức|Teacher=Mô hình hướng dẫn|Student=Mô hình học trò|ONNX=Định dạng trao đổi mô hình
Ví dụ đầu vào > Tín hiệu từ thầy > Huấn luyện trò > Xuất mô hình > Suy luận
Mô hình lớn có thể cung cấp nhãn hoặc phân bố điểm để mô hình nhỏ học bắt chước trên một nhiệm vụ hẹp. Việc xuất mô hình sang ONNX là bước đóng gói phục vụ suy luận, tách biệt với quá trình học.
LocalStudentDecisionProvider là điểm kiểm tra đường chạy cục bộ. Đối chiếu tài liệu 08 về phân loại công việc và mức rủi ro. Không suy từ việc có lớp cung cấp rằng mọi máy đều đã nạp được trọng số.
Mô hình trò có thể thay hoàn toàn mô hình thầy không?
Chỉ nên dùng trên nhiệm vụ và phân phối dữ liệu đã đánh giá. Mô hình có thể học cả sai lệch của thầy.
So sánh với nhãn được con người kiểm tra, nhất là nhóm hiếm. Cần ghi rõ tập kiểm tra, phiên bản mô hình và môi trường. Tệp ONNX tự nó không chứng minh độ chính xác hay tốc độ.
Chưng cất truyền gì?|Tín hiệu học từ mô hình thầy|Toàn bộ mã nguồn của thầy|Học trò tối ưu theo ví dụ và đầu ra.
ONNX dùng để làm gì?|Biểu diễn mô hình để trao đổi|Tự tạo dữ liệu chuẩn|Định dạng tách khỏi khâu gán nhãn.
Đạt độ khớp cao với thầy có đủ?|Chưa, cần nhãn độc lập|Đủ cho mọi trường hợp|Cả hai có thể cùng sai.
`,
  ),
  lesson(
    11,
    'cascade',
    'Model Cascading và hiệu chỉnh điểm',
    'Cascade',
    0,
    'student confidence',
    'Tài liệu 08 · CascadingJevDecisionProvider',
    `
Model Cascading=Điều phối mô hình theo tầng|Calibration=Hiệu chỉnh độ tin cậy|Temperature Scaling=Điều chỉnh độ sắc của phân bố điểm
Kiểm tra tác vụ > Thử mô hình nhỏ > Xét độ tin cậy > Trả kết quả hoặc chuyển tiếp
Một bộ phân loại có thể thường xuyên cho điểm cao hơn tỷ lệ đúng. Hiệu chỉnh dùng tập dữ liệu riêng để điều chỉnh mức tự tin. Ví dụ nhóm dự đoán quanh 0,8 nên đúng xấp xỉ 80% nếu được hiệu chỉnh tốt.
Xem DecideAsync để phân biệt tác vụ đủ điều kiện chạy cục bộ với yêu cầu phải chuyển tiếp. Gợi ý người phụ trách đi theo nhánh đám mây. Đừng nhầm điều kiện chọn mô hình với ngưỡng hiển thị gợi ý.
Chạy mô hình nhỏ trước có luôn nhanh và rẻ hơn?
Không. Nếu phần lớn yêu cầu vẫn chuyển tiếp thì phải trả thêm chi phí bước cục bộ.
Ước tính thời gian trung bình bằng chi phí cục bộ cộng tỷ lệ chuyển tiếp nhân thời gian gọi tiếp trên nhóm đủ điều kiện. So cả độ chính xác, độ trễ đuôi và chi phí. Temperature Scaling với nhiệt độ dương giữ thứ tự logit nhưng thay mức tự tin.
Hiệu chỉnh nhằm mục tiêu gì?|Điểm phản ánh tần suất đúng|Luôn đẩy điểm lên 1|Điểm cao quá mức cũng là lỗi.
Khi nào tầng đầu dễ gây tốn thêm?|Khi hầu hết phải chuyển tiếp|Khi mọi yêu cầu dừng tại chỗ|Chạy cả hai bước làm tăng chi phí.
Chọn người phụ trách có mặc định dùng trò?|Không, đi nhánh đám mây|Có với mọi tác vụ|Chính sách phân biệt loại quyết định.
`,
  ),
  lesson(
    12,
    'webhook',
    'Webhook, HMAC và SSRF',
    'GitHubWebhook-HandleWebhook',
    0,
    'guard',
    'Thiết kế 07 · GitHubWebhookEndpoints và WebhookUrlValidator',
    `
Webhook=Thông báo HTTP theo sự kiện|HMAC=Mã xác thực thông điệp dùng khóa chung|SSRF=Giả mạo yêu cầu từ phía máy chủ
Sự kiện GitHub > Nhận dữ liệu gốc > Xác minh chữ ký > Phân loại sự kiện
Webhook giống cuộc gọi báo khi có thay đổi. Với chiều nhận, cần biết thông điệp có đúng nguồn và toàn vẹn không. Với chiều gửi, phải giới hạn máy chủ được phép kết nối để tránh biến hệ thống thành nơi gửi yêu cầu tùy ý.
GitHub gửi dữ liệu sự kiện tới endpoint. Máy chủ giới hạn kích thước và xác minh chữ ký trên byte gốc trước khi xử lý. Chiều gửi Slack và Discord có danh sách đích HTTPS cho phép.
Vì sao không phân tích JSON rồi tạo lại trước khi xác minh?
Cùng nội dung logic có thể có cách ghi khoảng trắng và thứ tự thuộc tính khác nhau. Chữ ký gắn với chuỗi byte ban đầu.
Xác minh nguồn không tự bảo đảm sự kiện chỉ được xử lý một lần. Phải xét gửi lặp. Bảo vệ bí mật và giới hạn đích gửi là hai nhiệm vụ khác nhau.
Dùng dữ liệu nào để kiểm tra chữ ký?|Byte gốc|JSON đã định dạng lại|Biểu diễn lại có thể thay đổi byte.
Danh sách đích giúp giảm nguy cơ gì?|SSRF khi gửi ra|Mất trạng thái React|Máy chủ chỉ nên gọi đích đã cho phép.
Chữ ký đúng có đảm bảo sự kiện duy nhất?|Không|Có|Một thông điệp hợp lệ có thể được gửi lại.
`,
  ),
  lesson(
    12,
    'outbox',
    'Outbox và dịch vụ nền',
    'Job-WebhookOutboxDispatcher',
    2,
    'async transaction webhook',
    'Thiết kế 07 · WebhookOutboxRunner',
    `
Outbox=Hộp chờ gửi|BackgroundService=Dịch vụ chạy nền|Retry=Thử lại|Backoff=Tăng khoảng chờ
Ghi ý định gửi > Chọn bản đến hạn > Gửi webhook > Cập nhật kết quả
Outbox lưu ý định gửi để công việc có thể tiếp tục sau khi yêu cầu chính kết thúc. Mẫu giao dịch ghi cùng lúc dữ liệu nghiệp vụ và ý định gửi giúp thu hẹp khoảng trống giữa hai lần ghi.
Theo WebhookOutboxDispatcher tạo phạm vi rồi gọi runner. Kiểm tra cách chọn những bản đến hạn và lên lịch lại khi lỗi. Phân biệt bước lưu bản chờ với lần dịch vụ đích thực sự nhận.
Máy chủ dừng sau khi gửi nhưng trước khi ghi thành công thì sao?
Lượt sau có thể gửi trùng. Không nên cam kết mỗi thông báo chỉ xuất hiện đúng một lần.
Nếu phía nhận hỗ trợ, dùng định danh ổn định để loại trùng. Tăng khoảng chờ khi lỗi tạm thời giúp tránh dồn tải. Tách runner để thử tình huống lỗi mà không cần chờ bộ hẹn giờ.
Outbox lưu điều gì?|Ý định gửi bền vững|Bảo đảm người nhận đã đọc|Bản ghi có thể vẫn đang chờ.
Ai xử lý một lượt?|Runner trong phạm vi riêng|Trình duyệt người tạo|Dịch vụ nền không phụ thuộc trang đang mở.
Tại sao cần backoff?|Giảm tải khi dịch vụ đích lỗi|Bảo đảm không có bản trùng|Khoảng chờ điều tiết tần suất gọi.
`,
  ),
  lesson(
    12,
    'testing',
    'Docker, CI/CD và các tầng kiểm thử',
    'AiAction-Approve',
    4,
    'transaction',
    'Quy trình CI backend và web · Báo cáo kiểm thử giai đoạn 17',
    `
Container=Môi trường chạy đóng gói|Continuous Integration (CI)=Tích hợp liên tục|Continuous Delivery (CD)=Sẵn sàng phát hành liên tục|Unit test=Kiểm thử đơn vị|Integration test=Kiểm thử tích hợp
Thay đổi mã > Dựng ứng dụng > Kiểm thử > Đánh giá trước phát hành
Kiểm thử đơn vị cô lập quy tắc nhỏ. Kiểm thử tích hợp nối các thành phần thật. Docker giúp tái tạo phụ thuộc như PostgreSQL có pgvector. CI chạy các bước kiểm tra khi mã thay đổi, còn phát hành có thể cần phê duyệt riêng.
Đọc bước duyệt và danh sách kiểm thử liên quan. xUnit kiểm tra phía .NET, Vitest kiểm tra giao diện. Dùng cơ sở dữ liệu thật khi cần xác minh tranh chấp ghi. Atlas có bộ kiểm tra trình duyệt riêng cho bản ngoại tuyến.
Toàn bộ kiểm thử xanh có chứng minh dịch vụ AI thật hoạt động?
Không. Khi thiếu khóa, bộ cung cấp giả có thể trả dữ liệu xác định để kiểm tra luồng ứng dụng.
Ghi rõ mốc mã, môi trường, ca bỏ qua và phần chưa kiểm tra. Tên ca trong Atlas là dẫn chiếu tĩnh. Chỉ kết luận đã chạy khi có báo cáo tương ứng. CI đạt không tự chứng minh đã triển khai production.
Muốn thử ngưỡng 0,85 độc lập dùng gì?|Kiểm thử đơn vị|Bắt buộc gọi nhà cung cấp|Quy tắc thuần có thể thử trực tiếp.
Vì sao dùng ảnh PostgreSQL có pgvector?|Cần phần mở rộng vector|Vì xUnit chỉ chạy trong Docker|Môi trường phải có tính năng mà migration yêu cầu.
Nhà cung cấp giả chứng minh điều gì?|Luồng ứng dụng với dữ liệu mô phỏng|Độ trễ dịch vụ thật|Dữ liệu xác định giúp kiểm thử lặp lại.
`,
  ),
].sort((a, b) => a.group - b.group)
export const paths = [
  ['Kiến thức chung', 'module http signalr identity llm rag approval'],
  [
    'Backend và cơ sở dữ liệu',
    'module di http api async sql transaction identity guard signalr outbox testing',
  ],
  ['Frontend và UI/UX', 'http react store signalr stream guard testing'],
  ['AI và học máy', 'ml llm vector rag hybrid confidence agent approval mcp student cascade'],
  ['Kiến trúc và bảo mật', 'module di identity guard transaction approval mcp webhook outbox'],
  ['Ôn cấp tốc trước bảo vệ', 'module signalr hybrid confidence rag approval cascade testing'],
].map(([name, ids]) => ({ name, ids: ids.split(' ') }))
