/**
 * SAMPLE DATA. Everything the screens show comes from this file (via lib/store.tsx),
 * so connecting Supabase later means replacing these exports, not touching the UI.
 */
import { atDay } from "./format";

export type Metric = "impressions" | "likes" | "comments" | "reposts" | "rate";
export type Counts = { impressions: number; likes: number; comments: number; reposts: number; saves: number; clicks: number };

export type Post = {
  id: string; topic: string; body: string; format: "Text" | "Carousel" | "Image" | "Video";
  publishedAt: number; counts: Counts; daily: number[];
};

export type QueueItem = {
  id: string; row: number | null; topic: string; body: string; expert: string;
  at: number | null; status: "ready" | "review" | "draft";
  file?: string; // the photos: a PDF's id in Google Drive, or empty
  problem?: "refused" | "limit" | "login" | "file" | null; // why it wasn't published
  sending?: boolean; // sent to LinkedIn, but LinkedIn never confirmed it
};

export type Person = {
  id: string; name: string; role: string; place: string; at: [lat: number, lon: number]; zone: string; why: string; message: string;
  signals: { sharedTopics: string[]; mutuals: number; lastActiveDays: number; repliesOften: boolean };
};

export type Finding = { id: string; title: string; summary: string; source: string; agoMin: number };
export type Source = { id: string; url: string; on: boolean; checked: string };
export type AgentId = "poster" | "timer" | "scout" | "matcher";

export const METRICS: { id: Metric; label: string }[] = [
  { id: "impressions", label: "Impressions" },
  { id: "likes", label: "Likes" },
  { id: "comments", label: "Comments" },
  { id: "reposts", label: "Reposts" },
  { id: "rate", label: "Engagement" },
];

export const AGENTS: { id: AgentId; name: string; on: string; off: string; href: string }[] = [
  { id: "poster", name: "Poster", on: "Publishes approved posts at their time", off: "Off. Approved posts wait for you", href: "/plan" },
  { id: "timer", name: "Timekeeper", on: "Watching for the best time to post", off: "Paused. No timing advice", href: "/timing" },
  { id: "scout", name: "Researcher", on: "Reading websites for ideas", off: "Paused. No new ideas", href: "/research" },
  { id: "matcher", name: "Matchmaker", on: "Looking for people worth knowing", off: "Paused. No new people", href: "/people" },
];

/* ---------- published posts ---------- */

// Share of a post's lifetime reach that lands on each day after publishing.
const DECAY = [0.46, 0.27, 0.12, 0.06, 0.04, 0.03, 0.02];

type Seed = [age: number, min: number, format: Post["format"], reach: number, likes: number, comments: number, reposts: number, topic: string, body: string];

const SEEDS: Seed[] = [
  [1, 555, "Carousel", 9800, 412, 67, 38, "5 things I got wrong building my first AI agent", "I gave it too many tools. I trusted the first demo. I skipped logging.\n\nHere are the five mistakes, and the small fix for each one."],
  [3, 540, "Text", 5200, 188, 41, 9, "Nobody reads your dashboard. Here is why", "We ship ten charts when the reader has one question.\n\nStart with the question. Delete everything that does not answer it."],
  [5, 750, "Image", 4100, 143, 18, 12, "The whole of RAG on a single page", "Split, embed, search, answer. That is the entire idea.\n\nI drew it on one page so you never have to look it up again."],
  [8, 555, "Text", 12600, 655, 128, 71, "I replaced a 40-slide deck with one sentence", "The room went quiet, then the questions started.\n\nIf you cannot say it in one line, the slides will not save you."],
  [10, 1080, "Video", 3600, 97, 14, 4, "Watch an agent plan my week in 60 seconds", "No edits, no cuts. Calendar in, plan out."],
  [12, 540, "Carousel", 7400, 301, 39, 33, "A simple way to pick what to build next", "Two questions: who is stuck, and how often?\n\nSwipe for the worksheet I use."],
  [15, 555, "Text", 4700, 176, 52, 7, "Ask your users this instead of 'would you use it?'", "Ask what they did last time. Past behaviour beats polite promises."],
  [17, 795, "Image", 3900, 121, 11, 8, "My reading list for learning AI from zero", "Six links, in order. Skip nothing."],
  [19, 540, "Text", 6100, 254, 47, 16, "The case study that taught me to say no", "We cut two of three ideas. The one that stayed got twice as good."],
  [22, 555, "Carousel", 8300, 367, 58, 42, "Prompting is just clear writing", "Say who it is for, what done looks like, and what to avoid."],
  [24, 1110, "Text", 2900, 84, 9, 2, "Three small habits that made me ship faster", "Write the ending first. Show it ugly. Ask one person."],
  [26, 540, "Image", 4400, 159, 21, 11, "How I explain databases to a ten year old", "A library, a librarian, and a very strict set of shelves."],
  [29, 555, "Text", 5600, 213, 36, 14, "What a rejection email taught me about pitching", "They did not say no to me. They said no to slide four."],
];
// Older posts exist only so "compared with the previous period" has something real to compare with.
const OLDER: [age: number, reach: number, likes: number, comments: number, reposts: number][] = [
  [31, 5200, 190, 30, 12], [34, 3900, 131, 22, 9], [36, 6400, 240, 41, 17], [39, 4800, 170, 25, 8], [42, 5100, 201, 34, 15],
  [45, 3300, 102, 12, 5], [48, 7200, 280, 44, 21], [51, 4500, 150, 26, 9], [54, 3800, 128, 17, 6], [57, 5000, 182, 29, 11],
];

