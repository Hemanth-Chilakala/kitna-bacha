import { useEffect, useState } from "react";
import type { IsoDate, PolicyConfig, Rupees, StayResult } from "../types.ts";
import { encodeDraft, type Draft } from "../draft.ts";
import { SITE_HOST, cardFontsReady, drawCard } from "../card.ts";

export const PRIVACY = "Nothing leaves your browser unless you share. A shared link contains your plan, amounts and hospital dates; anyone with the link can read them.";

export function Share(props: {
  draft: Draft; policy: PolicyConfig; next: StayResult; date: IsoDate; eligible: Rupees; cover: Rupees; deductible: Rupees;
  label?: string; alt?: { label: string; result: StayResult };
}) {
  const [img, setImg] = useState<{ url: string; blob: Blob } | null>(null);
  const [msg, setMsg] = useState("");
  const link = `${location.origin}${location.pathname}#${encodeDraft(props.draft)}`;
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url); }, [img]);
  useEffect(() => { setImg(null); setMsg(""); }, [link]);

  async function make() {
    const local = /^(localhost|127\.|\[::1\])/.test(location.host) || location.protocol === "file:";
    const host = local ? SITE_HOST : `${location.host}${location.pathname}`.replace(/\/$/, "");
    await cardFontsReady();
    const cv = drawCard({ ...props, url: host });
    const blob = await new Promise<Blob | null>((r) => cv.toBlob(r, "image/png"));
    if (!blob) { setMsg("Could not draw the image in this browser."); return; }
    setImg({ url: URL.createObjectURL(blob), blob });
    setMsg("Card ready.");
  }
  async function copy() {
    try { await navigator.clipboard.writeText(link); setMsg("Link copied."); }
    catch { setMsg("Copy did not work here. Select the link above and copy it."); }
  }
  async function nativeShare() {
    if (!img) return;
    const file = new File([img.blob], "kitna-bacha.png", { type: "image/png" });
    const data: ShareData = { title: "Kitna Bacha?", text: "How much could my super top-up pay on the next bill?", url: link };
    try {
      if (navigator.canShare?.({ ...data, files: [file] })) await navigator.share({ ...data, files: [file] });
      else await navigator.share(data);
    } catch { /* closed by the user */ }
  }
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="share">
      <h3 className="h3">Share this</h3>
      <p className="small">{PRIVACY}</p>
      <label className="field">
        <span>Link</span>
        <input type="text" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
      </label>
      <div className="share-actions">
        <button type="button" className="btn" onClick={copy}>Copy link</button>
        <button type="button" className="btn" onClick={make}>Make a card image</button>
        {img && <a className="btn" href={img.url} download="kitna-bacha.png">Download image</a>}
        {img && canShare && <button type="button" className="btn btn-primary" onClick={nativeShare}>Share…</button>}
      </div>
      <p role="status" className="small">{msg}</p>
      {img && <img className="card-preview" src={img.url} width={600} height={315} alt="Share card: the two balances and what the super top-up would pay on the next bill." />}
    </div>
  );
}
