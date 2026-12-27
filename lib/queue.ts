import type { QueueItem } from "./data";

/**
 * A post's status follows from what it has. Unfinished posts are drafts, finished ones
 * wait for your OK, and only your OK makes one "ready". The database checks this too.
 */
export function settle(item: QueueItem): QueueItem {
  const complete = item.at !== null && item.body.trim() !== "";
  const status = !complete ? "draft" : item.status === "ready" ? "ready" : "review";
  return { ...item, status };
}
