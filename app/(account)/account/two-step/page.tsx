import { TwoStepPanel } from "@/features/access/TwoStepPanel";
import { getTwoStepStatus } from "@/lib/access/two-step";
import { requireAccount } from "@/lib/session";

export default async function TwoStepPage() {
  // Not requireUser: when an Owner requires two-step sign-in this is where people are sent to set it up, so it must stay reachable.
  const user = await requireAccount();
  const status = await getTwoStepStatus(user.id);
  return <TwoStepPanel email={user.email} status={status} />;
}
