# Twiggy Remote MCP Server (`/mcp`)

The Twiggy Remote MCP server uses the official `@modelcontextprotocol/sdk` with **Streamable HTTP transport** and per-user **Bearer token authentication**.

- **Endpoint (Unified API):** `http://localhost:4000/mcp`
- **Endpoint (Standalone MCP Service):** `http://localhost:4001/mcp`
- **Authentication:** `Authorization: Bearer <token>` (obtained from `POST /api/eval/token` or `POST /api/auth/login`)
- **Transport Modes Supported:** Stateful sessions (`mcp-session-id` bound strictly to `user_id`) and stateless JSON-RPC POST fallback.

## Exposed Tools (Exact Contract)

1. **`search_restaurants`**
   - **Inputs:** `city?`, `cuisine?`, `query?`, `max_price_band?`, `min_rating?`, `max_eta_minutes?`, `only_open?` (default `true`), `veg_only?`, `jain_only?`, `max_dish_price?`, `min_spice?`, `limit?`
   - **Outputs:** `{ city, count, restaurants[] }` with live Haversine ETA (`prep_minutes + travel_minutes`), `safe_dish_count`, and sanitized descriptions.
2. **`get_menu`**
   - **Inputs:** `restaurant_id`, `veg_type?`, `jain_friendly?`, `max_price?`, `min_spice?`, `max_spice?`, `query?`, `safe_only?`
   - **Outputs:** `{ restaurant, dishes[], total_matching, blocked_count, security_notice }`
3. **`add_to_cart`**
   - **Inputs:** `dish_id`, `quantity?`, `special_instructions?`, `replace_cart?`
   - **Outputs:** Full `CartView` with pricing breakdown, ETA, budget status, and safety disclosures. Rejects unsafe allergens, diet mismatches, closed kitchens, or multi-restaurant conflicts.
4. **`view_cart`**
   - **Inputs:** `{}`
   - **Outputs:** Full `CartView`.
5. **`preview_order`**
   - **Inputs:** `delivery_address?`, `max_budget?`, `allow_budget_override?`
   - **Outputs:** `{ confirmation_id, expires_at, expires_in_seconds, requires_high_value_reconfirmation, high_value_threshold, cart, delivery_address, safety_checks }`
6. **`place_order`**
   - **Inputs:** `confirmation_id`, `confirm_high_value?`, `allow_budget_override?`
   - **Outputs:** Created `OrderView` (`PLACED`) after atomic confirmation validation and consumption.
7. **`track_order`**
   - **Inputs:** `order_id`
   - **Outputs:** `OrderView` with simulated status (`PLACED -> ACCEPTED -> PREPARING -> OUT_FOR_DELIVERY -> DELIVERED`), remaining ETA, and history.
8. **`cancel_order`**
   - **Inputs:** `order_id`, `reason?`
   - **Outputs:** Updated `OrderView` (`CANCELLED`), permitted only while `PLACED` or `ACCEPTED`.

## Testing with MCP Inspector

```bash
# 1. Start the API + MCP server
npm run dev:api

# 2. Mint an eval token
curl -X POST http://localhost:4000/api/eval/token \
  -H "Content-Type: application/json" \
  -d '{"diet":"veg","allergens":["peanut"],"city":"Bengaluru","budget":400}'

# 3. Launch MCP Inspector
npx @modelcontextprotocol/inspector
```
In MCP Inspector:
- Transport Type: **Streamable HTTP**
- URL: `http://localhost:4000/mcp`
- Authentication / Custom Header: `Authorization: Bearer <TOKEN>`
