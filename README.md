# Financier

Ứng dụng quản lý tài chính cá nhân phục vụ môn học về an toàn, bảo mật trong phát triển phần mềm di động. Dự án sử dụng **Kotlin / Jetpack Compose**, API **TypeScript / Fastify**, **PostgreSQL** và trợ lý **Gemini** tùy chọn. **Không sử dụng Firebase.**

Ứng dụng đã được chạy thành công bằng START-LOCAL trên Windows, gồm PostgreSQL, API, SMTP và APK Android bản debug. Các luồng email thông báo đã được triển khai và kiểm thử với hộp thư local. Điền cấu hình Gmail/Gemini không tự chứng minh kết nối thực tế đã hoạt động. Xem tiến độ và bằng chứng kiểm tra trong `.claude/plans/financier.plan.md`.

## Chạy nhanh trên Windows

**Nhấp đúp `START-LOCAL.cmd` tại thư mục gốc dự án.** Giữ cửa sổ này mở khi sử dụng ứng dụng. Công cụ chuẩn bị dịch vụ local, mở hộp thư thử nghiệm nếu dùng SMTP local, build ứng dụng Android, khởi động máy ảo có sẵn nếu chưa kết nối điện thoại, rồi cài và mở Financier.

Máy cần có Node.js 20.19 trở lên, npm, Android SDK và môi trường Java phù hợp. Có thể cài Android Studio để quản lý SDK, JDK và máy ảo. Tạo trước thiết bị ảo hoặc kết nối điện thoại đã bật USB debugging. Lần chạy đầu cần Internet để tải PostgreSQL portable và thư viện Gradle còn thiếu. Những lần chạy sau giữ lại database và cấu hình riêng.

START-LOCAL thực hiện các bước sau:

1. Tạo `server/.env` và `.local/settings.json` với thông tin xác thực ngẫu nhiên, ổn định giữa các lần chạy, chỉ khi file chưa tồn tại. Giữ nguyên cấu hình đã có.
2. Tải PostgreSQL 17.12 cho Windows từ EDB và kiểm tra SHA-256 theo giá trị EDB công bố. Không cần cài dịch vụ database của Windows. Có thể dùng bộ PostgreSQL đã có hoặc chỉ định thư mục chứa công cụ bằng `FINANCIER_PG_BIN`.
3. Tạo cụm database **riêng** trong `.local/postgres/data`, chỉ lắng nghe tại `127.0.0.1:55432`, cùng database và tài khoản ứng dụng `financier` có quyền hạn chế. Không dùng thư mục dữ liệu PostgreSQL của dự án khác.
4. Áp dụng cấu trúc database đầu tiên và lưu mã kiểm tra của migration. Không tự xóa database, đặt lại dữ liệu hoặc thay thế migration đã áp dụng.
5. Nếu cấu hình dùng SMTP local, chạy bộ nhận thư tại `127.0.0.1:1025` và mở **http://127.0.0.1:8025**. OTP và email thông báo chỉ xuất hiện trên máy, không gửi ra Internet. Thư được giữ tối đa 10 phút trong bộ nhớ và mất khi dịch vụ dừng. Chế độ này không cần Gmail hay dịch vụ email trả phí.
6. Build API và đợi `/ready` xác nhận cấu trúc database cùng kết nối SMTP hoạt động. Công cụ chạy local yêu cầu `HOST=127.0.0.1` và `PORT=3000`.
7. Tìm Android SDK, ưu tiên Java đi kèm Android Studio nếu có, build/cài APK debug, thiết lập `adb reverse` và mở ứng dụng. Nếu có nhiều thiết bị, chọn bằng `FINANCIER_ANDROID_SERIAL`.

**Không xóa `.local` để sửa lỗi:** thư mục này chứa database và thông tin xác thực riêng. `.local` và `.env` không được đưa lên Git hoặc vào bản nộp công khai. Khi chuyển dữ liệu hiện có sang máy khác, cần sao lưu riêng hai phần này theo cách bảo mật; không đưa database đang chạy vào Git.

