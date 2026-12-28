# Sundial

A dashboard for running LinkedIn on autopilot: plan posts, see results, collect ideas and choose people to connect with.

**Status:** accounts, login and saving work once Supabase is connected (see [SETUP.md](SETUP.md)). Past posts come from your own LinkedIn download, and Post now publishes an approved post through your own LinkedIn app. With the Poster switched on, approved posts publish at their time. Posts can come from a Google Sheet and wait for approval. Likes, ideas and people are still sample data.

```
npm install
npm run dev
npm test         # database privacy rules
npm run check    # is Supabase connected and private?
```

| Where | What |
|---|---|
| `lib/data.ts` | Types, and the sample data used until the real source is connected |
| `lib/store.tsx` | App state. Changes show at once, save behind the scenes, and roll back if saving fails |
| `app/actions.ts` | Everything the browser can ask the server to save |
| `lib/workspace.ts` | Loads the signed-in person's data |
| `supabase/migrations` | The database tables and privacy rules |
| `lib/sheet.ts` | Reads the Google Sheet: headings, dates, times, and what to say when a cell is unclear |
| `app/sheet/route.ts` | Downloads the sheet and brings the plan up to date |
| `lib/scoring.ts` | Decides which people are suggested first |
| `components/NextPost.tsx` | Today: picks the one thing to do now, and the clock with its draggable posting time |
| `components/You.tsx` | The side panel with the LinkedIn connection, agents and sign out |
| `lib/timing.ts` | The Timekeeper: decides if a moment is worth posting in |
| `components/Dial.tsx` | The 24-hour ring on Best time |
| `components/Earth.tsx` | The planet behind every screen: gestures, cities, arcs |
| `lib/scene.ts` | Camera, sunlight and "look at" functions the screens call |
| `lib/earth-gl.ts` | WebGL drawing of the planet |

Earth images are NASA imagery (Blue Marble, Black Marble), taken from the MIT-licensed `three-globe` package.
