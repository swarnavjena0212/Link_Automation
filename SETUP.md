# Connect your database and login

About ten minutes. Until you finish, the dashboard keeps running on sample data.

1. **Create a project** at [supabase.com](https://supabase.com). Pick a region near you and save the database password somewhere safe.
2. **Create the tables.** In Supabase open **SQL Editor**, paste everything from `supabase/migrations/20261227000000_workspace.sql`, and press **Run** once.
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
