# Sundial

A dashboard for running LinkedIn on autopilot: plan posts, see results, collect ideas and choose people to connect with.

**Status:** interface only. All numbers, posts and people are sample data, and changes reset on refresh.

```
npm install
npm run dev
```

| Where | What |
|---|---|
| `lib/data.ts` | Sample data and types. Replace these exports when Supabase is connected |
| `lib/store.tsx` | App state and actions |
| `lib/scoring.ts` | Decides which people are suggested first |
| `components/Sky.tsx` | The draggable day view on Today |
