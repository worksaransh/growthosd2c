import { ChangePasswordForm } from "@/features/access/ChangePasswordForm";
import { requireAccount } from "@/lib/session";

export default async function ChangePasswordPage() {
  // Not requireUser: this is where someone on a temporary password is sent, so it must stay reachable.
  const user = await requireAccount();
  return <ChangePasswordForm email={user.email} required={user.mustChangePassword} />;
}
