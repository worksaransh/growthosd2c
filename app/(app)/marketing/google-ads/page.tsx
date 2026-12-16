import { AccessDenied } from "@/features/access/AccessDenied";
import { ChannelScreen } from "@/features/marketing/ChannelScreen";
import { dashboardContext } from "@/lib/dashboard/context";

export default async function GoogleAdsPage(props: PageProps<"/marketing/google-ads">) {
  const ctx = await dashboardContext("/marketing/google-ads", props.searchParams);
  if (!ctx) return <AccessDenied />;
  return <ChannelScreen ctx={ctx} channel="google" path="/marketing/google-ads" />;
}
