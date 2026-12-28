import { getPolicy } from "../engine-adapter.ts";
import { HDFC_ID } from "../scenario.ts";
import { Quote } from "./Proof.tsx";

// Our suggestion, not a rule from any policy. The nearest clause is HDFC ERGO's claims procedure.
export function Advice() {
  const hdfc = getPolicy(HDFC_ID);
  return (
    <aside className="advice" aria-label="Our suggestion">
      <p className="advice-k">Our suggestion</p>
      <p className="advice-t">Tell your super top-up insurer about every hospital stay, even one it will not pay for, and keep the papers.</p>
      <details>
        <summary>Why we suggest this</summary>
        <p>A bill the top-up pays ₹0 on can still count towards the deductible. Telling the insurer, and keeping the bills and discharge papers, makes that easier to show later. This is our suggestion, not a rule printed in the policy. The nearest clause we found:</p>
        {hdfc && <Quote policy={hdfc} clause={{ sourceId: "hdfc-wording", page: 23, section: "Section F.I.1, Claims Procedure, Claim Notification", quote: "upon the discovery or happening of any illness/injury that may give rise to a claim under this Policy" }} />}
      </details>
    </aside>
  );
}
