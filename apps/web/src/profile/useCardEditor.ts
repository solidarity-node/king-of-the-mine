import { useEffect, useState } from "react";
import { messageOf, type NameCheck, type PlayerCard, type RealmCall } from "@kingofthemine/core";
import { config } from "../lib/config.ts";
import { signerOf, type Session } from "../lib/session.ts";
import { plainRefusal } from "./cardText.ts";

/**
 * The back of one's own card: the avatar and the name being chosen, the name
 * checked on the chain once typing stops, and the save that sets both on
 * Gno.land in one transaction signed by the key of this device: SetName in
 * r/players, SetAvatar in game/v1. The server sends the key the GNOT
 * it costs.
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
    if (draftName === card.name) return setCheck({ ok: true, reason: "" });
    setCheck(null);
    const timer = setTimeout(() => {
      session.server
        .checkName(draftName)
        .then(setCheck)
        .catch(() => setCheck({ ok: false, reason: "The name cannot be checked right now" }));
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
    const calls: RealmCall[] = [];
    if (nameChanged) calls.push({ pkgPath: config.playersPath, func: "SetName", args: [draftName] });
    if (avatarChanged) calls.push({ func: "SetAvatar", args: [String(draftAvatar)] });
    try {
      setStep("Getting the GNOT for the fee…");
      await session.server.fundCard();
      setStep("Signing with your game key, waiting for the block…");
      const signer = await signerOf(session);
      const res = await signer.callMany(config.gamePath, calls);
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
