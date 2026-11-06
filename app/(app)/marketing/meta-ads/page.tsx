import { AccessDenied } from "@/features/access/AccessDenied";
import { ChannelScreen } from "@/features/marketing/ChannelScreen";
import { dashboardContext } from "@/lib/dashboard/context";

export default async function MetaAdsPage(props: PageProps<"/marketing/meta-ads">) {
  const ctx = await dashboardContext("/marketing/meta-ads", props.searchParams);
  if (!ctx) return <AccessDenied />;
  return <ChannelScreen ctx={ctx} channel="meta" path="/marketing/meta-ads" />;
}
