import type { Person } from "./data";

/**
 * Decides who the Matchmaker shows you first. Higher score = nearer the top.
 *
 * Available signals:
 *   sharedTopics    string[]  topics you both write about
 *   mutuals         number    connections in common (0 to 25 or so)
 *   lastActiveDays  number    days since they last posted (0 = today)
 *   repliesOften    boolean   whether they usually answer people
 */
export function matchScore({ signals }: Person): number {
  // TODO(human): replace this starter rule with your own idea of "the right person".
  return signals.sharedTopics.length * 10;
}
