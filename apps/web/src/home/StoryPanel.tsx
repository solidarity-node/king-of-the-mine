import type { CampaignView, LevelDef } from "@kingofthemine/core";
import { storyLine, type StoryProgress } from "./lobbyText.ts";

/** A level on the chapter's little map: the next to play, cleared, or still ahead. */
function stepClass(level: LevelDef, story: CampaignView | null, next: LevelDef | null): string {
  if (level.n === next?.n) return "here";
  return (story?.best[level.n - 1] ?? 0) > 0 ? "done" : "";
}

/** The Story panel of the home page: the chapter of the next level, its map, and the button that opens the story. */
export function StoryPanel({
  story,
  progress,
  lock,
  onStory,
}: {
  story: CampaignView | null;
  progress: StoryProgress | null;
  /** The level the race picked needs, or 0. */
  lock: number;
  onStory: () => void;
}) {
  const next = progress?.next ?? null;
  const chapter = next && story ? story.levels.filter((level) => level.chapter === next.chapter) : [];
  let label = "Every level cleared";
  if (lock) label = `Unlocks at level ${lock}`;
  else if (next) label = next.name;
  return (
    <section className="home-play" aria-label="Story">
      <div className="home-play-head">
        <b>
          {next && story
            ? `${story.chapters[next.chapter - 1] ?? "Story"} · level ${next.n}`
            : "The descent into the mine"}
        </b>
        {progress && (
          <span className="home-badge">
            ★ {progress.stars}/{progress.of}
          </span>
        )}
      </div>
      {chapter.length > 0 && (
        <div className="home-map" aria-hidden="true">
          {chapter.map((level, i) => (
            <span key={level.n} className="home-map-step">
              {i > 0 && <i />}
              <span className={stepClass(level, story, next)}>{level.n}</span>
            </span>
          ))}
        </div>
      )}
      <button type="button" className="home-go gold" disabled={lock > 0} onClick={onStory}>
        <span>
          <b>{label}</b>
          <small>{next ? next.line : storyLine(progress)}</small>
        </span>
        <span className="home-go-arrow" aria-hidden="true">
          ›
        </span>
      </button>
    </section>
  );
}
