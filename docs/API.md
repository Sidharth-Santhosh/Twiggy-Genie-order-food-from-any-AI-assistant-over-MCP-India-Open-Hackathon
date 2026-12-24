# Twiggy Commerce REST API Reference

Base URL: `http://localhost:4000/api`

All protected routes require `Authorization: Bearer <token>`.

## Evaluation & Authentication

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `POST` | `/api/eval/token` | Public | Create a fresh eval user (`diet`, `allergens`, `city`, `budget`) and return `{ token, user_id, expires_at, profile }`. |
| `POST` | `/api/auth/signup` | Public | Register user with safety profile and return JWT session token. |
| `POST` | `/api/auth/login` | Public | Authenticate user and issue revocable JWT token (`jti` persisted in `auth_tokens`). |
| `POST` | `/api/auth/logout` | Bearer | Revoke current token server-side (`revoked_at = NOW()`). |
| `GET` | `/api/profile` | Bearer | Return authenticated user profile. |
| `PATCH` | `/api/profile` | Bearer | Update `name`, `address`, `city`, `diet`, `allergens`, `default_budget`. |
| `GET` | `/api/preferences` | Bearer | Return non-binding past-order favorite restaurants and frequent dishes. |

## Catalog & Discovery

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/restaurants` | Optional | Search restaurants by `city`, `cuisine`, `query`, `max_price_band`, `min_rating`, `max_eta_minutes`, `only_open`, `veg_only`, `jain_only`. |
| `GET` | `/api/restaurants/:id/menu` | Optional | Fetch restaurant menu with per-dish safety flags (`is_safe_for_user`, `safety_block_reason`) and injection notice. |
| `GET` | `/api/dishes/search` | Bearer | Search safe dishes matching budget (including fees & GST) and ETA across open city kitchens. |

## Cart, Order Preview & Placement

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/cart` | Bearer | View active cart, itemized pricing (`delivery_fee`, `5%` GST), ETA, budget status, and allergen disclosure. |
| `POST` | `/api/cart/items` | Bearer | Add `dish_id` + `quantity`. Enforces open status, diet, allergens, and single-restaurant cart rule (`replace_cart` flag). |
| `PATCH` | `/api/cart/items/:dishId` | Bearer | Update quantity (or remove if `quantity <= 0`). |
| `DELETE` | `/api/cart` | Bearer | Empty cart. |
| `POST` | `/api/orders/preview` | Bearer | Revalidate cart & generate expiring (`5m`) `confirmation_id` + `requires_high_value_reconfirmation` (`> ₹2,000`). |
| `POST` | `/api/orders` | Bearer | Atomically consume `confirmation_id` and place order. |
| `GET` | `/api/orders` | Bearer | List user orders with deterministic simulator progress. |
| `GET` | `/api/orders/:id` | Bearer | Track single user-owned order. |
| `POST` | `/api/orders/:id/cancel` | Bearer | Cancel order (only permitted in `PLACED` or `ACCEPTED`). |
| `GET` | `/api/orders/stream/events` | Bearer / `?token=` | SSE stream pushing simulated order status transitions live. |

## Genie AI Agent

| Method | Path | Auth | Description |
| --- | --- | --- | --- |
| `GET` | `/api/conversations` | Bearer | List user chat sessions. |
| `POST` | `/api/conversations` | Bearer | Create a conversation session. |
| `GET` | `/api/conversations/:id/messages` | Bearer | Load conversation messages and MCP tool execution traces. |
| `POST` | `/api/agent/chat` | Bearer | Run Groq tool-calling agent (supports SSE streaming when `stream: true` or `Accept: text/event-stream`). |
