import { HDFC_ID, getPolicy } from "../engine-adapter.ts";
import { Quote } from "./Proof.tsx";

// Our suggestion, not a rule from every policy. HDFC ERGO's claims procedure is one example of a notice rule.
export function Advice({ label = "Our suggestion" }: { label?: string }) {
  const hdfc = getPolicy(HDFC_ID);
  return (
    <aside className="advice" aria-label={label}>
      <p className="advice-k">Our suggestion</p>
      <p className="advice-t">Check your policy’s notice deadlines and which records the insurer wants for earlier eligible stays, even ones that paid ₹0, and keep the papers.</p>
      <details>
        <summary>Why we suggest this</summary>
        <p>A bill the super top-up pays ₹0 on can still count towards the deductible, so you may need to show it later. This is our suggestion, not a rule from every policy: notice rules and the papers asked for differ. One example, from HDFC ERGO’s wording (pages 23 and 24):</p>
        {hdfc && (
          <>
            <Quote policy={hdfc} clause={{ sourceId: "hdfc-wording", page: 23, section: "Section F.I, Claims Procedure", quote: "upon the discovery or happening of any illness/injury that may give rise to a claim under this Policy" }} />
            <Quote policy={hdfc} clause={{ sourceId: "hdfc-wording", page: 24, section: "Section F.I.1, Claim Notification", quote: "In case where initial covered Medical expenses were not expected to exceed the deductible but subsequently found to be exceeding the opted deductible, notification must be done immediately" }} />
          </>
        )}
      </details>
    </aside>
  );
}