Nhấn **Ctrl+C** trong cửa sổ chạy để dừng các dịch vụ do công cụ khởi động; dữ liệu database vẫn được giữ. Nếu API đã chạy nhưng bước Android lỗi, dùng `RUN-ANDROID.cmd` để thử lại riêng bước đó. Để chỉ chạy phần máy chủ:

```powershell
.\START-LOCAL.cmd --server-only
```

### Dữ liệu máy ảo đã chuyển sang ổ khác

Nếu có `.local/android-storage.json`, công cụ chạy Android ưu tiên `avdHome` trong cấu hình này thay cho giá trị `ANDROID_AVD_HOME` cũ. Có thể chỉ định rõ thư mục bằng `FINANCIER_AVD_HOME`. Đường dẫn SDK và ảnh hệ thống Android được quản lý riêng.

Bộ công cụ di chuyển sao chép thiết bị ảo hiện có vào `.local/android-avd` và kiểm tra SHA-256 từng file. `FINISH-MOVE-AVD.cmd` thực hiện bước hoàn tất trong phiên Windows của người dùng: kiểm tra hai bản sao, xác nhận máy ảo không chạy, cập nhật biến môi trường và file chỉ mục, rồi chỉ xóa thư mục `.avd` cũ đã được đối chiếu. Công cụ không xóa toàn bộ `.android`, khóa ADB, khóa ký hay dữ liệu PostgreSQL.

Chỉ chạy bước hoàn tất khi đang có quy trình di chuyển dở dang. Trạng thái chưa hoàn tất sẽ chặn khởi động Android để tránh thay đổi các file cần kiểm tra. Lần khởi động đầu tại vị trí mới bỏ qua ảnh chụp RAM cũ nhưng giữ dữ liệu đĩa và ứng dụng; những lần sau có thể dùng ảnh chụp mới. Khởi động lại Android Studio để nhận biến môi trường mới.

Thông tin kiểm tra nằm trong `.local/android-avd-migration.json`; không xóa file này hoặc các bản sao khi còn đang di chuyển. Chạy lại bước hoàn tất sau khi đã thành công không xóa dữ liệu lần thứ hai. Thư mục máy ảo có dung lượng lớn, chứa dữ liệu riêng và được loại khỏi Git giống database local.

### Cấu hình Gemini

Điền **cả hai** giá trị vào `server/.env`, lưu rồi khởi động lại START-LOCAL:

```dotenv
GEMINI_API_KEY=YOUR_GEMINI_API_KEY
GEMINI_MODEL=YOUR_AVAILABLE_MODEL_ID
```

Thay giá trị mẫu bằng API key riêng và mã model tài khoản của bạn được phép gọi. Không dùng tên hiển thị có dấu cách thay cho mã model. API key do chủ tài khoản tạo; công cụ chạy local không tự tạo được. Chỉ lưu key phía máy chủ, không đưa vào APK hay Git. Khi chưa cấu hình Gemini, các màn hình quản lý tài chính khác vẫn sử dụng được; trợ lý sẽ báo chưa sẵn sàng.

### Gửi email qua Gmail thật

Sau khi chủ tài khoản bật Xác minh 2 bước và tạo App Password dành cho Financier, chạy `SETUP-GMAIL.cmd`. Địa chỉ gửi nằm trong file riêng `.local/gmail-setup.json`, trường `sender`; khi thiết lập trên máy mới, cần chuẩn bị thông tin này cho tài khoản gửi của mình. Công cụ hỏi App Password bằng ô nhập ẩn, kiểm tra xác thực SMTP mà không gửi thư thử, rồi chỉ cập nhật các trường SMTP trong `.env` nếu thành công. Các cấu hình khác được giữ nguyên; công cụ từ chối ghi nếu phát hiện `.env` bị thay đổi đồng thời.

Khởi động lại START-LOCAL để chuyển từ hộp thư local sang Gmail SMTP. Không nhập mật khẩu Google chính thay cho App Password và không gửi mật khẩu vào chat. Việc xác minh tài khoản Google phải do chủ tài khoản hoàn tất.

OTP, email đăng nhập và cảnh báo ngân sách dùng chung cấu hình SMTP. Địa chỉ nhận lấy từ email đã đăng ký trong dữ liệu người dùng:

