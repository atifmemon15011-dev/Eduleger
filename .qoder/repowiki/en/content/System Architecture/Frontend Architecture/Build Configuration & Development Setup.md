# Build Configuration & Development Setup

<cite>
**Referenced Files in This Document**   
- [vite.config.js](file://frontend/vite.config.js)
- [package.json](file://frontend/package.json)
- [index.html](file://frontend/index.html)
- [main.jsx](file://frontend/src/main.jsx)
- [index.css](file://frontend/src/index.css)
- [api.js](file://frontend/src/lib/api.js)
- [.p211_proxy_c6719b4.mjs](file://frontend/.p211_proxy_c6719b4.mjs)
- [config.py](file://backend/app/config.py)
</cite>

## Table of Contents
1. [Introduction](#introduction)
2. [Project Structure](#project-structure)
3. [Core Components](#core-components)
4. [Architecture Overview](#architecture-overview)
5. [Detailed Component Analysis](#detailed-component-analysis)
6. [Dependency Analysis](#dependency-analysis)
7. [Performance Considerations](#performance-considerations)
8. [Troubleshooting Guide](#troubleshooting-guide)
9. [Conclusion](#conclusion)
10. [Appendices](#appendices)

## Introduction
This document explains the build configuration and development environment setup for the EduLedger frontend. It covers Vite options, TailwindCSS integration, proxy settings for backend integration, HTML template structure, asset management, package dependencies, build scripts, environment variables, development workflow, debugging, production builds, code splitting, and performance optimization strategies.

## Project Structure
The frontend is a React application built with Vite and styled with TailwindCSS v4. The entry point is an HTML file that loads a module script, which mounts the React application and imports global styles.

```mermaid
graph TB
HTML["frontend/index.html"] --> MainJS["frontend/src/main.jsx"]
MainJS --> AppJS["frontend/src/App.jsx"]
MainJS --> CSS["frontend/src/index.css"]
CSS --> Tailwind["@tailwindcss/vite + tailwindcss"]
MainJS --> Router["react-router-dom"]
```

**Diagram sources**
- [index.html:1-13](file://frontend/index.html#L1-L13)
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [index.css:1-43](file://frontend/src/index.css#L1-L43)

**Section sources**
- [index.html:1-13](file://frontend/index.html#L1-L13)
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [index.css:1-43](file://frontend/src/index.css#L1-L43)

## Core Components
- Vite configuration defines plugins, dev server port, and API/WebSocket proxies.
- TailwindCSS is integrated via the Vite plugin and a root CSS file defining design tokens.
- The React app is mounted by the entry script and uses React Router.
- API calls are centralized in a fetch wrapper that assumes same-origin `/api` routes during development.

Key responsibilities:
- `vite.config.js`: Plugins, dev server, proxy rules.
- `package.json`: Scripts, runtime dependencies, dev dependencies, Node engine.
- `index.html`: Minimal HTML shell and module entry.
- `src/main.jsx`: React bootstrap and routing.
- `src/index.css`: Tailwind import and theme tokens.
- `src/lib/api.js`: Authenticated API client and error handling.

**Section sources**
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)
- [package.json:1-28](file://frontend/package.json#L1-L28)
- [index.html:1-13](file://frontend/index.html#L1-L13)
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)
- [index.css:1-43](file://frontend/src/index.css#L1-L43)
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

## Architecture Overview
During development, the Vite dev server serves the SPA and proxies HTTP and WebSocket requests to the Flask backend. In production, Vite builds static assets served by a web server or CDN; the backend must be reachable at the configured base path.

```mermaid
sequenceDiagram
participant Browser as "Browser"
participant Vite as "Vite Dev Server<br/>port 5173"
participant Backend as "Flask Backend<br/>port 5000"
Browser->>Vite : GET / (HTML + JS)
Vite-->>Browser : index.html, main.jsx, modules
Browser->>Vite : GET /api/v1/...
Vite->>Backend : Forward /api/* to http : //localhost : 5000
Backend-->>Vite : JSON response
Vite-->>Browser : Response
Browser->>Vite : WS /socket.io/...
Vite->>Backend : Upgrade to WebSocket
Backend-->>Vite : Socket.IO frames
Vite-->>Browser : Real-time events
```

**Diagram sources**
- [vite.config.js:8-25](file://frontend/vite.config.js#L8-L25)
- [api.js:1-10](file://frontend/src/lib/api.js#L1-L10)

## Detailed Component Analysis

### Vite Configuration
- Plugins: React and TailwindCSS v4.
- Dev server:
  - Port: 5173.
  - Proxy `/api` to Flask backend at `http://localhost:5000`.
  - Proxy `/socket.io` to Flask backend with WebSocket upgrade enabled.

```mermaid
flowchart TD
Start(["Vite config loaded"]) --> Plugins["Enable react() and tailwindcss()"]
Plugins --> Server["Configure dev server"]
Server --> Port["Set port 5173"]
Server --> ProxyAPI["Proxy '/api' -> localhost:5000"]
Server --> ProxyWS["Proxy '/socket.io' -> localhost:5000<br/>with ws:true"]
ProxyAPI --> End(["Dev server ready"])
ProxyWS --> End
```

**Diagram sources**
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)

**Section sources**
- [vite.config.js:1-27](file://frontend/vite.config.js#L1-L27)

### TailwindCSS Integration
- TailwindCSS v4 is used through `@tailwindcss/vite`.
- Root CSS imports Tailwind and declares design tokens under `@theme`, including brand colors, semantic colors, neutrals, and animations.
- Legacy scaffold styles are preserved for older components.

```mermaid
flowchart TD
Entry["src/index.css"] --> Import["@import 'tailwindcss'"]
Import --> Theme["@theme tokens<br/>colors, animations"]
Theme --> Utilities["Tailwind utilities available globally"]
Entry --> Legacy["Legacy layout classes"]
```

**Diagram sources**
- [index.css:1-43](file://frontend/src/index.css#L1-L43)
- [index.css:45-211](file://frontend/src/index.css#L45-L211)

**Section sources**
- [index.css:1-43](file://frontend/src/index.css#L1-L43)
- [index.css:45-211](file://frontend/src/index.css#L45-L211)

### HTML Template and Application Bootstrap
- `index.html` provides the minimal shell and mounts the React app via a module script.
- `main.jsx` creates the React root, wraps the app in `BrowserRouter`, and imports global styles.

```mermaid
sequenceDiagram
participant HTML as "index.html"
participant Vite as "Vite HMR"
participant Main as "main.jsx"
participant React as "ReactDOM"
HTML->>Vite : Load /src/main.jsx
Vite-->>Main : Transpiled module
Main->>React : createRoot(#root)
React-->>HTML : Render App inside #root
```

**Diagram sources**
- [index.html:8-11](file://frontend/index.html#L8-L11)
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)

**Section sources**
- [index.html:1-13](file://frontend/index.html#L1-L13)
- [main.jsx:1-15](file://frontend/src/main.jsx#L1-L15)

### API Client and Backend Integration
- The API client targets `/api/v1` and attaches Bearer tokens when present.
- During development, Vite proxies `/api` to the Flask backend so CORS is not required.
- Non-2xx responses throw a typed `ApiError`; 401 without specific checks clears the session and redirects to login.
- File downloads use a helper that extracts filenames from `Content-Disposition`.

```mermaid
flowchart TD
Call["api(path, options)"] --> Token["Attach Authorization if token exists"]
Token --> Fetch["fetch('/api/v1' + path)"]
Fetch --> NetworkErr{"Network error?"}
NetworkErr --> |Yes| ThrowNet["Throw ApiError(network_error)"]
NetworkErr --> |No| Parse["Parse JSON payload"]
Parse --> Ok{"response.ok?"}
Ok --> |No| Handle401{"status == 401 and not substitute_token?"}
Handle401 --> |Yes| Logout["logout() + redirect /login"]
Handle401 --> |No| ThrowErr["Throw ApiError(status, payload)"]
Ok --> |Yes| Return["Return payload"]
```

**Diagram sources**
- [api.js:10-64](file://frontend/src/lib/api.js#L10-L64)

**Section sources**
- [api.js:1-106](file://frontend/src/lib/api.js#L1-L106)

### Environment Variables and CORS
- Frontend: No explicit `VITE_` variables are referenced in the analyzed files. The client uses relative `/api/v1` paths, relying on Vite’s dev proxy.
- Backend: Loads `.env` from the backend directory and exposes many environment-driven settings, including CORS origins defaulting to `http://localhost:5173`.

Recommended local environment variables for the backend include database URL, Redis URL, JWT secrets, blockchain endpoints, IPFS settings, and SMTP credentials. For local development, ensure CORS allows the Vite origin.

**Section sources**
- [config.py:1-21](file://backend/app/config.py#L1-L21)
- [config.py:23-173](file://backend/app/config.py#L23-L173)

### Alternative Proxy Override
An isolated override file demonstrates how to merge additional Vite server options such as host binding, strict port enforcement, and different backend ports. This can be useful when running multiple instances or integrating with other services.

```mermaid
flowchart TD
Base["vite.config.js"] --> Merge[".p211_proxy_c6719b4.mjs merges config"]
Merge --> Host["host: 127.0.0.1"]
Merge --> Port["port: 5174, strictPort: true"]
Merge --> Proxies["Override proxies to 127.0.0.1:5011"]
```

**Diagram sources**
- [.p211_proxy_c6719b4.mjs:1-15](file://frontend/.p211_proxy_c6719b4.mjs#L1-L15)

**Section sources**
- [.p211_proxy_c6719b4.mjs:1-15](file://frontend/.p211_proxy_c6719b4.mjs#L1-L15)

## Dependency Analysis
The frontend depends on React, React Router, Socket.IO client, QR scanning library, and TailwindCSS tooling. Vite and its React plugin are dev dependencies.

```mermaid
graph LR
Pkg["frontend/package.json"] --> Runtime["Runtime deps:<br/>react, react-dom, react-router-dom,<br/>socket.io-client, jsqr,<br/>tailwindcss, @tailwindcss/vite"]
Pkg --> DevDeps["Dev deps:<br/>vite, @vitejs/plugin-react"]
Pkg --> Engines["engines.node >= 18"]
```

**Diagram sources**
- [package.json:1-28](file://frontend/package.json#L1-L28)

**Section sources**
- [package.json:1-28](file://frontend/package.json#L1-L28)

## Performance Considerations
- Code splitting: Vite automatically splits code by route and dynamic imports. Ensure page-level components are imported lazily where appropriate to reduce initial bundle size.
- Asset optimization: Vite optimizes images and fonts by default. Prefer modern formats (WebP/AVIF) and responsive images.
- Tree-shaking: Keep side-effect-free modules and avoid importing entire libraries when small parts suffice.
- Caching: Production builds emit hashed filenames; configure long-term caching headers on your hosting platform.
- Bundle analysis: Use tools like `rollup-plugin-visualizer` or Vite’s built-in profiling to identify large dependencies.
- Tailwind purge: Tailwind v4 generates only used utilities based on source scanning; keep unused styles out of the project to minimize CSS size.

[No sources needed since this section provides general guidance]

## Troubleshooting Guide
Common issues and resolutions:
- Backend unreachable from frontend:
  - Verify Flask is running on port 5000.
  - Confirm Vite proxies `/api` and `/socket.io` correctly.
  - Check browser console for network errors and ensure no CORS blocks in production.
- WebSocket connection failures:
  - Ensure `/socket.io` proxy has `ws: true`.
  - Validate backend Socket.IO configuration and CORS.
- Authentication redirects:
  - A 401 response triggers logout and redirect to `/login`. Inspect token storage and expiration logic.
- Tailwind styles missing:
  - Ensure `src/index.css` imports Tailwind and the Vite plugin is active.
  - Verify class names exist in source files so Tailwind includes them.
- Port conflicts:
  - Change the dev server port in Vite config or use the override file to bind to a specific host/port.

**Section sources**
- [vite.config.js:8-25](file://frontend/vite.config.js#L8-L25)
- [api.js:24-64](file://frontend/src/lib/api.js#L24-L64)
- [index.css:1-43](file://frontend/src/index.css#L1-L43)

## Conclusion
The EduLedger frontend uses Vite for fast development and optimized production builds, integrates TailwindCSS v4 for consistent styling, and proxies API and WebSocket traffic to a Flask backend during development. The setup emphasizes simplicity and reliability: relative API paths, a single proxy configuration, and clear separation between runtime and dev dependencies. For production, serve the built assets statically and ensure the backend is accessible at the expected base path.

[No sources needed since this section summarizes without analyzing specific files]

## Appendices

### Build Scripts and Commands
- Development: `npm run dev` starts Vite on port 5173 with hot module replacement.
- Build: `npm run build` produces optimized static assets.
- Preview: `npm run preview` serves the built output locally.

**Section sources**
- [package.json:9-13](file://frontend/package.json#L9-L13)

### Environment Variable Reference
Frontend:
- No `VITE_` variables are referenced in the analyzed files; the client uses relative `/api/v1` paths.

Backend (selected):
- Database: `DB_URL`
- Redis: `REDIS_URL`
- JWT: `JWT_SECRET`, `JWT_EXPIRES_HOURS`
- CORS: `CORS_ORIGINS` (default includes `http://localhost:5173`)
- Blockchain: `HARDHAT_RPC_URL`, `CHAIN_ID`, contract addresses
- IPFS: `IPFS_API_URL`, `IPFS_GATEWAY_URL`, `WEB3_STORAGE_TOKEN`
- Email: `SMTP_HOST`, `SMTP_PORT`, `SMTP_USERNAME`, `SMTP_PASSWORD`, `SMTP_FROM`, `SMTP_USE_TLS`

**Section sources**
- [config.py:23-173](file://backend/app/config.py#L23-L173)

### Development Workflow
1. Install dependencies: `npm install`
2. Start backend (Flask) on port 5000.
3. Start frontend: `npm run dev`
4. Open `http://localhost:5173` in the browser.
5. API calls resolve to the backend via Vite proxy.
6. For alternate setups, use the proxy override file to change host/port and backend target.

**Section sources**
- [vite.config.js:8-25](file://frontend/vite.config.js#L8-L25)
- [.p211_proxy_c6719b4.mjs:1-15](file://frontend/.p211_proxy_c6719b4.mjs#L1-L15)