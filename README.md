# File Management REST API

An Express REST API for uploading files to local disk and managing their metadata in SQLite. It uses Multer, JWT authentication, bcrypt password hashes, and Jest with Supertest.

## Requirements and setup

- Node.js 22 or newer and npm.
- A writable local filesystem for uploaded files, the SQLite database, and the user store.

```powershell
npm ci
Copy-Item .env.example .env
# Generate a secret, then set JWT_SECRET to the output in .env.
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
npm start
```

The server defaults to `http://localhost:3000`. The browser console is available at the root URL. Use `npm run dev` for automatic restart during development.

| Variable | Purpose | Default |
| --- | --- | --- |
| `JWT_SECRET` | Secret used to sign and verify tokens | Required for authentication |
| `JWT_EXPIRES_IN` | Token lifetime | `1h` |
| `PORT` | Server port | `3000` |
| `DATABASE_FILE` | SQLite database path | `data/metadata.sqlite` |
| `NODE_ENV` | Set to `production` to hide internal error messages | Unset |

Keep `.env`, the user store, the database, and uploads private. They are excluded by `.gitignore`; review files before committing.

## Endpoints

File endpoints require `Authorization: Bearer <token>`. Any authenticated user can read file metadata and download content; only the uploader can update or delete a file.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/health` | Health check |
| POST | `/api/auth/register` | Register with `username` and `password`; returns a token |
| POST | `/api/auth/login` | Log in with `username` and `password`; returns a token |
| POST | `/api/files` | Upload multipart field `file` and optional `name` |
| GET | `/api/files` | List file metadata with optional filters and pagination |
| GET | `/api/files/:id` | View metadata |
| GET | `/api/files/:id/download` | Download file content |
| PUT | `/api/files/:id` | Rename using JSON `name` or replace with multipart `file`; owner only |
| DELETE | `/api/files/:id` | Delete metadata and content; owner only |

For `GET /api/files`, supported query parameters are `page` (default 1), `limit` (default 10, maximum 100), `sort` (`name`, `size`, or `uploaded_at`), `order` (`asc` or `desc`), `type`, `uploaded_by`, and `search`. The default sort is `uploaded_at` descending. File IDs are UUID **path** parameters.

## Example workflow

Start the server, then run these commands in another PowerShell terminal. Use a new username on the first run, or replace `register` with `login` for an existing user.

```powershell
$credentials = @{ username = 'demo_user'; password = 'ChooseYourOwnPassword123!' } | ConvertTo-Json
$session = Invoke-RestMethod -Method Post -Uri 'http://localhost:3000/api/auth/register' -ContentType 'application/json' -Body $credentials
$token = $session.data.token
$headers = @{ Authorization = "Bearer $token" }

Set-Content -Path .\sample.txt -Value 'Hello from the file API'
$upload = curl.exe -sS -H "Authorization: Bearer $token" -F "file=@sample.txt;type=text/plain" http://localhost:3000/api/files | ConvertFrom-Json
$id = $upload.data.id
Invoke-RestMethod -Headers $headers -Uri 'http://localhost:3000/api/files?search=sample&page=1&limit=5'
Invoke-RestMethod -Headers $headers -Uri "http://localhost:3000/api/files/$id"
curl.exe -H "Authorization: Bearer $token" -o downloaded.txt "http://localhost:3000/api/files/$id/download"
Invoke-RestMethod -Method Put -Headers $headers -Uri "http://localhost:3000/api/files/$id" -ContentType 'application/json' -Body '{"name":"renamed.txt"}'
Invoke-RestMethod -Method Delete -Headers $headers -Uri "http://localhost:3000/api/files/$id"
```

The final request deletes the uploaded content and metadata. Replace a file with `PUT /api/files/:id` using multipart form field `file`.

## Validation and errors

Usernames are 3-30 characters and may contain letters, numbers, `_`, `.` and `-`; passwords must have at least eight characters. Uploads accept one file of up to 5 MiB. Allowed declared MIME types are `text/plain`, `application/json`, `application/pdf`, `image/png`, and `image/jpeg`. The server checks the client-supplied MIME type, not the file contents.

Provided names must be 1-255 characters without slashes. Errors use `{"success":false,"error":{"message":"...","requestId":"..."}}`; validation errors can also include `details`. Common status codes are 400 (invalid input), 401 (authentication), 403 (not the owner), 404 (not found), 409 (duplicate username), 413 (file too large), and 415 (unsupported type).

Requests are logged as JSON with a request ID, URL, status, and duration. The same ID appears in the `X-Request-Id` header. Query strings are logged; do not put secrets in URLs.

## Storage and architecture

- `uploads/`: uploaded content, saved with generated names.
- `data/metadata.sqlite`: SQLite `files` table containing `id`, `name`, `stored_name`, `type`, `size`, `uploaded_at`, `uploaded_by`, and optional `updated_at`.
- `data/users.json`: usernames and bcrypt password hashes.
- `src/routes/`, `src/controllers/`, and `src/models/`: routing, application logic, and persistence.
- `src/middlewares/`: authentication, validation, upload, logging, and error handling.

Metadata and disk changes are not a single atomic transaction: disk cleanup failures are logged and can leave orphaned files. Back up the database, users, and uploads together. The JSON user store and synchronous SQLite driver are intended for a local case study, not a multi-process production deployment. There is no automatic import from `data/metadata.json`.

## Tests

```powershell
npm test
node --test tests\sqlite-model.node.cjs
```

Jest exercises the API using an in-memory SQLite database and temporary uploads. The separate Node.js suite includes three legacy JSON-to-SQLite migration tests that currently fail because the model does not implement that migration; its file API integration test passes. The passing Jest suite does not establish full coverage or production readiness.

## Before deployment

Use HTTPS, a strong unique JWT secret, appropriate access controls, upload content inspection, rate limiting, backup and recovery procedures, and a production-suitable user store. The API does not provide these protections automatically.