- Mỗi lần đăng nhập thành công bằng email/mật khẩu tạo một email thông báo. Mở khóa sinh trắc học dùng lại phiên đăng nhập nên không tạo email đăng nhập mới.
- Mỗi lần thay đổi dữ liệu tài chính, máy chủ kiểm tra chi tiêu tháng hiện tại theo từng loại tiền. Khi chi tiêu **lớn hơn** hạn mức, tạo một cảnh báo cho mỗi người dùng/tháng/loại tiền, kể cả khi vừa đặt hạn mức thấp hơn số tiền đã chi.
- Sửa/xóa giao dịch hoặc thay đổi hạn mức không đặt lại dấu đã cảnh báo. VND và USD được xét độc lập.

Email thông báo được lưu vào tài liệu người dùng trong PostgreSQL cùng thao tác tạo ra thông báo, gửi ngoài khóa cập nhật dữ liệu và tự thử lại với thời gian chờ tăng dần khi API còn chạy. Khởi động lại vẫn giữ thư chờ gửi và dấu chống lặp; tài khoản cũ không cần migration bổ sung. Lỗi gửi thông báo không làm thất bại đăng nhập hoặc lưu giao dịch. Riêng OTP vẫn phải gửi thành công trước khi chấp nhận yêu cầu xác minh.

Cơ chế giữ quyền xử lý có thời hạn ngăn nhiều bộ gửi cùng lấy một sự kiện. Tuy nhiên, nếu tiến trình dừng sau khi SMTP nhận thư nhưng trước khi database ghi nhận hoàn tất, thư có thể được gửi lại. Message-ID ổn định hỗ trợ đối chiếu, không bảo đảm gửi đúng một lần trong mọi tình huống.

Để demo bằng hộp thư local, đăng nhập rồi mở **http://127.0.0.1:8025** để xem email đăng nhập. Đặt ngân sách tháng hiện tại và thêm khoản chi vượt mức để xem cảnh báo; thêm khoản chi tiếp theo không được tạo cảnh báo thứ hai cho cùng tháng/loại tiền. Khi đã chuyển thành công sang Gmail, kiểm tra các thư này trong hộp thư thật của người nhận.

