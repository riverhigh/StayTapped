# Connecting KoraStay OS to Supabase

This repository is structured so you can swap from the built-in local JSON store (`data/store.json`) to **Supabase PostgreSQL + Supabase Auth + Supabase Realtime** without changing any UI component or role route.

## 1. Run the Migration
1. Create a Supabase project.
2. Open **SQL Editor** and run `supabase/migrations/001_init_hospitality_os.sql`.
3. This creates all multi-tenant tables, indexes, `SECURITY DEFINER` role/tenant helpers, deny-by-default Row Level Security (RLS) policies, and enables `supabase_realtime` publications (zero polling).

## 2. Configure Server Environment Variables
Keep all privileged keys server-side only (never `VITE_`):
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` (used only by the backend API and ESP32 Edge Function webhook)
- `ESP32_WEBHOOK_SECRET` (shared secret verified in the `X-Device-Secret` header)
- `ADMIN_PASSCODE` (optional override for Owner login/setup)

## 3. Keep the Frontend Zero-Trust
- Public NFC guest actions (`/:propertySlug/:unitSlug`) must always call the backend API / Edge Function so order prices and totals are computed from `public.menu_items` on the server.
- Staff endpoints always validate the session token, `staff_users.is_active`, `staff_users.property_id`, and exact `staff_users.role`.
- Real-time delivery uses SSE today (`GET /api/staff/events` via single-use ticket and `GET /api/public/events/:property/:unit`) and maps 1:1 to Supabase Realtime channels filtered by `property_id` and station/role.
