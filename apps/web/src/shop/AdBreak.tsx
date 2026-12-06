import { useEffect, useState } from "react";
import { useAdBreak } from "../lib/ads.ts";

/** How long the placeholder ad lasts, in seconds. */
const demoSeconds = 5;

/**
 * The ad break, over the whole page. It plays straight away, with no
 * warning, then the player goes where they were going.
 */
export function AdBreak() {
  const end = useAdBreak();
  return end ? <Placeholder end={end} /> : null;
}

/** During the test no ad network is connected: a plain placeholder stands in for its video. */
function Placeholder({ end }: { end: () => void }) {
  const [left, setLeft] = useState(demoSeconds);
  useEffect(() => {
    const timer = setInterval(() => setLeft((secondsLeft) => secondsLeft - 1), 1000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    if (left <= 0) end();
  }, [end, left]);
  const shown = Math.max(0, left);
  return (
    <div className="ad-break" role="dialog" aria-modal="true" aria-label="Advertisement">
      <div className="ad-break-top">
        <span className="ad-break-tag">Ad</span>
        <span>{shown} s</span>
      </div>
      <div className="ad-break-video">
        <b>A video ad plays here</b>
        <span>During the test, no ad network is connected: this placeholder stands in for its video.</span>
      </div>
      <div className="ad-break-time">
        <i style={{ width: `${(100 * (demoSeconds - shown)) / demoSeconds}%` }} />
      </div>
    </div>
  );
}
