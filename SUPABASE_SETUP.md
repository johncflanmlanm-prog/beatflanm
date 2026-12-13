ouv# Independent Supabase installation

Each website installation must use its own Supabase project and its own hosting
environment. The application stores its database records, authentication users,
and uploaded files in the project configured for that installation.

## 1. Create a Supabase project

1. Create an account at [supabase.com](https://supabase.com).
2. Create a new project for this website installation. Choose a strong database
   password and keep it outside the source repository.
3. In **Project Settings → API**, copy the **Project URL** and the
   **publishable key** (or the legacy `anon` key). The browser only needs this
   public key; never put a `service_role` or secret key in a `VITE_` variable.

## 2. Configure environment variables

Create `.env.local` for local development by copying `.env.example`. Set the
values below to credentials from this installation's project:

```dotenv
VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<your-publishable-or-anon-key>

# Server-side aliases for TanStack Start
SUPABASE_URL=https://<your-project-ref>.supabase.co
SUPABASE_ANON_KEY=<your-publishable-or-anon-key>
```

The legacy `VITE_SUPABASE_PUBLISHABLE_KEY` and
`SUPABASE_PUBLISHABLE_KEY` names remain supported for existing installations.
Do not commit `.env.local`.

## 3. Apply the database migrations

Install the Supabase CLI, then from the repository root run:

```sh
npx supabase login
npx supabase link --project-ref <your-project-ref>
npx supabase db push
```

`supabase db push` applies the checked-in migrations in timestamp order. They
create the application schema, relationships, indexes, functions, triggers,
row-level security (RLS) policies, and storage policies. The final schema
includes `profiles`, `user_roles`, `beats`, `beat_stats`, `likes`, `comments`,
`cart_items` (including license fields), `purchase_requests`,
`analytics_events`, and `site_settings`.

The migrations add a default site-settings row and do not contain user accounts,
transactions, passwords, private records, or uploaded media from another
installation. No beat/demo catalogue content is seeded; add your own catalogue
after setup.

## 4. Set up storage

The migrations create these buckets and policies automatically:

| Bucket        | Visibility  | Used for                  |
| ------------- | ----------- | ------------------------- |
| `covers`      | Public read | Beat cover images         |
| `previews`    | Public read | Preview audio             |
| `masters`     | Private     | Licensed/master downloads |
| `site-assets` | Public read | Logos and site images     |

After applying migrations, verify these buckets under **Storage** in the
Supabase dashboard. Do not make `masters` public or weaken its policies. Admin
uploads use the configured project's storage.

## 5. Configure authentication

1. In **Authentication → URL Configuration**, set **Site URL** to the public
   domain for this installation.
2. Add the local and deployed domains to **Redirect URLs**, for example:
   `http://localhost:3000/**`, `https://your-domain.example/**`, and any
   Vercel preview pattern you intend to use.
3. Email/password registration, login, and password recovery use the current
   website origin. Password recovery returns to `/auth?mode=reset`.
4. Google sign-in is optional. To enable it, configure the Google provider under
   **Authentication → Providers**, add the Supabase callback URL shown by the
   dashboard to your Google OAuth client, and keep the website's `/auth` URL in
   the Supabase redirect allowlist.
5. Configure a production SMTP provider in **Authentication → SMTP Settings**
   before relying on confirmation or recovery emails at scale.

The first account created in a fresh project can claim the initial admin role
from `/admin`. Do this promptly; the one-time claim is unavailable after an
admin has been created.

## 6. Deploy independently

For Vercel, import the source into a new Vercel project. In that project's
environment-variable settings, add the same four values from step 2 for each
deployment environment you use (Production, Preview, and Development). Never
reuse another installation's Supabase values. Redeploy after changing them.

Then install dependencies, build, and deploy as usual:

```sh
npm ci
npm run build
```

The site's auth redirects and social metadata use the active request's domain,
so changing the deployment domain does not require editing source code. Add
that domain to Supabase's Site URL and Redirect URLs as described above.

Deploy the included Edge Functions to this same project if you use their
features:

```sh
npx supabase functions deploy admin-delete-user
npx supabase functions deploy import-youtube-metadata
```

Supabase provides the function runtime's project URL and server secrets. Keep
service-role/secret keys in Supabase's server-side secret settings only; never
add them to website environment variables prefixed with `VITE_`.

## Installation isolation checklist

- One hosting project and one Supabase project per customer/installation.
- Browser and server environment variables all point to that same Supabase
  project.
- Migrations are applied to that project before deploying the website.
- Each owner creates their own admin account and uploads their own media.
- Do not copy users, private rows, storage objects, or service-role keys from
  another installation.
