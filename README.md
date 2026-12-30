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


## Shopping cart and PhonePe QR checkout
The checkout feature is added in `shop.js`. It uses:
- A browser cart for product selection and quantity changes.
- A Postgres RPC (`create_roopam_order`) that calculates the order total from current database prices.
- Customer-owned orders and private payment-proof uploads protected by RLS.
- An administrator panel to upload the PhonePe QR, set the UPI ID/instructions, review proofs, and approve/reject payments.
- Stock is deducted only when an administrator marks an order as paid.

### One-time checkout database setup
After the existing base schema and customer profile table are present, run `supabase/checkout.sql` once in the ROOPAM-JEWELLERY project's SQL Editor. This creates the orders/settings tables, restricted RPC functions, RLS policies, and Storage buckets. Do not run it in another project.

### Deploy the website
After the database script has been run, download the latest repository ZIP, extract it, open Command Prompt in the website folder, and run:
```bash
npx wrangler deploy
```
Then sign in as the administrator, upload the PhonePe QR image, enter the UPI ID if desired, and save the payment settings. Test with a small-value order before accepting real customer payments.

**Manual payment verification:** the website does not connect to PhonePe's payment network. Customers upload a screenshot/receipt; the administrator must independently confirm the exact credit in PhonePe or the bank account before approving the order. A screenshot alone is not proof of payment.
