# Device Sync Pro: Backend

Node.js, Express 5, MongoDB (Mongoose), Socket.IO, JWT.

## Setup

```bash
npm install
cp .env.example .env
npm run dev        # http://localhost:5000
npm test           # unit tests (no database needed)
```

Generate secrets (run twice, one for each):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

### Environment variables

| Name | Required | Default | Notes |
|---|---|---|---|
| `MONGO_URI` | yes | | Keep in `.env`, never commit |
| `JWT_ACCESS_SECRET` | yes | | At least 32 characters |
| `OTP_HMAC_SECRET` | yes | | At least 32 characters, used to hash OTPs |
| `NODE_ENV` | no | `development` | `production` disables dev OTP mode |
| `PORT` | no | `5000` | |
| `JWT_ACCESS_TTL` | no | `15m` | |
| `REFRESH_TOKEN_TTL_DAYS` | no | `7` | |
| `REFRESH_REUSE_GRACE_MS` | no | `10000` | Window in which two tabs refreshing at the same moment are treated as a race, not theft |
| `OTP_TTL_MINUTES` | no | `5` | |
| `EMAIL_TIMEZONE` | no | `Asia/Kolkata` | Time zone for the "Requested" time in sign-in emails (IANA name) |
| `OTP_MAX_ATTEMPTS` | no | `5` | Wrong guesses before the OTP locks |
| `OTP_DELIVERY` | no | `console` | `console` prints codes in the terminal (dev only). `brevo` sends real email. Production requires `brevo` |
| `BREVO_API_KEY` | with brevo | | Brevo transactional email API key (free tier: 300 emails/day) |
| `MAIL_FROM_EMAIL` | with brevo | | Sender address. Must be verified in your Brevo account |
| `MAIL_FROM_NAME` | no | `Device Sync Pro` | Sender display name |
| `CORS_ORIGIN` | no | empty | Comma separated frontend origins |
| `MAX_UPLOAD_MB` | no | `100` | |
| `STORAGE_DRIVER` | no | `local` | `local` keeps files on disk (dev only). `s3` stores them in S3-compatible storage. Production requires `s3` |
| `S3_BUCKET` | with s3 | | Bucket name. Keep it private (no public access) |
| `S3_REGION` | with s3 | | For example `ap-south-1` |
| `S3_ENDPOINT` | no | empty | Only for S3-compatible services such as Cloudflare R2 or MinIO |
| `S3_ACCESS_KEY_ID` / `S3_SECRET_ACCESS_KEY` | no | empty | Leave empty to use the AWS default credential chain |
| `MAX_USER_STORAGE_MB` | no | `1024` | Total storage each user can hold. Uploads over this are refused with `STORAGE_QUOTA_EXCEEDED` |
| `UPLOAD_DIR` | no | `storage/uploads` | Local driver only. Files are never served publicly |
| `REDIS_URL` | production | empty | Shared by all instances. Holds groups and the Socket.IO adapter. Production requires it |
| `MAX_SESSION_MEMBERS` | no | `8` | Devices allowed in one group (2 to 50) |
| `SESSION_IDLE_MINUTES` | no | `30` | A group closes after this long without activity |
| `SHARED_FILE_TTL_MINUTES` | no | `120` | Files shared in a group are deleted after this time, or when the group closes |

The server refuses to start if the configuration is invalid.

## Security model

- **OTP:** 6 digits, emailed to the address, stored only as an HMAC-SHA256 hash, expires after 5 minutes, locks after 5 wrong attempts. Requests are limited per IP and per email address. The code is never returned in an API response.
- **Access token:** JWT (HS256, 15 minutes), checked against the device record on every request, so revoking a device takes effect immediately.
- **Refresh token:** random 384-bit value in an httpOnly, SameSite=Strict cookie scoped to `/api/auth`. Only its SHA-256 hash is stored. Each refresh rotates the token. Reusing an old token after the grace window revokes all tokens for that device. Inside the grace window the client retries, which handles two tabs refreshing together.
- **Authorization:** every device and file query is scoped to the signed-in user. Other users' resources return 404, not 403, so resource IDs cannot be probed.
- **Uploads:** extension allowlist (no HTML, JS or SVG), content check on the file's leading bytes (so a renamed executable or HTML page is refused with `FILE_CONTENT_MISMATCH`), random server-side storage keys, size limit, and downloads sent as `attachment` with `nosniff`. Text files must be valid UTF-8 with no NUL bytes.
- **Storage:** files go to S3-compatible storage in production, so they survive restarts and redeploys. Files are never reachable by URL: every download goes through the API.
- **Groups:** stored in Redis, so they survive restarts and work across instances. Each change is an atomic compare-and-set, so concurrent joins cannot exceed the member cap. A group has a 6-digit code, an optional password (scrypt-hashed), an optional approval step, and a host. Only the host can approve or deny join requests, remove members, or lock the group. Membership is capped (`MAX_SESSION_MEMBERS`). Five wrong codes or passwords in 10 minutes lock that account out of joining for the rest of the window. Member lists never expose user IDs.
- **Host handover:** if the host leaves, the next member becomes host.
- **Private messages:** a message can be sent to one device. Files sent this way can be downloaded only by that device.
- **One-time files:** the first download claims the file atomically and deletes it after the transfer. Previews are disabled for one-time files so a preview cannot use up the download.
- **Temporary files:** files sent in a group are kept only while the group is open and then deleted (or after `SHARED_FILE_TTL_MINUTES`). Messages are never stored.
- **Sockets:** the handshake requires a valid access token. Files are never sent through sockets; only file IDs are, and the receiver downloads them over authenticated REST.
- **Headers:** helmet with a CSP, `x-powered-by` disabled, JSON bodies capped at 100 KB, and errors never expose stack traces.

