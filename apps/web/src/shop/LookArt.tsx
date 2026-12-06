import type { Look } from "@kingofthemine/core";
import { Avatar } from "../ui/Avatar.tsx";
import { frameClass } from "../ui/Rewards.tsx";

/** A frame around the avatar, or a title. */
export function LookArt({ look, avatar, size }: { look: Look; avatar: number; size: number }) {
  if (look.kind === "frame")
    return (
      <span className={`shop-frame ${frameClass(look.id)}`} style={{ width: size + 24, height: size + 24 }}>
        <Avatar index={avatar} size={size} />
      </span>
    );
  return <span className="fit-title-art">{look.name}</span>;
}
