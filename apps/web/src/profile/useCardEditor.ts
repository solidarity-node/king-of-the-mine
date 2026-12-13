import { useEffect, useState } from "react";
import { messageOf, type NameCheck, type PlayerCard } from "@kingofthemine/core";
import type { Session } from "../lib/session.ts";
import { plainRefusal } from "./cardText.ts";

/**
 * The back of one's own card: the avatar and the name being chosen, the name
 * checked on the chain once typing stops, and the save that sets both on
 * Gno.land in one transaction the game server signs and pays. A first name
 * waits for a level, a new name costs diamonds: the server says so in its
 * check.
 */
export function useCardEditor({
  session,
  card,
  shown,
  onFresh,
  onError,
}: {
  session: Session;
  card: PlayerCard | null | undefined;
  /** The avatar the card shows now. */
  shown: number;
  /** The card as the chain has it after the save. */
  onFresh: (card: PlayerCard) => void;
  /** Shows what went wrong, or clears it with null. */
  onError: (message: string | null) => void;
}) {
  const [flipped, setFlipped] = useState(false);
  const [draftAvatar, setDraftAvatar] = useState(0);
  const [draftName, setDraftName] = useState("");
  const [check, setCheck] = useState<NameCheck | null>(null);
  /** What the save is doing now; null when it is not running. */
  const [step, setStep] = useState<string | null>(null);
  /** The block of the last save. */
  const [saved, setSaved] = useState<number | null>(null);

  // The name is checked on the chain, through the server, once typing stops.
  useEffect(() => {
    if (!flipped || !card) return;
    if (draftName === card.name) return setCheck({ ok: true, reason: "", cost: 0 });
    setCheck(null);
    const timer = setTimeout(() => {
      session.server
        .checkName(draftName)
        .then(setCheck)
        .catch(() => setCheck({ ok: false, reason: "The name cannot be checked right now", cost: 0 }));
    }, 350);
    return () => clearTimeout(timer);
  }, [session, flipped, card, draftName]);

  /** Turns the card over, with what it shows now. */
  const edit = () => {
    if (!card) return;
    setDraftAvatar(shown);
    setDraftName(card.name);
    setSaved(null);
    onError(null);
    setFlipped(true);
  };

  const nameChanged = !!card && draftName !== card.name;
  // A card without an avatar shows one from its number: picking that one is no change.
  const avatarChanged = !!card && draftAvatar !== card.avatar && !(card.avatar < 0 && draftAvatar === shown);
  const ready = !step && (nameChanged || avatarChanged) && (!nameChanged || check?.ok === true);

  const save = async () => {
    if (!card || !ready) return;
    onError(null);
    try {
      setStep("Saving on chain, waiting for the block…");
      const res = await session.server.saveCard({
        ...(nameChanged ? { name: draftName } : {}),
        ...(avatarChanged ? { avatar: draftAvatar } : {}),
      });
      const fresh = await session.server.card(undefined, true);
      if (fresh) onFresh(fresh);
      setSaved(res.height);
      setFlipped(false);
    } catch (failure) {
      onError(plainRefusal(messageOf(failure)));
    } finally {
      setStep(null);
    }
  };

  return {
    flipped,
    setFlipped,
    draftAvatar,
    setDraftAvatar,
    draftName,
    setDraftName,
    check,
    step,
    saved,
    nameChanged,
    ready,
    edit,
    save,
  };
}
