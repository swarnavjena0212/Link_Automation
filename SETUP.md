# Connect your database and login

About ten minutes. Until you finish, the dashboard keeps running on sample data.

1. **Create a project** at [supabase.com](https://supabase.com). Pick a region near you and save the database password somewhere safe.
2. **Create the tables.** In Supabase open **SQL Editor**, then paste and **Run** each file from `supabase/migrations`, oldest first, once each.
3. **Create your login.** Do this from the dashboard's own login page once step 6 passes.
4. **Decide who can join.** In the **Authentication** settings, **Allow new users to sign up** controls the "Create account" form. If only you should have an account, switch it off after creating yours.
5. **Copy two values.** Press **Connect** at the top of your project to see the URL and publishable key. Put them in `.env.local`, below what is already there:

   ```
   SUPABASE_URL=your project URL
   SUPABASE_PUBLISHABLE_KEY=your publishable key
   ```

   Never use the **secret** key here. It skips the privacy rules.
6. **Check it:** `npm run check`

For the live site, add the same two values in Vercel under **Settings**, then **Environment Variables**, and deploy again.

## Connect LinkedIn

1. Run `supabase/migrations/20261228120000_linkedin.sql` in the Supabase SQL Editor.
2. At [linkedin.com/developers/apps/new](https://www.linkedin.com/developers/apps/new), create an app.
3. On **Products**, add **Share on LinkedIn** and **Sign In with LinkedIn using OpenID Connect**.
4. On **Auth**, add the redirect URL `https://YOUR-SITE/linkedin/callback`.
5. In Vercel, add `SITE_URL`, `LINKEDIN_CLIENT_ID` and `LINKEDIN_CLIENT_SECRET` for Production, then deploy again.
6. Open **You** (top right) and press **Connect**. LinkedIn asks for this again about every 60 days.

Never share or commit the client secret. Changing it signs out every LinkedIn connection.

## Post on time

1. Run `supabase/migrations/20261228180000_autopost.sql` in the Supabase SQL Editor, then deploy.
2. Put your site's address in `supabase/schedule.sql`, then run it once. It checks for due posts every minute.
3. Open **You** (top right) and switch the **Poster** on. It starts off, and nothing publishes until you do this.

Only approved posts go out. One that is more than 15 minutes late waits for you instead. To stop the clock itself: `select cron.unschedule('sundial-due-posts');`

## Fill your plan from a Google Sheet

1. Run `supabase/migrations/20261228210000_sheet.sql`, then `20261229090000_photos.sql`, in the Supabase SQL Editor, then deploy.
2. Make a sheet whose first row is `Topic`, `Expert`, `Post text`, `Date`, `Time`, `Photos`. Write dates like `5 Jan 2027` and times like `9:00 AM`. No time means 9:00 AM. `Photos` is optional: a Google Drive link to a PDF, shared with **Anyone with the link**. LinkedIn shows its pages to swipe. If it can't be sent, nothing is published.
3. In the sheet, press **Share** and set General access to **Anyone with the link**, **Viewer**. Anyone who has the link can read it, so keep private notes elsewhere.
4. On **Plan**, scroll to **Google Sheet**, paste the link and press **Connect**.

The sheet is read when you open the dashboard, when you come back to it, and when you press **Check now**. New and changed posts wait for your approval. Edits made in the dashboard win over the sheet, removing a row leaves its post in the plan, and posted or deleted rows don't come back.
