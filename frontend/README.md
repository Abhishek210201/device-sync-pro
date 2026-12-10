# Device Sync Pro: Frontend

React 19, Vite 8, Tailwind CSS 3, React Router 7, Axios, Socket.IO client, Lucide icons.

## Scripts

```bash
npm install
npm run dev      # http://localhost:5173 (proxies /api and /socket.io to :5000)
npm run build    # production bundle in dist/, served by the backend
npm test         # Vitest + React Testing Library
```

For local development, copy `.env.example` to `.env`. Set `VITE_API_PROXY` to the backend origin; it defaults to `http://localhost:5000`.

## Structure

```
src/
├── App.jsx                 routes and layout
├── main.jsx                providers (Router, Auth)
├── context/AuthContext     session state, sign-in, sign-out
├── components/             AppShell, ProtectedRoute, ui kit (Button, Card, Field, ConfirmDialog...)
├── pages/                  Landing, Login, Dashboard, Files, Share, Devices, Settings, NotFound
└── lib/
    ├── api.js              Axios client, in-memory access token, refresh on 401, file download
    ├── socket.js           Socket.IO client that reads the latest token on every reconnect
    └── format.js           bytes, relative time, phone normalisation, device labels
```

## Security notes

- The access token is kept in memory only. Reloading the page restores the session through the httpOnly refresh cookie.
- Files are downloaded through the API with a Bearer token, so no file URL is ever public.
- User content is rendered by React (escaped by default). There is no `dangerouslySetInnerHTML`.

## Offline behaviour

- Text, links and clipboard content typed while offline are queued in localStorage and sent when the connection returns. The queue holds up to 200 items for 24 hours.
- Files are never queued. The attach button is disabled while offline, and `enqueue()` refuses file messages.