Nguồn PostgreSQL portable: [bộ cài EDB](https://www.enterprisedb.com/download-postgresql-binaries), [SHA-256 chính thức của bản dùng trong dự án](https://get.enterprisedb.com/postgresql/postgresql-17.12-2-windows-x64-binaries.zip.sha256).

## Cấu trúc dự án

- `android/`: ứng dụng Android Studio, package `com.financier.app`, yêu cầu Android 8/API 26 trở lên.
- `server/src/`: API, xác thực, tính toán tài chính, gửi thông báo và kết nối PostgreSQL.
- `server/migrations/001_initial.sql`: cấu trúc database đầu tiên dành riêng cho Financier.
- `server/test/`: kiểm thử tính toán, HTTP, bảo mật, cấu hình và email; dùng kho dữ liệu trong bộ nhớ khi kiểm thử API.
- `scripts/`: các công cụ chuẩn bị môi trường và chạy local.
- `.claude/plans/financier.plan.md`: yêu cầu, quyết định kỹ thuật, tiến độ và bằng chứng kiểm tra.

## Thiết lập thủ công

Đây là phương án thay thế START-LOCAL; không cần làm lại nếu công cụ tự động đã tạo và chạy môi trường local.

### 1. Database

Nếu tự quản lý PostgreSQL, dùng phiên `psql` có quyền quản trị để tạo tài khoản và database **mới, dành riêng cho dự án**. Ví dụ:

```sql
CREATE ROLE financier LOGIN;
\password financier
CREATE DATABASE financier OWNER financier;
```

Đặt mật khẩu khi được hỏi. Tại thư mục gốc dự án, chạy migration trên database vừa tạo:

```powershell
psql -h 127.0.0.1 -U financier -d financier -f server/migrations/001_initial.sql
```

Lệnh mẫu dùng cổng mặc định của PostgreSQL; nếu kết nối cụm do START-LOCAL quản lý thì dùng cổng `55432`. Nếu `psql` chưa nằm trong PATH, dùng đường dẫn đầy đủ tới `bin/psql.exe`. Không áp dụng migration vào database của ứng dụng khác.

Database dùng bảng `financier_users`, email duy nhất và cột JSONB `payload` chứa tài liệu người dùng. Tài khoản tiền, giao dịch và ngân sách hiện nằm trong `payload.finance`, chưa tách thành các bảng riêng. Cập nhật tài chính được tuần tự hóa bằng giao dịch và khóa PostgreSQL. Đây là thiết kế đơn giản hóa cho phạm vi môn học, không phải mô hình cho dịch vụ tài chính có quy mô không giới hạn.

### 2. API và email OTP

Yêu cầu Node.js 20.19 trở lên và npm. Nếu **chưa có** `server/.env`, sao chép file mẫu tại thư mục gốc:

```powershell
Copy-Item server/.env.example server/.env
```

Không ghi đè file `.env` đang dùng. Điền cấu hình trên máy:

- `DATABASE_URL`: chuỗi kết nối database riêng. Mã hóa URL các ký tự đặc biệt trong mật khẩu.
- `OTP_SECRET`: chuỗi ngẫu nhiên ổn định, tối thiểu 32 ký tự; không chia sẻ hoặc commit.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_FROM`: dịch vụ SMTP đang hoạt động. Điền `SMTP_USER` và `SMTP_PASSWORD` nếu cần xác thực. Cổng 465 dùng TLS trực tiếp; SMTP từ xa qua cổng khác yêu cầu STARTTLS.
- Khi tự chạy API, cần chạy bộ nhận thư local hoặc cung cấp SMTP thực. START-LOCAL có sẵn hộp thư thử nghiệm; chạy riêng `npm run dev` không tự khởi động hộp thư đó.
- `GEMINI_API_KEY`, `GEMINI_MODEL`: điền cả hai để bật trợ lý AI.

Có thể tạo giá trị ngẫu nhiên cho OTP_SECRET bằng lệnh dưới đây. Giữ riêng kết quả:

```powershell
node -e "process.stdout.write(require('node:crypto').randomBytes(32).toString('hex'))"
```

Sau đó chạy API:

```powershell
cd server
npm install
npm run build
npm test
npm run dev
```

Mặc định API nghe tại `127.0.0.1:3000`. `/health` thành công chỉ chứng minh tiến trình HTTP đang chạy; dùng `/ready` để kiểm tra database/SMTP. Nếu gửi OTP thất bại, đăng ký không được giả lập thành công. Không có OTP cố định hoặc cơ chế bỏ qua xác minh khi phát triển.

### 3. Android

1. Mở thư mục **`android`** trong Android Studio và cho phép Gradle Sync tải thư viện.
2. Giữ cấu hình Gradle của dự án; Gradle daemon dùng JDK 25. Dự án cấu hình Android SDK 37.
3. Kết nối điện thoại đã bật USB debugging hoặc khởi động Android Emulator.
4. Khi API chạy trên cùng máy tính, thiết lập đường hầm:

```powershell
adb reverse tcp:3000 tcp:3000
```

Nếu `adb` chưa nằm trong PATH, dùng `<Android SDK>/platform-tools/adb.exe`. Nếu có nhiều thiết bị, dùng `adb -s <device-id> reverse tcp:3000 tcp:3000`.

5. Chạy cấu hình `app` trong Android Studio. Bản debug gọi `http://127.0.0.1:3000` qua đường hầm này. HTTP không mã hóa chỉ được cho phép với loopback trong cấu hình debug.
6. Đăng ký, nhận OTP, xác minh rồi đăng nhập. Thêm tài khoản tiền trong Cài đặt trước khi tạo giao dịch. Ứng dụng không tự thêm dữ liệu tài chính mẫu.

Các lệnh kiểm tra, chạy từ thư mục `android/`:

```powershell
.\gradlew.bat :app:assembleDebug :app:testDebugUnitTest :app:lintDebug
.\gradlew.bat :app:connectedDebugAndroidTest
```

Lệnh thứ hai cần điện thoại hoặc máy ảo đang kết nối. APK debug sau khi build thành công nằm tại `android/app/build/outputs/apk/debug/app-debug.apk`.

### 4. Bản release

API cho bản release phải dùng HTTPS hợp lệ. Chỉ định địa chỉ của mình khi build:

```powershell
.\gradlew.bat :app:assembleRelease -PfinancierApiUrl=https://your-api.example
```

Địa chỉ mặc định `api.example.invalid` chỉ là giá trị thay thế, không dùng để kết nối thật. R8 tối ưu và làm rối cả mã ứng dụng lẫn thư viện. Dự án không dùng DTO ứng dụng được tuần tự hóa qua reflection nên không cần giữ nguyên toàn bộ lớp theo cách đó.

Cần kiểm tra APK release đã ký trên thiết bị, gồm kết nối mạng và sinh trắc học; bản debug hoạt động không đủ chứng minh bản R8 hoạt động. Dự án không tự tạo hoặc lưu khóa ký. Hosting HTTPS, chứng chỉ, ký và triển khai không nằm trong thiết lập local này.

## Chức năng và phạm vi hoạt động

- Giao diện Anh/Việt, chế độ tối, sổ tài chính VND và USD độc lập. Mỗi tài khoản tiền có một loại tiền cố định. USD dùng dấu chấm thập phân và tối đa hai chữ số sau dấu chấm; VND dùng số nguyên. Không tự quy đổi hoặc cộng chung các loại tiền.
- Mười hai danh mục: Ăn uống, Di chuyển, Mua sắm, Nhà ở, Hóa đơn, Sức khỏe, Giáo dục, Giải trí, Du lịch, Khác, Lương và Thưởng. Lương/Thưởng là thu nhập; các danh mục còn lại là chi tiêu.
- Số dư ban đầu không âm; các giao dịch có thể làm số dư hiện tại âm. Số tiền giao dịch phải dương, ngày phải hợp lệ và không ở tương lai. Chưa có luồng giao dịch định kỳ hoặc chuyển tiền giữa tài khoản.
- Thêm/sửa/xóa giao dịch; tìm theo ghi chú/danh mục; lọc tài khoản và khoảng ngày bao gồm hai đầu. Để lọc tháng, chọn ngày đầu và cuối tháng.
- Dashboard cập nhật sau thao tác thành công, khi làm mới và mỗi 30 giây lúc ứng dụng đang mở khóa. Đây là lấy dữ liệu định kỳ, không dùng WebSocket.
- Ngân sách tháng áp dụng cho tổng chi tiêu của loại tiền đó. Dự báo tuyến tính = chi tiêu từ đầu tháng / số ngày đã qua × số ngày trong tháng; đây là ước tính, không phải dự báo AI hay cam kết số dư.
- Cảnh báo luôn có trong màn hình Ngân sách. Thông báo Android là tùy chọn; từ chối quyền không chặn chức năng ngân sách. Ứng dụng kiểm tra thông báo khi làm mới/thay đổi dữ liệu lúc đang chạy; chưa có dịch vụ push nền.
- Báo cáo theo tuần/tháng/năm, biểu đồ cột thu/chi và biểu đồ tròn dạng vành khuyên theo danh mục. CSV xuất giao dịch đã lọc, đặt ô trong dấu ngoặc kép, có UTF-8 BOM và vô hiệu hóa nội dung dễ bị bảng tính diễn giải thành công thức. PDF chứa tổng hợp và các dòng giao dịch phân trang; ghi chú dài được rút gọn.
- Xuất file dùng trình chọn tài liệu của hệ thống, không cần quyền truy cập toàn bộ bộ nhớ. File xuất nằm ngoài bộ nhớ ứng dụng và không được Financier mã hóa. Mở trình chọn file làm ứng dụng khóa; tác vụ xuất đã chọn vẫn có thể hoàn tất. Đăng nhập hoặc mở khóa sinh trắc học để tiếp tục. Nếu tiến trình bị hệ thống kết thúc lúc chọn file, cần thử xuất lại sau đăng nhập.
- Sau khi người dùng đồng ý, Gemini nhận dữ liệu tài chính tổng hợp của loại tiền đã chọn cùng câu hỏi. Ngữ cảnh không chứa email, tên tài khoản tiền hay ghi chú giao dịch gốc. Câu hỏi được gửi đúng như đã nhập. AI có thể trả lời sai và không tự thực hiện giao dịch.
- Giới hạn phiên bản môn học: tối đa 30 tài khoản tiền và 5.000 giao dịch mỗi người dùng; mỗi giá trị tiền không quá 1.000.000.000.000 đơn vị nhỏ nhất. Phép tính dùng số nguyên trong phạm vi an toàn của JavaScript. VND tính bằng đồng, USD tính bằng cent.

## Các cơ chế bảo mật

1. **Mật khẩu:** băm bằng Argon2id với salt ngẫu nhiên, không lưu mật khẩu trên điện thoại. Sai năm lần sẽ tạm khóa đăng nhập 15 phút; API cũng giới hạn tần suất yêu cầu theo IP.
2. **OTP:** sáu chữ số ngẫu nhiên bằng bộ sinh an toàn, hiệu lực 10 phút, tối đa năm lần đoán, dùng một lần và chờ 60 giây trước khi gửi lại. Chỉ lưu bản HMAC; khóa bí mật nằm trong môi trường máy chủ. OTP đăng ký xác minh email, OTP quên mật khẩu phục hồi truy cập. Các luồng này **không đồng nghĩa đã có xác thực hai yếu tố ở mỗi lần đăng nhập**.
3. **Phiên đăng nhập:** bearer token ngẫu nhiên 256 bit, hiệu lực bảy ngày, database chỉ lưu SHA-256 của token; tối đa năm phiên đang hoạt động. Đăng xuất thu hồi token hiện tại khi máy chủ liên lạc được; đổi mật khẩu qua OTP thu hồi mọi phiên. Android vẫn xóa thông tin phiên local nếu yêu cầu đăng xuất tới máy chủ thất bại.
4. **Phân quyền dữ liệu:** danh tính lấy từ phiên đã xác minh, không nhận user ID do client tự khai. ID tài khoản tiền/giao dịch phải thuộc người đang đăng nhập. Các giá trị SQL được truyền bằng tham số.
5. **Lưu trữ trên thiết bị:** dữ liệu tài chính giữ trong bộ nhớ, bị loại khỏi sao lưu/chuyển thiết bị; chặn chụp màn hình bằng cơ chế Android. Token sinh trắc học tùy chọn được mã hóa AES-GCM bằng khóa Android Keystore yêu cầu xác thực mỗi lần dùng. Thêm sinh trắc học mới làm khóa mất hiệu lực. Triển khai sinh trắc học yêu cầu Android 9/API 28 trở lên; đăng nhập mật khẩu hỗ trợ API 26 trở lên.
6. **Khóa khi chuyển nền:** xóa token trong bộ nhớ, dữ liệu tài chính, trường mật khẩu/OTP và câu trả lời AI khi Activity dừng. Mở khóa sinh trắc học vẫn kiểm tra hiệu lực phiên với API. Ứng dụng không lưu mẫu vân tay.
7. **Truyền tải:** dùng kiểm tra TLS mặc định của hệ thống, không chấp nhận mọi chứng chỉ. Ngoại lệ HTTP local chỉ có ở debug và loopback. Chưa cấu hình certificate pinning cho tên miền thay thế; triển khai thật cần kế hoạch quản lý và thay chứng chỉ.
8. **Làm rối mã:** bật tối ưu R8 cho mã ứng dụng. Làm rối tăng công sức dịch ngược, không biến API key trong APK thành bí mật an toàn. Gemini key và thông tin SMTP chỉ nằm phía máy chủ.

## Các bước kiểm tra khi demo

- Đăng nhập trước khi xác minh email; thử OTP sai, hết hạn và đã dùng.
- Sai mật khẩu năm lần rồi nhập đúng trong thời gian tạm khóa.
- Tạo người dùng A/B, kiểm tra B không đọc/sửa/xóa hoặc liên kết được ID tài khoản/giao dịch của A.
- Thêm, sửa, xóa chi tiêu; theo dõi số dư, ngân sách và báo cáo thay đổi.
- Kiểm tra VND/USD tách riêng, phần cent của USD, ngày không hợp lệ và số tiền âm.
- Đổi mật khẩu khi còn phiên đăng nhập khác, kiểm tra phiên cũ không dùng tiếp được.
- Bật sinh trắc học, chuyển ứng dụng sang nền, hủy xác thực rồi mở khóa thành công; kiểm tra phiên hết hạn/bị thu hồi.
- Từ chối quyền thông báo, xác nhận cảnh báo trong ứng dụng vẫn có.
- Nhận email đăng nhập và email vượt ngân sách; thêm chi tiêu để xác nhận không lặp cảnh báo cùng tháng/loại tiền.
- Xuất ghi chú bắt đầu bằng `=`, `+`, `-` hoặc `@`; kiểm tra CSV và PDF phân trang.
- Thử AI khi thiếu cấu hình, sau đó cấu hình key/model và kiểm tra đồng ý chia sẻ/ngữ cảnh bằng dữ liệu demo.
- Kiểm tra APK **release** để minh họa tên lớp đã thay đổi; APK debug chưa tối ưu không phải bằng chứng làm rối mã.

## Kết quả kiểm tra đã ghi nhận

Các kết quả dưới đây là bằng chứng của những lần kiểm tra trước, không phải cam kết mọi tính năng đã hoàn tất kiểm thử tích hợp:

- `npm run test:domain`: ba kiểm thử tính toán đã qua bằng TypeScript compiler cài tại máy.
- Mã Kotlin từng được biên dịch bổ sung bằng Kotlin 2.4 và Compose plugin trong Android Studio với thư viện cache. Đây là kiểm tra nguồn bổ sung; dự án dùng Kotlin 2.2.10.
- Năm kiểm thử JVM JUnit đã qua, gồm bốn kiểm thử tài chính và một kiểm thử mẫu.
- `npm run build` của API đã qua với các dependency đã cài.
- Người dùng đã xác nhận Gradle build debug thành công, APK cài và mở được. Ngày 02/12/2026, năm kiểm thử JVM cũng đã qua bằng Gradle của dự án với Kotlin 2.2.10.
- Lần kiểm tra offline trước chưa chạy xong Lint và đóng gói release vì thiếu dependency `com.android.tools.lint:lint-gradle:32.5.3`. Biên dịch release và tối ưu R8 đã qua, có bảng ánh xạ như `FinancierViewModel -> vz`; chưa ghi nhận build release hoàn chỉnh hoặc cài bản release đã ký.
- 23 kiểm thử backend/cấu hình/công cụ/email đã qua với API đã build, chạy trong cùng tiến trình để tránh hạn chế tạo tiến trình con của môi trường công cụ. Kiểm thử SMTP thực sự gửi thư Nodemailer vào hộp thư local, kiểm tra địa chỉ nhận, nội dung tiếng Việt và bảo vệ Host/Origin. Kiểm thử thông báo bao phủ gửi lại, khóa xử lý có thời hạn, chống lặp, gửi không chặn thao tác và không lộ hàng đợi qua API. Tám kiểm thử ban đầu cũng đã được người dùng chạy thành công bằng `npm test` thông thường.
- Người dùng đã mở được pgAdmin và ứng dụng đã hiển thị khoản chi trên Dashboard. Những quan sát này chưa xác nhận toàn bộ hàng đợi email PostgreSQL, Gmail thật, Gemini, sinh trắc học, xuất file và hành vi bản release. Không công bố tỷ lệ bao phủ hoặc mức sẵn sàng vận hành thực tế khi chưa có đủ bằng chứng.

Tài liệu tham khảo kỹ thuật: [sinh trắc học gắn với mã hóa trên Android](https://developer.android.com/identity/sign-in/biometric-auth), [kiểm thử HTTP bằng Fastify](https://fastify.dev/docs/latest/Guides/Testing/), [hướng dẫn lưu mật khẩu của OWASP](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html).