const soFar = (age: number) => DECAY.slice(0, age + 1).reduce((a, b) => a + b, 0);

export const POSTS: Post[] = SEEDS.map(([age, min, format, reach, likes, comments, reposts, topic, body], i) => {
  const f = soFar(age);
  return {
    id: `p${i}`, topic, body, format, publishedAt: atDay(-age, min),
    counts: {
      impressions: Math.round(reach * f), likes: Math.round(likes * f), comments: Math.round(comments * f),
      reposts: Math.round(reposts * f), saves: Math.round(likes * 0.22 * f), clicks: Math.round(reach * 0.018 * f),
    },
    daily: DECAY.slice(0, age + 1).map((w) => Math.round(reach * w)),
  };
});

type Base = Exclude<Metric, "rate">;
const ALL = [...SEEDS.map((s) => [s[0], s[3], s[4], s[5], s[6]]), ...OLDER];
const COL: Record<Base, number> = { impressions: 1, likes: 2, comments: 3, reposts: 4 };

/** One metric on one day, counted back from today. Built from the posts, so totals always agree. */
function onDay(metric: Base, daysAgo: number) {
  return ALL.reduce((sum, p) => sum + p[COL[metric]] * (DECAY[p[0] - daysAgo] ?? 0), 0);
}
function sumRange(metric: Metric, from: number, to: number): number {
  if (metric === "rate") {
    const acts = sumRange("likes", from, to) + sumRange("comments", from, to) + sumRange("reposts", from, to);
    return (acts / sumRange("impressions", from, to)) * 100;
  }
  let t = 0;
  for (let d = from; d < to; d++) t += onDay(metric, d);
  return t;
}

export function series(metric: Metric, days: number) {
  return Array.from({ length: days }, (_, i) => {
    const ago = days - 1 - i;
    return { at: atDay(-ago), value: sumRange(metric, ago, ago + 1) };
  });
}
export function total(metric: Metric, days: number) {
  const value = sumRange(metric, 0, days);
  const before = sumRange(metric, days, days * 2);
  return { value, change: ((value - before) / before) * 100 };
}

/* ---------- activity on a post ---------- */

export type Activity = { id: string; kind: "like" | "comment" | "repost"; who: string; role: string; text?: string; agoMin: number };
const NAMES: [string, string][] = [
  ["Ishaan Verma", "Product manager"], ["Leah Okafor", "Data scientist"], ["Tomás Rey", "Founder"], ["Priyanka Das", "MBA student"],
  ["Jonas Weil", "ML engineer"], ["Meera Kulkarni", "UX researcher"], ["Dana Whitlock", "Recruiter"], ["Rohit Saxena", "Consultant"],
  ["Aiko Mori", "Designer"], ["Samuel Osei", "Analyst"],
];
const COMMENTS = [
  "Saving this. The third point is exactly where we got stuck.",
  "How did you decide what to leave out?",
  "Sent this to my whole team.",
  "Disagree a little on the last one. Would love to hear more.",
  "Could you share the template?",
];
export function activityFor(post: Post): Activity[] {
  const n = Number(post.id.slice(1));
  const ageMin = Math.max(60, (Date.now() - post.publishedAt) / 60_000);
  const kinds: Activity["kind"][] = ["comment", "like", "like", "repost", "comment", "like", "comment", "like", "repost", "like"];
  return kinds.map((kind, i) => {
    const [who, role] = NAMES[(i * 3 + n) % NAMES.length];
    return {
      id: `${post.id}-${i}`, kind, who, role,
      text: kind === "comment" ? COMMENTS[(i + n) % COMMENTS.length] : undefined,
      agoMin: Math.round(ageMin * (0.03 + 0.09 * i)),
    };
  });
}

/* ---------- queue, research, people ---------- */

