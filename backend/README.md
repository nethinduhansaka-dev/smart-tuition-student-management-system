# STSMS backend

Working Express/Mongoose REST API for the user-confirmed SRS v0.1 prototype baseline. The React app uses this API for authentication and records. It does not fall back to browser fixtures when the server fails.

## Run with Local MongoDB or Atlas

Requires Node.js 24.7+, npm, and a transaction-capable MongoDB replica set or sharded cluster. STSMS uses transactions for enrollment, payments and other writes that update multiple records.

```powershell
cd backend
npm ci
Copy-Item .env.example .env # only if .env does not already exist
# Set JWT_SECRET and the MongoDB URI for the target you want to use.
npm run check:database
npm run dev
```

### Switch the database

Keep the two connection strings in the ignored `backend/.env` file. For Local mode, run a replica set on a loopback address. The example uses port `27017` and replica set `stsms-dev`. If you use `npm run dev:database` instead, leave it running in another terminal and set `MONGODB_LOCAL_URI` to `mongodb://127.0.0.1:27018/stsms?replicaSet=stsms-dev`.

For Atlas mode, copy the connection string from the selected Atlas cluster, URL-encode special characters in credentials, and add the intended database name after the host. Store it as `MONGODB_ATLAS_URI`. Use a database user scoped to that database, and allow the backend host's network address in Atlas.

Stop the backend before switching. Set `MONGODB_TARGET` in `.env` or override it for the current PowerShell session:

```powershell
cd backend
$env:MONGODB_TARGET = 'local' # use 'atlas' for Atlas
npm run check:database
npm run dev
```

The check opens a read-only verification path that pings MongoDB and checks the topology. It skips application collection and index creation. Switching selects a database for the next process and leaves records in each database where they are. Each database has its own accounts and sessions. Sign in with an account that exists on the selected target.

Existing single-URI configurations can still use `MONGODB_URI` by itself. The selector requires the matching URI when it is set, and target-specific keys require a selector. Specify the database name explicitly in every URI. The local seed and the Atlas development seed are separate commands from startup.

To populate a dedicated Atlas development database with test data, select Atlas and run `npm run seed:atlas` from `backend`. The command inserts the synthetic dataset in a transaction, with 200 students and examples for every collection. It generates separate demo administrator, teacher, and student logins in the ignored `.local-data/atlas-demo-login.json` file. The session records come from the normal sign-in flow and have the usual expiration. Re-running the seed reuses the dataset and its credentials.

### Production

Provision production values through the hosting secret manager or a separate ignored `backend/.env.production`. Set `NODE_ENV=production`, the HTTPS `FRONTEND_ORIGIN`, a production `JWT_SECRET`, `MONGODB_TARGET`, and its matching URI. Use a separate database for production and development. Run these commands in a fresh terminal because shell environment variables take precedence over file values:

```powershell
cd backend
node --env-file=.env.production scripts/check-database.js
node --env-file=.env.production src/server.js
```

Start the React frontend for development in another terminal:

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://localhost:5173`. Vite proxies `/api` to port 4000. The browser's origin must exactly match `FRONTEND_ORIGIN`; `localhost` and `127.0.0.1` are different origins. If you change the backend port, update the Vite proxy. `VITE_API_BASE_URL` defaults to `/api/v1` and is defined in `frontend/.env.example`.

### First administrator

No default production account or shared password is shipped. If this database has no administrator, fill the `BOOTSTRAP_*` fields in `.env`, including `BOOTSTRAP_GENDER`, and run `npm run bootstrap`. The script refuses to run when an administrator already exists. Remove `BOOTSTRAP_PASSWORD` after success. Thereafter, use Register Student, Register Teacher and Register Administrator in the authenticated admin portal. Teacher and administrator registrations require gender. Passwords require 12–128 characters. There is no public registration endpoint.

The first Atlas administrator was created on 2026-11-20 using the owner's locally configured test account details. Its stored password hash, HTTP login, authenticated admin access and repeat-bootstrap refusal were verified without displaying credentials. Remove `BOOTSTRAP_PASSWORD` from `.env` after setup; login uses the stored account hash and does not require that environment field. Earlier isolated browser-test credentials do not apply to Atlas.

