import { HDFC_ID, getPolicy } from "../engine-adapter.ts";
import { Quote } from "./Proof.tsx";

// Our suggestion, not a rule from every policy. HDFC ERGO's claims procedure is one example of a notice rule.
export function Advice() {
  const hdfc = getPolicy(HDFC_ID);
  return (
    <aside className="advice" aria-label="Our suggestion">
      <p className="advice-k">Our suggestion</p>
      <p className="advice-t">Tell your super top-up insurer about every hospital stay, even one it will not pay for, and keep the papers.</p>
      <details>
        <summary>Why we suggest this</summary>
        <p>A bill the super top-up pays ₹0 on can still count towards the deductible. Telling the insurer, and keeping the bills and discharge papers, makes that easier to show later. This is our suggestion. Check your own policy’s rules on when to tell the insurer: they differ. For example, HDFC ERGO’s wording says (pages 23 and 24):</p>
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
