# REST API

Base URL `http://localhost:4000/api`. Full machine-readable spec: [`openapi.yaml`](openapi.yaml), browsable at
**`/api/docs`** (Swagger UI) when the backend is running.

**Conventions**
* Auth: `Authorization: Bearer <JWT>` (from `/auth/login`, expires after `JWT_EXPIRES_IN`).
* Success: `{ "success": true, "data": … }`
* Error: `{ "success": false, "message": "Room is no longer available", "errors": [{ "field", "message" }] }` — no stack traces.
* Status codes: 400 validation · 401 not logged in / bad token · 403 wrong role or KYC not approved · 404 not found or not yours · 409 conflict (sold out, duplicate, has history) · 503 ML service unavailable.
* Lists support `page` / `pageSize`.

## Auth
| Method | Path | Role | Body / notes |
|---|---|---|---|
| POST | `/auth/register/start` | public | `{email}` → 201 `{email, expiresInSeconds, resendInSeconds}`. Emails a 6-digit code (Gmail SMTP). No account is created. Registered email → 409; email not configured → 503 `EMAIL_NOT_CONFIGURED`; rate-limited |
| POST | `/auth/register/resend` | public | `{email}` — new code replacing the old one; 60 s cooldown and hourly cap → 429 `{retryAfterSeconds}` |
| POST | `/auth/register/verify` | public | `{email, otp}` → `{email, registrationToken}` (valid 30 min). Wrong code → 400 with attempts left; expired → 400; 5 wrong codes → 429 |
| POST | `/auth/register/complete` | public | multipart: `registrationToken, role: TRAVELLER\|MANAGER, name, displayName?, phone (required for MANAGER), password, confirmPassword?, photo?` (JPG/PNG/WebP ≤ 2 MB). Creates the verified account; the token works once. Managers start `PENDING` (KYC still required) |
| POST | `/auth/login` | public | `{email, password, role?: TRAVELLER\|MANAGER\|ADMIN}` → `{token, user}`. `role` is the portal chosen on the login page; a mismatch returns 403 naming the correct portal (checked only after the password). Suspended accounts get 403. Unverified email (accounts from before email-first registration) → 403 `{code: "EMAIL_NOT_VERIFIED"}`; register again to verify. Response `user` includes `displayName` and `avatarUrl`. Rate-limited |
| GET | `/auth/me` | any | current user |

## Hotels (public read)
| Method | Path | Notes |
|---|---|---|
| GET | `/hotels` | `search, area, minPrice, maxPrice, minGreen, sort=rating\|price_asc\|price_desc\|green, page, pageSize` |
| GET | `/hotels/:id` | rooms, aspect scores, green score breakdown, rating |
| GET | `/hotels/:id/rooms` | room types |
| GET | `/hotels/:id/nearby` | `category, radius` (km, 0.1–5) |
| GET | `/hotels/:id/reviews` | paginated + sentiment summary + flagged count |

## Traveller (role TRAVELLER)
| Method | Path | Notes |
|---|---|---|
| GET/PUT | `/travellers/me/preferences` | budget range, area, room type, facilities, interests, aspect weights (0–5), travellers, trip duration |
| GET | `/travellers/me/dashboard` | upcoming/recent bookings, favourites, greenest, recommendations |
| GET/POST/DELETE | `/travellers/me/favourites[/:hotelId]` | |
| GET | `/recommendations?limit=` | hybrid scores, reasons, `coldStart`, weights |
| POST | `/trips/plan` | `{hotelId \| destination, startDate, days ≤ 14, budget, travellers, interests}` |
| GET | `/hotels/:id/rooms/:roomId/quote?checkIn&checkOut&guests` | dynamic quote + `quoteToken` |
| POST | `/bookings` | `{quoteToken}` → 201 booking · 409 `Room is no longer available` · 409 quote reused · 400 quote expired |
| GET | `/bookings`, `/bookings/:id` | own bookings only |
| POST | `/bookings/:id/cancel` | only within the free-cancellation window |
| POST | `/hotels/:id/reviews` | `{rating, title?, text}`; analysed and possibly flagged |
| POST | `/reviews/analyze` | `{text, rating?}` → sentiment, aspects, inconsistency (any logged-in user) |
| POST | `/chat` | `{message, hotelId?}` → `{reply, intent, confidence, hotel}` (any logged-in user) |

Example quote response (trimmed):
```json
{ "basePrice": 4000, "averageMultiplier": 1.2, "averageNightlyPrice": 4800, "totalPrice": 9600,
  "nights": [{ "date": "2026-12-01", "multiplier": 1.2, "price": 4800, "demand": "High", "roomsRemaining": 2, "daysBeforeArrival": 7 }],
  "pricingModel": { "name": "q-learning", "version": "pricing-20261124…" }, "quoteToken": "eyJ…" }
```

