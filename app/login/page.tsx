import { AuthShell } from "@/features/auth/AuthShell";
import { LoginForm } from "@/features/auth/LoginForm";

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  return (
    <AuthShell>
      <LoginForm notice={searchParams?.notice === "password-changed" ? "password-changed" : null} />
    </AuthShell>
  );
}