### Configuration

| Variable | Meaning |
|---|---|
| `MONGODB_TARGET` | `local` selects `MONGODB_LOCAL_URI`. `atlas` selects `MONGODB_ATLAS_URI`. |
| `MONGODB_LOCAL_URI`, `MONGODB_ATLAS_URI` | Connection strings for the selected target, including an explicit database name. Keep values in the backend environment only. |
| `MONGODB_URI` | Compatibility option for a single connection string. Used when the selector and target-specific strings are absent. |
| `MONGODB_CONNECT_TIMEOUT_MS` | Connection, server selection and pool wait deadline. Default 10,000 ms. |
| `MONGODB_SOCKET_TIMEOUT_MS` | Socket inactivity deadline. Default 60,000 ms. |
| `MONGODB_MIN_POOL_SIZE`, `MONGODB_MAX_POOL_SIZE` | Per-process pool bounds. Defaults 0 and 10. |
| `FRONTEND_ORIGIN` | Exact browser origin; default `http://localhost:5173` |
| `PORT` | API port, default 4000 |
| `NODE_ENV` | development, test or production; production requires an HTTPS origin and sets Secure cookies |
| `SESSION_HOURS` | Absolute session lifetime, 1–24 hours; default 8 |
| `JWT_SECRET` | Required, 32 cryptographically random bytes as 64 hex characters. Provision through backend environment variables or a secret manager. Use the same value across instances in one environment and a different value in each environment. |
| `JWT_ACCESS_MINUTES` | Access JWT lifetime, 5–15 minutes. Default 10. |
| `PROFILE_IMAGE_DIR` | Private writable directory for custom WebP files. Defaults to `backend/.local-data/profile-images`. Mount persistent storage in production. |
| `BOOTSTRAP_*` | First-admin credentials/profile used only by the bootstrap script |

Production should serve the frontend and API on the same HTTPS site, normally with `/api` reverse-proxied. Cookies use SameSite=Strict and are not intended for unrelated cross-site frontend/API domains. No broad proxy trust is enabled. Configure trusted proxy hops and deployment-level rate limiting deliberately before a multi-instance deployment.

## Structure and responsibilities

- `src/app.js`, `server.js`, `config/`: middleware composition, startup configuration, connection readiness and graceful shutdown.
- `models/index.js`: strict schemas, references, timestamps and indexes.
- `validators/index.js`: strict Zod body/query allowlists and field/range validation.
- `middleware/auth.js`: session authentication and deny-by-default role checks.
- `modules/routes.js`, `controllers.js`: endpoint composition and HTTP input/output.
- `modules/*/service.js`: domain writes, authorization checks and transactions.
- `modules/access.js`, `queries.js`: shared record scopes, safe projections, pagination and summaries.
- `tests/`: real HTTP/MongoDB integration tests and validation tests.
- `scripts/`: bootstrap, read-only database check, local database helper and OpenAPI generation.

No raw request object is passed to a MongoDB query or update. Input keys are allowlisted. Error responses never include stack traces, credentials, connection URLs or raw database messages.

