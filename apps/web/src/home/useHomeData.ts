import { useCallback } from "react";
import type { CampaignView, OpenMatch, PlayerMatch, PlayerProfile } from "@kingofthemine/core";
import { usePolling } from "../lib/hooks.ts";
import type { Session } from "../lib/session.ts";
import { useProfile } from "../profile/useProfile.ts";
import { storyProgress, unfinished, type StoryProgress } from "./homeText.ts";

// What the home page reads from the game server, and how often: the open
// matches to join, my matches, my level, and the story's progress.

/** How often the home page reads each list, in milliseconds. */
export const homeReadEvery = { openMatches: 3_000, myMatches: 5_000, story: 30_000 } as const;

export interface HomeData {
  /** The matches anyone can join, null until read. */
  openMatches: OpenMatch[] | null;
  /** The matches I played or play, null until read. */
  myMatches: PlayerMatch[] | null;
  /** The newest of my matches still going on, to get back to it. */
  current: PlayerMatch | null;
  profile: PlayerProfile | null;
  /** The story levels and my stars; null without the story, or until read. */
  story: CampaignView | null;
  progress: StoryProgress | null;
}

/** The newest match of the list that still goes on, or null. */
export const newestUnfinished = (matches: PlayerMatch[] | null): PlayerMatch | null =>
  [...(matches ?? [])].filter(unfinished).sort((first, second) => second.id - first.id)[0] ?? null;

/** Reads what the home page shows, each list at its pace; the story only `withStory`. */
export function useHomeData(session: Session, withStory: boolean): HomeData {
  const { reader, server, playerId } = session;
  const loadOpen = useCallback(() => reader.openMatches(), [reader]);
  const loadMine = useCallback(() => reader.playerMatches(playerId), [reader, playerId]);
  const loadStory = useCallback(() => (withStory ? server.campaign() : Promise.resolve(null)), [server, withStory]);
  const openMatches = usePolling(loadOpen, homeReadEvery.openMatches);
  const myMatches = usePolling(loadMine, homeReadEvery.myMatches);
  const story = usePolling<CampaignView | null>(loadStory, homeReadEvery.story);
  const profile = useProfile(session);
  return {
    openMatches,
    myMatches,
    current: newestUnfinished(myMatches),
    profile,
    story,
    progress: story ? storyProgress(story) : null,
  };
}
