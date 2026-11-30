# PaySeal — Nền tảng duyệt chi và xác minh chứng từ thanh toán

> **"Mỗi lệnh chi đều được duyệt chéo, ký số và kiểm chứng được bằng một mã QR."**

PaySeal là phần mềm dạng SaaS chạy trên web, giúp doanh nghiệp nhỏ và vừa (SME) kiểm soát việc chi tiền cho nhà cung cấp. Mỗi lệnh chi phải được một người độc lập phê duyệt, sau đó được ký số và xuất thành file PDF có mã QR. Bất kỳ ai cầm file đó, kể cả người không có tài khoản PaySeal, đều kiểm tra được chứng từ còn hợp lệ, đã bị sửa, đã hết hạn hay đã bị thu hồi.

Dự án do nhóm sinh viên Trường Đại học Thủy lợi thực hiện cho cuộc thi **SV_STARTUP 2026**.

## Mục lục

1. [Vì sao làm PaySeal](#1-vì-sao-làm-payseal)
2. [PaySeal giải quyết bài toán gì](#2-payseal-giải-quyết-bài-toán-gì)
3. [Nghiệp vụ chi tiết](#3-nghiệp-vụ-chi-tiết)
4. [Kiến trúc hệ thống](#4-kiến-trúc-hệ-thống)
5. [Cài đặt và chạy](#5-cài-đặt-và-chạy)
6. [Hướng dẫn demo](#6-hướng-dẫn-demo)
7. [Kiểm thử và lệnh phát triển](#7-kiểm-thử-và-lệnh-phát-triển)
8. [Cơ chế bảo mật](#8-cơ-chế-bảo-mật)
9. [Giới hạn hiện tại và lộ trình](#9-giới-hạn-hiện-tại-và-lộ-trình)
10. [Tài liệu liên quan](#10-tài-liệu-liên-quan)

---

## 1. Vì sao làm PaySeal

### Quy trình chi tiền thủ công ở SME hiện nay

Ở nhiều doanh nghiệp nhỏ, một khoản thanh toán cho nhà cung cấp thường đi qua năm công cụ không liên kết với nhau:

```mermaid
flowchart LR
    A["📧 Email<br/>Kế toán nhận<br/>hóa đơn PDF"] --> B["📊 Excel<br/>Nhập thông tin<br/>vào bảng tính"]
    B --> C["💬 Zalo<br/>Gửi ảnh chụp<br/>cho giám đốc"]
    C --> D["✅ Tin nhắn<br/>Giám đốc trả lời<br/>'OK, chuyển đi'"]
    D --> E["🏦 Internet Banking<br/>Kế toán tự<br/>chuyển khoản"]

    style A fill:#fde2e2,stroke:#c0392b
    style B fill:#fde2e2,stroke:#c0392b
    style C fill:#fde2e2,stroke:#c0392b
    style D fill:#fde2e2,stroke:#c0392b
    style E fill:#fde2e2,stroke:#c0392b
```

Không có gì gắn tin nhắn "OK" của giám đốc với **đúng hóa đơn, đúng số tiền và đúng số tài khoản** được chuyển. Từ đó sinh ra năm lỗ hổng:

| Lỗ hổng | Hệ quả |
|---|---|
| Chứng từ và phê duyệt nằm rải rác trên nhiều nền tảng | Khó tra cứu, dễ thất lạc |
| Người duyệt không đối chiếu được hóa đơn gốc với lệnh chi | Duyệt dựa trên thông tin đã bị nhập sai hoặc bị sửa |
| Không có bằng chứng mật mã cho việc phê duyệt | Không chứng minh được ai đã duyệt khoản nào |
| Khó phát hiện chứng từ bị sửa sau khi duyệt | Số tài khoản có thể bị thay mà không ai biết |
| Một người có thể vừa lập vừa duyệt | Rủi ro gian lận nội bộ |

### Hai nhóm rủi ro chính

**Gian lận từ bên ngoài (Business Email Compromise, BEC).** Kẻ gian giả mạo email nhà cung cấp, sửa số tài khoản trên hóa đơn PDF, và kế toán chuyển tiền vào tài khoản của kẻ gian. Theo *Internet Crime Report 2023* của FBI IC3, thiệt hại do BEC tại Mỹ khoảng **2,9 tỷ USD** trong năm 2023.

**Gian lận nội bộ.** Một người vừa lập vừa duyệt lệnh chi, không có kiểm soát độc lập, khó truy trách nhiệm khi có thất thoát. Theo *ACFE Report to the Nations 2024*, các tổ chức được khảo sát ước tính mất khoảng **5% doanh thu mỗi năm** do gian lận nghề nghiệp.

### Các công cụ hiện có mới giải quyết từng khâu riêng

| Giải pháp | Làm tốt | Còn thiếu |
|---|---|---|
| Internet Banking doanh nghiệp | Lập lệnh, duyệt lệnh, chuyển tiền | Người duyệt không thấy hóa đơn gốc; bên ngoài không kiểm chứng được |
| Phần mềm kế toán | Sổ sách, hóa đơn | Duyệt khép kín, không ký số và thu hồi công khai |
| Chữ ký số | Xác nhận người ký, toàn vẹn tài liệu | Không quản lý quy trình duyệt và trạng thái lệnh chi |
| Excel + Zalo | Linh hoạt, quen thuộc | Thủ công, dễ sửa, dễ thất lạc |

PaySeal được xây dựng để lấp khoảng trống giữa các công cụ này. Sản phẩm là **lớp kiểm soát bổ sung**, không thay thế ngân hàng hay phần mềm kế toán, và **không giữ tiền của doanh nghiệp**.

---

## 2. PaySeal giải quyết bài toán gì

PaySeal nối ba yếu tố mà các công cụ hiện có chưa làm cùng lúc: **kiểm soát nội bộ**, **toàn vẹn chứng từ** và **xác minh độc lập từ bên ngoài**.

```mermaid
flowchart TB
    subgraph P["PaySeal"]
        direction LR
        M1["1️⃣ Duyệt chéo bắt buộc<br/><i>Người lập lệnh không được<br/>tự duyệt lệnh của mình</i>"]
        M2["2️⃣ Ký số & niêm phong<br/><i>ES256 + PDF có mã QR,<br/>sửa 1 byte cũng bị phát hiện</i>"]
        M3["3️⃣ Xác minh công khai<br/><i>Quét QR hoặc tải PDF lên,<br/>không cần tài khoản</i>"]
    end
    M1 --> V1["Không ai tự chi tiền một mình"]
    M2 --> V2["Mọi chỉnh sửa sau khi ký đều lộ"]
    M3 --> V3["Đối tác, kiểm toán tự kiểm chứng"]
```

| Rủi ro | PaySeal xử lý thế nào |
|---|---|
| Kế toán tự lập và tự duyệt lệnh chi | Backend chặn người lập lệnh duyệt lệnh của chính mình (HTTP 403) |
| Hóa đơn/PDF bị sửa sau khi duyệt | Nội dung lệnh được ký ES256, PDF được băm SHA-256; trang xác minh báo **"Tài liệu đã bị thay đổi"** |
| Khoản lớn được duyệt quá dễ | Chính sách theo giá trị: khoản lớn cần MFA và hai người duyệt |
| Chứng từ phát hành nhầm vẫn còn lưu hành | Thu hồi lệnh; trang xác minh hiển thị **"Yêu cầu đã bị thu hồi"** |
| Chi trùng một lệnh, hoặc mất kết nối lúc chuyển tiền | Idempotency, khóa hàng, lưu lệnh trước khi gửi; mất kết nối thì chỉ đối soát, không gửi lại |
| Không truy được ai đã làm gì | Nhật ký kiểm toán dạng chuỗi hash theo từng tổ chức |

**Khách hàng mục tiêu:** SME 20–200 nhân sự, thanh toán thường xuyên cho nhiều nhà cung cấp (khoảng 40 lệnh chi mỗi tháng), thuộc các ngành thương mại, phân phối, xây dựng, sản xuất nhỏ. Người quyết định mua là giám đốc; người ảnh hưởng trực tiếp là kế toán trưởng. Công ty dịch vụ kế toán là kênh trung gian để tiếp cận nhiều SME cùng lúc.

---

## 3. Nghiệp vụ chi tiết

### 3.1. Vai trò trong một tổ chức

| Vai trò | Được làm gì |
|---|---|
| **MAKER** (người lập lệnh, thường là kế toán) | Tạo người thụ hưởng, tạo yêu cầu thanh toán, gửi phê duyệt |
| **APPROVER** (người duyệt) | Duyệt hoặc từ chối, ký và tạo PDF, thu hồi, tạo lệnh chi tiền |
| **OWNER** (chủ doanh nghiệp) | Toàn quyền trong tổ chức: thành viên, hồ sơ xác minh doanh nghiệp, kết nối payOS, duyệt, ký, xem nhật ký |
| **AUDITOR** | Xem nhật ký kiểm toán và cấu hình, không thao tác tiền |
| **Reviewer nền tảng** | Quyền riêng, không thuộc tổ chức nào. Chỉ người vận hành máy chủ mới cấp được. Xét duyệt hồ sơ pháp lý của doanh nghiệp |

Mọi quyền được kiểm tra ở backend (deny-by-default). Giao diện chỉ ẩn/hiện nút cho tiện, không phải là lớp bảo vệ.

### 3.2. Luồng chính: Lập lệnh → Duyệt → Ký → Xác minh → Thu hồi

```mermaid
sequenceDiagram
    autonumber
    actor Maker as Maker<br/>(Kế toán)
    actor Approver as Approver<br/>(Người duyệt)
    participant PS as PaySeal
    actor NCC as Nhà cung cấp /<br/>Kiểm toán viên

    Maker->>PS: Tạo yêu cầu (mã hóa đơn, số tiền, người thụ hưởng)
    Maker->>PS: Gửi phê duyệt
    PS->>PS: Áp chính sách theo số tiền<br/>(số người duyệt, có cần MFA)
    Approver->>PS: Kiểm tra và duyệt (+ mã TOTP nếu cần)
    Note over PS: Chặn nếu Approver chính là Maker
    Approver->>PS: Ký và tạo PDF
    PS->>PS: Sinh PDF có QR → băm SHA-256<br/>→ ký manifest ES256 (JWS)
    PS-->>Approver: PDF + liên kết xác minh
    Approver->>NCC: Gửi PDF kèm chứng từ
    NCC->>PS: Quét QR / tải PDF lên trang xác minh
    PS-->>NCC: "Yêu cầu hợp lệ" hoặc "Tài liệu đã bị thay đổi"
    opt Phát hiện sai sót
        Approver->>PS: Thu hồi yêu cầu (kèm lý do)
        NCC->>PS: Quét lại QR
        PS-->>NCC: "Yêu cầu đã bị thu hồi"
    end
```

### 3.3. Chính sách duyệt theo giá trị

Chính sách nằm ở [backend/app/services/policy.py](backend/app/services/policy.py) và được quyết định phía máy chủ, nên người dùng không thể bỏ qua từ giao diện.

```mermaid
flowchart TD
    S["Số tiền lệnh chi (VND)"] --> Q1{"< 10 triệu?"}
    Q1 -- Có --> L1["Mức 1<br/>1 người duyệt độc lập"]
    Q1 -- Không --> Q2{"≤ 100 triệu?"}
    Q2 -- Có --> L2["Mức 2<br/>1 người duyệt + MFA"]
    Q2 -- Không --> L3["Mức 3<br/>2 người duyệt độc lập + MFA"]

    style L1 fill:#e3f6e8,stroke:#27ae60
    style L2 fill:#fff4d6,stroke:#e1a100
    style L3 fill:#fde2e2,stroke:#c0392b
```

"MFA" ở đây là xác thực TOTP trong vòng 5 phút gần nhất. Lệnh không phải VND luôn cần MFA.

### 3.4. Vòng đời của một yêu cầu thanh toán

Máy trạng thái được định nghĩa cố định trong [backend/app/services/payments.py](backend/app/services/payments.py). Mọi chuyển trạng thái ngoài danh sách này đều bị từ chối (HTTP 409).

```mermaid
stateDiagram-v2
    [*] --> DRAFT: Maker tạo
    DRAFT --> PENDING_APPROVAL: Gửi phê duyệt
    PENDING_APPROVAL --> APPROVED: Đủ số lượt duyệt
    PENDING_APPROVAL --> REJECTED: Người duyệt từ chối
    APPROVED --> SIGNED: Ký và tạo PDF
    SIGNED --> REVOKED: Thu hồi
    SIGNED --> EXPIRED: Quá hạn hiệu lực
    SIGNED --> SUPERSEDED: Bị thay bằng phiên bản mới
    REJECTED --> [*]
    REVOKED --> [*]
    EXPIRED --> [*]
    SUPERSEDED --> [*]
```

Sau khi ký, dữ liệu đã ký là bất biến. Chỉ lệnh ở trạng thái `SIGNED`, chữ ký hợp lệ và còn hiệu lực mới được tạo lệnh chi tiền.

### 3.5. Ký số và xác minh hoạt động thế nào

```mermaid
flowchart LR
    subgraph Ky["Khi ký (Approver bấm 'Ký và tạo PDF')"]
        direction TB
        K1["Sinh token ngẫu nhiên 256-bit<br/>+ URL xác minh"] --> K2["Render PDF<br/>có URL và mã QR"]
        K2 --> K3["SHA-256 của<br/>toàn bộ bytes PDF"]
        K3 --> K4["Manifest: số tiền, người nhận,<br/>tài khoản, hóa đơn, hash PDF"]
        K4 --> K5["Ký manifest<br/>ES256 → JWS"]
        K5 --> K6["Lưu PDF vào<br/>bucket MinIO riêng tư"]
    end
    subgraph XM["Khi xác minh (ai cũng làm được)"]
        direction TB
        X1["Quét QR → /r/token"] --> X2["Kiểm tra chữ ký JWS<br/>và chứng thư tổ chức"]
        X2 --> X3["Kiểm tra thu hồi /<br/>hết hạn / thay thế"]
        X3 --> X4["Tải PDF lên →<br/>so SHA-256 với manifest"]
    end
    K6 -.QR in trên PDF.-> X1
```

PDF không chứa hash của chính nó (tránh phụ thuộc vòng). Hash nằm trong manifest đã ký, mã QR dẫn tới manifest đó.

Trang xác minh có thể trả về: **Yêu cầu hợp lệ**, **Tài liệu đã bị thay đổi**, **Yêu cầu đã bị thu hồi**, **Liên kết đã hết hạn**, **Đã thay thế**, **Chữ ký không hợp lệ**, **Chứng thư không hợp lệ**, **Khóa ký đã bị thu hồi**. Trang cũng hiển thị mức xác minh doanh nghiệp, vì chữ ký hợp lệ chưa đủ để kết luận doanh nghiệp là thật.

### 3.6. Xác minh doanh nghiệp (KYB thủ công)

Trước khi được chi tiền, doanh nghiệp phải qua xét duyệt hồ sơ pháp lý:

```mermaid
flowchart LR
    O["OWNER nộp hồ sơ PDF<br/>(đăng ký KD, người đại diện)"] --> R{"Reviewer độc lập<br/>đối chiếu MST, đăng ký,<br/>thẩm quyền"}
    R -- Chấp thuận --> A["APPROVED<br/>hiệu lực 12 tháng"]
    R -- Từ chối --> X["REJECTED"]
    R -- Yêu cầu bổ sung --> O
    A -- "Đổi thông tin định danh<br/>hoặc reviewer thu hồi" --> O
```

Reviewer không được là thành viên của doanh nghiệp đang xét. Đây là xét duyệt thủ công, **không phải** chứng nhận của cơ quan nhà nước hay ngân hàng. Chưa có quét mã độc cho PDF hồ sơ, nên reviewer cần mở file trong môi trường cách ly.

### 3.7. Thu và chi tiền qua payOS

PaySeal không giữ tiền. Tiền đi thẳng từ tài khoản doanh nghiệp qua kênh payOS do chính doanh nghiệp đăng ký. Giao diện có ba mục: **Thu tiền**, **Chi tiền** và **Kết nối thanh toán**.

```mermaid
flowchart LR
    S["Lệnh SIGNED<br/>+ DN đã xác minh<br/>+ MFA"] --> R["Lưu lệnh chi<br/>(reservation)"]
    R --> D["Gửi sang payOS<br/>với idempotency key cố định"]
    D --> OK["Thành công"]
    D --> F["Thất bại<br/>(không tự gửi lại)"]
    D --> U["Mất kết nối →<br/>trạng thái chưa rõ"]
    U --> Q["Worker đối soát:<br/>chỉ hỏi trạng thái,<br/>không tạo lệnh mới"]
```

- Mỗi phiên bản lệnh đã ký chỉ được chi **một lần**.
- Mặc định chạy ở chế độ **sandbox** (`TRANSFER_MODE=sandbox`): mô phỏng thành công, thất bại, hoặc mất thông báo rồi bấm **Đối soát**. Không có số dư thật nào bị trừ.
- Chế độ thật cần HTTPS, môi trường production, các cổng bảo mật và một kênh payOS đã kết nối; hạn mức mặc định 1.000.000 VND/lệnh.
- **Hiện chưa nghiệm thu với payOS thật và chưa có giao dịch thật.** Xem [docs/go-live.md](docs/go-live.md).

---

## 4. Kiến trúc hệ thống

PaySeal là một **modular monolith**: một ứng dụng Next.js, một tiến trình FastAPI, một cơ sở dữ liệu PostgreSQL và kho lưu trữ MinIO riêng tư, tất cả đứng sau Nginx.

```mermaid
flowchart LR
    U["🌐 Trình duyệt"] --> N["Nginx<br/>:3000 / :8000"]
    N --> FE["Next.js 16<br/>React 19 + Tailwind 4"]
    N --> API["FastAPI<br/>Python 3.12"]

    subgraph BE["Backend modules"]
        direction TB
        Auth["Auth + MFA"]
        Org["Tổ chức + RBAC"]
        Pay["Thanh toán + Duyệt"]
        Sign["Ký số + Chứng thư"]
        Ver["Xác minh công khai"]
        KYB["Xác minh doanh nghiệp"]
        Tr["Thu/Chi tiền<br/>(sandbox / payOS)"]
        Aud["Nhật ký kiểm toán"]
    end

    API --- BE
    BE --> PG[("PostgreSQL 16")]
    BE --> MI[("MinIO<br/>bucket riêng tư")]
    Sign --> K[["Volume khóa ký<br/>(mã hóa)"]]
    Tr --> PO["payOS SDK"]
    W["Worker đối soát"] --> PG
    W --> PO
```

| Thành phần | Công nghệ | Thư mục |
|---|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind 4, Vitest | [frontend/](frontend/) |
| Backend API | FastAPI, SQLAlchemy 2, Alembic, Pydantic, `cryptography`, payOS SDK | [backend/app/](backend/app/) |
| Cơ sở dữ liệu | PostgreSQL 16 | [backend/migrations/](backend/migrations/) |
| Lưu trữ file | MinIO (build từ mã nguồn bản community cuối) | [minio/](minio/) |
| Reverse proxy | Nginx 1.27 | [nginx/](nginx/) |

Cấu trúc backend:

```text
backend/app/
├── api/         # Router: auth, organizations, payments, beneficiaries, transfers, public, ...
├── services/    # Nghiệp vụ: payments, policy, verification, documents, payos_gateway, ...
├── crypto/      # Ký ES256/JWS, mã hóa AES-GCM
├── security/    # Mật khẩu, JWT, TOTP, rate limit
├── models/      # SQLAlchemy entities
├── schemas/     # Pydantic schemas
├── seed.py      # Dữ liệu demo
├── manage_reviewer.py   # Cấp/thu quyền reviewer
└── reconcile_worker.py  # Worker đối soát payOS
```

---

## 5. Cài đặt và chạy

### Yêu cầu

- Docker Engine kèm Docker Compose v2 (trên Windows dùng Docker Desktop)
- `make` (không bắt buộc; mọi lệnh đều có lệnh Docker tương đương ở dưới)
- Khoảng 4 GB RAM trống cho Docker

### Các bước

**1. Lấy mã nguồn và tạo file cấu hình**

```bash
git clone <repository-url> payseal
cd payseal
cp .env.example .env
```

Trên Windows PowerShell, thay `cp` bằng:

```powershell
Copy-Item .env.example .env
```

Giá trị trong `.env.example` chỉ dùng cho máy cá nhân. Trước khi triển khai ở bất kỳ đâu có người khác truy cập, phải tạo secret riêng. Ví dụ tạo khóa mã hóa 32 byte:

```bash
python -c "import secrets,base64; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"
```

**2. Build và khởi động**

```bash
docker compose up --build
```

Lần build đầu sẽ lâu vì MinIO được biên dịch từ mã nguồn (bản `RELEASE.2025-10-15T17-29-55Z`) và phải tải Go modules. Các lần sau dùng cache nên nhanh hơn.

**3. Chạy migration và tạo dữ liệu demo** (mở terminal thứ hai)

```bash
docker compose exec backend alembic upgrade head
docker compose exec backend python -m app.seed
```

Backend cũng tự áp migration khi khởi động; lệnh trên an toàn khi chạy lại. Lệnh seed sẽ từ chối chạy ở môi trường production.

**4. Truy cập**

| Dịch vụ | Địa chỉ |
|---|---|
| Ứng dụng web + trang xác minh công khai | <http://localhost:3000> |
| Backend (qua Nginx) | <http://localhost:8000> |
| Swagger API | <http://localhost:8000/docs> |
| MinIO console | <http://localhost:9001> |

### Tài khoản demo

Sau khi seed, mọi tài khoản dùng chung mật khẩu **`PaySeal-Demo-2026!`**

| Email | Vai trò |
|---|---|
| `maker@demo.local` | MAKER |
| `approver@demo.local` | APPROVER |
| `owner@demo.local` | OWNER |

Tổ chức mẫu: **CÔNG TY PAYSEAL DEMO**, MST `0101234567`, tên miền `demo.payseal.local`. Người thụ hưởng mẫu: **CÔNG TY ABC**, ngân hàng VCB, tài khoản đuôi `6789`. Mức xác minh của tổ chức mẫu được đánh dấu là dữ liệu demo và **không đủ điều kiện chi tiền**.

### Nâng cấp từ bản cũ

Migration 0002/0003 giữ nguyên dữ liệu cũ, nhưng hãy sao lưu PostgreSQL trước khi nâng cấp vì backend tự áp migration khi khởi động.

### Triển khai production

Xem [docs/go-live.md](docs/go-live.md), [docker-compose.production.yml](docker-compose.production.yml), [.env.production.example](.env.production.example) và script [scripts/prepare-production.ps1](scripts/prepare-production.ps1). Production vẫn cần một đợt kiểm tra bảo mật và vận hành độc lập.

---

## 6. Hướng dẫn demo

Bốn kịch bản chính, mỗi kịch bản khoảng 2–3 phút. Nên mở hai trình duyệt (hoặc một cửa sổ thường và một cửa sổ ẩn danh) để đăng nhập hai tài khoản cùng lúc.

```mermaid
flowchart LR
    A["Kịch bản 1<br/>Luồng chuẩn<br/>Lập → Duyệt → Ký"] --> B["Kịch bản 2<br/>Quét QR<br/>→ Hợp lệ"]
    B --> C["Kịch bản 3<br/>Sửa PDF<br/>→ Bị phát hiện"]
    C --> D["Kịch bản 4<br/>Thu hồi<br/>→ REVOKED"]
    D -.tùy chọn.-> E["Kịch bản 5<br/>Xác minh DN +<br/>chi tiền sandbox"]
```

### Chuẩn bị: bật MFA cho người duyệt

Kịch bản dùng số tiền **28.500.000 VND**, thuộc mức 2 nên cần MFA.

1. Đăng nhập `approver@demo.local`.
2. Vào **Bảo mật**, quét mã bằng ứng dụng xác thực (Google Authenticator, Microsoft Authenticator, ...) để đăng ký TOTP.

### Kịch bản 1: Luồng chuẩn — lập, duyệt, ký

1. Đăng nhập `maker@demo.local`, bấm **Tạo yêu cầu**.
2. Nhập mã hóa đơn (ví dụ `HD-2026-001`), số tiền `28500000`, chọn người thụ hưởng **CÔNG TY ABC**.
3. Lưu bản nháp, rồi bấm **Gửi phê duyệt**.
4. Chuyển sang `approver@demo.local`, mở **Cần phê duyệt**, kiểm tra thông tin rồi xác nhận kèm mã TOTP 6 số.
5. Bấm **Ký và tạo PDF**.
6. Ở trang chi tiết, bấm **Tải PDF** và sao chép liên kết xác minh.

> **Điểm nhấn khi trình bày:** thử dùng chính `maker@demo.local` để duyệt lệnh mình vừa tạo. Hệ thống sẽ từ chối. Đây là nguyên tắc "bốn mắt".

### Kịch bản 2: Xác minh bằng mã QR

1. Mở liên kết xác minh (hoặc quét QR trên PDF bằng điện thoại cùng mạng).
2. Trang công khai, không cần đăng nhập, hiển thị **Yêu cầu hợp lệ** cùng số tiền, người nhận và mức xác minh doanh nghiệp.
3. Tải file PDF gốc lên trang xác minh: kết quả vẫn hợp lệ.

### Kịch bản 3: Phát hiện PDF bị sửa

Mô phỏng tình huống kẻ gian sửa hóa đơn:

```bash
python scripts/corrupt_pdf.py original.pdf modified.pdf
```

Script chỉ thêm vài byte vào cuối file; mở bằng trình đọc PDF trông vẫn y hệt bản gốc. Tải `modified.pdf` lên trang xác minh, trang sẽ báo **Tài liệu đã bị thay đổi**.

> **Điểm nhấn:** mắt thường không thấy khác biệt, nhưng hash SHA-256 thay đổi hoàn toàn.

### Kịch bản 4: Thu hồi chứng từ

1. Với `approver@demo.local`, mở yêu cầu đã ký, bấm **Thu hồi yêu cầu** và nhập lý do.
2. Mở lại liên kết hoặc quét lại QR: trang báo **Yêu cầu đã bị thu hồi**.

### Kịch bản 5 (tùy chọn): Xác minh doanh nghiệp và chi tiền sandbox

Kịch bản này cho thấy vì sao một lệnh đã ký vẫn chưa được chi ngay.

1. **Tạo reviewer.** Đăng ký một tài khoản mới, ví dụ `reviewer@example.com`, bật MFA trong **Bảo mật**. Không thêm tài khoản này vào CÔNG TY PAYSEAL DEMO. Sau đó cấp quyền từ máy chủ:

   ```bash
   docker compose exec backend python -m app.manage_reviewer reviewer@example.com --grant
   ```

   Không có reviewer mặc định hay API công khai để tự nâng quyền. Dùng `--revoke` để thu quyền.

2. **Nộp hồ sơ.** Đăng nhập `owner@demo.local`, vào **Tổ chức → Xác minh doanh nghiệp**, tải lên một file PDF hồ sơ.
3. **Xét duyệt.** Đăng nhập lại bằng reviewer, mở **Xét duyệt doanh nghiệp**, ghi nguồn và ngày đối chiếu, rồi chấp thuận.
4. **Chi tiền thử nghiệm.** Với một yêu cầu VND đã ký và còn hiệu lực, đăng nhập `approver@demo.local` (người độc lập với maker), mở **Chi tiền** (ở sandbox hiển thị là **Chuyển tiền thử nghiệm**), nhập mã MFA. Số tiền và tài khoản lấy từ manifest đã ký, không sửa được.
5. Thử các kết quả mô phỏng: thành công, thất bại, hoặc mất thông báo rồi bấm **Đối soát**. Thử chi lại cùng lệnh: hệ thống không cho chi hai lần.

Không có số dư thật nào bị trừ. Thu hồi lệnh không đảo ngược các lần chuyển đã xảy ra; lệnh thất bại không tự gửi lại.

---

## 7. Kiểm thử và lệnh phát triển

### Lệnh `make`

```text
make up              Build và chạy toàn bộ container (nền)
make down            Dừng container
make build           Build image
make logs            Xem log
make migrate         Áp migration Alembic
make seed            Tạo dữ liệu demo
make test            Chạy pytest (backend) và Vitest (frontend)
make backend-shell   Mở shell trong container backend
make frontend-shell  Mở shell trong container frontend
```

### Chạy test không qua Docker

```bash
# Backend (Python 3.12)
pip install -e './backend[test]'
pytest backend/tests -q

# Frontend
cd frontend
npm ci
npm test -- --run
```

Phần lớn test backend là **kiểm thử tiêu cực**: cố tình mô phỏng hành vi gian lận rồi kiểm tra hệ thống từ chối đúng. Một số ca tiêu biểu:

| Mối đe dọa | Ca kiểm thử |
|---|---|
| Maker tự duyệt, xem dữ liệu tổ chức khác, sửa PDF đã ký | `test_end_to_end_integrity_revocation_maker_checker_and_idor` |
| Sửa nội dung lệnh hoặc dùng sai khóa ký | `test_es256_valid_wrong_key_and_modified_payload` |
| Phát lại webhook, sai số tiền | `test_webhook_signatures_replays_and_amount_binding` |
| Gửi trùng lệnh chi | `test_transfer_idempotency_and_signed_snapshot` |
| Mất kết nối khi chi tiền | `test_live_timeout_does_not_send_twice_and_reconciles_reversal` |
| Chi từ lệnh đã thu hồi/hết hạn | `test_revoked_and_expired_payments_cannot_create_transfers` |
| Chi tiền thật khi chưa đủ điều kiện | `test_live_and_disabled_transfer_modes_fail_closed` |

### Định dạng và kiểm tra mã

```bash
# Backend: Ruff
pip install -e './backend[dev]'
ruff check backend scripts
ruff format --check backend scripts

# Frontend (trong thư mục frontend/)
npm run lint      # kiểm tra TypeScript và định dạng
npm run format    # định dạng mã nguồn
npm run build     # kiểm tra build production
```

Frontend dùng Tailwind 4, hỗ trợ Safari 16.4+, Chrome/Edge 111+, Firefox 128+. Giao diện hỗ trợ điều hướng bằng bàn phím, tìm kiếm tiếng Việt không dấu, bố cục responsive và chế độ giảm chuyển động.

---

## 8. Cơ chế bảo mật

PaySeal tổ chức bảo mật thành bốn lớp, mỗi lớp chặn một nhóm mối đe dọa cụ thể.

```mermaid
flowchart TB
    L1["<b>Lớp 1 — Toàn vẹn chứng từ</b><br/>ES256 (ECDSA P-256), JWS, JSON chuẩn hóa, SHA-256<br/><i>Chặn: sửa hóa đơn, đổi số tài khoản sau khi duyệt</i>"]
    L2["<b>Lớp 2 — Kiểm soát nội bộ</b><br/>Maker–Approver, chính sách theo giá trị, máy trạng thái, khóa hàng<br/><i>Chặn: tự duyệt, duyệt đồng thời, nhảy trạng thái</i>"]
    L3["<b>Lớp 3 — Danh tính và phiên</b><br/>Argon2id, TOTP, JWT 15 phút, refresh token xoay vòng, RBAC theo tổ chức<br/><i>Chặn: chiếm tài khoản, truy cập dữ liệu tổ chức khác</i>"]
    L4["<b>Lớp 4 — Thanh toán và kiểm toán</b><br/>AES-256-GCM, HMAC-SHA256, idempotency, nhật ký chuỗi hash<br/><i>Chặn: lộ số tài khoản, chi trùng, xóa dấu vết</i>"]
    L1 --- L2 --- L3 --- L4
```

Chi tiết:

- Mật khẩu băm Argon2id; access JWT HS256 sống 15 phút; refresh token dạng opaque, lưu dưới dạng hash, xoay vòng và thu hồi cả "họ" token khi phát hiện tái sử dụng; gắn CSRF.
- TOTP với cửa sổ xác thực gần đây 5 phút cho các thao tác chính sách yêu cầu.
- RBAC deny-by-default ở backend, mọi truy vấn đều kèm `organization_id`; có test IDOR cho thanh toán, người thụ hưởng, phê duyệt và nhật ký.
- Số tài khoản mã hóa AES-256-GCM, tra cứu bằng HMAC-SHA256, hiển thị dạng che; không ghi log tài khoản, token hay secret.
- Chữ ký ES256 dạng compact JWS bằng thư viện `cryptography`; manifest được tuần tự hóa xác định.
- Chứng thư tổ chức được ký bởi root key; database chỉ lưu public JWK; mô hình hóa các trạng thái khóa: retired, revoked, compromised.
- Máy trạng thái theo danh sách cho phép, dữ liệu đã ký bất biến, khóa hàng, ràng buộc duy nhất cho lượt duyệt, bản ghi idempotency.
- Bucket MinIO riêng tư, object key là UUID, kiểm tra kích thước/kiểu/magic bytes khi upload; security headers, trusted hosts, CORS, giới hạn tần suất nhiều lớp.
- Correlation ID và chuỗi hash SHA-256 cho nhật ký kiểm toán theo từng tổ chức (đã che dữ liệu nhạy cảm).

**Lưu ý pháp lý:** chữ ký của PaySeal là chữ ký điện tử chuyên dùng để chứng minh tính toàn vẹn và nguồn phát hành lệnh chi. Nó không thay thế chữ ký số công cộng trên hợp đồng hay hóa đơn.

---

## 9. Giới hạn hiện tại và lộ trình

### Giới hạn của bản MVP

- `LocalSigningProvider` lưu khóa ký đã mã hóa nhưng vẫn xuất được; chỉ dùng cho môi trường phát triển.
- Chính sách duyệt viết trong mã Python, chưa có giao diện để từng doanh nghiệp tự cấu hình.
- Rate limit chạy trong tiến trình (Nginx thêm một lớp), chưa phân tán.
- Nhật ký kiểm toán phát hiện được giả mạo nhưng chưa neo ra kho lưu trữ bất biến bên ngoài.
- Yêu cầu đổi tài khoản người thụ hưởng đã được ghi nhận nhưng chưa có bước phê duyệt riêng.
- **Chưa xác minh được tài khoản người nhận có thực sự thuộc nhà cung cấp.**
- Xét duyệt doanh nghiệp là thủ công; chưa kết nối nhà cung cấp KYB/KYC bên ngoài.
- payOS SDK và worker đối soát đã có, nhưng chưa có tài khoản thật, chưa nghiệm thu thật, chưa đối soát với sao kê ngân hàng và chưa có quy trình hoàn tiền. Các cổng an toàn mặc định đều ở trạng thái đóng.
- PDF tải lên chỉ được băm, chưa quét mã độc.
- Root public key được tạo khi khởi động lần đầu, chưa qua nghi thức phân phối khóa cho production.
- MinIO được biên dịch từ mã nguồn community đã lưu trữ; production nên dùng kho S3 tương thích có hỗ trợ.

### Lộ trình kỹ thuật

1. Thay khóa ký cục bộ bằng HSM/KMS không xuất được khóa, có nghi thức quản lý khóa hai người.
2. Lưu chính sách duyệt theo từng tổ chức, có phiên bản; thêm bước duyệt khi đổi tài khoản người thụ hưởng.
3. Chuyển phiên và rate limit sang Redis; quản lý thiết bị/phiên; MFA chống phishing (passkey).
4. Xuất checkpoint nhật ký đã ký ra kho WORM/SIEM, kiểm tra chuỗi liên tục.
5. Quét file bằng ClamAV/CDR, object lock, sao lưu mã hóa, diễn tập khôi phục thảm họa.
6. TLS do CA quản lý, CSP cho frontend, quản lý secret tập trung, SAST/DAST/quét dependency và container.
7. Đánh giá mật mã/giao thức, kiểm thử xâm nhập đa tenant, kiểm thử tải, diễn tập ứng phó sự cố.

### Lộ trình sản phẩm (dự kiến)

```mermaid
timeline
    title Kế hoạch 36 tháng sau MVP
    Tháng 1–3 : Sẵn sàng pilot
              : Duyệt khi đổi tài khoản người nhận
              : Việt hóa PDF, chuyển khóa ký sang KMS
              : Kiểm thử bảo mật độc lập
              : Nghiệm thu payOS thật
    Tháng 4–18 : Pilot và mở rộng
               : Pilot với 5 doanh nghiệp
               : Chính sách duyệt tùy chỉnh
               : eKYB, passkey, xác minh tài khoản người nhận
    Tháng 19–36 : Hệ sinh thái
                : API công khai
                : Tích hợp phần mềm kế toán và ngân hàng
                : Pentest, hướng tới ISO/IEC 27001
```

Đây là kế hoạch của nhóm, không phải kết quả đã đạt được.

---

## 10. Tài liệu liên quan

| Tài liệu | Nội dung |
|---|---|
| [docs/architecture.md](docs/architecture.md) | Kiến trúc, ranh giới tin cậy, trình tự ký PDF |
| [docs/database.md](docs/database.md) | Mô hình dữ liệu |
| [docs/threat-model.md](docs/threat-model.md) | Mô hình mối đe dọa |
| [docs/api.md](docs/api.md) | Tổng quan API |
| [docs/operations.md](docs/operations.md) | Vận hành, callback |
| [docs/go-live.md](docs/go-live.md) | Kích hoạt payOS và triển khai thật |

---

<p align="center"><b>PAYSEAL — TRUST EVERY PAYMENT.</b><br/>
<i>Trong thanh toán doanh nghiệp, chuyển tiền đúng là chưa đủ. Cần biết ai đã duyệt, duyệt cho khoản chi nào, và chứng từ có còn nguyên vẹn hay không.</i></p>