## API reference

All errors use this shape:

```json
{ "error": { "code": "OTP_EXPIRED", "message": "OTP expired. Request a new one.", "details": null } }
```

| Method | Path | Auth | Body | Response |
|---|---|---|---|---|
| GET | `/api/health` | no | | `{ ok, limits: { maxUploadMb, maxSessionMembers, sessionIdleMinutes, sharedFileMinutes } }` |
| POST | `/api/auth/send-otp` | no | `{ email }` | `{ sent, resendInSeconds }` |
| POST | `/api/auth/verify-otp` | no | `{ email, otp, deviceId, deviceName? }` | `{ accessToken, user, device }` + refresh cookie |
| POST | `/api/auth/refresh` | cookie | | `{ accessToken, user, device }` + rotated cookie, or 204 when no refresh session exists |
| POST | `/api/auth/logout` | Bearer | | 204 |
| GET | `/api/auth/me` | Bearer | | `{ user, device }` |
| GET | `/api/devices` | Bearer | | `{ devices: [...] }` (`current` flag marks this device) |
| PATCH | `/api/devices/:id` | Bearer | `{ name }` | `{ device }` |
| DELETE | `/api/devices/:id` | Bearer | | 204 (revokes the device immediately) |
| GET | `/api/files` | Bearer | query `q`, `page`, `limit` (max 50) | `{ files, page, limit, total, totalPages }` |
| POST | `/api/files` | Bearer | multipart, field `file`; optional `?session=CODE` makes it a temporary group file, `&oneTime=1` makes it single-download | 201 `{ file, temporary }` |
| DELETE | `/api/files` | Bearer | | `{ deleted }` (deletes all of the current user's permanent files) |
| GET | `/api/files/:id/download` | Bearer | | file as attachment. Owner, or a current member of the file's group |
| DELETE | `/api/files/:id` | Bearer | | 204 (soft delete) |
| GET | `/api/dashboard/summary` | Bearer | | `{ stats: { files, storageBytes, devices }, devices, recentFiles }` |

### Socket.IO

Connect with `io(url, { auth: { token: accessToken } })`.

| Direction | Event | Payload | Ack |
|---|---|---|---|
| client to server | `pair:create` | `{ name, password?, requireApproval? }` | `{ ok, code, state, idleMinutes }` |
| client to server | `pair:join` | `{ code, password? }` | `{ ok, code, state }`, or `{ ok: false, pending: true }`, or `{ ok: false, error }` |
| client to server | `room:approve` / `room:deny` | `{ code, socketId }` (host only) | `{ ok }` |
| client to server | `room:kick` | `{ code, deviceId }` (host only) | `{ ok }` |
| client to server | `room:lock` | `{ code, locked }` (host only) | `{ ok }` |
| client to server | `message:send` | `{ code, type: text\|link\|clipboard\|file, content?, fileId?, to? }` (`to` = device ID for a private message) | `{ ok, id }` |
| client to server | `typing` | `{ code, isTyping }` | |
| server to client | `room:state` | `{ state }` (name, locked, members, ...) | |
| server to client | `room:pending` | `{ pending: [{ socketId, deviceId, name }] }` (host only) | |
| server to client | `room:approved` / `room:denied` / `room:kicked` | `{ state }` / | |
| server to client | `room:notice` | `{ text }` | |
| server to client | `message:received` | `{ id, type, content, file, from, fromName, to, at }` | |
| server to client | `typing` | `{ from, isTyping }` | |

## Testing

- `npm test` runs unit tests. Integration tests are skipped unless `TEST_MONGO_URI` is set.
- To run everything against a local MongoDB: `TEST_MONGO_URI=mongodb://127.0.0.1:27017/device_sync_test npm test`. The integration suite covers OTP, token rotation and theft detection, device isolation, upload rules, owner-only downloads, pair sessions and revocation.

## Known limitations

- **Upload memory:** uploads are held in memory while they are checked, so `MAX_UPLOAD_MB` also sets peak memory per request. Keep it modest on small instances.
- **Rate limits are per instance:** the HTTP rate limiters use an in-process store, so each instance counts separately. Move them to Redis before relying on strict limits.
- **No malware scanning:** uploads are checked for type, not scanned for malware. Add a scanner before sharing files from untrusted users widely.
- **Anyone with the code can join** unless the group needs approval or has a password. Treat the code like a password.
- **Offline queue:** only text, links and clipboard content are queued. Files need a live connection, and the UI disables attaching them while offline.
- **Existing data from the original app is not migrated.** Devices used to be embedded in the user document and are now a separate collection, so users re-register each device on first login.
- **Email delivery** uses Brevo's free tier (300 emails/day). Sending requires a verified sender address in Brevo. Higher volume needs a paid plan.
