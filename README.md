# ROOPAM JEWELLERY

Premium online jewellery storefront and administrator product-management dashboard.

## Current stage
- Premium responsive storefront (ivory, champagne gold and deep maroon).
- Admin email/password sign-in using Supabase Auth.
- Product create, edit, delete and publish/unpublish.
- Multiple product image uploads to Supabase Storage.
- Public catalogue shows only published products.
- Row Level Security policies in `supabase/schema.sql`.

## Deploying the static site
This repository is designed for Cloudflare Pages. Use **Connect to Git** and select `snpvcet/roopam-jewellery-website`. Set the build command to blank and the output directory to `/` (root). Cloudflare will assign a Pages URL after deployment.

## Supabase setup (not yet connected)
1. Select or create the correct Supabase project for ROOPAM JEWELLERY. Do not assume the SRADDHAN CS project is the POS database.
2. In Supabase SQL Editor, review and run `supabase/schema.sql`.
3. Create the administrator account in Supabase Authentication (email/password).
4. Add that account's UUID to `public.admin_users` using the final SQL statement in the schema file.
5. Copy the project's URL and publishable/anon key into `config.js`. Never use a service_role/secret key in browser code.
6. Open the deployed site, select Admin and sign in.

## Important
- Do not commit secret keys or passwords.
- Keep the repository separate from the existing Streamlit POS.
- Database/POS synchronisation is a later phase; this first milestone only establishes the website and product catalogue.
- Test with a non-admin account before launch.