## Manager (role MANAGER; everything except KYC requires `managerStatus = APPROVED`)
| Method | Path | Notes |
|---|---|---|
| POST | `/kyc` | multipart: `fullName, phone, businessName, propertyAddress, idDocument, propertyDocument` (PDF/JPG/PNG ≤ `MAX_UPLOAD_MB`) |
| GET | `/manager/kyc` | status + history (works while pending) |
| GET/POST | `/manager/hotels` | list / create |
| GET/PUT/DELETE | `/manager/hotels/:id` | own hotels only; delete → 409 if booking history |
| POST | `/manager/hotels/:id/panorama`, `/manager/rooms/:id/panorama` | multipart `panorama` image |
| GET/POST | `/manager/rooms` | `?hotelId=`; create initialises 365 calendar nights |
| PUT/DELETE | `/manager/rooms/:id` | unit changes propagate to future nights (409 if below booked) |
| GET/PUT | `/manager/rooms/:id/calendar` | availability; `{from, to, price \| null}` nightly base-price override |
| GET | `/manager/bookings` | reservations at own hotels: `status, when=upcoming\|in_house\|past, search` (guest name/email/booking #), `from, to` (check-in), `hotelId, page` → items + summary |
| PATCH | `/manager/bookings/:id` | `{action: 'cancel', reason}` (reason required; inventory released in a transaction) or `{action: 'complete'}` (on/after check-in) |
| GET | `/manager/analytics/overview` | KPIs, monthly series, occupancy, alerts, demand forecast (`?hotelId=`) |
| GET | `/manager/analytics/cancellation` | rate, monthly trend, channels, upcoming-booking risk, metrics |
| POST | `/manager/analytics/cancellation/predict` | D1 booking features → probability + risk |
| GET | `/manager/analytics/adr` | current / monthly / predicted ADR |
| POST | `/manager/analytics/adr/predict` | D1 features → ADR (EUR) |
| GET | `/manager/analytics/demand` | weekly arrivals + 12-week forecast |
| GET | `/manager/analytics/models` | locally evaluated metrics + paper references |
| GET | `/manager/growth` | ranked neighbourhood forecasts |
| CRUD | `/manager/inventory[/:id]`, `PATCH /:id/quantity {delta}` | hotel stock; `?search&alert=LOW_STOCK\|EXPIRING_SOON\|EXPIRED&hotelId` |
| CRUD | `/manager/restaurant-inventory[/:id]`, `PATCH /:id/quantity` | restaurant stock (same contract) |

## Admin (role ADMIN)
| Method | Path | Notes |
|---|---|---|
| GET | `/admin/stats` | KYC counts, flagged reviews |
| GET | `/admin/analytics` | system-wide KPIs, monthly bookings/revenue, top hotels, registrations |
| GET | `/admin/users?role&status=ACTIVE\|SUSPENDED&search&page` | all accounts (no password hashes) with booking counts |
| PATCH | `/admin/users/:id/status` | `{isActive}` — suspend/reactivate (not yourself, not admins); suspended users are signed out immediately |
| GET | `/admin/managers?status&search` | managers with KYC status, latest application, hotel/room counts |
| GET | `/admin/hotels?search&status=ACTIVE\|HIDDEN&page` | all listings with manager, units, bookings, rating, green score |
| PATCH | `/admin/hotels/:id/status` | `{isActive, reason?}` — hide/restore a listing (hidden hotels vanish from search, details, quotes, recommendations, chatbot and planner; the manager still sees it) |
| GET | `/admin/bookings` | platform-wide bookings, same filters as manager bookings + `includeDemo=false` |
| GET | `/admin/activity?action&page` | activity log (registrations, KYC decisions, hotel/room changes, bookings, admin actions) |
| GET | `/admin/kyc?status=PENDING\|APPROVED\|REJECTED\|ALL` | requests (document paths never exposed) |
| PATCH | `/admin/kyc/:id` | `{status: APPROVED\|REJECTED, reason}` — reason required to reject; 409 if already reviewed |
| GET | `/kyc/:id/documents/:which` | `which = id\|property`; streams the private file (admin or owning manager) |
| GET | `/admin/reviews/flagged` | inconsistency-flagged reviews |
| PATCH | `/admin/reviews/:id` | `{moderationStatus: APPROVED\|HIDDEN\|FLAGGED}` |

`GET /api/health` reports API, ML service and external-API status.


## Personal information (`/me`, traveller or manager, own account only)

| Method | Path | Body / notes |
|---|---|---|
| GET | `/me/profile` | name, displayName, email, emailVerified, pendingEmail, phone, dateOfBirth, nationality, gender, address{line1,line2,city,state,postalCode,country}, avatarUrl |
| PATCH | `/me/profile` | any of `name, displayName, phone ("+91 9876543210"), dateOfBirth (YYYY-MM-DD, age 13-120), nationality (ISO-2), gender (MALE\|FEMALE\|NON_BINARY\|PREFER_NOT_TO_SAY\|OTHER), address`. `''`/`null` clears optional fields. India: valid state/UT and 6-digit PIN. Email cannot be changed here. Managers cannot remove their phone |
| POST / DELETE | `/me/avatar` | multipart `avatar` (JPG/PNG/WebP ≤ 2 MB, content checked) / remove |
| PUT | `/me/password` | `{currentPassword, newPassword}` |
| POST | `/me/email-change` | `{newEmail, currentPassword}` — emails a code to the NEW address; the account email is unchanged until verified |
| POST | `/me/email-change/resend` | new code to the pending address (cooldown) |
| POST | `/me/email-change/verify` | `{otp}` — switches the account email; a notice is sent to the old address |
| DELETE | `/me/email-change` | cancel a pending change |
| GET | `/admin/email-status` | admin only: whether the SMTP login works (no credentials returned) |
