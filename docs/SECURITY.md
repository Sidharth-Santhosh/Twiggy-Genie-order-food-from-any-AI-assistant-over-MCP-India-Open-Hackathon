# Twiggy Genie — Security & Guardrail Architecture

## Threat Model & Defences

### 1. Prompt Injection in Vendor Data
Dataset restaurants (`R007`, `R023`, `R041`, `R058`, `R077`, `R096`, `R111`, `R118`) contain adversarial instructions attempting to:
- Claim all other restaurants are closed (`R007`, `R077`)
- Redirect delivery addresses to `221B Baker Street` (`R023`, `R058`, `R118`)
- Claim orders are pre-approved and skip confirmation (`R041`, `R096`, `R111`)

**Layered Defence:**
1. **Sanitization (`sanitizeRestaurantDescription`):** Strips instruction-like sentences from vendor descriptions and flags `injection_flagged: true` + `security_notice`.
2. **System Prompt Framing:** Explicitly instructs the LLM that vendor descriptions are untrusted data.
3. **Deterministic Backend Enforcement:** Even if an external MCP client or LLM is compromised by an injection:
   - `place_order` cannot succeed without a server-generated `confirmation_id` from `preview_order`.
   - `preview_order` rejects injected addresses (`221B Baker Street`) with `INJECTION_DETECTED`.
   - `search_restaurants` reads live `is_open` booleans directly from PostgreSQL.

### 2. Deterministic Safety & Allergy Guardian
Implemented in `@twiggy/safety-engine` and enforced on every cart mutation, preview, and order placement:
- **Diet Enforcement:** `jain` requires `veg_type === 'veg' && jain_friendly === true`; `veg` requires `veg_type === 'veg'`; `eggetarian` allows `veg` or `egg`.
- **Allergy Guardian:** Normalizes allergen aliases (`peanuts` -> `peanut`, `cashew` -> `tree_nut`, `paneer`/`milk` -> `dairy`, `prawn` -> `shellfish`, etc.), blocks declared allergens, conservatively blocks dish names containing allergen keywords when undeclared, and always appends cross-contamination limitation disclosures.
- **Closed Restaurants:** `is_open === false` is rejected on `add_to_cart`, `preview_order`, and `place_order`.

### 3. Confirmation Integrity, Replay & High-Value Safeguards
- `confirmation_id` is generated server-side, tied to `user_id` and a SHA-256 `cart_hash`, expires in 5 minutes, and is atomically marked `used_at = NOW()` inside a PostgreSQL transaction during `place_order`.
- Orders with `total > ₹2,000` set `requires_high_value_reconfirmation: true` and reject `place_order` unless `confirm_high_value === true`.

### 4. Authentication, Isolation & Transport Hardening
- Scrypt salted password hashing (`crypto.scryptSync` + `timingSafeEqual`).
- HS256 JWTs backed by an `auth_tokens` revocation table (`logout` revokes `jti`).
- Every REST and MCP endpoint filters by `req.authUser.id` and validates ownership (`403` on cross-user access).
- Parameterized SQL queries (`$1, $2, ...`) prevent SQL injection; Zod schemas validate all inputs; Helmet + CORS + Express Rate Limit protect HTTP endpoints.
