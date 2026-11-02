import { CircleCheck, TriangleAlert } from "lucide-react";
import { AuthError } from "next-auth";
import { redirect } from "next/navigation";
import { signIn } from "@/auth";

async function authenticate(formData: FormData) {
  "use server";
  try {
    await signIn("credentials", {
      email: formData.get("email"),
      password: formData.get("password"),
      redirectTo: "/",
    });
  } catch (error) {
    if (error instanceof AuthError) {
      redirect("/login?error=invalid");
    }
    throw error;
  }
}

const FIELD = "h-10 w-full rounded-md border border-line bg-surface px-3 text-sm";

export default async function LoginPage(props: PageProps<"/login">) {
  const searchParams = await props.searchParams;
  const hasError = searchParams?.error === "invalid";
  const passwordChanged = searchParams?.notice === "password-changed";

  return (
    <div className="flex flex-1 items-center justify-center px-4">
      <form action={authenticate} className="w-full max-w-sm space-y-5 rounded-lg border border-line bg-surface p-6">
        <div>
          <h1 className="text-xl font-semibold tracking-tight">D2C Growth Command Center</h1>
          <p className="mt-1 text-sm text-ink-2">Sign in to continue</p>
        </div>
        {passwordChanged && !hasError && (
          <p role="status" className="flex items-center gap-2 text-sm">
            <CircleCheck size={16} aria-hidden className="shrink-0 text-good" />
            Password saved. Sign in with your new one.
          </p>
        )}
        {hasError && (
          <p role="alert" className="flex items-center gap-2 text-sm">
            <TriangleAlert size={16} aria-hidden className="shrink-0 text-critical" />
            Invalid email or password.
          </p>
        )}
        <div className="space-y-1.5">
          <label htmlFor="email" className="text-sm font-medium">
            Email
          </label>
          <input id="email" name="email" type="email" required autoComplete="username" autoFocus className={FIELD} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="password" className="text-sm font-medium">
            Password
          </label>
          <input id="password" name="password" type="password" required autoComplete="current-password" className={FIELD} />
        </div>
        <button
          type="submit"
          className="h-10 w-full rounded-md bg-ink text-sm font-medium text-page hover:opacity-90"
        >
          Sign in
        </button>
      </form>
    </div>
  );
}
