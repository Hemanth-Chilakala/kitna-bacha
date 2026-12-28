import { useEffect, useState } from "react";
import type { PolicyConfig, StayResult } from "../types.ts";
import { encodeState, type AppState } from "../scenario.ts";
import { SITE_HOST, cardFontsReady, drawCard } from "../card.ts";

function shareUrl(state: AppState): string {
  return `${location.origin}${location.pathname}#${encodeState(state)}`;
}

export function Share({ state, policy, next, alt }: { state: AppState; policy: PolicyConfig; next: StayResult; alt?: StayResult }) {
  const [img, setImg] = useState<{ url: string; blob: Blob } | null>(null);
  const [msg, setMsg] = useState("");
  const link = shareUrl(state);
  useEffect(() => () => { if (img) URL.revokeObjectURL(img.url); }, [img]);
  useEffect(() => { setImg(null); setMsg(""); }, [link]);

  async function make() {
    const local = /^(localhost|127\.|\[::1\])/.test(location.host) || location.protocol === "file:";
    const host = local ? SITE_HOST : `${location.host}${location.pathname}`.replace(/\/$/, "");
    await cardFontsReady();
    const cv = drawCard(state, policy, next, host, alt);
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
    const data: ShareData = { title: "Kitna Bacha?", text: "What will my next hospital bill cost me?", url: link };
    try {
      if (navigator.canShare?.({ ...data, files: [file] })) await navigator.share({ ...data, files: [file] });
      else await navigator.share(data);
    } catch { /* closed by the user */ }
  }
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  return (
    <div className="share">
      <h3 className="h3">Share this</h3>
      <p className="small">The link holds the plan, amounts and dates on this page and opens the same picture. It has no name or other personal details, and nothing is sent anywhere until you share it yourself.</p>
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
      {img && <img className="card-preview" src={img.url} width={600} height={315} alt="Share card: the two balances and what the policy would pay on the next bill." />}
    </div>
  );
}
