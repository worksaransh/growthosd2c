import { PageHeader } from "@/components/ui/PageHeader";
import { Notice } from "@/components/ui/Notice";
import { AccessDenied } from "@/features/access/AccessDenied";
import { AskBox } from "@/features/ask/AskBox";
import { permissionSet } from "@/lib/access/current-user";
import { canOpen } from "@/lib/access/routes";
import { requireUser } from "@/lib/session";

export default async function AskPage(props: PageProps<"/ask">) {
  const { q } = await props.searchParams;
  const initial = typeof q === "string" ? q.slice(0, 1000) : undefined;
  const user = await requireUser();
  if (!canOpen(permissionSet(user), "/ask")) return <AccessDenied />;
  const configured = Boolean(process.env.ANTHROPIC_API_KEY);
  return (
    <>
      <PageHeader title="Ask" description="Ask a question about this brand in plain words. Answers use only the figures your role can see." />
      {!configured && (
        <div className="mb-4 max-w-3xl">
          <Notice tone="warning" title="The assistant isn't set up yet">Add ANTHROPIC_API_KEY to the .env file and restart the app. The key stays on this computer.</Notice>
        </div>
      )}
      <AskBox initial={initial} />
    </>
  );
}