export const QUEUE: QueueItem[] = [
  { id: "q1", row: 2, topic: "Your first AI agent should do one boring thing", expert: "AI agents", at: atDay(1, 465), status: "ready", body: "Mine renames files. That is all it does.\n\nIt has saved me two hours a week, and it taught me more than any course." },
  { id: "q2", row: 3, topic: "The 10-minute test for any product idea", expert: "Product", at: atDay(3, 555), status: "ready", body: "Describe it to someone busy. If they ask when they can have it, keep going." },
  { id: "q3", row: 4, topic: "What recruiters really look at first", expert: "Careers", at: atDay(5, 540), status: "review", body: "It is not your summary. It is the last thing you finished.\n\nLead with that." },
  { id: "q4", row: 5, topic: "Stop collecting tools, start finishing projects", expert: "Learning", at: atDay(8, 555), status: "review", body: "One finished small thing beats ten bookmarked big ones." },
  { id: "q5", row: 6, topic: "How to read a case study like a strategist", expert: "Strategy", at: atDay(10, 780), status: "ready", body: "Read the last page first. Then ask what had to be true." },
  { id: "q6", row: 7, topic: "Three charts I would never use again", expert: "Data", at: null, status: "draft", body: "" },
];

export const FINDINGS: Finding[] = [
  { id: "f1", title: "Small teams are moving from chatbots to agents that finish tasks", summary: "Fits your AI agents posts, which get your most comments.", source: "example-ai-weekly.com", agoMin: 24 },
  { id: "f2", title: "Hiring managers now ask for a link, not a resume", summary: "A good follow-up to the careers post in your plan.", source: "example-careers.com", agoMin: 130 },
  { id: "f3", title: "Why short product specs get read and long ones do not", summary: "Close to your best post this month.", source: "example-product.blog", agoMin: 320 },
  { id: "f4", title: "A plain-language guide to evaluating AI answers", summary: "People asked about this in your comments.", source: "example-ai-weekly.com", agoMin: 1500 },
];
export const SOURCES: Source[] = [
  { id: "s1", url: "example-ai-weekly.com", on: true, checked: "24 min ago" },
  { id: "s2", url: "example-product.blog", on: true, checked: "1 h ago" },
  { id: "s3", url: "example-careers.com", on: true, checked: "2 h ago" },
  { id: "s4", url: "example-data-notes.org", on: true, checked: "3 h ago" },
];

export const PEOPLE: Person[] = [
  { id: "n1", name: "Anaya Raman", role: "Head of AI products at a health startup", place: "Singapore", at: [1.35, 103.8], zone: "Asia/Singapore", why: "Commented on two of your agent posts", message: "Hi Anaya, your question on my agents post stayed with me. Would love to hear how your team handles it.", signals: { sharedTopics: ["AI agents", "Product"], mutuals: 14, lastActiveDays: 0, repliesOften: true } },
  { id: "n2", name: "Marcus Hale", role: "Founder, developer tools", place: "London", at: [51.5, -0.1], zone: "Europe/London", why: "Writes about the same topics and replies to most comments", message: "Hi Marcus, I keep agreeing with your posts on small tools. I write about the same thing from a beginner's side.", signals: { sharedTopics: ["AI agents", "Learning"], mutuals: 3, lastActiveDays: 1, repliesOften: true } },
  { id: "n3", name: "Sneha Pillai", role: "Strategy consultant", place: "Dubai", at: [25.2, 55.3], zone: "Asia/Dubai", why: "You both share case study breakdowns", message: "Hi Sneha, your case study notes are the clearest I have read. I would enjoy swapping ideas.", signals: { sharedTopics: ["Strategy"], mutuals: 22, lastActiveDays: 2, repliesOften: false } },
  { id: "n4", name: "Elena Fischer", role: "Product recruiter", place: "Berlin", at: [52.5, 13.4], zone: "Europe/Berlin", why: "Hiring for roles you often write about", message: "Hi Elena, I write about breaking into product. I would love your view on what stands out today.", signals: { sharedTopics: ["Careers", "Product"], mutuals: 6, lastActiveDays: 0, repliesOften: false } },
  { id: "n5", name: "Karthik Iyer", role: "Data lead at a payments company", place: "New York", at: [40.7, -74], zone: "America/New_York", why: "Reposted your dashboard post", message: "Hi Karthik, thank you for sharing my dashboard post. What does your team's one chart look like?", signals: { sharedTopics: ["Data"], mutuals: 9, lastActiveDays: 4, repliesOften: true } },
];

/** Share of your followers online, one value per hour from midnight. */
export const AUDIENCE = [8, 5, 4, 4, 7, 16, 34, 58, 84, 97, 82, 64, 70, 66, 52, 47, 52, 66, 78, 72, 56, 40, 25, 14];
export function online(min: number) {
  const h = (((min % 1440) + 1440) % 1440) / 60;
  const i = Math.floor(h);
  const t = h - i;
  // Catmull-Rom curve: passes through every hour with no flat steps between them.
  const [a, b, c, d] = [-1, 0, 1, 2].map((k) => AUDIENCE[(i + k + 24) % 24]);
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)));
}
/** How busy each weekday is next to the busiest one, Sunday first. */
export const DAY_WEIGHT = [0.42, 0.86, 1, 0.97, 0.92, 0.74, 0.36];
