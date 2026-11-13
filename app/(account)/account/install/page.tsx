import { InstallPanel } from "@/features/pwa/InstallPanel";
import { requireAccount } from "@/lib/session";

export const metadata = { title: "Install as an app · D2C Growth Command Center" };

export default async function InstallPage() {
  await requireAccount();
  return <InstallPanel />;
}