Startup validates the selected topology before creating missing collections and indexes. During a database outage, the API reports `503 DATABASE_UNAVAILABLE` and the existing driver pool handles reconnection. Startup and reconnection status messages omit connection strings. [Mongoose connection guidance](https://mongoosejs.com/docs/connections.html)

## Authentication and security contract

Passwords use asynchronous Argon2id with a unique 16-byte salt, 19 MiB of memory, two passes, one lane and a 32-byte output. Comparisons use constant-time equality. Existing scrypt hashes are upgraded on successful sign-in. Invalid credentials and inactive accounts receive the same login error. Login is limited to 10 attempts per IP per 15 minutes in one process. [OWASP Password Storage Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html)

Login issues a signed HS256 access JWT via `stsms_access` and a separate opaque 256-bit refresh credential via `stsms_refresh`. Each private request verifies the algorithm, type, issuer, audience, expiration and session binding. It also checks the active MongoDB session and reads the current account role and status before evaluating role and record permissions. [JWT Best Current Practices](https://www.rfc-editor.org/rfc/rfc8725.html)

`POST /api/v1/auth/refresh` atomically replaces the refresh credential. MongoDB stores SHA-256 hashes of the current and spent credentials. Reuse of a spent credential revokes the entire session. The refresh limit is 60 attempts per IP per minute and 512 rotations per session. Refresh preserves the original session expiry. Logout invalidates the current session. Deactivation and password changes revoke all account sessions. [Refresh token rotation guidance](https://www.rfc-editor.org/rfc/rfc9700.html#section-4.14.2)

Login, refresh, logout, and other mutations require an exact `Origin` and the `X-STSMS-Request: 1` header. Body-bearing mutations use JSON or their existing upload types. Both cookies use HttpOnly, SameSite=Strict and Secure in production. The access cookie is scoped to `/api/v1` and the refresh cookie to `/api/v1/auth`. The React client retries once when middleware responds that the access token requires refresh. It shares refresh work within a tab and coordinates tabs with Web Locks when available. Authentication credentials stay in cookies. Protected responses use Cache-Control: no-store. [OWASP CSRF Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

When rolling out this release, configure `JWT_SECRET` in the backend secret store and deploy the frontend and backend together. Existing opaque sessions require sign-in again. When replacing the signing key, remove existing refresh sessions as a coordinated deployment step if the goal is to require fresh credentials. A signing-key change alone invalidates outstanding access JWTs, while live refresh credentials can still issue new ones. Configure shared ingress rate limiting when running multiple backend instances.

## API contract

Import [openapi.json](openapi.json) into Postman or an OpenAPI client. Generate it after validator/endpoint changes with `npm run docs`. Request schemas come from the actual Zod validators. Cross-field and relationship rules below also apply. The API prefix is `/api/v1`.

Success: `{ "data": ... }`. Lists add `{ "meta": { "page": 1, "limit": 50, "total": 120, "pages": 3 } }`. Errors: `{ "error": { "code": "VALIDATION", "message": "...", "fields": [{ "path": "profile.email", "message": "..." }] } }`.

Status codes: 200 read/update/logout; 201 create (including an idempotent payment replay); 400 invalid JSON; 401 missing/expired session or bad credentials; 403 forbidden role/origin; 404 missing or inaccessible record; 409 duplicate/conflicting/stale record or overpayment; 413 payload limit; 415 content type; 422 invalid values/references; 429 login throttle; 500 sanitized internal error; 503 database unavailable. Health also returns 503 if disconnected.

| Endpoint | Method | Access and behavior |
|---|---|---|
| `/health` | GET | Public database readiness |
| `/auth/login` | POST | `{username,password}` → public account plus session cookie; server chooses role |
| `/auth/me` | GET | Current public account |
| `/auth/logout` | POST | Idempotent current-session invalidation |
| `/auth/password` | POST | `{currentPassword,password}`; revokes all sessions |
| `/users`, `/users/:id` | GET | Administrator only |
| `/users` | POST | Administrator creates profile and account atomically |
| `/users/:id` | PATCH | Administrator updates profile/status; role, username and password are not mass assignable |
| `/students`, `/students/:id` | GET | Admin all; teacher assigned roster with limited profile fields; student self |
| `/teachers`, `/teachers/:id` | GET | Admin all; teacher self; student assigned teachers' public name/contact/specialisation |
| `/subjects`, `/subjects/:id` | GET | Admin all; others only subjects associated with their classes |
| `/subjects`, `/subjects/:id` | POST / PUT | Administrator creates/updates catalogue entry |
| `/classes`, `/classes/:id` | GET | Admin all; teacher assigned; student enrolled, with roster IDs removed |
| `/classes`, `/classes/:id` | POST / PUT | Administrator creates/updates full class, schedule, assignment and initial/additive roster |
| `/classes/:id/enrollments` | POST | Administrator; `{student}`; duplicate/capacity/reference checks |
| `/attendance`, `/attendance/:id` | GET | Admin/assigned teacher; student own entries only |
| `/attendance` | PUT | Admin/assigned teacher; full class/date attendance batch, unique students, valid enrolled roster; revision required for updates |
| `/fees`, `/fees/:id` | GET | Admin or owning student |
| `/fees` | POST | Admin creates an explicit obligation for an enrolled student |
| `/payments`, `/payments/:id` | GET | Admin or owning student; teachers denied |
| `/payments` | POST | Admin records a positive payment against an obligation; transaction and idempotency checks |
| `/payments/:id/receipt` | GET | Admin/owner; saved payment and student details; no receipt for an unsaved/inaccessible record |
| `/examinations`, `/examinations/:id` | GET | Admin/assigned teacher; student own marks from published examinations only |
| `/examinations` | POST | Administrator configures class, name, date and maximum marks |
| `/examinations/:id/results` | PUT | Assigned teacher only; revision, publication flag and replacement results array |
| `/announcements`, `/announcements/:id` | GET | Admin all; other roles published, unexpired, applicable audiences/classes |
| `/announcements`, `/announcements/:id` | POST / PUT | Admin arbitrary supported audience; teacher own authored notices for currently assigned classes |
| `/announcements/:id` | DELETE | Administrator only |
| `/reports/dashboard` | GET | Role-scoped counts and financial totals from stored records |
| `/reports/students`, `/reports/attendance`, `/reports/payments`, `/reports/examinations` | GET | Same scopes/projections as the corresponding resource lists |

Every list supports page ≥1 and limit 1–100, ordered by creation time descending then ID descending. There is no arbitrary user-provided sort expression. `q` is literal text search on users' permitted name/contact fields, subjects/classes name/code and notice title/content. `status`/`role` apply to user lists (`role` to `/users`). `class` filters classes, students' rosters, attendance, fees, payments and examinations; unauthorized class selectors are rejected. `student` filters students, attendance entries, fees, payments and examination results; unauthorized selectors are rejected. `from`/`to` use due date for fees, event date for attendance/payments/examinations/notices, and registration/creation timestamps for other resources. Inapplicable allowed filters have no effect; unexpected query keys are rejected. Publication/audience constraints cannot be overridden by date/search filters.

### Record shapes and business constraints

- **User:** `{id,username,role,status,profile,createdAt,updatedAt}`. Profile includes required name, email and phone plus optional school, grade, guardian/contact, medium, DOB and teacher professional fields. Profile updates replace the profile, so send all retained fields. Roles are admin/teacher/student; statuses Active/Inactive. Deactivation preserves records; self-deactivation is rejected. Teacher/student projections omit private fields.
- **Subject:** `{id,code,name,...timestamps}`. Codes are normalized uppercase, unique; names unique. Classes reference IDs, so renaming a subject does not break associations.
- **Class:** `{id,code,name,subject,teacher,students,capacity,grade?,room,day,startTime,endTime,status,revision,...timestamps}`. All references must exist; selected teacher/students must be active. Roster IDs are unique and cannot exceed capacity. PUT must retain previous enrollments because withdrawal policy is TBD. Student responses replace `students` with `enrolledCount`. Schedule uses 24-hour HH:mm with start before end. Overnight schedules and room-overlap rules are not configured.
- **Attendance:** `{id,class,date,entries:[{student,status}],recordedBy,revision,...timestamps}`. Status is Present/Absent/Late, matching the existing interface. Late is a separate count; no percentage weighting/absence threshold is assumed. One session per class/date is a documented prototype decision; multiple same-day sessions remain TBD. Initial write omits revision; edits must supply the loaded revision. Updating replaces the batch atomically. Teacher changes serialize against assignment/roster changes through the class revision.
- **Fee:** `{id,student,class,description,amountMinor,paidMinor,dueDate?,createdBy,...timestamps}`. Both amounts are integer LKR cents. Fees are explicitly entered, never generated from enrollment or a default Rs.600 fixture. No discounts, penalties, commissions or inferred deadlines. Date-only values use the institute's Asia/Colombo calendar date. Past-due display means unpaid with an explicitly entered due date before today; automated reminders remain disabled.
- **Payment:** `{id,student,fee,class,amountMinor,date,method,reference?,idempotencyKey,recordedBy,...timestamps}`. Method Cash/Bank Transfer; bank reference required for a transfer. Amount must be positive, integer minor units and no greater than the outstanding obligation. The fee balance and payment are committed together. Use one UUID idempotency key per submission, retained for retries. Same key/same actor/payload returns the original payment; altered payload returns 409. No edits/deletes/reversals until a correction policy is approved. Students cannot create or modify payment records.
- **Receipt:** `{number,student:{id,name},amountMinor,date,method,reference?,currency:'LKR',fee}` from saved payment data. The frontend renders, prints or downloads it. Final institutional receipt numbering/format remains TBD.
- **Examination:** `{id,class,name,date,maxMarks,published,results:[{student,mark}],revision,...timestamps}`. Mark must be finite, nonnegative and ≤ configured maxMarks. Saving a draft withdraws publication. Results are a replacement batch and omit blank marks. Published reads add `rank` to each visible result and `rankedCount` for the number of scored students. Ranks are calculated per exam, highest mark first, with shared ranks for ties (1, 1, 3). Students see only their own result and rank. Admins and assigned teachers can see ranks for the full exam. Only assigned teachers can publish.
- **Announcement:** `{id,title,content,audience,class?,date,expiry?,author,...timestamps}`. Audience All/Students/Teachers/Class; class required only for Class. Expiry cannot precede publication. Teachers cannot publish institution-wide or edit other authors' notices. Delivery is in-app only; no emails/SMS are sent.
- **Dashboard:** counts for accessible students, teachers, classes, examinations and results, attendance `{recorded,present,absent,late}`, and financial `{assessedMinor,collectedMinor,outstandingMinor}` for admin/student. Teachers receive no finance object. No invented usage/uptime/CPU statistics are shown.

### Example payment request

Use a real obligation ID from your own authorized test database; the placeholders are not live records. Retain the generated key on retry.

```json
{
  "fee": "0123456789abcdef01234567",
  "amountMinor": 60000,
  "date": "2026-11-20",
  "method": "Cash",
  "idempotencyKey": "f3e44d09-8b1b-4cc9-b21c-297d0d065e4e"
}
```

## Data consistency and indexes

Users embed their profile; class rosters, session attendance and exam results are bounded embedded arrays. This avoids multi-document partial batches. Unique indexes cover username, subject code/name, class code, class/date attendance, class/name/date examination, payment submission key and session-token hash. Session expiry has a TTL index. Teacher and student class lookups and student/date financial lookups are indexed. References are validated in services; MongoDB references do not enforce foreign keys.

Class writes, enrollment, attendance, marks, fee creation, password changes, deactivation and payment balance updates use transactions where multiple dependent writes occur. Class revision writes protect dependent academic mutations from concurrent reassignment. Attendance/results reject stale client revisions. No hard deletion of users/classes is exposed. Subject, class-detail and notice edits currently use last-write-wins semantics; a broader edit/audit policy remains a future requirement.

## Seed local demo data

With the development replica set running, run `npm run seed` from `backend`.
The command reads `.env` and requires the project's local `stsms` database on
loopback port 27017 or 27018 with replica set `stsms-dev`. It creates the entire demo
dataset in one transaction and prints the inserted count for each collection.
Subsequent runs skip a complete dataset and preserve edits. For an existing
160-student demo seed, a rerun adds the 40 new student accounts without
changing existing classes or related records.

The fresh dataset includes 200 students, 34 teachers, 32 classes, 400 roster entries,
1,152 weekly attendance sessions, assessments, monthly fee obligations, payments,
and announcements. The number of recent fees and payments depends on the seed date.
Sign in with your existing administrator to see the records. The generated demo
administrator is inactive. If you want demo student and teacher sign-ins, set
`STSMS_DEMO_PASSWORD` in the shell before the first run. It must be 12–128
characters. Usernames follow `demo.stsms.stu-0001` and `demo.stsms.tch-0001`.
Without that variable, the command generates a random password and does not print it.

Demo accounts and class/subject codes are prefixed. Generated documents also
share a reserved ObjectId prefix so they can be identified independently of
editable fields. There is no automatic cleanup because demo records can acquire
real enrollments, payments, or other dependencies. The seed does not create
authentication sessions. The student Notifications page reads announcements.

## Tests and verification

```powershell
npm test
npm run test:coverage
npm run docs
npm run format:check
```

`mongodb-memory-server` launches a real isolated MongoDB replica set on random local ports and removes its temporary data after tests. The initial run downloads a MongoDB binary into ignored `backend/.local-data/mongodb-binaries`; network/firewall permissions may be required. It does not use Atlas or `.env`. `npm run dev:database` is an optional persistent local development alternative, not required for Atlas.

See [verification and limitations](../docs/backend-verification.md) and [requirements/permission plan](../docs/backend-plan.md). There is no claim of production readiness, client acceptance, load-test compliance, backup/recovery validation or full browser-matrix certification.

## Remaining decisions

Payment gateways; automatic fee schedules/deadlines/reminders; refunds/corrections; grading and cross-exam weighting; attendance thresholds/multiple same-day sessions; withdrawal/retention/deletion; administrator-assisted password recovery; audit retention; monitoring and deployment hardening.

## Payment slips

Students submit a transfer date, bank reference, amount and one JPEG, PNG or WebP image under 4 MB against a fee on their own account. Use **Class Fees → Upload Payment Slip** to submit and track the status. Administrators use **Verify Payment Slips** to view the proof and record a decision. A rejection includes a reason visible to the student, who can submit corrected proof. An approval records one bank transfer, updates the fee balance and enables the existing receipt.

Evidence is re-encoded as a WebP image, stored with the submission in MongoDB and served only to the submitting student and administrators. The queue and history exclude image bytes. There is one pending slip per fee. The existing transaction-capable MongoDB connection is required for the approval and ledger update.

## PDF documents

Open **Documents** from any portal. The catalogue shows the reports available to that role. Choose a target and filters, then preview, download or open the PDF in your browser's print viewer. Admin Reports and payment receipt screens use the same generator. Existing CSV and JSON endpoints remain available.

The server generates searchable PDFs using pdfmake and embedded Noto Sans, Noto Sans Sinhala and Noto Sans Tamil fonts. Standard reports use A4 portrait. Timetables, directories, examination results and wide finance reports use A4 landscape. Receipts use A5 and the student ID uses its dedicated ID-1 layout. The preview, download and print actions use the same generated PDF. Use the PDF viewer's Actual Size option.

Payment receipts reconstruct cumulative amounts in recording order through that receipt. Invoices and fee reports show current obligation balances. Attendance rates count Present and Late entries against recorded entries. Enrollment confirmation reflects current rosters. See the [document catalogue, template guide and verification results](../docs/document-redesign.md).

The documented institute name and location are the defaults. Configure official branding through the backend environment:

| Variable | Value |
| --- | --- |
| `INSTITUTE_NAME` | Display name, defaults to Ziyora Institute |
| `INSTITUTE_ADDRESS` | Mailing address, defaults to Akuressa, Matara |
| `INSTITUTE_PHONE`, `INSTITUTE_EMAIL`, `INSTITUTE_WEBSITE` | Published business contact details |
| `INSTITUTE_ACADEMIC_YEAR` | Current academic year label |
| `INSTITUTE_LOGO_PATH` | Optional server-local PNG, JPEG or WebP file, up to 2 MB and 4 megapixels. Reports use the bundled official Ziyora logo by default. |

Unset optional labels are omitted. Restart the backend after changing environment variables. For integration, `GET /api/v1/documents` describes the role's available types and filters. `GET /api/v1/documents/:type` returns an uncached PDF and supplies its filename in the `Content-Disposition` header. Authorization applies to the requested document and all included records. Narrow the report filters if it exceeds the 24,000-record processing limit.

### Profile photos and default avatars

All three roles can use **My Profile** to preview, save, replace, or reset a photo. The reset asks for confirmation. A missing, invalid, or unreadable custom photo falls back to the illustration for the saved role and gender. Unspecified or unsupported gender uses the neutral illustration. Only the optional custom WebP key is stored in MongoDB. Existing accounts need no migration.

These endpoints use the existing session cookie. Profile writes also require the application's normal Origin and `X-STSMS-Request` checks.

| Method and path | Access and behavior |
|---|---|
| `POST /api/v1/users/me/profile-image` | Signed-in owner. Send raw JPEG, PNG or WebP bytes with the matching Content-Type. Returns the updated account, including `profileImageUrl`. |
| `DELETE /api/v1/users/me/profile-image` | Signed-in owner. Removes the saved reference and returns the updated account with a null `profileImageUrl`. |
| `GET /api/v1/users/me/profile-image/:key` | Signed-in owner and current key only. |
| `GET /api/v1/users/:id/profile-image/:key` | Administrators and the account's current key only. Used by user-management views. |
| `GET /api/v1/students/:id/record/photo` | Administrator or assigned teacher. Student directory and staff record views only. |
| `POST /api/v1/students/:id/record/photo` | Existing administrator-only student ID card photo upload. Same rules as a self upload. |

The API bounds request size to 5 MiB and decoded size to 16 megapixels. It verifies the actual still-image format, crops to 512 × 512 px, strips original metadata by re-encoding, and stores uploads under generated UUID names. Uploads are limited to 20 per signed-in account per 15 minutes per API process. Private image responses use `Cache-Control: no-store`. Failed old-file cleanup does not restore a removed reference. A successful update with `meta.cleanupPending: true` signals that the detached file needs storage reconciliation.

Replace the seven square WebP files in `frontend/public/images/avatars` using the same filenames. Rebuild and deploy the frontend to refresh the PWA precache. Keep this same directory available relative to the repository root when packaging the backend so generated ID card PDFs can use it. Deploy the backend with a writable, private, durable `PROFILE_IMAGE_DIR` shared by any API replicas. Back up that directory with MongoDB and keep it outside the web root and the default avatar directory. Existing uploaded photos remain available on redeploy when the same storage is mounted.

### Student ID cards and QR lookup

Students can open the card on the **Student Dashboard** or **My Profile → View ID Card**. Administrators can open **Manage Students → View Record → ID Card** and update the student's photo there. Both views offer **Download PNG**, **Download PDF**, and **Print ID Card**. The PNG is 1712 × 1080 px and the PDF uses an 85.60 × 53.98 mm page.

The card uses the student's profile name and grade, their existing username as the registration ID, and `INSTITUTE_ACADEMIC_YEAR` for the year. The year displays a dash when unset. The bundled Ziyora logo and navy frame live in `frontend/public/images/branding`. Include that directory, `frontend/src/lib/studentIdCardLayout.js`, and the avatar directory when packaging the backend. Use **Actual size (100%)** when printing a card. The **Documents → Student ID Card** PDF uses the same design.

The QR destination uses `FRONTEND_ORIGIN` and a student record identifier. Use an app URL reachable from the scanning device. For a LAN development test, run Vite with `npm run dev -- --host`, set `FRONTEND_ORIGIN` to your development computer's LAN URL and restart the backend before regenerating the cards. A card generated with a localhost URL opens only on the local machine.

Scanning opens staff sign-in when needed. Teachers can view the student's profile and records for their assigned classes. Administrators can also see fees, payments, slip decisions, and receipts. Opening the QR link alone never grants access to any record.

Technical references: [Express security guidance](https://expressjs.com/en/advanced/best-practice-security/), [Mongoose transactions](https://mongoosejs.com/docs/transactions.html), [Node.js crypto](https://nodejs.org/docs/latest-v24.x/api/crypto.html).
