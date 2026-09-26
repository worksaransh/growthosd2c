import { auth, signOut } from "@/auth";

async function logout() {
  "use server";
  await signOut({ redirectTo: "/login" });
}

export default async function Home() {
  const session = await auth();

  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
      <h1 className="text-2xl font-semibold tracking-tight">
        D2C Growth Command Center
      </h1>
      <p className="text-zinc-500">
        Signed in as {session?.user?.email}. Dashboard shell arrives at Milestone 4.
      </p>
      <form action={logout}>
        <button
          type="submit"
          className="rounded border border-zinc-300 px-3 py-1.5 text-sm hover:bg-zinc-100 dark:border-zinc-700 dark:hover:bg-zinc-900"
        >
          Sign out
        </button>
      </form>
    </div>
  );
}
